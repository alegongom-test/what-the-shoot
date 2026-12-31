import { emptyPlanContent, levelView, roomAt, stairsOf, type PlanContent } from '@wts/core';
import { BUILTIN_MAPS, GameMap, newMap } from '@wts/maps';
import { checkMap } from '@wts/sim';
import { describe, expect, it } from 'vitest';
import * as ops from '../src/ops';

const blank = () => newMap('m', 'Prueba', emptyPlanContent());
const floor = (m: GameMap, fn: (c: PlanContent) => PlanContent) => ops.editFloor(m, null, fn);
const hall = () => floor(blank(), (c) => ops.drawRect(c, [0, 0], [10, 8], 'wall'));

describe('paredes', () => {
  it('un rectángulo crea una sala y dividirla crea dos', () => {
    const m = hall();
    expect(m.plan.rooms).toHaveLength(1);
    const two = floor(m, (c) => ops.drawWall(c, [5, 0], [5, 8], 'wall'));
    expect(two.plan.rooms).toHaveLength(2);
  });

  it('las puertas siguen en su sitio cuando su pared se parte en dos', () => {
    let m = hall();
    const top = m.plan.walls.edges.find((e) => m.plan.walls.nodes.filter((n) => n.id === e.a || n.id === e.b).every((n) => n.p[1] === 8))!;
    for (const x of [2, 8]) m = floor(m, (c) => ops.addOpening(c, top.id, [x, 8], 'door', ops.OPENINGS[0]!.size)!.content);
    m = floor(m, (c) => ops.drawWall(c, [5, 0], [5, 8], 'wall'));
    expect(m.plan.openings).toHaveLength(2);
    const at = m.plan.openings.map((o) => {
      const e = m.plan.walls.edges.find((x) => x.id === o.edgeId)!;
      const [a, b] = [e.a, e.b].map((id) => m.plan.walls.nodes.find((n) => n.id === id)!.p);
      const l = Math.hypot(b![0] - a![0], b![1] - a![1]);
      expect(a![1]).toBeCloseTo(8);
      return a![0] + ((b![0] - a![0]) * o.offset) / l;
    });
    expect(at.sort((p, q) => p - q).map((x) => +x.toFixed(2))).toEqual([2, 8]);
  });

  it('borrar una pared se lleva sus puertas y abre la sala', () => {
    let m = hall();
    const e = m.plan.walls.edges[0]!;
    m = floor(m, (c) => ops.addOpening(c, e.id, [5, 0], 'door', ops.OPENINGS[0]!.size)!.content);
    m = ops.remove(m, null, { kind: 'wall', id: e.id });
    expect(m.plan.openings).toHaveLength(0);
    expect(m.plan.rooms).toHaveLength(0);
  });

  it('soltar una esquina sobre otra las une y cierra la sala', () => {
    let m = floor(blank(), (c) => ops.drawWall(ops.drawWall(ops.drawWall(c, [0, 0], [6, 0], 'wall'), [6, 0], [6, 5], 'wall'), [6, 5], [0.4, 0.4], 'wall'));
    expect(m.plan.rooms).toHaveLength(0);
    const loose = m.plan.walls.nodes.find((n) => n.p[0] === 0.4)!;
    m = floor(m, (c) => ops.weld(ops.moveNodeTo(c, loose.id, [0, 0])));
    expect(m.plan.walls.nodes).toHaveLength(3);
    expect(m.plan.rooms).toHaveLength(1);
  });

  it('soltar una esquina sobre una pared la une a ella', () => {
    let m = floor(hall(), (c) => ops.drawWall(c, [5, 0], [5, 7], 'wall'));
    expect(m.plan.rooms).toHaveLength(1);
    const tip = m.plan.walls.nodes.find((n) => n.p[1] === 7)!;
    m = floor(m, (c) => ops.weld(ops.moveNodeTo(c, tip.id, [5, 8])));
    expect(m.plan.rooms).toHaveLength(2);
  });

  it('curvar una pared conserva la sala y se puede enderezar', () => {
    const m = hall();
    const id = m.plan.walls.edges[0]!.id;
    const out = [1, -1].map((s) => floor(m, (c) => ops.bendWall(c, id, s)));
    expect(out.every((x) => x.plan.rooms.length === 1)).toBe(true);
    expect(floor(out[0]!, (c) => ops.bendWall(c, id, 0)).plan.walls.edges[0]!.sagitta).toBeUndefined();
  });
});

describe('objetos', () => {
  const put = (m: GameMap, id: string, p: [number, number]) => floor(m, (c) => ops.addFurniture(c, ops.makeFurniture(c, id, p)!));

  it('lo pequeño se apoya encima de lo que hay debajo y viaja con ello', () => {
    let m = put(put(hall(), 'crate', [4, 4]), 'crate-small', [4, 4]);
    const [big, small] = [m.plan.furniture[0]!, m.plan.furniture[1]!];
    expect(small.position[2]).toBeCloseTo(big.size.h);
    m = floor(m, (c) => ops.moveFurniture(c, big.id, [6, 5]));
    expect(m.plan.furniture[1]!.position.slice(0, 2)).toEqual([6, 5]);
    // The small one on its own leaves the big one alone.
    m = floor(m, (c) => ops.moveFurniture(c, small.id, [2, 2]));
    expect(m.plan.furniture[0]!.position.slice(0, 2)).toEqual([6, 5]);
  });

  it('lo que lleva encima no se descoloca al chocar con una pared', () => {
    let m = put(put(hall(), 'crate', [2, 4]), 'sneakers', [2, 4]);
    m = floor(m, (c) => ops.drawWall(c, [5, 0], [5, 8], 'wall'));
    for (let x = 2; x <= 8; x += 0.3) m = floor(m, (c) => ops.moveFurniture(c, c.furniture[0]!.id, [x, 4]));
    const [box, shoes] = m.plan.furniture;
    expect(shoes!.position[0]).toBeCloseTo(box!.position[0]);
    expect(shoes!.position[1]).toBeCloseTo(box!.position[1]);
  });

  it('no atraviesan las paredes', () => {
    const f = put(hall(), 'crate', [0.1, 4]).plan.furniture[0]!;
    expect(f.position[0] - f.size.w / 2).toBeGreaterThanOrEqual(0.05);
  });

  it('duplicar deja la copia al lado', () => {
    const m = put(hall(), 'crate', [4, 4]);
    const d = ops.duplicate(m, null, { kind: 'furniture', id: m.plan.furniture[0]!.id })!;
    expect(d.map.plan.furniture).toHaveLength(2);
    expect(d.sel.id).toBe(d.map.plan.furniture[1]!.id);
    expect(d.map.plan.furniture[1]!.position[0]).toBeGreaterThan(4.9);
  });
});

describe('puntos de juego', () => {
  it('se añaden, cambian y borran, y desaparecen con su planta', () => {
    const a = ops.addSpot(hall(), null, 'spawns', [2, 2], { yaw: 1, team: 'a' });
    const b = ops.addSpot(a.map, 'no-existe', 'pickups', [3, 3], { kind: 'weapon', weapon: 'rifle' });
    const p = ops.patch(b.map, null, a.sel, { yaw: 2 });
    expect(p.spawns[0]).toMatchObject({ yaw: 2, team: 'a', level: null });
    expect(ops.pruneSpots(p).pickups).toHaveLength(0);
    expect(ops.remove(p, null, a.sel).spawns).toHaveLength(0);
    expect(GameMap.safeParse(p).success).toBe(true);
  });
});

it('un mapa hecho desde cero se puede jugar', () => {
  let m = hall();
  m = floor(m, (c) => ops.drawRect(c, [0, 8], [10, 14], 'fence'));
  const shared = m.plan.walls.edges.find((e) => !e.kind && [e.a, e.b].every((id) => m.plan.walls.nodes.find((n) => n.id === id)!.p[1] === 8))!;
  m = floor(m, (c) => ops.addOpening(c, shared.id, [5, 8], 'door', ops.OPENINGS[1]!.size)!.content);
  expect(m.plan.rooms.map((r) => r.kind ?? 'interior').sort()).toEqual(['interior', 'patio']);
  const r = checkMap(m);
  expect(r.errors).toEqual([]);
  expect(r.prepared!.map.spawns.length).toBeGreaterThanOrEqual(6);
  // Spawns on both sides of the door.
  expect(new Set(r.prepared!.map.spawns.map((s) => roomAt(m.plan.rooms, s.p)?.id)).size).toBe(2);
});

it.each(BUILTIN_MAPS.map((b) => b.id))('editar la plantilla %s conserva sus puertas y su planta de arriba', (id) => {
  const m = BUILTIN_MAPS.find((b) => b.id === id)!.build();
  // A wall far away: nothing else may change.
  const n = floor(m, (c) => ops.drawWall(c, [200, 200], [203, 200], 'wall'));
  expect(n.plan.openings.length).toBe(m.plan.openings.length);
  expect(n.plan.rooms.length).toBe(m.plan.rooms.length);
  expect(n.plan.levels).toEqual(m.plan.levels);
  for (const l of m.plan.levels) expect(stairsOf(levelView(n.plan, l.id)).length).toBe(stairsOf(l).length);
});

describe('ascensores', () => {
  const tower = () => {
    let m = hall();
    const copy = { ...m.plan, levels: undefined, settings: undefined };
    m = { ...m, plan: { ...m.plan, levels: ['p1', 'p2'].map((id) => ({ ...JSON.parse(JSON.stringify(copy)), id, name: id })) } };
    return m;
  };

  it('se pega por fuera a la pared, mirándola, y abre un hueco en cada planta', () => {
    const m = tower();
    for (const [at, rot] of [[[5, -1.6], Math.PI], [[11.4, 4], -Math.PI / 2], [[-1.2, 4], Math.PI / 2], [[4, 9.5], 0]] as const) {
      const l = ops.makeLift(m.plan, [at[0], at[1]]);
      expect(Math.cos(l.rot - rot)).toBeCloseTo(1);
      const r = ops.addLift(m, l);
      expect([null, 'p1', 'p2'].map((id) => levelView(r.map.plan, id).openings.length)).toEqual([1, 1, 1]);
      expect(checkMap(GameMap.parse(JSON.parse(JSON.stringify(r.map)))).warnings.filter((w) => w.includes('ascensor'))).toEqual([]);
      expect(ops.exists(r.map, 'p2', r.sel)).toBe(true);
      expect(ops.openForLift(r.map, l)).toEqual(r.map);
      expect(ops.remove(r.map, 'p1', r.sel).lifts).toEqual([]);
    }
  });
});

describe('puertas de pago', () => {
  const two = () => {
    let m = floor(hall(), (c) => ops.drawWall(c, [5, 0], [5, 8], 'wall'));
    const wall = m.plan.walls.edges.find((e) => m.plan.walls.nodes.filter((n) => n.id === e.a || n.id === e.b).every((n) => n.p[0] === 5))!;
    m = floor(m, (c) => ops.addOpening(c, wall.id, [5, 4], 'door', ops.OPENINGS[0]!.size)!.content);
    return { m, wall: wall.id, door: m.plan.openings[0]!.id };
  };
  const at = (m: GameMap, p: [number, number]) => ops.wayAt(levelView(m.plan, null), p);

  it('se ponen sobre un hueco, lo siguen si se mueve y se van con él', () => {
    const { m, wall, door } = two();
    expect(at(m, [1, 1])).toBeNull();
    const way = at(m, [5.4, 4.3])!;
    expect(way).toEqual([5, 4]);
    const made = ops.addGate(m, null, way, 'Fondo', 1000)!;
    expect(ops.addGate(made.map, null, way, 'Otra', 500)).toBeNull();
    const moved = floor(made.map, (c) => ({ ...c, openings: c.openings.map((o) => ({ ...o, offset: o.offset + 1 })) }));
    expect(moved.gates[0]!.p[0]).toBe(5);
    expect(Math.abs(moved.gates[0]!.p[1] - 4)).toBeCloseTo(1);
    expect(floor(made.map, (c) => ops.moveWallBy(c, wall, [1, 0])).gates[0]!.p[0]).toBe(6);
    expect(ops.remove(made.map, null, { kind: 'opening', id: door }).gates).toHaveLength(0);
    expect(ops.remove(made.map, null, made.sel).gates).toHaveLength(0);
  });

  it('las del mismo nombre cuestan lo mismo', () => {
    let { m } = two();
    m = ops.addGate(m, null, [5, 4], 'A', 750)!.map;
    m = ops.addGate(m, null, [0, 4], 'A', 1250)!.map;
    expect(m.gates.map((g) => g.price)).toEqual([1250, 1250]);
    m = ops.patchGate(m, m.gates[0]!.id, { price: 500 });
    expect(m.gates.map((g) => g.price)).toEqual([500, 500]);
    m = ops.patchGate(m, m.gates[0]!.id, { name: 'B', price: 2000 });
    expect(m.gates.map((g) => g.price)).toEqual([2000, 500]);
    m = ops.patchGate(m, m.gates[0]!.id, { name: 'A' });
    expect(m.gates.map((g) => g.price)).toEqual([500, 500]);
  });

  it('el baúl de refuerzos es uno, se mueve y se borra', () => {
    const { m } = two();
    const sel: ops.Sel = { kind: 'depot', id: 'depot' };
    const with1: GameMap = { ...m, depot: { p: [8, 4], level: null } };
    expect(ops.exists(with1, null, sel)).toBe(true);
    expect(ops.patch(with1, null, sel, { p: [7, 3] }).depot).toEqual({ p: [7, 3], level: null });
    expect(ops.duplicate(with1, null, sel)).toBeNull();
    expect(ops.exists(ops.remove(with1, null, sel), null, sel)).toBe(false);
  });
});

describe('terreno', () => {
  const pool: ops.Ground = { shape: 'area', height: -0.8, bank: 1, water: 0.5, width: 3 };
  const yard = () => floor(blank(), (c) => ops.drawRect(c, [0, 0], [20, 16], 'hedge'));

  it('se dibuja, se cambia, se mueve por entero o por una esquina, se duplica y se borra', () => {
    let m = yard();
    const made = ops.addRelief(levelView(m.plan, null), [[4, 4], [10, 4], [10, 10], [4, 10], [4, 10]], pool)!;
    m = floor(m, () => made.content);
    expect(m.plan.relief).toHaveLength(1);
    expect(m.plan.relief![0]!.ring).toHaveLength(4);
    expect(ops.reliefAt(m.plan, [5, 5])!.id).toBe(made.sel.id);
    m = ops.patch(m, null, made.sel, { height: 1.2, water: undefined });
    expect(m.plan.relief![0]).toMatchObject({ height: 1.2 });
    m = floor(m, (c) => ops.moveRelief(c, made.sel.id, [1, 0]));
    m = floor(m, (c) => ops.moveRelief(c, made.sel.id, [0, -1], 0));
    expect(m.plan.relief![0]!.ring).toEqual([[5, 3], [11, 4], [11, 10], [5, 10]]);
    const two = ops.duplicate(m, null, made.sel)!;
    expect(two.map.plan.relief).toHaveLength(2);
    expect(ops.exists(two.map, null, two.sel)).toBe(true);
    expect(ops.remove(two.map, null, two.sel).plan.relief).toHaveLength(1);
    expect(GameMap.parse(JSON.parse(JSON.stringify(m))).plan.relief).toEqual(m.plan.relief);
  });

  it('un río sigue su línea, y el mapa se puede jugar', () => {
    let m = yard();
    const river = { ...pool, shape: 'river' as const };
    expect(ops.addRelief(m.plan, [[4, 4]], river)).toBeNull();
    expect(ops.addRelief(m.plan, [[4, 4], [5, 4]], pool)).toBeNull();
    m = floor(m, (c) => ops.addRelief(c, [[2, 8], [10, 7], [18, 9]], river)!.content);
    expect(ops.reliefAt(m.plan, [10, 7])).toBeDefined();
    const { errors, prepared } = checkMap(m);
    expect(errors).toEqual([]);
    expect(prepared!.world.depth({ x: 10, y: -1, z: -7 })).toBeGreaterThan(0.3);
  });
});
