import { addArcWall, addWall, detectRooms, emptyPlanContent, GARDEN_KINDS, inferRoomKind, SAMPLE_PLANS, WALL_FINISHES, wallFinishById, type PlanContent, type WallGraph, type WallKind } from '@wts/core';
import { Box3, BufferGeometry, Mesh, MeshStandardMaterial, Vector3, type Material } from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { BARRIER_COLORS, buildWalls, setHighDetail, setWallFinishResolver, WALL_LEFT, WALL_RIGHT, wallDescriptors } from '../src';

/** A 4 × 3 room with one wall's outside face and inside face finished. */
const room = (propertyType: PlanContent['propertyType'] = 'house'): PlanContent => {
  let g: WallGraph = { nodes: [], edges: [] };
  const pts: [number, number][] = [[0, 0], [4, 0], [4, 3], [0, 3]];
  for (let i = 0; i < 4; i++) g = addWall(g, pts[i]!, pts[(i + 1) % 4]!, { thickness: 0.2 }).graph;
  return { ...emptyPlanContent(), propertyType, walls: g, rooms: detectRooms(g) };
};
/** Finish on the outside face of the wall along y = 0 (its outside is towards -y). */
const withFacade = (c: PlanContent, id: string, color?: string): PlanContent => {
  const d = wallDescriptors(c).find((w) => w.a[1] === 0 && w.b[1] === 0)!;
  const key = d.exterior[0] ? 'materialLeft' : 'materialRight';
  return {
    ...c,
    walls: { ...c.walls, edges: c.walls.edges.map((e) => (e.id === d.edge.id ? { ...e, [key]: { id, ...(color ? { color } : {}) } } : e)) },
  };
};
const mats = (m: Mesh) => m.material as Material[];

afterEach(() => {
  setWallFinishResolver(null);
  setHighDetail(false);
});

describe('wall finishes catalog', () => {
  it('has unique ids, valid colours and sizes, and finishes for both outside and inside', () => {
    expect(new Set(WALL_FINISHES.map((f) => f.id)).size).toBe(WALL_FINISHES.length);
    for (const f of WALL_FINISHES) {
      expect(f.color).toMatch(/^#[0-9a-f]{6}$/i);
      expect(f.joint).toMatch(/^#[0-9a-f]{6}$/i);
      expect(f.unit[0]).toBeGreaterThan(0);
      expect(f.unit[1]).toBeGreaterThan(0);
      expect(f.exterior || f.interior).toBe(true);
    }
    expect(WALL_FINISHES.filter((f) => f.exterior).length).toBeGreaterThanOrEqual(6);
    expect(wallFinishById('brick')?.name).toBe('Ladrillo visto');
    expect(wallFinishById('nope')).toBeUndefined();
  });
});

describe('finished wall faces', () => {
  it('a face with a finish gets that finish (and colour) on its own material group; the other stays paint', () => {
    const c = withFacade(room(), 'brick');
    const d = wallDescriptors(c).find((w) => w.edge.materialLeft?.id || w.edge.materialRight?.id)!;
    const i = d.edge.materialLeft ? 0 : 1;
    expect(d.finishes[i]).toBe('brick');
    expect(d.finishes[1 - i]).toBeUndefined();
    // Top, ends and reveals follow the outside finish.
    expect(d.finishes[2]).toBe('brick');
    expect(d.colors[i]).toBe(wallFinishById('brick')!.color);
    const mesh = buildWalls(c).find((m) => m.userData.id === d.edge.id)!;
    expect(mats(mesh)[i === 0 ? WALL_LEFT : WALL_RIGHT]!.userData.wallFinish).toBe('brick');
    expect(mats(mesh)[i === 0 ? WALL_RIGHT : WALL_LEFT]!.userData.wallFinish).toBeUndefined();
  });

  it('a tint replaces the finish colour', () => {
    const c = withFacade(room(), 'brick-painted', '#336699');
    const d = wallDescriptors(c).find((w) => w.finishes[0] || w.finishes[1])!;
    expect(d.colors).toContain('#336699');
  });

  it('apartments: the facade cannot be painted but can show what it is made of', () => {
    const plain = wallDescriptors(room('apartment')).find((w) => w.a[1] === 0 && w.b[1] === 0)!;
    const i = plain.exterior[0] ? 0 : 1;
    expect(plain.paintable[i]).toBe(false);
    const d = wallDescriptors(withFacade(room('apartment'), 'stone')).find((w) => w.a[1] === 0 && w.b[1] === 0)!;
    expect(d.paintable[i]).toBe(false);
    expect(d.finishes[i]).toBe('stone');
    expect(d.colors[i]).toBe(wallFinishById('stone')!.color);
  });

  it('uses the registered resolver with the face colour and the HD flag', () => {
    const calls: [string, string, boolean][] = [];
    setWallFinishResolver((id, color, { hd }) => {
      calls.push([id, color, hd]);
      return new MeshStandardMaterial({ color });
    });
    setHighDetail(true);
    buildWalls(withFacade(room(), 'wood-h'));
    expect(calls).toContainEqual(['wood-h', wallFinishById('wood-h')!.color, true]);
  });

  it('faces carry UVs in metres: u runs along the wall (the arc when curved), v up', () => {
    let g: WallGraph = { nodes: [], edges: [] };
    g = addArcWall(g, [0, 0], [4, 0], 1, { thickness: 0.2 }).graph;
    const c: PlanContent = { ...emptyPlanContent(), propertyType: 'house', walls: g, rooms: [] };
    const d = wallDescriptors(c)[0]!;
    const mesh = buildWalls(c)[0]!;
    const geo = mesh.geometry as BufferGeometry;
    const uv = geo.getAttribute('uv');
    expect(uv.count).toBe(geo.getAttribute('position').count);
    const group = geo.groups.find((x) => x.materialIndex === WALL_RIGHT)!;
    let uMin = Infinity;
    let uMax = -Infinity;
    let vMax = -Infinity;
    for (let k = group.start; k < group.start + group.count; k++) {
      uMin = Math.min(uMin, uv.getX(k));
      uMax = Math.max(uMax, uv.getX(k));
      vMax = Math.max(vMax, uv.getY(k));
    }
    // The arc is longer than its 4 m chord; the face spans its whole length.
    expect(uMax - uMin).toBeGreaterThan(4.2);
    expect(uMax - uMin).toBeCloseTo(d.length, 0);
    expect(vMax).toBeCloseTo(d.height, 5);
  });
});

describe('garden barriers', () => {
  const kinds: WallKind[] = ['brick-wall', 'stone-wall', 'picket', 'mesh', 'reed'];
  const garden = (kind: WallKind, sagitta = 0, gate = false): PlanContent => {
    let g: WallGraph = { nodes: [], edges: [] };
    g = sagitta ? addArcWall(g, [0, 0], [6, 0], sagitta, { thickness: 0.2, kind }).graph : addWall(g, [0, 0], [6, 0], { thickness: 0.2, kind }).graph;
    const e = g.edges[0]!;
    return {
      ...emptyPlanContent(),
      propertyType: 'house',
      walls: g,
      openings: gate ? [{ id: 'gate', edgeId: e.id, kind: 'door', offset: 3, width: 1, height: 2.1, sillHeight: 0 }] : [],
    };
  };
  const box = (m: Mesh) => {
    m.updateMatrixWorld(true);
    return new Box3().setFromObject(m);
  };

  it('every new kind is a barrier with a colour and counts as a garden kind', () => {
    for (const k of kinds) {
      expect(k in BARRIER_COLORS).toBe(true);
      expect(GARDEN_KINDS).toContain(k);
    }
  });

  it('builds each kind straight and curved, with finite geometry and a gap for a gate', () => {
    for (const kind of kinds) {
      for (const sag of [0, 1.5]) {
        const c = garden(kind, sag, true);
        const [m] = buildWalls(c);
        expect(m!.userData.barrier).toBe(kind);
        const b = box(m!);
        expect(Number.isFinite(b.max.y)).toBe(true);
        expect(b.max.y).toBeLessThan(2);
        // Nothing visible stands in the gate (around the middle of the wall, at mid height).
        const d = wallDescriptors(c)[0]!;
        const mid = d.mid;
        const probe = new Box3(new Vector3(mid[0] - 0.3, 0.3, -mid[1] - 0.3), new Vector3(mid[0] + 0.3, 0.6, -mid[1] + 0.3));
        let blocked = false;
        m!.traverse((o) => {
          if (!(o instanceof Mesh) || o === m || o.userData.pick) return;
          const pos = o.geometry.getAttribute('position');
          if (!pos) return;
          o.updateMatrixWorld(true);
          const v = new Vector3();
          for (let i = 0; i < pos.count; i++) if (probe.containsPoint(v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld))) blocked = true;
        });
        expect(blocked, `${kind} sag ${sag}`).toBe(false);
      }
    }
  });

  it('garden walls are textured with their finish (or the one chosen for them); fences are not', () => {
    const finishOf = (c: PlanContent) => {
      const found: string[] = [];
      buildWalls(c)[0]!.traverse((o) => {
        if (o instanceof Mesh && (o.material as Material).userData?.wallFinish) found.push((o.material as Material).userData.wallFinish);
      });
      return found;
    };
    expect(finishOf(garden('brick-wall'))).toContain('brick');
    expect(finishOf(garden('stone-wall'))).toContain('stone');
    expect(finishOf(garden('picket'))).toEqual([]);
    const c = garden('brick-wall');
    c.walls.edges[0] = { ...c.walls.edges[0]!, materialLeft: { id: 'render' } };
    expect(finishOf(c)).toContain('render');
  });

  it('a yard closed by garden walls is a patio', () => {
    let g: WallGraph = { nodes: [], edges: [] };
    g = addWall(g, [0, 0], [4, 0], { thickness: 0.2 }).graph;
    g = addWall(g, [4, 0], [4, 4], { thickness: 0.24, kind: 'brick-wall' }).graph;
    g = addWall(g, [4, 4], [0, 4], { thickness: 0.06, kind: 'picket' }).graph;
    g = addWall(g, [0, 4], [0, 0], { thickness: 0.05, kind: 'reed' }).graph;
    const [r] = detectRooms(g);
    expect(inferRoomKind(g, r!.polygon)).toBe('patio');
  });

  it('sample plans show façade and bathroom finishes and the new garden barriers', () => {
    const house = SAMPLE_PLANS.find((p) => p.id === 'house')!.build();
    const kinds = new Set(house.walls.edges.map((e) => e.kind));
    for (const k of ['picket', 'brick-wall', 'reed']) expect(kinds.has(k as WallKind)).toBe(true);
    const ds = wallDescriptors(house);
    expect(ds.some((d) => d.finishes.includes('render'))).toBe(true);
    expect(ds.some((d) => d.finishes.includes('tile-metro'))).toBe(true);
    const curved = wallDescriptors(SAMPLE_PLANS.find((p) => p.id === 'curved-garden')!.build());
    // Every outside face of the curved-garden house is brick.
    const outside = curved.filter((d) => !d.edge.kind).flatMap((d) => [0, 1].filter((i) => d.exterior[i]).map((i) => d.finishes[i]));
    expect(outside.length).toBeGreaterThan(3);
    expect(outside.every((f) => f === 'brick')).toBe(true);
  });
});
