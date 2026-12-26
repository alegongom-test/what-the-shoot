import { BUILTIN_MAPS } from '@wts/maps';
import { describe, expect, it } from 'vitest';
import { BODY_RADIUS, idleInput, Match, prepareMap, TICK, type Input, type Player } from '../src';

const loadout = { primary: 'rifle', secondary: 'pistol' };
const map = (id: string) => prepareMap(BUILTIN_MAPS.find((m) => m.id === id)!.build());
const put = (p: Player, x: number, z: number, yaw = 0) => {
  Object.assign(p, { x, y: 0, z, yaw, vx: 0, vz: 0, protectedFor: 0 });
  p.input = { ...idleInput(), yaw };
};

describe('assists', () => {
  const setup = () => {
    const m = new Match(map('range'), { mode: 'ffa' });
    const [a, b, c] = ['a', 'b', 'c'].map((id) => m.add({ id, name: id, loadout })) as [Player, Player, Player];
    for (const p of [a, b, c]) p.protectedFor = 0;
    const hurt = (by: Player | null, v: Player, n: number) => m.damage(by, v, n, 'rifle', false, v, { x: 1, y: 0, z: 0 });
    const kill = () => m.drain().find((e) => e.type === 'kill')!;
    return { m, a, b, c, hurt, kill };
  };

  it('count whoever hurt the victim, not the killer', () => {
    const { a, b, c, hurt, kill } = setup();
    hurt(b, c, 40);
    hurt(a, c, 80);
    expect(kill()).toMatchObject({ killer: 'a', assists: ['b'] });
    expect([a.kills, a.assists, b.kills, b.assists]).toEqual([1, 0, 0, 1]);
  });

  it('do not count scratches, old wounds or those of a previous life', () => {
    const { m, a, b, c, hurt, kill } = setup();
    hurt(b, c, 10);
    hurt(a, c, 100);
    expect(kill()).toMatchObject({ assists: [] });
    for (let t = 0; t < 5; t += TICK) m.step();
    c.protectedFor = 0;
    hurt(b, c, 40);
    m.time += 11;
    hurt(a, c, 100);
    expect(b.assists).toBe(0);
  });

  it('count when the victim finishes itself off', () => {
    const { b, c, hurt } = setup();
    hurt(b, c, 60);
    hurt(null, c, 60);
    expect([b.assists, b.kills]).toEqual([1, 0]);
  });
});

describe('natural border', () => {
  it.each(BUILTIN_MAPS.map((m) => m.id))('nobody gets out of %s, whichever way they try', (id) => {
    const p = map(id);
    const { ring } = p.world.border!;
    const inside = (x: number, z: number) => ring.every((q) => (x - q.x) * q.nx + (z - q.z) * q.nz < 1.2 || Math.hypot(x - q.x, z - q.z) > 4);
    const m = new Match(p, { mode: 'practice' });
    const a = m.add({ id: 'a', name: 'A', loadout });
    // Along the edge, running and jumping against it.
    for (let i = 0; i < ring.length; i += 5) {
      const q = ring[i]!;
      const yaw = Math.atan2(-q.nx, -q.nz);
      put(a, q.x - q.nx * 1.1, q.z - q.nz * 1.1, yaw);
      for (let t = 0; t < 1.2; t += TICK) {
        a.input = { ...idleInput(), yaw: yaw + Math.sin(t * 9) * 0.6, forward: 1, sprint: true, jump: Math.floor(t * 8) % 2 === 0 };
        m.step();
      }
      expect(inside(a.x, a.z), `${id} at point ${i}`).toBe(true);
    }
  });

  it('it is the same every time and can be turned off', () => {
    const b = BUILTIN_MAPS[0]!.build();
    expect(prepareMap(b).world.border).toEqual(prepareMap(b).world.border);
    expect(prepareMap({ ...b, border: 'none' }).world.border).toBeNull();
  });
});

describe('online', () => {
  /** The same inputs on the server and on a client that foresees them. */
  it('the client foresees exactly what the server will do', () => {
    const p = map('warehouse');
    const server = new Match(p, { mode: 'ffa', seed: 9 });
    const client = new Match(map('warehouse'), { mode: 'ffa', seed: 9, replica: true });
    const s = server.add({ id: 'p1', name: 'P', loadout });
    const c = client.add({ id: 'p1', name: 'P', loadout });
    s.queue = [];
    put(s, 8, -9);
    put(c, 8, -9);
    for (let i = 1; i < 400; i++) {
      const input: Input = { ...idleInput(), seq: i, yaw: Math.sin(i / 40), forward: 1, right: Math.sin(i / 25), jump: i % 50 === 0, fire: i % 90 < 30, sprint: i % 200 > 120 };
      client.predict(c, input);
      s.queue.push(input);
      server.step();
      expect(s.ack).toBe(i);
    }
    for (const k of ['x', 'y', 'z', 'bloom', 'cooldown', 'shots'] as const) expect(c[k], k).toBeCloseTo(s[k], 6);
    // (What's picked up on the way is the server's business.)
    expect(c.weapons.slice(0, 2)).toEqual(s.weapons.slice(0, 2));
    expect(client.projectiles).toHaveLength(0);
  });

  it('sending more inputs than time has passed does not make anybody faster', () => {
    const m = new Match(map('range'), { mode: 'practice' });
    const p = m.add({ id: 'p', name: 'P', loadout });
    p.queue = [];
    put(p, 6.3, -6.5);
    for (let i = 0; i < 120; i++) {
      for (let k = 0; k < 5; k++) p.queue.push({ ...idleInput(), seq: i * 5 + k, forward: 1 });
      m.step();
    }
    // 2 s at 4.7 m/s, plus the half second it may have saved up.
    expect(-p.z - 6.5).toBeLessThan(4.9 * 2.6);
  });

  it('a shot hits where the shooter was seeing the target', () => {
    const m = new Match(map('range'), { mode: 'ffa' });
    const a = m.add({ id: 'a', name: 'A', loadout: { primary: 'sniper', secondary: 'pistol' } });
    const b = m.add({ id: 'b', name: 'B', loadout });
    a.queue = [];
    put(a, 6.3, -2.4, 0);
    let seq = 0;
    const step = (n: number, i: Partial<Input>) => {
      for (let k = 0; k < n; k++) {
        a.queue!.push({ ...idleInput(), seq: ++seq, ads: true, ...i });
        m.step();
      }
    };
    put(b, 6.3, -12);
    b.protectedFor = 0;
    step(60, {});
    const seen = m.time;
    // It moves aside; the shot arrives 150 ms later.
    b.input = { ...idleInput(), right: 1 };
    step(9, {});
    expect(Math.abs(b.x - 6.3)).toBeGreaterThan(BODY_RADIUS);
    m.drain();
    step(1, { fire: true, view: seen, pitch: -0.03 });
    expect(m.drain().some((e) => e.type === 'hit' && e.victim === 'b')).toBe(true);
    // Much older than allowed: it's no longer there.
    step(100, {});
    m.drain();
    step(1, { fire: true, view: seen, pitch: -0.03 });
    expect(m.drain().some((e) => e.type === 'hit')).toBe(false);
  });

  it('players come and go in the middle of a match', () => {
    const m = new Match(map('office'), { mode: 'tdm', seed: 2 });
    for (let i = 0; i < 6; i++) m.add({ id: `b${i}`, name: `B${i}`, bot: 'normal', loadout });
    for (let k = 0; k < 40; k++) {
      for (let t = 0; t < 1; t += TICK) m.step();
      m.remove(`b${k}`);
      m.add({ id: `b${k + 6}`, name: 'X', bot: 'normal', loadout });
    }
    expect(m.players).toHaveLength(6);
    expect(m.players.every((p) => Number.isFinite(p.x))).toBe(true);
  });
});
