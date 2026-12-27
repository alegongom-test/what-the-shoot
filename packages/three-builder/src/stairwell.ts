import { SLAB_THICKNESS, type FurnitureItem } from '@wts/core';
import { Group, Mesh, MeshStandardMaterial } from 'three';
import { mergeBoxes, type LBox } from './barriers';

const RIM_COLOR = '#ecebe7';
const RAIL_COLOR = '#2f3236';
const RAIL_HEIGHT = 0.95;
const BALUSTER_GAP = 0.12;

/**
 * The stairwell a staircase of the floor below opens in this floor: the slab's edge around the
 * opening (so the cut shows its thickness) and a railing on every side but the top of the flight,
 * where you step off. Built in the staircase's frame: x across, z along the flight with its top
 * (plan +y local) at z = -d/2; y = 0 is this floor's finished floor.
 */
export function buildStairwell(f: FurnitureItem): Group {
  const hw = f.size.w / 2;
  const hd = f.size.d / 2;
  const t = 0.02;
  // A hair past the faces of the slab, which would flicker with these.
  const y0 = -SLAB_THICKNESS - 0.003;
  const y1 = -0.003;
  const rim: LBox[] = [
    [-hw - t, -hw, y0, y1, -hd, hd],
    [hw, hw + t, y0, y1, -hd, hd],
    [-hw, hw, y0, y1, hd, hd + t],
    [-hw, hw, y0, y1, -hd - t, -hd],
  ];
  const rail: LBox[] = [];
  const r = 0.02;
  const side = (x: number) => {
    rail.push([x - r, x + r, RAIL_HEIGHT - 2 * r, RAIL_HEIGHT, -hd, hd + r]);
    rail.push([x - r / 2, x + r / 2, 0.08, 0.11, -hd, hd]);
    const n = Math.max(1, Math.round((2 * hd) / BALUSTER_GAP));
    for (let i = 0; i <= n; i++) {
      const z = -hd + (2 * hd * i) / n;
      rail.push([x - 0.008, x + 0.008, 0, RAIL_HEIGHT - 2 * r, z - 0.008, z + 0.008]);
    }
  };
  side(-hw);
  side(hw);
  rail.push([-hw - r, hw + r, RAIL_HEIGHT - 2 * r, RAIL_HEIGHT, hd - r, hd + r]);
  rail.push([-hw, hw, 0.08, 0.11, hd - r / 2, hd + r / 2]);
  const n = Math.max(1, Math.round((2 * hw) / BALUSTER_GAP));
  for (let i = 1; i < n; i++) {
    const x = -hw + (2 * hw * i) / n;
    rail.push([x - 0.008, x + 0.008, 0, RAIL_HEIGHT - 2 * r, hd - 0.008, hd + 0.008]);
  }

  const g = new Group();
  g.name = 'Hueco de escalera';
  const rimMesh = new Mesh(mergeBoxes(rim), new MeshStandardMaterial({ color: RIM_COLOR, roughness: 0.9 }));
  const railMesh = new Mesh(mergeBoxes(rail), new MeshStandardMaterial({ color: RAIL_COLOR, roughness: 0.4, metalness: 0.6 }));
  railMesh.castShadow = true;
  g.add(rimMesh, railMesh);
  g.position.set(f.position[0], 0, -f.position[1]);
  g.rotation.y = f.rotationY;
  g.traverse((o) => (o.userData = { kind: 'floor', id: `stairwell-${f.id}` }));
  return g;
}
