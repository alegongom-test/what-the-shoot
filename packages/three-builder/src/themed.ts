import { BRIDGE } from '@wts/core';
import {
  BufferGeometry, CatmullRomCurve3, ConeGeometry, CylinderGeometry, DoubleSide, Float32BufferAttribute, IcosahedronGeometry, LatheGeometry, MeshStandardMaterial, SphereGeometry, TorusGeometry, TubeGeometry, Vector2, Vector3,
} from 'three';
import { glass, glow, shade, type Builder } from './furniture';

/**
 * Models of core/themed.ts: nature, water, and things of a dock, a market, a castle or a street. Same unit box as the
 * rest (x ∈ [-.5,.5], y ∈ [0,1], z ∈ [-.5,.5], front = +z).
 */
type P3 = [number, number, number];
const METAL = '#9aa1a8';
const DARK = '#1e1f22';
const WHITE = '#f5f3ef';
const RUBBER = '#2a2a2c';
const WOOD = '#8a6a4a';
const BARK = '#6b4f3a';
const TAU = Math.PI * 2;

/** The same numbers every time. */
function dice(seed: number) {
  let s = seed;
  return () => {
    s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff;
    return s / 0x7fffffff;
  };
}
const fit = (b: Builder, g: BufferGeometry) => g.scale(1 / b.s.w, 1 / b.s.h, 1 / b.s.d);
/** A solid of revolution from [radius, height] pairs in metres. */
const lathe = (b: Builder, pts: [number, number][], color: Parameters<Builder['mesh']>[1], x = 0, z = 0, y = 0, seg = 20) =>
  b.mesh(fit(b, new LatheGeometry(pts.map(([r, h]) => new Vector2(Math.max(r, 1e-4), h)), seg).translate(x, y, z)), color, [0, 0, 0]);
/** A tube through some points of the unit box, `r` in metres. */
const tube = (b: Builder, pts: P3[], r: number, color: Parameters<Builder['mesh']>[1], n = 24) =>
  b.mesh(fit(b, new TubeGeometry(new CatmullRomCurve3(pts.map(([x, y, z]) => new Vector3(x * b.s.w, y * b.s.h, z * b.s.d))), n, r, 7)), color, [0, 0, 0]);

/** Triangles without shared corners, so that each face has its own light. */
function faceted(tris: Vector3[]): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(tris.flatMap((v) => [v.x, v.y, v.z]), 3));
  g.setAttribute('uv', new Float32BufferAttribute(tris.flatMap((v) => [v.x, v.z]), 2));
  g.computeVertexNormals();
  return g;
}
/** A stone of flat faces that fills a box of the unit box. */
function stone(b: Builder, seed: number, color: string, [x0, x1, y0, y1, z0, z1]: [number, number, number, number, number, number]) {
  const rnd = dice(seed);
  const src = new IcosahedronGeometry(1, 1).toNonIndexed().getAttribute('position');
  const moved = new Map<string, Vector3>();
  const pts = Array.from({ length: src.count }, (_, i) => {
    const v = new Vector3().fromBufferAttribute(src, i);
    const k = v.toArray().map((n) => n.toFixed(3)).join();
    let m = moved.get(k);
    if (!m) {
      // Boxier than a ball, with a flat base.
      m = v.clone().multiplyScalar((0.82 + rnd() * 0.3) / Math.max(0.72, Math.abs(v.x), Math.abs(v.z), Math.abs(v.y)) ** 0.7);
      moved.set(k, m);
    }
    return m.clone();
  });
  const g = faceted(pts);
  g.computeBoundingBox();
  const { min, max } = g.boundingBox!;
  g.translate(-min.x, -min.y, -min.z).scale((x1 - x0) / (max.x - min.x), (y1 - y0) / (max.y - min.y), (z1 - z0) / (max.z - min.z)).translate(x0, y0, z0);
  g.computeVertexNormals();
  return b.mesh(g, color, [0, 0, 0]);
}

/** Surface of the water: the renderer makes it move (see water.ts there). */
export function water(color: string, opacity = 0.8) {
  const m = new MeshStandardMaterial({ color, transparent: true, opacity, roughness: 0.12, metalness: 0.1, depthWrite: false });
  m.userData.water = true;
  return m;
}
/** A flat patch around the middle; `edge`: how far it gets in each direction, 0…1. */
function patch(b: Builder, y: number, color: Parameters<Builder['mesh']>[1], edge: (a: number) => number, n = 40) {
  const at = (i: number) => {
    const a = (i / n) * TAU;
    const r = 0.5 * edge(a);
    return new Vector3(Math.cos(a) * r, 0, Math.sin(a) * r);
  };
  const m = b.mesh(faceted(Array.from({ length: n }, (_, i) => [new Vector3(), at(i + 1), at(i)]).flat()), color, [0, y, 0]);
  m.castShadow = false;
  return m;
}
/** A flat strip along z between two edges. The ends always are at the same place, so that one goes on where another stops. */
function strip(b: Builder, y: number, color: Parameters<Builder['mesh']>[1], half: number, wave: number, side: number, n = 24) {
  const x = (s: number, t: number) => s * half + wave * Math.sin(t * TAU) * 0.6 + s * wave * Math.sin(t * TAU * 2 + side) * Math.sin(t * Math.PI);
  const p = (s: number, i: number) => new Vector3(x(s, i / n), 0, i / n - 0.5);
  const m = b.mesh(faceted(Array.from({ length: n }, (_, i) => [p(-1, i), p(-1, i + 1), p(1, i), p(1, i), p(-1, i + 1), p(1, i + 1)]).flat()), color, [0, y, 0]);
  m.castShadow = false;
  return m;
}

/** A leaf that arches from a point: in metres, `r` long, `w` wide, going up `up` and hanging down `drop`. */
function frond(b: Builder, at: P3, turn: number, r: number, w: number, up: number, drop: number, color: string, parts = 6) {
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  const p = (t: number, s: number) => {
    const wide = w * Math.sin(Math.PI * Math.min(1, 0.12 + t * 0.88)) * s;
    const l = r * t;
    return new Vector3(at[0] + cos * l - sin * wide, at[1] + up * Math.sin(t * Math.PI * 0.6) - drop * t * t - Math.abs(s) * w * 0.35, at[2] + sin * l + cos * wide);
  };
  const tris: Vector3[] = [];
  for (let i = 0; i < parts; i++) {
    const [a, c] = [i / parts, (i + 1) / parts];
    for (const s of [-1, 1]) tris.push(p(a, 0), p(c, 0), p(c, s), p(a, 0), p(c, s), p(a, s));
  }
  return b.mesh(fit(b, faceted(tris)), new MeshStandardMaterial({ color, roughness: 0.9, side: DoubleSide }), [0, 0, 0]);
}
/** Several geometries in metres as a single part. */
function clump(b: Builder, seed: number, n: number, color: string, blob: (rnd: () => number, i: number) => [P3, P3]) {
  const rnd = dice(seed);
  const tris: Vector3[] = [];
  for (let i = 0; i < n; i++) {
    const [at, size] = blob(rnd, i);
    const src = new IcosahedronGeometry(1, 1).toNonIndexed().getAttribute('position');
    const moved = new Map<string, number>();
    for (let k = 0; k < src.count; k++) {
      const v = new Vector3().fromBufferAttribute(src, k);
      const key = v.toArray().map((x) => x.toFixed(3)).join();
      if (!moved.has(key)) moved.set(key, 0.8 + rnd() * 0.2);
      v.multiplyScalar(moved.get(key)!);
      tris.push(new Vector3(at[0] + v.x * size[0], at[1] + v.y * size[1], at[2] + v.z * size[2]));
    }
  }
  return b.mesh(faceted(tris), color, [0, 0, 0]);
}
/** Blades of grass or thin leaves, from the ground up. */
function blades(b: Builder, seed: number, n: number, color: string, wide: number, lean: number) {
  const rnd = dice(seed);
  const tris: Vector3[] = [];
  for (let i = 0; i < n; i++) {
    const a = rnd() * TAU;
    const r = Math.sqrt(rnd()) * (0.48 - lean * 0.5);
    const [x, z] = [Math.cos(a) * r, Math.sin(a) * r];
    const h = 0.55 + rnd() * 0.44;
    const t = rnd() * TAU;
    const [dx, dz] = [(Math.cos(t) * wide) / b.s.w, (Math.sin(t) * wide) / b.s.d];
    const [lx, lz] = [Math.cos(a) * lean * rnd(), Math.sin(a) * lean * rnd()];
    tris.push(new Vector3(x - dx, 0, z - dz), new Vector3(x + dx, 0, z + dz), new Vector3(x + lx, h, z + lz));
  }
  return b.mesh(faceted(tris), new MeshStandardMaterial({ color, roughness: 0.95, side: DoubleSide }), [0, 0, 0]);
}

/** Spoked or solid wheel, axle along x, metres. */
function wheel(b: Builder, at: P3, r: number, t: number, hub: string) {
  b.metric(new TorusGeometry(r - t / 2, t / 2, 10, 26).rotateY(Math.PI / 2), RUBBER, at, 0.9);
  b.metric(new CylinderGeometry(r * 0.62, r * 0.62, t * 0.5, 18).rotateZ(Math.PI / 2), hub, at, 0.4);
}
const caster = (b: Builder, x: number, z: number, r = 0.05) => b.wheel([x, r / b.s.h, z], r, 0.025, RUBBER, 'x');

/** Rails and rungs of a ladder that stands against the back. */
function ladder(b: Builder, rail: string, rung: string, r: number, step: number, rope: boolean) {
  const { h, d, w } = b.s;
  const z = 0.5 - (r + 0.012) / d;
  const x = 0.5 - r / w;
  for (const s of [-1, 1]) {
    if (rope) b.rod([s * x, 0, z], [s * x, 1, z], r / w, rail);
    else b.box([s * x - r / w, s * x + r / w, 0, 1, z - r / d, z + r / d], rail, 0.45);
  }
  const n = Math.max(2, Math.floor(h / step));
  for (let i = 0; i < n; i++) {
    const y = ((i + 0.6) * step) / h;
    if (rope) b.box([-0.5, 0.5, y - 0.018 / h, y + 0.018 / h, z - 0.024 / d, z + 0.012 / d], rung);
    else b.metric(new CylinderGeometry(0.014, 0.014, w - 2 * r, 8).rotateZ(Math.PI / 2), rung, [0, y, z], 0.4);
  }
  // What holds it to the wall.
  if (!rope) for (const y of [0.08, 0.5, 0.94]) for (const s of [-1, 1]) b.box([s * x - 0.4 * r / w, s * x + 0.4 * r / w, y - 0.01, y + 0.01, -0.5, z], shade(rail, -0.2), 0.5);
}

/** Section of a bridge along z: where its way is at each point, 0…1 of the length. */
const way = (t: number) => BRIDGE.deck * Math.min(1, t / BRIDGE.ramp, (1 - t) / BRIDGE.ramp);

export const THEMED_MODELS: Record<string, (b: Builder, c: string) => void> = {
  // ---- Ways up and across ----
  ramp: (b, c) => {
    const v = (x: number, y: number, z: number) => new Vector3(x, y, z);
    const [a, d] = [-0.5, 0.5];
    b.mesh(faceted([
      v(a, 0, 0.5), v(d, 0, 0.5), v(d, 1, -0.5), v(a, 0, 0.5), v(d, 1, -0.5), v(a, 1, -0.5),
      v(a, 0, 0.5), v(a, 1, -0.5), v(a, 0, -0.5), v(d, 0, 0.5), v(d, 0, -0.5), v(d, 1, -0.5),
      v(a, 0, -0.5), v(a, 1, -0.5), v(d, 1, -0.5), v(a, 0, -0.5), v(d, 1, -0.5), v(d, 0, -0.5),
    ]), c, [0, 0, 0]);
    // Strips not to slip.
    for (let i = 1; i < 16; i++) b.box([-0.42, 0.42, i / 16 - 0.004, i / 16 + 0.006, 0.5 - i / 16 - 0.004, 0.5 - i / 16 + 0.004], shade(c, -0.3), 0.9);
  },
  'wood-ramp': (b, c) => {
    const n = 12;
    for (let i = 0; i < n; i++) {
      const [z1, y0] = [0.5 - i / n, i / n];
      b.beam([0, y0 + 0.004, z1 - 0.004], [0, y0 + 1 / n - 0.004, z1 - 1 / n + 0.004], 1, 0.035, shade(c, i % 2 ? 0 : -0.1));
    }
    for (const x of [-0.42, 0.42]) {
      b.beam([x, 0, 0.46], [x, 0.94, -0.46], 0.06, 0.05, shade(c, -0.25));
      for (const z of [-0.45, -0.1]) b.box([x - 0.035, x + 0.035, 0, 0.46 - z, z - 0.02, z + 0.02], shade(c, -0.25));
    }
    b.box([-0.42, 0.42, 0.3, 0.36, -0.46, -0.44], shade(c, -0.25));
  },
  'wood-bridge': (b, c) => {
    const n = 22;
    for (let i = 0; i < n; i++) {
      const [t0, t1] = [i / n, (i + 1) / n];
      b.beam([0, way(t0) - 0.015, 0.5 - t0 - 0.003], [0, way(t1) - 0.015, 0.5 - t1 + 0.003], 0.94, 0.03, shade(c, (i * 7) % 3 ? -0.04 * (i % 3) : 0.08));
    }
    for (const s of [-1, 1]) {
      const x = s * 0.47;
      const line = (up: number, r: number, col: string) => {
        for (const [a, e] of [[0, BRIDGE.ramp], [BRIDGE.ramp, 1 - BRIDGE.ramp], [1 - BRIDGE.ramp, 1]] as const) b.beam([x, way(a) + up, 0.5 - a], [x, way(e) + up, 0.5 - e], 0.05, r, col);
      };
      line(0.58, 0.05, c);
      line(0.32, 0.035, shade(c, -0.12));
      line(0.012, 0.06, shade(c, -0.25));
      for (const t of [0.01, BRIDGE.ramp, 0.5, 1 - BRIDGE.ramp, 0.99]) b.box([x - 0.03, x + 0.03, 0, Math.min(1, way(t) + 0.62), 0.5 - t - 0.012, 0.5 - t + 0.012], shade(c, -0.2));
    }
  },
  'stone-bridge': (b, c) => {
    // A block for each stretch, with an arch drawn in the dark.
    const n = 14;
    for (let i = 0; i < n; i++) {
      const [t0, t1] = [i / n, (i + 1) / n];
      const y = way((t0 + t1) / 2);
      b.box([-0.5, 0.5, 0, Math.max(0.03, y - 0.03), 0.5 - t1, 0.5 - t0], shade(c, i % 2 ? -0.05 : -0.1), 0.95);
      b.beam([0, way(t0) - 0.012, 0.5 - t0], [0, way(t1) - 0.012, 0.5 - t1], 0.92, 0.024, shade(c, i % 2 ? 0.12 : 0.06), 0.95);
      for (const s of [-1, 1]) b.box([s * 0.46 - 0.04, s * 0.46 + 0.04, y - 0.02, Math.min(1, y + 0.52 + (i % 2) * 0.05), 0.5 - t1, 0.5 - t0], shade(c, i % 3 ? 0 : -0.07), 0.95);
    }
    for (const s of [-1, 1]) {
      const arch = b.mesh(new CylinderGeometry(0.17, 0.17, 0.01, 24, 1, false, 0, Math.PI).rotateZ(Math.PI / 2), '#22201d', [s * 0.501, 0, 0]);
      arch.scale.y = 1.5;
      arch.position.y = 0;
      arch.castShadow = false;
    }
  },
  'wall-ladder': (b, c) => ladder(b, c, shade(c, -0.15), 0.022, 0.3, false),
  'tree-ladder': (b, c) => {
    ladder(b, '#c2a56b', c, 0.014, 0.32, true);
    for (const x of [-0.45, 0.45]) b.box([x - 0.03, x + 0.03, 0.97, 1, -0.5, 0.45], '#c2a56b');
  },

  // ---- Water ----
  puddle: (b, c) => {
    patch(b, 0.35, new MeshStandardMaterial({ color: '#2b2f33', transparent: true, opacity: 0.35, roughness: 0.3, depthWrite: false }), (a) => 0.93 + 0.05 * Math.sin(3 * a + 1) + 0.02 * Math.sin(7 * a));
    patch(b, 0.9, water(c, 0.75), (a) => 0.84 + 0.08 * Math.sin(3 * a + 1) + 0.04 * Math.sin(5 * a));
  },
  pond: (b, c) => {
    patch(b, 0.3, '#6b6048', (a) => 0.94 + 0.04 * Math.sin(3 * a) + 0.02 * Math.sin(5 * a));
    patch(b, 0.7, water(c), (a) => 0.86 + 0.05 * Math.sin(3 * a) + 0.03 * Math.sin(5 * a));
    for (const [x, z, r] of [[-0.2, 0.15, 0.2], [-0.12, 0.05, 0.14], [0.22, -0.2, 0.18]] as const) b.metric(new CylinderGeometry(r, r, 0.006, 14, 1, false, 0.3, 5.7), '#5b8a3c', [x, 0.92, z], 0.8).castShadow = false;
  },
  stream: (b, c) => {
    strip(b, 0.3, '#6b6048', 0.44, 0.06, 1);
    strip(b, 0.9, water(c), 0.37, 0.06, 2);
  },
  moat: (b, c) => {
    strip(b, 0.2, '#4d5442', 0.5, 0, 0, 4);
    strip(b, 0.9, water(c, 0.88), 0.5, 0, 0, 4);
  },
  'wet-ground': (b, c) => {
    const m = new MeshStandardMaterial({ color: c, transparent: true, opacity: 0.38, roughness: 0.08, metalness: 0.15, depthWrite: false });
    patch(b, 0.3, m, (a) => 0.7 + 0.08 * Math.sin(3 * a));
    patch(b, 0.9, m, (a) => 0.86 + 0.08 * Math.sin(2 * a + 1) + 0.05 * Math.sin(5 * a));
  },

  // ---- Plants and rocks ----
  bush: (b, c) => {
    [c, shade(c, 0.12), shade(c, -0.15)].forEach((col, k) =>
      clump(b, 11 + k * 7, 4, col, (r, i) => {
        const a = ((i + k / 3) / 4) * TAU;
        return [[Math.cos(a) * 0.2, 0.36 + r() * 0.3, Math.sin(a) * 0.2], [0.24 + r() * 0.05, 0.3, 0.24 + r() * 0.05]];
      }),
    );
  },
  fern: (b, c) => {
    for (let i = 0; i < 11; i++) frond(b, [0, 0.04, 0], (i / 11) * TAU + (i % 2) * 0.2, 0.42 + (i % 3) * 0.035, 0.075, 0.34 + (i % 3) * 0.1, 0.1 + (i % 2) * 0.12, shade(c, (i % 3) * 0.08 - 0.08), 5);
    for (let i = 0; i < 5; i++) frond(b, [0, 0.05, 0], (i / 5) * TAU + 0.4, 0.2, 0.05, 0.5, 0.05, shade(c, 0.14), 4);
  },
  'tall-grass': (b, c) => {
    blades(b, 3, 70, c, 0.018, 0.16);
    blades(b, 8, 60, shade(c, -0.18), 0.02, 0.2);
    blades(b, 21, 40, shade(c, 0.2), 0.014, 0.12);
  },
  bamboo: (b, c) => {
    const rnd = dice(5);
    for (let i = 0; i < 13; i++) {
      const [x, z] = [(rnd() - 0.5) * 0.56, (rnd() - 0.5) * 0.44];
      const h = 0.72 + rnd() * 0.26;
      const lean = (rnd() - 0.5) * 0.12;
      b.metric(new CylinderGeometry(0.022, 0.028, h * b.s.h, 7), shade(c, (rnd() - 0.5) * 0.3), [x, h / 2, z]);
      for (let k = 0; k < 4; k++) frond(b, [(x + lean * 0.3) * b.s.w, (0.45 + k * 0.14) * h * b.s.h, z * b.s.d], rnd() * TAU, Math.min(0.32, (0.5 - Math.abs(z)) * b.s.d + 0.05), 0.035, 0.08, 0.14, shade('#5f8a3a', rnd() * 0.2), 3);
    }
    for (const x of [-0.44, 0.44]) b.metric(new CylinderGeometry(0.018, 0.024, 0.6 * b.s.h, 7), c, [x, 0.3, 0]);
  },
  palm: (b, c) => {
    tube(b, [[0, 0, 0], [0.02, 0.25, 0.01], [0.05, 0.55, 0], [0.03, 0.86, 0]], 0.13, BARK);
    for (let i = 0; i < 6; i++) b.metric(new TorusGeometry(0.135, 0.018, 6, 14).rotateX(Math.PI / 2), shade(BARK, -0.2), [0.01 + Math.sin(i / 2.2) * 0.035, 0.08 + i * 0.13, 0.004]);
    for (let i = 0; i < 13; i++) frond(b, [0.03 * b.s.w, 0.86 * b.s.h, 0], (i / 13) * TAU, 1.42, 0.24, 0.55 + (i % 3) * 0.12, 0.5 + (i % 2) * 0.75, shade(c, (i % 3) * 0.08 - 0.1), 7);
    for (const [x, z] of [[0.07, 0.03], [-0.01, 0.04], [0.03, -0.05]] as const) b.metric(new SphereGeometry(0.1, 10, 8), '#5b4027', [x, 0.84, z]);
  },
  'jungle-tree': (b, c) => {
    lathe(b, [[0.42, 0], [0.33, 0.5], [0.28, 2.2], [0.2, 4.4]], BARK, 0, 0, 0, 9);
    for (let i = 0; i < 6; i++) {
      // Roots like walls, and branches.
      const a = (i / 6) * TAU + 0.3;
      b.rod([Math.cos(a) * 0.05, 0.16, Math.sin(a) * 0.05], [Math.cos(a) * 0.16, 0, Math.sin(a) * 0.16], 0.02, shade(BARK, -0.12));
      if (i % 2) b.rod([0, 0.52, 0], [Math.cos(a) * 0.26, 0.72, Math.sin(a) * 0.26], 0.014, BARK);
    }
    [c, shade(c, 0.12), shade(c, -0.14)].forEach((col, k) =>
      clump(b, 31 + k * 5, 4, col, (r, i) => {
        const a = ((i + k / 3) / 4) * TAU;
        const far = i === 0 ? 0.05 : 0.25;
        return [[Math.cos(a) * far, 0.72 + r() * 0.1 + (i === 0 ? 0.1 : 0), Math.sin(a) * far], [0.24, 0.12 + r() * 0.03, 0.24]];
      }),
    );
    for (const [x, z, y] of [[0.28, 0.1, 0.36], [-0.2, 0.24, 0.42], [-0.1, -0.3, 0.32], [0.18, -0.24, 0.45]] as const) tube(b, [[x, 0.68, z], [x * 1.03, (0.68 + y) / 2, z], [x, y, z * 1.02]], 0.02, '#4a6a30', 8);
  },
  mangrove: (b, c) => {
    b.cyl(0, 0, 0.05, 0.3, 0.68, BARK, 0.035);
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * TAU;
      const r = 0.3 + (i % 3) * 0.05;
      tube(b, [[0, 0.42, 0], [Math.cos(a) * r * 0.6, 0.32, Math.sin(a) * r * 0.6], [Math.cos(a) * r, 0, Math.sin(a) * r]], 0.045, shade(BARK, (i % 3) * 0.06 - 0.1), 10);
    }
    [c, shade(c, 0.14)].forEach((col, k) =>
      clump(b, 47 + k * 9, 5, col, (r, i) => {
        const a = ((i + k / 2) / 5) * TAU;
        return [[Math.cos(a) * 0.24, 0.72 + r() * 0.1, Math.sin(a) * 0.24], [0.24, 0.17, 0.24]];
      }),
    );
  },
  'fallen-log': (b, c) => {
    b.mesh(new CylinderGeometry(0.44, 0.48, 1, 11).rotateZ(Math.PI / 2), c, [0, 0.46, 0]);
    for (const s of [-1, 1]) b.mesh(new CylinderGeometry(0.4, 0.4, 0.006, 11).rotateZ(Math.PI / 2), '#b9965f', [s * 0.499, 0.46, 0]);
    b.rod([0.2, 0.7, 0.1], [0.26, 0.99, 0.3], 0.03, c);
    clump(b, 9, 5, '#5b7a35', (r, i) => [[-0.36 + i * 0.17, 0.86, (r() - 0.5) * 0.3], [0.08, 0.09, 0.2]]);
  },
  stump: (b, c) => {
    b.cyl(0, 0, 0.44, 0, 0.94, c, 0.38);
    b.cyl(0, 0, 0.35, 0.94, 1, '#b9965f');
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU;
      b.rod([Math.cos(a) * 0.3, 0.3, Math.sin(a) * 0.3], [Math.cos(a) * 0.46, 0.04, Math.sin(a) * 0.46], 0.07, shade(c, -0.1));
    }
  },
  'rock-small': (b, c) => {
    stone(b, 4, c, [-0.5, 0.36, 0, 1, -0.5, 0.42]);
    stone(b, 15, shade(c, -0.1), [0.12, 0.5, 0, 0.6, 0.05, 0.5]);
  },
  rock: (b, c) => {
    stone(b, 7, c, [-0.48, 0.44, 0, 1, -0.5, 0.46]);
    stone(b, 23, shade(c, -0.1), [0.1, 0.5, 0, 0.46, 0, 0.5]);
  },
  boulder: (b, c) => {
    stone(b, 19, c, [-0.5, 0.42, 0, 1, -0.5, 0.46]);
    stone(b, 5, shade(c, -0.08), [0, 0.5, 0, 0.62, -0.1, 0.5]);
    stone(b, 12, shade(c, 0.06), [-0.5, -0.1, 0, 0.38, 0.05, 0.5]);
  },
  'hay-bale': (b, c) => {
    b.box([-0.5, 0.5, 0, 0.98, -0.48, 0.48], c, 0.95);
    for (const x of [-0.25, 0.25]) b.box([x - 0.01, x + 0.01, 0, 1, -0.5, 0.5], '#8a5a2e');
    const rnd = dice(3);
    for (let i = 0; i < 10; i++) b.box([-0.45 + rnd() * 0.7, -0.2 + rnd() * 0.6, i / 11, i / 11 + 0.012, 0.48, 0.5], shade(c, rnd() > 0.5 ? -0.2 : 0.2), 0.95);
  },

  // ---- Street, dock and warehouse ----
  motorbike: (b, c) => {
    wheel(b, [0, 0.28, 0.335], 0.31, 0.11, METAL);
    wheel(b, [0, 0.28, -0.335], 0.31, 0.14, METAL);
    b.box([-0.16, 0.16, 0.24, 0.5, -0.14, 0.16], '#4a4f55', 0.4);
    b.mesh(fit(b, new SphereGeometry(1, 18, 12).scale(0.15, 0.13, 0.27)), c, [0, 0.66, 0.06]);
    b.box([-0.17, 0.17, 0.6, 0.68, -0.33, -0.07], RUBBER, 0.9);
    b.box([-0.12, 0.12, 0.62, 0.74, -0.45, -0.31], c, 0.4);
    b.box([-0.08, 0.08, 0.66, 0.7, -0.47, -0.45], glow('#d8322b', 0.6));
    for (const s of [-1, 1]) {
      b.rod([s * 0.13, 0.28, 0.335], [s * 0.13, 0.84, 0.21], 0.035, METAL);
      b.rod([s * 0.12, 0.28, -0.335], [s * 0.12, 0.42, -0.05], 0.035, DARK);
      b.rod([s * 0.1, 0.86, 0.2], [s * 0.48, 0.92, 0.13], 0.025, DARK);
      b.rod([s * 0.36, 0.92, 0.14], [s * 0.44, 1, 0.15], 0.012, DARK);
    }
    b.rod([0.23, 0.26, 0.08], [0.23, 0.32, -0.42], 0.05, METAL);
    b.metric(new SphereGeometry(0.1, 14, 10), glow('#f4efd8', 0.4), [0, 0.8, 0.26]);
    b.rod([-0.12, 0.24, -0.02], [-0.3, 0.01, 0], 0.02, DARK);
  },
  moped: (b, c) => {
    wheel(b, [0, 0.19, 0.36], 0.21, 0.09, WHITE);
    wheel(b, [0, 0.19, -0.3], 0.21, 0.1, WHITE);
    b.mesh(fit(b, new SphereGeometry(1, 18, 12).scale(0.2, 0.22, 0.4)), c, [0, 0.42, -0.25]);
    b.box([-0.28, 0.28, 0.2, 0.25, -0.14, 0.24], shade(c, -0.15), 0.5);
    b.beam([0, 0.22, 0.24], [0, 0.82, 0.18], 0.62, 0.05, c, 0.4);
    b.box([-0.2, 0.2, 0.6, 0.68, -0.4, 0], '#6b4a2e', 0.8);
    b.rod([0, 0.19, 0.36], [0, 0.88, 0.2], 0.05, METAL);
    b.rod([-0.48, 0.92, 0.14], [0.48, 0.92, 0.14], 0.03, DARK);
    b.metric(new SphereGeometry(0.075, 14, 10), glow('#f4efd8', 0.4), [0, 0.88, 0.22]);
    b.mesh(fit(b, new SphereGeometry(1, 14, 8, 0, TAU, 0, Math.PI / 2).scale(0.09, 0.1, 0.23)), c, [0, 0.29, 0.36]);
    for (const s of [-1, 1]) b.rod([s * 0.4, 0.92, 0.15], [s * 0.46, 1, 0.17], 0.012, METAL);
  },
  'street-lamp': (b, c) => {
    lathe(b, [[0.2, 0], [0.2, 0.08], [0.12, 0.16], [0.09, 0.5], [0.05, 0.6], [0.04, 3], [0.08, 3.04], [0.08, 3.08]], c);
    lathe(b, [[0.09, 3.08], [0.17, 3.4]], glow('#ffe3a8', 1.1), 0, 0, 0, 6);
    lathe(b, [[0.21, 3.4], [0.12, 3.5], [0.03, 3.55], [0.015, 3.6]], c, 0, 0, 0, 6);
    for (const y of [0.25, 1.9]) lathe(b, [[0.05, y], [0.075, y + 0.03], [0.05, y + 0.06]], c);
  },
  'park-bench': (b, c) => {
    for (const x of [-0.42, 0.42]) {
      b.box([x - 0.02, x + 0.02, 0, 0.5, 0.32, 0.42], DARK, 0.5);
      b.beam([x, 0, -0.42], [x, 1, -0.44], 0.035, 0.09, DARK);
      b.box([x - 0.02, x + 0.02, 0.44, 0.5, -0.4, 0.45], DARK, 0.5);
    }
    for (let i = 0; i < 4; i++) b.box([-0.5, 0.5, 0.5, 0.54, -0.33 + i * 0.21, -0.17 + i * 0.21], shade(c, i % 2 ? 0 : 0.06));
    for (let i = 0; i < 3; i++) b.box([-0.5, 0.5, 0.63 + i * 0.13, 0.73 + i * 0.13, -0.4, -0.35], shade(c, i % 2 ? 0 : 0.06));
  },
  fountain: (b, c) => {
    lathe(b, [[1.08, 0], [1.1, 0.06], [1.02, 0.1], [1.02, 0.4], [1.1, 0.44], [1.1, 0.52], [0.94, 0.52], [0.94, 0.3], [0, 0.3]], c, 0, 0, 0, 8);
    b.cyl(0, 0, 0.42, 0.24, 0.255, water('#6fa3ad', 0.85)).castShadow = false;
    lathe(b, [[0.22, 0.3], [0.14, 0.5], [0.12, 0.95], [0.5, 1.1], [0.54, 1.2], [0.46, 1.2], [0.1, 1.12], [0.09, 1.4], [0.13, 1.5], [0.08, 1.66], [0, 1.7]], c, 0, 0, 0, 12);
    b.cyl(0, 0, 0.2, 0.68, 0.69, water('#6fa3ad', 0.85)).castShadow = false;
  },
  'hand-truck': (b, c) => {
    for (const s of [-1, 1]) {
      b.rod([s * 0.32, 0.06, -0.1], [s * 0.32, 0.92, -0.32], 0.04, c);
      b.rod([s * 0.32, 0.92, -0.32], [s * 0.32, 0.98, -0.46], 0.045, RUBBER);
      b.wheel([s * 0.42, 0.1, -0.22], 0.12, 0.05, RUBBER, 'x');
    }
    for (const y of [0.2, 0.45, 0.7]) b.rod([-0.32, y, -0.14 - y * 0.22], [0.32, y, -0.14 - y * 0.22], 0.03, c);
    b.box([-0.42, 0.42, 0, 0.02, -0.1, 0.5], METAL, 0.4);
  },
  wheelbarrow: (b, c) => {
    b.wheel([0, 0.28, 0.36], 0.18, 0.07, RUBBER, 'x');
    b.box([-0.4, 0.4, 0.5, 0.56, -0.16, 0.24], shade(c, -0.15), 0.5);
    b.beam([0, 0.52, 0.24], [0, 0.98, 0.38], 0.86, 0.04, c, 0.5);
    b.beam([0, 0.52, -0.16], [0, 0.98, -0.24], 0.86, 0.04, c, 0.5);
    for (const s of [-1, 1]) {
      b.beam([s * 0.44, 0.5, 0.3], [s * 0.44, 0.98, 0.3], 0.04, 0.02, c);
      b.box([s * 0.46 - 0.03, s * 0.46 + 0.03, 0.52, 0.97, -0.2, 0.34], c, 0.5);
      b.rod([s * 0.12, 0.28, 0.38], [s * 0.36, 0.56, -0.48], 0.025, WOOD);
      b.rod([s * 0.32, 0.5, -0.16], [s * 0.36, 0, -0.2], 0.025, DARK);
    }
  },
  lifebuoy: (b, c) => {
    b.metric(new TorusGeometry(0.28, 0.072, 12, 32), c, [0, 0.5, 0], 0.5);
    for (let i = 0; i < 4; i++) b.metric(new TorusGeometry(0.28, 0.077, 12, 6, 0.4).rotateZ((i * Math.PI) / 2 + 0.6), WHITE, [0, 0.5, 0], 0.5);
    b.metric(new TorusGeometry(0.345, 0.01, 6, 30), '#d9cdb0', [0, 0.5, 0.1]);
    b.box([-0.05, 0.05, 0.8, 0.98, -0.5, -0.2], METAL);
  },
  anchor: (b, c) => {
    b.beam([0, 0.08, 0], [0, 0.86, 0], 0.09, 0.3, c, 0.6);
    b.metric(new TorusGeometry(0.075, 0.022, 8, 18), c, [0, 0.93, 0]);
    b.rod([-0.26, 0.74, 0], [0.26, 0.74, 0], 0.035, c);
    for (const s of [-1, 1]) {
      tube(b, [[0, 0.07, 0], [s * 0.22, 0.09, 0], [s * 0.38, 0.22, 0], [s * 0.44, 0.38, 0]], 0.05, c, 12);
      b.mesh(fit(b, new ConeGeometry(0.11, 0.24, 4).rotateZ(s * 0.35)), c, [s * 0.41, 0.36, 0]);
      b.metric(new SphereGeometry(0.045, 10, 8), c, [s * 0.26, 0.74, 0]);
    }
    b.box([-0.2, 0.2, 0, 0.06, -0.5, 0.5], shade(c, -0.2));
  },
  'rope-coil': (b, c) => {
    for (let i = 0; i < 5; i++) b.metric(new TorusGeometry(0.29 - (i % 2) * 0.012, 0.034, 8, 28).rotateX(Math.PI / 2), shade(c, i % 2 ? -0.1 : 0), [0, (0.034 + i * 0.058) / b.s.h, 0], 0.95);
    tube(b, [[0.38, 0.86, 0], [0.2, 0.92, 0.2], [0, 0.5, 0.1], [-0.15, 0.1, 0.05]], 0.03, c, 14);
  },
  bollard: (b, c) => lathe(b, [[0.22, 0], [0.22, 0.05], [0.13, 0.08], [0.11, 0.3], [0.15, 0.38], [0.21, 0.43], [0.2, 0.5], [0.1, 0.55], [0, 0.55]], b.paint(c, 0.45)),
  'fishing-net': (b, c) => {
    for (const [y, dx] of [[0, 0], [0.5, 0.05]] as const) {
      for (const e of [-1, 1]) for (const z of [-0.44, 0.44]) b.rod([-0.46 + dx * (e > 0 ? 1 : 1), y + (e > 0 ? 0.45 : 0.03), z], [0.42 + dx, y + (e > 0 ? 0.45 : 0.03), z], 0.02, WOOD);
      for (const x of [-0.44, -0.02, 0.4]) {
        for (const z of [-0.44, 0.44]) b.rod([x + dx, y + 0.02, z], [x + dx, y + 0.46, z], 0.02, WOOD);
        b.rod([x + dx, y + 0.45, -0.44], [x + dx, y + 0.45, 0.44], 0.02, WOOD);
      }
      b.box([-0.43 + dx, 0.39 + dx, y + 0.03, y + 0.44, -0.42, 0.42], glass(c, 0.45));
    }
    b.metric(new SphereGeometry(0.09, 12, 10), '#e8622a', [-0.2, 0.62, 0.3]);
  },

  // ---- Shops and offices ----
  'shopping-cart': (b, c) => {
    const wire = b.paint(c, 0.3);
    const [y0, y1] = [0.42, 0.86];
    // Basket: narrower at the front and at the bottom.
    for (let i = 0; i <= 4; i++) {
      const y = y0 + ((y1 - y0) * i) / 4;
      const g = i * 0.015;
      for (const s of [-1, 1]) b.rod([s * (0.36 + g), y, 0.42 + g], [s * (0.42 + g), y, -0.3], 0.016, wire);
      b.rod([-0.36 - g, y, 0.42 + g], [0.36 + g, y, 0.42 + g], 0.016, wire);
      b.rod([-0.42 - g, y, -0.3], [0.42 + g, y, -0.3], 0.016, wire);
    }
    for (let i = 0; i <= 6; i++) {
      const z = -0.3 + i * 0.12;
      for (const s of [-1, 1]) b.rod([s * (0.42 - i * 0.01), y0, z], [s * (0.48 - i * 0.01), y1, z], 0.01, wire);
      b.rod([-0.42 + i * 0.01, y0, z], [0.42 - i * 0.01, y0, z], 0.01, wire);
    }
    for (let i = -2; i <= 2; i++) b.rod([i * 0.16, y0, 0.42], [i * 0.17, y1, 0.48], 0.01, wire);
    for (const s of [-1, 1]) {
      b.rod([s * 0.42, 0.12, 0.36], [s * 0.42, 0.14, -0.36], 0.025, wire);
      b.rod([s * 0.42, 0.14, -0.36], [s * 0.46, 0.95, -0.44], 0.025, wire);
      for (const z of [-0.36, 0.36]) caster(b, s * 0.42, z, 0.06);
    }
    b.rod([-0.48, 0.96, -0.46], [0.48, 0.96, -0.46], 0.035, '#c8202f');
  },
  pram: (b, c) => {
    for (const s of [-1, 1]) {
      wheel(b, [s * 0.42, 0.14, 0.34], 0.13, 0.04, METAL);
      wheel(b, [s * 0.42, 0.16, -0.32], 0.16, 0.04, METAL);
      b.rod([s * 0.38, 0.16, -0.3], [s * 0.36, 0.6, 0.12], 0.025, METAL);
      b.rod([s * 0.38, 0.14, 0.34], [s * 0.36, 0.94, -0.44], 0.025, METAL);
    }
    b.rod([-0.38, 0.95, -0.46], [0.38, 0.95, -0.46], 0.035, RUBBER);
    b.mesh(fit(b, new SphereGeometry(1, 20, 12, 0, TAU, Math.PI / 2, Math.PI / 2).scale(0.2, 0.25, 0.38)), c, [0, 0.68, 0.06]);
    b.box([-0.34, 0.34, 0.64, 0.68, -0.28, 0.42], WHITE, 0.95);
    b.mesh(fit(b, new SphereGeometry(1, 20, 12, Math.PI, Math.PI, 0, Math.PI / 2).scale(0.205, 0.32, 0.26)), new MeshStandardMaterial({ color: shade(c, -0.15), roughness: 0.95, side: DoubleSide }), [0, 0.68, -0.04]);
    b.box([-0.34, 0.34, 0.24, 0.27, -0.2, 0.2], DARK);
  },
  'shelf-cart': (b, c) => {
    for (const x of [-0.46, 0.46]) for (const z of [-0.42, 0.42]) {
      b.rod([x, 0.09, z], [x, 1, z], 0.018, c);
      caster(b, x, z * 0.95, 0.055);
    }
    for (const y of [0.12, 0.5, 0.86]) {
      b.box([-0.48, 0.48, y, y + 0.025, -0.45, 0.45], c, 0.4);
      for (const z of [-0.45, 0.45]) b.rod([-0.46, y + 0.1, z], [0.46, y + 0.1, z], 0.01, c);
    }
    b.box([-0.42, -0.05, 0.145, 0.36, -0.34, 0.34], '#b98f5f', 0.95);
    b.box([0.02, 0.4, 0.145, 0.3, -0.3, 0.32], '#34608a', 0.7);
    b.box([-0.38, 0.1, 0.525, 0.72, -0.34, 0.3], '#a9824f', 0.95);
    b.box([0.16, 0.42, 0.525, 0.68, -0.3, 0.3], '#c9992e', 0.7);
  },
  'fruit-crate': (b, c) => {
    b.box([-0.48, 0.48, 0, 0.06, -0.47, 0.47], shade(c, -0.15));
    for (const s of [-1, 1]) {
      for (const y of [0.08, 0.42]) {
        b.box([-0.5, 0.5, y, y + 0.26, s * 0.485 - 0.015, s * 0.485 + 0.015], c);
        b.box([s * 0.49 - 0.01, s * 0.49 + 0.01, y, y + 0.26, -0.47, 0.47], c);
      }
      for (const z of [-0.44, 0.44]) b.box([s * 0.455 - 0.025, s * 0.455 + 0.025, 0.06, 0.74, z - 0.03, z + 0.03], shade(c, -0.2));
    }
    b.box([-0.46, 0.46, 0.06, 0.5, -0.45, 0.45], '#7a4a22', 0.95);
    const rnd = dice(6);
    ['#d8792a', '#c8322b', '#7fa63a'].forEach((col, k) =>
      clump(b, 60 + k, 6, col, (_, i) => [[-0.36 + ((i * 3 + k) % 6) * 0.144, 0.66 + rnd() * 0.16, -0.3 + Math.floor((i * 3 + k) / 6) * 0.3], [0.075, 0.14, 0.11]]),
    );
  },
  'market-stall': (b, c) => {
    for (const x of [-0.46, 0.46]) {
      b.box([x - 0.018, x + 0.018, 0, 0.98, -0.47, -0.42], WOOD);
      b.box([x - 0.018, x + 0.018, 0, 0.84, 0.36, 0.41], WOOD);
    }
    b.box([-0.48, 0.48, 0.34, 0.37, -0.36, 0.38], WOOD);
    b.box([-0.47, 0.47, 0.04, 0.34, 0.32, 0.35], shade(WOOD, 0.15));
    b.box([-0.47, 0.47, 0.12, 0.14, -0.34, 0.3], shade(WOOD, -0.1));
    // Striped awning, with its edge hanging.
    const n = 8;
    for (let i = 0; i < n; i++) {
      const x = -0.5 + (i + 0.5) / n;
      const col = i % 2 ? WHITE : c;
      b.beam([x, 0.985, -0.48], [x, 0.84, 0.49], 1 / n, 0.02, col, 0.95);
      b.box([x - 0.5 / n, x + 0.5 / n, 0.77, 0.84, 0.485, 0.495], col, 0.95);
    }
    const rnd = dice(2);
    [['#c8322b', -0.33], ['#e0a01e', -0.11], ['#7fa63a', 0.11], ['#8a4a8c', 0.33]].forEach(([col, x], k) => {
      b.box([(x as number) - 0.1, (x as number) + 0.1, 0.37, 0.4, -0.3, 0.32], '#c79a5e');
      clump(b, 70 + k, 9, col as string, (_, i) => [[(x as number) + ((i % 3) - 1) * 0.062, 0.415 + rnd() * 0.02, -0.18 + Math.floor(i / 3) * 0.19], [0.034, 0.03, 0.07]]);
    });
  },
  'cash-register': (b, c) => {
    b.box([-0.5, 0.5, 0, 0.32, -0.5, 0.5], shade(c, -0.2), 0.5);
    b.box([-0.46, 0.46, 0.06, 0.27, 0.49, 0.5], METAL, 0.4);
    b.beam([0, 0.36, 0.42], [0, 0.62, -0.3], 0.9, 0.12, c, 0.5);
    for (let i = 0; i < 4; i++) for (let k = 0; k < 3; k++) b.box([-0.38 + k * 0.14, -0.28 + k * 0.14, 0.45 + i * 0.05, 0.49 + i * 0.05, 0.24 - i * 0.14, 0.33 - i * 0.14], k === 2 ? '#4a8a4a' : WHITE);
    b.rod([0.1, 0.55, -0.3], [0.1, 0.8, -0.3], 0.03, DARK);
    b.box([-0.25, 0.45, 0.74, 1, -0.36, -0.28], DARK);
    b.box([-0.2, 0.4, 0.8, 0.95, -0.28, -0.27], glow('#7fe08a', 0.7));
  },
  photocopier: (b, c) => {
    b.box([-0.5, 0.5, 0.03, 0.78, -0.5, 0.46], c, 0.5);
    for (const y of [0.1, 0.27, 0.44]) {
      b.box([-0.46, 0.46, y, y + 0.14, 0.46, 0.48], shade(c, -0.12), 0.5);
      b.box([-0.12, 0.12, y + 0.09, y + 0.11, 0.48, 0.5], DARK);
    }
    b.box([-0.42, 0.3, 0.64, 0.74, 0.2, 0.47], DARK);
    b.box([-0.38, 0.2, 0.66, 0.67, 0.2, 0.49], WHITE);
    b.box([-0.5, 0.5, 0.78, 0.84, -0.5, 0.5], shade(c, -0.25), 0.5);
    b.box([-0.48, 0.3, 0.84, 0.95, -0.48, 0.36], c, 0.5);
    b.beam([0.4, 0.86, 0.4], [0.4, 0.98, 0.1], 0.18, 0.03, DARK);
    b.beam([0.4, 0.89, 0.385], [0.4, 0.98, 0.16], 0.14, 0.03, glow('#4a9fd8', 0.7));
  },
  'shop-shelf': (b, c) => {
    b.box([-0.5, 0.5, 0, 0.1, -0.5, 0.5], shade(c, -0.35), 0.5);
    b.box([-0.489, 0.489, 0.1, 0.99, -0.04, 0.04], '#e4e6e4', 0.6);
    for (const x of [-0.5, 0.49]) b.box([x, x + 0.01, 0.1, 1, -0.5, 0.5], c, 0.4);
    const goods = ['#d8432f', '#e8b83a', '#3f8a5a', '#2f6fa8', '#f0ece2', '#c86a2a', '#7a4f8c', '#5fb0c0'];
    [0.1, 0.4, 0.7, 0.97].forEach((y, k) => {
      if (k) b.box([-0.49, 0.49, y, y + 0.03, -0.5, 0.5], '#d5d8da', 0.4);
      if (k === 3) return;
      // What's for sale, on both sides: each kind takes a stretch, with a gap here and there.
      for (const s of [-1, 1])
        for (let i = 0; i < 7; i++) {
          const n = (i * 5 + k * 3 + (s > 0 ? 2 : 0)) % 11;
          if (n === 7) continue;
          const [x, z] = [-0.475 + i * 0.136, [0.1, 0.44].map((v) => v * s).sort((p, q) => p - q)];
          b.box([x, x + 0.125, y + 0.03, y + 0.14 + (n % 4) * 0.035, z[0]!, z[1]!], goods[n % goods.length]!);
        }
    });
  },
  'water-cooler': (b, c) => {
    b.box([-0.46, 0.46, 0, 0.72, -0.48, 0.42], c, 0.5);
    b.box([-0.36, 0.36, 0.46, 0.66, 0.4, 0.43], DARK);
    b.box([-0.3, 0.3, 0.45, 0.47, 0.42, 0.5], METAL);
    for (const [x, col] of [[-0.16, '#2f6fb0'], [0.16, '#c8202f']] as const) b.box([x - 0.06, x + 0.06, 0.6, 0.65, 0.42, 0.49], col);
    lathe(b, [[0.05, 0.93], [0.06, 0.97], [0.13, 1.02], [0.13, 1.1], [0.122, 1.12], [0.13, 1.14], [0.13, 1.27], [0.1, 1.3], [0, 1.3]], glass('#6fb0d8', 0.55));
    b.cyl(0, 0, 0.4, 0.71, 0.75, shade(c, -0.15));
  },
  arcade: (b, c) => {
    b.box([-0.46, 0.46, 0, 0.5, -0.5, 0.36], c, 0.6);
    b.box([-0.46, 0.46, 0.5, 1, -0.5, -0.06], shade(c, -0.15), 0.6);
    b.beam([0, 0.52, 0.42], [0, 0.6, 0], 0.92, 0.05, DARK);
    for (const s of [-1, 1]) {
      b.box([s * 0.48 - 0.02, s * 0.48 + 0.02, 0, 0.58, -0.5, 0.46], shade(c, 0.12), 0.5);
      b.box([s * 0.48 - 0.02, s * 0.48 + 0.02, 0.58, 1, -0.5, 0.12], shade(c, 0.12), 0.5);
    }
    b.beam([0, 0.6, -0.02], [0, 0.82, -0.1], 0.8, 0.03, glow('#3fc8d8', 0.8));
    b.box([-0.45, 0.45, 0.87, 0.97, -0.06, 0.08], glow('#f0b83a', 0.8));
    b.rod([-0.24, 0.55, 0.24], [-0.24, 0.62, 0.24], 0.02, METAL);
    b.metric(new SphereGeometry(0.025, 10, 8), '#c8202f', [-0.24, 0.63, 0.24]);
    for (const [x, col] of [[0.05, '#e8d23a'], [0.17, '#3f9f4a'], [0.29, '#c8202f']] as const) b.metric(new CylinderGeometry(0.022, 0.022, 0.03, 12), col, [x, 0.565, 0.24]);
    b.box([-0.14, 0.14, 0.2, 0.36, 0.36, 0.38], DARK);
  },
  'ticket-machine': (b, c) => {
    b.box([-0.5, 0.5, 0, 0.06, -0.5, 0.5], DARK);
    b.box([-0.48, 0.48, 0.06, 1, -0.5, 0.42], c, 0.5);
    b.box([-0.42, 0.42, 0.5, 0.8, 0.42, 0.45], DARK);
    b.box([-0.38, 0.2, 0.53, 0.77, 0.45, 0.46], glow('#cfe8ff', 0.7));
    b.box([0.26, 0.38, 0.62, 0.74, 0.45, 0.47], METAL);
    b.box([0.27, 0.37, 0.54, 0.57, 0.45, 0.47], '#4a8a4a');
    b.box([-0.3, 0.3, 0.26, 0.38, 0.42, 0.44], DARK);
    b.box([-0.48, 0.48, 0.85, 0.96, 0.42, 0.48], glow('#f4e6b0', 0.7));
  },
  'luggage-cart': (b, c) => {
    b.box([-0.5, 0.5, 0.13, 0.18, -0.5, 0.5], '#8a2c3a', 0.95);
    for (const s of [-1, 1]) {
      for (const z of [-0.42, 0.42]) caster(b, s * 0.4, z, 0.07);
      tube(b, [[s * 0.46, 0.16, -0.46], [s * 0.46, 0.7, -0.46], [s * 0.4, 0.94, -0.2], [s * 0.4, 0.94, 0.2], [s * 0.46, 0.7, 0.46], [s * 0.46, 0.16, 0.46]], 0.018, b.paint(c, 0.25), 30);
    }
    b.rod([-0.4, 0.97, 0], [0.4, 0.97, 0], 0.025, b.paint(c, 0.25));
    b.box([-0.36, 0.3, 0.18, 0.42, -0.4, 0.1], '#34495e', 0.6);
    b.box([-0.3, 0.26, 0.42, 0.58, -0.36, 0.04], '#8a6a4a', 0.7);
    b.box([-0.28, 0.34, 0.18, 0.5, 0.14, 0.4], '#2f6b46', 0.6);
    b.box([-0.05, 0.1, 0.58, 0.62, -0.2, -0.12], DARK);
  },

  // ---- Of a shooter ----
  'weapon-crate': (b, c) => {
    b.box([-0.48, 0.48, 0.05, 0.62, -0.46, 0.46], c, 0.8);
    b.box([-0.49, 0.49, 0.64, 0.94, -0.48, 0.48], shade(c, 0.06), 0.8);
    for (const x of [-0.42, 0, 0.42]) {
      b.box([x - 0.03, x + 0.03, 0, 0.62, -0.49, 0.49], shade(c, -0.25), 0.8);
      b.box([x - 0.03, x + 0.03, 0.64, 1, -0.5, 0.5], shade(c, -0.25), 0.8);
    }
    for (const x of [-0.24, 0.24]) b.box([x - 0.035, x + 0.035, 0.52, 0.74, 0.48, 0.5], METAL, 0.4);
    b.box([-0.18, 0.18, 0.2, 0.4, 0.46, 0.47], '#e8e2c4');
    for (const s of [-1, 1]) b.box([s * 0.49 - 0.01, s * 0.49 + 0.01, 0.3, 0.4, -0.16, 0.16], DARK);
  },
  'ammo-box': (b, c) => {
    b.box([-0.48, 0.48, 0, 0.74, -0.46, 0.46], c, 0.6);
    b.box([-0.5, 0.5, 0.74, 0.9, -0.5, 0.5], shade(c, -0.15), 0.6);
    b.box([-0.2, 0.2, 0.94, 1, -0.08, 0.08], DARK);
    for (const s of [-1, 1]) b.box([s * 0.2 - 0.03, s * 0.2 + 0.03, 0.88, 0.98, -0.06, 0.06], DARK);
    b.box([-0.3, 0.3, 0.28, 0.5, 0.46, 0.475], '#e0b83a');
    b.box([0.47, 0.5, 0.5, 0.85, -0.14, 0.14], METAL, 0.4);
  },
  'weapon-rack': (b, c) => {
    b.box([-0.5, 0.5, 0, 0.08, -0.5, 0.5], c);
    b.box([-0.5, 0.5, 0.08, 1, -0.5, -0.4], shade(c, -0.15));
    for (const x of [-0.48, 0.48]) b.box([x - 0.02, x + 0.02, 0.08, 1, -0.4, 0.3], c);
    b.box([-0.46, 0.46, 0.6, 0.66, -0.4, 0.05], c);
    for (let i = 0; i < 5; i++) {
      const x = -0.36 + i * 0.18;
      b.beam([x, 0.1, 0.12], [x, 0.36, 0.02], 0.035, 0.16, i % 2 ? '#6b4a2e' : DARK);
      b.beam([x, 0.36, 0.02], [x, 0.56, -0.04], 0.04, 0.1, '#33383d', 0.4);
      b.rod([x, 0.54, -0.04], [x, 0.92, -0.14], 0.01, '#33383d');
    }
  },
  'camp-tent': (b, c) => {
    const v = (x: number, y: number, z: number) => new Vector3(x, y, z);
    const cloth = new MeshStandardMaterial({ color: c, roughness: 0.95, side: DoubleSide });
    b.mesh(faceted([
      v(-0.48, 0, 0.5), v(0, 0.98, 0.5), v(-0.48, 0, -0.5), v(-0.48, 0, -0.5), v(0, 0.98, 0.5), v(0, 0.98, -0.5),
      v(0.48, 0, 0.5), v(0.48, 0, -0.5), v(0, 0.98, 0.5), v(0.48, 0, -0.5), v(0, 0.98, -0.5), v(0, 0.98, 0.5),
      v(-0.48, 0, -0.49), v(0, 0.98, -0.49), v(0.48, 0, -0.49),
      v(-0.48, 0, 0.49), v(-0.12, 0, 0.49), v(0, 0.98, 0.49), v(0.48, 0, 0.49), v(0, 0.98, 0.49), v(0.2, 0, 0.49),
    ]), cloth, [0, 0, 0]);
    b.box([-0.44, 0.44, 0, 0.02, -0.46, 0.46], shade(c, -0.3), 0.95);
    for (const z of [-0.47, 0.47]) b.rod([0, 0, z], [0, 1, z], 0.012, WOOD);
  },
  'radio-set': (b, c) => {
    b.box([-0.48, 0.48, 0, 0.5, -0.46, 0.4], c, 0.7);
    b.box([-0.42, 0.42, 0.05, 0.45, 0.4, 0.43], shade(c, -0.35));
    for (const x of [-0.28, -0.06]) b.metric(new CylinderGeometry(0.035, 0.035, 0.03, 14).rotateX(Math.PI / 2), METAL, [x, 0.17, 0.46]);
    b.box([-0.36, 0.02, 0.28, 0.4, 0.43, 0.45], glow('#e8c86a', 0.6));
    b.metric(new CylinderGeometry(0.055, 0.055, 0.02, 18).rotateX(Math.PI / 2), DARK, [0.24, 0.26, 0.46]);
    b.rod([-0.4, 0.5, -0.3], [-0.4, 1, -0.3], 0.012, METAL);
    b.box([0.02, 0.4, 0.5, 0.58, -0.2, 0], DARK);
  },

  // ---- Castle, submarine and space ----
  cannon: (b, c) => {
    const dark = b.paint(c, 0.4);
    const barrel = new LatheGeometry(([[0, -0.78], [0.05, -0.76], [0.06, -0.7], [0.17, -0.66], [0.18, -0.6], [0.165, -0.3], [0.18, -0.27], [0.18, -0.2], [0.14, 0.7], [0.18, 0.78], [0.18, 0.84], [0.09, 0.84], [0.09, 0.4]] as const).map(([r, y]) => new Vector2(Math.max(r, 1e-4), y)), 20).rotateX(Math.PI / 2 - 0.12);
    b.mesh(fit(b, barrel), dark, [0, 0.72, 0.08]);
    for (const s of [-1, 1]) {
      const at: P3 = [s * 0.4, 0.4, 0.14];
      b.metric(new TorusGeometry(0.38, 0.04, 8, 28).rotateY(Math.PI / 2), WOOD, at);
      b.metric(new CylinderGeometry(0.08, 0.08, 0.13, 12).rotateZ(Math.PI / 2), c, at);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU;
        b.rod(at, [at[0], at[1] + (Math.sin(a) * 0.36) / b.s.h, at[2] + (Math.cos(a) * 0.36) / b.s.d], 0.022, WOOD);
      }
      b.beam([s * 0.2, 0.62, 0.2], [s * 0.12, 0.05, -0.48], 0.09, 0.16, shade(WOOD, -0.15));
    }
    b.rod([-0.42, 0.4, 0.14], [0.42, 0.4, 0.14], 0.035, DARK);
  },
  cannonballs: (b, c) => {
    b.box([-0.5, 0.5, 0, 0.08, -0.5, 0.5], WOOD);
    const r = 0.1;
    for (let l = 0; l < 3; l++) for (let i = 0; i < 3 - l; i++) for (let k = 0; k < 3 - l; k++) b.metric(new SphereGeometry(r, 14, 10), b.paint(c, 0.4), [((i - (2 - l) / 2) * r * 2) / b.s.w, (0.04 + r + l * r * 1.38) / b.s.h, ((k - (2 - l) / 2) * r * 2) / b.s.d]);
  },
  armour: (b, c) => {
    const steel = b.paint(c, 0.25);
    b.box([-0.42, 0.42, 0, 0.05, -0.46, 0.46], WOOD);
    for (const s of [-1, 1]) {
      lathe(b, [[0.06, 0.09], [0.065, 0.16], [0.05, 0.5], [0.075, 0.55], [0.07, 0.6], [0.09, 0.9]], steel, s * 0.11, 0, 0, 12);
      b.box([s * 0.157 - 0.08, s * 0.157 + 0.08, 0.05, 0.1, -0.2, 0.3], steel);
      b.metric(new SphereGeometry(0.1, 14, 10), steel, [s * 0.36, 0.77, 0]);
      b.rod([s * 0.38, 0.74, 0], [s * 0.41, 0.5, 0.1], 0.075, steel);
      b.metric(new SphereGeometry(0.055, 12, 8), shade(c, -0.2), [s * 0.41, 0.47, 0.12]);
    }
    lathe(b, [[0.19, 0.88], [0.15, 1.02], [0.2, 1.3], [0.17, 1.45], [0.07, 1.5]], steel, 0, 0, 0, 16);
    lathe(b, [[0.09, 1.5], [0.115, 1.56], [0.12, 1.68], [0.08, 1.78], [0, 1.81]], steel, 0, 0, 0, 16);
    b.box([-0.12, 0.12, 0.885, 0.9, 0.1, 0.26], DARK);
    b.mesh(fit(b, new ConeGeometry(0.03, 0.14, 8).rotateX(-0.7)), '#a3262e', [0, 0.97, -0.1]);
    b.rod([0.41, 0.03, 0.22], [0.41, 0.8, 0.22], 0.02, METAL);
  },
  'wine-barrel': (b, c) => {
    lathe(b, [[0, 0], [0.29, 0], [0.34, 0.2], [0.365, 0.5], [0.34, 0.8], [0.29, 1], [0.27, 1], [0.27, 0.97], [0, 0.97]], c, 0, 0, 0, 18);
    for (const [y, r] of [[0.1, 0.323], [0.3, 0.357], [0.7, 0.357], [0.9, 0.323]] as const) lathe(b, [[r, y - 0.025], [r + 0.006, y], [r, y + 0.025]], '#4a4f55', 0, 0, 0, 18);
    b.metric(new CylinderGeometry(0.02, 0.025, 0.07, 8).rotateX(Math.PI / 2), shade(c, -0.35), [0, 0.2, 0.48]);
  },
  chest: (b, c) => {
    b.box([-0.48, 0.48, 0, 0.58, -0.47, 0.47], c);
    const lid = b.mesh(new CylinderGeometry(0.47, 0.47, 0.96, 16, 1, false, 0, Math.PI).rotateZ(Math.PI / 2), shade(c, 0.05), [0, 0.6, 0]);
    lid.scale.y = 0.82;
    for (const x of [-0.42, 0.42]) {
      b.box([x - 0.04, x + 0.04, 0, 0.6, -0.49, 0.49], '#c9a545', 0.35);
      const band = b.mesh(new CylinderGeometry(0.49, 0.49, 0.08, 16, 1, false, 0, Math.PI).rotateZ(Math.PI / 2), '#c9a545', [x, 0.6, 0]);
      band.scale.y = 0.81;
    }
    b.box([-0.08, 0.08, 0.44, 0.7, 0.47, 0.5], '#c9a545', 0.35);
  },
  torpedo: (b, c) => {
    const body = new LatheGeometry(([[0, -1.3], [0.07, -1.28], [0.22, -0.95], [0.26, -0.6], [0.26, 1.05], [0.2, 1.32], [0.1, 1.45], [0, 1.49]] as const).map(([r, y]) => new Vector2(Math.max(r, 1e-4), y)), 22).rotateX(Math.PI / 2);
    b.mesh(fit(b, body), b.paint(c, 0.4), [0, 0.64, 0]);
    b.metric(new CylinderGeometry(0.263, 0.263, 0.12, 22).rotateX(Math.PI / 2), '#c8402f', [0, 0.64, 0.3]);
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      b.metric(new CylinderGeometry(0.02, 0.02, 0.24, 4).rotateZ(a - Math.PI / 2), METAL, [(Math.cos(a) * 0.17) / b.s.w, 0.64 + (Math.sin(a) * 0.17) / b.s.h, -0.4], 0.4);
    }
    b.metric(new CylinderGeometry(0.17, 0.17, 0.03, 5).rotateX(Math.PI / 2), '#c9a545', [0, 0.64, -0.47], 0.3);
    for (const z of [-0.24, 0.28]) {
      b.box([-0.5, 0.5, 0, 0.12, z - 0.03, z + 0.03], DARK);
      for (const s of [-1, 1]) b.beam([s * 0.46, 0.1, z], [s * 0.3, 0.44, z], 0.1, 0.05, DARK);
    }
  },
  periscope: (b, c) => {
    b.cyl(0, 0, 0.16, 0, 1, b.paint(c, 0.3));
    b.cyl(0, 0, 0.42, 0, 0.03, DARK);
    b.cyl(0, 0, 0.23, 0.52, 0.78, shade(c, -0.25));
    b.box([-0.2, 0.2, 0.6, 0.72, 0.1, 0.44], shade(c, -0.35));
    for (const x of [-0.09, 0.09]) b.metric(new CylinderGeometry(0.035, 0.035, 0.05, 12).rotateX(Math.PI / 2), RUBBER, [x, 0.675, 0.46]);
    for (const s of [-1, 1]) {
      b.rod([s * 0.2, 0.6, 0], [s * 0.42, 0.56, 0], 0.03, METAL);
      b.rod([s * 0.4, 0.56, 0], [s * 0.48, 0.54, 0], 0.05, RUBBER);
    }
  },
  'oxygen-tanks': (b, c) => {
    b.box([-0.5, 0.5, 0, 0.05, -0.5, 0.5], DARK);
    for (const [x, col] of [[-0.31, c], [0, '#5f9fc8'], [0.31, c]] as const) {
      lathe(b, [[0.11, 0.06], [0.115, 0.1], [0.115, 1.02], [0.08, 1.13], [0.035, 1.17], [0.03, 1.24]], b.paint(col, 0.35), x * b.s.w, 0, 0, 16);
      b.box([x - 0.06, x + 0.06, 0.915, 0.97, -0.1, 0.1], METAL);
    }
    for (const y of [0.3, 0.66]) b.box([-0.5, 0.5, y, y + 0.03, 0.27, 0.32], DARK);
    for (const s of [-1, 1]) b.rod([s * 0.48, 0.04, -0.4], [s * 0.48, 1, -0.4], 0.018, METAL);
    b.rod([-0.48, 0.99, -0.4], [0.48, 0.99, -0.4], 0.018, METAL);
  },
  'space-suit': (b, c) => {
    b.box([-0.4, 0.4, 0, 0.03, -0.45, 0.45], DARK);
    for (const s of [-1, 1]) {
      lathe(b, [[0.09, 0.06], [0.1, 0.14], [0.1, 0.5], [0.12, 0.85]], c, s * 0.13, 0, 0, 14);
      b.box([s * 0.16 - 0.12, s * 0.16 + 0.12, 0.03, 0.09, -0.24, 0.32], '#8d939a');
      b.rod([s * 0.3, 0.72, 0], [s * 0.42, 0.44, 0.08], 0.1, c);
      b.metric(new SphereGeometry(0.075, 12, 8), '#5b6b7a', [s * 0.42, 0.41, 0.1]);
    }
    lathe(b, [[0.22, 0.82], [0.24, 0.95], [0.25, 1.25], [0.2, 1.42], [0.12, 1.46]], c, 0, 0, 0, 18);
    b.box([-0.2, 0.2, 0.56, 0.68, 0.34, 0.46], '#5b6b7a');
    b.box([-0.13, -0.03, 0.62, 0.65, 0.46, 0.48], glow('#d8322b', 0.8));
    b.box([-0.32, 0.32, 0.46, 0.78, -0.5, -0.28], '#c9ccd0');
    b.metric(new SphereGeometry(0.19, 20, 14), c, [0, 0.89, 0]);
    b.mesh(fit(b, new SphereGeometry(1, 18, 12).scale(0.15, 0.12, 0.12)), new MeshStandardMaterial({ color: '#d8a23a', roughness: 0.08, metalness: 0.8 }), [0, 0.895, 0.16]);
  },

  // ---- Small ones ----
  'thick-book': (b, c) => {
    b.box([-0.47, 0.46, 0.09, 0.91, -0.47, 0.47], '#efe8d8', 0.95);
    b.box([-0.5, 0.5, 0, 0.1, -0.5, 0.5], c, 0.6);
    b.box([-0.5, 0.5, 0.9, 1, -0.5, 0.5], c, 0.6);
    b.box([-0.5, -0.44, 0, 1, -0.5, 0.5], shade(c, -0.12), 0.6);
    for (const z of [-0.36, 0.36]) b.box([-0.51, -0.43, 0.02, 0.98, z - 0.02, z + 0.02], '#c9a545', 0.35);
    b.box([-0.26, 0.3, 1, 1.01, -0.22, 0.02], '#c9a545', 0.35);
    b.box([0.1, 0.15, 0.4, 0.45, 0.4, 0.52], '#c8322b');
  },
  globe: (b, c) => {
    lathe(b, [[0.09, 0], [0.1, 0.012], [0.03, 0.03], [0.012, 0.05], [0.012, 0.075]], WOOD);
    b.metric(new SphereGeometry(0.125, 20, 14), b.paint(c, 0.4), [0, 0.56, 0]);
    clump(b, 88, 6, '#7f9a4a', (r, i) => {
      const [a, e] = [(i / 6) * TAU + r() * 0.4, (r() - 0.5) * 1.6];
      return [[Math.cos(a) * Math.cos(e) * 0.34, 0.56 + Math.sin(e) * 0.255, Math.sin(a) * Math.cos(e) * 0.36], [0.11, 0.08, 0.12]];
    });
    b.metric(new TorusGeometry(0.14, 0.006, 8, 30, Math.PI * 1.1).rotateZ(-Math.PI / 2 - 0.2), '#c9a545', [0, 0.56, 0], 0.3);
    b.rod([-0.1, 0.92, 0], [-0.13, 0.99, 0], 0.03, '#c9a545');
  },
  gnome: (b, c) => {
    for (const s of [-1, 1]) b.mesh(fit(b, new SphereGeometry(1, 12, 8).scale(0.045, 0.03, 0.07)), '#3b2a1e', [s * 0.2, 0.06, 0.12]);
    lathe(b, [[0.075, 0.03], [0.1, 0.08], [0.085, 0.2], [0.05, 0.26]], '#34608a', 0, 0, 0, 14);
    lathe(b, [[0.1, 0.1], [0.103, 0.115], [0.098, 0.13]], '#3b2a1e', 0, 0, 0, 14);
    b.metric(new SphereGeometry(0.06, 14, 10), '#e0a988', [0, 0.58, 0]);
    lathe(b, [[0.07, 0.3], [0.055, 0.36], [0.025, 0.44], [0.004, 0.495]], c, 0, 0, 0, 14);
    b.mesh(fit(b, new ConeGeometry(0.055, 0.15, 10).rotateX(Math.PI)), WHITE, [0, 0.45, 0.22]);
    b.metric(new SphereGeometry(0.018, 8, 6), '#d8836a', [0, 0.59, 0.28]);
    for (const s of [-1, 1]) b.rod([s * 0.28, 0.46, 0], [s * 0.44, 0.3, 0.16], 0.09, '#34608a');
  },
  cactus: (b, c) => {
    lathe(b, [[0.055, 0], [0.075, 0.1], [0.08, 0.1], [0.08, 0.12], [0.065, 0.12], [0, 0.115]], '#b5653f');
    lathe(b, [[0.04, 0.11], [0.048, 0.2], [0.045, 0.34], [0.03, 0.39], [0, 0.4]], c, 0, 0, 0, 9);
    for (const [s, y] of [[-1, 0.5], [1, 0.62]] as const) {
      b.rod([0, y, 0], [s * 0.38, y + 0.03, 0], 0.09, c);
      b.rod([s * 0.38, y, 0], [s * 0.38, y + 0.22, 0], 0.09, shade(c, 0.08));
    }
    b.metric(new SphereGeometry(0.018, 8, 6), '#e86a8a', [0, 0.97, 0]);
  },
  teapot: (b, c) => {
    lathe(b, [[0.05, 0], [0.085, 0.03], [0.098, 0.08], [0.08, 0.13], [0.045, 0.15], [0.04, 0.165], [0.012, 0.175], [0.014, 0.195], [0, 0.2]], b.paint(c, 0.2), 0, 0, 0, 24);
    tube(b, [[0.26, 0.3, 0], [0.38, 0.42, 0], [0.42, 0.62, 0], [0.48, 0.74, 0]], 0.014, b.paint(c, 0.2), 10);
    b.metric(new TorusGeometry(0.045, 0.009, 8, 16, Math.PI).rotateZ(Math.PI / 2), b.paint(c, 0.2), [-0.3, 0.42, 0]);
    lathe(b, [[0.0985, 0.07], [0.0995, 0.085], [0.097, 0.095]], WHITE, 0, 0, 0, 24);
  },
  'toy-robot': (b, c) => {
    for (const s of [-1, 1]) {
      b.box([s * 0.19 - 0.11, s * 0.19 + 0.11, 0, 0.09, -0.4, 0.46], '#c8402f', 0.4);
      b.box([s * 0.19 - 0.07, s * 0.19 + 0.07, 0.09, 0.28, -0.24, 0.2], METAL, 0.4);
      b.box([s * 0.42 - 0.06, s * 0.42 + 0.06, 0.3, 0.6, -0.2, 0.2], METAL, 0.4);
      b.box([s * 0.42 - 0.08, s * 0.42 + 0.08, 0.24, 0.32, -0.24, 0.3], '#c8402f', 0.4);
    }
    b.box([-0.34, 0.34, 0.27, 0.64, -0.4, 0.38], c, 0.4);
    b.box([-0.22, 0.22, 0.36, 0.56, 0.38, 0.42], DARK);
    for (const [x, col] of [[-0.12, '#e8d23a'], [0, '#c8202f'], [0.12, '#3f9f4a']] as const) b.box([x - 0.035, x + 0.035, 0.42, 0.48, 0.42, 0.46], glow(col, 0.8));
    b.box([-0.25, 0.25, 0.66, 0.89, -0.32, 0.34], c, 0.4);
    for (const x of [-0.11, 0.11]) b.metric(new CylinderGeometry(0.018, 0.018, 0.012, 12).rotateX(Math.PI / 2), glow('#ffd23a', 0.9), [x, 0.8, 0.36]);
    b.rod([0, 0.88, 0], [0, 0.97, 0], 0.02, METAL);
    b.metric(new SphereGeometry(0.012, 8, 6), '#c8202f', [0, 0.97, 0]);
  },
  trophy: (b, c) => {
    b.box([-0.3, 0.3, 0, 0.18, -0.46, 0.46], DARK, 0.4);
    lathe(b, [[0.05, 0.068], [0.05, 0.08], [0.015, 0.1], [0.015, 0.16], [0.05, 0.2], [0.078, 0.28], [0.08, 0.375], [0.07, 0.375], [0.065, 0.28], [0, 0.22]], b.paint(c, 0.2), 0, 0, 0, 22);
    for (const s of [-1, 1]) b.metric(new TorusGeometry(0.04, 0.007, 8, 16, Math.PI).rotateZ((-s * Math.PI) / 2), b.paint(c, 0.2), [s * 0.3, 0.8, 0]);
    b.box([-0.16, 0.16, 0.05, 0.13, 0.46, 0.48], c, 0.3);
  },
  lantern: (b, c) => {
    b.box([-0.46, 0.46, 0, 0.07, -0.46, 0.46], c, 0.5);
    b.box([-0.34, 0.34, 0.07, 0.62, -0.34, 0.34], glass('#ffe3a8', 0.35));
    for (const x of [-0.38, 0.38]) for (const z of [-0.38, 0.38]) b.box([x - 0.04, x + 0.04, 0.07, 0.64, z - 0.04, z + 0.04], c, 0.5);
    b.box([-0.48, 0.48, 0.62, 0.68, -0.48, 0.48], c, 0.5);
    b.mesh(new ConeGeometry(0.6, 0.18, 4).rotateY(Math.PI / 4), c, [0, 0.77, 0]);
    b.cyl(0, 0, 0.12, 0.07, 0.36, '#f2ead6');
    b.metric(new SphereGeometry(0.014, 8, 8).scale(1, 1.8, 1), glow('#ffb03a', 1.4), [0, 0.42, 0]);
    b.metric(new TorusGeometry(0.035, 0.005, 6, 16), c, [0, 0.89, 0]);
  },
  helmet: (b, c) => {
    b.mesh(fit(b, new SphereGeometry(1, 22, 12, 0, TAU, 0, Math.PI / 2).scale(0.125, 0.2, 0.15)), c, [0, 0.12, 0]);
    b.mesh(fit(b, new CylinderGeometry(1, 1, 0.012, 24).scale(0.133, 1, 0.158)), shade(c, -0.12), [0, 0.12, 0]);
    for (const s of [-1, 1]) b.rod([s * 0.42, 0.12, 0.06], [s * 0.2, 0.01, 0.2], 0.03, '#6b4a2e');
    b.metric(new SphereGeometry(0.008, 8, 6), METAL, [0.46, 0.35, 0.05]);
  },
  pumpkin: (b, c) => {
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * TAU;
      b.mesh(fit(b, new SphereGeometry(1, 10, 10).scale(0.07, 0.115, 0.07)), shade(c, i % 2 ? 0 : -0.08), [Math.cos(a) * 0.28, 0.42, Math.sin(a) * 0.28]);
    }
    b.rod([0, 0.7, 0], [0.05, 0.98, 0.03], 0.06, '#5b7a35');
  },
  watermelon: (b, c) => {
    b.mesh(new SphereGeometry(0.49, 22, 14), c, [0, 0.49, 0]);
    for (let i = 0; i < 7; i++) b.mesh(new TorusGeometry(0.492, 0.014, 6, 26, Math.PI).rotateY(Math.PI / 2).rotateX(Math.PI / 2).rotateZ((i / 7) * TAU), shade(c, -0.4), [0, 0.49, 0]);
  },
  'rubber-duck': (b, c) => {
    b.mesh(fit(b, new SphereGeometry(1, 18, 12).scale(0.088, 0.062, 0.11)), c, [0, 0.28, -0.03]);
    b.mesh(fit(b, new ConeGeometry(0.045, 0.09, 10).rotateX(-0.9)), c, [0, 0.45, -0.36]);
    b.metric(new SphereGeometry(0.056, 16, 12), c, [0, 0.73, 0.16]);
    b.mesh(fit(b, new SphereGeometry(1, 12, 8).scale(0.026, 0.012, 0.032)), '#e8762a', [0, 0.69, 0.4]);
    for (const s of [-1, 1]) b.metric(new SphereGeometry(0.009, 8, 6), DARK, [s * 0.14, 0.79, 0.35]);
    for (const s of [-1, 1]) b.mesh(fit(b, new SphereGeometry(1, 12, 8).scale(0.02, 0.035, 0.06)), shade(c, -0.08), [s * 0.4, 0.34, -0.06]);
  },
  typewriter: (b, c) => {
    b.box([-0.46, 0.46, 0, 0.3, -0.46, 0.5], c, 0.5);
    b.beam([0, 0.3, 0.1], [0, 0.62, -0.2], 0.9, 0.12, c, 0.5);
    b.box([-0.44, 0.44, 0.3, 0.6, -0.46, -0.16], shade(c, -0.15), 0.5);
    b.metric(new CylinderGeometry(0.022, 0.022, 0.36, 14).rotateZ(Math.PI / 2), DARK, [0, 0.72, -0.3]);
    for (const s of [-1, 1]) b.metric(new CylinderGeometry(0.018, 0.018, 0.02, 10).rotateZ(Math.PI / 2), METAL, [s * 0.47, 0.72, -0.3]);
    b.beam([0, 0.72, -0.3], [0, 1, -0.38], 0.66, 0.01, WHITE, 0.95);
    for (let i = 0; i < 3; i++) for (let k = 0; k < 8; k++) b.metric(new CylinderGeometry(0.011, 0.011, 0.02, 8), WHITE, [-0.35 + k * 0.1, 0.33 + i * 0.05, 0.42 - i * 0.12]);
  },
};
