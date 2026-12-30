import type { OrganizationActivitySource } from '../../types/models/OrganizationActivity';
import Organization from './models/OrganizationMongoose';
import ActivityDay from './models/OrganizationActivityDayMongoose';
import Contract from './models/ContractMongoose';

export default class OrganizationActivityRepository {
  /**
   * Only the midnight snapshot certifies coverage. A new organization or a
   * deployment midway through a day can record evaluations but not a full day.
   * Re-running on another node never replaces counts, timestamps or failure flags.
   */
  async openDay(date: string, startedAt?: Date) {
    const midnight = new Date(date);
    const minuteStart = startedAt ?? midnight;
    await Organization.aggregate([
      { $project: {
        _id: { $concat: [{ $toString: '$_id' }, ':', date] },
        organizationId: { $toString: '$_id' },
        date: { $literal: date },
        evaluations: { $literal: 0 },
        complete: { $literal: !startedAt },
        minuteStart: { $literal: minuteStart },
      } },
      { $merge: {
        into: ActivityDay.collection.name,
        on: '_id',
        whenMatched: [{ $set: {
          ...(!startedAt ? { complete: true } : {}),
          minuteStart: { $min: [{ $ifNull: ['$minuteStart', minuteStart] }, minuteStart] },
        } }],
        whenNotMatched: 'insert',
      } },
    ]);
    const cutoff = new Date(+midnight - 2 * 86_400_000).toISOString().slice(0, 10);
    await ActivityDay.updateMany({ date: { $lt: cutoff }, minutes: { $exists: true } },
      { $unset: { minutes: 1, minuteStart: 1 } });
  }

  async record(organizationId: string, at: Date) {
    const date = at.toISOString().slice(0, 10);
    const key = { _id: organizationId + ':' + date };
    const initial = { organizationId, date, complete: false };
    try {
      await ActivityDay.updateOne(key, {
        $setOnInsert: { ...initial, minuteStart: at },
        $inc: { evaluations: 1, ['minutes.' + (at.getUTCHours() * 60 + at.getUTCMinutes())]: 1 },
        $max: { lastEvaluationAt: at },
      }, { upsert: true });
    } catch (error) {
      // A lost acknowledgement is ambiguous. Never repeat the increment.
      // Mark coverage as suspect if storage is reachable again.
      await ActivityDay.updateOne(key, {
        $setOnInsert: { ...initial, evaluations: 0 },
        $set: { failed: true },
      }, { upsert: true });
      throw error;
    }
  }

  // Project the directory down to public identifiers before joining counters.
  // The two indexed lookups bound the series to 60 days but allow older last use.
  rows(from: string, today: string, hourly = false): AsyncIterable<OrganizationActivitySource> {
    const join = { from: ActivityDay.collection.name, localField: 'id', foreignField: 'organizationId' };
    return Organization.aggregate<OrganizationActivitySource>([
      { $project: { _id: 0, id: { $toString: '$_id' }, name: 1, icon: 1, logo: 1 } },
      { $lookup: {
        ...join, as: 'days',
        pipeline: [
          { $match: { date: { $gte: from, $lt: today }, ...(hourly ? {} : { complete: true, failed: { $ne: true } }) } },
          { $project: { _id: 0, date: 1, evaluations: 1, ...(hourly ? { minutes: 1, minuteStart: 1, failed: 1 } : {}) } },
        ],
      } },
      { $lookup: {
        ...join, as: 'latest',
        pipeline: [
          { $sort: { lastEvaluationAt: -1 } },
          { $limit: 1 },
          { $project: { _id: 0, lastEvaluationAt: 1 } },
        ],
      } },
      { $lookup: {
        from: Contract.collection.name, localField: 'id', foreignField: 'organizationId',
        as: 'contracts', pipeline: [{ $count: 'total' }],
      } },
      { $project: {
        id: 1, name: 1, icon: 1, logo: 1, days: 1,
        contracts: { $ifNull: [{ $first: '$contracts.total' }, 0] },
        lastEvaluationAt: { $ifNull: [{ $first: '$latest.lastEvaluationAt' }, null] },
      } },
    ]).cursor({ batchSize: 100 });
  }
}
