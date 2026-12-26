import { addWall, detectRooms, emptyPlanContent, footprintToWalls, rectFootprint, type PlanContent } from '@wts/core';
import { Box3, BoxGeometry, Mesh, MeshStandardMaterial, PointLight, Vector3, type BufferGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import {
  buildCeilings,
  buildFloors,
  buildFurniture,
  buildScene,
  buildWalls,
  computeCorners,
  FACADE_COLOR,
  SceneBuilder,
  setFloorMaterialResolver,
  setFurnitureModelResolver,
  wallDescriptors,
} from '../src';

function room(w: number, d: number): PlanContent {
  const c = emptyPlanContent();
  const walls = footprintToWalls(rectFootprint(w, d), c.walls, { thickness: 0.15 });
  return { ...c, footprint: rectFootprint(w, d), walls, rooms: detectRooms(walls) };
}

function triArea(g: BufferGeometry) {
  const pos = g.getAttribute('position');
  const idx = g.getIndex();
  const n = idx ? idx.count : pos.count;
  const at = (i: number) => new Vector3().fromBufferAttribute(pos, idx ? idx.getX(i) : i);
  let s = 0;
  for (let i = 0; i < n; i += 3) {
    const a = at(i), b = at(i + 1), c = at(i + 2);
    s += b.sub(a).cross(c.sub(a)).length() / 2;
  }
  return s;
}

describe('three-builder', () => {
  it('4×3 room → 4 walls and a 4.15×2.5×3.15 scene', () => {
    const c = room(4, 3);
    expect(buildWalls(c)).toHaveLength(4);
    const box = new Box3().setFromObject(buildScene(c));
    const size = box.getSize(new Vector3());
    expect(size.x).toBeCloseTo(4.15, 3);
    expect(size.y).toBeCloseTo(2.5, 3);
    expect(size.z).toBeCloseTo(3.15, 3);
    // plan y → -z
    expect(box.min.z).toBeCloseTo(-3.075, 3);
  });

  it('mitres corners: outer corner at (-h,-h)', () => {
    const c = room(4, 3);
    const corners = [...computeCorners(c).values()].flatMap((k) => [k.left, k.right]);
    expect(corners.some((p) => Math.abs(p[0] + 0.075) < 1e-9 && Math.abs(p[1] + 0.075) < 1e-9)).toBe(true);
  });

  it('floor area matches the room', () => {
    const [floor] = buildFloors(room(4, 3));
    expect(triArea(floor!.geometry)).toBeCloseTo(12, 5);
    expect(floor!.userData.kind).toBe('floor');
  });

  it('falls back to a footprint floor when there are no rooms', () => {
    const c = { ...emptyPlanContent(), footprint: rectFootprint(5, 2) };
    const floors = buildFloors(c);
    expect(floors).toHaveLength(1);
    expect(triArea(floors[0]!.geometry)).toBeCloseTo(10, 5);
  });

  it('ceiling can be disabled globally or per room', () => {
    const c = room(4, 3);
    expect(buildCeilings(c)).toHaveLength(1);
    expect(buildCeilings({ ...c, settings: { ...c.settings, ceiling: false } })).toHaveLength(0);
    expect(buildCeilings({ ...c, rooms: c.rooms.map((r) => ({ ...r, hasCeiling: false })) })).toHaveLength(0);
  });

  it('assigns each wall side to the room on that side', () => {
    let c = room(6, 4);
    const walls = addWall(c.walls, [3, 0], [3, 4], { thickness: 0.1 }).graph;
    const rooms = detectRooms(walls).map((r, i) => ({ ...r, wallMaterial: { color: i ? '#ff0000' : '#00ff00' } }));
    c = { ...c, walls, rooms };
    const divider = buildWalls(c).find((m) => {
      const ids = m.userData.roomIds as (string | undefined)[];
      return ids[0] && ids[1];
    })!;
    expect(divider).toBeDefined();
    const mats = divider.material as unknown as { color: { getHexString(): string } }[];
    expect(new Set([mats[0]!.color.getHexString(), mats[1]!.color.getHexString()])).toEqual(new Set(['ff0000', '00ff00']));
  });

  it('openings split the wall into pieces (sill + lintel + spans)', () => {
    const c = room(4, 3);
    const edge = c.walls.edges[0]!;
    const withWindow = {
      ...c,
      openings: [{ id: 'o1', edgeId: edge.id, kind: 'window' as const, offset: 2, width: 1, height: 1.2, sillHeight: 0.9 }],
    };
    const plain = buildWalls(c)[0]!;
    const holed = buildWalls(withWindow)[0]!;
    expect(holed.geometry.getAttribute('position').count).toBeGreaterThan(plain.geometry.getAttribute('position').count);
    const glass = holed.children.filter((o) => o.userData.glass);
    expect(glass).toHaveLength(1);
    expect(holed.children.every((o) => o.userData.kind === 'opening' && o.userData.id === 'o1')).toBe(true);
    expect(holed.children.some((o) => o.userData.pick)).toBe(true);
  });

  it('builds a lintel above doors, from the door height (2.03 m) up to the wall height', () => {
    const c = room(4, 3);
    const edge = c.walls.edges[0]!;
    const door = { id: 'd1', edgeId: edge.id, kind: 'door' as const, offset: 2, width: 0.9, height: c.settings.doorHeight, sillHeight: 0 };
    expect(door.height).toBeCloseTo(2.03);
    const wall = buildWalls({ ...c, openings: [door] })[0]!;
    // Each face is one polygon with the door cut out: no triangle may cover the hole
    // (|x-2| < 0.45, y < 2.03), the lintel's underside sits at 2.03 and the face above is closed.
    const pos = wall.geometry.getAttribute('position');
    const tris: [number, number, number][][] = [];
    for (let i = 0; i < pos.count; i += 3) tris.push([0, 1, 2].map((k) => [pos.getX(i + k), pos.getY(i + k), pos.getZ(i + k)]));
    const centroid = (t: [number, number, number][]) => [0, 1, 2].map((k) => (t[0]![k]! + t[1]![k]! + t[2]![k]!) / 3);
    const inHole = tris.filter((t) => {
      const [x, y] = centroid(t);
      return Math.abs(x! - 2) < 0.44 && y! < 2.02;
    });
    expect(inHole).toHaveLength(0);
    const underside = tris.filter((t) => t.every((p) => Math.abs(p[1] - 2.03) < 1e-3) && t.every((p) => Math.abs(p[0] - 2) < 0.451));
    expect(underside.length).toBeGreaterThan(0);
    const covers = (x: number, y: number) =>
      tris.some((t) => {
        if (Math.max(...t.map((p) => p[2])) - Math.min(...t.map((p) => p[2])) > 1e-6) return false; // vertical face along x
        const [A, B, C] = t as unknown as [number[], number[], number[]];
        const s1 = (B[0]! - A[0]!) * (y - A[1]!) - (B[1]! - A[1]!) * (x - A[0]!);
        const s2 = (C[0]! - B[0]!) * (y - B[1]!) - (C[1]! - B[1]!) * (x - B[0]!);
        const s3 = (A[0]! - C[0]!) * (y - C[1]!) - (A[1]! - C[1]!) * (x - C[0]!);
        return (s1 >= 0 && s2 >= 0 && s3 >= 0) || (s1 <= 0 && s2 <= 0 && s3 <= 0);
      });
    expect(covers(2, 2.3)).toBe(true);
    expect(covers(2, 1)).toBe(false);
    expect(wall.children.some((o) => o.name.includes('hoja'))).toBe(true);
  });

  it('apartments cannot paint the exterior face of perimeter walls', () => {
    const c = room(4, 3);
    const e = c.walls.edges[0]!;
    const painted = { ...c, walls: { ...c.walls, edges: c.walls.edges.map((x) => (x.id === e.id ? { ...x, materialLeft: { color: '#ff0000' }, materialRight: { color: '#ff0000' } } : x)) } };
    const descr = (pt: PlanContent['propertyType']) => wallDescriptors({ ...painted, propertyType: pt }).find((w) => w.edge.id === e.id)!;
    const apt = descr('apartment');
    const extIdx = apt.exterior[0] ? 0 : 1;
    expect(apt.exterior[1 - extIdx]).toBe(false);
    expect(apt.paintable[extIdx]).toBe(false);
    expect(apt.colors[extIdx]).toBe(FACADE_COLOR);
    expect(apt.colors[1 - extIdx]).toBe('#ff0000');
    const house = descr('house');
    expect(house.colors[extIdx]).toBe('#ff0000');
  });

  it('builds lights with a fixture and a point light, and names objects for export', () => {
    const c: PlanContent = {
      ...room(4, 3),
      lights: [
        { id: 'l1', kind: 'ceiling', position: [2, 1.5, 2.45], color: '#fff1d6', intensity: 1, lumens: 800, on: true },
        { id: 'l2', kind: 'floor', position: [1, 1, 1.5], color: '#ffd8a0', intensity: 0.5, lumens: 800, on: false },
      ],
    };
    const sb = new SceneBuilder();
    sb.update(c);
    expect(sb.layers.light.children).toHaveLength(2);
    const pl = (id: string) => {
      let found: PointLight | undefined;
      sb.objectFor('light', id)!.traverse((o) => o instanceof PointLight && (found = o));
      return found!;
    };
    expect(pl('l1').intensity).toBeGreaterThan(0);
    expect(pl('l2').visible).toBe(false);
    expect(sb.objectFor('light', 'l1')!.name).toBe('Luz - techo');
    expect(sb.layers.floor.children[0]!.name).toMatch(/^Suelo - /);
    expect(sb.layers.wall.children[0]!.name).toMatch(/^Pared /);
  });

  it('uses the floor material resolver and rebuilds after invalidate()', () => {
    const c = room(4, 3);
    const rooms = c.rooms.map((r) => ({ ...r, floorMaterial: { id: 'parquet-oak' } }));
    const sb = new SceneBuilder();
    sb.update({ ...c, rooms });
    const before = sb.objectFor('floor', rooms[0]!.id);
    let calls = 0;
    setFloorMaterialResolver(() => {
      calls++;
      return new MeshStandardMaterial({ color: '#123456' });
    });
    try {
      sb.invalidate('floor');
      sb.update({ ...c, rooms });
      const after = sb.objectFor('floor', rooms[0]!.id) as Mesh;
      expect(after).not.toBe(before);
      expect(calls).toBe(1);
      expect((after.material as MeshStandardMaterial).color.getHexString()).toBe('123456');
    } finally {
      setFloorMaterialResolver(null);
    }
  });

  it('custom model resolver: shared resources survive disposal', () => {
    const shared = new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial());
    shared.userData.keepResources = true;
    let disposed = false;
    shared.geometry.addEventListener('dispose', () => (disposed = true));
    setFurnitureModelResolver((item) => (item.catalogId === 'custom:m1' ? shared.clone() : null));
    try {
      const c: PlanContent = {
        ...room(4, 3),
        customModels: [{ id: 'm1', name: 'Piano', url: 'data:x', size: { w: 1.5, d: 0.6, h: 1.2 } }],
        furniture: [{ id: 'f1', catalogId: 'custom:m1', position: [2, 1.5, 0], rotationY: 0, size: { w: 1.5, d: 0.6, h: 1.2 } }],
      };
      const sb = new SceneBuilder();
      sb.update(c);
      expect(sb.objectFor('furniture', 'f1')!.name).toBe('Mueble - Piano');
      sb.dispose();
      expect(disposed).toBe(false);
    } finally {
      setFurnitureModelResolver(null);
    }
  });

  it('scales furniture to the requested size', () => {
    const f = buildFurniture({ id: 'f1', catalogId: 'bed-double', position: [2, 1, 0], rotationY: 0, size: { w: 1.6, d: 2, h: 0.55 } });
    const size = new Box3().setFromObject(f).getSize(new Vector3());
    expect(size.x).toBeCloseTo(1.6, 3);
    expect(size.y).toBeCloseTo(0.55, 3);
    expect(size.z).toBeCloseTo(2, 3);
    expect(f.position.z).toBeCloseTo(-1);
  });

  it('updates incrementally: unchanged entities keep their objects', () => {
    const c = room(4, 3);
    const sb = new SceneBuilder();
    sb.update(c);
    const wall0 = sb.objectFor('wall', c.walls.edges[0]!.id);
    const floor = sb.objectFor('floor', c.rooms[0]!.id);
    sb.update({ ...c, rooms: c.rooms.map((r) => ({ ...r, floorMaterial: { color: '#123456' } })) });
    expect(sb.objectFor('wall', c.walls.edges[0]!.id)).toBe(wall0);
    expect(sb.objectFor('floor', c.rooms[0]!.id)).not.toBe(floor);
    const f = sb.objectFor('floor', c.rooms[0]!.id) as Mesh;
    expect((f.material as unknown as { color: { getHexString(): string } }).color.getHexString()).toBe('123456');
  });
});

describe('furniture parts drawn flush on each other', () => {
  it('pulls each later part forward in depth so details do not flicker', () => {
    const g = buildFurniture({ id: 'h', catalogId: 'hood', position: [0, 0, 1.5], rotationY: 0, size: { w: 0.6, d: 0.5, h: 0.8 } });
    const meshes: Mesh[] = [];
    g.traverse((o) => { if (o instanceof Mesh) meshes.push(o); });
    expect(meshes.length).toBeGreaterThan(3);
    const mats = meshes.map((m) => m.material as MeshStandardMaterial);
    expect(mats[0]!.polygonOffset).toBe(false);
    const units = mats.slice(1).map((m) => (m.polygonOffset ? m.polygonOffsetUnits : 0));
    expect(units.every((u) => u < 0)).toBe(true);
    // Strictly increasing pull: a detail wins over the part under it.
    for (let i = 1; i < units.length; i++) expect(units[i]!).toBeLessThan(units[i - 1]!);
    // No material is shared between two parts (each keeps its own offset).
    expect(new Set(mats).size).toBe(mats.length);
  });
});
