import { describe, expect, it } from 'vitest';
import { buildRig } from '../src/rig';
import { thin } from '../src/merge';
import { DEFAULT_SKIN, PIECES } from '../src/skin';
import { buildWeapon } from '../src/weapons';

const tris = (g: { index: { count: number } | null }) => g.index!.count / 3;

describe('the light version of things far away', () => {
  it('of a character has a small part of the triangles and the same size', () => {
    let [full, light] = [0, 0];
    for (const m of buildRig(DEFAULT_SKIN, PIECES).meshes) {
      const t = thin(m.geometry, 0.034);
      full += tris(m.geometry);
      light += tris(t);
      m.geometry.computeBoundingBox();
      t.computeBoundingBox();
      if (tris(t) < 50) continue;
      expect(t.boundingBox!.min.distanceTo(m.geometry.boundingBox!.min)).toBeLessThan(0.05);
      expect(t.boundingBox!.max.distanceTo(m.geometry.boundingBox!.max)).toBeLessThan(0.05);
      for (const v of t.getAttribute('position').array) if (!Number.isFinite(v)) throw new Error('NaN');
    }
    console.log('character', full, '→', light);
    expect(light).toBeLessThan(full * 0.25);
  });
  it('of a weapon is a single piece', () => {
    const w = buildWeapon('rifle', null, ['x3']);
    const m = w.far();
    expect(tris(m.geometry)).toBeGreaterThan(80);
    expect(tris(m.geometry)).toBeLessThan(2500);
    expect(w.far().geometry).toBe(m.geometry);
  });
});
