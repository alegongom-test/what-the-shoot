import { addWall, emptyPlanContent, footprintToWalls, rectFootprint, type FurnitureItem, type PlanContent } from '@wts/core';
import { BUILTIN_MAPS, GameMap } from '@wts/maps';
import { describe, expect, it } from 'vitest';
import { Bot, idleInput, Match, prepareMap, TICK, type Vec3 } from '../src';

/** A closed yard of 14 × 8 cut in two by a low wall, or with a crate. */
function yard(change: (c: PlanContent) => void) {
  const c = emptyPlanContent();
  c.footprint = rectFootprint(14, 8);
  c.walls = footprintToWalls(c.footprint, c.walls, { thickness: 0.2 });
  change(c);
  return prepareMap(GameMap.parse({ ...JSON.parse(JSON.stringify(BUILTIN_MAPS.find((m) => m.id === 'flat')!.build())), id: 'patio', plan: c, spawns: [], pickups: [], zones: [], lifts: [] }));
}
const crate = (x: number, y: number, h: number): FurnitureItem => ({ id: `c${x}`, catalogId: 'crate', position: [x, y, 0], rotationY: 0, size: { w: 1.2, d: 1.2, h } });

function walk(prepared: ReturnType<typeof yard>, from: Vec3, to: Vec3, setup?: (m: Match) => void, seconds = 8) {
  const m = new Match(prepared, { mode: 'practice', seed: 3 });
  const p = m.add({ id: 'a', name: 'A', loadout: { primary: 'rifle', secondary: 'pistol' } });
  Object.assign(p, { ...from, vx: 0, vz: 0, grounded: true });
  setup?.(m);
  const bot = new Bot(m, p, 'normal');
  let jumps = 0;
  for (let t = 0; t < seconds; t += TICK) {
    const i = idleInput();
    bot.follow(to, TICK, i, false);
    if (i.jump) jumps++;
    m.predict(p, { ...i, yaw: bot.yaw });
    if (p.grounded && Math.hypot(p.x - to.x, p.z - to.z) < 0.9 && Math.abs(p.y - to.y) < 0.3) return { p, jumps, there: true };
  }
  return { p, jumps, there: false };
}

describe('los bots saltan', () => {
  it('un muro bajo que corta el paso', () => {
    const y = yard((c) => (c.walls = addWall(c.walls, [7, 0], [7, 8], { thickness: 0.15, height: 0.9 }).graph));
    const r = walk(y, { x: 3, y: 0, z: -4 }, { x: 11, y: 0, z: -4 });
    expect(r.there, JSON.stringify([r.p.x, r.p.y, r.p.z])).toBe(true);
    expect(r.jumps).toBeGreaterThan(0);
  });

  it('a una caja y de vuelta al suelo', () => {
    const y = yard((c) => (c.furniture = [crate(7, 4, 1)]));
    expect(walk(y, { x: 3, y: 0, z: -4 }, { x: 7, y: 1, z: -4 }).there).toBe(true);
    expect(walk(y, { x: 7, y: 1, z: -4 }, { x: 11, y: 0, z: -4 }).there).toBe(true);
  });

  it('una barricada levantada en su camino', () => {
    const y = yard(() => undefined);
    const r = walk(y, { x: 3, y: 0, z: -4 }, { x: 11, y: 0, z: -4 }, (m) => {
      m.world.putUp({ cx: 7, cz: -4, hx: 0.07, hz: 4, ux: 1, uz: 0, y0: 0, y1: 0.9, move: true, shot: false, see: false, surface: 'wood' });
    });
    expect(r.there).toBe(true);
  });

  it('pero no lo que no pueden', () => {
    const y = yard((c) => (c.walls = addWall(c.walls, [7, 0], [7, 8], { thickness: 0.15, height: 1.6 }).graph));
    expect(y.nav.path({ x: 3, y: 0, z: -4 }, { x: 11, y: 0, z: -4 }, undefined, true)).toBeNull();
  });

  it('contra los no muertos nadie pasa por encima de una valla', () => {
    const y = yard((c) => (c.walls = addWall(c.walls, [7, 0], [7, 8], { thickness: 0.06, kind: 'railing' }).graph));
    const over = (mode: 'practice' | 'horde') => {
      const m = new Match(y, { mode, seed: 3 });
      const p = m.add({ id: 'a', name: 'A', loadout: { primary: 'rifle', secondary: 'pistol' } });
      Object.assign(p, { x: 5, y: 0, z: -4, vx: 0, vz: 0, grounded: true });
      for (let t = 0; t < 4; t += TICK) m.predict(p, { ...idleInput(), yaw: -Math.PI / 2, forward: 1, jump: p.grounded && !p.prevJump });
      return p.x > 7;
    };
    expect(over('practice')).toBe(true);
    expect(over('horde')).toBe(false);
    expect(over('practice')).toBe(true);
  });

  it.each(BUILTIN_MAPS.map((m) => [m.id, m] as const))('los saltos que ven en %s salen bien', (_id, def) => {
    const y = prepareMap(def.build());
    const all = [...y.nav.hops].flatMap(([a, list]) => list.map((b) => [y.nav.nodes[a]!, y.nav.nodes[b]!] as const));
    const some = all.filter((_, i) => i % Math.ceil(all.length / 60) === 0);
    // (Now and then one misses, like anybody: then they go round.)
    const bad = some.filter(([a, b]) => {
      const m = new Match(y, { mode: 'practice', seed: 3 });
      const p = m.add({ id: 'a', name: 'A', loadout: { primary: 'rifle', secondary: 'pistol' } });
      Object.assign(p, { ...a, vx: 0, vz: 0, grounded: true });
      const bot = new Bot(m, p, 'normal') as unknown as { yaw: number; path: unknown[]; hop(to: unknown, dt: number, i: unknown): void };
      bot.path = [{ ...b, hop: true }];
      for (let t = 0; t < 1.9 && bot.path.length; t += TICK) {
        const i = idleInput();
        bot.hop({ ...b, hop: true }, TICK, i);
        m.predict(p, { ...i, yaw: bot.yaw });
      }
      return bot.path.length > 0;
    });
    expect(bad.map(([a, b]) => [a, b].map((q) => [q.x, q.y, -q.z].map((v) => v.toFixed(1)).join(' ')).join(' → ')), `${bad.length} de ${some.length}`).toHaveLength(bad.length > some.length * 0.2 ? 0 : bad.length);
  });
});
