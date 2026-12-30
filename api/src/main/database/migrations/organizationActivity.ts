import OrganizationActivityRepository from '../../repositories/mongoose/OrganizationActivityRepository';
import ActivityDay from '../../repositories/mongoose/models/OrganizationActivityDayMongoose';

/** No per-organization history exists before activation. Never backfill it from global data. */
export async function initializeOrganizationActivity() {
  await ActivityDay.createCollection();
  await ActivityDay.createIndexes();
  const now = new Date();
  await new OrganizationActivityRepository().openDay(now.toISOString().slice(0, 10), now);
}
