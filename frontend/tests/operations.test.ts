import { test } from 'node:test';
import assert from 'node:assert/strict';
import { csv, spreadsheet } from '../src/lib/export';
import { exportContracts, proposedChange } from '../src/lib/contractChanges';
import { signInTarget, switchPath, workspaceUrl } from '../src/lib/navigation';
const row = {
  userContact: { userId: 'pat', username: '=formula' },
  contractedServices: { studio: '1_0', atlas: '2_0' },
  subscriptionPlans: { studio: 'Pro', atlas: 'Free' },
  subscriptionAddOns: { studio: { seats: 2 } },
};
test('pricing change retains independent subscriptions and quantities', () => {
  const change = { service: 'studio', version: '3.0', plan: 'Team', renewal: 'off' };
  const next = proposedChange(row, change);
  assert.deepEqual(next, {
    contractedServices: { studio: '3.0', atlas: '2.0' },
    subscriptionPlans: { studio: 'Team', atlas: 'Free' },
    subscriptionAddOns: { studio: { seats: 2 }, atlas: {} },
    billingPeriod: { autoRenew: false },
  });
  assert.equal(row.subscriptionPlans.studio, 'Pro');
  assert.throws(() => proposedChange(row, { ...change, service: 'missing' }));
});
test('exports encode separators, XML and spreadsheet formula prefixes', () => {
  const rows = exportContracts([row]);
  assert.equal(rows.length, 3);
  assert.ok(csv(rows).includes("'=formula"));
  assert.ok(csv([[' ",\n', '  +1']]).includes("'  +1"));
  assert.ok(spreadsheet([['<name>'], ['&']]).includes('&lt;name&gt;'));
  assert.ok(spreadsheet(rows).includes('ss:Type="String">=formula'));
});
test('organization links retain the playground customer only in the same workspace', () => {
  const pathname = workspaceUrl('one', '/playground');
  assert.equal(
    signInTarget({ pathname, search: '?customer=abc' }),
    '/organizations/one/playground?customer=abc'
  );
  assert.equal(switchPath(pathname, '?customer=abc'), '/playground');
  assert.equal(workspaceUrl('two', '/activity?tab=audit'), '/organizations/two/activity?tab=audit');
});
