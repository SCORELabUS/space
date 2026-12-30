import { contractId, subscriptions } from './contracts';
import type { Subscription } from '../types/Subscription';
export type Change = { service: string; version: string; plan: string; renewal: string };
export function proposedChange(row: Subscription, change: Change) {
  const { service, version, plan, renewal } = change;
  const items = subscriptions(row);
  const item = items.find(s => s.serviceName === service);
  if ((plan || version) && !item) throw new Error('Service not subscribed');
  const body = {
    contractedServices: Object.fromEntries(
      items.map(s => [s.serviceName, s === item && version ? version : s.pricingVersion])
    ),
    subscriptionPlans: Object.fromEntries(
      items
        .filter(s => s.subscriptionPlan || (s === item && plan))
        .map(s => [s.serviceName, s === item && plan ? plan : s.subscriptionPlan])
    ),
    subscriptionAddOns: Object.fromEntries(
      items.map(s => [s.serviceName, s.subscriptionAddOns ?? {}])
    ),
    ...(renewal ? { billingPeriod: { autoRenew: renewal === 'on' } } : {}),
  };
  return body;
}
export function exportContracts(rows: Subscription[]) {
  return [
    [
      'User ID',
      'Customer',
      'Service',
      'Version',
      'Plan',
      'Add-ons',
      'Auto-renewal',
      'Start UTC',
      'End UTC',
      'Usage (recorded)',
    ],
    ...rows.flatMap(c => {
      const services = subscriptions(c);
      return (services.length ? services : [undefined]).map(s => [
        contractId(c),
        c.userContact.username,
        s?.serviceName,
        s?.pricingVersion,
        s?.subscriptionPlan,
        JSON.stringify(s?.subscriptionAddOns ?? {}),
        c.billingPeriod?.autoRenewal ?? c.billingPeriod?.autoRenew,
        c.billingPeriod?.startDate,
        c.billingPeriod?.endDate,
        JSON.stringify(c.usageLevels?.[s?.serviceName ?? ''] ?? {}),
      ]);
    }),
  ];
}
