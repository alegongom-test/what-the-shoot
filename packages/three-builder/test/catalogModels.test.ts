import { CATALOG } from '@wts/core';
import { Box3, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { buildFurniture, hasProceduralModel } from '../src';

describe('catalog furniture models', () => {
  it('every catalog item has a procedural model', () => {
    expect(CATALOG.filter((c) => !hasProceduralModel(c.id)).map((c) => c.id)).toEqual([]);
  });

  it.each(CATALOG.map((c) => [c.id, c] as const))('%s fits within its size (±5%%)', (_id, c) => {
    const g = buildFurniture({ id: 'f', catalogId: c.id, position: [0, 0, 0], rotationY: 0, size: c.size });
    g.updateMatrixWorld(true);
    const bb = new Box3().setFromObject(g, true);
    const { w, h, d } = c.size;
    const tol = 0.05;
    expect(bb.min.x, 'min x').toBeGreaterThanOrEqual(-w / 2 - tol * w);
    expect(bb.max.x, 'max x').toBeLessThanOrEqual(w / 2 + tol * w);
    expect(bb.min.y, 'min y').toBeGreaterThanOrEqual(-tol * h);
    expect(bb.max.y, 'max y').toBeLessThanOrEqual(h + tol * h);
    expect(bb.min.z, 'min z').toBeGreaterThanOrEqual(-d / 2 - tol * d);
    expect(bb.max.z, 'max z').toBeLessThanOrEqual(d / 2 + tol * d);
    // Sanity: the model actually fills a good part of its box.
    const s = bb.getSize(new Vector3());
    expect(s.x, 'width').toBeGreaterThanOrEqual(0.5 * w);
    expect(s.y, 'height').toBeGreaterThanOrEqual(0.5 * h);
    expect(s.z, 'depth').toBeGreaterThanOrEqual(0.5 * d);
  });
});
