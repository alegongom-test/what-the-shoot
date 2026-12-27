import { addWall, detectRooms, emptyPlanContent, footprintToWalls, rectFootprint, type FurnitureItem, type PlanContent } from '@wts/core';
import { BUILTIN_MAPS, newMap } from '@wts/maps';
import { describe, expect, it } from 'vitest';
import hitboxes from '../src/hitboxes.json';
import { computeHitboxes } from '../scripts/hitboxes';
import { idleInput, LADDER, Match, prepareMap, TICK, WEAPONS, weaponById, type GameEvent, type Input, type Loadout, type ModeId, type Player } from '../src';

const item = (catalogId: string, x: number, y: number, size: FurnitureItem['size'], z = 0, rotationY = 0): FurnitureItem => ({ id: `${catalogId}-${x}-${y}`, catalogId, position: [x, y, z], rotationY, size });

/** A 12 × 8 m room; `extra` edits it. */
function arena(extra: (c: PlanContent) => PlanContent = (c) => c) {
  let c = emptyPlanContent();
  c.footprint = rectFootprint(12, 8);
  c.walls = footprintToWalls(c.footprint, c.walls, { thickness: 0.2 });
  c = extra(c);
  c.rooms = detectRooms(c.walls);
  return newMap('arena', 'Arena', c);
}

/** Two players facing each other along x, at y = 4 (plan). */
function duel(map = arena(), mode: ModeId = 'ffa', loadout: Loadout = { primary: 'rifle', secondary: 'pistol' }) {
  const m = new Match(prepareMap(map), { mode });
  const a = m.add({ id: 'a', name: 'A', loadout });
  const b = m.add({ id: 'b', name: 'B', loadout });
  place(a, 2, -4, -Math.PI / 2);
  place(b, 9, -4, Math.PI / 2);
  for (const p of [a, b]) p.protectedFor = 0;
  run(m, 0.5);
  m.drain();
  return { m, a, b };
}
function place(p: Player, x: number, z: number, yaw: number, y = 0) {
  Object.assign(p, { x, y, z, yaw, vx: 0, vy: 0, vz: 0, grounded: true });
  p.input = { ...idleInput(), yaw };
}
function run(m: Match, seconds: number, set: [Player, Partial<Input>][] = []): GameEvent[] {
  const out: GameEvent[] = [];
  for (const [p, i] of set) p.input = { ...idleInput(), yaw: p.yaw, pitch: p.pitch, ...i };
  for (let t = 0; t < seconds; t += TICK) {
    m.step();
    out.push(...m.drain());
  }
  return out;
}

describe('hitboxes', () => {
  it('match the current furniture models (run `npm run gen:hitboxes` after changing them)', () => {
    expect(hitboxes).toEqual(computeHitboxes());
  });
});

describe('movement', () => {
  it('walks, stops at walls and stays on the floor', () => {
    const { m, a, b } = duel();
    b.z = -7;
    run(m, 1, [[a, { forward: 1 }]]);
    expect(a.x).toBeGreaterThan(5.5);
    run(m, 4, [[a, { forward: 1, sprint: true }]]);
    expect(a.x).toBeCloseTo(12 - 0.1 - 0.28, 1);
    expect(a.y).toBe(0);
  });

  it('jumps on a crate but not over a container', () => {
    const { m, a, b } = duel(arena((c) => ({ ...c, furniture: [item('crate', 5, 4, { w: 1, d: 1, h: 1 }), item('container', 8, 4, { w: 2, d: 5, h: 2.5 })] })));
    b.z = -7.5;
    run(m, 1, [[a, { forward: 1 }]]);
    expect(a.x).toBeCloseTo(4.22, 1);
    run(m, 0.55, [[a, { forward: 1, jump: true }]]);
    expect(a.y).toBeCloseTo(1, 2);
    run(m, 2, [[a, { forward: 1 }]]);
    expect(a.x).toBeLessThan(6.8);
  });

  it('crouches under a low passage and cannot stand up inside', () => {
    // A 1.4 m high slot between two boxes hanging from the ceiling.
    const { m, a, b } = duel(arena((c) => ({ ...c, furniture: [item('column-square', 6, 4, { w: 3, d: 7.6, h: 1.1 }, 1.4)] })));
    b.x = 11;
    run(m, 2, [[a, { forward: 1 }]]);
    expect(a.x).toBeLessThan(4.4);
    run(m, 1.2, [[a, { forward: 1, crouch: true }]]);
    expect(a.x).toBeGreaterThan(5);
    run(m, 0.5, [[a, {}]]);
    expect(a.crouch).toBeGreaterThan(0.5);
  });

  it('climbs the stairs of the house to the first floor and back', () => {
    const p = prepareMap(BUILTIN_MAPS.find((x) => x.id === 'house')!.build());
    const ramp = p.world.ramps[0]!;
    const m = new Match(p, { mode: 'practice' });
    const a = m.add({ id: 'a', name: 'A', loadout: { primary: 'rifle', secondary: 'pistol' } });
    place(a, ramp.x - ramp.ux * 0.4, ramp.z - ramp.uz * 0.4, Math.atan2(-ramp.ux, -ramp.uz));
    run(m, 1.3, [[a, { forward: 1 }]]);
    expect(a.y).toBeCloseTo(ramp.y1, 1);
    run(m, 1.3, [[a, { forward: -1 }]]);
    expect(a.y).toBeLessThan(0.2);
  });
});

describe('weapons', () => {
  it('every hitscan weapon kills a still target', () => {
    for (const w of WEAPONS.filter((x) => !x.projectile)) {
      const { m, a, b } = duel(arena(), 'ffa', { primary: w.id, secondary: 'pistol' });
      b.x = 6;
      let dead = false;
      for (let k = 0; k < 40 && !dead; k++) {
        b.sinceHurt = 0;
        const ev = [...run(m, 0.3, [[a, { ads: true, pitch: -0.08 }]]), ...run(m, 1 / w.rate, [[a, { ads: true, fire: true, pitch: -0.08 }]])];
        dead = ev.some((e) => e.type === 'kill' && e.weapon === w.id);
      }
      expect(dead, w.id).toBe(true);
    }
  });

  it('spends ammunition and reloads by itself when empty', () => {
    const { m, a, b } = duel();
    b.z = -7.5;
    run(m, 3.2, [[a, { fire: true }]]);
    expect(a.weapons[0]!.mag).toBeLessThan(5);
    run(m, 3.5, [[a, { fire: true }]]);
    expect(a.weapons[0]!.reserve).toBe(weaponById('rifle').reserve - 30);
  });

  it('bullets pass under a table and stop at its top', () => {
    const map = arena((c) => ({ ...c, furniture: [item('dining-table', 5, 4, { w: 1.6, d: 2, h: 0.75 })] }));
    const w = prepareMap(map).world;
    const d = { x: 1, y: 0, z: 0 };
    expect(w.raycast({ x: 2, y: 0.4, z: -4 }, d, 5)).toBeNull();
    expect(w.raycast({ x: 2, y: 0.72, z: -4 }, d, 5)?.t).toBeCloseTo(2.2, 1);
  });

  it('breaks a window: solid before, open after', () => {
    const map = arena((c) => {
      const r = addWall(c.walls, [5, 0], [5, 8], { thickness: 0.2 });
      return { ...c, walls: r.graph, openings: [{ id: 'win', edgeId: r.edgeIds[0]!, kind: 'window', offset: 4, width: 1.6, height: 1.2, sillHeight: 0.9 }] };
    });
    const { m, a, b } = duel(map);
    expect(m.world.fits(5, -4, 0.9, 1.18)).toBe(false);
    const ev = run(m, 0.5, [[a, { fire: true, ads: true }]]);
    expect(ev.filter((e) => e.type === 'glass')).toHaveLength(1);
    expect(ev.some((e) => e.type === 'hit' && e.victim === b.id)).toBe(true);
    expect(m.world.fits(5, -4, 0.9, 1.18)).toBe(true);
  });

  it('loose objects are knocked but do not stop bullets', () => {
    const { m, a, b } = duel(arena((c) => ({ ...c, furniture: [item('bottle', 5, 4, { w: 0.4, d: 0.4, h: 0.6 }, 1.3)] })));
    const ev = run(m, 0.6, [[a, { fire: true, ads: true }]]);
    expect(ev.some((e) => e.type === 'prop')).toBe(true);
    expect(ev.some((e) => e.type === 'hit' && e.victim === b.id)).toBe(true);
  });

  it('a rocket kills in a room, but not through the wall', () => {
    const { m, a, b } = duel(arena(), 'ffa', { primary: 'rocket-launcher', secondary: 'pistol' });
    const ev = run(m, 1.5, [[a, { fire: true, ads: true }]]);
    expect(ev.some((e) => e.type === 'kill' && e.victim === b.id && e.weapon === 'rocket-launcher')).toBe(true);
    const split = arena((c) => ({ ...c, walls: addWall(c.walls, [8, 0], [8, 8], { thickness: 0.2 }).graph }));
    const d = duel(split, 'ffa', { primary: 'rocket-launcher', secondary: 'pistol' });
    const ev2 = run(d.m, 1.5, [[d.a, { fire: true, ads: true }]]);
    expect(ev2.some((e) => e.type === 'explosion')).toBe(true);
    expect(ev2.some((e) => e.type === 'hit' && e.victim === d.b.id)).toBe(false);
  });

  it('the guided missile chases a target that is running away from the line of fire', () => {
    const { m, a, b } = duel(arena(), 'ffa', { primary: 'missile-launcher', secondary: 'pistol' });
    run(m, 0.7, [[a, { ads: true }]]);
    expect(a.lock).toBe(b.id);
    a.input = { ...a.input, fire: true };
    b.input = { ...b.input, right: 1 };
    const ev = run(m, 2);
    expect(ev.some((e) => e.type === 'hit' && e.victim === b.id)).toBe(true);
  });

  it('grenades bounce and go off after a while', () => {
    const { m, a } = duel();
    const ev = run(m, 3.2, [[a, { grenade: true, pitch: 0.2 }]]);
    expect(ev.some((e) => e.type === 'bounce')).toBe(true);
    expect(ev.filter((e) => e.type === 'explosion')).toHaveLength(1);
    expect(a.grenades).toBe(1);
  });
});

describe('rules', () => {
  it('teammates cannot hurt each other', () => {
    const m = new Match(prepareMap(arena()), { mode: 'tdm' });
    const l = { primary: 'rifle', secondary: 'pistol' };
    const a = m.add({ id: 'a', name: 'A', team: 'a', loadout: l });
    const b = m.add({ id: 'b', name: 'B', team: 'a', loadout: l });
    place(a, 2, -4, -Math.PI / 2);
    place(b, 6, -4, Math.PI / 2);
    a.protectedFor = b.protectedFor = 0;
    expect(run(m, 1.5, [[a, { fire: true }]]).some((e) => e.type === 'hit')).toBe(false);
    expect(b.health).toBe(100);
  });

  it('the gun game hands out the next weapon on each kill', () => {
    const m = new Match(prepareMap(arena()), { mode: 'gungame' });
    const l = { primary: 'rifle', secondary: 'pistol' };
    const a = m.add({ id: 'a', name: 'A', loadout: l });
    const b = m.add({ id: 'b', name: 'B', loadout: l });
    expect(a.weapons.map((w) => w.id)).toEqual([LADDER[0]]);
    b.protectedFor = 0;
    m.damage(a, b, 500, LADDER[0]!, false, b, { x: 1, y: 0, z: 0 });
    expect(a.weapons.map((w) => w.id)).toEqual([LADDER[1]]);
    expect(a.score).toBe(1);
  });

  it('the same seed gives the same match', () => {
    const play = () => {
      const m = new Match(prepareMap(BUILTIN_MAPS[0]!.build()), { mode: 'ffa', seed: 42 });
      for (let i = 0; i < 4; i++) m.add({ id: `b${i}`, name: `B${i}`, bot: 'normal', loadout: { primary: 'smg', secondary: 'pistol' } });
      for (let t = 0; t < 20; t += TICK) m.step();
      return m.players.map((p) => [p.x, p.z, p.kills]);
    };
    expect(play()).toEqual(play());
  });

  it('bots do not get stuck', () => {
    for (const id of ['office', 'house', 'warehouse']) {
      const m = new Match(prepareMap(BUILTIN_MAPS.find((x) => x.id === id)!.build()), { mode: 'ffa', seed: 5, scoreLimit: 0 });
      for (let i = 0; i < 5; i++) m.add({ id: `b${i}`, name: `B${i}`, bot: 'normal', loadout: { primary: 'rifle', secondary: 'pistol' } });
      const still = new Map<string, number>();
      let worst = 0;
      for (let t = 0; t < 120; t += TICK) {
        m.step();
        for (const p of m.players) {
          const s = p.alive && Math.hypot(p.vx, p.vz) < 0.3 ? (still.get(p.id) ?? 0) + TICK : 0;
          still.set(p.id, s);
          worst = Math.max(worst, s);
        }
      }
      expect(worst, `${id}: longest stop`).toBeLessThan(5);
    }
  }, 20000);
});
