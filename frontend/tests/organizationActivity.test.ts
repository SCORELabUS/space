import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ActivityReport, OrganizationResults } from '../src/api/organizations/activity';
import ActivitySummary from '../src/components/organizations/ActivitySummary';
import OrganizationsList from '../src/components/organizations/OrganizationsList';
import {
  activityQuery,
  updateActivityQuery,
  sortBy,
} from '../src/components/organizations/activityQuery';

const defaults = activityQuery(new URLSearchParams());
const report: ActivityReport = {
  days: 7,
  from: '2026-12-22',
  to: '2026-12-28',
  previousFrom: '2026-12-15',
  previousTo: '2026-12-21',
  summary: {
    organizations: 3,
    active: 1,
    inactive: 1,
    unavailable: 1,
    evaluations: 1800,
    previousEvaluations: 1200,
    changePercent: 50,
    series: [200, 300, 100, 200, 500, 200, 300],
    previousSeries: [20, 80, 100, 200, 300, 200, 300],
  },
  data: [
    {
      id: 'north',
      name: 'Norte Labs',
      evaluations: 1800,
      previousEvaluations: 900,
      changePercent: 100,
      series: [200, 300, 100, 200, 500, 200, 300],
      contracts: 11,
      activity: 'on',
      lastEvaluationAt: '2026-12-28T21:05:33Z',
    },
    {
      id: 'south',
      name: 'South',
      evaluations: 0,
      previousEvaluations: 300,
      changePercent: -100,
      series: Array(7).fill(0),
      contracts: 7,
      activity: 'off',
      lastEvaluationAt: '2026-12-20T15:00:00Z',
    },
    {
      id: 'new',
      name: 'New',
      evaluations: null,
      previousEvaluations: null,
      changePercent: null,
      series: null,
      contracts: 1,
      activity: 'na',
      lastEvaluationAt: null,
    },
  ],
  pagination: { page: 1, pages: 1, offset: 0, limit: 10, total: 3 },
};

function list(results: OrganizationResults) {
  return renderToStaticMarkup(
    createElement(OrganizationsList, {
      results,
      query: defaults,
      update() {},
      currentId: 'north',
      opening: null,
      open() {},
      manage() {},
    })
  );
}

test('loads a shared URL and keeps the requested filters when paging or sorting', () => {
  const params = new URLSearchParams(
    'days=30&activity=on&q=Norte+Labs&limit=20&page=3&sort=last&order=asc'
  );
  const query = activityQuery(params);
  assert.deepEqual(query, {
    q: 'Norte Labs',
    days: 30,
    activity: 'on',
    sort: 'last',
    order: 'asc',
    offset: 40,
    limit: 20,
  });
  assert.deepEqual(activityQuery(updateActivityQuery(params, { page: 4 })), {
    ...query,
    offset: 60,
  });
  assert.deepEqual(activityQuery(updateActivityQuery(params, sortBy(query, 'last'))), {
    ...query,
    offset: 0,
    order: 'desc',
  });
  assert.deepEqual(activityQuery(updateActivityQuery(params, { q: '' })), {
    ...query,
    q: '',
    offset: 0,
  });
  assert.deepEqual(sortBy(defaults, 'name'), { sort: 'name', order: 'asc' });
});

test('invalid URL parameters cannot request unsupported filters or page sizes', () => {
  const params = new URLSearchParams(
    'days=14&sort=constructor&activity=unknown&order=anything&page=-1&limit=100'
  );
  assert.deepEqual(activityQuery(params), defaults);
  params.set('q', 'x'.repeat(120));
  assert.equal(activityQuery(params).q.length, 100);
});

test('current workspace, evaluation activity and incomplete periods remain distinct', () => {
  const html = list(report);
  assert.match(html, /Current workspace/);
  assert.match(html, /aria-label="Open Norte Labs"/);
  assert.match(html, /aria-label="Manage Norte Labs"/);
  assert.match(html, /aria-sort="descending"/);
  assert.match(html, /1,800/);
  assert.match(html, /Inactive/);
  assert.match(html, /-100\.0%/);
  assert.match(html, /No data/);
  assert.match(html, /No comparison/);
});

test('the fallback directory has direct access and management but no invented metrics', () => {
  const html = list({
    summary: null,
    data: [{ name: 'Norte Labs', id: 'north' }],
    pagination: report.pagination,
  });
  assert.match(html, /aria-label="Open Norte Labs"/);
  assert.match(html, /aria-label="Manage Norte Labs"/);
  assert.doesNotMatch(html, /Evaluations|Inactive|No data|aria-sort/);
});

test('the summary excludes uncovered organizations and never converts missing history to zero', () => {
  const render = (summary: ActivityReport['summary']) =>
    renderToStaticMarkup(createElement(ActivitySummary, { report: { ...report, summary } }));
  const covered = render(report.summary);
  assert.match(covered, /1 of 2/);
  assert.match(covered, /\+50\.0%/);
  assert.match(covered, /View data/);
  const firstWeek = render({
    ...report.summary,
    previousSeries: null,
    previousEvaluations: null,
    changePercent: null,
  });
  assert.match(firstWeek, /No comparable baseline/);
  assert.doesNotMatch(firstWeek, /\+0\.0%/);
  const unknown = render({
    ...report.summary,
    unavailable: 3,
    series: null,
    evaluations: null,
    previousSeries: null,
    previousEvaluations: null,
    changePercent: null,
  });
  assert.match(unknown, /No data yet/);
  assert.doesNotMatch(unknown, /View data|0 active/);
});
