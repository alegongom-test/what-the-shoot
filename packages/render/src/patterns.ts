import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, SRGBColorSpace } from 'three';
import type { Paint, PatternId } from './skin';

/** Camouflage patterns, generated as seamless tiles (no image files). */

/** Metres covered by one tile at scale 1. */
export const PATTERN_TILE = 0.55;

/** Periodic grid of random values. */
function lattice(seed: number, n: number) {
  let s = (seed * 2654435761) >>> 0;
  const g = Float32Array.from({ length: n * n }, () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  });
  const m = (v: number) => ((v % n) + n) % n;
  return (x: number, y: number) => g[m(y) * n + m(x)]!;
}

/** Periodic smooth noise over n × n cells; u, v in tiles. */
function noise(seed: number, n: number) {
  const at = lattice(seed, n);
  const sm = (t: number) => t * t * (3 - 2 * t);
  return (u: number, v: number) => {
    const x = u * n;
    const y = v * n;
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const tx = sm(x - xi);
    const ty = sm(y - yi);
    const a = at(xi, yi) + (at(xi + 1, yi) - at(xi, yi)) * tx;
    const b = at(xi, yi + 1) + (at(xi + 1, yi + 1) - at(xi, yi + 1)) * tx;
    return a + (b - a) * ty;
  };
}

/** Two octaves plus a fine one that frays the edges. */
function blobs(seed: number, n: number, fray = 0.12) {
  const [a, b, c] = [noise(seed, n), noise(seed + 7, n * 2), noise(seed + 13, n * 8)];
  return (u: number, v: number) => (a(u, v) + b(u, v) * 0.5) / 1.5 + (c(u, v) - 0.5) * fray;
}

/** Nearest seed of a periodic jittered grid: its random value, distance, and distance to the border. */
function voronoi(seed: number, n: number) {
  const [jx, jy, id] = [lattice(seed, n), lattice(seed + 3, n), lattice(seed + 5, n)];
  return (u: number, v: number) => {
    const x = u * n;
    const y = v * n;
    let d1 = 9;
    let d2 = 9;
    let best = 0;
    for (let j = Math.floor(y) - 1; j <= Math.floor(y) + 1; j++)
      for (let i = Math.floor(x) - 1; i <= Math.floor(x) + 1; i++) {
        const dx = i + 0.1 + jx(i, j) * 0.8 - x;
        const dy = j + 0.1 + jy(i, j) * 0.8 - y;
        const d = Math.hypot(dx, dy);
        if (d < d1) {
          d2 = d1;
          d1 = d;
          best = id(i, j);
        } else if (d < d2) d2 = d;
      }
    return { id: best, d: d1, edge: d2 - d1 };
  };
}

/** (u, v) in 0..1 → index of the colour (0–3) and brightness. */
type Fn = (u: number, v: number) => [number, number];

const MAKERS: Record<PatternId, () => Fn> = {
  solid: () => {
    const n = noise(3, 16);
    return (u, v) => [0, 0.96 + n(u, v) * 0.06];
  },
  woodland: () => {
    const [a, b, c] = [blobs(11, 4), blobs(23, 4), blobs(37, 5)];
    return (u, v) => [c(u, v) > 0.64 ? 3 : b(u, v) > 0.56 ? 2 : a(u, v) > 0.5 ? 1 : 0, 1];
  },
  digital: () => {
    const [a, b, c] = [blobs(41, 5, 0.35), blobs(53, 6, 0.35), blobs(61, 7, 0.35)];
    const q = (x: number) => (Math.floor(x * 44) + 0.5) / 44;
    return (u, v) => {
      const [x, y] = [q(u), q(v)];
      return [c(x, y) > 0.66 ? 3 : b(x, y) > 0.57 ? 2 : a(x, y) > 0.5 ? 1 : 0, 1];
    };
  },
  desert: () => {
    const [a, b] = [blobs(71, 3, 0.05), blobs(83, 6, 0.05)];
    return (u, v) => [b(u, v) > 0.66 ? 2 : a(u, v) > 0.52 ? 1 : 0, 1];
  },
  tiger: () => {
    const [w, a, b] = [noise(97, 4), noise(101, 8), noise(103, 6)];
    return (u, v) => {
      const s = Math.sin((v * 7 + w(u, v) * 1.6) * Math.PI * 2) + (a(u, v) - 0.5) * 1.5;
      return [s > 0.72 ? 2 : b(u, v) > 0.56 ? 1 : 0, 1];
    };
  },
  splinter: () => {
    const f = voronoi(107, 7);
    return (u, v) => [Math.min(3, Math.floor(f(u, v).id * 4)), 1];
  },
  urban: () => {
    const [big, mid, small] = [lattice(131, 5), lattice(113, 9), lattice(127, 18)];
    const at = (f: ReturnType<typeof lattice>, n: number, u: number, v: number) => f(Math.floor(u * n), Math.floor(v * n));
    return (u, v) => [at(small, 18, u, v) > 0.86 ? 3 : at(mid, 9, u, v) > 0.68 ? 2 : at(big, 5, u, v) > 0.5 ? 1 : 0, 1];
  },
  hex: () => {
    // 8 × 8 hexagons, slightly squeezed so that they tile.
    const id = lattice(137, 8);
    return (u, v) => {
      const x = u * 8;
      const y = v * 8;
      let d1 = 9;
      let d2 = 9;
      let val = 0;
      for (let j = Math.floor(y) - 1; j <= Math.floor(y) + 2; j++)
        for (let i = Math.floor(x) - 1; i <= Math.floor(x) + 2; i++) {
          const d = Math.hypot(x - i - (((j % 2) + 2) % 2) * 0.5, (y - j) * 0.95);
          if (d < d1) {
            d2 = d1;
            d1 = d;
            val = id(i, j);
          } else if (d < d2) d2 = d;
        }
      return [d2 - d1 < 0.09 ? 2 : val > 0.6 ? 1 : 0, 1];
    };
  },
  leopard: () => {
    const f = voronoi(149, 8);
    const n = noise(151, 32);
    return (u, v) => {
      const c = f(u, v);
      const d = c.d + (n(u, v) - 0.5) * 0.22;
      return [d < 0.26 ? 1 : d < 0.42 && c.edge > 0.1 ? 2 : 0, 1];
    };
  },
  stripes: () => (_u, v) => [(v * 6) % 1 < 0.5 ? 0 : 1, 1],
  checks: () => (u, v) => {
    const [a, b] = [(u * 6) % 1 < 0.5, (v * 6) % 1 < 0.5];
    return [a === b ? 0 : 1, a && b ? 1.12 : 1];
  },
  carbon: () => (u, v) => {
    const over = (Math.floor(u * 40) + Math.floor(v * 40)) % 4 < 2;
    const t = (over ? u : v) * 40;
    return [over ? 0 : 1, 0.75 + 0.5 * Math.sin((t % 1) * Math.PI)];
  },
};
const fns = new Map<PatternId, Fn>();

/** RGBA pixels of one tile (also for swatches in the interface). */
export function patternPixels(p: Pick<Paint, 'pattern' | 'colors'>, size: number): Uint8ClampedArray<ArrayBuffer> {
  let f = fns.get(p.pattern);
  if (!f) fns.set(p.pattern, (f = MAKERS[p.pattern]()));
  const rgb = p.colors.map((c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)));
  const out = new Uint8ClampedArray(size * size * 4);
  for (let y = 0, k = 0; y < size; y++)
    for (let x = 0; x < size; x++, k += 4) {
      const [i, b] = f(x / size, y / size);
      const c = rgb[i]!;
      out[k] = c[0]! * b;
      out[k + 1] = c[1]! * b;
      out[k + 2] = c[2]! * b;
      out[k + 3] = 255;
    }
  return out;
}

const textures = new Map<string, DataTexture>();

/** Shared texture of a paint job. */
export function patternTexture(p: Paint): DataTexture {
  const key = `${p.pattern}|${p.colors.join()}|${p.scale}`;
  let t = textures.get(key);
  if (t) return t;
  const size = p.pattern === 'solid' ? 32 : 256;
  t = new DataTexture(new Uint8Array(patternPixels(p, size).buffer), size, size);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.colorSpace = SRGBColorSpace;
  t.generateMipmaps = true;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.anisotropy = 4;
  t.repeat.setScalar(1 / (PATTERN_TILE * p.scale));
  t.needsUpdate = true;
  // Dragging a colour picker makes many: drop the oldest (three.js uploads it again if still in use).
  if (textures.size > 160) {
    const [k, old] = textures.entries().next().value!;
    old.dispose();
    textures.delete(k);
  }
  textures.set(key, t);
  return t;
}
