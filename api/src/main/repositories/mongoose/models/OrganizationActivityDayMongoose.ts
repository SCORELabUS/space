import mongoose, { Schema } from 'mongoose';

// UTC day and organization only. No API keys, users, contracts, features or outcomes.
const day = new Schema({
  _id: { type: String, required: true },
  organizationId: { type: String, required: true },
  date: { type: String, required: true },
  evaluations: { type: Number, required: true, min: 0 },
  lastEvaluationAt: Date,
  // Sparse UTC minute-of-day counters, kept only for the rolling comparison.
  minutes: { type: Map, of: Number },
  minuteStart: Date,
  complete: { type: Boolean, required: true },
  failed: Boolean,
}, { versionKey: false });

day.index({ date: 1 }, { partialFilterExpression: { minutes: { $exists: true } } });
day.index({ organizationId: 1, date: 1 }, { unique: true });
day.index({ organizationId: 1, lastEvaluationAt: -1 });

export default mongoose.model('OrganizationActivityDay', day, 'organizationActivityDays');
