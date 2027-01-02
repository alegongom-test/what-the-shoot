import { MAX_PLAYERS, type GameMap, type Team } from '@wts/maps';
import { CharacterSkin } from '@wts/render/skin';
import { LOOT, ACT_LIST, ACTS, ALL_WEAPONS, bitsToMods, bitsToPowers, BOT_LEVELS, cleanRules, foeById, FOES, GADGETS, idleInput, isUsual, MODES, modsToBits, PERKS, powersToBits, RIDE_KINDS, RIDES, weaponById, weaponWith, isWeapon, PHRASES, SHRUNK, WEAPONS, type Ammo, type ArenaState, type ChaseRole, type ChaseState, type Loot, type Gadget, type GameEvent, type HordeState, type HuntState, type Input, type LiftRow, type Loadout, type Match, type ModeId, type Player, type Projectile, type RollRow, type WallRow, type Weather, type StreakCounts, type ZoneState, type PhraseId } from '@wts/sim';
import { z } from 'zod';

/**
 * What the game and the server say to each other, as JSON over a WebSocket. The server runs the match;
 * clients only send what their player wants to do. Nothing that arrives is trusted: messages go
 * through the schemas below, inputs through `readInput`.
 */
export const PROTOCOL = 24;
/** Steps of the simulation between snapshots: 30 per second. */
export const SNAPSHOT_EVERY = 2;
/** Path of the WebSocket on the server. */
export const SOCKET_PATH = '/online';

const count = (max: number) => z.number().int().min(0).max(max);
export const RoomSetup = z.object({
  mode: z.enum(MODES.map((m) => m.id) as [ModeId, ...ModeId[]]),
  /** Id of a map that ships with the game; '' for one sent along. */
  map: z.string().max(60),
  level: z.enum(BOT_LEVELS.map((l) => l.id) as ['easy', 'normal', 'hard']),
  /** Bots: in modes for all, and in each team. People take the place of bots. */
  bots: count(MAX_PLAYERS - 1),
  allies: count(MAX_PLAYERS / 2 - 1),
  enemies: count(MAX_PLAYERS / 2),
  /** Everybody in the same team, against the bots. */
  coop: z.boolean(),
  /** Shown in the list of open matches. */
  open: z.boolean(),
  /** People needed for a match to start. */
  min: z.number().int().min(1).max(8),
  /** Seconds until it starts with whoever is ready, once there are enough people. 0 or nothing: it waits for all of them. */
  wait: z.number().int().min(0).max(600).optional(),
  /** What's different from usual (see RULES). */
  rules: z.record(z.string().max(12), z.unknown()).transform((o) => cleanRules(o)).optional(),
});
export type RoomSetup = z.infer<typeof RoomSetup>;

const weapon = (slot: 'primary' | 'secondary') => z.string().refine((id) => isUsual(id) && weaponById(id).slot === slot);
const Id = z.string().max(24);
/** Only the shape is checked here: the match ignores what doesn't fit or is locked. */
export const LoadoutMsg = z.object({
  primary: weapon('primary'),
  secondary: weapon('secondary'),
  mods: z.record(Id, z.array(Id).max(6)).refine((o) => Object.keys(o).length <= 40).optional(),
  throwable: Id.optional(),
  streaks: z.array(Id).max(3).optional(),
});
const Name = z.string().transform((s) => s.replace(/[\p{C}\p{Z}]+/gu, ' ').trim().slice(0, 16) || 'Jugador');

export const ClientMessage = z.discriminatedUnion('t', [
  z.object({ t: z.literal('hello'), v: z.number(), name: Name, skin: CharacterSkin, /** Says who it is, from the accounts service. */ ticket: z.string().max(800).optional() }),
  z.object({ t: z.literal('rooms') }),
  z.object({ t: z.literal('create'), setup: RoomSetup, map: z.unknown().optional() }),
  z.object({ t: z.literal('join'), code: z.string().max(12) }),
  z.object({ t: z.literal('ready'), loadout: LoadoutMsg }),
  z.object({ t: z.literal('unready') }),
  /** Hunt of the humans: what it would like to be (null: whatever comes out). */
  z.object({ t: z.literal('role'), role: z.enum(['heli', 'jeep', 'ground']).nullable() }),
  /** Against the undead, before playing: asks for three weapons, and chooses one of them to start with (null: only the pistol). */
  z.object({ t: z.literal('gifts') }),
  z.object({ t: z.literal('first'), weapon: z.string().max(24).nullable() }),
  /** Before the match: appears on the map to walk around it. */
  z.object({ t: z.literal('stroll') }),
  /** One of the quick messages. */
  z.object({ t: z.literal('say'), phrase: z.enum(PHRASES.map((p) => p.id) as [PhraseId, ...PhraseId[]]) }),
  /** The host takes somebody out: one person who isn't there would keep the rest waiting. */
  z.object({ t: z.literal('kick'), id: z.string().max(20) }),
  z.object({ t: z.literal('loadout'), loadout: LoadoutMsg }),
  z.object({ t: z.literal('i'), i: z.array(z.array(z.number().nullable()).max(8)).max(12) }),
  z.object({ t: z.literal('team') }),
  /** Stuck: starts over (see Match.rebirth). */
  z.object({ t: z.literal('reborn') }),
  /** Once out: whom it's looking at, to know everything about them too. */
  z.object({ t: z.literal('watch'), id: z.string().max(20) }),
  /** Against the undead: spends points (see Match.buy). */
  z.object({ t: z.literal('buy'), item: z.string().max(40) }),
  z.object({ t: z.literal('next'), setup: RoomSetup, map: z.unknown().optional() }),
  z.object({ t: z.literal('leave') }),
  z.object({ t: z.literal('ping'), c: z.number() }),
]);
export type ClientMessage = z.input<typeof ClientMessage>;

export interface RosterEntry {
  id: string;
  name: string;
  team: Team | null;
  human: boolean;
  skin: CharacterSkin;
}
export interface RoomInfo {
  code: string;
  map: string;
  mode: ModeId;
  people: number;
  /** Not started yet. */
  waiting: boolean;
  /** What's different from usual, in words. */
  rules?: string[];
}
/** Somebody in a room whose match hasn't started. */
export interface Waiter {
  id: string;
  name: string;
  team: Team | null;
  ready: boolean;
  /** Hunt of the humans: what it has asked to be. */
  role?: ChaseRole;
}
export interface MatchStart {
  t: 'match';
  code: string;
  host: string;
  setup: RoomSetup;
  /** Not started yet: until then one walks around the map. */
  waiting: boolean;
  /** With its spawns, pickups and zones already filled in. */
  map: GameMap;
  seed: number;
  players: RosterEntry[];
  /** Windows already broken. */
  panes: string[];
  /** What's cracked, open or broken (see Breaks.list). */
  broken: { cells: number[]; pieces: number[] };
  /** Things on wheels that aren't in their place. */
  rolls: RollRow[];
  /** Weapons, attachments, grenades and rewards this server doesn't allow. */
  locked: string[];
  /** Kills in a row that earn each reward here. */
  rewards: StreakCounts;
}
export interface Snapshot {
  t: 's';
  /** Match time. */
  n: number;
  /** Last input of the receiver that was played, and its whole state. */
  a: number;
  me: OwnState | null;
  /** Who's being watched by whoever is out, with the same detail. */
  v?: [id: string, OwnState];
  p: PlayerRow[];
  e: GameEvent[];
  /** For each pickup, the spot of the map it's in (-1: where the map puts it), or -2 if it isn't there. */
  u: number[];
  r: ProjectileRow[];
  s: [number, number];
  z: ZoneState | null;
  g: GadgetRow[];
  w: Weather;
  l: LiftRow[];
  /** Things on wheels that have moved. */
  k?: RollRow[];
  /** Against the undead: how it's going, them, and the barricades. */
  h?: HordeState;
  f?: FoeRow[];
  b?: WallRow[];
  /** Hide and seek: how it's going. Until the hunt starts, those who seek don't get where the rest are. */
  o?: HuntState;
  /** Hunger games: how it's going and, each time it changes, everything there is to find. */
  c?: ArenaState;
  i?: LootRow[];
  /** Hunt of the humans: how it's going. */
  j?: ChaseState;
}
export type ServerMessage =
  | { t: 'welcome'; id: string }
  | { t: 'rooms'; list: RoomInfo[] }
  | MatchStart
  | Snapshot
  | { t: 'join'; p: RosterEntry }
  | { t: 'gone'; id: string; name: string; human: boolean }
  | { t: 'host'; id: string }
  /** Before the match: who's here, and the seconds left once everybody is ready. */
  | { t: 'wait'; people: Waiter[]; left: number | null; /** Seconds until it starts without those who aren't ready. */ due: number | null }
  /** The weapons one may start with, and the chosen one. */
  | { t: 'gifts'; list: string[]; first: string | null }
  /** Somebody says a quick message. Without a name: one of those who hide, and nobody is told which. */
  | { t: 'say'; from: string | null; phrase: string }
  /** It starts. */
  | { t: 'go' }
  /** Taken out of the room. */
  | { t: 'out'; text: string }
  /** The match is over; another one comes in some seconds. */
  | { t: 'over'; next: number }
  | { t: 'error'; text: string; fatal?: boolean }
  | { t: 'pong'; c: number };

// ---------- inputs ----------
const BUTTONS = ['fire', 'ads', 'jump', 'crouch', 'sprint', 'reload', 'grenade', 'knife', 'respawn', 'power', 'use'] as const;
const round = (v: number, k: number) => Math.round(v * k) / k;

/** What travels of an input. The client plays exactly this too, so both sides get the same result. */
export function packInput(i: Input): number[] {
  const mask = BUTTONS.reduce((m, b, k) => m | (i[b] ? 1 << k : 0), 0);
  return [i.seq ?? 0, round(i.forward, 100), round(i.right, 100), round(i.yaw, 1e4), round(i.pitch, 1e4), mask, i.slot ?? -1, round(i.view ?? 0, 1e3)];
}
export function readInput(a: readonly (number | null)[]): Input | null {
  if (a.length !== 8 || !a.every((n) => typeof n === 'number' && Number.isFinite(n))) return null;
  const [seq, forward, right, yaw, pitch, mask, slot, view] = a as [number, number, number, number, number, number, number, number];
  const unit = (v: number) => Math.min(1, Math.max(-1, v));
  if (!Number.isInteger(seq) || Math.abs(yaw) > 100) return null;
  const out: Input = { ...idleInput(), seq, forward: unit(forward), right: unit(right), yaw, pitch: Math.min(1.5, Math.max(-1.5, pitch)), slot: [0, 1, 2].includes(slot) ? slot : null, view };
  BUTTONS.forEach((b, k) => (out[b] = !!(mask & (1 << k))));
  return out;
}

// ---------- the receiver's own player ----------
const NUMBERS = [
  'x', 'y', 'z', 'vx', 'vy', 'vz', 'yaw', 'pitch', 'crouch', 'health', 'armor', 'current', 'ads', 'cooldown', 'reloading', 'swapping', 'throwing', 'knife', 'bloom', 'grenades', 'respawnIn', 'protectedFor', 'stride', 'shots', 'streak', 'burst', 'blind', 'burn', 'poison', 'slow', 'ammoFor', 'pulse', 'run', 'points', 'down', 'helped', 'mending', 'perkFor', 'bought', 'chill', 'frozen', 'dance', 'float', 'shrunk', 'tossed', 'homing',
] as const;
const FLAGS = ['alive', 'grounded', 'sprinting', 'prevFire', 'prevJump', 'prevGrenade', 'prevPower', 'prevUse', 'spare'] as const;
export interface OwnState {
  n: number[];
  f: number;
  w: [weapon: number, mag: number, reserve: number, mods: number][];
  l: string | null;
  /** Rewards kept, what the grenade button throws, and the special ammunition. */
  b: string[];
  k: [throwable: string, ammo: string | null, perk: number];
  /** Against the undead: what it has bought to change itself, as bits. */
  q?: number;
  /** What it's driving, what it can still take and the seconds left. */
  v?: [kind: number, health: number, left: number, yaw: number];
  /** Hunt of the humans: its side, and whom it's aiming a missile at. */
  h?: [side: number, aims: string | null];
  /** Hide and seek: its side and shape, and changes, noises and buttons. */
  o?: [...ShapeRow, swaps: number, whistle: number, hush: number, pressed: number];
}
const weaponIndex = (id: string) => ALL_WEAPONS.findIndex((w) => w.id === id);

/** Side (0: none, 1: seeks, 2: hides), object it looks like (-1: none), way it's turned (mrad), and whether it's settled. */
type ShapeRow = [side: number, thing: number, yaw: number, fixed: number];
const packShape = (p: Player): ShapeRow => [p.team === 'a' ? 1 : p.team === 'b' ? 2 : 0, p.form?.thing.index ?? -1, Math.round((p.form?.yaw ?? 0) * 1e4), +!!p.form?.fixed];
function applyShape(m: Match, p: Player, [side, index, yaw, fixed]: readonly number[]) {
  p.team = side === 1 ? 'a' : side === 2 ? 'b' : null;
  const thing = m.world.things[index!];
  p.form = thing ? { thing, yaw: yaw! / 1e4, fixed: !!fixed } : null;
}

const SIDES = [null, 'a', 'b'] as const;
/** On a client's copy: what somebody is driving. */
function applyRide(p: Player, n: number, health = 1, left = 1, yaw = p.ride?.yaw ?? p.yaw) {
  const kind = RIDE_KINDS[n];
  if (kind && p.ride?.kind === kind) Object.assign(p.ride, { health, left, yaw });
  else p.ride = kind ? { kind, health, left, yaw, home: { x: p.x, y: p.y, z: p.z, yaw: p.yaw }, kept: { weapons: [], current: 0 } } : null;
  p.size = kind ? RIDES[kind].size : 1;
}

export const packOwn = (p: Player, hiding = false, chased = false): OwnState => ({
  n: NUMBERS.map((k) => round(p[k], 1e5)),
  f: FLAGS.reduce((m, k, i) => m | (p[k] ? 1 << i : 0), 0),
  w: [...p.weapons].map((w) => (w ? [weaponIndex(w.id), w.mag, w.reserve, modsToBits(w.mods)] : [-1, 0, 0, 0])),
  l: p.lock,
  b: p.bank,
  k: [p.throwable, p.ammo, p.perk ? PERKS.indexOf(p.perk) : -1],
  ...(p.powers.length ? { q: powersToBits(p.powers) } : {}),
  ...(p.ride ? { v: [RIDE_KINDS.indexOf(p.ride.kind), Math.ceil(p.ride.health), round(p.ride.left, 100), round(p.ride.yaw, 1e5)] } : {}),
  ...(chased ? { h: [SIDES.indexOf(p.team), p.aims] } : {}),
  ...(hiding ? { o: [...packShape(p), p.swaps, round(p.whistle, 100), round(p.hush, 1000), +p.prevCrouch | (+p.prevReload << 1)] } : {}),
});
export function applyOwn(m: Match, p: Player, s: OwnState) {
  NUMBERS.forEach((k, i) => (p[k] = s.n[i]!));
  FLAGS.forEach((k, i) => (p[k] = !!(s.f & (1 << i))));
  p.weapons = [];
  s.w.forEach(([w, mag, reserve, mods], i) => ALL_WEAPONS[w] && (p.weapons[i] = { id: ALL_WEAPONS[w].id, mag, reserve, mods: bitsToMods(mods) }));
  p.lock = s.l;
  p.bank = [...s.b];
  p.throwable = s.k[0];
  p.ammo = s.k[1] as Ammo | null;
  p.perk = PERKS[s.k[2]] ?? null;
  p.powers = bitsToPowers(s.q ?? 0);
  if (s.v || p.ride) applyRide(p, s.v?.[0] ?? -1, s.v?.[1], s.v?.[2], s.v?.[3]);
  if (s.h) [p.team, p.aims] = [SIDES[s.h[0]] ?? null, s.h[1]];
  if (!p.ride) p.size = p.shrunk > 0 ? SHRUNK.size : 1;
  if (!s.o) return;
  applyShape(m, p, s.o);
  [p.swaps, p.whistle, p.hush] = [s.o[4], s.o[5], s.o[6]];
  p.prevCrouch = !!(s.o[7] & 1);
  p.prevReload = !!(s.o[7] & 2);
}

// ---------- everybody else ----------
/** id, x, y, z (cm), yaw, pitch (mrad), crouch, ads (%), flags, weapon, reload, throw (%, -1: no), kills, deaths, assists, score, attachments, effects, seconds left on the ground, help (%); in hide and seek, its shape; in the hunt of the humans, its side and how what it drives is turned (mrad) */
export type PlayerRow = [string, ...number[]];
const ROW_FLAGS = ['alive', 'grounded', 'sprinting'] as const;
const EFFECTS = ['blind', 'burn', 'poison', 'slow'] as const;
/** What the crazy weapons do to people: they come after the effects, in the same number. */
const DAZES = ['frozen', 'dance', 'float', 'shrunk'] as const;
const THROW = 0.6;

export function packPlayer(m: Match, p: Player): PlayerRow {
  const { def, state } = m.weapon(p);
  const flags = ROW_FLAGS.reduce((n, k, i) => n | (p[k] ? 1 << i : 0), 0) | (p.cooldown > 0 ? 8 : 0) | (p.protectedFor > 0 ? 16 : 0) | ((p.perk ? PERKS.indexOf(p.perk) + 1 : 0) << 5) | ((p.ride ? RIDE_KINDS.indexOf(p.ride.kind) + 1 : 0) << 8);
  const pct = (v: number) => Math.round(v * 100);
  return [
    p.id, pct(p.x), pct(p.y), pct(p.z), Math.round(p.yaw * 1000), Math.round(p.pitch * 1000), pct(p.crouch), pct(p.ads), flags, weaponIndex(def.id),
    p.reloading > 0 ? pct(1 - p.reloading / def.reload) : -1, p.throwing > 0 ? pct(1 - p.throwing / THROW) : -1, p.kills, p.deaths, p.assists, p.score, modsToBits(state.mods), [...EFFECTS, ...DAZES].reduce((n, k, i) => n | (p[k] > 0 ? 1 << i : 0), 0) | (p.chill > 0.25 ? 256 : 0), Math.ceil(p.down), pct(p.helped), ...(m.hunt ? packShape(p) : m.chase ? [SIDES.indexOf(p.team), Math.round((p.ride?.yaw ?? 0) * 1000)] : []),
  ];
}
/** Somebody whose whereabouts the receiver mustn't know: only what the table of scores needs. */
export const secretRow = (r: PlayerRow): PlayerRow => r.map((v, i) => (i === 0 || i === 9 || (i >= 12 && i <= 15) ? v : i === 10 || i === 11 || i === 21 ? -1 : i === 20 ? 2 : 0)) as PlayerRow;
export function applyScores(p: Player, r: PlayerRow) {
  [p.kills, p.deaths, p.assists, p.score] = r.slice(12, 16) as [number, number, number, number];
}
const turn = (a: number, b: number, k: number) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;

/** Places a player between two snapshots, `span` seconds apart. */
export function applyPlayer(m: Match, p: Player, a: PlayerRow, b: PlayerRow, k: number, span: number) {
  const n = (i: number) => {
    const [u, v] = [a[i] as number, b[i] as number];
    return u + (v - u) * k;
  };
  const [dx, dz] = [((b[1] as number) - (a[1] as number)) / 100, ((b[3] as number) - (a[3] as number)) / 100];
  // Back to life somewhere else: no gliding across the map.
  if (Math.hypot(dx, dz) > 2.5) return applyPlayer(m, p, k < 0.5 ? a : b, k < 0.5 ? a : b, 0, span);
  p.x = n(1) / 100;
  p.y = n(2) / 100;
  p.z = n(3) / 100;
  p.vx = dx / span;
  p.vz = dz / span;
  p.yaw = turn((a[4] as number) / 1000, (b[4] as number) / 1000, k);
  p.pitch = n(5) / 1000;
  p.crouch = n(6) / 100;
  p.ads = n(7) / 100;
  const flags = (k < 0.5 ? a : b)[8] as number;
  ROW_FLAGS.forEach((f, i) => (p[f] = !!(flags & (1 << i))));
  p.cooldown = flags & 8 ? 0.1 : 0;
  p.protectedFor = flags & 16 ? 0.1 : 0;
  p.perk = PERKS[((flags >> 5) & 7) - 1] ?? null;
  if (flags >> 8 || p.ride) applyRide(p, ((flags >> 8) & 7) - 1);
  const near = k < 0.5 ? a : b;
  const { id } = ALL_WEAPONS[near[9] as number] ?? ALL_WEAPONS[0]!;
  const bits = near[16] as number;
  if (p.weapons.length !== 1 || p.weapons[0]!.id !== id || modsToBits(p.weapons[0]!.mods) !== bits) p.weapons = [{ id, mag: 1, reserve: 0, mods: bitsToMods(bits) }];
  const def = weaponWith(id, p.weapons[0]!.mods);
  [...EFFECTS, ...DAZES].forEach((e, i) => (p[e] = (near[17] as number) & (1 << i) ? 0.1 : 0));
  p.chill = (near[17] as number) & 256 ? 0.5 : 0;
  if (!p.ride) p.size = p.shrunk > 0 ? SHRUNK.size : 1;
  p.down = near[18] as number;
  p.helped = (near[19] as number) / 100;
  p.current = 0;
  const [r, t] = [near[10] as number, near[11] as number];
  p.reloading = r < 0 ? 0 : Math.max(0.001, (1 - r / 100) * def.reload);
  p.throwing = t < 0 ? 0 : Math.max(0.001, (1 - t / 100) * THROW);
  if (near.length === 22) {
    p.team = SIDES[near[20] as number] ?? null;
    if (p.ride) p.ride.yaw = turn((a[21] as number) / 1000, (b[21] as number) / 1000, k);
  }
  if (near.length < 24) return;
  applyShape(m, p, near.slice(20) as number[]);
  if (p.form && a[21] === b[21]) p.form.yaw = turn((a[22] as number) / 1e4, (b[22] as number) / 1e4, k);
}

/** id, kind, x, y, z (cm), yaw (mrad), what it's doing, how far into it (%), health (%), alive, effects and what the crazy weapons do to it */
export type FoeRow = [string, number, number, number, number, number, number, number, number, number];
export function packFoe(p: Player): FoeRow {
  const f = p.foe!;
  const pct = (v: number) => Math.round(v * 100);
  return [
    p.id, FOES.findIndex((d) => d.id === f.kind), pct(p.x), pct(p.y), pct(p.z), Math.round(p.yaw * 1000), ACT_LIST.indexOf(f.act), f.act === 'walk' ? 0 : pct(Math.min(1, f.t / ACTS[f.act])),
    Math.ceil((p.health / f.max) * 100), (p.alive ? 16 : 0) | (f.frozen > 0 ? 32 : 0) | (f.cold > 0 ? 64 : 0) | (f.dance > 0 ? 128 : 0) | (f.float > 0 || f.toss > 0 ? 256 : 0) | (f.shrunk > 0 ? 512 : 0) | (f.veiled > 0 ? 1024 : 0) | EFFECTS.reduce((n, k, i) => n | (p[k] > 0 ? 1 << i : 0), 0),
  ];
}
export const foeKind = (r: FoeRow) => FOES[r[1]]?.id ?? 'walker';
export function applyFoe(p: Player, a: FoeRow, b: FoeRow, k: number, span: number) {
  const f = p.foe!;
  const [dx, dz] = [(b[2] - a[2]) / 100, (b[4] - a[4]) / 100];
  if (Math.hypot(dx, dz) > 2.5) return applyFoe(p, b, b, 0, span);
  p.x = (a[2] + (b[2] - a[2]) * k) / 100;
  p.y = (a[3] + (b[3] - a[3]) * k) / 100;
  p.z = (a[4] + (b[4] - a[4]) * k) / 100;
  p.vx = dx / span;
  p.vz = dz / span;
  p.yaw = turn(a[5] / 1000, b[5] / 1000, k);
  const near = k < 0.5 ? a : b;
  f.act = ACT_LIST[near[6]] ?? 'walk';
  const same = a[6] === b[6] && b[7] >= a[7];
  f.t = ((same ? a[7] + (b[7] - a[7]) * k : near[7]) / 100) * ACTS[f.act];
  f.max = foeById(f.kind).health;
  p.health = (near[8] / 100) * f.max;
  p.alive = !!(near[9] & 16);
  (['frozen', 'cold', 'dance', 'float', 'shrunk', 'veiled'] as const).forEach((e, i) => (f[e] = near[9] & (32 << i) ? 0.1 : 0));
  const { size, boss } = foeById(f.kind);
  p.size = size * (f.shrunk > 0 ? SHRUNK[boss ? 'boss' : 'size'] : 1);
  EFFECTS.forEach((e, i) => (p[e] = near[9] & (1 << i) ? 0.1 : 0));
}

/** id, kind, x, y, z (cm), yaw (mrad), weapon (-1: none), attachments, already open, match time it touches the ground at */
export type LootRow = [number, number, number, number, number, number, number, number, number, number];
export const packLoot = (l: Loot): LootRow => [l.id, LOOT.indexOf(l.kind), Math.round(l.x * 100), Math.round(l.y * 100), Math.round(l.z * 100), Math.round(l.yaw * 1000), l.weapon ? weaponIndex(l.weapon) : -1, modsToBits(l.mods), +l.open, round(l.due, 100)];
export function readLoot([id, kind, x, y, z, yaw, weapon, mods, open, due]: LootRow): Loot {
  const { id: gun } = ALL_WEAPONS[weapon] ?? {};
  return { id, kind: LOOT[kind] ?? 'ammo', x: x / 100, y: y / 100, z: z / 100, yaw: yaw / 1000, open: !!open, due, ...(gun ? { weapon: gun, mods: bitsToMods(mods) } : {}) };
}

/** id, owner, weapon, x, y, z, vx, vy, vz */
export type ProjectileRow = [number, string, string, number, number, number, number, number, number];
export const packProjectile = (p: Projectile): ProjectileRow => [p.id, p.owner, p.weapon, round(p.x, 100), round(p.y, 100), round(p.z, 100), round(p.vx, 10), round(p.vy, 10), round(p.vz, 10)];

/** id, owner, x, y, z, yaw, kind, radius; of a portal, also the other mouth and the seconds left */
export type GadgetRow = [number, string, number, number, number, number, number, number, ...number[]];
export const packGadget = (g: Gadget): GadgetRow => [g.id, g.owner, ...[g.x, g.y, g.z].map((v) => round(v, g.far ? 1e3 : 100)) as [number, number, number], round(g.yaw, g.far ? 1e4 : 100), GADGETS.indexOf(g.kind), round(g.spec?.radius ?? 0, 10), ...(g.far ? [round(g.far.x, 1e3), round(g.far.y, 1e3), round(g.far.z, 1e3), round(g.left, 10)] : [])];

/** Short numbers: millimetres are enough for effects. */
export const tidy = (v: unknown) => JSON.stringify(v, (_k, x: unknown) => (typeof x === 'number' ? round(x, 1000) : x));

export type { GameMap, Loadout };
