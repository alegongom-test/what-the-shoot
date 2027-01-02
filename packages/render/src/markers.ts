import type { PickupState, ZoneState } from '@wts/sim';
import { Color, CylinderGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, RingGeometry, SphereGeometry } from 'three';
import { rbox } from './body';
import { mergeChunks, type Chunk } from './merge';
import { place } from './body';
import { sharedMaterial } from './materials';
import { TEAM_COLORS } from './skin';
import { buildWeapon } from './weapons';

export const pickupColor = (kind: PickupState['kind']) => COLORS[kind];
const COLORS = { weapon: '#ffb02e', health: '#3ddc84', armor: '#4aa8ff', ammo: '#e8d9a0' } as const;

export function pickupModel(kind: PickupState['kind'], weapon?: string): Group {
  const g = new Group();
  if (kind === 'weapon') {
    const w = buildWeapon(weapon ?? 'rifle');
    // Around its middle, a bit tilted.
    w.group.position.z = w.anchors.length * 0.2;
    g.add(w.group);
    g.rotation.x = 0.15;
    return g;
  }
  const c = (color: string, geo: Chunk['geo'], at: [number, number, number] = [0, 0, 0]): Chunk => ({ geo, matrix: place({ at }), color: new Color(color) });
  const chunks =
    kind === 'health'
      ? [c('#f4f4f2', rbox(0.36, 0.24, 0.16, 0.03, 2)), c('#d9322b', rbox(0.06, 0.15, 0.17, 0.004)), c('#d9322b', rbox(0.15, 0.06, 0.171, 0.004)), c('#c9c9c5', rbox(0.12, 0.03, 0.04, 0.01), [0, 0.13, 0])]
      : kind === 'armor'
        ? [c('#35506e', rbox(0.3, 0.36, 0.07, 0.03, 2), [0, 0, 0.05]), c('#35506e', rbox(0.3, 0.36, 0.07, 0.03, 2), [0, 0, -0.05]), c('#22364c', rbox(0.05, 0.05, 0.18, 0.01), [0.1, 0.2, 0]), c('#22364c', rbox(0.05, 0.05, 0.18, 0.01), [-0.1, 0.2, 0]), c('#8fc7ff', rbox(0.12, 0.03, 0.02, 0.005), [0, 0.06, 0.085])]
        : [c('#5c6440', rbox(0.36, 0.2, 0.2, 0.012, 2)), c('#454b30', rbox(0.37, 0.05, 0.21, 0.012), [0, 0.09, 0]), c('#e8d9a0', rbox(0.18, 0.05, 0.205, 0.004), [0, -0.02, 0]), c('#1d1f1c', rbox(0.14, 0.02, 0.03, 0.006), [0, 0.13, 0])];
  g.add(new Mesh(mergeChunks(chunks), sharedMaterial('plain')));
  return g;
}

/** Things to pick up: they float, turn and glow; gone while they wait to come back. */
export class Pickups {
  readonly root = new Group();
  private items: { state: Pick<PickupState, 'kind' | 'weapon' | 'backIn' | 'x' | 'y' | 'z'>; spin: Group; all: Group }[];
  private time = 0;

  constructor(list: readonly Pick<PickupState, 'kind' | 'weapon' | 'backIn' | 'x' | 'y' | 'z'>[]) {
    const halo = new RingGeometry(0.26, 0.34, 28).rotateX(-Math.PI / 2);
    this.items = list.map((state) => {
      const all = new Group();
      const spin = pickupModel(state.kind, state.weapon);
      const ring = new Mesh(halo, new MeshBasicMaterial({ color: COLORS[state.kind], transparent: true, opacity: 0.7, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
      ring.position.y = 0.015;
      ring.renderOrder = 1;
      all.add(spin, ring);
      this.root.add(all);
      return { state, spin, all };
    });
  }

  update(dt: number) {
    this.time += dt;
    for (const [i, p] of this.items.entries()) {
      p.all.visible = p.state.backIn <= 0;
      // (Each time it comes back, it does somewhere else.)
      p.all.position.set(p.state.x, p.state.y, p.state.z);
      p.spin.position.y = 0.62 + Math.sin(this.time * 2 + i) * 0.05;
      p.spin.rotation.y = this.time * 1.2 + i;
    }
  }

  dispose() {
    this.root.removeFromParent();
    this.root.traverse((o) => {
      if (o instanceof Mesh && !o.userData.keepResources) o.geometry.dispose();
    });
  }
}

/** The area to hold: a ring on the floor and a curtain of light in the owner's colour. */
export class ZoneMarker {
  readonly root = new Group();
  private wall = new Mesh(new CylinderGeometry(1, 1, 1.5, 48, 1, true).translate(0, 0.75, 0), new MeshBasicMaterial({ transparent: true, opacity: 0.16, side: DoubleSide, depthWrite: false }));
  private ring = new Mesh(new RingGeometry(0.95, 1, 64).rotateX(-Math.PI / 2), new MeshBasicMaterial({ transparent: true, opacity: 0.85, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
  private time = 0;

  constructor() {
    this.ring.position.y = 0.02;
    this.wall.renderOrder = 3;
    this.root.add(this.wall, this.ring);
  }

  update(dt: number, z: ZoneState | null) {
    this.root.visible = !!z;
    if (!z) return;
    this.time += dt;
    this.root.position.set(z.x, z.y, z.z);
    for (const m of [this.wall, this.ring]) {
      m.scale.set(z.r, 1, z.r);
      m.material.color.set(z.contested ? '#ffd23e' : z.owner ? TEAM_COLORS[z.owner] : '#ffffff');
    }
    this.wall.material.opacity = 0.13 + Math.sin(this.time * 3) * 0.035;
  }

  dispose() {
    this.root.removeFromParent();
    for (const m of [this.wall, this.ring]) {
      m.geometry.dispose();
      m.material.dispose();
    }
  }
}

/** A dummy dot, for tests and previews. */
export const dot = (color: string, r = 0.05) => new Mesh(new SphereGeometry(r, 12, 8), new MeshStandardMaterial({ color }));
