import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { PROTOCOL, SOCKET_PATH } from '@wts/net';
import { DEFAULT_SKIN } from '@wts/render/skin';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { attachOnline } from '../src/online';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Msg = any;
let http: Server;
let stop: () => void;
let port = 0;
beforeAll(async () => {
  http = createServer((_, res) => res.end('ok'));
  stop = attachOnline(http);
  await new Promise<void>((r) => http.listen(0, '127.0.0.1', r));
  port = (http.address() as AddressInfo).port;
});
afterAll(() => {
  stop();
  http.close();
});

/** A real connection that remembers what arrives. */
async function person(name: string) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}${SOCKET_PATH}`);
  const got: Msg[] = [];
  ws.on('message', (d) => got.push(JSON.parse(d.toString())));
  await new Promise((r, no) => ws.once('open', r).once('error', no));
  const send = (m: object) => ws.send(JSON.stringify(m));
  const until = async (ok: (m: Msg) => boolean): Promise<Msg> => {
    for (let i = 0; i < 1300; i++) {
      const m = got.find(ok);
      if (m) return m;
      await new Promise((r) => setTimeout(r, 10));
    }
    throw new Error('No ha llegado: ' + got.map((m) => m.t).slice(-5).join());
  };
  send({ t: 'hello', v: PROTOCOL, name, skin: DEFAULT_SKIN });
  await until((m) => m.t === 'welcome');
  return { ws, got, send, until };
}
const setup = { mode: 'tdm', map: 'house', level: 'easy', bots: 3, allies: 1, enemies: 2, coop: false, open: true, min: 1 };

it('dos personas se encuentran en la misma partida y una se va', async () => {
  const ana = await person('Ana');
  ana.send({ t: 'create', setup });
  const { code } = await ana.until((m) => m.t === 'match');
  // Alone and with a minimum of one: ten seconds and it starts.
  ana.send({ t: 'ready', loadout: { primary: 'rifle', secondary: 'pistol' } });
  await ana.until((m) => m.t === 's' && m.me);

  const leo = await person('Leo');
  leo.send({ t: 'rooms' });
  expect((await leo.until((m) => m.t === 'rooms')).list.map((r: Msg) => r.code)).toContain(code);
  leo.send({ t: 'join', code: code.toLowerCase() });
  const match = await leo.until((m) => m.t === 'match');
  expect(match.players.filter((p: Msg) => p.human).map((p: Msg) => p.name)).toEqual(['Ana']);
  leo.send({ t: 'ready', loadout: { primary: 'rifle', secondary: 'pistol' } });
  await ana.until((m) => m.t === 'join' && m.p.name === 'Leo');

  leo.ws.close();
  await ana.until((m) => m.t === 'gone');
  ana.ws.close();
}, 20_000);

it('la basura no tumba el servidor y un código que no existe se explica', async () => {
  const p = await person('X');
  p.ws.send('{no es json');
  p.send({ t: 'create', setup: { mode: 'nada' } });
  const q = await person('Y');
  q.send({ t: 'join', code: 'ZZZZ' });
  expect((await q.until((m) => m.t === 'error')).text).toBeTruthy();
  p.ws.close();
  q.ws.close();
});

it('solo atiende en su dirección', async () => {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/otra`);
  ws.on('error', () => {});
  const opened = await Promise.race([new Promise((r) => ws.once('open', () => r(true)).once('error', () => r(false))), new Promise((r) => setTimeout(() => r(false), 300))]);
  expect(opened).toBe(false);
  ws.terminate();
});
