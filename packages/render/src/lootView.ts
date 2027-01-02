import { ARENA, isChest, type ArenaState, type Loot } from '@wts/sim';
import { AdditiveBlending, BufferAttribute, Color, CylinderGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, RingGeometry, type BufferGeometry } from 'three';
import { place, rbox } from './body';
import { pickupColor, pickupModel } from './markers';
import { sharedMaterial } from './materials';
import { mergeChunks, type Chunk } from './merge';

/** What's found in the hunger games, and the ring that closes. */
const c = (color: string, geo: Chunk['geo'], at: [number, number, number] = [0, 0, 0]): Chunk => ({ geo, matrix: place({ at }), color: new Color(color) });
type Look = { wood: string; dark: string; band: string; lock: string };
const LOOKS: Record<'chest' | 'prize', Look> = {
  chest: { wood: '#8a5a33', dark: '#3a2617', band: '#8b9096', lock: '#e0b23a' },
  prize: { wood: '#c9a13a', dark: '#4a2f10', band: '#f4e3a1', lock: '#d9322b' },
};
/** Hinge of the lid: behind, at the top of the box. */
const HINGE = { y: 0.42, z: -0.27 };
function chest({ wood, dark, band, lock }: Look): { box: BufferGeometry; lid: BufferGeometry } {
  const box = mergeChunks([
    c(wood, rbox(0.94, 0.4, 0.54, 0.02, 2), [0, 0.21, 0]), c(dark, rbox(0.86, 0.02, 0.46, 0.004), [0, 0.412, 0]),
    ...[-0.36, 0.36].map((x) => c(band, rbox(0.08, 0.42, 0.57, 0.008), [x, 0.21, 0])), c(band, rbox(0.97, 0.05, 0.57, 0.008), [0, 0.03, 0]),
  ]);
  const lid = mergeChunks([
    c(wood, rbox(0.95, 0.12, 0.55, 0.03, 2), [0, 0.06, -HINGE.z]), c(wood, rbox(0.93, 0.1, 0.36, 0.04, 2), [0, 0.15, -HINGE.z]), c(dark, rbox(0.84, 0.015, 0.45, 0.004), [0, -0.004, -HINGE.z]),
    ...[-0.36, 0.36].map((x) => c(band, rbox(0.085, 0.225, 0.4, 0.01), [x, 0.1, -HINGE.z])), c(lock, rbox(0.12, 0.15, 0.05, 0.012), [0, 0.01, -HINGE.z + 0.285]),
  ]);
  return { box, lid };
}

interface Item {
  loot: Loot;
  all: Group;
  spin: Group | null;
  lid: Mesh | null;
  beam: Mesh | null;
  /** 0…1: how open the lid is. */
  open: number;
}
/** From how far each thing is drawn: there may be a hundred. */
const FAR = { chest: 110, loose: 55 };

export class LootView {
  readonly root = new Group();
  private items = new Map<number, Item>();
  private shapes = { chest: chest(LOOKS.chest), prize: chest(LOOKS.prize) };
  private halo = new RingGeometry(0.26, 0.34, 28).rotateX(-Math.PI / 2);
  private column = new CylinderGeometry(0.35, 0.35, 60, 12, 1, true).translate(0, 30, 0);
  private glow = new MeshBasicMaterial({ color: '#ffb53a', transparent: true, opacity: 0.2, side: DoubleSide, depthWrite: false, blending: AdditiveBlending, fog: false });
  private rings = new Map<string, MeshBasicMaterial>();
  private at = -1;
  private time = 0;

  private make(loot: Loot): Item {
    const all = new Group();
    const item: Item = { loot, all, spin: null, lid: null, beam: null, open: loot.open ? 1 : 0 };
    if (isChest(loot)) {
      const { box, lid } = this.shapes[loot.kind as 'chest' | 'prize'];
      const top = (item.lid = new Mesh(lid, sharedMaterial('plain')));
      top.position.set(0, HINGE.y, HINGE.z);
      const body = new Mesh(box, sharedMaterial('plain'));
      body.castShadow = body.receiveShadow = top.castShadow = true;
      all.add(body, top);
      all.rotation.y = loot.yaw;
      if (loot.kind === 'prize') {
        all.scale.setScalar(1.25);
        item.beam = new Mesh(this.column, this.glow);
        item.beam.renderOrder = 3;
        this.root.add(item.beam);
      }
    } else {
      const kind = loot.kind === 'nade' ? 'ammo' : loot.kind === 'offer' ? 'weapon' : (loot.kind as 'weapon' | 'health' | 'armor' | 'ammo');
      item.spin = pickupModel(kind, loot.weapon);
      const color = loot.kind === 'nade' ? '#ff7a4d' : loot.kind === 'offer' ? '#ffffff' : pickupColor(kind);
      let m = this.rings.get(color);
      if (!m) this.rings.set(color, (m = new MeshBasicMaterial({ color, transparent: true, opacity: 0.7, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })));
      const ring = new Mesh(this.halo, m);
      ring.position.y = 0.02;
      ring.renderOrder = 1;
      all.add(item.spin, ring);
    }
    this.root.add(all);
    return item;
  }
  private drop(i: Item) {
    i.all.removeFromParent();
    i.beam?.removeFromParent();
    // Those of the chests and the halo are everybody's.
    i.spin?.traverse((o) => o instanceof Mesh && !o.userData.keepResources && o.geometry.dispose());
  }

  /** `changed`: a number that isn't the same once there's something new, or something gone. */
  update(dt: number, list: readonly Loot[], changed: number, now: number, eye: { x: number; z: number }) {
    this.time += dt;
    if (changed !== this.at) {
      this.at = changed;
      const there = new Set(list.map((l) => l.id));
      for (const [id, i] of this.items) if (!there.has(id)) {
        this.drop(i);
        this.items.delete(id);
      }
      for (const l of list) {
        const had = this.items.get(l.id);
        if (had) had.loot = l;
        else this.items.set(l.id, this.make(l));
      }
    }
    for (const { loot: l, all, spin, lid, beam, ...i } of this.items.values()) {
      const far = Math.hypot(l.x - eye.x, l.z - eye.z);
      all.visible = l.kind === 'prize' || far < (lid ? FAR.chest : FAR.loose);
      const left = Math.max(0, l.due - now);
      all.position.set(l.x, l.y + (left / ARENA.fall) * 45, l.z);
      if (beam) {
        beam.visible = !l.open;
        beam.position.set(l.x, l.y, l.z);
      }
      if (lid) {
        const it = this.items.get(l.id)!;
        it.open = l.open ? Math.min(1, i.open + dt * 3.2) : 0;
        lid.rotation.x = -1.9 * (1 - (1 - it.open) ** 3);
      } else if (spin && all.visible) {
        spin.position.y = (l.kind === 'weapon' || l.kind === 'offer' ? 0.5 : 0.4) + Math.sin(this.time * 2 + l.id) * 0.04;
        spin.rotation.y = this.time * 1.2 + l.id;
      }
    }
  }

  dispose() {
    this.root.removeFromParent();
    for (const i of this.items.values()) this.drop(i);
    for (const s of Object.values(this.shapes)) for (const g of Object.values(s)) g.dispose();
    for (const x of [this.halo, this.column, this.glow, ...this.rings.values()]) x.dispose();
  }
}

/** The edge of where it's safe: a curtain of fire, thicker by the ground. Another one, white, where it's going to be. */
export class RingView {
  readonly root = new Group();
  private wall: Mesh<CylinderGeometry, MeshBasicMaterial>;
  private next: Mesh<CylinderGeometry, MeshBasicMaterial>;
  private time = 0;

  constructor(private look: { color: string; next: string; height: number; /** Another one is shown as soon as it's known. */ always?: boolean } = { color: '#ff5a2e', next: '#ffffff', height: 34 }) {
    const curtain = (height: number, color: string, most: number) => {
      const g = new CylinderGeometry(1, 1, height, 96, 6, true).translate(0, height / 2 - 3, 0);
      const y = g.attributes.position!;
      const tint = new Color(color);
      const rgba = new Float32Array(y.count * 4);
      for (let i = 0; i < y.count; i++) rgba.set([tint.r, tint.g, tint.b, most * (1 - (y.getY(i) + 3) / height) ** 1.6], i * 4);
      g.setAttribute('color', new BufferAttribute(rgba, 4));
      const m = new Mesh(g, new MeshBasicMaterial({ vertexColors: true, transparent: true, side: DoubleSide, depthWrite: false, fog: false }));
      m.renderOrder = 4;
      m.frustumCulled = false;
      return m;
    };
    this.wall = curtain(look.height, look.color, 0.62);
    this.next = curtain(5.5, look.next, 0.3);
    this.root.add(this.wall, this.next);
  }

  update(dt: number, a: Pick<ArenaState, 'ring' | 'next' | 'closing' | 'timer'> | null) {
    this.root.visible = !!a && a.ring.r < 1e3;
    if (!a || !this.root.visible) return;
    this.time += dt;
    const { ring, next } = a;
    this.wall.position.set(ring.x, 0, ring.z);
    this.wall.scale.set(Math.max(0.01, ring.r), 1, Math.max(0.01, ring.r));
    this.wall.material.opacity = (a.closing ? 0.9 : 0.7) + Math.sin(this.time * (a.closing ? 5 : 2)) * 0.1;
    // Only when it's about to matter.
    this.next.visible = !!next && next.r > 0.5 && (a.closing || a.timer < 60 || !!this.look.always);
    if (next) {
      this.next.position.set(next.x, 0, next.z);
      this.next.scale.set(Math.max(0.01, next.r), 1, Math.max(0.01, next.r));
    }
  }

  dispose() {
    this.root.removeFromParent();
    for (const m of [this.wall, this.next]) {
      m.geometry.dispose();
      m.material.dispose();
    }
  }
}
