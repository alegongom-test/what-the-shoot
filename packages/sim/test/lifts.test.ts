import { describe, expect, it } from 'vitest';
import { CABIN, checkMap, DOOR_TIME, idleInput, Match, prepareMap, TICK, type Player } from '../src';
import { tower } from './tower';

const match = (seed = 1) => new Match(prepareMap(tower()), { mode: 'ffa', seed, scoreLimit: 0 });
const enter = (m: Match, id = 'a') => m.add({ id, name: id, loadout: { primary: 'rifle', secondary: 'pistol' } });
const place = (p: Player, x: number, y: number, z: number) => Object.assign(p, { x, y, z, vx: 0, vy: 0, vz: 0, grounded: true });
const run = (m: Match, seconds: number, each?: () => void) => {
  for (let i = 0; i < seconds * 60; i++) {
    m.step();
    each?.();
  }
};
const press = (m: Match, p: Player) => {
  p.input = { ...idleInput(), use: true };
  run(m, TICK);
  p.input = idleInput();
  run(m, TICK);
};
const FLOOR = 3.1;

describe('lifts', () => {
  it('without one, the upper floors are out of reach; with one, everything is', () => {
    const top = { x: 2, y: 2 * FLOOR, z: -5 };
    expect(prepareMap(tower(false)).nav.reachable({ ...top }) && prepareMap(tower(false)).nav.reachable({ x: 2, y: 0, z: -5 })).toBe(false);
    const { prepared, errors, warnings } = checkMap(tower());
    expect(errors).toEqual([]);
    expect(warnings.filter((w) => w.includes('ascensor'))).toEqual([]);
    for (const k of [0, 1, 2]) expect(prepared!.nav.reachable({ x: 2, y: k * FLOOR, z: -5 }), `${k}`).toBe(true);
    expect(prepared!.nav.path({ x: 2, y: 0, z: -5 }, top)).toBeNull();
    const path = prepared!.nav.path({ x: 2, y: 0, z: -5 }, top, () => 20)!;
    expect(path.filter((p) => p.lift).map((p) => p.lift)).toEqual([{ index: 0, from: 0, to: 2 }]);
  });

  it('warns about a lift with no way out, or through a room', () => {
    const t = tower();
    t.lifts[0]!.p = [2, -1.13];
    expect(checkMap(t).warnings.join()).toMatch(/no tiene salida en planta baja ni en planta 1 ni en planta 2/);
    t.lifts[0]!.p = [6, 4];
    expect(checkMap(t).warnings.join()).toMatch(/atraviesa una sala/);
  });

  it('takes a person to the chosen floor, on its floor all the way', () => {
    const m = match();
    const p = enter(m);
    const l = m.world.lifts[0]!;
    place(p, l.x, 0, l.z);
    press(m, p);
    press(m, p);
    expect(l.state.pick).toBe(2);
    let off = 0;
    let fastest = 0;
    let y = p.y;
    run(m, 7, () => {
      off = Math.max(off, Math.abs(p.y - l.y));
      fastest = Math.max(fastest, Math.abs(p.y - y) / TICK);
      y = p.y;
    });
    expect(off).toBeLessThan(0.001);
    expect(fastest).toBeGreaterThan(2);
    expect(fastest).toBeLessThan(2.6);
    expect(p.y).toBeCloseTo(2 * FLOOR, 5);
    expect(p.health).toBe(100);
    expect(l.state).toMatchObject({ at: 2, shut: null });
    // And out it goes.
    p.input = { ...idleInput(), forward: 1, yaw: Math.atan2(-l.fx, -l.fz) };
    run(m, 1);
    expect(l.holds(p)).toBe(false);
    expect(p.y).toBeCloseTo(2 * FLOOR, 5);
  });

  it('jumping inside while it moves neither hurts nor gets anybody out', () => {
    for (const [from, times] of [[0, 2], [2, 1]] as const) {
      const m = match();
      const p = enter(m);
      const l = m.world.lifts[0]!;
      l.state.at = l.state.to = from;
      l.place(0);
      place(p, l.x + 0.5, from * FLOOR, l.z + 0.4);
      for (let i = 0; i < times; i++) press(m, p);
      let n = 0;
      run(m, 8, () => {
        p.input = { ...idleInput(), jump: n++ % 8 < 4, forward: Math.sin(n / 20), right: Math.cos(n / 31) };
        if (!l.waiting) {
          expect(l.over(p.x, p.z)).toBe(true);
          expect(p.y).toBeGreaterThan(l.y - 0.05);
          expect(p.y).toBeLessThan(l.y + CABIN - 1);
        }
      });
      expect(p.health).toBe(100);
    }
  });

  it('comes when called, and its doors close neither on somebody nor on an empty shaft', () => {
    const m = match();
    const p = enter(m);
    const l = m.world.lifts[0]!;
    const at = l.front(2);
    place(p, at.x, at.y, at.z);
    // The doors are closed while the cabin isn't there: pushing against them leads nowhere.
    const forward = { ...idleInput(), forward: 1, yaw: Math.atan2(l.fx, l.fz) };
    p.input = forward;
    run(m, 1);
    expect(l.over(p.x, p.z)).toBe(false);
    expect(p.y).toBeCloseTo(2 * FLOOR, 5);
    press(m, p);
    expect(l.state.calls).toEqual([2]);
    run(m, 9);
    expect(l.openAt).toBe(2);
    // Standing between the doors, they never close.
    const door = l.front(2, 0);
    place(p, door.x, door.y, door.z);
    l.state.calls = [0];
    run(m, 12, () => expect(l.open).toBeGreaterThan(0.5));
    place(p, at.x, at.y, at.z);
    run(m, 9);
    expect(l.state.at).toBe(0);
  });

  it('opens again for whoever steps in while they close', () => {
    const m = match();
    const p = enter(m);
    const l = m.world.lifts[0]!;
    place(p, 6, 0, -6);
    run(m, 1);
    l.state.to = 1;
    l.state.shut = m.time;
    const door = l.front(0, 0);
    place(p, door.x, door.y, door.z);
    run(m, DOOR_TIME / 4);
    expect(l.waiting).toBe(true);
    expect(l.y).toBe(0);
  });

  it('a grenade left in the cabin goes up with it', () => {
    const m = match();
    const p = enter(m);
    const l = m.world.lifts[0]!;
    place(p, l.x, 0, l.z);
    run(m, 0.5);
    p.input = { ...idleInput(), grenade: true, pitch: -1.4, yaw: Math.PI };
    for (let i = 0; i < 90 && !m.projectiles.length; i++) run(m, TICK);
    expect(m.projectiles).toHaveLength(1);
    m.projectiles[0]!.age = -10;
    l.state.to = 1;
    l.state.shut = m.time;
    place(p, 6, 0, -6);
    run(m, 4);
    expect(m.projectiles[0]!.y).toBeGreaterThan(FLOOR - 0.05);
  });

  it('bullets go through the glass, but not through the cabin floor', () => {
    const l = match().world.lifts[0]!;
    const w = prepareMap(tower()).world;
    expect(w.raycast({ x: l.x - 3, y: 1.5, z: l.z }, { x: 1, y: 0, z: 0 }, 6, 'shot')).toBeNull();
    expect(w.sees({ x: l.x - 3, y: 1.5, z: l.z }, { x: l.x + 3, y: 1.5, z: l.z })).toBe(true);
    expect(w.raycast({ x: l.x, y: 1.5, z: l.z }, { x: 0, y: 1, z: 0 }, 6, 'shot')?.t).toBeCloseTo(CABIN - 1.5, 2);
  });

  it('bots use it to go after each other', () => {
    const m = match(4);
    const visited = new Map<string, Set<number>>();
    for (let i = 0; i < 6; i++) m.add({ id: `b${i}`, name: `B${i}`, bot: 'normal', loadout: { primary: 'rifle', secondary: 'pistol' } });
    let trips = 0;
    let kills = 0;
    // Without the reappearances, only the lift changes somebody's floor.
    const floors = new Map<string, number>();
    let rides = 0;
    run(m, 180, () => {
      for (const e of m.drain()) {
        if (e.type === 'lift' && e.arrives) trips++;
        if (e.type === 'kill') kills++;
        if (e.type === 'spawn') floors.delete(e.player);
      }
      for (const p of m.players) {
        const f = Math.round(p.y / FLOOR);
        if (!p.alive || Math.abs(p.y - f * FLOOR) > 0.01 || m.world.lifts[0]!.holds(p)) continue;
        if (floors.has(p.id) && floors.get(p.id) !== f) rides++;
        floors.set(p.id, f);
        visited.set(p.id, (visited.get(p.id) ?? new Set()).add(f));
      }
    });
    expect(trips).toBeGreaterThan(8);
    expect(rides).toBeGreaterThanOrEqual(4);
    expect(kills).toBeGreaterThan(8);
  });
});
