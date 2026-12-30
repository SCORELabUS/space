import mongoose, { Schema } from 'mongoose';
import Contract from './models/ContractMongoose';
import Service from './models/ServiceMongoose';

const audit = new Schema(
  {
    organizationId: { type: String, required: true },
    actor: String,
    action: String,
    resource: String,
    at: { type: Date, required: true, expires: '90d' },
  },
  { versionKey: false }
);
audit.index({ organizationId: 1, at: -1 });
const counts = new Schema(
  {
    organizationId: String,
    feature: String,
    day: { type: Date, expires: '90d' },
    allowed: Number,
    denied: Number,
  },
  { versionKey: false }
);
counts.index({ organizationId: 1, day: 1, feature: 1 }, { unique: true });
const Audit = mongoose.model('WorkspaceAudit', audit);
const Decision = mongoose.model('WorkspaceDecision', counts);

const notice = new Schema(
  {
    organizationId: { type: String, required: true },
    fingerprint: { type: String, required: true },
    detectedAt: { type: Date, required: true },
    readers: [String],
  },
  { versionKey: false }
);
notice.index({ organizationId: 1, fingerprint: 1 }, { unique: true });
const Notice = mongoose.model('WorkspaceNotice', notice);

export default class OperationsRepository {
  async reconcile(organizationId: string, fingerprints: string[]) {
    const existing = await Notice.find({ organizationId }).select('fingerprint detectedAt').lean();
    const current = new Set(fingerprints);
    const old = existing.filter(n => !current.has(n.fingerprint));
    const known = new Map(existing.map(n => [n.fingerprint, n]));
    const missing = [...current].filter(f => !known.has(f));
    if (missing.length) {
      const detectedAt = new Date();
      await Notice.bulkWrite(
        missing.map(fingerprint => ({
          updateOne: {
            filter: { organizationId, fingerprint },
            update: { $setOnInsert: { detectedAt } },
            upsert: true,
          },
        }))
      );
      for (const n of await Notice.find({ organizationId, fingerprint: { $in: missing } })
        .select('fingerprint detectedAt')
        .lean())
        known.set(n.fingerprint, n);
    }
    if (old.length) await Notice.deleteMany({ organizationId, _id: { $in: old.map(n => n._id) } });
    return fingerprints.map(f => {
      const n = known.get(f)!;
      return { id: String(n._id), detectedAt: n.detectedAt };
    });
  }
  async receipts(organizationId: string, user: string) {
    return new Set(
      (await Notice.find({ organizationId, readers: user }).select('_id').lean()).map(n =>
        String(n._id)
      )
    );
  }
  async markRead(organizationId: string, user: string, ids: string[]) {
    await Notice.updateMany(
      { organizationId, _id: { $in: ids } },
      { $addToSet: { readers: user } }
    );
  }

  async log(organizationId: string, actor: string, action: string, resource: string) {
    await Audit.create({ organizationId, actor, action, resource, at: new Date() });
  }

  async count(organizationId: string, decisions: Record<string, boolean>) {
    const day = new Date();
    day.setUTCHours(0, 0, 0, 0);
    await Decision.bulkWrite(
      Object.entries(decisions).map(([feature, allowed]) => ({
        updateOne: {
          filter: { organizationId, day, feature },
          upsert: true,
          update: { $inc: { allowed: allowed ? 1 : 0, denied: allowed ? 0 : 1 } },
        },
      })),
      { ordered: false }
    );
  }

  active(
    organizationId: string,
    now: Date
  ): AsyncIterable<
    Pick<
      import('../../types/models/Contract').LeanContract,
      | 'userContact'
      | 'contractedServices'
      | 'subscriptionPlans'
      | 'subscriptionAddOns'
      | 'usageLevels'
    >
  > {
    return Contract.find({
      organizationId,
      'billingPeriod.startDate': { $lte: now },
      'billingPeriod.endDate': { $gte: now },
    })
      .select(
        'userContact.userId contractedServices subscriptionPlans subscriptionAddOns usageLevels'
      )
      .lean<import('../../types/models/Contract').LeanContract[]>()
      .cursor();
  }

  async history(organizationId: string, manager: boolean, since: Date) {
    const [audit, decisions] = await Promise.all([
      manager
        ? Audit.find({ organizationId })
            .select('actor action resource at')
            .sort({ at: -1 })
            .limit(100)
            .lean()
        : [],
      Decision.find({ organizationId, day: { $gte: since } }).lean(),
    ]);
    return { audit, decisions };
  }

  async conditions(organizationId: string, now: Date) {
    const [services, expiring] = await Promise.all([
      Service.find({ organizationId, 'sphere.status': { $in: ['blocked', 'degraded'] } })
        .select('name')
        .lean(),
      Contract.find({
        organizationId,
        'billingPeriod.autoRenew': { $ne: true },
        'billingPeriod.startDate': { $lte: now },
        'billingPeriod.endDate': { $gte: now, $lte: new Date(+now + 7 * 86400000) },
      })
        .sort({ 'billingPeriod.endDate': 1 })
        .limit(50)
        .select('userContact.userId billingPeriod.endDate')
        .lean(),
    ]);
    return { services, expiring };
  }
}
