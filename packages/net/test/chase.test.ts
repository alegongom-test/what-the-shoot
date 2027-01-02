import { PRESETS } from '@wts/render/skin';
import { CHASE, hullAt, idleInput, TICK, type ChaseRole, type GameEvent, type Input } from '@wts/sim';
import { afterEach, expect, it, vi } from 'vitest';
import { OnlineMatch, PROTOCOL, type ClientMessage, type MatchStart, type RoomSetup, type ServerMessage, type Snapshot } from '../src';
import { Lobby, type Peer } from '../src/server';

const setup: RoomSetup = { mode: 'chase', map: 'valley', level: 'easy', bots: 0, allies: 0, enemies: 0, coop: false, open: true, min: 1 };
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
  const play = (names: string[], over: Partial<RoomSetup> = {}, roles: (ChaseRole | null)[] = []) => {
    const people = names.map(browser);
    people[0]!.send({ t: 'create', setup: { ...setup, ...over } });
    run(0.3);
    const room = [...lobby.rooms.values()][0]!;
    for (const p of people.slice(1)) p.send({ t: 'join', code: room.code });
    run(0.3);
    people.forEach((p, i) => roles[i] && p.send({ t: 'role', role: roles[i]! }));
    for (const p of people) p.send({ t: 'ready', loadout });
    run(0.3);
    room.left = TICK;
    run(0.9);
    return { people, room, match: room.match };
  };
  return { lobby, browser, run, play };
}

it('cada uno es lo que ha pedido, y lo que se conduce no da tirones', () => {
  const { play, run, browser } = net();
  const { people: [a, b, c], room, match } = play(['Ana', 'Bea', 'Caro'], { bots: 11 }, ['heli', 'jeep', 'ground']);
  const me = (p: typeof a) => match.player(p!.id)!;
  expect([me(a).ride?.kind, me(b).ride?.kind, me(c).ride]).toEqual(['heli', 'jeep', null]);
  expect(match.people).toHaveLength(12);
  // Everybody sees who is who, and where each thing is heading.
  for (const p of [a!, b!, c!]) {
    const m = p.online.match;
    expect(m.chase).toMatchObject({ phase: 'ready', total: 10 });
    expect([m.player(a!.id)!.ride?.kind, m.player(b!.id)!.ride?.kind, m.player(a!.id)!.team, m.player(c!.id)!.team]).toEqual(['heli', 'jeep', 'a', 'b']);
  }
  run(CHASE.ready);
  for (const q of match.people) q.protectedFor = 1e9;
  // At the controls, what one sees on one's own screen is what happens: hardly any correction.
  a!.input = { ...idleInput(), forward: 1, yaw: me(a).yaw, jump: true };
  b!.input = { ...idleInput(), forward: 1, yaw: me(b).yaw };
  a!.online.takeShift();
  b!.online.takeShift();
  let [worst, far] = [0, 0];
  run(4, () => {
    for (const p of [a!, b!]) {
      const s = p.online.takeShift();
      worst = Math.max(worst, Math.hypot(s.x, s.y, s.z));
    }
    far = Math.max(far, Math.hypot(me(b).vx, me(b).vz));
  });
  expect(far).toBeGreaterThan(3);
  expect(worst).toBeLessThan(0.05);
  const seen = c!.online.match.player(a!.id)!;
  expect(Math.abs(Math.atan2(Math.sin(seen.ride!.yaw - me(a).ride!.yaw), Math.cos(seen.ride!.yaw - me(a).ride!.yaw)))).toBeLessThan(0.3);

  // Somebody else comes: to watch.
  const d = browser('Dani');
  run(0.3);
  d.send({ t: 'join', code: room.code });
  run(0.3);
  d.send({ t: 'ready', loadout });
  run(0.5);
  expect([d.errors, match.player(d.id)?.alive, match.people.filter((p) => p.bot).length]).toEqual([[], false, 9]);
}, 60_000);

it('al caer los dos cazadores ganan los de a pie, y a la siguiente cazan otros', () => {
  const { play, run } = net();
  const { people, room, match } = play(['Ana', 'Bea', 'Caro', 'Dani', 'Eva'], {}, [null, null, 'ground']);
  const first = Object.values(match.chaser!.pilots);
  expect(first).toHaveLength(2);
  expect(first).not.toContain(people[2]!.id);
  run(CHASE.ready + 0.2);
  const by = match.player(people[2]!.id)!;
  for (const id of first) {
    const q = match.player(id)!;
    for (let i = 0; i < 4; i++) match.chaser!.strike(by, q, { speed: 1, gravity: 0, radius: 1, damage: 1, life: 1, against: q.ride!.kind as 'heli' }, hullAt(q));
  }
  run(0.5);
  for (const p of people) {
    expect([p.online.match.over, p.online.match.chase!.won]).toEqual([true, 'ground']);
    expect(p.events.filter((e) => e.type === 'wreck')).toHaveLength(2);
  }
  run(16);
  expect(room.match).not.toBe(match);
  for (const p of people) p.send({ t: 'ready', loadout });
  run(0.3);
  room.left = TICK;
  run(0.9);
  for (const id of Object.values(room.match.chaser!.pilots)) expect(first).not.toContain(id);
}, 60_000);
