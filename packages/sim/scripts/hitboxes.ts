import { BRIDGE, CATALOG } from '@wts/core';
import { buildFurniture } from '@wts/three-builder';
import { Box3, Matrix4, Mesh } from 'three';

type Part = [number, number, number, number, number, number];

/**
 * Bullet boxes of every catalog item, taken from its 3D model: one box per part, in the model's
 * unit box. Parts inside others and tiny details are dropped.
 */
export function computeHitboxes(): Record<string, Part[]> {
  const out: Record<string, Part[]> = {};
  for (const c of CATALOG) {
    if (c.loose || c.soft || c.size.h < 0.05) continue;
    if (c.slope) {
      // Solid under its way, in steps: the box of a slanted part would be the whole thing.
      const n = 14;
      const way = (t: number) => (c.slope === 'ramp' ? t : BRIDGE.deck * Math.min(1, t / BRIDGE.ramp, (1 - t) / BRIDGE.ramp));
      const r = (v: number) => Math.round(v * 1000) / 1000 + 0;
      out[c.id] = Array.from({ length: n }, (_, i): Part => [-0.5, 0.5, 0, r(Math.max(0.01, way((i + 0.5) / n))), r(0.5 - (i + 1) / n), r(0.5 - i / n)]);
      continue;
    }
    const g = buildFurniture({ id: 'x', catalogId: c.id, position: [0, 0, 0], rotationY: 0, size: c.size });
    g.updateMatrixWorld(true);
    const toUnit = new Matrix4().makeScale(1 / c.size.w, 1 / c.size.h, 1 / c.size.d);
    const parts: Part[] = [];
    g.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      const b = new Box3().setFromObject(o, true).applyMatrix4(toUnit);
      const p = [b.min.x, b.max.x, b.min.y, b.max.y, b.min.z, b.max.z].map((v) => Math.round(v * 1000) / 1000 + 0) as Part;
      const dims = [(p[1] - p[0]) * c.size.w, (p[3] - p[2]) * c.size.h, (p[5] - p[4]) * c.size.d].sort((x, y) => x - y);
      if (dims[1]! < 0.025) return;
      parts.push(p);
    });
    const vol = (p: Part) => (p[1] - p[0]) * (p[3] - p[2]) * (p[5] - p[4]);
    const inside = (a: Part, b: Part) => {
      const e = 0.02;
      return a[0] >= b[0] - e && a[1] <= b[1] + e && a[2] >= b[2] - e && a[3] <= b[3] + e && a[4] >= b[4] - e && a[5] <= b[5] + e;
    };
    parts.sort((a, b) => vol(b) - vol(a));
    const kept: Part[] = [];
    for (const p of parts) if (!kept.some((k) => inside(p, k))) kept.push(p);
    out[c.id] = kept;
  }
  return out;
}

/** One item per line: readable diffs. */
export const formatHitboxes = (h: Record<string, Part[]>) =>
  `{\n${Object.entries(h)
    .map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`)
    .join(',\n')}\n}\n`;
