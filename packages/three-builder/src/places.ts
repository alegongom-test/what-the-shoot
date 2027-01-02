import { PLACE_OBJECTS } from '@wts/core';
import { BufferGeometry, Float32BufferAttribute, LatheGeometry, Matrix4, SphereGeometry, TorusGeometry, Vector2, Vector3 } from 'three';
import { glass, glow, shade, water, type Builder } from './furniture';

/**
 * Models of core/places.ts: railway, park, village and hangar. They're written in metres, as big as the
 * catalogue has them, from the middle of their base (front = +z); a larger or smaller one is stretched.
 */
type Paint = Parameters<Builder['mesh']>[1];
type P3 = [number, number, number];
type Box = [x0: number, x1: number, y0: number, y1: number, z0: number, z1: number];
const METAL = '#9aa1a8';
const DARK = '#1e1f22';
const WHITE = '#f5f3ef';
const RUBBER = '#2a2a2c';
const WOOD = '#8a6a4a';
const TAU = Math.PI * 2;
const range = (n: number) => Array.from({ length: n }, (_, i) => i);

class Metres {
  constructor(
    readonly b: Builder,
    readonly s: { w: number; d: number; h: number },
  ) {}
  p([x, y, z]: P3): P3 {
    return [x / this.s.w, y / this.s.h, z / this.s.d];
  }
  box([x0, x1, y0, y1, z0, z1]: Box, c: Paint, rough?: number) {
    const { w, d, h } = this.s;
    return this.b.box([x0 / w, x1 / w, y0 / h, y1 / h, z0 / d, z1 / d], c, rough);
  }
  /** The same box on both sides. */
  pair([x0, x1, y0, y1, z0, z1]: Box, c: Paint, rough?: number) {
    this.box([x0, x1, y0, y1, z0, z1], c, rough);
    this.box([-x1, -x0, y0, y1, z0, z1], c, rough);
  }
  geo(g: BufferGeometry, c: Paint) {
    return this.b.mesh(g.scale(1 / this.s.w, 1 / this.s.h, 1 / this.s.d), c, [0, 0, 0]);
  }
  /** A solid between some outlines, one after another. Each has as many points as the rest. */
  hull(rings: P3[][], c: Paint) {
    const v = rings.map((r) => r.map((p) => new Vector3(...p)));
    const mid = v.flat().reduce((a, p) => a.add(p), new Vector3()).divideScalar(v.flat().length);
    const out: Vector3[] = [];
    const tri = (a: Vector3, b: Vector3, d: Vector3) => {
      const n = b.clone().sub(a).cross(d.clone().sub(a));
      if (n.lengthSq() < 1e-12) return;
      out.push(...(n.dot(a.clone().sub(mid)) >= 0 ? [a, b, d] : [a, d, b]));
    };
    const n = v[0]!.length;
    for (let k = 0; k + 1 < v.length; k++)
      for (const i of range(n)) {
        const j = (i + 1) % n;
        tri(v[k]![i]!, v[k]![j]!, v[k + 1]![j]!);
        tri(v[k]![i]!, v[k + 1]![j]!, v[k + 1]![i]!);
      }
    for (const end of [v[0]!, v[v.length - 1]!]) for (let i = 1; i + 1 < n; i++) tri(end[0]!, end[i]!, end[i + 1]!);
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(out.flatMap((p) => p.toArray()), 3));
    g.setAttribute('uv', new Float32BufferAttribute(out.flatMap((p) => [p.x + p.z, p.y]), 2));
    g.computeVertexNormals();
    return this.geo(g, c);
  }
  /** An outline drawn across (x, y), pulled along z. */
  bar(shape: [number, number][], z0: number, z1: number, c: Paint) {
    return this.hull([z0, z1].map((z) => shape.map(([x, y]): P3 => [x, y, z])), c);
  }
  /** One drawn from the side (z, y), pulled along x. */
  slab(shape: [number, number][], x0: number, x1: number, c: Paint) {
    return this.hull([x0, x1].map((x) => shape.map(([z, y]): P3 => [x, y, z])), c);
  }
  /** Turned on a lathe: [radius, height] pairs. */
  lathe(pts: [number, number][], c: Paint, [x, y, z]: P3 = [0, 0, 0], seg = 20) {
    return this.geo(new LatheGeometry(pts.map(([r, h]) => new Vector2(Math.max(r, 1e-4), h)), seg).translate(x, y, z), c);
  }
  /** The same, lying along z: [radius, z] pairs, from back to front. */
  drum(pts: [number, number][], c: Paint, [x, y, z]: P3, seg = 20) {
    return this.geo(new LatheGeometry(pts.map(([r, h]) => new Vector2(Math.max(r, 1e-4), h)), seg).rotateX(Math.PI / 2).translate(x, y, z), c);
  }
  /** A bar between two points, `r` thick. */
  rod(a: P3, c: P3, r: number, color: Paint) {
    const [A, B] = [new Vector3(...a), new Vector3(...c)];
    const dir = B.clone().sub(A);
    const g = new LatheGeometry([new Vector2(1e-4, 0), new Vector2(r, 0), new Vector2(r, dir.length()), new Vector2(1e-4, dir.length())], 8);
    const up = new Vector3(0, 1, 0);
    const turn = dir.clone().normalize();
    const axis = up.clone().cross(turn);
    if (axis.lengthSq() > 1e-9) g.applyMatrix4(rotation(axis.normalize(), Math.acos(Math.max(-1, Math.min(1, up.dot(turn))))));
    else if (turn.y < 0) g.rotateX(Math.PI);
    return this.geo(g.translate(...a), color);
  }
  ball(at: P3, [x, y, z]: P3, c: Paint, seg = 14) {
    return this.geo(new SphereGeometry(1, seg, Math.ceil(seg * 0.7)).scale(x, y, z).translate(...at), c);
  }
  ring(at: P3, r: number, t: number, c: Paint, axis: 'x' | 'y' | 'z' = 'y') {
    const g = new TorusGeometry(r, t, 8, 24);
    if (axis === 'y') g.rotateX(Math.PI / 2);
    if (axis === 'x') g.rotateY(Math.PI / 2);
    return this.geo(g.translate(...at), c);
  }
  /** Wheel with its axle along x. */
  wheel(x: number, z: number, r: number, t: number, hub: string = METAL) {
    const at = this.p([x, r, z]);
    this.b.wheel(at, r, t, RUBBER, 'x');
    this.b.wheel(at, r * 0.55, t + 0.03, hub, 'x');
  }
}
const rotation = (axis: Vector3, angle: number) => new Matrix4().makeRotationAxis(axis, angle);

const octagon = (r: number, y: number, n = 8): P3[] => range(n).map((i) => [Math.cos(((i + 0.5) / n) * TAU) * r, y, Math.sin(((i + 0.5) / n) * TAU) * r]);
/** What every wagon runs on: frame, two bogies, and buffers at both ends. */
function bogies(m: Metres, half: number, top: number, color: string) {
  m.box([-0.95, 0.95, top - 0.3, top - 0.02, -half + 0.15, half - 0.15], shade(color, -0.35), 0.6);
  for (const s of [-1, 1]) {
    const z = s * (half - 1.5);
    m.pair([0.84, 0.94, 0.26, 0.5, z - 0.95, z + 0.95], DARK, 0.6);
    for (const k of [-0.6, 0.6]) for (const x of [-0.74, 0.74]) m.wheel(x, z + k, 0.4, 0.12);
    m.box([-1.1, 1.1, top - 0.3, top - 0.05, s * (half - 0.15) - 0.06, s * (half - 0.15) + 0.06], '#8f2a24', 0.6);
    for (const x of [-0.75, 0.75]) {
      m.rod([x, top - 0.17, s * (half - 0.15)], [x, top - 0.17, s * (half - 0.03)], 0.06, DARK);
      m.drum([[0, -0.03], [0.17, -0.03], [0.17, 0.02], [0, 0.03]], METAL, [x, top - 0.17, s * (half - 0.03)], 14);
    }
  }
}
const blossoms = ['#e8546a', '#f2c230', '#f5f3ef', '#a25fc4', '#f08a3c'];

// ---- The aeroplane. It stands on the floor, with its hold 90 cm up.
const HULL = { half: 1.8, floor: 0.9, belly: 0.35, side: 3, top: 3.9 };
/** Its outline at the widest, from the keel round, as seen from ahead. `k`: how narrow; `up`: how far the belly has risen. */
const section = (z: number, k: number, low: number, high: number, n = 20): P3[] =>
  range(n).map((i) => {
    const a = (i / n) * TAU;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const p = 0.62;
    return [Math.sign(c) * Math.abs(c) ** p * HULL.half * k, (low + high) / 2 + Math.sign(s) * Math.abs(s) ** p * ((high - low) / 2), z];
  });

const MODELS: Record<string, (m: Metres, c: string) => void> = {
  // ------------------------------------------------ railway
  rails: (m, c) => {
    const n = Math.max(2, Math.round(m.b.s.d / 0.65));
    m.box([-1.3, 1.3, 0, 0.012, -3, 3], shade(c, -0.1), 1);
    for (const i of range(n)) {
      const z = -3 + ((i + 0.5) * 6) / n;
      const half = (0.13 * 6) / m.b.s.d;
      m.box([-1.15, 1.15, 0.012, 0.026, z - half, z + half], i % 3 ? '#5b4636' : '#665040', 1);
    }
    m.pair([0.69, 0.78, 0.026, 0.045, -3, 3], '#b4b9be', 0.25);
  },
  boxcar: (m, c) => {
    bogies(m, 4, 0.78, c);
    const [x, y0, y1] = [1.4, 0.9, 3.3];
    m.box([-x, x, 0.76, y0, -3.85, 3.85], '#6f5640');
    for (const s of [-1, 1]) {
      // The sides, with the doorway in the middle; the ends, closed.
      for (const [a, b] of [[-3.85, -1.2], [1.2, 3.85]] as const) {
        m.box([s * x - (s > 0 ? 0.1 : 0), s * x + (s < 0 ? 0.1 : 0), y0, y1, a, b], c);
        for (const i of range(5)) {
          const z = a + 0.1 + (i * (b - a - 0.2)) / 4;
          m.box([s * x - (s < 0 ? 0.045 : 0), s * x + (s > 0 ? 0.045 : 0), 0.8, y1, z - 0.04, z + 0.04], shade(c, -0.22));
        }
      }
      m.box([s * x - 0.05, s * x + 0.05, 3, y1, -1.2, 1.2], shade(c, -0.15));
      // The door, slid to one side.
      m.box([s * (x + 0.07) - 0.03, s * (x + 0.07) + 0.03, 0.95, 3.05, 1.25, 3.5], shade(c, 0.12));
      m.box([s * (x + 0.07) - 0.045, s * (x + 0.07) + 0.045, 3.05, 3.13, -1.3, 3.6], METAL, 0.4);
      m.box([s * (x + 0.07) - 0.05, s * (x + 0.07) + 0.05, 1.8, 2, 1.32, 1.4], METAL, 0.4);
      m.box([-x + 0.1, x - 0.1, y0, y1, s * 3.8 - 0.05, s * 3.8 + 0.05], shade(c, -0.08));
      for (const k of [-0.9, 0, 0.9]) m.box([k - 0.04, k + 0.04, 0.8, y1, s * 3.87 - 0.03, s * 3.87 + 0.03], shade(c, -0.22));
      for (const i of range(6)) m.rod([s * 0.35 + 0.75 * s, 1.2 + i * 0.35, -3.95], [s * 0.35 + 0.45 * s, 1.2 + i * 0.35, -3.95], 0.015, METAL);
    }
    // The gable of both ends, under a rounded roof made of strips.
    for (const z of [-3.8, 3.8]) m.bar([[-1.38, y1], [1.38, y1], [0.98, y1 + 0.13], [0.5, y1 + 0.23], [-0.5, y1 + 0.23], [-0.98, y1 + 0.13]], z - 0.05, z + 0.05, shade(c, -0.08));
    for (const i of range(6)) {
      const at = (k: number): [number, number] => [-1.48 + (k * 2.96) / 6, y1 + 0.3 * (1 - ((k - 3) / 3) ** 2)];
      const [a, b] = [at(i), at(i + 1)];
      m.bar([a, b, [b[0], b[1] - 0.07], [a[0], a[1] - 0.07]], -4 + 0.08, 4 - 0.08, '#6a7076');
    }
  },
  'flat-wagon': (m, c) => {
    bogies(m, 4, 0.78, c);
    for (const i of range(16)) m.box([-1.285, 1.285, 0.76, 0.9, -3.9 + i * 0.4875, -3.9 + (i + 1) * 0.4875 - 0.012], i % 3 ? '#7a6048' : '#6d5540');
    m.pair([1.285, 1.3, 0.62, 0.88, -3.9, 3.9], c, 0.5);
    for (const s of [-1, 1]) for (const z of [-3, -1, 1, 3]) m.box([s * 1.28 - 0.04, s * 1.28 + 0.02, 0.6, 0.75, z - 0.08, z + 0.08], '#d8a02a');
  },
  'tank-wagon': (m, c) => {
    bogies(m, 4, 0.78, '#3a3f45');
    for (const z of [-2.5, 0, 2.5]) m.bar([[-1, 0.76], [1, 0.76], [1.1, 1.5], [-1.1, 1.5]], z - 0.1, z + 0.1, '#3a3f45');
    m.drum([[0, -3.75], [0.7, -3.7], [1.1, -3.45], [1.2, -3.1], [1.2, 3.1], [1.1, 3.45], [0.7, 3.7], [0, 3.75]], m.b.paint(c, 0.3), [0, 1.95, 0], 28);
    for (const z of [-2.5, 0, 2.5]) m.ring([0, 1.95, z], 1.205, 0.025, shade(c, -0.3), 'z');
    m.pair([1.185, 1.215, 1.7, 2.1, -1.6, 1.6], '#d8742a', 0.5);
    m.lathe([[0.35, 0], [0.35, 0.16], [0.28, 0.2], [0, 0.2]], METAL, [0, 3.1, 0]);
    m.box([-0.3, 0.3, 3.1, 3.14, -2.6, 2.6], '#3a3f45', 0.6);
    for (const s of [-1, 1]) for (const x of [-0.2, 0.2]) m.rod([s * 1.24, 0.8, x], [s * 0.55, 3.1, x], 0.02, METAL);
    for (const s of [-1, 1]) for (const i of range(6)) m.rod([s * (1.24 - i * 0.115), 1 + i * 0.38, -0.2], [s * (1.24 - i * 0.115), 1 + i * 0.38, 0.2], 0.015, METAL);
  },
  locomotive: (m, c) => {
    bogies(m, 4.5, 0.95, c);
    const pale = '#e8d9a8';
    m.box([-1.35, 1.35, 0.8, 0.98, -4.3, 4.3], DARK, 0.6);
    // The long bonnet, the cab, and a short nose ahead.
    m.bar([[-1.05, 0.98], [1.05, 0.98], [1.05, 2.45], [0.8, 2.7], [-0.8, 2.7], [-1.05, 2.45]], -4.2, 0.6, c);
    m.bar([[-1.3, 0.98], [1.3, 0.98], [1.3, 3.1], [0.95, 3.45], [-0.95, 3.45], [-1.3, 3.1]], 0.6, 3.1, c);
    m.bar([[-1.15, 0.98], [1.15, 0.98], [1.15, 1.85], [0.9, 2.05], [-0.9, 2.05], [-1.15, 1.85]], 3.1, 4.25, c);
    m.box([-1.4, 1.4, 1.35, 1.55, -4.22, 4.27], pale, 0.5);
    for (const [z, s] of [[3.11, 1], [0.59, -1]] as const) for (const x of [-0.6, 0.6]) m.box([x - 0.42, x + 0.42, 2.25, 2.95, Math.min(z, z + s * 0.02), Math.max(z, z + s * 0.02)], glass('#27465a', 0.9));
    m.pair([1.3, 1.315, 2.2, 2.9, 1.5, 2.7], glass('#27465a', 0.9));
    m.pair([1.3, 1.32, 1.7, 2.95, 0.75, 1.3], shade(c, 0.15));
    for (const i of range(9)) m.pair([1.05, 1.075, 1.65, 2.3, -3.9 + i * 0.45, -3.62 + i * 0.45], shade(c, -0.35));
    for (const z of [-3.2, -2, -0.8]) m.lathe([[0.42, 0], [0.42, 0.14], [0.36, 0.17], [0, 0.17]], DARK, [0, 2.68, z]);
    m.lathe([[0.14, 0], [0.12, 0.35], [0.15, 0.4]], DARK, [0.45, 2.68, -0.1]);
    for (const x of [-0.75, 0.75]) m.drum([[0, 0], [0.15, 0], [0.15, 0.06]], glow('#fff0c8', 1.2), [x, 1.15, 4.27], 14);
    m.drum([[0, 0], [0.18, 0], [0.18, 0.06]], glow('#fff0c8', 1.2), [0, 3.2, 3.1], 14);
    for (const s of [-1, 1]) {
      m.rod([s * 1.32, 1.95, -4.25], [s * 1.32, 1.95, 0.55], 0.02, pale);
      for (const z of [-4.2, -2.6, -1, 0.5]) m.rod([s * 1.32, 0.98, z], [s * 1.32, 1.95, z], 0.02, pale);
      m.box([s * 0.35 - 0.1, s * 0.35 + 0.1, 3.43, 3.6, 2.2, 2.9], METAL, 0.3);
    }
    m.box([-0.12, 0.12, 3.43, 3.7, 1, 1.5], METAL, 0.3);
  },
  'buffer-stop': (m, c) => {
    m.box([-1.2, 1.2, 0.65, 1, 0.02, 0.28], c, 0.6);
    for (const i of range(4)) m.box([-1.05 + i * 0.6, -0.75 + i * 0.6, 0.655, 0.995, 0.28, 0.29], WHITE, 0.6);
    for (const x of [-0.75, 0.75]) {
      m.box([x - 0.08, x + 0.08, 0, 1.1, -0.02, 0.14], '#3a3f45', 0.6);
      m.slab([[0, 0.95], [0, 0.75], [-0.35, 0], [-0.45, 0]], x - 0.06, x + 0.06, '#3a3f45');
      m.drum([[0, 0], [0.09, 0], [0.09, 0.1], [0.18, 0.1], [0.18, 0.15], [0, 0.16]], METAL, [x, 0.83, 0.29], 14);
    }
    for (const x of [-0.5, 0.5]) m.lathe([[0.07, 0], [0.07, 0.12], [0, 0.14]], glow('#ff3a2a', 1), [x, 1, 0.15]);
  },
  'rail-signal': (m, c) => {
    m.box([-0.2, 0.2, 0, 0.2, -0.2, 0.2], '#a3a19b');
    m.lathe([[0.06, 0.2], [0.05, 2.5]], METAL);
    m.box([-0.24, 0.24, 2.45, 3.55, -0.04, 0.06], c, 0.6);
    for (const [y, col, on] of [[3.28, '#36d05a', 1.3], [3, '#f2b52a', 0.15], [2.72, '#ff3a2a', 0.15]] as const) {
      m.drum([[0, 0], [0.095, 0], [0.095, 0.02]], glow(col, on), [0, y, 0.06], 14);
      m.box([-0.11, 0.11, y + 0.095, y + 0.115, 0.06, 0.22], c);
    }
    m.box([-0.14, 0.14, 2.1, 2.35, 0.05, 0.07], WHITE, 0.5);
  },

  // ------------------------------------------------ park
  slide: (m, c) => {
    const n = 14;
    // A chute with its curve; the steps of what one treads are as straight as a ramp.
    for (const i of range(n)) {
      const [a, b] = [i / n, (i + 1) / n].map((t): [number, number] => [1.45 - t * 2.9, t * 1.5]) as [[number, number], [number, number]];
      m.slab([a, b, [b[0], Math.max(0, b[1] - 0.05)], [a[0], Math.max(0, a[1] - 0.05)]], -0.38, 0.38, m.b.paint(c, 0.25));
      for (const s of [-1, 1]) m.slab([[a[0], Math.min(1.56, a[1] + 0.2)], [b[0], Math.min(1.56, b[1] + 0.2)], [b[0], Math.max(0, b[1] - 0.06)], [a[0], Math.max(0, a[1] - 0.06)]], s * 0.415 - 0.03, s * 0.415 + 0.03, shade(c, -0.15));
    }
    for (const x of [-0.3, 0.3]) for (const z of [-0.9, 0.1]) m.rod([x, 0, z], [x, 0.7 - z * 0.517, z], 0.03, METAL);
  },
  'play-tower': (m, c) => {
    const r = 0.84;
    for (const x of [-r, r]) for (const z of [-r, r]) m.box([x - 0.06, x + 0.06, 0, 3.45, z - 0.06, z + 0.06], '#b98a52');
    for (const i of range(6)) m.box([-0.9, 0.9, 1.38, 1.5, -0.9 + i * 0.3, -0.61 + i * 0.3], shade('#b98a52', i % 2 ? 0 : -0.08));
    // Panels at the sides; ahead and behind it's open.
    m.pair([0.82, 0.86, 1.6, 2.8, -0.78, 0.78], '#2f6fa8', 0.5);
    for (const s of [-1, 1]) m.geo(new TorusGeometry(0.2, 0.03, 8, 20).rotateY(Math.PI / 2).translate(s * 0.865, 2.2, 0), '#f2c230');
    m.hull([[[-0.94, 3.4, -0.94], [0.94, 3.4, -0.94], [0.94, 3.4, 0.94], [-0.94, 3.4, 0.94]], [[-0.03, 4.3, -0.03], [0.03, 4.3, -0.03], [0.03, 4.3, 0.03], [-0.03, 4.3, 0.03]]], c);
  },
  seesaw: (m, c) => {
    m.bar([[-0.2, 0], [0.2, 0], [0.07, 0.5], [-0.07, 0.5]], -0.14, 0.14, '#3a3f45');
    m.slab([[-1.5, 0.66], [1.5, 0.3], [1.5, 0.24], [-1.5, 0.6]], -0.14, 0.14, c);
    for (const s of [-1, 1]) {
      const y = 0.48 - s * 0.16;
      m.box([-0.2, 0.2, y, y + 0.06, s * 1.28 - 0.18, s * 1.28 + 0.18], '#f2c230', 0.5);
      m.rod([0, y, s * 0.98], [0, y + 0.3, s * 0.98], 0.022, METAL);
      m.rod([-0.18, y + 0.3, s * 0.98], [0.18, y + 0.3, s * 0.98], 0.022, RUBBER);
    }
  },
  swings: (m, c) => {
    for (const s of [-1, 1]) {
      // Upright legs as far as the boxes of bullets know: two each side, and the bar that joins them.
      for (const k of [-1, 1]) m.rod([s * 1.62, 0, k * 0.8], [s * 1.62, 2.35, 0], 0.045, c);
      m.rod([s * 1.62, 0.9, -0.5], [s * 1.62, 0.9, 0.5], 0.03, c);
    }
    m.rod([-1.68, 2.35, 0], [1.68, 2.35, 0], 0.05, c);
    for (const [x, lean] of [[-0.75, 0.12], [0.75, -0.2]] as const) {
      for (const k of [-0.2, 0.2]) m.rod([x + k, 2.32, 0], [x + k, 0.52, lean], 0.012, METAL);
      m.box([x - 0.24, x + 0.24, 0.48, 0.53, lean - 0.11, lean + 0.11], RUBBER, 0.9);
    }
  },
  'spring-horse': (m, c) => {
    m.lathe([[0.16, 0], [0.16, 0.04], [0, 0.04]], METAL);
    for (const i of range(6)) m.ring([0, 0.07 + i * 0.05, 0], 0.09, 0.016, DARK);
    m.slab([[-0.42, 0.62], [-0.3, 0.72], [0.1, 0.62], [0.2, 0.9], [0.4, 0.93], [0.45, 0.78], [0.3, 0.7], [0.28, 0.42], [0, 0.34], [-0.34, 0.4]], -0.06, 0.06, c);
    m.box([-0.14, 0.14, 0.6, 0.65, -0.25, 0.08], '#f2c230', 0.5);
    m.rod([-0.19, 0.78, 0.2], [0.19, 0.78, 0.2], 0.02, METAL);
    m.pair([0.06, 0.07, 0.83, 0.87, 0.3, 0.34], DARK);
  },
  'merry-go-round': (m, c) => {
    m.lathe([[0.3, 0], [0.3, 0.12], [0, 0.12]], DARK);
    for (const i of range(8)) {
      const at = (k: number, r: number): P3 => [Math.cos((k / 8) * TAU) * r, 0.12, Math.sin((k / 8) * TAU) * r];
      const [a, b] = [at(i, 1.08), at(i + 1, 1.08)];
      const up = (p: P3): P3 => [p[0], 0.2, p[2]];
      m.hull([[[0, 0.12, 0], a, b], [[0, 0.2, 0], up(a), up(b)]], i % 2 ? c : '#f2c230');
    }
    m.lathe([[0.06, 0.2], [0.06, 0.95], [0, 1]], METAL);
    for (const i of range(4)) {
      const a = ((i + 0.5) / 4) * TAU;
      const [x, z] = [Math.cos(a), Math.sin(a)];
      m.rod([x * 0.98, 0.2, z * 0.98], [x * 0.98, 0.9, z * 0.98], 0.025, METAL);
      m.rod([x * 0.98, 0.9, z * 0.98], [0, 0.9, 0], 0.025, METAL);
    }
  },
  'climbing-frame': (m, c) => {
    for (const x of [-1.25, 1.25]) {
      for (const z of [-0.6, 0.6]) m.rod([x, 0, z], [x, 2.15, z], 0.045, c);
      for (const i of range(5)) m.rod([x, 0.35 + i * 0.4, -0.6], [x, 0.35 + i * 0.4, 0.6], 0.022, METAL);
    }
    for (const z of [-0.6, 0.6]) m.rod([-1.25, 2.15, z], [1.25, 2.15, z], 0.045, c);
    for (const i of range(8)) m.rod([-1.09 + i * 0.311, 2.15, -0.6], [-1.09 + i * 0.311, 2.15, 0.6], 0.02, '#f2c230');
  },
  sandpit: (m, c) => {
    m.box([-1.5, 1.5, 0, 0.12, -1.5, 1.5], c, 1);
    for (const s of [-1, 1]) {
      m.box([-1.6, 1.6, 0, 0.25, s * 1.5 - 0.1, s * 1.5 + 0.1], '#a9824f');
      m.box([s * 1.5 - 0.1, s * 1.5 + 0.1, 0, 0.25, -1.4, 1.4], '#a9824f');
    }
    m.lathe([[0.36, 0.1], [0.14, 0.23], [0, 0.25]], shade(c, 0.08), [-0.6, 0, 0.4]);
    m.lathe([[0.06, 0.12], [0.08, 0.25]], '#c8202f', [0.5, 0, -0.3], 12);
  },
  'drinking-fountain': (m, c) => {
    m.box([-0.2, 0.2, 0, 0.06, -0.24, 0.24], '#a3a19b');
    m.lathe([[0.15, 0.06], [0.12, 0.14], [0.1, 0.2], [0.09, 0.68], [0.13, 0.78]], c, [0, 0, -0.06], 12);
    m.lathe([[0.12, 0.76], [0.24, 0.84], [0.26, 0.9], [0.22, 0.9], [0.14, 0.84], [0, 0.83]], c, [0, 0, 0], 18);
    m.lathe([[0.19, 0.865], [0, 0.866]], water('#7fb4c4', 0.8));
    m.rod([0, 0.83, -0.18], [0, 1, -0.18], 0.022, '#c9a13a');
    m.rod([0, 1, -0.18], [0, 0.98, -0.05], 0.018, '#c9a13a');
    m.box([-0.14, 0.14, 0.04, 0.1, 0.18, 0.34], METAL, 0.4);
  },
  'litter-bin': (m, c) => {
    for (const i of range(12)) {
      const a = (i / 12) * TAU;
      m.rod([Math.cos(a) * 0.2, 0.12, Math.sin(a) * 0.2], [Math.cos(a) * 0.23, 0.82, Math.sin(a) * 0.23], 0.02, c);
    }
    m.lathe([[0.05, 0], [0.05, 0.12], [0.18, 0.13], [0.2, 0.8]], '#4a4f55');
    m.ring([0, 0.82, 0], 0.23, 0.02, c);
    m.lathe([[0.24, 0.9], [0.16, 0.94], [0, 0.95]], c);
    for (const x of [-0.22, 0.22]) m.rod([x, 0.8, 0], [x, 0.91, 0], 0.015, c);
  },
  'picnic-table': (m, c) => {
    for (const i of range(5)) m.box([-0.9, 0.9, 0.71, 0.76, -0.38 + i * 0.154, -0.24 + i * 0.154], shade(c, i % 2 ? 0 : 0.08));
    for (const s of [-1, 1]) {
      for (const i of range(2)) m.box([-0.9, 0.9, 0.41, 0.45, s * (0.58 + i * 0.13) - 0.06, s * (0.58 + i * 0.13) + 0.06], shade(c, i % 2 ? 0 : 0.08));
      const x = s * 0.62;
      for (const k of [-1, 1]) m.slab([[k * 0.68, 0], [k * 0.58, 0], [k * 0.22, 0.71], [k * 0.32, 0.71]], x - 0.03, x + 0.03, shade(c, -0.2));
      m.box([x - 0.03, x + 0.03, 0.35, 0.41, -0.76, 0.76], shade(c, -0.2));
    }
  },
  'ping-pong': (m, c) => {
    for (const s of [-1, 1]) m.box([-0.55, 0.55, 0, 0.72, s * 0.75 - 0.08, s * 0.75 + 0.08], '#a3a19b');
    m.box([-0.75, 0.75, 0.72, 0.78, -1.35, 1.35], c, 0.5);
    m.box([-0.75, 0.75, 0.78, 0.784, -0.01, 0.01], WHITE);
    m.box([-0.01, 0.01, 0.78, 0.783, -1.35, 1.35], WHITE);
    for (const s of [-1, 1]) m.box([-0.75, 0.75, 0.78, 0.783, s * 1.34 - 0.01, s * 1.34 + 0.01], WHITE);
    m.box([-0.75, 0.75, 0.78, 0.93, -0.006, 0.006], METAL, 0.4);
  },
  'flower-bed': (m, c) => {
    m.box([-1.26, 1.26, 0, 0.1, -0.56, 0.56], '#4a3526', 1);
    for (const s of [-1, 1]) {
      m.box([-1.3, 1.3, 0, 0.14, s * 0.57 - 0.03, s * 0.57 + 0.03], '#a3a19b');
      m.box([s * 1.27 - 0.03, s * 1.27 + 0.03, 0, 0.14, -0.54, 0.54], '#a3a19b');
    }
    for (const i of range(11)) for (const j of range(5)) {
      const k = (i * 37 + j * 61) % 97;
      const [x, z] = [-1.1 + i * 0.22 + (k % 7) * 0.012, -0.42 + j * 0.21 + (k % 5) * 0.014];
      const y = 0.3 + (k % 11) * 0.014;
      m.ball([x, y * 0.6, z], [0.085, 0.13, 0.085], '#4f7a3a', 6);
      m.ball([x, y, z], [0.055, 0.04, 0.055], j === 2 ? c : blossoms[k % blossoms.length]!, 6);
    }
  },
  topiary: (m, c) => {
    m.box([-0.34, 0.34, 0, 0.42, -0.34, 0.34], '#b9795a');
    m.box([-0.38, 0.38, 0.36, 0.44, -0.38, 0.38], '#a8694c');
    m.lathe([[0.05, 0.42], [0.05, 0.6]], '#6b4f3a');
    m.ball([0, 0.92, 0], [0.46, 0.42, 0.46], c);
    m.ball([0, 1.44, 0], [0.33, 0.3, 0.33], shade(c, 0.06));
    m.ball([0, 1.75, 0], [0.17, 0.15, 0.17], shade(c, 0.12));
  },
  pergola: (m, c) => {
    for (const s of [-1, 1]) {
      for (const z of [-2.75, 0, 2.75]) {
        m.box([s * 1.25 - 0.19, s * 1.25 + 0.19, 0, 0.35, z - 0.19, z + 0.19], shade(c, -0.12));
        m.lathe([[0.15, 0.35], [0.13, 2.3], [0.19, 2.42]], c, [s * 1.25, 0, z], 14);
      }
      m.box([s * 1.25 - 0.1, s * 1.25 + 0.1, 2.42, 2.6, -3, 3], WOOD);
    }
    for (const i of range(11)) m.box([-1.5, 1.5, 2.6, 2.72, -2.85 + i * 0.57 - 0.04, -2.85 + i * 0.57 + 0.04], shade(WOOD, i % 2 ? 0 : 0.08));
    // Wistaria: some on top, and some hanging.
    for (const i of range(20)) {
      const k = (i * 53) % 89;
      const [x, z] = [-1.25 + (k % 9) * 0.31, -2.75 + i * 0.29];
      m.ball([x, 2.76, z], [0.34, 0.14, 0.3], i % 3 ? '#4f7a3a' : '#5f8a45', 7);
      if (k % 3) m.lathe([[0.02, 0], [0.09, 0.24], [0.05, 0.4]], i % 2 ? '#a88fd0' : '#8f74c0', [x, 2.22, z], 6);
    }
  },
  bandstand: (m, c) => {
    const r = 2.95;
    // Two treads all round, and the stage.
    for (const [k, y0, y1, col] of [[1, 0, 0.3, '#a39a8c'], [0.9, 0.3, 0.6, '#b5ab9b']] as const) {
      const q = r * k;
      m.box([-q, q, y0, y1, -q * 0.42, q * 0.42], col);
      m.box([-q * 0.42, q * 0.42, y0, y1 - 0.001, -q, q], col);
      m.box([-q * 0.74, q * 0.74, y0, y1 - 0.002, -q * 0.74, q * 0.74], col);
    }
    for (const i of range(8)) {
      const a = ((i + 0.5) / 8) * TAU;
      const [x, z] = [Math.cos(a) * 2.45, Math.sin(a) * 2.45];
      m.lathe([[0.1, 0.6], [0.1, 0.75], [0.055, 0.85], [0.05, 3.1], [0.12, 3.25]], c, [x, 0, z], 10);
      // Railing in every other side: four ways in.
      if (i % 2) continue;
      const b = ((i + 1.5) / 8) * TAU;
      const q: P3 = [Math.cos(b) * 2.45, 0, Math.sin(b) * 2.45];
      for (const y of [0.75, 1.35]) m.rod([x, y, z], [q[0], y, q[2]], 0.03, '#2f5d50');
      for (const t of range(8)) {
        const f = (t + 0.5) / 8;
        m.rod([x + (q[0] - x) * f, 0.75, z + (q[2] - z) * f], [x + (q[0] - x) * f, 1.35, z + (q[2] - z) * f], 0.015, '#2f5d50');
      }
    }
    m.hull([octagon(2.75, 3.2), octagon(2.75, 3.42)], c);
    m.hull([octagon(3.05, 3.42), octagon(1.3, 4.25), octagon(0.12, 4.55)], '#3f6f62');
    m.lathe([[0.1, 4.5], [0.14, 4.6], [0.04, 4.7], [0.015, 4.9], [0, 4.9]], '#c9a13a');
  },
  'arena-monument': (m, c) => {
    // Four horns of gold, each on its stone, that hold up the fire.
    const gold = m.b.paint(c, 0.3);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const [x, z] = [sx * 2.35, sz * 2.35];
      m.box([x - 0.6, x + 0.6, 0, 0.25, z - 0.6, z + 0.6], '#8f8676');
      m.box([x - 0.45, x + 0.45, 0.25, 0.9, z - 0.45, z + 0.45], '#a39a8c');
      const along: [number, number, number][] = [[2.35, 0.9, 0.3], [2.5, 2.2, 0.27], [2.35, 3.6, 0.22], [1.8, 4.9, 0.17], [0.95, 5.8, 0.12]];
      for (let i = 0; i + 1 < along.length; i++) {
        const [a, b] = [along[i]!, along[i + 1]!];
        m.rod([sx * a[0], a[1], sz * a[0]], [sx * b[0], b[1], sz * b[0]], (a[2] + b[2]) / 2, gold);
        m.ball([sx * b[0], b[1], sz * b[0]], [b[2], b[2], b[2]], gold, 8);
      }
    }
    m.ring([0, 5.8, 0], 1.3, 0.1, gold);
    m.lathe([[0, 5.5], [0.5, 5.6], [1.05, 6.05], [1.15, 6.3], [1, 6.3], [0, 6]], shade(c, -0.15));
    for (const [r, h, k] of [[0.75, 7.1, '#e2571e'], [0.5, 7.4, '#f39a2b'], [0.25, 7.6, '#ffe08a']] as const) m.lathe([[r * 0.8, 6.1], [r, 6.4], [r * 0.55, 6.1 + (h - 6.1) * 0.65], [0, h]], m.b.paint(k, 0.9), [0, 0, 0], 10);
  },
  'arena-floor': (m, c) => {
    // Rings of stone, with sixteen rays: one to each place.
    for (const [r, y, k] of [[15, 0.012, -0.12], [14.4, 0.016, 0.04], [10.6, 0.02, -0.18], [10.2, 0.024, 0], [5.2, 0.028, -0.18], [4.9, 0.032, 0.1]] as const) m.lathe([[r, 0], [r, y], [0, y]], shade(c, k), [0, 0, 0], 48);
    for (const i of range(16)) {
      const a = ((i + 0.5) / 16) * TAU;
      const [u, v] = [Math.cos(a), Math.sin(a)];
      const at = (r: number, s: number, y: number): P3 => [u * r - v * s, y, v * r + u * s];
      m.hull([0.0, 0.035].map((y) => [at(5.2, -0.09, y), at(14.4, -0.2, y), at(14.4, 0.2, y), at(5.2, 0.09, y)]), shade(c, -0.25));
      m.lathe([[0.7, 0], [0.7, 0.035], [0, 0.035]], shade(c, -0.3), [u * 12.6, 0, v * 12.6], 16);
    }
  },
  'dirt-track': (m, c) => {
    const edge = (s: number, k: number) => range(13).map((i): [number, number] => [s * (1.32 + 0.16 * Math.sin(i * 2.1 + k)), -5 + (i / 12) * 10]);
    const ring = [...edge(-1, 1), ...edge(1, 4).reverse()];
    m.hull([0, 0.016].map((y) => ring.map(([x, z]): P3 => [x, y, z])), c);
    for (const s of [-0.62, 0.62]) m.box([s - 0.2, s + 0.2, 0, 0.02, -5, 5], shade(c, -0.12));
  },
  corn: (m, c) => {
    for (const i of range(9)) {
      const [x, z] = [((i % 3) - 1) * 0.48 + Math.sin(i * 2.7) * 0.1, (Math.floor(i / 3) - 1) * 0.42 + Math.cos(i * 1.9) * 0.1];
      const h = 1.75 + ((i * 37) % 10) * 0.03;
      m.rod([x, 0, z], [x, h, z], 0.018, shade(c, -0.1));
      for (const k of range(5)) {
        const a = k * 2.5 + i;
        const [u, v] = [Math.cos(a), Math.sin(a)];
        const y = 0.35 + k * 0.28;
        const at = (r: number, up: number, s: number): P3 => [Math.max(-0.75, Math.min(0.75, x + u * r - v * s)), y + up, Math.max(-0.65, Math.min(0.65, z + v * r + u * s))];
        m.hull([[at(0, 0, -0.03), at(0, 0, 0.03), at(0, 0.01, 0)], [at(0.2, 0.22, -0.04), at(0.2, 0.22, 0.04), at(0.2, 0.23, 0)], [at(0.42, 0.06, -0.01), at(0.42, 0.06, 0.01), at(0.42, 0.07, 0)]], shade(c, (k % 3) * 0.08 - 0.06));
      }
      m.ball([x + 0.05, 1.05, z], [0.035, 0.12, 0.035], '#e0b83a', 6);
      m.lathe([[0.008, h], [0.03, h + 0.1], [0, 2.1]], '#c9a96a', [x, 0, z], 5);
    }
  },
  tractor: (m, c) => {
    const body = m.b.paint(c, 0.35);
    for (const x of [-0.78, 0.78]) {
      m.wheel(x, -0.95, 0.82, 0.42, '#d8b43a');
      m.wheel(x * 0.92, 1.25, 0.46, 0.26, '#d8b43a');
    }
    m.box([-0.34, 0.34, 0.5, 0.85, -1.4, 1.5], DARK, 0.6);
    m.hull([[[-0.42, 0.8, 0], [0.42, 0.8, 0], [0.42, 1.5, 0], [-0.42, 1.5, 0]], [[-0.36, 0.8, 1.7], [0.36, 0.8, 1.7], [0.34, 1.38, 1.7], [-0.34, 1.38, 1.7]]], body);
    m.box([-0.3, 0.3, 0.88, 1.3, 1.7, 1.73], DARK, 0.8);
    m.box([-0.6, 0.6, 0.85, 1.05, -1.3, 0], body);
    m.pair([0.56, 0.98, 1.66, 1.74, -1.55, -0.35], body);
    m.box([-0.3, 0.3, 1.05, 1.2, -1.1, -0.6], '#2b2d31');
    m.box([-0.3, 0.3, 1.2, 1.7, -1.2, -1.08], '#2b2d31');
    for (const x of [-0.56, 0.56]) for (const z of [-1.3, -0.05]) m.rod([x, 1.05, z], [x, 2.4, z], 0.035, DARK);
    m.box([-0.68, 0.68, 2.4, 2.5, -1.45, 0.1], body);
    m.rod([0, 1.35, -0.1], [0, 1.6, -0.35], 0.025, DARK);
    m.ring([0, 1.62, -0.36], 0.17, 0.02, DARK);
    m.rod([0.26, 1.4, 1], [0.26, 2.15, 1], 0.045, DARK);
  },
  'car-wreck': (m, c) => {
    const rust = m.b.paint(c, 0.9);
    const low = (y: number, w: number, a: number, b: number): P3[] => [[-w, y, a], [w, y, a], [w, y, b], [-w, y, b]];
    m.hull([low(0.12, 0.84, -2.05, 2.05), low(0.5, 0.95, -2.1, 2.1), low(0.78, 0.9, -2.05, 1.95)], rust);
    m.box([-0.72, 0.72, 0.78, 0.84, 0.75, 1.8], shade(c, -0.2));
    for (const x of [-0.78, 0.78]) {
      m.rod([x, 0.76, 0.7], [x * 0.84, 1.22, 0.05], 0.045, rust);
      m.rod([x, 0.76, -1.35], [x * 0.84, 1.22, -0.95], 0.05, rust);
      m.rod([x, 0.76, -0.35], [x * 0.84, 1.22, -0.4], 0.04, rust);
    }
    m.box([-0.7, 0.7, 1.2, 1.28, -1, 0.1], shade(c, 0.12), 0.9);
    m.box([-0.66, 0.66, 0.78, 1.05, -0.6, -0.45], '#3a3330', 0.9);
    for (const [x, z] of [[-0.84, 1.3], [0.84, -1.3]] as const) m.b.wheel(m.p([x, 0.3, z]), 0.24, 0.1, '#6b5a4a', 'x');
    for (const x of [-0.62, 0.62]) m.drum([[0, 2.06], [0.13, 2.08], [0.13, 2.1], [0, 2.1]], DARK, [x, 0.56, 0], 12);
  },
  'scrap-heap': (m, c) => {
    const ring = (r: number, y: number, k: number): P3[] => range(9).map((i) => {
      const a = (i / 9) * TAU;
      const q = r * (0.86 + 0.14 * Math.sin(i * 2.4 + k));
      return [Math.cos(a) * q * 1.88, y, Math.sin(a) * q * 1.58];
    });
    m.hull([ring(1, 0, 0), ring(0.9, 0.5, 1), ring(0.6, 1.15, 2), ring(0.26, 1.6, 3)], m.b.paint(c, 0.95));
    const bits: [Box, string][] = [[[-0.9, 0.1, 1.1, 1.3, -0.5, 0.6], '#8a3b2e'], [[0.3, 1.2, 0.7, 1, -0.9, 0.1], '#5f6f78'], [[-1.5, -0.7, 0.35, 0.8, 0.3, 1], '#a9793a'], [[-0.2, 0.5, 1.4, 1.75, -0.35, 0.2], '#9aa1a8'], [[0.7, 1.5, 0.2, 0.6, 0.4, 1.1], '#4f6b5a'], [[-1.1, -0.4, 0.6, 1, -1.2, -0.6], '#6b5a4a']];
    for (const [b, k] of bits) m.box(b, k, 0.8);
    m.rod([-1.2, 0.5, 0.6], [0.4, 2, -0.1], 0.05, METAL);
    m.rod([1.3, 0.3, -0.9], [0.1, 1.9, 0.4], 0.04, '#8a5a3c');
    m.ring([0.9, 1.02, 0.5], 0.32, 0.11, RUBBER);
    m.ring([-0.7, 1.36, 0.1], 0.3, 0.1, RUBBER, 'z');
  },
  'tyre-stack': (m, c) => {
    for (const i of range(5)) m.ring([Math.sin(i * 2) * 0.02, 0.105 + i * 0.21, Math.cos(i * 3) * 0.02], 0.25, 0.104, shade(c, (i % 2) * 0.06));
  },
  excavator: (m, c) => {
    const paint = m.b.paint(c, 0.4);
    for (const s of [-1, 1]) {
      m.hull([s * 0.85, s * 1.38].map((x) => ([[-3.4, 0.25], [-3.1, 0], [-0.5, 0], [-0.2, 0.25], [-0.2, 0.6], [-0.5, 0.85], [-3.1, 0.85], [-3.4, 0.6]] as const).map(([z, y]): P3 => [x, y, z])), RUBBER);
      for (const z of [-2.9, -2.1, -1.4, -0.7]) m.b.wheel(m.p([s * 1.36, 0.42, z]), 0.24, 0.06, METAL, 'x');
    }
    m.box([-0.9, 0.9, 0.45, 1, -3, -0.6], DARK, 0.6);
    m.box([-1.2, 1.2, 1, 1.9, -3.7, -0.9], paint);
    m.box([-1.15, 1.15, 1.9, 2.1, -3.65, -2.3], shade(c, -0.15));
    m.box([-1.2, -0.2, 1, 2.9, -1.6, -0.3], glass('#1f3a4a', 0.96));
    m.box([-1.25, -0.15, 2.9, 3, -1.7, -0.2], paint);
    m.hull([[[0.1, 1.4, -1.2], [0.5, 1.4, -1.2], [0.5, 1.9, -1.2], [0.1, 1.9, -1.2]], [[0.1, 3.6, 0.9], [0.5, 3.6, 0.9], [0.5, 4.2, 0.9], [0.1, 4.2, 0.9]], [[0.1, 3.3, 2.2], [0.5, 3.3, 2.2], [0.5, 3.7, 2.2], [0.1, 3.7, 2.2]]], paint);
    m.hull([[[0.14, 3.7, 1.9], [0.46, 3.7, 1.9], [0.46, 3.3, 2.5], [0.14, 3.3, 2.5]], [[0.14, 1, 2.9], [0.46, 1, 2.9], [0.46, 0.9, 3.2], [0.14, 0.9, 3.2]]], shade(c, -0.1));
    m.hull([[[-0.2, 1.1, 2.7], [0.8, 1.1, 2.7], [0.8, 1, 3.4], [-0.2, 1, 3.4]], [[-0.2, 0.05, 2.5], [0.8, 0.05, 2.5], [0.8, 0.3, 3.7], [-0.2, 0.3, 3.7]]], '#4a4f55');
    m.rod([0.3, 1.5, -0.6], [0.3, 3.2, 0.7], 0.08, METAL);
  },
  'rock-shelter': (m, c) => {
    // Two stones and another fallen on top: nobody sees in from above.
    const stone = (x0: number, x1: number, z0: number, z1: number, y0: number, y1: number, k: number): P3[][] => [[y0, 0.94], [(y0 + y1) / 2, 1], [y1, 0.84]].map(([y, s], j) => range(8).map((i): P3 => {
      const a = ((i + 0.5) / 8) * TAU;
      const q = s! * (0.93 + 0.07 * Math.sin(i * 2.3 + k + j));
      return [(x0 + x1) / 2 + Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** 0.5 * ((x1 - x0) / 2) * q, y! + Math.sin(i * 1.7 + k) * (y === y0 && !y0 ? 0 : 0.05), (z0 + z1) / 2 + Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** 0.5 * ((z1 - z0) / 2) * q];
    }));
    m.hull(stone(-2.4, -1.3, -1.7, 1.5, 0, 2.3, 0), m.b.paint(shade(c, -0.08), 1));
    m.hull(stone(1.2, 2.4, -1.5, 1.8, 0, 2.35, 2), m.b.paint(c, 1));
    m.hull(stone(-2.5, 2.5, -1.9, 1.9, 2.25, 3.05, 4), m.b.paint(shade(c, 0.07), 1));
  },
  'gas-canopy': (m, c) => {
    for (const x of [-3.6, 3.6]) {
      m.box([x - 0.9, x + 0.9, 0, 0.14, -1.6, 1.6], '#b5b1a8', 0.9);
      for (const z of [-1.2, 1.2]) m.box([x - 0.16, x + 0.16, 0.14, 4.1, z - 0.16, z + 0.16], '#e6e4dc', 0.5);
    }
    m.box([-5.4, 5.4, 4.1, 4.8, -3.4, 3.4], WHITE, 0.5);
    m.box([-5.5, 5.5, 4.25, 4.65, -3.5, 3.5], m.b.paint(c, 0.4));
    m.box([-5.3, 5.3, 4.8, 4.9, -3.3, 3.3], '#8f9296', 0.9);
    for (const x of [-3, 0, 3]) for (const z of [-1.6, 1.6]) m.box([x - 0.5, x + 0.5, 4.07, 4.1, z - 0.18, z + 0.18], glow('#fff6df', 1));
  },
  'gas-pump': (m, c) => {
    m.box([-0.45, 0.45, 0, 0.1, -0.25, 0.25], '#8f9296', 0.9);
    m.box([-0.36, 0.36, 0.1, 1.45, -0.2, 0.2], m.b.paint(c, 0.35));
    m.box([-0.4, 0.4, 1.45, 1.7, -0.22, 0.22], WHITE, 0.4);
    for (const s of [-1, 1]) {
      m.box([-0.26, 0.26, 0.95, 1.32, s * 0.2 - 0.012, s * 0.2 + 0.012], DARK, 0.3);
      m.box([-0.2, 0.2, 1.12, 1.26, s * 0.215 - 0.006, s * 0.215 + 0.006], glow('#9fe0c0', 0.8));
      m.rod([s * 0.38, 0.5, 0], [s * 0.42, 1.1, 0], 0.025, RUBBER);
      m.box([s * 0.4 - 0.04, s * 0.4 + 0.04, 1, 1.25, -0.05, 0.1], RUBBER);
    }
  },
  statue: (m, c) => {
    m.box([-0.6, 0.6, 0, 0.25, -1.2, 1.2], '#a39a8c');
    m.box([-0.5, 0.5, 0.25, 1.3, -1.05, 1.05], '#b5ab9b');
    m.box([-0.58, 0.58, 1.3, 1.42, -1.14, 1.14], '#a39a8c');
    m.box([-0.3, 0.3, 0.65, 0.95, 1.05, 1.07], '#c9a13a', 0.4);
    const bronze = m.b.paint(c, 0.4);
    // The horse, with a hoof in the air, and whoever rides it.
    m.ball([0, 2.15, -0.1], [0.27, 0.3, 0.68], bronze);
    for (const [x, z] of [[-0.15, -0.55], [0.15, -0.6], [-0.15, 0.4]] as const) m.rod([x, 2.1, z], [x, 1.42, z], 0.065, bronze);
    m.rod([0.15, 2.05, 0.45], [0.15, 1.95, 0.8], 0.06, bronze);
    m.rod([0.15, 1.95, 0.8], [0.15, 1.65, 0.72], 0.045, bronze);
    m.hull([[[-0.12, 2.2, 0.35], [0.12, 2.2, 0.35], [0.12, 2.4, 0.1], [-0.12, 2.4, 0.1]], [[-0.08, 2.75, 0.8], [0.08, 2.75, 0.8], [0.08, 2.9, 0.62], [-0.08, 2.9, 0.62]]], bronze);
    m.hull([[[-0.08, 2.9, 0.62], [0.08, 2.9, 0.62], [0.08, 2.7, 0.7], [-0.08, 2.7, 0.7]], [[-0.05, 2.7, 1.05], [0.05, 2.7, 1.05], [0.05, 2.58, 1], [-0.05, 2.58, 1]]], bronze);
    m.rod([0, 2.25, -0.72], [0, 1.75, -0.95], 0.05, bronze);
    m.hull([[[-0.17, 2.4, -0.25], [0.17, 2.4, -0.25], [0.17, 2.4, 0.05], [-0.17, 2.4, 0.05]], [[-0.21, 2.95, -0.24], [0.21, 2.95, -0.24], [0.21, 2.95, 0], [-0.21, 2.95, 0]]], bronze);
    m.ball([0, 3.13, -0.1], [0.11, 0.14, 0.12], bronze);
    m.box([-0.24, 0.24, 3.2, 3.24, -0.18, -0.02], bronze);
    for (const s of [-1, 1]) m.rod([s * 0.2, 2.4, 0], [s * 0.3, 1.9, 0.1], 0.07, bronze);
    m.rod([-0.22, 2.85, -0.1], [-0.15, 2.5, 0.25], 0.05, bronze);
    m.rod([0.22, 2.85, -0.1], [0.4, 3.1, 0.35], 0.05, bronze);
    m.rod([0.4, 3.1, 0.35], [0.45, 3.35, 0.95], 0.02, bronze);
  },
  'park-gate': (m, c) => {
    for (const s of [-1, 1]) {
      m.box([s * 2.15 - 0.35, s * 2.15 + 0.35, 0, 0.4, -0.4, 0.4], '#a39a8c');
      m.box([s * 2.15 - 0.28, s * 2.15 + 0.28, 0.4, 2.9, -0.32, 0.32], '#a4553a');
      m.box([s * 2.15 - 0.35, s * 2.15 + 0.35, 2.9, 3.05, -0.4, 0.4], '#a39a8c');
      m.ball([s * 2.15, 3.28, 0], [0.23, 0.23, 0.23], '#a39a8c');
      // The leaves, open against the pillars.
      for (const i of range(5)) m.rod([s * (1.82 - 0.005 * i), 0.1, 0.34 - i * 0.16], [s * (1.82 - 0.005 * i), 2.5, 0.34 - i * 0.16], 0.016, c);
      for (const y of [0.2, 1.3, 2.35]) m.rod([s * 1.81, y, 0.36], [s * 1.81, y, -0.34], 0.022, c);
    }
    for (const i of range(10)) {
      const at = (k: number, r: number): P3 => [-Math.cos((k / 10) * Math.PI) * 1.87, 2.95 + Math.sin((k / 10) * Math.PI) * r, 0];
      for (const r of [0.55, 0.95]) m.rod(at(i, r), at(i + 1, r), 0.03, c);
      if (i) m.rod(at(i, 0.55), at(i, 0.95), 0.018, '#c9a13a');
    }
  },

  // ------------------------------------------------ village
  well: (m, c) => {
    for (const i of range(3)) for (const k of range(12)) {
      const at = (a: number, r: number, y: number): P3 => [Math.cos(((a + i * 0.5) / 12) * TAU) * r, y, Math.sin(((a + i * 0.5) / 12) * TAU) * r];
      const [y0, y1] = [i * 0.3, i * 0.3 + 0.29];
      m.hull([[at(k, 0.82, y0), at(k + 0.94, 0.82, y0), at(k + 0.94, 0.58, y0), at(k, 0.58, y0)], [at(k, 0.82, y1), at(k + 0.94, 0.82, y1), at(k + 0.94, 0.58, y1), at(k, 0.58, y1)]], shade(c, ((k * 5 + i * 3) % 7) * 0.03 - 0.1));
    }
    m.lathe([[0.6, 0.55], [0, 0.56]], water('#3f6f7a', 0.9));
    m.pair([0.66, 0.76, 0.85, 2.1, -0.05, 0.05], WOOD);
    m.rod([-0.72, 1.55, 0], [0.72, 1.55, 0], 0.06, shade(WOOD, -0.15));
    m.rod([0, 1.5, 0.06], [0, 1.15, 0.06], 0.012, '#c2a56b');
    m.lathe([[0.1, 0.9], [0.13, 1.12], [0.12, 1.12], [0.09, 0.92]], shade(WOOD, 0.1), [0, 0, 0.06], 12);
    for (const s of [-1, 1]) m.slab([[0, 2.6], [s * 0.72, 2.02], [s * 0.72, 1.95], [0, 2.52]], -0.85, 0.85, '#a8553a');
  },
  woodpile: (m, c) => {
    for (const i of range(6)) for (const k of range(i % 2 ? 9 : 10)) {
      const x = -0.9 + k * 0.2 + (i % 2 ? 0.1 : 0);
      m.drum([[0, -0.27], [0.1, -0.27], [0.1, 0.27], [0, 0.27]], shade(c, ((k * 7 + i * 5) % 9) * 0.035 - 0.15), [x, 0.11 + i * 0.185, 0], 8);
    }
    m.pair([0.97, 1, 0, 1.25, -0.24, -0.18], '#5b4636');
    m.pair([0.97, 1, 0, 1.25, 0.18, 0.24], '#5b4636');
  },
  'hay-cart': (m, c) => {
    for (const s of [-1, 1]) {
      m.b.wheel(m.p([s * 0.76, 0.52, -0.25]), 0.52, 0.07, shade(c, -0.3), 'x');
      m.b.wheel(m.p([s * 0.76, 0.52, -0.25]), 0.42, 0.085, shade(c, 0.1), 'x');
      m.slab([[-1.1, 0.75], [0.7, 0.75], [0.8, 1.05], [-1.2, 1.05]], s * 0.62 - 0.03, s * 0.62 + 0.03, c);
      m.slab([[0.6, 0.72], [1.6, 0.28], [1.6, 0.2], [0.6, 0.62]], s * 0.45 - 0.035, s * 0.45 + 0.035, shade(c, -0.15));
    }
    m.box([-0.62, 0.62, 0.66, 0.74, -1.1, 0.7], c);
    m.box([-0.6, 0.6, 0.74, 1.02, -1.14, -1.08], c);
    m.rod([-0.78, 0.52, -0.25], [0.78, 0.52, -0.25], 0.05, DARK);
    for (const [x, y, z, r] of [[0, 1.1, -0.2, 0.62], [-0.15, 1.3, -0.55, 0.42], [0.2, 1.28, 0.2, 0.42]] as const) m.ball([x, y, z], [r * 0.95, r * 0.66, r * 1.15], shade('#d2b45a', x), 9);
  },
  anvil: (m, c) => {
    m.lathe([[0.25, 0], [0.24, 0.5], [0, 0.5]], '#6b4f3a', [0, 0, 0], 12);
    m.box([-0.18, 0.18, 0.5, 0.58, -0.13, 0.13], c, 0.4);
    m.box([-0.1, 0.1, 0.58, 0.72, -0.08, 0.08], c, 0.4);
    m.box([-0.22, 0.2, 0.72, 0.88, -0.1, 0.1], c, 0.35);
    m.hull([[[0.2, 0.74, -0.09], [0.2, 0.74, 0.09], [0.2, 0.88, 0.09], [0.2, 0.88, -0.09]], [[0.37, 0.84, -0.015], [0.37, 0.84, 0.015], [0.37, 0.88, 0.015], [0.37, 0.88, -0.015]]], c);
  },
  forge: (m, c) => {
    m.box([-0.9, 0.9, 0, 0.8, -0.5, 0.5], c);
    m.box([-0.8, 0.8, 0.8, 0.9, -0.4, 0.4], DARK);
    for (const i of range(14)) m.ball([-0.45 + ((i * 5) % 9) * 0.11, 0.92, -0.2 + ((i * 7) % 5) * 0.1], [0.07, 0.05, 0.07], i % 2 ? glow('#ff6a1a', 1.5) : DARK, 6);
    m.pair([0.72, 0.9, 0.8, 1.5, -0.5, -0.1], c);
    m.hull([[[-0.9, 1.5, -0.5], [0.9, 1.5, -0.5], [0.9, 1.5, 0.42], [-0.9, 1.5, 0.42]], [[-0.3, 2.3, -0.5], [0.3, 2.3, -0.5], [0.3, 2.3, 0], [-0.3, 2.3, 0]]], shade(c, -0.15));
    m.box([-0.3, 0.3, 2.3, 2.6, -0.5, 0], shade(c, -0.1));
  },
  'gable-roof': (m, c) => {
    // Rows of tiles up each side; underneath there's room. The ridge runs along its depth.
    const n = 7;
    for (const s of [-1, 1]) for (const i of range(n)) {
      const at = (k: number): [number, number] => [s * (4 - (k * 4) / n), 0.1 + (k * 2) / n];
      const [[x0, y0], [x1, y1]] = [at(i), at(i + 1)];
      m.bar([[x0, y0], [x0, y0 + 0.12], [x1, y1 + 0.06], [x1, y1]], -4, 4, shade(c, i % 2 ? 0 : -0.07));
    }
    m.bar([[-0.14, 2.1], [0.14, 2.1], [0.08, 2.2], [-0.08, 2.2]], -4, 4, shade(c, -0.15));
    for (const s of [-1, 1]) {
      const z = s * 3.6;
      // (In low steps, each as wide as the tiles leave at its top.)
      for (const i of range(n * 2)) {
        const y = i / n;
        const w = Math.min(3.75, 4.17 - (2 * (i + 1)) / n);
        m.box([-w, w, y, y + 1 / n + (i === n * 2 - 1 ? 0 : 0.001), z - 0.08, z + 0.08], '#8d6748');
      }
      m.drum([[0, 0], [0.34, 0], [0.34, 0.03]], '#e9e4d8', [0, 0.95, z + (s > 0 ? 0.08 : -0.11)], 16);
      m.drum([[0, 0], [0.25, 0], [0.25, 0.04]], glass('#27465a', 0.95), [0, 0.95, z + (s > 0 ? 0.085 : -0.125)], 16);
    }
  },

  // ------------------------------------------------ hangar
  'plane-cabin': (m, c) => {
    const { half, floor, belly, side, top } = HULL;
    const paint = m.b.paint(c, 0.45);
    const under = '#c3c9c4';
    m.box([-half + 0.02, half - 0.02, 0.74, floor, -6, 6], '#6a6f74', 0.6);
    m.bar([[-1.1, belly], [1.1, belly], [half, 0.74], [-half, 0.74]], -6, 6, under);
    // Sides, with a door ahead and a row of windows.
    const t = 0.12;
    for (const s of [-1, 1]) {
      const wall = (y0: number, y1: number, z0: number, z1: number, col: Paint = paint) => m.box([Math.min(s * half, s * (half - t)), Math.max(s * half, s * (half - t)), y0, y1, z0, z1], col, 0.45);
      wall(0.74, side, 4.9, 6);
      wall(2.95, side, 3.5, 4.9);
      wall(0.74, 1.95, -6, 3.5);
      wall(2.5, side, -6, 3.5);
      // (The last one ends where the door begins.)
      for (const i of range(7)) wall(1.95, 2.5, -6 + i * 1.5, Math.min(3.5, -5.15 + i * 1.5));
      // A stripe along it, and the seats inside.
      m.box([s * (half + 0.006) - 0.006, s * (half + 0.006) + 0.006, 1.5, 1.72, -6, 3.5], '#c8402f', 0.5);
      for (const k of [0, 1]) m.box([Math.min(s * 1.66, s * 1.2), Math.max(s * 1.66, s * 1.2), 1.3, 1.36, -4.6 + k * 4, -1.4 + k * 4], '#b3402f', 0.9);
    }
    const arch: [number, number][] = [[half, side], [1.62, 3.38], [1.2, 3.7], [0.6, 3.86], [0, top], [-0.6, 3.86], [-1.2, 3.7], [-1.62, 3.38], [-half, side]];
    for (const i of range(8)) {
      const [a, b] = [arch[i]!, arch[i + 1]!];
      const inner = ([x, y]: [number, number]): [number, number] => [x * 0.94, y === side ? y : y - 0.13];
      m.bar([a, b, inner(b), inner(a)], -6, 6, paint);
    }
    // What its wheels come out of.
    for (const s of [-1, 1]) {
      m.hull([[0.15, 0.5], [0.05, 1], [0.05, 1], [0.15, 0.5]].map(([, y1], i): P3[] => {
        const z = [-3.4, -2.6, 0.6, 1.6][i]!;
        const y = 0.42 + y1! * 0.75;
        return [[s * (half - 0.05), 0.35, z], [s * (half + 0.14), 0.35, z], [s * (half + 0.14), y, z], [s * (half - 0.05), y + 0.1, z]];
      }), shade(c, -0.1));
      for (const z of [-2, 0]) m.wheel(s * 1.81, z, 0.45, 0.28);
    }
    for (const z of [-3, 0, 3]) m.box([-0.2, 0.2, 3.7, 3.74, z - 0.5, z + 0.5], glow('#ffe9c0', 1.2));
  },
  'plane-nose': (m, c) => {
    const { top, belly } = HULL;
    m.hull([section(-2.2, 1, belly, top), section(-1, 0.98, belly + 0.05, top - 0.03), section(0.2, 0.9, 0.5, top - 0.4), section(1.3, 0.7, 0.72, 2.75), section(1.9, 0.44, 0.95, 2.3)], m.b.paint(c, 0.45));
    m.hull([section(1.9, 0.44, 0.95, 2.3), section(2.15, 0.2, 1.3, 1.95), section(2.2, 0.03, 1.58, 1.65)], DARK);
    // Windscreen, in panes.
    for (const x of [-1.05, -0.36, 0.36, 1.05]) m.hull([[[x - 0.31, 3.02, 0.72], [x + 0.31, 3.02, 0.72], [x + 0.27, 3.58, 0.12], [x - 0.27, 3.58, 0.12]], [[x - 0.31, 2.72, 0.5], [x + 0.31, 2.72, 0.5], [x + 0.27, 3.3, -0.1], [x - 0.27, 3.3, -0.1]]], glass('#1f3a4a', 0.96));
    for (const s of [-1, 1]) m.box([Math.min(s * 1.6, s * 1.79), Math.max(s * 1.6, s * 1.79), 2.5, 3, -1.2, -0.3], glass('#1f3a4a', 0.96));
    for (const x of [-0.2, 0.2]) m.wheel(x, 0, 0.36, 0.2);
    m.rod([0, 0.36, 0], [0, 0.8, 0], 0.08, METAL);
    // Somebody painted a shark's mouth on it.
    for (const s of [-1, 1]) for (const i of range(6)) m.hull([[[s * (1.62 - i * 0.07), 1.5, 0.3 + i * 0.16], [s * (1.62 - i * 0.07), 1.5, 0.44 + i * 0.16], [s * (1.6 - i * 0.07), 1.26, 0.37 + i * 0.16]], [[s * (1.5 - i * 0.07), 1.5, 0.3 + i * 0.16], [s * (1.5 - i * 0.07), 1.5, 0.44 + i * 0.16], [s * (1.48 - i * 0.07), 1.26, 0.37 + i * 0.16]]], WHITE);
  },
  'plane-tail': (m, c) => {
    const paint = m.b.paint(c, 0.45);
    // It thins out upwards: whoever goes up the ramp walks under it.
    const ring = (i: number): P3[] => section([3.8, 2.2, 0.5, -1.4, -2.8, -3.5][i]!, [1, 0.94, 0.76, 0.5, 0.28, 0.08][i]!, [3.02, 3.05, 3.15, 3.3, 3.45, 3.6][i]!, [3.9, 3.9, 3.88, 3.85, 3.82, 3.76][i]!, 16);
    for (const i of range(5)) m.hull([ring(i), ring(i + 1)], paint);
    m.pair([1.68, 1.8, 0.9, 3.05, 3.1, 3.8], paint, 0.45);
    // The fin, in slices, and the tailplane.
    for (const i of range(5)) {
      const lead = (k: number) => 0.6 - k * 0.42;
      const trail = (k: number) => -3.1 - k * 0.14;
      const y = (k: number) => 3.8 + k * 0.44;
      m.slab([[lead(i), y(i)], [trail(i), y(i)], [trail(i + 1), y(i + 1)], [lead(i + 1), y(i + 1)]], -0.1, 0.1, i === 3 ? '#c8402f' : paint);
    }
    for (const s of [-1, 1]) m.hull([[[s * 0.2, 3.62, -1.2], [s * 0.2, 3.62, -3.2], [s * 0.2, 3.8, -3.2], [s * 0.2, 3.8, -1.2]], [[s * 4.5, 3.66, -2.1], [s * 4.5, 3.66, -3.3], [s * 4.5, 3.76, -3.3], [s * 4.5, 3.76, -2.1]]], paint);
  },
  'plane-wing': (m, c) => {
    m.box([-10, 10, 0.06, 0.45, -1.35, 1.2], c, 0.5);
    m.slab([[1.2, 0.45], [1.5, 0.38], [1.7, 0.22], [1.5, 0.08], [1.2, 0.06]], -10, 10, '#7f8a77');
    m.slab([[-1.35, 0.45], [-1.7, 0.34], [-1.7, 0.28], [-1.35, 0.06]], -10, 10, shade(c, -0.12));
    // Where one may step, as on the real ones.
    for (const s of [-1, 1]) m.box([Math.min(s * 2.2, s * 9.9), Math.max(s * 2.2, s * 9.9), 0.45, 0.453, -0.95, -0.9], '#d8a02a');
    for (const s of [-1, 1]) m.box([Math.min(s * 2.2, s * 9.9), Math.max(s * 2.2, s * 9.9), 0.45, 0.453, 0.8, 0.85], '#d8a02a');
  },
  'plane-engine': (m, c) => {
    const y = 1.5;
    m.drum([[0.12, -1.8], [0.34, -1.5], [0.5, -0.6], [0.55, 0.4], [0.5, 1.1], [0.36, 1.3], [0.3, 1.3], [0, 1.28]], m.b.paint(c, 0.45), [0, y, 0], 22);
    m.drum([[0.28, 1.28], [0.24, 1.5], [0.12, 1.68], [0, 1.74]], '#c8402f', [0, y, 0], 16);
    for (const i of range(4)) {
      const a = (i / 4) * TAU;
      const [cx, cy] = [Math.cos(a), Math.sin(a)];
      const q = (r: number, w: number, z: number): P3 => [cx * r - cy * w, y + cy * r + cx * w, z];
      m.hull([[q(0.2, -0.07, 1.46), q(0.2, 0.07, 1.5), q(1.3, 0.11, 1.5), q(1.3, -0.11, 1.46)], [q(0.2, -0.07, 1.42), q(0.2, 0.07, 1.46), q(1.3, 0.11, 1.46), q(1.3, -0.11, 1.42)]], DARK);
      m.hull([[q(1.3, -0.11, 1.46), q(1.3, 0.11, 1.5), q(1.48, 0.06, 1.5), q(1.48, -0.06, 1.46)], [q(1.3, -0.11, 1.42), q(1.3, 0.11, 1.46), q(1.48, 0.06, 1.46), q(1.48, -0.06, 1.42)]], '#f2c230');
    }
    m.pair([0.5, 0.6, y - 0.25, y - 0.1, -1.1, -0.3], DARK);
  },
  airstair: (m, c) => {
    const n = 5;
    for (const i of range(n)) m.box([-0.66, 0.66, 0, ((i + 1) * 0.9) / n - 0.02, 1.1 - ((i + 1) * 2.2) / n, 1.1 - (i * 2.2) / n - 0.01], i % 2 ? '#6a6f74' : '#7a8086', 0.6);
    m.pair([0.66, 0.7, 0, 0.2, -1.1, 1.1], c, 0.5);
  },
  'tow-tug': (m, c) => {
    for (const x of [-0.66, 0.66]) for (const z of [-0.9, 0.9]) m.wheel(x, z, 0.3, 0.22);
    m.box([-0.8, 0.8, 0.3, 0.72, -1.4, 1.4], c, 0.5);
    m.box([-0.78, 0.78, 0.72, 0.92, 0.35, 1.36], shade(c, 0.1), 0.5);
    m.box([-0.5, 0.5, 0.72, 0.85, -0.7, -0.1], DARK, 0.9);
    m.box([-0.5, 0.5, 0.85, 1.25, -0.8, -0.68], DARK, 0.9);
    m.rod([0.25, 0.9, 0.35], [0.25, 1.15, 0.1], 0.02, DARK);
    m.ring([0.25, 1.15, 0.1], 0.16, 0.018, DARK);
    for (const x of [-0.55, 0.55]) m.box([x - 0.12, x + 0.12, 0.5, 0.65, 1.4, 1.42], glow('#fff0c8', 1));
    m.lathe([[0.07, 0], [0.07, 0.12], [0, 0.15]], glow('#ff9a1a', 1.2), [-0.6, 0.92, 0.5]);
    m.box([-0.15, 0.15, 0.35, 0.45, -1.4, -1.25], METAL);
  },
  'fuel-truck': (m, c) => {
    for (const x of [-0.95, 0.95]) for (const z of [-2, -1, 2.05]) m.wheel(x, z, 0.48, 0.3);
    m.box([-0.9, 0.9, 0.55, 0.8, -2.95, 2.6], DARK, 0.6);
    m.hull([[[-1.1, 0.6, 1.3], [1.1, 0.6, 1.3], [1.1, 0.6, 2.98], [-1.1, 0.6, 2.98]], [[-1.1, 1.5, 1.3], [1.1, 1.5, 1.3], [1.1, 1.5, 2.98], [-1.1, 1.5, 2.98]], [[-1, 2.4, 1.35], [1, 2.4, 1.35], [1, 2.4, 2.5], [-1, 2.4, 2.5]]], m.b.paint(c, 0.35));
    m.hull([[[-0.95, 1.55, 2.985], [0.95, 1.55, 2.985], [0.88, 2.28, 2.58], [-0.88, 2.28, 2.58]], [[-0.95, 1.55, 2.9], [0.95, 1.55, 2.9], [0.88, 2.28, 2.5], [-0.88, 2.28, 2.5]]], glass('#1f3a4a', 0.96));
    m.pair([1.05, 1.085, 1.55, 2.2, 1.6, 2.4], glass('#1f3a4a', 0.96));
    for (const x of [-0.8, 0.8]) m.box([x - 0.16, x + 0.16, 0.8, 1, 2.98, 3], glow('#fff0c8', 1));
    m.drum([[0, -2.05], [0.7, -2], [0.95, -1.8], [0.95, 1.8], [0.7, 2], [0, 2.05]], '#e6e4dc', [0, 1.7, -0.85], 24);
    m.pair([0.94, 0.97, 1.5, 1.9, -2.3, 0.6], c, 0.5);
    m.box([-0.35, 0.35, 2.6, 2.7, -1.9, 0.3], METAL, 0.5);
  },
  'tool-cart': (m, c) => {
    for (const x of [-0.32, 0.32]) for (const z of [-0.18, 0.18]) m.b.wheel(m.p([x, 0.06, z]), 0.06, 0.04, RUBBER, 'x');
    m.box([-0.39, 0.39, 0.12, 0.92, -0.23, 0.23], c, 0.4);
    for (const i of range(5)) {
      m.box([-0.36, 0.36, 0.16 + i * 0.15, 0.29 + i * 0.15, 0.23, 0.24], shade(c, 0.12), 0.4);
      m.box([-0.2, 0.2, 0.25 + i * 0.15, 0.27 + i * 0.15, 0.24, 0.25], METAL, 0.3);
    }
    m.box([-0.4, 0.4, 0.92, 0.95, -0.25, 0.25], DARK, 0.9);
    m.rod([-0.25, 0.97, 0.05], [0, 0.97, -0.08], 0.015, METAL);
    m.box([0.1, 0.26, 0.95, 1, -0.05, 0.08], '#f2c230');
  },
  'spare-engine': (m, c) => {
    for (const z of [-0.8, 0.8]) {
      m.pair([0.6, 0.7, 0, 1, z - 0.05, z + 0.05], '#d8a02a', 0.5);
      m.box([-0.7, 0.7, 0.08, 0.18, z - 0.05, z + 0.05], '#d8a02a', 0.5);
    }
    m.pair([0.6, 0.7, 0.08, 0.18, -1.2, 1.2], '#d8a02a', 0.5);
    m.drum([[0.3, -1.4], [0.42, -1], [0.5, -0.4], [0.56, 0.3], [0.62, 0.8], [0.62, 1.3], [0.54, 1.36], [0.5, 1.1]], m.b.paint(c, 0.3), [0, 1.05, 0], 24);
    m.drum([[0.5, 1.08], [0.12, 1.1], [0.1, 1.26], [0, 1.34]], DARK, [0, 1.05, 0], 20);
    for (const i of range(12)) {
      const a = (i / 12) * TAU;
      m.rod([Math.cos(a) * 0.1, 1.05 + Math.sin(a) * 0.1, 1.16], [Math.cos(a) * 0.5, 1.05 + Math.sin(a) * 0.5, 1.16], 0.03, METAL);
    }
    for (const i of range(5)) m.ring([0, 1.05, -0.8 + i * 0.32], 0.5 + i * 0.025, 0.02, i % 2 ? '#b5733a' : DARK, 'z');
  },
};

export const PLACE_MODELS: Record<string, (b: Builder, c: string) => void> = Object.fromEntries(
  PLACE_OBJECTS.map((o) => [o.id, (b: Builder, c: string) => MODELS[o.id]!(new Metres(b, o.size), c)]),
);
