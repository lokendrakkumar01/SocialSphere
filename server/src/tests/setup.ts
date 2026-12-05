import { afterAll } from 'vitest';
import { MongoMemoryServer } from 'mongodb-memory-server';

process.env.NODE_ENV = 'test';

// Keep the in-memory database test-only; production server builds don't import this package.
const mongo = await MongoMemoryServer.create({ instance: { launchTimeout: 30_000 } });
process.env.MONGODB_URI = mongo.getUri();

afterAll(async () => {
  await mongo.stop();
});
