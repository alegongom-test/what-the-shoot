import { isOutdoor, resolveSkirting, signedArea, wallFinishById, wallPieces, type PlanContent, type Ring, type Room, type Vec2 } from '@wts/core';
import {
  BoxGeometry,
  BufferGeometry,
  DataTexture,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  LinearFilter,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  RGBAFormat,
  type Object3D,
} from 'three';
import { finishMaterial, finishTile, isHighDetail, metricUVs } from './finish';
import { innerRing } from './floors';

/**
 * Room details built from the room's inner ring (the inner faces of its walls):
 * - skirting boards (Room.skirting), interrupted at doors (and anything else reaching the floor)
 *   and left off tiled wall faces; textured in HD, plain colour otherwise;
 * - HD only: soft darkening of the floor and the ceiling along the walls, the light a real room
 *   loses in its corners (a cheap stand-in for ambient occlusion: no extra render pass).
 * Shading strips never take clicks (they would hide the floor/ceiling from picking).
 */

/** Height of the stepped top of a moulded board, and how much thinner that step is. */
const MOULD = { height: 0.02, thin: 0.4 };
/** Wall finish patterns that take no skirting (the tiles run down to the floor). */
const TILED = new Set(['tiles', 'metro']);
/** Width of the darkened band and its strength at the wall. */
const FLOOR_SHADE = { width: 0.35, opacity: 0.3 };
const CEILING_SHADE = { width: 0.3, opacity: 0.22 };
/** Openings whose sill is below this cut the skirting (doors, French windows). */
const FLOOR_OPENING = 0.15;

let fade: DataTexture | null = null;
/** Alpha ramp along v: opaque at v = 0 (the wall), clear at v = 1, eased like real occlusion. */
function fadeTexture(): DataTexture {
  if (fade) return fade;
  const n = 64;
  const data = new Uint8Array(n * 4 * 2);
  for (let y = 0; y < n; y++) {
    const a = Math.round(Math.pow(1 - y / (n - 1), 2.2) * 255);
    for (let x = 0; x < 2; x++) data.set([a, a, a, 255], (y * 2 + x) * 4);
  }
  fade = new DataTexture(data, 2, n, RGBAFormat);
  fade.magFilter = fade.minFilter = LinearFilter;
  fade.needsUpdate = true;
  return fade;
}

function shadeMaterial(opacity: number) {
  return new MeshBasicMaterial({
    color: 0x000000,
    transparent: true,
    opacity,
    alphaMap: fadeTexture(),
    depthWrite: false,
    side: DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4,
  });
}

/** Horizontal strip along a→b at height y, `width` towards `inward`, v = 0 on the a→b side. */
function strip(a: Vec2, b: Vec2, inward: Vec2, width: number, y: number): BufferGeometry {
  const c: Vec2 = [b[0] + inward[0] * width, b[1] + inward[1] * width];
  const d: Vec2 = [a[0] + inward[0] * width, a[1] + inward[1] * width];
  const g = new BufferGeometry();
  // Plan (x, y) → three (x, h, -y).
  g.setAttribute('position', new Float32BufferAttribute([a, b, c, d].flatMap((p) => [p[0], y, -p[1]]), 3));
  g.setAttribute('uv', new Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.computeVertexNormals();
  return g;
}

const noPick = (o: Object3D) => {
  o.raycast = () => {};
  return o;
};

interface Edge {
  a: Vec2;
  b: Vec2;
  /** Unit direction a→b and unit normal into the room. */
  u: Vec2;
  n: Vec2;
  len: number;
}

function edgesOf(ring: Ring): Edge[] {
  const ccw = signedArea(ring) > 0;
  const out: Edge[] = [];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 1e-3) continue;
    const u: Vec2 = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
    const n: Vec2 = ccw ? [-u[1], u[0]] : [u[1], -u[0]];
    out.push({ a, b, u, n, len });
  }
  return out;
}

/** Plan intervals of openings that reach the floor, as segments in plan coordinates. */
function floorGaps(content: PlanContent): { p: Vec2; q: Vec2; half: number }[] {
  const pos = new Map(content.walls.nodes.map((n) => [n.id, n.p]));
  const edges = new Map(content.walls.edges.map((e) => [e.id, e]));
  const out: { p: Vec2; q: Vec2; half: number }[] = [];
  for (const o of content.openings) {
    if (o.sillHeight > FLOOR_OPENING) continue;
    const e = edges.get(o.edgeId);
    const a = e && pos.get(e.a);
    const b = e && pos.get(e.b);
    if (!e || !a || !b) continue;
    // One gap per straight piece of the opening (several along a curved wall).
    for (const [p, q] of wallPieces(a, b, e.sagitta, o.offset - o.width / 2, o.offset + o.width / 2)) out.push({ p, q, half: e.thickness / 2 });
  }
  return out;
}

type Gap = { p: Vec2; q: Vec2; half: number };
type TiledFace = Gap & { left: boolean };

/** Straight pieces of tiled wall faces, each with the side of its a→b direction it faces. */
function tiledFaces(content: PlanContent): TiledFace[] {
  const pos = new Map(content.walls.nodes.map((n) => [n.id, n.p]));
  const out: TiledFace[] = [];
  for (const e of content.walls.edges) {
    const a = pos.get(e.a);
    const b = pos.get(e.b);
    if (!a || !b) continue;
    const sides: [boolean, string | undefined][] = [
      [true, e.materialLeft?.id],
      [false, e.materialRight?.id],
    ];
    for (const [left, id] of sides) {
      const f = wallFinishById(id);
      if (!f || !TILED.has(f.pattern)) continue;
      for (const [p, q] of wallPieces(a, b, e.sagitta)) out.push({ p, q, half: e.thickness / 2, left });
    }
  }
  return out;
}

/** Tiled faces that look into the room along this inner edge (their outward normal is its inward one). */
function facingTiles(edge: Edge, tiled: TiledFace[]): Gap[] {
  return tiled.filter((t) => {
    const dx = t.q[0] - t.p[0];
    const dy = t.q[1] - t.p[1];
    const l = Math.hypot(dx, dy);
    if (l < 1e-6) return false;
    const side = (-dy * edge.n[0] + dx * edge.n[1]) / l; // piece's left normal · edge normal
    return Math.abs(side) > 0.9 && side > 0 === t.left;
  });
}

/** Parts of [0, len] along an inner edge not covered by any of `gaps` lying just behind it. */
function solidSpans(edge: Edge, gaps: Gap[]): [number, number][] {
  const cut: [number, number][] = [];
  for (const g of gaps) {
    const rel = (p: Vec2) => [(p[0] - edge.a[0]) * edge.u[0] + (p[1] - edge.a[1]) * edge.u[1], (p[0] - edge.a[0]) * edge.n[0] + (p[1] - edge.a[1]) * edge.n[1]];
    const [t0, d0] = rel(g.p);
    const [t1, d1] = rel(g.q);
    // The opening's wall lies just behind this face: centre line at -half from the inner face.
    const near = (d: number) => Math.abs(d + g.half) < g.half + 0.05;
    if (!near(d0!) || !near(d1!)) continue;
    const lo = Math.max(0, Math.min(t0!, t1!));
    const hi = Math.min(edge.len, Math.max(t0!, t1!));
    if (hi > lo) cut.push([lo, hi]);
  }
  cut.sort((x, y) => x[0] - y[0]);
  const spans: [number, number][] = [];
  let at = 0;
  for (const [lo, hi] of cut) {
    if (lo > at) spans.push([at, lo]);
    at = Math.max(at, hi);
  }
  if (at < edge.len) spans.push([at, edge.len]);
  return spans.filter(([s, e]) => e - s > 0.02);
}

/** Plain (non-HD) look of each skirting finish. */
const PLAIN: Record<string, { roughness: number; metalness?: number }> = {
  lacquer: { roughness: 0.5 },
  wood: { roughness: 0.6 },
  ceramic: { roughness: 0.2 },
  stone: { roughness: 0.35 },
  metal: { roughness: 0.35, metalness: 0.8 },
};

/**
 * One board `len` long centred on (cx, cy) of the wall face, along `u`, standing out towards `n`
 * (a moulded board: a full-thickness base and a thinner top step). `along`: distance round the
 * room, so neighbouring boards don't repeat the same piece of texture.
 */
function addBoard(
  g: Group,
  mat: MeshStandardMaterial,
  tile: [number, number] | null,
  len: number,
  cx: number,
  cy: number,
  u: Vec2,
  n: Vec2,
  h: number,
  thick: number,
  moulded: boolean,
  along: number,
) {
  const parts: [number, number, number][] =
    moulded && h > MOULD.height * 2
      ? [
          [h - MOULD.height, thick, 0],
          [MOULD.height, thick * (1 - MOULD.thin), h - MOULD.height],
        ]
      : [[h, thick, 0]];
  for (const [ph, pt, y0] of parts) {
    const geo = new BoxGeometry(len, ph, pt);
    if (tile) metricUVs(geo, tile, [1, 1, 1], 0, [along, y0, 0]);
    const board = new Mesh(geo, mat.clone());
    board.position.set(cx + n[0] * (pt / 2), y0 + ph / 2, -(cy + n[1] * (pt / 2)));
    board.rotation.y = Math.atan2(u[1], u[0]);
    board.castShadow = false;
    board.receiveShadow = true;
    board.name = 'Rodapié';
    g.add(board);
  }
}

/** Skirting boards and (HD) floor shading of one room (null outdoors, or when there's nothing). */
export function buildRoomTrim(content: PlanContent, room: Room): Group | null {
  if (isOutdoor(room)) return null;
  const hd = isHighDetail();
  const spec = resolveSkirting(room);
  if (!spec && !hd) return null;
  const ring = innerRing(content, room.polygon);
  if (ring.length < 3) return null;
  const g = new Group();
  g.name = `Rodapié - ${room.name}`;
  const gaps = floorGaps(content);
  const tiled = spec ? tiledFaces(content) : [];
  const skirt = !spec ? null : hd ? finishMaterial(spec.type.finish, spec.color) : new MeshStandardMaterial({ color: spec.color, ...PLAIN[spec.type.finish] });
  const tile = spec && hd ? finishTile(spec.type.finish) : null;
  const thick = spec?.thick ?? 0;
  const shade = hd ? shadeMaterial(FLOOR_SHADE.opacity) : null;
  let along = 0;
  for (const e of edgesOf(ring)) {
    if (skirt && spec) {
      for (const [s0, s1] of solidSpans(e, [...gaps, ...facingTiles(e, tiled)])) {
        // Spans that start/end at a room corner run into the wall, so corners close.
        const lo = s0 < 1e-6 ? -thick : s0;
        const hi = s1 > e.len - 1e-6 ? e.len + thick : s1;
        const mid = (lo + hi) / 2;
        addBoard(g, skirt, tile, hi - lo, e.a[0] + e.u[0] * mid, e.a[1] + e.u[1] * mid, e.u, e.n, spec.height, thick, !!spec.type.moulded, along + lo);
      }
    }
    if (shade) {
      // The shading runs along the floor in front of the walls (and of the boards).
      for (const [s0, s1] of solidSpans(e, gaps)) {
        const a: Vec2 = [e.a[0] + e.u[0] * s0 + e.n[0] * thick, e.a[1] + e.u[1] * s0 + e.n[1] * thick];
        const b: Vec2 = [e.a[0] + e.u[0] * s1 + e.n[0] * thick, e.a[1] + e.u[1] * s1 + e.n[1] * thick];
        const m = new Mesh(strip(a, b, e.n, FLOOR_SHADE.width, 0.003), shade.clone());
        m.name = 'Sombra de rincón';
        m.renderOrder = 1;
        g.add(noPick(m));
      }
    }
    along += e.len;
  }
  skirt?.dispose();
  shade?.dispose();
  g.userData = { kind: 'floor', id: room.id, roomId: room.id, trim: true };
  g.traverse((o) => {
    if (o !== g) o.userData = { kind: 'floor', id: room.id, roomId: room.id, trim: true };
  });
  return g;
}

/** Darkening of the ceiling along the walls (added to the ceiling mesh: it hides with it). */
export function buildCeilingShade(content: PlanContent, room: Room, height: number): Group {
  const g = new Group();
  const shade = shadeMaterial(CEILING_SHADE.opacity);
  for (const e of edgesOf(innerRing(content, room.polygon))) {
    const m = new Mesh(strip(e.a, e.b, e.n, CEILING_SHADE.width, height - 0.003), shade.clone());
    m.name = 'Sombra de techo';
    m.renderOrder = 1;
    g.add(noPick(m));
  }
  shade.dispose();
  g.name = 'Sombras de techo';
  return g;
}
