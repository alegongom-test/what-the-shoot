import { FLOOR_TYPES, floorTypeById, type FloorType } from '@wts/core';
import { isHighDetail, setFloorMaterialResolver } from '..';
import { installWallTextures } from './wallTextures';
import { CanvasTexture, MeshPhysicalMaterial, MeshStandardMaterial, NoColorSpace, RepeatWrapping, SRGBColorSpace, type Texture } from 'three';

/**
 * Procedural floor textures (no image assets). Each pattern is drawn on a canvas covering a
 * world-size tile (metres); floor UVs are plan metres, so texture.repeat = 1 / world size.
 */

/** Deterministic PRNG so textures look the same on every load. */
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

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const rgb = (c: [number, number, number]) => `rgb(${c.map((v) => Math.max(0, Math.min(255, Math.round(v)))).join(',')})`;
/** Shift a colour's lightness by f (-1..1). */
function tint(base: [number, number, number], f: number): [number, number, number] {
  return base.map((v) => (f >= 0 ? v + (255 - v) * f : v * (1 + f))) as [number, number, number];
}

/** World size (metres) covered by one texture tile, x and y. */
function worldSize(t: FloorType): [number, number] {
  switch (t.pattern) {
    case 'planks':
      return [t.unit * 8, t.unit * 8];
    case 'herringbone':
      return [t.unit * 10, t.unit * 10]; // period 2·L with L = 5·w
    case 'tiles':
      return [t.unit * 2, t.unit * 2];
    case 'hexagon':
      return [t.unit * 3, t.unit * Math.sqrt(3)];
    default:
      return [t.unit, t.unit];
  }
}

/** Value noise with smooth interpolation, tileable over `period` cells. */
function makeNoise(seed: number, period: number) {
  const r = rng(seed);
  const grid = Array.from({ length: period * period }, () => r());
  const at = (x: number, y: number) => grid[(((y % period) + period) % period) * period + (((x % period) + period) % period)]!;
  const smooth = (t: number) => t * t * (3 - 2 * t);
  return (x: number, y: number) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const tx = smooth(x - xi);
    const ty = smooth(y - yi);
    const a = at(xi, yi) + (at(xi + 1, yi) - at(xi, yi)) * tx;
    const b = at(xi, yi + 1) + (at(xi + 1, yi + 1) - at(xi, yi + 1)) * tx;
    return a + (b - a) * ty;
  };
}

function noiseFill(ctx: CanvasRenderingContext2D, w: number, h: number, fn: (u: number, v: number) => [number, number, number]) {
  const img = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const [r, g, b] = fn(x / w, y / h);
      const i = (y * w + x) * 4;
      img.data[i] = r;
      img.data[i + 1] = g;
      img.data[i + 2] = b;
      img.data[i + 3] = 255;
    }
  ctx.putImageData(img, 0, 0);
}

/** Draw pattern `t` on a w×h px canvas covering its world size. */
function draw(ctx: CanvasRenderingContext2D, t: FloorType, w: number, h: number) {
  const base = hexToRgb(t.color);
  const [W, H] = worldSize(t);
  const sx = w / W;
  const sy = h / H;
  const r = rng(t.id.length * 7919 + t.unit * 1000);
  ctx.fillStyle = rgb(base);
  ctx.fillRect(0, 0, w, h);

  switch (t.pattern) {
    case 'planks': {
      const rows = Math.round(H / t.unit);
      for (let row = 0; row < rows; row++) {
        let x = -r() * 1.2;
        while (x < W) {
          const len = 0.8 + r() * 0.8;
          const c = tint(base, (r() - 0.5) * 0.22);
          ctx.fillStyle = rgb(c);
          // Wrap planks that cross the tile edge so the texture tiles seamlessly.
          for (const off of [0, W]) ctx.fillRect((x - off) * sx, row * t.unit * sy, len * sx, t.unit * sy);
          ctx.strokeStyle = rgb(tint(c, -0.12));
          ctx.lineWidth = Math.max(1, sy * 0.004);
          for (let g = 0; g < 5; g++) {
            const gy = (row * t.unit + (0.15 + r() * 0.7) * t.unit) * sy;
            ctx.beginPath();
            ctx.moveTo(Math.max(0, x * sx), gy);
            ctx.lineTo(Math.min(w, (x + len) * sx), gy + (r() - 0.5) * 2);
            ctx.stroke();
          }
          ctx.fillStyle = rgb(tint(base, -0.45));
          for (const off of [0, W]) ctx.fillRect((x + len - off) * sx - 1, row * t.unit * sy, 2, t.unit * sy);
          x += len;
        }
        ctx.fillStyle = rgb(tint(base, -0.4));
        ctx.fillRect(0, row * t.unit * sy, w, Math.max(1, sy * 0.003));
      }
      break;
    }
    case 'herringbone': {
      // Planks of w × L (L = 5w) in a staircase strip; strips repeat every (L, -L).
      const pw = t.unit;
      const L = pw * 5;
      ctx.lineWidth = Math.max(1, sx * 0.003);
      for (let m = -4; m <= 4; m++)
        for (let k = -30; k <= 30; k++) {
          const hx = k * pw + m * L;
          const hy = k * pw - m * L;
          const rects: [number, number, number, number][] = [
            [hx, hy, L, pw],
            [hx + L, hy + pw - L, pw, L],
          ];
          for (const [x, y, rw, rh] of rects) {
            if (x > W || y > H || x + rw < 0 || y + rh < 0) continue;
            const c = tint(base, (r() - 0.5) * 0.24);
            ctx.fillStyle = rgb(c);
            ctx.strokeStyle = rgb(tint(base, -0.45));
            ctx.fillRect(x * sx, y * sy, rw * sx, rh * sy);
            ctx.strokeRect(x * sx, y * sy, rw * sx, rh * sy);
          }
        }
      break;
    }
    case 'tiles': {
      const n = Math.round(W / t.unit);
      const grout = Math.max(1, sx * 0.004);
      for (let i = 0; i < n; i++)
        for (let j = 0; j < n; j++) {
          ctx.fillStyle = rgb(tint(base, (r() - 0.5) * 0.06));
          ctx.fillRect(i * t.unit * sx + grout, j * t.unit * sy + grout, t.unit * sx - 2 * grout, t.unit * sy - 2 * grout);
        }
      ctx.fillStyle = rgb(tint(base, -0.25));
      for (let i = 0; i <= n; i++) {
        ctx.fillRect(i * t.unit * sx - grout, 0, 2 * grout, h);
        ctx.fillRect(0, i * t.unit * sy - grout, w, 2 * grout);
      }
      break;
    }
    case 'hexagon': {
      // Flat-top hexagons of circumradius `unit`; one tile = 3·r × √3·r.
      const R = t.unit;
      const hexPath = (cx: number, cy: number, rr: number) => {
        ctx.beginPath();
        for (let i = 0; i < 6; i++) {
          const a = (Math.PI / 3) * i;
          ctx.lineTo((cx + rr * Math.cos(a)) * sx, (cy + rr * Math.sin(a)) * sy);
        }
        ctx.closePath();
      };
      ctx.fillStyle = rgb(tint(base, -0.35));
      ctx.fillRect(0, 0, w, h);
      for (let i = -1; i <= 3; i++)
        for (let j = -1; j <= 2; j++) {
          const cx = i * 1.5 * R;
          const cy = j * Math.sqrt(3) * R + (i % 2 ? (Math.sqrt(3) / 2) * R : 0);
          hexPath(cx, cy, R * 0.96);
          ctx.fillStyle = rgb(tint(base, (i + j) % 2 ? 0.55 : 0.05));
          ctx.fill();
          hexPath(cx, cy, R * 0.45);
          ctx.fillStyle = rgb(tint(base, -0.15));
          ctx.fill();
        }
      break;
    }
    case 'marble': {
      const n1 = makeNoise(11, 8);
      const n2 = makeNoise(29, 16);
      noiseFill(ctx, w, h, (u, v) => {
        const turb = n1(u * 8, v * 8) * 0.6 + n2(u * 16, v * 16) * 0.4;
        const vein = Math.abs(Math.sin((u + v) * Math.PI * 3 + turb * 6));
        const f = Math.pow(vein, 0.18) - 1; // dark thin veins
        return tint(base, f * 0.35 + (turb - 0.5) * 0.05);
      });
      ctx.fillStyle = rgb(tint(base, -0.2));
      ctx.fillRect(0, 0, w, 1);
      ctx.fillRect(0, 0, 1, h);
      break;
    }
    case 'concrete': {
      const n1 = makeNoise(5, 6);
      const n2 = makeNoise(17, 32);
      const n3 = makeNoise(41, 64);
      noiseFill(ctx, w, h, (u, v) => tint(base, (n1(u * 6, v * 6) - 0.5) * 0.14 + (n2(u * 32, v * 32) - 0.5) * 0.06 + (n3(u * 64, v * 64) - 0.5) * 0.05));
      break;
    }
    case 'grass': {
      const n1 = makeNoise(23, 4);
      const n2 = makeNoise(29, 128);
      noiseFill(ctx, w, h, (u, v) => {
        const blade = n2(u * 128, v * 128 + u * 40);
        return tint(base, (n1(u * 4, v * 4) - 0.5) * 0.25 + (blade - 0.5) * 0.4);
      });
      break;
    }
    case 'gravel': {
      const n1 = makeNoise(31, 8);
      noiseFill(ctx, w, h, (u, v) => tint(base, (n1(u * 8, v * 8) - 0.5) * 0.12));
      // Pebbles: small ellipses in varied tones.
      for (let i = 0; i < 2600; i++) {
        const x = r() * w;
        const y = r() * h;
        const rad = (0.004 + r() * 0.01) * sx;
        ctx.fillStyle = rgb(tint(base, (r() - 0.5) * 0.5));
        ctx.beginPath();
        ctx.ellipse(x, y, rad, rad * (0.6 + r() * 0.4), r() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 'carpet': {
      const n1 = makeNoise(3, 64);
      const n2 = makeNoise(9, 8);
      noiseFill(ctx, w, h, (u, v) => tint(base, (n1(u * 64, v * 64) - 0.5) * 0.25 + (n2(u * 8, v * 8) - 0.5) * 0.06));
      break;
    }
  }
}

const ROUGHNESS: Record<FloorType['pattern'], number> = {
  planks: 0.6,
  herringbone: 0.6,
  tiles: 0.35,
  hexagon: 0.45,
  marble: 0.2,
  concrete: 0.75,
  carpet: 1,
  grass: 1,
  gravel: 0.95,
};

const textures = new Map<string, Texture>();

function canvasTexture(canvas: HTMLCanvasElement, t: FloorType, color: boolean): Texture {
  const [W, H] = worldSize(t);
  const tex = new CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = RepeatWrapping;
  tex.colorSpace = color ? SRGBColorSpace : NoColorSpace;
  tex.anisotropy = 8;
  tex.repeat.set(1 / W, 1 / H);
  return tex;
}

function drawTile(t: FloorType, px: number): HTMLCanvasElement {
  const [W, H] = worldSize(t);
  const canvas = document.createElement('canvas');
  canvas.width = px;
  canvas.height = Math.round((px * H) / W);
  draw(canvas.getContext('2d')!, t, canvas.width, canvas.height);
  return canvas;
}

function textureFor(t: FloorType): Texture {
  let tex = textures.get(t.id);
  if (tex) return tex;
  tex = canvasTexture(drawTile(t, 512), t, true);
  textures.set(t.id, tex);
  return tex;
}

// ---------- high definition ----------

/** Phones get a smaller (still sharper) HD tile: GPU memory is shared with everything else. */
const HD_PX = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches ? 1024 : 2048;

/**
 * HD floor: a larger tile with extra surface detail (wood grain, stone pores) and a relief map
 * from its lightness, so joints, grout and plank gaps sink and catch the light.
 */
function hdTextures(t: FloorType): { map: Texture; bump: Texture } {
  const key = `hd:${t.id}`;
  const hit = textures.get(key);
  if (hit) return { map: hit, bump: textures.get(key + ':bump')! };
  const canvas = drawTile(t, HD_PX);
  const ctx = canvas.getContext('2d')!;
  const { width: w, height: h } = canvas;
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  const wood = t.pattern === 'planks' || t.pattern === 'herringbone';
  const [W] = worldSize(t);
  // Detail noise in world units: grain streaks (long along x) for wood, pores for the rest.
  const cells = Math.max(4, Math.round(W * (wood ? 6 : 40)));
  const n1 = makeNoise(t.id.length * 31 + 7, cells);
  const n2 = makeNoise(t.id.length * 17 + 3, cells * 8);
  const lum = new Float32Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const v = y / h;
      const detail = wood
        ? (n1(u * cells, v * cells * 12) - 0.5) * 0.14 + (n2(u * cells * 8, v * cells * 40) - 0.5) * 0.06
        : (n1(u * cells, v * cells) - 0.5) * 0.05 + (n2(u * cells * 8, v * cells * 8) - 0.5) * 0.04;
      const i = (y * w + x) * 4;
      const f = 1 + detail;
      d[i] = Math.min(255, d[i]! * f);
      d[i + 1] = Math.min(255, d[i + 1]! * f);
      d[i + 2] = Math.min(255, d[i + 2]! * f);
      lum[y * w + x] = (0.299 * d[i]! + 0.587 * d[i + 1]! + 0.114 * d[i + 2]!) / 255;
    }
  ctx.putImageData(img, 0, 0);
  // Relief: lightness, stretched so the darkest lines (joints) are the deepest.
  let lo = 1;
  let hi = 0;
  for (const l of lum) {
    if (l < lo) lo = l;
    if (l > hi) hi = l;
  }
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = w;
  bumpCanvas.height = h;
  const bctx = bumpCanvas.getContext('2d')!;
  const bimg = bctx.createImageData(w, h);
  const span = Math.max(1e-3, hi - lo);
  for (let i = 0; i < lum.length; i++) {
    const g = Math.round(Math.pow((lum[i]! - lo) / span, 0.6) * 255);
    bimg.data[i * 4] = bimg.data[i * 4 + 1] = bimg.data[i * 4 + 2] = g;
    bimg.data[i * 4 + 3] = 255;
  }
  bctx.putImageData(bimg, 0, 0);
  const map = canvasTexture(canvas, t, true);
  const bump = canvasTexture(bumpCanvas, t, false);
  textures.set(key, map);
  textures.set(key + ':bump', bump);
  return { map, bump };
}

/** HD finish per pattern: varnished wood, glazed tiles, polished marble... */
const HD_FINISH: Record<FloorType['pattern'], { roughness: number; clearcoat: number; bump: number; sheen?: number }> = {
  planks: { roughness: 0.5, clearcoat: 0.35, bump: 1.2 },
  herringbone: { roughness: 0.5, clearcoat: 0.35, bump: 1.2 },
  tiles: { roughness: 0.25, clearcoat: 0.6, bump: 1.5 },
  hexagon: { roughness: 0.35, clearcoat: 0.4, bump: 1.5 },
  marble: { roughness: 0.12, clearcoat: 0.9, bump: 0.3 },
  concrete: { roughness: 0.7, clearcoat: 0, bump: 1 },
  carpet: { roughness: 1, clearcoat: 0, bump: 2, sheen: 0.6 },
  grass: { roughness: 1, clearcoat: 0, bump: 3, sheen: 0.4 },
  gravel: { roughness: 0.95, clearcoat: 0, bump: 4 },
};

function hdMaterial(t: FloorType) {
  const { map, bump } = hdTextures(t);
  const f = HD_FINISH[t.pattern];
  return new MeshPhysicalMaterial({
    map,
    bumpMap: bump,
    bumpScale: f.bump,
    roughness: f.roughness,
    clearcoat: f.clearcoat,
    clearcoatRoughness: 0.2,
    sheen: f.sheen ?? 0,
    sheenColor: f.sheen ? t.color : undefined,
  });
}

const thumbs = new Map<string, string>();
/** Small preview (data URL) for the floor picker. */
export function floorThumbnail(id: string): string {
  const t = floorTypeById(id);
  if (!t) return '';
  let url = thumbs.get(id);
  if (!url) {
    const c = document.createElement('canvas');
    c.width = c.height = 72;
    const ctx = c.getContext('2d')!;
    // Show ~1.2 m of floor: draw the tile and repeat it.
    const [W, H] = worldSize(t);
    const tile = document.createElement('canvas');
    tile.width = Math.max(8, Math.round((72 * W) / 1.2));
    tile.height = Math.max(8, Math.round((72 * H) / 1.2));
    draw(tile.getContext('2d')!, t, tile.width, tile.height);
    ctx.fillStyle = ctx.createPattern(tile, 'repeat')!;
    ctx.fillRect(0, 0, 72, 72);
    url = c.toDataURL();
    thumbs.set(id, url);
  }
  return url;
}

let installed = false;
/** Register the floor material resolver with the scene builder (idempotent). */
export function installFloorTextures() {
  // Wall finishes register at the same moment (every 3D view and the GLB export call this).
  installWallTextures();
  if (installed) return;
  installed = true;
  setFloorMaterialResolver((room) => {
    const t = floorTypeById(room.floorMaterial?.id);
    if (!t) return null;
    if (isHighDetail()) return hdMaterial(t);
    return new MeshStandardMaterial({ map: textureFor(t), roughness: ROUGHNESS[t.pattern] });
  });
}

export { FLOOR_TYPES };
