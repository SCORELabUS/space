import dotenv from 'dotenv';
import mongoose from 'mongoose';

dotenv.config();

const getMongoDBConnectionURI = () => {
  const databaseName = process.env.DATABASE_NAME ?? 'space_db';
  const databaseUsername = process.env.DATABASE_USERNAME ?? 'mongoUser';
  const databasePassword = process.env.DATABASE_PASSWORD ?? 'mongoPassword';
  const dbCredentials =
    databaseUsername && databasePassword ? databaseUsername + ':' + databasePassword + '@' : '';

  const authSource = process.env.MONGO_AUTH_SOURCE ?? databaseName;
  return (
    process.env.MONGO_URI ||
    `mongodb://${dbCredentials}localhost:27017/${databaseName}?authSource=${authSource}`
  );
};

const initMongoose = async () => {
  const mongoDbConnectionURI = getMongoDBConnectionURI();

  mongoose.set('strictQuery', false); // removes a deprecation warning
  try {
    return await mongoose.connect(mongoDbConnectionURI);
  } catch (error) {
    // Startup logs the thrown error. Driver messages can contain the full URI.
    const code = (error as { code?: unknown } | null)?.code;
    const detail = typeof code === 'number' ? ` (code ${code})` : '';
    throw new Error(
      `MongoDB connection failed${detail}. Check the connection settings and database availability.`
    );
  }
};

const disconnectMongoose = async () => {
  console.log('Disconnecting from MongoDB');
  // The local MongoDB instance is shared. Never erase it on API shutdown.
  return mongoose.disconnect();
};

export { disconnectMongoose, getMongoDBConnectionURI, initMongoose };
