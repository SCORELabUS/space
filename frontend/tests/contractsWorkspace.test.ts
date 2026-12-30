import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  breakdown,
  contactName,
  contractId,
  contractQuery,
  countSubscriptions,
  inForce,
  matchesSubscription,
  subscriptions,
} from '../src/lib/contracts';
import type { Subscription } from '../src/types/Subscription';

const contract: Subscription = {
  userContact: { userId: 'mvega', username: 'marta', firstName: 'Marta', lastName: 'Vega' },
  contractedServices: { atlas: '2_0', studio: '1.2' },
  subscriptionPlans: { atlas: 'Pro', studio: 'Basic' },
  subscriptionAddOns: { atlas: { extraRequests: 2 }, studio: { export: 1 } },
  billingPeriod: {
    autoRenewal: false,
    startDate: '2026-11-01T00:00:00Z',
    endDate: '2026-12-01T00:00:00Z',
  },
};
test('contract links use the stable ID and keep the full name for display', () => {
  assert.equal(contractId(contract), 'mvega');
  assert.equal(contactName(contract), 'Marta Vega');
  assert.equal(contactName({ userContact: { username: 'm' } }), 'm');
});
test('billing status is inclusive on both boundaries, including contracts that do not renew', () => {
  const start = Date.parse(contract.billingPeriod!.startDate!);
  const end = Date.parse(contract.billingPeriod!.endDate!);
  assert.equal(inForce(contract, start - 1), false);
  assert.equal(inForce(contract, start), true);
  assert.equal(inForce(contract, end), true);
  assert.equal(inForce(contract, end + 1), false);
});
test('the contract dashboard defaults to all services and sanitizes invalid pagination and statuses', () => {
  for (const query of [
    '?limit=-1&page=-1',
    '?page=2.1&limit=999&status=other',
    '?page=Infinity&service=++',
  ]) {
    assert.deepEqual(contractQuery(new URLSearchParams(query)), {
      page: 1,
      limit: 10,
      filters: {},
      analysis: false,
    });
  }
});
test('contract filters survive links and browser reloads', () => {
  const query = contractQuery(
    new URLSearchParams(
      'page=3&limit=50&view=analysis&service=atlas+api&version=2.0&status=active&plan=Pro&addOn=extra&search=marta&junk=1'
    )
  );
  assert.deepEqual(query, {
    page: 3,
    limit: 50,
    analysis: true,
    filters: {
      service: 'atlas api',
      version: '2.0',
      status: 'active',
      plan: 'Pro',
      addOn: 'extra',
      search: 'marta',
    },
  });
});
test('the API map format exposes versions, plans and add-ons in the service list', () => {
  assert.deepEqual(subscriptions(contract)[0], {
    serviceName: 'atlas',
    pricingVersion: '2.0',
    subscriptionPlan: 'Pro',
    subscriptionAddOns: { extraRequests: 2 },
  });
  assert.deepEqual(subscriptions({ userContact: contract.userContact }), []);
});
test('a plan and an add-on cannot match different services of the same customer', () => {
  const services = subscriptions(contract);
  assert.equal(
    services.some(item => matchesSubscription(item, { plan: 'Pro', addOn: 'export' })),
    false
  );
  assert.equal(
    services.some(item => matchesSubscription(item, { service: 'atlas', version: '1.2' })),
    false
  );
  assert.ok(
    matchesSubscription(services[0], { service: 'ATLAS', plan: 'pr', addOn: 'REQ', version: '2_0' })
  );
});
test('each subscription counts once when both service representations are present', () => {
  const stats = breakdown();
  countSubscriptions(stats, [{ ...contract, services: subscriptions(contract) }], {});
  assert.deepEqual(
    [...stats.plans],
    [
      ['PRO', 1],
      ['BASIC', 1],
    ]
  );
  assert.deepEqual([...stats.addons.get('extraRequests')!], [['PRO', 2]]);
});
test('the breakdown covers every page and only the selected service', () => {
  const stats = breakdown();
  for (const page of [100, 100, 31])
    countSubscriptions(stats, Array(page).fill(contract), { service: 'atlas' });
  assert.deepEqual([...stats.plans], [['PRO', 231]]);
  assert.equal(stats.addons.get('extraRequests')?.get('PRO'), 462);
  assert.equal(stats.addons.has('export'), false);
});
test('names that are object properties remain ordinary add-ons and plans', () => {
  const stats = breakdown();
  countSubscriptions(
    stats,
    [{ ...contract, subscriptionAddOns: { atlas: { constructor: 2, ['__proto__']: 1 } } }],
    { service: 'atlas' }
  );
  assert.equal(stats.addons.get('__proto__')?.get('PRO'), 1);
  assert.equal(stats.addons.get('constructor')?.get('PRO'), 2);
});
