import { metricUVs } from '@wts/three-builder';
import { CHASE, hullAt, type Gadget, type HullKind, type Player } from '@wts/sim';
import { BufferGeometry, CircleGeometry, Color, DataTexture, ExtrudeGeometry, Group, Mesh, MeshBasicMaterial, NormalBlending, RGBAFormat, Shape, Sprite, SpriteMaterial, Vector2 } from 'three';
import { cyl, place, rbox, stick } from './body';
import { sharedMaterial } from './materials';
import { mergeChunks, type Chunk } from './merge';

/**
 * The hunt of the humans: the helicopter and the 4x4, how they fall, and smoke. Both are drawn from the
 * middle of their floor, heading -z, as big as what stops a missile (HULLS).
 */
type V = [number, number, number];
const c = (color: string, geo: BufferGeometry, at: V = [0, 0, 0], rot: V = [0, 0, 0]): Chunk => ({ geo, matrix: place({ at, rot }), color: new Color(color) });
const box = (color: string, [x0, x1, y0, y1, z0, z1]: [number, number, number, number, number, number], r = 0.03, rot: V = [0, 0, 0]) =>
  c(color, rbox(x1 - x0, y1 - y0, z1 - z0, r), [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], rot);
/** Outline seen from its side, [ahead, up], `w` wide. */
function side(color: string, pts: [number, number][], w: number, x = 0, bevel = 0.04): Chunk {
  const g = new ExtrudeGeometry(new Shape(pts.map(([a, y]) => new Vector2(a, y))), { depth: w - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2 });
  g.translate(0, 0, -(w - bevel * 2) / 2).rotateY(Math.PI / 2);
  return c(color, metricUVs(g, [1, 1]), [x, 0, 0]);
}
type Part = [kind: 'plain' | 'metal' | 'coat' | 'gloss', chunks: Chunk[]];
const DARK = '#1d2124';
const STEEL = '#8b9096';
const GLASS = '#20323c';

const HELI: { body: Part[]; rotor: Part[]; tail: Part[] } = {
  body: [
    ['coat', [
      // The nose, the roof and the back of the cabin. In the middle, open on both sides
      side('#4c5a45', [[2.35, 0.55], [2.4, 0.95], [1.75, 1.35], [1.15, 1.45], [1.1, 0.45], [2, 0.42]], 1.5),
      side('#4c5a45', [[1.35, 1.9], [0.9, 2.12], [-1.4, 2.12], [-1.75, 1.85], [-1.5, 1.8], [1.1, 1.8]], 1.7),
      side('#4c5a45', [[-0.95, 0.45], [-0.95, 1.9], [-1.6, 1.95], [-2.3, 1.55], [-1.6, 0.7]], 1.6),
      side('#45523f', [[-2, 1.62], [-5.3, 1.5], [-5.3, 1.28], [-2, 0.98]], 0.34, 0, 0.06),
      side('#45523f', [[-4.9, 1.4], [-5.5, 2.35], [-5.85, 2.35], [-5.65, 1.3]], 0.09, 0, 0.02),
      box('#45523f', [-0.95, 0.95, 1.36, 1.41, -0.18, 0.18].map((v, i) => (i > 3 ? v + 4.7 : v)) as [number, number, number, number, number, number], 0.02),
      side('#39443a', [[0.5, 2.1], [0.3, 2.42], [-1, 2.42], [-1.3, 2.1]], 0.8),
      // A stripe, to tell it from far away
      box('#d8742a', [-0.178, 0.178, 1.22, 1.5, 3.9, 4.15], 0.01),
    ]],
    ['plain', [
      box('#33383a', [-0.85, 0.85, 0.4, 0.5, -1.3, 1.15], 0.02),
      // Where the hunter stands, out of the door
      box('#2b2f31', [0.8, 1.55, 0.5, 0.55, -0.75, 0.25], 0.015),
      box('#d8b43a', [1.5, 1.56, 0.49, 0.56, -0.75, 0.25], 0.01),
      box('#23282a', [-0.55, 0.55, 0.5, 0.95, 0.35, 0.95], 0.06), box('#23282a', [-0.55, 0.55, 0.95, 1.55, 0.8, 0.95], 0.06),
      // Whoever flies it, which isn't the one who shoots
      c('#3c4a3a', rbox(0.42, 0.55, 0.28, 0.1, 2), [-0.38, 1.08, -1]), c('#1f2426', rbox(0.25, 0.27, 0.28, 0.12, 3), [-0.38, 1.5, -1.02]), box('#23282a', [-0.66, -0.1, 0.5, 0.82, -1.25, -0.75], 0.05),
    ]],
    ['metal', [
      ...[-0.85, 0.85].flatMap((x) => [c(DARK, stick([x, 0.06, -1.9], [x, 0.06, 1.5], 0.045)), c(DARK, stick([x, 0.06, -1.9], [x, 0.24, -2.2], 0.045)), ...[-0.9, 0.8].map((z) => c(DARK, stick([x, 0.06, z], [x * 0.7, 0.46, z], 0.035)))]),
      c(STEEL, cyl(0.07, 0.09, 0.45), [0, 2.55, 0.05]), c(STEEL, cyl(0.16, 0.16, 0.5, 12), [0.42, 2.2, 1], [Math.PI / 2, 0, 0]),
      // Something to hold on to
      c(STEEL, stick([0.83, 0.55, -0.72], [0.83, 1.8, -0.72], 0.022)), c(STEEL, stick([0.83, 0.55, 0.72], [0.83, 1.8, 0.72], 0.022)),
    ]],
    ['gloss', [
      side(GLASS, [[2.28, 0.98], [1.3, 1.92], [1.05, 1.92], [1.05, 1.4], [1.7, 1.3]], 1.36),
      c('#f2543a', rbox(0.1, 0.07, 0.1, 0.03), [0, 2.4, 5.66]), c('#fff3c9', cyl(0.12, 0.12, 0.05), [0, 0.42, -1.9]),
    ]],
  ],
  rotor: [['plain', [...[0, 1, 2, 3].map((i) => c('#22272a', rbox(0.2, 0.025, 4.5, 0.01), [Math.sin((i * Math.PI) / 2) * 2.3, 0, Math.cos((i * Math.PI) / 2) * 2.3], [0, (i * Math.PI) / 2, 0])), c(STEEL, cyl(0.17, 0.17, 0.12), [0, 0, 0])]]],
  tail: [['plain', [0, 1].map((i) => c('#22272a', rbox(0.02, 1.25, 0.11, 0.008), [0, 0, 0], [(i * Math.PI) / 2, 0, 0]))]],
};
const SAND = '#b89a62';
const JEEP: { body: Part[]; wheel: Part[] } = {
  body: [
    ['coat', [
      side(SAND, [[2.05, 0.5], [2.1, 0.95], [0.75, 1.05], [0.7, 0.45]], 1.5),
      side(SAND, [[0.75, 0.42], [0.75, 1.02], [-0.35, 1.02], [-0.35, 0.42]], 1.72),
      box(SAND, [-0.93, 0.93, 0.62, 0.9, 0.35, 2.1], 0.03),
      ...[-0.9, 0.9].map((x) => box(SAND, [x - 0.03, x + 0.03, 0.88, 1.12, 0.35, 2.1], 0.015)),
      ...[-0.83, 0.83].flatMap((x) => [-1.35, 1.35].map((z) => box('#9c8350', [x - 0.16, x + 0.16, 0.84, 0.92, z - 0.55, z + 0.55], 0.03))),
      box('#d8742a', [-0.75, 0.75, 1.045, 1.06, -1.6, -1.35], 0.005),
    ]],
    ['plain', [
      box('#2b2c2b', [-0.85, 0.85, 0.34, 0.55, -1.95, 2], 0.03), box('#33302a', [-0.88, 0.88, 0.89, 0.93, 0.4, 2.06], 0.01),
      ...[-0.42, 0.42].flatMap((x) => [box('#2f3330', [x - 0.25, x + 0.25, 0.85, 1.05, -0.35, 0.15], 0.05), box('#2f3330', [x - 0.25, x + 0.25, 1.05, 1.5, 0.1, 0.22], 0.05)]),
      // Whoever drives
      c('#5a4a38', rbox(0.42, 0.52, 0.27, 0.1, 2), [-0.42, 1.28, 0]), c('#2a2d2b', rbox(0.25, 0.26, 0.27, 0.12, 3), [-0.42, 1.68, -0.02]),
      c('#2a2a2c', cyl(0.4, 0.4, 0.22, 20), [0, 0.85, 2.2], [Math.PI / 2, 0, 0]),
    ]],
    ['metal', [
      box('#3a3e40', [-0.85, 0.85, 0.45, 0.68, -2.15, -2.03], 0.03), c(DARK, stick([-0.6, 0.6, -2.18], [-0.6, 1.02, -2.16], 0.03)), c(DARK, stick([0.6, 0.6, -2.18], [0.6, 1.02, -2.16], 0.03)), c(DARK, stick([-0.6, 1.02, -2.16], [0.6, 1.02, -2.16], 0.03)),
      // The bar whoever shoots leans on
      ...[-0.82, 0.82].map((x) => c(DARK, stick([x, 0.9, 0.32], [x, 1.85, 0.32], 0.035))), c(DARK, stick([-0.82, 1.85, 0.32], [0.82, 1.85, 0.32], 0.035)),
      c(DARK, stick([-0.72, 1.02, -0.68], [-0.68, 1.5, -0.42], 0.025)), c(DARK, stick([0.72, 1.02, -0.68], [0.68, 1.5, -0.42], 0.025)), c(DARK, stick([-0.68, 1.5, -0.42], [0.68, 1.5, -0.42], 0.025)),
    ]],
    ['gloss', [-0.55, 0.55].flatMap((x) => [c('#fff3c9', cyl(0.12, 0.12, 0.05), [x, 0.78, -2.1], [Math.PI / 2, 0, 0]), c('#d8402f', rbox(0.14, 0.1, 0.04, 0.01), [x * 1.3, 0.75, 2.11])])],
  ],
  wheel: [['plain', [c('#26272a', cyl(0.42, 0.42, 0.27, 22), [0, 0, 0], [0, 0, Math.PI / 2]), ...Array.from({ length: 11 }, (_, i) => c('#1a1b1d', rbox(0.285, 0.05, 0.09, 0.01), [0, Math.cos((i / 11) * 6.283) * 0.41, Math.sin((i / 11) * 6.283) * 0.41], [(i / 11) * 6.283, 0, 0]))]], ['metal', [c('#9a9488', cyl(0.22, 0.22, 0.285, 14), [0, 0, 0], [0, 0, Math.PI / 2]), box('#4a4a48', [-0.15, 0.15, -0.16, 0.16, -0.03, 0.03], 0.01)]]],
};
const WHEELS: V[] = [[-0.8, 0.42, -1.35], [0.8, 0.42, -1.35], [-0.8, 0.42, 1.35], [0.8, 0.42, 1.35]];

const built = new Map<Part[], [Part[0], BufferGeometry][]>();
function model(parts: Part[]): Group {
  let g = built.get(parts);
  if (!g) built.set(parts, (g = parts.map(([kind, chunks]) => [kind, mergeChunks(chunks)])));
  const out = new Group();
  for (const [kind, geo] of g) {
    const m = new Mesh(geo, sharedMaterial(kind));
    m.castShadow = m.receiveShadow = true;
    out.add(m);
  }
  return out;
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** One of them, with what moves on it. */
class Hull {
  readonly all = new Group();
  private tilt = new Group();
  private rotor: Group | null = null;
  private blur: Mesh | null = null;
  private tail: Group | null = null;
  private wheels: Group[] = [];
  private was: { x: number; z: number; yaw: number; speed: number } | null = null;
  private lean = { x: 0, z: 0 };
  private turn = 0;
  private time = 0;
  constructor(readonly kind: HullKind, disc: BufferGeometry, haze: MeshBasicMaterial) {
    this.tilt.add(model((kind === 'heli' ? HELI : JEEP).body));
    this.all.add(this.tilt);
    if (kind === 'heli') {
      this.rotor = model(HELI.rotor);
      this.rotor.position.set(0, 2.8, 0.05);
      this.blur = new Mesh(disc, haze);
      this.blur.position.set(0, 2.82, 0.05);
      this.blur.renderOrder = 3;
      this.tail = model(HELI.tail);
      this.tail.position.set(0.14, 1.85, 5.55);
      this.tilt.add(this.rotor, this.blur, this.tail);
    } else
      for (const at of WHEELS) {
        const w = model(JEEP.wheel);
        w.position.set(...at);
        w.rotation.order = 'YXZ';
        this.wheels.push(w);
        this.all.add(w);
      }
  }
  /** `power` 1…0: how fast what turns on it goes. */
  place(at: { x: number; y: number; z: number }, yaw: number, dt: number, power = 1, calm = false) {
    this.time += dt;
    this.all.position.set(at.x, at.y, at.z);
    this.all.rotation.y = yaw;
    const { was } = this;
    const [fx, fz] = [-Math.sin(yaw), -Math.cos(yaw)];
    if (was && dt > 0) {
      const [vx, vz] = [(at.x - was.x) / dt, (at.z - was.z) / dt];
      const v = Math.hypot(vx, vz) > 40 ? 0 : vx * fx + vz * fz;
      const s = Math.hypot(vx, vz) > 40 ? 0 : -vx * fz + vz * fx;
      const e = 1 - Math.exp(-dt * 4);
      if (this.kind === 'heli') {
        // It leans the way it goes. The one on board doesn't get dizzy for it.
        const k = calm ? 0.2 : 1;
        this.lean.x += (-v * 0.016 * k - this.lean.x) * e;
        this.lean.z += (s * 0.016 * k - this.lean.z) * e;
      } else {
        this.lean.x += (Math.max(-0.05, Math.min(0.05, (v - was.speed) / Math.max(dt, 1e-3) * 0.004)) - this.lean.x) * e;
        this.lean.z += (Math.max(-0.06, Math.min(0.06, (wrap(yaw - was.yaw) / dt) * v * 0.005)) - this.lean.z) * e;
        const steer = Math.abs(v) > 0.3 ? Math.max(-0.5, Math.min(0.5, (wrap(yaw - was.yaw) / dt) * 2.7 / v)) : 0;
        this.turn += (steer - this.turn) * e * 2;
        this.wheels.forEach((w, i) => {
          w.rotation.x -= (v * dt) / 0.42;
          if (i < 2) w.rotation.y = this.turn;
        });
      }
      this.was = { x: at.x, z: at.z, yaw, speed: this.was!.speed + (v - this.was!.speed) * e };
    } else this.was = { x: at.x, z: at.z, yaw, speed: 0 };
    this.tilt.rotation.set(this.lean.x, 0, this.lean.z);
    if (!this.rotor) return;
    this.rotor.rotation.y += dt * 24 * power;
    this.tail!.rotation.x += dt * 30 * power;
    this.blur!.visible = power > 0.4;
  }
}

/** Burnt pieces of one that has fallen. */
interface Wreck {
  hull: Hull;
  x: number; y: number; z: number; yaw: number;
  vx: number; vy: number; vz: number;
  spin: number;
  age: number;
  down: boolean;
}
export interface WreckEvents {
  /** It trails smoke as it falls, and bursts when it gets to the ground. */
  smoke: (at: V) => void;
  crash: (at: V) => void;
  ground: (x: number, z: number, y: number) => number;
}
const LYING = 45;

interface Cloud {
  all: Group;
  age: number;
  puffs: { s: Sprite; at: V; size: number; late: number; turn: number }[];
}
export class ChaseView {
  readonly root = new Group();
  private hulls = new Map<string, Hull>();
  private wrecks: Wreck[] = [];
  private clouds = new Map<number, Cloud>();
  private disc = new CircleGeometry(4.6, 40).rotateX(-Math.PI / 2);
  private haze = new MeshBasicMaterial({ color: '#20262a', transparent: true, opacity: 0.16, depthWrite: false, side: 2 });
  private soft: DataTexture;
  private puff: SpriteMaterial[];
  private tick = 0;

  constructor(private on: WreckEvents) {
    const n = 48;
    const px = new Uint8Array(n * n * 4);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const d = Math.hypot(i - n / 2 + 0.5, j - n / 2 + 0.5) / (n / 2);
      const k = Math.max(0, 1 - d);
      px.set([255, 255, 255, Math.round(255 * Math.min(1, k * k * (3 - 2 * k) * 1.5))], (j * n + i) * 4);
    }
    this.soft = new DataTexture(px, n, n, RGBAFormat);
    this.soft.needsUpdate = true;
    this.puff = ['#e6e7e4', '#d3d5d2', '#c2c5c3'].map((color) => new SpriteMaterial({ map: this.soft, color, transparent: true, depthWrite: false, blending: NormalBlending }));
  }

  /** `at`: where each one is drawn, between two steps of the simulation. `own`: whoever one is, or is watching. */
  update(dt: number, people: readonly { p: Player; at: { x: number; y: number; z: number; yaw: number } }[], gadgets: readonly Gadget[], own: string) {
    const there = new Set<string>();
    for (const { p, at } of people) {
      there.add(p.id);
      const kind = p.ride!.kind as HullKind;
      let h = this.hulls.get(p.id);
      if (h && h.kind !== kind) {
        h.all.removeFromParent();
        h = undefined;
      }
      if (!h) {
        this.hulls.set(p.id, (h = new Hull(kind, this.disc, this.haze)));
        this.root.add(h.all);
      }
      const c = hullAt({ ...p, ...at, ride: { ...p.ride!, yaw: at.yaw } } as Player);
      h.place(c, at.yaw, dt, 1, p.id === own);
      // Badly hurt, it smokes.
      if (p.ride!.health < 200 && (this.tick += dt) > 0.12) {
        this.tick = 0;
        this.on.smoke([c.x + Math.sin(at.yaw) * 1.5, c.y + (kind === 'heli' ? 2.2 : 1.1), c.z + Math.cos(at.yaw) * 1.5]);
      }
    }
    for (const [id, h] of this.hulls) if (!there.has(id)) {
      h.all.removeFromParent();
      this.hulls.delete(id);
    }
    this.fall(dt);
    this.smoke(dt, gadgets);
  }

  /** Somebody has been brought down. */
  wreck(kind: HullKind, at: { x: number; y: number; z: number }, yaw: number, vx: number, vz: number) {
    const hull = new Hull(kind, this.disc, this.haze);
    this.root.add(hull.all);
    this.wrecks.push({ hull, ...at, yaw, vx: vx * 0.6, vy: kind === 'heli' ? 0.5 : 4.5, vz: vz * 0.6, spin: kind === 'heli' ? 4.5 : 1.2, age: 0, down: false });
  }
  private fall(dt: number) {
    for (const w of this.wrecks) {
      w.age += dt;
      if (!w.down) {
        w.vy -= 9 * dt;
        w.x += w.vx * dt;
        w.y += w.vy * dt;
        w.z += w.vz * dt;
        w.yaw += w.spin * dt;
        const g = this.on.ground(w.x, w.z, w.y);
        w.hull.place(w, w.yaw, dt, Math.max(0, 1 - w.age * 0.35));
        w.hull.all.rotation.z = Math.min(0.5, w.age * 0.3);
        this.on.smoke([w.x, w.y + 1.4, w.z]);
        if (w.y <= g && w.vy < 0) {
          w.down = true;
          w.y = g - 0.15;
          w.hull.place(w, w.yaw, 0, 0);
          w.hull.all.rotation.z = 0.22;
          this.on.crash([w.x, g + 0.6, w.z]);
        }
      } else if (w.age < 25 && Math.floor(w.age * 7) !== Math.floor((w.age - dt) * 7)) this.on.smoke([w.x, w.y + 1.3, w.z]);
      // Little by little, into the ground.
      if (w.age > LYING) w.hull.all.position.y -= dt * 0.4;
    }
    this.wrecks = this.wrecks.filter((w) => {
      if (w.age < LYING + 6) return true;
      w.hull.all.removeFromParent();
      return false;
    });
  }

  private smoke(dt: number, gadgets: readonly Gadget[]) {
    const there = new Set<number>();
    for (const g of gadgets) {
      if (g.kind !== 'smoke') continue;
      there.add(g.id);
      let k = this.clouds.get(g.id);
      const r = g.spec?.radius || 5;
      if (!k) {
        const all = new Group();
        const puffs = Array.from({ length: 46 }, (_, i) => {
          // Evenly over a ball, flattened by the floor.
          const [u, a] = [1 - (2 * (i + 0.5)) / 46, i * 2.39996];
          const q = Math.sqrt(1 - u * u);
          const far = r * (i % 3 === 0 ? 0.3 : i % 3 === 1 ? 0.55 : 0.78);
          const s = new Sprite(this.puff[i % 3]!);
          s.renderOrder = 5;
          all.add(s);
          return { s, at: [Math.cos(a) * q * far, Math.max(-0.6, u * far * 0.7), Math.sin(a) * q * far] as V, size: r * (0.75 + ((i * 7) % 5) * 0.08), late: (i % 7) * 0.12, turn: i };
        });
        this.clouds.set(g.id, (k = { all, age: 0, puffs }));
        this.root.add(all);
      }
      k.age += dt;
      k.all.position.set(g.x, g.y, g.z);
      const end = Math.max(0, Math.min(1, (CHASE.smoke - k.age) / 2.2));
      for (const { s, at, size, late, turn } of k.puffs) {
        const grow = Math.max(0, Math.min(1, (k.age - late) / 1.1));
        const e = grow * (2 - grow);
        s.visible = e * end > 0.02;
        s.position.set(at[0] * e, at[1] * e + Math.sin(k.age * 0.6 + turn) * 0.15, at[2] * e);
        s.scale.setScalar(size * e * (0.35 + 0.65 * end));
      }
    }
    for (const [id, k] of this.clouds) if (!there.has(id)) {
      k.all.removeFromParent();
      this.clouds.delete(id);
    }
  }

  dispose() {
    this.root.removeFromParent();
    this.disc.dispose();
    this.haze.dispose();
    this.soft.dispose();
    for (const m of this.puff) m.dispose();
  }
}
