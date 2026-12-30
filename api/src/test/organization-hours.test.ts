import type { Server } from 'node:http';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { baseUrl, getApp, shutdownApp } from './utils/testApp';
import { createTestUser, deleteTestUser } from './utils/users/userTestUtils';
import { createTestOrganization, deleteTestOrganization } from './utils/organization/organizationTestUtils';
import OrganizationActivityRepository from '../main/repositories/mongoose/OrganizationActivityRepository';
import ActivityDay from '../main/repositories/mongoose/models/OrganizationActivityDayMongoose';
import OrganizationActivityService from '../main/services/OrganizationActivityService';
import { parseActivityQuery } from '../main/controllers/validation/OrganizationActivityValidation';

describe('Rolling organization activity', () => {
  const repository = new OrganizationActivityRepository();
  const service = new OrganizationActivityService({ organizationActivityRepository: repository });
  let app: Server;
  let owner: Awaited<ReturnType<typeof createTestUser>>;
  let admin: typeof owner;
  let organizationId: string;
  let name: string;
  const end = Date.parse('2028-03-01T00:15:00Z');
  const report = () => service.report(parseActivityQuery({ period: '24h', q: name })!, new Date(end + 45000));

  beforeAll(async () => {
    app = await getApp();
    owner = await createTestUser('USER');
    admin = await createTestUser('ADMIN');
    const org = await createTestOrganization(owner.username);
    organizationId = org.id!;
    name = org.name;
  });

  afterAll(async () => {
    if (organizationId) {
      await ActivityDay.deleteMany({ organizationId });
      await deleteTestOrganization(organizationId);
    }
    if (admin) await deleteTestUser(admin.username);
    if (owner) await deleteTestUser(owner.username);
    await shutdownApp();
  });

  it('requires platform admin and a single valid period', async () => {
    const url = baseUrl + '/analytics/organizations?period=24h';
    await request(app).get(url).set('x-api-key', owner.apiKey).expect(403);
    await request(app).get(url + '&days=7').set('x-api-key', admin.apiKey).expect(400);
    const { body } = await request(app).get(url).set('x-api-key', admin.apiKey).expect(200);
    expect(body.days).toBe(1);
    expect(Date.parse(body.to) - Date.parse(body.from)).toBe(86400000);
  });

  it('distinguishes missing history from zero and counts concurrent events across UTC midnight', async () => {
    expect((await report()).data[0].activity).toBe('na');
    await ActivityDay.insertMany(['2028-02-28', '2028-02-29', '2028-03-01'].map(date => ({
      _id: organizationId + ':' + date, date, organizationId, complete: true, evaluations: 0, minuteStart: new Date(date),
    })));
    expect((await report()).data[0].activity).toBe('off');
    await Promise.all([-2881, -2880, -1441, -1440, -1440, -1440, -1440, -1440, -16, -1, 0]
      .map(minutes => repository.record(organizationId, new Date(end + minutes * 60000))));
    const result = await report();
    expect(result.from).toBe('2028-02-29T00:15:00.000Z');
    expect(result.to).toBe(new Date(end).toISOString());
    expect(result.data[0]).toMatchObject({
      evaluations: 7, previousEvaluations: 2, changePercent: 250, activity: 'on',
      series: [5, ...Array(22).fill(0), 2],
    });
    await ActivityDay.updateOne({ organizationId, date: '2028-02-29' }, { $unset: { minuteStart: 1, minutes: 1 } });
    expect((await report()).data[0]).toMatchObject({ partial: true, evaluations: 1, previousEvaluations: null, changePercent: null });
  });
});
