import { catalogById } from '@wts/core';
import { BUILTIN_MAPS, type GameMap } from '@wts/maps';
import { describe, expect, it } from 'vitest';
import { mapFor, Match, prepareMap, REBORN, TICK, type GameEvent, type ModeId, type PreparedMap } from '../src';

/** Falling into the sea, and starting over on purpose. */
const maps = new Map<string, PreparedMap>();
const map = (id: string) => {
  if (!maps.has(id)) maps.set(id, prepareMap(BUILTIN_MAPS.find((m) => m.id === id)!.build()));
  return maps.get(id)!;
};
const loadout = { primary: 'rifle', secondary: 'pistol' };
function game(id: string, mode: ModeId, people = 2) {
  const m = new Match(map(id), { mode, seed: 4 });
  const list = Array.from({ length: people }, (_, i) => m.add({ id: `p${i}`, name: `P${i}`, loadout }));
  const events: GameEvent[] = [];
  const run = (s: number) => {
    for (let t = 0; t < s && !m.over; t += TICK) {
      if (m.horde) m.horde.left = 99;
      m.step();
      events.push(...m.drain());
    }
  };
  run(0.1);
  return { m, list, events, run };
}
/** Over the water, next to the hull. */
const overboard = { x: 20, y: 6, z: 1.6, vx: 0, vy: 0, vz: 0, grounded: false, protectedFor: 0 };

describe('el mar', () => {
  it('rodea el submarino y el carguero, y dentro no entra', () => {
    for (const id of ['submarine', 'freighter']) {
      const { world, nav } = map(id);
      expect(world.sea, id).not.toBeNull();
      expect(world.dry(25, -5), id).toBe(true);
      expect(world.dry(25, 1.6), id).toBe(false);
      for (const n of nav.nodes) expect(world.atSea(n), id).toBe(false);
      // A bullet stays on the surface.
      expect(world.raycast({ x: 25, y: 8, z: 1.6 }, { x: 0, y: -1, z: 0 }, 30)?.surface).toBe('water');
      expect(8 - world.raycast({ x: 25, y: 8, z: 1.6 }, { x: 0, y: -1, z: 0 }, 30)!.t).toBeCloseTo(world.sea!, 5);
    }
  });
  it('quien cae se ahoga, aunque lleve chaleco', () => {
    const { m, list: [a], events, run } = game('submarine', 'ffa');
    Object.assign(a!, overboard, { armor: 100 });
    run(2);
    expect(a!.alive).toBe(false);
    expect(a!.deaths).toBe(1);
    expect(events.filter((e) => e.type === 'splash').length).toBe(1);
    expect(events.find((e) => e.type === 'kill')).toMatchObject({ victim: a!.id, weapon: 'sea', killer: null });
    expect(m.players.length).toBe(2);
  });
  it('si alguien acababa de herirle, la baja es suya', () => {
    const { m, list: [a, b], events, run } = game('submarine', 'ffa');
    a!.protectedFor = 0;
    m.damage(b!, a!, 20, 'rifle', false, { x: a!.x, y: a!.y, z: a!.z }, { x: 0, y: 0, z: 1 });
    Object.assign(a!, overboard);
    run(2);
    expect(events.find((e) => e.type === 'kill')).toMatchObject({ killer: b!.id, weapon: 'sea' });
    expect(b!.kills).toBe(1);
  });
  it('contra los no muertos se queda fuera hasta la ronda siguiente, y ellos también se ahogan', () => {
    const { m, list: [a], events, run } = game('submarine', 'horde');
    const foe = m.brain!.bring('walker', { x: 20, y: 5.8, z: -2 });
    const boss = m.brain!.bring('butcher', { x: 20, y: 5.8, z: -2 });
    for (const p of [a!, foe, boss]) Object.assign(p, overboard);
    run(1.5);
    expect(a!.alive).toBe(false);
    expect(foe.alive).toBe(false);
    // A boss isn't got rid of that way.
    expect(boss.alive).toBe(true);
    expect(m.world.atSea(boss)).toBe(false);
    expect(events.some((e) => e.type === 'kill' && e.victim === a!.id && e.weapon === 'sea')).toBe(true);
  });
  it('en prácticas vuelve a cubierta', () => {
    const { m, list: [a], run } = game('submarine', 'practice', 1);
    Object.assign(a!, overboard);
    run(1.5);
    expect(a!.alive).toBe(true);
    expect(m.world.atSea(a!)).toBe(false);
  });
});

describe('renacer', () => {
  it('es una muerte como otra cualquiera', () => {
    const { m, list: [a], events, run } = game('house', 'tdm');
    expect(m.rebirth(a!)).toBe(true);
    expect([a!.alive, a!.deaths]).toEqual([false, 1]);
    run(0.1);
    expect(events.find((e) => e.type === 'kill')).toMatchObject({ weapon: 'reborn', killer: null });
  });
  it('contra los no muertos lleva a otro sitio con lo que se tenía, y no sirve para escapar', () => {
    const { m, list: [a], events, run } = game('warehouse', 'horde');
    a!.points = 777;
    a!.armor = 60;
    a!.sinceHurt = 1;
    expect(m.rebirth(a!)).toBe(false);
    run(0.1);
    expect(events.find((e) => e.type === 'stuck')).toMatchObject({ player: a!.id, why: 'hurt' });
    a!.sinceHurt = REBORN.calm + 1;
    const had = a!.weapons.map((w) => w.id);
    expect(m.rebirth(a!)).toBe(true);
    expect([a!.alive, a!.deaths, a!.points, a!.armor, a!.weapons.map((w) => w.id)]).toEqual([true, 1, 777, 0, had]);
    expect(a!.health).toBeLessThanOrEqual(50);
    a!.sinceHurt = 99;
    expect(m.rebirth(a!)).toBe(false);
    a!.down = 10;
    expect(m.rebirth(a!)).toBe(false);
  });
});

describe('mapas para cada modo', () => {
  const count = (m: GameMap, k: 'loose' | 'wheels') => [m.plan, ...m.plan.levels].flatMap((l) => l.furniture).filter((f) => catalogById(f.catalogId)?.[k]).length;
  it('el hipermercado tiene menos cosas contra los no muertos, y solo entonces', () => {
    const market = BUILTIN_MAPS.find((m) => m.id === 'market')!.build();
    const horde = mapFor(market, 'horde');
    expect(count(market, 'loose')).toBeGreaterThan(60);
    expect(count(horde, 'loose')).toBeLessThanOrEqual(20);
    expect(count(horde, 'loose')).toBeGreaterThan(10);
    expect(count(horde, 'wheels')).toBeLessThanOrEqual(4);
    expect(mapFor(market, 'ffa')).toBe(market);
  });
});

describe('objetos en los que se entra', () => {
  it('se sube al avión por la rampa y por las puertas, y se cruza por las alas', () => {
    const { world, nav } = map('hangar');
    const at = (x: number, y: number, z: number) => nav.mainNodes.some((i) => { const n = nav.nodes[i]!; return Math.hypot(n.x - x, n.y - y, n.z - z) < 0.5; });
    expect(at(18, 0.9, -15)).toBe(true);
    for (const z of [-7, -12, -15, -18, -23]) expect(at(18, 4.25, z), `ala en ${z}`).toBe(true);
    expect(world.fits(18, -15, 0.91, 1.75)).toBe(true);
    expect(world.fits(18, -13.25, 0.91, 1.75)).toBe(false);
  });
  it('y a los vagones de la estación', () => {
    const { nav } = map('station');
    for (const [x, z] of [[18, -42.5], [40.6, -42.5], [20.6, -47.6]]) expect(nav.mainNodes.some((i) => { const n = nav.nodes[i]!; return Math.hypot(n.x - x!, n.y - 0.9, n.z - z!) < 0.6; }), `${x}`).toBe(true);
  });
});
