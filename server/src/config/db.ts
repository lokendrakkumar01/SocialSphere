import mongoose from 'mongoose';
import { env } from './env';

let testDatabase: { getUri: () => string; stop: () => Promise<unknown> } | undefined;

export const connectDB = async (): Promise<void> => {
  // If already connected, do nothing
  if (mongoose.connection.readyState === 1) {
    return;
  }

  try {
    let uri = env.MONGODB_URI;
    if (env.NODE_ENV === 'test') {
      const { MongoMemoryServer } = await import('mongodb-memory-server');
      testDatabase = await MongoMemoryServer.create({ instance: { launchTimeout: 30_000 } });
      uri = testDatabase.getUri();
    }

    await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 5000,
    });
    console.log(`[DB] Connected to MongoDB`);
  } catch (err: any) {
    console.error(`[DB] MongoDB connection failed: ${err.message}`);
    throw err;
  }
};

export const disconnectDB = async (): Promise<void> => {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
    console.log('[DB] MongoDB disconnected');
  }
  if (testDatabase) {
    await testDatabase.stop();
    testDatabase = undefined;
  }
};
