import type { ServiceSubscription, Subscription } from '../types/Subscription';

export function contractId(contract: Subscription) {
  return contract.userId || contract.userContact.userId || contract.userContact.username;
}

export function contactName({ userContact: contact }: Subscription) {
  return [contact.firstName, contact.lastName].filter(Boolean).join(' ') || contact.username;
}

export function inForce(contract: Subscription, now = Date.now()) {
  const period = contract.billingPeriod;
  if (!period) return !!contract.active;
  return Date.parse(period.startDate ?? '') <= now && Date.parse(period.endDate ?? '') >= now;
}

// The API stores versions, plans and add-ons in parallel maps. Some clients also send services[].
export function subscriptions(contract: Subscription): ServiceSubscription[] {
  const services = new Map(contract.services?.map(item => [item.serviceName, item]));
  const names = new Set([
    ...services.keys(),
    ...Object.keys(contract.contractedServices ?? {}),
    ...Object.keys(contract.subscriptionPlans ?? {}),
    ...Object.keys(contract.subscriptionAddOns ?? {}),
  ]);
  return Array.from(names, serviceName => {
    const item = services.get(serviceName);
    return {
      serviceName,
      pricingVersion: String(
        item?.pricingVersion ?? contract.contractedServices?.[serviceName] ?? ''
      ).replace(/_/g, '.'),
      subscriptionPlan: item?.subscriptionPlan ?? contract.subscriptionPlans?.[serviceName],
      subscriptionAddOns: item?.subscriptionAddOns ?? contract.subscriptionAddOns?.[serviceName],
    };
  });
}

const filterKeys = ['search', 'service', 'version', 'status', 'plan', 'addOn'] as const;
export type ContractFilters = Partial<Record<(typeof filterKeys)[number], string>>;
export const pageSizes = [10, 25, 50, 100];

export function contractQuery(params: URLSearchParams) {
  const filters: ContractFilters = {};
  for (const key of filterKeys) {
    const value = params.get(key)?.trim();
    if (key === 'status' && value !== 'active' && value !== 'inactive') continue;
    if (value) filters[key] = value;
  }
  const page = Number(params.get('page'));
  return {
    filters,
    page: Number.isSafeInteger(page) && page > 0 ? page : 1,
    limit: pageSizes.find(n => n === Number(params.get('limit'))) ?? pageSizes[0],
    analysis: params.get('view') === 'analysis',
  };
}

export function matchesSubscription(item: ServiceSubscription, filters: ContractFilters) {
  const lower = (s?: string) => (s ?? '').toLowerCase();
  return (
    (!filters.service || lower(item.serviceName) === lower(filters.service)) &&
    (!filters.version || item.pricingVersion === filters.version.replace(/_/g, '.')) &&
    (!filters.plan || lower(item.subscriptionPlan).includes(lower(filters.plan))) &&
    (!filters.addOn ||
      Object.keys(item.subscriptionAddOns ?? {}).some(name =>
        lower(name).includes(lower(filters.addOn))
      ))
  );
}

export function breakdown(now = Date.now()) {
  const today = Math.floor(now / 86400000) * 86400000;
  return {
    now,
    active: 0,
    renewing: 0,
    subscriptions: 0,
    withAddOns: 0,
    units: 0,
    periods: Array.from({ length: 28 }, (_, i) => ({
      date: new Date(today + i * 86400000).toISOString().slice(0, 10),
      automatic: 0,
      manual: 0,
      unknown: 0,
    })),
    services: new Map<string, Map<string, number>>(),
    plans: new Map<string, number>(),
    addons: new Map<string, Map<string, number>>(),
  };
}

// Accumulate one page at a time so the analysis never keeps all contracts in memory.
export function countSubscriptions(
  result: ReturnType<typeof breakdown>,
  contracts: Subscription[],
  filters: ContractFilters
) {
  for (const contract of contracts) {
    if (inForce(contract, result.now)) {
      result.active++;
      const period = contract.billingPeriod;
      const auto = period?.autoRenewal ?? period?.autoRenew;
      if (auto) result.renewing++;
      const end = Date.parse(period?.endDate ?? '');
      const day = result.periods[Math.floor(end / 86400000) - Math.floor(result.now / 86400000)];
      if (day) day[auto == null ? 'unknown' : auto ? 'automatic' : 'manual']++;
    }
    let withAddOns = false;
    for (const item of subscriptions(contract)) {
      if (!matchesSubscription(item, filters)) continue;
      const plan = item.subscriptionPlan?.trim().toUpperCase() || 'NO PLAN';
      result.subscriptions++;
      const servicePlans = result.services.get(item.serviceName) ?? new Map<string, number>();
      servicePlans.set(plan, (servicePlans.get(plan) ?? 0) + 1);
      result.services.set(item.serviceName, servicePlans);
      result.plans.set(plan, (result.plans.get(plan) ?? 0) + 1);
      for (const [addon, units] of Object.entries(item.subscriptionAddOns ?? {})) {
        if (units > 0) {
          withAddOns = true;
          result.units += Number(units);
        }
        const plans = result.addons.get(addon) ?? new Map<string, number>();
        plans.set(plan, (plans.get(plan) ?? 0) + Number(units || 0));
        result.addons.set(addon, plans);
      }
    }
    if (withAddOns) result.withAddOns++;
  }
}

export type ContractStats = ReturnType<typeof breakdown>;
