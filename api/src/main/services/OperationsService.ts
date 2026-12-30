import type OperationsRepository from '../repositories/mongoose/OperationsRepository';

export default class OperationsService {
  private repository: OperationsRepository;
  private pending = new Set<Promise<void>>();
  constructor({ operationsRepository }: { operationsRepository: OperationsRepository }) {
    this.repository = operationsRepository;
  }
  private track(task: Promise<void>) {
    this.pending.add(task);
    void task
      .catch(() => console.warn('Workspace activity could not be recorded.'))
      .finally(() => this.pending.delete(task));
  }
  async drain() {
    await Promise.allSettled(this.pending);
  }
  log(organizationId: string, actor: string, action: string, resource: string) {
    this.track(this.repository.log(organizationId, actor, action, resource.slice(0, 200)));
  }
  count(organizationId: string, decisions: Record<string, boolean>) {
    if (Object.keys(decisions).length) this.track(this.repository.count(organizationId, decisions));
  }
  // Share detection across viewers, never their receipts or management audit data.
  private scans = new Map<string, ReturnType<OperationsService['detect']>>();
  private async detect(id: string) {
    const alerts = await this.alerts(id, new Date(), true);
    const keys = alerts.map(a =>
      JSON.stringify(
        'used' in a
          ? [
              a.kind,
              a.target,
              a.service,
              a.name,
              a.limit,
              a.used >= a.limit ? 100 : a.used >= 0.9 * a.limit ? 90 : 75,
            ]
          : [a.kind, a.target, a.date]
      )
    );
    const records = await this.repository.reconcile(id, keys);
    return alerts
      .map((a, i) => ({ ...a, ...records[i] }))
      .sort((a, b) => +b.detectedAt - +a.detectedAt);
  }
  async inbox(id: string, user: string) {
    let scan = this.scans.get(id);
    if (!scan) {
      scan = this.detect(id);
      this.scans.set(id, scan);
      void scan.then(
        () => setTimeout(() => this.scans.delete(id), 30000).unref(),
        () => this.scans.delete(id)
      );
    }
    const alerts = await scan;
    const read = await this.repository.receipts(id, user);
    return alerts.map(a => ({ ...a, read: read.has(a.id) }));
  }
  markRead(id: string, user: string, ids: string[]) {
    return this.repository.markRead(id, user, ids);
  }
  private async quotas(id: string, now: Date) {
    const { default: container } = await import('../config/container');
    const { subscriptionLimits } = await import('./ContractService');
    const versions = new Map<string, import('../types/models/Pricing').LeanPricing | null>();
    const alerts = [];
    for await (const row of this.repository.active(id, now)) {
      for (const [service, levels] of Object.entries(row.usageLevels ?? {})) {
        const version = row.contractedServices?.[service];
        if (!version) continue;
        const key = JSON.stringify([service, version]);
        if (!versions.has(key))
          versions.set(
            key,
            await container
              .resolve('serviceService')
              .showPricing(service, version, id)
              .catch(() => null)
          );
        const pricing = versions.get(key);
        if (!pricing) continue;
        const selected = row.subscriptionAddOns?.[service] ?? {};
        if (Object.keys(selected).some(k => selected[k] > 0 && !pricing.addOns?.[k])) continue;
        const limits = subscriptionLimits(pricing, row.subscriptionPlans?.[service], selected);
        for (const [name, level] of Object.entries(levels)) {
          if (level.resetTimeStamp && level.resetTimeStamp < now) continue;
          const limit = limits[name];
          if (typeof limit !== 'number' || limit <= 0 || !(level.consumed >= 0.75 * limit))
            continue;
          alerts.push({
            kind: 'quota',
            target: row.userContact?.userId,
            service,
            name,
            used: level.consumed,
            limit,
          });
          if (alerts.length > 50) {
            alerts.sort((a, b) => b.used / b.limit - a.used / a.limit);
            alerts.pop();
          }
        }
      }
    }
    return alerts.sort((a, b) => b.used / b.limit - a.used / a.limit);
  }

  private async alerts(id: string, now: Date, quotas: boolean) {
    const { services, expiring } = await this.repository.conditions(id, now);
    return [
      ...services.map(s => ({ kind: 'sync', target: s.name, date: null })),
      ...(quotas ? await this.quotas(id, now) : []),
      ...expiring.map(c => ({
        kind: 'expiry',
        target: c.userContact?.userId,
        date: c.billingPeriod?.endDate,
      })),
    ];
  }

  async snapshot(id: string, manager: boolean, quotas = false) {
    const now = new Date();
    const since = new Date(Math.floor(+now / 86400000) * 86400000 - 6 * 86400000);
    const [{ audit, decisions }, alerts] = await Promise.all([
      this.repository.history(id, manager, since),
      this.alerts(id, now, quotas),
    ]);
    const days = Array.from({ length: 7 }, (_, i) => ({
      date: new Date(+since + i * 86400000).toISOString().slice(0, 10),
      allowed: 0,
      denied: 0,
    }));
    const features = new Map<string, { feature: string; allowed: number; denied: number }>();
    for (const row of decisions) {
      if (!row.feature || !row.day) continue;
      const day = days[(+row.day - +since) / 86400000];
      if (!day) continue;
      const feature = features.get(row.feature) ?? { feature: row.feature, allowed: 0, denied: 0 };
      for (const item of [feature, day]) {
        item.allowed += row.allowed ?? 0;
        item.denied += row.denied ?? 0;
      }
      features.set(row.feature, feature);
    }
    return {
      audit,
      alerts,
      days,
      features: [...features.values()].sort((a, b) => b.allowed + b.denied - a.allowed - a.denied),
    };
  }
}
