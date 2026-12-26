import { PRESETS } from '@wts/render/skin';
import { become, HUNT, idleInput, isHunter, isProp, TICK, type GameEvent, type Input } from '@wts/sim';
import { describe, expect, it } from 'vitest';
import { OnlineMatch, PROTOCOL, type ClientMessage, type MatchStart, type RoomSetup, type ServerMessage, type Snapshot } from '../src';
import { Lobby, type Peer } from '../src/server';

const setup: RoomSetup = { mode: 'props', map: 'warehouse', level: 'hard', bots: 0, allies: 1, enemies: 2, coop: false, open: true, min: 1 };
const loadout = { primary: 'rifle', secondary: 'pistol' };
const LATENCY = 0.05;

function net() {
  const lobby = new Lobby();
  let now = 0;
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

describe('objetos, en línea', () => {
  const NAMES = ['Ana', 'Leo', 'Eva'];
  it('mientras se elige, a quien caza no le llega dónde está nadie', () => {
    const { play, run } = net();
    const { people, match } = play(NAMES);
    const hunter = match.players.find(isHunter)!;
    const seeks = people.find((c) => c.id === hunter.id)!;
    const hides = people.filter((c) => c !== seeks);
    for (const c of hides) c.input = { ...idleInput(), forward: 1, jump: true };
    const barrel = match.world.things.find((t) => t.kind === 'barrel')!;
    become(match, match.player(hides[0]!.id)!, barrel, true);
    run(3);
    const secret = seeks.got.filter((s) => s.o?.phase === 'choose' && s.o.total);
    expect(secret.length).toBeGreaterThan(60);
    for (const s of secret) {
      for (const r of s.p) if (r[0] !== seeks.id) expect([r[1], r[2], r[3], r[4], r[8], r[21], r[22]]).toEqual([0, 0, 0, 0, 0, -1, 0]);
      expect(s.e.filter((e) => 'player' in e && e.player !== seeks.id)).toEqual([]);
      expect(s.e.filter((e) => 'at' in e && !('player' in e))).toEqual([]);
    }
    // Those who hide do see each other.
    const other = hides[1]!.online.match.player(hides[0]!.id)!;
    expect(other.form?.thing.index).toBe(barrel.index);
    // And once it starts, everybody does.
    match.hunt!.left = 0.01;
    run(0.6);
    for (const c of hides) {
      const p = match.player(c.id)!;
      const s = seeks.online.match.player(c.id)!;
      expect(s.form?.thing.index).toBe(p.form!.thing.index);
      expect(Math.hypot(s.x - p.x, s.z - p.z)).toBeLessThan(1);
    }
  });

  it('el objeto se mueve y se fija al momento, sin correcciones, y los demás chocan con él', () => {
    const { play, run } = net();
    const { people, match } = play(NAMES);
    const c = people.find((x) => isProp(match.player(x.id)!))!;
    const p = match.player(c.id)!;
    become(match, p, match.world.things.find((t) => t.kind === 'crate')!, true);
    match.hunt!.left = 0.01;
    run(0.5);
    c.online.takeShift();
    let off = 0;
    c.input = { ...idleInput(), forward: 1, yaw: 0.7 };
    run(1.5, () => {
      const s = c.online.takeShift();
      off = Math.max(off, Math.hypot(s.x, s.y, s.z));
    });
    c.input = { ...idleInput(), yaw: 0.7 };
    run(0.5);
    c.input = { ...idleInput(), yaw: 0.7, crouch: true };
    run(0.05);
    expect(c.online.me.form!.fixed).toBe(true);
    run(0.5);
    expect(off).toBeLessThan(0.02);
    expect(p.form!.fixed).toBe(true);
    expect(Math.hypot(c.online.me.x - p.x, c.online.me.z - p.z)).toBeLessThan(0.01);
    expect(c.online.me.form!.yaw).toBeCloseTo(p.form!.yaw, 3);
    for (const o of people) expect(o.online.match.world.groundHeight(p.x, p.z, p.y + 1.5)).toBeCloseTo(p.y + p.form!.thing.h, 1);
  });

  it('encontrado, pasa a cazar para todos', () => {
    const { play, run } = net();
    const { people, match } = play(NAMES);
    match.hunt!.left = 0.01;
    run(0.5);
    const hunter = match.players.find(isHunter)!;
    const found = match.players.find(isProp)!;
    found.protectedFor = 0;
    match.damage(hunter, found, 500, 'rifle', false, found, { x: 1, y: 0, z: 0 });
    run(HUNT.found + 0.6);
    for (const c of people) {
      const p = c.online.match.player(found.id)!;
      expect({ side: p.team, form: p.form, alive: p.alive }).toEqual({ side: 'a', form: null, alive: true });
      expect(c.online.match.hunt).toMatchObject({ phase: 'hunt', hidden: 1, total: 2 });
    }
  });

  it('en la misma sala no repite quien ya ha cazado, hasta que lo hagan todos', () => {
    const { play, run } = net();
    const { people, room } = play(NAMES);
    const seen: string[] = [];
    for (let k = 0; k < 4; k++) {
      const { match } = room;
      seen.push(match.keeper!.hunter!);
      match.finish();
      room.restart(room.setup, null);
      run(0.3);
      for (const p of people) p.send({ t: 'ready', loadout });
      run(0.3);
      room.left = TICK;
      run(0.5);
    }
    expect(new Set(seen.slice(0, 3)).size).toBe(3);
    expect(seen[3]).not.toBe(seen[2]);
  }, 20000);

  it('en un mapa con pocos objetos cabe menos gente', () => {
    const { play } = net();
    expect(play(['Ana'], { map: 'curved-garden', bots: 15 }).match.players.length).toBeLessThan(9);
  });
});
