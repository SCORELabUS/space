import request from 'supertest';
import type { Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { baseUrl, getApp, shutdownApp } from './utils/testApp';
import { createTestUser, deleteTestUser } from './utils/users/userTestUtils';
import {
  createTestOrganization,
  deleteTestOrganization,
  addApiKeyToOrganization,
} from './utils/organization/organizationTestUtils';
import { generateOrganizationApiKey } from '../main/utils/users/helpers';
import { uploadPetclinicService, PETCLINIC_BASE_VERSION } from './utils/services/petclinicVersions';
import Contract from '../main/repositories/mongoose/models/ContractMongoose';
import Pricing from '../main/repositories/mongoose/models/PricingMongoose';
import Service from '../main/repositories/mongoose/models/ServiceMongoose';
import container from '../main/config/container';

describe('Workspace operations', () => {
  let app: Server;
  let owner: Awaited<ReturnType<typeof createTestUser>>;
  let stranger: typeof owner;
  let id: string;
  let path: string;
  let service: string;
  const key = generateOrganizationApiKey();
  const read = async () => {
    await container.resolve('operationsService').drain();
    return (
      await request(app)
        .get(path + '/operations?quotas=true')
        .set('x-api-key', owner.apiKey)
        .expect(200)
    ).body;
  };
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
        subscriptionAddOns: { [service]: {} },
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
  it('requires a member and rejects invalid consumption', async () => {
    await request(app)
      .get(path + '/operations')
      .set('x-api-key', stranger.apiKey)
      .expect(403);
    await request(app)
      .post(path + '/contracts/pat/simulation')
      .set('x-api-key', stranger.apiKey)
      .send({ service })
      .expect(403);
    await request(app)
      .post(path + '/contracts/pat/simulation')
      .set('x-api-key', owner.apiKey)
      .send({ service, consumption: { maxPets: -1 } })
      .expect(400);
  });
  it('compares plans without writing a contract, an audit record or a decision', async () => {
    const before = await Contract.findOne({ organizationId: id }).lean();
    const report = await read();
    expect(report.audit.some((r: { actor: string }) => r.actor === owner.username)).toBe(true);
    expect(JSON.stringify(report)).not.toContain(key);
    const result = await request(app)
      .post(path + '/contracts/pat/simulation')
      .set('x-api-key', owner.apiKey)
      .send({ service, plan: 'BASIC', consumption: { maxPets: 99999 } })
      .expect(200);
    expect(result.body.current.plan).toBe('GOLD');
    expect(result.body.proposed.plan).toBe('BASIC');
    expect(result.body.current.decisions.length).toBeGreaterThan(0);
    expect(
      result.body.current.decisions.some((d: { reason: string }) => d.reason === 'Quota exceeded')
    ).toBe(true);
    expect(await Contract.findOne({ organizationId: id }).lean()).toEqual(before);
    expect(await read()).toEqual(report);
  });
  it('records individual decisions only from actual evaluations', async () => {
    await request(app)
      .post(baseUrl + '/features/pat')
      .set('x-api-key', key)
      .send({})
      .expect(200);
    const result = await read();
    expect(result.features.length).toBeGreaterThan(0);
    expect(
      result.features.every((r: { allowed: number; denied: number }) => r.allowed + r.denied === 1)
    ).toBe(true);
  });
});
