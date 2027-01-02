import { applyLift, applyRoll, HIRED, idleInput, Match, prepareMap, TICK, GADGETS, projectileSpec, type Gadget, type GameEvent, type Input, type Player, type PreparedMap, type Projectile } from '@wts/sim';
import { applyFoe, applyOwn, applyPlayer, applyScores, foeKind, packInput, readInput, readLoot, type FoeRow, type MatchStart, type PlayerRow, type RosterEntry, type Snapshot } from './protocol';

/** How far in the past the others are drawn, seconds: there have to be snapshots on both sides. */
const DELAY = { min: 0.07, max: 0.3 };
const DEFAULT_LOADOUT = { primary: 'rifle', secondary: 'pistol' };
/** What the own player does is played at once, without waiting for the server to tell. */
const FORESEEN = new Set(['shot', 'launch', 'dry', 'reload', 'swap', 'throw', 'stab', 'jump', 'land', 'step', 'warp']);

/**
 * A match on a server, seen from one player. It keeps a replica of it: the own player moves right away
 * and is corrected when the server answers; the others are drawn a moment late, between two
 * snapshots. It knows nothing about sockets or graphics.
 */
export class OnlineMatch {
  readonly match: Match;
  readonly prepared: PreparedMap;
  readonly me: Player;
  /** Playing already, or still looking at the map. */
  joined = false;
  /** Once out, everything about whoever one watches, as the server tells it. */
  watching: Player | null = null;
  /** Movement of the last corrections, for the camera to hide it. */
  shift = { x: 0, y: 0, z: 0 };
  private pending: Input[] = [];
  private unsent: number[][] = [];
  private seq = 0;
  private snaps: Snapshot[] = [];
  private later: { n: number; e: GameEvent }[] = [];
  private offset: number | null = null;
  private delay = 0.1;
  private view = 0;
  private lastFrame = 0;

  constructor(
    start: MatchStart,
    id: string,
    name: string,
    private send: (inputs: number[][]) => void,
  ) {
    this.prepared = prepareMap(start.map);
    this.match = new Match(this.prepared, { mode: start.setup.mode, seed: start.seed, replica: true, locked: start.locked, rewards: start.rewards, rules: start.setup.rules, calm: start.waiting });
    this.me = this.match.add({ id, name, loadout: { ...DEFAULT_LOADOUT } });
    for (const p of start.players) this.join(p);
    for (const pane of start.panes) this.match.world.breakPane(pane);
    this.match.world.breaks?.load(start.broken);
    for (const r of start.rolls) applyRoll(this.match.world, r);
    this.match.drain();
  }

  /** Somebody comes in, or changes team. */
  join(e: RosterEntry): Player {
    let p = this.match.player(e.id);
    if (p === this.me) this.joined = true;
    if (!p) {
      p = this.match.add({ id: e.id, name: e.name, loadout: { ...DEFAULT_LOADOUT } });
      p.alive = false;
      this.match.drain();
    }
    p.name = e.name;
    p.team = e.team;
    return p;
  }
  leave(id: string) {
    if (id !== this.me.id) this.match.remove(id);
  }

  /** The wait is over: the match starts from zero, on the same map. */
  begin() {
    this.match.rouse();
    this.match.drain();
    this.joined = false;
    this.pending = [];
    this.unsent = [];
    this.snaps = [];
    this.later = [];
    this.offset = null;
    this.view = 0;
  }

  /** Plays one step of the own player and sends it. */
  tick(wanted: Input): GameEvent[] {
    if (!this.joined) return [];
    const packed = packInput({ ...wanted, seq: ++this.seq, view: this.view });
    const input = readInput(packed) ?? idleInput();
    this.unsent.push(packed);
    if (this.unsent.length >= 2) {
      this.send(this.unsent);
      this.unsent = [];
    }
    if (this.match.over) return [];
    this.pending.push(input);
    this.lifts(this.pending.length);
    // Without news for two seconds there's no point in going on.
    if (this.pending.length > 120) return [];
    return this.match.predict(this.me, input);
  }

  /**
   * The lifts, `ahead` steps after the last snapshot: when the server will play that input. The own
   * player goes with them, and what it foresees is what will happen.
   */
  private lifts(ahead: number) {
    const last = this.snaps[this.snaps.length - 1];
    if (last) this.match.moveLifts(last.n + ahead * TICK, ahead && this.me.alive ? [this.me] : []);
  }

  /** A snapshot arrives. `now` in seconds. Returns the events to show at once. */
  receive(s: Snapshot, now: number): GameEvent[] {
    const { match, me } = this;
    const last = this.snaps[this.snaps.length - 1];
    if (last && s.n < last.n) return [];
    // The least delayed snapshots tell what time it is there.
    const o = s.n - now;
    if (this.offset === null || Math.abs(o - this.offset) > 0.5) this.offset = o;
    else this.offset += (o - this.offset) * (o > this.offset ? 0.25 : 0.015);
    this.snaps.push(s);

    for (const r of s.p) {
      const p = match.player(r[0]);
      if (p) applyScores(p, r);
    }
    [match.teamScore.a, match.teamScore.b] = s.s;
    match.zone = s.z;
    if (s.h) {
      match.horde = s.h;
      match.openGates(s.h.gates);
    }
    if (s.b) match.setWalls(s.b);
    if (s.o) match.hunt = s.o;
    if (s.c) match.arena = s.c;
    if (s.j) match.chase = s.j;
    if (s.i) {
      match.loot = s.i.map(readLoot);
      match.lootAt++;
    }
    Object.assign(match.weather, s.w);
    match.pickups.forEach((u, i) => {
      const spot = s.u[i] ?? -1;
      u.backIn = spot === -2 ? 1 : 0;
      if (spot !== -2) match.lay(u, spot);
    });

    match.world.lifts.forEach((l, i) => s.l[i] && applyLift(l, s.l[i]));
    this.lifts(0);
    for (const r of s.k ?? []) applyRoll(match.world, r);
    if (s.me) {
      match.settle();
      const was = { x: me.x, y: me.y, z: me.z, alive: me.alive };
      applyOwn(match, me, s.me);
      this.pending = this.pending.filter((i) => i.seq! > s.a);
      if (me.alive && !match.over) 
        this.pending.slice(0, 120).forEach((i, k) => {
          this.lifts(k + 1);
          match.predict(me, i);
        });
      else this.lifts(this.pending.length);
      if (was.alive && me.alive)
        for (const k of ['x', 'y', 'z'] as const) this.shift[k] += me[k] - was[k];
    }

    const seen = s.v && match.player(s.v[0]);
    if (seen) {
      const copy = this.watching?.id === seen.id ? this.watching : { ...seen };
      applyOwn(match, copy, s.v![1]);
      this.watching = Object.assign(copy, { team: seen.team, name: seen.name });
    } else if (!s.v) this.watching = null;

    const now_: GameEvent[] = [];
    for (const e of s.e) {
      if (e.type === 'glass') match.world.breakPane(e.id);
      if (e.type === 'hole') match.world.breaks?.setCell(e.cell, e.state);
      if (e.type === 'piece') match.world.breaks?.setPiece(e.piece, e.state);
      if (e.type === 'end') match.over = true;
      if ('player' in e && e.player === me.id && FORESEEN.has(e.type)) continue;
      if (this.mine(e)) now_.push(e);
      else this.later.push({ n: s.n, e });
    }
    return now_;
  }

  /** Whether an event is about the own player or the match, and shouldn't wait. */
  private mine(e: GameEvent): boolean {
    const id = this.me.id;
    switch (e.type) {
      case 'hit':
      case 'block':
        return e.attacker === id || e.victim === id;
      case 'kill':
        return e.killer === id || e.victim === id || e.assists.includes(id);
      case 'gadget':
        return e.attacker === id;
      case 'power':
      case 'boost':
      case 'gate':
      case 'box':
        return true;
      case 'spawn':
      case 'stuck':
      case 'pickup':
      case 'open':
      case 'earned':
      case 'down':
      case 'bought':
      case 'sold':
      case 'ride':
      case 'morph':
      case 'blow':
      case 'cramped':
      case 'dare':
      case 'slots':
      case 'fizzle':
      case 'whistle':
      case 'toll':
      case 'mend':
        return e.player === id;
      case 'trade':
        return e.player === id || e.victim === id;
      case 'ask':
        return e.player === id || e.owner === id;
      case 'up':
        return e.player === id || e.by === id;
      case 'zone':
      case 'hunt':
      case 'found':
      case 'arena':
      case 'ring':
      case 'supply':
      case 'chase':
      case 'end':
        return true;
      default:
        return false;
    }
  }

  /** Places everybody for a frame at `now`, and returns the events that fall due. */
  frame(now: number): GameEvent[] {
    const { snaps, match } = this;
    if (this.offset === null || !snaps.length) return [];
    const dt = Math.min(0.1, Math.max(0, now - this.lastFrame));
    this.lastFrame = now;
    const newest = snaps[snaps.length - 1]!.n;
    // Snapshots arriving late: stay further behind. Then come back slowly.
    const t = now + this.offset;
    if (t - this.delay > newest) this.delay = Math.min(DELAY.max, this.delay + dt * 0.6);
    else this.delay = Math.max(DELAY.min, this.delay - dt * 0.004);
    this.view = Math.max(this.view, Math.min(newest, t - this.delay));
    match.time = Math.max(match.time, newest, Math.min(t, newest + 1));
    while (snaps.length > 2 && snaps[1]!.n <= this.view) snaps.shift();
    const a = snaps[0]!;
    const b = snaps[1] ?? a;
    const span = Math.max(1e-3, b.n - a.n);
    const k = Math.min(1, Math.max(0, (this.view - a.n) / span));
    const before = new Map(a.p.map((r) => [r[0], r] as [string, PlayerRow]));
    // Decoys and hired helpers aren't in the list of people: they come and go with the snapshots.
    for (const p of [...match.players]) if ((p.decoyOf || p.hired) && !b.p.some((r) => r[0] === p.id)) match.remove(p.id);
    for (const r of b.p) {
      const owner = r[0].includes('~') && match.player(r[0].split('~')[0]);
      const p = match.player(r[0]) ?? (owner ? match.addDecoy(owner, r[0]) : r[0].startsWith(HIRED) ? match.enlist(r[0]) : undefined);
      if (p && p !== this.me) applyPlayer(match, p, before.get(r[0]) ?? r, r, k, span);
    }
    match.settle();
    this.placeFoes(a.f ?? [], b.f ?? [], k, span);
    this.placeProjectiles(a, b, k);
    // The cabins are drawn where the own player needs them, a bit ahead of the others: these go with them.
    for (const l of match.world.lifts) {
      const then = l.yAt(this.view);
      if (Math.abs(l.y - then) > 1e-4) for (const p of [...match.players, ...match.projectiles]) if (p !== this.me && l.holds(p, then)) p.y += l.y - then;
    }
    const due: GameEvent[] = [];
    while (this.later.length && this.later[0]!.n <= this.view) {
      const { n, e } = this.later.shift()!;
      // After a while in the background only what lasts still matters.
      if (this.view - n < 1 || e.type === 'glass' || e.type === 'spawn' || e.type === 'up') due.push(e);
    }
    return due;
  }

  /** The undead aren't in the list of people either. */
  private placeFoes(a: FoeRow[], b: FoeRow[], k: number, span: number) {
    const { match } = this;
    if (!match.horde) return;
    const now = new Set(b.map((r) => r[0]));
    for (const p of [...match.players]) if (p.foe && !now.has(p.id)) match.remove(p.id);
    const before = new Map(a.map((r) => [r[0], r]));
    for (const r of b) applyFoe(match.player(r[0]) ?? match.addFoe(r[0], foeKind(r)), before.get(r[0]) ?? r, r, k, span);
  }

  private placeProjectiles(a: Snapshot, b: Snapshot, k: number) {
    const from = new Map(a.r.map((r) => [r[0], r]));
    const list = this.match.projectiles as Projectile[];
    list.length = 0;
    for (const r of b.r) {
      const f = from.get(r[0]) ?? r;
      const at = (i: 3 | 4 | 5) => f[i] + (r[i] - f[i]) * k;
      list.push({ id: r[0], owner: r[1], weapon: r[2], spec: projectileSpec(r[2]), x: at(3), y: at(4), z: at(5), vx: r[6], vy: r[7], vz: r[8], age: 1, target: null });
    }
    const was = new Map(a.g.map((r) => [r[0], r]));
    (this.match.gadgets as Gadget[]).splice(0, Infinity, ...b.g.map((r): Gadget => {
      const f = was.get(r[0]) ?? r;
      const at = (i: 2 | 3 | 4) => f[i] + (r[i] - f[i]) * k;
      return { id: r[0], kind: GADGETS[r[6]] ?? 'drone', owner: r[1], spec: { speed: 0, gravity: 0, damage: 0, life: 0, radius: r[7] }, x: at(2), y: at(3), z: at(4), yaw: r[5], health: 1, left: r[11] ?? 1, ...(r.length > 8 ? { far: { x: r[8]!, y: r[9]!, z: r[10]! } } : {}), wait: 0, think: 0, target: null, path: [] };
    }));
  }

  /** Correction since the last call. */
  takeShift() {
    const s = this.shift;
    this.shift = { x: 0, y: 0, z: 0 };
    return s;
  }
  static readonly TICK = TICK;
}
