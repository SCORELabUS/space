import { test } from 'node:test';
import assert from 'node:assert/strict';
import { describe, destination } from '../src/lib/notices';

test('quota display keeps near-limit customers below 100% and shows overages', () => {
  const alert = {
    kind: 'quota' as const,
    service: 'files',
    name: 'storage',
    target: 'a/b',
    limit: 10000,
  };
  assert.match(describe({ ...alert, used: 9999 }), /^99\.9%/);
  assert.match(describe({ ...alert, used: 10500 }), /^105%/);
  assert.equal(destination(alert), '/contracts/a%2Fb');
});
test('service alerts and expiry links route to the affected resource', () => {
  assert.equal(destination({ kind: 'sync', target: 'atlas api' }), '/services/atlas%20api');
  const expiry = { kind: 'expiry' as const, target: 'u#1', date: '2026-01-02T00:00:00Z' };
  assert.equal(destination(expiry), '/contracts/u%231');
  assert.match(describe(expiry), /2 Jan 2026/);
});
