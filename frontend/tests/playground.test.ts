import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareFeatures, parseAmounts, sameChoice } from '../src/lib/playground';
import type { Snapshot } from '../src/api/operations';

const snapshot = (features: Record<string, string>): Snapshot => ({
  version: '1',
  limits: [],
  decisions: Object.entries(features).map(([feature, reason]) => ({
    feature,
    reason,
    allowed: reason === 'Allowed',
    exceeded: [],
  })),
});
test('compares by name including features present on one side only', () => {
  const a = snapshot({
    removed: 'Allowed',
    stable: 'Allowed',
    upgrade: 'Pricing rule',
    changed: 'Quota exceeded',
  });
  const b = snapshot({
    upgrade: 'Allowed',
    stable: 'Allowed',
    added: 'Allowed',
    changed: 'Pricing rule',
  });
  assert.deepEqual(
    compareFeatures(a, b).map(r => [r.feature, r.change]),
    [
      ['removed', 'Lost'],
      ['stable', ''],
      ['upgrade', 'Gained'],
      ['changed', 'Changed'],
      ['added', 'Gained'],
    ]
  );
  assert.ok(compareFeatures(a).every(r => !r.change));
});
test('unsupported rules are flagged for review in both directions', () => {
  const a = snapshot({ files: 'Unavailable' }),
    b = snapshot({ files: 'Allowed' });
  assert.equal(compareFeatures(a, b)[0].change, 'Review');
  assert.equal(compareFeatures(b, a)[0].change, 'Review');
});
test('rejects invalid consumption and sends only nonzero additions', () => {
  assert.deepEqual(parseAmounts({ storage: '1.25', calls: '0', seats: '' }), { storage: 1.25 });
  for (const raw of ['-1', 'Infinity', 'NaN', '1e25'])
    assert.equal(parseAmounts({ storage: raw }), null);
});
test('a version change matters even with the same plan', () => {
  const plan = { version: '1', plan: 'Pro' };
  assert.ok(sameChoice(plan, { ...plan }));
  assert.ok(!sameChoice(plan, { ...plan, version: '2' }));
  assert.ok(!sameChoice(plan, { ...plan, plan: 'Basic' }));
});
