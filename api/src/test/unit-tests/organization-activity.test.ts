import { EventEmitter } from 'node:events';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ROUTE_PERMISSIONS } from '../../main/config/permissions';
import { matchPath } from '../../main/utils/routeMatcher';
import { parseActivityQuery } from '../../main/controllers/validation/OrganizationActivityValidation';
import OrganizationActivityService from '../../main/services/OrganizationActivityService';
import type { OrganizationActivitySource } from '../../main/types/models/OrganizationActivity';
import FeatureEvaluationController from '../../main/controllers/FeatureEvaluationController';
import { evaluateAllFeatures } from '../../main/utils/feature-evaluation/featureEvaluation';

const mocks = vi.hoisted(() => ({
  record: vi.fn(),
  feature: { eval: vi.fn(), evalFeature: vi.fn(), generatePricingToken: vi.fn() },
}));
vi.mock('../../main/config/container', () => ({
  default: { resolve: (name: string) => name === 'featureEvaluationService' ? mocks.feature : mocks },
}));
vi.mock('../../main/services/ServiceService', () => ({ DormantServiceError: class extends Error {} }));

const now = new Date('2024-03-02T00:03:00Z');
const query = parseActivityQuery({})!;
const day = (ago: number) => new Date(+now - ago * 86_400_000).toISOString().slice(0, 10);
const org = (name: string, current: number, previous = 0, length = 14): OrganizationActivitySource => ({
  name, id: name, contracts: 0, lastEvaluationAt: null,
  days: Array.from({ length }, (_, i) => ({ date: day(i + 1), evaluations: i < 7 ? current : previous })),
});
function fixture(...organizations: OrganizationActivitySource[]) {
  const repository = {
    rows: vi.fn(async function* () { yield* organizations; }),
    openDay: vi.fn(async () => {}),
    record: vi.fn(async () => {}),
  };
  return { repository, service: new OrganizationActivityService({ organizationActivityRepository: repository }) };
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe('Organization activity', () => {
  it('requires a platform administrator before the legacy analytics wildcard', () => {
    const rule = ROUTE_PERMISSIONS.find(r => r.methods.includes('GET') && matchPath(r.path, '/analytics/organizations/'));
    expect(rule?.allowedUserRoles).toEqual(['ADMIN']);
    expect(rule?.requiresUser).toBe(true);
    expect(rule?.allowedOrgRoles).toBeUndefined();
  });

  it('rejects invalid filters, operators, duplicate arguments and unbounded pages', () => {
    for (const invalid of [
      { days: '1' }, { days: ['7'] }, { limit: '51' }, { limit: '0' }, { limit: '1.5' },
      { offset: '-1' }, { offset: '9'.repeat(20) }, { offset: '5junk' }, { sort: 'owner' },
      { q: { $ne: '' } }, { q: 'a'.repeat(101) }, { order: ['asc', 'desc'] }, { activity: 'yes' },
    ]) expect(parseActivityQuery(invalid)).toBeNull();
    expect(parseActivityQuery({ days: '30', q: ' a ', limit: '50' })).toEqual({ ...query, days: 30, q: 'a', limit: 50 });
  });

  it('compares aligned complete UTC windows and excludes incomplete organizations, including in totals', async () => {
    const partial = org('Missing', 90);
    partial.days.splice(2, 1);
    const active = org('Norte', 2, 1);
    active.days[0].evaluations = 9;
    active.days.push({ date: day(0), evaluations: 200 });
    const { service } = fixture(partial, org('Zero', 0), active);
    const result = await service.report(query, now);
    expect(result).toMatchObject({
      from: '2024-02-24', to: '2024-03-01', previousFrom: '2024-02-17', previousTo: '2024-02-23',
      summary: { organizations: 3, active: 1, inactive: 1, unavailable: 1,
        series: [2, 2, 2, 2, 2, 2, 9], previousSeries: Array(7).fill(1),
        evaluations: 21, previousEvaluations: 7, changePercent: 200 },
      data: [
        { name: 'Norte', activity: 'on', evaluations: 21 },
        { name: 'Zero', activity: 'off', evaluations: 0, changePercent: null },
        { name: 'Missing', activity: 'na', evaluations: null, series: null, changePercent: null },
      ],
    });
    const filtered = await service.report({ ...query, activity: 'na' }, now);
    expect(filtered.data).toEqual([result.data[2]]);
    expect(filtered.summary).toEqual(result.summary);
  });

  it('does not substitute zero for partial current or previous coverage', async () => {
    const { service, repository } = fixture(org('New', 1, 0, 7), org('Old', 1, 2));
    const recent = await service.report(query, now);
    expect(recent.summary).toMatchObject({ evaluations: 14, previousSeries: null, previousEvaluations: null, changePercent: null });
    const monthly = await service.report({ ...query, days: 30 }, now);
    expect(monthly.summary).toMatchObject({ evaluations: null, series: null, previousSeries: null, unavailable: 2 });
    expect(repository.rows).toHaveBeenLastCalledWith('2024-01-02', '2024-03-02');
    const covered = await fixture(org('Full', 1, 1, 60)).service.report({ ...query, days: 30 }, now);
    expect(covered.summary).toMatchObject({ evaluations: 30, previousEvaluations: 30, changePercent: 0 });
  });

  it('sorts by activity, recency, name and ID before pagination, placing missing values last', async () => {
    const recent = { ...org('Zulu', 4), lastEvaluationAt: now };
    const { service } = fixture(org('Beta', 4), org('Ágora', 4), recent, org('New', 0, 0, 0), org('Max', 5));
    const page = await service.report({ ...query, offset: 2, limit: 2 }, now);
    expect(page.data.map(row => row.name)).toEqual(['Ágora', 'Beta']);
    expect(page.pagination).toEqual({ offset: 2, limit: 2, total: 5, page: 2, pages: 3 });
    const reverse = await service.report({ ...query, order: 'asc' }, now);
    expect(reverse.data.map(row => row.name)).toEqual(['Zulu', 'Ágora', 'Beta', 'Max', 'New']);
    expect((await service.report({ ...query, q: 'AGORA' }, now)).data).toEqual([page.data[0]]);
    expect((await service.report({ ...query, q: '.*' }, now)).data).toEqual([]);
  });

  it('supports all sort columns and literal search without affecting the platform summary', async () => {
    const { service } = fixture(
      { ...org('Zeta', 1, 2), contracts: 10 },
      { ...org('Other', 2, 1), lastEvaluationAt: now },
      org('Null', 3)
    );
    for (const [sort, expected] of [['name', 'Zeta'], ['delta', 'Other'], ['contracts', 'Zeta'], ['last', 'Other']] as const) {
      expect((await service.report({ ...query, sort }, now)).data[0].name).toBe(expected);
    }
    const found = await service.report({ ...query, activity: 'on', q: 'ZE' }, now);
    expect(found.summary.evaluations).toBe(42);
    expect(found.data).toMatchObject([{ name: 'Zeta', changePercent: -50 }]);
  });

  it('opens one UTC snapshot per midnight without fabricating earlier coverage, and stops cleanly', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2024-03-31T23:59:59.995Z'));
    const { service, repository } = fixture();
    service.start();
    service.start();
    expect(repository.openDay).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(86_400_005);
    expect(repository.openDay.mock.calls).toEqual([['2024-04-01'], ['2024-04-02']]);
    await service.stop();
    await vi.advanceTimersByTimeAsync(86_400_000);
    expect(repository.openDay).toHaveBeenCalledTimes(2);
  });

  it('isolates write failures from evaluations and drains pending work on shutdown', async () => {
    const { service, repository } = fixture();
    repository.record.mockRejectedValue(new Error('private storage details'));
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(service.record('organization')).toBeUndefined();
    await service.stop();
    expect(warning).toHaveBeenCalledOnce();
    expect(JSON.stringify(warning.mock.calls)).not.toContain('private');
  });
});

describe('Recording completed evaluation requests', () => {
  const response = () => Object.assign(new EventEmitter(), {
    statusCode: 200, status: vi.fn().mockReturnThis(), json: vi.fn(), send: vi.fn(), getHeader: vi.fn(),
  });
  const req = { params: { userId: 'private', featureId: 'flag' }, query: {}, body: { organizationId: 'other' }, org: { id: 'trusted' } };

  it('counts a batch once and a denial once, only after the response is sent and only for the authenticated organization', async () => {
    const controller = new FeatureEvaluationController();
    mocks.feature.eval.mockImplementation((_id, _org, _options, onDecision) => evaluateAllFeatures(
      { features: { a: true, b: false }, usageLimits: {} }, {},
      { a: "pricingContext['features']['a']", b: "pricingContext['features']['b']" }, true, onDecision
    ));
    mocks.feature.evalFeature.mockResolvedValue({ eval: false, error: null });
    const all = response(), one = response();
    await controller.eval(req, all);
    await controller.evalFeature(req, one);
    expect(mocks.record).not.toHaveBeenCalled();
    all.emit('finish');
    all.emit('finish');
    one.emit('finish');
    expect(mocks.record.mock.calls).toEqual([['trusted'], ['trusted']]);
  });

  it('distinguishes a denied batch from evaluation errors while preserving compact responses', async () => {
    const notify = vi.fn();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const pricing = { features: { flag: false }, usageLimits: {} };
    const invalid = await evaluateAllFeatures(pricing, {}, { flag: '' }, true, notify);
    expect(invalid).toEqual({ flag: false });
    expect(notify).not.toHaveBeenCalled();
    const denied = await evaluateAllFeatures(pricing, {}, { flag: "pricingContext['features']['flag']" }, true, notify);
    expect(denied).toEqual({ flag: false });
    expect(notify).toHaveBeenCalledOnce();
  });

  it('excludes tokens, errors, reverts, replays and failed idempotency acknowledgement', async () => {
    const controller = new FeatureEvaluationController();
    mocks.feature.evalFeature.mockResolvedValueOnce({ eval: false, error: { code: 'FLAG_NOT_FOUND' } })
      .mockResolvedValue({ eval: true, error: null });
    mocks.feature.eval.mockRejectedValue(new Error('not found'));
    const token = response(), error = response(), failed = response(), revert = response(), replay = response(), unavailable = response();
    await controller.generatePricingToken(req, token);
    await controller.evalFeature(req, error);
    await controller.eval(req, failed);
    await controller.evalFeature({ ...req, query: { revert: 'true' } }, revert);
    await controller.evalFeature(req, replay);
    replay.getHeader.mockReturnValue('true');
    await controller.evalFeature(req, unavailable);
    unavailable.statusCode = 503;
    for (const res of [token, error, failed, revert, replay, unavailable]) res.emit('finish');
    expect(mocks.record).not.toHaveBeenCalled();
  });
});
