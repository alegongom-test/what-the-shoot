import {
  BufferGeometry,
  Color,
  DataTexture,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  RepeatWrapping,
  SRGBColorSpace,
  NoColorSpace,
  LinearMipmapLinearFilter,
  LinearFilter,
  Float32BufferAttribute,
  type Material,
  type Texture,
} from 'three';

/**
 * High-definition mode: the same scene with realistic surfaces. Furniture parts get rounded
 * edges and physically based finishes (wood grain, fabric weave, brushed metal, glazed
 * ceramic...), walls and ceilings a plaster texture. Every texture is generated here (no image
 * assets), tiles seamlessly and is shared; materials are new per mesh (meshes dispose them).
 * Builders read the mode when they build, so switching it means rebuilding the scene.
 */
let hd = false;
export function setHighDetail(on: boolean) {
  hd = on;
}
export function isHighDetail() {
  return hd;
}

export type Finish =
  | 'wood' // grain along the part's longest side
  | 'fabric' // woven, soft sheen
  | 'leather'
  | 'metal' // brushed
  | 'chrome'
  | 'appliance' // enamelled / painted metal, glossy
  | 'ceramic' // glazed porcelain
  | 'lacquer' // painted furniture (MDF), satin
  | 'plastic'
  | 'stone'
  | 'plaster'
  | 'leaf'
  | 'soil';

// ---------- procedural textures ----------

/** Deterministic PRNG so textures are the same on every load. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Value noise with smooth interpolation, periodic over (px, py) cells (tileable). */
function noise(seed: number, px: number, py = px) {
  const r = rng(seed);
  const grid = Array.from({ length: px * py }, () => r());
  const at = (x: number, y: number) => grid[(((y % py) + py) % py) * px + (((x % px) + px) % px)]!;
  const sm = (t: number) => t * t * (3 - 2 * t);
  return (x: number, y: number) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const tx = sm(x - xi);
    const ty = sm(y - yi);
    const a = at(xi, yi) + (at(xi + 1, yi) - at(xi, yi)) * tx;
    const b = at(xi, yi + 1) + (at(xi + 1, yi + 1) - at(xi, yi + 1)) * tx;
    return a + (b - a) * ty;
  };
}

/** Sum of octaves of tileable noise; u, v in [0, 1). */
function fbm(seed: number, base: number, octaves: number) {
  const layers = Array.from({ length: octaves }, (_, i) => ({ n: noise(seed + i * 101, base << i), f: base << i, a: 1 / 2 ** i }));
  const total = layers.reduce((s, l) => s + l.a, 0);
  return (u: number, v: number) => layers.reduce((s, l) => s + l.n(u * l.f, v * l.f) * l.a, 0) / total;
}

/** Grayscale texture from fn(u, v) → 0..1. */
function gray(size: number, fn: (u: number, v: number) => number, color: boolean): DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const g = Math.max(0, Math.min(255, Math.round(fn(x / size, y / size) * 255)));
      const i = (y * size + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = g;
      data[i + 3] = 255;
    }
  const t = new DataTexture(data, size, size);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.generateMipmaps = true;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.anisotropy = 8;
  t.colorSpace = color ? SRGBColorSpace : NoColorSpace;
  t.needsUpdate = true;
  return t;
}

type Maps = { map?: Texture; bump?: Texture; rough?: Texture; bumpScale: number; size: [number, number] };

/** Pattern functions (0..1). Detail maps are kept bright (≥ ~0.75) so the part keeps its colour. */
const PATTERNS: Record<string, () => { fn: (u: number, v: number) => number; size: [number, number]; px: number; contrast?: number }> = {
  // 1.2 m of grain along u, 0.3 m across: growth rings bent by noise, plus fine pores.
  wood: () => {
    const warp = fbm(7, 2, 3);
    const pores = noise(13, 256, 8);
    return {
      size: [1.2, 0.3],
      px: 512,
      contrast: 0.6,
      fn: (u, v) => {
        // Growth rings: irregular spacing (warped), soft-edged latewood lines.
        const rings = Math.sin((v * 8 + warp(u, v) * 5) * Math.PI * 2) * 0.5 + 0.5;
        return 0.62 + 0.26 * Math.pow(rings, 1.6) + 0.12 * pores(u * 256, v * 8);
      },
    };
  },
  // 4 cm of plain weave: threads alternating over/under, with slub noise.
  fabric: () => {
    const slub = noise(31, 32);
    return {
      size: [0.04, 0.04],
      px: 256,
      fn: (u, v) => {
        const n = 16;
        const cu = (u * n) % 1;
        const cv = (v * n) % 1;
        const over = (Math.floor(u * n) + Math.floor(v * n)) % 2 === 0;
        const thread = over ? Math.sin(cu * Math.PI) : Math.sin(cv * Math.PI);
        return 0.5 + 0.38 * thread + 0.12 * slub(u * 32, v * 32);
      },
    };
  },
  // Grain of leather: cells of noise.
  leather: () => {
    const n = fbm(41, 16, 3);
    return { size: [0.15, 0.15], px: 256, contrast: 0.3, fn: (u, v) => 0.55 + 0.45 * Math.pow(n(u, v), 1.5) };
  },
  // 20 cm of brushed metal: streaks along u.
  brushed: () => {
    const n = noise(53, 4, 256);
    const m = noise(59, 2, 64);
    return { size: [0.2, 0.2], px: 512, fn: (u, v) => 0.5 + 0.35 * n(u * 4, v * 256) + 0.15 * m(u * 2, v * 64) };
  },
  // 1 m of wall plaster: soft trowel marks and fine sand.
  plaster: () => {
    const big = fbm(67, 4, 3);
    const sand = noise(71, 256);
    return { size: [1, 1], px: 512, fn: (u, v) => 0.62 + 0.3 * big(u, v) + 0.08 * sand(u * 256, v * 256) };
  },
  // 50 cm of stone / terracotta / concrete.
  stone: () => {
    const n = fbm(83, 8, 4);
    return { size: [0.5, 0.5], px: 256, contrast: 0.6, fn: (u, v) => 0.6 + 0.4 * n(u, v) };
  },
  // Leaves and soil: blotchy.
  blotch: () => {
    const n = fbm(97, 16, 3);
    return { size: [0.25, 0.25], px: 256, contrast: 0.7, fn: (u, v) => 0.55 + 0.45 * n(u, v) };
  },
  // Barely there: painted surfaces, plastics.
  satin: () => {
    const n = fbm(109, 8, 3);
    return { size: [0.6, 0.6], px: 128, fn: (u, v) => 0.85 + 0.15 * n(u, v) };
  },
};

const cache = new Map<string, { color: DataTexture; data: DataTexture; size: [number, number] }>();
function pattern(name: keyof typeof PATTERNS) {
  let p = cache.get(name);
  if (!p) {
    const def = PATTERNS[name]!();
    // The colour version is the same pattern pulled towards white so it only modulates the colour.
    const k = def.contrast ?? 0.35;
    const color = gray(def.px, (u, v) => 1 - k * (1 - def.fn(u, v)), true);
    const data = gray(def.px, def.fn, false);
    p = { color, data, size: def.size };
    cache.set(name, p);
  }
  return p;
}

function maps(name: keyof typeof PATTERNS, bumpScale: number, colour = true, roughness = false): Maps {
  const p = pattern(name);
  return { map: colour ? p.color : undefined, bump: p.data, rough: roughness ? p.data : undefined, bumpScale, size: p.size };
}

// ---------- materials ----------

/** World size (metres) one tile of each finish's texture covers: UVs are metres / size. */
export function finishTile(f: Finish): [number, number] {
  return FINISH_TILE[f];
}
const FINISH_TILE: Record<Finish, [number, number]> = {
  wood: [1.2, 0.3],
  fabric: [0.04, 0.04],
  leather: [0.15, 0.15],
  metal: [0.2, 0.2],
  chrome: [1, 1],
  appliance: [0.6, 0.6],
  ceramic: [1, 1],
  lacquer: [0.6, 0.6],
  plastic: [0.6, 0.6],
  stone: [0.5, 0.5],
  plaster: [1, 1],
  leaf: [0.25, 0.25],
  soil: [0.25, 0.25],
};

/**
 * A new physically based material for `finish` in `color`. Textures repeat once per UV unit:
 * give the geometry UVs in tiles of finishTile(finish) (see metricUVs).
 */
export function finishMaterial(finish: Finish, color: string | Color, opts: { side?: Material['side'] } = {}): MeshStandardMaterial {
  const c = new Color(color);
  const base = { color: c, side: opts.side };
  let m: MeshStandardMaterial;
  let t: Maps | null = null;
  switch (finish) {
    case 'wood':
      t = maps('wood', 0.6);
      m = new MeshPhysicalMaterial({ ...base, roughness: 0.55, clearcoat: 0.25, clearcoatRoughness: 0.5 });
      break;
    case 'fabric':
      t = maps('fabric', 1.2);
      m = new MeshPhysicalMaterial({ ...base, roughness: 0.95, sheen: 0.6, sheenRoughness: 0.7, sheenColor: c.clone().lerp(new Color('#ffffff'), 0.35) });
      break;
    case 'leather':
      t = maps('leather', 0.8);
      m = new MeshPhysicalMaterial({ ...base, roughness: 0.5, clearcoat: 0.2, clearcoatRoughness: 0.6 });
      break;
    case 'metal':
      t = maps('brushed', 0.15, false, true);
      m = new MeshStandardMaterial({ ...base, metalness: 0.9, roughness: 0.38 });
      break;
    case 'chrome':
      m = new MeshStandardMaterial({ ...base, metalness: 1, roughness: 0.08 });
      break;
    case 'appliance':
      t = maps('satin', 0.05, false);
      m = new MeshPhysicalMaterial({ ...base, metalness: 0.2, roughness: 0.3, clearcoat: 0.7, clearcoatRoughness: 0.15 });
      break;
    case 'ceramic':
      m = new MeshPhysicalMaterial({ ...base, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05 });
      break;
    case 'lacquer':
      t = maps('satin', 0.08, false);
      m = new MeshPhysicalMaterial({ ...base, roughness: 0.42, clearcoat: 0.3, clearcoatRoughness: 0.35 });
      break;
    case 'plastic':
      t = maps('satin', 0.1, false);
      m = new MeshStandardMaterial({ ...base, roughness: 0.38 });
      break;
    case 'stone':
      t = maps('stone', 1.2, true, true);
      m = new MeshStandardMaterial({ ...base, roughness: 0.75 });
      break;
    case 'plaster':
      t = maps('plaster', 0.5, true);
      m = new MeshStandardMaterial({ ...base, roughness: 0.92 });
      break;
    case 'leaf':
      t = maps('blotch', 0.8);
      m = new MeshPhysicalMaterial({ ...base, roughness: 0.6, sheen: 0.3, sheenColor: c.clone().lerp(new Color('#d8f0a0'), 0.4) });
      break;
    case 'soil':
      t = maps('blotch', 1.5);
      m = new MeshStandardMaterial({ ...base, roughness: 1 });
      break;
  }
  if (t) {
    if (t.map) m.map = t.map;
    if (t.bump) {
      m.bumpMap = t.bump;
      m.bumpScale = t.bumpScale;
    }
    if (t.rough) m.roughnessMap = t.rough;
    // Shared textures carry repeat = 1; tile size goes into the UVs (see metricUVs).
  }
  m.userData.finish = finish;
  return m;
}

/**
 * Box-projected UVs in units of the finish's tile: each vertex takes the two coordinates across
 * its normal's main axis. `scale`: the geometry's units → metres (furniture is modelled in a unit
 * box scaled to the item size). `grainAxis`: the axis (0 x, 1 y, 2 z) the texture's u should
 * follow when a face contains it (wood grain along a board's length).
 */
export function metricUVs(
  geo: BufferGeometry,
  tile: [number, number],
  scale: [number, number, number] = [1, 1, 1],
  grainAxis?: 0 | 1 | 2,
  /** Added to positions (metres): parts side by side don't repeat the same piece of texture. */
  offset: [number, number, number] = [0, 0, 0],
) {
  const pos = geo.getAttribute('position');
  if (!geo.getAttribute('normal')) geo.computeVertexNormals();
  const nor = geo.getAttribute('normal');
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const p = [pos.getX(i) * scale[0] + offset[0], pos.getY(i) * scale[1] + offset[1], pos.getZ(i) * scale[2] + offset[2]];
    const n = [Math.abs(nor.getX(i)), Math.abs(nor.getY(i)), Math.abs(nor.getZ(i))];
    const main = n[0]! >= n[1]! && n[0]! >= n[2]! ? 0 : n[1]! >= n[2]! ? 1 : 2;
    // Face axes in a fixed order: x-faces (z, y), y-faces (x, z), z-faces (x, y).
    let [a, b] = main === 0 ? [2, 1] : main === 1 ? [0, 2] : [0, 1];
    if (grainAxis !== undefined && b === grainAxis) [a, b] = [b, a];
    uv[i * 2] = p[a!]! / tile[0];
    uv[i * 2 + 1] = p[b!]! / tile[1];
  }
  geo.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  return geo;
}
