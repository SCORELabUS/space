import type AnalyticsRepository from '../repositories/mongoose/AnalyticsRepository';

const utcDay = (time: number) => new Date(time).toISOString().slice(0, 10);
const weekday = new Intl.DateTimeFormat('en', { weekday: 'long', timeZone: 'UTC' });

export default class AnalyticsService {
  private readonly repository: AnalyticsRepository;
  private readonly pending = new Set<Promise<void>>();

  constructor({ analyticsRepository }: { analyticsRepository: AnalyticsRepository }) {
    this.repository = analyticsRepository;
  }

  record(evaluation: boolean) {
    const write = this.repository.increment(utcDay(Date.now()), evaluation);
    this.pending.add(write);
    void write.catch(() => {
      console.warn('Could not update daily API counters');
    }).finally(() => this.pending.delete(write));
  }

  async drain() {
    await Promise.allSettled(this.pending);
  }

  private async weekly(metric: 'apiCalls' | 'evaluations') {
    const now = Date.now();
    const dates = Array.from({ length: 7 }, (_, i) => utcDay(now - (6 - i) * 86_400_000));
    const records = await this.repository.findWeeklyAnalytics(dates);
    const counts = new Map(records.map(row => [row.date, row[metric]]));
    return {
      labels: dates.map(date => weekday.format(new Date(date))),
      data: dates.map(date => counts.get(date) ?? 0),
    };
  }

  getWeeklyApiCalls() {
    return this.weekly('apiCalls');
  }

  getWeeklyEvaluations() {
    return this.weekly('evaluations');
  }
}
