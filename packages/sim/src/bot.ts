import { isChest, lootBy, worthOf, type Arena, type Loot } from './arena';
import { Pilot, Runner } from './chaseBots';
import { weaponWith } from './mods';
import { chestAt, eyeAt, eyeOf, heightOf, idleInput, unseen, type Input, type Match, type Player } from './match';
import type { Waypoint } from './nav';
import { Hider, Seeker } from './seek';
import { isHunter } from './props';
import { PERK } from './streaks';
import { weaponById, type WeaponClass } from './weapons';
import type { Vec3 } from './world';

/**
 * Bot brain. It only gets what a player would (what it sees, plus who just hurt it) and answers
 * with an Input, like a person at the keyboard.
 */
export type BotLevel = 'easy' | 'normal' | 'hard';

interface Skill {
  /** Seconds from seeing somebody to shooting. */
  reaction: number;
  /** Aiming error in radians: at first, and once settled. */
  error: [number, number];
  /** Turning speed, rad/s. */
  turn: number;
  /** Half field of view. */
  fov: number;
  headshots: number;
  /** Longest burst, seconds. */
  burst: number;
  /** How often it crouches or jumps in a fight, every time it changes its mind. */
  crouch: number;
  jump: number;
}

export const BOT_LEVELS: { id: BotLevel; name: string }[] = [
  { id: 'easy', name: 'Fácil' },
  { id: 'normal', name: 'Normal' },
  { id: 'hard', name: 'Difícil' },
];

const SKILL: Record<BotLevel, Skill> = {
  easy: { reaction: 0.75, error: [0.14, 0.055], turn: 3.4, fov: 0.95, headshots: 0, burst: 0.4, crouch: 0.1, jump: 0.04 },
  normal: { reaction: 0.42, error: [0.095, 0.03], turn: 5.5, fov: 1.1, headshots: 0.15, burst: 0.7, crouch: 0.22, jump: 0.1 },
  hard: { reaction: 0.22, error: [0.055, 0.013], turn: 9, fov: 1.25, headshots: 0.4, burst: 1.2, crouch: 0.28, jump: 0.2 },
};

/** Preferred fighting distance by weapon class. */
const DISTANCE: Record<WeaponClass, [number, number]> = {
  pistol: [5, 14],
  smg: [3, 9],
  shotgun: [1.5, 5],
  rifle: [6, 20],
  lmg: [7, 22],
  sniper: [10, 40],
  launcher: [6, 18],
};

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export class Bot {
  readonly skill: Skill;
  private target: Player | null = null;
  private seenFor = 0;
  private lostFor = 0;
  private lastSeen: Vec3 | null = null;
  private lookTimer = 0;
  visible = false;
  private path: Waypoint[] = [];
  /** Taking a lift: how long, when it may press again and, after giving up, until when it won't try. */
  private ride: { index: number; from: number; to: number; time: number; wait: number } | null = null;
  private noRides = 0;
  private repath = 0;
  private goal: Vec3 | null = null;
  private strafe = 1;
  private strafeTimer = 0;
  private burst = 0;
  private pause = 0;
  private aimHead = false;
  private noise = { a: 0, b: 0 };
  private stuck = 0;
  private was = { x: 0, z: 0 };
  private jumpTimer = 0;
  /** Jumping from one place to another: how long it's been at it and, after failing, until when it goes round instead. */
  private hopping = 0;
  private noHops = 0;
  private low = false;
  yaw = 0;
  pitch = 0;
  /** Hide and seek has its own ways, one for each side. */
  private hider: Hider | null = null;
  private seeker: Seeker | null = null;
  /** And so has the hunt of the humans. */
  private pilot: Pilot | null = null;
  private runner: Runner | null = null;
  private grenadeTimer = 5;
  private attacker: Player | null = null;
  private heard = 0;
  private powerTimer = 3;

  constructor(
    readonly m: Match,
    readonly me: Player,
    readonly level: BotLevel | 'dummy' | 'decoy',
  ) {
    this.skill = SKILL[level === 'dummy' || level === 'decoy' ? 'easy' : level];
  }

  reset() {
    this.target = this.attacker = null;
    this.visible = false;
    this.seenFor = this.lostFor = 0;
    this.lastSeen = this.goal = null;
    this.path = [];
    this.ride = null;
    this.repath = 0;
    this.yaw = this.me.yaw;
    this.pitch = 0;
    this.grenadeTimer = 4 + this.m.rng.next() * 10;
    this.hider = this.seeker = null;
    this.pilot = this.runner = null;
  }
  /** Hide and seek: a noise, or word of where the last one is. */
  notices(at: Vec3) {
    this.seeker?.notices(at);
  }
  /** Something to do right away: wherever it was going can wait. */
  hurry() {
    this.goal = this.lastSeen = null;
    this.path = [];
    this.repath = 0;
  }
  /** Whether there's a way to where it was going. */
  get lost() {
    return !this.path.length && !this.ride;
  }

  hurtBy(p: Player) {
    if (p !== this.me) this.attacker = p;
  }

  /** A shot nearby: sometimes it goes and looks. */
  hears(p: Player) {
    if (this.m.hunt || this.m.chase || (this.m.host && !this.m.host.few) || this.visible || this.level === 'dummy' || this.level === 'decoy' || this.m.time < this.heard) return;
    this.heard = this.m.time + 1.5;
    if (this.m.rng.next() > { easy: 0.12, normal: 0.3, hard: 0.55 }[this.level]) return;
    this.lastSeen = { x: p.x, y: p.y, z: p.z };
    this.lostFor = 1;
  }

  think(dt: number): Input {
    const i = idleInput();
    if (this.level === 'dummy') return this.dummy(dt, i);
    const { me, m } = this;
    if (this.level === 'decoy') {
      this.travel(dt, i);
      return { ...i, yaw: this.yaw, pitch: 0 };
    }
    if (m.hunt) {
      if (isHunter(me)) (this.seeker ??= new Seeker(this)).think(dt, i);
      else (this.hider ??= new Hider(this)).think(dt, i);
      return { ...i, yaw: this.yaw, pitch: this.pitch };
    }
    if (m.chaser && !m.calm) {
      if (me.ride) (this.pilot ??= new Pilot(this, m.chaser)).think(dt, i);
      else if (me.team === 'b' && m.chaser.late) (this.runner ??= new Runner(this, m.chaser)).think(dt, i);
      return { ...i, yaw: this.yaw, pitch: this.pitch };
    }
    if (m.arena?.phase === 'ready' && !m.calm) return { ...i, yaw: this.yaw, pitch: 0 };
    this.lookTimer -= dt;
    if (this.lookTimer <= 0) {
      this.lookTimer = 0.12 + m.rng.next() * 0.06;
      this.look();
    }
    // Blinded: whatever it was looking at is gone.
    if (me.blind > 0.4) this.visible = false;
    if (me.bank.length && (this.visible || this.lostFor > 4) && (this.powerTimer -= dt) <= 0) {
      this.powerTimer = 2 + m.rng.next() * 5;
      i.power = true;
    }
    if (this.visible) {
      this.seenFor += dt;
      this.lostFor = 0;
    } else {
      this.lostFor += dt;
      this.seenFor = Math.max(0, this.seenFor - dt * 2);
    }
    this.chooseWeapon(i);
    const t = this.target;
    const fallen = m.horde && me.down <= 0 ? this.fallen() : null;
    if (t && t.alive && this.visible) this.fight(t, dt, i, !fallen);
    else if (!fallen) this.travel(dt, i);
    if (fallen) {
      // First things first: to their side, shooting on the way, and there until they're up.
      i.forward = i.right = 0;
      if (Math.hypot(fallen.x - me.x, fallen.z - me.z) > 1.1) this.follow(fallen, dt, i, !this.visible);
      else i.crouch = true;
    }
    if (m.host) this.survive(m.host, dt, i);
    i.yaw = this.yaw;
    i.pitch = this.pitch;
    const { state, def } = m.weapon(me);
    if (!this.visible && state.mag < def.mag * 0.5 && this.lostFor > 0.8) i.reload = true;
    return i;
  }

  /** Hunger games: getting out of the way of the ring comes before anything else, and what's at hand is opened on the way. */
  private survive(host: Arena, dt: number, i: Input) {
    const { me, m } = this;
    const to = host.flees(me);
    if (to) {
      i.forward = i.right = 0;
      i.crouch = false;
      this.goal = this.prey = null;
      this.follow(to, dt, i, !this.visible);
    }
    // Nor does it go after whoever gets away, until there are few left.
    if (!host.few && this.lostFor > 1.5) this.lastSeen = null;
    // What it was going for may be gone.
    if (this.prey && (this.prey.open || !m.loot.includes(this.prey) || (this.prey.kind === 'offer' && !host.awaits(me)))) this.goal = this.prey = null;
    this.handy -= dt;
    if (this.handy > 0 || me.prevUse || this.visible) return;
    this.handy = 0.35;
    const l = lootBy(m, me);
    if (l && (isChest(l) ? l.kind === 'prize' || host.wants(me) : worthOf(l.weapon!) > worthOf(me.weapons[me.current]!.id) + 0.3)) i.use = true;
  }
  /** What it's going to get, and how soon it may use its hands again. */
  private prey: Loot | null = null;
  private handy = 0;

  /** The closest mate on the ground, unless somebody closer is already going. */
  private fallen(): Player | null {
    const { me, m } = this;
    const gap = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.z - b.z) + Math.abs(a.y - b.y) * 3;
    let best: Player | null = null;
    for (const p of m.crew)
      if (p !== me && p.alive && p.down > 0 && gap(p, me) < Math.min(35, best ? gap(best, me) : 35) && !m.crew.some((q) => q.bot && q !== me && q !== p && q.alive && q.down <= 0 && gap(q, p) < gap(me, p))) best = p;
    return best;
  }

  /** Practice target: stands there, or paces from side to side. */
  private dummy(_dt: number, i: Input): Input {
    const n = this.me.id.charCodeAt(this.me.id.length - 1);
    i.yaw = this.me.yaw;
    if (n % 2) i.right = Math.sin(this.m.time * 1.1 + n) > 0 ? 0.35 : -0.35;
    return i;
  }

  // ---------- senses ----------
  private look() {
    const { me, m, skill } = this;
    const eye = eyeAt(me);
    let best: Player | null = null;
    let bestScore = Infinity;
    for (const q of m.players) {
      if (!q.alive || !m.enemies(me, q)) continue;
      const c = chestAt(q);
      const d = Math.hypot(c.x - eye.x, c.y - eye.y, c.z - eye.z);
      if (d > 70 || (d > PERK.near && unseen(q))) continue;
      const off = Math.abs(wrap(Math.atan2(-(c.x - eye.x), -(c.z - eye.z)) - this.yaw));
      const aware = q === this.target || (q === this.attacker && me.sinceHurt < 2);
      if (off > skill.fov && !aware && d > 2.5) continue;
      // (With a single life, not every fight is worth it.)
      if (m.host && d > m.host.dares(me, me.sinceHurt < 2 && q === this.attacker)) continue;
      if (!m.world.sees(eye, c) && !m.world.sees(eye, eyeAt(q))) continue;
      if (m.world.armour(eye, c)) continue;
      const score = d * (q === this.target ? 0.6 : 1) * (aware ? 0.8 : 1);
      if (score < bestScore) {
        bestScore = score;
        best = q;
      }
    }
    this.visible = !!best;
    if (best) {
      if (best !== this.target) {
        this.seenFor = 0;
        this.aimHead = m.rng.next() < skill.headshots;
      }
      this.target = best;
      this.lastSeen = { x: best.x, y: best.y, z: best.z };
    } else {
      if (this.target && !this.target.alive) this.target = this.lastSeen = null;
      if (this.attacker?.alive && me.sinceHurt < 0.3) this.lastSeen = { x: this.attacker.x, y: this.attacker.y, z: this.attacker.z };
    }
  }

  // ---------- combat ----------
  private chooseWeapon(i: Input) {
    const { me } = this;
    if (me.reloading > 0 && !this.visible) return;
    const usable = (k: number) => {
      const c = me.weapons[k];
      return !!c && (c.mag > 0 || c.reserve > 0 || !!this.m.mode.infiniteAmmo);
    };
    const d = this.target && this.visible ? Math.hypot(this.target.x - me.x, this.target.z - me.z) : 12;
    let want = me.current;
    if (this.m.arena) {
      // Here the place of each weapon says nothing of what it is.
      const suits = (k: number) => {
        const w = weaponById(me.weapons[k]!.id);
        const [near, far] = DISTANCE[w.class];
        if (w.projectile && !w.projectile.safe && d < w.projectile.radius + 0.8) return -5;
        return worthOf(w.id) - (d < near ? (near - d) * 0.15 : d > far ? (d - far) * 0.12 : 0) - (me.weapons[k]!.mag ? 0 : 1.2) + (k === me.current ? 0.8 : 0);
      };
      want = me.weapons.map((_, k) => k).filter(usable).sort((a, b) => suits(b) - suits(a))[0] ?? want;
      if (want !== me.current) i.slot = want;
      return;
    }
    const cur = weaponById(me.weapons[me.current]!.id);
    // Explosives at arm's length are suicide; empty weapons are useless.
    if (cur.projectile && !cur.projectile.safe && d < cur.projectile.radius + 0.8) want = [0, 1].find((k) => usable(k) && !weaponById(me.weapons[k]!.id).projectile) ?? want;
    else if (!usable(me.current)) want = [2, 0, 1].find(usable) ?? want;
    else if (this.visible && me.weapons[me.current]!.mag === 0 && me.current !== 1 && d < 10 && me.weapons[1]?.mag) want = 1;
    else if (!this.visible && this.lostFor > 2.5) want = [2, 0, 1].find(usable) ?? want;
    if (want !== me.current) i.slot = want;
  }

  turnTo(yaw: number, pitch: number, dt: number, speed = this.skill.turn) {
    const dy = wrap(yaw - this.yaw);
    // Eases in: fast flick, slow settle.
    const k = Math.min(1, dt * speed * 1.6);
    const cap = speed * dt;
    this.yaw = wrap(this.yaw + Math.max(-cap, Math.min(cap, dy * k * 1.5)));
    this.pitch += Math.max(-cap, Math.min(cap, (pitch - this.pitch) * k * 1.5));
    return Math.abs(dy);
  }

  private fight(t: Player, dt: number, i: Input, moves = true) {
    const { me, m, skill } = this;
    const { def, state } = m.weapon(me);
    const eye = eyeAt(me);
    const d = Math.hypot(t.x - me.x, t.z - me.z);
    const head = (this.aimHead || t.foe?.kind === 'armored') && !def.projectile;
    const p: Vec3 = { x: t.x, y: t.y + (head ? eyeOf(t) : heightOf(t) * 0.66), z: t.z };
    // Launchers: lead the target, and aim at its feet.
    if (def.projectile) {
      const time = d / def.projectile.speed;
      p.x += t.vx * time * 0.8;
      p.z += t.vz * time * 0.8;
      p.y = t.y + 0.5 + 0.5 * def.projectile.gravity * time * time;
    }
    // Slow wandering error that shrinks the longer the target is in sight.
    const settle = Math.exp(-this.seenFor * 1.4);
    const err = skill.error[1] + (skill.error[0] - skill.error[1]) * settle + (me.slow > 0 ? 0.05 : 0);
    this.noise.a += dt * (2.1 + settle);
    this.noise.b += dt * 1.7;
    const ex = Math.sin(this.noise.a * 1.3) * 0.7 + Math.sin(this.noise.a * 2.9 + 1) * 0.5;
    const ey = Math.sin(this.noise.b * 1.7 + 2) * 0.6 + Math.sin(this.noise.b * 3.1) * 0.3;
    const yaw = Math.atan2(-(p.x - eye.x), -(p.z - eye.z)) + ex * err;
    const pitch = Math.atan2(p.y - eye.y, Math.hypot(p.x - eye.x, p.z - eye.z)) + ey * err * 0.7;
    const off = this.turnTo(yaw, pitch, dt);

    i.ads = d > 7 || !!def.scope || !!def.projectile?.homing;
    // Shoot in bursts, only when the crosshair is about there.
    this.pause -= dt;
    const tolerance = Math.max(0.05, Math.atan2(0.45, d)) + err;
    const safe = !def.projectile || !!def.projectile.safe || d > def.projectile.radius + 0.4;
    const ready = !i.ads || me.ads > (def.scope ? 0.95 : 0.5);
    if (d < (def.crazy?.reach || Infinity) && this.seenFor > skill.reaction && off < tolerance && this.pause <= 0 && safe && ready && state.mag > 0 && t.protectedFor <= 0) {
      if (def.auto) {
        i.fire = true;
        this.burst += dt;
        if (this.burst > skill.burst * (d > 15 ? 0.5 : 1)) {
          this.burst = 0;
          this.pause = 0.15 + m.rng.next() * 0.3;
        }
      } else {
        // One click per shot, with a human rhythm.
        i.fire = !me.prevFire && me.cooldown <= 0;
        if (i.fire) this.pause = 0.05 + m.rng.next() * (this.level === 'hard' ? 0.1 : 0.3);
      }
    }

    // Too close to do anything else: the knife. The best ones don't wait to run out.
    const stuckNow = state.mag === 0 || me.reloading > 0 || !safe;
    if (d < 1.6 && off < 0.4 && this.seenFor > skill.reaction && t.protectedFor <= 0 && (stuckNow || this.level === 'hard')) i.knife = true;

    if (!moves) return;
    // Keep the distance the weapon likes, sidestepping.
    const [near, far] = DISTANCE[def.class];
    // (Whoever is that small is there to be stepped on.)
    const forward = d > far || (t.shrunk > 0 && me.shrunk <= 0) ? 1 : d < near ? -0.8 : 0;
    this.strafeTimer -= dt;
    if (this.strafeTimer <= 0) {
      this.strafeTimer = 0.5 + m.rng.next() * 1.1;
      this.strafe = m.rng.next() < 0.15 ? 0 : m.rng.next() < 0.5 ? -1 : 1;
      // Sometimes it goes down to steady the aim, or jumps to be harder to hit.
      const r = m.rng.next();
      this.low = d > 5 && r < skill.crouch;
      i.jump = !this.low && d < 11 && r > 1 - skill.jump;
    }
    if (forward > 0) {
      this.follow({ x: t.x, y: t.y, z: t.z }, dt, i, false);
      i.right += this.strafe * 0.4;
    } else {
      i.forward = forward;
      i.right = this.strafe;
      this.avoidWalls(i);
    }
    if (this.low && forward <= 0) i.crouch = true;
    this.throwMaybe(d, dt, i);
  }

  /** Don't strafe into walls. */
  avoidWalls(i: Input) {
    const { me } = this;
    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    const dx = -sin * i.forward + cos * i.right;
    const dz = -cos * i.forward - sin * i.right;
    const l = Math.hypot(dx, dz);
    if (l < 0.1) return;
    const x = me.x + (dx / l) * 0.5;
    const z = me.z + (dz / l) * 0.5;
    const r = this.m.world.resolve(x, z, me.y + 0.45, me.y + 1.7);
    if (Math.hypot(r.x - x, r.z - z) > 0.2) {
      this.strafe *= -1;
      i.right *= -1;
      i.forward = 0;
    }
  }

  private throwMaybe(d: number, dt: number, i: Input) {
    this.grenadeTimer -= dt;
    if (this.grenadeTimer > 0 || !this.me.grenades || d < 7 || d > 16 || this.level === 'easy') return;
    this.grenadeTimer = 9 + this.m.rng.next() * 12;
    i.grenade = true;
  }

  // ---------- getting around ----------
  private travel(dt: number, i: Input) {
    const { me, m } = this;
    // Just lost sight of somebody: go and look.
    if (this.lastSeen && this.lostFor < 6) {
      // (Following forgets it when there's no way there.)
      const { x, z } = this.lastSeen;
      this.follow(this.lastSeen, dt, i, this.lostFor > 1.5);
      if (Math.hypot(x - me.x, z - me.z) < 1.2) this.lastSeen = null;
      return;
    }
    if (!this.goal || this.reached(this.goal, 1)) this.goal = this.pickGoal();
    const holding = m.zone && Math.hypot(this.goal.x - m.zone.x, this.goal.z - m.zone.z) < m.zone.r && this.reached(m.zone, m.zone.r);
    this.follow(this.goal, dt, i, !holding);
  }

  private reached(p: Vec3, r: number) {
    return Math.hypot(p.x - this.me.x, p.z - this.me.z) < r && Math.abs(p.y - this.me.y) < 1.5;
  }

  private pickGoal(): Vec3 {
    const { me, m } = this;
    const nav = m.prepared.nav;
    const rnd = () => m.rng.next();
    if (m.world.lifts.length) this.keen = rnd() < 0.4 ? 0.3 : 1;
    const z = m.zone;
    if (z && rnd() < 0.8) {
      // Wander inside the zone.
      const a = rnd() * Math.PI * 2;
      const r = Math.sqrt(rnd()) * z.r * 0.8;
      const p = { x: z.x + Math.cos(a) * r, y: z.y, z: z.z + Math.sin(a) * r };
      return nav.reachable(p) ? p : { x: z.x, y: z.y, z: z.z };
    }
    const errand = m.host?.errand(me);
    // (Sometimes, the others.)
    if (errand && (errand.loot || m.host!.soon || rnd() < 0.7)) {
      this.prey = errand.loot;
      return errand.at;
    }
    const job = m.brain?.job(me);
    if (job) return job;
    const wants = m.pickups.filter((u) => {
      if (u.backIn > 0) return false;
      if (u.kind === 'health') return me.health < me.base * 0.6;
      if (u.kind === 'armor') return me.armor < 40 && rnd() < 0.5;
      if (u.kind === 'ammo') return me.weapons.every((w) => w.reserve < m.reserveOf(me, w) * 0.4);
      return !me.weapons[2] && rnd() < 0.5;
    });
    if (wants.length) {
      wants.sort((a, b) => Math.hypot(a.x - me.x, a.z - me.z) - Math.hypot(b.x - me.x, b.z - me.z));
      const u = wants[0]!;
      if (nav.reachable(u)) return { x: u.x, y: u.y, z: u.z };
    }
    const lure = m.brain?.lure(me);
    if (lure && nav.reachable(lure)) return lure;
    // Against the undead, close to the people.
    const mates = m.horde ? m.people.filter((q) => q !== me && q.alive && !q.bot) : [];
    if (mates.length) {
      const q = mates[Math.floor(rnd() * mates.length)]!;
      const [a, r] = [rnd() * Math.PI * 2, 1.5 + rnd() * 4];
      const p = { x: q.x + Math.cos(a) * r, y: q.y, z: q.z + Math.sin(a) * r };
      return nav.reachable(p) ? p : { x: q.x, y: q.y, z: q.z };
    }
    // Head for where the others are, roughly, so matches keep moving.
    const foes = m.players.filter((q) => q.alive && m.enemies(me, q));
    if (foes.length && rnd() < 0.65) {
      const q = foes[Math.floor(rnd() * foes.length)]!;
      return { x: q.x, y: q.y, z: q.z };
    }
    return { ...nav.nodes[nav.mainNodes[Math.floor(rnd() * nav.mainNodes.length)]!]! };
  }

  /** A lift that's here is worth some steps; one that has to come, more. */
  /** How much it feels like taking a lift on this trip: 1, only when it's the shorter way. */
  private keen = 1;
  private rideCost = (index: number, from: number, to: number) => {
    const l = this.m.world.lifts[index]!;
    return 18 + 8 * Math.abs(from - to) + (l.waiting && l.state.at === from ? 0 : 18);
  };

  /** Calls a lift, gets in, chooses the floor and gets off. False when there's no lift to deal with. */
  private riding(dt: number, i: Input): boolean {
    const { me, m } = this;
    if (!this.ride) {
      // Inside without having meant to: out wherever it stops.
      const index = m.world.lifts.findIndex((l) => l.holds(me));
      if (index < 0) return false;
      const { at, to } = m.world.lifts[index]!.state;
      this.ride = { index, from: at, to, time: 0, wait: 0 };
    }
    const r = this.ride;
    const l = m.world.lifts[r.index]!;
    const inside = l.holds(me);
    const giveUp = () => {
      this.ride = null;
      this.path = [];
      this.repath = 0;
      return false;
    };
    r.time += dt;
    r.wait -= dt;
    let to: Vec3;
    if (inside) {
      if (r.time > 25) r.to = l.state.at;
      const here = l.openAt === l.state.to && l.state.at === l.state.to ? l.state.at : null;
      if (here === r.to || (here === null && l.openAt === r.to && l.state.to === r.to)) to = l.front(r.to, 1.1);
      else {
        to = { x: l.x - l.fx * 0.25, y: l.y, z: l.z - l.fz * 0.25 };
        if (here !== null && l.state.pick !== r.to && r.wait <= 0) {
          i.use = !me.prevUse;
          r.wait = 0.12;
        }
      }
    } else {
      const out = l.front(r.from, 0);
      const near = Math.hypot(me.x - out.x, me.z - out.z) < 3.2;
      const floor = l.floors.findIndex((y) => Math.abs(y - me.y) < 1);
      if (!near || floor === r.to || floor !== r.from) return giveUp();
      if (r.time > 16) {
        this.noRides = m.time + 25;
        return giveUp();
      }
      if (l.openAt === r.from && l.waiting) to = { x: l.x, y: l.y, z: l.z };
      else {
        // To one side, to let the others out.
        to = l.front(r.from, 0.8, me.id.charCodeAt(me.id.length - 1) % 2 ? 0.95 : -0.95);
        if (r.wait <= 0) {
          i.use = !me.prevUse;
          r.wait = i.use ? 1.5 : 0;
        }
      }
    }
    const [dx, dz] = [to.x - me.x, to.z - me.z];
    const d = Math.hypot(dx, dz);
    if (!this.visible) this.turnTo(inside ? Math.atan2(-l.fx, -l.fz) : Math.atan2(l.fx, l.fz), 0, dt, 4);
    if (d > 0.18) {
      const [sin, cos] = [Math.sin(this.yaw), Math.cos(this.yaw)];
      const k = Math.min(1, d * 2) / d;
      i.forward = (-sin * dx - cos * dz) * k;
      i.right = (cos * dx - sin * dz) * k;
    }
    return true;
  }

  /** Something right in front that stops it but can be jumped over: a barricade, a fence, a box. */
  private lowAhead(ux: number, uz: number): boolean {
    const { me, m } = this;
    const at = (d: number, y0: number, y1: number) => {
      const [x, z] = [me.x + ux * d, me.z + uz * d];
      const r = m.world.resolve(x, z, me.y + y0, me.y + y1);
      return Math.hypot(r.x - x, r.z - z) > 0.12;
    };
    // (Steps aren't an obstacle, steep as they may be.)
    const step = (d: number) => m.world.ramps.some((r) => (m.world.rampHeight(r, me.x + ux * d, me.z + uz * d) ?? 99) < me.y + 1);
    if (step(0) || step(0.55)) return false;
    const over = m.world.vaultAhead(me, ux, uz) === null ? 1.05 : 1.5;
    return at(0.55, 0.44, 0.9) && ![0.3, 0.6, 0.9].some((d) => at(d, over, 2.2));
  }

  /** From one place to another in a jump. */
  private hop(to: Waypoint, dt: number, i: Input) {
    const { me, m } = this;
    const [dx, dz] = [to.x - me.x, to.z - me.z];
    const l = Math.hypot(dx, dz) || 1;
    this.hopping += dt;
    if (me.grounded && l < 0.45 && Math.abs(me.y - to.y) < 0.3) {
      this.path.shift();
      this.hopping = 0;
      return;
    }
    if (this.hopping > 2) {
      // It doesn't work out: round the long way for a while.
      this.noHops = m.time + 20;
      this.repath = this.hopping = 0;
      this.path = [];
      return;
    }
    if (!this.visible) this.turnTo(Math.atan2(-dx, -dz), 0, dt, 6);
    const [sin, cos] = [Math.sin(this.yaw), Math.cos(this.yaw)];
    // It brakes in the air so as not to go past.
    const k = me.grounded ? 1 : Math.max(-1, Math.min(1, (l - ((me.vx * dx + me.vz * dz) / l) * 0.25) * 2));
    i.forward = ((-sin * dx - cos * dz) / l) * k;
    i.right = ((cos * dx - sin * dz) / l) * k;
    // Off something, walking is enough unless there's an edge to clear.
    if (me.grounded && !me.prevJump && (to.y > me.y - 0.3 || this.lowAhead(dx / l, dz / l))) i.jump = true;
    // (Its own path stays while it's at it.)
    this.repath = Math.max(this.repath, 0.1);
  }

  /** Up or down a ladder. */
  private climb(to: Waypoint, dt: number, i: Input) {
    const { me, m } = this;
    this.hopping += dt;
    const [dx, dz] = [to.x - me.x, to.z - me.z];
    const l = Math.hypot(dx, dz) || 1;
    if (me.grounded && Math.abs(me.y - to.y) < 0.3) {
      this.path.shift();
      this.hopping = 0;
      return;
    }
    if (this.hopping > 8) {
      this.repath = this.hopping = 0;
      this.path = [];
      return;
    }
    const on = me.grounded ? null : m.world.ladderAt(me);
    const up = to.y > me.y ? -1 : 1;
    const [ux, uz] = on ? [on.nx * up, on.nz * up] : [dx / l, dz / l];
    // (Going down it keeps facing the rungs.)
    if (!this.visible) this.turnTo(on ? Math.atan2(on.nx, on.nz) : Math.atan2(-dx, -dz), on ? -up * 0.5 : 0, dt, 6);
    const [sin, cos] = [Math.sin(this.yaw), Math.cos(this.yaw)];
    i.forward = -sin * ux - cos * uz;
    i.right = cos * ux - sin * uz;
    this.repath = Math.max(this.repath, 0.1);
  }

  /** Walks towards `to`, looking ahead. */
  follow(to: Vec3, dt: number, i: Input, sprint: boolean) {
    const { me, m } = this;
    if (this.riding(dt, i)) return;
    this.repath -= dt;
    const end = this.path[this.path.length - 1];
    if (this.repath <= 0 || !end || Math.hypot(end.x - to.x, end.z - to.z) > 2.5) {
      // On the biggest map, where ways are long, no more than two are worked out at once: the rest wait a moment.
      if ((m.arena || m.chase) && m.ways >= 2) {
        if (!end) return;
      } else {
        m.ways++;
        this.repath = 1.5 + m.rng.next();
        this.path = m.prepared.nav.path(me, to, m.time < this.noRides ? undefined : this.rideCost, !me.form && m.time >= this.noHops) ?? [];
        this.hopping = 0;
        if (!this.path.length) {
          this.goal = this.lastSeen = null;
          // (On top of something built, what's right under isn't a way down.)
          const under = m.prepared.nav.wayDown(me);
          const down = under && under.y < me.y - 0.5 ? m.prepared.nav.wayDown(me, 8, 0.8) : under;
          if (down && Math.hypot(down.x - me.x, down.z - me.z) > 0.3) this.path = [{ ...down, y: me.y }];
        }
      }
    }
    while (this.path.length && !this.path[0]!.climb && Math.hypot(this.path[0]!.x - me.x, this.path[0]!.z - me.z) < 0.28 && Math.abs(this.path[0]!.y - me.y) < 1) this.path.shift();
    const next = this.path[0];
    if (!next) return;
    if (next.hop) return this.hop(next, dt, i);
    if (next.climb) return this.climb(next, dt, i);
    if (next.lift) {
      this.ride = { ...next.lift, time: 0, wait: 0 };
      this.path = [];
      this.riding(dt, i);
      return;
    }
    const dx = next.x - me.x;
    const dz = next.z - me.z;
    const l = Math.hypot(dx, dz) || 1;
    if (!this.visible) {
      // Look where it's going (a bit further along the path), scanning around.
      const far = this.path[Math.min(1, this.path.length - 1)]!;
      const aim = l > 1.2 ? next : far;
      const yaw = Math.atan2(-(aim.x - me.x), -(aim.z - me.z)) + Math.sin(m.time * 1.3 + this.noise.a) * 0.22;
      const slope = Math.atan2(aim.y - me.y, Math.max(1.5, Math.hypot(aim.x - me.x, aim.z - me.z)));
      this.turnTo(yaw, slope * 0.7, dt, Math.min(6, this.skill.turn));
    }
    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    i.forward = (-sin * dx - cos * dz) / l;
    i.right = (cos * dx - sin * dz) / l;
    i.sprint = sprint && l > 2 && i.forward > 0.8;
    // Not getting anywhere: hop, then think again.
    // (By how far it gets: against a wall it keeps its speed.)
    const v = Math.hypot(me.x - this.was.x, me.z - this.was.z) / dt;
    this.was = { x: me.x, z: me.z };
    this.stuck = v < 0.6 ? this.stuck + dt : 0;
    this.jumpTimer -= dt;
    // Curtains, and glass somebody has put in the way: down they come.
    if (v < 0.6 && !me.form && this.stuck > 0.1 && m.world.paneAhead(me, dx / l, dz / l, 0.9)) {
      this.turnTo(Math.atan2(-dx, -dz), 0, dt, 8);
      if (Math.cos(this.yaw - Math.atan2(-dx, -dz)) > 0.9) i.knife = true;
      return;
    }
    if (me.grounded && this.jumpTimer <= 0 && !me.form && (l > 0.6 || this.path.length > 1) && this.lowAhead(dx / l, dz / l)) {
      i.jump = !me.prevJump;
      i.sprint = false;
      this.jumpTimer = 0.3;
    }
    if (this.stuck > 0.5 && this.jumpTimer <= 0) {
      i.jump = true;
      this.jumpTimer = 0.8;
      this.repath = 0;
    }
    if (this.stuck > 2) {
      this.goal = this.lastSeen = null;
      this.stuck = 0;
    }
  }
}
