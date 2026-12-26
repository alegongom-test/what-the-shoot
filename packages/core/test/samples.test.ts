import { describe, expect, it } from 'vitest';
import {
  add,
  allLevelViews,
  dist,
  furnitureObb,
  nodeMap,
  normalize,
  obbPenetration,
  PlanContent,
  perp,
  pointInRing,
  SAMPLE_PLANS,
  scale,
  stairsOf,
  stairUp,
  sub,
  wallColliders,
  wallObb,
  type Vec2,
} from '../src';

/** A point just inside the entrance door. */
function insideEntrance(c: PlanContent): Vec2 {
  const o = c.openings.find((x) => x.id === c.entrance?.id)!;
  const e = c.walls.edges.find((x) => x.id === o.edgeId)!;
  const pos = nodeMap(c.walls);
  const a = pos.get(e.a)!;
  const u = normalize(sub(pos.get(e.b)!, a));
  const at = add(a, scale(u, o.offset));
  const inRoom = (p: Vec2) => c.rooms.some((r) => pointInRing(p, r.polygon));
  const n = perp(u);
  const p = add(at, scale(n, 0.6));
  return inRoom(p) ? p : add(at, scale(n, -0.6));
}

describe.each(SAMPLE_PLANS)('sample plan $id', (sample) => {
  const content = sample.build();
  const floors = allLevelViews(content);

  it('is a valid plan with an entrance', () => {
    expect(() => PlanContent.parse(content)).not.toThrow();
    expect(content.entrance?.kind).toBe('opening');
  });

  it('builds fresh ids on every call', () => {
    expect(sample.build().walls.nodes[0]!.id).not.toBe(content.walls.nodes[0]!.id);
  });

  it.each(floors.map((f) => [f.info.name, f.content] as const))('%s: furniture sits inside rooms and clear of walls', (_name, view) => {
    const walls = wallColliders(view).map(wallObb);
    for (const f of view.furniture) {
      expect(f.roomId, `${f.catalogId} at ${f.position}`).toBeDefined();
      for (const w of walls) expect(obbPenetration(furnitureObb(f), w), `${f.catalogId} at ${f.position}`).toBeNull();
    }
  });
});

it('the sample plans cover terraces, patios, several floors and diagonal walls', () => {
  const all = SAMPLE_PLANS.map((s) => s.build());
  const rooms = all.flatMap((c) => allLevelViews(c).flatMap((f) => f.content.rooms));
  expect(rooms.some((r) => r.kind === 'terrace')).toBe(true);
  expect(rooms.some((r) => r.kind === 'patio')).toBe(true);
  expect(all.some((c) => c.levels.length > 0)).toBe(true);
  const diagonal = all.some((c) => {
    const pos = nodeMap(c.walls);
    return c.walls.edges.some((e) => {
      const d = sub(pos.get(e.b)!, pos.get(e.a)!);
      return Math.abs(d[0]) > 0.1 && Math.abs(d[1]) > 0.1 && dist([0, 0], d) > 0;
    });
  });
  expect(diagonal).toBe(true);
});
