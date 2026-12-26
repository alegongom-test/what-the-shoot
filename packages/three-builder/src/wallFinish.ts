import { wallFinishById } from '@wts/core';
import { DataTexture, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace, type Material } from 'three';
import { isHighDetail } from './finish';

/**
 * Wall finishes (brick, stone, wood cladding, render, tiles…) on a wall face or a garden wall.
 * The builder only knows the catalog entry; the app registers a resolver that draws the
 * procedural texture (a canvas: not available in Node / tests). Geometry carries UVs in metres
 * (u along the wall, v up), so the resolver's textures repeat once per metre-sized tile.
 *
 * The resolver must return a new material on each call (meshes dispose their materials);
 * textures may be shared.
 */
export type WallFinishResolver = (finishId: string, color: string, opts: { hd: boolean }) => Material | null;

let wallFinishResolver: WallFinishResolver | null = null;

export function setWallFinishResolver(fn: WallFinishResolver | null) {
  wallFinishResolver = fn;
}

/** Material for a finish id (unknown ids: plain colour). `color` replaces the finish's base colour. */
export function wallFinishMaterial(finishId: string, color?: string): Material {
  const f = wallFinishById(finishId);
  const c = color ?? f?.color ?? '#cccccc';
  const m = f && wallFinishResolver?.(f.id, c, { hd: isHighDetail() });
  if (m) {
    m.userData.wallFinish = f.id;
    return m;
  }
  const out = new MeshStandardMaterial({
    color: c,
    roughness: f?.pattern === 'metal' ? 0.45 : f?.pattern === 'tiles' || f?.pattern === 'metro' ? 0.35 : 0.9,
    metalness: f?.pattern === 'metal' ? 0.5 : 0,
  });
  if (f) out.userData.wallFinish = f.id;
  return out;
}

let meshTex: DataTexture | null = null;
/**
 * Diamond wire mesh (simple-twist fencing), 64 px per 5 cm diamond, white wire on transparent:
 * built here from pixels (no canvas needed) and used with alphaTest. UVs in metres → repeat 20.
 */
export function wireMeshTexture(): DataTexture {
  if (meshTex) return meshTex;
  const N = 64;
  const data = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      // Two diagonal wires per tile: |x - y| and |x + y - N| near 0 (mod N).
      const d1 = Math.abs(((x - y + N) % N) - 0);
      const d2 = Math.abs(((x + y) % N) - 0);
      const near = Math.min(d1, N - d1, d2, N - d2);
      const a = near <= 2 ? 255 : near <= 3 ? 120 : 0;
      const i = (y * N + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 255;
      data[i + 3] = a;
    }
  }
  meshTex = new DataTexture(data, N, N);
  meshTex.wrapS = meshTex.wrapT = RepeatWrapping;
  meshTex.repeat.set(20, 20);
  meshTex.colorSpace = SRGBColorSpace;
  meshTex.needsUpdate = true;
  return meshTex;
}

let reedTex: DataTexture | null = null;
/**
 * Reed screen (cañizo): thin vertical canes of varying shade with tying wires every 40 cm;
 * a 1 m tile, greyscale so the material colour tints it.
 */
export function reedTexture(): DataTexture {
  if (reedTex) return reedTex;
  const W = 128;
  const Hh = 64;
  const data = new Uint8Array(W * Hh * 4);
  let s = 7;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  // Canes ~8 mm: 128 px per metre → ~1 px each is too thin; use 4 px per cane (≈3 cm visual
  // rhythm, reads well from a few metres) with a dark gap pixel.
  const shade = Array.from({ length: W / 4 }, () => 0.85 + rnd() * 0.15);
  for (let y = 0; y < Hh; y++) {
    for (let x = 0; x < W; x++) {
      const k = x % 4;
      let v = k === 3 ? 0.6 : shade[Math.floor(x / 4)]! * (k === 1 ? 1 : 0.93);
      // Node rings on the canes, offset per cane.
      if ((y + Math.floor(x / 4) * 11) % 48 === 0) v *= 0.8;
      // Tying wire (3 per metre → every ~21 px).
      if (y % 21 === 0) v *= 0.55;
      const i = (y * W + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = Math.round(255 * Math.min(1, v));
      data[i + 3] = 255;
    }
  }
  reedTex = new DataTexture(data, W, Hh);
  reedTex.wrapS = reedTex.wrapT = RepeatWrapping;
  reedTex.repeat.set(1, 1);
  reedTex.colorSpace = SRGBColorSpace;
  reedTex.needsUpdate = true;
  return reedTex;
}
