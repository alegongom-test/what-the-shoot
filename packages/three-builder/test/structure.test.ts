import { CATALOG, catalogById, catalogPlacement, type FurnitureItem } from '@wts/core';
import { Box3, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { buildFurniture } from '../src';

const item = (catalogId: string, size: FurnitureItem['size'], z = 0): FurnitureItem => ({
  id: 'f1',
  catalogId,
  position: [1, 2, z],
  rotationY: 0,
  size,
});

const box = (catalogId: string, size: FurnitureItem['size'], z = 0) => {
  const g = buildFurniture(item(catalogId, size, z));
  g.updateMatrixWorld(true);
  return new Box3().setFromObject(g);
};

describe('structure elements', () => {
  it('every structure item has a dedicated model (not the fallback box)', () => {
    for (const c of CATALOG.filter((x) => x.category === 'estructura')) {
      const g = buildFurniture(item(c.id, c.size));
      let meshes = 0;
      g.traverse((o) => void ((o as { isMesh?: boolean }).isMesh && meshes++));
      // Square columns/pillars are a single prism by design; the rest have several parts.
      expect(meshes, c.id).toBeGreaterThanOrEqual(c.id === 'column-square' || c.id === 'pillar' || c.id === 'column-round' ? 1 : 3);
    }
  });

  it('full-height columns follow the wall height', () => {
    const col = catalogById('column-square')!;
    const { size, elevation } = catalogPlacement(col, 2.7);
    expect(size.h).toBe(2.7);
    expect(elevation).toBe(0);
    const b = box('column-round', size);
    const s = b.getSize(new Vector3());
    expect(s.y).toBeCloseTo(2.7, 5);
    expect(s.x).toBeCloseTo(0.3, 2);
    expect(s.z).toBeCloseTo(0.3, 2);
  });

  it('radiators start elevated off the floor', () => {
    const rad = catalogById('radiator')!;
    const { size, elevation } = catalogPlacement(rad, 2.5);
    expect(size.h).toBe(0.6);
    expect(elevation).toBeCloseTo(0.12);
    const b = box('radiator', size, elevation);
    expect(b.min.y).toBeCloseTo(0.12, 2);
    expect(b.max.y).toBeCloseTo(0.72, 2);
    expect(b.getSize(new Vector3()).x).toBeCloseTo(0.8, 2);
  });
});
