import type { Gadget, Projectile, Surface, Vec3, World } from '@wts/sim';
import {
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  CustomBlending,
  DataTexture,
  DynamicDrawUsage,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  OneFactor,
  OneMinusSrcAlphaFactor,
  PlaneGeometry,
  Points,
  Quaternion,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
  type Object3D,
} from 'three';
import type { Lighting } from './lighting';
import type { MapView } from './mapView';
import type { Quality } from './quality';
import { buildWeapon, projectileModel, type WeaponModel } from './weapons';

const Z = new Vector3(0, 0, 1);
const v = new Vector3();
const v2 = new Vector3();
const q = new Quaternion();
const m = new Matrix4();
const s = new Vector3();
const HIDE = new Matrix4().makeScale(0, 0, 0);
/** What flies without a flame behind. */
const PLAIN = new Set(['grenade-launcher', 'gallinero', 'discoteca']);
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

// ---------- particles ----------
export interface Burst {
  at: Vec3;
  n: number;
  color: string;
  /** Main direction and how much they spread from it. */
  dir?: Vec3;
  speed: [number, number];
  spread: number;
  size: [number, number];
  /** Growth per second, multiplies the size. */
  grow?: number;
  life: [number, number];
  gravity?: number;
  drag?: number;
  alpha?: number;
  /** 1: light (adds up); 0: smoke (covers). */
  glow?: number;
}

class Particles {
  readonly points: Points;
  private pos: Float32Array;
  private col: Float32Array;
  /** size, alpha, glow */
  private look: Float32Array;
  private p: { life: number; max: number; vx: number; vy: number; vz: number; g: number; drag: number; size: number; grow: number; alpha: number }[];
  private next = 0;
  private material: ShaderMaterial;

  constructor(private max: number) {
    this.pos = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.look = new Float32Array(max * 3);
    this.p = Array.from({ length: max }, () => ({ life: 0, max: 1, vx: 0, vy: 0, vz: 0, g: 0, drag: 0, size: 0, grow: 0, alpha: 0 }));
    const g = new BufferGeometry();
    for (const [n, a] of [['position', this.pos], ['tint', this.col], ['look', this.look]] as const) g.setAttribute(n, new BufferAttribute(a, 3).setUsage(DynamicDrawUsage));
    this.material = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: CustomBlending,
      blendSrc: OneFactor,
      blendDst: OneMinusSrcAlphaFactor,
      uniforms: { scale: { value: 600 } },
      vertexShader: `
        attribute vec3 tint; attribute vec3 look; uniform float scale; varying vec3 c; varying vec2 a;
        void main() {
          c = tint; a = look.yz;
          vec4 p = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * p;
          gl_PointSize = look.y > 0.0 ? min(420.0, look.x * scale / max(0.1, -p.z)) : 0.0;
        }`,
      fragmentShader: `
        varying vec3 c; varying vec2 a;
        void main() {
          float r = length(gl_PointCoord - 0.5) * 2.0;
          float k = smoothstep(1.0, mix(0.15, 0.0, a.y), r) * a.x;
          if (k < 0.004) discard;
          gl_FragColor = vec4(c * k, k * (1.0 - a.y));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.points = new Points(g, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
  }

  /** Pixels a one-metre particle covers one metre away. */
  setScale(height: number, fov: number) {
    this.material.uniforms.scale!.value = height / (2 * Math.tan((fov * Math.PI) / 360));
  }

  emit(b: Burst) {
    const c = new Color(b.color);
    for (let k = 0; k < b.n; k++) {
      const i = this.next;
      this.next = (this.next + 1) % this.max;
      const p = this.p[i]!;
      v.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).multiplyScalar(b.spread);
      if (b.dir) v.add(b.dir as Vector3);
      v.normalize().multiplyScalar(rnd(...b.speed));
      p.vx = v.x;
      p.vy = v.y;
      p.vz = v.z;
      p.life = p.max = rnd(...b.life);
      p.g = b.gravity ?? 0;
      p.drag = b.drag ?? 0;
      p.size = rnd(...b.size);
      p.grow = b.grow ?? 0;
      p.alpha = b.alpha ?? 1;
      const shade = rnd(0.85, 1.1);
      this.pos.set([b.at.x, b.at.y, b.at.z], i * 3);
      this.col.set([c.r * shade, c.g * shade, c.b * shade], i * 3);
      this.look.set([p.size, p.alpha, b.glow ?? 0], i * 3);
    }
  }

  update(dt: number) {
    for (let i = 0; i < this.max; i++) {
      const p = this.p[i]!;
      if (p.life <= 0) continue;
      p.life -= dt;
      const k = i * 3;
      if (p.life <= 0) {
        this.look[k + 1] = 0;
        continue;
      }
      const d = Math.exp(-p.drag * dt);
      p.vx *= d;
      p.vz *= d;
      p.vy = p.vy * d - p.g * dt;
      this.pos[k] = this.pos[k]! + p.vx * dt;
      this.pos[k + 1] = Math.max(0.01, this.pos[k + 1]! + p.vy * dt);
      this.pos[k + 2] = this.pos[k + 2]! + p.vz * dt;
      const t = p.life / p.max;
      this.look[k] = p.size * (1 + p.grow * (p.max - p.life));
      this.look[k + 1] = p.alpha * Math.min(1, t * 1.8);
    }
    for (const n of ['position', 'tint', 'look']) this.points.geometry.getAttribute(n).needsUpdate = true;
  }
}

// ---------- bullet marks ----------
/** What an explosion leaves on the floor goes away: seconds it stays, and those it takes to fade at the end. */
export const SCORCH = { time: 15, fade: 2.5, most: 14 };
/** Bits of broken things: seconds they lie there, and those they take to sink. */
export const DEBRIS = { time: 12, sink: 1.2 };
function markTexture(): DataTexture {
  const n = 32;
  const d = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const r = Math.hypot(x - 15.5, y - 15.5) / 15.5;
      const a = Math.atan2(y - 15.5, x - 15.5);
      const ragged = r + Math.sin(a * 5) * 0.05 + Math.sin(a * 11 + 2) * 0.04;
      const i = (y * n + x) * 4;
      const c = ragged < 0.34 ? 14 : 70 + ragged * 60;
      d[i] = d[i + 1] = d[i + 2] = c;
      d[i + 3] = ragged < 0.36 ? 255 : Math.max(0, 1 - (ragged - 0.36) / 0.5) * 150;
    }
  const t = new DataTexture(d, n, n);
  t.needsUpdate = true;
  return t;
}

// ---------- loose objects ----------
interface Body {
  object: Object3D;
  half: number;
  vel: Vector3;
  spin: Vector3;
  asleep: boolean;
  wake: () => void;
}

const DUST: Record<Surface | 'body', string> = { wall: '#d6d1c7', wood: '#a98660', metal: '#ffd9a0', glass: '#dff1f7', soft: '#d9d4cc', ground: '#9a8f7d', water: '#dcebf0', body: '#f0b23a' };

/** Everything short-lived: tracers, impacts, explosions, flying objects. Purely visual. */
export class Effects {
  readonly root = new Group();
  private particles: Particles;
  private tracers: InstancedMesh;
  private flying: { from: Vector3; dir: Vector3; len: number; t: number }[] = [];
  private marks: InstancedMesh;
  private markNext = 0;
  private scorches: { mesh: Mesh<BufferGeometry, MeshBasicMaterial>; left: number }[] = [];
  private chips: InstancedMesh;
  private chip: { p: Vector3; v: Vector3; q: Quaternion; w: Vector3; size: Vector3; life: number }[];
  private chipNext = 0;
  private bits: InstancedMesh;
  private bit: { p: Vector3; v: Vector3; q: Quaternion; w: Vector3; size: Vector3; life: number; still: boolean }[];
  private bitNext = 0;
  private balls: { mesh: Mesh<SphereGeometry, MeshBasicMaterial>; t: number; r: number }[] = [];
  private bodies = new Map<string, Body>();
  private shells = new Map<number, Object3D>();
  private drones = new Map<number, { model: WeaponModel; lamp: Mesh<SphereGeometry, MeshBasicMaterial> }>();
  private beams: InstancedMesh;
  private beam = 0;
  private time = 0;
  private smokeTimer = 0;

  constructor(
    private world: World,
    private view: MapView,
    private light: Lighting,
    quality: Quality,
  ) {
    this.particles = new Particles(quality.particles);
    this.tracers = new InstancedMesh(new BoxGeometry(1, 1, 1).translate(0, 0, -0.5), new MeshBasicMaterial({ color: '#ffd98a', transparent: true, opacity: 0.85, blending: AdditiveBlending, depthWrite: false, fog: false }), 64);
    this.marks = new InstancedMesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ map: markTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), quality.decals);
    this.marks.renderOrder = 1;
    for (let i = 0; i < SCORCH.most; i++) {
      const mesh = new Mesh(this.marks.geometry as PlaneGeometry, (this.marks.material as MeshBasicMaterial).clone());
      mesh.renderOrder = 1;
      mesh.visible = false;
      this.scorches.push({ mesh, left: 0 });
      this.root.add(mesh);
    }
    const chips = quality.id === 'low' ? 60 : 160;
    this.chips = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial({ roughness: 0.35, metalness: 0.3 }), chips);
    this.chip = Array.from({ length: chips }, () => ({ p: new Vector3(), v: new Vector3(), q: new Quaternion(), w: new Vector3(), size: new Vector3(), life: 0 }));
    this.bits = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial({ roughness: 0.85 }), quality.debris);
    this.bits.castShadow = quality.shadows === 'live';
    this.bits.receiveShadow = true;
    this.bit = Array.from({ length: quality.debris }, () => ({ p: new Vector3(), v: new Vector3(), q: new Quaternion(), w: new Vector3(), size: new Vector3(), life: 0, still: true }));
    this.beams = new InstancedMesh(new BoxGeometry(1, 1, 1).translate(0, 0, 0.5), new MeshBasicMaterial({ color: '#ff2b1c', transparent: true, opacity: 0.5, blending: AdditiveBlending, depthWrite: false, fog: false }), 32);
    for (const i of [this.tracers, this.marks, this.chips, this.bits, this.beams]) {
      i.frustumCulled = false;
      for (let k = 0; k < i.count; k++) i.setMatrixAt(k, HIDE);
      this.root.add(i);
    }
    this.chips.setColorAt(0, new Color('#fff'));
    this.bits.setColorAt(0, new Color('#fff'));
    for (let k = 0; k < 4; k++) {
      const mesh = new Mesh(new SphereGeometry(1, 20, 14), new MeshBasicMaterial({ color: '#ffcf7a', transparent: true, blending: AdditiveBlending, depthWrite: false, fog: false }));
      mesh.visible = false;
      this.balls.push({ mesh, t: 1, r: 1 });
      this.root.add(mesh);
    }
    this.root.add(this.particles.points);
    for (const p of view.props) this.bodies.set(p.id, { object: p.object, half: (p.object.userData.half as number) ?? 0.1, vel: new Vector3(), spin: new Vector3(), asleep: true, wake: p.wake });
  }

  setScale(height: number, fov: number) {
    this.particles.setScale(height, fov);
  }

  /** Particles of any other kind. */
  emit(b: Burst) {
    this.particles.emit(b);
  }
  glow(at: Vec3, color: string, power: number) {
    this.light.flash(at, power, 8, 0.09, color);
  }

  // ---------- what happens ----------
  muzzle(at: Vector3, dir: Vec3, size: number, own: boolean) {
    this.particles.emit({ at, n: 2, color: '#ffc46b', dir, speed: [0.4, 1.4], spread: 0.15, size: [0.1 * size, 0.2 * size], life: [0.03, 0.055], glow: 1, alpha: own ? 0.75 : 1 });
    this.particles.emit({ at, n: 3, color: '#fff1c9', dir, speed: [4, 11], spread: 0.35, size: [0.012, 0.028], life: [0.04, 0.1], glow: 1 });
    this.particles.emit({ at, n: 1, color: '#b9b6b0', dir, speed: [0.5, 1], spread: 0.3, size: [0.05 * size, 0.09 * size], grow: 5, life: [0.25, 0.5], drag: 3, alpha: 0.13 });
    this.light.flash(at, 5 * size, 7, 0.07);
  }

  tracer(from: Vector3, to: Vec3) {
    const dir = new Vector3(to.x, to.y, to.z).sub(from);
    const len = dir.length();
    if (len < 1.5) return;
    if (this.flying.length >= this.tracers.count) this.flying.shift();
    this.flying.push({ from: from.clone(), dir: dir.divideScalar(len), len, t: 0 });
  }

  impact(at: Vec3, n: Vec3 | null, surface: Surface | 'body' | null) {
    if (!surface || surface === 'glass') return;
    const normal = n ?? { x: 0, y: 1, z: 0 };
    if (surface === 'water') return this.splash(at, 0.25);
    const spark = surface === 'metal' || surface === 'body';
    this.particles.emit({ at, n: spark ? 6 : 4, color: DUST[surface], dir: normal, speed: spark ? [2, 6] : [0.6, 2.2], spread: 0.6, size: spark ? [0.012, 0.026] : [0.025, 0.055], life: [0.12, 0.35], gravity: 9, drag: 1.5, glow: spark ? 1 : 0, alpha: 0.9 });
    if (surface === 'body') return;
    if (!spark) this.particles.emit({ at, n: 2, color: DUST[surface], dir: normal, speed: [0.3, 0.9], spread: 0.4, size: [0.06, 0.11], grow: 4, life: [0.3, 0.6], drag: 3, alpha: 0.28 });
    if (!n) return;
    const size = rnd(0.045, 0.065);
    this.mark(at, normal, size);
  }

  /** Water thrown up: `size` 1 is a whole body going in. */
  splash(at: Vec3, size = 1) {
    const up = { x: 0, y: 1, z: 0 };
    this.particles.emit({ at, n: Math.round(6 + size * 30), color: '#dcebf0', dir: up, speed: [1.5 + size, 3 + size * 4], spread: 0.45, size: [0.025, 0.04 + size * 0.05], life: [0.3, 0.5 + size * 0.5], gravity: 9, drag: 0.6, alpha: 0.85 });
    this.particles.emit({ at, n: Math.round(2 + size * 10), color: '#eef6f7', dir: up, speed: [0.3, 0.8 + size], spread: 1.2, size: [0.1, 0.16 + size * 0.2], grow: 3, life: [0.35, 0.5 + size * 0.5], drag: 3, alpha: 0.3 });
  }

  private mark(at: Vec3, n: Vec3, size: number) {
    q.setFromUnitVectors(Z, v.set(n.x, n.y, n.z)).multiply(new Quaternion().setFromAxisAngle(Z, Math.random() * 6.28));
    this.marks.setMatrixAt(this.markNext, m.compose(v.set(at.x + n.x * 0.004, at.y + n.y * 0.004, at.z + n.z * 0.004), q, s.setScalar(size)));
    this.markNext = (this.markNext + 1) % this.marks.count;
    this.marks.instanceMatrix.needsUpdate = true;
  }

  /** The bullet marks go with what they were on. With `n`, all through a wall that faces that way. */
  unmark(at: Vec3, radius: number, n?: Vec3) {
    const a = this.marks.instanceMatrix.array;
    for (let i = 0; i < this.marks.count; i++) {
      v.set(a[i * 16 + 12]! - at.x, a[i * 16 + 13]! - at.y, a[i * 16 + 14]! - at.z);
      if (n) {
        const d = v.x * n.x + v.y * n.y + v.z * n.z;
        if (Math.abs(d) > 0.4) continue;
        v.addScaledVector(v2.set(n.x, n.y, n.z), -d);
      }
      if (v.lengthSq() < radius * radius) this.marks.setMatrixAt(i, HIDE);
    }
    this.marks.instanceMatrix.needsUpdate = true;
  }

  private scorch(x: number, y: number, z: number, size: number) {
    const o = this.scorches.reduce((a, b) => (b.left < a.left ? b : a));
    o.left = SCORCH.time;
    o.mesh.visible = true;
    o.mesh.position.set(x, y, z);
    o.mesh.rotation.set(-Math.PI / 2, 0, Math.random() * 6.28);
    o.mesh.scale.setScalar(size);
  }

  private throwChip(p: Vec3, vel: Vector3, size: [number, number, number], color: string, life: number) {
    const i = this.chipNext;
    this.chipNext = (i + 1) % this.chip.length;
    const c = this.chip[i]!;
    c.p.set(p.x, p.y, p.z);
    c.v.copy(vel);
    c.w.set(rnd(-14, 14), rnd(-14, 14), rnd(-14, 14));
    c.q.set(Math.random(), Math.random(), Math.random(), 1).normalize();
    c.size.set(...size);
    c.life = life;
    this.chips.setColorAt(i, new Color(color));
    this.chips.instanceColor!.needsUpdate = true;
  }

  casing(at: Vector3, right: Vector3, big: boolean) {
    this.throwChip(at, v2.copy(right).multiplyScalar(rnd(1.3, 2.2)).setY(rnd(1.2, 2)), big ? [0.02, 0.02, 0.06] : [0.009, 0.009, 0.026], big ? '#b8352a' : '#d9a94a', 1.6);
  }

  /** A pane, or a curtain that comes down: `cloth`, its colour. */
  glass(id: string, at: Vec3, dir: Vec3, cloth?: string) {
    const pane = this.view.panes.get(id);
    if (pane) pane.visible = false;
    if (cloth) {
      for (let i = 0; i < 14; i++) {
        const p = { x: at.x + rnd(-0.5, 0.5) * (1 - Math.abs(dir.x)), y: at.y + rnd(-0.7, 0.9), z: at.z + rnd(-0.5, 0.5) * (1 - Math.abs(dir.z)) };
        this.throwChip(p, v2.set(dir.x * rnd(0.2, 1.2) + rnd(-0.4, 0.4), rnd(-0.2, 0.6), dir.z * rnd(0.2, 1.2) + rnd(-0.4, 0.4)), [rnd(0.12, 0.34), rnd(0.12, 0.4), 0.006], cloth, rnd(1.6, 2.6));
      }
      return;
    }
    for (let i = 0; i < 22; i++) {
      const p = { x: at.x + rnd(-0.35, 0.35) * (1 - Math.abs(dir.x)), y: at.y + rnd(-0.4, 0.4), z: at.z + rnd(-0.35, 0.35) * (1 - Math.abs(dir.z)) };
      this.throwChip(p, v2.set(dir.x * rnd(0.3, 2.4) + rnd(-0.6, 0.6), rnd(-0.4, 1.2), dir.z * rnd(0.3, 2.4) + rnd(-0.6, 0.6)), [rnd(0.02, 0.09), rnd(0.02, 0.09), 0.004], '#cfe9f2', rnd(1.2, 2.2));
    }
    this.particles.emit({ at, n: 12, color: '#eaf7fc', dir, speed: [0.5, 3], spread: 0.8, size: [0.01, 0.025], life: [0.2, 0.6], gravity: 9 });
  }

  explosion(at: Vec3, radius: number) {
    const b = this.balls.reduce((x, y) => (y.t > x.t ? y : x));
    b.mesh.position.set(at.x, at.y, at.z);
    b.mesh.visible = true;
    b.t = 0;
    b.r = radius * 0.42;
    const up = { x: 0, y: 0.7, z: 0 };
    this.particles.emit({ at, n: 26, color: '#ff9a3d', dir: up, speed: [2, 9], spread: 1, size: [0.35, 0.8], grow: 1.5, life: [0.16, 0.42], drag: 6, glow: 1, alpha: 0.8 });
    this.particles.emit({ at, n: 24, color: '#4b4743', dir: up, speed: [0.8, 4.5], spread: 1, size: [0.4, 0.9], grow: 1.4, life: [0.9, 2.1], drag: 2.6, gravity: -0.5, alpha: 0.5 });
    this.particles.emit({ at, n: 30, color: '#ffd27a', dir: up, speed: [5, 16], spread: 1, size: [0.025, 0.06], life: [0.3, 0.9], gravity: 12, drag: 0.8, glow: 1 });
    for (let i = 0; i < 10; i++) this.throwChip(at, v2.set(rnd(-6, 6), rnd(2, 7), rnd(-6, 6)), [rnd(0.02, 0.07), rnd(0.02, 0.05), rnd(0.02, 0.07)], '#3a3632', rnd(1, 2));
    this.light.flash(at, 60, radius * 3.5, 0.4, '#ffa14d');
    const g = this.world.groundHeight(at.x, at.z, at.y + 0.1);
    if (at.y - g < 1) this.scorch(at.x, g + 0.004, at.z, radius * 0.6);
  }

  /** Something breaks: bits of its colour that lie around for a while, and dust. `spread`: size of what breaks. `dir`: where they fly, if anywhere in particular. */
  debris(at: Vec3, color: Color, o: { n: number; size: number; spread: number; long?: boolean; dir?: Vec3 }) {
    const c = new Color();
    for (let k = 0; k < o.n; k++) {
      const i = this.bitNext;
      this.bitNext = (i + 1) % this.bit.length;
      const b = this.bit[i]!;
      const side = o.dir ? (Math.random() < 0.5 ? -1 : 1) : 0;
      b.p.set(at.x + rnd(-1, 1) * o.spread, at.y + rnd(-0.6, 0.6) * o.spread, at.z + rnd(-1, 1) * o.spread);
      if (o.dir) b.p.set(at.x + o.dir.x * side * 0.16, at.y + o.dir.y * side * 0.16, at.z + o.dir.z * side * 0.16);
      b.v.set((o.dir?.x ?? 0) * side * rnd(0.6, 2) + rnd(-0.9, 0.9), rnd(0.2, 1.8) + (o.dir?.y ?? 0) * side, (o.dir?.z ?? 0) * side * rnd(0.6, 2) + rnd(-0.9, 0.9));
      b.w.set(rnd(-9, 9), rnd(-9, 9), rnd(-9, 9));
      b.q.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1), 1).normalize();
      b.size.set(rnd(0.5, 1) * o.size * (o.long ? 2.4 : 1), rnd(0.3, 0.7) * o.size, rnd(0.5, 1) * o.size);
      b.life = DEBRIS.time + rnd(0, 1);
      b.still = false;
      this.bits.setColorAt(i, c.copy(color).multiplyScalar(rnd(0.75, 1.1)));
    }
    this.bits.instanceColor!.needsUpdate = true;
    this.particles.emit({ at, n: 7, color: `#${color.getHexString()}`, dir: o.dir, speed: [0.2, 1.1], spread: 1, size: [0.12, 0.26], grow: 2.2, life: [0.4, 0.9], drag: 3, alpha: 0.32 });
  }

  /** A flashbang: hardly any smoke, and light everywhere. */
  dazzle(at: Vec3) {
    const up = { x: 0, y: 0.4, z: 0 };
    this.particles.emit({ at, n: 3, color: '#ffffff', speed: [0, 0.2], spread: 1, size: [2.2, 3], life: [0.12, 0.2], glow: 1 });
    this.particles.emit({ at, n: 34, color: '#f4fbff', dir: up, speed: [5, 14], spread: 1, size: [0.02, 0.05], life: [0.2, 0.6], gravity: 7, drag: 1, glow: 1 });
    this.particles.emit({ at, n: 8, color: '#e4e8ea', dir: up, speed: [0.5, 2], spread: 1, size: [0.2, 0.4], grow: 1.6, life: [0.6, 1.2], drag: 3, alpha: 0.3 });
    this.light.flash(at, 160, 22, 0.35, '#ffffff');
  }
  /** Something of the undead that bursts: acid, or a whole one. */
  splat(at: Vec3, radius: number, color = '#a6d23c') {
    const up = { x: 0, y: 0.8, z: 0 };
    const k = Math.min(2, radius);
    this.particles.emit({ at, n: Math.round(16 * k), color, dir: up, speed: [1, 3.5 * k], spread: 1, size: [0.04, 0.13], life: [0.4, 0.9], gravity: 10 });
    this.particles.emit({ at, n: Math.round(8 * k), color, dir: up, speed: [0.3, 1.6 * k], spread: 1, size: [0.3, 0.6], grow: 1.2, life: [0.5, 1.1], drag: 3, alpha: 0.35 });
  }
  /** A blow on the ground: a ring of dust that runs away from it. */
  quake(at: Vec3, radius: number) {
    const n = Math.round(12 + radius * 6);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      this.particles.emit({ at: { x: at.x + Math.cos(a) * 0.5, y: at.y + 0.1, z: at.z + Math.sin(a) * 0.5 }, n: 1, color: '#a89a86', dir: { x: Math.cos(a), y: 0.12, z: Math.sin(a) }, speed: [radius * 1.6, radius * 2.2], spread: 0.08, size: [0.35, 0.7], grow: 1.6, life: [0.5, 0.8], drag: 1.6, alpha: 0.45 });
    }
    for (let i = 0; i < Math.min(14, radius * 2); i++) this.throwChip(at, v2.set(rnd(-3, 3), rnd(2, 5), rnd(-3, 3)), [rnd(0.03, 0.09), rnd(0.02, 0.06), rnd(0.03, 0.09)], '#5d564d', rnd(0.8, 1.6));
  }
  /** Somebody who wasn't there. */
  poof(at: Vec3) {
    this.particles.emit({ at, n: 26, color: '#c5dcec', speed: [0.4, 2.4], spread: 1, size: [0.2, 0.45], grow: 1.2, life: [0.4, 0.9], drag: 3, gravity: -0.6, alpha: 0.45 });
    this.particles.emit({ at, n: 16, color: '#9fd4ff', speed: [1, 4], spread: 1, size: [0.02, 0.05], life: [0.3, 0.7], drag: 1, glow: 1 });
  }
  sparks(at: Vec3, n = 10) {
    this.particles.emit({ at, n, color: '#ffd27a', speed: [2, 7], spread: 1, size: [0.015, 0.035], life: [0.15, 0.45], gravity: 9, drag: 1, glow: 1 });
  }
  /** What somebody on fire, poisoned or stunned gives off. Once in a while, not every frame. */
  ailing(at: Vec3, kind: 'burn' | 'poison' | 'slow') {
    const up = { x: 0, y: 1, z: 0 };
    const p = { x: at.x + rnd(-0.22, 0.22), y: at.y + rnd(-0.6, 0.5), z: at.z + rnd(-0.22, 0.22) };
    if (kind === 'burn') this.particles.emit({ at: p, n: 2, color: '#ff8a2e', dir: up, speed: [0.6, 1.6], spread: 0.3, size: [0.14, 0.28], grow: -0.8, life: [0.25, 0.5], glow: 1, alpha: 0.7 });
    else if (kind === 'poison') this.particles.emit({ at: p, n: 1, color: '#86d13f', dir: up, speed: [0.3, 0.8], spread: 0.4, size: [0.07, 0.15], grow: 0.6, life: [0.5, 0.9], alpha: 0.6 });
    else this.particles.emit({ at: { ...p, y: at.y + 0.65 }, n: 1, color: '#ffe36b', dir: up, speed: [0.2, 0.7], spread: 1, size: [0.03, 0.06], life: [0.3, 0.6], glow: 1 });
  }
  /** A laser, to be drawn again each frame until `endLasers`. */
  laser(from: Vec3, to: Vec3) {
    if (this.beam >= this.beams.count) return;
    v2.set(to.x - from.x, to.y - from.y, to.z - from.z);
    const l = v2.length();
    if (l < 0.05) return;
    q.setFromUnitVectors(Z, v2.divideScalar(l));
    this.beams.setMatrixAt(this.beam++, m.compose(v.set(from.x, from.y, from.z), q, s.set(0.005, 0.005, l)));
    this.particles.emit({ at: to, n: 1, color: '#ff3a2a', speed: [0, 0], spread: 1, size: [0.05, 0.07], life: [0.02, 0.03], glow: 1 });
  }
  endLasers() {
    for (let i = this.beam; i < this.beams.count; i++) this.beams.setMatrixAt(i, HIDE);
    this.beams.instanceMatrix.needsUpdate = true;
    this.beam = 0;
  }

  /** `color`: that of whoever it belongs to. */
  gadgets(list: readonly Gadget[], dt: number, color: (owner: string) => string) {
    const alive = new Set<number>();
    for (const g of list) {
      // The others are in hordeView.ts.
      if (g.kind !== 'drone') continue;
      alive.add(g.id);
      let d = this.drones.get(g.id);
      if (!d) {
        const model = buildWeapon('drone');
        const lamp = new Mesh(new SphereGeometry(0.035, 10, 8), new MeshBasicMaterial({ fog: false }));
        lamp.position.set(0, 0.085, 0.04);
        model.group.add(lamp);
        this.drones.set(g.id, (d = { model, lamp }));
        this.root.add(model.group);
      }
      d.lamp.material.color.set(color(g.owner));
      d.model.group.position.set(g.x, g.y + Math.sin(this.time * 3 + g.id) * 0.04, g.z);
      const o = d.model.group.rotation;
      o.y += Math.atan2(Math.sin(g.yaw - o.y), Math.cos(g.yaw - o.y)) * (1 - Math.exp(-dt * 10));
      d.model.mag.rotation.y = 0;
      d.model.mag.position.y = Math.sin(this.time * 90) * 0.004;
    }
    for (const [id, d] of this.drones) {
      if (alive.has(id)) continue;
      d.model.group.removeFromParent();
      d.lamp.geometry.dispose();
      d.lamp.material.dispose();
      this.drones.delete(id);
    }
  }

  /** Knocks a loose object. */
  prop(id: string, at: Vec3, dir: Vec3, force: number) {
    const b = this.bodies.get(id);
    if (!b || v.set(at.x, at.y, at.z).distanceTo(b.object.position) > 1.2) return;
    // Small things fly, big ones just topple.
    const k = (force * 1.9) / (0.55 + b.half * 2.2);
    b.asleep = false;
    b.wake();
    b.vel.add(v2.set(dir.x * k + rnd(-0.3, 0.3), Math.max(0.9, dir.y * k + k * 0.55), dir.z * k + rnd(-0.3, 0.3)));
    b.vel.clampLength(0, 9);
    b.spin.set(dir.z * rnd(4, 9) + rnd(-2, 2), rnd(-5, 5), -dir.x * rnd(4, 9) + rnd(-2, 2));
  }

  // ---------- every frame ----------
  update(dt: number, projectiles: readonly Projectile[]) {
    this.time += dt;
    this.particles.update(dt);

    this.flying = this.flying.filter((f) => f.t * 260 - 7 < f.len);
    for (let i = 0; i < this.tracers.count; i++) {
      const f = this.flying[i];
      if (!f) {
        this.tracers.setMatrixAt(i, HIDE);
        continue;
      }
      f.t += dt;
      const head = Math.min(f.len, f.t * 260 + 2);
      const tail = Math.max(0.4, Math.min(head, f.t * 260 - 5));
      q.setFromUnitVectors(Z, f.dir);
      this.tracers.setMatrixAt(i, m.compose(v.copy(f.from).addScaledVector(f.dir, head), q, s.set(0.014, 0.014, Math.max(0.01, head - tail))));
    }
    this.tracers.instanceMatrix.needsUpdate = true;

    this.chip.forEach((c, i) => {
      if (c.life <= 0) return;
      c.life -= dt;
      c.v.y -= 12 * dt;
      c.p.addScaledVector(c.v, dt);
      const g = this.world.groundHeight(c.p.x, c.p.z, c.p.y + 0.25, 0) + 0.012;
      if (c.p.y < g) {
        c.p.y = g;
        c.v.multiplyScalar(0.35);
        c.v.y = Math.abs(c.v.y);
        c.w.multiplyScalar(0.4);
      }
      q.set(c.w.x * dt * 0.5, c.w.y * dt * 0.5, c.w.z * dt * 0.5, 1);
      c.q.premultiply(q).normalize();
      this.chips.setMatrixAt(i, c.life > 0 ? m.compose(c.p, c.q, s.copy(c.size).multiplyScalar(Math.min(1, c.life * 4))) : HIDE);
    });
    this.chips.instanceMatrix.needsUpdate = true;

    let moved = false;
    this.bit.forEach((b, i) => {
      if (b.life <= 0) return;
      b.life -= dt;
      const sinking = b.life < DEBRIS.sink;
      if (b.still && !sinking) return;
      moved = true;
      if (sinking) b.p.y -= (Math.max(b.size.y, 0.03) / DEBRIS.sink) * dt * 1.4;
      else {
        b.v.y -= 12 * dt;
        b.p.addScaledVector(b.v, dt);
        q.set(b.w.x * dt * 0.5, b.w.y * dt * 0.5, b.w.z * dt * 0.5, 1);
        b.q.premultiply(q).normalize();
        const g = this.world.groundHeight(b.p.x, b.p.z, b.p.y + 0.25, 0) + b.size.y / 2;
        if (b.p.y < g) {
          b.p.y = g;
          b.v.multiplyScalar(0.35);
          b.v.y = Math.abs(b.v.y);
          b.w.multiplyScalar(0.4);
          // At rest, flat on the floor.
          if (b.v.lengthSq() < 0.03) {
            b.still = true;
            b.q.setFromAxisAngle(v.set(0, 1, 0), b.w.x * 50);
          }
        }
      }
      this.bits.setMatrixAt(i, b.life > 0 ? m.compose(b.p, b.q, b.size) : HIDE);
    });
    if (moved) this.bits.instanceMatrix.needsUpdate = true;

    for (const o of this.scorches) {
      if (o.left <= 0) continue;
      o.left -= dt;
      o.mesh.visible = o.left > 0;
      o.mesh.material.opacity = Math.min(1, Math.max(0, o.left) / SCORCH.fade);
    }

    for (const b of this.balls) {
      if (!b.mesh.visible) continue;
      b.t += dt / 0.2;
      if (b.t >= 1) b.mesh.visible = false;
      b.mesh.scale.setScalar(b.r * (0.35 + 0.65 * Math.sqrt(Math.min(1, b.t))));
      b.mesh.material.opacity = 0.75 * (1 - Math.min(1, b.t)) ** 1.5;
    }

    for (const b of this.bodies.values()) if (!b.asleep) this.tumble(b, dt);

    // Rockets, missiles and grenades.
    this.smokeTimer -= dt;
    const smoke = this.smokeTimer <= 0;
    if (smoke) this.smokeTimer = 0.016;
    const alive = new Set<number>();
    for (const r of projectiles) {
      alive.add(r.id);
      let o = this.shells.get(r.id);
      if (!o) {
        o = buildWeapon(projectileModel(r.weapon)).group;
        this.shells.set(r.id, o);
        this.root.add(o);
      }
      o.position.set(r.x, r.y, r.z);
      v.set(r.vx, r.vy, r.vz);
      if (r.weapon === 'storm') {
        if (smoke) {
          this.particles.emit({ at: r, n: 2, color: '#ff9a3d', speed: [0.2, 1], spread: 1, size: [0.35, 0.6], life: [0.12, 0.28], glow: 1, alpha: 0.8 });
          this.particles.emit({ at: r, n: 1, color: '#5a524c', speed: [0.1, 0.5], spread: 1, size: [0.3, 0.5], grow: 1.5, life: [0.5, 0.9], alpha: 0.35 });
        }
      } else if (r.weapon === 'spit' || r.weapon === 'rock' || r.weapon === 'flask') {
        o.rotation.x += dt * 5;
        o.rotation.z += dt * 3;
        if (smoke && r.weapon !== 'rock') this.particles.emit({ at: r, n: 1, color: '#a6d23c', speed: [0.1, 0.5], spread: 1, size: [0.04, 0.09], life: [0.2, 0.5], gravity: 6 });
      } else if (v.lengthSq() < 0.01) {
        // Stuck somewhere, about to go off.
        if (smoke && Math.floor(this.time * 6) % 2) this.particles.emit({ at: r, n: 1, color: '#ff3a2a', speed: [0, 0], spread: 1, size: [0.12, 0.16], life: [0.02, 0.04], glow: 1 });
      } else if (r.weapon === 'bumeran') {
        // Leaning, or from behind there'd be nothing but an edge. The tips leave a ring in the air.
        o.rotation.set(0.6, o.rotation.y + dt * 26, 0);
        if (smoke) for (const s of [-1, 1]) {
          v.set(s * 0.15, 0, 0.1).applyEuler(o.rotation);
          this.particles.emit({ at: { x: r.x + v.x, y: r.y + v.y, z: r.z + v.z }, n: 1, color: '#fff3d6', speed: [0, 0.1], spread: 1, size: [0.02, 0.035], life: [0.15, 0.3], alpha: 0.6 });
        }
      } else if (r.weapon === 'sumidero') {
        o.rotation.y += dt * 9;
        if (smoke) this.particles.emit({ at: r, n: 2, color: '#a35cff', speed: [0.2, 1.2], spread: 1, size: [0.06, 0.14], life: [0.2, 0.45], glow: 1 });
      } else if (r.spec.bounce || r.spec.sticks || PLAIN.has(r.weapon)) {
        o.rotation.x += v.length() * dt * 2;
        o.rotation.z += v.length() * dt;
      } else {
        o.lookAt(v2.copy(o.position).sub(v));
        if (smoke && !PLAIN.has(r.weapon)) {
          v.normalize();
          const at = { x: r.x - v.x * 0.35, y: r.y - v.y * 0.35, z: r.z - v.z * 0.35 };
          this.particles.emit({ at, n: 1, color: '#ffb45a', dir: v.clone().negate(), speed: [1, 3], spread: 0.2, size: [0.12, 0.2], life: [0.04, 0.09], glow: 1 });
          this.particles.emit({ at, n: 2, color: '#cbc7c0', speed: [0.1, 0.4], spread: 1, size: [0.09, 0.17], grow: 3, life: [0.5, 1.1], alpha: 0.3 });
        }
      }
    }
    for (const [id, o] of this.shells) {
      if (alive.has(id)) continue;
      o.removeFromParent();
      this.shells.delete(id);
    }
  }

  private tumble(b: Body, dt: number) {
    const p = b.object.position;
    b.vel.y -= 13 * dt;
    p.addScaledVector(b.vel, dt);
    const r = Math.min(0.12, b.half);
    const free = this.world.resolve(p.x, p.z, p.y - r * 0.5, p.y + r * 0.5, r);
    if (free.hit) {
      const [nx, nz] = [free.x - p.x, free.z - p.z];
      const l = Math.hypot(nx, nz);
      if (l > 1e-4) {
        const into = Math.min(0, (b.vel.x * nx + b.vel.z * nz) / l);
        b.vel.x -= (1.4 * into * nx) / l;
        b.vel.z -= (1.4 * into * nz) / l;
      }
      p.x = free.x;
      p.z = free.z;
    }
    q.set(b.spin.x * dt * 0.5, b.spin.y * dt * 0.5, b.spin.z * dt * 0.5, 1);
    b.object.quaternion.premultiply(q).normalize();
    // Half of its height as it lies now: between lying flat and standing.
    const rest = Math.min(b.half, 0.45);
    const g = this.world.groundHeight(p.x, p.z, p.y + 0.05, 0.02) + rest * 0.7;
    if (p.y > g || b.vel.y > 0) return;
    p.y = g;
    b.vel.y = b.vel.y < -1.5 ? -b.vel.y * 0.32 : 0;
    b.vel.x *= 0.72;
    b.vel.z *= 0.72;
    b.spin.multiplyScalar(0.62);
    if (b.vel.length() < 0.25 && b.spin.length() < 0.8) b.asleep = true;
  }

  dispose() {
    this.root.removeFromParent();
    this.root.traverse((o) => {
      if (o.userData.keepResources) return;
      const x = o as Mesh;
      x.geometry?.dispose();
      for (const k of [x.material].flat()) k?.dispose();
    });
  }
}
