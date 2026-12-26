import { loft, metricUVs, type Section } from '@wts/three-builder';
import { BufferGeometry, CapsuleGeometry, Color, CylinderGeometry, Euler, Matrix4, Quaternion, SphereGeometry, TorusGeometry, Vector3 } from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { Chunk } from './merge';
import { kindOf, sideOf, type CharacterSkin, type PieceId, type PieceKind } from './skin';

/**
 * The humanoid, piece by piece. Every piece hangs from one bone and is modelled in the bone's own
 * space: metres, +y up, facing +z; limbs run down -y from their joint. Left is +x; right pieces are
 * the left ones mirrored.
 */
export const BONES = ['hips', 'chest', 'head', 'armL', 'armR', 'forearmL', 'forearmR', 'handL', 'handR', 'thighL', 'thighR', 'shinL', 'shinR', 'footL', 'footR'] as const;
export type BoneId = (typeof BONES)[number];

/** Joints of a standing body. */
export const RIG = {
  hips: 0.95,
  /** Chest pivot (waist) above the hips, and head pivot (base of the neck) above the waist. */
  chest: 0.12,
  head: 0.45,
  shoulder: { x: 0.185, y: 0.375 },
  hip: { x: 0.092, y: -0.03 },
  arm: 0.275,
  forearm: 0.245,
  thigh: 0.425,
  shin: 0.42,
  /** Ankle above the sole. */
  ankle: 0.075,
};

/** 'paint' takes the piece's pattern; the others keep their own colour. */
export type Role = 'paint' | 'plain' | 'gloss';
export interface Part extends Chunk {
  piece: PieceId;
  role: Role;
  bone: number;
}

const DARK = '#1d1f22';
const STRAP = '#33352f';

type Place = { at?: [number, number, number]; rot?: [number, number, number]; scale?: [number, number, number] };
export const place = ({ at = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1] }: Place) =>
  new Matrix4().compose(new Vector3(...at), new Quaternion().setFromEuler(new Euler(...rot)), new Vector3(...scale));

export const rbox = (w: number, h: number, d: number, r = 0.012, seg = 1) => metricUVs(new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2.01, h / 2.01, d / 2.01)), [1, 1]);
export const cyl = (r0: number, r1: number, h: number, seg = 16) => metricUVs(new CylinderGeometry(r0, r1, h, seg), [1, 1]);
const ball = (r: number, seg = 12) => new SphereGeometry(r, seg, Math.ceil(seg * 0.7));
/** Rounded stick between two points. */
export function stick(a: [number, number, number], b: [number, number, number], r: number, seg = 8): BufferGeometry {
  const [p, q] = [new Vector3(...a), new Vector3(...b)];
  const d = q.clone().sub(p);
  const l = d.length();
  const m = new Matrix4().compose(p.add(q).multiplyScalar(0.5), new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), d.normalize()), new Vector3(1, 1, 1));
  return new CapsuleGeometry(r, l, 3, seg).applyMatrix4(m);
}

/**
 * How much finer the pattern is on the small pieces: at the size of the torso's, a whole glove
 * would fall inside one patch and look plain.
 */
const FINER: Partial<Record<PieceKind, number>> = { hand: 2.2, foot: 1.5, hips: 1.8 };

class Piece {
  private mirror: Matrix4 | null;
  private bone: number;
  private finer: number;
  constructor(
    private out: Part[],
    private id: PieceId,
    bone: BoneId,
  ) {
    this.mirror = sideOf(id) === 'R' ? new Matrix4().makeScale(-1, 1, 1) : null;
    this.bone = BONES.indexOf(bone);
    this.finer = FINER[kindOf(id)] ?? 1;
  }
  private add(role: Role, color: Color, geo: BufferGeometry, p?: Place) {
    let matrix = p ? place(p) : undefined;
    if (this.mirror) matrix = matrix ? this.mirror.clone().multiply(matrix) : this.mirror;
    this.out.push({ piece: this.id, role, bone: this.bone, geo, matrix, color });
  }
  /** In the piece's own pattern; `shade` darkens or lightens it. */
  paint(geo: BufferGeometry, p?: Place, shade = 1) {
    const uv = this.finer === 1 ? null : geo.getAttribute('uv');
    // Each part starts somewhere else in the pattern, so they don't all show the same patch.
    if (uv) for (let i = 0, from = this.out.length * 0.13; i < uv.count; i++) uv.setXY(i, uv.getX(i) * this.finer + from, uv.getY(i) * this.finer + from * 0.7);
    this.add('paint', new Color(shade, shade, shade), geo, p);
  }
  /** In another piece's pattern (the pelvis belongs with the trousers). */
  paintAs(piece: PieceId, geo: BufferGeometry, shade = 1) {
    this.add('paint', new Color(shade, shade, shade), geo);
    this.out[this.out.length - 1]!.piece = piece;
  }
  plain(color: string, geo: BufferGeometry, p?: Place) {
    this.add('plain', new Color(color), geo, p);
  }
  gloss(color: string, geo: BufferGeometry, p?: Place) {
    this.add('gloss', new Color(color), geo, p);
  }
}

/** Sections pushed outwards by `d` metres. */
const grow = (s: Section[], d: number): Section[] => s.map((q) => ({ ...q, rx: q.rx + d, rz: q.rz + d }));

// ---------- head ----------
const SKULL: Section[] = [
  { y: 0.03, rx: 0.036, rz: 0.034, cz: 0.05 },
  { y: 0.05, rx: 0.052, rz: 0.066, cz: 0.026 },
  { y: 0.09, rx: 0.066, rz: 0.088, cz: 0.012 },
  { y: 0.14, rx: 0.074, rz: 0.096, cz: 0.004 },
  { y: 0.19, rx: 0.077, rz: 0.099, cz: 0 },
  { y: 0.235, rx: 0.066, rz: 0.085, cz: -0.004 },
  { y: 0.262, rx: 0.042, rz: 0.055, cz: -0.006 },
  { y: 0.274, rx: 0.012, rz: 0.016, cz: -0.006 },
];
const NECK: Section[] = [
  { y: -0.06, rx: 0.062, rz: 0.06, cz: -0.004 },
  { y: 0.02, rx: 0.053, rz: 0.055, cz: 0 },
  { y: 0.08, rx: 0.05, rz: 0.055, cz: 0 },
];

function eyes(b: Piece, z = 0.09) {
  for (const x of [-0.031, 0.031]) {
    b.plain('#f2efe9', ball(0.0125), { at: [x, 0.158, z], scale: [1.15, 0.75, 0.6] });
    b.gloss('#2b1d14', ball(0.0068), { at: [x * 0.97, 0.158, z + 0.0055], scale: [1, 1, 0.55] });
  }
}

function head(b: Piece, model: string, tone: string) {
  const skin = new Color(tone);
  const lip = `#${skin.clone().multiplyScalar(0.72).getHexString()}`;
  if (model === 'face') {
    b.plain(tone, loft(NECK, { seg: 14 }));
    b.plain(tone, loft(SKULL, { seg: 24, sub: 3 }));
    b.plain(tone, loft([{ y: 0, rx: 0.013, rz: 0.014 }, { y: 0.012, rx: 0.014, rz: 0.016 }, { y: 0.05, rx: 0.007, rz: 0.007 }], { seg: 10 }), { at: [0, 0.112, 0.098], rot: [-0.16, 0, 0] });
    for (const x of [-1, 1]) b.plain(tone, ball(0.02), { at: [x * 0.076, 0.14, -0.006], scale: [0.4, 1.15, 0.8] });
    b.plain(lip, ball(0.01), { at: [0, 0.088, 0.0975], scale: [2, 0.42, 0.5], rot: [0.2, 0, 0] });
    eyes(b);
    for (const x of [-1, 1]) b.paint(rbox(0.036, 0.007, 0.01, 0.003), { at: [x * 0.032, 0.178, 0.0955], rot: [-0.15, x * 0.28, x * -0.08] });
    // Hair: a skull cap tipped back.
    b.paint(
      loft([{ y: 0.115, rx: 0.074, rz: 0.088, cz: -0.012 }, { y: 0.17, rx: 0.0815, rz: 0.1, cz: -0.004 }, { y: 0.225, rx: 0.075, rz: 0.094, cz: 0 }, { y: 0.262, rx: 0.052, rz: 0.066 }, { y: 0.281, rx: 0.014, rz: 0.018 }], { seg: 22, sub: 3 }),
      { at: [0, 0.015, 0.06], rot: [-0.36, 0, 0] },
    );
  } else if (model === 'balaclava') {
    b.paint(loft(grow(NECK, 0.008), { seg: 14 }));
    b.paint(loft(grow(SKULL, 0.006), { seg: 24, sub: 3 }));
    b.plain(tone, rbox(0.108, 0.036, 0.05, 0.017, 3), { at: [0, 0.158, 0.077] });
    eyes(b, 0.099);
  } else if (model === 'respirator') {
    b.paint(loft(grow(NECK, 0.008), { seg: 14 }), undefined, 0.8);
    b.paint(loft(grow(SKULL, 0.008), { seg: 24, sub: 3 }), undefined, 0.8);
    b.paint(loft([{ y: 0, rx: 0.045, rz: 0.05, p: 2.6 }, { y: 0.05, rx: 0.056, rz: 0.048, p: 2.8 }, { y: 0.115, rx: 0.066, rz: 0.034, p: 3 }, { y: 0.135, rx: 0.055, rz: 0.02, p: 3 }], { seg: 18 }), { at: [0, 0.06, 0.066] });
    for (const x of [-1, 1]) {
      b.gloss('#0e1518', cyl(0.024, 0.024, 0.014, 18), { at: [x * 0.032, 0.16, 0.107], rot: [Math.PI / 2, 0, x * -0.3] });
      b.plain(DARK, new TorusGeometry(0.025, 0.004, 6, 18), { at: [x * 0.032, 0.16, 0.112], rot: [0, x * 0.3, 0] });
      b.plain('#3a3d40', cyl(0.026, 0.026, 0.036, 14), { at: [x * 0.05, 0.082, 0.1], rot: [Math.PI / 2, 0, x * -0.75] });
    }
    b.plain(DARK, cyl(0.016, 0.019, 0.022, 12), { at: [0, 0.082, 0.124], rot: [Math.PI / 2, 0, 0] });
  } else {
    // Rigid mask: brow, cheekbones and a jaw with teeth slots.
    b.plain(DARK, loft(grow(NECK, 0.008), { seg: 14 }));
    b.plain(DARK, loft(grow(SKULL, 0.005), { seg: 24, sub: 3 }));
    b.paint(loft([{ y: 0, rx: 0.034, rz: 0.04, p: 2.6 }, { y: 0.035, rx: 0.05, rz: 0.046, p: 2.8 }, { y: 0.075, rx: 0.064, rz: 0.044, p: 2.6 }, { y: 0.11, rx: 0.068, rz: 0.042, p: 2.6 }, { y: 0.17, rx: 0.066, rz: 0.03, p: 2.4 }], { seg: 22, sub: 3 }), { at: [0, 0.045, 0.066] });
    for (const x of [-1, 1]) {
      b.gloss('#060708', ball(0.02), { at: [x * 0.031, 0.16, 0.1], scale: [1, 0.85, 0.5], rot: [0, 0, x * 0.25] });
      b.paint(rbox(0.05, 0.014, 0.018, 0.006), { at: [x * 0.031, 0.183, 0.1], rot: [0.1, x * 0.3, x * 0.22] }, 0.92);
    }
    b.gloss('#060708', ball(0.009), { at: [0, 0.118, 0.11], scale: [1, 1.5, 0.5] });
    for (let i = -2; i <= 2; i++) b.plain('#0b0c0d', rbox(0.0035, 0.026, 0.01, 0.0015), { at: [i * 0.0125, 0.078, 0.111 - Math.abs(i) * 0.004] });
  }
}

const DOME: Section[] = [
  { y: 0.0, rx: 0.099, rz: 0.122 },
  { y: 0.035, rx: 0.103, rz: 0.127 },
  { y: 0.08, rx: 0.094, rz: 0.116 },
  { y: 0.115, rx: 0.068, rz: 0.086 },
  { y: 0.135, rx: 0.034, rz: 0.044 },
  { y: 0.14, rx: 0.008, rz: 0.01 },
];

function headgear(b: Piece, model: string) {
  if (model === 'helmet') {
    // Tipped back: high over the eyes, low on the nape.
    const tilt: Place = { at: [0, 0.153, -0.004], rot: [-0.26, 0, 0] };
    b.paint(loft(DOME, { seg: 26, sub: 3 }), tilt);
    b.paint(loft([{ y: -0.006, rx: 0.1025, rz: 0.1255 }, { y: 0.008, rx: 0.1045, rz: 0.1275 }], { seg: 26, sub: 0 }), tilt, 0.7);
    for (const x of [-1, 1]) {
      b.plain(DARK, rbox(0.012, 0.02, 0.1, 0.004), { at: [x * 0.104, 0.186, -0.012], rot: [-0.2, 0, 0] });
      b.plain('#2b2e30', rbox(0.03, 0.07, 0.055, 0.014, 2), { at: [x * 0.087, 0.135, -0.004] });
      b.plain(STRAP, stick([x * 0.082, 0.11, 0.012], [x * 0.03, 0.036, 0.07], 0.004, 5));
    }
    b.plain(DARK, rbox(0.036, 0.034, 0.02, 0.005), { at: [0, 0.226, 0.118], rot: [-0.4, 0, 0] });
    b.paint(rbox(0.055, 0.03, 0.02, 0.006), { at: [0, 0.17, -0.128], rot: [0.1, 0, 0] }, 0.7);
  } else if (model === 'cap') {
    const tilt: Place = { at: [0, 0.178, 0], rot: [-0.08, 0, 0] };
    b.paint(loft([{ y: 0, rx: 0.084, rz: 0.106 }, { y: 0.035, rx: 0.085, rz: 0.107 }, { y: 0.075, rx: 0.074, rz: 0.092 }, { y: 0.1, rx: 0.045, rz: 0.056 }, { y: 0.108, rx: 0.01, rz: 0.012 }], { seg: 24, sub: 3 }), tilt);
    b.paint(loft([{ y: 0, rx: 0.074, rz: 0.058, cz: 0.006, p: 2.4 }, { y: 0.007, rx: 0.074, rz: 0.058, cz: 0.006, p: 2.4 }], { seg: 24, sub: 0 }), { at: [0, 0.188, 0.112], rot: [0.16, 0, 0] }, 0.8);
    b.paint(ball(0.008), { at: [0, 0.287, -0.008] }, 0.8);
  } else if (model === 'beret') {
    b.plain(DARK, loft([{ y: 0, rx: 0.083, rz: 0.105 }, { y: 0.018, rx: 0.084, rz: 0.106 }], { seg: 24, sub: 0 }), { at: [0, 0.188, 0], rot: [-0.1, 0, 0] });
    b.paint(loft([{ y: 0, rx: 0.086, rz: 0.106 }, { y: 0.024, rx: 0.118, rz: 0.128, cx: -0.018 }, { y: 0.05, rx: 0.104, rz: 0.114, cx: -0.024 }, { y: 0.066, rx: 0.05, rz: 0.055, cx: -0.02 }, { y: 0.07, rx: 0.01, rz: 0.01, cx: -0.02 }], { seg: 26, sub: 3 }), { at: [0, 0.204, 0], rot: [-0.1, 0, 0.2] });
    b.gloss('#c9a545', cyl(0.012, 0.012, 0.004, 12), { at: [0.04, 0.226, 0.098], rot: [1.35, 0, -0.3] });
  } else if (model === 'full') {
    b.paint(
      loft([{ y: 0.012, rx: 0.074, rz: 0.09, cz: 0.022, p: 2.4 }, { y: 0.05, rx: 0.096, rz: 0.12, cz: 0.012, p: 2.4 }, { y: 0.12, rx: 0.11, rz: 0.135, p: 2.3 }, { y: 0.19, rx: 0.111, rz: 0.134, cz: -0.004, p: 2.2 }, { y: 0.25, rx: 0.088, rz: 0.106, cz: -0.006 }, { y: 0.285, rx: 0.046, rz: 0.056, cz: -0.006 }, { y: 0.296, rx: 0.01, rz: 0.012, cz: -0.006 }], { seg: 28, sub: 3 }),
    );
    b.gloss('#10161c', loft([{ y: 0, rx: 0.088, rz: 0.04, p: 2.6 }, { y: 0.03, rx: 0.094, rz: 0.044, p: 2.6 }, { y: 0.07, rx: 0.09, rz: 0.04, p: 2.6 }], { seg: 24 }), { at: [0, 0.128, 0.1], rot: [-0.05, 0, 0] });
    for (const x of [-1, 1]) b.plain(DARK, cyl(0.018, 0.018, 0.012, 14), { at: [x * 0.112, 0.155, 0.01], rot: [0, 0, Math.PI / 2] });
    b.plain(DARK, rbox(0.06, 0.018, 0.03, 0.006), { at: [0, 0.075, 0.128] });
  } else if (model === 'bucket') {
    b.paint(loft([{ y: 0, rx: 0.088, rz: 0.109 }, { y: 0.05, rx: 0.084, rz: 0.104 }, { y: 0.09, rx: 0.074, rz: 0.092 }, { y: 0.104, rx: 0.05, rz: 0.062 }, { y: 0.106, rx: 0.01, rz: 0.01 }], { seg: 24, sub: 2 }), { at: [0, 0.19, 0], rot: [-0.05, 0, 0] });
    b.paint(loft([{ y: -0.022, rx: 0.16, rz: 0.18 }, { y: -0.018, rx: 0.16, rz: 0.18 }, { y: 0.006, rx: 0.09, rz: 0.11 }], { seg: 28, sub: 1 }), { at: [0, 0.196, 0], rot: [-0.05, 0, 0] }, 0.88);
    b.plain(STRAP, loft([{ y: 0, rx: 0.0895, rz: 0.1105 }, { y: 0.018, rx: 0.0885, rz: 0.1095 }], { seg: 24, sub: 0 }), { at: [0, 0.2, 0], rot: [-0.05, 0, 0] });
  }
}

// ---------- torso ----------
const TORSO: Section[] = [
  { y: -0.07, rx: 0.142, rz: 0.1, p: 2.4 },
  { y: 0.05, rx: 0.144, rz: 0.1, p: 2.5 },
  { y: 0.18, rx: 0.164, rz: 0.114, cz: 0.004, p: 2.6 },
  { y: 0.29, rx: 0.176, rz: 0.118, cz: 0.002, p: 2.6 },
  { y: 0.37, rx: 0.166, rz: 0.1, cz: -0.004, p: 2.4 },
  { y: 0.42, rx: 0.115, rz: 0.077, cz: -0.006, p: 2.2 },
  { y: 0.452, rx: 0.066, rz: 0.062, cz: -0.004 },
];
const zip = (b: Piece, z: number) => b.plain('#6b6f73', rbox(0.008, 0.36, 0.008, 0.002), { at: [0, 0.19, z], rot: [-0.01, 0, 0] });

function torso(b: Piece, model: string, tone: string) {
  const collar = (r: number, y = 0.445) => new TorusGeometry(r, 0.012, 8, 20).applyMatrix4(place({ at: [0, y, -0.002], rot: [Math.PI / 2 + 0.12, 0, 0] }));
  if (model === 'shirt') {
    b.paint(loft(TORSO, { seg: 26, sub: 3 }));
    b.paint(collar(0.062), undefined, 0.8);
    b.plain(tone, cyl(0.055, 0.062, 0.03, 16), { at: [0, 0.45, 0] });
  } else if (model === 'jacket') {
    b.paint(loft(grow(TORSO, 0.014), { seg: 26, sub: 3 }));
    b.paint(loft([{ y: -0.1, rx: 0.163, rz: 0.12, p: 2.5 }, { y: -0.045, rx: 0.163, rz: 0.12, p: 2.5 }], { seg: 26, sub: 0 }), undefined, 0.72);
    b.paint(loft([{ y: 0.42, rx: 0.088, rz: 0.084, cz: -0.004 }, { y: 0.49, rx: 0.072, rz: 0.074, cz: -0.012 }], { seg: 20, sub: 0 }), undefined, 0.8);
    zip(b, 0.127);
    for (const x of [-1, 1]) {
      b.paint(rbox(0.085, 0.07, 0.014, 0.006), { at: [x * 0.082, 0.275, 0.122], rot: [0, x * 0.22, 0] }, 0.86);
      b.paint(rbox(0.088, 0.02, 0.018, 0.006), { at: [x * 0.082, 0.306, 0.124], rot: [0, x * 0.22, 0] }, 0.72);
      b.plain(DARK, rbox(0.004, 0.07, 0.008, 0.002), { at: [x * 0.098, 0.05, 0.103], rot: [0, x * 0.35, x * -0.35] });
    }
  } else if (model === 'vest') {
    b.paint(loft(TORSO, { seg: 26, sub: 3 }), undefined, 0.55);
    // Plate carrier: padded shell, front and back plates, shoulder straps and pouches.
    b.paint(loft([{ y: 0.0, rx: 0.158, rz: 0.118, p: 2.8 }, { y: 0.12, rx: 0.172, rz: 0.13, cz: 0.002, p: 2.9 }, { y: 0.25, rx: 0.178, rz: 0.136, cz: 0.002, p: 2.9 }], { seg: 26, sub: 2 }), undefined, 0.9);
    b.paint(rbox(0.25, 0.3, 0.045, 0.02, 2), { at: [0, 0.2, 0.118], rot: [-0.02, 0, 0] });
    b.paint(rbox(0.26, 0.33, 0.045, 0.02, 2), { at: [0, 0.2, -0.118], rot: [0.03, 0, 0] });
    for (const x of [-1, 1]) {
      b.paint(rbox(0.055, 0.03, 0.2, 0.012, 2), { at: [x * 0.095, 0.392, 0], rot: [0, 0, x * -0.3] }, 0.85);
      b.plain(STRAP, rbox(0.012, 0.03, 0.18, 0.004), { at: [x * 0.176, 0.12, 0] });
    }
    for (const x of [-0.078, 0, 0.078]) {
      b.paint(rbox(0.068, 0.1, 0.036, 0.008), { at: [x, 0.105, 0.152] }, 0.8);
      b.paint(rbox(0.07, 0.035, 0.04, 0.008), { at: [x, 0.145, 0.153] }, 0.68);
    }
    b.plain('#24272a', rbox(0.045, 0.085, 0.03, 0.006), { at: [0.082, 0.275, 0.148] });
    b.plain(DARK, stick([0.098, 0.32, 0.148], [0.1, 0.4, 0.13], 0.0035, 5));
    b.paint(rbox(0.09, 0.03, 0.006, 0.002), { at: [-0.055, 0.29, 0.142] }, 1.25);
  } else {
    // Hard armour: faceted breastplate, ribs and back plate.
    b.plain('#23262a', loft(TORSO, { seg: 24, sub: 2 }));
    b.paint(loft([{ y: 0.16, rx: 0.15, rz: 0.1, cz: 0.028, p: 3 }, { y: 0.22, rx: 0.176, rz: 0.12, cz: 0.026, p: 3 }, { y: 0.31, rx: 0.184, rz: 0.12, cz: 0.022, p: 2.8 }, { y: 0.38, rx: 0.156, rz: 0.1, cz: 0.012, p: 2.5 }, { y: 0.415, rx: 0.11, rz: 0.08, cz: 0.004, p: 2.4 }], { seg: 24, sub: 2 }));
    for (let i = 0; i < 3; i++) b.paint(loft([{ y: 0, rx: 0.146 - i * 0.004, rz: 0.106, p: 3 }, { y: 0.04, rx: 0.15 - i * 0.004, rz: 0.112, p: 3 }], { seg: 22, sub: 0 }), { at: [0, 0.112 - i * 0.052, 0.006] }, 0.86);
    b.paint(rbox(0.24, 0.27, 0.05, 0.022, 2), { at: [0, 0.26, -0.112], rot: [0.05, 0, 0] }, 0.9);
    b.gloss('#bfe9ff', rbox(0.05, 0.012, 0.01, 0.004), { at: [0, 0.3, 0.146], rot: [-0.05, 0, 0] });
    for (const x of [-1, 1]) b.paint(rbox(0.09, 0.05, 0.02, 0.008), { at: [x * 0.075, 0.325, 0.133], rot: [-0.2, x * 0.24, x * 0.12] }, 1.1);
    b.paint(collar(0.07, 0.43), undefined, 0.8);
  }
}

function back(b: Piece, model: string) {
  if (model === 'pack') {
    b.paint(loft([{ y: 0.0, rx: 0.12, rz: 0.07, p: 3 }, { y: 0.03, rx: 0.135, rz: 0.08, p: 3.2 }, { y: 0.3, rx: 0.13, rz: 0.074, p: 3 }, { y: 0.37, rx: 0.09, rz: 0.05, p: 2.6 }], { seg: 22, sub: 2 }), { at: [0, 0.02, -0.215] });
    b.paint(rbox(0.17, 0.13, 0.05, 0.018, 2), { at: [0, 0.13, -0.3] }, 0.86);
    for (const x of [-1, 1]) {
      b.paint(rbox(0.045, 0.14, 0.08, 0.018, 2), { at: [x * 0.145, 0.12, -0.21] }, 0.82);
      b.plain(STRAP, stick([x * 0.09, 0.38, -0.13], [x * 0.09, 0.41, 0], 0.012, 6), { scale: [1, 1, 1] });
    }
    b.plain('#7d7f6c', cyl(0.045, 0.045, 0.27, 16), { at: [0, 0.425, -0.21], rot: [0, 0, Math.PI / 2] });
    for (const x of [-0.075, 0.075]) b.plain(STRAP, new TorusGeometry(0.047, 0.005, 6, 16), { at: [x, 0.425, -0.21], rot: [0, Math.PI / 2, 0] });
  } else if (model === 'radio') {
    b.paint(rbox(0.19, 0.25, 0.085, 0.015, 2), { at: [0, 0.2, -0.185] });
    b.plain(DARK, rbox(0.15, 0.05, 0.05, 0.008), { at: [0, 0.345, -0.18] });
    b.plain(DARK, stick([0.07, 0.35, -0.19], [0.085, 0.74, -0.23], 0.0045, 6));
    for (const x of [-0.045, -0.015, 0.015]) b.plain('#c9c9c9', cyl(0.009, 0.009, 0.014, 10), { at: [x, 0.376, -0.18] });
    b.plain('#111', new TorusGeometry(0.05, 0.006, 6, 18, 3.4), { at: [-0.095, 0.25, -0.19], rot: [0, Math.PI / 2, 0] });
  }
}

function hips(b: Piece, model: string) {
  const body: Section[] = [{ y: -0.105, rx: 0.125, rz: 0.09, p: 2.4 }, { y: -0.03, rx: 0.156, rz: 0.112, p: 2.5 }, { y: 0.05, rx: 0.153, rz: 0.106, p: 2.5 }, { y: 0.1, rx: 0.146, rz: 0.1, p: 2.4 }];
  b.paintAs('thighL', loft(body, { seg: 24 }));
  b.plain('#2a251f', loft([{ y: 0.035, rx: 0.16, rz: 0.114, p: 2.5 }, { y: 0.08, rx: 0.158, rz: 0.112, p: 2.5 }], { seg: 24, sub: 0 }));
  b.gloss('#8d9094', rbox(0.05, 0.036, 0.012, 0.004), { at: [0, 0.057, 0.114] });
  if (model === 'pouches') {
    for (const x of [-1, 1]) {
      b.paint(rbox(0.075, 0.085, 0.05, 0.014, 2), { at: [x * 0.112, 0.03, 0.1], rot: [0, x * 0.6, 0] });
      b.paint(rbox(0.05, 0.1, 0.09, 0.016, 2), { at: [x * 0.17, 0.02, -0.012] });
      b.paint(rbox(0.09, 0.09, 0.05, 0.016, 2), { at: [x * 0.07, 0.03, -0.128] }, 0.9);
    }
    b.plain('#3e4a34', ball(0.03), { at: [-0.055, 0.02, 0.13] });
  } else if (model === 'plates') {
    for (const x of [-1, 1]) {
      b.paint(rbox(0.1, 0.17, 0.02, 0.01, 2), { at: [x * 0.085, -0.045, 0.117], rot: [-0.1, x * 0.32, x * 0.06] });
      b.paint(rbox(0.02, 0.2, 0.15, 0.01, 2), { at: [x * 0.176, -0.055, 0], rot: [0, 0, x * 0.1] });
    }
    b.paint(rbox(0.2, 0.17, 0.02, 0.01, 2), { at: [0, -0.04, -0.124], rot: [0.12, 0, 0] });
  }
}

// ---------- limbs ----------
function arm(b: Piece, model: string, tone: string) {
  const L = RIG.arm;
  const skin: Section[] = [{ y: 0.03, rx: 0.03, rz: 0.034 }, { y: 0.0, rx: 0.05, rz: 0.054 }, { y: -0.08, rx: 0.05, rz: 0.054 }, { y: -L * 0.7, rx: 0.042, rz: 0.046 }, { y: -L - 0.015, rx: 0.038, rz: 0.041 }];
  const cloth: Section[] = [{ y: 0.055, rx: 0.02, rz: 0.03, cx: -0.02 }, { y: 0.04, rx: 0.05, rz: 0.058, cx: -0.012 }, { y: 0, rx: 0.064, rz: 0.067, cx: -0.004 }, { y: -0.08, rx: 0.06, rz: 0.064 }, { y: -L * 0.7, rx: 0.053, rz: 0.056 }, { y: -L - 0.02, rx: 0.047, rz: 0.05 }];
  if (model === 'short') {
    b.plain(tone, loft(skin, { seg: 16 }));
    b.paint(loft([...cloth.slice(0, 4), { y: -0.125, rx: 0.064, rz: 0.067 }], { seg: 18 }));
  } else b.paint(loft(cloth, { seg: 18 }));
  if (model === 'pad') {
    b.paint(loft([{ y: 0, rx: 0.075, rz: 0.085, p: 2.4 }, { y: 0.05, rx: 0.076, rz: 0.084, p: 2.4 }, { y: 0.09, rx: 0.055, rz: 0.062 }, { y: 0.105, rx: 0.012, rz: 0.014 }], { seg: 20 }), { at: [0.012, -0.03, 0], rot: [0, 0, -0.42] }, 0.82);
    b.plain(STRAP, new TorusGeometry(0.06, 0.007, 6, 18), { at: [0, -0.12, 0], rot: [Math.PI / 2, 0, 0] });
  }
}

function forearm(b: Piece, model: string, tone: string) {
  const L = RIG.forearm;
  const skin: Section[] = [{ y: 0.03, rx: 0.034, rz: 0.037 }, { y: 0, rx: 0.04, rz: 0.043 }, { y: -0.07, rx: 0.041, rz: 0.045 }, { y: -L * 0.75, rx: 0.031, rz: 0.034 }, { y: -L - 0.01, rx: 0.026, rz: 0.03 }];
  if (model === 'bare') {
    b.plain(tone, loft(skin, { seg: 16 }));
    // Watch.
    b.plain(DARK, loft([{ y: 0, rx: 0.031, rz: 0.035 }, { y: 0.018, rx: 0.032, rz: 0.036 }], { seg: 16, sub: 0 }), { at: [0, -L + 0.022, 0] });
    b.gloss('#c8d6dc', cyl(0.016, 0.016, 0.008, 14), { at: [0.033, -L + 0.031, 0], rot: [0, 0, Math.PI / 2] });
    return;
  }
  b.paint(loft([{ y: 0.035, rx: 0.04, rz: 0.043 }, { y: 0, rx: 0.049, rz: 0.052 }, { y: -0.07, rx: 0.05, rz: 0.053 }, { y: -L * 0.75, rx: 0.042, rz: 0.044 }, { y: -L + 0.012, rx: 0.037, rz: 0.04 }], { seg: 18 }));
  b.paint(loft([{ y: 0, rx: 0.039, rz: 0.042 }, { y: 0.022, rx: 0.04, rz: 0.043 }], { seg: 16, sub: 0 }), { at: [0, -L + 0.004, 0] }, 0.72);
  if (model === 'bracer') {
    b.paint(loft([{ y: 0, rx: 0.046, rz: 0.049, p: 2.6 }, { y: 0.06, rx: 0.054, rz: 0.057, p: 2.6 }, { y: 0.14, rx: 0.06, rz: 0.062, p: 2.6 }, { y: 0.15, rx: 0.056, rz: 0.058, p: 2.6 }], { seg: 18, sub: 1 }), { at: [0.002, -L + 0.045, 0] }, 1.15);
    b.gloss('#bfe9ff', rbox(0.008, 0.05, 0.014, 0.003), { at: [0.06, -0.115, 0] });
  }
}

/** A closed hand around a grip: fingers curl towards +z; thumb on +x. */
function hand(b: Piece, model: string, tone: string) {
  const glove = model !== 'bare';
  const add = (g: BufferGeometry, isTip = false, shade = 1) => (glove && !(isTip && model === 'fingerless') ? b.paint(metricUVs(g, [1, 1]), undefined, shade) : b.plain(tone, g));
  add(loft([{ y: 0.012, rx: 0.026, rz: 0.027 }, { y: -0.02, rx: 0.034, rz: 0.022, p: 2.6 }, { y: -0.06, rx: 0.043, rz: 0.02, p: 3 }, { y: -0.092, rx: 0.043, rz: 0.017, p: 3 }], { seg: 16 }));
  for (let i = 0; i < 4; i++) {
    const x = 0.032 - i * 0.0215;
    const k = [1, 1.06, 1, 0.86][i]!;
    add(stick([x, -0.09, 0.0], [x, -0.09 - 0.024 * k, 0.02], 0.0108, 7));
    add(stick([x, -0.09 - 0.024 * k, 0.02], [x, -0.09 - 0.012 * k, 0.05], 0.0102, 7), true);
    add(stick([x, -0.09 - 0.012 * k, 0.05], [x, -0.078, 0.06], 0.0094, 7), true);
  }
  add(stick([0.03, -0.028, 0.006], [0.052, -0.058, 0.026], 0.0135, 7));
  add(stick([0.052, -0.058, 0.026], [0.046, -0.088, 0.048], 0.0112, 7), true);
  if (model === 'glove') b.paint(rbox(0.07, 0.03, 0.012, 0.005, 2), { at: [0, -0.078, -0.019] }, 0.65);
  if (glove) b.paint(loft([{ y: 0, rx: 0.034, rz: 0.034 }, { y: 0.024, rx: 0.036, rz: 0.036 }], { seg: 16, sub: 0 }), { at: [0, -0.004, 0] }, 0.75);
}

function thigh(b: Piece, model: string) {
  const L = RIG.thigh;
  b.paint(loft([{ y: 0.07, rx: 0.05, rz: 0.06, cx: -0.006 }, { y: 0.03, rx: 0.08, rz: 0.092, cx: -0.004 }, { y: -0.08, rx: 0.084, rz: 0.094 }, { y: -L * 0.65, rx: 0.069, rz: 0.075, cz: 0.004 }, { y: -L - 0.01, rx: 0.058, rz: 0.062, cz: 0.004 }], { seg: 20 }));
  // Cargo pocket.
  if (model !== 'plate') b.paint(rbox(0.03, 0.13, 0.11, 0.012, 2), { at: [0.074, -0.23, 0], rot: [0, 0, -0.05] }, 0.88);
  if (model === 'holster') {
    b.plain('#26282a', rbox(0.03, 0.15, 0.07, 0.01, 2), { at: [0.092, -0.12, 0.012], rot: [0.05, 0, -0.04] });
    b.plain('#17181a', rbox(0.026, 0.07, 0.035, 0.008), { at: [0.094, -0.04, -0.012], rot: [-0.35, 0, 0] });
    for (const y of [-0.08, -0.16]) b.plain(STRAP, new TorusGeometry(0.086, 0.006, 6, 20), { at: [0, y, 0.002], rot: [Math.PI / 2, 0, 0], scale: [0.98, 1.08, 1.6] });
  } else if (model === 'plate') {
    b.paint(loft([{ y: -0.3, rx: 0.062, rz: 0.05, cz: 0.026, p: 2.8 }, { y: -0.2, rx: 0.078, rz: 0.062, cz: 0.03, p: 2.8 }, { y: -0.08, rx: 0.084, rz: 0.066, cz: 0.036, p: 2.8 }, { y: -0.05, rx: 0.07, rz: 0.05, cz: 0.036, p: 2.8 }], { seg: 18 }), undefined, 1.12);
    b.plain(STRAP, new TorusGeometry(0.078, 0.007, 6, 18), { at: [0, -0.2, 0], rot: [Math.PI / 2, 0, 0], scale: [1, 1.08, 1] });
  }
}

function shin(b: Piece, model: string, tone: string) {
  const L = RIG.shin;
  if (model === 'shorts') {
    b.plain(tone, loft([{ y: 0.04, rx: 0.046, rz: 0.05 }, { y: 0, rx: 0.05, rz: 0.054, cz: 0.004 }, { y: -0.12, rx: 0.052, rz: 0.058, cz: -0.012 }, { y: -L * 0.7, rx: 0.036, rz: 0.04, cz: -0.004 }, { y: -L, rx: 0.031, rz: 0.036 }], { seg: 18 }));
    b.paint(loft([{ y: 0.05, rx: 0.056, rz: 0.06 }, { y: 0, rx: 0.064, rz: 0.068, cz: 0.004 }, { y: -0.055, rx: 0.068, rz: 0.072, cz: 0.002 }], { seg: 18 }));
    b.plain('#e9e7e1', loft([{ y: 0, rx: 0.036, rz: 0.041 }, { y: 0.1, rx: 0.041, rz: 0.046, cz: -0.003 }], { seg: 16, sub: 0 }), { at: [0, -L + 0.02, 0] });
    return;
  }
  b.paint(loft([{ y: 0.05, rx: 0.052, rz: 0.056 }, { y: 0, rx: 0.06, rz: 0.064, cz: 0.004 }, { y: -0.12, rx: 0.059, rz: 0.065, cz: -0.01 }, { y: -L * 0.7, rx: 0.052, rz: 0.057, cz: -0.004 }, { y: -L + 0.03, rx: 0.05, rz: 0.055 }], { seg: 20 }));
  if (model === 'kneepad') {
    b.plain('#2c2f31', loft([{ y: -0.075, rx: 0.04, rz: 0.018, p: 2.8 }, { y: -0.04, rx: 0.052, rz: 0.03, p: 2.8 }, { y: 0.03, rx: 0.052, rz: 0.03, p: 2.8 }, { y: 0.06, rx: 0.04, rz: 0.018, p: 2.8 }], { seg: 18 }), { at: [0, 0, 0.052] });
    b.plain(STRAP, new TorusGeometry(0.062, 0.006, 6, 18), { at: [0, -0.045, 0], rot: [Math.PI / 2, 0, 0], scale: [1, 1.08, 1.5] });
  } else if (model === 'greave') {
    b.paint(loft([{ y: -L + 0.06, rx: 0.052, rz: 0.044, cz: 0.022, p: 2.8 }, { y: -0.2, rx: 0.062, rz: 0.052, cz: 0.022, p: 2.8 }, { y: -0.06, rx: 0.068, rz: 0.056, cz: 0.024, p: 2.8 }, { y: 0.05, rx: 0.06, rz: 0.05, cz: 0.028, p: 2.6 }, { y: 0.075, rx: 0.036, rz: 0.03, cz: 0.034 }], { seg: 18 }), undefined, 1.12);
    b.paint(rbox(0.014, 0.26, 0.012, 0.004), { at: [0, -0.15, 0.08], rot: [0.03, 0, 0] }, 0.8);
  }
}

function foot(b: Piece, model: string) {
  // Lofted from heel to toe: the loft's +y turns into +z.
  const along: Place = { at: [0, -RIG.ankle, 0], rot: [Math.PI / 2, 0, 0] };
  const last = (h: number): Section[] => [
    { y: -0.082, rx: 0.026, rz: h * 0.42, cz: -h * 0.5, p: 2.6 },
    { y: -0.06, rx: 0.037, rz: h * 0.5, cz: -h * 0.5, p: 2.8 },
    { y: 0.0, rx: 0.038, rz: h * 0.5, cz: -h * 0.5, p: 2.8 },
    { y: 0.07, rx: 0.046, rz: h * 0.36, cz: -h * 0.36, p: 2.8 },
    { y: 0.14, rx: 0.045, rz: h * 0.27, cz: -h * 0.27, p: 2.8 },
    { y: 0.175, rx: 0.028, rz: h * 0.18, cz: -h * 0.18, p: 2.4 },
  ];
  const sole = (c: string, t: number, g: number) =>
    b.plain(c, loft([{ y: 0, rx: 0.042 + g, rz: 0.128 + g, cz: 0.045, p: 2.5 }, { y: t, rx: 0.041 + g, rz: 0.127 + g, cz: 0.045, p: 2.5 }], { seg: 24, sub: 0 }), { at: [0, -RIG.ankle, 0] });
  if (model === 'boot') {
    b.paint(loft(last(0.1), { seg: 18, sub: 3 }), along);
    b.paint(loft([{ y: -0.02, rx: 0.044, rz: 0.056, cz: -0.008 }, { y: 0.05, rx: 0.049, rz: 0.055, cz: -0.006 }, { y: 0.14, rx: 0.056, rz: 0.061, cz: -0.008 }], { seg: 18 }));
    b.paint(loft([{ y: 0, rx: 0.058, rz: 0.063, cz: -0.008 }, { y: 0.02, rx: 0.058, rz: 0.063, cz: -0.008 }], { seg: 18, sub: 0 }), { at: [0, 0.125, 0] }, 0.7);
    sole('#17181a', 0.024, 0.005);
    for (let i = 0; i < 5; i++) b.plain('#15161a', rbox(0.04, 0.005, 0.008, 0.002), { at: [0, 0.095 - i * 0.026, 0.048 + (i > 2 ? (i - 2) * 0.014 : 0)] });
  } else {
    b.paint(loft(last(0.085), { seg: 18, sub: 3 }), along);
    b.paint(loft([{ y: -0.02, rx: 0.04, rz: 0.052, cz: -0.008 }, { y: 0.03, rx: 0.041, rz: 0.05, cz: -0.01 }], { seg: 18 }), undefined, 0.85);
    sole('#efeee9', 0.026, 0.006);
    for (let i = 0; i < 4; i++) b.plain('#f6f5f1', rbox(0.034, 0.004, 0.007, 0.002), { at: [0, -0.012 - i * 0.008, 0.052 + i * 0.018], rot: [0.5, 0, 0] });
    b.paint(rbox(0.006, 0.02, 0.07, 0.003), { at: [0.044, -0.045, 0.03], rot: [0.3, 0, 0] }, 0.5);
  }
}

const boneOf = (p: PieceId): BoneId => (p === 'headgear' ? 'head' : p === 'torso' || p === 'back' ? 'chest' : p) as BoneId;

/** Every part of the given pieces, ready to be merged. */
export function bodyParts(skin: CharacterSkin, pieces: PieceId[]): Part[] {
  const out: Part[] = [];
  for (const id of pieces) {
    const { model } = skin.pieces[id];
    const b = new Piece(out, id, boneOf(id));
    const tone = skin.skinTone;
    switch (kindOf(id)) {
      case 'head': head(b, model, tone); break;
      case 'headgear': headgear(b, model); break;
      case 'torso': torso(b, model, tone); break;
      case 'back': back(b, model); break;
      case 'hips': hips(b, model); break;
      case 'arm': arm(b, model, tone); break;
      case 'forearm': forearm(b, model, tone); break;
      case 'hand': hand(b, model, tone); break;
      case 'thigh': thigh(b, model); break;
      case 'shin': shin(b, model, tone); break;
      case 'foot': foot(b, model); break;
    }
  }
  return out;
}
