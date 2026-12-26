import { describe, expect, it } from 'vitest';
import {
  addArcWall,
  addWall,
  area,
  dist,
  findFaces,
  projectOnWall,
  sagittaThrough,
  SAMPLE_PLANS,
  splitSagitta,
  wallArc,
  wallLength,
  wallPoint,
  wallPolyline,
  type Vec2,
  type WallGraph,
} from '../src';

const empty = (): WallGraph => ({ nodes: [], edges: [] });

describe('curved walls', () => {
  it('a half circle: radius, length, middle point and sides', () => {
    const a: Vec2 = [-1, 0];
    const b: Vec2 = [1, 0];
    // Bulging to the left of a→b (going +x, left is +y).
    const arc = wallArc(a, b, 1)!;
    expect(arc.r).toBeCloseTo(1);
    expect(arc.len).toBeCloseTo(Math.PI);
    const mid = wallPoint(a, b, 1, arc.len / 2);
    expect(mid[0]).toBeCloseTo(0);
    expect(mid[1]).toBeCloseTo(1);
    // Left of the travel direction is outside the circle here.
    expect(dist(wallPoint(a, b, 1, arc.len / 2, 0.1), [0, 0])).toBeCloseTo(1.1);
    expect(wallLength(a, b, 0)).toBeCloseTo(2);
  });

  it('bulges are clamped to a half circle and tiny ones are straight', () => {
    expect(wallArc([0, 0], [2, 0], 5)!.r).toBeCloseTo(1);
    expect(wallArc([0, 0], [2, 0], 0.001)).toBeNull();
  });

  it('projects points onto the arc and finds the bulge through a point', () => {
    const a: Vec2 = [0, 0];
    const b: Vec2 = [4, 0];
    const k = sagittaThrough(a, b, [2, -1]);
    expect(k).toBeCloseTo(-1);
    const t = 1.3;
    const p = wallPoint(a, b, k, t);
    const pr = projectOnWall([p[0] * 1.02, p[1] * 1.02], a, b, k);
    expect(pr.t).toBeCloseTo(t, 1);
    expect(projectOnWall(p, a, b, k).t).toBeCloseTo(t, 6);
    // Points off the arc's ends project onto the nearest end.
    expect(projectOnWall([-1, 0.5], a, b, k).t).toBe(0);
  });

  it('splitting keeps the same circle', () => {
    const a: Vec2 = [0, 0];
    const b: Vec2 = [4, 0];
    const len = wallLength(a, b, 1.5);
    const m = wallPoint(a, b, 1.5, len * 0.3);
    const [k1, k2] = splitSagitta(a, b, 1.5, len * 0.3);
    expect(wallLength(a, m, k1) + wallLength(m, b, k2)).toBeCloseTo(len, 6);
    expect(wallArc(a, m, k1)!.r).toBeCloseTo(wallArc(a, b, 1.5)!.r, 6);
  });

  it('a straight wall crossing an arc splits it into two arcs of the same circle', () => {
    let g = addArcWall(empty(), [0, 0], [4, 0], 2, { thickness: 0.1 }).graph;
    g = addWall(g, [2, -1], [2, 3], { thickness: 0.1 }).graph;
    const curved = g.edges.filter((e) => e.sagitta);
    expect(curved).toHaveLength(2);
    const pos = new Map(g.nodes.map((n) => [n.id, n.p]));
    for (const e of curved) expect(wallArc(pos.get(e.a)!, pos.get(e.b)!, e.sagitta)!.r).toBeCloseTo(2, 6);
  });

  it('two half circles between the same nodes enclose a round room', () => {
    let g = addArcWall(empty(), [0, -1], [0, 1], 1, { thickness: 0.1 }).graph;
    g = addArcWall(g, [0, 1], [0, -1], 1, { thickness: 0.1 }).graph;
    expect(g.edges).toHaveLength(2);
    const faces = findFaces(g);
    expect(faces).toHaveLength(1);
    // The outline follows the arcs: close to the area of the unit circle.
    expect(area(faces[0]!)).toBeGreaterThan(Math.PI * 0.97);
    expect(area(faces[0]!)).toBeLessThan(Math.PI);
  });

  it('room outlines and wall polylines use the same points', () => {
    const g = addArcWall(addWall(empty(), [0, 0], [4, 0], { thickness: 0.1 }).graph, [4, 0], [0, 0], 1.5, { thickness: 0.1 }).graph;
    const ring = findFaces(g)[0]!;
    const e = g.edges.find((x) => x.sagitta)!;
    const pos = new Map(g.nodes.map((n) => [n.id, n.p]));
    const line = wallPolyline(pos.get(e.a)!, pos.get(e.b)!, e.sagitta);
    for (const p of line) expect(ring.some((q) => dist(p, q) < 1e-12)).toBe(true);
  });

  it('some sample plans have curved walls with openings on them', () => {
    const curvedOpenings = SAMPLE_PLANS.map((s) => s.build()).flatMap((c) =>
      c.openings.filter((o) => c.walls.edges.find((e) => e.id === o.edgeId)?.sagitta),
    );
    expect(curvedOpenings.some((o) => o.kind === 'door')).toBe(true);
    expect(curvedOpenings.some((o) => o.kind === 'window')).toBe(true);
  });
});
