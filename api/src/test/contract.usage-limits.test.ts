import type { Server } from 'node:http';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import Contract from '../main/repositories/mongoose/models/ContractMongoose';
import { createTestOrganization, deleteTestOrganization } from './utils/organization/organizationTestUtils';
import { baseUrl, getApp, shutdownApp } from './utils/testApp';
import { createTestUser, deleteTestUser } from './utils/users/userTestUtils';

describe('Contract quota display', () => {
  let app: Server;
  let owner: Awaited<ReturnType<typeof createTestUser>>;
  let organizationId: string;
  const read = () => request(app).get(`${baseUrl}/organizations/${organizationId}/contracts/sample`).set('x-api-key', owner.apiKey);

  beforeAll(async () => {
    app = await getApp();
    owner = await createTestUser('USER');
    organizationId = (await createTestOrganization(owner.username)).id!;
    await Contract.create({
      organizationId, userContact: { userId: 'sample', username: 'sample' },
      billingPeriod: { startDate: new Date(), endDate: new Date(Date.now()+86400000) },
      contractedServices: { atlas: '1_2', legacy: '1_0' },
      subscriptionPlans: { atlas: 'Pro' },
      subscriptionAddOns: { atlas: { boost: 2 } },
      usageLevels: { atlas: { requests: { consumed: 45 }, seats: { consumed: 0 } }, legacy: { users: { consumed: 7 } } },
    });
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    if (organizationId) {
      await Contract.deleteMany({ organizationId });
      await deleteTestOrganization(organizationId);
    }
    if (owner) await deleteTestUser(owner.username);
    await shutdownApp();
  });

  it('uses the contracted version, applies overrides then extensions and leaves the cached contract intact', async () => {
    const { default: ServiceService } = await import('../main/services/ServiceService');
    const lookup = vi.spyOn(ServiceService.prototype, 'showPricing').mockImplementation(async name => {
      if (name === 'legacy') throw new Error('unavailable');
      return {
        plans: { PRO: { usageLimits: { requests: 20, seats: 0 } } },
        addOns: { boost: { usageLimits: { requests: 30 }, usageLimitsExtensions: { requests: 10 } } },
      };
    });
    const before = await read().expect(200);
    expect(lookup).not.toHaveBeenCalled();
    const result = await read().query({ includeUsageLimits: true }).expect(200);
    expect(lookup).toHaveBeenCalledWith('atlas', '1.2', organizationId);
    expect(result.body.usageLevels.atlas.requests).toMatchObject({ consumed: 45, limit: 50 });
    expect(result.body.usageLevels.atlas.seats.limit).toBe(0);
    expect(result.body.usageLevels.legacy.users.limit).toBeUndefined();
    expect(result.body.contractVersion).toBe(before.body.contractVersion);
    expect((await read().expect(200)).body.usageLevels).toEqual(before.body.usageLevels);
  });
});
