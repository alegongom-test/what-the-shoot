import { addWall, detectRooms, emptyPlanContent, footprintToWalls, rectFootprint, type Light, type PlanContent } from '@wts/core';
import { Mesh, MeshStandardMaterial, PointLight } from 'three';
import { describe, expect, it } from 'vitest';
import { ENTRANCE_LEAF_COLOR, lightCandela, lightRange, SceneBuilder } from '../src';

function plan(): PlanContent {
  const c = emptyPlanContent();
  let walls = footprintToWalls(rectFootprint(8, 4), c.walls, { thickness: 0.2 });
  walls = addWall(walls, [4, 0], [4, 4], { thickness: 0.1 }).graph;
  return { ...c, footprint: rectFootprint(8, 4), walls, rooms: detectRooms(walls) };
}
const lamp = (x: number, y: number, extra: Partial<Light> = {}): Light => ({
  id: 'l1', kind: 'ceiling', position: [x, y, 2.4], color: '#ffffff', intensity: 1, lumens: 800, on: true, ...extra,
});
const pointLight = (sb: SceneBuilder, id: string) => {
  let pl: PointLight | undefined;
  sb.objectFor('light', id)!.traverse((o) => o instanceof PointLight && (pl = o));
  return pl!;
};

describe('lighting', () => {
  it('intensity follows dimmer and lumens', () => {
    expect(lightCandela({ lumens: 800, intensity: 0.5 })).toBeCloseTo(lightCandela({ lumens: 800, intensity: 1 }) / 2);
    expect(lightCandela({ lumens: 1600, intensity: 1 })).toBeCloseTo(lightCandela({ lumens: 800, intensity: 1 }) * 2);
    expect(lightCandela({ lumens: 800, intensity: 1, on: false })).toBe(0);
  });

  it('light range is limited to its room', () => {
    const c = { ...plan(), lights: [lamp(2, 2)] };
    const r = lightRange(c, c.lights[0]!);
    // Room is 4×4 → farthest corner ≈ 2.83 m horizontally; with height and margin ≈ 4.3 m, far below 8 m.
    expect(r).toBeGreaterThan(2.8);
    expect(r).toBeLessThan(5);
    const sb = new SceneBuilder();
    sb.update(c);
    expect(pointLight(sb, 'l1').distance).toBeCloseTo(r, 1);
    expect(pointLight(sb, 'l1').shadow.camera.far).toBeCloseTo(r, 1);
  });

  it('walls and ceilings cast shadows so interior lights are blocked', () => {
    const sb = new SceneBuilder();
    sb.update(plan());
    const casts = (layer: 'wall' | 'ceiling') => {
      const meshes: Mesh[] = [];
      sb.layers[layer].traverse((o) => o instanceof Mesh && !o.userData.pick && !o.userData.glass && meshes.push(o));
      return meshes;
    };
    expect(casts('ceiling').length).toBeGreaterThan(0);
    expect(casts('ceiling').every((m) => m.castShadow)).toBe(true);
    expect(casts('wall').filter((m) => m.userData.kind === 'wall').every((m) => m.castShadow)).toBe(true);
  });
});

describe('entrance door', () => {
  it('uses a distinct leaf material', () => {
    const c0 = plan();
    const e = c0.walls.edges.find((x) => x.thickness === 0.2)!;
    const doors = [
      { id: 'front', edgeId: e.id, kind: 'door' as const, offset: 1, width: 1, height: 2.1, sillHeight: 0 },
      { id: 'inner', edgeId: c0.walls.edges.find((x) => x.thickness === 0.1)!.id, kind: 'door' as const, offset: 2, width: 0.9, height: 2.03, sillHeight: 0 },
    ];
    const c = { ...c0, openings: doors, entrance: { kind: 'opening' as const, id: 'front' } };
    const sb = new SceneBuilder();
    sb.update(c);
    const leaves: Mesh[] = [];
    sb.layers.wall.traverse((o) => o instanceof Mesh && /hoja$/.test(o.name) && leaves.push(o));
    expect(leaves).toHaveLength(2);
    const front = leaves.find((m) => m.userData.entrance)!;
    const inner = leaves.find((m) => !m.userData.entrance)!;
    expect('#' + (front.material as MeshStandardMaterial).color.getHexString()).toBe(ENTRANCE_LEAF_COLOR);
    expect((inner.material as MeshStandardMaterial).color.getHexString()).not.toBe(ENTRANCE_LEAF_COLOR.slice(1));
  });
});
