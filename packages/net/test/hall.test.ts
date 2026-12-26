import { PRESETS } from '@wts/render/skin';
import { idleInput, TICK, type GameEvent, type Input, type PhraseId } from '@wts/sim';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OnlineMatch, PROTOCOL, type ClientMessage, type MatchStart, type RoomSetup, type ServerMessage } from '../src';
import { Lobby, type Peer } from '../src/server';

const setup: RoomSetup = { mode: 'ffa', map: 'office', level: 'easy', bots: 3, allies: 1, enemies: 2, coop: false, open: true, min: 2 };
const loadout = { primary: 'rifle', secondary: 'pistol' };

interface Browser {
  id: string;
  online: OnlineMatch;
  start: MatchStart;
  events: GameEvent[];
  got: ServerMessage[];
  raw: string[];
  input: Input;
  jumps: number[];
  send(m: ClientMessage): void;
}

let now = 0;
beforeEach(() => {
  now = 0;
  // The server measures how much each one sends with the real clock.
  vi.spyOn(Date, 'now').mockImplementation(() => 1e12 + now * 1000);
});
afterEach(() => void vi.restoreAllMocks());

function net() {
  const lobby = new Lobby();
  let wire: { at: number; run: () => void }[] = [];
  const later = (run: () => void) => wire.push({ at: now + 0.04, run });
  const list: Browser[] = [];
  const browser = (name: string) => {
    const c = { id: '', events: [], got: [], raw: [], jumps: [], input: idleInput() } as unknown as Browser;
    c.send = (m) => later(() => peer.receive(JSON.stringify(m)));
    const peer: Peer = lobby.connect((text) => later(() => {
      const m = JSON.parse(text) as ServerMessage;
      c.raw.push(text);
      if (m.t === 'welcome') c.id = m.id;
      if (m.t === 'match') {
        c.start = m;
        c.online = new OnlineMatch(m, c.id, name, (i) => c.send({ t: 'i', i }));
        if (m.waiting) c.send({ t: 'stroll' });
      }
      if (m.t === 'join') c.online?.join(m.p);
      if (m.t === 'gone') c.online?.leave(m.id);
      if (m.t === 'go') c.online?.begin();
      if (m.t !== 's') return void c.got.push(m);
      c.events.push(...c.online.receive(m, now));
      const s = c.online.takeShift();
      // Bumping into somebody can't be foreseen: only what happens with nobody at hand counts.
      const { me, match } = c.online;
      const bumped = match.players.some((p) => p !== me && p.alive && Math.hypot(p.x - me.x, p.z - me.z) < 1.2);
      if (!bumped) c.jumps.push(Math.hypot(s.x, s.y, s.z));
    }), () => {});
    c.send({ t: 'hello', v: PROTOCOL, name, skin: PRESETS[0]! });
    list.push(c);
    return c;
  };
  const run = (seconds: number) => {
    for (let t = 0; t < seconds; t += TICK) {
      now += TICK;
      const due = wire.filter((w) => w.at <= now);
      wire = wire.filter((w) => w.at > now);
      for (const w of due) w.run();
      lobby.step();
      for (const c of list) if (c.online) c.events.push(...c.online.tick({ ...c.input }), ...c.online.frame(now));
    }
  };
  /** Two people in the same room. */
  const two = (over: Partial<RoomSetup> = {}) => {
    const [a, b] = [browser('Ana'), browser('Bea')];
    a.send({ t: 'create', setup: { ...setup, ...over } });
    run(0.3);
    const room = [...lobby.rooms.values()][0]!;
    b.send({ t: 'join', code: room.code });
    run(0.5);
    return { a, b, room };
  };
  const go = (people: Browser[], room: { left: number | null }) => {
    for (const p of people) p.send({ t: 'ready', loadout });
    run(0.3);
    room.left = TICK;
    run(0.5);
  };
  return { lobby, run, two, go };
}
const said = (c: Browser) => c.got.filter((m): m is Extract<ServerMessage, { t: 'say' }> => m.t === 'say').map(({ from, phrase }) => [from, phrase]);

describe('paseo por el mapa mientras se espera', () => {
  it('cada uno se mueve al momento y ve moverse a los demás, sin disparos', () => {
    const w = net();
    const { a, b, room } = w.two();
    expect(room.waiting && a.start.waiting && a.online.joined).toBe(true);
    const from = { x: a.online.me.x, z: a.online.me.z };
    a.jumps.length = 0;
    let far = 0;
    for (let k = 0; k < 8; k++) {
      a.input = { ...idleInput(), forward: 1, yaw: k * 0.8, fire: true };
      w.run(0.5);
      far = Math.max(far, Math.hypot(a.online.me.x - from.x, a.online.me.z - from.z));
    }
    expect(far).toBeGreaterThan(1.5);
    expect(a.jumps.length).toBeGreaterThan(20);
    expect(Math.max(...a.jumps), 'sin correcciones').toBeLessThan(0.05);
    a.input = idleInput();
    w.run(0.6);
    const seen = b.online.match.player(a.id)!;
    expect(Math.hypot(seen.x - a.online.me.x, seen.z - a.online.me.z)).toBeLessThan(0.1);
    expect(a.events.concat(b.events).some((e) => ['shot', 'hit', 'kill'].includes(e.type))).toBe(false);
    expect(room.match.time).toBe(0);
  });

  it('al empezar todo parte de cero, para todos', () => {
    for (const mode of ['ffa', 'tdm', 'horde', 'props'] as const) {
      const w = net();
      const { a, b, room } = w.two({ mode, map: mode === 'props' ? 'warehouse' : 'office' });
      a.input = { ...idleInput(), forward: 1 };
      w.run(6);
      expect(a.online.match.horde ?? a.online.match.hunt, mode).toBeNull();
      w.go([a, b], room);
      expect(room.waiting, mode).toBe(false);
      for (const c of [a, b]) {
        const m = c.online.match;
        expect(m.calm || !c.online.joined, mode).toBe(false);
        expect(m.time, mode).toBeLessThan(1);
        expect(m.people.map((p) => p.id).sort(), mode).toEqual(room.match.people.map((p) => p.id).sort());
        expect(!!m.horde, mode).toBe(mode === 'horde');
        expect(!!m.hunt, mode).toBe(mode === 'props');
        expect(m.people.every((p) => p.kills + p.deaths === 0)).toBe(true);
      }
      a.input = idleInput();
      w.run(0.5);
      const real = room.match.player(a.id)!;
      expect(Math.hypot(real.x - a.online.me.x, real.z - a.online.me.z), mode).toBeLessThan(0.05);
      if (mode === 'props') expect([a, b].map((c) => c.online.me.team).sort()).toEqual([room.match.player(a.id)!.team, room.match.player(b.id)!.team].sort());
    }
  }, 30000);

  it('al cambiar de mapa pasan todos al nuevo, y quien se va desaparece', () => {
    const w = net();
    const { a, b, room } = w.two();
    w.run(2);
    a.send({ t: 'next', setup: { ...setup, map: 'warehouse' } });
    w.run(0.6);
    for (const c of [a, b]) {
      expect(c.start.map.id).toBe('warehouse');
      expect(c.online.joined).toBe(true);
    }
    expect(b.online.match.player(a.id)?.alive).toBe(true);
    a.send({ t: 'leave' });
    w.run(0.3);
    expect(b.online.match.player(a.id)).toBeUndefined();
    expect(room.host).toBe(b.id);
  });

  it('se puede cambiar de equipo sin dejar de pasear', () => {
    const w = net();
    const { a, room } = w.two({ mode: 'tdm' });
    const { x, z } = a.online.me;
    a.send({ t: 'team' });
    w.run(0.4);
    expect(a.online.me.team).toBe('b');
    expect(Math.hypot(a.online.me.x - x, a.online.me.z - z)).toBeLessThan(1);
    expect(room.waiting).toBe(true);
  });
});

describe('mensajes en línea', () => {
  it('en la sala los oyen todos; en la partida, el equipo', () => {
    const w = net();
    const { a, b, room } = w.two({ mode: 'tdm', bots: 0, allies: 0, enemies: 1 });
    a.send({ t: 'say', phrase: 'help' });
    w.run(0.3);
    expect(said(b)).toEqual([[a.id, 'help']]);
    w.go([a, b], room);
    a.send({ t: 'say', phrase: 'help' });
    w.run(2);
    expect(said(b)).toHaveLength(1);
    a.send({ t: 'say', phrase: 'granny' });
    w.run(0.3);
    expect(said(b).at(-1)).toEqual([a.id, 'granny']);
    expect(said(a)).toHaveLength(3);
  });

  it('el servidor rechaza lo que no existe y lo que va demasiado seguido', () => {
    const w = net();
    const { a, b } = w.two();
    a.send({ t: 'say', phrase: 'insulto' as PhraseId });
    for (let i = 0; i < 20; i++) a.send({ t: 'say', phrase: 'go' });
    w.run(0.5);
    expect(said(b).filter(([from]) => from === a.id)).toEqual([[a.id, 'go']]);
  });

  it('a quien caza no le llega quién se burla de él', () => {
    const w = net();
    const { a, b, room } = w.two({ mode: 'props', map: 'warehouse' });
    w.go([a, b], room);
    const hunter = room.match.keeper!.hunter;
    const [h, p] = hunter === a.id ? [a, b] : hunter === b.id ? [b, a] : [null, a];
    if (!h) {
      // A bot seeks: make one of them do it.
      room.match.player(b.id)!.team = 'a';
    }
    const seeker = h ?? b;
    seeker.raw.length = 0;
    p!.send({ t: 'say', phrase: 'cover' });
    w.run(2);
    p!.send({ t: 'say', phrase: 'sneeze' });
    w.run(0.5);
    const lines = seeker.raw.filter((t) => t.includes('"say"'));
    expect(lines).toEqual([JSON.stringify({ t: 'say', from: null, phrase: 'sneeze' })]);
  });

  it('al acabar aún se puede felicitar', () => {
    const w = net();
    const { a, b, room } = w.two();
    w.go([a, b], room);
    room.match.finish();
    w.run(0.3);
    a.send({ t: 'say', phrase: 'well' });
    w.run(0.3);
    expect(said(b).filter(([from]) => from === a.id)).toEqual([[a.id, 'well']]);
  });
});
