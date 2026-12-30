import { test } from 'node:test';
import assert from 'node:assert/strict';
import { signInTarget, backToList, currentDestination, navigationFor } from '../src/lib/navigation';
import {
  archiveFallback,
  canManage,
  decodeVisits,
  prependVisit,
  recentKey,
  serviceSummary,
  type Visit,
} from '../src/lib/workspace';
import type { Organization } from '../src/types/Organization';

const org: Organization = {
  id: 'one',
  name: 'Acme',
  owner: 'owner',
  apiKeys: [],
  members: [
    { username: 'lead', role: 'ADMIN' },
    { username: 'ops', role: 'MANAGER' },
    { username: 'viewer', role: 'EVALUATOR' },
  ],
};

test('the directory, platform users and monitoring only appear for platform admins', () => {
  for (const path of ['/organizations', '/users', '/instance-monitoring']) {
    assert.ok(navigationFor('ADMIN').some(dest => dest.path === path));
    for (const role of ['USER', 'MANAGER', 'EVALUATOR', '']) {
      assert.equal(
        navigationFor(role).some(dest => dest.path === path),
        false
      );
    }
  }
  assert.ok(navigationFor('USER').some(dest => dest.path === '/services'));
});

test('service and contract links highlight their corresponding list', () => {
  assert.equal(currentDestination('/services/name%20with%20spaces').path, '/services');
  assert.equal(currentDestination('/contracts/user.01').path, '/contracts/dashboard');
  assert.equal(currentDestination('/settings').group, 'Account');
  assert.equal(currentDestination('/services-old').path, '/');
});

test('return links retain filters and pages and reject unrelated or external destinations', () => {
  for (const base of ['/contracts/dashboard', '/organizations', '/services']) {
    const filtered = base + '?page=2&name=serv%20ice';
    assert.equal(backToList(base, filtered), filtered);
    for (const invalid of [
      undefined,
      {},
      '/',
      '//example.test',
      base + '-admin',
      base + '/../settings',
    ]) {
      assert.equal(backToList(base, invalid), base);
    }
  }
});

test('manual pricing actions respect the role within the current organization', () => {
  for (const username of ['owner', 'lead', 'ops'])
    assert.ok(canManage({ username, role: 'USER' }, org));
  for (const username of ['viewer', 'outsider'])
    assert.equal(canManage({ username, role: 'USER' }, org), false);
  assert.ok(canManage({ username: 'ops', role: 'ADMIN' }, { ...org, members: [] }));
  assert.equal(canManage({ username: 'ops', role: 'USER' }, { ...org, members: [] }), false);
});

test('the overview counts versions without opening files or counting archives', () => {
  const manual = {
    name: 'upload',
    activePricings: { v1: {}, v2: {} },
    archivedPricings: { old: {} },
  };
  const linked = {
    ...manual,
    name: 'linked',
    source: 'sphere' as const,
    sphere: { status: 'blocked' as const },
  };
  const degraded = { ...linked, name: 'slow', sphere: { status: 'degraded' as const } };
  assert.deepEqual(
    serviceSummary([
      manual,
      linked,
      degraded,
      { ...linked, name: 'working', sphere: { status: 'ready' } },
    ]),
    { versions: 8, attention: [linked, degraded] }
  );
  assert.deepEqual(serviceSummary([]), { versions: 0, attention: [] });
});

test('session history separates accounts and organizations, including punctuation in IDs', () => {
  assert.notEqual(recentKey('sam', 'a'), recentKey('sam', 'b'));
  assert.notEqual(recentKey('alex', 'a'), recentKey('sam', 'a'));
  assert.notEqual(recentKey('a:b', 'c'), recentKey('a', 'b:c'));
});

test('corrupt session history cannot introduce arbitrary actions', () => {
  for (const invalid of [
    null,
    'bad',
    '42',
    '{}',
    '[null,{"type":"route","id":"admin"},{"type":"service","id":5}]',
  ]) {
    assert.deepEqual(decodeVisits(invalid), []);
  }
});

test('the last five visits keep both a service and a user with the same name, without duplicates', () => {
  const rows: Visit[] = Array.from({ length: 5 }, (_, i) => ({ id: String(i), type: 'service' }));
  const result = prependVisit(prependVisit(rows, { id: '2', type: 'contract' }), rows[2]);
  assert.deepEqual(result, [rows[2], { id: '2', type: 'contract' }, rows[0], rows[1], rows[3]]);
  assert.deepEqual(decodeVisits(JSON.stringify([...result, rows[4]])), result);
});
test('sign-in restores known routes with queries, never an external location', () => {
  assert.equal(
    signInTarget({ pathname: '/organizations', search: '?days=30' }),
    '/organizations?days=30'
  );
  assert.equal(signInTarget({ pathname: '/services/atlas%20api' }), '/services/atlas%20api');
  for (const path of [
    '//example.test',
    'https://example.test',
    '/unknown',
    '/services/a/../../about',
    '\\other',
  ]) {
    assert.equal(signInTarget({ pathname: path }), '/');
  }
  assert.equal(signInTarget(), '/');
});

const pricing = [
  { version: 'v1', createdAt: '2024-01-20', plans: { Basic: {} } },
  { version: 'v3', createdAt: '2026-06-20', plans: { Max: {} } },
  { version: 'v2', createdAt: '2025-02-08', plans: { Pro: {} } },
];
test('the archive fallback exists in the newest remaining version', () => {
  assert.deepEqual(archiveFallback(pricing, 'v3'), { subscriptionPlan: 'Pro' });
  assert.deepEqual(archiveFallback(pricing, 'v1'), { subscriptionPlan: 'Max' });
});
test('add-on only pricings keep a fallback for archive operations', () => {
  const replacement = {
    version: 'v4',
    createdAt: new Date('2027-01-01'),
    plans: {},
    addOns: { Seats: {} },
  };
  assert.deepEqual(archiveFallback([...pricing, replacement], 'v3'), {
    subscriptionAddOns: { Seats: 1 },
  });
});
test('an invalid fallback or removing the last active pricing stops the write', () => {
  assert.throws(() => archiveFallback([pricing[0]], 'v1'), /one active/);
  assert.throws(
    () => archiveFallback([...pricing, { version: 'v4', createdAt: '2027-01-01' }], 'v3'),
    /No subscription/
  );
});
