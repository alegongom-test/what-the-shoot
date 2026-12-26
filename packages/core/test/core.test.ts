import { describe, expect, it } from 'vitest';
import {
  addShape,
  addWall,
  detectRooms,
  emptyPlanContent,
  footprintArea,
  footprintToWalls,
  PlanContent,
  rectFootprint,
  rectRing,
  removeWall,
  subtractShape,
  type WallGraph,
} from '../src';

const T = { thickness: 0.15 };
const empty = (): WallGraph => ({ nodes: [], edges: [] });
const areas = (g: WallGraph) =>
  detectRooms(g)
    .map((r) => Math.abs(r.polygon.reduce((s, p, i, a) => s + p[0] * a[(i + 1) % a.length]![1] - a[(i + 1) % a.length]![0] * p[1], 0) / 2))
    .sort((a, b) => a - b);

describe('footprint', () => {
  it('starts as an X×Y rectangle', () => {
    expect(footprintArea(rectFootprint(5, 4))).toBeCloseTo(20);
  });

  it('subtracts a corner to make an L shape', () => {
    const fp = subtractShape(rectFootprint(5, 4), rectRing(3, 2, 2, 2));
    expect(footprintArea(fp)).toBeCloseTo(16);
    expect(fp).toHaveLength(1);
    expect(fp[0]![0]).toHaveLength(6);
  });

  it('adds a bay and keeps a single polygon', () => {
    const fp = addShape(rectFootprint(5, 4), rectRing(5, 1, 1, 2));
    expect(footprintArea(fp)).toBeCloseTo(22);
    expect(fp).toHaveLength(1);
  });

  it('removing an inner piece creates a hole', () => {
    const fp = subtractShape(rectFootprint(5, 4), rectRing(2, 1, 1, 1));
    expect(footprintArea(fp)).toBeCloseTo(19);
    expect(fp[0]).toHaveLength(2);
  });
});

describe('walls and rooms', () => {
  it('raising walls on an L footprint yields one L-shaped room', () => {
    const fp = subtractShape(rectFootprint(5, 4), rectRing(3, 2, 2, 2));
    const g = footprintToWalls(fp, empty(), T);
    expect(g.edges).toHaveLength(6);
    expect(areas(g)).toEqual([expect.closeTo(16)]);
  });

  it('a dividing wall (T-junctions) splits a room in two', () => {
    let g = footprintToWalls(rectFootprint(6, 4), empty(), T);
    g = addWall(g, [3, 0], [3, 4], T).graph;
    expect(g.edges).toHaveLength(7);
    const a = areas(g);
    expect(a).toHaveLength(2);
    expect(a[0]).toBeCloseTo(12);
    expect(a[1]).toBeCloseTo(12);
  });

  it('crossing walls split each other into four rooms', () => {
    let g = footprintToWalls(rectFootprint(4, 4), empty(), T);
    g = addWall(g, [2, 0], [2, 4], T).graph;
    g = addWall(g, [0, 2], [4, 2], T).graph;
    expect(areas(g)).toEqual([4, 4, 4, 4].map((v) => expect.closeTo(v)));
  });

  it('dangling walls do not create rooms nor break detection', () => {
    let g = footprintToWalls(rectFootprint(4, 4), empty(), T);
    g = addWall(g, [2, 0], [2, 1.5], T).graph; // partial wall
    expect(areas(g)).toEqual([expect.closeTo(16)]);
  });

  it('collinear overlapping wall does not duplicate edges', () => {
    let g = footprintToWalls(rectFootprint(4, 4), empty(), T);
    const before = g.edges.length;
    g = addWall(g, [1, 0], [3, 0], T).graph;
    // bottom wall gets split at x=1 and x=3, but no duplicate segments are added
    expect(g.edges.length).toBe(before + 2);
    expect(areas(g)).toEqual([expect.closeTo(16)]);
  });

  it('keeps room identity and settings after editing walls', () => {
    let g = footprintToWalls(rectFootprint(6, 4), empty(), T);
    let rooms = detectRooms(g);
    rooms = [{ ...rooms[0]!, name: 'Salón', floorMaterial: { color: '#aa8866' } }];
    g = addWall(g, [4, 0], [4, 4], T).graph;
    const next = detectRooms(g, rooms);
    expect(next).toHaveLength(2);
    const kept = next.find((r) => r.id === rooms[0]!.id);
    expect(kept?.name).toBe('Salón');
    expect(next.filter((r) => r.id !== rooms[0]!.id)[0]!.name).toMatch(/Estancia/);
  });

  it('removing the dividing wall merges back into one room', () => {
    let g = footprintToWalls(rectFootprint(6, 4), empty(), T);
    const res = addWall(g, [3, 0], [3, 4], T);
    g = res.graph;
    g = removeWall(g, res.edgeIds[0]!);
    expect(areas(g)).toEqual([expect.closeTo(24)]);
  });
});

describe('schema', () => {
  it('validates an empty plan', () => {
    expect(PlanContent.safeParse(emptyPlanContent()).success).toBe(true);
  });
});
