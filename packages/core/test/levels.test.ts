import { describe, expect, it } from 'vitest';
import {
  addLevel,
  addWall,
  detectRooms,
  emptyPlanContent,
  furnitureColliders,
  levelElevation,
  levelHeight,
  levelView,
  listLevels,
  mergeLevelView,
  normalizeContent,
  rectFootprint,
  removeLevel,
  SLAB_THICKNESS,
  type PlanContent,
  type WallGraph,
  type WallKind,
} from '../src';

const square = (g: WallGraph, x0: number, y0: number, x1: number, y1: number, kinds: WallKind[] = ['wall', 'wall', 'wall', 'wall']) => {
  const pts: [number, number][] = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  for (let i = 0; i < 4; i++) g = addWall(g, pts[i]!, pts[(i + 1) % 4]!, { thickness: 0.1, kind: kinds[i] }).graph;
  return g;
};

describe('levels', () => {
  it('old plans load without levels', () => {
    const { levels, ...old } = emptyPlanContent();
    void levels;
    expect(normalizeContent(old).levels).toEqual([]);
  });

  it('a level view edits one floor and merges back without touching the others', () => {
    let c: PlanContent = { ...emptyPlanContent(), walls: square({ nodes: [], edges: [] }, 0, 0, 4, 4), entrance: { kind: 'room', id: 'x' } };
    const { content, id } = addLevel(c, { name: 'Primera' });
    c = content;
    expect(listLevels(c).map((l) => l.name)).toEqual(['Planta baja', 'Primera']);
    const v = levelView(c, id);
    expect(v.walls.edges).toHaveLength(0);
    expect(v.entrance).toBeUndefined();
    const edited = { ...v, walls: square(v.walls, 0, 0, 2, 2), settings: { ...v.settings, wallHeight: 3 } };
    const merged = mergeLevelView(c, id, edited);
    expect(merged.walls.edges).toHaveLength(4); // ground untouched
    expect(merged.entrance).toEqual({ kind: 'room', id: 'x' }); // kept from the ground floor
    expect(merged.levels[0]!.walls.edges).toHaveLength(4);
    expect(merged.settings.wallHeight).toBe(3); // settings are shared
    expect(levelElevation(merged, id)).toBeCloseTo(3 + SLAB_THICKNESS);
    expect(levelHeight(merged)).toBeCloseTo(3.3);
    expect(removeLevel(merged, id).levels).toHaveLength(0);
  });

  it('a new floor can copy the outline of the floor below', () => {
    const c = { ...emptyPlanContent(), footprint: rectFootprint(6, 5) };
    const { content, id } = addLevel(c, { copyBelow: true });
    const v = levelView(content, id);
    expect(v.footprint).toEqual(c.footprint);
    expect(v.walls.edges).toHaveLength(4);
    expect(v.rooms).toHaveLength(1);
  });
});

describe('terraces and patios', () => {
  it('a room closed by railings is a terrace, by fences a patio, by walls an interior room', () => {
    let g = square({ nodes: [], edges: [] }, 0, 0, 4, 4);
    // Terrace to the right: shares the building wall, closed with railings.
    g = addWall(g, [4, 0], [6, 0], { thickness: 0.06, kind: 'railing' }).graph;
    g = addWall(g, [6, 0], [6, 4], { thickness: 0.06, kind: 'railing' }).graph;
    g = addWall(g, [6, 4], [4, 4], { thickness: 0.06, kind: 'glass' }).graph;
    // Patio below: closed by a fence and a hedge.
    g = addWall(g, [0, 0], [0, -3], { thickness: 0.06, kind: 'fence' }).graph;
    g = addWall(g, [0, -3], [4, -3], { thickness: 0.5, kind: 'hedge' }).graph;
    g = addWall(g, [4, -3], [4, 0], { thickness: 0.06, kind: 'fence' }).graph;
    const rooms = detectRooms(g);
    const kinds = rooms.map((r) => r.kind ?? 'interior').sort();
    expect(kinds).toEqual(['interior', 'patio', 'terrace']);
    expect(rooms.find((r) => r.kind === 'terrace')!.name).toBe('Terraza');
  });

  it('the walker only bumps into the pole of a parasol', () => {
    const c: PlanContent = {
      ...emptyPlanContent(),
      furniture: [{ id: 'p', catalogId: 'parasol', position: [0, 0, 0], rotationY: 0, size: { w: 2.4, d: 2.4, h: 2.4 } }],
    };
    const [obb] = furnitureColliders(c);
    expect(obb!.hw).toBeLessThan(0.2);
  });
});
