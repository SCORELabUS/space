import type { Server } from 'node:http';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { baseUrl, getApp, shutdownApp } from './utils/testApp';
import { createTestUser, deleteTestUser } from './utils/users/userTestUtils';
import { addApiKeyToOrganization, createTestOrganization, deleteTestOrganization } from './utils/organization/organizationTestUtils';
import { generateOrganizationApiKey } from '../main/utils/users/helpers';
import OrganizationActivityRepository from '../main/repositories/mongoose/OrganizationActivityRepository';
import ActivityDay from '../main/repositories/mongoose/models/OrganizationActivityDayMongoose';
import Contract from '../main/repositories/mongoose/models/ContractMongoose';

describe('GET /analytics/organizations', () => {
  const url = baseUrl + '/analytics/organizations';
  const orgKey = generateOrganizationApiKey();
  const userId = randomUUID();
  let app: Server;
  let admin: { username: string; apiKey: string };
  let owner: { username: string; apiKey: string };
  let organizationId: string;
  let name: string;

  beforeAll(async () => {
    app = await getApp();
    admin = await createTestUser('ADMIN', 'admin_' + userId);
    owner = await createTestUser('USER', 'owner_' + userId);
    const organization = await createTestOrganization(owner.username);
    organizationId = organization.id!;
    name = organization.name;
    await addApiKeyToOrganization(organizationId, { scope: 'ALL', key: orgKey });
  });

  afterAll(async () => {
    if (organizationId) {
      await ActivityDay.deleteMany({ organizationId });
      await Contract.deleteOne({ organizationId, 'userContact.userId': userId });
      await deleteTestOrganization(organizationId);
    }
    if (admin) await deleteTestUser(admin.username);
    if (owner) await deleteTestUser(owner.username);
    await shutdownApp();
  });

  it('rejects unauthenticated, organization and non-platform-admin requests', async () => {
    await request(app).get(url).expect(401);
    await request(app).get(url).set('x-api-key', orgKey).expect(403);
    await request(app).get(url).set('x-api-key', owner.apiKey).expect(403);
    await request(app).get(baseUrl + '/analytics/Organizations').set('x-api-key', owner.apiKey).expect(403);
    await request(app).get(url).set('x-api-key', admin.apiKey).query({ days: 8 }).expect(400);
  });

  it('combines atomic counts, the latest evaluation, actual contracts and incomplete coverage without leaking underlying data', async () => {
    const now = new Date();
    const day = 86_400_000;
    const today = Math.floor(+now / day) * day;
    const rows = Array.from({ length: 14 }, (_, i) => {
      const date = new Date(today - day * (i + 1)).toISOString().slice(0, 10);
      return { _id: organizationId + ':' + date, date, organizationId, complete: true, evaluations: 0 };
    });
    await ActivityDay.insertMany(rows);
    await Contract.create({
      organizationId, userContact: { userId, username: userId },
      billingPeriod: { startDate: new Date(today - day), endDate: new Date(today + day) },
    });
    const repository = new OrganizationActivityRepository();
    await Promise.all(Array.from({ length: 8 }, (_, i) => repository.record(organizationId, new Date(today - day + i))));
    await repository.record(organizationId, now);
    const get = () => request(app).get(url).set('x-api-key', admin.apiKey).query({ q: name }).expect(200);
    const response = await get();
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.body.data).toEqual([{
      id: organizationId, name, activity: 'on', contracts: 1, evaluations: 8, previousEvaluations: 0,
      changePercent: null, series: [0, 0, 0, 0, 0, 0, 8], lastEvaluationAt: now.toISOString(),
    }]);
    expect(JSON.stringify(response.body)).not.toContain(orgKey);
    await ActivityDay.updateOne({ _id: rows[2]._id }, { $set: { failed: true } });
    expect((await get()).body.data[0]).toMatchObject({ activity: 'na', series: null, evaluations: null });
  });
});
