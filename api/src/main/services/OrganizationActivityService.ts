import type OrganizationActivityRepository from '../repositories/mongoose/OrganizationActivityRepository';
import type { Activity, OrganizationActivityQuery, OrganizationActivityRow, OrganizationActivitySource } from '../types/models/OrganizationActivity';

const DAY = 86_400_000;
const utcDate = (time: number) => new Date(time).toISOString().slice(0, 10);
const normalize = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const names = new Intl.Collator('es', { numeric: true, sensitivity: 'base' });

function seriesFor(dates: string[], counts: Map<string, number>) {
  const values: number[] = [];
  for (const date of dates) {
    const count = counts.get(date);
    if (count === undefined || !Number.isSafeInteger(count) || count < 0) return null;
    values.push(count);
  }
  return values;
}

// Anchor bins to the report minute, even when it is not the top of the hour.
function hourlySeries(days: OrganizationActivitySource['days'], start: number) {
  const end = start + DAY;
  const values = Array<number>(24).fill(0);
  let covered = 0;
  for (const day of days) {
    const midnight = Date.parse(day.date);
    const left = Math.max(start, midnight);
    const right = Math.min(end, midnight + DAY);
    if (right <= left) continue;
    if (!day.failed && day.minuteStart && +day.minuteStart <= left) covered += right - left;
    for (const [minute, count] of Object.entries(day.minutes ?? {})) {
      const at = midnight + Number(minute) * 60_000;
      if (at >= start && at < end) values[Math.floor((at - start) / 3_600_000)] += count;
    }
  }
  const partial = covered !== DAY;
  return { partial, series: partial && !values.some(Boolean) ? null : values };
}

function measures(series: number[] | null, previous: number[] | null) {
  const sum = (values: number[] | null) => values?.reduce((a, b) => a + b, 0) ?? null;
  const evaluations = sum(series);
  const previousEvaluations = sum(previous);
  const changePercent = evaluations !== null && previousEvaluations
    ? 100 * (evaluations - previousEvaluations) / previousEvaluations
    : null;
  return { series, evaluations, previousEvaluations, changePercent };
}

function compareRows({ sort, order }: OrganizationActivityQuery) {
  const direction = order === 'asc' ? 1 : -1;
  const value = (row: OrganizationActivityRow) => {
    switch (sort) {
      case 'eval': return row.evaluations;
      case 'delta': return row.changePercent;
      case 'contracts': return row.contracts;
      case 'last': return row.lastEvaluationAt?.getTime() ?? null;
      case 'name': return row.name;
    }
  };
  return (a: OrganizationActivityRow, b: OrganizationActivityRow) => {
    const x = value(a);
    const y = value(b);
    if (x === null && y !== null) return 1;
    if (y === null && x !== null) return -1;
    const primary = typeof x === 'number' && typeof y === 'number'
      ? x - y
      : typeof x === 'string' && typeof y === 'string' ? names.compare(x, y) : 0;
    return primary * direction
      || (b.lastEvaluationAt?.getTime() ?? 0) - (a.lastEvaluationAt?.getTime() ?? 0)
      || names.compare(a.name, b.name)
      || a.id.localeCompare(b.id);
  };
}

export default class OrganizationActivityService {
  private readonly repository: OrganizationActivityRepository;
  private timer?: NodeJS.Timeout;
  private readonly pending = new Set<Promise<void>>();

  constructor({ organizationActivityRepository }: { organizationActivityRepository: OrganizationActivityRepository }) {
    this.repository = organizationActivityRepository;
  }

  // No timer backfill on startup. A missed midnight means unknown coverage.
  start() {
    if (this.timer) return;
    const next = (Math.floor(Date.now() / DAY) + 1) * DAY;
    this.timer = setTimeout(() => {
      this.timer = undefined;
      this.background(this.repository.openDay(utcDate(next)));
      this.start();
    }, next - Date.now());
    this.timer.unref();
  }

  async stop() {
    clearTimeout(this.timer);
    this.timer = undefined;
    await Promise.allSettled(this.pending);
  }

  private background(write: Promise<void>) {
    this.pending.add(write);
    void write.catch(() => {
      console.warn('SPACE could not record organization activity. Coverage may be incomplete.');
    }).finally(() => this.pending.delete(write));
  }

  record(organizationId: string) {
    this.background(this.repository.record(organizationId, new Date()));
  }

  async report(query: OrganizationActivityQuery, now = new Date()) {
    const { days, offset, limit } = query;
    const hourly = days === 1;
    const bins = hourly ? 24 : days;
    const end = Math.floor(+now / 60_000) * 60_000;
    const start = end - days * DAY;
    const previousStart = start - days * DAY;
    const dates = Array.from({ length: days * 2 }, (_, i) => utcDate(previousStart + i * DAY));
    const previousDates = dates.slice(0, days);
    const currentDates = dates.slice(days);
    const iso = (time: number) => new Date(time).toISOString();
    let partial = false;
    const search = normalize(query.q);
    const counts = { on: 0, off: 0, na: 0 };
    const currentTotals = Array<number>(bins).fill(0);
    const previousTotals = Array<number>(bins).fill(0);
    let comparable = true;
    const matches: OrganizationActivityRow[] = [];

    const sources = hourly
      ? this.repository.rows(utcDate(previousStart), utcDate(end + DAY), true)
      : this.repository.rows(previousDates[0], utcDate(end));
    for await (const source of sources) {
      const daily = new Map(source.days.map(day => [day.date, day.evaluations]));
      const current = hourly ? hourlySeries(source.days, start) : null;
      const prior = hourly ? hourlySeries(source.days, previousStart) : null;
      const series = current ? current.series : seriesFor(currentDates, daily);
      const previous = prior ? (prior.partial || current?.partial ? null : prior.series) : seriesFor(previousDates, daily);
      if (current?.partial && series) partial = true;
      const metrics = measures(series, previous);
      const activity: Activity = !series ? 'na' : metrics.evaluations ? 'on' : 'off';
      counts[activity]++;

      // Compare the same organizations in both periods, before any table filters.
      if (series) {
        series.forEach((n, i) => currentTotals[i] += n);
        if (previous) previous.forEach((n, i) => previousTotals[i] += n);
        else comparable = false;
      }
      if (query.activity !== 'all' && query.activity !== activity) continue;
      if (search && !normalize(source.name).includes(search)) continue;
      const { id, name, contracts, lastEvaluationAt } = source;
      matches.push({ id, name, ...(current?.partial && series ? { partial: true } : {}), ...(source.logo ? { logo: source.logo } : {}), ...(source.icon != null ? { icon: source.icon } : {}), contracts, lastEvaluationAt, activity, ...metrics });
    }

    matches.sort(compareRows(query));
    const covered = counts.on + counts.off;
    const previousSeries = covered && comparable ? previousTotals : null;
    const total = matches.length;
    return {
      days, from: hourly ? iso(start) : currentDates[0], to: hourly ? iso(end) : currentDates[days - 1],
      previousFrom: hourly ? iso(previousStart) : previousDates[0], previousTo: hourly ? iso(start) : previousDates[days - 1],
      summary: {
        ...(partial ? { partial: true } : {}),
        organizations: covered + counts.na,
        active: counts.on, inactive: counts.off, unavailable: counts.na,
        ...measures(covered ? currentTotals : null, previousSeries),
        previousSeries,
      },
      data: matches.slice(offset, offset + limit),
      pagination: { offset, limit, total, page: Math.floor(offset / limit) + 1, pages: Math.ceil(total / limit) || 1 },
    };
  }
}
