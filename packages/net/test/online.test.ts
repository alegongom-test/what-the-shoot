import { BUILTIN_MAPS } from '@wts/maps';
import { tower } from '../../sim/test/tower';
import { PRESETS } from '@wts/render/skin';
import { idleInput, TICK, type GameEvent, type Input } from '@wts/sim';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OnlineMatch, packInput, PROTOCOL, readInput, type ClientMessage, type MatchStart, type RoomSetup, type ServerMessage } from '../src';
import { Lobby, type Peer } from '../src/server';

const setup: RoomSetup = { mode: 'ffa', map: 'warehouse', level: 'easy', bots: 3, allies: 1, enemies: 2, coop: false, open: true, min: 1 };
const loadout = { primary: 'rifle', secondary: 'pistol' };

interface Browser {
  id: string;
  got: ServerMessage[];
  online: OnlineMatch | null;
  start: MatchStart | null;
  events: GameEvent[];
  input: Input;
  /** Size of each correction. */
  jumps: number[];
  send(m: ClientMessage): void;
  errors(): string[];
  quit(): void;
}

/** A server and its browsers, on a clock of their own and with a network that delays and jitters. */
function net(latency = 0, jitter = 0, opts?: ConstructorParameters<typeof Lobby>[0]) {
  const lobby = new Lobby(opts);
  let now = 0;
  const wire: { at: number; run: () => void }[] = [];
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  /** In order, as TCP delivers. */
  const line = () => {
    let last = 0;
    return (run: () => void) => wire.push({ at: (last = Math.max(last, now + latency + rnd() * jitter)), run });
  };
  const browsers: Browser[] = [];
  const browser = (name: string): Browser => {
    const [up, down] = [line(), line()];
    const got: ServerMessage[] = [];
    const c: Browser = {
      id: '', got, online: null, start: null, events: [], input: idleInput(), jumps: [],
      send: (m: ClientMessage) => up(() => peer.receive(JSON.stringify(m))),
      errors: () => got.filter((m) => m.t === 'error').map((m) => m.text),
      quit: () => up(() => peer.close()),
    };
    const peer: Peer = lobby.connect(
      (text) =>
        down(() => {
          const m = JSON.parse(text) as ServerMessage;
          if (m.t === 'welcome') c.id = m.id;
          if (m.t === 'match') {
            c.start = m;
            c.online = new OnlineMatch(m, c.id, name, (i) => c.send({ t: 'i', i }));
          }
          if (m.t === 'join') c.online?.join(m.p);
          if (m.t === 'gone') c.online?.leave(m.id);
          if (m.t === 'go') c.online?.begin();
          if (m.t === 's' && c.online) {
            c.events.push(...c.online.receive(m, now));
            const s = c.online.takeShift();
            c.jumps.push(Math.hypot(s.x, s.y, s.z));
          }
          if (m.t !== 's') got.push(m);
        }),
      () => {},
    );
    c.send({ t: 'hello', v: PROTOCOL, name, skin: PRESETS[0]! });
    browsers.push(c);
    return c;
  };
  const run = (seconds: number, each?: (t: number) => void) => {
    for (let t = 0; t < seconds; t += TICK) {
      now += TICK;
      // Whatever a message triggers goes out later, so the list may grow meanwhile.
      const due = wire.filter((w) => w.at <= now);
      for (const w of due) wire.splice(wire.indexOf(w), 1);
      for (const w of due) w.run();
      each?.(t);
      lobby.step();
      for (const c of browsers) if (c.online) c.events.push(...c.online.tick({ ...c.input }), ...c.online.frame(now));
    }
  };
  /** What's been sent arrives, and the countdown is cut short. */
  const go = () => {
    run(latency * 3 + jitter * 3 + 0.1);
    for (const r of lobby.rooms.values()) if (r.left !== null) r.left = TICK;
    run(latency * 3 + jitter * 3 + 0.2);
  };
  /** The server measures how much each one sends with the real clock: here, with this one. */
  const clock = () => void vi.spyOn(Date, 'now').mockImplementation(() => 1e12 + now * 1000);
  return { lobby, browser, run, go, clock };
}
const codeOf = (c: { start: MatchStart | null }) => c.start!.code;

describe('rooms', () => {
  it('one creates, another joins with the code, and bots make room', () => {
    const w = net();
    const a = w.browser('Ana');
    a.send({ t: 'create', setup });
    w.run(0.1);
    a.send({ t: 'ready', loadout });
    w.go();
    const room = w.lobby.rooms.get(codeOf(a))!;
    expect(room.match.players).toHaveLength(4);
    const b = w.browser('Bea');
    b.send({ t: 'rooms' });
    b.send({ t: 'join', code: codeOf(a).toLowerCase() });
    w.run(0.1);
    expect(b.got.find((m) => m.t === 'rooms')).toMatchObject({ list: [{ code: codeOf(a), map: 'Almacén 47', people: 1, waiting: false }] });
    b.send({ t: 'ready', loadout });
    w.run(0.3);
    expect(room.match.players).toHaveLength(4);
    expect(room.match.players.filter((p) => !p.bot).map((p) => p.name)).toEqual(['Ana', 'Bea']);
    // Everybody knows the same people.
    const ids = room.match.players.map((p) => p.id).sort();
    for (const c of [a, b]) expect(c.online!.match.players.map((p) => p.id).sort()).toEqual(ids);
    // Whoever created it leaves: the other one takes over, and a bot comes back.
    a.quit();
    w.run(0.2);
    expect(room.host).toBe(b.id);
    expect(room.match.players).toHaveLength(4);
    // Reloading the page: the room waits a little, unlisted, and takes them back.
    b.quit();
    w.run(5);
    expect(w.lobby.rooms.size).toBe(1);
    const c = w.browser('Bea');
    c.send({ t: 'hello', v: PROTOCOL, name: 'Bea', skin: PRESETS[0]! });
    c.send({ t: 'rooms' });
    c.send({ t: 'join', code: codeOf(a) });
    w.run(0.2);
    expect(c.got.find((m) => m.t === 'rooms')).toMatchObject({ list: [] });
    expect(room.host).toBe(c.id);
    c.quit();
    w.run(21);
    expect(w.lobby.rooms.size).toBe(0);
  });

  it('teams have the chosen number of allies and enemies, and one can change sides', () => {
    const w = net();
    const a = w.browser('Ana');
    a.send({ t: 'create', setup: { ...setup, mode: 'tdm', allies: 1, enemies: 4 } });
    w.run(0.1);
    a.send({ t: 'ready', loadout });
    w.go();
    const { match } = w.lobby.rooms.get(codeOf(a))!;
    const size = () => (['a', 'b'] as const).map((t) => match.players.filter((p) => p.team === t).length);
    expect(size()).toEqual([2, 4]);
    a.send({ t: 'team' });
    w.run(0.2);
    expect(match.player(a.id)!.team).toBe('b');
    expect(a.online!.me.team).toBe('b');
    expect(size()).toEqual([2, 4]);
  });

  it('in cooperative everybody goes against the bots', () => {
    const w = net();
    const [a, b] = [w.browser('Ana'), w.browser('Bea')];
    a.send({ t: 'create', setup: { ...setup, mode: 'tdm', coop: true } });
    w.run(0.1);
    b.send({ t: 'join', code: codeOf(a) });
    for (const c of [a, b]) c.send({ t: 'ready', loadout });
    w.go();
    expect([a, b].map((c) => c.online!.me.team)).toEqual(['a', 'a']);
  });

  it('a match ends and the next one starts by itself; only the host may choose it', () => {
    const w = net();
    const [a, b] = [w.browser('Ana'), w.browser('Bea')];
    a.send({ t: 'create', setup });
    w.run(0.1);
    b.send({ t: 'join', code: codeOf(a) });
    for (const c of [a, b]) c.send({ t: 'ready', loadout });
    w.go();
    const room = w.lobby.rooms.get(codeOf(a))!;
    const first = room.match;
    first.time = first.timeLimit - 0.1;
    w.run(0.5);
    expect(a.got.some((m) => m.t === 'over')).toBe(true);
    expect(a.events.some((e) => e.type === 'end')).toBe(true);
    expect(a.online!.match.over).toBe(true);
    b.send({ t: 'next', setup: { ...setup, map: 'office' } });
    w.run(0.1);
    expect(b.errors()).toHaveLength(1);
    w.run(16);
    expect(room.match).not.toBe(first);
    expect(room.waiting).toBe(true);
    expect(a.got.filter((m) => m.t === 'match')).toHaveLength(2);
  });

  it('accepts maps made by players and rejects what is not one', () => {
    const w = net();
    const a = w.browser('Ana');
    const own = { ...BUILTIN_MAPS.find((m) => m.id === 'office')!.build(), id: 'mine', name: 'Mi oficina' };
    a.send({ t: 'create', setup: { ...setup, map: '' }, map: own });
    w.run(0.1);
    expect(a.start?.map.name).toBe('Mi oficina');
    const empty = { ...own, plan: { ...own.plan, walls: { nodes: [], edges: [] }, openings: [], rooms: [], furniture: [], footprint: [], lights: [] } };
    for (const map of [undefined, { hola: 1 }, empty]) {
      const c = w.browser('X');
      c.send({ t: 'create', setup: { ...setup, map: '' }, map });
      w.run(0.1);
      expect(c.errors()).toHaveLength(1);
      expect(c.start).toBeNull();
    }
  });

  it('survives rubbish and hangs up on whoever floods it', () => {
    const w = net();
    const a = w.browser('Ana');
    a.send({ t: 'create', setup });
    w.run(0.1);
    a.send({ t: 'ready', loadout });
    w.go();
    const room = w.lobby.rooms.get(codeOf(a))!;
    let hung = false;
    const peer = w.lobby.connect(() => {}, () => (hung = true));
    for (const t of ['', '{', 'null', '[]', '{"t":"i","i":[[1,2]]}', '{"t":"create"}', '{"t":"join","code":7}', '{"t":"__proto__"}']) peer.receive(t);
    a.send({ t: 'i', i: [[1e9, 5, 5, 1e300, 0, 127, 9, 0], [5, null, 0, 0, 0, 0, 0, 0]] });
    w.run(0.5);
    expect(room.match.players.every((p) => Number.isFinite(p.x + p.yaw))).toBe(true);
    for (let i = 0; i < 400; i++) peer.receive('{"t":"ping","c":1}');
    expect(hung).toBe(true);
  });
});

afterEach(() => void vi.restoreAllMocks());

describe('before the match', () => {
  const two = (mode: RoomSetup['mode'] = 'ffa') => {
    const w = net();
    w.clock();
    const [a, b, c] = [w.browser('Ana'), w.browser('Bea'), w.browser('Cris')];
    a.send({ t: 'create', setup: { ...setup, mode, min: 2 } });
    w.run(0.1);
    return { w, a, b, c, room: w.lobby.rooms.get(codeOf(a))!, last: (x: Browser) => x.got.filter((m) => m.t === 'wait').at(-1) as Extract<ServerMessage, { t: 'wait' }> };
  };

  it('nothing moves with one person, however ready; bots neither', () => {
    const { w, a, room, last } = two();
    a.send({ t: 'ready', loadout });
    w.run(20);
    expect(room.waiting).toBe(true);
    expect(room.match.time).toBe(0);
    expect(last(a)).toMatchObject({ left: null, people: [{ name: 'Ana', ready: true }] });
  });

  it('starts ten seconds after everybody is ready, with the bots that fit', () => {
    const { w, a, b, room, last } = two();
    a.send({ t: 'ready', loadout });
    b.send({ t: 'join', code: codeOf(a) });
    w.run(12);
    expect(room.waiting, 'Bea is not ready').toBe(true);
    b.send({ t: 'ready', loadout });
    w.run(0.1);
    expect(last(a).left).toBe(10);
    w.run(9.7);
    expect(room.waiting).toBe(true);
    expect(room.match.time).toBe(0);
    w.run(0.5);
    expect(room.waiting).toBe(false);
    expect([a, b].every((x) => x.online!.joined && x.got.some((m) => m.t === 'go'))).toBe(true);
    expect(room.match.players).toHaveLength(4);
    expect(room.match.players.every((p) => p.kills + p.deaths === 0)).toBe(true);
  });

  it('somebody new stops the countdown, and it goes back to ten', () => {
    const { w, a, b, c, room, last } = two();
    b.send({ t: 'join', code: codeOf(a) });
    for (const x of [a, b]) x.send({ t: 'ready', loadout });
    w.run(7);
    c.send({ t: 'join', code: codeOf(a) });
    w.run(6);
    expect(last(a).left).toBeNull();
    c.send({ t: 'ready', loadout });
    w.run(0.1);
    expect(last(a).left).toBe(10);
    w.run(9.5);
    expect(room.waiting).toBe(true);
    // Changing one's mind also stops it; so does leaving with too few.
    b.send({ t: 'unready' });
    w.run(5);
    expect(room.waiting).toBe(true);
    b.send({ t: 'ready', loadout });
    w.run(3);
    b.quit();
    c.quit();
    w.run(12);
    expect(room.waiting).toBe(true);
    expect(last(a)).toMatchObject({ left: null });
  });

  it('only the host takes people out, and then the rest can start', () => {
    const { w, a, b, c, room } = two();
    b.send({ t: 'join', code: codeOf(a) });
    c.send({ t: 'join', code: codeOf(a) });
    for (const x of [a, b]) x.send({ t: 'ready', loadout });
    b.send({ t: 'kick', id: a.id });
    w.run(1);
    expect(room.members.size).toBe(3);
    a.send({ t: 'kick', id: c.id });
    w.run(10.5);
    expect(c.got.some((m) => m.t === 'out')).toBe(true);
    expect(room.members.size).toBe(2);
    expect(room.waiting).toBe(false);
  });

  it('teams are shared out while waiting', () => {
    const { w, a, b, c, last } = two('tdm');
    b.send({ t: 'join', code: codeOf(a) });
    c.send({ t: 'join', code: codeOf(a) });
    w.run(0.1);
    expect(last(a).people.map((p) => p.team)).toEqual(['a', 'b', 'a']);
    c.send({ t: 'team' });
    for (const x of [a, b, c]) x.send({ t: 'ready', loadout });
    w.go();
    expect([a, b, c].map((x) => x.online!.me.team)).toEqual(['a', 'b', 'b']);
  });
});

describe('playing with latency', () => {
  it('inputs travel without losing anything that matters', () => {
    const i: Input = { ...idleInput(), seq: 12, forward: 1, right: -0.5, yaw: 1.2345, pitch: -0.4, fire: true, sprint: true, slot: 2, view: 33.25 };
    expect(readInput(packInput(i))).toEqual(i);
    expect(readInput([1, 2, 3])).toBeNull();
  });

  it.each([[0.03, 0.01], [0.1, 0.03]])('moves at once and needs no corrections (%s s, jitter %s s)', (latency, jitter) => {
    const w = net(latency, jitter);
    const a = w.browser('Ana');
    a.send({ t: 'create', setup: { ...setup, mode: 'practice', bots: 0 } });
    w.run(0.6);
    a.send({ t: 'ready', loadout });
    w.go();
    const o = a.online!;
    expect(o.joined).toBe(true);
    const from = { x: o.me.x, z: o.me.z };
    // It's already moving, long before the server knows.
    a.input = { ...idleInput(), yaw: o.me.yaw, forward: 1 };
    w.run(TICK * 6);
    expect(Math.hypot(o.me.x - from.x, o.me.z - from.z)).toBeGreaterThan(0.05);
    a.jumps.length = 0;
    w.run(6, (t) => (a.input = { ...idleInput(), yaw: o.me.yaw + 0.02, forward: 1, sprint: t % 2 > 1, jump: t % 1 < 0.05, fire: t % 1.5 < 0.4 }));
    a.input = { ...idleInput(), yaw: o.me.yaw };
    w.run(1);
    const s = w.lobby.rooms.get(codeOf(a))!.match.player(a.id)!;
    expect(Math.hypot(s.x - o.me.x, s.z - o.me.z)).toBeLessThan(0.02);
    expect(o.me.weapons[0]!.mag).toBe(s.weapons[0]!.mag);
    const sorted = [...a.jumps].sort((x, y) => x - y);
    expect(sorted[Math.floor(sorted.length * 0.95)]!, '95 % of the corrections').toBeLessThan(0.02);
  });

  it('attachments, rewards, effects and what they bring get to everybody', () => {
    const w = net(0.04, 0.01);
    const [a, b] = [w.browser('Ana'), w.browser('Bea')];
    a.send({ t: 'create', setup: { ...setup, map: 'range', bots: 0 } });
    w.run(0.3);
    b.send({ t: 'join', code: codeOf(a) });
    w.run(0.3);
    a.send({ t: 'ready', loadout: { ...loadout, mods: { rifle: ['x3', 'extended', 'nonsense'] }, throwable: 'flash', streaks: ['fire', 'decoys', 'storm'] } });
    b.send({ t: 'ready', loadout });
    w.go();
    const { match } = w.lobby.rooms.get(codeOf(a))!;
    const [sa, sb] = [match.player(a.id)!, match.player(b.id)!];
    w.run(0.3);
    expect(sa.weapons[0]!.mods).toEqual(['x3', 'extended']);
    // Seen by its owner and by the other one.
    expect(a.online!.match.weapon(a.online!.me).def).toMatchObject({ zoom: 3, mag: 45 });
    expect(b.online!.match.weapon(b.online!.match.player(a.id)!).def.mag).toBe(45);
    expect(a.online!.me.throwable).toBe('flash');

    sa.bank.push('storm', 'drone', 'decoys');
    w.run(0.2);
    expect(a.online!.me.bank).toEqual(['storm', 'drone', 'decoys']);
    for (let i = 0; i < 3; i++) {
      a.input = { ...idleInput(), yaw: a.online!.me.yaw, power: true };
      w.run(0.1);
      a.input = { ...idleInput(), yaw: a.online!.me.yaw };
      w.run(0.1);
    }
    w.run(0.3);
    expect(a.online!.me.bank).toEqual([]);
    for (const c of [a, b]) {
      const m = c.online!.match;
      expect(m.players.filter((p) => p.decoyOf === a.id)).toHaveLength(3);
      expect(m.people).toHaveLength(2);
      expect(m.gadgets).toHaveLength(1);
      expect(m.weather.storm?.owner).toBe(a.id);
    }
    sb.blind = 2;
    sb.burn = 2;
    sb.protectedFor = 0;
    w.run(0.2);
    expect(b.online!.me.blind).toBeGreaterThan(1);
    expect(a.online!.match.player(b.id)!.burn).toBeGreaterThan(0);
    // Everything ends for everybody.
    w.run(16);
    for (const c of [a, b]) {
      expect(c.online!.match.players).toHaveLength(2);
      expect(c.online!.match.weather.storm).toBeNull();
    }
  });

  it('everybody sees pickups in the same places, and what each weapon costs now', () => {
    const { lobby, browser, run } = net();
    const [a, b] = [browser('Ana'), browser('Leo')];
    a.send({ t: 'create', setup });
    run(0.2);
    b.send({ t: 'join', code: a.start!.code });
    run(0.2);
    for (const c of [a, b]) c.send({ t: 'ready', loadout });
    run(12);
    const match = lobby.rooms.get(a.start!.code)!.match;
    const same = () => {
      for (const c of [a, b]) {
        const list = c.online!.match.pickups;
        expect(list.map((u) => u.backIn > 0)).toEqual(match.pickups.map((u) => u.backIn > 0));
        list.forEach((u, i) => u.backIn > 0 || expect(Math.hypot(u.x - match.pickups[i]!.x, u.y - match.pickups[i]!.y, u.z - match.pickups[i]!.z)).toBeLessThan(1e-6));
      }
    };
    same();
    expect(match.pickups.some((u) => u.spot >= 0)).toBe(true);
    const u = match.pickups.find((x) => x.kind === 'ammo')!;
    u.backIn = 0.3;
    run(0.1);
    same();
    run(0.6);
    expect(u.backIn).toBe(0);
    same();
    match.player(a.id)!.bought = 3;
    run(0.2);
    expect(a.online!.match.player(a.id)!.bought).toBe(3);
  });
  it('what the server locks is known by whoever comes in, and not used', () => {
    const w = net(0, 0, { locked: ['rifle', 'x3', 'flash'] });
    const a = w.browser('Ana');
    a.send({ t: 'create', setup: { ...setup, bots: 0, mode: 'practice' } });
    w.run(0.1);
    expect(a.start!.locked).toEqual(['rifle', 'x3', 'flash']);
    a.send({ t: 'ready', loadout: { ...loadout, throwable: 'flash' } });
    w.go();
    expect(a.online!.me.weapons[0]!.id).not.toBe('rifle');
    expect(a.online!.me.throwable).not.toBe('flash');
  });

  it('two people see each other move smoothly, and shots count', () => {
    const w = net(0.06, 0.02);
    const [a, b] = [w.browser('Ana'), w.browser('Bea')];
    a.send({ t: 'create', setup: { ...setup, map: 'range', bots: 0 } });
    w.run(0.4);
    b.send({ t: 'join', code: codeOf(a) });
    w.run(0.4);
    for (const c of [a, b]) c.send({ t: 'ready', loadout });
    w.go();
    const { match } = w.lobby.rooms.get(codeOf(a))!;
    const [sa, sb] = [match.player(a.id)!, match.player(b.id)!];
    Object.assign(sa, { x: 6.3, z: -8, y: 0 });
    Object.assign(sb, { x: 5, z: -17, y: 0 });
    a.input = { ...idleInput(), yaw: 0 };
    b.input = { ...idleInput(), yaw: Math.PI };
    w.run(2);
    // Bea walks across; on Ana's screen there are no jumps.
    const seen = a.online!.match.player(b.id)!;
    let prev = { x: seen.x, z: seen.z };
    let most = 0;
    w.run(1.2, () => {
      b.input = { ...idleInput(), yaw: Math.PI, right: -1 };
      most = Math.max(most, seen.alive ? Math.hypot(seen.x - prev.x, seen.z - prev.z) : 0);
      prev = { x: seen.x, z: seen.z };
      // Ana follows what she sees.
      const me = a.online!.me;
      a.input = { ...idleInput(), yaw: Math.atan2(-(seen.x - me.x), -(seen.z - me.z)), pitch: -0.03, ads: true, fire: true };
    });
    expect(most).toBeLessThan(0.2);
    w.run(0.3);
    expect(a.events.filter((e) => e.type === 'hit' && e.attacker === a.id).length).toBeGreaterThan(1);
    expect(b.events.some((e) => e.type === 'hit' && e.victim === b.id)).toBe(true);
    // Own shots are shown once: when fired, not again when the server tells.
    const shots = a.events.filter((e) => e.type === 'shot' && e.player === a.id).length;
    expect(Math.abs(shots - sa.shots)).toBeLessThanOrEqual(2);
    expect(b.events.filter((e) => e.type === 'shot').length).toBeGreaterThan(3);
  });
});

describe('lifts online', () => {
  it.each([[0, 0], [0.06, 0.02], [0.12, 0.05]])('with %s s of latency and %s of jitter, the ride is smooth for whoever is in it and for the others', (latency, jitter) => {
    const w = net(latency, jitter);
    const [a, b] = [w.browser('Ana'), w.browser('Bea')];
    a.send({ t: 'create', setup: { ...setup, map: '', bots: 0 }, map: tower() });
    w.run(0.5);
    b.send({ t: 'join', code: codeOf(a) });
    w.run(0.5);
    for (const c of [a, b]) c.send({ t: 'ready', loadout });
    w.go();
    const { match } = w.lobby.rooms.get(codeOf(a))!;
    const [sa, sb] = [match.player(a.id)!, match.player(b.id)!];
    const lift = match.world.lifts[0]!;
    Object.assign(sa, { x: lift.x + 0.4, z: lift.z + 0.3, y: 0, vx: 0, vz: 0 });
    Object.assign(sb, { x: lift.x - 0.4, z: lift.z + 0.3, y: 0, vx: 0, vz: 0 });
    for (const c of [a, b]) c.input = idleInput();
    w.run(1);
    a.input = { ...idleInput(), use: true };
    w.run(0.2);
    a.input = idleInput();
    a.jumps.length = b.jumps.length = 0;
    let [step, off, others] = [0, 0, 0];
    let y = a.online!.me.y;
    w.run(6, () => {
      const m = a.online!.match;
      const [l, me, bea] = [m.world.lifts[0]!, a.online!.me, m.player(b.id)!];
      step = Math.max(step, Math.abs(me.y - y));
      y = me.y;
      off = Math.max(off, Math.abs(me.y - l.y));
      others = Math.max(others, Math.abs(bea.y - l.y));
    });
    expect(a.online!.me.y).toBeCloseTo(3.1, 2);
    expect(b.online!.me.y).toBeCloseTo(3.1, 2);
    expect(off).toBeLessThan(0.01);
    // Nobody sinks into the floor of the cabin on the screen of somebody else.
    expect(others).toBeLessThan(0.06);
    // Never jerks: 2.5 m/s are 4 cm a step.
    expect(step).toBeLessThan(0.15);
    expect(Math.max(...a.jumps)).toBeLessThan(0.15);
    expect(a.events.some((e) => e.type === 'lift' && e.arrives)).toBe(true);
  });
});

describe('coming back online', () => {
  it('waits, takes the weapons chosen meanwhile and comes back protected when asked', () => {
    const { lobby, browser, run, go } = net(0.05, 0.02);
    const a = browser('Ana');
    const b = browser('Leo');
    a.send({ t: 'create', setup: { ...setup, bots: 0 } });
    run(0.5);
    b.send({ t: 'join', code: [...lobby.rooms.keys()][0]! });
    run(0.5);
    a.send({ t: 'ready', loadout });
    b.send({ t: 'ready', loadout });
    go();
    const { match } = [...lobby.rooms.values()][0]!;
    const p = match.player(a.id)!;
    p.protectedFor = 0;
    match.damage(match.player(b.id)!, p, 500, 'rifle', false, p, { x: 1, y: 0, z: 0 });
    run(2);
    expect(a.online!.me.alive).toBe(false);
    a.send({ t: 'loadout', loadout: { primary: 'smg', secondary: 'revolver' } });
    a.input = { ...idleInput(), respawn: true };
    run(0.2);
    a.input = idleInput();
    expect(p.alive).toBe(false);
    run(1.3);
    expect(a.online!.me.alive).toBe(true);
    expect(a.online!.me.weapons.map((w) => w.id)).toEqual(['smg', 'revolver']);
    expect(a.online!.me.protectedFor).toBeGreaterThan(0);
    expect(b.online!.match.player(a.id)!.protectedFor).toBeGreaterThan(0);
    run(2);
    expect(b.online!.match.player(a.id)!.protectedFor).toBe(0);
  });
  it('the knife is played at once and decided by the server', () => {
    const { lobby, browser, run, go } = net(0.05);
    const a = browser('Ana');
    const b = browser('Leo');
    a.send({ t: 'create', setup: { ...setup, map: 'range', bots: 0 } });
    run(0.5);
    b.send({ t: 'join', code: [...lobby.rooms.keys()][0]! });
    run(0.5);
    a.send({ t: 'ready', loadout });
    b.send({ t: 'ready', loadout });
    go();
    const { match } = [...lobby.rooms.values()][0]!;
    const [p, q] = [match.player(a.id)!, match.player(b.id)!];
    Object.assign(q, { x: p.x - Math.sin(p.yaw) * 1.1, y: p.y, z: p.z - Math.cos(p.yaw) * 1.1, protectedFor: 0 });
    a.input = { ...idleInput(), yaw: p.yaw };
    run(0.5);
    a.events.length = b.events.length = 0;
    a.input = { ...a.input, knife: true };
    run(0.9);
    expect(a.events.filter((e) => e.type === 'stab')).toHaveLength(1);
    expect(b.events.filter((e) => e.type === 'stab')).toHaveLength(1);
    expect(b.online!.me.health).toBe(50);
  });
});

describe('la carrera loca en línea', () => {
  const duel = () => {
    const w = net(0.08, 0.02);
    w.clock();
    const [a, b] = [w.browser('Ana'), w.browser('Bea')];
    a.send({ t: 'create', setup: { ...setup, mode: 'madgame', min: 2, bots: 0 } });
    w.run(0.3);
    b.send({ t: 'join', code: codeOf(a) });
    w.run(0.4);
    for (const x of [a, b]) x.send({ t: 'ready', loadout });
    w.go();
    w.run(1);
    const { match } = w.lobby.rooms.get(codeOf(a))!;
    const [pa, pb] = [match.player(a.id)!, match.player(b.id)!];
    for (const p of [pa, pb]) p.protectedFor = 0;
    /** Largest correction of whoever suffers it, metres. */
    const worst = (s: number) => {
      b.jumps.length = 0;
      w.run(s);
      return Math.max(...b.jumps);
    };
    return { w, a, b, pa, pb, match, worst };
  };

  it('lo que le pasa a cada uno lo ven los dos, y no da tirones', () => {
    const { b, a, pb, w, worst } = duel();
    b.input = { ...idleInput(), forward: 1, right: 0.3, yaw: 0.8 };
    w.run(0.5);
    for (const [k, time] of [['frozen', 1], ['dance', 1], ['shrunk', 1], ['float', 1.6]] as const) {
      Object.assign(pb, { [k]: time, tossed: k === 'float' ? 3 : 0 });
      const first = worst(0.5);
      expect([k, b.online!.me[k] > 0, a.online!.match.player(b.id)![k] > 0]).toEqual([k, true, true]);
      if (k === 'shrunk') expect([b.online!.me.size, a.online!.match.player(b.id)!.size]).toEqual([pb.size, pb.size]);
      // Once it's known, both sides play the same: until it ends, and after.
      expect([k, first < 1.6, worst(2.2) < 0.06]).toEqual([k, true, true]);
      expect([k, b.online!.me[k], a.online!.match.player(b.id)![k]]).toEqual([k, 0, 0]);
      expect(b.online!.me.size).toBe(1);
    }
  });

  it('el Cambiazo llega a los dos en el acto', () => {
    const { a, b, pa, pb, match, w } = duel();
    const { nav } = match.prepared;
    const at = nav.mainNodes.map((i) => nav.nodes[i]!).find((n) => [1, 2, 3, 4, 5, 6].every((k) => nav.straight(n, { x: n.x + k, y: n.y, z: n.z })))!;
    Object.assign(pa, { ...at, weapons: [match.fresh(pa, 'cambiazo')], swapping: 0 });
    Object.assign(pb, { x: at.x + 5, y: at.y, z: at.z, health: 1e4 });
    a.input = { ...idleInput(), yaw: -Math.PI / 2, pitch: -0.08 };
    w.run(0.6);
    a.input = { ...a.input, fire: true };
    w.run(0.1);
    a.input = { ...a.input, fire: false };
    w.run(0.5);
    expect(pa.x).toBeGreaterThan(at.x + 4);
    for (const x of [a, b]) expect(x.events.filter((e) => e.type === 'trade')).toHaveLength(1);
    expect(Math.hypot(a.online!.me.x - pa.x, a.online!.me.z - pa.z)).toBeLessThan(0.05);
    expect(Math.hypot(b.online!.me.x - pb.x, b.online!.me.z - pb.z)).toBeLessThan(0.3);
  });
});
