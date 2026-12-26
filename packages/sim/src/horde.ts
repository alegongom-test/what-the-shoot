import { ACTS, BURST, FOES, foeById, ROCK, roundPlan, SLAM, SPIT, type FoeAct, type FoeKind, type FoeState } from './foes';
import { FlowField } from './flow';
import { chestAt, eyeAt, idleInput, type Match, type Player } from './match';
import { modsForSale, priceOf, weaponsForSale } from './shop';
import type { ProjectileSpec } from './weapons';
import type { Vec3 } from './world';

/** What everybody knows about how the match against the undead is going. */
export interface HordeState {
  round: number;
  phase: 'break' | 'fight';
  /** Seconds to the next round, during the break. */
  left: number;
  /** Undead still to be beaten in this round. */
  foes: number;
}

/** Seconds before the first round, and between rounds. */
export const BREAKS = { first: 12, next: 15 };
/** Seconds one lasts on the ground, those a mate needs to help, from how close, and the health one gets up with. */
export const DOWN = { time: 20, help: 3.5, reach: 1.8, health: 50, alone: 3 };
export const POINTS = { start: 500, late: 300, damage: 0.5, head: 30, revive: 150, round: 100, perRound: 25 };
/** How high its hands get, from its feet: hiding on a crate isn't enough. */
const REACH_UP = 2.2;
const EGGS = 6;

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const flat = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.z - b.z);
const yawTo = (a: Vec3, b: Vec3) => Math.atan2(-(b.x - a.x), -(b.z - a.z));

/**
 * The undead and the rounds. Foes are bodies of the match like any other; this decides when they come
 * and moves them. It only runs where the match is decided: a client's copy gets the result.
 */
export class Horde {
  readonly state: HordeState = { round: 0, phase: 'break', left: BREAKS.first, foes: 0 };
  readonly field: FlowField;
  private plan = roundPlan(1, 1);
  /** Still to come in this round, first one first. */
  private queue: FoeKind[] = [];
  private spawnIn = 0;
  private nextId = 1;

  constructor(private m: Match) {
    this.field = new FlowField(m.prepared.nav);
  }

  private get rnd() {
    return this.m.rng.next();
  }
  private get foes() {
    return this.m.players.filter((p) => p.foe && p.alive);
  }
  /** Whom they go for: people on their feet, and the copies that deceive them. */
  private get prey() {
    return this.m.players.filter((p) => !p.foe && p.alive && p.down <= 0);
  }

  // ---------- rounds ----------
  tick(dt: number) {
    const { m, state } = this;
    this.field.advance(() => this.prey);
    this.mates(dt);
    if (m.over) return;
    if (state.phase === 'break') {
      state.left = Math.max(0, state.left - dt);
      if (state.left <= 0) this.begin(state.round + 1);
      return;
    }
    const alive = this.foes.length;
    this.spawnIn -= dt;
    if (this.queue.length && alive < this.plan.alive && this.spawnIn <= 0 && this.field.runs > 0) {
      this.spawnIn = this.plan.every;
      const at = this.wayIn();
      if (at) this.bring(this.queue.shift()!, at);
    }
    state.foes = this.queue.length + this.foes.length;
    if (!state.foes) this.cleared();
  }

  /** Starts a round. */
  begin(round: number) {
    const { m, state } = this;
    const plan = (this.plan = roundPlan(round, m.people.length));
    this.queue = Array.from({ length: plan.count }, () => this.pick(round));
    if (plan.boss) this.queue.unshift(plan.boss);
    Object.assign(state, { round, phase: 'fight', left: 0, foes: this.queue.length });
    this.spawnIn = 0.5;
    m.events.push({ type: 'round', round, boss: plan.boss });
  }
  private pick(round: number): FoeKind {
    const list = FOES.filter((f) => f.weight && round >= f.from).map((f) => ({ id: f.id, w: f.weight * (f.from > 1 ? 1 + 0.08 * (round - f.from) : 1) }));
    let r = this.rnd * list.reduce((n, f) => n + f.w, 0);
    return (list.find((f) => (r -= f.w) <= 0) ?? list[0]!).id;
  }
  private cleared() {
    const { m, state } = this;
    Object.assign(state, { phase: 'break', left: BREAKS.next, foes: 0 });
    m.events.push({ type: 'cleared', round: state.round });
    for (const p of m.people) {
      this.earn(p, POINTS.round + POINTS.perRound * state.round);
      if (!p.alive) m.spawn(p);
      else if (p.down > 0) this.getUp(p, null);
      if (p.bot) this.shopping(p);
    }
  }

  earn(p: Player, points: number) {
    p.points += Math.round(points);
    p.score += Math.round(points);
  }

  // ---------- people ----------
  /** Those on the ground: helped by a mate, by themselves, or lost until the next round. */
  private mates(dt: number) {
    const { m } = this;
    const { people } = m;
    if (!people.length) return;
    const up = people.filter((p) => p.alive && p.down <= 0);
    for (const p of people) {
      if (!p.alive || p.down <= 0) continue;
      const by = up.find((q) => flat(p, q) < DOWN.reach && Math.abs(p.y - q.y) < 1.2);
      p.helped = Math.max(0, p.helped + (by ? dt / DOWN.help : p.spare ? dt / DOWN.alone : -dt / DOWN.help));
      if (p.helped >= 1) {
        if (!by) p.spare = false;
        this.getUp(p, by ?? null);
        if (by) this.earn(by, POINTS.revive);
        continue;
      }
      p.down -= dt;
      if (p.down <= 0) m.lose(p);
    }
    if (!people.some((p) => p.alive && (p.down <= 0 || p.spare))) m.finish();
  }
  /** Instead of dying. */
  fall(p: Player, by: Player | null) {
    Object.assign(p, { health: 1, down: DOWN.time, helped: 0, burn: 0, poison: 0, slow: 0, reloading: 0, throwing: 0, knife: 0, ads: 0, streak: 0 });
    this.m.events.push({ type: 'down', player: p.id, by: by?.foe?.kind ?? null });
  }
  private getUp(p: Player, by: Player | null) {
    Object.assign(p, { health: DOWN.health, down: 0, helped: 0, protectedFor: 1.5, sinceHurt: 0 });
    this.m.events.push({ type: 'up', player: p.id, by: by?.id ?? null });
  }

  /** What a bot does with its points between rounds. */
  private shopping(p: Player) {
    const { m } = this;
    const best = Math.max(...p.weapons.map((w) => priceOf(`w:${w.id}`) ?? 0));
    const better = weaponsForSale(m.locked).filter((w) => w.class !== 'launcher' && w.class !== 'sniper' && priceOf(`w:${w.id}`)! > best && priceOf(`w:${w.id}`)! <= p.points);
    if (better.length) m.buy(p, `w:${better[better.length - 1 - Math.floor(this.rnd * Math.min(3, better.length))]!.id}`);
    m.buy(p, 'ammo');
    if (p.armor < 50) m.buy(p, 'armor');
    const mods = modsForSale(m.weapon(p).state.id, m.locked);
    if (mods.length && p.points > 1200) m.buy(p, `m:${mods[Math.floor(this.rnd * mods.length)]!.id}`);
  }

  // ---------- coming in ----------
  /** Somewhere they can walk from, not too close and out of everybody's sight. */
  private wayIn(): Vec3 | null {
    const { m, field } = this;
    const { nav } = m.prepared;
    const people = m.people.filter((p) => p.alive);
    let best: Vec3 | null = null;
    let score = -Infinity;
    for (let i = 0; i < 40; i++) {
      const n = Math.floor(this.rnd * nav.nodes.length);
      const far = field.from(n);
      if (far < 6 || far === Infinity) continue;
      const at = nav.nodes[n]!;
      const seen = people.some((p) => flat(p, at) < 45 && m.world.sees(eyeAt(p), { x: at.x, y: at.y + 1.4, z: at.z }));
      const s = (seen ? -100 : 0) - Math.abs(far - 22) - (this.foes.some((f) => flat(f, at) < 0.7 && Math.abs(f.y - at.y) < 1) ? 200 : 0);
      if (s > score) {
        score = s;
        best = at;
      }
      if (s > -16) break;
    }
    return best;
  }

  /** One more, standing at a place. */
  bring(kind: FoeKind, at: Vec3): Player {
    const { m, plan } = this;
    const d = foeById(kind);
    const p = m.addFoe(`z${this.nextId++}`, kind);
    const people = Math.max(1, m.people.length);
    const max = Math.round(d.health * (d.boss ? (0.55 + 0.45 * people) * (1 + 0.6 * plan.again) * Math.min(1.5, plan.health) : plan.health));
    Object.assign(p, { x: at.x, y: at.y, z: at.z, health: max, yaw: this.rnd * 6.28 });
    const near = this.prey[0];
    if (near) p.yaw = yawTo(p, near);
    p.input = { ...idleInput(), yaw: p.yaw };
    Object.assign(p.foe!, { max, pace: (d.boss ? 1 + (plan.pace - 1) * 0.5 : plan.pace) * (0.88 + this.rnd * 0.24), force: plan.force, wait: 0.6, special: 4 + this.rnd * 2, think: this.rnd * 0.1, hatch: 12 });
    return p;
  }

  // ---------- thinking ----------
  /** Decides what a foe does in this step: leaves it in its input. */
  think(p: Player, dt: number) {
    const f = p.foe!;
    const d = foeById(f.kind);
    const i = p.input;
    f.t += dt;
    f.wait -= dt;
    f.special -= dt;
    i.forward = 0;
    if (f.kind === 'egg') {
      if ((f.hatch -= dt) <= 0) this.hatch(p);
      return;
    }
    // Dazzled: they don't know where to go.
    if (p.blind > 0.4 && !d.boss) {
      this.act(f, 'walk');
      return;
    }
    const prey = this.m.player(f.target);
    const target = prey?.alive && prey.down <= 0 ? prey : null;
    if (f.act !== 'walk') {
      this.during(p, f, target, dt);
      if (f.t >= ACTS[f.act]) this.act(f, 'walk');
      return;
    }
    if ((f.think -= dt) <= 0) {
      f.think += 0.1;
      if (this.look(p, f)) return;
    }
    if (target && this.special(p, f, target)) return;
    const near = target && Math.abs(target.y - p.y) < REACH_UP ? flat(p, target) : Infinity;
    if (near < d.reach && f.wait <= 0 && this.clear(p, target!)) {
      f.wall = null;
      return this.act(f, 'hit');
    }
    const wall = this.m.walls.find((w) => w.gap(p) < 0.5 && Math.cos(yawTo(p, w) - p.yaw) > 0.3);
    if (wall && f.wait <= 0) {
      f.wall = wall.id;
      return this.act(f, 'hit');
    }
    if (!f.to) return;
    const l = flat(p, f.to);
    if (l > 0.05) this.turn(p, yawTo(p, f.to), dt, 7);
    const hold = f.kind === 'spitter' && near < 7 && near > d.reach ? 0 : 1;
    f.speed = d.speed * f.pace * (near < d.reach * 0.6 ? 0 : hold);
    if (l > 0.12 && f.speed > 0) {
      // Straight to the point, whatever way it's still facing.
      const off = wrap(yawTo(p, f.to) - p.yaw);
      i.forward = Math.cos(off);
      i.right = -Math.sin(off);
    } else i.right = 0;
  }

  private act(f: FoeState, act: FoeAct) {
    Object.assign(f, { act, t: 0, done: false });
  }
  private turn(p: Player, yaw: number, dt: number, speed: number) {
    const a = wrap(yaw - p.yaw);
    p.input.yaw = wrap(p.yaw + Math.max(-speed * dt, Math.min(speed * dt, a)));
  }
  /** Nothing solid between two bodies. */
  private clear(p: Player, q: Player) {
    return this.m.world.sees(chestAt(p), chestAt(q)) || this.m.world.sees(eyeAt(p), eyeAt(q));
  }

  /** Ten times per second: whom it's after and which way. True: it isn't there any more. */
  private look(p: Player, f: FoeState): boolean {
    const { m, field } = this;
    let best = Infinity;
    f.target = null;
    for (const q of this.prey) {
      const s = flat(p, q) + Math.abs(p.y - q.y) * 2;
      if (s >= best) continue;
      best = s;
      f.target = q.id;
    }
    const q = m.player(f.target);
    const way = field.ahead(p);
    if (q && best < 6 && Math.abs(q.y - p.y) < 0.6 && m.prepared.nav.straight(p, q)) f.to = { x: q.x, y: q.y, z: q.z };
    else f.to = way?.to ?? (q && best < 10 ? { x: q.x, y: q.y, z: q.z } : f.to);
    // Not getting anywhere: it comes in by another place.
    const left = way ? Math.min(way.left, 999) : best;
    if (Math.abs(left - f.best) > 0.5) {
      f.best = left;
      f.idle = 0;
    } else f.idle += 0.1;
    const near = !!q && flat(p, q) < 2.5 && Math.abs(q.y - p.y) < REACH_UP;
    if (near || m.walls.some((w) => w.gap(p) < 0.6)) f.idle = 0;
    if (!q || f.idle < 8 || field.runs < 2) return false;
    if (f.idle < 16 && m.people.some((o) => o.alive && m.world.sees(eyeAt(o), chestAt(p)))) return false;
    const at = this.wayIn();
    if (!at) return false;
    Object.assign(p, { x: at.x, y: at.y, z: at.z, vx: 0, vz: 0 });
    Object.assign(f, { idle: 0, to: null });
    return true;
  }

  /** Whatever each kind does that the others don't. True: it has started. */
  private special(p: Player, f: FoeState, t: Player): boolean {
    const l = flat(p, t);
    const start = (act: FoeAct, wait: number, roar = true) => {
      f.special = wait;
      this.act(f, act);
      if (roar) this.m.events.push({ type: 'roar', player: p.id, at: eyeAt(p) });
      return true;
    };
    switch (f.kind) {
      case 'spitter':
        if (f.wait > 0 || l < 3 || l > 15 || !this.clear(p, t)) return false;
        return start('spit', 0, false);
      case 'butcher':
        if (f.special > 0 || l < 4 || l > 15 || Math.abs(t.y - p.y) > 0.6 || !this.clear(p, t)) return false;
        return start('windup', 6.5);
      case 'matron':
        if (f.special > 0 || this.foes.filter((q) => q.foe!.kind === 'egg').length > EGGS - 3) return false;
        return start('lay', 10);
      case 'colossus':
        if (f.special > 0) return false;
        if (l < 5 && Math.abs(t.y - p.y) < 1.5) return start('slam', 5);
        if (l < 6 || l > 28 || !this.clear(p, t)) return false;
        return start('throw', 4.5);
      default:
        return false;
    }
  }

  /** While it's busy with something. */
  private during(p: Player, f: FoeState, t: Player | null, dt: number) {
    const { m } = this;
    const d = foeById(f.kind);
    const i = p.input;
    i.right = 0;
    const once = (at: number) => !f.done && f.t >= at && (f.done = true);
    if (f.act !== 'charge' && f.act !== 'stunned' && t && f.wall === null) this.turn(p, yawTo(p, t), dt, f.act === 'windup' && f.t > 0.55 ? 0.6 : 5);
    f.speed = 0;
    switch (f.act) {
      case 'hit': {
        // It leans forward: walking backwards is enough for the slow ones.
        f.speed = d.speed * f.pace * 0.45;
        i.forward = t && f.wall === null && flat(p, t) > d.reach * 0.6 ? 1 : 0;
        if (!once(0.36)) return;
        f.wait = d.every - 0.36;
        if (f.wall !== null) {
          const w = m.walls.find((x) => x.id === f.wall);
          f.wall = null;
          if (w) m.hitWall(w, d.damage * f.force * (d.boss ? 4 : 1));
          return;
        }
        if (!t || flat(p, t) > d.reach + 0.3 || Math.abs(t.y - p.y) > REACH_UP || !this.clear(p, t)) return;
        this.strike(p, t, d.damage * f.force, 'claw', d.boss ? 5 : 1.5);
        return;
      }
      case 'spit':
        if (!once(0.45)) return;
        f.wait = d.every;
        if (t) this.hurl(p, t, 'spit', SPIT, 0.7);
        return;
      case 'windup':
        if (f.t < ACTS.windup) return;
        this.act(f, 'charge');
        f.from = { x: p.x, z: p.z };
        return;
      case 'charge': {
        f.speed = 9.5;
        i.forward = 1;
        const gone = Math.hypot(p.x - f.from.x, p.z - f.from.z);
        f.from = { x: p.x, z: p.z };
        const w = m.walls.find((x) => x.gap(p) < 0.6);
        if (w) return m.hitWall(w, 1e4);
        for (const q of this.prey)
          if (flat(p, q) < 1.35 && Math.abs(q.y - p.y) < 1.5) {
            this.strike(p, q, 52 * f.force, 'charge', 11);
            f.wait = 1.2;
            return this.act(f, 'walk');
          }
        // Head first into something: that's the moment.
        if (f.t > 0.3 && gone < 2.5 * dt) {
          m.events.push({ type: 'slam', at: { x: p.x, y: p.y, z: p.z }, radius: 1 });
          this.act(f, 'stunned');
        }
        return;
      }
      case 'lay':
        if (once(0.9)) this.lay(p);
        return;
      case 'throw':
        if (once(0.62) && t) this.hurl(p, t, 'rock', ROCK, 0.5);
        return;
      case 'slam':
        if (!once(0.8)) return;
        m.events.push({ type: 'slam', at: { x: p.x, y: p.y, z: p.z }, radius: SLAM.radius });
        for (const q of this.prey) {
          const l = flat(p, q);
          // Whoever is in the air doesn't feel it.
          if (l > SLAM.radius || !q.grounded || Math.abs(q.y - p.y) > 1.3) continue;
          this.strike(p, q, SLAM.damage * f.force * (1 - l / (SLAM.radius * 1.6)), 'slam', 3);
          q.vy = 4;
          q.grounded = false;
        }
    }
  }

  private strike(p: Player, t: Player, damage: number, weapon: string, push: number) {
    const l = flat(p, t) || 1;
    const dir = { x: (t.x - p.x) / l, y: 0, z: (t.z - p.z) / l };
    t.vx += dir.x * push;
    t.vz += dir.z * push;
    this.m.damage(p, t, damage, weapon, false, chestAt(t), dir);
  }
  /** Throws something to where somebody is going to be. */
  private hurl(p: Player, t: Player, weapon: string, spec: ProjectileSpec, lead: number) {
    const from = eyeAt(p);
    const time = Math.hypot(t.x - from.x, t.z - from.z) / spec.speed;
    const to = { x: t.x + t.vx * time * lead, y: chestAt(t).y - 0.3 + 0.5 * spec.gravity * time * time, z: t.z + t.vz * time * lead };
    const l = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z) || 1;
    this.m.launch(p, weapon, spec, { x: (to.x - from.x) / l, y: (to.y - from.y) / l, z: (to.z - from.z) / l }, 0.5, null);
  }
  private lay(p: Player) {
    const { nav } = this.m.prepared;
    const turn = this.rnd * 6.28;
    for (let k = 0; k < 3; k++) {
      const a = turn + (k * Math.PI * 2) / 3;
      const n = nav.nearest({ x: p.x + Math.cos(a) * 1.8, y: p.y, z: p.z + Math.sin(a) * 1.8 }, 1.2);
      if (n >= 0 && this.field.from(n) < Infinity) this.bring('egg', nav.nodes[n]!);
    }
  }
  private hatch(p: Player) {
    this.m.events.push({ type: 'poof', at: chestAt(p) });
    const at = { x: p.x, y: p.y, z: p.z };
    p.alive = false;
    p.lasts = 0;
    this.bring(this.rnd < 0.4 ? 'runner' : 'walker', at);
  }

  /** The Matriarch gets better while there are eggs around. */
  heal(p: Player, dt: number) {
    const f = p.foe!;
    if (f.kind === 'matron' && p.health < f.max && this.foes.some((q) => q.foe!.kind === 'egg')) p.health = Math.min(f.max, p.health + 12 * dt);
  }

  // ---------- taking damage ----------
  /** What's left of a blow after armour and weak spots. */
  soften(p: Player, amount: number, weapon: string, head: boolean, dir: Vec3, blast: boolean): number {
    const f = p.foe!;
    if (f.act === 'stunned') return amount * 1.6;
    if (f.kind !== 'armored' || head || weapon === 'burn' || weapon === 'poison') return amount;
    if (blast) return amount * 0.7;
    // Plates only in front.
    const front = -Math.sin(p.yaw) * dir.x - Math.cos(p.yaw) * dir.z < 0.2;
    return front ? amount * 0.15 : amount;
  }

  /** A foe has just died. */
  killed(p: Player, by: Player | null, head: boolean) {
    const f = p.foe!;
    const d = foeById(f.kind);
    p.lasts = 2.6;
    if (by && !by.foe) this.earn(by, d.bounty + (head ? POINTS.head : 0));
    if (d.boss) for (const q of this.m.people) if (q !== by) this.earn(q, d.bounty);
    if (f.kind !== 'bloater') return;
    f.killer = by?.id ?? null;
    this.act(f, 'fuse');
  }

  /** What's left of one: true, nothing any more. */
  remains(p: Player, dt: number): boolean {
    const f = p.foe!;
    f.t += dt;
    if (f.act === 'fuse' && !f.done && f.t >= ACTS.fuse) {
      f.done = true;
      p.lasts = 0;
      this.burst(p, this.m.player(f.killer) ?? null);
    }
    return (p.lasts -= dt) <= 0;
  }
  /** It takes with it whoever is close, its own included. */
  private burst(p: Player, killer: Player | null) {
    const { m } = this;
    const at = { x: p.x, y: p.y + 0.9, z: p.z };
    m.events.push({ type: 'explosion', at, radius: BURST.radius, weapon: 'burst' });
    for (const q of [...m.players]) {
      if (!q.alive || q.down > 0) continue;
      const c = chestAt(q);
      const l = Math.hypot(c.x - at.x, c.y - at.y, c.z - at.z);
      if (l > BURST.radius || !m.blastReaches(at, c)) continue;
      const k = 1 - l / BURST.radius;
      m.damage(q.foe ? killer : p, q, BURST.damage * (0.3 + 0.7 * k) * (q.foe ? 1.4 : 1), 'burst', false, c, { x: (c.x - at.x) / (l || 1), y: 0, z: (c.z - at.z) / (l || 1) });
    }
  }

  /** Paths take barricades into account, as if they were some metres longer. */
  wallsChanged() {
    const { nav } = this.m.prepared;
    this.field.toll.clear();
    for (const w of this.m.walls)
      for (let s = -w.half - 0.3; s <= w.half + 0.3; s += 0.15)
        for (const o of [-0.3, 0, 0.3]) {
          const n = nav.nearest({ x: w.x + Math.cos(w.yaw) * s - Math.sin(w.yaw) * o, y: w.y, z: w.z - Math.sin(w.yaw) * s - Math.cos(w.yaw) * o }, 0.3);
          if (n >= 0) this.field.toll.set(n, 1.5);
        }
  }
}
