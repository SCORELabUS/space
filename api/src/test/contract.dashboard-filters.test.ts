import type { Server } from 'node:http';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import Contract from '../main/repositories/mongoose/models/ContractMongoose';
import type { LeanContract } from '../main/types/models/Contract';
import type { LeanUser } from '../main/types/models/User';
import { generateOrganizationApiKey } from '../main/utils/users/helpers';
import {
  addApiKeyToOrganization,
  createTestOrganization,
  deleteTestOrganization,
} from './utils/organization/organizationTestUtils';
import { baseUrl, getApp, shutdownApp } from './utils/testApp';
import { createTestUser, deleteTestUser } from './utils/users/userTestUtils';

describe('GET contract filters for the dashboard', () => {
  let app: Server;
  let owner: LeanUser;
  let otherOwner: LeanUser;
  let orgId: string;
  let otherOrgId: string;
  const apiKey = generateOrganizationApiKey();

  const list = () => request(app)
    .get(`${baseUrl}/organizations/${orgId}/contracts`)
    .set('x-api-key', owner.apiKey);

  beforeAll(async () => {
    app = await getApp();
    owner = await createTestUser('USER');
    otherOwner = await createTestUser('USER');
    orgId = (await createTestOrganization(owner.username)).id!;
    await addApiKeyToOrganization(orgId, { key: apiKey, scope: 'ALL' });
    otherOrgId = (await createTestOrganization(otherOwner.username)).id!;

    const date = (offset: number) => new Date(Date.now() + offset * 86400000);
    const atlas = {
      organizationId: orgId,
      userContact: { userId: 'usr-01', username: 'j.vega', firstName: 'Joan', lastName: 'Vega', email: 'j+test@example.com' },
      contractedServices: { atlas: '2_1', relay: '3_0' },
      subscriptionPlans: { atlas: 'Premium+', relay: 'Business' },
      subscriptionAddOns: { atlas: { extraSeat: 2 }, relay: { vault: 1 } },
      billingPeriod: { startDate: date(-1), endDate: date(1) },
    };
    await Contract.insertMany([
      atlas,
      { ...atlas, organizationId: otherOrgId },
      {
        ...atlas,
        userContact: { userId: 'usr-02', username: 'j.vega' },
        contractedServices: { atlas: '1_0' },
        subscriptionPlans: { atlas: 'Free' },
        subscriptionAddOns: {},
        billingPeriod: { startDate: date(-3), endDate: date(-1) },
      },
      {
        ...atlas,
        userContact: { userId: 'usr-03', username: 'future' },
        contractedServices: { relay: '2_1' },
        subscriptionPlans: { relay: 'Starter' },
        subscriptionAddOns: {},
        billingPeriod: { startDate: date(1), endDate: date(3) },
      },
    ]);
  });

  afterAll(async () => {
    for (const organizationId of [orgId, otherOrgId].filter(Boolean)) {
      await Contract.deleteMany({ organizationId });
      await deleteTestOrganization(organizationId);
    }
    for (const user of [owner, otherOwner].filter(Boolean)) await deleteTestUser(user.username);
    await shutdownApp();
  });

  it.each(['JOAN ve', 'j+test@', 'USR-01'])('finds literal text %s in contact details', async search => {
    const result = await list().query({ search }).expect(200);
    expect(result.body.map((c: LeanContract) => c.userContact.userId)).toEqual(['usr-01']);
  });

  it('applies exact service and normalized pricing version, plus literal partial plan and add-on', async () => {
    const query = { service: 'ATLAS', version: '2.1', plan: 'ium+', addOn: 'SEAT', status: 'active' };
    const result = await list().query(query).expect(200);
    expect(result.body).toHaveLength(1);
    expect(result.body[0].contractedServices).toEqual({ atlas: '2.1', relay: '3.0' });
    expect(result.headers['x-total-count']).toBe('1');
    const direct = await request(app).get(`${baseUrl}/contracts`).set('x-api-key', apiKey)
      .query({ ...query, version: '2_1' }).expect(200);
    expect(direct.body).toEqual(result.body);
  });

  it.each([
    { search: '.*' }, { service: 'at' }, { plan: '.*' }, { addOn: '[' },
    { service: 'atlas', plan: 'bus' }, { service: 'atlas', addOn: 'vault' },
    { service: 'relay', version: '2.1', plan: 'business' }, { plan: 'prem', addOn: 'vault' },
  ])('does not mix unrelated bindings or treat literals as patterns: %j', async query => {
    const result = await list().query(query).expect(200);
    expect(result.body).toEqual([]);
    expect(result.headers['x-total-count']).toBe('0');
  });

  it('counts before pagination, with stable ties and a browser-readable header', async () => {
    const first = await list().set('Origin', 'http://localhost:5403').query({ search: 'j.vega', limit: 1 }).expect(200);
    const second = await list().query({ search: 'j.vega', page: 2, limit: 1 }).expect(200);
    expect(first.headers['access-control-expose-headers']).toMatch(/X-Total-Count/i);
    expect(first.headers['x-total-count']).toBe('2');
    expect(second.headers['x-total-count']).toBe('2');
    expect(first.body[0].userContact.userId).not.toBe(second.body[0].userContact.userId);
    expect((await list().query({ search: 'j.vega', offset: 1, limit: 1 }).expect(200)).body).toEqual(second.body);
  });

  it('uses the capped page size when advancing beyond the first hundred matches', async () => {
    const billingPeriod = { startDate: new Date(0), endDate: new Date(1) };
    await Contract.insertMany(Array.from({ length: 101 }, (_, i) => ({
      organizationId: otherOrgId,
      userContact: { userId: `batch-${i}`, username: 'batch' },
      contractedServices: { atlas: '1_0' },
      billingPeriod,
    })));
    const page = await request(app).get(`${baseUrl}/organizations/${otherOrgId}/contracts`)
      .set('x-api-key', otherOwner.apiKey)
      .query({ search: 'batch', limit: 200, page: 2 }).expect(200);
    expect(page.headers['x-total-count']).toBe('101');
    expect(page.body).toHaveLength(1);
  });

  it('includes both expired and future contracts when filtering inactive', async () => {
    const result = await list().query({ status: 'inactive' }).expect(200);
    expect(result.body.map((c: LeanContract) => c.userContact.userId).sort()).toEqual(['usr-02', 'usr-03']);
  });

  it('intersects GET query filters with legacy body filters and preserves organization boundaries', async () => {
    const result = await list().query({ search: 'j.vega' }).send({ filters: { services: ['relay'] } }).expect(200);
    expect(result.body.map((c: LeanContract) => c.userContact.userId)).toEqual(['usr-01']);
    await list().query({ organizationId: otherOrgId, search: 'j.vega' }).expect(403);
  });

  it.each([{ status: 'expired' }, { plan: ['a', 'b'] }, { addOn: 'x'.repeat(257) }, { search: 'x\0' }])(
    'rejects invalid filters %j', async query => {
      await list().query(query).expect(400);
    }
  );
});
