import { WALL_FINISHES, wallFinishById, type WallFinish } from '@wts/core';
import { setWallFinishResolver } from '..';
import { CanvasTexture, MeshStandardMaterial, NoColorSpace, RepeatWrapping, SRGBColorSpace, type Texture } from 'three';

/**
 * Procedural wall finishes (no image assets): brick, rubble stone, ashlar, wood cladding,
 * render, stucco, board-marked concrete, tiles, metal panels, slate. Each pattern is drawn on a
 * canvas covering a world-size tile (metres); wall UVs are metres along the wall and up, so
 * texture.repeat = 1 / tile size. HD adds a relief (bump) map from the drawing's lightness.
 */

type RGB = [number, number, number];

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
const hash = (s: string) => [...s].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) | 0, 7) >>> 0;
const hexToRgb = (hex: string): RGB => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as RGB;
const tint = (c: RGB, f: number): RGB => c.map((v) => (f >= 0 ? v + (255 - v) * f : v * (1 + f))) as RGB;
const css = (c: RGB) => `rgb(${c.map((v) => Math.max(0, Math.min(255, Math.round(v)))).join(',')})`;

/** Smooth value noise, tileable with the given period (cells per tile) on both axes. */
function makeNoise(seed: number, px: number, py = px) {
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

/** World size (m) of one texture tile: a few pattern units, so the repeat isn't obvious. */
function tileSize(f: WallFinish): [number, number] {
  const [u, v] = f.unit;
  switch (f.pattern) {
    case 'brick':
      return [u * 4, v * 8];
    case 'metro':
      return [u * 4, v * 6];
    case 'ashlar':
      return [u * 4, v * 4];
    case 'stone':
      return [u * 2, u * 2];
    case 'boards-h':
      return [u, v * 6];
    case 'boards-v':
      return [u * 6, v];
    case 'tiles':
      return [u * 5, v * 5];
    case 'concrete':
      return [u * 2, v * 2];
    case 'metal':
      return [u * 2, v * 2];
    case 'slate':
      return [u * 4, v * 4];
    default:
      return [u * 2, v * 2];
  }
}

/** Multiplies the canvas by fine grain (sand, pores) for surfaces that are otherwise flat. */
function grain(ctx: CanvasRenderingContext2D, w: number, h: number, seed: number, amount: number, cellsX: number, cellsY: number, coarse = 0, sand = amount * 0.7) {
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  const n1 = makeNoise(seed, cellsX, cellsY);
  const n2 = makeNoise(seed + 1, cellsX * 6, cellsY * 6);
  const r = rng(seed + 2);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const u = (x / w) * cellsX;
      const v = (y / h) * cellsY;
      const f = 1 + (n1(u, v) - 0.5) * coarse + (n2(u * 6, v * 6) - 0.5) * amount + (r() - 0.5) * sand;
      const i = (y * w + x) * 4;
      d[i] = Math.min(255, d[i]! * f);
      d[i + 1] = Math.min(255, d[i + 1]! * f);
      d[i + 2] = Math.min(255, d[i + 2]! * f);
    }
  ctx.putImageData(img, 0, 0);
}

/**
 * Draws the finish on a w × h canvas covering its tile (W × H metres), base colour `color`.
 * Canvas y grows downwards = metres downwards; the pattern is vertically periodic so it doesn't matter.
 */
function draw(ctx: CanvasRenderingContext2D, f: WallFinish, color: string, w: number, h: number) {
  const [W, H] = tileSize(f);
  const sx = w / W;
  const sy = h / H;
  const base = hexToRgb(color);
  const joint = color.toLowerCase() === f.color.toLowerCase() ? hexToRgb(f.joint) : tint(base, base[0] + base[1] + base[2] > 600 ? -0.12 : 0.25);
  const r = rng(hash(f.id + color));
  const [u, v] = f.unit;
  const fill = (c: RGB, x: number, y: number, ww: number, hh: number) => {
    ctx.fillStyle = css(c);
    // Wrapped across the tile's right edge, so the tile repeats seamlessly.
    for (const dx of [0, -w]) ctx.fillRect(x + dx, y, ww, hh);
  };
  ctx.fillStyle = css(joint);
  ctx.fillRect(0, 0, w, h);

  switch (f.pattern) {
    case 'brick':
    case 'metro': {
      const brick = f.pattern === 'brick';
      const j = brick ? 0.011 : 0.002;
      const rows = Math.round(H / v);
      const cols = Math.round(W / u);
      for (let row = 0; row < rows; row++) {
        const off = row % 2 ? u / 2 : 0;
        for (let col = 0; col <= cols; col++) {
          const x = (col * u + off) * sx;
          const c = tint(base, brick ? (r() - 0.5) * 0.28 : (r() - 0.5) * 0.04);
          fill(c, x + (j / 2) * sx, (row * v + j / 2) * sy, (u - j) * sx, (v - j) * sy);
          if (brick) {
            // Burnt ends and a darker lower edge on some bricks.
            if (r() < 0.25) fill(tint(c, -0.1), x + (j / 2) * sx, (row * v + j / 2) * sy, (u - j) * sx * 0.22, (v - j) * sy);
            fill(tint(c, -0.08), x + (j / 2) * sx, (row * v + v - j * 1.6) * sy, (u - j) * sx, j * 0.6 * sy);
          } else {
            // Glazed tile: light top edge, soft shadow at the bottom.
            fill(tint(c, 0.25), x + (j / 2) * sx, (row * v + j / 2) * sy, (u - j) * sx, 0.004 * sy);
            fill(tint(c, -0.08), x + (j / 2) * sx, (row * v + v - j / 2 - 0.004) * sy, (u - j) * sx, 0.004 * sy);
          }
        }
      }
      grain(ctx, w, h, hash(f.id), brick ? 0.22 : 0.04, Math.round(W * 6), Math.round(H * 6), brick ? 0.08 : 0);
      break;
    }
    case 'tiles': {
      const j = 0.003;
      for (let y = 0; y < Math.round(H / v); y++)
        for (let x = 0; x < Math.round(W / u); x++) {
          const c = tint(base, (r() - 0.5) * 0.05);
          fill(c, (x * u + j / 2) * sx, (y * v + j / 2) * sy, (u - j) * sx, (v - j) * sy);
          fill(tint(c, 0.2), (x * u + j / 2) * sx, (y * v + j / 2) * sy, (u - j) * sx, 0.005 * sy);
        }
      grain(ctx, w, h, hash(f.id), 0.03, Math.round(W * 4), Math.round(H * 4));
      break;
    }
    case 'ashlar':
    case 'slate': {
      const slate = f.pattern === 'slate';
      const j = slate ? 0.004 : 0.008;
      const rows = Math.round(H / v);
      for (let row = 0; row < rows; row++) {
        // Blocks of uneven length that exactly fill the row (so it wraps).
        const n = Math.round(W / u);
        const lens = Array.from({ length: n }, () => 0.7 + r() * 0.6);
        const sum = lens.reduce((a, b) => a + b, 0);
        let x = (row % 2 ? 0.5 : 0) * u;
        for (const l of lens) {
          const len = (l / sum) * W;
          const c = tint(base, (r() - 0.5) * (slate ? 0.22 : 0.16));
          fill(c, (x + j / 2) * sx, (row * v + j / 2) * sy, (len - j) * sx, (v - j) * sy);
          if (slate) fill(tint(c, -0.3), (x + j / 2) * sx, (row * v + v - j / 2 - 0.012) * sy, (len - j) * sx, 0.012 * sy); // overlap shadow
          x += len;
        }
      }
      grain(ctx, w, h, hash(f.id), slate ? 0.08 : 0.14, Math.round(W * 8), Math.round(H * 8), 0.1);
      break;
    }
    case 'stone': {
      // Rubble masonry: a jittered grid of stones (wider than tall), each pixel belongs to the
      // nearest stone; mortar where the two nearest are about equally close. Wraps on both axes.
      const cx = Math.max(2, Math.round(W / 0.3));
      const cy = Math.max(2, Math.round(H / 0.2));
      const pts = Array.from({ length: cx * cy }, () => [0.15 + r() * 0.7, 0.15 + r() * 0.7, (r() - 0.5) * 0.3] as const);
      const img = ctx.createImageData(w, h);
      const d = img.data;
      const jc = joint;
      const mortar = 0.06; // in cell units
      for (let py = 0; py < h; py++)
        for (let px = 0; px < w; px++) {
          const gx = (px / w) * cx;
          const gy = (py / h) * cy;
          const ix = Math.floor(gx);
          const iy = Math.floor(gy);
          let d1 = 9;
          let d2 = 9;
          let best = 0;
          for (let oy = -1; oy <= 1; oy++)
            for (let ox = -1; ox <= 1; ox++) {
              const X = ix + ox;
              const Y = iy + oy;
              const k = (((Y % cy) + cy) % cy) * cx + (((X % cx) + cx) % cx);
              const p = pts[k]!;
              const dx = X + p[0] - gx;
              const dy = Y + p[1] - gy;
              const dd = Math.sqrt(dx * dx * 0.8 + dy * dy * 1.2);
              if (dd < d1) {
                d2 = d1;
                d1 = dd;
                best = k;
              } else if (dd < d2) d2 = dd;
            }
          const edge = d2 - d1;
          const i = (py * w + px) * 4;
          let c: RGB;
          if (edge < mortar) c = jc;
          else {
            // Stone shade, darker towards its edge (rounded face).
            const s = pts[best]![2] - Math.max(0, 0.18 - edge) * 0.9;
            c = tint(base, s);
          }
          d[i] = c[0];
          d[i + 1] = c[1];
          d[i + 2] = c[2];
          d[i + 3] = 255;
        }
      ctx.putImageData(img, 0, 0);
      grain(ctx, w, h, hash(f.id), 0.16, Math.round(W * 10), Math.round(H * 10), 0.12);
      break;
    }
    case 'boards-h':
    case 'boards-v': {
      const horiz = f.pattern === 'boards-h';
      const bw = horiz ? v : u; // board width
      const n = Math.round((horiz ? H : W) / bw);
      const gap = 0.008;
      const len = horiz ? W : H;
      for (let i = 0; i < n; i++) {
        // Two boards per row, butt joint at a random place (wraps).
        const cut = r() * len;
        for (const [a, b] of [[cut - len, cut], [cut, cut + len]] as const) {
          const c = tint(base, (r() - 0.5) * 0.2);
          if (horiz) {
            fill(c, a * sx + 1, (i * bw + gap) * sy, (b - a) * sx - 2, (bw - gap) * sy);
            fill(tint(c, 0.12), a * sx + 1, (i * bw + gap) * sy, (b - a) * sx - 2, 0.006 * sy); // lit top edge
          } else {
            ctx.fillStyle = css(c);
            for (const dy of [0, -h]) ctx.fillRect((i * bw + gap) * sx, a * sy + 1 + dy, (bw - gap) * sx, (b - a) * sy - 2);
            ctx.fillStyle = css(tint(c, 0.12));
            for (const dy of [0, -h]) ctx.fillRect((i * bw + gap) * sx, a * sy + 1 + dy, 0.006 * sx, (b - a) * sy - 2);
          }
        }
      }
      // Grain: streaks along the boards.
      const img = ctx.getImageData(0, 0, w, h);
      const d = img.data;
      const cells = 6;
      const n1 = makeNoise(hash(f.id) + 5, horiz ? Math.round(len * 2) : Math.round(W / bw) * cells, horiz ? Math.round(H / bw) * cells : Math.round(len * 2));
      const n2 = makeNoise(hash(f.id) + 9, horiz ? Math.round(len * 3) : Math.round(W / bw) * 30, horiz ? Math.round(H / bw) * 30 : Math.round(len * 3));
      for (let py = 0; py < h; py++)
        for (let px = 0; px < w; px++) {
          const U = px / w;
          const V = py / h;
          const g =
            1 +
            (horiz
              ? (n1(U * Math.round(len * 2), V * Math.round(H / bw) * cells) - 0.5) * 0.18 + (n2(U * Math.round(len * 3), V * Math.round(H / bw) * 30) - 0.5) * 0.12
              : (n1(U * Math.round(W / bw) * cells, V * Math.round(len * 2)) - 0.5) * 0.18 + (n2(U * Math.round(W / bw) * 30, V * Math.round(len * 3)) - 0.5) * 0.12);
          const i = (py * w + px) * 4;
          d[i] = Math.min(255, d[i]! * g);
          d[i + 1] = Math.min(255, d[i + 1]! * g);
          d[i + 2] = Math.min(255, d[i + 2]! * g);
        }
      ctx.putImageData(img, 0, 0);
      break;
    }
    case 'concrete': {
      // Board-formed panels: faint panel joints, a darker rim, tie holes, mottled cement.
      ctx.fillStyle = css(base);
      ctx.fillRect(0, 0, w, h);
      grain(ctx, w, h, hash(f.id), 0.08, Math.round(W * 5), Math.round(H * 5), 0.16);
      for (let y = 0; y < Math.round(H / v); y++)
        for (let x = 0; x < Math.round(W / u); x++) {
          ctx.fillStyle = css(joint);
          ctx.fillRect(x * u * sx, y * v * sy, u * sx, Math.max(1, 0.004 * sy));
          ctx.fillRect(x * u * sx, y * v * sy, Math.max(1, 0.004 * sx), v * sy);
          ctx.fillStyle = css(tint(joint, -0.45));
          for (const [fx, fy] of [[0.2, 0.25], [0.8, 0.25], [0.2, 0.75], [0.8, 0.75]] as const) {
            ctx.beginPath();
            ctx.arc((x + fx) * u * sx, (y + fy) * v * sy, 0.012 * sx, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      break;
    }
    case 'metal': {
      // Standing-seam panels: a raised seam every unit, lit on one side and shaded on the other.
      ctx.fillStyle = css(base);
      ctx.fillRect(0, 0, w, h);
      const n = Math.round(W / u);
      for (let i = 0; i < n; i++) {
        const x = i * u * sx;
        const grad = ctx.createLinearGradient(x, 0, x + u * sx, 0);
        grad.addColorStop(0, css(tint(base, 0.06)));
        grad.addColorStop(1, css(tint(base, -0.06)));
        ctx.fillStyle = grad;
        ctx.fillRect(x, 0, u * sx, h);
        ctx.fillStyle = css(tint(base, 0.3));
        ctx.fillRect(x, 0, Math.max(1, 0.006 * sx), h);
        ctx.fillStyle = css(joint);
        ctx.fillRect(x + 0.006 * sx, 0, Math.max(1, 0.01 * sx), h);
      }
      grain(ctx, w, h, hash(f.id), 0.02, Math.round(W * 2), Math.round(H * 2), 0.04);
      break;
    }
    case 'stucco': {
      // Gotelé: soft blobs of thicker paint.
      ctx.fillStyle = css(base);
      ctx.fillRect(0, 0, w, h);
      const count = Math.round(W * H * 900);
      for (let i = 0; i < count; i++) {
        const x = r() * w;
        const y = r() * h;
        const rad = (0.002 + r() * 0.006) * sx;
        const g = ctx.createRadialGradient(x - rad * 0.3, y - rad * 0.3, 0, x, y, rad);
        g.addColorStop(0, css(tint(base, 0.08)));
        g.addColorStop(0.7, css(tint(base, -0.02)));
        g.addColorStop(1, css(tint(base, -0.06)));
        ctx.fillStyle = g;
        // Copies across the edges, so blobs there wrap round to the other side.
        for (const dx of [-w, 0, w])
          for (const dy of [-h, 0, h]) {
            ctx.beginPath();
            ctx.arc(x + dx, y + dy, rad, 0, Math.PI * 2);
            ctx.fill();
          }
      }
      grain(ctx, w, h, hash(f.id), 0.04, Math.round(W * 6), Math.round(H * 6));
      break;
    }
    default: {
      // Render (monocapa): sand-textured, with soft clouding.
      ctx.fillStyle = css(base);
      ctx.fillRect(0, 0, w, h);
      // Fine sand per pixel; only faint, large clouding (value-noise cells would show as blocks).
      grain(ctx, w, h, hash(f.id), 0.02, Math.round(W * 2), Math.round(H * 2), 0.07, 0.16);
    }
  }
}

const ROUGHNESS: Record<WallFinish['pattern'], number> = {
  brick: 0.92,
  stone: 0.95,
  ashlar: 0.9,
  'boards-h': 0.75,
  'boards-v': 0.75,
  render: 0.95,
  stucco: 0.9,
  concrete: 0.85,
  tiles: 0.25,
  metro: 0.2,
  metal: 0.45,
  slate: 0.6,
};
const BUMP: Record<WallFinish['pattern'], number> = {
  brick: 3,
  stone: 4,
  ashlar: 2.5,
  'boards-h': 2,
  'boards-v': 2,
  render: 1.5,
  stucco: 2.5,
  concrete: 1.2,
  tiles: 1.5,
  metro: 2,
  metal: 1.5,
  slate: 2.5,
};

/** Normal: 256 px per metre (max 1024); HD: 3× that, smaller on phones (shared GPU memory). */
const HD_SCALE = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches ? 2 : 3;
const textures = new Map<string, Texture>();

function tileCanvas(f: WallFinish, color: string, hd: boolean): HTMLCanvasElement {
  const [W, H] = tileSize(f);
  const ppm = Math.min(256 * (hd ? HD_SCALE : 1), (hd ? 2048 : 1024) / Math.max(W, H));
  const c = document.createElement('canvas');
  c.width = Math.max(16, Math.round(W * ppm));
  c.height = Math.max(16, Math.round(H * ppm));
  draw(c.getContext('2d', { willReadFrequently: true })!, f, color, c.width, c.height);
  return c;
}

function toTexture(canvas: HTMLCanvasElement, f: WallFinish, srgb: boolean): Texture {
  const [W, H] = tileSize(f);
  const t = new CanvasTexture(canvas);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace;
  t.anisotropy = 8;
  // Canvas y runs down while v runs up: flip so the lit top edges face up.
  t.repeat.set(1 / W, -1 / H);
  return t;
}

/** Relief from lightness: joints and grooves (the darkest lines) sink. */
function bumpFrom(canvas: HTMLCanvasElement): HTMLCanvasElement {
  const { width: w, height: h } = canvas;
  const d = canvas.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, w, h).data;
  const lum = new Float32Array(w * h);
  let lo = 1;
  let hi = 0;
  for (let i = 0; i < lum.length; i++) {
    const l = (0.299 * d[i * 4]! + 0.587 * d[i * 4 + 1]! + 0.114 * d[i * 4 + 2]!) / 255;
    lum[i] = l;
    if (l < lo) lo = l;
    if (l > hi) hi = l;
  }
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const ctx = out.getContext('2d')!;
  const img = ctx.createImageData(w, h);
  const span = Math.max(1e-3, hi - lo);
  for (let i = 0; i < lum.length; i++) {
    const g = Math.round(Math.pow((lum[i]! - lo) / span, 0.5) * 255);
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = g;
    img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return out;
}

function texturesFor(f: WallFinish, color: string, hd: boolean): { map: Texture; bump?: Texture } {
  const key = `${f.id}|${color}|${hd ? 'hd' : ''}`;
  const hit = textures.get(key);
  if (hit) return { map: hit, bump: textures.get(key + ':bump') };
  const canvas = tileCanvas(f, color, hd);
  const map = toTexture(canvas, f, true);
  textures.set(key, map);
  if (!hd) return { map };
  const bump = toTexture(bumpFrom(canvas), f, false);
  textures.set(key + ':bump', bump);
  return { map, bump };
}

export function wallFinishMaterial3D(id: string, color: string, hd: boolean): MeshStandardMaterial | null {
  const f = wallFinishById(id);
  if (!f) return null;
  const { map, bump } = texturesFor(f, color, hd);
  const metal = f.pattern === 'metal';
  return new MeshStandardMaterial({
    map,
    bumpMap: bump ?? null,
    bumpScale: BUMP[f.pattern],
    roughness: ROUGHNESS[f.pattern],
    metalness: metal ? 0.45 : 0,
  });
}

const thumbs = new Map<string, string>();
/** 64 px swatch showing ~1 m of the finish (data URL), for pickers. */
export function wallFinishThumbnail(id: string, color?: string): string {
  const f = wallFinishById(id);
  if (!f) return '';
  const c0 = color ?? f.color;
  const key = `${id}|${c0}`;
  let url = thumbs.get(key);
  if (!url) {
    const [W, H] = tileSize(f);
    const ppm = 64; // 1 m → 64 px
    const tile = document.createElement('canvas');
    tile.width = Math.max(4, Math.round(W * ppm * 2));
    tile.height = Math.max(4, Math.round(H * ppm * 2));
    draw(tile.getContext('2d')!, f, c0, tile.width, tile.height);
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const ctx = c.getContext('2d')!;
    // Drawn at 2× and scaled down for crisper joints.
    ctx.scale(0.5, 0.5);
    ctx.fillStyle = ctx.createPattern(tile, 'repeat')!;
    ctx.fillRect(0, 0, 128, 128);
    url = c.toDataURL();
    thumbs.set(key, url);
  }
  return url;
}

let installed = false;
/** Registers the textured wall finishes with the 3D builder (idempotent). */
export function installWallTextures() {
  if (installed) return;
  installed = true;
  setWallFinishResolver((id, color, { hd }) => wallFinishMaterial3D(id, color, hd));
}

export { WALL_FINISHES };
