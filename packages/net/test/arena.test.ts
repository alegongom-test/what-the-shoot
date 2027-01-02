import { PRESETS } from '@wts/render/skin';
import { ARENA, idleInput, TICK, type GameEvent, type Input } from '@wts/sim';
import { afterEach, expect, it, vi } from 'vitest';
import { OnlineMatch, PROTOCOL, type ClientMessage, type MatchStart, type RoomSetup, type ServerMessage, type Snapshot } from '../src';
import { Lobby, type Peer } from '../src/server';

const setup: RoomSetup = { mode: 'arena', map: 'arena', level: 'easy', bots: 0, allies: 0, enemies: 0, coop: false, open: true, min: 1 };
const loadout = { primary: 'rifle', secondary: 'pistol' };
const LATENCY = 0.05;

afterEach(() => void vi.restoreAllMocks());

function net() {
  const lobby = new Lobby();
  let now = 0;
  // (The server counts messages per second, and here they go by much faster.)
  vi.spyOn(Date, 'now').mockImplementation(() => 1e12 + now * 1000);
  let wire: { at: number; run: () => void }[] = [];
  const later = (run: () => void) => wire.push({ at: now + LATENCY, run });
  const list: Browser[] = [];
  interface Browser {
    id: string;
    online: OnlineMatch;
    start: MatchStart;
    events: GameEvent[];
    errors: string[];
    input: Input;
    bytes: number[];
    /** Everything the server has told it, as it came. */
    got: Snapshot[];
    send(m: ClientMessage): void;
  }
  const browser = (name: string) => {
    const c = { id: '', events: [], errors: [], input: idleInput(), bytes: [], got: [] } as unknown as Browser;
    c.send = (m) => later(() => peer.receive(JSON.stringify(m)));
    const peer: Peer = lobby.connect((text) => later(() => {
      const m = JSON.parse(text) as ServerMessage;
      if (m.t === 'welcome') c.id = m.id;
      if (m.t === 'error') c.errors.push(m.text);
      if (m.t === 'match') {
        c.start = m;
        c.online = new OnlineMatch(m, c.id, name, (i) => c.send({ t: 'i', i }));
      }
      if (m.t === 'join') c.online?.join(m.p);
      if (m.t === 'gone') c.online?.leave(m.id);
      if (m.t === 'go') c.online?.begin();
      if (m.t !== 's') return;
      c.bytes.push(text.length);
      c.got.push(m);
      c.events.push(...c.online.receive(m, now));
    }), () => {});
    c.send({ t: 'hello', v: PROTOCOL, name, skin: PRESETS[0]! });
    list.push(c);
    return c;
  };
  const run = (seconds: number, each?: () => void) => {
    for (let t = 0; t < seconds; t += TICK) {
      now += TICK;
      const due = wire.filter((w) => w.at <= now);
      wire = wire.filter((w) => w.at > now);
      for (const w of due) w.run();
      each?.();
      lobby.step();
      for (const c of list) if (c.online) c.events.push(...c.online.tick({ ...c.input }), ...c.online.frame(now));
    }
  };
  /** A match of these people, already going. */
  const play = (names: string[], over: Partial<RoomSetup> = {}) => {
    const people = names.map(browser);
    people[0]!.send({ t: 'create', setup: { ...setup, ...over } });
    run(0.3);
    const room = [...lobby.rooms.values()][0]!;
    for (const p of people.slice(1)) p.send({ t: 'join', code: room.code });
    run(0.3);
    for (const p of people) p.send({ t: 'ready', loadout });
    run(0.3);
    room.left = TICK;
    run(0.9);
    return { people, room, match: room.match };
  };
  return { lobby, browser, run, play };
}

it('se ve lo mismo en las dos pantallas: la cuenta, los cofres, el anillo y quién gana', () => {
  const { play, run, browser } = net();
  const { people: [a, b], room, match } = play(['Ana', 'Bea']);
  const [ma, mb] = [a!.online.match, b!.online.match];
  expect(ma.arena).toMatchObject({ phase: 'ready', total: 2 });
  const closed = () => match.loot.filter((l) => l.kind === 'chest' && !l.open).length;
  expect([closed(), ma.loot.length, mb.loot.length]).toEqual([ARENA.chests, match.loot.length, match.loot.length]);
  // Nobody moves before its time, not even on their own screen.
  const at = { x: ma.player(a!.id)!.x, z: ma.player(a!.id)!.z };
  a!.input.forward = 1;
  run(3);
  expect(Math.hypot(ma.player(a!.id)!.x - at.x, ma.player(a!.id)!.z - at.z)).toBeLessThan(0.1);
  a!.input.forward = 0;
  run(ARENA.count);
  expect([match.arena!.phase, ma.arena!.phase, mb.arena!.phase]).toEqual(['peace', 'peace', 'peace']);

  // What lies there only travels when it changes.
  const sent = (c: typeof a) => c!.got.filter((s) => s.i).length;
  const before = sent(b);
  run(2);
  expect(sent(b)).toBe(before);
  const chest = match.loot.find((l) => l.kind === 'chest')!;
  const me = match.player(a!.id)!;
  Object.assign(me, { x: chest.x, y: chest.y, z: chest.z });
  run(0.4);
  a!.input.use = true;
  run(0.3);
  a!.input.use = false;
  run(0.3);
  expect(chest.open).toBe(true);
  expect(mb.loot.find((l) => l.id === chest.id)?.open).toBe(true);
  expect(mb.loot.length).toBe(match.loot.length);
  expect(b!.events.filter((e) => e.type === 'open')).toHaveLength(1);
  expect(sent(b)).toBeGreaterThan(before);

  // Somebody else comes: to watch.
  const c = browser('Caro');
  run(0.3);
  c.send({ t: 'join', code: room.code });
  run(0.3);
  c.send({ t: 'ready', loadout });
  run(0.5);
  expect([match.player(c.id)?.alive, match.arena!.alive, c.online.match.loot.length]).toEqual([false, 2, match.loot.length]);

  run(ARENA.peace);
  expect(mb.arena!.phase).toBe('open');
  const victim = match.player(b!.id)!;
  victim.protectedFor = 0;
  match.damage(me, victim, 500, 'pistol', false, victim, { x: 1, y: 0, z: 0 });
  run(0.5);
  expect([match.over, ma.arena!.won, mb.arena!.out]).toEqual([true, a!.id, [b!.id]]);
}, 60_000);

it('los bots se ponen antes de empezar, y nadie echa a uno que sigue vivo', () => {
  const { play, run, browser } = net();
  const { room, match } = play(['Ana'], { bots: 5 });
  expect(match.people).toHaveLength(6);
  run(ARENA.count + 0.5);
  const c = browser('Caro');
  run(0.3);
  c.send({ t: 'join', code: room.code });
  run(0.3);
  c.send({ t: 'ready', loadout });
  run(0.5);
  expect(match.people.filter((p) => p.bot)).toHaveLength(5);
  expect(match.people.filter((p) => p.alive)).toHaveLength(6);
}, 60_000);
