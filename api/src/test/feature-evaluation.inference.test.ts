import request from 'supertest';
import { Server } from 'http';
import { v4 as uuidv4 } from 'uuid';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { baseUrl, getApp, shutdownApp } from './utils/testApp';
import { createTestUser, deleteTestUser } from './utils/users/userTestUtils';
import {
  addApiKeyToOrganization,
  createTestOrganization,
  deleteTestOrganization,
} from './utils/organization/organizationTestUtils';
import { generateOrganizationApiKey } from '../main/utils/users/helpers';
import { verifyPricingToken } from './utils/pricingTokens';
import { LeanUser } from '../main/types/models/User';
import { LeanOrganization } from '../main/types/models/Organization';
import ContractMongoose from '../main/repositories/mongoose/models/ContractMongoose';
import ServiceMongoose from '../main/repositories/mongoose/models/ServiceMongoose';
import PricingMongoose from '../main/repositories/mongoose/models/PricingMongoose';
import fs from 'node:fs';
import yaml from 'js-yaml';

// Alex-GF/TomatoMeter, icsoc2026-tutorial, demo/api/resources/TomatoMeter.yml
const tomato: any = yaml.load(fs.readFileSync(__dirname + '/data/pricings/TomatoMeter.yml', 'utf8'));

describe('Inferred expressions', () => {
  let app: Server;
  let owner: LeanUser;
  let organization: LeanOrganization;
  let orgKey: string;
  const post = (path: string) => request(app).post(baseUrl + path).set('x-api-key', orgKey);
  async function upload(pricing: any) {
    const result = await post('/services').attach('pricing', Buffer.from(yaml.dump(pricing)), 'pricing.yml');
    expect(result.status, JSON.stringify(result.body)).toBe(201);
  }

  beforeAll(async () => {
    app = await getApp();
    owner = await createTestUser('USER');
    organization = await createTestOrganization(owner.username);
    orgKey = generateOrganizationApiKey();
    await addApiKeyToOrganization(organization.id!, { key: orgKey, scope: 'ALL' });
    await upload(tomato);
    const copy = structuredClone(tomato);
    copy.saasName = 'Inferred';
    for (const feature of Object.values<any>(copy.features)) {
      delete feature.expression;
      delete feature.serverExpression;
    }
    await upload(copy);
    const serverOnly = structuredClone(copy);
    serverOnly.saasName = 'Override';
    serverOnly.features.dailySummary.serverExpression = "pricingContext['features']['pomodoroTimer']";
    await upload(serverOnly);
    await upload(yaml.load(fs.readFileSync(__dirname + '/data/pricings/Meetings.yml', 'utf8')));
  });

  afterAll(async () => {
    await ContractMongoose.deleteMany({ organizationId: organization.id });
    await PricingMongoose.deleteMany({ _organizationId: organization.id });
    await ServiceMongoose.deleteMany({ organizationId: organization.id });
    await deleteTestOrganization(organization.id!);
    await deleteTestUser(owner.username);
    await shutdownApp();
  });

  async function subscribe(plans: Record<string, string>, extras: Record<string, number> = {}) {
    const userId = uuidv4();
    const result = await post('/contracts').send({
      userContact: { userId, username: 'tester' },
      contractedServices: Object.fromEntries(Object.keys(plans).map(name => [name, '1.0.0'])),
      subscriptionPlans: plans,
      subscriptionAddOns: Object.fromEntries(Object.keys(plans).map(name => [name, extras])),
    });
    expect(result.status, JSON.stringify(result.body)).toBe(201);
    return '/features/' + userId;
  }

  async function snapshot(path: string) {
    const all = (await post(path + '?details=true').expect(200)).body;
    const response = await post(path + '/pricing-token').expect(200);
    const { payload } = await verifyPricingToken(app, response.body.pricingToken);
    expect(payload.features).toEqual(all);
    return all;
  }

  it.each(['BASIC', 'ADVANCED', 'PREMIUM'])('matches TomatoMeter on %s', async plan => {
    const path = await subscribe({ tomatometer: plan, inferred: plan });
    const all = await snapshot(path);
    for (const name of Object.keys(tomato.features)) {
      const id = 'inferred-' + name;
      const single = (await post(path + '/' + id).expect(200)).body;
      expect(single.error).toBeNull();
      expect(single).toEqual(all[id]);
      expect(single).toEqual(JSON.parse(JSON.stringify(all['tomatometer-' + name]).replaceAll('tomatometer-', 'inferred-')));
    }
    expect(all['inferred-dailySummary'].eval).toBe(plan !== 'BASIC');
  });

  it('keeps server overrides separate from inferred decisions in cached tokens', async () => {
    const path = await subscribe({ override: 'BASIC' });
    const id = 'override-dailySummary';
    for (const server of [true, false, true]) {
      const response = await post(path + '/pricing-token?server=' + server).expect(200);
      const { payload } = await verifyPricingToken(app, response.body.pricingToken);
      expect(payload.features).toMatchObject({ [id]: { eval: server, error: null } });
    }
    for (const server of [false, true]) {
      const response = await post(path + '/' + id + '?server=' + server).expect(200);
      expect(response.body).toMatchObject({ eval: server, error: null });
    }
  });

  it('stops at three timers without charging the fourth', async () => {
    const path = await subscribe({ inferred: 'BASIC' });
    const id = 'inferred-pomodoroTimer';
    const limit = 'inferred-maxPomodoroTimers';
    for (const allowed of [true, true, true, false]) {
      const result = await post(path + '/' + id).send({ [limit]: 1 }).expect(200);
      expect(result.body).toMatchObject({ eval: allowed, error: null, limit: { [limit]: 3 } });
    }
    expect((await snapshot(path))[id]).toMatchObject({ eval: false, used: { [limit]: 3 } });
  });

  it('applies add-on features and extensions', async () => {
    const path = await subscribe({ inferred: 'PREMIUM' }, { exportAsJson: 1, extraTimers: 2 });
    const all = await snapshot(path);
    expect(all['inferred-exportDataToJson'].eval).toBe(true);
    expect(all['inferred-pomodoroTimer'].limit).toEqual({ 'inferred-maxPomodoroTimers': 25 });
  });

  it('ignores untracked meeting constraints and enforces storage independently', async () => {
    const path = await subscribe({ calls: 'BASIC', inferred: 'BASIC' });
    const limit = 'calls-recordingsCloudStorage';
    const all = await snapshot(path);
    expect(all['calls-meetings']).toEqual({ eval: true, limit: null, used: null, error: null });
    expect(all['calls-cloudStorage']).toMatchObject({ eval: true, limit: { [limit]: 2 }, used: { [limit]: 0 } });
    await post(path + '/calls-cloudStorage').send({ [limit]: 2 }).expect(200);
    const next = await snapshot(path);
    expect(next['calls-cloudStorage'].eval).toBe(false);
    expect(next['inferred-pomodoroTimer'].eval).toBe(true);
    expect((await post(path + '/calls-cloudStorage')).body).toEqual(next['calls-cloudStorage']);
  });

  it('keeps unlimited storage available after consumption', async () => {
    const path = await subscribe({ calls: 'UNLIMITED' });
    const limit = 'calls-recordingsCloudStorage';
    const response = await post(path + '/calls-cloudStorage').send({ [limit]: 1000 }).expect(200);
    expect(response.body.eval).toBe(true);
    expect((await snapshot(path))['calls-cloudStorage']).toMatchObject({ eval: true, used: { [limit]: 1000 } });
  });
});
