import request from 'supertest';
import type { Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { baseUrl, getApp, shutdownApp } from './utils/testApp';
import { createTestUser, deleteTestUser } from './utils/users/userTestUtils';
import {
  addMemberToOrganization,
  createTestOrganization,
  deleteTestOrganization,
  addApiKeyToOrganization,
} from './utils/organization/organizationTestUtils';
import { generateOrganizationApiKey } from '../main/utils/users/helpers';
import { uploadPetclinicService, PETCLINIC_BASE_VERSION } from './utils/services/petclinicVersions';
import Contract from '../main/repositories/mongoose/models/ContractMongoose';
import Pricing from '../main/repositories/mongoose/models/PricingMongoose';
import Service from '../main/repositories/mongoose/models/ServiceMongoose';

describe('Playground add-ons', () => {
  let app: Server;
  let owner: Awaited<ReturnType<typeof createTestUser>>;
  let stranger: typeof owner;
  let id: string;
  let path: string;
  let service: string;
  const key = generateOrganizationApiKey();
  beforeAll(async () => {
    app = await getApp();
    owner = await createTestUser('USER');
    stranger = await createTestUser('USER');
    id = (await createTestOrganization(owner.username)).id!;
    path = baseUrl + '/organizations/' + id;
    await addApiKeyToOrganization(id, { key, scope: 'ALL' });
    service = (await uploadPetclinicService(app, key)).name.toLowerCase();
    await request(app)
      .post(path + '/contracts')
      .set('x-api-key', owner.apiKey)
      .send({
        userContact: { userId: 'pat', username: 'pat' },
        billingPeriod: { renewalDays: 30 },
        contractedServices: { [service]: PETCLINIC_BASE_VERSION },
        subscriptionPlans: { [service]: 'GOLD' },
        subscriptionAddOns: { [service]: { extraPets: 2 } },
      })
      .expect(201);
  });
  afterAll(async () => {
    if (id) {
      await Contract.deleteMany({ organizationId: id });
      await Service.deleteMany({ organizationId: id });
      await Pricing.deleteMany({ _organizationId: id });
      await deleteTestOrganization(id);
    }
    if (owner) await deleteTestUser(owner.username);
    if (stranger) await deleteTestUser(stranger.username);
    await shutdownApp();
  });

  const preview = (body: object) =>
    request(app)
      .post(path + '/contracts/pat/simulation')
      .set('x-api-key', owner.apiKey)
      .send({ service, ...body });
  it('applies the proposed quantity only to the simulated request', async () => {
    const before = await Contract.findOne({ organizationId: id }).lean();
    const result = await preview({ addOns: { extraPets: 3 }, consumption: { maxPets: 2 } }).expect(
      200
    );
    const limit = (s: { limits: { name: string; limit: number }[] }) =>
      s.limits.find(l => l.name === 'maxPets')!;
    const { current, proposed } = result.body;
    expect(limit(proposed)).toMatchObject({ limit: limit(current).limit + 1, requested: 2 });
    expect(await Contract.findOne({ organizationId: id }).lean()).toEqual(before);
  });
  it('distinguishes keeping the selection from removing every add-on', async () => {
    const kept = await preview({ plan: 'GOLD' }).expect(200);
    expect(kept.body.proposed.limits).toEqual(kept.body.current.limits);
    const removed = await preview({ addOns: {} }).expect(200);
    expect(removed.body.proposed.limits).not.toEqual(removed.body.current.limits);
  });
  it('rejects unknown add-ons, malformed quantities and pricing constraint violations', async () => {
    for (const addOns of [
      null,
      [],
      { missing: 1 },
      { extraPets: -1 },
      { extraPets: 1.5 },
      { extraPets: 0 },
      { extraPets: 11 },
      { extraVisits: 4 },
    ]) {
      await preview({ addOns }).expect(400);
    }
  });
  it('keeps add-on proposals restricted to managers even with no plan or version override', async () => {
    await addMemberToOrganization(id, { username: stranger.username, role: 'EVALUATOR' });
    const simulate = (body: object) =>
      request(app)
        .post(path + '/contracts/pat/simulation')
        .set('x-api-key', stranger.apiKey)
        .send({ service, ...body });
    await simulate({ consumption: { maxPets: 1 } }).expect(200);
    await simulate({ addOns: {} }).expect(403);
    await simulate({ addOns: { extraPets: 1 } }).expect(403);
  });
});
