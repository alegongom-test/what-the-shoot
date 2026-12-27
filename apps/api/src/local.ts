import { existsSync, mkdirSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { resolve } from 'node:path';
import { createApi } from './index';

/**
 * The service for developing: reads .env if there is one and, without MONGODB_URI, starts a small
 * MongoDB of its own that keeps its data in .data/. Mail goes to the console.
 */
export async function startLocal(root: string, port: number) {
  const file = resolve(root, '.env');
  if (existsSync(file)) process.loadEnvFile(file);
  let stop = async () => {};
  if (!process.env.MONGODB_URI) {
    const { MongoMemoryServer } = await import('mongodb-memory-server');
    const dbPath = resolve(root, '.data/mongo');
    mkdirSync(dbPath, { recursive: true });
    const mongo = await MongoMemoryServer.create({ binary: { version: '7.0.24' }, instance: { dbPath, storageEngine: 'wiredTiger' } });
    process.env.MONGODB_URI = mongo.getUri();
    stop = async () => void (await mongo.stop({ doCleanup: false }));
  }
  const lan = Object.values(networkInterfaces()).flat().filter((i) => i?.family === 'IPv4').map((i) => `http://${i!.address}:${port}`);
  process.env.BETTER_AUTH_SECRET ||= 'solo-para-desarrollo-0123456789abcdef';
  process.env.BETTER_AUTH_URL = `http://localhost:${port}`;
  process.env.CORS_ORIGINS ||= lan.join(',');
  process.env.WTS_SERVER_KEY ||= 'solo-para-desarrollo';
  process.env.WTS_MAIL ||= 'console';
  const api = createApi();
  return { fetch: api.fetch, stop: async () => (await api.close(), await stop()) };
}
