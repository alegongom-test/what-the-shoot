import { addWall, detectRooms, emptyPlanContent, footprintToWalls, rectFootprint, type PlanContent } from '@wts/core';
import { Box3 } from 'three';
import { describe, expect, it } from 'vitest';
import { buildCeilings, CEILING_DROP, innerRing } from '../src';

function plan(): PlanContent {
  const c = emptyPlanContent();
  let walls = footprintToWalls(rectFootprint(6, 4), c.walls, { thickness: 0.2 });
  walls = addWall(walls, [3, 0], [3, 4], { thickness: 0.1 }).graph; // thinner partition
  return { ...c, footprint: rectFootprint(6, 4), walls, rooms: detectRooms(walls) };
}

describe('ceilings', () => {
  it('stop at the inner face of each wall (no overlap with wall tops)', () => {
    const c = plan();
    const left = c.rooms.find((r) => r.polygon.every((p) => p[0] <= 3 + 1e-9))!;
    const xs = innerRing(c, left.polygon).map((p) => p[0]);
    const ys = innerRing(c, left.polygon).map((p) => p[1]);
    // Exterior walls 0.2 thick → inset 0.1; partition 0.1 thick → inset 0.05.
    expect(Math.min(...xs)).toBeCloseTo(0.1);
    expect(Math.max(...xs)).toBeCloseTo(2.95);
    expect(Math.min(...ys)).toBeCloseTo(0.1);
    expect(Math.max(...ys)).toBeCloseTo(3.9);
  });

  it('ceiling meshes span the room interior only', () => {
    const c = plan();
    const box = new Box3();
    for (const m of buildCeilings(c)) box.expandByObject(m);
    expect(box.min.x).toBeCloseTo(0.1);
    expect(box.max.x).toBeCloseTo(5.9);
    expect(box.min.y).toBeCloseTo(c.settings.wallHeight - CEILING_DROP, 4);
  });
});
