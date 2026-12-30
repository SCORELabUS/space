import { EventEmitter } from 'node:events';
import type { Request, Response } from 'express';
import { afterEach, expect, it, vi } from 'vitest';
import { analyticsTrackerMiddleware } from '../../main/middlewares/AnalyticsMiddleware';
import AnalyticsService from '../../main/services/AnalyticsService';

const resolve = vi.hoisted(() => vi.fn());
vi.mock('../../main/config/container', () => ({ default: { resolve } }));

afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

function request(path: string, decision = false, statusCode = 200, replay = false) {
  const res = Object.assign(new EventEmitter(), {
    locals: { evaluationDecision: decision }, statusCode, getHeader: () => replay,
  });
  const next = vi.fn();
  analyticsTrackerMiddleware({ path: '/api/v1/' + path } as Request, res as unknown as Response, next);
  expect(next).toHaveBeenCalledOnce();
  res.emit('finish');
  res.emit('finish');
  expect(next).toHaveBeenCalledOnce();
}

it('drains a pending analytics write and handles storage failure after next()', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  let fail!: () => void;
  const increment = vi.fn(() => new Promise<void>((_, reject) => { fail = () => reject(new Error('closed')); }));
  const service = new AnalyticsService({ analyticsRepository: { increment, findWeeklyAnalytics: vi.fn() } });
  resolve.mockReturnValue(service);
  request('services');
  const drained = service.drain();
  fail();
  await drained;
  expect(increment).toHaveBeenCalledOnce();
  expect(warn).toHaveBeenCalledOnce();
});

it('excludes probes and analytics and only counts completed decisions once', () => {
  const record = vi.fn();
  resolve.mockReturnValue({ record });
  request('healthcheck');
  request('Analytics/api-calls');
  request('features/user/pricing-token');
  request('features/user', true, 503);
  request('features/user', true, 200, true);
  request('features/user', true);
  expect(record.mock.calls).toEqual([[false], [false], [false], [true]]);
});

it('uses seven consecutive UTC dates across leap day with gaps and unordered records', async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2024-03-01T00:01:00Z'));
  const findWeeklyAnalytics = vi.fn().mockResolvedValue([
    { date: '2024-03-01', apiCalls: 10 }, { date: '2024-02-24', apiCalls: 2 },
    { date: '2024-02-29', apiCalls: 8 }, { date: '2023-01-01', apiCalls: 99 },
  ]);
  const service = new AnalyticsService({ analyticsRepository: { increment: vi.fn(), findWeeklyAnalytics } });
  expect(await service.getWeeklyApiCalls()).toEqual({
    labels: ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
    data: [2, 0, 0, 0, 0, 8, 10],
  });
});
