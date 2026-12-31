import { DEFAULT_SKIN } from '@wts/render/skin';
import { TICK, weaponById } from '@wts/sim';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { OnlineMatch, PROTOCOL, type ClientMessage, type MatchStart, type RoomSetup, type ServerMessage } from '../src';
import { Lobby } from '../src/server';

const setup: RoomSetup = { mode: 'horde', map: 'office', level: 'easy', bots: 0, allies: 0, enemies: 1, coop: false, open: true, min: 2, wait: 90 };
const loadout = { primary: 'rifle', secondary: 'pistol' };
let now = 0;
beforeEach(() => {
  now = 0;
  vi.spyOn(Date, 'now').mockImplementation(() => 1e12 + now * 1000);
});
afterEach(() => void vi.restoreAllMocks());

function lobby() {
  const l = new Lobby();
  const run = (s: number) => {
    for (let i = 0; i < s / TICK; i++, now += TICK) l.step();
  };
  const person = () => {
    const got: ServerMessage[] = [];
    const peer = l.connect((t) => got.push(JSON.parse(t) as ServerMessage), () => {});
    const send = (m: ClientMessage) => peer.receive(JSON.stringify(m));
    send({ t: 'hello', v: PROTOCOL, name: 'Ana', skin: DEFAULT_SKIN });
    const last = <T extends ServerMessage['t']>(t: T) => got.filter((m) => m.t === t).at(-1) as Extract<ServerMessage, { t: T }> | undefined;
    return { got, send, last, id: last('welcome')!.id };
  };
  const pair = (more: Partial<RoomSetup> = {}) => {
    const [a, b] = [person(), person()];
    now += 2;
    a.send({ t: 'create', setup: { ...setup, ...more } });
    const code = a.last('match')!.code;
    return { a, b, code, room: l.rooms.get(code)! };
  };
  return { run, pair };
}

it('a los 90 segundos empieza con quien esté listo, y el otro entra después', () => {
  const { run, pair } = lobby();
  const { a, b, code, room } = pair();
  a.send({ t: 'ready', loadout });
  run(100);
  // Alone there aren't enough people: the time doesn't run.
  expect(a.last('wait')).toMatchObject({ left: null, due: null });
  b.send({ t: 'join', code });
  b.send({ t: 'stroll' });
  expect(a.last('wait')).toMatchObject({ left: null, due: 90 });
  run(89);
  expect(room.waiting).toBe(true);
  run(2);
  expect(room.waiting).toBe(false);
  expect(room.match.people.map((p) => p.id)).toEqual([a.id]);
  expect(a.last('gone')).toMatchObject({ id: b.id });
  b.send({ t: 'ready', loadout });
  expect(room.match.people.map((p) => p.id)).toEqual([a.id, b.id]);
});

it('sin nadie listo sigue esperando, y si no hay límite también', () => {
  const { run, pair } = lobby();
  const { a, b, code, room } = pair();
  b.send({ t: 'join', code });
  run(95);
  expect(room.waiting).toBe(true);
  a.send({ t: 'ready', loadout });
  run(0.1);
  expect(room.waiting).toBe(false);
  const other = lobby();
  const p = other.pair({ wait: 0 });
  p.b.send({ t: 'join', code: p.code });
  p.a.send({ t: 'ready', loadout });
  other.run(100);
  expect(p.room.waiting).toBe(true);
});

it('el servidor sortea las armas, solo deja elegir de esas y se puede cambiar de idea', () => {
  const { run, pair } = lobby();
  const { a, room } = pair({ min: 1 });
  a.send({ t: 'stroll' });
  a.send({ t: 'first', weapon: 'lmg' });
  expect(a.last('gifts')).toBeUndefined();
  a.send({ t: 'gifts' });
  const { list, first } = a.last('gifts')!;
  expect(list).toHaveLength(3);
  expect(first).toBeNull();
  a.send({ t: 'first', weapon: 'sumidero' });
  expect(a.last('gifts')!.first).toBeNull();
  for (const w of [list[0]!, list[2]!]) {
    a.send({ t: 'first', weapon: w });
    expect(a.last('gifts')!.first).toBe(w);
  }
  // Asking again at once doesn't give others.
  a.send({ t: 'gifts' });
  expect(a.last('gifts')!.list).toEqual(list);
  // The pistol may change too, and nobody brings a first weapon of their own.
  a.send({ t: 'loadout', loadout: { ...loadout, secondary: 'revolver', first: 'lmg' } as typeof loadout });
  a.send({ t: 'ready', loadout: { ...loadout, secondary: 'revolver' } });
  run(11);
  expect(room.waiting).toBe(false);
  expect(room.match.player(a.id)!.weapons.map((w) => w.id)).toEqual([list[2], 'revolver']);
  a.send({ t: 'first', weapon: list[0]! });
  expect(room.match.player(a.id)!.weapons[0]!.id).toBe(list[2]);
});
it('si se cambia de mapa o de modo antes de empezar, se conservan las armas sorteadas y la elegida', () => {
  const { run, pair } = lobby();
  const { a, b, code, room } = pair({ min: 1 });
  b.send({ t: 'join', code });
  for (const p of [a, b]) p.send({ t: 'gifts' });
  const [mine, theirs] = [a, b].map((p) => p.last('gifts')!.list);
  a.send({ t: 'first', weapon: mine![1]! });
  const change = (more: Partial<RoomSetup>) => {
    now += 2;
    for (const p of [a, b]) p.got.length = 0;
    a.send({ t: 'next', setup: { ...setup, min: 1, ...more } });
  };
  change({ map: 'flat' });
  expect(a.last('gifts')).toEqual({ t: 'gifts', list: mine, first: mine![1] });
  // Whoever hadn't chosen yet still has the same three.
  expect(b.last('gifts')).toEqual({ t: 'gifts', list: theirs, first: null });
  // The browser forgets them with each match: they have to come after it.
  expect(a.got.findIndex((m) => m.t === 'gifts')).toBeGreaterThan(a.got.findIndex((m) => m.t === 'match'));
  // Where there are no first weapons they're kept for later.
  change({ mode: 'ffa' });
  expect(a.last('gifts')).toBeUndefined();
  change({ mode: 'bosses' });
  expect(a.last('gifts')!.first).toBe(mine![1]);
  for (const p of [a, b]) p.send({ t: 'ready', loadout });
  run(11);
  expect(room.match.player(a.id)!.weapons[0]!.id).toBe(mine![1]);
  // Once used, the next match starts without it.
  change({});
  expect(a.last('gifts')).toBeUndefined();
}, 20_000);
it('si una de las sorteadas ya no vale, salen otras tres sin pedirlas', () => {
  const { pair } = lobby();
  const { a, room } = pair({ min: 1 });
  a.send({ t: 'gifts' });
  const m = room.members.get(a.id)!;
  // (A crazy one, which nobody may start with.)
  m.gifts = ['sumidero', 'rifle', 'smg'];
  m.first = 'sumidero';
  now += 2;
  a.send({ t: 'next', setup: { ...setup, rules: { crazy: 0 } } });
  const { list, first } = a.last('gifts')!;
  expect(list).toHaveLength(3);
  expect(list).not.toContain('sumidero');
  expect(first).toBeNull();
});
it('el servidor decide cuántas bajas hacen falta para cada recompensa', () => {
  const l = new Lobby({ rewards: { horde: [2, 4, 6] } });
  const got: ServerMessage[] = [];
  const peer = l.connect((t) => got.push(JSON.parse(t) as ServerMessage), () => {});
  const send = (m: ClientMessage) => peer.receive(JSON.stringify(m));
  send({ t: 'hello', v: PROTOCOL, name: 'Ana', skin: DEFAULT_SKIN });
  now += 2;
  send({ t: 'create', setup });
  const start = () => got.filter((m) => m.t === 'match').at(-1) as MatchStart;
  expect(start().rewards).toEqual([2, 4, 6]);
  expect(new OnlineMatch(start(), 'x', 'Ana', () => {}).match.rewards).toEqual([2, 4, 6]);
  now += 2;
  send({ t: 'next', setup: { ...setup, mode: 'ffa' } });
  expect(start().rewards).toEqual([3, 5, 8]);
});
it('las pistolas de la prueba existen', () => expect(weaponById('revolver').slot).toBe('secondary'));
