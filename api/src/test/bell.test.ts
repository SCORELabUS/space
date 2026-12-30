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
import OperationsRepository from '../main/repositories/mongoose/OperationsRepository';
import container from '../main/config/container';

describe('Personal notifications', () => {
  let app: Server;
  let owner: Awaited<ReturnType<typeof createTestUser>>;
  let admin: typeof owner;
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
    admin = await createTestUser('ADMIN');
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
    if (admin) await deleteTestUser(admin.username);
    await shutdownApp();
  });
  it('isolates read state, including concurrent checks and repeated acknowledgements', async () => {
    await Contract.updateOne(
      { organizationId: id },
      {
        $set: {
          'billingPeriod.autoRenew': false,
          'billingPeriod.endDate': new Date(Date.now() + 86400000),
        },
      }
    );
    const url = path + '/notifications';
    const list = async (token = owner.apiKey) =>
      (await request(app).get(url).set('x-api-key', token).expect(200)).body;
    const [a, b] = await Promise.all([list(), list()]);
    expect(a).toEqual(b);
    expect(a[0]).toMatchObject({ target: 'pat', kind: 'expiry', read: false });
    const ids = [a[0].id];
    const before = await read();
    for (const invalid of [[], ['bad'], [{}], Array(501).fill(ids[0])]) {
      await request(app)
        .patch(url)
        .set('x-api-key', owner.apiKey)
        .send({ ids: invalid })
        .expect(400);
    }
    for (let i = 0; i < 2; i++)
      await request(app).patch(url).set('x-api-key', owner.apiKey).send({ ids }).expect(204);
    expect((await list())[0].read).toBe(true);
    expect((await list(admin.apiKey))[0].read).toBe(false);
    expect((await read()).audit).toEqual(before.audit);
    expect([401, 403]).toContain((await request(app).get(url).set('x-api-key', key)).status);
  });
  it('rejects nonmembers and gives a recurring condition a new identity after recovery', async () => {
    const other = await createTestUser('USER');
    try {
      const url = path + '/notifications';
      await request(app).get(url).set('x-api-key', other.apiKey).expect(403);
      await request(app)
        .patch(url)
        .set('x-api-key', other.apiKey)
        .send({ ids: ['0'.repeat(24)] })
        .expect(403);
      const repo = new OperationsRepository();
      const [first] = await repo.reconcile(id, ['test']);
      await repo.markRead(id, other.username, [first.id]);
      expect((await repo.reconcile(id, ['test']))[0]).toEqual(first);
      expect(await repo.receipts(id, other.username)).toContain(first.id);
      await repo.reconcile(id, []);
      expect((await repo.reconcile(id, ['test']))[0].id).not.toBe(first.id);
      expect((await repo.receipts(id, other.username)).size).toBe(0);
      await repo.reconcile(id, []);
    } finally {
      await deleteTestUser(other.username);
    }
  });
});
