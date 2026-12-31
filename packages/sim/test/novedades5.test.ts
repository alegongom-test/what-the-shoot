import { addWall, emptyPlanContent, footprintToWalls, rectFootprint, type FurnitureItem, type PlanContent, type WallKind } from '@wts/core';
import { BUILTIN_MAPS, GameMap } from '@wts/maps';
import { describe, expect, it } from 'vitest';
import { Bot, chestAt, eyeAt, idleInput, Match, prepareMap, TICK, type Player, type Vec3 } from '../src';

/** A closed yard of 14 × 8 with something in it. */
function yard(change: (c: PlanContent) => void) {
  const c = emptyPlanContent();
  c.footprint = rectFootprint(14, 8);
  c.walls = footprintToWalls(c.footprint, c.walls, { thickness: 0.2 });
  change(c);
  return prepareMap(GameMap.parse({ ...JSON.parse(JSON.stringify(BUILTIN_MAPS.find((m) => m.id === 'flat')!.build())), id: 'patio', plan: c, spawns: [], pickups: [], zones: [], lifts: [] }));
}
/** Cut in two by a wall with a gap in the middle, or none. */
const across = (kind: WallKind | undefined, gap?: { w: number; sill: number; h: number; window?: boolean }) => (c: PlanContent) => {
  const before = new Set(c.walls.edges.map((e) => e.id));
  c.walls = addWall(c.walls, [7, 0], [7, 8], { thickness: 0.15, kind }).graph;
  const e = c.walls.edges.find((x) => !before.has(x.id) && Math.abs(x.thickness - 0.15) < 1e-6)!;
  if (gap) c.openings = [{ id: 'hueco', edgeId: e.id, kind: gap.window ? 'window' : 'door', offset: 4, width: gap.w, height: gap.h, sillHeight: gap.sill }];
};
const item = (catalogId: string, x: number, y: number, size: FurnitureItem['size'], rotationY = 0): FurnitureItem => ({ id: `${catalogId}-1`, catalogId, position: [x, y, 0], rotationY, size });
const curtain = item('curtains', 7, 4, { w: 2, d: 0.12, h: 2.6 }, Math.PI / 2);

const load = { primary: 'rifle', secondary: 'pistol' } as const;
function walk(m: Match, p: Player, yaw: number, seconds: number) {
  for (let t = 0; t < seconds; t += TICK) m.predict(p, { ...idleInput(), forward: 1, yaw });
}
const EAST = -Math.PI / 2;

function besieged(prepared: ReturnType<typeof yard>, me: Vec3, foe: Vec3, seconds: number) {
  const m = new Match(prepared, { mode: 'horde', seed: 5 });
  const p = m.add({ id: 'me', name: 'Yo', loadout: load });
  for (let t = 0; t < 0.5; t += TICK) m.step();
  const f = m.brain!.bring('walker', foe);
  let broken = -1;
  let hurt = -1;
  for (let t = 0; t < seconds && hurt < 0; t += TICK) {
    Object.assign(p, { ...me, vx: 0, vz: 0 });
    const before = p.health + p.armor;
    m.step();
    if (broken < 0 && m.events.some((e) => e.type === 'glass')) broken = t;
    if (p.health + p.armor < before - 1) hurt = t;
  }
  return { m, p, f, broken, hurt };
}

describe('cristales y cortinas', () => {
  it('un no muerto rompe la ventana antes de pegar a través de ella', () => {
    const y = yard(across(undefined, { w: 1.6, sill: 0.9, h: 1.2, window: true }));
    const r = besieged(y, { x: 7.6, y: 0, z: -4 }, { x: 6.4, y: 0, z: -4 }, 12);
    expect(r.broken).toBeGreaterThanOrEqual(0);
    if (r.hurt >= 0) expect(r.hurt).toBeGreaterThan(r.broken);
  });

  it('una cortina corta el paso hasta que se rompe de un tiro', () => {
    const y = yard((c) => {
      across(undefined, { w: 1.6, sill: 0, h: 2.2 })(c);
      c.furniture = [curtain];
    });
    const m = new Match(y, { mode: 'practice', seed: 3 });
    const p = m.add({ id: 'a', name: 'A', loadout: load });
    Object.assign(p, { x: 5, y: 0, z: -4, vx: 0, vz: 0, grounded: true });
    walk(m, p, EAST, 1.5);
    expect(p.x).toBeLessThan(7);
    expect(m.world.breakPane(curtain.id)).toBe(true);
    walk(m, p, EAST, 1.5);
    expect(p.x).toBeGreaterThan(7.5);
  });

  it('los no muertos la tiran antes de pasar o de pegar', () => {
    const y = yard((c) => {
      across(undefined, { w: 1.6, sill: 0, h: 2.2 })(c);
      c.furniture = [curtain];
    });
    const r = besieged(y, { x: 9, y: 0, z: -4 }, { x: 5, y: 0, z: -4 }, 15);
    expect(r.broken).toBeGreaterThanOrEqual(0);
    expect(r.hurt).toBeGreaterThan(r.broken);
  });
});

describe('paredes de cristal', () => {
  const a = { x: 5, y: 1.4, z: -4.3 };
  const b = { x: 9, y: 1.4, z: -4.3 };

  it('la normal se rompe panel a panel y entonces se pasa', () => {
    const { world } = yard(across('glass-wall'));
    const panes = new Set(world.boxes.filter((x) => x.pane).map((x) => x.pane!));
    expect(panes.size).toBeGreaterThan(3);
    expect(world.sees(a, b)).toBe(true);
    const way = world.between(a, b);
    expect(way && way !== 'free' && way.pane).toBeTruthy();
    world.breakPane((way as { pane: string }).pane);
    expect(world.between(a, b)).toBe('free');
    expect(world.boxes.filter((x) => x.pane && !x.gone).length).toBe(panes.size - 1);
  });

  it('la blindada se ve pero ni se pasa ni se rompe, y los bots no gastan balas en ella', () => {
    const y = yard(across('armor-glass'));
    expect(y.world.sees(a, b)).toBe(true);
    expect(y.world.between(a, b)).toBeNull();
    expect(y.world.boxes.some((x) => x.pane)).toBe(false);
    const m = new Match(y, { mode: 'ffa', seed: 3 });
    const me = m.add({ id: 'a', name: 'A', loadout: load });
    const q = m.add({ id: 'b', name: 'B', loadout: load });
    const bot = new Bot(m, me, 'hard');
    let shots = 0;
    for (let t = 0; t < 3; t += TICK) {
      Object.assign(me, { x: 5, y: 0, z: -4, protectedFor: 0 });
      Object.assign(q, { x: 9, y: 0, z: -4, protectedFor: 0 });
      const i = bot.think(TICK);
      if (i.fire) shots++;
    }
    expect(m.world.sees(eyeAt(me), chestAt(q))).toBe(true);
    expect(shots).toBe(0);
  });

  it('una puerta en ella deja un hueco con un panel encima', () => {
    const { world, nav } = yard(across('glass-wall', { w: 1.2, sill: 0, h: 2.1 }));
    expect(world.boxes.filter((x) => x.pane && x.y0 > 2)).toHaveLength(1);
    expect(nav.path({ x: 3, y: 0, z: -4 }, { x: 11, y: 0, z: -4 })).not.toBeNull();
  });
});

describe('rampas y puentes', () => {
  it('se sube y se baja andando', () => {
    for (const [id, size, top] of [
      ['wood-ramp', { w: 1.4, d: 2.6, h: 1 }, 0.8],
      ['wood-bridge', { w: 2, d: 4.6, h: 1.6 }, 0.55],
      ['stone-bridge', { w: 2.4, d: 5, h: 1.6 }, 0.55],
    ] as const)
      for (const turn of [Math.PI / 2, -Math.PI / 2]) {
        const y = yard((c) => (c.furniture = [item(id, 7, 4, size, turn)]));
        const m = new Match(y, { mode: 'practice', seed: 3 });
        const p = m.add({ id: 'a', name: 'A', loadout: load });
        Object.assign(p, { x: 3, y: 0, z: -4, vx: 0, vz: 0, grounded: true });
        let high = 0;
        for (let t = 0; t < 2.4; t += TICK) {
          m.predict(p, { ...idleInput(), forward: 1, yaw: EAST });
          high = Math.max(high, p.y);
        }
        // (From behind, a ramp is as high as a crate.)
        if (id === 'wood-ramp' && high < 0.1) continue;
        expect(high, id).toBeGreaterThan(top);
        expect(p.x, id).toBeGreaterThan(9);
      }
  });

  it('nadie choca con el agua', () => {
    const y = yard((c) => (c.furniture = [item('moat', 7, 4, { w: 2, d: 4, h: 0.03 }), item('puddle', 4, 4, { w: 1.8, d: 1.3, h: 0.02 })]));
    expect(y.nav.straight({ x: 3, y: 0, z: -4 }, { x: 11, y: 0, z: -4 })).toBe(true);
  });
});
