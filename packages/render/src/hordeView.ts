import { BOOSTS, muzzleOf, weaponById, type BoostKind, type RideKind, type Crate, type Drop, type Gadget, type HordeState, type Vec3, type Wall } from '@wts/sim';
import {
  AdditiveBlending, BoxGeometry, type BufferGeometry, CircleGeometry, Color, ConeGeometry, CylinderGeometry, DoubleSide, Euler, Group, IcosahedronGeometry, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, Quaternion, RingGeometry, SphereGeometry, TorusGeometry, Vector3, type Object3D,
} from 'three';
import type { Effects } from './effects';
import { sharedMaterial } from './materials';
import { type Chunk, mergeChunks } from './merge';
import { buildWeapon, type WeaponModel } from './weapons';

/** What only exists against the undead: turrets, the crate, what falls, and what the crazy weapons leave behind. */
type At = [number, number, number];
const chunk = (geo: BufferGeometry, color: string, at: At = [0, 0, 0], rot: At = [0, 0, 0]): Chunk => ({ geo, color: new Color(color), matrix: new Matrix4().compose(new Vector3(...at), new Quaternion().setFromEuler(new Euler(...rot)), new Vector3(1, 1, 1)) });
const box = (x: number, y: number, z: number, c: string, at: At, rot?: At) => chunk(new BoxGeometry(x, y, z), c, at, rot);
const tube = (r0: number, r1: number, l: number, c: string, at: At, rot: At = [Math.PI / 2, 0, 0]) => chunk(new CylinderGeometry(r0, r1, l, 16), c, at, rot);
const glow = (color: string, opacity = 1) => new MeshBasicMaterial({ color, transparent: true, opacity, blending: AdditiveBlending, depthWrite: false, fog: false, side: DoubleSide });
export const BOOST_COLORS: Record<BoostKind, string> = { kill: '#ff4a3a', sight: '#5ad7ff', endless: '#ffc247', gold: '#ffe24a', party: '#ff6ad0' };

const legs = (c: string) => [0, 1, 2].map((i) => box(0.05, 0.62, 0.05, c, [Math.sin(i * 2.1) * 0.17, 0.29, Math.cos(i * 2.1) * 0.17], [-Math.cos(i * 2.1) * 0.5, 0, Math.sin(i * 2.1) * 0.5]));
const plate = (c: string) => tube(0.12, 0.15, 0.08, c, [0, 0.62, 0], [0, 0, 0]);
/** The part that stays and the one that turns towards whoever it's after (it looks along -z). */
const TURRETS: Record<string, () => [Chunk[], Chunk[]]> = {
  gun: () => [
    [...legs('#3a4038'), plate('#2a2e2a')],
    [box(0.24, 0.24, 0.36, '#5d6a4a', [0, 1.13, 0.05]), ...[-0.05, 0.05].map((x) => tube(0.022, 0.022, 0.5, '#23272a', [x, 1.16, -0.36])), box(0.1, 0.2, 0.22, '#454f38', [0.18, 1.08, 0.05]), box(0.06, 0.38, 0.1, '#2a2e2a', [0, 0.85, 0.05]), box(0.07, 0.05, 0.03, '#ff4a3a', [0, 1.28, -0.1])],
  ],
  rocket: () => [
    [...legs('#4a4238'), plate('#2f2a26')],
    [box(0.42, 0.34, 0.5, '#8a5a34', [0, 1.15, 0.02]), ...[[-0.1, 1.23], [0.1, 1.23], [-0.1, 1.07], [0.1, 1.07]].flatMap(([x, y]) => [tube(0.066, 0.066, 0.03, '#17191b', [x!, y!, -0.24]), chunk(new ConeGeometry(0.045, 0.11, 12), '#d8322a', [x!, y!, -0.27], [-Math.PI / 2, 0, 0])]), box(0.07, 0.4, 0.12, '#2f2a26', [0, 0.82, 0.02])],
  ],
  freezer: () => [
    [box(0.52, 0.12, 0.52, '#8fa6b2', [0, 0.06, 0]), tube(0.2, 0.25, 0.6, '#e4eef3', [0, 0.42, 0], [0, 0, 0]), ...[0.25, 0.42, 0.59].map((y) => chunk(new TorusGeometry(0.235, 0.018, 8, 22), '#5ab8e8', [0, y, 0], [Math.PI / 2, 0, 0]))],
    [chunk(new IcosahedronGeometry(0.2, 0), '#9fe4ff', [0, 1.05, 0]), ...[0, 1, 2, 3, 4].map((i) => chunk(new ConeGeometry(0.05, 0.24, 6), '#d8f5ff', [Math.cos(i * 1.257) * 0.2, 1.05 + (i % 2) * 0.08, Math.sin(i * 1.257) * 0.2], [Math.sin(i * 1.257) * 1.4, 0, -Math.cos(i * 1.257) * 1.4]))],
  ],
  tesla: () => [
    [box(0.5, 0.14, 0.5, '#2b3150', [0, 0.07, 0]), tube(0.075, 0.1, 0.9, '#6b4a2e', [0, 0.58, 0], [0, 0, 0]), ...Array.from({ length: 9 }, (_, i) => chunk(new TorusGeometry(0.13 - i * 0.006, 0.02, 8, 20), '#c8773a', [0, 0.22 + i * 0.085, 0], [Math.PI / 2, 0, 0]))],
    [chunk(new TorusGeometry(0.17, 0.05, 10, 26), '#cfd8df', [0, 1.13, 0], [Math.PI / 2, 0, 0]), chunk(new SphereGeometry(0.085, 14, 10), '#7df0ff', [0, 1.16, 0])],
  ],
  // Straw, somebody's old coat and a smile.
  bait: () => [
    [tube(0.035, 0.035, 1, '#7a5c3a', [0, 0.5, 0], [0, 0, 0]), box(0.5, 0.06, 0.5, '#5c4630', [0, 0.03, 0])],
    [
      tube(0.17, 0.2, 0.55, '#c23a5a', [0, 0.95, 0], [0, 0, 0]), chunk(new SphereGeometry(0.17, 16, 12), '#e8c77a', [0, 1.4, 0]), tube(0.24, 0.24, 0.03, '#3a2a1e', [0, 1.51, 0], [0, 0, 0]), tube(0.12, 0.14, 0.17, '#3a2a1e', [0, 1.6, 0], [0, 0, 0]),
      ...[-1, 1].flatMap((s) => [box(0.42, 0.09, 0.09, '#c23a5a', [s * 0.32, 1.17, 0], [0, 0, s * 0.45]), chunk(new SphereGeometry(0.028, 8, 6), '#17191b', [s * 0.06, 1.43, -0.155]), box(0.05, 0.05, 0.3, '#d8322a', [s * 0.09, 0.82, -0.17], [Math.PI / 2, 0, 0])]),
      chunk(new TorusGeometry(0.07, 0.012, 6, 14, Math.PI), '#8f1620', [0, 1.375, -0.155], [0, 0, Math.PI]),
    ],
  ],
};

const DROPS: Record<BoostKind, () => Chunk[]> = {
  kill: () => [chunk(new SphereGeometry(0.15, 16, 12), '#f4efe2', [0, 0.04, 0]), box(0.16, 0.1, 0.16, '#f4efe2', [0, -0.09, -0.02]), ...[-1, 1].map((s) => chunk(new SphereGeometry(0.042, 10, 8), '#c01a10', [s * 0.058, 0.03, -0.125])), ...[-0.045, 0, 0.045].map((x) => box(0.012, 0.06, 0.02, '#3a2a20', [x, -0.11, -0.1]))],
  sight: () => [chunk(new SphereGeometry(0.17, 18, 12).scale(1.25, 0.8, 0.8), '#f4f8fb'), chunk(new SphereGeometry(0.085, 14, 10), '#2a9fd8', [0, 0, -0.085]), chunk(new SphereGeometry(0.045, 10, 8), '#0b0d10', [0, 0, -0.145])],
  endless: () => [-0.09, 0, 0.09].flatMap((x, i) => [tube(0.036, 0.036, 0.2, '#d9a94a', [x, -0.03 + (i % 2) * 0.05, 0], [0, 0, 0]), chunk(new ConeGeometry(0.036, 0.1, 12), '#b8652a', [x, 0.12 + (i % 2) * 0.05, 0])]),
  gold: () => [tube(0.19, 0.19, 0.045, '#ffcf3a', [0, 0, 0]), tube(0.15, 0.15, 0.055, '#f0a81c', [0, 0, 0]), box(0.05, 0.16, 0.065, '#ffe690', [0, 0, 0])],
  party: () => [chunk(new IcosahedronGeometry(0.17, 2), '#ffd0ee'), tube(0.02, 0.02, 0.07, '#17191b', [0, 0.19, 0], [0, 0, 0])],
};

const CHEST = () => [
  box(0.9, 0.46, 0.5, '#5a2f7a', [0, 0.25, 0]), box(0.94, 0.07, 0.54, '#e0a83a', [0, 0.05, 0]), box(0.94, 0.07, 0.54, '#e0a83a', [0, 0.46, 0]), ...[-0.44, 0.44].flatMap((x) => [-0.24, 0.24].map((z) => box(0.08, 0.5, 0.08, '#e0a83a', [x, 0.25, z]))), ...[-0.452, 0.452].map((x) => box(0.02, 0.12, 0.16, '#ffd87a', [x, 0.28, 0])),
  box(0.9, 0.08, 0.5, '#6d3b94', [0, 0.72, 0.33], [1.15, 0, 0]), box(0.14, 0.16, 0.04, '#ffd87a', [0, 0.36, -0.265]), ...[-0.2, 0.2].map((x) => box(0.05, 0.2, 0.02, '#ffd87a', [x, 0.25, -0.256], [0, 0, x > 0 ? 0.7 : -0.7])),
];

/** The box of reinforcements: military green, with a white cross and an antenna. */
const AID_BOX = () => [
  box(1.1, 0.62, 0.7, '#4c5a3c', [0, 0.35, 0]), box(1.14, 0.08, 0.74, '#38432c', [0, 0.08, 0]), box(1.14, 0.08, 0.74, '#38432c', [0, 0.64, 0]), ...[-0.4, 0.4].map((x) => box(0.09, 0.64, 0.74, '#38432c', [x, 0.36, 0])),
  box(0.34, 0.1, 0.02, '#f0f3ea', [0, 0.37, -0.36]), box(0.1, 0.34, 0.02, '#f0f3ea', [0, 0.37, -0.361]), box(0.34, 0.1, 0.02, '#f0f3ea', [0, 0.37, 0.36]), box(0.1, 0.34, 0.02, '#f0f3ea', [0, 0.37, 0.361]),
  tube(0.008, 0.012, 0.7, '#1d2020', [0.46, 1.02, 0.26], [0, 0, 0]), chunk(new SphereGeometry(0.03, 10, 8), '#ff4a3a', [0.46, 1.38, 0.26]),
];
/** The hull with its tracks, and what turns on top of it. They look along -z. */
const TANK = (): [Chunk[], Chunk[]] => [
  [
    box(0.62, 0.26, 1.06, '#5b6b45', [0, 0.32, 0]), box(0.62, 0.05, 0.4, '#4a5838', [0, 0.38, -0.62], [0.75, 0, 0]), box(0.5, 0.05, 0.5, '#4a5838', [0, 0.47, 0.18]),
    ...[-1, 1].flatMap((s) => [box(0.2, 0.3, 1.2, '#22262a', [s * 0.42, 0.2, 0]), box(0.24, 0.04, 1.26, '#4a5838', [s * 0.42, 0.39, 0]), ...[-0.42, -0.14, 0.14, 0.42].map((z) => tube(0.11, 0.11, 0.05, '#6d7468', [s * 0.53, 0.17, z], [0, 0, Math.PI / 2])), ...Array.from({ length: 9 }, (_, i) => box(0.21, 0.02, 0.05, '#34393d', [s * 0.42, 0.355, -0.52 + i * 0.13]))]),
    ...[-0.2, 0.2].map((x) => box(0.09, 0.07, 0.03, '#ffe9a8', [x, 0.34, -0.54])), box(0.4, 0.12, 0.08, '#2c3236', [0, 0.34, 0.55]),
  ],
  [
    tube(0.25, 0.29, 0.2, '#67784e', [0, 0.1, 0.02], [0, 0, 0]), box(0.36, 0.16, 0.3, '#5b6b45', [0, 0.11, 0.16]), tube(0.045, 0.05, 0.66, '#3a4038', [0, 0.11, -0.52]), tube(0.065, 0.065, 0.12, '#2a2f2c', [0, 0.11, -0.84]),
    tube(0.018, 0.018, 0.4, '#1f2326', [0.17, 0.17, -0.36]), tube(0.1, 0.11, 0.05, '#4a5838', [-0.06, 0.22, 0.05], [0, 0, 0]), tube(0.006, 0.009, 0.5, '#1d2020', [-0.17, 0.42, 0.24], [0, 0, 0]), box(0.05, 0.05, 0.03, '#ff4a3a', [0.13, 0.22, -0.16]),
  ],
];

/** Somebody at the controls of something. */
export interface Rider extends Vec3 {
  id: string;
  kind: RideKind;
  yaw: number;
  pitch: number;
  vx: number;
  vz: number;
  hidden?: boolean;
}

const MINE = () => [tube(0.15, 0.17, 0.05, '#3f4a38', [0, 0.025, 0], [0, 0, 0]), tube(0.09, 0.11, 0.03, '#23282a', [0, 0.06, 0], [0, 0, 0]), chunk(new SphereGeometry(0.026, 10, 8), '#ff3a2a', [0, 0.08, 0]), ...[0, 1, 2, 3].map((i) => box(0.03, 0.02, 0.09, '#23282a', [Math.sin(i * 1.571) * 0.15, 0.045, Math.cos(i * 1.571) * 0.15], [0, i * 1.571, 0]))];

/** A grand piano, seen by whoever looks up: its lid open, its keys in front, and three legs. */
const PIANO = () => {
  const [w, d] = [1.5, 1.5];
  return [
    box(w, 0.32, 0.75, '#121217', [0, 0.95, 0.38]), box(w * 0.72, 0.32, 0.8, '#121217', [-w * 0.14, 0.95, -0.36]), tube(0.34, 0.34, 0.32, '#121217', [-w * 0.1 - 0.06, 0.95, -0.74], [0, 0, 0]),
    box(w * 0.94, 0.05, 0.62, '#c8963a', [0, 1.1, 0.3]), box(w, 0.04, 1.3, '#1b1b22', [-0.42, 1.55, 0.05], [0, 0, 0.95]), box(0.03, 0.62, 0.03, '#c8963a', [0.45, 1.36, 0.1], [0, 0, 0.35]),
    box(w * 0.94, 0.05, 0.2, '#1b1b22', [0, 0.86, d * 0.55]), ...Array.from({ length: 14 }, (_, i) => box(0.092, 0.035, 0.17, '#fbf7ea', [(i - 6.5) * 0.098, 0.9, d * 0.555])), ...[0, 1, 3, 4, 5, 7, 8, 10, 11, 12].map((i) => box(0.05, 0.04, 0.1, '#0c0c0f', [(i - 6) * 0.098, 0.925, d * 0.53])),
    ...[[-0.6, 0.6], [0.6, 0.6], [-0.2, -0.75]].flatMap(([x, z]) => [tube(0.06, 0.035, 0.8, '#121217', [x!, 0.42, z!], [0, 0, 0]), chunk(new SphereGeometry(0.05, 10, 8), '#c8963a', [x!, 0.04, z!])]),
  ];
};

const Z = new Vector3(0, 0, 1);
const HIDE = new Matrix4().makeScale(0, 0, 0);
const [a, b, m, q] = [new Vector3(), new Vector3(), new Matrix4(), new Quaternion()];
const rnd = (x: number) => (Math.random() - 0.5) * 2 * x;
/** The two mouths of a portal. */
const MOUTHS = ['#5affc8', '#c07bff'] as const;
const TRADE = ['#ff9a2e', '#2ea8ff'] as const;
/** How high it starts, and how long it takes to get down, seconds. */
const DROP = { from: 16, time: weaponById('pianista').crazy!.time };
const PARTY = ['#ff4f9a', '#ffd23e', '#3ee0c8', '#8d6bff', '#ff8a2e', '#5ad75a'];

export class HordeView {
  readonly root = new Group();
  private turrets = new Map<number, { all: Group; head: Group }>();
  private drops = new Map<number, { all: Group; spin: Group; ring: Mesh<RingGeometry, MeshBasicMaterial> }>();
  private things = new Map<number, { all: Group; model: WeaponModel | null; lights: Mesh[]; age: number }>();
  private crate: { key: string; all: Group; spin: Group } | null = null;
  private aid: Group | null = null;
  private riders = new Map<string, { kind: RideKind; all: Group; head: Object3D; drone: WeaponModel | null }>();
  private made = new Map<string, BufferGeometry>();
  private halo = new RingGeometry(0.34, 0.44, 30).rotateX(-Math.PI / 2);
  private column = new CylinderGeometry(0.16, 0.3, 3, 20, 1, true).translate(0, 1.5, 0);
  private cone = new ConeGeometry(0.55, 4, 14, 1, true).translate(0, -2, 0);
  /** One turn of a whirlwind, open on one side so that it can be seen spinning. */
  private swirl = new CylinderGeometry(1.15, 0.85, 1, 26, 1, true, 0, 5);
  private oval = new CircleGeometry(1, 40);
  private rim = new RingGeometry(0.93, 1.06, 48);
  private spiral = new RingGeometry(0.72, 1, 40, 1, 0, 5.2);
  private pool = new CircleGeometry(1, 30).rotateX(-Math.PI / 2);
  private bolts: InstancedMesh;
  private live: { from: Vector3; to: Vector3; left: number }[] = [];
  /** The way of a red hot needle, for a moment. */
  private hot: InstancedMesh;
  private needles: { from: Vector3; to: Vector3; left: number }[] = [];
  /** Lines that go from one hand to somebody's back. */
  private threads: InstancedMesh;
  private lines: { from: Vector3; to: Vector3; left: number }[] = [];
  private time = 0;
  private puff = 0;

  constructor(private effects: Effects) {
    this.bolts = new InstancedMesh(new BoxGeometry(1, 1, 1).translate(0, 0, 0.5), glow('#9fe8ff', 0.95), 160);
    this.hot = new InstancedMesh(this.bolts.geometry, glow('#ff7a35', 0.9), 8);
    this.threads = new InstancedMesh(this.bolts.geometry, new MeshBasicMaterial({ color: '#f4f7f8', transparent: true, opacity: 0.85 }), 12);
    for (const o of [this.bolts, this.hot, this.threads]) {
      o.frustumCulled = false;
      for (let i = 0; i < o.count; i++) o.setMatrixAt(i, HIDE);
      this.root.add(o);
    }
  }

  private mesh(key: string, chunks: () => Chunk[]): Mesh {
    let g = this.made.get(key);
    if (!g) this.made.set(key, (g = mergeChunks(chunks())));
    const o = new Mesh(g, sharedMaterial('plain'));
    o.castShadow = o.receiveShadow = true;
    return o;
  }

  // ---------- what happens ----------
  /** Lightning that goes over several places, with its forks. */
  bolt(from: Vec3, to: readonly Vec3[]) {
    let last = a.set(from.x, from.y, from.z).clone();
    for (const p of to) {
      const end = new Vector3(p.x, p.y, p.z);
      const n = Math.max(3, Math.min(9, Math.round(last.distanceTo(end) * 1.6)));
      for (let pass = 0; pass < 2; pass++) {
        let x = last.clone();
        for (let i = 1; i <= n; i++) {
          const y = last.clone().lerp(end, i / n);
          if (i < n) y.add(b.set(rnd(0.16), rnd(0.16), rnd(0.16)));
          this.live.push({ from: x, to: y, left: 0.09 + Math.random() * 0.09 });
          x = y;
        }
      }
      this.effects.emit({ at: p, n: 8, color: '#bff2ff', speed: [1, 5], spread: 1, size: [0.02, 0.05], life: [0.12, 0.35], glow: 1, drag: 2 });
      last = end;
    }
    if (this.live.length > 160) this.live.splice(0, this.live.length - 160);
  }
  /** A shot of those that throw nothing solid, from the mouth of the weapon. */
  shot(kind: string, from: Vector3, dir: Vec3, reach: number, to: readonly Vec3[]) {
    const e = this.effects;
    const at = { x: from.x, y: from.y, z: from.z };
    if (kind === 'fire') {
      e.emit({ at, n: 5, color: '#ff7a1f', dir, speed: [reach * 1.5, reach * 2.1], spread: 0.17, size: [0.1, 0.22], grow: 5, life: [0.28, 0.5], drag: 1.2, gravity: -1.5, glow: 1, alpha: 0.6 });
      e.emit({ at, n: 3, color: '#ffd25a', dir, speed: [reach * 1.4, reach * 2], spread: 0.1, size: [0.06, 0.12], grow: 4, life: [0.15, 0.32], drag: 1, glow: 1, alpha: 0.8 });
      e.emit({ at, n: 1, color: '#4a433e', dir, speed: [reach, reach * 1.6], spread: 0.2, size: [0.12, 0.2], grow: 4, life: [0.5, 0.9], drag: 1.5, gravity: -2, alpha: 0.18 });
      e.glow(from, '#ff9a3d', 8);
    } else if (kind === 'ice') {
      e.emit({ at, n: 5, color: '#dcf4ff', dir, speed: [reach * 1.4, reach * 2], spread: 0.18, size: [0.1, 0.2], grow: 5, life: [0.3, 0.55], drag: 1.2, alpha: 0.3 });
      e.emit({ at, n: 5, color: '#8fdcff', dir, speed: [reach * 1.4, reach * 2.2], spread: 0.2, size: [0.015, 0.04], life: [0.3, 0.5], glow: 1 });
      e.glow(from, '#8fdcff', 5);
    } else if (kind === 'arc') {
      this.bolt(at, to);
      e.glow(from, '#8fe8ff', 16);
    } else if (kind === 'wind') {
      e.emit({ at, n: 26, color: '#eef6f4', dir, speed: [reach * 1.6, reach * 2.8], spread: 0.42, size: [0.12, 0.3], grow: 3, life: [0.2, 0.42], drag: 1.6, alpha: 0.22 });
      e.emit({ at, n: 16, color: '#b9a888', dir, speed: [reach * 1.2, reach * 2.4], spread: 0.45, size: [0.015, 0.035], life: [0.25, 0.5], drag: 1, alpha: 0.9 });
    } else if (kind === 'lift') {
      // Rings that travel and open up.
      const side = a.set(-dir.z, 0, dir.x).normalize().clone();
      const up = b.crossVectors(side, a.set(dir.x, dir.y, dir.z)).clone();
      for (let r = 0; r < 3; r++)
        for (let i = 0; i < 18; i++) {
          const t = (i / 18) * Math.PI * 2;
          const d = { x: dir.x + (side.x * Math.cos(t) + up.x * Math.sin(t)) * 0.13, y: dir.y + (side.y * Math.cos(t) + up.y * Math.sin(t)) * 0.13, z: dir.z + (side.z * Math.cos(t) + up.z * Math.sin(t)) * 0.13 };
          e.emit({ at, n: 1, color: r % 2 ? '#7df0d8' : '#c79bff', dir: d, speed: [reach * (1.1 + r * 0.35), reach * (1.1 + r * 0.35) + 0.01], spread: 0, size: [0.05, 0.08], grow: 1.5, life: [0.4, 0.5], glow: 1 });
        }
      e.glow(from, '#b98bff', 12);
    } else if (kind === 'shrink') {
      // Rings that close in on whoever it is.
      const end = to[0]!;
      const l = Math.hypot(end.x - at.x, end.y - at.y, end.z - at.z);
      for (let k = 0.6; k < l; k += 0.45) e.emit({ at: { x: at.x + dir.x * k, y: at.y + dir.y * k, z: at.z + dir.z * k }, n: 1, color: k % 0.9 < 0.45 ? '#ff7ad0' : '#ffd6f2', speed: [0, 0.3], spread: 1, size: [0.05, 0.08], life: [0.12 + k * 0.012, 0.2 + k * 0.014], glow: 1 });
      e.emit({ at: end, n: 18, color: '#ff9adb', speed: [0.5, 2.4], spread: 1, size: [0.05, 0.12], life: [0.3, 0.7], drag: 3, glow: 1, alpha: 0.8 });
      e.glow(from, '#ff7ad0', 10);
    } else if (kind === 'slots') {
      for (const color of ['#ffd23e', '#ffefa8', '#ff5a4d']) e.emit({ at, n: 9, color, dir, speed: [reach * 1.6, reach * 2.6], spread: 0.24, size: [0.03, 0.06], life: [0.18, 0.4], gravity: 4, drag: 1, glow: 1 });
      e.emit({ at, n: 5, color: '#d8d2c4', dir, speed: [1, 5], spread: 0.3, size: [0.12, 0.25], grow: 2.5, life: [0.3, 0.7], drag: 3, alpha: 0.3 });
      e.glow(from, '#ffd23e', 16);
    } else if (kind === 'pierce') {
      const end = to[to.length - 1]!;
      this.needles.push({ from: from.clone(), to: new Vector3(end.x, end.y, end.z), left: 0.45 });
      for (const p of to.slice(0, -1)) e.emit({ at: p, n: 16, color: '#ff8a4a', dir, speed: [2, 9], spread: 0.5, size: [0.02, 0.05], life: [0.2, 0.5], gravity: 6, glow: 1 });
      e.glow(from, '#ff6a2a', 14);
    } else if (kind === 'piano') {
      // A few notes, on their way up.
      for (const color of ['#ffe9b0', '#ffffff', '#ffd23e']) e.emit({ at, n: 4, color, dir: { x: dir.x, y: dir.y + 0.5, z: dir.z }, speed: [2, 6], spread: 0.35, size: [0.05, 0.09], life: [0.4, 0.8], drag: 2, gravity: -2, glow: 1 });
      e.glow(from, '#ffd27a', 9);
    } else if (kind === 'hook') {
      const end = to[0]!;
      this.lines.push({ from: from.clone(), to: new Vector3(end.x, end.y, end.z), left: 0.3 });
      e.emit({ at: end, n: 10, color: '#bfe6ff', speed: [0.8, 3], spread: 1, size: [0.02, 0.05], life: [0.2, 0.5], gravity: 7 });
    } else if (kind === 'swap') {
      // One colour goes and the other one comes.
      const end = to[0]!;
      const l = Math.hypot(end.x - at.x, end.y - at.y, end.z - at.z) || 1;
      for (let k = 0.6; k < l; k += 0.4) for (const w of [1, -1]) {
        const s = Math.sin(k * 3) * 0.12 * w;
        e.emit({ at: { x: at.x + ((end.x - at.x) * k) / l + dir.z * s, y: at.y + ((end.y - at.y) * k) / l + Math.cos(k * 3) * 0.05 * w, z: at.z + ((end.z - at.z) * k) / l - dir.x * s }, n: 1, color: TRADE[w > 0 ? 0 : 1], dir: { x: dir.x * w, y: dir.y * w, z: dir.z * w }, speed: [2, 3], spread: 0.05, size: [0.05, 0.09], life: [0.2, 0.4], glow: 1 });
      }
      e.glow(from, '#ffffff', 9);
    } else if (kind === 'portal') {
      const end = to[0]!;
      const l = Math.hypot(end.x - at.x, end.y - at.y, end.z - at.z) || 1;
      for (let k = 0.5; k < l; k += 0.3) {
        // Two threads, one around the other.
        const [s, c] = [Math.sin(k * 5) * 0.06, Math.cos(k * 5) * 0.06];
        for (const w of [1, -1]) e.emit({ at: { x: at.x + dir.x * k + dir.z * s * w, y: at.y + ((end.y - at.y) * k) / l + c * w, z: at.z + dir.z * k - dir.x * s * w }, n: 1, color: w > 0 ? MOUTHS[0] : MOUTHS[1], speed: [0, 0.2], spread: 1, size: [0.04, 0.07], life: [0.2, 0.45], glow: 1 });
      }
      e.glow(from, MOUTHS[1], 10);
    }
  }
  /** Somebody comes out of a portal. */
  warp(at: Vec3) {
    for (const color of MOUTHS) this.effects.emit({ at, n: 12, color, speed: [0.6, 2.6], spread: 1, size: [0.04, 0.1], life: [0.25, 0.6], drag: 3, glow: 1 });
  }
  /** Two have changed places: each one leaves its colour where it was. */
  trade(from: Vec3, to: Vec3) {
    [from, to].forEach((at, i) => {
      this.effects.emit({ at, n: 26, color: TRADE[i]!, speed: [0.8, 3.6], spread: 1, size: [0.05, 0.12], life: [0.3, 0.7], drag: 3, glow: 1 });
      this.effects.glow(at, TRADE[i]!, 12);
    });
  }
  /** A piano is no more. */
  crash(at: Vec3) {
    const e = this.effects;
    const floor = { ...at, y: at.y - 0.4 };
    e.quake(floor, 2.4);
    for (const [c, n, size] of [['#17171c', 14, 0.13], ['#fbf7ea', 16, 0.06], ['#c8963a', 8, 0.07]] as const) e.debris(at, new Color(c), { n, size, spread: 0.6, long: c !== '#c8963a' });
    for (const color of ['#ffe9b0', '#ffffff', '#ffd23e']) e.emit({ at, n: 8, color, dir: { x: 0, y: 1, z: 0 }, speed: [2, 6], spread: 0.8, size: [0.05, 0.1], life: [0.6, 1.3], drag: 1.5, gravity: -1.5, glow: 1 });
  }
  /** Ice all over, in pieces or just formed. */
  freeze(at: Vec3) {
    this.effects.emit({ at, n: 24, color: '#d8f3ff', speed: [1, 4], spread: 1, size: [0.03, 0.09], life: [0.3, 0.8], gravity: 7, alpha: 0.9 });
    this.effects.emit({ at, n: 8, color: '#8fdcff', speed: [0.2, 1.2], spread: 1, size: [0.25, 0.5], grow: 1, life: [0.4, 0.8], drag: 2, alpha: 0.25 });
  }
  confetti(at: Vec3, n = 12) {
    for (const color of PARTY) this.effects.emit({ at, n, color, dir: { x: 0, y: 0.8, z: 0 }, speed: [2, 7], spread: 1, size: [0.03, 0.06], life: [0.7, 1.6], gravity: 6, drag: 1.4 });
  }
  /** What's left of a hen. */
  feathers(at: Vec3) {
    this.effects.emit({ at, n: 26, color: '#fffaf0', dir: { x: 0, y: 0.7, z: 0 }, speed: [1, 5], spread: 1, size: [0.04, 0.09], life: [0.9, 2], gravity: 1.2, drag: 2.6 });
  }

  // ---------- every frame ----------
  update(dt: number, h: HordeState | null, walls: readonly Wall[], gadgets: readonly Gadget[], riders: readonly Rider[] = [], depot: (Vec3 & { on: boolean }) | null = null) {
    this.time += dt;
    this.puff += dt;
    const puff = this.puff > 0.05;
    if (puff) this.puff = 0;
    this.placeTurrets(dt, walls, puff);
    this.placeCrate(h?.crate ?? null, puff);
    this.placeAid(h?.aid ?? depot, !!h?.aid || !!depot?.on, puff);
    this.placeRiders(dt, riders, puff);
    this.placeDrops(h?.drops ?? [], puff);
    this.placeThings(dt, gadgets, puff);
    for (const s of this.live) s.left -= dt;
    this.live = this.live.filter((s) => s.left > 0);
    this.draw(this.bolts, this.live, () => 0.016);
    for (const s of this.needles) s.left -= dt;
    this.needles = this.needles.filter((s) => s.left > 0);
    this.draw(this.hot, this.needles, (left) => 0.05 * left);
    for (const s of this.lines) s.left -= dt;
    this.lines = this.lines.filter((s) => s.left > 0);
    this.draw(this.threads, this.lines, () => 0.007);
  }
  private draw(o: InstancedMesh, list: readonly { from: Vector3; to: Vector3; left: number }[], wide: (left: number) => number) {
    for (let i = 0; i < o.count; i++) {
      const s = list[i];
      if (!s) {
        o.setMatrixAt(i, HIDE);
        continue;
      }
      a.copy(s.to).sub(s.from);
      const l = a.length() || 1e-3;
      q.setFromUnitVectors(Z, a.divideScalar(l));
      o.setMatrixAt(i, m.compose(s.from, q, b.set(wide(s.left), wide(s.left), l)));
    }
    o.instanceMatrix.needsUpdate = true;
  }

  private sync<T extends { all: Group }>(map: Map<number, T>, ids: ReadonlySet<number>) {
    for (const [id, x] of map) {
      if (ids.has(id)) continue;
      x.all.removeFromParent();
      map.delete(id);
    }
  }

  private placeTurrets(dt: number, walls: readonly Wall[], puff: boolean) {
    const list = walls.filter((w) => w.kind && w.kind !== 'wall');
    this.sync(this.turrets, new Set(list.map((w) => w.id)));
    for (const w of list) {
      let t = this.turrets.get(w.id);
      if (!t) {
        const all = new Group();
        const head = new Group();
        all.add(this.mesh(`${w.kind}0`, () => TURRETS[w.kind!]!()[0]), head);
        head.add(this.mesh(`${w.kind}1`, () => TURRETS[w.kind!]!()[1]));
        all.position.set(w.x, w.y, w.z);
        head.rotation.y = w.aim ?? w.yaw;
        this.turrets.set(w.id, (t = { all, head }));
        this.root.add(all);
      }
      const o = t.head.rotation;
      if (w.kind === 'freezer') {
        o.y += dt * 1.2;
        if (puff && Math.random() < 0.7) {
          const r = Math.random() * 6.28;
          this.effects.emit({ at: { x: w.x + Math.cos(r) * 0.4, y: w.y + 0.9, z: w.z + Math.sin(r) * 0.4 }, n: 1, color: '#dcf4ff', dir: { x: Math.cos(r), y: -0.25, z: Math.sin(r) }, speed: [2, 5], spread: 0.1, size: [0.2, 0.4], grow: 1.6, life: [0.7, 1.3], drag: 1, alpha: 0.13 });
        }
      } else if (w.kind === 'bait') {
        o.y = w.yaw + Math.sin(this.time * 6) * 0.6;
        t.head.position.y = Math.abs(Math.sin(this.time * 6)) * 0.07;
      } else if (w.kind === 'tesla') {
        o.y += dt * 2;
        if (puff && Math.random() < 0.12) this.bolt(muzzleOf(w), [{ x: w.x + rnd(0.4), y: w.y + 1.1 + rnd(0.4), z: w.z + rnd(0.4) }]);
      } else o.y += Math.atan2(Math.sin((w.aim ?? w.yaw) - o.y), Math.cos((w.aim ?? w.yaw) - o.y)) * (1 - Math.exp(-dt * 14));
    }
  }

  private placeCrate(c: Crate | null, puff: boolean) {
    const key = c ? `${c.weapon}${c.x.toFixed(1)}${c.z.toFixed(1)}` : '';
    if (this.crate && this.crate.key !== key) {
      this.crate.all.removeFromParent();
      this.crate = null;
    }
    if (!c) return;
    if (!this.crate) {
      const all = new Group();
      const spin = new Group();
      const w = buildWeapon(c.weapon);
      w.group.position.z = w.anchors.length * 0.2;
      spin.add(w.group);
      const light = new Mesh(this.column, glow('#c08bff', 0.08));
      light.scale.set(1.5, 1, 1.5);
      all.add(this.mesh('chest', CHEST), spin, light);
      all.position.set(c.x, c.y, c.z);
      this.crate = { key, all, spin };
      this.root.add(all);
    }
    this.crate.spin.position.y = 1.15 + Math.sin(this.time * 2) * 0.06;
    this.crate.spin.rotation.y = this.time * 1.1;
    if (puff && Math.random() < 0.5) this.effects.emit({ at: { x: c.x + rnd(0.4), y: c.y + 0.5, z: c.z + rnd(0.25) }, n: 1, color: '#d9b3ff', dir: { x: 0, y: 1, z: 0 }, speed: [0.4, 1.2], spread: 0.2, size: [0.02, 0.05], life: [0.7, 1.4], glow: 1 });
  }

  /** `on`: it has something to sell, and it shows. */
  private placeAid(c: Vec3 | null, on: boolean, puff: boolean) {
    if (!c) {
      this.aid?.removeFromParent();
      this.aid = null;
      return;
    }
    if (!this.aid) {
      this.aid = new Group();
      const light = new Mesh(this.column, glow('#8fe86a', 0.09));
      light.scale.set(1.8, 1, 1.8);
      this.aid.add(this.mesh('aid', AID_BOX), light);
      this.root.add(this.aid);
    }
    this.aid.position.set(c.x, c.y, c.z);
    this.aid.children[1]!.visible = on;
    if (on && puff && Math.floor(this.time * 20) % 14 === 0) this.effects.emit({ at: { x: c.x + 0.46, y: c.y + 1.38, z: c.z + 0.26 }, n: 1, color: '#ff4a3a', speed: [0, 0], spread: 1, size: [0.16, 0.2], life: [0.12, 0.2], glow: 1 });
  }

  /** What people are driving. */
  private placeRiders(dt: number, list: readonly Rider[], puff: boolean) {
    for (const [id, r] of this.riders)
      if (!list.some((x) => x.id === id && x.kind === r.kind)) {
        r.all.removeFromParent();
        this.riders.delete(id);
      }
    const near = (a: number, b: number, k: number) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * (1 - Math.exp(-dt * k));
    for (const p of list) {
      let r = this.riders.get(p.id);
      if (!r) {
        const all = new Group();
        if (p.kind === 'drone') {
          const drone = buildWeapon('drone');
          drone.group.scale.setScalar(1.7);
          drone.group.position.y = 0.2;
          const gun = this.mesh('dronegun', () => [tube(0.02, 0.02, 0.34, '#23272a', [0, 0.06, -0.24]), box(0.09, 0.07, 0.16, '#3a4038', [0, 0.06, -0.04])]);
          const head = new Group();
          head.add(gun);
          all.add(drone.group, head);
          r = { kind: p.kind, all, head, drone };
        } else {
          const head = new Group();
          head.position.y = 0.46;
          head.add(this.mesh('tank1', () => TANK()[1]));
          all.add(this.mesh('tank0', () => TANK()[0]), head);
          r = { kind: p.kind, all, head, drone: null };
        }
        r.all.rotation.y = p.yaw;
        this.riders.set(p.id, r);
        this.root.add(all);
      }
      r.all.visible = !p.hidden;
      r.all.position.set(p.x, p.y, p.z);
      const v = Math.hypot(p.vx, p.vz);
      if (r.drone) {
        // It leans towards where it goes.
        const [f, s] = [-Math.sin(p.yaw) * p.vx - Math.cos(p.yaw) * p.vz, Math.cos(p.yaw) * p.vx - Math.sin(p.yaw) * p.vz];
        r.all.rotation.set(-f * 0.035, p.yaw, -s * 0.035, 'YXZ');
        r.drone.group.position.y = 0.2 + Math.sin(this.time * 3) * 0.02;
        r.drone.mag.position.y = Math.sin(this.time * 90) * 0.004;
        r.head.rotation.x = p.pitch;
        continue;
      }
      // The hull goes where it's driven, backwards too; the turret, where one looks.
      if (v > 0.6) {
        const way = Math.atan2(-p.vx, -p.vz);
        const back = Math.cos(way - r.all.rotation.y) < -0.2;
        r.all.rotation.y = near(r.all.rotation.y, back ? way + Math.PI : way, 7);
        if (puff) this.effects.emit({ at: { x: p.x + rnd(0.4) - (p.vx / v) * 0.6, y: p.y + 0.08, z: p.z + rnd(0.4) - (p.vz / v) * 0.6 }, n: 1, color: '#a89a86', dir: { x: 0, y: 1, z: 0 }, speed: [0.2, 0.8], spread: 0.6, size: [0.15, 0.35], grow: 1.6, life: [0.4, 0.9], drag: 1.6, alpha: 0.25 });
      }
      r.head.rotation.set(Math.max(-0.2, Math.min(0.6, p.pitch)), p.yaw - r.all.rotation.y, 0, 'YXZ');
    }
  }

  private placeDrops(drops: readonly Drop[], puff: boolean) {
    this.sync(this.drops, new Set(drops.map((d) => d.id)));
    for (const d of drops) {
      let x = this.drops.get(d.id);
      if (!x) {
        const [all, spin] = [new Group(), new Group()];
        spin.add(this.mesh(`d${d.kind}`, DROPS[d.kind]));
        const ring = new Mesh(this.halo, glow(BOOST_COLORS[d.kind], 0.9));
        ring.position.y = 0.02;
        all.add(spin, ring, new Mesh(this.column, glow(BOOST_COLORS[d.kind], 0.1)));
        all.position.set(d.x, d.y, d.z);
        this.drops.set(d.id, (x = { all, spin, ring }));
        this.root.add(all);
      }
      x.spin.position.y = 0.85 + Math.sin(this.time * 2.4 + d.id) * 0.07;
      x.spin.rotation.y = this.time * 1.9;
      // About to go: it blinks.
      x.all.visible = d.left > 6 || Math.floor(this.time * 5) % 2 === 0;
      if (puff && Math.random() < 0.6) this.effects.emit({ at: { x: d.x + rnd(0.3), y: d.y + 0.2, z: d.z + rnd(0.3) }, n: 1, color: BOOST_COLORS[d.kind], dir: { x: 0, y: 1, z: 0 }, speed: [0.5, 1.6], spread: 0.1, size: [0.02, 0.05], life: [0.6, 1.2], glow: 1 });
    }
  }

  /** Holes, hens, mirror balls and flames. */
  private placeThings(dt: number, gadgets: readonly Gadget[], puff: boolean) {
    const list = gadgets.filter((g) => g.kind !== 'drone');
    this.sync(this.things, new Set(list.map((g) => g.id)));
    const e = this.effects;
    for (const g of list) {
      let t = this.things.get(g.id);
      if (!t) {
        const all = new Group();
        const model = g.kind === 'hole' ? buildWeapon('void') : g.kind === 'hen' || g.kind === 'disco' ? buildWeapon(g.kind) : null;
        const lights: Mesh[] = [];
        if (model) all.add(model.group);
        if (g.kind === 'mine') all.add(this.mesh('mine', MINE));
        if (g.kind === 'piano') {
          const p = this.mesh('piano', PIANO);
          p.rotation.y = g.yaw;
          // Its shadow comes first.
          const dark = new Mesh(this.pool, new MeshBasicMaterial({ color: '#000', transparent: true, opacity: 0.5, depthWrite: false }));
          dark.position.y = 0.03;
          all.add(p);
          lights.push(dark);
        }
        if (g.kind === 'den') all.add(this.mesh('aid', AID_BOX));
        if (g.kind === 'acid') for (const [r, c, o] of [[1, '#6f9a1e', 0.5], [0.8, '#a9dc2e', 0.55], [0.45, '#d6ff5a', 0.5]] as const) {
          const disc = new Mesh(this.pool, new MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthWrite: false }));
          disc.position.y = 0.012 + r * 0.004;
          lights.push(disc);
        }
        if (g.kind === 'tornado') for (let i = 0; i < 6; i++) {
          const o = new Mesh(this.swirl, glow(i % 2 ? '#e8eef2' : '#a9b7c2', 0.13));
          o.position.y = 0.25 + i * 0.5;
          o.scale.set(0.5 + i * 0.32, 0.55, 0.5 + i * 0.32);
          lights.push(o);
        }
        if (g.kind === 'portal' && g.far)
          [g, g.far].forEach((m, i) => {
            const mouth = new Group();
            mouth.position.set(m.x - g.x, m.y - g.y + 1.02, m.z - g.z);
            // (Looking away from its own wall.)
            mouth.rotation.y = g.yaw + i * Math.PI;
            const flat = (color: string, opacity: number) => new MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, fog: false, toneMapped: false, side: DoubleSide });
            const layer = (geo: BufferGeometry, material: MeshBasicMaterial, z: number, k: number) => {
              const o = new Mesh(geo, material);
              o.position.z = z;
              o.scale.set(k * 0.62, k * 1.0, 1);
              o.renderOrder = 4;
              mouth.add(o);
              return o;
            };
            layer(this.oval, new MeshBasicMaterial({ color: '#150b38', side: DoubleSide }), 0.02, 0.97);
            for (let k = 0; k < 3; k++) {
              // (It turns inside of something as oval as the mouth.)
              const o = layer(this.spiral, flat(k === 1 ? MOUTHS[1 - i]! : MOUTHS[i]!, 0.7), 0, 1);
              const shape = new Group();
              shape.position.z = 0.024 + k * 0.004;
              shape.scale.set(0.62 * (0.92 - k * 0.24), 0.92 - k * 0.24, 1);
              o.scale.setScalar(1);
              shape.add(o);
              mouth.add(shape);
              lights.push(o);
            }
            lights.push(layer(this.rim, flat(MOUTHS[i]!, 0.95), 0.04, 1));
            mouth.scale.setScalar(0.01);
            all.add(mouth);
          });
        if (g.kind === 'hole') for (const [r, c] of [[0.9, '#a35cff'], [1.4, '#5a2bd0'], [2, '#3a1a90']] as const) {
          const o = new Mesh(this.halo, glow(c, 0.6));
          o.scale.setScalar(r * 2.2);
          lights.push(o);
        }
        if (g.kind === 'disco') for (let i = 0; i < 6; i++) {
          const o = new Mesh(this.cone, glow(PARTY[i]!, 0.16));
          o.rotation.set(0.75 + (i % 2) * 0.25, (i * Math.PI) / 3, 0, 'YXZ');
          lights.push(o);
        }
        if (lights.length && g.kind !== 'portal') all.add(...lights);
        this.things.set(g.id, (t = { all, model, lights, age: 0 }));
        this.root.add(all);
      }
      t.all.position.set(g.x, g.y, g.z);
      t.age += dt;
      switch (g.kind) {
        case 'hole':
          t.model!.group.scale.setScalar(2.6 + Math.sin(this.time * 20) * 0.12);
          t.lights.forEach((o, i) => o.rotation.set(Math.sin(this.time * 1.3 + i) * 0.35, this.time * (4 - i), Math.cos(this.time + i * 2) * 0.35));
          if (puff) for (let i = 0; i < 4; i++) {
            const r = Math.random() * 6.28;
            const far = 1.5 + Math.random() * 3;
            const at = { x: g.x + Math.cos(r) * far, y: g.y + rnd(1), z: g.z + Math.sin(r) * far };
            e.emit({ at, n: 1, color: i % 2 ? '#c08bff' : '#e8dcff', dir: { x: g.x - at.x - Math.sin(r) * 1.5, y: g.y - at.y, z: g.z - at.z + Math.cos(r) * 1.5 }, speed: [far * 2, far * 2.6], spread: 0.02, size: [0.03, 0.07], life: [0.3, 0.42], glow: 1 });
          }
          break;
        case 'hen': {
          const run = this.time * 22 + g.id;
          t.all.rotation.y = g.yaw;
          t.model!.group.position.y = Math.abs(Math.sin(run)) * 0.05;
          t.model!.group.rotation.set(Math.sin(run) * 0.12, 0, Math.sin(run * 0.5) * 0.18);
          if (puff && Math.random() < 0.15) e.emit({ at: { x: g.x, y: g.y + 0.3, z: g.z }, n: 1, color: '#fffaf0', speed: [0.3, 1], spread: 1, size: [0.03, 0.05], life: [0.5, 1], gravity: 1.5, drag: 2 });
          break;
        }
        case 'piano': {
          const k = Math.min(1, t.age / DROP.time);
          t.all.children[0]!.position.y = DROP.from * (1 - k * k);
          t.all.children[0]!.rotation.set(Math.sin(t.age * 9) * 0.12, g.yaw + t.age * 0.6, Math.cos(t.age * 7) * 0.12);
          t.lights[0]!.scale.setScalar(0.3 + k * 1.1);
          (t.lights[0]!.material as MeshBasicMaterial).opacity = 0.2 + 0.45 * k;
          break;
        }
        case 'disco':
          t.all.rotation.y += dt * 1.6;
          if (puff && Math.random() < 0.5) e.emit({ at: g, n: 1, color: PARTY[Math.floor(Math.random() * 6)]!, speed: [2, 5], spread: 1, size: [0.05, 0.1], life: [0.4, 0.9], glow: 1, drag: 1 });
          break;
        case 'acid': {
          // It spreads out at once, and its edge never keeps still.
          const wide = Math.max(0.2, t.lights[0]!.scale.x + (((g.spec?.radius || 2.1) - t.lights[0]!.scale.x) * (1 - Math.exp(-dt * 6))));
          t.lights.forEach((o, i) => {
            const r = wide * [1, 0.8, 0.45][i]!;
            o.scale.set(r * (1 + Math.sin(this.time * 2 + i + g.id) * 0.04), 1, r * (1 + Math.cos(this.time * 1.7 + i + g.id) * 0.04));
            o.position.x = Math.sin(g.id + i) * 0.12 * i;
          });
          if (puff && Math.random() < 0.7) {
            const [a, r] = [Math.random() * 6.28, Math.sqrt(Math.random()) * wide];
            e.emit({ at: { x: g.x + Math.cos(a) * r, y: g.y + 0.04, z: g.z + Math.sin(a) * r }, n: 1, color: Math.random() < 0.5 ? '#d6ff5a' : '#9bd42a', dir: { x: 0, y: 1, z: 0 }, speed: [0.2, 0.9], spread: 0.2, size: [0.05, 0.13], grow: 0.5, life: [0.4, 0.9], alpha: 0.6 });
          }
          break;
        }
        case 'mine':
          // It blinks, so that whoever looks where they step can see it.
          if (puff && Math.floor(this.time * 20 + g.id) % 22 === 0) e.emit({ at: { x: g.x, y: g.y + 0.1, z: g.z }, n: 1, color: '#ff3a2a', speed: [0, 0], spread: 1, size: [0.09, 0.12], life: [0.12, 0.2], glow: 1 });
          break;
        case 'tornado':
          t.lights.forEach((o, i) => {
            o.rotation.y = -this.time * (9 - i);
            o.position.x = Math.sin(this.time * 3 + i * 0.8) * 0.06 * i;
            o.position.z = Math.cos(this.time * 2.6 + i * 0.8) * 0.06 * i;
          });
          if (puff) for (let i = 0; i < 5; i++) {
            const r = Math.random() * 6.28;
            const up = Math.random() * 2.6;
            const wide = 0.4 + up * 0.5;
            e.emit({ at: { x: g.x + Math.cos(r) * wide, y: g.y + up, z: g.z + Math.sin(r) * wide }, n: 1, color: i % 2 ? '#b8a88c' : '#dfe6ea', dir: { x: -Math.sin(r), y: 0.35, z: Math.cos(r) }, speed: [4, 7], spread: 0.1, size: [0.06, 0.22], grow: 1, life: [0.25, 0.5], alpha: 0.4 });
          }
          break;
        case 'portal': {
          // Open at once, never still, and flickering when it's about to close.
          const wide = g.left < 0.4 ? Math.max(0.01, g.left / 0.4) : 1;
          for (const m of t.all.children) m.scale.setScalar(m.scale.x + (wide - m.scale.x) * (1 - Math.exp(-dt * 14)));
          t.lights.forEach((o, i) => {
            if (i % 4 === 3) (o.material as MeshBasicMaterial).opacity = g.left < 2.5 && Math.floor(this.time * 9) % 2 ? 0.25 : 0.95;
            else (o.material as MeshBasicMaterial).opacity = 0.5 + Math.sin(this.time * 4 + i) * 0.2;
            if (i % 4 !== 3) o.rotation.z = this.time * (i % 2 ? -2.2 : 1.6) * (1 + (i % 4) * 0.5);
          });
          if (puff && g.far) for (const [i, m] of [g, g.far].entries()) {
            const r = Math.random() * 6.28;
            const [side, up] = [Math.cos(r) * 0.6, Math.sin(r) * 1];
            const s = i ? -1 : 1;
            const n = { x: Math.sin(g.yaw) * s, z: Math.cos(g.yaw) * s };
            e.emit({ at: { x: m.x + n.z * side + n.x * 0.06, y: m.y + 1.02 + up, z: m.z - n.x * side + n.z * 0.06 }, n: 1, color: MOUTHS[i]!, dir: { x: n.x * 0.6 - n.z * side, y: -up * 0.8, z: n.z * 0.6 + n.x * side }, speed: [0.3, 0.9], spread: 0.15, size: [0.03, 0.07], life: [0.4, 0.8], glow: 1 });
          }
          break;
        }
        case 'flame':
          if (puff) e.emit({ at: { x: g.x + rnd(0.7), y: g.y + 0.08, z: g.z + rnd(0.7) }, n: 2, color: Math.random() < 0.4 ? '#ffd25a' : '#ff7a1f', dir: { x: 0, y: 1, z: 0 }, speed: [0.7, 1.9], spread: 0.2, size: [0.16, 0.34], grow: -0.7, life: [0.3, 0.6], glow: 1, alpha: 0.6 });
      }
    }
  }

  /** One of each, for the graphics card to know them before they're needed. */
  rehearse(): () => void {
    const g = new Group();
    for (const k of Object.keys(TURRETS)) g.add(this.mesh(`${k}0`, () => TURRETS[k]!()[0]), this.mesh(`${k}1`, () => TURRETS[k]!()[1]));
    for (const d of BOOSTS) g.add(this.mesh(`d${d.id}`, DROPS[d.id]));
    g.add(this.mesh('aid', AID_BOX), this.mesh('tank0', () => TANK()[0]), this.mesh('tank1', () => TANK()[1]));
    g.add(this.mesh('piano', PIANO));
    g.add(this.mesh('chest', CHEST), new Mesh(this.column, glow('#fff', 0.1)), new Mesh(this.halo, glow('#fff', 0.1)));
    for (const id of ['hen', 'disco', 'void', 'firework', 'banger', 'boomerang']) g.add(buildWeapon(id).group);
    this.root.add(g);
    return () => g.removeFromParent();
  }
  dispose() {
    this.root.removeFromParent();
    for (const g of this.made.values()) g.dispose();
    for (const g of [this.halo, this.column, this.cone, this.swirl, this.pool, this.oval, this.rim, this.spiral, this.bolts.geometry]) g.dispose();
    this.root.traverse((o: Object3D) => {
      if (o instanceof Mesh && o.material instanceof MeshBasicMaterial) o.material.dispose();
    });
  }
}
