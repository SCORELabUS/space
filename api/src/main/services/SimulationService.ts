import type { LeanContract } from '../types/models/Contract';
import type { LeanPricing } from '../types/models/Pricing';
import type { FeatureEvaluationResult } from '../types/models/FeatureEvaluation';
import { evaluateFeature } from '../utils/feature-evaluation/featureEvaluation';
import {
  flattenConfigurationsIntoPricingContext,
  flattenFeatureEvaluationsIntoEvaluationContext,
  flattenUsageLevelsIntoSubscriptionContext,
  getFeatureEvaluationExpressionsByService,
  mapSubscriptionsToConfigurationsByService,
} from '../utils/feature-evaluation/evaluationContextsManagement';
import { usageLimitCeiling } from '../utils/feature-evaluation/consumption';
import container from '../config/container';

export interface Scenario {
  service: string;
  version?: string;
  plan?: string;
  server?: boolean;
  addOns?: Record<string, number>;
  consumption?: Record<string, number>;
}
export function validScenario(body: Scenario) {
  const text = (v: unknown) => typeof v === 'string' && v.trim().length > 0 && v.length <= 200;
  return (
    text(body?.service) &&
    (body.version === undefined || text(body.version)) &&
    (body.plan === undefined || text(body.plan)) &&
    (body.server === undefined || typeof body.server === 'boolean') &&
    (body.addOns === undefined ||
      (body.addOns !== null &&
        typeof body.addOns === 'object' &&
        !Array.isArray(body.addOns) &&
        Object.entries(body.addOns).every(
          ([k, n]) => text(k) && Number.isSafeInteger(n) && n > 0
        ))) &&
    (body.consumption === undefined ||
      (body.consumption &&
        typeof body.consumption === 'object' &&
        !Array.isArray(body.consumption) &&
        Object.values(body.consumption).every(
          n => Number.isFinite(n) && n >= 0 && n <= Number.MAX_SAFE_INTEGER
        )))
  );
}

// The playground accepts data only. Limit stored rules to context lookups,
// literals and operators, without calls, assignments or executable statements.
export function supportedRule(expression?: string) {
  if (!expression || expression.length > 16384) return false;
  const token =
    /(?:pricingContext\['(?:features|usageLimits)'\]|subscriptionContext)\['[^'\\\r\n]+'\]|'(?:[^'\\\r\n]*)'|"(?:[^"\\\r\n]*)"|\d+(?:\.\d+)?|true|false|null|===?|!==?|>=|<=|&&|\|\||[!><+*%()?:\s/-]/y;
  let i = 0;
  while (i < expression.length) {
    token.lastIndex = i;
    if (!token.test(expression) || /^(?:\+\+|--|\/\/|\/\*)/.test(expression.slice(i, i + 2)))
      return false;
    i = token.lastIndex;
  }
  return true;
}

async function snapshot(
  contract: LeanContract,
  pricing: LeanPricing,
  scenario: Scenario,
  version: string,
  plan?: string,
  selection?: Record<string, number>
) {
  const name = scenario.service;
  const prefix = name.toLowerCase() + '-';
  const addOns = selection ?? contract.subscriptionAddOns?.[name] ?? {};
  if (selection) {
    const { subscriptionErrorsInPricing } = await import(
      '../controllers/validation/ContractValidation'
    );
    const issues = subscriptionErrorsInPricing(
      name,
      {
        contractedServices: { [name]: version },
        subscriptionPlans: plan ? { [name]: plan } : {},
        subscriptionAddOns: { [name]: selection },
      },
      pricing,
      {
        rejectPrivate: true,
        previousPlan: contract.subscriptionPlans?.[name],
        previousAddOns: contract.subscriptionAddOns?.[name],
      }
    );
    if (issues.length) throw new Error('Invalid selection');
  }
  if (Object.keys(addOns).some(k => addOns[k] > 0 && !Object.hasOwn(pricing.addOns ?? {}, k)))
    throw new Error('Invalid selection');
  const pricings = { [name]: pricing };
  const config = mapSubscriptionsToConfigurationsByService({ [name]: { plan, addOns } }, pricings);
  const pricingContext = flattenConfigurationsIntoPricingContext(config);
  const expressions = flattenFeatureEvaluationsIntoEvaluationContext(
    getFeatureEvaluationExpressionsByService(pricings, !!scenario.server)
  );
  const usage = structuredClone(contract.usageLevels?.[name] ?? {});
  for (const level of Object.values(usage)) {
    if (level.resetTimeStamp && +new Date(level.resetTimeStamp) < Date.now()) level.consumed = 0;
  }
  const context = flattenUsageLevelsIntoSubscriptionContext({ [name]: usage });
  const expected = Object.fromEntries(
    Object.keys(context).map(key => [key, scenario.consumption?.[key.slice(prefix.length)] ?? 0])
  );
  const limits = Object.keys(context).map(key => ({
    name: key.slice(prefix.length),
    limit: usageLimitCeiling(pricingContext.usageLimits[key]),
    used: context[key],
    requested: expected[key],
    projected: context[key] + expected[key],
  }));
  const decisions = [];
  for (const feature of Object.keys(pricing.features)) {
    const key = prefix + feature;
    if (!supportedRule(expressions[key])) {
      decisions.push({ feature, allowed: false, exceeded: [], reason: 'Unavailable' });
      continue;
    }
    // Deliberately omit userId and organizationId. Only evaluate the in-memory snapshot.
    const result = (await evaluateFeature(key, pricingContext, context, expressions, {
      simple: false,
    })) as FeatureEvaluationResult;
    const related = limits.filter(l => Object.hasOwn(result.used ?? {}, prefix + l.name));
    const exceeded = related
      .filter(l => l.requested > 0 && l.limit != null && l.projected > l.limit)
      .map(l => l.name);
    const allowed = !result.error && result.eval && !exceeded.length;
    decisions.push({
      feature,
      allowed,
      exceeded,
      reason: result.error
        ? 'Unavailable'
        : !result.eval
          ? 'Pricing rule'
          : exceeded.length
            ? 'Quota exceeded'
            : 'Allowed',
    });
  }
  return { version, plan, limits, decisions };
}

export async function simulate(organizationId: string, userId: string, scenario: Scenario) {
  const contract: LeanContract = await container
    .resolve('contractService')
    .show(userId, organizationId);
  const name = scenario.service;
  if (!Object.hasOwn(contract.contractedServices, name)) return null;
  if (
    Object.keys(scenario.consumption ?? {}).some(
      k => !Object.hasOwn(contract.usageLevels?.[name] ?? {}, k)
    )
  ) {
    throw new Error('Invalid selection');
  }
  const service = container.resolve('serviceService');
  const dormant = await service.dormantServices([name], organizationId);
  const version = contract.contractedServices[name];
  const plan = contract.subscriptionPlans?.[name];
  const currentPricing = await service.showPricing(name, version, organizationId);
  const current = await snapshot(contract, currentPricing, scenario, version, plan);
  const target = scenario.version ?? version;
  const proposed =
    scenario.version || scenario.plan || scenario.addOns
      ? await snapshot(
          contract,
          target === version
            ? currentPricing
            : await service.showPricing(name, target, organizationId),
          scenario,
          target,
          scenario.plan ?? plan,
          scenario.addOns
        )
      : null;
  const now = Date.now();
  const status = dormant[name.toLowerCase()]
    ? 'Service unavailable'
    : now < +new Date(contract.billingPeriod.startDate)
      ? 'Not started'
      : now > +new Date(contract.billingPeriod.endDate)
        ? contract.billingPeriod.autoRenew
          ? 'Renewal pending'
          : 'Expired'
        : 'Active';
  const grants = (s: typeof current) => s.decisions.filter(d => d.allowed).map(d => d.feature);
  const original = new Set(grants(current));
  const next = new Set(proposed ? grants(proposed) : []);
  const unknown = new Set(
    [...current.decisions, ...(proposed?.decisions ?? [])]
      .filter(d => d.reason === 'Unavailable')
      .map(d => d.feature)
  );
  const lost = proposed ? [...original].filter(f => !next.has(f) && !unknown.has(f)) : [];
  const gained = proposed ? [...next].filter(f => !original.has(f) && !unknown.has(f)) : [];
  return { status, current, proposed, lost, gained };
}
