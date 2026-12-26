import { describe, expect, it } from 'vitest';
import {
  addWall,
  collideCircle,
  constrainObjects,
  constrainOpenings,
  detectRooms,
  emptyPlanContent,
  footprintToWalls,
  furnitureColliders,
  normalizeContent,
  obbPenetration,
  rectFootprint,
  wallColliders,
  type FurnitureItem,
  type PlanContent,
} from '../src';

function plan(): PlanContent {
  const c = emptyPlanContent();
  let walls = footprintToWalls(rectFootprint(6, 4), c.walls, { thickness: 0.2 });
  walls = addWall(walls, [3, 0], [3, 4], { thickness: 0.1 }).graph;
  return { ...c, footprint: rectFootprint(6, 4), walls, rooms: detectRooms(walls) };
}
const partition = (c: PlanContent) => c.walls.edges.find((e) => e.thickness === 0.1)!;
const sofa = (x: number, y: number, rot = 0): FurnitureItem => ({
  id: 'f1', catalogId: 'sofa', position: [x, y, 0], rotationY: rot, size: { w: 2, d: 0.9, h: 0.85 },
});

describe('OBB penetration', () => {
  it('separated and touching boxes do not collide', () => {
    expect(obbPenetration({ c: [0, 0], hw: 1, hd: 1, rot: 0 }, { c: [3, 0], hw: 1, hd: 1, rot: 0 })).toBeNull();
    expect(obbPenetration({ c: [0, 0], hw: 1, hd: 1, rot: 0 }, { c: [2, 0], hw: 1, hd: 1, rot: 0 })).toBeNull();
  });
  it('returns the minimum push', () => {
    const m = obbPenetration({ c: [0, 0], hw: 1, hd: 1, rot: 0 }, { c: [1.5, 0], hw: 1, hd: 1, rot: 0 })!;
    expect(m[0]).toBeCloseTo(-0.5);
    expect(m[1]).toBeCloseTo(0);
  });
});

describe('furniture vs walls', () => {
  it('a sofa dragged into the partition is pushed back to its face', () => {
    const c = plan();
    const next = constrainObjects(c, { ...c, furniture: [sofa(2.5, 2, Math.PI / 2)] }); // depth 0.9 along x
    const x = next.furniture[0]!.position[0];
    expect(x + 0.45).toBeLessThanOrEqual(3 - 0.05 + 0.01); // stays on the left of the partition face (2.95)
    expect(x).toBeGreaterThan(2.3);
  });
  it('cannot cross the exterior wall', () => {
    const c = plan();
    const next = constrainObjects(c, { ...c, furniture: [sofa(1.5, 0.2)] });
    expect(next.furniture[0]!.position[1] - 0.45).toBeGreaterThanOrEqual(0.1 - 0.01);
  });
  it('items that did not change are left alone', () => {
    const c = { ...plan(), furniture: [sofa(2.5, 2, Math.PI / 2)] }; // already overlapping
    expect(constrainObjects(c, { ...c }).furniture[0]).toBe(c.furniture[0]);
  });
  it('a box wedged where it cannot fit keeps its previous position', () => {
    const c = plan();
    const before = { ...c, furniture: [sofa(1.5, 2)] };
    const huge: FurnitureItem = { ...sofa(1.5, 2), size: { w: 5, d: 5, h: 1 } }; // larger than the room
    expect(constrainObjects(before, { ...before, furniture: [huge] }).furniture[0]!.position).toEqual([1.5, 2, 0]);
  });
});

describe('openings', () => {
  it('a door through the partition lets objects and walkers through', () => {
    const c0 = plan();
    const e = partition(c0);
    const c = { ...c0, openings: [{ id: 'd', edgeId: e.id, kind: 'door' as const, offset: 2, width: 0.9, height: 2.03, sillHeight: 0 }] };
    expect(wallColliders(c).length).toBe(wallColliders(c0).length + 1); // partition split in two
    const p = collideCircle([2.5, 2], [3.5, 2], wallColliders(c), []);
    expect(p[0]).toBeCloseTo(3.5);
  });
  it('windows block like walls', () => {
    const c0 = plan();
    const e = partition(c0);
    const c = { ...c0, openings: [{ id: 'w', edgeId: e.id, kind: 'window' as const, offset: 2, width: 1.2, height: 1.2, sillHeight: 0.9 }] };
    const p = collideCircle([2.5, 2], [3.5, 2], wallColliders(c), []);
    expect(p[0]).toBeLessThan(3);
  });
  it('openings slide off each other on the same wall', () => {
    const c0 = plan();
    const e = partition(c0);
    const a = { id: 'a', edgeId: e.id, kind: 'door' as const, offset: 2, width: 0.9, height: 2.03, sillHeight: 0 };
    const c = { ...c0, openings: [a] };
    const next = constrainOpenings(c, { ...c, openings: [a, { ...a, id: 'b', offset: 2.2 }] });
    const b = next.openings.find((o) => o.id === 'b')!;
    expect(Math.abs(b.offset - 2)).toBeGreaterThanOrEqual(0.9 - 1e-9);
  });
  it('an opening wider than its wall is rejected', () => {
    const c0 = plan();
    const e = partition(c0);
    const next = constrainOpenings(c0, { ...c0, openings: [{ id: 'x', edgeId: e.id, kind: 'door', offset: 2, width: 9, height: 2, sillHeight: 0 }] });
    expect(next.openings).toHaveLength(0);
  });
});

describe('walk mode', () => {
  it('the walker bumps into furniture but not into rugs', () => {
    const c = { ...plan(), furniture: [sofa(1.5, 2), { ...sofa(1.5, 1), id: 'rug', size: { w: 2, d: 0.5, h: 0.02 } }] };
    const boxes = furnitureColliders(c);
    expect(boxes).toHaveLength(1);
    const p = collideCircle([1.5, 3.5], [1.5, 2], wallColliders(c), boxes);
    expect(p[1]).toBeGreaterThan(2 + 0.45);
  });
});

describe('schema migration', () => {
  it('old light intensities (0–3) are clamped and get default lumens', () => {
    const c = { ...plan(), lights: [{ id: 'l', kind: 'ceiling', position: [1, 1, 2.4], color: '#ffffff', intensity: 2.5 }] };
    const n = normalizeContent(c);
    expect(n.lights[0]!.intensity).toBe(1);
    expect(n.lights[0]!.lumens).toBe(800);
  });
});
