import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Manifest, SphereConfig } from '../src/api/services/sphereApi';
import { changePolicy, policyChoices, policyFor } from '../src/components/services/spherePolicy';

const manifest: Manifest = {
  pricingId: 'example',
  name: 'Studio',
  permanentUrl: 'https://example.test/p/studio',
  latestVersionId: 'current',
  versions: [
    {
      versionId: 'older',
      version: '1.0',
      contentHash: 'a',
      createdAt: '2025-01-01',
      private: true,
    },
    { versionId: 'current', version: '2.0', contentHash: 'b', createdAt: '2026-01-01' },
  ],
};
const pinned: SphereConfig = {
  permanentUrl: manifest.permanentUrl,
  policy: 'new_pick',
  selectedVersionId: 'older',
  acceptedSyntaxUpgradeVersionId: 'older',
  pollIntervalMinutes: 15,
};

test('the two independent controls round-trip all four API policies', () => {
  for (const [policy, scope, selection] of [
    ['new_last', 'new', 'last'],
    ['all_last', 'all', 'last'],
    ['all_pick', 'all', 'pick'],
    ['new_pick', 'new', 'pick'],
  ] as const) {
    assert.deepEqual(policyChoices(policy), { scope, selection });
    assert.equal(policyFor(scope, selection), policy);
  }
});

test('changing scope preserves a private selection, syntax acknowledgement and key handling', () => {
  for (const credentials of [{}, { sphereApiKey: null }, { sphereApiKey: 'example' }]) {
    const current = { ...pinned, ...credentials };
    assert.deepEqual(changePolicy(current, manifest, 'all_pick'), {
      next: { ...current, policy: 'all_pick' },
      targetChanged: false,
    });
  }
});

test('following a different release requires validation and clears the previous acknowledgement', () => {
  const { next, targetChanged } = changePolicy(pinned, manifest, 'new_last');
  assert.equal(targetChanged, true);
  assert.equal(next.selectedVersionId, undefined);
  assert.equal(next.acceptedSyntaxUpgradeVersionId, undefined);
  assert.equal(pinned.selectedVersionId, 'older');
  assert.deepEqual(changePolicy(next, manifest, 'new_pick'), {
    next: { ...next, policy: 'new_pick', selectedVersionId: 'current' },
    targetChanged: false,
  });
});
