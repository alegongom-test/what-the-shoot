import { LESSONS, noTotals, RANKINGS, Report, SKINS, type MatchList, type Profile, type RankingId, type ServiceInfo, type Source } from '@wts/account';
import { makeTicket, sameKey } from '@wts/account/ticket';
import { parseSkin } from '@wts/render/skin';
import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { cors } from 'hono/cors';
import type { Db } from 'mongodb';
import { z } from 'zod';
import type { ApiConfig } from './config';
import { addMatch, globalStats, learn, listMatches, playerOf, putSkin, ranking, rename, saveMatch, sentLately, wear } from './store';

export interface User {
  id: string;
  name: string;
  email: string;
}
export interface AppParts {
  db: Db;
  config: Pick<ApiConfig, 'origins' | 'google' | 'mail' | 'serverKey' | 'cronKey' | 'limits' | 'every'>;
  /** Who's asking, or null. */
  userOf: (req: Request) => Promise<User | null>;
  /** Whether that person has a password. */
  hasPassword?: (id: string) => Promise<boolean>;
  auth?: (req: Request) => Promise<Response>;
}
const Name = z.string().transform((s) => s.replace(/[\p{C}\p{Z}]+/gu, ' ').trim().slice(0, 16)).pipe(z.string().min(1));
const Slot = z.coerce.number().int().min(0).max(SKINS - 1);
const Course = z.object({ done: z.array(z.string().regex(/^[a-z0-9-]{1,24}$/)).max(LESSONS), out: z.boolean() });
const Results = z.array(z.object({ user: z.string().min(1).max(64), name: z.string().max(40), report: Report })).max(64);

/** Everything under /api. It's given the database and who's asking, so it runs anywhere and can be tested. */
export function createApp({ db, config, userOf, hasPassword, auth }: AppParts) {
  const app = new Hono<{ Variables: { user: User } }>().basePath('/api');
  app.use('*', bodyLimit({ maxSize: 512 * 1024 }));
  if (config.origins.length) app.use('*', cors({ origin: config.origins, credentials: true }));
  app.onError((e, c) => {
    console.error(e);
    return c.json({ error: 'El servicio de cuentas ha fallado. Prueba otra vez.' }, 500);
  });
  const no = (c: Context, status: 400 | 401 | 403 | 404 | 409 | 429, error: string) => c.json({ error }, status);

  app.get('/health', (c) => c.json({ ok: true }));
  app.get('/info', (c) => c.json({ google: !!config.google, mail: config.mail !== 'none' } satisfies ServiceInfo));
  if (auth) app.on(['GET', 'POST'], '/auth/*', (c) => auth(c.req.raw));

  // ---------- other machines ----------
  const bearer = (c: Context) => c.req.header('authorization')?.replace(/^Bearer /, '') ?? '';
  app.post('/results', async (c) => {
    if (!config.serverKey || !sameKey(bearer(c), config.serverKey)) return no(c, 401, 'Clave incorrecta.');
    const list = Results.safeParse(await c.req.json().catch(() => null));
    if (!list.success) return no(c, 400, 'Resultados no válidos.');
    for (const { user, name, report } of list.data) {
      await playerOf(db, user, name);
      await addMatch(db, user, 'online', report, config.limits);
    }
    return c.json({ ok: true });
  });
  app.get('/cron/global', async (c) => {
    if (!config.cronKey || !sameKey(bearer(c), config.cronKey)) return no(c, 401, 'Clave incorrecta.');
    return c.json(await globalStats(db, config.every, true));
  });

  // The same for everybody: whatever is in between may keep it.
  app.get('/global', async (c) => {
    const g = await globalStats(db, config.every);
    const left = Math.max(30, Math.round((g.at + g.every * 60_000 - Date.now()) / 1000));
    c.header('cache-control', `public, max-age=60, s-maxage=${left}`);
    return c.json(g);
  });

  // ---------- people ----------
  app.use('*', async (c, next) => {
    const user = await userOf(c.req.raw);
    if (!user) return no(c, 401, 'Tienes que iniciar sesión.');
    c.set('user', user);
    c.header('cache-control', 'no-store');
    return next();
  });
  const profile = async (user: User): Promise<Profile> => {
    const { name, skins, active, course } = await playerOf(db, user.id, user.name);
    return { id: user.id, name, email: user.email, skins, active, password: (await hasPassword?.(user.id)) ?? true, course: course ?? null };
  };
  app.get('/me', async (c) => c.json(await profile(c.var.user)));
  app.put('/me/name', async (c) => {
    const name = Name.safeParse(((await c.req.json().catch(() => null)) as { name?: unknown } | null)?.name);
    if (!name.success) return no(c, 400, 'Ese nombre no vale.');
    await playerOf(db, c.var.user.id, name.data);
    await rename(db, c.var.user.id, name.data);
    return c.json(await profile(c.var.user));
  });
  app.put('/me/skins/:slot', async (c) => {
    const slot = Slot.safeParse(c.req.param('slot'));
    const skin = parseSkin(await c.req.json().catch(() => null));
    if (!slot.success || !skin) return no(c, 400, 'Ese personaje no es válido.');
    await playerOf(db, c.var.user.id, c.var.user.name);
    await putSkin(db, c.var.user.id, slot.data, skin);
    await wear(db, c.var.user.id, slot.data);
    return c.json(await profile(c.var.user));
  });
  app.put('/me/active', async (c) => {
    const slot = Slot.safeParse(((await c.req.json().catch(() => null)) as { slot?: unknown } | null)?.slot);
    const p = await playerOf(db, c.var.user.id, c.var.user.name);
    if (!slot.success || !p.skins[slot.data]) return no(c, 400, 'En ese hueco no hay ningún personaje.');
    await wear(db, p._id, slot.data);
    return c.json(await profile(c.var.user));
  });
  /** How far one has got in the tutorial. */
  app.put('/me/course', async (c) => {
    const course = Course.safeParse(await c.req.json().catch(() => null));
    const p = await playerOf(db, c.var.user.id, c.var.user.name);
    if (!course.success || new Set([...(p.course?.done ?? []), ...course.data.done]).size > LESSONS) return no(c, 400, 'Esas lecciones no son válidas.');
    await learn(db, p._id, course.data);
    return c.json(await profile(c.var.user));
  });
  /** What the match server asks for to know who one is. */
  app.get('/me/ticket', async (c) => {
    if (!config.serverKey) return c.json({ ticket: '' });
    const { name } = await playerOf(db, c.var.user.id, c.var.user.name);
    return c.json({ ticket: makeTicket({ user: c.var.user.id, name }, config.serverKey) });
  });

  // ---------- matches ----------
  const sourceOf = (c: Context): Source | null => (['local', 'online'] as const).find((s) => s === c.req.query('source')) ?? null;
  app.get('/me/stats', async (c) => {
    const { local, online, created } = await playerOf(db, c.var.user.id, c.var.user.name);
    // Accounts from before some of the figures existed.
    return c.json({ local: { ...noTotals(), ...local }, online: { ...noTotals(), ...online }, created });
  });
  app.get('/me/matches', async (c) => {
    const list = (['recent', 'best', 'saved'] as MatchList[]).find((l) => l === c.req.query('list')) ?? 'recent';
    return c.json(await listMatches(db, c.var.user.id, list, sourceOf(c)));
  });
  /** Matches against bots, that the browser counts itself. */
  app.post('/me/matches', async (c) => {
    const report = Report.safeParse(await c.req.json().catch(() => null));
    if (!report.success) return no(c, 400, 'Esa partida no es válida.');
    if (report.data.result.seconds < config.limits.shortest) return c.json({ match: null });
    if ((await sentLately(db, c.var.user.id)) > config.limits.perHour) return no(c, 429, 'Demasiadas partidas en una hora.');
    await playerOf(db, c.var.user.id, c.var.user.name);
    return c.json({ match: await addMatch(db, c.var.user.id, 'local', report.data, config.limits) });
  });
  app.put('/me/matches/:id/saved', async (c) => {
    const saved = ((await c.req.json().catch(() => null)) as { saved?: unknown } | null)?.saved === true;
    const r = await saveMatch(db, c.var.user.id, c.req.param('id'), saved);
    if (r === 'full') return no(c, 409, 'Ya tienes 5 partidas guardadas: quita una antes.');
    if (r === 'missing') return no(c, 404, 'Esa partida ya no está.');
    return c.json({ ok: true });
  });
  app.get('/rankings', async (c) => {
    const by = Object.hasOwn(RANKINGS, c.req.query('by') ?? '') ? (c.req.query('by') as RankingId) : 'xp';
    return c.json(await ranking(db, sourceOf(c) ?? 'online', by, c.var.user.id));
  });
  app.notFound((c) => c.json({ error: 'No existe.' }, 404));
  return app;
}
