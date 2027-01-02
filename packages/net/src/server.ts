import { BUILTIN_MAPS, GameMap, MAX_PLAYERS, RANDOM_MAP, randomMap, type Team } from '@wts/maps';
import type { CharacterSkin } from '@wts/render/skin';
import { checkMap, describeRules, heard, hidersFit, isHunter, mapFor, Match, modeById, packLift, packRoller, strayed, gifts, prepareMap, rewardsOf, Tally, TICK, type ChaseRole, type GameEvent, type Loadout, type MatchResult, type PreparedMap, type RewardCounts } from '@wts/sim';
import { botProfiles } from './profiles';
import {
  ClientMessage, packFoe, packGadget, packLoot, packOwn, packPlayer, packProjectile, PROTOCOL, readInput, secretRow, SNAPSHOT_EVERY, tidy, type MatchStart, type RoomSetup, type RosterEntry, type ServerMessage,
} from './protocol';

/** Seconds between the end of a match and the waiting room of the next one. */
const BREAK = 15;
/** Seconds from everybody being ready to the start. */
export const COUNTDOWN = 10;
const MAX_ROOMS = 40;
/** Seconds a room waits for somebody to come back: reloading the page leaves it empty for a moment. */
const WAIT = 20;
/** Biggest side of a map sent by a player, and how much it may contain. */
const LIMITS = { side: 120, items: 1500 };

/** How a match went for somebody with an account. The id is of that match and person: sent twice, it's the same one. */
export interface Outcome {
  user: string;
  name: string;
  report: { id: string; at: number; result: MatchResult };
}
/** Matches shorter than this don't count, seconds. */
const LEAST = 20;

interface Member {
  id: string;
  name: string;
  /** Its account, if it has one. */
  user: string | null;
  skin: CharacterSkin;
  joined: boolean;
  /** Before the match: walking around the map. */
  strolls: boolean;
  /** Once out: whom it's looking at. */
  watch?: string;
  /** Hunger games: the last it was told about what's on the ground. */
  loot?: number;
  /** Hunt of the humans: what it would like to be. */
  role?: ChaseRole;
  /** Before the match: only waiting for the others. */
  ready: boolean;
  team: Team | null;
  loadout: Loadout;
  /** Weapons drawn to start with, the chosen one and when they were drawn. */
  gifts?: string[];
  first?: string;
  drawnAt?: number;
  send: (text: string) => void;
  /** Takes this browser out of the room. */
  expel: (why: string) => void;
}

/** A group of people playing one match after another. */
export class Room {
  readonly members = new Map<string, Member>();
  host = '';
  match!: Match;
  /** While waiting, where people stroll: the same map, and nothing in it counts. */
  private hall: Match | null = null;
  private seed = 0;
  private bots = new Map<string, RosterEntry>();
  private nextBot = 1;
  private profile = botProfiles();
  private ticks = 0;
  private panes = new Set<string>();
  private restartIn = 0;
  /** The match is set up but still until enough people are ready; meanwhile they stroll. */
  waiting = true;
  /** Seconds to the start, while it's counting. */
  left: number | null = null;
  /** Seconds until it starts without those who aren't ready. */
  private due: number | null = null;
  /** Seconds with nobody in. */
  empty = 0;
  private map!: GameMap;
  /** Hide and seek: who has already been the first to seek. It starts over once everybody has. */
  private been = new Set<string>();
  /** Hunt of the humans: what each one has asked for. */
  private wishes = new Map<string, ChaseRole>();
  private tally!: Tally;
  /** Accounts whose result of this match has already been given. */
  private told = new Set<string>();
  private serial = '';

  /** The most who may play at once, bots included: as many as the map holds. */
  get max() {
    return Room.fits(this.setup, this.map);
  }

  static fits(setup: RoomSetup, map: GameMap) {
    const { max, hide } = modeById(setup.mode);
    return Math.min(map.max, hide ? hidersFit(map.plan) : (max ?? map.max));
  }

  /** Just given a map: it's the one to play, even if it came out by chance. */
  private fresh = false;
  /** A random map where so many people fit. */
  static draw(setup: RoomSetup, people: number, not = ''): GameMap {
    for (let i = 0; i < 8; i++) {
      const map = drawn(randomMap(not, people).id)!;
      if (Room.fits(setup, map) >= people) return map;
    }
    return drawn(randomMap(not, 20).id)!;
  }

  constructor(
    readonly code: string,
    public setup: RoomSetup,
    private source: GameMap,
    private locked: readonly string[] = [],
    private onOutcomes: (list: Outcome[]) => void = () => {},
    private rewards?: RewardCounts,
  ) {
    this.begin();
  }

  private begin() {
    // A first weapon already used is gone; one still to be used outlives any change of map and mode.
    const used = !!this.match?.mode.coop;
    const last = this.match?.keeper?.hunter;
    const latest = [...(last ? [last] : []), ...Object.values(this.match?.chaser?.pilots ?? {})];
    for (const id of latest) this.been.add(id);
    if ([...this.members.keys()].every((id) => this.been.has(id))) this.been = new Set(latest);
    // A random map is another one each time.
    if (this.match && this.setup.map === RANDOM_MAP && !this.fresh) this.source = Room.draw(this.setup, this.members.size, this.source.id);
    this.fresh = false;
    const prepared = prepareMap(mapFor(this.source, this.setup.mode));
    this.map = prepared.map;
    this.seed = Math.floor(Math.random() * 2 ** 31);
    this.match = new Match(prepared, { mode: this.setup.mode, seed: this.seed, locked: this.locked, rewards: rewardsOf(modeById(this.setup.mode), this.rewards), rules: this.setup.rules, been: this.been, wishes: this.wishes });
    this.tally = new Tally(this.match, { id: this.setup.map === RANDOM_MAP ? this.source.id : this.setup.map || 'custom', name: this.map.name.slice(0, 60) });
    this.told.clear();
    this.serial = `${Date.now().toString(36)}-${this.code}-${this.seed.toString(36)}`;
    this.hall = this.walkable(prepared);
    this.bots.clear();
    this.panes.clear();
    this.profile = botProfiles();
    this.restartIn = 0;
    this.waiting = true;
    this.left = this.due = null;
    for (const m of this.members.values()) {
      if (used && m.joined) m.gifts = m.first = undefined;
      m.joined = m.ready = m.strolls = false;
      this.assign(m);
    }
    this.fill(false);
    this.match.drain();
    for (const m of this.members.values()) {
      this.sendStart(m);
      this.keep(m);
    }
    this.gather();
  }

  // ---------- before the match ----------
  private walkable = (prepared: PreparedMap) => new Match(prepared, { mode: this.setup.mode, seed: this.seed, locked: this.locked, rules: this.setup.rules, calm: true });
  /** Where people are now. */
  private get live() {
    return this.hall ?? this.match;
  }
  /** Somebody appears on the map to look around. */
  stroll(m: Member) {
    if (!this.hall || m.strolls) return;
    m.strolls = true;
    this.hall.add({ id: m.id, name: m.name, team: m.team ?? undefined, loadout: Room.bag(m) }).queue = [];
    this.tell({ t: 'join', p: this.entry(m) });
  }
  /** The team of somebody new: the one with fewer people. Who has one already keeps it. */
  private assign(m: Member) {
    if (!this.match.mode.teams) m.team = null;
    else if (this.setup.coop) m.team = 'a';
    else m.team ??= this.people('a') <= this.people('b') ? 'a' : 'b';
  }
  /** After any change: starts or stops the countdown, and tells everybody. */
  private gather() {
    if (!this.waiting) return;
    const all = [...this.members.values()];
    const enough = all.length >= this.setup.min;
    const can = enough && all.every((m) => m.ready);
    this.due = enough && this.setup.wait ? (this.due ?? this.setup.wait) : null;
    this.left = can ? (this.left ?? COUNTDOWN) : null;
    this.tell({ t: 'wait', people: all.map(({ id, name, team, ready, role }) => ({ id, name, team, ready, role })), left: this.left, due: this.due });
  }
  private start() {
    this.waiting = false;
    this.left = this.due = null;
    this.hall = null;
    for (const l of this.match.world.lifts) l.reset();
    this.tell({ t: 'go' });
    for (const m of this.members.values()) m.loot = undefined;
    // Whoever wasn't ready comes in when they say so.
    for (const m of this.members.values()) {
      if (m.ready) this.play(m);
      // Until then the rest don't see it standing around, as they did while waiting.
      else if (m.strolls) this.tell({ t: 'gone', id: m.id, name: m.name, human: false });
    }
    this.fill();
  }
  /** What somebody brings, with the first weapon out of those the server drew. */
  private static bag = (m: Member): Loadout => ({ ...m.loadout, first: m.first });
  /** Three weapons to start with one of them. With an advert before, there may be others; the browser is trusted about having shown it. */
  gifts(m: Member) {
    const { gift } = this.match.rules;
    if (!this.match.mode.coop || !gift || m.joined) return;
    const now = Date.now();
    if (!m.gifts || (gift === 1 && now - (m.drawnAt ?? 0) > 5000)) {
      m.gifts = gifts(this.match.locked);
      m.drawnAt = now;
      m.first = undefined;
      this.rearm(m);
    }
    m.send(JSON.stringify({ t: 'gifts', list: m.gifts, first: m.first ?? null } satisfies ServerMessage));
  }
  /** After a change of match: the same weapons to choose from, and the chosen one. If one can't be used any more, three others, without another advert. */
  private keep(m: Member) {
    const { mode, rules, locked } = this.match;
    if (!m.gifts || !mode.coop || !rules.gift) return;
    if (m.gifts.some((id) => locked.has(id))) {
      m.gifts = gifts(locked);
      m.first = undefined;
    }
    m.send(JSON.stringify({ t: 'gifts', list: m.gifts, first: m.first ?? null } satisfies ServerMessage));
  }
  first(m: Member, weapon: string | null) {
    if (m.joined || !m.gifts || (weapon && !m.gifts.includes(weapon))) return;
    m.first = weapon ?? undefined;
    this.rearm(m);
    m.send(JSON.stringify({ t: 'gifts', list: m.gifts, first: weapon } satisfies ServerMessage));
  }
  /** While waiting one already carries what one will start with. */
  private rearm(m: Member) {
    const p = this.hall?.player(m.id);
    if (!p) return;
    p.loadout = Room.bag(m);
    if (this.match.mode.loadout === 'shop') this.hall!.outfit(p);
  }
  /** What somebody would like to be in the next hunt. Two after the same thing draw lots. */
  role(m: Member, role: ChaseRole | null) {
    m.role = role ?? undefined;
    if (role) this.wishes.set(m.id, role);
    else this.wishes.delete(m.id);
    this.gather();
  }
  unready(m: Member) {
    m.ready = false;
    this.gather();
  }

  /** Another match, maybe with another map and mode. */
  restart(setup: RoomSetup, map: GameMap | null) {
    this.setup = setup;
    if (map) this.source = map;
    this.fresh = !!map;
    this.begin();
  }

  private roster(): RosterEntry[] {
    return this.live.people.map((p) => this.bots.get(p.id) ?? this.entry(this.members.get(p.id)!));
  }
  private entry(m: Member): RosterEntry {
    return { id: m.id, name: m.name, team: this.match.mode.teams ? (this.live.player(m.id)?.team ?? null) : null, human: true, skin: m.skin };
  }
  private sendStart(m: Member) {
    m.loot = undefined;
    const msg: MatchStart = { t: 'match', code: this.code, host: this.host, setup: this.setup, waiting: this.waiting, map: this.map, seed: this.seed, players: this.roster(), panes: [...this.panes], broken: this.match.world.breaks?.list() ?? { cells: [], pieces: [] }, rolls: strayed(this.match.world), locked: [...this.locked], rewards: this.match.rewards };
    m.send(JSON.stringify(msg));
  }
  private tell(msg: ServerMessage) {
    const text = JSON.stringify(msg);
    for (const m of this.members.values()) m.send(text);
  }

  // ---------- people ----------
  enter(m: Member) {
    this.members.set(m.id, m);
    m.joined = m.ready = m.strolls = false;
    m.gifts = m.first = m.role = undefined;
    m.team = null;
    if (!this.host) this.host = m.id;
    if (this.waiting) {
      this.assign(m);
      this.fill();
    }
    this.sendStart(m);
    this.gather();
  }
  exit(id: string) {
    const m = this.members.get(id);
    if (!m) return;
    if (m.joined && !this.match.over) this.report([m], true);
    this.members.delete(id);
    this.wishes.delete(id);
    if (m.joined || m.strolls) this.drop(id, m.name, true);
    if (this.host === id) {
      this.host = this.members.keys().next().value ?? '';
      if (this.host) this.tell({ t: 'host', id: this.host });
    }
    this.fill();
    this.gather();
  }
  private people(team: Team | null) {
    return [...this.members.values()].filter((m) => (m.joined || this.waiting) && m.team === team).length;
  }

  /** Ready for the match to start or, if it has already, straight into it. */
  ready(m: Member, loadout: Loadout) {
    m.loadout = loadout;
    if (this.waiting) {
      m.ready = true;
      this.stroll(m);
      return this.gather();
    }
    if (m.joined || this.match.over) return;
    this.assign(m);
    this.play(m);
    this.fill();
  }
  private play(m: Member) {
    // Room for one more, before it comes in.
    // (With one life each, nobody is taken out for somebody who's only going to watch.)
    if (this.match.people.length >= (this.match.late ? MAX_PLAYERS : this.max)) {
      const all = [...this.bots.keys()];
      const b = all.find((id) => (this.match.arena?.out ?? this.match.chase?.fallen)?.includes(id)) ?? all.pop();
      if (b) this.drop(b, '', false);
    }
    m.joined = true;
    const p = this.match.add({ id: m.id, name: m.name, team: m.team ?? undefined, loadout: Room.bag(m) });
    p.queue = [];
    this.tally.enter(m.id);
    this.tell({ t: 'join', p: this.entry(m) });
  }
  /** Gives the results of these people. Two windows of the same account count as one. */
  private report(list: Member[], left = false) {
    const people = [...this.members.values()].filter((m) => m.joined).length;
    const out: Outcome[] = [];
    for (const m of list) {
      const result = m.user && !this.told.has(m.user) ? this.tally.result(m.id, people, left) : null;
      if (!m.user || !result || result.seconds < LEAST) continue;
      this.told.add(m.user);
      out.push({ user: m.user, name: m.name, report: { id: `${this.serial}-${m.id}`, at: Date.now(), result } });
    }
    if (out.length) this.onOutcomes(out);
  }
  switchTeam(m: Member) {
    if (this.waiting && m.team && !this.setup.coop) {
      m.team = m.team === 'a' ? 'b' : 'a';
      const p = this.hall!.player(m.id);
      if (p) p.team = m.team;
      if (p) this.tell({ t: 'join', p: this.entry(m) });
      this.fill();
      return this.gather();
    }
    if (!m.joined || !m.team || this.setup.coop || this.match.over) return;
    const old = this.match.player(m.id)!;
    const keep = { kills: old.kills, deaths: old.deaths, assists: old.assists, score: old.score, ack: old.ack };
    this.match.remove(m.id);
    m.team = m.team === 'a' ? 'b' : 'a';
    this.play(m);
    Object.assign(this.match.player(m.id)!, keep);
    this.fill();
  }
  input(m: Member, list: readonly (readonly (number | null)[])[]) {
    const p = this.live.player(m.id);
    if (!p?.queue) return;
    for (const raw of list) {
      const i = readInput(raw);
      const last = p.queue[p.queue.length - 1]?.seq ?? p.ack;
      if (i && i.seq! > last) p.queue.push(i);
    }
  }
  buy(m: Member, item: string) {
    const p = this.match.player(m.id);
    if (p && !this.waiting) this.match.buy(p, item);
  }
  rebirth(m: Member) {
    const p = this.live.player(m.id);
    if (p) this.live.rebirth(p);
  }
  /** A quick message. The match decides whether it's too soon; each one gets it as they may hear it. */
  say(m: Member, phrase: string) {
    const { live } = this;
    const p = live.player(m.id);
    // Once it's over nothing else would send it.
    if (p && live.chat.say(p, phrase) && live.over) this.pass(live.drain());
  }
  private pass(events: GameEvent[]) {
    for (const e of events) {
      const by = e.type === 'say' && this.live.player(e.player);
      if (!by) continue;
      for (const m of this.members.values()) {
        const how = heard(this.live, by, this.live.player(m.id), e.phrase);
        if (how) m.send(JSON.stringify({ t: 'say', from: how === 'named' ? by.id : null, phrase: e.phrase } satisfies ServerMessage));
      }
    }
  }
  setLoadout(m: Member, l: Loadout) {
    m.loadout = l;
    const p = this.match.player(m.id);
    if (p) p.loadout = Room.bag(m);
    this.rearm(m);
  }

  private drop(id: string, name: string, human: boolean) {
    this.match.remove(id);
    this.hall?.remove(id);
    this.bots.delete(id);
    this.tell({ t: 'gone', id, name, human });
  }

  /** Bots take the places people leave free. */
  private fill(tell = true) {
    const { setup, match } = this;
    // With one life each, those who began are those who play.
    if (match.late) return;
    const teams = match.mode.teams;
    for (const team of teams ? (['a', 'b'] as const) : [null]) {
      const size = match.mode.coop ? setup.allies + 1 : team === null ? setup.bots + 1 : Math.min(this.max / 2, team === 'a' ? setup.allies + 1 : setup.enemies);
      const mine = [...this.bots.values()].filter((b) => b.team === team);
      // A place is kept for whoever is on the way.
      const kept = team !== 'b' && ![...this.members.values()].some((m) => m.joined || this.waiting) ? 1 : 0;
      let want = Math.max(0, size - Math.max(this.people(team), kept));
      want = Math.min(want, this.max - match.people.length + mine.length);
      while (mine.length > want) this.drop(mine.pop()!.id, '', false);
      for (let k = mine.length; k < want; k++) {
        const dummy = setup.mode === 'practice';
        const { name, skin, loadout } = this.profile(dummy);
        const e: RosterEntry = { id: `b${this.nextBot++}`, name, team, human: false, skin };
        this.bots.set(e.id, e);
        for (const x of [match, this.hall]) x?.add({ id: e.id, name, bot: dummy ? 'dummy' : setup.level, team: team ?? undefined, loadout });
        if (tell) this.tell({ t: 'join', p: e });
      }
    }
  }

  // ---------- time ----------
  step() {
    const { match } = this;
    // With nobody in, the match waits.
    if (!this.members.size) {
      this.empty += TICK;
      return;
    }
    this.empty = 0;
    if (this.waiting) {
      if (this.left !== null && (this.left -= TICK) <= 0) return this.start();
      if (this.due !== null && (this.due = Math.max(0, this.due - TICK)) <= 0 && this.left === null && [...this.members.values()].some((m) => m.ready)) return this.start();
      this.hall!.step();
      if (++this.ticks % SNAPSHOT_EVERY === 0) this.snapshot();
      return;
    }
    if (match.over) {
      if (this.restartIn > 0 && (this.restartIn -= TICK) <= 0) this.begin();
      return;
    }
    match.step();
    if (++this.ticks % SNAPSHOT_EVERY === 0 || match.over) this.snapshot();
    if (match.over) {
      this.restartIn = BREAK;
      this.report([...this.members.values()].filter((m) => m.joined));
      this.tell({ t: 'over', next: BREAK });
    }
  }

  private snapshot() {
    const match = this.live;
    const all = match.drain();
    if (!this.waiting) this.tally.feed(all);
    this.pass(all);
    const events = all.filter((e) => e.type !== 'say');
    for (const e of events) if (e.type === 'glass') this.panes.add(e.id);
    const rolled = [...match.rolled].map(packRoller);
    match.rolled.clear();
    if (!this.members.size) return;
    const lots = match.pickups.map((u) => (u.backIn > 0 ? -2 : u.spot));
    const rows = match.players.filter((p) => !p.foe).map((p) => packPlayer(match, p));
    const people = `"p":${JSON.stringify(rows)},"e":${tidy(events)}`;
    // Whoever seeks can't be told where the rest are hiding, whatever it does with what it gets.
    const secret = match.hunt?.phase === 'choose';
    const blind = (id: string) => `"p":${JSON.stringify(rows.map((r) => (isHunter(match.player(r[0])!) ? r : secretRow(r))))},"e":${tidy(events.filter((e) => 'player' in e && e.player === id))}`;
    const common =
      `"n":${match.time.toFixed(4)},"u":${JSON.stringify(lots)},` +
      `"r":${JSON.stringify(match.projectiles.map(packProjectile))},"s":[${match.teamScore.a},${match.teamScore.b}],"z":${tidy(match.zone)},"g":${JSON.stringify(match.gadgets.map(packGadget))},"w":${tidy(match.weather)},"l":${JSON.stringify(match.world.lifts.map(packLift))}` +
      (rolled.length ? `,"k":${JSON.stringify(rolled)}` : '') +
      (match.horde ? `,"h":${tidy(match.horde)},"f":${JSON.stringify(match.players.filter((p) => p.foe).map(packFoe))},"b":${tidy(match.walls.map(({ id, x, y, z, yaw, half, health, kind, aim }) => ({ id, x, y, z, yaw, half, health, kind: kind === 'wall' ? undefined : kind, aim })))}` : '') +
      (match.hunt ? `,"o":${tidy(match.hunt)}` : '') +
      (match.arena ? `,"c":${tidy(match.arena)}` : '') +
      (match.chase ? `,"j":${tidy(match.chase)}` : '');
    let loot = '';
    for (const m of this.members.values()) {
      const p = m.joined || m.strolls ? match.player(m.id) : undefined;
      // (Nor whoever is still at the door: it could be somebody's second window.)
      const who = secret && !(p && !isHunter(p)) ? blind(m.id) : people;
      const q = p && m.watch ? match.player(m.watch) : undefined;
      const seen = p && q && match.watches(p, q) ? `"v":${JSON.stringify([q.id, packOwn(q, false, !!match.chase)])},` : '';
      // What's on the ground, only when it changes.
      const news = !!match.arena && m.loot !== match.lootAt;
      if (news) {
        m.loot = match.lootAt;
        loot ||= `"i":${JSON.stringify(match.loot.map(packLoot))},`;
      }
      m.send(`{"t":"s",${who},${common},${news ? loot : ''}${seen}"a":${p?.ack ?? 0},"me":${p ? JSON.stringify(packOwn(p, !!match.hunt, !!match.chase)) : 'null'}}`);
    }
  }
}

/** One connected browser. */
export interface Peer {
  receive(text: string): void;
  close(): void;
}

const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

/** Every room of a server, and the conversation with each browser. Without sockets, to be tested. */
/**
 * Maps of the game, always the same copy: what has been worked out of one serves for its next match. Only the
 * latest ones, for the memory they take, and the largest, which would stop the other matches for a while.
 */
const KEPT = 6;
const HEAVY = ['arena', 'valley', 'quarry'];
const maps = new Map<string, GameMap>();
function drawn(id: string): GameMap | null {
  const map = maps.get(id) ?? BUILTIN_MAPS.find((m) => m.id === id)?.build();
  if (!map) return null;
  maps.delete(id);
  maps.set(id, map);
  const old = [...maps.keys()].filter((k) => !HEAVY.includes(k));
  if (old.length > KEPT) maps.delete(old[0]!);
  return map;
}
/** Before anybody comes. */
export const warm = () => HEAVY.forEach((id) => prepareMap(drawn(id)!));

export class Lobby {
  readonly rooms = new Map<string, Room>();
  private nextId = 1;

  constructor(
    private opts: {
      locked?: readonly string[];
      /** Kills in a row that earn each reward, where they aren't the usual ones. */
      rewards?: RewardCounts;
      /** Reads a pass of the accounts service. */
      who?: (ticket: string) => { user: string; name: string } | null;
      /** Nobody plays without an account. */
      members?: boolean;
      onOutcomes?: (list: Outcome[]) => void;
    } = {},
  ) {}

  private code(): string {
    for (;;) {
      const c = Array.from({ length: 4 }, () => LETTERS[Math.floor(Math.random() * LETTERS.length)]).join('');
      if (!this.rooms.has(c)) return c;
    }
  }

  /** The chosen map, or an explanation of why it can't be played. */
  private mapOf(setup: RoomSetup, sent: unknown, room: Room | null): GameMap | string {
    if (setup.map === RANDOM_MAP) return Room.draw(setup, room?.members.size ?? 1, room?.match.prepared.map.id);
    if (setup.map) return drawn(setup.map) ?? 'Ese mapa no existe en el servidor.';
    const r = GameMap.safeParse(sent);
    if (!r.success) return 'El mapa no es válido.';
    const levels = [r.data.plan, ...r.data.plan.levels];
    const items = levels.reduce((n, l) => n + l.furniture.length + l.walls.edges.length + l.openings.length + l.rooms.length, 0);
    const far = levels.some((l) => {
      const at = [...l.walls.nodes.map((n) => n.p), ...l.furniture.map((f) => f.position)];
      const span = (k: 0 | 1) => Math.max(...at.map((p) => p[k])) - Math.min(...at.map((p) => p[k]));
      return at.length > 0 && Math.max(span(0), span(1)) > LIMITS.side;
    });
    if (items > LIMITS.items || far || r.data.spawns.length + r.data.pickups.length + r.data.zones.length > 300) return 'El mapa es demasiado grande para jugar en línea.';
    try {
      return checkMap(r.data).errors[0] ?? r.data;
    } catch {
      return 'El mapa no se puede jugar.';
    }
  }

  connect(sendText: (text: string) => void, hangUp: () => void): Peer {
    const id = `p${this.nextId++}`;
    let me: Member | null = null;
    let room: Room | null = null;
    // Messages allowed: refilled at 90 per second (a client sends about 32).
    let tokens = 240;
    let stamp = Date.now();
    let lastRoom = 0;
    const send = (m: ServerMessage) => sendText(JSON.stringify(m));
    const error = (text: string, fatal = false) => send({ t: 'error', text, fatal });
    const leave = (forGood = true) => {
      if (!room) return;
      room.exit(id);
      if (forGood && !room.members.size) this.rooms.delete(room.code);
      room = null;
    };

    const expel = (text: string) => {
      leave();
      send({ t: 'out', text });
    };

    const handle = (m: ReturnType<typeof ClientMessage.parse>) => {
      if (m.t === 'hello') {
        if (m.v !== PROTOCOL) return error('El juego y el servidor son de versiones distintas: recarga la página.', true);
        const who = (m.ticket && this.opts.who?.(m.ticket)) || null;
        if (this.opts.members && !who && !me?.user) return error('Para jugar en línea tienes que iniciar sesión.', true);
        // With an account, its name: nobody passes for somebody else.
        const name = who?.name ?? (me?.user ? me.name : m.name);
        if (me) Object.assign(me, { name, skin: m.skin, user: who?.user ?? me.user });
        else me = { id, name, user: who?.user ?? null, skin: m.skin, joined: false, ready: false, strolls: false, team: null, loadout: { primary: 'rifle', secondary: 'pistol' }, send: sendText, expel };
        return send({ t: 'welcome', id });
      }
      if (m.t === 'ping') return send({ t: 'pong', c: m.c });
      if (m.t === 'rooms') {
        const list = [...this.rooms.values()].filter((r) => r.setup.open && r.members.size > 0 && r.members.size < r.max);
        return send({ t: 'rooms', list: list.slice(0, 30).map((r) => ({ code: r.code, map: r.match.prepared.map.name, mode: r.setup.mode, people: r.members.size, waiting: r.waiting, rules: describeRules(r.setup.rules, r.match.mode) })) });
      }
      if (!me) return error('Falta presentarse.');
      switch (m.t) {
        case 'create':
        case 'next': {
          // Preparing a map takes the server a while.
          if (Date.now() - lastRoom < 1500) return error('Espera un momento antes de crear otra partida.');
          lastRoom = Date.now();
          if (m.t === 'next' && (!room || room.host !== id)) return error('Solo quien creó la partida puede cambiarla.');
          if (m.t === 'create' && this.rooms.size >= MAX_ROOMS) for (const r of this.rooms.values()) if (!r.members.size) this.rooms.delete(r.code);
          if (m.t === 'create' && this.rooms.size >= MAX_ROOMS) return error('El servidor está lleno: prueba más tarde.');
          const map = this.mapOf(m.setup, m.map, m.t === 'next' ? room : null);
          if (typeof map === 'string') return error(map);
          const fits = Room.fits(m.setup, map);
          if (m.t === 'next' && room!.members.size > fits) return error(`Ahí caben ${fits} personas y sois ${room!.members.size}.`);
          if (m.t === 'next') return room!.restart(m.setup, map);
          leave();
          room = new Room(this.code(), m.setup, map, this.opts.locked, this.opts.onOutcomes, this.opts.rewards);
          this.rooms.set(room.code, room);
          return room.enter(me);
        }
        case 'join': {
          const r = this.rooms.get(m.code.trim().toUpperCase());
          if (!r) return error('No hay ninguna partida con ese código.');
          if (r === room) return;
          if (r.members.size >= r.max) return error('Esa partida está completa.');
          leave();
          room = r;
          return r.enter(me);
        }
        case 'ready':
          return room?.ready(me, m.loadout);
        case 'stroll':
          return room?.stroll(me);
        case 'say':
          return room?.say(me, m.phrase);
        case 'unready':
          return room?.unready(me);
        case 'role':
          return room?.role(me, m.role);
        case 'gifts':
          return room?.gifts(me);
        case 'first':
          return room?.first(me, m.weapon);
        case 'kick':
          if (room?.host === id && m.id !== id) room.members.get(m.id)?.expel('Quien creó la partida te ha sacado de ella.');
          return;
        case 'loadout':
          return room?.setLoadout(me, m.loadout);
        case 'i':
          return room?.input(me, m.i);
        case 'reborn':
          return room?.rebirth(me);
        case 'watch':
          me.watch = m.id;
          return;
        case 'buy':
          return room?.buy(me, m.item);
        case 'team':
          return room?.switchTeam(me);
        case 'leave':
          return leave();
      }
    };

    return {
      receive: (text) => {
        const now = Date.now();
        tokens = Math.min(240, tokens + ((now - stamp) * 90) / 1000);
        stamp = now;
        if (--tokens < 0) return hangUp();
        let data: unknown;
        try {
          data = JSON.parse(text);
        } catch {
          return;
        }
        const r = ClientMessage.safeParse(data);
        if (r.success) handle(r.data);
      },
      close: () => leave(false),
    };
  }

  /** Advances every match one step. One that fails doesn't take the others with it. */
  step() {
    for (const r of this.rooms.values()) {
      try {
        r.step();
        if (r.empty > WAIT) this.rooms.delete(r.code);
      } catch (e) {
        console.error(`Partida ${r.code}:`, e);
        const text = JSON.stringify({ t: 'error', text: 'La partida ha fallado en el servidor.', fatal: true } satisfies ServerMessage);
        for (const m of r.members.values()) m.send(text);
        this.rooms.delete(r.code);
      }
    }
  }
}
