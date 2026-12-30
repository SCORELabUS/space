/**
 * Local SPACE design review only. Run from api/ before starting the API:
 * pnpm exec tsx scripts/seed-review.ts
 * Supply SPACE_REVIEW_PASSWORD, the exact MONGO_URI below and SPHERE_SYNC_ENABLED=false.
 * Use the same SPACE_PRIVATE_FILES_DIR as the review server. Never resets a database.
 */
import 'dotenv/config';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import mongoose from 'mongoose';
import User from '../src/main/repositories/mongoose/models/UserMongoose';
import Organization from '../src/main/repositories/mongoose/models/OrganizationMongoose';
import Service from '../src/main/repositories/mongoose/models/ServiceMongoose';
import Pricing from '../src/main/repositories/mongoose/models/PricingMongoose';
import Contract from '../src/main/repositories/mongoose/models/ContractMongoose';
import ActivityDay from '../src/main/repositories/mongoose/models/OrganizationActivityDayMongoose';
import AnalyticsDay from '../src/main/repositories/mongoose/models/AnalyticsDayMongoose';
import { pricingYamlFile } from '../src/main/services/pricingFiles';
import { reviewData } from './review-data';

const uri = 'mongodb://127.0.0.1:27936/space_redesign_review';
const password = process.env.SPACE_REVIEW_PASSWORD;
if (process.env.MONGO_URI !== uri || process.env.ENVIRONMENT === 'production' || process.env.SPHERE_SYNC_ENABLED !== 'false') {
  throw new Error('Review only. Use the dedicated local MongoDB URI and disable SPHERE synchronization.');
}
if (!password || password.length < 5) throw new Error('Set SPACE_REVIEW_PASSWORD to at least five characters.');

const { fixtures, analytics } = reviewData();
const catalog = fixtures.flatMap(fixture => fixture.catalog);
const versions = catalog.flatMap(entry => entry.versions);
const contracts = fixtures.flatMap(fixture => fixture.contracts);
const client = new mongoose.mongo.MongoClient(uri, { directConnection: true, serverSelectionTimeoutMS: 5000 });
try {
  // Inspect the empty database before Mongoose can implicitly create collections.
  await client.connect();
  const db = client.db();
  if (db.databaseName !== 'space_redesign_review' || await db.listCollections().hasNext()) {
    throw new Error('Review seed requires a new, empty database. Nothing has been replaced.');
  }
  await db.createCollection('users');
  mongoose.connection.setClient(client);
  await Promise.all([User.init(), Organization.init(), Service.init(), Pricing.init(), Contract.init(), ActivityDay.init(), AnalyticsDay.init()]);
  for (const { text, pricing } of versions) {
    const file = pricingYamlFile(pricing.yamlPath);
    if (!file) throw new Error('Invalid private review file path.');
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, text, { flag: 'wx', mode: 0o600 });
  }
  // create runs the normal API key generation and password hashing hooks.
  await User.create(['admin', 'manager', 'evaluator'].map(username => ({
    username, password, role: username === 'admin' ? 'ADMIN' : 'USER',
  })));
  await Organization.insertMany(fixtures.map(fixture => fixture.organization));
  await Pricing.insertMany(versions.map(entry => entry.pricing));
  await Service.insertMany(catalog.map(entry => entry.service));
  await Contract.insertMany(contracts);
  await ActivityDay.insertMany(fixtures.flatMap(fixture => fixture.activity));
  await AnalyticsDay.insertMany(analytics);
  console.log('SPACE local review ready.', {
    organizations: fixtures.length, services: catalog.length, pricings: versions.length, contracts: contracts.length,
  });
} finally {
  await mongoose.disconnect();
  await client.close();
}
