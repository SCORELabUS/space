import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import request from 'supertest';
import container from '../main/config/container';
import { createTestUser, deleteTestUser } from './utils/users/userTestUtils';
import { addApiKeyToOrganization, createTestOrganization, deleteTestOrganization } from './utils/organization/organizationTestUtils';
import { generateOrganizationApiKey } from '../main/utils/users/helpers';
import { getApp, shutdownApp } from './utils/testApp';
import AnalyticsRepository from '../main/repositories/mongoose/AnalyticsRepository';
import AnalyticsDay from '../main/repositories/mongoose/models/AnalyticsDayMongoose';

const date = '2099-03-07';
beforeAll(async () => { await getApp(); });
afterAll(async () => { await shutdownApp(); });

it('preserves concurrent increments from separate instances on a new day', async () => {
  const writers = [new AnalyticsRepository(), new AnalyticsRepository()];
  expect(await AnalyticsDay.exists({ date })).toBeNull();
  try {
    await Promise.all(Array.from({ length: 100 }, (_, i) => writers[i % 2].increment(date, i % 4 === 0)));
    expect(await new AnalyticsRepository().findWeeklyAnalytics([date]))
      .toEqual([{ date, apiCalls: 100, evaluations: 25 }]);
  } finally {
    await AnalyticsDay.deleteOne({ date });
  }
});
it('counts one decision and two calls across a denial, a failed request and report reads', async () => {
  const app = await getApp();
  const analytics = container.resolve('analyticsService');
  const owner = await createTestUser('ADMIN');
  const org = await createTestOrganization(owner.username);
  const key = generateOrganizationApiKey();
  try {
    await addApiKeyToOrganization(org.id!, { scope: 'ALL', key });
    const read = async (metric: string) => {
      const result = await request(app).get('/api/v1/analytics/' + metric)
        .set('x-api-key', owner.apiKey).expect('cache-control', 'no-store').expect(200);
      return result.body.data.at(-1);
    };
    await analytics.drain();
    const calls = await read('api-calls');
    const decisions = await read('evaluations');
    vi.spyOn(container.resolve('featureEvaluationService'), 'evalFeature')
      .mockResolvedValueOnce({ eval: false, error: null })
      .mockRejectedValueOnce(new Error('not found'));
    const evaluate = () => request(app).post('/api/v1/features/example/flag').set('x-api-key', key).send({});
    await evaluate().expect(200);
    await evaluate().expect(404);
    await analytics.drain();
    expect(await read('api-calls')).toBe(calls + 2);
    expect(await read('evaluations')).toBe(decisions + 1);
  } finally {
    vi.restoreAllMocks();
    await deleteTestOrganization(org.id!);
    await deleteTestUser(owner.username);
  }
});
