import { addLevel, addWall, detectRooms, emptyPlanContent, levelHeight, rectFootprint, type PlanContent, type WallGraph } from '@wts/core';
import { Box3, Mesh, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { buildBuilding, buildCeilings, buildFloors, buildWalls, wallDescriptors } from '../src';

const plan = (): PlanContent => {
  let g: WallGraph = { nodes: [], edges: [] };
  const wall = (a: [number, number], b: [number, number], kind?: 'railing' | 'glass' | 'parapet') =>
    (g = addWall(g, a, b, { thickness: kind ? 0.06 : 0.15, kind }).graph);
  wall([0, 0], [4, 0]);
  wall([4, 0], [4, 4]);
  wall([4, 4], [0, 4]);
  wall([0, 4], [0, 0]);
  wall([4, 0], [6, 0], 'railing');
  wall([6, 0], [6, 4], 'glass');
  wall([6, 4], [4, 4], 'parapet');
  return { ...emptyPlanContent(), propertyType: 'house', walls: g, rooms: detectRooms(g) };
};

describe('terraces', () => {
  it('terraces have no ceiling and an outdoor floor by default', () => {
    const c = plan();
    expect(c.rooms.map((r) => r.kind ?? 'interior').sort()).toEqual(['interior', 'terrace']);
    expect(buildCeilings(c)).toHaveLength(1);
    const terraceFloor = buildFloors(c).find((m) => m.userData.roomId === c.rooms.find((r) => r.kind === 'terrace')!.id)!;
    expect(terraceFloor).toBeDefined();
  });

  it('low barriers are ~1 m high; the wall facing the terrace is an exterior face', () => {
    const c = plan();
    const d = wallDescriptors(c);
    const byKind = (k: string) => d.find((w) => (w.edge.kind ?? 'wall') === k)!;
    expect(byKind('railing').height).toBeCloseTo(1.05);
    expect(byKind('parapet').height).toBeCloseTo(1.05);
    const shared = d.find((w) => w.a[0] === 4 && w.b[0] === 4)!;
    expect(shared.exterior.filter(Boolean)).toHaveLength(1);
  });

  it('railings and glass build see-through barriers that stay within their height', () => {
    const c = plan();
    for (const w of buildWalls(c)) {
      w.updateMatrixWorld(true);
      const b = new Box3().setFromObject(w);
      const kind = c.walls.edges.find((e) => e.id === w.userData.id)!.kind;
      if (kind === 'railing' || kind === 'glass') {
        expect(w.userData.barrier).toBe(kind);
        expect(b.max.y).toBeLessThanOrEqual(1.06);
        let parts = 0;
        w.traverse((o) => void (o instanceof Mesh && o !== w && parts++));
        expect(parts).toBeGreaterThanOrEqual(2);
      }
    }
  });
});

describe('multiple floors', () => {
  it('stacks every floor at its elevation', () => {
    const c0 = { ...emptyPlanContent(), footprint: rectFootprint(5, 4) };
    const { content } = addLevel({ ...c0, walls: { nodes: [], edges: [] } }, { copyBelow: true });
    const ground = { ...content, walls: addWall(content.walls, [0, 0], [5, 0], { thickness: 0.15 }).graph };
    const g = buildBuilding(ground);
    g.updateMatrixWorld(true);
    const box = new Box3().setFromObject(g);
    const top = levelHeight(ground) + ground.settings.wallHeight;
    expect(box.max.y).toBeCloseTo(top, 2);
    expect(box.getSize(new Vector3()).x).toBeCloseTo(5 + 0.15, 1);
  });
});
