import { type BufferGeometry, CapsuleGeometry, Euler, Group, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, Quaternion, SkinnedMesh, Vector3, type Material } from 'three';
import { RIG } from './body';
import { REACH } from './clearance';
import { buildRig, FIST, holdWeapon, reach, type Rig, type Shell } from './rig';
import { thin } from './merge';
import { PIECES, type CharacterSkin } from './skin';
import { buildKnife, buildWeapon, type WeaponModel } from './weapons';

/** What the animation needs to know about a player each frame. */
export interface Pose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  vx: number;
  vz: number;
  /** 0 standing … 1 crouched. */
  crouch: number;
  grounded: boolean;
  sprinting: boolean;
  /** 0 … 1 aiming. */
  ads: number;
  /** Progress of the reload and of the grenade throw, 0…1; null: not doing it. */
  reload: number | null;
  throwing: number | null;
  /** Free distance ahead and behind, metres: against a wall the weapon is held up. */
  room?: { ahead: number; behind: number };
}

const smooth = (t: number) => t * t * (3 - 2 * t);
/** How far the left shoulder comes forward, radians. */
const BLADE = { shoulder: 0.42, bazooka: 0.3, pistol: 0.08 };
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

const HALF_TURN = new Quaternion().setFromEuler(new Euler(0, Math.PI, 0));
const e = new Euler();
const q = new Quaternion();
const q2 = new Quaternion();
const t = new Vector3();
const pivot = new Vector3(0, RIG.shoulder.y, 0);
const m = new Matrix4();
const ONE = new Vector3(1, 1, 1);
const leftAt = new Vector3();

/** Glow around whoever has just come back and can't be hurt. */
const SHIELD = { geo: new CapsuleGeometry(0.46, 1.05, 6, 20), material: new MeshBasicMaterial({ color: '#8fd4ff', transparent: true, opacity: 0.28, depthWrite: false }) };

/** Surfaces of the bodies that come in numbers, by their look: the full one and the light one. They stay for the next match. */
const SHELLS = new Map<string, { near: Shell; light: BufferGeometry[] }>();

/** Seen through the walls, and with nothing to tell one from another. */
const GHOST = new MeshBasicMaterial({ color: '#ff4a3a', transparent: true, opacity: 0.55, depthTest: false, depthWrite: false, fog: false });
const SAME = new MeshStandardMaterial({ color: '#8b8f94', roughness: 0.75 });
/** Not quite there: whoever is still choosing what to turn into. */
export const CLOAK = new MeshStandardMaterial({ color: '#cfe0e6', transparent: true, opacity: 0.07, roughness: 0.15, depthWrite: false });
/** Turned into ice, and on the way to it. */
export const ICE = new MeshStandardMaterial({ color: '#a8e2ff', emissive: '#2f7fb0', emissiveIntensity: 0.35, roughness: 0.12, metalness: 0.1, transparent: true, opacity: 0.88 });
export const COLD = new MeshStandardMaterial({ color: '#8fb8cc', roughness: 0.5 });
const FAINT = new MeshStandardMaterial({ color: '#a9e4ff', emissive: '#3f8fb8', emissiveIntensity: 0.5, transparent: true, opacity: 0.38, roughness: 0.4, depthWrite: false });

/** Grip position in chest space for each way of holding: ready, aiming. */
const GRIP = {
  shoulder: [[-0.115, 0.22, 0.27], [-0.06, 0.4, 0.25]],
  bazooka: [[-0.19, 0.34, 0.2], [-0.17, 0.37, 0.2]],
  pistol: [[-0.05, 0.27, 0.42], [-0.035, 0.45, 0.45]],
} as const;

/**
 * A third-person character: body pieces, weapon and procedural animation (no clips). Feet follow
 * a gait in the direction of movement whatever way the body faces, hands stay on the weapon.
 */
export class Character {
  readonly object = new Group();
  readonly rig: Rig;
  weapon: WeaponModel | null = null;
  private weaponId = '';
  private phase = Math.random() * 6;
  private time = Math.random() * 10;
  private speed = 0;
  private dir = new Vector3(0, 0, 1);
  private air = 0;
  private sprint = 0;
  private kick = 0;
  private flinch = 0;
  private deadFor = -1;
  private fall = { side: 1, turn: 0, x: 0, z: 0 };
  private room = { ahead: REACH, behind: REACH };
  private shield: Mesh | null = null;
  private ghost: SkinnedMesh[] = [];
  private own: Material[] | null = null;
  private knife: Group | null = null;
  private far = false;
  private near: BufferGeometry[] | null = null;
  private light: BufferGeometry[] | null = null;
  private farGun: Mesh | null = null;
  /** 0…1 during a stab; 0: none. */
  private stabbing = 0;

  constructor(
    readonly skin: CharacterSkin,
    private opts: { separate?: boolean; shared?: string } = {},
  ) {
    const same = opts.shared ? SHELLS.get(opts.shared) : undefined;
    this.rig = buildRig(skin, PIECES, opts.separate, same?.near);
    if (opts.shared) {
      const near = this.rig.meshes.map((m) => ({ material: m.material as Material, geometry: m.geometry }));
      const shell = same ?? { near, light: near.map((s) => thin(s.geometry, 0.034)) };
      SHELLS.set(opts.shared, shell);
      this.light = shell.light;
    }
    this.object.add(this.rig.root);
    this.object.rotation.order = 'YXZ';
  }

  setWeapon(id: string, mods: readonly string[] = []) {
    const key = `${id}+${mods.join('+')}`;
    if (key === this.weaponId) return;
    this.weaponId = key;
    this.weapon?.group.removeFromParent();
    this.weapon = this.farGun = null;
    if (!id) return;
    this.weapon = buildWeapon(id, this.skin.weapon, mods);
    this.weapon.group.visible = !this.cloaked;
    this.rig.bones.chest.add(this.weapon.group);
  }

  /** Seen from afar: a tenth of the triangles, and the weapon in one piece. */
  setFar(on: boolean) {
    if (on !== this.far) {
      this.far = on;
      this.near ??= this.rig.meshes.map((m) => m.geometry);
      if (on) this.light ??= this.near.map((g) => thin(g, 0.034));
      this.rig.meshes.forEach((m, i) => (m.geometry = (on ? this.light! : this.near!)[i]!));
    }
    this.showWeapon();
  }
  /** Out of sight altogether, whatever the rest says. */
  setHidden(on: boolean) {
    this.rig.root.visible = !on || this.ghost.some((g) => g.visible);
  }
  private showWeapon() {
    const w = this.weapon;
    if (!w) return;
    if (this.far && !this.farGun) w.group.add((this.farGun = w.far()));
    for (const o of w.group.children) if (o !== w.mag) o.visible = (o === this.farGun) === this.far;
    if (this.far) w.mag.visible = false;
  }

  /** Recoil of a shot. */
  fire(strength = 1) {
    this.kick = Math.min(1.4, this.kick + strength);
  }
  hurt() {
    this.flinch = 1;
  }
  stab() {
    this.stabbing = 0.001;
    if (this.knife) return;
    this.knife = buildKnife();
    this.knife.position.copy(FIST);
    this.rig.bones.handL.add(this.knife);
  }
  setShield(on: boolean) {
    if (!this.shield) {
      if (!on) return;
      this.shield = new Mesh(SHIELD.geo, SHIELD.material);
      this.object.add(this.shield);
    }
    this.shield.visible = on;
  }
  /** A silhouette that shows through the walls. */
  setGhost(on: boolean) {
    if (on && !this.ghost.length)
      this.ghost = this.rig.meshes.map((m) => {
        const g = new SkinnedMesh(m.geometry, GHOST);
        g.bind(m.skeleton, m.bindMatrix);
        g.frustumCulled = false;
        g.renderOrder = 20;
        m.parent!.add(g);
        return g;
      });
    for (const g of this.ghost) g.visible = on;
  }
  /** Everybody in the same grey, or each one in their own colours. */
  setSame(on: boolean) {
    this.wear(on ? SAME : null);
  }
  /** Camouflaged: next to nothing for a rival, see-through for a mate. Otherwise as `setSame`. */
  setCloak(who: 'foe' | 'mate' | null, same: boolean) {
    this.wear(who === 'foe' ? CLOAK : who === 'mate' ? FAINT : this.daze.frozen ? ICE : same ? SAME : this.daze.cold ? COLD : null);
    if (this.weapon && who !== this.cloaked) this.weapon.group.visible = !who;
    this.cloaked = who;
  }
  private cloaked: 'foe' | 'mate' | null = null;
  private daze = { frozen: false, cold: false, dance: false, float: false };
  private hung = 0;
  private scale = 1;
  /** What the crazy weapons do to people. (It shows with the next `setCloak`.) `size`: next to their usual one. */
  setDaze(s: { frozen: boolean; cold: boolean; dance: boolean; float: boolean }, size: number, dt: number) {
    this.daze = s;
    if (Math.abs(size - this.scale) < 1e-3) return;
    this.scale += (size - this.scale) * (1 - Math.exp(-dt * 9));
    this.object.scale.setScalar(this.scale);
  }
  /** See-through, and without a weapon. */
  setFaint(on: boolean) {
    this.wear(on ? FAINT : null);
    if (this.weapon) this.weapon.group.visible = !on;
  }
  private look: Material | null = null;
  protected wear(m: Material | null) {
    if (m === this.look) return;
    this.own ??= this.rig.meshes.map((x) => x.material as Material);
    this.rig.meshes.forEach((x, i) => (x.material = m ?? this.own![i]!));
    this.look = m;
  }
  /**
   * Falls away from the shot. `dir`: where it was going; `room`: free distance in a direction, to
   * fall towards the closest one with enough of it.
   */
  die(dir: { x: number; z: number }, yaw: number, room: (dx: number, dz: number) => number = () => 9) {
    const LENGTH = 2;
    const f = -Math.sin(yaw) * dir.x - Math.cos(yaw) * dir.z;
    // Forwards or backwards, half turned towards the shot; straight up or down: backwards.
    const want = Math.hypot(dir.x, dir.z) > 0.2 ? Math.atan2(-dir.x, -dir.z) : yaw + Math.PI;
    const base = f >= 0 && Math.hypot(dir.x, dir.z) > 0.2 ? yaw : yaw + Math.PI;
    const first = base + wrap(want - base) * 0.4;
    let best = first;
    let most = -1;
    for (const a of [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2, 1.6, -1.6, 2.1, -2.1, 2.6, -2.6, Math.PI]) {
      const n = room(-Math.sin(first + a), -Math.cos(first + a));
      if (n > most + 0.05) [best, most] = [first + a, n];
      if (most >= LENGTH) break;
    }
    const side = Math.cos(best - yaw) >= 0 ? 1 : -1;
    // Nowhere long enough: move back a bit.
    const [dx, dz] = [-Math.sin(best), -Math.cos(best)];
    const back = most >= LENGTH ? 0 : Math.min(LENGTH - most, Math.max(0, room(-dx, -dz) - 0.2));
    // Open arms need some room at the sides too.
    const [r, l] = [room(-dz, dx), room(dz, -dx)];
    const aside = Math.max(0, 0.62 - r) - Math.max(0, 0.62 - l);
    this.deadFor = 0;
    this.fall = { side, turn: wrap(best - (side > 0 ? yaw : yaw + Math.PI)), x: -dx * back + dz * aside, z: -dz * back - dx * aside };
  }
  revive() {
    this.deadFor = -1;
    this.object.visible = true;
  }
  get dead() {
    return this.deadFor >= 0;
  }

  /** World position of the muzzle, or of the laser. */
  muzzle(out: Vector3, laser = false): Vector3 {
    if (!this.weapon) return out.copy(this.object.position).setY(this.object.position.y + 1.3);
    this.weapon.group.updateWorldMatrix(true, false);
    const a = this.weapon.anchors;
    return out.copy((laser && a.laser) || a.muzzle).applyMatrix4(this.weapon.group.matrixWorld);
  }

  update(dt: number, p: Pose): void {
    // Not a finger, until it breaks.
    if (this.daze.frozen && !this.dead) {
      this.object.position.set(p.x, p.y, p.z);
      return;
    }
    this.time += dt;
    const { bones } = this.rig;
    const ease = (k: number) => 1 - Math.exp(-dt * k);
    // Velocity in body space: +z forward, +x left.
    const [sin, cos] = [Math.sin(p.yaw), Math.cos(p.yaw)];
    const fwd = -sin * p.vx - cos * p.vz;
    const left = -cos * p.vx + sin * p.vz;
    const v = Math.hypot(fwd, left);
    this.speed += ((this.dead ? 0 : v) - this.speed) * ease(12);
    if (v > 0.4) {
      t.set(left / v, 0, fwd / v);
      this.dir.lerp(t, ease(14));
      if (this.dir.lengthSq() < 0.05) this.dir.copy(t);
      this.dir.normalize();
    }
    this.air += ((p.grounded ? 0 : 1) - this.air) * ease(14);
    this.sprint += ((p.sprinting ? 1 : 0) - this.sprint) * ease(9);
    this.kick *= Math.exp(-dt * 14);
    this.flinch *= Math.exp(-dt * 9);
    for (const k of ['ahead', 'behind'] as const) this.room[k] += (Math.min(REACH, p.room?.[k] ?? REACH) - this.room[k]) * ease(16);

    this.object.position.set(p.x, p.y, p.z);
    this.object.rotation.set(0, p.yaw + Math.PI, 0);
    this.hung += ((this.daze.float && !this.dead ? 1 : 0) - this.hung) * ease(8);
    if (this.hung > 0.02) this.object.rotation.set(Math.sin(this.time * 2.1) * 0.5 * this.hung, p.yaw + Math.PI, Math.sin(this.time * 1.6 + 1) * 0.6 * this.hung);
    const beat = this.daze.dance && !this.dead ? this.time * 7.5 : null;
    if (beat !== null) {
      this.object.rotation.y += Math.sin(beat / 2) * 0.8;
      this.object.position.y += Math.abs(Math.sin(beat)) * 0.07;
    }

    const c = smooth(clamp(p.crouch));
    const run = clamp(this.speed / 5);
    const moving = clamp(this.speed / 0.8);
    const half = Math.min(0.4, 0.09 + this.speed * 0.068) * mix(1, 0.75, c);
    this.phase += (this.speed * dt) / (half * 4 * mix(1, 1.3, run)) * Math.PI * 2;
    const breath = Math.sin(this.time * 1.7) * 0.004;

    // Hips.
    const bob = Math.cos(this.phase * 2) * 0.022 * run;
    bones.hips.position.set(Math.sin(this.phase) * 0.012 * run, RIG.hips - 0.022 - c * 0.48 - run * 0.03 * (1 - c) + bob, -0.18 * c);
    bones.hips.rotation.set(0.05 * run, -0.12 * this.dir.x * run + Math.sin(this.phase) * 0.07 * run, 0);
    bones.hips.updateMatrix();

    const blade = this.weapon ? BLADE[this.weapon.anchors.stance] * (1 - this.sprint * 0.7) : 0;
    // Torso: leans with the run, the crouch and where it's looking.
    const lean = 0.03 + 0.1 * run * this.dir.z + 0.14 * this.sprint + c * 0.44 - p.pitch * 0.45 + this.flinch * 0.14;
    bones.chest.position.y = RIG.chest + breath;
    bones.chest.rotation.set(lean, -Math.sin(this.phase) * 0.09 * run * (0.4 + this.sprint) - blade, 0);
    bones.head.rotation.set(-p.pitch * 0.75 - lean * 0.9 + p.ads * 0.05, blade * 0.95, p.ads * -0.09);
    if (beat !== null) {
      bones.chest.rotation.z = Math.sin(beat) * 0.3;
      bones.head.rotation.x += Math.abs(Math.sin(beat)) * 0.35 - 0.1;
    }

    // Legs.
    for (const s of [1, -1] as const) {
      const ph = this.phase + (s === 1 ? 0 : Math.PI);
      const swing = Math.sin(ph);
      const lift = Math.max(0, Math.cos(ph));
      const rest = { x: s * 0.115, z: s * mix(0.075, 0.2, c) * (1 - moving) };
      t.set(
        rest.x + this.dir.x * swing * half * moving - this.dir.x * 0.03,
        RIG.ankle + lift * mix(0.07, 0.2, run) * moving,
        rest.z + this.dir.z * swing * half * moving - 0.05 * c,
      );
      if (this.air > 0.01) t.lerp(q3.set(s * 0.11, 0.24 + (s === 1 ? 0.1 : -0.02), s === 1 ? 0.16 : -0.14), this.air * 0.85);
      const [thigh, shin, foot] = s === 1 ? [bones.thighL, bones.shinL, bones.footL] : [bones.thighR, bones.shinR, bones.footR];
      // Root space → hips space.
      t.applyMatrix4(m.copy(bones.hips.matrix).invert());
      reach(thigh, shin, t, RIG.thigh, RIG.shin, q3.set(s * 0.14, 0, 1), 1);
      // Sole flat on the ground, toes down when lifting.
      q.copy(bones.hips.quaternion).multiply(thigh.quaternion).multiply(shin.quaternion).invert();
      const toe = moving * run * (lift * 0.5 + Math.max(0, -swing) * 0.45) * this.dir.z + this.air * 0.5;
      foot.quaternion.copy(q).multiply(q2.setFromEuler(e.set(toe, s * 0.12, 0)));
    }

    if (this.stabbing > 0 && (this.stabbing += dt / 0.45) >= 1) this.stabbing = 0;
    if (this.knife) this.knife.visible = this.stabbing > 0;
    if (this.shield) {
      this.shield.scale.y = mix(1, 0.7, c);
      this.shield.position.y = 0.96 * this.shield.scale.y;
    }
    this.aim(p, lean, run, blade);
    if (this.dead) this.lie(dt);
  }

  protected aim(p: Pose, lean: number, run: number, blade: number) {
    const { bones } = this.rig;
    const w = this.weapon;
    if (!w) {
      for (const s of [1, -1] as const) {
        const [arm, fore, hand] = s === 1 ? [bones.armL, bones.forearmL, bones.handL] : [bones.armR, bones.forearmR, bones.handR];
        const swing = Math.sin(this.phase + (s === 1 ? Math.PI : 0)) * run;
        reach(arm, fore, t.set(s * (0.25 - run * 0.03), -0.1 + run * 0.12 + Math.abs(swing) * 0.05, 0.03 + swing * 0.28 + run * 0.08), RIG.arm, RIG.forearm, q3.set(s * 0.4, -0.2, -1), -1);
        hand.quaternion.identity();
      }
      return;
    }
    const a = w.anchors;
    const [ready, aimed] = GRIP[a.stance];
    const k = smooth(clamp(p.ads));
    const pos = t.set(mix(ready[0], aimed[0], k), mix(ready[1], aimed[1], k), mix(ready[2], aimed[2], k));
    pos.z -= this.kick * 0.045;
    pos.y += Math.sin(this.phase * 2) * 0.012 * run;
    // Point where the player looks: undo the lean of the chest.
    let tilt = -p.pitch - lean - this.kick * 0.05;
    let turn = blade;
    let roll = 0;
    const down = this.sprint * (a.stance === 'bazooka' ? 0.35 : 1);
    if (down > 0.01) {
      pos.lerp(q3.set(-0.13, 0.14, 0.24), down);
      tilt += down * 0.55;
      turn += down * 0.95;
      roll += down * -0.25;
    }
    // With the weapon up against a wall, "down" from it is into the wall: the hand barely moves.
    const space = clamp((this.room.ahead - 0.45) / 0.4, 0.1, 1);
    let hand: Vector3 | undefined;
    w.mag.position.set(0, 0, 0);
    w.mag.visible = true;
    if (p.reload !== null) {
      // Down to fetch a new magazine and back up.
      const r = clamp(p.reload);
      const dip = Math.sin(clamp(r * 1.15) * Math.PI);
      tilt -= dip * 0.28;
      roll += dip * 0.35;
      pos.y -= dip * 0.03;
      const away = smooth(clamp(r < 0.5 ? r / 0.35 : (1 - r) / 0.35)) * space;
      hand = leftAt.copy(a.left).lerp(q3.set(0.02, -0.07 - away * 0.24, -0.07 + away * 0.12), clamp(Math.min(r, 1 - r) * 9));
      w.mag.position.y = -0.2 * away;
      w.mag.visible = r < 0.4 || r > 0.55;
    }
    // Against a wall: closer to the chest and pointing up, as much as it takes.
    let swing = tilt * 0.85;
    const reachOut = -a.muzzle.z + 0.05;
    const ahead = this.room.ahead - 0.08;
    const level = Math.cos(Math.max(0, p.pitch));
    if (pos.z + reachOut * level > ahead) {
      pos.z = Math.max(0.15, Math.min(pos.z, ahead - reachOut * 0.6));
      const up = Math.acos(clamp((ahead - pos.z) / reachOut, 0.12, 1));
      tilt = Math.min(tilt, -Math.max(up, p.pitch) - lean);
      if (a.stance === 'shoulder') pos.y = Math.min(pos.y, 0.3);
    }
    const tail = a.length - reachOut;
    // The rear end of a launcher; looking up swings the whole of it backwards.
    const rear = this.room.behind - 0.05 + pos.z - Math.max(0, p.pitch) * 0.24 - lean * 0.12;
    if (a.stance === 'bazooka' && tail > rear) {
      tilt = Math.min(tilt, -Math.acos(clamp(rear / tail, 0.05, 1)) - lean);
      swing *= 0.3;
      // Upright, the tube hangs behind the hand.
      pos.z += 0.14;
    }
    // Turn around the shoulders, then place.
    q.setFromEuler(e.set(tilt, turn, roll, 'YXZ'));
    pos.sub(pivot).applyQuaternion(q2.setFromEuler(e.set(swing, blade, 0, 'YXZ'))).add(pivot);
    m.compose(pos, q.multiply(HALF_TURN), ONE);
    m.decompose(w.group.position, w.group.quaternion, w.group.scale);
    holdWeapon(bones, m, a, hand);
    if (this.stabbing > 0) {
      // Left arm: from the side to the front, across the body.
      const cut = smooth(clamp((this.stabbing - 0.1) / 0.35));
      const back = smooth(clamp((this.stabbing - 0.6) / 0.4));
      reach(bones.armL, bones.forearmL, t.set(mix(0.42, 0, cut), mix(0.36, 0.26, cut), mix(0.12, 0.5, cut) - back * 0.2), RIG.arm, RIG.forearm, q3.set(1, -0.4, -0.4), -1);
      bones.handL.quaternion.identity();
    } else if (p.throwing !== null) {
      // Left arm: back, then over the shoulder.
      const r = clamp(p.throwing);
      const back = r < 0.5 ? smooth(r * 2) : 1 - smooth((r - 0.5) * 2);
      reach(bones.armL, bones.forearmL, t.set(0.3, mix(0.3, 0.62, back), mix(0.35, -0.15, back)), RIG.arm, RIG.forearm, q3.set(1, -0.4, -0.4), -1);
      bones.handL.quaternion.identity();
    }
  }

  /** Falls stiff first and goes limp. */
  private lie(dt: number) {
    this.deadFor += dt;
    const { bones } = this.rig;
    const k = clamp(this.deadFor / 0.55);
    const f = k * k * (2.6 - 1.6 * k);
    const s = this.fall.side;
    this.object.rotation.x = s * f * 1.5;
    this.object.rotation.y += this.fall.turn * f;
    this.object.position.y += f * 0.13;
    this.object.position.x += this.fall.x * f;
    this.object.position.z += this.fall.z * f;
    const limp = smooth(clamp(this.deadFor / 0.4));
    const loose = (o: { quaternion: Quaternion }, x: number, y: number, z: number) => o.quaternion.slerp(q.setFromEuler(e.set(x, y, z)), limp);
    loose(bones.armL, -0.4 * s, 0.3, 1.25);
    loose(bones.armR, 0.2 * s, -0.2, -0.95);
    loose(bones.forearmL, -0.5, 0, 0);
    loose(bones.forearmR, -0.9, 0, 0);
    loose(bones.handL, -0.2, 0, 0);
    loose(bones.handR, -0.2, 0, 0);
    loose(bones.thighL, -0.35, 0, 0.18);
    loose(bones.thighR, 0.06, 0, -0.14);
    loose(bones.shinL, 0.7, 0, 0);
    loose(bones.shinR, 0.12, 0, 0);
    loose(bones.footL, 0.5, 0, 0);
    loose(bones.footR, 0.5, 0, 0);
    loose(bones.chest, 0.05, 0, 0.06);
    loose(bones.head, -0.1, 0.5, 0.1);
    bones.hips.position.lerp(t.set(0, RIG.hips - 0.02, 0), limp);
    if (this.weapon) {
      this.weapon.group.position.lerp(q3.set(-0.42, 0.15, 0.1), limp);
      this.weapon.group.quaternion.slerp(q.setFromEuler(e.set(s * 1.4, 0.8, 1.4)), limp);
    }
  }

  dispose() {
    this.object.removeFromParent();
    if (this.opts.shared) return this.rig.release();
    for (const g of [...(this.near ?? []), ...(this.light ?? [])]) g.dispose();
    this.rig.dispose();
  }
}
const q3 = new Vector3();
