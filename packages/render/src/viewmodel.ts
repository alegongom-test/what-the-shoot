import { DirectionalLight, Euler, Group, HemisphereLight, Matrix4, PerspectiveCamera, Quaternion, Scene, Vector3, type WebGLRenderer } from 'three';
import { RIG } from './body';
import { buildRig, FIST, holdWeapon, type Rig } from './rig';
import type { CharacterSkin } from './skin';
import { buildKnife, buildWeapon, type WeaponModel } from './weapons';

export interface ViewState {
  yaw: number;
  pitch: number;
  /** Horizontal speed, m/s. */
  speed: number;
  grounded: boolean;
  sprinting: boolean;
  ads: number;
  scoped: boolean;
  /** 0…1 while reloading or throwing; null otherwise. */
  reload: number | null;
  throwing: number | null;
  /** Free distance ahead of the eyes, metres. */
  room?: number;
}

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (t: number) => t * t * (3 - 2 * t);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** Where the grip rests on screen (camera space), by stance. */
const HIP = { shoulder: [0.125, -0.165, -0.37], bazooka: [0.19, -0.215, -0.32], pistol: [0.1, -0.135, -0.46] } as const;
const FOV = 52;

const e = new Euler();
const q = new Quaternion();
const m = new Matrix4();
const pos = new Vector3();
const leftAt = new Vector3();
const ONE = new Vector3(1, 1, 1);
const HALF_TURN = new Matrix4().makeRotationY(Math.PI);

/**
 * The player's own arms and weapon. Drawn on top of the world with its own camera, so the gun
 * neither pokes through walls nor stretches with a wide field of view.
 */
export class ViewModel {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(FOV, 1, 0.02, 10);
  weapon: WeaponModel | null = null;
  private holder = new Group();
  private arms: Rig;
  private body = new Group();
  private hemi = new HemisphereLight('#ffffff', '#8a8578', 1.2);
  private sun = new DirectionalLight('#ffffff', 2);
  /** What's in the hands, and what will be: the weapon and its attachments, joined. */
  private id = '';
  private next = '';
  private swap = 0;
  private lag = { x: 0, y: 0, yaw: 0, pitch: 0 };
  private phase = 0;
  private time = 0;
  private kick = { v: 0, x: 0, roll: 0 };
  private drop = 0;
  private knife = buildKnife();
  /** 0…1 during a stab; 0: none. */
  private stabbing = 0;
  private sprint = 0;
  private wasGrounded = true;
  private shade = 1;
  /** 0…1: drawn back because there's a wall right ahead. */
  private tuck = 0;

  constructor(private skin: CharacterSkin) {
    this.arms = this.build(skin);
    this.scene.add(this.holder, this.hemi, this.sun, this.sun.target);
    this.holder.add(this.body);
  }

  private build(skin: CharacterSkin) {
    const rig = buildRig(skin, ['armL', 'armR', 'forearmL', 'forearmR', 'handL', 'handR']);
    // Chest space seen from the eyes, with the shoulders a little closer than the real ones.
    rig.bones.hips.position.set(0, 0, 0);
    rig.bones.chest.position.set(0, 0, 0);
    this.body.add(rig.root);
    this.body.rotation.y = Math.PI;
    this.body.position.set(0, -(RIG.head + 0.158) - 0.05, -0.12);
    rig.meshes.forEach((x) => (x.frustumCulled = false));
    this.knife.position.copy(FIST);
    this.knife.visible = false;
    rig.bones.handL.add(this.knife);
    return rig;
  }

  setSkin(skin: CharacterSkin) {
    this.skin = skin;
    this.arms.dispose();
    this.arms = this.build(skin);
    const id = this.id;
    this.id = '';
    this.mount(id);
  }

  setLight(dir: Vector3, color: string, power: number, ambient: number, env: Scene['environment']) {
    this.sun.position.copy(dir);
    this.sun.color.set(color);
    this.sun.intensity = power;
    this.hemi.intensity = ambient;
    this.base = { power, ambient };
    this.scene.environment = env;
    this.scene.environmentIntensity = 0.5;
  }
  private base = { power: 2, ambient: 1.2 };
  /** 1 under the sun, 0 indoors. */
  setExposure(sunlit: number, dt: number) {
    this.shade += (sunlit - this.shade) * (1 - Math.exp(-dt * 6));
    this.sun.intensity = this.base.power * mix(0.18, 1, this.shade);
  }

  private mount(id: string) {
    if (id === this.id) return;
    this.id = this.next = id;
    this.weapon?.group.removeFromParent();
    const [weapon, ...mods] = id.split('+');
    this.weapon = weapon ? buildWeapon(weapon, this.skin.weapon, mods) : null;
    if (this.weapon) this.holder.add(this.weapon.group);
  }

  /** Lowers the current weapon and raises another. */
  setWeapon(weapon: string, now = false, mods: readonly string[] = []) {
    const id = [weapon, ...mods].join('+');
    if (now || !this.id) this.mount(id);
    else if (id !== this.next) {
      this.next = id;
      this.swap = Math.max(this.swap, 0.001);
    }
  }

  fire(strength: number) {
    this.kick.v = Math.min(1.6, this.kick.v + strength);
    this.kick.x = (Math.random() - 0.5) * strength;
    this.kick.roll = (Math.random() - 0.5) * strength;
  }
  stab() {
    this.stabbing = 0.001;
  }
  land(speed: number) {
    this.drop = Math.min(0.05, speed * 0.007);
  }

  /** Muzzle (or laser) in world space, as seen through the world camera. */
  muzzle(world: PerspectiveCamera, out: Vector3, laser = false): Vector3 {
    if (!this.weapon) return out.setFromMatrixPosition(world.matrixWorld);
    this.weapon.group.updateWorldMatrix(true, false);
    const a = this.weapon.anchors;
    out.copy((laser && a.laser) || a.muzzle).applyMatrix4(this.weapon.group.matrixWorld);
    out.applyQuaternion(q.copy(this.camera.quaternion).invert());
    const k = Math.tan((world.fov * Math.PI) / 360) / Math.tan((FOV * Math.PI) / 360);
    out.x *= k;
    out.y *= k;
    return out.applyMatrix4(world.matrixWorld);
  }

  update(dt: number, s: ViewState) {
    const ease = (k: number) => 1 - Math.exp(-dt * k);
    this.time += dt;
    // The gun trails behind quick turns.
    const dy = Math.atan2(Math.sin(s.yaw - this.lag.yaw), Math.cos(s.yaw - this.lag.yaw));
    const dp = s.pitch - this.lag.pitch;
    this.lag.yaw = s.yaw;
    this.lag.pitch = s.pitch;
    this.lag.x = clamp(this.lag.x + dy * 0.35, -0.09, 0.09) * Math.exp(-dt * 11);
    this.lag.y = clamp(this.lag.y - dp * 0.35, -0.07, 0.07) * Math.exp(-dt * 11);
    this.sprint += ((s.sprinting ? 1 : 0) - this.sprint) * ease(10);
    this.kick.v *= Math.exp(-dt * 13);
    this.drop *= Math.exp(-dt * 8);
    if (!s.grounded && this.wasGrounded) this.drop = -0.012;
    this.wasGrounded = s.grounded;
    if (s.grounded) this.phase += dt * (3.2 + s.speed * 1.35) * Math.min(1, s.speed);
    if (this.swap > 0) {
      this.swap += dt / 0.42;
      if (this.swap > 0.45 && this.next !== this.id) this.mount(this.next);
      if (this.swap >= 1) this.swap = 0;
    }

    if (this.stabbing > 0 && (this.stabbing += dt / 0.45) >= 1) this.stabbing = 0;
    this.knife.visible = this.stabbing > 0;

    const w = this.weapon;
    this.holder.visible = !!w && !s.scoped;
    if (!w) return;
    const a = w.anchors;
    const k = smooth(clamp(s.ads));
    const hip = HIP[a.stance];
    pos.set(mix(hip[0], -a.sight.x, k), mix(hip[1], -a.sight.y, k), mix(hip[2], -a.sight.z - 0.05, k));
    let pitch = 0;
    let yaw = mix(0.035, 0, k);
    let roll = 0;

    const amount = Math.min(1, s.speed / 5) * mix(1, 0.12, k) * (s.grounded ? 1 : 0.2);
    pos.x += Math.sin(this.phase) * 0.011 * amount;
    pos.y += -Math.abs(Math.cos(this.phase)) * 0.012 * amount + Math.sin(this.time * 1.6) * 0.0018 * mix(1, 0.25, k) - this.drop;
    roll += Math.sin(this.phase) * 0.018 * amount;
    const sway = mix(1, 0.3, k);
    yaw += this.lag.x * sway;
    pitch += this.lag.y * sway;
    pos.x += this.lag.x * 0.12 * sway;

    const down = smooth(clamp(this.sprint)) * (a.stance === 'bazooka' ? 0.45 : 1) * (1 - k);
    pos.x += down * -0.02;
    pos.y += down * -0.05;
    yaw += down * 0.6;
    pitch += down * -0.32;
    roll += down * 0.2;
    pos.x += Math.sin(this.phase) * 0.02 * down;

    // Close to a wall the weapon is drawn back and points up.
    const need = 0.42 - a.muzzle.z;
    this.tuck += (clamp((need - (s.room ?? 9)) / 0.45) - this.tuck) * ease(13);
    const near = smooth(this.tuck) * mix(1, 0.35, k);
    pos.z += near * 0.1;
    pos.y -= near * 0.07;
    pitch += near * 0.75;
    yaw += near * 0.22;

    pos.z += this.kick.v * mix(0.05, 0.028, k);
    pitch += this.kick.v * mix(0.055, 0.012, k);
    yaw += this.kick.x * this.kick.v * 0.02;
    roll += this.kick.roll * this.kick.v * 0.05;

    if (this.swap > 0) {
      const d = this.swap < 0.45 ? smooth(this.swap / 0.45) : 1 - smooth((this.swap - 0.45) / 0.55);
      pos.y -= d * 0.3;
      pitch -= d * 0.7;
    }

    let hand: Vector3 | undefined;
    w.mag.position.set(0, 0, 0);
    w.mag.rotation.set(0, 0, 0);
    w.mag.visible = true;
    if (s.reload !== null) {
      const r = clamp(s.reload);
      const dip = smooth(clamp(Math.min(r, 1 - r) * 5));
      roll += dip * -0.42;
      pitch += dip * 0.2;
      pos.y -= dip * 0.02;
      const away = smooth(clamp(r < 0.5 ? (r - 0.12) / 0.25 : (0.85 - r) / 0.28));
      hand = leftAt.copy(a.left).lerp(e2.set(-0.01, -0.09 - away * 0.28, -0.08 + away * 0.1), clamp(Math.min(r, 1 - r) * 10));
      w.mag.position.set(0, -0.3 * away, away * 0.05);
      w.mag.visible = away < 0.97;
    } else if (this.stabbing > 0) {
      // The gun out of the way, and a slash from left to right.
      const d = Math.sin(Math.min(1, this.stabbing * 1.25) * Math.PI);
      const cut = smooth(clamp((this.stabbing - 0.08) / 0.42));
      pos.x += d * 0.05;
      pos.y -= d * 0.1;
      hand = leftAt.set(mix(-0.34, 0.06, cut), mix(0.2, 0.12, cut) + d * 0.05, mix(-0.2, -0.34, d));
    } else if (s.throwing !== null) {
      const r = clamp(s.throwing);
      const d = Math.sin(r * Math.PI);
      pos.y -= d * 0.13;
      roll += d * 0.3;
      hand = leftAt.set(-0.24, mix(0.0, 0.28, d), mix(-0.3, -0.45, r) + d * 0.2);
    }

    q.setFromEuler(e.set(pitch, yaw, roll, 'YXZ'));
    m.compose(pos, q, ONE);
    m.decompose(w.group.position, w.group.quaternion, w.group.scale);
    // Camera space → chest space, for the arms.
    chest.copy(HALF_TURN).setPosition(this.body.position).invert().multiply(m);
    holdWeapon(this.arms.bones, chest, a, hand);
  }

  render(renderer: WebGLRenderer, world: PerspectiveCamera) {
    if (!this.holder.visible) return;
    this.camera.aspect = world.aspect;
    this.camera.updateProjectionMatrix();
    // World-aligned, at the origin: the sun hits the gun from the right side.
    this.camera.quaternion.copy(world.quaternion);
    this.holder.quaternion.copy(world.quaternion);
    renderer.clearDepth();
    renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.arms.dispose();
    this.weapon?.group.removeFromParent();
  }
}
const e2 = new Vector3();
const chest = new Matrix4();
