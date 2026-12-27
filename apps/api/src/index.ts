import { MongoClient, ObjectId } from 'mongodb';
import { createApp } from './app';
import { createAuth } from './auth';
import { readApiConfig, type ApiConfig } from './config';
import { ensureIndexes } from './store';

export { readApiConfig, type ApiConfig } from './config';

/**
 * The whole accounts service as one function from request to response: the same on Vercel
 * (vercel.ts), inside the game's own server (apps/server) and while developing (scripts/dev.mjs).
 */
export function createApi(config: ApiConfig = readApiConfig(process.env)) {
  const client = new MongoClient(config.mongo, { serverSelectionTimeoutMS: 8000 });
  const db = client.db(config.db);
  const auth = createAuth(db, config);
  const app = createApp({
    db,
    config,
    auth: (req) => auth.handler(req),
    userOf: async (req) => {
      const s = await auth.api.getSession({ headers: req.headers });
      return s ? { id: s.user.id, name: s.user.name, email: s.user.email } : null;
    },
    hasPassword: async (id) => !!(await db.collection('account').findOne({ userId: ObjectId.isValid(id) ? { $in: [new ObjectId(id), id] } : id, providerId: 'credential' } as object)),
  });
  // A first connection that fails is tried again with the next request.
  let ready: Promise<unknown> | null = null;
  const connect = () =>
    (ready ??= client
      .connect()
      .then(() => ensureIndexes(db))
      .catch((e) => {
        ready = null;
        throw e;
      }));
  return {
    fetch: async (req: Request): Promise<Response> => {
      try {
        await connect();
      } catch (e) {
        console.error('Sin base de datos:', e);
        return Response.json({ error: 'El servicio de cuentas no está disponible.' }, { status: 503 });
      }
      return app.fetch(req);
    },
    close: () => client.close(),
  };
}
