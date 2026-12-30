import { afterAll, beforeAll, expect, it } from 'vitest';
import type { Server } from 'node:http';
import request from 'supertest';
import { getApp, shutdownApp, baseUrl } from './utils/testApp';
import { createTestUser, deleteTestUser } from './utils/users/userTestUtils';
import { addApiKeyToOrganization, createTestOrganization, deleteTestOrganization } from './utils/organization/organizationTestUtils';
import { generateOrganizationApiKey } from '../main/utils/users/helpers';

let app: Server;
let owner: { username: string; apiKey: string };
let other: typeof owner;
let admin: typeof owner;
let organization: string;
let orgId: string;
const key = generateOrganizationApiKey();
const endpoint = baseUrl + '/users/me/favorites';
const read = (apiKey: string) => request(app).get(endpoint).set('x-api-key', apiKey);
const write = (path: string, operation = 'add', apiKey = owner.apiKey) =>
  request(app).patch(endpoint).set('x-api-key', apiKey).send({
    operation, favorite: { path, label: 'My view', type: 'Saved view' },
  });

beforeAll(async () => {
  app = await getApp();
  owner = await createTestUser('USER');
  other = await createTestUser('USER');
  admin = await createTestUser('ADMIN');
  orgId = (await createTestOrganization(owner.username)).id!;
  organization = '/organizations/' + orgId;
  await addApiKeyToOrganization(orgId, { key, scope: 'ALL' });
});
afterAll(async () => {
  if (orgId) await deleteTestOrganization(orgId);
  for (const user of [owner, other, admin]) if (user) await deleteTestUser(user.username);
  await shutdownApp();
});

it('combines concurrent shortcuts without duplicates and isolates each account', async () => {
  await read(owner.apiKey).expect(200, []);
  const a = organization + '/services?status=disabled';
  const b = organization + '/contracts/dashboard?service=atlas+api';
  await Promise.all([a, b, a].map(path => write(path).expect(200)));
  const result = await read(owner.apiKey).expect('Cache-Control', 'no-store').expect(200);
  expect(result.body.map((item: { path: string }) => item.path).sort()).toEqual([a, b].sort());
  await read(admin.apiKey).expect(200, []);
  const users = await request(app).get(baseUrl + '/users').set('x-api-key', admin.apiKey).expect(200);
  expect(JSON.stringify(users.body)).not.toContain('My view');
  await write(a, 'remove').expect(200);
  await write(a, 'remove').expect(200);
  expect((await read(owner.apiKey)).body).toEqual([{ path: b, type: 'Saved view', label: 'My view' }]);
});

it('rejects external destinations, unauthorized organizations and organization credentials', async () => {
  await write('https://example.com').expect(400);
  await write(organization + '/services/%2e%2e').expect(400);
  await write(organization, 'add', other.apiKey).expect(403);
  await read(key).expect(403);
  await request(app).get(endpoint).expect(401);
});

it('only owners and platform admins can set or reset valid icons', async () => {
  const update = (apiKey: string, icon: unknown) =>
    request(app).put(baseUrl + organization).set('x-api-key', apiKey).send({ icon });
  await update(other.apiKey, 0).expect(403);
  await update(owner.apiKey, 0).expect(200);
  expect((await request(app).get(baseUrl + organization).set('x-api-key', owner.apiKey)).body.icon).toBe(0);
  for (const invalid of [-1, 72, 2.5, '4']) expect((await update(owner.apiKey, invalid)).status).toBeGreaterThanOrEqual(400);
  await update(admin.apiKey, 71).expect(200);
  expect((await update(owner.apiKey, null).expect(200)).body.icon).toBeNull();
});
it('saves bounded logo pixels for owners, restores the preset and rejects arbitrary images', async () => {
  const url = baseUrl + organization;
  const update = (body: object, apiKey = owner.apiKey) =>
    request(app).put(url).set('x-api-key', apiKey).send(body);
  const pixels = Buffer.alloc(128 * 128 * 4, 255).toString('base64');
  await update({ logoPixels: pixels }, other.apiKey).expect(403);
  await update({ logo: 'https://example.com/logo' }).expect(422);
  await update({ logoPixels: 'data:image/svg+xml,bad' }).expect(422);
  await update({ logoPixels: pixels.slice(4) }).expect(422);
  await update({ icon: 12 }).expect(200);
  const saved = await update({ logoPixels: pixels }).expect(200);
  expect(saved.body.logo).toMatch(/^data:image\/png;base64,iVBORw0KGgo/);
  expect(saved.body.logoPixels).toBeUndefined();
  expect((await request(app).get(url).set('x-api-key', owner.apiKey)).body.logo).toBe(saved.body.logo);
  const cleared = await update({ logoPixels: null }).expect(200);
  expect(cleared.body).toMatchObject({ icon: 12, logo: null });
  await update({ logoPixels: pixels }, admin.apiKey).expect(200);
  expect((await update({ icon: 0 }).expect(200)).body).toMatchObject({ icon: 0, logo: null });
});
