import { CRAZY_LADDER } from './crazy';
import { forwardOf, MAX_ARMOR, type Match, type Player } from './match';
import { fullHealth } from './powers';
import { Rng } from './rng';
import { spotToWorld } from './rooms';
import { cleanMods, modsFor, weaponWith } from './mods';
import { THROWABLES, weaponById, type WeaponClass } from './weapons';
import { STEP, type Vec3 } from './world';

/**
 * The hunger games: everybody starts around the middle with a pistol and looks for the rest. One life each,
 * and a ring that closes from a certain moment on. The last one standing wins.
 */
export const ARENA = {
  /** Seconds still at the start, and then of truce: nobody can be hurt, but for those in the middle, by half and among themselves. */
  count: 5, peace: 20, soft: 0.5,
  /** In the middle there's the same weapon for everybody, one each: seconds it's there, and on how many stands. */
  offer: 10, stands: 8,
  /** Without a first aid kit, health only comes back up to here. */
  regen: 50,
  /** From how far a chest is opened, and things are picked up by walking over them. */
  reach: 1.8, grab: 1,
  /** Weapons one can carry. */
  slots: 3,
  /** Chests: how many, how far from each other and from the middle, and how many of them under a roof. */
  chests: 40, gap: 7, clear: 18, indoors: 0.6,
  /** Deliveries: seconds from the start, and how long they take to come down. */
  supplies: [180, 300], fall: 6,
  heal: 50, vest: 50,
} as const;

/** What comes out of where. Everybody starts with the basic one, which isn't worth leaving behind. */
export const ARENA_LOOT: Record<'usual' | 'good' | 'offer' | 'best', readonly string[]> & { basic: string } = {
  basic: 'pistol',
  usual: ['revolver', 'grillo', 'tordo', 'urraca', 'perdigon', 'smg', 'tabano', 'mochuelo', 'erizo', 'vencejo', 'shotgun', 'bisagra', 'postigo'],
  good: ['rifle', 'bora', 'terral', 'levante', 'zorzal', 'aldaba', 'cerrojo', 'vigia', 'susurro', 'lechuza', 'tirachinas'],
  /** What the middle offers everybody: nothing that takes learning. */
  offer: ['rifle', 'bora', 'terral', 'levante', 'zorzal'],
  best: ['galerna', 'siroco', 'lmg', 'martinete', 'fragua', 'sniper', 'faro', 'grenade-launcher', 'rocket-launcher'],
};

/** The ring, stage by stage: seconds it waits, seconds it takes, what's left of the first radius, and what being outside costs per second. */
export const STAGES = [
  { wait: 180, close: 45, left: 0.6, hurt: 2 },
  { wait: 60, close: 45, left: 0.34, hurt: 3 },
  { wait: 50, close: 40, left: 0.17, hurt: 5 },
  { wait: 40, close: 35, left: 0.07, hurt: 8 },
  { wait: 30, close: 30, left: 0, hurt: 14 },
] as const;

export interface Circle {
  x: number;
  z: number;
  r: number;
}
/** What everybody knows about how it's going. */
export interface ArenaState {
  phase: 'ready' | 'peace' | 'open';
  /** Seconds left of it, until it's open. */
  left: number;
  alive: number;
  total: number;
  /** Where it's safe now, where it will be, and whether it's on its way; `timer`: seconds left of the wait or the way. */
  ring: Circle;
  next: Circle | null;
  closing: boolean;
  timer: number;
  hurt: number;
  /** The whole map, for the little drawing of it. */
  whole: Circle;
  /** What counts as the middle during the truce, and the weapon there is for everybody while it lasts. */
  core: Circle;
  offer: string | null;
  /** Those who have fallen, in order. */
  out: string[];
  won: string | null;
}
const nowhere = (): Circle => ({ x: 0, z: 0, r: 1e4 });
export const freshArena = (): ArenaState => ({ phase: 'ready', left: ARENA.count, alive: 0, total: 0, ring: nowhere(), next: null, closing: false, timer: 0, hurt: 0, whole: nowhere(), core: { x: 0, z: 0, r: 0 }, offer: null, out: [], won: null });

export const inCore = (a: ArenaState, p: { x: number; z: number }) => Math.hypot(p.x - a.core.x, p.z - a.core.z) < a.core.r;
/** How much of a blow gets through, 0…1. During the truce, only between two who are both in the middle: nobody shoots from where they can't be hurt. */
export const lets = (a: ArenaState, by: { x: number; z: number } | null, to: { x: number; z: number }) => (a.phase === 'open' ? 1 : a.phase === 'peace' && by && inCore(a, by) && inCore(a, to) ? ARENA.soft : 0);

/** What can be found. The order matters for the network. */
export const LOOT = ['chest', 'prize', 'weapon', 'health', 'armor', 'ammo', 'nade', 'offer'] as const;
export type LootKind = (typeof LOOT)[number];
export interface Loot extends Vec3 {
  id: number;
  kind: LootKind;
  yaw: number;
  /** Chests stay there once empty. */
  open: boolean;
  /** Match time when a delivery touches the ground. */
  due: number;
  weapon?: string;
  mods?: string[];
  mag?: number;
  reserve?: number;
  amount?: number;
}
export const isChest = (l: Loot) => l.kind === 'chest' || l.kind === 'prize';

/** How good a weapon is to have: bots go by this, and nobody else. */
const WORTH: Record<WeaponClass, number> = { pistol: 1, launcher: 2.5, shotgun: 3, smg: 3.4, sniper: 3.6, lmg: 4, rifle: 4.2 };
export const worthOf = (id: string) => (id === ARENA_LOOT.basic ? 0 : WORTH[weaponById(id).class] + (weaponById(id).crazy ? -0.5 : 0));

/** What the "use" button does with what's on the ground: open a chest or, with full hands, change the weapon one holds for that one. */
export function lootBy(m: Match, p: Player): Loot | null {
  if (!m.arena || m.calm || m.arena.phase === 'ready' || !p.alive) return null;
  let best: Loot | null = null;
  let near = Infinity;
  const full = p.weapons.filter(Boolean).length >= ARENA.slots;
  for (const l of m.loot) {
    if (isChest(l) ? l.open || l.due > m.time : l.kind !== 'weapon' || !full || p.weapons.some((w) => w?.id === l.weapon)) continue;
    if (Math.abs(l.y - p.y) > 1.3) continue;
    const d = Math.hypot(l.x - p.x, l.z - p.z);
    // (With two at hand, the one in front.)
    const f = forwardOf(p.yaw, 0);
    const ahead = ((l.x - p.x) * f.x + (l.z - p.z) * f.z) / (d || 1);
    const score = d - ahead * 0.5;
    if (d < ARENA.reach && score < near) [best, near] = [l, score];
  }
  return best;
}

/** Runs it. A client's copy has the state and the loot, but not this. */
export class Arena {
  readonly state = freshArena();
  private rng: Rng;
  private seats: { at: Vec3; yaw: number }[];
  private seated = new Map<string, number>();
  private middle: Vec3;
  private stage = 0;
  private from: Circle;
  /** Seconds since everybody could move, and until the next harm of the ring. */
  private clock = 0;
  private bite = 1;
  private supplies = 0;
  /** The ring, and the truce while there's the weapon of the middle, stay as they are: a lesson moves them when it suits. */
  paused = false;
  /** Small maps go faster. */
  private pace: number;

  constructor(private m: Match) {
    this.rng = new Rng(m.seed + 104729);
    const { map, nav, spots } = m.prepared;
    const all = spots.length ? spots : nav.mainNodes.map((i) => nav.nodes[i]!);
    const [x0, x1] = [Math.min(...lowHigh(all, 'x')), Math.max(...lowHigh(all, 'x'))];
    const [z0, z1] = [Math.min(...lowHigh(all, 'z')), Math.max(...lowHigh(all, 'z'))];
    const c = { x: (x0 + x1) / 2, z: (z0 + z1) / 2 };
    const whole: Circle = { ...c, r: all.reduce((r, p) => Math.max(r, Math.hypot(p.x - c.x, p.z - c.z)), 0) + 3 };
    this.pace = Math.min(1, Math.max(0.45, whole.r / 75));
    const s = this.state;
    s.whole = whole;
    s.ring = this.from = { ...whole };
    this.plan();

    const plaza = map.arena;
    this.middle = plaza ? spotToWorld(map.plan, { p: plaza.p, level: null }) : closest(all.filter((p) => Math.abs(p.y) < 1.5), { ...c, y: 0 }) ?? all[0]!;
    this.seats = plaza ? this.circle(plaza.r) : map.spawns.map((q) => spotToWorld(map.plan, q)).filter((p) => nav.reachable(p)).map((at) => ({ at: { ...nav.nodes[nav.nearest(at, 0.7)]! }, yaw: this.facing(at) }));
    if (!this.seats.length) this.seats = [{ at: { ...this.middle }, yaw: 0 }];
    shuffle(this.seats, this.rng);
    s.core = { x: this.middle.x, z: this.middle.z, r: plaza ? plaza.r * 0.8 : 8 };
    this.feast();
    this.hide(all);
  }

  get open() {
    return this.state.phase === 'open';
  }

  // ---------- the start ----------
  private facing = (p: Vec3) => Math.atan2(-(this.middle.x - p.x), -(this.middle.z - p.z));
  /** Places all around the middle, looking at it. */
  private circle(r: number) {
    const { nav } = this.m.prepared;
    const out: { at: Vec3; yaw: number }[] = [];
    for (let i = 0; i < 16; i++) {
      const a = ((i + 0.5) / 16) * Math.PI * 2;
      const n = nav.nearest({ x: this.middle.x + Math.cos(a) * r, y: this.middle.y, z: this.middle.z + Math.sin(a) * r }, 2.5);
      if (n < 0) continue;
      const at = { ...nav.nodes[n]! };
      out.push({ at, yaw: this.facing(at) });
    }
    return out;
  }
  /** Where somebody starts: always the same place. */
  seat(p: Player) {
    let n = this.seated.get(p.id);
    if (n === undefined) {
      const taken = new Set(this.seated.values());
      n = this.seats.findIndex((_, i) => !taken.has(i));
      if (n < 0) n = Math.floor(this.rng.next() * this.seats.length);
      this.seated.set(p.id, n);
    }
    return this.seats[n]!;
  }
  /** Too late to come in: only to watch. */
  get late() {
    return this.state.phase !== 'ready';
  }

  // ---------- loot ----------
  private add(l: Omit<Loot, 'id' | 'yaw' | 'open' | 'due'> & Partial<Loot>): Loot {
    const made: Loot = { yaw: this.rng.next() * Math.PI * 2, open: false, due: 0, ...l, id: this.m.newId() };
    this.m.loot.push(made);
    this.m.lootAt++;
    return made;
  }
  private drop(l: Loot) {
    this.m.loot.splice(this.m.loot.indexOf(l), 1);
    this.m.lootAt++;
  }
  private pick<T>(list: readonly T[]): T {
    return list[Math.floor(this.rng.next() * list.length)]!;
  }
  /** A weapon out of a list, with little ammunition besides its magazine. */
  private arm(ids: readonly string[], mods = 0) {
    const free = ids.filter((id) => !this.m.locked.has(id));
    const id = this.pick(free.length ? free : [ARENA_LOOT.basic]);
    const own = this.mods(id, mods);
    const def = weaponWith(id, own);
    return { kind: 'weapon' as const, weapon: id, mods: own, mag: def.mag, reserve: Math.min(def.reserve, Math.max(def.mag, Math.ceil((def.reserve * this.m.rules.ammo) / 300))) };
  }
  private mods(id: string, n: number): string[] {
    const fits = modsFor(id).filter((x) => !this.m.locked.has(x.id));
    return fits.length ? cleanMods(id, Array.from({ length: n }, () => this.pick(fits).id), this.m.locked) : [];
  }
  /** On the ground around a point, where there's room. */
  private around(c: Vec3, r: number, a: number): Vec3 {
    const { world, prepared } = this.m;
    const q = world.resolve(c.x + Math.cos(a) * r, c.z + Math.sin(a) * r, c.y + STEP, c.y + 1.2, 0.25);
    const y = world.groundHeight(q.x, q.z, c.y + STEP);
    if (Math.abs(y - c.y) < 0.6 && world.sees({ x: c.x, y: c.y + 0.6, z: c.z }, { x: q.x, y: y + 0.6, z: q.z })) return { x: q.x, y, z: q.z };
    const n = prepared.nav.nearest(c, 2);
    return n < 0 ? { x: c.x, y: c.y, z: c.z } : { ...prepared.nav.nodes[n]! };
  }
  private feast() {
    const n = ARENA.stands;
    const { weapon, mods, mag, reserve } = this.arm(ARENA_LOOT.offer);
    this.state.offer = weapon;
    for (let i = 0; i < n; i++) this.add({ kind: 'offer', weapon, mods, mag, reserve, ...this.around(this.middle, 3.2, (i / n) * Math.PI * 2) });
    (['armor', 'health', 'ammo', 'armor', 'nade', 'ammo'] as const).forEach((kind, i) => this.add({ kind, ...this.around(this.middle, 4.4, ((i + 0.5) / 6) * Math.PI * 2) }));
  }
  /** Back from the fallen: only in a lesson. */
  raise(p: Player) {
    this.state.out = this.state.out.filter((id) => id !== p.id);
    this.m.spawn(p);
  }
  /** Chests in other places every match: most of them indoors, and never together. */
  private hide(all: readonly Vec3[]) {
    const { world } = this.m;
    const far = all.filter((p) => Math.hypot(p.x - this.middle.x, p.z - this.middle.z) > Math.min(ARENA.clear, this.state.whole.r * 0.3));
    const roofed = far.filter((p) => world.ceilingHeight(p.x, p.z, p.y + 1) < p.y + 12);
    const open = far.filter((p) => !roofed.includes(p));
    const put: Vec3[] = [];
    const want = Math.min(ARENA.chests, Math.max(8, Math.round(all.length / 220)));
    for (let gap: number = ARENA.gap; gap > 1.5 && put.length < want; gap *= 0.75)
      for (let k = 0; k < 400 && put.length < want; k++) {
        const list = this.rng.next() < ARENA.indoors && roofed.length ? roofed : open.length ? open : roofed;
        if (!list.length) break;
        const p = this.pick(list);
        if (put.some((q) => Math.hypot(q.x - p.x, q.z - p.z) + Math.abs(q.y - p.y) * 2 < gap)) continue;
        put.push(p);
        this.add({ kind: 'chest', x: p.x, y: p.y, z: p.z });
      }
  }
  private unpack(l: Loot, towards: Vec3) {
    const prize = l.kind === 'prize';
    const r = this.rng.next();
    const list: (Omit<Loot, 'id' | 'yaw' | 'open' | 'due' | keyof Vec3>)[] = prize
      ? [this.arm(this.rng.next() < 0.5 ? CRAZY_LADDER.filter((id) => !this.m.locked.has(id)).concat(this.m.locked.has(CRAZY_LADDER[0]!) ? ARENA_LOOT.best : []) : ARENA_LOOT.best, 2), { kind: 'armor', amount: MAX_ARMOR }, { kind: 'health' }, { kind: 'ammo' }]
      : [r < 0.04 && !this.m.locked.has(CRAZY_LADDER[0]!) ? this.arm(CRAZY_LADDER) : this.arm(r < 0.34 ? ARENA_LOOT.good : ARENA_LOOT.usual, r < 0.34 ? 1 : 0), ...[0, 1].map(() => ({ kind: this.extra() }))];
    const a = Math.atan2(towards.z - l.z, towards.x - l.x);
    list.forEach((x, i) => this.add({ ...x, ...this.around(l, 0.95, a + (i - (list.length - 1) / 2) * 0.85) }));
  }
  private extra(): LootKind {
    const r = this.rng.next();
    return r < 0.38 ? 'ammo' : r < 0.68 ? 'health' : r < 0.88 ? 'armor' : 'nade';
  }

  /** The "use" button on something on the ground. */
  use(p: Player, l: Loot) {
    const { m } = this;
    if (isChest(l)) {
      l.open = true;
      this.opened.set(p.id, (this.opened.get(p.id) ?? 0) + 1);
      m.lootAt++;
      m.events.push({ type: 'open', player: p.id, at: { x: l.x, y: l.y + 0.4, z: l.z }, prize: l.kind === 'prize' });
      this.unpack(l, p);
      return;
    }
    const old = p.weapons[p.current]!;
    this.hold(p, p.current, l);
    this.add({ kind: 'weapon', weapon: old.id, mods: old.mods, mag: old.mag, reserve: old.reserve, ...this.around(p, 0.9, this.rng.next() * Math.PI * 2) });
  }
  private hold(p: Player, slot: number, l: Loot) {
    p.weapons[slot] = { id: l.weapon!, mag: l.mag ?? 0, reserve: l.reserve ?? 0, ...(l.mods?.length ? { mods: l.mods } : {}) };
    Object.assign(p, { current: slot, reloading: 0, burst: 0, swapping: 0.45 });
    this.took(p, l);
  }
  private took(p: Player, l: Loot) {
    this.drop(l);
    this.m.events.push({ type: 'pickup', player: p.id, id: String(l.id), kind: l.kind === 'nade' ? 'ammo' : (l.kind as 'weapon'), weapon: l.weapon });
  }
  /** Who already has theirs of the one there is for everybody. */
  private served = new Set<string>();
  /** Whether that weapon is still there for somebody. */
  awaits = (p: Player) => !!this.state.offer && !this.served.has(p.id);
  private give(p: Player, l: Loot) {
    if (!this.awaits(p) || p.weapons.filter(Boolean).length >= ARENA.slots) return;
    this.served.add(p.id);
    p.weapons.push({ id: l.weapon!, mag: l.mag!, reserve: l.reserve!, ...(l.mods?.length ? { mods: l.mods } : {}) });
    Object.assign(p, { current: p.weapons.length - 1, reloading: 0, burst: 0, swapping: 0.45 });
    this.m.events.push({ type: 'pickup', player: p.id, id: String(l.id), kind: 'weapon', weapon: l.weapon });
  }
  withdraw() {
    this.state.offer = null;
    for (const l of this.m.loot.filter((x) => x.kind === 'offer')) this.drop(l);
  }
  /** What one takes by walking over it. */
  collect(p: Player) {
    const { m } = this;
    for (const l of [...m.loot]) {
      if (isChest(l) || Math.abs(l.y - p.y) > 1.2 || Math.hypot(l.x - p.x, l.z - p.z) > ARENA.grab) continue;
      if (l.kind === 'offer') this.give(p, l);
      else if (l.kind === 'weapon') {
        const have = p.weapons.find((w) => w?.id === l.weapon);
        if (have) {
          const most = m.reserveOf(p, have);
          const inside = (l.mag ?? 0) + (l.reserve ?? 0);
          if (!inside || have.reserve >= most) continue;
          have.reserve = Math.min(most, have.reserve + inside);
          this.took(p, l);
        } else if (p.weapons.filter(Boolean).length < ARENA.slots) {
          const slot = p.weapons.length;
          // It stays in the hands of whoever had nothing better.
          const better = worthOf(l.weapon!) > worthOf(p.weapons[p.current]!.id) && p.cooldown <= 0;
          const { current, swapping, reloading } = p;
          this.hold(p, slot, l);
          if (!better) Object.assign(p, { current, swapping, reloading });
        }
      } else if (l.kind === 'health') {
        const full = fullHealth(p);
        if (p.health >= full) continue;
        p.health = Math.min(full, p.health + ARENA.heal);
        this.took(p, l);
      } else if (l.kind === 'armor') {
        if (p.armor >= MAX_ARMOR) continue;
        p.armor = Math.min(MAX_ARMOR, p.armor + (l.amount ?? ARENA.vest));
        this.took(p, l);
      } else if (l.kind === 'ammo') {
        let used = false;
        for (const w of p.weapons) {
          if (!w) continue;
          const most = m.reserveOf(p, w);
          if (w.reserve >= most) continue;
          w.reserve = Math.min(most, w.reserve + Math.max(1, Math.ceil(most / 3)));
          used = true;
        }
        if (used) this.took(p, l);
      } else if (p.grenades < 3) {
        // (Another kind takes the place of the one there was.)
        if (!p.grenades) p.throwable = this.pick(THROWABLES.filter((t) => !m.locked.has(t.id))).id;
        p.grenades++;
        this.took(p, l);
      }
    }
  }

  /** Somebody falls: what they had stays there. */
  killed(p: Player) {
    const s = this.state;
    if (s.out.includes(p.id)) return;
    s.out.push(p.id);
    p.respawnIn = 9999;
    const list: (Omit<Loot, 'id' | 'yaw' | 'open' | 'due' | keyof Vec3>)[] = p.weapons
      .filter((w) => w && w.id !== ARENA_LOOT.basic && w.mag + w.reserve > 0)
      .map((w) => ({ kind: 'weapon', weapon: w.id, mods: w.mods, mag: w.mag, reserve: w.reserve }));
    list.push({ kind: 'ammo' });
    if (p.armor >= 20) list.push({ kind: 'armor', amount: Math.round(p.armor) });
    if (p.grenades > 0) list.push({ kind: 'nade' });
    const foot = { x: p.x, y: this.m.world.groundHeight(p.x, p.z, p.y + STEP), z: p.z };
    if (Number.isFinite(foot.y) && !this.m.world.atSea(p)) list.forEach((l, i) => this.add({ ...l, ...this.around(foot, 0.8, (i / list.length) * Math.PI * 2) }));
  }

  // ---------- time ----------
  tick(dt: number) {
    const { m, state: s } = this;
    const here = m.people.filter((p) => p.alive);
    s.alive = here.length;
    if (s.phase === 'ready') {
      s.total = s.alive;
      if ((s.left -= dt) > 0) return;
      Object.assign(s, { phase: 'peace', left: ARENA.peace });
      m.events.push({ type: 'arena', phase: 'peace' });
    } else if (s.phase === 'peace' && !(this.paused && s.offer) && (s.left -= dt) <= 0) {
      Object.assign(s, { phase: 'open', left: 0 });
      m.events.push({ type: 'arena', phase: 'open' });
    }
    this.clock += dt;
    if (s.offer && !this.paused && this.clock >= ARENA.offer) this.withdraw();
    this.shrink(dt);
    this.burn(dt, here);
    const next = ARENA.supplies[this.supplies];
    if (next !== undefined && this.clock > next * this.pace) this.supply();
    // Alone from the start, there's nobody to outlive.
    if (s.total > 1) {
      const left = m.people.filter((p) => p.alive);
      s.alive = left.length;
      if (left.length > 1) return;
      s.won = left[0]?.id ?? s.out[s.out.length - 1] ?? null;
      m.finish();
    }
  }
  /** Chooses where the ring is going next. */
  private plan() {
    const { ring, whole } = this.state;
    const def = STAGES[this.stage];
    if (!def) {
      Object.assign(this.state, { next: null, closing: false, timer: 0 });
      return;
    }
    const r = whole.r * def.left;
    // A place one can stand on, and better in the open.
    const { world, prepared } = this.m;
    const room = Math.max(0, ring.r - r) * 0.85;
    let to = { x: ring.x, z: ring.z };
    let best = -1;
    for (let i = 0; i < 40; i++) {
      const p = prepared.spots.length ? this.pick(prepared.spots) : null;
      if (!p || Math.hypot(p.x - ring.x, p.z - ring.z) > room) continue;
      const score = +(Math.abs(p.y) < 1.5) + +(world.ceilingHeight(p.x, p.z, p.y + 1) > p.y + 12) + this.rng.next() * 0.5;
      if (score > best) [best, to] = [score, { x: p.x, z: p.z }];
    }
    Object.assign(this.state, { next: { ...to, r }, closing: false, timer: def.wait * this.pace, hurt: def.hurt });
  }
  private shrink(dt: number) {
    const { state: s, m } = this;
    const def = STAGES[this.stage];
    if (!def || !s.next || (this.paused && !s.closing)) return;
    s.timer -= dt;
    if (s.closing) {
      const k = Math.min(1, 1 - s.timer / (def.close * this.pace));
      const mix = (a: number, b: number) => a + (b - a) * k;
      s.ring = { x: mix(this.from.x, s.next.x), z: mix(this.from.z, s.next.z), r: mix(this.from.r, s.next.r) };
      if (s.timer > 0) return;
      this.stage++;
      this.plan();
      if (s.next) m.events.push({ type: 'ring', closing: false });
    } else if (s.timer <= 0) this.close();
  }
  /** Closes around somewhere, from now on. */
  send(to: Vec3) {
    const def = STAGES[this.stage];
    if (!def || this.state.closing) return;
    this.state.next = { x: to.x, z: to.z, r: this.state.whole.r * STAGES[1].left };
    this.close();
  }
  private close() {
    this.from = { ...this.state.ring };
    this.state.closing = true;
    this.state.timer = STAGES[this.stage]!.close * this.pace;
    this.m.events.push({ type: 'ring', closing: true });
  }
  private burn(dt: number, here: readonly Player[]) {
    if ((this.bite -= dt) > 0 || this.state.phase !== 'open') return;
    this.bite = 1;
    for (const p of here) if (this.outside(p)) this.m.damage(null, p, this.state.hurt, 'ring', false, { x: p.x, y: p.y + 1, z: p.z }, { x: 0, y: -1, z: 0 });
  }
  outside(p: Vec3, c: Circle = this.state.ring, margin = 0) {
    return Math.hypot(p.x - c.x, p.z - c.z) > c.r - margin;
  }
  /** Something falls from the sky, somewhere that will be safe. */
  supply() {
    const { m, state: s } = this;
    this.supplies++;
    const c = s.next ?? s.ring;
    const fits = m.prepared.spots.filter((p) => Math.abs(p.y) < 1.5 && !this.outside(p, c, c.r * 0.15) && m.world.ceilingHeight(p.x, p.z, p.y + 1) > p.y + 12);
    if (!fits.length) return;
    const p = this.pick(fits);
    this.add({ kind: 'prize', x: p.x, y: p.y, z: p.z, due: m.time + ARENA.fall });
    m.events.push({ type: 'supply', at: { x: p.x, y: p.y, z: p.z } });
  }

  // ---------- for the bots ----------
  /** Has to leave where it is right now: outside, or with little time to get to where it will be safe. */
  flees(p: Player): Vec3 | null {
    const s = this.state;
    const c = s.next ?? s.ring;
    const gap = Math.hypot(p.x - c.x, p.z - c.z) - c.r;
    // (Around six metres per second, with the way not being straight.)
    const late = gap > 0 && gap > ((s.closing ? 0 : s.timer) - 3) * 3.5;
    return late || this.outside(p, s.ring, 1) ? this.haven(p) : null;
  }
  private refuge = new Map<string, { at: Vec3; stage: number }>();
  /** A place inside the next ring, the same one until there's another ring. */
  private haven(p: Player): Vec3 {
    const had = this.refuge.get(p.id);
    if (had?.stage === this.stage) return had.at;
    const s = this.state;
    const c = s.next ?? s.ring;
    const spots = this.m.prepared.spots;
    let [at, best]: [Vec3, number] = [{ x: c.x, y: 0, z: c.z }, Infinity];
    for (let i = 0; i < 300; i++) {
      const q = this.pick(spots);
      if (!q) break;
      const over = Math.max(0, Math.hypot(q.x - c.x, q.z - c.z) - c.r * 0.75);
      const score = over * 20 + Math.hypot(q.x - p.x, q.z - p.z) * 0.4 + Math.abs(q.y) * 2 + this.rng.next() * 8;
      if (score < best) [at, best] = [q, score];
    }
    this.refuge.set(p.id, { at, stage: this.stage });
    return at;
  }
  /** Little room left: time to go for the rest. */
  get few() {
    return this.stage >= 3;
  }
  /**
   * Fewer left than there should be by now: bots leave each other alone for a while, or it would all be over
   * in a minute. Half of them by the time the ring starts to close, and three at the end of its third stage.
   */
  get soon() {
    const { total, alive } = this.state;
    const t = this.clock / this.pace;
    const should = t < 180 ? 1 - (t / 180) * 0.5 : t < 430 ? 0.5 - ((t - 180) / 250) * 0.32 : 0;
    return alive <= total * should;
  }
  private brave = (p: Player) => p.id.charCodeAt(p.id.length - 1) % 3 === 0;
  /** From how far one of them takes on a fight: with one life, it's better to be well armed first. */
  dares(p: Player, hit: boolean) {
    // (In the middle they take the weapon and go: only who gets shot at shoots back.)
    if (this.state.phase !== 'open') return hit ? 9 : 0;
    if (this.few) return hit ? 70 : 45;
    // The same for a person as for another bot: whoever crosses its way gets shot at.
    if (this.soon) return hit ? 16 : 8;
    const worth = Math.max(...p.weapons.map((w) => (w.mag + w.reserve > 0 ? worthOf(w.id) : 0)));
    const d = worth < 1 ? 6 : 9 + worth * 1.5 + this.stage * 6;
    // (Right after the truce they're all together: they spread out first.)
    const spread = Math.min(1, 0.35 + this.clock / (150 * this.pace));
    return (hit ? d * 2.2 : d) * spread;
  }
  /** Chests each one has opened. Bots leave some for the rest, until late. */
  private opened = new Map<string, number>();
  wants(p: Player) {
    const worth = Math.max(...p.weapons.map((w) => (w.mag + w.reserve > 0 ? worthOf(w.id) : 0)));
    return (this.opened.get(p.id) ?? 0) < (worth < 3 ? 3 : 1) + Math.floor(this.clock / (100 * this.pace));
  }
  /** What one of them would like to go for. */
  errand(p: Player): { at: Vec3; loot: Loot | null } | null {
    const { m, state: s } = this;
    const worth = Math.max(...p.weapons.filter(Boolean).map((w) => (w.mag + w.reserve > 0 ? worthOf(w.id) : 0)));
    const rnd = () => this.rng.next();
    const c = s.next ?? s.ring;
    // At the very start some go for the best there is, in the middle, and others know better.
    const first = this.clock < 35;
    const brave = first && this.brave(p);
    if (first && this.awaits(p)) {
      // As long as there's time to get there, with a second to spare.
      const stands = m.loot.filter((l) => l.kind === 'offer').sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z));
      const l = stands[0];
      if (l && Math.hypot(l.x - p.x, l.z - p.z) < (ARENA.offer - 1 - this.clock) * 5) return { at: l, loot: l };
    }
    const from = { x: p.x - this.middle.x, z: p.z - this.middle.z };
    let [best, low]: [Loot | null, number] = [null, Infinity];
    const soon = this.soon;
    const rest = m.players.filter((q) => q !== p && q.alive);
    const alone = (a: Vec3) => rest.reduce((n, q) => Math.min(n, Math.hypot(q.x - a.x, q.z - a.z)), 60);
    for (const l of m.loot) {
      if (l.open || l.kind === 'offer' || l.due > m.time + 4) continue;
      const d = Math.hypot(l.x - p.x, l.z - p.z) + Math.abs(l.y - p.y) * 3;
      if (d > (l.kind === 'prize' ? 70 : isChest(l) ? 55 : 22) || (this.outside(l, c) && this.clock > STAGES[0].wait * 0.6 * this.pace)) continue;
      const use =
        l.kind === 'prize' ? 2
        : l.kind === 'chest' ? (!this.wants(p) ? 0 : worth < 3 ? 1.6 : 0.8)
        : l.kind === 'weapon' ? (worthOf(l.weapon!) > worth + 0.3 ? (brave ? 3 : 1.3) : 0)
        : l.kind === 'health' ? (p.health < 70 ? 2 : 0)
        : l.kind === 'armor' ? (p.armor < 50 ? 1.2 : 0)
        : l.kind === 'ammo' ? (p.weapons.every((w) => w.reserve < m.reserveOf(p, w) * 0.4) ? 1.4 : 0)
        : p.grenades < 1 ? 0.6 : 0;
      if (!use) continue;
      // To begin with, the rest run away from it, each their own way.
      if (first && !brave && ((l.x - this.middle.x) * from.x + (l.z - this.middle.z) * from.z) / (Math.hypot(from.x, from.z) || 1) < 22) continue;
      // (Somebody else is already there.)
      if ((soon || this.clock < 100) && d > 4 && alone(l) < 14) continue;
      const score = ((d + 6) / use) * (0.7 + rnd() * 0.6);
      if (score < low) [best, low] = [l, score];
    }
    if (best && (worth < 3 || best.kind !== 'chest' || rnd() < 0.75)) return { at: best, loot: best };
    // With nothing to look for: somewhere inside of where it will be safe.
    let [to, far]: [Vec3 | null, number] = [null, -1];
    // Far from everybody already: it stays about, and lets the rest get on with it.
    const reach = soon && alone(p) > 16 ? 9 : 45;
    for (let i = 0; i < 60; i++) {
      const q = this.pick(m.prepared.spots);
      if (!q || this.outside(q, c, Math.min(4, c.r * 0.3)) || Math.hypot(q.x - p.x, q.z - p.z) > reach) continue;
      const score = soon ? alone(q) : rnd() * 40;
      if (score > far) [to, far] = [q, score];
    }
    if (to) return { at: to, loot: null };
    return c.r < 1e3 ? { at: this.haven(p), loot: null } : null;
  }
}

const lowHigh = (list: readonly Vec3[], k: 'x' | 'z') => list.reduce(([a, b], p) => [Math.min(a!, p[k]), Math.max(b!, p[k])], [Infinity, -Infinity]);
const closest = (list: readonly Vec3[], to: Vec3) => list.reduce<Vec3 | null>((a, b) => (!a || Math.hypot(b.x - to.x, b.z - to.z) < Math.hypot(a.x - to.x, a.z - to.z) ? b : a), null);
function shuffle<T>(list: T[], rng: Rng) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1));
    [list[i], list[j]] = [list[j]!, list[i]!];
  }
}
