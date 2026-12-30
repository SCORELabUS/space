import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { breakdown, countSubscriptions } from '../src/lib/contracts';
import Usage from '../src/components/contracts/ContractUsageLevelsSection';

test('multi-service subscriptions count billing periods and customers only once', () => {
  const stats = breakdown(Date.parse('2027-01-01T12:00Z'));
  const contract = {
    userContact: { username: 'alice' },
    billingPeriod: { startDate: '2026-12-31', endDate: '2027-01-28T23:59Z', autoRenewal: true },
    subscriptionPlans: { atlas: 'Pro', studio: 'Free' },
    subscriptionAddOns: { atlas: { requests: 2 }, studio: { seats: 3 } },
  };
  countSubscriptions(stats, [contract], {});
  assert.equal(stats.active, 1);
  assert.equal(stats.renewing, 1);
  assert.equal(stats.subscriptions, 2);
  assert.equal(stats.services.get('studio')?.get('FREE'), 1);
  assert.equal(stats.withAddOns, 1);
  assert.equal(stats.units, 5);
  assert.equal(stats.periods[27].automatic, 1);
  countSubscriptions(
    stats,
    [
      {
        ...contract,
        billingPeriod: { ...contract.billingPeriod, endDate: '2027-01-29', autoRenewal: false },
      },
    ],
    { service: 'atlas' }
  );
  assert.equal(
    stats.periods.reduce((n, p) => n + p.manual, 0),
    0
  );
  assert.equal(stats.units, 7);
  assert.equal(stats.subscriptions, 3);
});
test('usage shows available and exceeded quotas and never invents a percentage', () => {
  const metric = (consumed: number, limit?: number) =>
    renderToStaticMarkup(createElement(Usage, { levels: { requests: { consumed, limit } } }));
  assert.match(metric(0, 100), /0% used/);
  assert.match(metric(86, 100), /14 remaining/);
  assert.match(metric(86, 100), /Approaching limit/);
  assert.match(metric(111, 100), /11 over limit/);
  assert.match(metric(111, 100), /111% used/);
  assert.match(metric(0, 0), /Limit reached/);
  assert.doesNotMatch(metric(0, 0), /% used/);
  assert.match(metric(12), /Limit unavailable/);
  assert.doesNotMatch(metric(12), /% used/);
});
