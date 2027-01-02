import { KEPT, levelOf, noTotals, oddities, Limits, worth, type Report } from '@wts/account';
import { makeTicket, readTicket } from '@wts/account/ticket';
import { DEFAULT_SKIN } from '@wts/render/skin';
import type { MatchResult } from '@wts/sim';
import { MongoClient, type Db } from 'mongodb';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app';
import { createApi } from '../src/index';
import { readApiConfig } from '../src/config';

let mongo: MongoMemoryServer;
let client: MongoClient;
let db: Db;
const env = { BETTER_AUTH_SECRET: 'secreto-de-prueba-0123456789abcdef', BETTER_AUTH_URL: 'http://localhost:5180', WTS_SERVER_KEY: 'clave-del-servidor', CRON_SECRET: 'cron', WTS_MAIL: 'console' };

beforeAll(async () => {
  mongo = await MongoMemoryServer.create({ binary: { version: '7.0.24' } });
  client = await MongoClient.connect(mongo.getUri());
}, 120_000);
afterAll(async () => {
  await client?.close();
  await mongo?.stop();
});
beforeEach(async () => {
  db = client.db(`t${Math.random().toString(36).slice(2)}`);
});

const result = (o: Partial<MatchResult> = {}): MatchResult => ({
  mode: 'ffa', map: 'house', mapName: 'Casa', rules: {}, people: 1, players: 6, seconds: 300, won: true, place: 1, score: 12, kills: 12, deaths: 4, assists: 1, heads: 3, shots: 240, landed: 60, damage: 1500, streak: 5, mends: 0, round: 0, bosses: 0,
  weapons: { rifle: { shots: 240, kills: 12 } }, left: false, ...o,
});
let n = 0;
const report = (o: Partial<MatchResult> = {}, at = Date.now()): Report => ({ id: `partida-${++n}`, at, result: result(o) });

/** The service with a made-up login: who one is comes in the header. */
function service(limits = Limits.parse({}), every = 15) {
  const app = createApp({
    db,
    config: { origins: [], google: null, mail: 'none', serverKey: env.WTS_SERVER_KEY, cronKey: env.CRON_SECRET, limits, every },
    userOf: async (r) => {
      const id = r.headers.get('x-user');
      return id ? { id, name: id, email: `${id}@x.es` } : null;
    },
  });
  return async (user: string | null, method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
    const r = await app.request(`/api${path}`, { method, headers: { 'content-type': 'application/json', ...(user ? { 'x-user': user } : {}), ...headers }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    return { status: r.status, body: (await r.json()) as any };
  };
}

describe('perfil', () => {
  it('sin sesión no se ve nada personal', async () => {
    const ask = service();
    for (const p of ['/me', '/me/stats', '/me/matches', '/rankings', '/me/ticket']) expect((await ask(null, 'GET', p)).status).toBe(401);
    expect((await ask(null, 'GET', '/info')).body).toEqual({ google: false, mail: false });
  });

  it('guarda hasta tres personajes y se elige cuál se pisa y cuál se usa', async () => {
    const ask = service();
    expect((await ask('ana', 'GET', '/me')).body).toMatchObject({ name: 'ana', skins: [null, null, null], active: 0 });
    for (const slot of [0, 1, 2]) await ask('ana', 'PUT', `/me/skins/${slot}`, { ...DEFAULT_SKIN, name: `P${slot}` });
    const p = (await ask('ana', 'PUT', '/me/skins/1', { ...DEFAULT_SKIN, name: 'Otro' })).body;
    expect(p.skins.map((s: { name: string }) => s.name)).toEqual(['P0', 'Otro', 'P2']);
    expect(p.active).toBe(1);
    expect((await ask('ana', 'PUT', '/me/active', { slot: 2 })).body.active).toBe(2);
    expect((await ask('ana', 'PUT', '/me/skins/3', DEFAULT_SKIN)).status).toBe(400);
    expect((await ask('ana', 'PUT', '/me/skins/0', { hola: 1 })).status).toBe(400);
    expect((await ask('leo', 'PUT', '/me/active', { slot: 1 })).status).toBe(400);
  });

  it('recuerda hasta dónde se ha llegado en el tutorial', async () => {
    const ask = service();
    expect((await ask('ana', 'GET', '/me')).body.course).toEqual({ done: [], out: false });
    await ask('ana', 'PUT', '/me/course', { done: ['steps'], out: false });
    // Another device, that didn't know about the first lesson.
    expect((await ask('ana', 'PUT', '/me/course', { done: ['weapons'], out: true })).body.course).toEqual({ done: ['steps', 'weapons'], out: true });
    for (const bad of [{ done: ['$x'], out: false }, { done: 'steps', out: false }, { done: [] }, { done: Array.from({ length: 101 }, (_, i) => `l${i}`), out: false }]) expect((await ask('ana', 'PUT', '/me/course', bad)).status).toBe(400);
    // Who was here before the tutorial isn't made to go through it.
    await db.collection<{ _id: string }>('players').updateOne({ _id: 'ana' }, { $unset: { course: '' } });
    expect((await ask('ana', 'GET', '/me')).body.course).toBeNull();
    expect((await ask('ana', 'PUT', '/me/course', { done: ['zone'], out: true })).body.course).toEqual({ done: ['zone'], out: true });
  });
});

describe('partidas', () => {
  it('suma lo de cada una, y la misma dos veces cuenta una', async () => {
    const ask = service();
    const one = report();
    expect((await ask('ana', 'POST', '/me/matches', one)).body.match.worth).toBe(worth(one.result));
    expect((await ask('ana', 'POST', '/me/matches', one)).body.match).toBeNull();
    await ask('ana', 'POST', '/me/matches', report({ won: false, kills: 3, streak: 2, heads: 0, map: 'tower', weapons: { smg: { shots: 90, kills: 3 } } }));
    const { local, online } = (await ask('ana', 'GET', '/me/stats')).body;
    expect(local).toMatchObject({ matches: 2, wins: 1, losses: 1, kills: 15, streak: 5, bestKills: 12, maps: { house: { n: 1 }, tower: { n: 1 } }, weapons: { rifle: { kills: 12 }, smg: { kills: 3 } } });
    expect(online).toEqual(noTotals());
  });

  it('lo imposible se guarda marcado y no suma; los límites se pueden cambiar', async () => {
    const ask = service();
    const m = (await ask('ana', 'POST', '/me/matches', report({ kills: 5000, weapons: {} }))).body.match;
    expect(m).toMatchObject({ odd: ['bajas'], worth: 0 });
    expect((await ask('ana', 'GET', '/me/stats')).body.local.matches).toBe(0);
    expect((await ask('ana', 'GET', '/me/matches?list=best')).body).toEqual([]);
    expect(oddities(result(), Limits.parse({}))).toEqual([]);
    expect(oddities(result(), Limits.parse({ kills: 1 }))).toEqual(['bajas']);
    expect(oddities(result({ heads: 40 }), Limits.parse({}))).toContain('cuentas');
  });

  it('nombres raros no llegan a la base de datos', async () => {
    const ask = service();
    for (const bad of [{ map: 'a.b' }, { map: '$set' }, { weapons: { 'x.y': { shots: 1, kills: 1 } } }]) expect((await ask('ana', 'POST', '/me/matches', report(bad))).status).toBe(400);
    expect((await ask('ana', 'POST', '/me/matches', { ...report(), id: 'a b' })).status).toBe(400);
  });

  it('quedan las 100 últimas, las 10 mejores y hasta 5 guardadas a mano', async () => {
    const ask = service(Limits.parse({ perHour: 1000 }));
    const t = Date.now() - 1e8;
    const old = Array.from({ length: 16 }, (_, i) => report({ kills: 20 + (i < 10 ? i : -i) }, t + i * 1000));
    for (const r of old) await ask('ana', 'POST', '/me/matches', r);
    // The worst ones, kept by hand; the sixth doesn't fit.
    for (const r of old.slice(10, 15)) expect((await ask('ana', 'PUT', `/me/matches/${r.id}/saved`, { saved: true })).status).toBe(200);
    expect((await ask('ana', 'PUT', `/me/matches/${old[15]!.id}/saved`, { saved: true })).status).toBe(409);
    for (let i = 0; i < 104; i++) await ask('ana', 'POST', '/me/matches', report({ kills: 1, streak: 1, heads: 0, weapons: {} }, t + 1e6 + i * 1000));
    const list = async (l: string) => (await ask('ana', 'GET', `/me/matches?list=${l}`)).body as { id: string }[];
    expect(await list('recent')).toHaveLength(KEPT.recent);
    expect((await list('best')).map((m) => m.id).sort()).toEqual(old.slice(0, 10).map((r) => r.id).sort());
    expect((await list('saved')).map((m) => m.id).sort()).toEqual(old.slice(10, 15).map((r) => r.id).sort());
    expect(await db.collection('matches').countDocuments()).toBe(115);
    // Letting one go makes room for another.
    await ask('ana', 'PUT', `/me/matches/${old[10]!.id}/saved`, { saved: false });
    expect((await ask('ana', 'PUT', `/me/matches/${old[0]!.id}/saved`, { saved: true })).status).toBe(200);
  }, 30_000);

  it('no se pueden enviar sin parar', async () => {
    const ask = service(Limits.parse({ perHour: 2 }));
    const codes = [];
    for (let i = 0; i < 3; i++) codes.push((await ask('ana', 'POST', '/me/matches', report())).status);
    expect(codes).toEqual([200, 200, 429]);
  });
});

describe('en línea', () => {
  it('solo el servidor de partidas, con su clave, envía resultados', async () => {
    const ask = service();
    const body = [{ user: 'ana', name: 'Ana', report: report({ people: 3 }) }];
    expect((await ask('ana', 'POST', '/results', body)).status).toBe(401);
    expect((await ask(null, 'POST', '/results', body, { authorization: 'Bearer otra' })).status).toBe(401);
    expect((await ask(null, 'POST', '/results', body, { authorization: `Bearer ${env.WTS_SERVER_KEY}` })).status).toBe(200);
    const { local, online } = (await ask('ana', 'GET', '/me/stats')).body;
    expect([local.matches, online.matches]).toEqual([0, 1]);
  });

  it('el pase dice quién es, caduca y no se puede falsificar', async () => {
    const { ticket } = (await service()('ana', 'GET', '/me/ticket')).body;
    expect(readTicket(ticket, env.WTS_SERVER_KEY)).toEqual({ user: 'ana', name: 'ana' });
    expect(readTicket(ticket, 'otra clave')).toBeNull();
    expect(readTicket(ticket, env.WTS_SERVER_KEY, Date.now() + 3600_000)).toBeNull();
    const [, mark] = ticket.split('.');
    expect(readTicket(`${makeTicket({ user: 'leo', name: 'x' }, 'mala').split('.')[0]}.${mark}`, env.WTS_SERVER_KEY)).toBeNull();
    for (const bad of ['', '.', 'a.b.c', 'hola']) expect(readTicket(bad, env.WTS_SERVER_KEY)).toBeNull();
  });
});

describe('rankings y globales', () => {
  it('ordena por lo que se pida, sin mezclar local y en línea, y dice en qué puesto está uno', async () => {
    const ask = service();
    for (const [who, kills] of [['ana', 5], ['leo', 9], ['eva', 7]] as const) await ask(who, 'POST', '/me/matches', report({ kills, streak: 1, heads: 0, weapons: {} }));
    const r = (await ask('eva', 'GET', '/rankings?by=kills&source=local')).body;
    expect(r.rows.map((x: { name: string; me: boolean }) => [x.name, x.me])).toEqual([['leo', false], ['eva', true], ['ana', false]]);
    expect((await ask('eva', 'GET', '/rankings?by=kills&source=online')).body).toEqual({ rows: [], mine: null });
    expect((await ask('eva', 'GET', '/rankings?by=ratio&source=local')).body.rows).toEqual([]);
  });

  it('las globales se calculan como mucho cada 15 minutos, aunque pregunten muchos a la vez', async () => {
    const ask = service();
    await ask('ana', 'POST', '/me/matches', report());
    await ask('leo', 'POST', '/me/matches', report({ map: 'tower' }));
    const all = await Promise.all(Array.from({ length: 8 }, () => ask(null, 'GET', '/global')));
    expect(all.every((r) => r.status === 200)).toBe(true);
    expect(all[0]!.body).toMatchObject({ players: 2, active: 2, every: 15, local: { matches: 2, kills: 24, streak: 5, maps: { house: { n: 1 }, tower: { n: 1 } }, weapons: { rifle: { kills: 24 } } }, online: { matches: 0 } });
    await ask('ana', 'POST', '/me/matches', report());
    expect((await ask(null, 'GET', '/global')).body.local.matches).toBe(2);
    const later = Date.now() + 16 * 60_000;
    const clock = vi.spyOn(Date, 'now').mockReturnValue(later);
    expect((await ask(null, 'GET', '/global')).body.local.matches).toBe(3);
    clock.mockRestore();
    expect((await ask(null, 'GET', '/cron/global')).status).toBe(401);
    expect((await ask(null, 'GET', '/cron/global', undefined, { authorization: 'Bearer cron' })).status).toBe(200);
  });
});

describe('cuentas de verdad', () => {
  const start = () => {
    const api = createApi(readApiConfig({ ...env, MONGODB_URI: mongo.getUri(), MONGODB_DB: db.databaseName }));
    let cookie = '';
    const ask = async (method: string, path: string, body?: unknown) => {
      const r = await api.fetch(new Request(`http://localhost:5180/api${path}`, { method, headers: { 'content-type': 'application/json', origin: 'http://localhost:5180', ...(cookie ? { cookie } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }));
      const set = r.headers.getSetCookie().map((c) => c.split(';')[0]!);
      if (set.length) cookie = set.filter((c) => !c.endsWith('=')).join('; ');
      return { status: r.status, body: (await r.json().catch(() => null)) as any };
    };
    return { api, ask, out: () => (cookie = '') };
  };

  it('crear, salir, entrar, cambiar la contraseña, olvidarla y borrar la cuenta', async () => {
    const { api, ask, out } = start();
    const mail = 'ana@ejemplo.es';
    expect((await ask('POST', '/auth/sign-up/email', { email: mail, password: 'corta', name: 'Ana' })).status).toBe(400);
    expect((await ask('POST', '/auth/sign-up/email', { email: mail, password: 'primera-clave', name: 'Ana' })).status).toBe(200);
    expect((await ask('GET', '/me')).body).toMatchObject({ name: 'Ana', email: mail, password: true });

    expect((await ask('POST', '/auth/change-password', { currentPassword: 'mal', newPassword: 'segunda-clave' })).status).toBe(400);
    expect((await ask('POST', '/auth/change-password', { currentPassword: 'primera-clave', newPassword: 'segunda-clave', revokeOtherSessions: true })).status).toBe(200);
    await ask('POST', '/auth/sign-out', {});
    out();
    expect((await ask('GET', '/me')).status).toBe(401);
    expect((await ask('POST', '/auth/sign-in/email', { email: mail, password: 'primera-clave' })).status).toBe(401);

    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    expect((await ask('POST', '/auth/request-password-reset', { email: mail, redirectTo: 'http://localhost:5180/' })).status).toBe(200);
    await vi.waitFor(() => expect(log).toHaveBeenCalled());
    const token = /reset-password\/([^?\s]+)/.exec(log.mock.calls.flat().join(' '))![1]!;
    log.mockRestore();
    expect((await ask('POST', '/auth/reset-password', { token, newPassword: 'tercera-clave' })).status).toBe(200);
    expect((await ask('POST', '/auth/reset-password', { token, newPassword: 'cuarta-clave' })).status).toBe(400);
    expect((await ask('POST', '/auth/sign-in/email', { email: mail, password: 'tercera-clave' })).status).toBe(200);

    await ask('POST', '/me/matches', report());
    expect((await ask('POST', '/auth/delete-user', { password: 'tercera-clave' })).status).toBe(200);
    expect(await db.collection('players').countDocuments()).toBe(0);
    expect(await db.collection('matches').countDocuments()).toBe(0);
    await api.close();
  }, 30_000);
});

it('los niveles empiezan en 1 y cuestan cada vez más', () => {
  expect(levelOf(0)).toEqual({ level: 1, into: 0, size: 500 });
  expect(levelOf(499).level).toBe(1);
  expect(levelOf(500)).toEqual({ level: 2, into: 0, size: 1000 });
  expect(levelOf(1500).level).toBe(3);
});
