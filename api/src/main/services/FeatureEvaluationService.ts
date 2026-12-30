import { executeIdempotentAction, consumptionEvaluation } from './idempotentActions';
import { currentIdempotencyExecution } from './idempotencyExecution';
import { isAfter } from 'date-fns';
import { decodeJwt } from 'jose';
import container from '../config/container';
import ServiceRepository from '../repositories/mongoose/ServiceRepository';
import { LeanContract } from '../types/models/Contract';
import {
  ConsumptionRevertResult,
  DetailedFeatureEvaluation,
  FeatureEvalQueryParams,
  FeatureEvaluationResult,
  FeatureIndexQueryParams,
  LeanFeature,
  PricingContext,
  SimpleFeatureEvaluation,
  SingleFeatureEvalQueryParams,
  SubscriptionContext,
} from '../types/models/FeatureEvaluation';
import { LeanPricing } from '../types/models/Pricing';
import {
  flattenConfigurationsIntoPricingContext,
  flattenFeatureEvaluationsIntoEvaluationContext,
  flattenUsageLevelsIntoSubscriptionContext,
  getFeatureEvaluationExpressionsByService,
  getUserSubscriptionsFromContract,
  mapSubscriptionsToConfigurationsByService,
} from '../utils/feature-evaluation/evaluationContextsManagement';
import {
  ConsumptionRetryError,
  evaluateAllFeatures,
  evaluateFeature,
} from '../utils/feature-evaluation/featureEvaluation';
import ContractService from './ContractService';
import ServiceService, { DormantReason, dormantServiceMessage } from './ServiceService';
import { PricingTokenSubscription, generateTokenFromEvalResult } from '../utils/jwt';
import { isSignedWithCurrentPricingTokenKey } from '../utils/pricingTokenKeys';
import { computeContractVersion } from '../utils/contracts/version';
import { escapeVersion } from '../utils/helpers';
import CacheService from './CacheService';
import { contractCacheKey, featuresCacheKey } from '../utils/contracts/cacheKeys';
import { withoutServices } from '../utils/contracts/helpers';

class FeatureEvaluationService {
  private readonly serviceService: ServiceService;
  private readonly serviceRepository: ServiceRepository;
  private readonly contractService: ContractService;
  private readonly cacheService: CacheService;

  constructor() {
    this.serviceRepository = container.resolve('serviceRepository');
    this.serviceService = container.resolve('serviceService');
    this.contractService = container.resolve('contractService');
    this.cacheService = container.resolve('cacheService');
  }

  async index(queryParams: FeatureIndexQueryParams, organizationId: string): Promise<LeanFeature[]> {
    const {
      featureName,
      serviceName,
      pricingVersion,
      page = 1,
      offset = 0,
      limit = 20,
      sort = 'serviceName',
      order = 'asc',
      show = 'active',
    } = queryParams || {};

    // Step 1: Generate an object that clasifies pricing details by version and service (i.e. Record<string, Record<string, LeanPricing>>)
    const pricings = await this._getPricingsToReturn(show, organizationId);

    // Step 2: Parse pricings to a list of features
    const features: LeanFeature[] = this._parsePricingsToFeatures(
      pricings,
      featureName,
      serviceName,
      pricingVersion
    );

    // Step 3: Sort features based on the sort and order parameters
    this._sortFeatures(features, sort, order);

    const startIndex = offset === 0 ? (page - 1) * limit : offset;
    const paginatedFeatures = features.slice(startIndex, startIndex + limit);

    return paginatedFeatures;
  }

  async eval(
    userId: string,
    reqOrg: any,
    options: FeatureEvalQueryParams,
    onDecision?: (decisions: Record<string,boolean>) => void
  ): Promise<
    | SimpleFeatureEvaluation
    | DetailedFeatureEvaluation
    | {
        pricingContext: PricingContext;
        subscriptionContext: SubscriptionContext;
        result: SimpleFeatureEvaluation | DetailedFeatureEvaluation;
        contract: LeanContract;
        dormantServices: Record<string, DormantReason>;
      }
  > {

    // Step 1: Retrieve contexts
    const { subscriptionContext, pricingContext, evaluationContext, contract, dormantServices } =
      await this._retrieveContextsByUserId(userId, options.server, reqOrg);

    // Step 2: Perform the evaluation
    const evaluationResults = await evaluateAllFeatures(
      pricingContext,
      subscriptionContext,
      evaluationContext,
      !options.details,
      onDecision
    );

    await this.cacheService.set(featuresCacheKey(contract.organizationId, userId, 'eval', options.server), evaluationResults, 3600, true); // Cache for 1 hour

    // Step 3: Return appropriate response based on options
    return options.returnContexts
      ? {
          pricingContext,
          subscriptionContext,
          result: evaluationResults,
          contract,
          dormantServices,
        }
      : evaluationResults;
  }

  async generatePricingToken(userId: string, reqOrg: any, options: { server: boolean }): Promise<string> {
    // Resolve the contract within the caller's organization before anything
    // cached under this userId is returned.
    const contract = await this.contractService.show(userId, reqOrg.id);

    const tokenKey = featuresCacheKey(contract.organizationId, userId, 'pricingToken', options.server);
    const cachedToken = await this.cacheService.get(tokenKey);

    // Re-issue cached tokens after a signing-key rotation as well as a pause/resume.
    if (cachedToken && (await isSignedWithCurrentPricingTokenKey(cachedToken))) {
      // An evaluation started before a pause/resume may finish after its cache
      // invalidation. Recheck availability before reusing that late token.
      const dormant = Object.keys(await this.serviceService.dormantServices(
        Object.keys(contract.contractedServices ?? {}), contract.organizationId
      )).sort();
      try {
        const claim = decodeJwt(cachedToken).dormantServices;
        const cachedDormant = claim === undefined ? [] : claim;
        if (Array.isArray(cachedDormant) && cachedDormant.every(service => typeof service === 'string') &&
            JSON.stringify([...cachedDormant].sort()) === JSON.stringify(dormant)) {
          return cachedToken;
        }
      } catch {
        // Invalid cached payloads are regenerated rather than served.
      }
    }

    const result = (await this.eval(userId, reqOrg, {
      details: true,
      server: options.server,
      returnContexts: true,
    })) as {
      pricingContext: PricingContext;
      subscriptionContext: SubscriptionContext;
      result: DetailedFeatureEvaluation;
      contract: LeanContract;
      dormantServices: Record<string, DormantReason>;
    };

    // The contract the contexts were built from (after a renewal, if any), so
    // the claim always matches the features of the token. A second read could
    // see a novation made in between. Pricing versions are unescaped.
    const evaluated = result.contract;
    const subscription: PricingTokenSubscription = {
      contractedServices: { ...evaluated.contractedServices },
      subscriptionPlans: { ...(evaluated.subscriptionPlans ?? {}) },
      subscriptionAddOns: { ...(evaluated.subscriptionAddOns ?? {}) },
      contractVersion: computeContractVersion(evaluated),
    };

    // Services of the contract whose features are left out (see `_retrieveContextsByUserId`).
    const dormant = Object.keys(result.dormantServices);

    const token = await generateTokenFromEvalResult(
      contract.userContact.userId,
      result.pricingContext,
      result.subscriptionContext,
      result.result,
      subscription,
      evaluated.organizationId,
      dormant
    );

    await this.cacheService.set(tokenKey, token, 3600, true);

    return token;
  }

  async evalFeature(
    userId: string,
    featureId: string,
    expectedConsumption: Record<string, number>,
    reqOrg: any,
    options: SingleFeatureEvalQueryParams
  ): Promise<boolean | FeatureEvaluationResult | ConsumptionRevertResult> {
    const prepared = currentIdempotencyExecution()?.record.plan;
    if (prepared && ['consume', 'revert'].includes(prepared.kind)) {
      const result = await executeIdempotentAction(prepared);
      if (prepared.kind !== 'consume' || result.status !== 'changed') return prepared.kind === 'consume' ? consumptionEvaluation(prepared, result) : result ?? true;
    }
    // Resolve the contract within the caller's organization before anything
    // cached under this userId is returned.
    const { organizationId } = await this.contractService.show(userId, reqOrg.id);
    const evaluationKey = featuresCacheKey(organizationId, userId, `eval.${featureId}`, options.server);

    await Promise.all([
      this.cacheService.del(featuresCacheKey(organizationId, userId, 'pricingToken')),
      this.cacheService.del(featuresCacheKey(organizationId, userId, 'pricingToken', true)),
    ]);

    if (options.revert) {
      // As before: the contract is checked (expired, renewals) before reverting.
      // A revert on a dormant service is refused by `revertConsumption` and
      // `_revertExpectedConsumption`, before the consumption is claimed.
      // A revert that skipped usage levels (gone from their service) says so.
      await this._retrieveContextsByUserId(userId, options.server, reqOrg);
      const reverted = options.consumptionId
        ? await this.contractService.revertConsumption(userId, featureId, options.consumptionId, reqOrg.id)
        : // Deprecated: the oldest (or latest) recent consumption of the feature.
          await this.contractService._revertExpectedConsumption(userId, featureId, options.latest, reqOrg.id);
      return reverted ?? true;
    }

    // A consumption is only written to the subscription it was evaluated
    // against. When that changed in between (a novation, a renewal), evaluate
    // again on the stored contract; this is rare, so a few attempts suffice.
    for (let attempt = 1; ; attempt++) {
      // Step 1: Retrieve contexts
      const { subscriptionContext, pricingContext, evaluationContext, contract, dormantServices } =
        await this._retrieveContextsByUserId(userId, options.server, reqOrg);

      // A feature of a dormant service is not available, and nothing is
      // consumed: no usage level is incremented and no consumption recorded.
      const dormant =
        pricingContext.features[featureId] === undefined
          ? Object.entries(dormantServices).find(([service]) => featureId.toLowerCase().startsWith(`${service}-`))
          : undefined;
      if (dormant) {
        const [service, reason] = dormant;
        return { eval: false, limit: null, used: null, error: { code: reason, message: dormantServiceMessage(service, reason) } };
      }

      // Cache invalidation can race an in-flight evaluation. Availability is
      // authoritative even when an older result was written back afterwards.
      const evaluation = await this.cacheService.get(evaluationKey);
      if (evaluation && !expectedConsumption) {
        return evaluation as FeatureEvaluationResult;
      }

      try {
        // Step 2: Perform the evaluation
        const evaluationResults = await evaluateFeature(
          featureId,
          pricingContext,
          subscriptionContext,
          evaluationContext,
          {
            simple: false,
            expectedConsumption: expectedConsumption,
            userId: userId,
            organizationId: reqOrg.id,
            contract,
          }
        );
        if (!(evaluationResults as FeatureEvaluationResult).limit) {
          await this.cacheService.set(
            evaluationKey,
            evaluationResults,
            3600,
            true
          );
        }
        // Step 3: Return appropriate response based on options
        return evaluationResults as FeatureEvaluationResult;
      } catch (error) {
        if (!(error instanceof ConsumptionRetryError) || attempt >= 3) throw error;
        // The cached contract may be the stale one.
        await this.cacheService.del(contractCacheKey(organizationId, userId));
      }
    }
  }

  async _getPricingsByContract(contract: LeanContract, reqOrg: any): Promise<Record<string, LeanPricing>> {
    const pricingsToReturn: Record<string, LeanPricing> = {};

    // Parallelize pricing retrieval per service (showPricing may fetch remote URLs)
    const serviceNames = Object.keys(contract.contractedServices);
    const pricingPromises = serviceNames.map(async (serviceName) => {
      const pricingVersion = escapeVersion(contract.contractedServices[serviceName]);
      const pricing = await this.serviceService.showPricing(serviceName, pricingVersion, reqOrg.id);
      if (!pricing) {
        throw new Error(
          `Pricing version ${pricingVersion} for service ${serviceName} not found in organization ${reqOrg.name}`
        );
      }
      return { serviceName, pricing };
    });

    const pricingResults = await Promise.all(pricingPromises);
    for (const { serviceName, pricing } of pricingResults) {
      pricingsToReturn[serviceName] = pricing;
    }

    return pricingsToReturn;
  }

  _parsePricingsToFeatures(
    pricings: Record<string, Record<string, LeanPricing>>,
    featureName?: string,
    serviceName?: string,
    pricingVersion?: string
  ): LeanFeature[] {
    const features = [];

    for (const pricingServiceName in pricings) {
      const shouldAddService =
        !serviceName || serviceName.toLowerCase().includes(serviceName.toLowerCase());

      if (!shouldAddService) {
        continue;
      }

      for (const version in pricings[pricingServiceName]) {
        const shouldAddVersion =
          !pricingVersion || version.toLowerCase().includes(pricingVersion.toLowerCase());

        if (!shouldAddVersion) {
          continue;
        }

        for (const feature of Object.values(pricings[pricingServiceName][version].features)) {
          const shouldAddFeature =
            !featureName || feature.name.toLowerCase().includes(featureName.toLowerCase());

          if (!shouldAddFeature) {
            continue;
          }

          const featureToAdd: LeanFeature = {
            info: feature,
            service: pricingServiceName,
            pricingVersion: version,
          };

          features.push(featureToAdd);
        }
      }
    }

    return features;
  }

  _sortFeatures(
    features: LeanFeature[],
    sort: 'featureName' | 'serviceName',
    order: 'asc' | 'desc'
  ): void {
    if (sort === 'featureName') {
      features.sort((a, b) => {
        const featureA = a.info.name.toLowerCase();
        const featureB = b.info.name.toLowerCase();
        if (featureA < featureB) {
          return order === 'asc' ? -1 : 1;
        }
        if (featureA > featureB) {
          return order === 'asc' ? 1 : -1;
        }
        return 0;
      });
    } else if (sort === 'serviceName') {
      features.sort((a, b) => {
        const serviceA = a.service.toLowerCase();
        const serviceB = b.service.toLowerCase();
        if (serviceA < serviceB) {
          return order === 'asc' ? -1 : 1;
        }
        if (serviceA > serviceB) {
          return order === 'asc' ? 1 : -1;
        }
        return 0;
      });
    }
  }

  async _getPricingsToReturn(
    show: 'active' | 'archived' | 'all',
    organizationId: string
  ): Promise<Record<string, Record<string, LeanPricing>>> {
    const pricingsToReturn: Record<string, Record<string, LeanPricing>> = {};

  // Step 1: Return all services (only fields required to build pricings map)
  const services = await this.serviceRepository.findAllNoQueries(organizationId, false, { name: 1, activePricings: 1, archivedPricings: 1 });

    if (!services) {
      return {};
    }

    for (const service of services) {
      const serviceName = service.name;
      pricingsToReturn[serviceName] = {};

      // Step 2: Given the show parameter, discover all pricings that must be identified by id, and do the same for url
      const pricingsWithIdToCheck: string[] = [];
      const pricingsWithUrlToCheck: string[] = [];

      if (show === 'active' || show === 'all') {
        for (const [version, pricing] of service.activePricings) {
          if (pricing.id) {
            pricingsWithIdToCheck.push(version);
          }
          if (pricing.url) {
            pricingsWithUrlToCheck.push(version);
          }
        }
      }

      if ((show === 'archived' || show === 'all') && service.archivedPricings) {
        for (const [version, pricing] of service.archivedPricings) {
          if (pricing.id) {
            pricingsWithIdToCheck.push(version);
          }
          if (pricing.url) {
            pricingsWithUrlToCheck.push(version);
          }
        }
      }

      // Step 3: For each group (id and url) parse the versions to actual ExpectedPricingType objects
      let pricingsWithId = await this.serviceRepository.findPricingsByServiceName(
        serviceName,
        pricingsWithIdToCheck,
        organizationId
      );
      pricingsWithId ??= [];

      for (const pricing of pricingsWithId) {
        pricingsToReturn[serviceName][pricing.version] = pricing;
      }

      // Fetch all remote pricings for this service in parallel with limited concurrency
      const urlVersions = pricingsWithUrlToCheck.map((version) => ({
        version,
        url: (service.activePricings.get(version) ?? service.archivedPricings!.get(version))!.url,
      }));

      const concurrency = 8;
      for (let j = 0; j < urlVersions.length; j += concurrency) {
        const batch = urlVersions.slice(j, j + concurrency);
        const batchResults = await Promise.all(
          batch.map(async ({ version, url }) => {
            // Try cache first
            let pricing = await this.cacheService.get(`pricing.url.${url}`);
            if (!pricing) {
              if (!url) {
                throw new Error(`Pricing version ${version} for service ${serviceName} does not have a valid URL`);
              }
              pricing = await this.serviceService._getPricingFromUrl(url);
              try {
                await this.cacheService.set(`pricing.url.${url}`, pricing, 3600, true);
              } catch (err) {
                // Don't fail the pricing retrieval if cache set fails. Log for debugging.
                console.debug('Cache set failed for pricing.url.' + url, err);
              }
            }
            return { version, pricing };
          })
        );

        for (const { version, pricing } of batchResults) {
          pricingsToReturn[serviceName][version] = pricing;
        }
      }
    }

    return pricingsToReturn;
  }

  async _retrieveContextsByUserId(
    userId: string,
    server: boolean = false,
    reqOrg: any
  ): Promise<{
    subscriptionContext: SubscriptionContext;
    pricingContext: PricingContext;
    evaluationContext: Record<string, string>;
    /** The contract the contexts were built from. */
    contract: LeanContract;
    /** Services of the contract that are dormant (lowercased), left out of the contexts. */
    dormantServices: Record<string, DormantReason>;
  }> {
    // Step 1.1: Retrieve the user contract, within the caller's organization
    let contract: LeanContract = await this.contractService.show(userId, reqOrg.id);

    // Step 1.2: Check if the user's contract has expired and if it can be renewed
    const isContractExpired = isAfter(new Date(), contract.billingPeriod.endDate);

    if (isContractExpired && !contract.billingPeriod.autoRenew) {
      throw new Error(
        'Invalid subscription: Your susbcription has expired and it is not set to renew automatically. To continue accessing the features, please purchase any subscription.'
      );
    } else if (isContractExpired) {
      contract = await this.contractService.renew(userId, reqOrg.id);
    }

    // Step 1.3: Services of the contract that are disabled (or gone) are
    // dormant: their features are left out and their usage levels are kept as
    // they are, so that everything is there again when the service is enabled.
    // The rest of the contract is evaluated normally.
    const dormantServices = await this.serviceService.dormantServices(
      Object.keys(contract.contractedServices ?? {}),
      contract.organizationId
    );

    // Step 1.4: Reset all expired renewable usage levels (of services that are not dormant)
    const usageLevelsToRenew = [];

    for (const serviceName in contract.usageLevels) {
      if (dormantServices[serviceName.toLowerCase()]) continue;
      const usageLevels = contract.usageLevels[serviceName];
      for (const level in usageLevels) {
        const usageLevel = usageLevels[level];
        if (usageLevel.resetTimeStamp && isAfter(new Date(), usageLevel.resetTimeStamp)) {
          usageLevelsToRenew.push(`${serviceName}-${level}`);
          this.cacheService.del(contractCacheKey(contract.organizationId, userId));
        }
      }
    }

    if (usageLevelsToRenew.length > 0) {
      contract = await this.contractService._resetRenewableUsageLevels(
        contract,
        usageLevelsToRenew,
        reqOrg.id
      );
    }

    const live = withoutServices(contract, Object.keys(dormantServices));

    // Step 1.5: Build the subscription context
    const subscriptionContext: SubscriptionContext = flattenUsageLevelsIntoSubscriptionContext(
      live.usageLevels
    );

    // Step 2.1: Retrieve all pricings to which the user is subscribed
    const userPricings = await this._getPricingsByContract(live, reqOrg);

    // Step 2.2: Get User Subscriptions
    const userSubscriptionByService: Record<
      string,
      { plan?: string; addOns?: Record<string, number> }
    > = getUserSubscriptionsFromContract(live);

    // Step 2.3: Build user configurations by service using the information of subscriptions and pricings
    const userConfigurationsByService: Record<string, PricingContext> =
      mapSubscriptionsToConfigurationsByService(userSubscriptionByService, userPricings);

    // Step 2.4: Build de pricing context
    const pricingContext: PricingContext = flattenConfigurationsIntoPricingContext(
      userConfigurationsByService
    );

    // Step 3.1: Create a map containing the evaluation expression to consider for each feature
    const evaluationExpressionsByService: Record<
      string,
      Record<string, string>
    > = getFeatureEvaluationExpressionsByService(userPricings, server ?? false);

    // Step 3.2: Build the evaluation context
    const evaluationContext: Record<string, string> =
      flattenFeatureEvaluationsIntoEvaluationContext(evaluationExpressionsByService);

    return { subscriptionContext, pricingContext, evaluationContext, contract, dormantServices };
  }
}

export default FeatureEvaluationService;
