import { ACTS, bossRound, BOSSES, BURST, FEATHER, FLASK, FOES, foeById, KIN, ROCK, roundPlan, SLAM, SPIT, STUFFING, VEIL, type FoeAct, type FoeKind, type FoeState } from './foes';
import { FlowField } from './flow';
import { GATE, GATE_ITEM, type GateDef } from './gates';
import type { PhraseId } from './chat';
import { chestAt, eyeAt, HEIGHT, idleInput, unseen, type Match, type Player } from './match';
import { burstAt, flame, puddle, toss, SHRUNK } from './havoc';
import { CRAZY } from './crazy';
import { boostById, BOOSTS, CRATE, DROP, noBoosts, POWER, POWERS, type BoostKind, type Boosts, type Crate, type Drop } from './powers';
import { carryOf, modsForSale, priceOf, weaponsForSale } from './shop';
import { buildById, BUILDS } from './turrets';
import type { Wall } from './walls';
import { AID, GIFTS, type Aid, type Gift } from './rides';
import { weaponById, type ProjectileSpec } from './weapons';
import type { BoxCollider, Vec3 } from './world';

/** What everybody knows about how the match against the undead is going. */
export interface HordeState {
  round: number;
  phase: 'break' | 'fight';
  /** Seconds to the next round, during the break. */
  left: number;
  /** Undead still to be beaten in this round. */
  foes: number;
  /** Seconds left of what somebody picked up, for everybody; what's lying around; and the crate, on the rounds it comes. */
  boosts: Boosts;
  drops: Drop[];
  crate: Crate | null;
  /** The box with reinforcements. */
  aid: Aid | null;
  /** Doors that are open, a bit for each, and whether the box that never leaves has already sold in this round. */
  gates: number;
  sold: boolean;
  /** Points people have put by for one another. */
  box: number;
}

export const freshHorde = (left = 0): HordeState => ({ round: 0, phase: 'break', left, foes: 0, boosts: noBoosts(), drops: [], crate: null, aid: null, gates: 0, sold: false, box: 0 });

/** Seconds before the first round, and between rounds. */
export const BREAKS = { first: 12, bosses: 25, next: 15 };
/** Seconds one lasts on the ground, those a mate needs to help, from how close, and the part of its health one gets up with. */
export const DOWN = { time: 20, help: 3.5, reach: 1.8, health: 0.5, alone: 3 };
export const POINTS = { start: 500, /** Enough for a good weapon: nothing small comes to earn them with. */ bosses: 2000, late: 300, damage: 0.5, head: 30, revive: 150, round: 100, perRound: 25 };
/** How high its hands get, from its feet: hiding on a crate isn't enough. */
const REACH_UP = 2.2;
const EGGS = 6;
/** Most undead there may be at once while trying things out. */
export const LAB_FOES = 12;
/** Seconds between one map of distances to people and the next. */
const FIELD_REST = 0.2;
/** How fast one goes up a wall, m/s. */
const UP = 2.1;
/** How hard they push those in the way when they come in, m/s. */
const SHOVE = 6;

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const flat = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.z - b.z);
const yawTo = (a: Vec3, b: Vec3) => Math.atan2(-(b.x - a.x), -(b.z - a.z));

/**
 * The undead and the rounds. Foes are bodies of the match like any other; this decides when they come
 * and moves them. It only runs where the match is decided: a client's copy gets the result.
 */
export class Horde {
  readonly state = freshHorde(BREAKS.first);
  /** Until something may fall again, and until bots look at what there is around. */
  private dropIn = 20;
  private errands = 3;
  readonly field: FlowField;
  private plan = roundPlan(1, 1);
  /** Still to come in this round, first one first. */
  private queue: FoeKind[] = [];
  private spawnIn = 0;
  private fieldIn = 0;
  private nextId = 1;
  /** Doors a bot has said it would open: which one, where from, and until when it tries. */
  private jobs = new Map<string, { gate: number; at: Vec3; until: number }>();
  /** Whose turn it is among the bosses. */
  private order = [...BOSSES];

  constructor(private m: Match) {
    this.field = new FlowField(m.prepared.nav);
    for (let i = this.order.length - 1; i > 0; i--) {
      const j = Math.floor(this.rnd * (i + 1));
      [this.order[i], this.order[j]] = [this.order[j]!, this.order[i]!];
    }
    if (m.mode.bosses) this.state.left = BREAKS.bosses;
    // Looked for now, and not in the middle of a round.
    if (!m.mode.lab) void m.prepared.nav.ledges;
  }

  private get rnd() {
    return this.m.rng.next();
  }
  private get foes() {
    return this.m.players.filter((p) => p.foe && p.alive);
  }
  /** Whom they go for: people on their feet, and the copies that deceive them. */
  private get prey() {
    return this.m.players.filter((p) => !p.foe && p.alive && p.down <= 0 && p.bot?.level !== 'dummy' && !unseen(p));
  }

  // ---------- rounds ----------
  tick(dt: number) {
    const { m, state } = this;
    if (m.mode.lab) {
      state.foes = this.foes.length;
      if (state.foes) this.field.advance(() => this.prey);
      return this.extras(dt);
    }
    // Nobody gets far in a fifth of a second, and it's the most expensive thing there is here.
    if (this.field.busy || !this.field.runs || (this.fieldIn -= dt) <= 0) {
      this.field.advance(() => this.prey);
      this.fieldIn = FIELD_REST;
    }
    this.mates(dt);
    if (m.over) return;
    this.extras(dt);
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
    if (m.mode.bosses) {
      const plan = (this.plan = bossRound(round, m.people.length, this.order));
      this.queue = [...plan.bosses];
      if (round === 1) for (const p of m.people) if (p.bot) this.shopping(p);
    } else {
      this.plan = roundPlan(round, m.people.length, this.order);
      this.queue = Array.from({ length: this.plan.count }, () => this.pick(round));
      if (this.plan.boss) this.queue.unshift(this.plan.boss);
    }
    const { plan } = this;
    Object.assign(state, { round, phase: 'fight', left: 0, foes: this.queue.length });
    this.spawnIn = 0.5;
    m.events.push({ type: 'round', round, boss: plan.boss });
  }
  private pick(round: number): FoeKind {
    const list = FOES.filter((f) => f.weight && round >= f.from && (!f.climbs || this.m.prepared.nav.ledges.length)).map((f) => ({ id: f.id, w: f.weight * (f.from > 1 ? 1 + 0.08 * (round - f.from) : 1) }));
    let r = this.rnd * list.reduce((n, f) => n + f.w, 0);
    return (list.find((f) => (r -= f.w) <= 0) ?? list[0]!).id;
  }
  private cleared() {
    const { m, state } = this;
    Object.assign(state, { phase: 'break', left: m.rules.rest, foes: 0, crate: null, aid: null, sold: false });
    m.events.push({ type: 'cleared', round: state.round });
    if (state.round + 1 >= CRATE.from && this.rnd < CRATE.chance) this.crate();
    if (!m.depot && state.round + 1 >= AID.from && this.rnd < AID.chance) this.aid();
    for (const p of m.people) {
      this.earn(p, POINTS.round + POINTS.perRound * state.round);
      if (!p.alive) m.spawn(p);
      else if (p.down > 0) this.getUp(p, null);
      if (p.bot) this.shopping(p);
    }
  }

  /** To try things out: one of them, in front of whoever asks for it. False: there are too many, or nowhere to put it. */
  summon(p: Player, kind: FoeKind): boolean {
    const { nav } = this.m.prepared;
    if (this.foes.length >= LAB_FOES) return false;
    for (const [far, off] of [[8, 0], [8, 0.5], [8, -0.5], [5, 0], [5, 1], [5, -1], [4, 2], [4, -2], [4, 3.1], [2, 0]] as const) {
      const n = nav.nearest({ x: p.x - Math.sin(p.yaw + off) * far, y: p.y, z: p.z - Math.cos(p.yaw + off) * far }, 1.2);
      const at = n >= 0 ? nav.nodes[n]! : null;
      if (!at || !nav.straight(p, at) || this.foes.some((f) => flat(f, at) < 0.7)) continue;
      this.bring(kind, at);
      this.m.events.push({ type: 'poof', at: { x: at.x, y: at.y + 1, z: at.z } });
      return true;
    }
    return false;
  }
  /** Takes them all away. */
  dismiss() {
    for (const p of this.foes) {
      this.m.events.push({ type: 'poof', at: chestAt(p) });
      p.alive = false;
      p.lasts = 0;
    }
  }

  /** Ends the round there is as if it had been won, whatever was still to come. */
  cutShort() {
    this.queue = [];
    this.dismiss();
  }

  earn(p: Player, points: number) {
    if (this.m.mode.lab) return;
    if (this.state.boosts.gold > 0) points *= 2;
    p.points += Math.round(points);
    p.score += Math.round(points);
  }

  // ---------- people ----------
  /** Those on the ground: helped by a mate, by themselves, or lost until the next round. */
  private mates(dt: number) {
    const { m } = this;
    const { people } = m;
    if (!people.length) return;
    const up = m.crew.filter((p) => p.alive && p.down <= 0 && !p.ride);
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
    if (p.powers.includes('laugh')) burstAt(this.m, p, 'laugh', { x: p.x, y: p.y + 0.8, z: p.z }, POWER.laugh.radius, POWER.laugh.damage);
  }
  private getUp(p: Player, by: Player | null) {
    Object.assign(p, { health: p.base * DOWN.health, down: 0, helped: 0, protectedFor: 1.5, sinceHurt: 0 });
    this.m.events.push({ type: 'up', player: p.id, by: by?.id ?? null });
  }

  /** What a bot does with its points between rounds. */
  private shopping(p: Player) {
    const { m } = this;
    const worth = (id: string) => priceOf(`w:${id}`) ?? 0;
    const best = Math.max(...p.weapons.map((w) => worth(w.id)));
    const spot = () => (p.weapons.length < carryOf(p) ? '' : `@${p.weapons.reduce((k, w, i) => (worth(w.id) < worth(p.weapons[k]!.id) ? i : k), 0)}`);
    // Saved up enough for a crazy one: whatever comes.
    const mad = CRAZY.filter((w) => !m.locked.has(w.id) && !w.crazy!.price && !p.weapons.some((x) => x.id === w.id));
    if (mad.length && !p.weapons.some((w) => weaponById(w.id).crazy)) m.buy(p, `w:${mad[Math.floor(this.rnd * mad.length)]!.id}${spot()}`);
    const better = weaponsForSale(m.locked).filter((w) => w.class !== 'launcher' && w.class !== 'sniper' && worth(w.id) > best && priceOf(`w:${w.id}`, p)! <= p.points);
    if (better.length) m.buy(p, `w:${better[better.length - 1 - Math.floor(this.rnd * Math.min(3, better.length))]!.id}${spot()}`);
    m.buy(p, 'ammo');
    if (p.armor < 50) m.buy(p, 'armor');
    const mods = modsForSale(m.weapon(p).state.id, m.locked);
    if (mods.length && p.points > 1200) m.buy(p, `m:${mods[Math.floor(this.rnd * mods.length)]!.id}`);
    // What keeps one alive goes first; the rest, as it comes.
    if (this.rnd < 0.6) {
      const powers = POWERS.filter((x) => !p.powers.includes(x.id) && !m.locked.has(x.id));
      const next = powers.find((x) => ['tough', 'hide', 'deft'].includes(x.id)) ?? powers[Math.floor(this.rnd * powers.length)];
      if (next && p.points > priceOf(next.id, p)! + 400) m.buy(p, next.id);
    }
  }

  // ---------- what falls, the crate and errands ----------
  private extras(dt: number) {
    const { m, state } = this;
    const { boosts } = state;
    for (const b of BOOSTS) boosts[b.id] = Math.max(0, boosts[b.id] - dt);
    this.dropIn -= dt;
    state.drops = state.drops.filter((d) => {
      if ((d.left -= dt) <= 0) return false;
      const by = m.crew.find((p) => p.alive && p.down <= 0 && flat(p, d) < DROP.reach && Math.abs(p.y - d.y) < 1.3);
      if (!by) return true;
      boosts[d.kind] = boostById(d.kind).time;
      m.events.push({ type: 'boost', kind: d.kind, player: by.id });
      return false;
    });
    for (const p of m.people) {
      if (!p.alive || p.down > 0) continue;
      if (p.sprinting && p.grounded && p.powers.includes('trail')) flame(m, p, 'trail', p, 3);
      for (const w of p.weapons) {
        if (!w.mods?.includes('bottomless')) continue;
        // The whole reserve in a minute and a half.
        const max = m.reserveOf(p, w);
        const rate = max / 90;
        if (w.reserve < max && Math.floor(m.time * rate) !== Math.floor((m.time - dt) * rate)) w.reserve++;
      }
    }
    if ((this.errands -= dt) > 0) return;
    this.errands = 1;
    for (const p of m.people) if (p.bot && p.alive && p.down <= 0) this.errand(p);
  }
  /** Bots buy from the crate next to them, and spend what they have left on a turret when there's a quiet moment. */
  private errand(p: Player) {
    const { m, state } = this;
    const job = this.jobs.get(p.id);
    if (job) {
      if (m.gates!.near(p, GATE.reach + 0.3)?.index === job.gate) m.buy(p, `${GATE_ITEM}${job.gate}`);
      if (m.gates!.isOpen(job.gate) || m.time > job.until) this.jobs.delete(p.id);
      // (What it has is for the door.)
      return;
    }
    if (state.crate && this.tempted(p) && flat(p, state.crate) < CRATE.reach) {
      const k = p.weapons.findIndex((w) => !weaponById(w.id).crazy);
      if (p.weapons.length >= carryOf(p) && k !== p.current && k >= 0) p.current = k;
      m.buy(p, 'x:crate');
    }
    const gate = m.gates && this.key() ? m.gates.near(p) : null;
    if (gate) m.buy(p, `${GATE_ITEM}${gate.index}`);
    const turrets = m.walls.filter((w) => w.kind && w.kind !== 'wall');
    if (state.phase !== 'break' || p.points < 3000 || turrets.length >= m.rules.turrets || turrets.some((w) => w.owner === p.id) || this.rnd > 0.3) return;
    const kinds = BUILDS.filter((b) => b.id !== 'wall' && b.price + 1000 < p.points);
    if (kinds.length) m.buy(p, kinds[Math.floor(this.rnd * kinds.length)]!.id);
  }
  /** Somebody asks for the closed door closest to them, between rounds. One bot that can pay for all of it goes; what's answered, and by whom. */
  fetch(by: Player): { id: string; phrase: PhraseId } | null {
    const { m, state, jobs } = this;
    const near = (to: Vec3) => (a: Player, b: Player) => flat(a, to) - flat(b, to);
    const bots = m.people.filter((p) => p.bot && p.bot.level !== 'dummy' && p.alive && p.down <= 0).sort(near(by));
    if (!m.gates || !bots.length) return null;
    const { id } = bots[0]!;
    const door = m.gates.closest(by);
    if (!door) return { id, phrase: 'gate-none' };
    if (state.phase !== 'break') return { id, phrase: 'gate-later' };
    for (const p of m.people) if (!bots.includes(p)) jobs.delete(p.id);
    const { gate, at } = door;
    const going = bots.find((p) => jobs.get(p.id)?.gate === gate.index);
    const p = going ?? bots.filter((q) => !jobs.has(q.id) && q.points >= gate.price).sort(near(at))[0];
    if (!p) return { id, phrase: 'gate-no' };
    jobs.set(p.id, { gate: gate.index, at, until: m.time + 45 });
    p.bot!.hurry();
    return { id: p.id, phrase: 'gate-yes' };
  }
  /** The door bots would pay for: the cheapest one within reach. None while somebody who knows what they want is standing. */
  private key(): GateDef | null {
    const { m } = this;
    if (!m.gates || m.people.some((p) => !p.bot && p.alive && p.down <= 0)) return null;
    return m.gates.list.filter((g) => !m.gates!.isOpen(g.index) && m.gates!.before(g.index)).sort((a, b) => a.price - b.price)[0] ?? null;
  }
  private tempted(p: Player) {
    const { crate } = this.state;
    return !!crate && p.points >= priceOf('x:crate', p)! && !p.weapons.some((w) => weaponById(w.id).crazy) && !this.m.locked.has(crate.weapon);
  }
  /** Where it has to be for the door it has said it would open. */
  job = (p: Player): Vec3 | null => this.jobs.get(p.id)?.at ?? null;
  /** Something worth walking to, for a bot. */
  lure(p: Player): Vec3 | null {
    const { crate, drops, phase } = this.state;
    const drop = drops.find((d) => flat(d, p) < 18 && Math.abs(d.y - p.y) < 2);
    if (drop) return { x: drop.x, y: drop.y, z: drop.z };
    const gate = phase === 'break' ? this.key() : null;
    if (gate && p.points >= gate.price + 500) return this.m.gates!.before(gate.index);
    return crate && phase === 'break' && this.tempted(p) ? { x: crate.x, y: crate.y, z: crate.z } : null;
  }
  /** Somewhere to leave a box: some steps away from people, and from the other box. */
  private spot(): Vec3 | null {
    const { m, state, field } = this;
    const { nav } = m.prepared;
    const other = state.crate ?? state.aid;
    let best: Vec3 | null = null;
    let score = Infinity;
    for (let i = 0; i < 30; i++) {
      const n = nav.mainNodes[Math.floor(this.rnd * nav.mainNodes.length)]!;
      const s = Math.abs(field.from(n) - 16) + (other && flat(other, nav.nodes[n]!) < 4 ? 50 : 0);
      if (best && !(s < score)) continue;
      best = nav.nodes[n]!;
      score = s;
    }
    return best;
  }
  /** The box with something to drive, or with somebody to help. */
  aid(gift?: Gift, at?: Vec3) {
    const { m, state } = this;
    const list = GIFTS.filter((g) => !m.locked.has(g.id) && (g.id !== 'squad' || m.hired.length <= AID.squad - AID.each));
    const best = at ?? this.spot();
    if (!best || !list.length) return;
    state.aid = { x: best.x, y: best.y, z: best.z, gift: gift ?? list[Math.floor(this.rnd * list.length)]!.id };
    m.events.push({ type: 'aid', at: { x: best.x, y: best.y, z: best.z } });
  }
  /** Leaves the crate somewhere one can walk to. */
  crate(weapon?: string, at?: Vec3) {
    const { m, state } = this;
    const list = CRAZY.filter((w) => !m.locked.has(w.id) && !w.crazy!.price);
    if (!list.length) return;
    const best = at ?? this.spot();
    if (!best) return;
    state.crate = { x: best.x, y: best.y, z: best.z, weapon: weapon ?? list[Math.floor(this.rnd * list.length)]!.id };
    m.events.push({ type: 'crate', at: { x: best.x, y: best.y, z: best.z } });
  }
  drop(kind: BoostKind, at: Vec3) {
    const y = this.m.world.groundHeight(at.x, at.z, at.y + 0.3);
    if (y === -Infinity) return;
    this.state.drops.push({ id: this.m.newId(), kind, x: at.x, y, z: at.z, left: DROP.wait });
    this.dropIn = DROP.every;
    this.m.events.push({ type: 'drop', kind, at: { x: at.x, y, z: at.z } });
  }

  // ---------- through the air ----------
  /** One comes to the ground: from high enough, it hurts, and more to those who weigh more. */
  landed(p: Player, speed: number) {
    const f = p.foe!;
    const d = foeById(f.kind);
    const by = this.m.player(f.tossedBy) ?? null;
    const own = d.jumps && !f.tossedBy;
    f.toss = 0;
    f.tossedBy = null;
    if (speed > 7 && !own) this.m.damage(by, p, (speed - 7) * 0.15 * f.max * (d.boss ? 0.15 : 1), 'fall', false, chestAt(p), { x: 0, y: -1, z: 0 }, true);
  }
  /** One that flies stops short: against something solid. */
  crash(p: Player, moved: number) {
    const f = p.foe!;
    const wanted = Math.hypot(p.vx, p.vz);
    if (wanted < 5 || moved > wanted * 0.35) return;
    f.toss = 0;
    const dir = { x: p.vx / wanted, y: 0, z: p.vz / wanted };
    p.vx *= -0.2;
    p.vz *= -0.2;
    this.m.events.push({ type: 'crash', at: chestAt(p) });
    this.m.damage(this.m.player(f.tossedBy) ?? null, p, wanted * 5, 'crash', false, chestAt(p), dir, true);
  }
  stomp(p: Player) {
    const { damage, radius } = POWER.stomp;
    this.m.events.push({ type: 'stomp', at: { x: p.x, y: p.y, z: p.z } });
    for (const q of this.foes) {
      const l = flat(p, q);
      if (l > radius || Math.abs(q.y - p.y) > 1.2) continue;
      const dir = { x: (q.x - p.x) / (l || 1), y: 0, z: (q.z - p.z) / (l || 1) };
      toss(q, dir, 5, 3, p, 0.5);
      this.m.damage(p, q, damage, 'stomp', false, chestAt(q), dir, true);
    }
  }
  punch(p: Player, q: Player, dir: Vec3) {
    const l = Math.hypot(dir.x, dir.z) || 1;
    toss(q, { x: dir.x / l, y: 0, z: dir.z / l }, 10, 3.5, p, 0.9);
  }
  /** The puppet, when they finish it off. */
  boom(w: Wall) {
    burstAt(this.m, this.m.player(w.owner) ?? null, 'bait', { x: w.x, y: w.y + 0.9, z: w.z }, 4.2, buildById('bait').damage);
  }
  /** Somebody walks over one of the small ones, and that's that. */
  private underfoot(p: Player): boolean {
    const q = this.m.crew.find((o) => {
      const l = flat(o, p);
      return o.alive && o.down <= 0 && l < 0.8 && Math.abs(o.y - p.y) < 0.9 && (o.vx * (p.x - o.x) + o.vz * (p.z - o.z)) / (l || 1) > 1.5;
    });
    if (!q) return false;
    this.m.events.push({ type: 'squash', at: { x: p.x, y: p.y, z: p.z } });
    this.m.damage(q, p, 1e4, 'squash', false, chestAt(p), { x: 0, y: -1, z: 0 });
    return !p.alive;
  }
  /** Frozen, dancing or in the air: it can't do anything about it. */
  private helpless(p: Player, f: FoeState, dt: number): boolean {
    const boss = !!foeById(f.kind).boss;
    if (this.state.boosts.party > 0 && !boss) f.dance = Math.max(f.dance, 0.2);
    const [frozen, dance, float, tossed] = [f.frozen > 0, f.dance > 0, f.float > 0, f.toss > 0 && !p.grounded];
    f.chill = Math.max(0, f.chill - 0.25 * dt);
    for (const k of ['frozen', 'cold', 'dance', 'float', 'toss', 'shrunk', 'veiled'] as const) f[k] = Math.max(0, f[k] - dt);
    if (!frozen && !dance && !float && !tossed) return false;
    if (f.act !== 'walk') this.act(f, 'walk');
    p.input.forward = p.input.right = 0;
    f.speed = 0;
    if (float) {
      // Up, a while there, and down all at once.
      p.grounded = false;
      p.vy = f.float > 0 ? Math.max(0, f.float - 0.7) * 2.6 + this.m.gravity * dt : -10;
    }
    if (dance && !frozen) p.input.yaw = wrap(p.yaw + dt * 5 * (p.id.charCodeAt(p.id.length - 1) % 2 ? 1 : -1));
    return true;
  }
  /** Where a jump would take a leaper right now: over a barricade, onto whoever is close, or up to where they are. */
  private jumpTo(p: Player, f: FoeState, t: Player | null): Vec3 | null {
    const { m } = this;
    if (!p.grounded || f.special > 0) return null;
    const wall = m.walls.find((w) => w.gap(p) < 1.1 && Math.cos(yawTo(p, w) - p.yaw) > 0.3);
    if (wall) {
      // To the other side, straight across.
      const n = { x: Math.sin(wall.yaw), z: Math.cos(wall.yaw) };
      const side = (p.x - wall.x) * n.x + (p.z - wall.z) * n.z;
      const go = -Math.sign(side || 1) * (Math.abs(side) + wall.deep + 0.9);
      const to = { x: p.x + n.x * go, y: p.y, z: p.z + n.z * go };
      const g = m.world.groundHeight(to.x, to.z, p.y + 0.5);
      if (Math.abs(g - p.y) < 1) return { ...to, y: g };
    }
    if (!t || !t.grounded) return null;
    const l = flat(p, t);
    if (l < 2.5 || l > 7.5 || t.y - p.y > 2.6 || t.y - p.y < -4 || !this.clear(p, t)) return null;
    return { x: t.x - ((t.x - p.x) / l) * 0.8, y: t.y, z: t.z - ((t.z - p.z) / l) * 0.8 };
  }

  /** A boss that fell into the sea comes back: it isn't got rid of that way. */
  surface(p: Player) {
    const at = this.wayIn();
    if (at) Object.assign(p, at, { vx: 0, vy: 0, vz: 0, grounded: true });
    if (at) Object.assign(p.foe!, { toss: 0, act: 'walk', t: 0 });
    else this.m.damage(null, p, 1e6, 'sea', false, { x: p.x, y: p.y, z: p.z }, { x: 0, y: -1, z: 0 });
  }

  // ---------- coming in ----------
  /** Somewhere they can walk from, not too close and out of everybody's sight. */
  private wayIn(): Vec3 | null {
    const { m, field } = this;
    const { nav } = m.prepared;
    const people = m.crew.filter((p) => p.alive);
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
    const max = Math.round(d.health * (d.boss || d.kin ? (0.55 + 0.45 * people) * (1 + 0.6 * plan.again) * Math.min(1.5, plan.health) : plan.health));
    Object.assign(p, { x: at.x, y: at.y, z: at.z, health: max, yaw: this.rnd * 6.28 });
    const near = this.prey[0];
    if (near) p.yaw = yawTo(p, near);
    p.input = { ...idleInput(), yaw: p.yaw };
    Object.assign(p.foe!, { max, pace: (d.boss || d.kin ? 1 + (plan.pace - 1) * 0.5 : plan.pace) * (0.88 + this.rnd * 0.24), force: plan.force, wait: 0.6, special: d.jumps || d.climbs ? 0.4 + this.rnd : 4 + this.rnd * 2, think: this.rnd * 0.1, hatch: 12 });
    return p;
  }

  // ---------- thinking ----------
  /** Decides what a foe does in this step: leaves it in its input. */
  think(p: Player, dt: number) {
    const { m } = this;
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
    p.size = d.size * (f.shrunk > 0 ? SHRUNK[d.boss ? 'boss' : 'size'] : 1);
    if (f.shrunk > 0 && !d.boss && this.underfoot(p)) return;
    if (this.helpless(p, f, dt)) {
      // Whatever stops its wings brings it down.
      f.aloft = false;
      return;
    }
    // Dazzled: they don't know where to go.
    if (p.blind > 0.4 && !d.boss) {
      this.act(f, 'walk');
      return;
    }
    const prey = this.m.player(f.target);
    const target = prey?.alive && prey.down <= 0 ? prey : null;
    if (d.flies) return this.fly(p, f, target, dt);
    if (f.act !== 'walk') {
      this.during(p, f, target, dt);
      if (f.t >= ACTS[f.act]) this.act(f, 'walk');
      return;
    }
    if ((f.think -= dt) <= 0) {
      f.think += 0.1;
      if (this.look(p, f)) return;
    }
    if (f.kind === 'chameleon' && target && f.special <= 0) this.vanish(p, f);
    if (target && this.special(p, f, target)) return;
    const near = target && Math.abs(target.y - p.y) < REACH_UP ? flat(p, target) : Infinity;
    if (near < d.reach && f.wait <= 0) {
      const way = this.reaches(p, target!);
      if (way) {
        f.wall = null;
        // Glass or a curtain in between: that goes first.
        f.pane = way === 'free' ? null : way.pane!;
        return this.act(f, 'hit');
      }
    }
    if (d.jumps) {
      const to = this.jumpTo(p, f, target);
      if (to) {
        f.to = to;
        f.special = 2.2 + this.rnd * 1.5;
        return this.act(f, 'leap');
      }
    }
    const wall = this.m.walls.find((w) => w.gap(p) < 0.5 && Math.cos(yawTo(p, w) - p.yaw) > 0.3);
    if (wall && f.wait <= 0) {
      f.wall = wall.id;
      return this.act(f, 'hit');
    }
    if (f.climb && !f.climb.path.length && flat(p, this.m.prepared.nav.nodes[f.climb.ledge.foot]!) < 0.3) return this.act(f, 'climb');
    if (!f.to) return;
    const l = flat(p, f.to);
    if (l > 0.05) this.turn(p, yawTo(p, f.to), dt, 7);
    if (l > 0.05 && f.wait <= 0) {
      const shut = m.world.paneAhead(p, (f.to.x - p.x) / l, (f.to.z - p.z) / l, Math.min(l, 0.75));
      if (shut && !m.shutPane(shut)) {
        f.wall = null;
        f.pane = shut.pane!;
        return this.act(f, 'hit');
      }
    }
    const hold = f.kind === 'spitter' && near < 7 && near > d.reach && this.clear(p, target!) ? 0 : 1;
    f.speed = d.speed * f.pace * (near < d.reach * 0.6 ? 0 : hold) * (f.shrunk > 0 ? SHRUNK.speed : 1);
    if (l > 0.12 && f.speed > 0) {
      // Straight to the point, whatever way it's still facing.
      const off = wrap(yawTo(p, f.to) - p.yaw);
      i.forward = Math.cos(off);
      i.right = -Math.sin(off);
    } else i.right = 0;
  }

  /** Now you see it… */
  private vanish(p: Player, f: FoeState) {
    f.special = VEIL.every;
    f.veiled = VEIL.time;
    this.m.events.push({ type: 'poof', at: chestAt(p) });
  }
  private act(f: FoeState, act: FoeAct) {
    if (act === 'hit') f.veiled = 0;
    Object.assign(f, { act, t: 0, done: false, thrown: 0 });
  }
  private turn(p: Player, yaw: number, dt: number, speed: number) {
    const a = wrap(yaw - p.yaw);
    p.input.yaw = wrap(p.yaw + Math.max(-speed * dt, Math.min(speed * dt, a)));
  }
  /** Nothing solid between two bodies. (What they throw breaks the panes on its way.) */
  private clear(p: Player, q: Player) {
    const { world } = this.m;
    return [chestAt, eyeAt].some((at) => world.sees(at(p), at(q)) && world.between(at(p), at(q)) !== null);
  }
  /** Whether a blow gets to somebody, or the pane or curtain that's in its way. */
  private reaches(p: Player, q: Player): BoxCollider | 'free' | null {
    const ways = [chestAt, eyeAt].map((at) => this.m.world.between(at(p), at(q)));
    if (ways.includes('free')) return 'free';
    return ways.find((w) => w && w !== 'free' && !this.m.shutPane(w)) ?? null;
  }
  private smash(p: Player, id: string, at?: Vec3) {
    const { m } = this;
    const [ux, uz] = [-Math.sin(p.yaw), -Math.cos(p.yaw)];
    if (m.world.breakPane(id)) m.events.push({ type: 'glass', id, at: at ?? { x: p.x + ux * 0.5, y: p.y + 0.9, z: p.z + uz * 0.5 }, dir: { x: ux, y: 0, z: uz } });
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
    // (Those that fly look for their way on the floor under them.)
    const feet = f.aloft ? { x: p.x, y: m.world.groundHeight(p.x, p.z, p.y + 0.3), z: p.z } : p;
    const way = field.ahead(feet);
    if (q && best < 6 && Math.abs(q.y - feet.y) < 0.6 && m.prepared.nav.straight(feet, q)) f.to = { x: q.x, y: q.y, z: q.z };
    else f.to = way?.to ?? (q && best < 10 ? { x: q.x, y: q.y, z: q.z } : f.to);
    if (foeById(f.kind).climbs) this.upTheWall(p, f, q ?? null, way?.left ?? Infinity);
    // A dancing puppet is worth going out of one's way.
    const bait = m.walls.find((w) => w.kind === 'bait' && w.gap(p) < buildById('bait').range && best > 2 && m.prepared.nav.straight(p, w));
    if (bait && !foeById(f.kind).boss) {
      f.to = { x: bait.x, y: bait.y, z: bait.z };
      f.target = null;
      f.climb = null;
    }
    // Not getting anywhere: it comes in by another place.
    const left = way ? Math.min(way.left, 999) : best;
    if (Math.abs(left - f.best) > 0.5) {
      f.best = left;
      f.idle = 0;
    } else f.idle += 0.1;
    const near = !!q && flat(p, q) < 2.5 && Math.abs(q.y - p.y) < REACH_UP;
    if (near || m.walls.some((w) => w.gap(p) < 0.6)) f.idle = 0;
    if (!q || f.idle < 8 || field.runs < 2) return false;
    if (f.idle < 16 && m.crew.some((o) => o.alive && m.world.sees(eyeAt(o), chestAt(p)))) return false;
    const at = this.wayIn();
    if (!at) return false;
    Object.assign(p, { x: at.x, y: at.y, z: at.z, vx: 0, vz: 0 });
    Object.assign(f, { idle: 0, to: null });
    return true;
  }

  /** Whether to go up some wall, and to where it starts. */
  private upTheWall(p: Player, f: FoeState, q: Player | null, left: number) {
    const { nav } = this.m.prepared;
    if (!q || q.y - p.y < 1.5) return void (f.climb = null);
    if (f.climb) {
      const { path, ledge } = f.climb;
      while (path[0] && flat(p, path[0]) < 0.3) path.shift();
      f.idle = 0;
      f.to = path[0] ?? nav.nodes[ledge.foot]!;
      if ((f.climb.left -= 0.1) <= 0) f.climb = null;
      return;
    }
    if (f.special > 0) return;
    f.special = 1.5;
    /** Metres of the whole way, being up already or going straight to the foot. */
    const list = nav.ledges
      .filter((l) => !nav.shut?.[l.foot] && !nav.shut?.[l.to])
      .map((ledge) => {
        const foot = nav.nodes[ledge.foot]!;
        return { ledge, rest: (ledge.y - foot.y) * 1.2 + this.field.from(ledge.to), near: Math.abs(foot.y - p.y) < 1.5 ? flat(p, foot) : Infinity };
      })
      .filter((x) => x.near + x.rest < left - 3)
      .sort((a, b) => a.near + a.rest - b.near - b.rest);
    for (const { ledge, rest } of list.slice(0, 3)) {
      const path = nav.path(p, nav.nodes[ledge.foot]!, undefined, false, false);
      if (!path) continue;
      const long = path.reduce((n, w, i) => n + flat(path[i - 1] ?? p, w), 0);
      if (long + rest > left - 3) continue;
      f.climb = { ledge, path, left: 4 + long };
      return;
    }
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
      case 'blight':
        if (f.special > 0 || Math.abs(t.y - p.y) > 5) return false;
        if (l < 4) return start('spill', 6);
        return l < 20 && this.clear(p, t) && start('douse', 4);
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
    if (f.act !== 'charge' && f.act !== 'stunned' && t && f.wall === null && !(f.act === 'hit' && f.pane) && f.act !== 'leap' && f.act !== 'climb') this.turn(p, yawTo(p, t), dt, f.act === 'windup' && f.t > 0.55 ? 0.6 : 5);
    f.speed = 0;
    switch (f.act) {
      case 'hit': {
        // It leans forward: walking backwards is enough for the slow ones.
        f.speed = d.speed * f.pace * 0.45;
        i.forward = t && f.wall === null && !f.pane && flat(p, t) > d.reach * 0.6 ? 1 : 0;
        if (!once(0.36)) return;
        f.wait = d.every - 0.36;
        if (f.pane) {
          this.smash(p, f.pane);
          f.pane = null;
          return;
        }
        if (f.wall !== null) {
          const w = m.walls.find((x) => x.id === f.wall);
          f.wall = null;
          if (w) m.hitWall(w, d.damage * f.force * (d.boss ? 4 : 1));
          return;
        }
        if (!t || flat(p, t) > d.reach + 0.3 || Math.abs(t.y - p.y) > REACH_UP || this.reaches(p, t) !== 'free') return;
        this.strike(p, t, d.damage * f.force, 'claw', d.boss ? 5 : 1.5);
        return;
      }
      case 'leap': {
        const to = f.to;
        if (!to) return this.act(f, 'walk');
        if (f.t < 0.35) return this.turn(p, yawTo(p, to), dt, 12);
        const l = flat(p, to);
        if (!f.done) {
          f.done = true;
          const up = Math.max(0, to.y - p.y) + 1.15;
          p.vy = Math.sqrt(2 * m.gravity * up);
          p.grounded = false;
          const time = (p.vy + Math.sqrt(Math.max(0, p.vy * p.vy - 2 * m.gravity * (to.y - p.y)))) / m.gravity;
          i.yaw = yawTo(p, to);
          f.from = { x: l / time, z: 0 };
          p.vx = (-Math.sin(i.yaw) * l) / time;
          p.vz = (-Math.cos(i.yaw) * l) / time;
          m.events.push({ type: 'jump', player: p.id, at: { x: p.x, y: p.y, z: p.z } });
        } else if (p.grounded) {
          // Straight into the blow.
          f.wait = Math.min(f.wait, 0.15);
          f.to = null;
          return this.act(f, 'walk');
        }
        f.speed = f.from.x;
        i.forward = 1;
        this.shove(p);
        return;
      }
      case 'climb':
        return this.climbing(p, f, dt);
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
        const shut = m.world.paneAhead(p, -Math.sin(p.yaw), -Math.cos(p.yaw), 0.8);
        if (shut && !m.shutPane(shut)) this.smash(p, shut.pane!);
        for (const q of this.prey)
          if (flat(p, q) < 1.35 && Math.abs(q.y - p.y) < 1.5 && this.reaches(p, q) === 'free') {
            this.strike(p, q, 52 * f.force, 'charge', 11);
            f.wait = 1.2;
            return this.act(f, 'walk');
          }
        // Head first into something: that's the moment.
        if (f.t > 0.3 && gone < 2.5 * dt) {
          m.events.push({ type: 'slam', at: { x: p.x, y: p.y, z: p.z }, radius: 1 });
          m.shatter({ x: p.x, y: p.y + 1.2, z: p.z }, 2.4, 130);
          this.act(f, 'stunned');
        }
        return;
      }
      case 'lay':
        if (once(0.9)) this.lay(p);
        return;
      case 'douse':
        // One where they're going, and the others where they could run away to.
        while (t && f.thrown < 3 && f.t > 0.35 + f.thrown * 0.2) {
          const a = f.thrown++ ? (f.thrown === 2 ? 1 : -1) * (1.1 + this.rnd * 0.5) : null;
          const back = yawTo(t, p);
          this.hurl(p, t, 'flask', FLASK, 0.6, a === null ? undefined : { x: -Math.sin(back + a) * 2.8, z: -Math.cos(back + a) * 2.8 });
        }
        return;
      case 'spill':
        if (!once(0.7)) return;
        m.events.push({ type: 'slam', at: { x: p.x, y: p.y, z: p.z }, radius: 1.5 });
        for (let k = 0; k < 6; k++) {
          const at = { x: p.x + Math.cos(k * 1.047) * 2.6, y: p.y + 0.4, z: p.z + Math.sin(k * 1.047) * 2.6 };
          if (m.world.sees({ x: p.x, y: p.y + 0.6, z: p.z }, at)) puddle(m, p.id, at);
        }
        return;
      case 'throw':
        if (once(0.62) && t) this.hurl(p, t, 'rock', ROCK, 0.5);
        return;
      case 'slam':
        if (!once(0.8)) return;
        m.events.push({ type: 'slam', at: { x: p.x, y: p.y, z: p.z }, radius: SLAM.radius });
        m.shatter({ x: p.x, y: p.y + 0.3, z: p.z }, SLAM.radius, 70);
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

  // ---------- on the wing ----------
  /** Up there it keeps its distance and throws feathers, until it comes down on somebody. If it misses, it stays on the floor for a moment. */
  private fly(p: Player, f: FoeState, t: Player | null, dt: number) {
    const { m } = this;
    const d = foeById(f.kind);
    if (f.act === 'stunned') {
      f.aloft = false;
      f.speed = 0;
      if (f.t < 1.9) return;
      this.act(f, 'walk');
    }
    f.aloft = true;
    p.grounded = false;
    const quick = f.pace * (f.cold > 0 ? 0.5 : 1) * (f.shrunk > 0 ? SHRUNK.speed : 1);
    // (Once it comes down, it doesn't change its mind.)
    if (f.act !== 'dive' && (f.think -= dt) <= 0) {
      f.think += 0.1;
      if (this.look(p, f)) return;
    }
    const l = t ? flat(p, t) : Infinity;
    const seen = !!t && this.clear(p, t);
    const roar = (act: FoeAct) => {
      this.act(f, act);
      m.events.push({ type: 'roar', player: p.id, at: eyeAt(p) });
    };
    if (f.act === 'dive') {
      if (f.t < 0.55) {
        // Up a little, looking at whoever it is: time to get out of the way.
        if (t) this.turn(p, yawTo(p, t), dt, 9);
        p.yaw = p.input.yaw;
        f.to = t ? { x: t.x, y: t.y, z: t.z } : f.to;
        return void this.glide(p, 0, 0.9, 0, dt);
      }
      const to = f.to ?? p;
      const [dx, dy, dz] = [to.x - p.x, to.y + 0.1 - p.y, to.z - p.z];
      const far = Math.hypot(dx, dy, dz) || 1;
      if (far > 0.4 && !f.done) {
        f.done = true;
        f.from = { x: dx / far, z: dz / far };
        f.best = dy / far;
      }
      const s = 14 * quick;
      const free = this.glide(p, f.from.x * s, f.best * s, f.from.z * s, dt);
      const hit = this.prey.find((q) => flat(p, q) < 1.25 && Math.abs(q.y - p.y) < 1.5 && this.reaches(p, q) === 'free');
      if (hit) {
        this.strike(p, hit, d.damage * 1.3 * f.force, 'swoop', 9);
        Object.assign(f, { special: 4, wait: 1.2, best: Infinity });
        return this.act(f, 'walk');
      }
      if (free && f.t < ACTS.dive) return;
      Object.assign(f, { special: 3.5, best: Infinity, aloft: false });
      m.events.push({ type: 'slam', at: { x: p.x, y: p.y, z: p.z }, radius: 1 });
      return this.act(f, 'stunned');
    }
    if (f.act === 'volley') {
      while (t && f.thrown < 3 && f.t > 0.3 + f.thrown * 0.17) {
        f.thrown++;
        this.hurl(p, t, 'feather', FEATHER, 0.35 * f.thrown);
      }
      if (f.t >= ACTS.volley) this.act(f, 'walk');
    } else if (seen && f.special <= 0 && l > 2.5 && l < 13 && Math.abs(t!.y - p.y) < 4) return roar('dive');
    else if (seen && f.wait <= 0 && l < 20) {
      f.wait = 2.6;
      this.act(f, 'volley');
    }
    if (t && (seen || l < 6)) this.turn(p, yawTo(p, t), dt, 6);
    else if (f.to) this.turn(p, yawTo(p, f.to), dt, 6);
    p.yaw = p.input.yaw;
    // Around them when it sees them; by where people walk when it doesn't.
    let [x, z] = [0, 0];
    if (seen && t) {
      const side = Math.sin(f.special * 0.9) > 0 ? 1 : -1;
      const [ux, uz] = [(t.x - p.x) / (l || 1), (t.z - p.z) / (l || 1)];
      const near = l > 8 ? 1 : l < 5 ? -0.8 : 0;
      [x, z] = [ux * near - uz * side * 0.6, uz * near + ux * side * 0.6];
    } else if (f.to) {
      const far = flat(p, f.to);
      if (far > 0.1) [x, z] = [(f.to.x - p.x) / far, (f.to.z - p.z) / far];
    }
    const s = d.speed * quick;
    this.glide(p, x * s, (this.height(p, x, z, f.to?.y ?? null) - p.y) * 3, z * s, dt);
  }
  /** How high to go: over people, under the roof, and lower to go through a door. */
  private height(p: Player, x: number, z: number, way: number | null): number {
    const { world } = this.m;
    const floor = world.groundHeight(p.x, p.z, p.y + 0.3);
    const tall = HEIGHT.stand + 0.05;
    let top = Math.min((floor === -Infinity ? p.y : floor) + 2.4, world.ceilingHeight(p.x, p.z, p.y + 0.9) - tall);
    if (way !== null) top = Math.max(top, Math.min(way + 0.3, world.ceilingHeight(p.x, p.z, p.y + 0.9) - tall));
    for (const k of [0.5, 1, 1.5]) {
      const [ax, az] = [p.x + x * k, p.z + z * k];
      const g = world.groundHeight(ax, az, p.y + 0.5);
      if (g !== -Infinity) top = Math.min(top, Math.max(g + 0.1, world.ceilingHeight(ax, az, g + 1) - tall));
    }
    return Math.max(top, floor === -Infinity ? top : floor + 0.1);
  }
  /** Moves a body through the air. False: something is in its way. */
  private glide(p: Player, vx: number, vy: number, vz: number, dt: number): boolean {
    const { world } = this.m;
    vy = Math.max(-14, Math.min(3.5, vy));
    const n = Math.max(1, Math.ceil((Math.hypot(vx, vz) * dt) / 0.1));
    const [x0, z0] = [p.x, p.z];
    let free = true;
    for (let s = 0; s < n; s++) {
      const [x, z] = [p.x + (vx * dt) / n, p.z + (vz * dt) / n];
      const q = world.resolve(x, z, p.y + 0.3, p.y + HEIGHT.stand - 0.05);
      if (q.hit) free = false;
      if (this.m.shut({ x: q.x, y: p.y, z: q.z })) break;
      if (Math.hypot(q.x - x, q.z - z) > 0.25) break;
      p.x = q.x;
      p.z = q.z;
    }
    const y = p.y + vy * dt;
    const floor = world.groundHeight(p.x, p.z, p.y + 0.35);
    const top = world.ceilingHeight(p.x, p.z, p.y + 0.9) - HEIGHT.stand;
    p.y = Math.max(floor === -Infinity ? 0 : floor, vy > 0 ? Math.max(p.y, Math.min(y, top)) : y);
    if (vy < -1 && p.y > y + 1e-4) free = false;
    Object.assign(p, { vx: (p.x - x0) / dt, vy: 0, vz: (p.z - z0) / dt });
    return free;
  }

  /** Up, and then across. Its body goes by where a walking one couldn't: nothing else moves it meanwhile. */
  private climbing(p: Player, f: FoeState, dt: number) {
    const { m } = this;
    const { nodes } = m.prepared.nav;
    if (!f.climb) return this.act(f, 'walk');
    const { ledge } = f.climb;
    const [foot, to] = [nodes[ledge.foot]!, nodes[ledge.to]!];
    p.vx = p.vy = p.vz = 0;
    p.grounded = false;
    p.yaw = p.input.yaw = yawTo(foot, to);
    if (p.y < ledge.y && !f.done) {
      const pull = Math.min(1, dt * 6);
      p.x += (foot.x - p.x) * pull;
      p.z += (foot.z - p.z) * pull;
      p.y = Math.min(ledge.y, p.y + UP * f.pace * (f.shrunk > 0 ? SHRUNK.speed : 1) * dt);
      return;
    }
    if (!f.done) {
      f.done = true;
      if (ledge.pane) this.smash(p, ledge.pane, { x: (foot.x + to.x) / 2, y: ledge.y + 0.5, z: (foot.z + to.z) / 2 });
    }
    this.shove(p);
    const l = flat(p, to);
    const step = Math.min(l, 1.9 * dt);
    if (l > 0.02) {
      p.x += ((to.x - p.x) / l) * step;
      p.z += ((to.z - p.z) / l) * step;
      return;
    }
    // From the sill it drops to the floor by itself.
    Object.assign(f, { climb: null, to: null, special: 1.5 });
    this.act(f, 'walk');
  }
  /** It's coming in, by a window or through the air: whoever is in the way is thrown back, and so are panes. */
  private shove(p: Player) {
    const { m } = this;
    const [ux, uz] = [-Math.sin(p.yaw), -Math.cos(p.yaw)];
    const pane = m.world.raycast({ x: p.x, y: p.y + 0.9, z: p.z }, { x: ux, y: 0, z: uz }, 0.7, 'shot', (b) => !b.pane)?.box?.pane;
    if (pane) this.smash(p, pane);
    for (const q of m.crew) {
      const [dx, dz] = [q.x - p.x, q.z - p.z];
      if (!q.alive || Math.hypot(dx, dz) > 1 || Math.abs(q.y - p.y) > 1.5 || dx * ux + dz * uz < -0.1) continue;
      // Out of its way, and to the side they're already on.
      const side = Math.sign(dx * uz - dz * ux) || 1;
      q.vx = ux * SHOVE + uz * side * SHOVE * 0.4;
      q.vz = uz * SHOVE - ux * side * SHOVE * 0.4;
      if (q.grounded) q.vy = 2;
      q.grounded = false;
    }
  }
  /** A good blow, and it lets go. */
  private shaken(f: FoeState, amount: number, blast: boolean) {
    if (f.act !== 'climb' || (!blast && amount < 45)) return;
    f.climb = null;
    this.act(f, 'walk');
  }

  private strike(p: Player, t: Player, damage: number, weapon: string, push: number) {
    const l = flat(p, t) || 1;
    const dir = { x: (t.x - p.x) / l, y: 0, z: (t.z - p.z) / l };
    t.vx += dir.x * push;
    t.vz += dir.z * push;
    this.m.damage(p, t, damage * (p.foe!.shrunk > 0 ? SHRUNK.force : 1), weapon, false, chestAt(t), dir);
    if (t.alive && t.down <= 0 && !t.decoyOf && t.protectedFor <= 0) {
      // The one with three heads takes turns.
      const { kind } = p.foe!;
      const as = kind === 'chimera' ? KIN[Math.floor(this.rnd * KIN.length)] : kind;
      if (as === 'cinder') Object.assign(t, { burn: Math.max(t.burn, 3), harmBy: p.id });
      else if (as === 'venom') Object.assign(t, { poison: Math.max(t.poison, 5), harmBy: p.id });
      else if (as === 'jolt') {
        this.m.events.push({ type: 'arc', from: chestAt(p), to: [chestAt(t)] });
        Object.assign(t, { blind: Math.max(t.blind, 0.9), slow: Math.max(t.slow, 2) });
      }
    }
    if (t.powers.includes('thorns') && !t.decoyOf) {
      this.m.events.push({ type: 'arc', from: chestAt(t), to: [chestAt(p)] });
      toss(p, { x: -dir.x, y: 0, z: -dir.z }, 9, 3.5, t, 0.8);
      this.m.damage(t, p, POWER.thorns, 'thorns', false, chestAt(p), { x: -dir.x, y: 0, z: -dir.z }, true);
    }
  }
  /** Throws something to where somebody is going to be. */
  private hurl(p: Player, t: Player, weapon: string, spec: ProjectileSpec, lead: number, off = { x: 0, z: 0 }) {
    const from = eyeAt(p);
    const time = Math.hypot(t.x - from.x, t.z - from.z) / spec.speed;
    const to = { x: t.x + off.x + t.vx * time * lead, y: chestAt(t).y - 0.3 + 0.5 * spec.gravity * time * time, z: t.z + off.z + t.vz * time * lead };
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
    this.shaken(f, amount, blast);
    f.veiled = 0;
    // Ice breaks easily, unless it's more ice.
    if (f.frozen > 0 && weapon !== 'ventisca') return amount * 2.2;
    if (f.act === 'stunned') return amount * 1.6;
    if (f.shrunk > 0) return amount * (foeById(f.kind).boss ? 1.3 : SHRUNK.frail);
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
    if (f.kind !== 'egg' && !this.m.mode.lab && this.dropIn <= 0 && !this.state.drops.length && this.rnd < DROP.chance) this.drop(BOOSTS[Math.floor(this.rnd * BOOSTS.length)]!.id, p);
    if (f.kind === 'chimera') this.split(p, KIN, 1.4);
    if (f.kind === 'stuffed' && this.foes.length < STUFFING.most) this.split(p, Array(STUFFING.count).fill('mini'), 0.8);
    if (f.kind !== 'bloater') return;
    f.killer = by?.id ?? null;
    this.act(f, 'fuse');
  }

  /** Several out of one, around where it was. */
  private split(p: Player, kinds: readonly FoeKind[], apart: number) {
    const { nav } = this.m.prepared;
    this.m.events.push({ type: 'poof', at: chestAt(p) });
    kinds.forEach((kind, i) => {
      const a = p.yaw + (i * Math.PI * 2) / kinds.length;
      const near = nav.nodes[nav.nearest({ x: p.x + Math.cos(a) * apart, y: p.y, z: p.z + Math.sin(a) * apart }, 1)];
      const at = near && this.m.world.sees(chestAt(p), { x: near.x, y: near.y + 1, z: near.z }) ? near : p;
      // Not from thin air, if it was in the middle of a jump.
      this.bring(kind, { x: at.x, y: at.y, z: at.z }).grounded = p.grounded || at !== p;
    });
  }

  /** What's left of one: true, nothing any more. */
  remains(p: Player, dt: number): boolean {
    const f = p.foe!;
    f.t += dt;
    // Nothing holds it up there any more.
    const floor = f.aloft ? this.m.world.groundHeight(p.x, p.z, p.y + 0.3) : -Infinity;
    if (floor !== -Infinity) p.y = Math.max(floor, p.y - 9 * dt);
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
