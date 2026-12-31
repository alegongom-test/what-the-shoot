import { CATALOG, detectRooms, emptyPlanContent, footprintToWalls, rectFootprint, SAMPLE_PLANS, type PlanContent } from '@wts/core';
import { Box3, Mesh, MeshStandardMaterial, Raycaster, Vector3, type Material } from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { buildFurniture, buildScene, setHighDetail } from '../src';

const meshes = (o: { traverse: (fn: (x: unknown) => void) => void }) => {
  const out: Mesh[] = [];
  o.traverse((x) => { if (x instanceof Mesh) out.push(x); });
  return out;
};

/** Nothing but leaves or water: there's no surface to give a finish to. */
const BARE = ['puddle', 'wet-ground', 'fern', 'tall-grass'];

describe('high-definition mode', () => {
  afterEach(() => setHighDetail(false));

  it.each(CATALOG.map((c) => [c.id, c] as const))('%s: same footprint, a finish and metric UVs on every textured part', (_id, c) => {
    const item = { id: 'f', catalogId: c.id, position: [0, 0, c.elevation ?? 0] as [number, number, number], rotationY: 0, size: c.size };
    const lo = new Box3().setFromObject(buildFurniture(item), true);
    setHighDetail(true);
    const g = buildFurniture(item);
    g.updateMatrixWorld(true);
    // The item itself, without its contact shadow (which spreads past it on purpose).
    const hi = new Box3();
    g.traverse((o) => {
      if (o instanceof Mesh && !o.userData.contactShadow) hi.expandByObject(o, true);
    });
    const standing = c.size.h >= 0.05 && (c.elevation ?? 0) < 0.02;
    expect(meshes(g).some((m) => m.userData.contactShadow), 'contact shadow').toBe(standing);
    // Same size: rounded edges trim a little, rounder curves (more segments) reach a little further.
    const a = lo.getSize(new Vector3());
    const b = hi.getSize(new Vector3());
    for (const k of ['x', 'y', 'z'] as const) {
      expect(b[k], k).toBeLessThanOrEqual(a[k] * 1.03 + 1e-3);
      expect(b[k], k).toBeGreaterThan(a[k] * 0.9);
    }
    for (const m of meshes(g)) {
      const mat = m.material as Material & { map?: unknown; bumpMap?: unknown };
      if (mat.userData.finish && (mat.map || mat.bumpMap)) expect(m.geometry.getAttribute('uv'), m.name).toBeTruthy();
    }
    expect(meshes(g).some((m) => (m.material as Material).userData.finish)).toBe(!BARE.includes(c.id));
  });

  it('builds the sample plans with plaster walls', () => {
    setHighDetail(true);
    const plan = SAMPLE_PLANS[0]!.build();
    const scene = buildScene(plan);
    const walls = meshes(scene).filter((m) => m.userData.kind === 'wall' && Array.isArray(m.material));
    expect(walls.length).toBeGreaterThan(0);
    expect((walls[0]!.material as Material[])[0]!.userData.finish).toBe('plaster');
    expect(walls[0]!.geometry.getAttribute('uv')).toBeTruthy();
  });
});

describe('door leaves', () => {
  it('are tagged so the walk can show doors as frames only', () => {
    const scene = buildScene(SAMPLE_PLANS[0]!.build());
    const all = meshes(scene);
    const leaves = all.filter((m) => m.userData.doorLeaf);
    expect(leaves.length).toBeGreaterThan(3);
    expect(leaves.every((m) => /hoja|manilla/.test(m.name))).toBe(true);
    // Frames stay.
    expect(all.some((m) => !m.userData.doorLeaf && m.name.startsWith('Puerta - marco'))).toBe(true);
  });
});

describe('room trim', () => {
  afterEach(() => setHighDetail(false));

  /** A 4×3 room, optionally with its walls' inner faces tiled and a skirting choice. */
  function box(skirting?: { id?: string; color?: string; height?: number }, tiled: false | 'both' | 'left' | 'right' = false): PlanContent {
    const c = emptyPlanContent();
    let walls = footprintToWalls(rectFootprint(4, 3), c.walls, { thickness: 0.15 });
    if (tiled) {
      // Tile both faces of the first wall: only the one looking into the room matters.
      const e = walls.edges[0]!;
      walls = { ...walls, edges: walls.edges.map((x) => (x.id === e.id ? { ...x, materialLeft: tiled !== 'right' ? { id: 'tile-white' } : undefined, materialRight: tiled !== 'left' ? { id: 'tile-white' } : undefined } : x)) };
    }
    const rooms = detectRooms(walls).map((r) => ({ ...r, skirting }));
    return { ...c, footprint: rectFootprint(4, 3), walls, rooms };
  }
  const boards = (p: PlanContent) => meshes(buildScene(p)).filter((m) => m.name === 'Rodapié');

  it('default: a white 8 cm board on every wall, in both modes', () => {
    const plain = boards(box());
    expect(plain).toHaveLength(4);
    const size = new Box3().setFromObject(plain[0]!).getSize(new Vector3());
    expect(size.y).toBeCloseTo(0.08, 5);
    expect((plain[0]!.material as MeshStandardMaterial).color.getHexString()).toBe('ece7de');
    setHighDetail(true);
    expect(boards(box())).toHaveLength(4);
  });

  it('none, outdoor rooms and tiled faces get no board', () => {
    expect(boards(box({ id: 'none' }))).toHaveLength(0);
    const terrace = box();
    terrace.rooms = terrace.rooms.map((r) => ({ ...r, kind: 'terrace' as const }));
    expect(boards(terrace)).toHaveLength(0);
    expect(boards(box(undefined, 'both'))).toHaveLength(3);
    // Only the face looking into the room counts (the room lies left of its CCW walls).
    expect(boards(box(undefined, 'left'))).toHaveLength(3);
    expect(boards(box(undefined, 'right'))).toHaveLength(4);
  });

  it('type, height and colour: moulded boards are two steps; ceramic matches the floor', () => {
    const tall = boards(box({ id: 'lacquer-moulded', height: 0.15 }));
    expect(tall).toHaveLength(8);
    const top = Math.max(...tall.map((m) => new Box3().setFromObject(m).max.y));
    expect(top).toBeCloseTo(0.15, 5);
    const oak = boards(box({ id: 'oak', color: '#123456' }));
    expect((oak[0]!.material as MeshStandardMaterial).color.getHexString()).toBe('123456');
    const tiles = box({ id: 'ceramic' });
    tiles.rooms = tiles.rooms.map((r) => ({ ...r, floorMaterial: { id: 'tile-grey' } }));
    expect((boards(tiles)[0]!.material as MeshStandardMaterial).color.getHexString()).toBe('9a9b9d');
    // Heights are kept within reason.
    const clamped = boards(box({ height: 2 }));
    expect(new Box3().setFromObject(clamped[0]!).getSize(new Vector3()).y).toBeCloseTo(0.3, 5);
  });

  it('corner shading only in HD, and it never takes clicks', () => {
    const plan = SAMPLE_PLANS[0]!.build();
    expect(meshes(buildScene(plan)).filter((m) => m.name === 'Sombra de rincón')).toHaveLength(0);
    setHighDetail(true);
    const all = meshes(buildScene(plan));
    const boards = all.filter((m) => m.name === 'Rodapié');
    expect(boards.length).toBeGreaterThan(plan.rooms.length * 2);
    // Shading never takes clicks.
    const shades = all.filter((m) => m.name === 'Sombra de rincón' || m.name === 'Sombra de techo');
    expect(shades.length).toBeGreaterThan(0);
    const hits: unknown[] = [];
    shades[0]!.raycast(new Raycaster(new Vector3(0, 5, 0), new Vector3(0, -1, 0)), hits as never);
    expect(hits).toEqual([]);
  });
});
