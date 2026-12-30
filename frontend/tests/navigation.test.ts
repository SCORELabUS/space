import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  workspaceUrl,
  workspaceRoute,
  currentDestination,
  detailName,
  switchPath,
  signInTarget,
  backToList,
} from '../src/lib/navigation';

test('a shared link captures the organization, resource, and query across sign-in', () => {
  const path = workspaceUrl('org-1', '/services/Atlas%20API');
  assert.equal(path, '/organizations/org-1/services/Atlas%20API');
  assert.equal(signInTarget({ pathname: path, search: '?version=1.0' }), path + '?version=1.0');
  assert.equal(detailName(workspaceRoute(path).path), 'Atlas API');
  assert.equal(currentDestination(path).label, 'Services');
  assert.equal(workspaceRoute('/organizations/org-2').path, '/');
  assert.equal(currentDestination('/organizations/org-2').label, 'Overview');
});

test('switching workspaces keeps the section without carrying customer data', () => {
  assert.equal(
    switchPath('/organizations/one/contracts/alice', '?search=alice'),
    '/contracts/dashboard'
  );
  assert.equal(
    switchPath('/organizations/one/contracts/dashboard', '?view=analysis&service=private'),
    '/contracts/dashboard?view=analysis'
  );
  assert.equal(switchPath('/organizations/one/services/beta', '?version=2'), '/services');
  assert.equal(switchPath('/organizations/one/members', ''), '/members');
  assert.equal(switchPath('/organizations', ''), '/');
});

test('organization prefixes never rewrite global or already scoped links', () => {
  for (const path of [
    '/settings',
    '/organizations',
    '/users',
    '/instance-monitoring',
    '/organizations/two/contracts/u',
  ]) {
    assert.equal(workspaceUrl('one', path), path);
  }
  assert.equal(currentDestination('/organizations').group, 'Administration');
  assert.equal(workspaceUrl('one', '/'), '/organizations/one');
  assert.equal(
    workspaceUrl('one', '/contracts/dashboard?service=x'),
    '/organizations/one/contracts/dashboard?service=x'
  );
});

test('invalid scoped targets cannot become sign-in redirects', () => {
  for (const path of [
    '/organizations/../settings',
    '/organizations/one/../users',
    '/organizations/one/users',
    '/organizations/one/services/%2e%2e',
    '//example.org',
    '/organizations/one/contracts/a/b',
  ]) {
    assert.equal(signInTarget({ pathname: path }), '/');
  }
});

test('the back link keeps pagination inside the originating workspace', () => {
  const list = '/contracts/dashboard';
  const from = list + '?service=x&page=2';
  assert.equal(workspaceUrl('one', backToList(list, from)), '/organizations/one' + from);
  assert.equal(backToList(list, '/organizations/two' + from), list);
});
