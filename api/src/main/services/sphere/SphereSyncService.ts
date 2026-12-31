import { assertNoPendingRelocation } from '../serviceRelocationState';
import SphereSyncRepository from '../../repositories/mongoose/SphereSyncRepository';
import fs from 'node:fs/promises';
import path from 'node:path';
import mongoose from 'mongoose';
import { retrievePricingFromText, writePricingToYaml } from 'pricing4ts/server';
import yaml from 'js-yaml';
import container from '../../config/container';
import { parsePricingToSpacePricingObject } from '../../utils/pricing-yaml2json';
import { escapeVersion, resetEscapeVersion } from '../../utils/helpers';
import { isSubscriptionValidInPricing } from '../../controllers/validation/ContractValidation';
import { validatePricingData } from '../validation/PricingServiceValidation';
import SphereClient, { functionalHash } from './SphereClient';
import { SphereConfiguration, SphereManifest, SphereVersion, SyntaxUpgrade, isSphereSyncEnabled, publicSphereSource, sameSnapshotCreatedAt, selectVersion, validateConfiguration } from './types';
import { decryptSphereApiKey, encryptSphereApiKey, isValidSphereApiKey } from './credentials';
import { migrateSubscription, migrateUsage } from './migration';
import { isSphereSnapshotYamlPath, pricingYamlFile, removePricingYaml, sphereSnapshotYamlPath } from '../pricingFiles';
import { withOrganizationLock } from './lock';
import { SphereVersionNotListedError } from './errors';
import { contractCacheKeys } from '../../utils/contracts/cacheKeys';

export default class SphereSyncService {
  private client = new SphereClient();
  private readonly repository: SphereSyncRepository = container.resolve('sphereSyncRepository');
  private timer?: ReturnType<typeof setInterval>;
  private ticking?: Promise<void>;
  private reconciledAt = 0;
  private jobs = new Set<Promise<unknown>>();

  /**
   * `config.sphereApiKey` (optional) is used for this request only: preview
   * never stores it, so private versions can be inspected before linking.
   * A scoped service preview may reuse its stored credential without exposing
   * it to the caller. Explicit null still previews anonymous access.
   */
  async preview(config: SphereConfiguration, organizationId?: string, serviceName?: string) {
    const link = this.client.parseLink(config.permanentUrl);
    if (config.sphereApiKey != null && !isValidSphereApiKey(config.sphereApiKey)) throw new Error('Invalid sphereApiKey');
    let apiKey = config.sphereApiKey ?? undefined;
    if (serviceName !== undefined) {
      if (typeof serviceName !== 'string' || !serviceName.trim()) throw new Error('Invalid serviceName');
      if (typeof organizationId !== 'string' || !organizationId) throw new Error('Organization ID is required');
      const service: any = await this.repository.service({ organizationId, name: serviceName, source: 'sphere' });
      if (!service) throw new Error('Linked service not found');
      const storedLink = this.client.parseLink(service.sphere.permanentUrl);
      if (link.pricingId !== service.sphere.pricingId || link.permanentUrl !== storedLink.permanentUrl) {
        throw new Error('Changing pricing identity is not supported');
      }
      if (config.sphereApiKey === undefined) apiKey = await this.apiKey(service);
    }
    const manifest = await this.client.manifest(link.pricingId, apiKey);
    const target = selectVersion(manifest, config);
    return { ...manifest, ...link, syntaxUpgrade: await this.inspectSyntaxUpgrade(link.pricingId, target, apiKey) };
  }
  /** What a stored key of `service` is bound to: the service, its SPHERE pricing and the current SPHERE origin. */
  private credentialContext(serviceId: unknown, pricingId: string) {
    return { serviceId: String(serviceId), pricingId, origin: this.client.apiOrigin() };
  }
  /**
   * Decrypted SPHERE API key of a linked service, or undefined (public versions
   * only). Refuses (SphereCredentialError) when SPHERE is no longer the origin
   * the key was entered for. A key that only SPHERE_KEY_ENCRYPTION_KEY_PREVIOUS
   * decrypts is re-encrypted with the current key and stored again.
   */
  private async apiKey(service: any): Promise<string | undefined> {
    const credential = service?.sphere?.encryptedApiKey;
    if (!credential) return undefined;
    const context = this.credentialContext(service._id, service.sphere.pricingId);
    const { apiKey, rotated } = decryptSphereApiKey(credential, context);
    if (rotated && service._id) {
      const fresh = encryptSphereApiKey(apiKey, context);
      try {
        // Conditional on the credential that was read, so a key entered meanwhile is kept.
        await this.repository.updateService({ _id: service._id, 'sphere.encryptedApiKey.data': credential.data },
          { $set: { 'sphere.encryptedApiKey': fresh } });
        service.sphere.encryptedApiKey = fresh;
      } catch (error) {
        console.error('SPHERE API key could not be re-encrypted with the current key', (error as Error).message);
      }
    }
    return apiKey;
  }
  async create(config: SphereConfiguration, organizationId: string) {
    validateConfiguration(config);
    const serviceId = new mongoose.Types.ObjectId();
    // Encrypt first, so a missing SPHERE_KEY_ENCRYPTION_KEY fails before any SPHERE call or import.
    const encryptedApiKey = config.sphereApiKey
      ? encryptSphereApiKey(config.sphereApiKey, this.credentialContext(serviceId, this.client.parseLink(config.permanentUrl).pricingId))
      : undefined;
    return withOrganizationLock(organizationId, async assertOwned => {
      await assertNoPendingRelocation(organizationId);
      const manifest = await this.preview(config);
      const version = selectVersion(manifest, config);
      if (manifest.syntaxUpgrade && config.acceptedSyntaxUpgradeVersionId !== version.versionId) {
        throw new Error(`Pricing2Yaml syntax upgrade from ${manifest.syntaxUpgrade.from} to ${manifest.syntaxUpgrade.to} requires confirmation`);
      }
      const name = manifest.name.toLowerCase();
      if (!name || /[.$\x00]/.test(name)) throw new Error('Invalid service name in SPHERE pricing');
      if (await this.repository.serviceExists({ organizationId, name })) throw new Error('Service already exists');
      const local = await this.importVersion({ _id: serviceId, name, organizationId, sphere: { ...manifest, encryptedApiKey } }, version);
      let persisted = false;
      try {
        await assertOwned();
        const created = await this.repository.createService({ _id: serviceId, organizationId, name, source: 'sphere', disabled: false,
          activePricings: { [escapeVersion(version.version)]: { id: local._id } }, archivedPricings: {},
          sphere: { permanentUrl: manifest.permanentUrl, pricingId: manifest.pricingId, name: manifest.name,
            policy: config.policy, selectedVersionId: config.policy.endsWith('_pick') ? config.selectedVersionId : undefined,
            pollIntervalMinutes: config.pollIntervalMinutes ?? 5, ...(encryptedApiKey ? { encryptedApiKey } : {}),
            target: version, revision: 1, status: 'ready', lastCheckedAt: new Date(), lastSyncedAt: new Date(), nextCheckAt: this.nextCheck(String(serviceId), config.pollIntervalMinutes ?? 5) } });
        persisted = true;
        await this.invalidate(created).catch(error => console.error('Initial cache invalidation failed', error.message));
        const events = container.resolve('eventService');
        events.emitPricingCreatedMessage(name, version.version, organizationId);
        events.emitPricingActivatedMessage(name, version.version, organizationId);
        return { ...created, sphere: publicSphereSource(created.sphere) };
      } catch (error) {
        if (!persisted) await this.removeCopy(local);
        throw error;
      }
    });
  }
  async historicalPricing(organizationId: string, name: string, version: string) {
    return parsePricingToSpacePricingObject(retrievePricingFromText(await this.historicalPricingYaml(organizationId, name, version)));
  }
  /** The SPHERE source text of a version SPACE does not keep, checked against the manifest's content hash. */
  async historicalPricingYaml(organizationId: string, name: string, version: string): Promise<string> {
    const service: any = await this.repository.service({ organizationId, name, source: 'sphere' });
    if (!service) throw new SphereVersionNotListedError('Historical pricing not found');
    const apiKey = await this.apiKey(service);
    const manifest = await this.client.manifest(service.sphere.pricingId, apiKey);
    const remote = manifest.versions.find(v => v.version === resetEscapeVersion(version));
    if (!remote) throw new SphereVersionNotListedError('Historical version is no longer public in SPHERE');
    const text = await this.client.yaml(service.sphere.pricingId, remote.versionId, apiKey);
    if (functionalHash(text) !== remote.contentHash) throw new Error('Historical version changed during retrieval');
    return text;
  }
  async get(organizationId: string, name: string) {
    const service: any = await this.repository.service({ organizationId, name });
    if (!service) throw new Error('Service not found');
    const retained = await this.repository.pricings({ 'sphere.serviceId': String(service._id) });
    const run = service.sphere?.runId ? await this.repository.run(service.sphere.runId) : null;
    const contractCounts = service.source === 'sphere'
      ? (await this.repository.contractCountsByVersion(organizationId, service.name))
        .map(({ version, count }) => ({ version: resetEscapeVersion(version), count }))
      : [];
    return { source: service.source ?? 'manual', disabled: Boolean(service.disabled), configuration: publicSphereSource(service.sphere ?? null), retainedVersions: retained.map((v: any) => ({ ...v, version: v.sphere?.version ?? resetEscapeVersion(v.version) })), contractCounts, run };
  }
  async configure(organizationId: string, name: string, config: SphereConfiguration) {
    validateConfiguration(config);
    return withOrganizationLock(organizationId, async assertOwned => {
      await assertNoPendingRelocation(organizationId);
      const service: any = await this.repository.service({ organizationId, name, source: 'sphere', disabled: false });
      if (!service) throw new Error('Linked service not found');
      if (service.sphere.status === 'applying') throw new Error('Synchronization is applying; retry after recovery');
      if (config.permanentUrl && config.permanentUrl !== service.sphere.permanentUrl) throw new Error('Changing pricing identity is not supported');
      // sphereApiKey: a string replaces the stored key, null removes it, omitted keeps it.
      const encryptedApiKey = config.sphereApiKey
        ? encryptSphereApiKey(config.sphereApiKey, this.credentialContext(service._id, service.sphere.pricingId))
        : undefined;
      const apiKey = config.sphereApiKey === undefined ? await this.apiKey(service) : config.sphereApiKey ?? undefined;
      // Validate the policy (and the new key) against what SPHERE shows with that key.
      const manifest = await this.client.manifest(service.sphere.pricingId, apiKey);
      selectVersion(manifest, config);
      await assertOwned();
      const update: any = { $set: { 'sphere.policy': config.policy,
        'sphere.selectedVersionId': config.policy.endsWith('_pick') ? config.selectedVersionId : null,
        'sphere.pollIntervalMinutes': config.pollIntervalMinutes ?? service.sphere.pollIntervalMinutes ?? 5,
        'sphere.status': 'queued', 'sphere.nextCheckAt': new Date() }, $inc: { 'sphere.revision': 1 } };
      if (encryptedApiKey) update.$set['sphere.encryptedApiKey'] = encryptedApiKey;
      else if (config.sphereApiKey === null) update.$unset = { 'sphere.encryptedApiKey': '' };
      await this.repository.updateService({ _id: service._id }, update);
      await this.invalidate(service);
      return this.get(organizationId, name);
    });
  }
  async resume(organizationId: string, name: string) {
    return withOrganizationLock(organizationId, async assertOwned => {
      await assertNoPendingRelocation(organizationId);
      const service: any = await this.repository.service({ organizationId, name, source: 'sphere' });
      if (!service) throw new Error('Linked service not found');
      if (service.sphere.status === 'applying') throw new Error('Synchronization is applying; retry after recovery');
      await assertOwned();
      await this.repository.updateService({ _id: service._id }, { $set: {
        disabled: false, 'sphere.status': 'queued', 'sphere.nextCheckAt': new Date(),
      } });
      await this.invalidate(service);
      await container.resolve('cacheService').del(`features.${organizationId}.*`);
      if (service.disabled) container.resolve('eventService').emitPricingActivatedMessage(service.name, service.sphere.target.version, service.organizationId);
      return this.get(organizationId, name);
    });
  }
  async enqueue(organizationId: string, name: string) {
    await assertNoPendingRelocation(organizationId);
    if (!await this.repository.serviceExists({ organizationId, name, source: 'sphere', disabled: false })) throw new Error('Linked service not found');
    await this.repository.updateService({ organizationId, name, source: 'sphere', disabled: false, 'sphere.status': { $ne: 'applying' } },
      { $set: { 'sphere.nextCheckAt': new Date(), 'sphere.status': 'queued' } });
    await this.repository.updateService({ organizationId, name, source: 'sphere', disabled: false, 'sphere.status': 'applying' }, { $set: { 'sphere.nextCheckAt': new Date() } });
    return this.get(organizationId, name);
  }
  private nextCheck(id: string, intervalMinutes = 5) {
    const interval = intervalMinutes * 60_000;
    const phase = parseInt(id.slice(-6), 16) % interval;
    const now = Date.now();
    return new Date(now + interval - ((now - phase) % interval));
  }
  start() {
    if (!isSphereSyncEnabled() || this.timer) return;
    const tick = () => {
      if (!this.ticking) this.ticking = this.poll().catch(error => console.error('SPHERE synchronization', error.message)).finally(() => { this.ticking = undefined; });
    };
    this.timer = setInterval(tick, 1000);
    this.timer.unref();
    tick();
  }
  async stop() { if (this.timer) clearInterval(this.timer); this.timer = undefined; await this.ticking; await Promise.allSettled([...this.jobs]); }
  async poll() {
    if (Date.now() - this.reconciledAt >= 300000) {
      await this.reconcileOrphans();
      this.reconciledAt = Date.now();
    }
    const services = await this.repository.services({ source: 'sphere', disabled: false,
      $or: [{ 'sphere.nextCheckAt': { $lte: new Date() } }, { 'sphere.nextCheckAt': { $exists: false } }] }, 10);
    // Sequential work bounds concurrency; distributed organization leases coordinate replicas.
    for (const service of services) {
      try { await this.synchronize(String(service._id)); }
      catch (error) { console.error('SPHERE synchronization deferred', String(service._id), (error as Error).message); }
    }
  }
  async reconcileOrphans() {
    // Initial imports can survive a crash before the service document is created.
    // The same organization lease prevents racing an in-flight service creation.
    const copies = await this.repository.pricings({ 'sphere.serviceId': { $exists: true } });
    for (const copy of copies) {
      if (await this.repository.serviceExists({ _id: copy.sphere.serviceId })) continue;
      try {
        await withOrganizationLock(String(copy._organizationId), async assertOwned => {
          if (await this.repository.serviceExists({ _id: copy.sphere.serviceId })) return;
          await assertOwned();
          await this.removeCopy(copy);
        });
      } catch (error) {
        if (!(error as Error).message.includes('busy')) throw error;
      }
    }
  }
  async synchronize(id: string) {
    const job = this.synchronizeOnce(id);
    this.jobs.add(job);
    try { return await job; } finally { this.jobs.delete(job); }
  }
  private async synchronizeOnce(id: string) {
    const initial: any = await this.repository.service({ _id: id });
    if (!initial || initial.disabled || initial.source !== 'sphere') return;
    return withOrganizationLock(initial.organizationId, async assertOwned => {
      await assertNoPendingRelocation(initial.organizationId);
      const service: any = await this.repository.service({ _id: id });
      if (!service || service.disabled || new Date(service.sphere.nextCheckAt ?? 0).getTime() > Date.now()) return;
      let run: any = service.sphere.status === 'applying' && service.sphere.runId ? await this.repository.run(service.sphere.runId) : null;
      let applying = Boolean(run);
      try {
        if (!run) {
          await this.repository.updateService({ _id: id }, { $set: { 'sphere.status': 'checking', 'sphere.lastCheckedAt': new Date() } });
          const manifest = await this.client.manifest(service.sphere.pricingId, await this.apiKey(service));
          const candidate = selectVersion(manifest, service.sphere, service.sphere.target);
          // Check every retained public snapshot for content changes, even when the target is unchanged.
          const retained: any[] = await this.repository.pricings({ 'sphere.serviceId': id });
          for (const copy of retained) {
            const remote = manifest.versions.find(v => v.versionId === copy.sphere.versionId);
            if (remote && remote.contentHash !== copy.sphere.contentHash) throw new Error('An imported version changed content; publish a new SPHERE version');
          }
          const local = await this.importVersion(service, candidate);
          const prepared = service.sphere.policy.startsWith('all_') ? await this.prepare(service, local) : [];
          await assertOwned();
          // Remember the pre-write state across recovery. Downloaded but unlinked
          // snapshots from a failed validation do not count as service versions.
          const key = escapeVersion(candidate.version);
          const incorporatedVersion = !service.activePricings?.[key] && !service.archivedPricings?.[key];
          run = (await this.repository.createRun({ serviceId: id, organizationId: service.organizationId, incorporatedVersion,
            revision: service.sphere.revision, status: 'applying', candidate }));
          await this.repository.updateService({ _id: id, 'sphere.revision': service.sphere.revision }, {
            $set: { 'sphere.status': 'applying', 'sphere.runId': String(run._id), 'sphere.name': manifest.name,
              [`activePricings.${escapeVersion(candidate.version)}`]: { id: local._id } } });
          applying = true;
          await this.invalidate(service);
          // Prevalidation above covers all contracts before the first write.
          for (const entry of prepared) await this.applyContract(service, local, entry.contract, run, assertOwned);
        }
        const local: any = await this.repository.pricing({ 'sphere.serviceId': id, 'sphere.versionId': run.candidate.versionId });
        if (!local) throw new Error('Missing imported snapshot; synchronization requires recovery');
        if (service.sphere.policy.startsWith('all_')) {
          const contracts = await this.contracts(service);
          for (const contract of contracts) await this.applyContract(service, local, contract, run, assertOwned);
        }
        await assertOwned();
        const history: any[] = await this.repository.aggregateContracts([{ $match: { organizationId: service.organizationId } },
          { $unwind: '$synchronizationHistory' }, { $match: { 'synchronizationHistory.runId': String(run._id) } },
          { $group: { _id: null, migrated: { $sum: 1 }, replaced: { $sum: { $cond: ['$synchronizationHistory.replaced', 1, 0] } } } }]);
        const counts = { migrated: history[0]?.migrated ?? 0, replaced: history[0]?.replaced ?? 0 };
        await this.repository.updateService({ _id: id, 'sphere.revision': run.revision }, { $set: {
          'sphere.target': run.candidate, 'sphere.status': 'ready', 'sphere.error': null,
          'sphere.lastSyncedAt': new Date(), 'sphere.nextCheckAt': this.nextCheck(id, service.sphere.pollIntervalMinutes ?? 5),
          'sphere.migrated': counts.migrated, 'sphere.replaced': counts.replaced } });
        for (const changed of await this.repository.contracts({ 'synchronizationHistory.runId': String(run._id) })) {
          for (const key of contractCacheKeys(changed)) await container.resolve('cacheService').del(key);
        }
        await this.repository.updateRun({ _id: run._id }, { $set: { status: 'ready', finishedAt: new Date(), ...counts } });
        await this.invalidate(service);
        await this.cleanup(id, assertOwned);
        if (run.incorporatedVersion) {
          container.resolve('eventService').emitPricingCreatedMessage(service.name, run.candidate.version, service.organizationId);
        }
        // A poll can reapply the same target, including immediately after resume.
        if (service.sphere.target?.versionId !== run.candidate.versionId) {
          container.resolve('eventService').emitPricingActivatedMessage(service.name, run.candidate.version, service.organizationId);
        }
      } catch (error) {
        const message = (error as Error).message;
        await assertOwned();
        const status = applying ? 'applying' : /No valid|Incompatible|changed content/.test(message) ? 'blocked' : 'degraded';
        await this.repository.updateService({ _id: id }, { $set: { 'sphere.status': status, 'sphere.error': message,
          'sphere.lastCheckedAt': new Date(), 'sphere.nextCheckAt': this.nextCheck(id, service.sphere.pollIntervalMinutes ?? 5) } });
        if (run) await this.repository.updateRun({ _id: run._id }, { $set: { error: message } });
        await this.invalidate(service);
        if (!applying) await this.cleanup(id, assertOwned);
      }
    });
  }
  private async importVersion(service: any, version: SphereVersion): Promise<any> {
    const existing: any = await this.repository.pricing({ 'sphere.serviceId': String(service._id), 'sphere.versionId': version.versionId });
    if (existing) {
      if (existing.sphere.contentHash !== version.contentHash) throw new Error('An imported version changed content; publish a new SPHERE version');
      return existing;
    }
    const text = await this.client.yaml(service.sphere.pricingId, version.versionId, await this.apiKey(service));
    if (functionalHash(text) !== version.contentHash) throw new Error('SPHERE snapshot changed while downloading; retry');
    const parsed = retrievePricingFromText(text);
    if (parsed.version !== version.version || !sameSnapshotCreatedAt(parsed.createdAt, version.createdAt)) throw new Error(`Invalid SPHERE snapshot metadata: SPHERE lists version ${version.version} created ${version.createdAt}, the YAML says ${parsed.version} created ${new Date(parsed.createdAt).toISOString()}`);
    const data = parsePricingToSpacePricingObject(parsed);
    const errors = validatePricingData(data);
    if (errors.length) throw new Error(`Invalid pricing: ${errors.join(', ')}`);
    // Outside public/: snapshots are read only through GET .../pricings/{version}?format=yaml.
    const yamlPath = sphereSnapshotYamlPath(String(service._id), version.versionId);
    const file = pricingYamlFile(yamlPath);
    if (!file) throw new Error(`Invalid SPHERE snapshot path ${yamlPath}`);
    await fs.mkdir(path.dirname(file), { recursive: true });
    // Persist the parsed Pricing2Yaml model, not the remote source text. This
    // makes a confirmed legacy-syntax upgrade explicit and reproducible.
    await fs.writeFile(file, '', { flag: 'w' });
    try {
      writePricingToYaml(parsed, file);
      const saved = await this.repository.createPricing({ ...data, _serviceName: service.name, _organizationId: service.organizationId,
        yamlPath, sphere: { serviceId: String(service._id), pricingId: service.sphere.pricingId,
          permanentUrl: service.sphere.permanentUrl, ...version } });
      return await this.repository.pricing({ _id: saved._id });
    } catch (error) { await fs.rm(file, { force: true }); throw error; }
  }
  private async inspectSyntaxUpgrade(pricingId: string, version: SphereVersion, apiKey?: string): Promise<SyntaxUpgrade | undefined> {
    const text = await this.client.yaml(pricingId, version.versionId, apiKey);
    if (functionalHash(text) !== version.contentHash) throw new Error('SPHERE snapshot changed while downloading; retry');
    const source = yaml.load(text) as { syntaxVersion?: unknown };
    if (!source || typeof source !== 'object' || typeof source.syntaxVersion !== 'string') {
      throw new Error('SPHERE pricing has no valid Pricing2Yaml syntaxVersion');
    }
    const parsed = retrievePricingFromText(text);
    return source.syntaxVersion === parsed.syntaxVersion ? undefined : {
      versionId: version.versionId, from: source.syntaxVersion, to: parsed.syntaxVersion,
    };
  }
  private contracts(service: any): Promise<any[]> {
    return this.repository.contracts({ organizationId: service.organizationId, [`contractedServices.${service.name}`]: { $exists: true } }) as any;
  }
  private async prepareOne(service: any, local: any, contract: any) {
    const priorVersion = contract.contractedServices[service.name];
    const previous: any = await this.repository.pricing({ _serviceName: service.name, _organizationId: service.organizationId,
      version: escapeVersion(priorVersion) });
    if (!previous) throw new Error('Missing currently contracted pricing snapshot');
    const migrated = migrateSubscription(contract, service.name, local,
      subscription => isSubscriptionValidInPricing(service.name, subscription, local));
    const usage = migrateUsage(previous, local, contract.usageLevels?.[service.name]);
    return { ...migrated, usage, fromVersionId: previous.sphere?.versionId, fromVersion: previous.sphere?.version ?? resetEscapeVersion(priorVersion) };
  }
  private async prepare(service: any, local: any) {
    const entries = [];
    for (const contract of await this.contracts(service)) {
      if (contract.contractedServices[service.name] !== escapeVersion(local.version)) {
        await this.prepareOne(service, local, contract); entries.push({ contract });
      }
    }
    return entries;
  }
  private async applyContract(service: any, local: any, initial: any, run: any, assertOwned: () => Promise<void>) {
    let contract = initial;
    for (let attempt = 0; attempt < 20; attempt++) {
      if (!contract || contract.contractedServices?.[service.name] === escapeVersion(local.version)) return;
      const migrated = await this.prepareOne(service, local, contract);
      await assertOwned();
      const usagePath = `usageLevels.${service.name}`;
      const planPath = `subscriptionPlans.${service.name}`;
      const update: any = { $set: { [`contractedServices.${service.name}`]: escapeVersion(local.version),
        [`subscriptionAddOns.${service.name}`]: migrated.subscription.subscriptionAddOns[service.name] ?? {},
        [usagePath]: migrated.usage }, $push: { synchronizationHistory: {
          runId: String(run._id), service: service.name, pricingId: service.sphere.pricingId,
          fromVersion: migrated.fromVersion, toVersion: local.sphere.version,
          fromVersionId: migrated.fromVersionId, toVersionId: local.sphere.versionId, priorPlan: contract.subscriptionPlans?.[service.name],
          priorAddOns: contract.subscriptionAddOns?.[service.name] ?? {}, replaced: migrated.replaced, at: new Date(),
          reason: migrated.replaced ? 'invalid_subscription_cheapest_valid_public_plan' : 'policy_target_changed',
        } } };
      const plan = migrated.subscription.subscriptionPlans[service.name];
      if (plan) update.$set[planPath] = plan; else update.$unset = { [planPath]: '' };
      const result = await this.repository.updateContract({ _id: contract._id,
        contractedServices: contract.contractedServices, subscriptionPlans: contract.subscriptionPlans,
        subscriptionAddOns: contract.subscriptionAddOns,
        [usagePath]: contract.usageLevels?.[service.name] ?? { $exists: false } }, update);
      const occurredAt = new Date();
      if (result.modifiedCount) {
        await this.repository.updateRun({ _id: run._id }, { $inc: { migrated: 1, replaced: migrated.replaced ? 1 : 0 } });
        for (const key of contractCacheKeys(contract)) await container.resolve('cacheService').del(key);
        await this.emitNovated(contract._id, occurredAt);
        return;
      }
      contract = await this.repository.contract({ _id: contract._id });
    }
    throw new Error('Concurrent consumption prevented migration; progress retained for retry');
  }
  async cleanup(id: string, assertOwned: () => Promise<void> = async () => {}) {
    const service: any = await this.repository.service({ _id: id });
    if (!service || service.source !== 'sphere' || service.sphere.status === 'applying') return;
    const retained = new Set((await this.contracts(service)).map(c => c.contractedServices[service.name]));
    retained.add(escapeVersion(service.sphere.target.version));
    const copies: any[] = await this.repository.pricings({ 'sphere.serviceId': id });
    for (const copy of copies) {
      if (retained.has(copy.version)) continue;
      await assertOwned();
      if (await this.repository.contractExists({ organizationId: service.organizationId, [`contractedServices.${service.name}`]: escapeVersion(copy.version) })) continue;
      await this.repository.updateService({ _id: id }, { $unset: { [`activePricings.${escapeVersion(copy.version)}`]: '', [`archivedPricings.${escapeVersion(copy.version)}`]: '' } });
      await this.removeCopy(copy);
    }
    await this.invalidate(service);
  }
  async removeLinkedService(id: string, disable: boolean, assertOwned: () => Promise<void>) {
    const service: any = await this.repository.service({ _id: id });
    if (!service || service.source !== 'sphere') throw new Error('Linked service not found');
    if (service.sphere.status === 'applying') throw new Error('Synchronization is applying; retry after recovery');
    if (disable) {
      // Pausing never mutates contracts or runs retention cleanup: old versions stay referenced.
      await assertOwned();
      await this.repository.updateService({ _id: id }, { $set: { disabled: true } });
      await this.invalidate(service);
      await container.resolve('cacheService').del(`features.${service.organizationId}.*`);
      container.resolve('eventService').emitServiceDisabledMessage(service.name, service.organizationId);
      return true;
    }
    for (const contract of await this.contracts(service)) {
      await assertOwned();
      const update: any = { $unset: { [`contractedServices.${service.name}`]: '', [`subscriptionPlans.${service.name}`]: '',
        [`subscriptionAddOns.${service.name}`]: '', [`usageLevels.${service.name}`]: '' },
        $push: { synchronizationHistory: { service: service.name, pricingId: service.sphere.pricingId,
          fromVersion: resetEscapeVersion(contract.contractedServices[service.name]), reason: 'service_removed', at: new Date() } } };
      if (Object.keys(contract.contractedServices).length === 1) update.$set = { 'billingPeriod.endDate': new Date(), 'billingPeriod.autoRenew': false };
      const removed = await this.repository.updateContract({ _id: contract._id, contractedServices: contract.contractedServices }, update);
      const removedAt = new Date();
      for (const key of contractCacheKeys(contract)) await container.resolve('cacheService').del(key);
      if (removed?.modifiedCount) await this.emitNovated(contract._id, removedAt);
    }
    await assertOwned();
    if (await this.repository.contractExists({ organizationId: service.organizationId, [`contractedServices.${service.name}`]: { $exists: true } })) throw new Error('Contract binding changed; retry removal');
    for (const copy of await this.repository.pricings({ 'sphere.serviceId': id })) await this.removeCopy(copy);
    await this.repository.deleteService({ _id: id });
    await this.invalidate(service);
    return true;
  }
  /** Tell the contract's organization that synchronization changed its binding (`occurredAt`: when it was written). */
  private async emitNovated(contractId: unknown, occurredAt: Date) {
    try {
      const events = container.resolve('eventService');
      if (typeof events?.emitContractEvent !== 'function') return;
      const updated = await this.repository.contract({ _id: contractId });
      if (updated) events.emitContractEvent('CONTRACT_NOVATED', updated, { occurredAt });
    } catch (error) {
      console.error('Contract event could not be emitted', (error as Error).message);
    }
  }
  private async removeCopy(copy: any) {
    if (isSphereSnapshotYamlPath(copy.yamlPath)) removePricingYaml(copy.yamlPath);
    await this.repository.deletePricing({ _id: copy._id });
    await container.resolve('cacheService').del(`pricing.id.${copy._id}`);
  }
  private async invalidate(service: any) {
    await container.resolve('cacheService').del(`service.${service.organizationId}.${service.name}`);
  }
}
