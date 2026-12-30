import AnalyticsDay from './models/AnalyticsDayMongoose';

export default class AnalyticsRepository {
  async increment(date: string, evaluation: boolean) {
    // Equality on the unique date index makes concurrent first writes safe.
    await AnalyticsDay.updateOne(
      { date },
      { $inc: { apiCalls: 1, evaluations: evaluation ? 1 : 0 } },
      { upsert: true }
    );
  }

  async findWeeklyAnalytics(dates: string[]) {
    return AnalyticsDay.find({ date: { $in: dates } }, 'date apiCalls evaluations -_id').lean();
  }
}
