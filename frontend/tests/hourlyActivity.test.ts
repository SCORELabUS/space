import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ActivitySummary from '../src/components/organizations/ActivitySummary';
import { activityQuery, updateActivityQuery } from '../src/components/organizations/activityQuery';
import type { ActivityReport } from '../src/api/organizations/activity';

test('24 h keeps organization filters, resets pagination and round-trips daily links', () => {
  const daily = new URLSearchParams('days=30&q=Norte&activity=on&sort=delta&page=2');
  const hourly = updateActivityQuery(daily, { days: 1 });
  assert.equal(hourly.has('days'), false);
  assert.equal(hourly.get('period'), '24h');
  assert.deepEqual(activityQuery(hourly), { ...activityQuery(daily), days: 1, offset: 0 });
  for (const days of [7, 30] as const) {
    const restored = updateActivityQuery(hourly, { days });
    assert.equal(restored.has('period'), false);
    assert.equal(activityQuery(restored).days, days);
  }
  assert.equal(activityQuery(new URLSearchParams()).days, 7);
});

test('hourly activity identifies partial coverage and compares equivalent periods', () => {
  const report: ActivityReport = {
    days: 1,
    from: '2028-02-29T00:15:00Z',
    to: '2028-03-01T00:15:00Z',
    previousFrom: '2028-02-28T00:15:00Z',
    previousTo: '2028-02-29T00:15:00Z',
    summary: {
      organizations: 1,
      active: 1,
      unavailable: 0,
      inactive: 0,
      evaluations: 48,
      previousEvaluations: 24,
      changePercent: 100,
      series: Array(24).fill(2),
      previousSeries: Array(24).fill(1),
    },
    data: [],
    pagination: { limit: 10, offset: 0, total: 1, page: 1, pages: 1 },
  };
  const render = () => renderToStaticMarkup(createElement(ActivitySummary, { report }));
  assert.match(render(), /previous 24 hours/);
  report.summary = {
    ...report.summary,
    partial: true,
    previousSeries: null,
    previousEvaluations: null,
    changePercent: null,
  };
  assert.match(render(), /Partial coverage/);
  assert.match(render(), /No comparable baseline/);
});
