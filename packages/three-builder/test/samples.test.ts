import { SAMPLE_PLANS } from '@wts/core';
import { Mesh } from 'three';
import { describe, expect, it } from 'vitest';
import { buildBuilding } from '../src';

describe.each(SAMPLE_PLANS)('sample plan $id in 3D', (sample) => {
  it('builds every floor with geometry and no invalid vertices', () => {
    const g = buildBuilding(sample.build());
    let meshes = 0;
    g.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      meshes++;
      const pos = o.geometry.getAttribute('position');
      for (let i = 0; i < pos.array.length; i++) expect(Number.isFinite(pos.array[i])).toBe(true);
    });
    expect(meshes).toBeGreaterThan(20);
  });
});
