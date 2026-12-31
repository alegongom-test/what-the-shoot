import { isLowWall, isOutdoor, openAbove, projectOnSegment, ROOM_KINDS, segmentIndex, signedArea, subtractShape, type MultiPolygon, type PlanContent, type Ring, type Room, type Vec2 } from '@wts/core';
import { BufferGeometry, DoubleSide, Float32BufferAttribute, Mesh, MeshStandardMaterial, Path, Shape, ShapeGeometry, Vector2, type Material } from 'three';
import { finishMaterial, finishTile, isHighDetail, metricUVs } from './finish';
import { buildCeilingShade } from './trim';

export const FLOOR_COLOR = '#cdbfa9';
export const SLAB_COLOR = '#c9c6c0';
export const CEILING_COLOR = '#fafafa';
/** The ceiling plane sits this far below the ceiling height (see buildCeilingMesh). */
export const CEILING_DROP = 0.005;

/**
 * Floor finishes (Room.floorMaterial.id → FLOOR_TYPES) need textures, which need a DOM canvas.
 * The web app registers a resolver; without one (Node, tests) floors use a flat colour.
 * The resolver must return a NEW material each call (meshes dispose their materials);
 * textures may be shared. Floor UVs are plan coordinates in metres.
 */
export type FloorMaterialResolver = (room: Room) => Material | null;
let floorResolver: FloorMaterialResolver | null = null;
export function setFloorMaterialResolver(fn: FloorMaterialResolver | null) {
  floorResolver = fn;
}

function shapeFrom(outer: Ring, holes: Ring[] = []): Shape {
  const s = new Shape(outer.map((p) => new Vector2(p[0], p[1])));
  for (const h of holes) s.holes.push(new Path(h.map((p) => new Vector2(p[0], p[1]))));
  return s;
}

/** Shape in plan XY, rotated so plan (x, y) → three (x, 0, -y) with normal +Y. */
function flatGeometry(outer: Ring, holes: Ring[] = []) {
  const g = new ShapeGeometry(shapeFrom(outer, holes));
  g.rotateX(-Math.PI / 2);
  return g;
}

function cutShape(outer: Ring, holes: Ring[], cuts: Ring[]): MultiPolygon {
  let mp: MultiPolygon = [[outer, ...holes]];
  for (const c of cuts) mp = subtractShape(mp, c);
  return mp;
}

/** Like flatGeometry, with openings (stairwells) cut out of the polygon. */
function cutGeometry(outer: Ring, holes: Ring[], cuts: Ring[]) {
  if (!cuts.length) return flatGeometry(outer, holes);
  const mp = cutShape(outer, holes, cuts);
  const g = new ShapeGeometry(mp.map((poly) => shapeFrom(poly[0]!, poly.slice(1))));
  g.rotateX(-Math.PI / 2);
  return g;
}

/** Outdoor rooms without a chosen finish get their kind's default (outdoor tiles, grass). */
export function effectiveFloor(room: Room): Room {
  if (room.floorMaterial || !isOutdoor(room)) return room;
  const id = ROOM_KINDS.find((k) => k.id === room.kind)?.floor;
  return id ? { ...room, floorMaterial: { id } } : room;
}

/** A floor in a plain colour; in HD a smooth stone-like finish (UVs are plan metres). */
function plainFloor(color: string): Material {
  return isHighDetail() ? finishMaterial('stone', color) : new MeshStandardMaterial({ color, roughness: 0.85 });
}

/** What the floor of a room is made of. */
export const floorMaterialOf = (room: Room): Material => floorResolver?.(room) ?? plainFloor(room.floorMaterial?.color ?? FLOOR_COLOR);

/** `cuts`: stairwells of staircases coming up from the floor below. */
export function buildFloorMesh(input: Room, cuts: Ring[] = []): Mesh {
  const room = effectiveFloor(input);
  const m = new Mesh(
    cutGeometry(room.polygon, [], cuts),
    floorMaterialOf(room),
  );
  m.name = `Suelo - ${room.name}`;
  m.receiveShadow = true;
  m.userData = { kind: 'floor', id: room.id, roomId: room.id };
  return m;
}

/**
 * The rest of the slab under a room of an upper floor: its underside and its edges. Where the floor
 * below has a ceiling it stays hidden just above it; anywhere else (a walkway over a yard, the void
 * of a gallery, over a room with a lower ceiling) one would see through the floor from below.
 * `framed`: cuts whose edges are drawn by somebody else (stairwells).
 */
export function buildSlabMesh(room: Room, cuts: Ring[], framed: Ring[], thickness: number): Mesh {
  const mp = cutShape(room.polygon, [], cuts);
  const under = new ShapeGeometry(mp.map((poly) => shapeFrom(poly[0]!, poly.slice(1)))).toNonIndexed();
  under.rotateX(-Math.PI / 2);
  under.translate(0, -thickness, 0);
  const at = under.getAttribute('position');
  const pos: number[] = [];
  // Facing down.
  for (let i = 0; i < at.count; i += 3) for (const k of [0, 2, 1]) pos.push(at.getX(i + k), at.getY(i + k), at.getZ(i + k));
  under.dispose();
  const onRing = (p: Vec2, ring: Ring) => ring.some((a, i) => projectOnSegment(p, a, ring[(i + 1) % ring.length]!).d < 1e-3);
  for (const poly of mp)
    poly.forEach((ring, hole) => {
      // Edges look out of the slab, whichever way the ring runs.
      const turn = (signedArea(ring) > 0) === (hole === 0) ? 1 : -1;
      ring.forEach((p, i) => {
        const q = ring[(i + 1) % ring.length]!;
        const mid: Vec2 = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
        if (Math.hypot(p[0] - q[0], p[1] - q[1]) < 1e-6 || framed.some((r) => onRing(mid, r))) return;
        const [a, b] = turn > 0 ? [p, q] : [q, p];
        const v = (s: Vec2, y: number) => [s[0], y, -s[1]];
        pos.push(...v(a, -thickness), ...v(b, -thickness), ...v(b, 0), ...v(a, -thickness), ...v(b, 0), ...v(a, 0));
      });
    });
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  g.computeVertexNormals();
  if (isHighDetail()) metricUVs(g, finishTile('plaster'));
  // Under a terrace painted in some colour, the same one.
  const color = (room.kind === 'terrace' && room.floorMaterial?.color) || SLAB_COLOR;
  const m = new Mesh(g, isHighDetail() ? finishMaterial('plaster', color) : new MeshStandardMaterial({ color, roughness: 0.95 }));
  m.name = `Forjado - ${room.name}`;
  m.castShadow = true;
  m.receiveShadow = true;
  m.userData = { kind: 'floor', roomId: room.id };
  return m;
}

export function ceilingHeight(content: PlanContent, room: Room) {
  return room.ceilingHeight ?? content.settings.wallHeight;
}

export function hasCeiling(content: PlanContent, room: Room) {
  return content.settings.ceiling && !openAbove(content, room);
}

const key = (p: Vec2) => `${p[0].toFixed(5)},${p[1].toFixed(5)}`;

/**
 * Room polygon shrunk to the inner faces of its walls. Room polygons follow wall centre lines,
 * so a ceiling built on them would overlap the top of the walls at the same height (coplanar
 * faces → z-fighting flicker). Each edge is offset inwards by half the thickness of the wall
 * that lies on it; corners are the intersections of consecutive offset lines.
 * `over`: for what goes over the low walls (ceilings), which reaches the middle of them.
 */
export function innerRing(content: PlanContent, ring: Ring, over = false): Ring {
  // Room outlines are made of the straight pieces of the walls (several along a curved wall).
  const walls = segmentIndex(content.walls);
  const half = (p: Vec2, q: Vec2) => {
    const e = walls.get(`${key(p)}|${key(q)}`);
    return e && !(over && isLowWall(e.kind)) ? e.thickness / 2 : undefined;
  };
  const n = ring.length;
  if (n < 3) return ring;
  // Offset line i: point + direction, shifted to the left (interior of a CCW ring).
  const lines = ring.map((p, i) => {
    const q = ring[(i + 1) % n]!;
    const dx = q[0] - p[0];
    const dy = q[1] - p[1];
    const l = Math.hypot(dx, dy) || 1;
    const d = half(p, q) ?? 0;
    const nx = -dy / l;
    const ny = dx / l;
    return { p: [p[0] + nx * d, p[1] + ny * d] as Vec2, dir: [dx / l, dy / l] as Vec2 };
  });
  const out: Ring = [];
  for (let i = 0; i < n; i++) {
    const L0 = lines[(i - 1 + n) % n]!;
    const L1 = lines[i]!;
    const den = L0.dir[0] * L1.dir[1] - L0.dir[1] * L1.dir[0];
    if (Math.abs(den) < 1e-9) {
      out.push(L1.p); // collinear edges: the offset point is the corner
      continue;
    }
    const t = ((L1.p[0] - L0.p[0]) * L1.dir[1] - (L1.p[1] - L0.p[1]) * L1.dir[0]) / den;
    out.push([L0.p[0] + L0.dir[0] * t, L0.p[1] + L0.dir[1] * t]);
  }
  // Degenerate result (tiny room, very thick walls): fall back to the centre-line polygon.
  const a0 = signedArea(ring);
  const a1 = signedArea(out);
  return a1 > 0 && a1 <= a0 + 1e-9 ? out : ring;
}

/** `cuts`: stairwells of this floor's staircases going up. */
export function buildCeilingMesh(content: PlanContent, room: Room, cuts: Ring[] = []): Mesh {
  const g = cutGeometry(innerRing(content, room.polygon, true), [], cuts);
  // A few millimetres under the wall tops: on multi-storey plans the walls of the floor above
  // start exactly at the ceiling height, and their edges would show through it as dashed lines.
  g.translate(0, ceilingHeight(content, room) - CEILING_DROP, 0);
  const color = room.ceilingMaterial?.color ?? CEILING_COLOR;
  if (isHighDetail()) metricUVs(g, finishTile('plaster'));
  const m = new Mesh(
    g,
    isHighDetail() ? finishMaterial('plaster', color, { side: DoubleSide }) : new MeshStandardMaterial({ color, roughness: 0.95, side: DoubleSide }),
  );
  m.userData = { kind: 'ceiling', id: room.id, roomId: room.id };
  if (isHighDetail()) m.add(buildCeilingShade(content, room, ceilingHeight(content, room) - CEILING_DROP));
  // Ceilings block interior lights (point-light shadows) so light doesn't spill over walls.
  m.castShadow = true;
  m.receiveShadow = true;
  m.name = `Techo - ${room.name}`;
  return m;
}

/** Floors for every room; when there are no rooms yet, one floor for the whole footprint. */
export function buildFloors(content: PlanContent, cuts: Ring[] = []): Mesh[] {
  if (content.rooms.length) return content.rooms.map((r) => buildFloorMesh(r, cuts));
  return content.footprint.map((poly, i) => {
    const m = new Mesh(
      cutGeometry(poly[0]!, poly.slice(1), cuts),
      plainFloor(FLOOR_COLOR),
    );
    m.receiveShadow = true;
    m.name = 'Suelo - plano base';
    m.userData = { kind: 'floor', id: `footprint-${i}` };
    return m;
  });
}

export function buildCeilings(content: PlanContent): Mesh[] {
  return content.rooms.filter((r) => hasCeiling(content, r)).map((r) => buildCeilingMesh(content, r));
}
