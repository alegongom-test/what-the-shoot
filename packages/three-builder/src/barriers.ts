import { glassPanels, isGlassWall, isPassable, normalize, sub, wallPoint, type Vec2, type WallKind } from '@wts/core';
import {
  BoxGeometry,
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Vector3,
  type Material,
} from 'three';
import type { WallDescriptor } from './walls';
import { reedTexture, wallFinishMaterial, wireMeshTexture } from './wallFinish';

/**
 * Low barriers for terraces, balconies and patios: metal railings, glass balustrades, wooden
 * fences, hedges, garden walls of brick or dry stone, picket fences, wire mesh and reed screens.
 * Parapets are built like walls. Door openings leave a gap (a gate); windows don't apply.
 */
export const BARRIER_COLORS: Record<Exclude<WallKind, 'wall' | 'parapet'>, string> = {
  railing: '#2f3236',
  glass: '#b8bcc2',
  fence: '#9b7653',
  hedge: '#3f6b2e',
  'brick-wall': '#a4553a',
  'stone-wall': '#9c9184',
  picket: '#f2efe8',
  mesh: '#3f6a45',
  reed: '#dcc58e',
  'glass-wall': '#c3cbd1',
  'armor-glass': '#4b545c',
};

/** Finish (WALL_FINISHES) of the body of garden walls, unless the wall sets its own. */
const BODY_FINISH: Partial<Record<keyof typeof BARRIER_COLORS, string>> = { 'brick-wall': 'brick', 'stone-wall': 'stone' };
const COPING_COLOR = '#d6d0c4';

export const isBarrier = (k: WallKind | undefined): k is keyof typeof BARRIER_COLORS => !!k && k in BARRIER_COLORS;

/** Side of the pieces long rails and panes are cut into when the barriers may break bit by bit. */
let cut = 0;
export function setBreakable(side: number) {
  cut = side;
}
/** The boxes, none of them longer than a piece of its stretch of barrier. */
const pieced = (boxes: LBox[]): LBox[] =>
  !cut ? boxes : boxes.flatMap(([x0, x1, ...rest]) => {
    const n = Math.max(1, Math.round((x1 - x0) / cut));
    return Array.from({ length: n }, (_, i): LBox => [x0 + ((x1 - x0) * i) / n, x0 + ((x1 - x0) * (i + 1)) / n, ...rest]);
  });

/** Axis-aligned box in the wall's local frame: x along the wall, y up, z across. */
export type LBox = [x0: number, x1: number, y0: number, y1: number, z0: number, z1: number];

/**
 * One geometry for many boxes (balusters, boards…), so a long railing is a single draw call.
 * `bend`: maps local (x, y, z) to world coordinates for curved barriers; boxes are then cut into
 * short pieces along x so they follow the curve.
 */
export function mergeBoxes(boxes: LBox[], bend?: (x: number, y: number, z: number) => [number, number, number]): BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const uvs: number[] = [];
  // Pieces, with whether their start / end face is internal (shared with the next piece).
  const pieces: { box: LBox; open0: boolean; open1: boolean }[] = bend
    ? boxes.flatMap(([x0, x1, ...rest]) => {
        const n = Math.max(1, Math.ceil((x1 - x0) / 0.2));
        return Array.from({ length: n }, (_, i) => ({
          box: [x0 + ((x1 - x0) * i) / n, x0 + ((x1 - x0) * (i + 1)) / n, ...rest] as LBox,
          open0: i > 0,
          open1: i < n - 1,
        }));
      })
    : boxes.map((box) => ({ box, open0: false, open1: false }));
  for (const { box, open0, open1 } of pieces) {
    const [x0, x1, y0, y1, z0, z1] = box;
    const g = new BoxGeometry(Math.max(1e-3, x1 - x0), Math.max(1e-3, y1 - y0), Math.max(1e-3, z1 - z0)).toNonIndexed();
    g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    let arr = g.getAttribute('position').array as Float32Array;
    let nrm = g.getAttribute('normal').array as Float32Array;
    // Faces in BoxGeometry order: +x, -x, +y, -y, +z, -z (6 vertices each). Internal end faces of
    // a bent piece are dropped: through glass they would show as lines.
    if (open0 || open1) {
      const keep = (f: number) => !((f === 0 && open1) || (f === 1 && open0));
      const pick = (src: Float32Array) => Float32Array.from([0, 1, 2, 3, 4, 5].filter(keep).flatMap((f) => [...src.slice(f * 18, f * 18 + 18)]));
      arr = pick(arr);
      nrm = pick(nrm);
    }
    // Texture coordinates in metres from the local position, before bending: u along the
    // barrier on its long faces (so courses follow a curve), across it on the ends.
    for (let i = 0; i < arr.length; i += 3) {
      const [x, y, z] = [arr[i]!, arr[i + 1]!, arr[i + 2]!];
      const [nx, ny] = [Math.abs(nrm[i]!), Math.abs(nrm[i + 1]!)];
      uvs.push(...(nx > 0.5 ? [z, y] : ny > 0.5 ? [x, z] : [x, y]));
    }
    if (bend) {
      for (let i = 0; i < arr.length; i += 3) arr.set(bend(arr[i]!, arr[i + 1]!, arr[i + 2]!), i);
    } else nor.push(...nrm);
    pos.push(...arr);
    g.dispose();
  }
  const out = new BufferGeometry();
  out.setAttribute('position', new Float32BufferAttribute(pos, 3));
  out.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  if (bend) out.computeVertexNormals();
  else out.setAttribute('normal', new Float32BufferAttribute(nor, 3));
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}

/**
 * Pointed tops: for each [x0, x1, y0, y1, z0, z1] a ridge along z at y1 over the box's top
 * (two sloping faces and two gable triangles). Same local frame and bending as mergeBoxes.
 */
export function mergeTips(tips: LBox[], bend?: (x: number, y: number, z: number) => [number, number, number]): BufferGeometry {
  const pos: number[] = [];
  const uvs: number[] = [];
  for (const [x0, x1, y0, y1, z0, z1] of tips) {
    const xm = (x0 + x1) / 2;
    const P = (x: number, y: number, z: number) => (bend ? bend(x, y, z) : [x, y, z]);
    const t = (a: number[], b: number[], c: number[]) => {
      for (const v of [a, b, c]) {
        pos.push(...P(v[0]!, v[1]!, v[2]!));
        uvs.push(v[0]!, v[1]!);
      }
    };
    // Gables (front +z, back -z).
    t([x0, y0, z1], [x1, y0, z1], [xm, y1, z1]);
    t([x1, y0, z0], [x0, y0, z0], [xm, y1, z0]);
    // Slopes.
    t([x0, y0, z0], [x0, y0, z1], [xm, y1, z1]);
    t([x0, y0, z0], [xm, y1, z1], [xm, y1, z0]);
    t([x1, y0, z1], [x1, y0, z0], [xm, y1, z0]);
    t([x1, y0, z1], [xm, y1, z0], [xm, y1, z1]);
  }
  const out = new BufferGeometry();
  out.setAttribute('position', new Float32BufferAttribute(pos, 3));
  out.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  out.computeVertexNormals();
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}

/** Stretches of the wall not taken by a passable door, [start, end] along the wall. */
function spans(w: WallDescriptor, len: number): [number, number][] {
  const out: [number, number][] = [];
  let cursor = 0;
  for (const o of w.openings) {
    if (!isPassable(o)) continue;
    const s0 = Math.max(0, o.offset - o.width / 2);
    const s1 = Math.min(len, o.offset + o.width / 2);
    if (s0 > cursor) out.push([cursor, s0]);
    cursor = Math.max(cursor, s1);
  }
  if (cursor < len) out.push([cursor, len]);
  return out.filter(([a, b]) => b - a > 0.02);
}

/** Evenly spaced positions in [s0, s1] at most `step` apart, ends included. */
function stations(s0: number, s1: number, step: number): number[] {
  const n = Math.max(1, Math.ceil((s1 - s0) / step));
  return Array.from({ length: n + 1 }, (_, i) => s0 + ((s1 - s0) * i) / n);
}

export function buildBarrierMesh(w: WallDescriptor): Mesh {
  const kind = w.edge.kind as keyof typeof BARRIER_COLORS;
  const len = w.length;
  const d = normalize(sub(w.b, w.a));
  const sag = w.edge.sagitta;
  // Curved barriers: local x is the distance along the arc, local z points to its right.
  const bend = sag
    ? (x: number, y: number, z: number): [number, number, number] => {
        const p: Vec2 = wallPoint(w.a, w.b, sag, x, -z);
        return [p[0], y, -p[1]];
      }
    : undefined;
  const H = w.height;
  const T = w.edge.thickness;
  const color = w.edge.materialLeft?.color ?? BARRIER_COLORS[kind];
  const solid: LBox[] = [];
  const accent: LBox[] = [];
  const glass: LBox[] = [];
  const panel: LBox[] = [];
  const tips: LBox[] = [];

  // Per-barrier variation (stable: derived from the wall id).
  let hash = 0;
  for (const ch of w.edge.id) hash = (hash * 31 + ch.charCodeAt(0)) | 0;
  const seed = Math.abs(hash) % 8;
  const jitter = (Math.abs(hash >> 3) % 7) * 0.0015;
  // Glass from floor to ceiling: a frame, and each pane apart, so that they can break one by one.
  const full = isGlassWall(kind);
  const panels = full ? glassPanels(w.edge.id, len, H, w.openings) : [];
  const armor = kind === 'armor-glass';
  if (full) {
    const f = armor ? 0.045 : 0.025;
    for (const { from, to, y0, y1 } of panels) {
      accent.push([from, to, y0, y0 + f * 1.6, -T / 2, T / 2], [from, to, y1 - f * 1.6, y1, -T / 2, T / 2]);
      for (const x of [from, to]) accent.push([Math.max(0, x - f / 2), Math.min(len, x + f / 2), y0 + f * 1.6, y1 - f * 1.6, -T / 2 + 0.004, T / 2 - 0.004]);
    }
  }
  for (const [s0, s1] of full ? [] : spans(w, len)) {
    if (kind === 'railing') {
      const post = Math.min(0.05, T);
      // Posts stop under the handrail: tops at the same height would be coplanar (flicker).
      for (const x of stations(s0, s1, 1.2)) solid.push([x - post / 2, x + post / 2, 0, H - 0.05, -post / 2, post / 2]);
      solid.push([s0, s1, H - 0.05, H, -T / 2, T / 2]); // handrail
      solid.push([s0, s1, 0.08, 0.12, -0.015, 0.015]); // bottom rail
      for (const x of stations(s0, s1, 0.11).slice(1, -1)) solid.push([x - 0.008, x + 0.008, 0.12, H - 0.05, -0.008, 0.008]);
    } else if (kind === 'glass') {
      accent.push([s0, s1, 0, 0.1, -T / 2, T / 2]); // base profile
      accent.push([s0, s1, H - 0.04, H, -T / 2, T / 2]); // top handrail
      for (const x of stations(s0, s1, 1.5).slice(1, -1)) glass.push([x - 0.004, x + 0.004, 0.1, H - 0.04, -0.009, 0.009]);
      glass.push([s0, s1, 0.1, H - 0.04, -0.006, 0.006]);
    } else if (kind === 'fence') {
      // Posts stand a little proud of the rails and boards on both sides, so no two faces share
      // a plane (coplanar faces flicker as the camera moves).
      for (const x of stations(s0, s1, 1.8)) accent.push([x - 0.045, x + 0.045, 0, H + 0.02, -Math.max(0.045, T / 2 + 0.008), Math.max(0.045, T / 2 + 0.008)]);
      for (const y of [0.2, H - 0.25]) accent.push([s0, s1, y, y + 0.07, -T / 2, -T / 2 + 0.025]);
      const board = 0.1;
      const gap = 0.025;
      for (let x = s0 + gap; x + board <= s1 + 1e-6; x += board + gap) solid.push([x, x + board, 0.05, H, -T / 2 + 0.025, T / 2]);
    } else if (kind === 'brick-wall') {
      // Brick garden wall: piers at the ends (so at both sides of a gate) and every ~3 m, proud
      // of the wall on both faces and taller, each with a cap; a coping slab overhangs the wall.
      // The wall and coping stop just inside the end piers: no end faces in the piers' planes.
      const pier = 0.36;
      const proud = 0.05;
      const piers = s1 - s0 > pier * 2 ? stations(s0, s1, 3) : [];
      const e = piers.length ? 0.005 : 0;
      solid.push([s0 + e, s1 - e, 0, H - 0.06, -T / 2, T / 2]);
      accent.push([s0 + e, s1 - e, H - 0.06, H, -T / 2 - 0.03, T / 2 + 0.03]);
      for (const x of piers) {
        const p0 = Math.min(Math.max(x - pier / 2, s0), s1 - pier);
        solid.push([p0, p0 + pier, 0, H + 0.06, -T / 2 - proud, T / 2 + proud]);
        accent.push([p0 - 0.02, p0 + pier + 0.02, H + 0.06, H + 0.12, -T / 2 - proud - 0.02, T / 2 + proud + 0.02]);
      }
    } else if (kind === 'stone-wall') {
      // Dry stone wall: the body, and a row of upright cope stones of uneven height and width
      // along the top (narrower than the wall, kept off its ends so no faces share a plane).
      solid.push([s0, s1, 0, H - 0.1, -T / 2, T / 2]);
      const n = Math.max(1, Math.round((s1 - s0 - 0.04) / 0.28));
      for (let i = 0; i < n; i++) {
        const x0 = s0 + 0.02 + ((s1 - s0 - 0.04) * i) / n;
        const x1 = s0 + 0.02 + ((s1 - s0 - 0.04) * (i + 1)) / n;
        const j = (((i + seed) * 3) % 8) / 8;
        const k = (((i + seed) * 5 + 3) % 8) / 8;
        solid.push([
          i === 0 ? x0 : x0 - 0.015,
          i === n - 1 ? x1 : x1 + 0.015,
          H - 0.13,
          H - 0.06 * j + jitter,
          -T / 2 * (0.78 + 0.12 * k),
          T / 2 * (0.78 + 0.12 * (1 - k)),
        ]);
      }
    } else if (kind === 'picket') {
      // White picket fence: posts, two rails behind, pointed pickets in front.
      const posts = stations(s0, s1, 1.8);
      const pz = Math.max(0.04, T / 2 + 0.01);
      for (const x of posts) accent.push([x - 0.04, x + 0.04, 0, H + 0.05, -pz, pz]);
      for (const y of [0.18, H - 0.32]) accent.push([s0, s1, y, y + 0.06, -T / 2, -T / 2 + 0.022]);
      const w0 = 0.07;
      const gap = 0.05;
      for (let x = s0 + gap; x + w0 <= s1 + 1e-6; x += w0 + gap) {
        if (posts.some((p) => Math.abs(p - (x + w0 / 2)) < 0.04 + w0 / 2 + 0.005)) continue;
        solid.push([x, x + w0, 0.06, H - 0.07, -T / 2 + 0.022, T / 2]);
        tips.push([x, x + w0, H - 0.07, H, -T / 2 + 0.022, T / 2]);
      }
    } else if (kind === 'mesh') {
      // Wire mesh fence: thin posts, a top tube and the mesh (a texture with holes).
      for (const x of stations(s0, s1, 2.5)) accent.push([x - 0.022, x + 0.022, 0, H + 0.02, -0.022, 0.022]);
      accent.push([s0, s1, H - 0.03, H, -0.015, 0.015]);
      panel.push([s0, s1, 0.03, H - 0.03, -0.003, 0.003]);
    } else if (kind === 'reed') {
      // Reed screen: the canes as one textured panel on the front, wooden posts behind it.
      for (const x of stations(s0, s1, 2)) accent.push([x - 0.035, x + 0.035, 0, H - 0.04, -T / 2, T / 2 - 0.017]);
      panel.push([s0, s1, 0.02, H, T / 2 - 0.015, T / 2]);
    } else {
      // Hedge: a few overlapping blocks of clearly different size so it doesn't read as a box.
      // Neighbouring blocks never share a face plane (that flickers): consecutive steps of the
      // sequence differ by at least 1/8, and each hedge gets its own small offset so two hedges
      // meeting at a corner don't end up with tops at exactly the same height. The ends stop at
      // the wall's end points (no overhang into a fence or wall meeting it there).
      const n = Math.max(1, Math.round((s1 - s0) / 0.6));
      for (let i = 0; i < n; i++) {
        const x0 = s0 + ((s1 - s0) * i) / n;
        const x1 = s0 + ((s1 - s0) * (i + 1)) / n;
        const j = (((i + seed) * 3) % 8) / 8;
        const k = (((i + seed) * 5 + 3) % 8) / 8;
        solid.push([
          i === 0 ? x0 : x0 - 0.03,
          i === n - 1 ? x1 : x1 + 0.03,
          0,
          H * (0.92 + 0.08 * j) + jitter,
          -T / 2 * (0.86 + 0.14 * k) - jitter,
          T / 2 * (0.86 + 0.14 * (1 - k)) + jitter,
        ]);
      }
    }
  }

  if (cut && !bend && !full && kind !== 'hedge' && kind !== 'brick-wall' && kind !== 'stone-wall') for (const list of [solid, accent, glass, panel]) list.splice(0, Infinity, ...pieced(list));
  const ud = { kind: 'wall', id: w.edge.id, roomIds: [undefined, undefined, undefined], frail: !full };
  const group = new Group();
  if (!bend) {
    group.position.set(w.a[0], 0, -w.a[1]);
    group.rotation.y = Math.atan2(d[1], d[0]);
  }
  const add = (boxes: LBox[], mat: Material, name: string, extra: Record<string, unknown> = {}, geo?: BufferGeometry) => {
    if (!boxes.length) return;
    const m = new Mesh(geo ?? mergeBoxes(boxes, bend), mat);
    m.name = name;
    m.userData = { ...ud, ...extra };
    m.castShadow = !extra.glass && !extra.pick && !extra.cutout;
    m.receiveShadow = !extra.pick;
    group.add(m);
  };
  if (full) {
    const clear = new MeshStandardMaterial({ color: armor ? '#a9cfc9' : '#d3e9f2', transparent: true, opacity: armor ? 0.3 : 0.2, roughness: 0.05, side: DoubleSide, depthWrite: false });
    const h = armor ? 0.02 : 0.006;
    for (const p of panels) add([[p.from + 0.01, p.to - 0.01, p.y0 + 0.02, p.y1 - 0.02, -h, h]], clear, 'Pared de cristal', armor ? { glass: true } : { glass: true, kind: 'opening', id: p.id });
  }
  const metal = kind === 'railing' || kind === 'glass' || kind === 'mesh';
  const bodyFinish = w.edge.materialLeft?.id ?? BODY_FINISH[kind];
  const solidMat = () =>
    bodyFinish
      ? wallFinishMaterial(bodyFinish, w.edge.materialLeft?.color)
      : new MeshStandardMaterial({ color, roughness: kind === 'hedge' ? 1 : metal ? 0.4 : 0.8, metalness: metal ? 0.6 : 0 });
  add(solid, solidMat(), 'Barrera');
  if (tips.length) add(tips, solidMat(), 'Barrera - puntas', {}, mergeTips(tips, bend));
  const accentColor =
    kind === 'fence' || kind === 'picket' || kind === 'mesh' || full ? color : kind === 'brick-wall' ? COPING_COLOR : kind === 'reed' ? '#7a5b3d' : '#a9adb2';
  const accentMetal = full || kind === 'railing' || kind === 'glass' || kind === 'mesh';
  add(
    accent,
    new MeshStandardMaterial({ color: accentColor, roughness: accentMetal ? 0.4 : 0.85, metalness: accentMetal ? 0.5 : 0 }),
    'Barrera - perfil',
  );
  if (kind === 'mesh') {
    add(panel, new MeshStandardMaterial({ color, map: wireMeshTexture(), alphaTest: 0.5, roughness: 0.5, metalness: 0.4 }), 'Barrera - malla', { cutout: true });
  } else if (kind === 'reed') {
    add(panel, new MeshStandardMaterial({ color, map: reedTexture(), roughness: 0.95 }), 'Barrera - cañizo');
  }
  add(glass, new MeshStandardMaterial({ color: '#cfe6f2', transparent: true, opacity: 0.28, roughness: 0.05, side: DoubleSide, depthWrite: false }), 'Barrera - vidrio', { glass: true });
  // Invisible full box so the whole barrier (gaps between balusters included) is easy to click.
  add([[0, len, 0, H, -Math.max(T, 0.08) / 2, Math.max(T, 0.08) / 2]], new MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false }), 'Barrera - selección', { pick: true });

  // Root: an empty mesh carrying the wall's identity, like solid walls (children hold the parts).
  const root = new Mesh(new BufferGeometry(), new MeshBasicMaterial({ visible: false }));
  root.geometry.setAttribute('position', new Float32BufferAttribute([], 3));
  root.add(group);
  const mid = w.mid;
  root.userData = { ...ud, exterior: w.exterior, paintable: [false, false], mid: new Vector3(mid[0], H / 2, -mid[1]), barrier: kind };
  root.name = `Barrera ${w.edge.id}`;
  return root;
}
