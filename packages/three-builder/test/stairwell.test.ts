import { addLevel, addWall, area, detectRooms, emptyPlanContent, levelStairs, rectFootprint, type FurnitureItem, type PlanContent, type WallGraph } from '@wts/core';
import { Box3, Mesh, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { buildBuilding, buildCeilingMesh, buildFloorMesh, SceneBuilder } from '../src';

const box = (): WallGraph => {
  let g: WallGraph = { nodes: [], edges: [] };
  const pts: [number, number][] = [[0, 0], [6, 0], [6, 5], [0, 5]];
  for (let i = 0; i < 4; i++) g = addWall(g, pts[i]!, pts[(i + 1) % 4]!, { thickness: 0.15 }).graph;
  return g;
};
const stairs: FurnitureItem = { id: 's1', catalogId: 'stairs', position: [1, 2.5, 0], rotationY: 0, size: { w: 1, d: 3.2, h: 2.8 } };

function house(): { doc: PlanContent; upper: string } {
  const g = box();
  const doc: PlanContent = { ...emptyPlanContent(), footprint: rectFootprint(6, 5), walls: g, rooms: detectRooms(g), furniture: [stairs] };
  const r = addLevel(doc, { copyBelow: true });
  return { doc: r.content, upper: r.id };
}

/** Area of a flat mesh (sum of its triangles). */
function meshArea(m: Mesh): number {
  const pos = m.geometry.getAttribute('position');
  const idx = m.geometry.getIndex();
  const n = idx ? idx.count : pos.count;
  const at = (i: number) => new Vector3().fromBufferAttribute(pos, idx ? idx.getX(i) : i);
  let a = 0;
  for (let i = 0; i < n; i += 3) {
    const p = at(i);
    a += new Vector3().subVectors(at(i + 1), p).cross(new Vector3().subVectors(at(i + 2), p)).length() / 2;
  }
  return a;
}

describe('stairwells', () => {
  it('a staircase cuts the slab of the floor above and the ceiling of its own floor', () => {
    const { doc, upper } = house();
    expect(levelStairs(doc, null)).toEqual({ arriving: [], leaving: [stairs] });
    expect(levelStairs(doc, upper)).toEqual({ arriving: [stairs], leaving: [] });
    const room = doc.levels[0]!.rooms[0]!;
    const full = meshArea(buildFloorMesh(room));
    const cut = meshArea(buildFloorMesh(room, [[[0.5, 0.9], [1.5, 0.9], [1.5, 4.1], [0.5, 4.1]]]));
    expect(full).toBeCloseTo(area(room.polygon), 3);
    expect(full - cut).toBeCloseTo(3.2, 3);
    const ceiling = buildCeilingMesh(doc, doc.rooms[0]!, [[[0.5, 0.9], [1.5, 0.9], [1.5, 4.1], [0.5, 4.1]]]);
    expect(meshArea(buildCeilingMesh(doc, doc.rooms[0]!)) - meshArea(ceiling)).toBeCloseTo(3.2, 3);
  });

  it('the stairwell has a railing on the upper floor and appears in the whole building', () => {
    const { doc, upper } = house();
    const b = new SceneBuilder();
    b.update({ ...doc, ...doc.levels[0]! } as PlanContent, { stairs: levelStairs(doc, upper) });
    const well = b.objectFor('floor', 'stairwell-s1')!;
    expect(well).toBeDefined();
    const bb = new Box3().setFromObject(well);
    expect(bb.max.y).toBeGreaterThan(0.9);
    expect(bb.min.y).toBeLessThan(-0.2);
    let found = false;
    buildBuilding(doc).traverse((o) => (found ||= o.userData.id === 'stairwell-s1'));
    expect(found).toBe(true);
  });
});
