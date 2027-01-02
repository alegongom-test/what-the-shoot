import { Arena, ARENA, ARENA_LOOT, freshArena, lets, type ArenaState, type Loot } from './arena';
import type { Team } from '@wts/maps';
import { Bot, type BotLevel } from './bot';
import { Chat } from './chat';
import { FEATHER, FLASK, foeById, ROCK, SPIT, type FoeKind, type FoeState } from './foes';
import { freshHorde, Horde, POINTS, type HordeState } from './horde';
import { actThing, formBox, freshHunt, Hunt, HUNT, isHunter, isProp, moveThing, tollOf, type Form, type HuntState } from './props';
import { land, PETARDO, puddle, SHRUNK, stepDisc, stepHavoc, throughPortal, touched, unleash } from './havoc';
import { crashed, dazed, landed, onPeople } from './daze';
import { type BoostKind, fullHealth, POWER, useOf } from './powers';
import { deliver, noSale, priceIn } from './shop';
import { GATE_ITEM, type Gates } from './gates';
import { buildById, refundOf, stepTurrets, turretSpec } from './turrets';
import { Wall, WALL, type BuiltKind, type WallRow } from './walls';
import { modeById, rewardsOf, ZONE_TIME, type ModeDef, type ModeId } from './modes';
import { Rng } from './rng';
import { spotToWorld } from './rooms';
import type { PreparedMap } from './setup';
import { cleanMods, MODS, permitted, weaponWith, type Loadout, type Locked } from './mods';
import { fullRules, type RuleChanges, type Rules } from './rules';
import { CRAZY } from './crazy';
import { Chase, CHASE, freshChase, hullAhead, hullAt, isHull, SMOKE, SMOKE_SPEC, steer, veiled, type ChaseRole, type ChaseState, type HullKind } from './chase';
import { dismount, drive, HIRED, hiredName, RIDES, type Ride, type RideKind } from './rides';
import { AMMO, DECOYS, DRONE, MINES, PERK, QUAKE, STATUS, STREAK_LEVELS, streakFor, streakById, WASPS, type Ammo, type Perk, type StreakCounts } from './streaks';
import { damageAt, GRENADE, GRENADE_SPEC, isWeapon, KNIFE, KNIFE_SPEC, THROWABLES, throwableById, weaponById, WEAPONS, type ProjectileSpec, type WeaponDef } from './weapons';
import { BLAST_HOLES, chance, WEAKER, type BreakState, type Piece } from './breaks';
import { MEND } from './mend';
import type { Lift } from './lifts';
import { blowRollers, shove, stepRollers, type Roller } from './rolls';
import { rayThing } from './things';
import { BODY_RADIUS, STEP, WADE, type BoxCollider, type RayHit, type Surface, type Vec3, type World } from './world';

/**
 * A match: the whole game state and its rules, advanced in fixed steps. It knows nothing about
 * graphics, sound or input devices: it takes one `Input` per player and step, and tells what
 * happened through `events`. The same class can run in the browser or on a server.
 */
export const TICK = 1 / 60;

export interface Input {
  /** Wanted movement relative to the view, -1..1. */
  forward: number;
  right: number;
  yaw: number;
  pitch: number;
  fire: boolean;
  ads: boolean;
  jump: boolean;
  crouch: boolean;
  sprint: boolean;
  reload: boolean;
  grenade: boolean;
  knife: boolean;
  /** Uses the last reward earned by a streak. */
  power: boolean;
  /** While waiting to come back: don't wait any longer. */
  respawn: boolean;
  /** Calls a lift or, inside, goes over its floors. */
  use: boolean;
  /** Weapon index to switch to. */
  slot: number | null;
  /** Online: order number, and the match time at which the player was seeing the others. */
  seq?: number;
  view?: number;
}
export const idleInput = (): Input => ({
  forward: 0, right: 0, yaw: 0, pitch: 0, fire: false, ads: false, jump: false, crouch: false, sprint: false, reload: false, grenade: false, knife: false, power: false, respawn: false, use: false, slot: null,
});

export interface Carried {
  id: string;
  mag: number;
  reserve: number;
  mods?: string[];
}

export interface Player extends Vec3 {
  id: string;
  name: string;
  bot: Bot | null;
  team: Team | null;
  loadout: Loadout;
  alive: boolean;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  pitch: number;
  /** 0 standing … 1 crouched. */
  crouch: number;
  grounded: boolean;
  sprinting: boolean;
  health: number;
  /** Health it starts with, not counting what it has bought. */
  base: number;
  armor: number;
  weapons: Carried[];
  current: number;
  /** 0 hip … 1 aiming down sights. */
  ads: number;
  /** Seconds left; 0 = not doing it. */
  cooldown: number;
  reloading: number;
  swapping: number;
  throwing: number;
  /** Until the next stab may start. */
  knife: number;
  /** Shots left of a burst. */
  burst: number;
  bloom: number;
  grenades: number;
  /** What the grenade button throws. */
  throwable: string;
  /** Seconds left of each effect, who caused the harmful ones, and time to their next bite. */
  blind: number;
  burn: number;
  poison: number;
  slow: number;
  harmBy: string | null;
  /** What the crazy weapons do to people (see daze.ts): the cold so far, 0…1, and seconds left of the rest. */
  chill: number;
  frozen: number;
  dance: number;
  float: number;
  shrunk: number;
  /** Flying because of somebody. */
  tossed: number;
  tossedBy: string | null;
  harm: number;
  /** Kills towards the next reward, rewards kept, and those in use. */
  run: number;
  bank: string[];
  ammo: Ammo | null;
  ammoFor: number;
  perk: Perk | null;
  perkFor: number;
  pulse: number;
  /** A running copy of that player, and the seconds it has left. */
  decoyOf: string | null;
  lasts: number;
  /** What it's driving, and whether it only came to help: when it falls, it's gone (see rides.ts). */
  ride: Ride | null;
  hired: boolean;
  /** One of the undead, and how tall it is next to a person. */
  foe: FoeState | null;
  size: number;
  /** Against them: points to spend, seconds left on the ground (0: standing), how far the help has got (0…1), and getting up alone once. */
  points: number;
  down: number;
  helped: number;
  spare: boolean;
  /** Weapons it has bought in this match: each one makes the next ones dearer (see DEARER). */
  bought: number;
  /** Seconds it has been repairing something, and what. */
  mending: number;
  mendKey: string;
  /** What it has bought to change itself (see powers.ts). */
  powers: string[];
  /** Hide and seek: the shape taken, changes left, and seconds to the next noise and until one may make another. */
  form: Form | null;
  swaps: number;
  whistle: number;
  hush: number;
  /** Enemy the guided missile would follow. */
  lock: string | null;
  /** The one that fixes on a helicopter: on whom, and for how long it's been at it. */
  aims: string | null;
  homing: number;
  /** Seconds until coming back alone; people may do it sooner (RESPAWN). */
  respawnIn: number;
  protectedFor: number;
  /** Seconds since last hurt. */
  sinceHurt: number;
  kills: number;
  deaths: number;
  assists: number;
  score: number;
  streak: number;
  /** Shots fired: each one's spread comes from this number, so a client can foresee it. */
  shots: number;
  /** Who hurt this player during this life. */
  hurts: Map<string, { damage: number; at: number }>;
  /** Online: inputs received and not played yet. Null: `input` is read directly. */
  queue: Input[] | null;
  /** Last input played, inputs it may still play, and seconds without any. */
  ack: number;
  credit: number;
  starved: number;
  stride: number;
  input: Input;
  prevFire: boolean;
  prevJump: boolean;
  prevGrenade: boolean;
  prevPower: boolean;
  prevUse: boolean;
  prevCrouch: boolean;
  prevReload: boolean;
}

export interface Projectile extends Vec3 {
  id: number;
  owner: string;
  weapon: string;
  spec: ProjectileSpec;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  target: string | null;
  /** Stuck: seconds to go off, and to whom it's stuck, if anybody. */
  fuse?: number;
  stuck?: { player: string; x: number; y: number; z: number };
  /** One that comes back: whether it's on its way, and who it has hit since it last turned. */
  returning?: boolean;
  struck?: Set<string>;
  /** What somebody drives that it has reached. */
  into?: string;
}

/** What gadgets there are, drones and what the crazy weapons leave. The order matters for the network. */
export const GADGETS = ['drone', 'hole', 'hen', 'disco', 'flame', 'mine', 'tornado', 'acid', 'den', 'portal', 'piano', 'smoke'] as const;
export type GadgetKind = (typeof GADGETS)[number];
/** Something that acts by itself for a player. */
export interface Gadget extends Vec3 {
  id: number;
  kind: GadgetKind;
  owner: string;
  /** What it came out of, and how it ends. */
  weapon?: string;
  spec?: ProjectileSpec;
  yaw: number;
  health: number;
  left: number;
  wait: number;
  think: number;
  target: string | null;
  path: Vec3[];
  /** The other mouth of a portal; `yaw` is where the first one looks. */
  far?: Vec3;
}

/** Rewards that change the match for everybody. `team`: whose they are; in chaos, who suffers it. */
export interface Weather {
  moon: { left: number; owner: string; team: Team | null } | null;
  chaos: { left: number; owner: string; team: Team | null } | null;
  storm: { left: number; owner: string; team: Team | null } | null;
  quake: { left: number; owner: string; team: Team | null } | null;
}

export interface PickupState extends Vec3 {
  id: string;
  kind: 'weapon' | 'health' | 'armor' | 'ammo';
  weapon?: string;
  /** Seconds until it comes back; 0 = available. */
  backIn: number;
  /** Where the map puts it, and in which of its spots it is (see PreparedMap); -1: there. */
  home: Vec3;
  spot: number;
}

export interface ZoneState extends Vec3 {
  index: number;
  r: number;
  left: number;
  owner: Team | null;
  contested: boolean;
  acc: number;
}

/** Why somebody can't be born again: on the ground, somebody has just hurt them, or they've just done it. */
export type Stuck = 'down' | 'hurt' | 'soon';
/** Seconds without being hurt and between two, where being born again doesn't kill. */
export const REBORN = { calm: 5, every: 30 };
export type GameEvent =
  | { type: 'shot'; player: string; weapon: string; from: Vec3; traces: { to: Vec3; n: Vec3 | null; surface: Surface | 'body' | null }[] }
  | { type: 'launch'; player: string; weapon: string; from: Vec3 }
  | { type: 'dry'; player: string }
  | { type: 'reload'; player: string; weapon: string; time: number }
  | { type: 'swap'; player: string; weapon: string }
  | { type: 'throw' | 'stab'; player: string }
  /** A shot at somebody who has just come back and can't be hurt yet. */
  | { type: 'block'; attacker: string; victim: string; at: Vec3 }
  | { type: 'bounce'; at: Vec3 }
  | { type: 'hit'; attacker: string | null; victim: string; weapon: string; damage: number; head: boolean; at: Vec3; killed: boolean }
  | { type: 'kill'; killer: string | null; victim: string; weapon: string; head: boolean; dir: Vec3; assists: string[] }
  | { type: 'explosion'; at: Vec3; radius: number; weapon: string }
  | { type: 'flash' | 'stick'; at: Vec3 }
  | { type: 'earned' | 'power'; player: string; streak: string }
  | { type: 'zap'; from: Vec3; to: Vec3; gun?: boolean }
  /** A ray that goes over several places. */
  | { type: 'arc'; from: Vec3; to: Vec3[] }
  /** Somebody hits a drone, or it's over. */
  | { type: 'gadget'; attacker: string | null; at: Vec3; gone: boolean }
  /** A decoy vanishes. */
  | { type: 'poof'; at: Vec3 }
  | { type: 'glass'; id: string; at: Vec3; dir: Vec3 }
  | { type: 'prop'; id: string; at: Vec3; dir: Vec3; force: number }
  /** A cell of a wall or floor, or a piece of furniture or fence, gets worse or is put right (see breaks.ts). */
  | { type: 'hole'; cell: number; state: BreakState }
  | { type: 'piece'; piece: number; state: BreakState }
  /** A blow of the hammer; with the last one it's done. */
  | { type: 'mend'; player: string; at: Vec3; done: boolean }
  | { type: 'step'; player: string; at: Vec3; loud: boolean }
  | { type: 'jump'; player: string; at: Vec3 }
  /** `what`: not somebody's feet but something thrown, that begins there. */
  | { type: 'land'; player: string; at: Vec3; what?: Exclude<ProjectileSpec['land'], 'swarm'> | 'portal' | 'piano' }
  /** Goes through a portal, or a portal can't be opened there. */
  | { type: 'warp'; player: string; at: Vec3 }
  | { type: 'fizzle'; player: string; at: Vec3 }
  /** Two have changed places: where each one was. */
  | { type: 'trade'; player: string; victim: string; from: Vec3; to: Vec3 }
  | { type: 'spawn'; player: string }
  | { type: 'pickup'; player: string; id: string; kind: PickupState['kind']; weapon?: string }
  /** The undead: a round starts or ends, somebody falls or gets up, a boss announces something or hits the ground. */
  | { type: 'round'; round: number; boss: FoeKind | null }
  | { type: 'cleared'; round: number }
  | { type: 'down'; player: string; by: FoeKind | null }
  | { type: 'up'; player: string; by: string | null }
  | { type: 'bought'; player: string; item: string }
  | { type: 'sold'; player: string; points: number }
  /** Somebody has put points in the box for all (below zero: taken them), and what's in it now. */
  | { type: 'box'; player: string; points: number; left: number }
  /** Somebody would like a mate to take away what they built. */
  | { type: 'ask'; player: string; owner: string; kind: BuiltKind; at: Vec3 }
  /** Somebody falls into the sea. */
  | { type: 'splash'; at: Vec3 }
  /** Somebody wanted to be born again (see `rebirth`), and can't. */
  | { type: 'stuck'; player: string; why: Stuck }
  /** One freezes, one hits a wall flying, somebody stomps, a turret fires a missile, a crate comes. */
  | { type: 'freeze' | 'crash' | 'stomp' | 'squash' | 'pop' | 'crate' | 'aid'; at: Vec3 }
  /** Somebody starts driving something, or stops. */
  | { type: 'ride'; player: string; kind: RideKind; on: boolean; at: Vec3 }
  /** What came out of a shot of the slot machine, 0…3. */
  | { type: 'slots'; player: string; at: Vec3; roll: number }
  /** Something for everybody falls, or somebody takes it. */
  | { type: 'drop'; kind: BoostKind; at: Vec3 }
  | { type: 'boost'; kind: BoostKind; player: string }
  | { type: 'roar'; player: string; at: Vec3 }
  | { type: 'slam'; at: Vec3; radius: number }
  | { type: 'wall'; at: Vec3; gone: boolean }
  /** A door that has been paid for goes up. */
  | { type: 'gate'; player: string; gate: number; name: string; at: Vec3 }
  | { type: 'zone'; index: number }
  /** Hide and seek: the hunt starts or ends; somebody takes a shape or finds no room for it, makes a noise (and gets points), hits, or shoots a real object. */
  | { type: 'hunt' }
  | { type: 'found'; won: 'hunters' | 'props' }
  /** Hunger games: everybody may move, or hurt each other; the ring starts or stops closing; something good comes down; somebody opens a chest. */
  | { type: 'arena'; phase: 'peace' | 'open' }
  | { type: 'ring'; closing: boolean }
  | { type: 'supply'; at: Vec3 }
  | { type: 'open'; player: string; at: Vec3; prize: boolean }
  /** The hunt of the humans: it starts, the next place to be is told, or it's there already; what a hunter drove is over. */
  | { type: 'chase'; what: 'open' | 'next' | 'moved' }
  | { type: 'wreck'; player: string; kind: HullKind; at: Vec3; yaw: number; vx: number; vz: number }
  | { type: 'smoke'; at: Vec3 }
  | { type: 'morph' | 'blow'; player: string; at: Vec3 }
  | { type: 'cramped' | 'dare'; player: string }
  | { type: 'whistle'; player: string; at: Vec3; forced: boolean }
  | { type: 'toll'; player: string; cost: number }
  /** Somebody says one of the quick messages: see `heard`. */
  | { type: 'say'; player: string; phrase: string }
  /** The doors of a lift open, or close to leave. */
  | { type: 'lift'; at: Vec3; arrives: boolean }
  | { type: 'end' };

export const HEIGHT = { stand: 1.8, crouch: 1.18 };
const EYE = { stand: 1.65, crouch: 1.03 };
export const SPEED = { run: 4.9, sprint: 6.6, crouch: 2.3, ads: 0.62, crawl: 0.9 };
const GRAVITY = 16;
export const JUMP = 5.5;
/** Furthest a step can be pushed by what it bumps into. */
const LEAP = 0.25;
/** By a ladder, in m/s: how fast up and down, and the push of letting go with a jump. */
const CLIMB = { up: 2.6, down: 3, leap: 3, off: 3.6 };
const REGEN = { delay: 6, rate: 14 };
/** Seconds to come back: alone, and the least for whoever asks. Bots take something in between, or matches would be empty. */
export const RESPAWN = { auto: 10, least: 3, bots: [3, 6], dummies: 1.5 } as const;
/** Seconds without taking damage after coming back, unless one attacks. */
const PROTECTED = 1.5;
const PICKUP_BACK = { weapon: 30, health: 20, armor: 30, ammo: 20 };
/** How far a pickup would like to be from the others, from people and from where it was. */
const PICKUP_FAR = { others: 7, people: 5, before: 9 };
export const MAX_ARMOR = 100;
/** An assist: at least this damage, in the last seconds of the victim. */
const ASSIST = { damage: 20, time: 10 };
/** Online: how far back a shot may look for its target, seconds. */
const REWIND = 0.35;
const MAX_QUEUE = 30;
/** How far bots hear a shot, metres. */
const EARSHOT = 28;
const MOON = 0.35;
const STORM: ProjectileSpec = { speed: 26, gravity: 0, radius: 2.4, damage: 55, life: 4 };
const WASP: ProjectileSpec = { speed: 11, gravity: 0, radius: 1.5, damage: 50, life: 6, homing: 9, safe: true };
const MINE: ProjectileSpec = { speed: 0, gravity: 0, radius: MINES.radius, damage: MINES.damage, life: 0 };
/** Seconds until somebody can ask again for the same thing to be taken away. */
const ASK_AGAIN = 8;
/** Kills that don't count for the next reward: they come from one. */
const BY_REWARD = new Set(['drone', 'storm', 'burn', 'poison', 'chaos', 'turret-gun', 'turret-rocket', 'turret-tesla', 'bait', 'carom', 'mine', 'wasp', 'quake', 'tornado']);

/** How whatever flies under that name behaves. */
export const projectileSpec = (id: string): ProjectileSpec => (id === 'storm' ? STORM : id === 'spit' ? SPIT : id === 'rock' ? ROCK : id === 'feather' ? FEATHER : id === 'flask' ? FLASK : id === SMOKE ? SMOKE_SPEC : id === 'petardo' ? PETARDO : id === 'wasp' ? WASP : (turretSpec(id) ?? throwableById(id)?.spec ?? (isWeapon(id) ? weaponById(id).projectile : undefined) ?? GRENADE_SPEC));

const tall = (crouch: number) => HEIGHT.stand + (HEIGHT.crouch - HEIGHT.stand) * crouch;
export const heightOf = (p: { crouch: number; size?: number; form?: Form | null }) => p.form?.thing.h ?? tall(p.crouch) * (p.size ?? 1);
export const eyeOf = (p: { crouch: number; size?: number; form?: Form | null }) => p.form ? p.form.thing.h * 0.9 : (EYE.stand + (EYE.crouch - EYE.stand) * p.crouch) * (p.size ?? 1);
export const forwardOf = (yaw: number, pitch: number): Vec3 => ({
  x: -Math.sin(yaw) * Math.cos(pitch),
  y: Math.sin(pitch),
  z: -Math.cos(yaw) * Math.cos(pitch),
});

export interface MatchOptions {
  mode: ModeId;
  seed?: number;
  scoreLimit?: number;
  timeLimit?: number;
  /** A client's copy of a match played on a server: it foresees movement and shots, but decides nothing. */
  replica?: boolean;
  /** What nobody may use (see Locked). */
  locked?: Iterable<string>;
  /** Kills in a row that earn each reward, if not the usual ones of the mode. */
  rewards?: StreakCounts;
  /** What's different from usual. */
  rules?: RuleChanges;
  /** Hide and seek: who hunts first or, when it's drawn, who has already been. */
  hunter?: string;
  been?: ReadonlySet<string>;
  /** The hunt of the humans: who has asked to be what. */
  wishes?: ReadonlyMap<string, ChaseRole>;
  /** A stroll around the map while waiting: nobody can be hurt and nothing counts. */
  calm?: boolean;
}

export class Match {
  readonly mode: ModeDef;
  readonly world: World;
  readonly players: Player[] = [];
  readonly projectiles: Projectile[] = [];
  readonly gadgets: Gadget[] = [];
  readonly weather: Weather = { moon: null, chaos: null, storm: null, quake: null };
  readonly locked: Locked;
  readonly rules: Rules;
  readonly rewards: StreakCounts;
  readonly pickups: PickupState[];
  readonly teamScore: Record<Team, number> = { a: 0, b: 0 };
  zone: ZoneState | null = null;
  /** Against the undead: how it's going, who runs it (not on a client's copy) and the barricades. */
  horde: HordeState | null = null;
  readonly brain: Horde | null = null;
  readonly walls: Wall[] = [];
  /** Doors to pay for: null wherever everything is open. */
  readonly gates: Gates | null;
  /** Hide and seek: how it's going, and who runs it (not on a client's copy). */
  hunt: HuntState | null = null;
  readonly keeper: Hunt | null = null;
  /** Hunger games: how it's going, what's on the ground (`lootAt` changes when it does), and who runs it (not on a client's copy). */
  arena: ArenaState | null = null;
  loot: Loot[] = [];
  lootAt = 0;
  readonly host: Arena | null = null;
  /** The hunt of the humans: how it's going, and who runs it (not on a client's copy). */
  chase: ChaseState | null = null;
  readonly chaser: Chase | null = null;
  calm: boolean;
  readonly chat: Chat;
  readonly zoneCount: number;
  time = 0;
  over = false;
  readonly scoreLimit: number;
  readonly timeLimit: number;
  /** What happened since the last drain(). */
  events: GameEvent[] = [];
  readonly rng: Rng;
  readonly seed: number;
  readonly replica: boolean;
  /** Where everybody was, for the shots of players with latency. */
  private past: { time: number; at: Map<string, Body> }[] = [];
  private byId = new Map<string, Player>();
  private nextProjectile = 1;
  /** For where pickups turn up, so that nothing else depends on it. */
  private lots: Rng;
  private spawns: { at: Vec3; yaw: number; team?: Team }[];

  /** With one life each: too late to come in. */
  get late() {
    return !!(this.host?.late || this.chaser?.late);
  }
  constructor(
    readonly prepared: PreparedMap,
    opts: MatchOptions,
  ) {
    const { map, world, nav } = prepared;
    this.world = world;
    this.mode = modeById(opts.mode);
    this.gates = this.mode.id === 'horde' ? prepared.gates : null;
    // (Another match may have left them closed, and what comes next looks at the whole map.)
    prepared.gates?.reset(false);
    // Up on a railing one would get to places the undead can't reach.
    world.guard(!!this.mode.coop);
    // (The last one standing: nobody gets there by points, nor by waiting.)
    if (this.mode.last || this.mode.chase) opts = { ...opts, scoreLimit: 0, timeLimit: 0 };
    this.scoreLimit = opts.scoreLimit ?? 0;
    this.timeLimit = opts.timeLimit ?? 0;
    this.seed = opts.seed ?? 1;
    this.replica = !!opts.replica;
    this.calm = !!opts.calm;
    this.chat = new Chat(this);
    this.rules = fullRules(opts.rules, this.mode);
    this.rewards = opts.rewards ?? rewardsOf(this.mode);
    if (opts.scoreLimit === undefined) this.scoreLimit = this.mode.loadout === 'ladder' ? this.mode.scoreLimit : Math.round((this.mode.scoreLimit * this.rules.goal) / 100);
    if (opts.timeLimit === undefined) this.timeLimit = this.mode.timeLimit && this.rules.time * 60;
    // (Among those who hide, a chair that moves is somebody.)
    world.allowRolls(!this.mode.hide);
    world.allowBreaks(this.rules.breaks);
    const { crazy } = this.rules;
    // An explosion would search a whole room at once.
    this.locked = new Set([...(opts.locked ?? []), ...(crazy ? [] : [...CRAZY, ...MODS.filter((x) => x.crazy)].map((x) => x.id)), ...(this.mode.hide ? [...WEAPONS.filter((w) => w.projectile).map((w) => w.id), ...THROWABLES.map((t) => t.id)] : [])]);
    this.rng = new Rng(this.seed);
    this.lots = new Rng(this.seed + 7919);
    const at = (s: { p: [number, number]; level: string | null }) => spotToWorld(map.plan, s);
    const usable = map.spawns.filter((s) => nav.reachable(at(s)));
    this.spawns = usable.map((s) => {
      const n = nav.nodes[nav.nearest(at(s), 0.7)]!;
      return { at: { ...n }, yaw: s.yaw, team: s.team };
    });
    if (!this.spawns.length) this.spawns = nav.mainNodes.filter((_, i) => i % 97 === 0).map((i) => ({ at: { ...nav.nodes[i]! }, yaw: 0 }));
    this.gates?.reset(true);
    this.pickups = this.mode.pickups && (!this.calm || this.replica) ? map.pickups.filter((p) => !p.weapon || (!this.locked.has(p.weapon) && !this.mode.coop)).filter((p) => !this.mode.hide || p.kind === 'weapon').map((p) => ({ id: p.id, kind: p.kind, weapon: p.weapon, backIn: 0, spot: -1, home: at(p), ...at(p) })) : [];
    // What a map says is how many there are of each; where, only for weapons.
    if (!this.replica) for (const u of this.pickups) this.scatter(u);
    this.zoneCount = map.zones.length;
    if (this.calm) return;
    if (this.mode.id === 'zone' && map.zones.length) this.nextZone(ZONE_TIME);
    if (this.mode.coop || this.mode.lab) {
      if (!this.replica) this.brain = new Horde(this);
      this.horde = this.brain?.state ?? freshHorde();
    }
    if (this.mode.hide) {
      if (!this.replica) this.keeper = new Hunt(this, opts.hunter, opts.been);
      this.hunt = this.keeper?.state ?? freshHunt();
    }
    if (this.mode.last) {
      if (!this.replica) this.host = new Arena(this);
      this.arena = this.host?.state ?? freshArena();
    }
    if (this.mode.chase) {
      if (!this.replica) this.chaser = new Chase(this, opts.wishes, opts.been);
      this.chase = this.chaser?.state ?? freshChase();
    }
  }

  /** On a client's copy: the stroll is over and the match starts. */
  rouse() {
    this.calm = this.over = false;
    this.time = 0;
    for (const l of this.world.lifts) l.reset();
    this.world.allowRolls(!this.mode.hide);
    this.gates?.reset(true);
    if (this.mode.coop || this.mode.lab) this.horde = freshHorde();
    if (this.mode.hide) this.hunt = freshHunt();
    if (this.mode.last) [this.arena, this.loot] = [freshArena(), []];
    if (this.mode.chase) this.chase = freshChase();
  }

  // ---------- players ----------
  add(o: { id: string; name: string; bot?: BotLevel | 'dummy'; team?: Team; loadout: Loadout }): Player {
    let team: Team | null = null;
    if (this.mode.teams) {
      const n = (t: Team) => this.players.filter((p) => p.team === t && !p.decoyOf).length;
      team = o.team ?? (n('a') <= n('b') ? 'a' : 'b');
    }
    // Whoever comes late to hide, seeks.
    if (this.hunt) team = o.team ?? (this.hunt.phase === 'choose' ? 'b' : 'a');
    const p = this.create(o.id, o.name, team, o.loadout);
    if (o.bot) p.bot = new Bot(this, p, o.bot);
    if (this.mode.coop && this.horde) p.points = Math.round(((this.mode.bosses ? POINTS.bosses : POINTS.start) * this.rules.money) / 100) + POINTS.late * Math.max(0, this.horde.round - 1);
    this.spawn(p);
    // Too late to have a chance, or to be one more to beat.
    if (this.chaser) p.team = 'b';
    if (this.late) Object.assign(p, { alive: false, respawnIn: 9999 });
    return p;
  }

  private create(id: string, name: string, team: Team | null, loadout: Loadout): Player {
    const p: Player = {
      id, name, bot: null, team, loadout, alive: false,
      x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, crouch: 0, grounded: true, sprinting: false,
      health: this.rules.health, base: this.rules.health, armor: 0, weapons: [], current: 0, ads: 0, cooldown: 0, reloading: 0, swapping: 0, throwing: 0, knife: 0, burst: 0, bloom: 0, grenades: 0, throwable: GRENADE, lock: null, aims: null, homing: 0,
      foe: null, ride: null, hired: false, size: 1, points: 0, down: 0, helped: 0, spare: false, bought: 0, mending: 0, mendKey: '', powers: [],
      form: null, swaps: 0, whistle: 0, hush: 0,
      blind: 0, burn: 0, poison: 0, slow: 0, harmBy: null, chill: 0, frozen: 0, dance: 0, float: 0, shrunk: 0, tossed: 0, tossedBy: null, harm: 0, run: 0, bank: [], ammo: null, ammoFor: 0, perk: null, perkFor: 0, pulse: 0, decoyOf: null, lasts: 0,
      respawnIn: 0, protectedFor: 0, sinceHurt: 99, kills: 0, deaths: 0, assists: 0, score: 0, streak: 0, stride: 0,
      shots: 0, hurts: new Map(), queue: null, ack: 0, credit: 0, starved: 0,
      input: idleInput(), prevFire: false, prevJump: false, prevGrenade: false, prevPower: false, prevUse: false, prevCrouch: false, prevReload: false,
    };
    this.players.push(p);
    this.byId.set(id, p);
    return p;
  }

  /** A running copy of somebody. On a client, `id` comes from the server. */
  addDecoy(owner: Player, id = `${owner.id}~${this.nextProjectile++}`): Player {
    const p = this.create(id, owner.name, owner.team, owner.loadout);
    const a = this.rng.next() * Math.PI * 2;
    const at = this.world.resolve(owner.x + Math.cos(a) * 0.6, owner.z + Math.sin(a) * 0.6, owner.y + STEP, owner.y + HEIGHT.stand);
    Object.assign(p, { decoyOf: owner.id, lasts: streakById('decoys')!.time, alive: true, x: at.x, y: owner.y, z: at.z, yaw: a, input: { ...idleInput(), yaw: a } });
    p.weapons = owner.weapons.filter(Boolean).slice(0, 1).map((w) => ({ ...w }));
    if (!this.replica) {
      p.bot = new Bot(this, p, 'decoy');
      p.bot.reset();
    }
    return p;
  }
  /** One of the undead, without a place yet. */
  addFoe(id: string, kind: FoeKind): Player {
    const d = foeById(kind);
    const p = this.create(id, d.name, null, { primary: 'rifle', secondary: 'pistol' });
    p.foe = {
      kind, act: 'walk', t: 0, max: d.health, speed: 0, pace: 1, force: 1, done: false, thrown: 0, aloft: false, wait: 0, special: 0, think: 0, to: null, target: null, wall: null, pane: null, from: { x: 0, z: 0 },
      best: Infinity, idle: 0, hatch: 0, killer: null, chill: 0, frozen: 0, cold: 0, dance: 0, float: 0, toss: 0, shrunk: 0, veiled: 0, climb: null, tossedBy: null,
    };
    Object.assign(p, { alive: true, size: d.size, health: d.health });
    p.weapons = [this.fresh(p, 'pistol')];
    return p;
  }
  nextHired = 1;
  /** One who comes to help, without a place yet. */
  enlist(id: string): Player {
    const p = this.create(id, hiredName(id), null, { primary: 'rifle', secondary: 'pistol' });
    Object.assign(p, { hired: true, alive: true });
    if (!this.replica) p.bot = new Bot(this, p, 'hard');
    p.weapons = [this.fresh(p, 'rifle')];
    return p;
  }
  get hired(): Player[] {
    return this.players.filter((p) => p.hired && p.alive);
  }
  /** Those who really play, and them together with whoever came to help. */
  get people(): Player[] {
    return this.players.filter((p) => !p.decoyOf && !p.foe && !p.hired);
  }
  get crew(): Player[] {
    return this.players.filter((p) => !p.decoyOf && !p.foe);
  }

  /** Takes a player out of the match. */
  remove(id: string) {
    const p = this.byId.get(id);
    if (!p) return;
    const played = p.alive;
    p.alive = false;
    for (const d of this.players) if (d.decoyOf === id) d.lasts = 0;
    this.byId.delete(id);
    this.settle();
    if (played) {
      this.host?.killed(p);
      this.chaser?.killed(p);
    }
    this.players.splice(this.players.indexOf(p), 1);
  }

  /** Out until the next round or, if one was seeking, in the whole match: nothing to do but watching. */
  isOut(p: Player): boolean {
    return !p.alive && (!!this.mode.coop || !!this.arena || !!this.chase || (!!this.hunt && isHunter(p)));
  }
  /** Whether somebody who is out may look through another's eyes: never where those who hide are. */
  watches(p: Player, q: Player): boolean {
    return p !== q && q.alive && !q.foe && this.isOut(p) && (!this.hunt || isHunter(q)) && (!this.chase || p.team === q.team);
  }
  player(id: string | null | undefined): Player | undefined {
    return id ? this.byId.get(id) : undefined;
  }

  enemies(a: Player, b: Player) {
    if (this.calm || (this.arena && !lets(this.arena, a, b)) || a === b || (a.decoyOf ?? a.id) === (b.decoyOf ?? b.id)) return false;
    if (this.mode.coop || a.hired || b.hired || (a.foe && b.foe)) return !a.foe !== !b.foe;
    if (this.chase) return this.chase.phase === 'open' && a.team !== b.team;
    if (this.hunt) return a.team !== b.team;
    // In the chaos, one side can't tell who's who.
    return !this.mode.teams || a.team !== b.team || (!!this.weather.chaos && this.weather.chaos.team === a.team);
  }

  /** Whether the crosshair and the help to aim may react to somebody: never to one that passes for an object, nor to a foe that has vanished. */
  tells(a: Player, b: Player) {
    return this.enemies(a, b) && !b.form && !b.foe?.veiled;
  }

  spawn(p: Player) {
    if (this.hunt) {
      // Found: from now on, one of those who seek.
      if (isProp(p) && p.form) p.team = 'a';
      p.form = null;
      this.settle();
    }
    const own = this.spawns.filter((s) => this.mode.teams && s.team === p.team);
    // Team spawns count while the match starts; later the safest point anywhere wins.
    const every = this.time < 1 && own.length ? own : this.spawns;
    const open = this.gates ? every.filter((s) => !this.shut(s.at)) : every;
    const list = open.length ? open : every;
    let best = list[0]!;
    let bestScore = -Infinity;
    for (const s of list) {
      let score = this.rng.next() * 2;
      for (const q of this.players) {
        if (q === p || !q.alive) continue;
        const d = Math.hypot(q.x - s.at.x, q.z - s.at.z) + Math.abs(q.y - s.at.y) * 2;
        if (d < 1) score -= 60;
        if (this.hunt) score -= Math.max(0, 6 - d);
        else if (!this.enemies(p, q)) score += this.mode.coop ? -d * 0.5 : Math.max(0, 8 - d) * 0.2;
        else {
          score -= Math.max(0, 12 - d) * 2;
          if (d < 30 && this.world.sees(eyeAt(q), { x: s.at.x, y: s.at.y + 1.4, z: s.at.z })) score -= 12;
        }
      }
      if (score > bestScore) {
        bestScore = score;
        best = s;
      }
    }
    if (this.host) best = this.host.seat(p);
    Object.assign(p, {
      alive: true, ...best.at, vx: 0, vy: 0, vz: 0, yaw: best.yaw, pitch: 0, crouch: 0, grounded: true,
      health: fullHealth(p), armor: 0, ads: 0, cooldown: 0, reloading: 0, swapping: 0, throwing: 0, knife: 0, burst: 0, bloom: 0, lock: null, aims: null, homing: 0,
      blind: 0, burn: 0, poison: 0, slow: 0, chill: 0, frozen: 0, dance: 0, float: 0, shrunk: 0, tossed: 0, tossedBy: null, harm: 0, run: 0, ammo: null, ammoFor: 0, perk: null, perkFor: 0, pulse: 0, down: 0, helped: 0, mending: 0, protectedFor: PROTECTED, sinceHurt: 99, streak: 0,
    });
    p.hurts.clear();
    if (!p.foe) p.size = 1;
    p.input = { ...idleInput(), yaw: best.yaw };
    const l = p.loadout;
    const { ladder } = this.mode;
    if (ladder) this.give(p, [ladder[Math.min(ladder.length - 1, Math.max(0, p.score))]!]);
    else if (this.mode.loadout === 'shop') {
      // One starts with little and keeps what one has bought.
      if (!p.weapons.length) this.outfit(p);
    } else if (this.mode.loadout === 'found') this.give(p, [ARENA_LOOT.basic]);
    else this.give(p, [l.primary, l.secondary].map((id) => permitted(id, this.locked)), l.mods);
    const allowed = THROWABLES.filter((t) => !this.locked.has(t.id));
    p.throwable = (allowed.find((t) => t.id === l.throwable) ?? allowed[0])?.id ?? GRENADE;
    p.grenades = this.mode.loadout !== 'ladder' && this.mode.loadout !== 'found' && allowed.length ? this.rules.nades : 0;
    p.bot?.reset();
    this.events.push({ type: 'spawn', player: p.id });
  }

  /** Against the undead: what one starts with. It can be chosen again until the match starts. */
  outfit(p: Player) {
    const { first, secondary } = p.loadout;
    const gift = first && this.rules.gift && isWeapon(first) && !this.locked.has(first) && !weaponById(first).crazy ? [first] : [];
    this.give(p, [...gift, permitted(secondary, this.locked)]);
  }

  /** Replaces what a player carries. */
  give(p: Player, ids: string[], mods: Loadout['mods'] = {}) {
    p.weapons = ids.map((id) => this.fresh(p, id, cleanMods(id, mods[id], this.locked)));
    p.current = 0;
    p.reloading = 0;
    p.swapping = 0.35;
  }

  weapon(p: Player): { def: WeaponDef; state: Carried } {
    const state = p.weapons[p.current]!;
    return { def: weaponWith(state.id, state.mods, p.powers.includes('deft')), state };
  }

  /** How far somebody's health comes back up by itself. */
  private mends(p: Player) {
    // (A hunter gets better by hitting somebody, and no other way.)
    if (this.chase) return p.ride ? 0 : CHASE.regen;
    return this.arena ? Math.min(fullHealth(p), ARENA.regen) : fullHealth(p);
  }

  /** What a helicopter or a 4x4 takes. */
  rideHealth(kind: RideKind) {
    return RIDES[kind].health;
  }

  /** Ways the bots have worked out in this step. */
  ways = 0;

  /** Takes and clears the pending events. */
  drain(): GameEvent[] {
    const e = this.events;
    this.events = [];
    return e;
  }

  /** Whoever keeps still in the shape of something solid is as solid as it. */
  private solids = new Map<string, { key: string; box: BoxCollider }>();
  settle() {
    if (!this.hunt) return;
    const now = new Map(this.players.filter((p) => p.alive && p.form?.fixed && p.form.thing.solid).map((p) => [p.id, p]));
    const keyOf = (p: Player) => [p.form!.thing.index, p.x, p.y, p.z, p.form!.yaw].map((n) => n.toFixed(2)).join();
    for (const [id, s] of this.solids) {
      const p = now.get(id);
      if (p && keyOf(p) === s.key) continue;
      this.world.takeDown(s.box);
      this.solids.delete(id);
    }
    for (const [id, p] of now) if (!this.solids.has(id)) this.solids.set(id, { key: keyOf(p), box: this.world.putUp(formBox(p)) });
  }
  /** Downwards acceleration now. */
  get gravity() {
    const { gravity = 1 } = this.prepared.map;
    // (Where little is left already, that streak takes some more away, but not down to floating off.)
    return GRAVITY * (this.weather.moon ? Math.min(MOON, gravity * 0.6) : gravity);
  }

  // ---------- step ----------
  step(dt = TICK) {
    if (this.over) return;
    this.ways = 0;
    this.time += dt;
    const news = this.events.length;
    this.runLifts();
    this.settle();
    for (const p of this.players) {
      if (p.decoyOf && (!p.alive || (p.lasts -= dt) <= 0)) {
        this.vanish(p);
        continue;
      }
      if (p.foe) {
        if (!p.alive) {
          if (!this.brain || this.brain.remains(p, dt)) this.gone.push(p.id);
          continue;
        }
        this.suffer(p, dt);
        if (!p.alive || !this.brain) continue;
        this.brain.heal(p, dt);
        this.brain.think(p, dt);
        if (p.alive && p.foe.kind !== 'egg' && p.foe.act !== 'climb' && !p.foe.aloft) {
          this.move(p, dt);
          if (p.alive && this.world.atSea(p)) this.drown(p);
        }
        continue;
      }
      if (!p.alive && p.hired) {
        this.gone.push(p.id);
        continue;
      }
      if (!p.alive) {
        if (p.queue?.length) {
          p.ack = p.queue[p.queue.length - 1]!.seq ?? p.ack;
          p.input.respawn ||= p.queue.some((i) => i.respawn);
          p.queue.length = 0;
        }
        if (this.arena) continue;
        p.respawnIn -= dt;
        if (p.respawnIn <= 0 || (!this.hunt && p.input.respawn && p.respawnIn <= RESPAWN.auto - RESPAWN.least)) this.spawn(p);
        continue;
      }
      if (p.bot) p.input = p.bot.think(dt);
      p.sinceHurt += dt;
      p.protectedFor = Math.max(0, p.protectedFor - dt);
      this.suffer(p, dt);
      if (!p.alive) continue;
      if (!this.hunt && p.sinceHurt > REGEN.delay && p.health < this.mends(p) && p.poison <= 0 && p.down <= 0) p.health = Math.min(this.mends(p), p.health + REGEN.rate * dt);
      if (!p.queue) this.act(p, dt);
      else
        for (const i of this.takeInputs(p, p.queue, dt)) {
          p.input = i;
          this.act(p, dt);
        }
      if (p.alive && !this.replica && this.world.atSea(p)) this.drown(p);
      if (p.alive && !p.decoyOf && !p.ride && p.down <= 0 && !this.calm && !(this.hunt && isProp(p))) {
        if (this.host) this.host.state.phase !== 'ready' && this.host.collect(p);
        else this.collect(p);
      }
    }
    if (!this.replica) for (const r of stepRollers(this, dt)) this.rolled.add(r);
    for (const id of this.gone.splice(0)) this.remove(id);
    for (const p of this.players.filter((q) => q.decoyOf && !q.alive)) this.remove(p.id);
    this.remember();
    for (const u of this.pickups) if (u.backIn > 0 && (u.backIn = Math.max(0, u.backIn - dt)) === 0 && !this.replica) this.scatter(u);
    this.stepProjectiles(dt);
    this.stepGadgets(dt);
    this.stepWeather(dt);
    if (!this.calm) this.mode.tick?.(this, dt);
    this.brain?.tick(dt);
    if (this.brain) stepTurrets(this, dt);
    this.keeper?.tick(dt);
    if (!this.calm) this.host?.tick(dt);
    if (!this.calm) this.chaser?.tick(dt);
    if (!this.calm) this.checkEnd();
    this.chat.tick(news);
  }

  /** Things on wheels that have moved since somebody last looked. */
  readonly rolled = new Set<Roller>();
  /** Foes to be taken away at the end of the step. */
  private gone: string[] = [];

  /** Lifts decide and move, with everything that's in them. */
  private runLifts() {
    const { lifts } = this.world;
    if (!lifts.length) return;
    const bodies = this.players.filter((p) => p.alive);
    for (const l of lifts) {
      const what = l.run(this.time, bodies);
      if (what) this.events.push({ type: 'lift', at: { x: l.x, y: l.y + 1.5, z: l.z }, arrives: what === 'arrives' });
    }
    this.moveLifts(this.time, bodies);
  }
  /** Puts the lifts where they are at a moment, taking those bodies along. */
  moveLifts(time: number, riders: readonly Player[] = []) {
    for (const l of this.world.lifts) {
      const inside = [...riders, ...(riders.length && !this.replica ? this.projectiles : [])].filter((p) => l.holds(p));
      l.place(time);
      const dy = l.y - l.last;
      if (dy) for (const p of inside) p.y += dy;
    }
  }
  /** The lift a player can use from where it is. */
  liftBy(p: Vec3): { lift: Lift; inside: boolean; floor: number } | null {
    for (const lift of this.world.lifts) {
      if (lift.holds(p)) return { lift, inside: true, floor: lift.state.at };
      const floor = lift.callableFrom(p);
      if (floor !== null) return { lift, inside: false, floor };
    }
    return null;
  }

  /** What a player does by itself in one step. */
  private act(p: Player, dt: number) {
    // On the ground one crawls and shoots, and that's all.
    if (p.down > 0) p.input = { ...p.input, crouch: true, jump: false, sprint: false, ads: false, grenade: false, knife: false, power: false, use: false };
    if (this.calm) p.input = { ...p.input, fire: false, ads: false, grenade: false, knife: false, power: false };
    // At the start everybody waits in their place.
    if (this.arena?.phase === 'ready' && !this.calm) p.input = { ...idleInput(), seq: p.input.seq, yaw: p.input.yaw, pitch: p.input.pitch };
    if (p.ride && isHull(p.ride.kind)) {
      steer(this, p, dt);
      p.prevUse = p.input.use;
      return this.arm(p, dt);
    }
    if (p.ride) {
      drive(this, p, dt);
      p.prevUse = p.input.use;
      if (p.alive) this.arm(p, dt);
      return;
    }
    dazed(this, p, dt);
    if (!p.alive) return;
    if (p.input.use && !p.prevUse && !this.replica) this.use(p);
    this.mend(p, dt);
    p.prevUse = p.input.use;
    if (this.hunt) return this.seek(p, dt);
    if (p.alive) this.move(p, dt);
    if (p.alive) this.arm(p, dt);
  }

  /** Whether a place is behind a door nobody has paid for: nothing there can be used, bought, taken or broken. */
  shut(at: Vec3): boolean {
    return !!this.prepared.nav.closedAt?.(at);
  }
  /** The same for a pane: it's in the wall, so what matters is what it has at each side. */
  shutPane(b: BoxCollider): boolean {
    return !!this.prepared.nav.shut && [0.4, -0.4].some((d) => this.shut({ x: b.cx - b.uz * d, y: (b.y0 + b.y1) / 2, z: b.cz + b.ux * d }));
  }
  /** On whoever decides it, or on a copy that's told so: which doors are open. */
  openGates(bits: number) {
    if (!this.gates || this.gates.bits === bits) return;
    this.gates.set(bits);
    if (this.horde) this.horde.gates = bits;
    this.brain?.wallsChanged();
  }
  /** Where the box of reinforcements stays, in the maps that have a place for it. */
  get depot(): Vec3 | null {
    return this.horde && this.gates ? this.gates.depot : null;
  }

  /** The "use" button: whatever is closest at hand. */
  private use(p: Player) {
    const u = useOf(this, p);
    if (u?.kind === 'lift') u.lift.press(p, this.time);
    else if (u?.kind === 'loot') this.host?.use(p, u.loot);
    else if (u?.kind === 'crate') this.buy(p, 'x:crate');
    else if (u?.kind === 'aid') this.buy(p, 'x:aid');
    else if (u?.kind === 'gate') this.buy(p, `${GATE_ITEM}${u.gate.index}`);
    else if (u?.kind === 'built') {
      const owner = this.player(u.wall.owner);
      if (!owner || owner === p) return this.sell(u.wall, p);
      // It's somebody else's: they decide. Not a word more for a while.
      const key = `${p.id} ${u.wall.id}`;
      if ((this.asked.get(key) ?? -Infinity) > this.time - ASK_AGAIN) return;
      this.asked.set(key, this.time);
      this.events.push({ type: 'ask', player: p.id, owner: owner.id, kind: u.wall.kind ?? 'wall', at: { x: u.wall.x, y: u.wall.y + 0.5, z: u.wall.z } });
      // Bots don't mind.
      if (owner.bot) this.sell(u.wall, owner);
    }
  }
  private asked = new Map<string, number>();
  /** Takes away something built. What it's still worth goes to `owner`. */
  private sell(w: Wall, owner: Player) {
    const points = refundOf(w);
    owner.points += points;
    this.dropWall(w);
    this.events.push({ type: 'wall', at: { x: w.x, y: w.y + 0.5, z: w.z }, gone: true }, { type: 'sold', player: owner.id, points });
  }
  /** Repairs what it looks at while the button is held. It can't shoot meanwhile, and a hit makes it start again. */
  private mend(p: Player, dt: number) {
    if (!this.world.breaks || this.calm) return;
    const starts = p.input.use && !p.prevUse;
    if (!p.input.use || (!starts && !p.mending)) {
      p.mending = 0;
      return;
    }
    const u = useOf(this, p);
    if (u?.kind !== 'mend' || p.points < u.what.cost || (!starts && !this.replica && u.what.key !== p.mendKey)) {
      p.mending = 0;
      return;
    }
    const { at, cost, key, stretch, piece } = u.what;
    const blow = (t: number) => Math.floor(t / MEND.blow);
    const before = starts ? 0 : p.mending;
    p.mendKey = key;
    p.mending = before + dt;
    p.input = { ...p.input, fire: false, ads: false, grenade: false, knife: false, reload: false, sprint: false };
    if (this.replica) return;
    const done = p.mending >= MEND.time;
    if (starts || done || blow(p.mending) > blow(before)) {
      this.events.push({ type: 'mend', player: p.id, at, done });
      for (const q of this.players) if (q.bot && q.alive && this.enemies(q, p) && far(q, p) < MEND.earshot) q.bot.hears(p);
    }
    if (!done) return;
    p.mending = 0;
    p.points -= cost;
    if (piece) this.setPiece(piece, 0);
    else for (const cell of this.world.breaks.mendStretch(stretch!)) this.events.push({ type: 'hole', cell, state: 0 });
  }
  private setPiece(p: Piece, state: BreakState) {
    this.world.breaks!.setPiece(p.index, state);
    this.events.push({ type: 'piece', piece: p.index, state });
  }
  private wearCell(cell: number, damage: number) {
    // No holes to look or shoot into a closed room.
    if (this.gates && this.prepared.nav.shut) {
      const { at, n, thick } = this.world.breaks!.place(cell);
      const d = thick / 2 + 0.2;
      if ([1, -1].some((s) => this.shut({ x: at.x + n.x * d * s, y: at.y + n.y * d * s, z: at.z + n.z * d * s }))) return;
    }
    const state = this.world.breaks!.wear(cell, damage);
    if (state !== null) this.events.push({ type: 'hole', cell, state });
  }
  private wearPiece(p: Piece, damage: number) {
    const state = this.world.breaks!.wearPiece(p, damage);
    if (state !== null) this.events.push({ type: 'piece', piece: p.index, state });
  }
  /** A blast, or a blow of the big ones: opens some holes in each wall and floor it reaches, and breaks furniture. */
  shatter(at: Vec3, radius: number, damage: number) {
    const { breaks } = this.world;
    if (!breaks || this.replica || this.calm) return;
    const reaches = (to: Vec3, own?: Piece) => {
      const l = far(at, to);
      return l < 0.02 || !this.world.raycast(at, { x: (to.x - at.x) / l, y: (to.y - at.y) / l, z: (to.z - at.z) / l }, l, 'shot', (b) => !!b.loose || !!b.pane || (b.item !== undefined && !own) || !!own?.boxes.includes(b), true);
    };
    const reach = radius * 0.6;
    const cells = breaks.closest(at, reach, BLAST_HOLES).filter((c) => reaches(c.on));
    const pieces = breaks.pieces.map((p) => ({ p, d: Math.max(0, far(p.at, at) - p.size / 2) })).filter(({ p, d }) => d < radius && p.state < 2 && !this.shut(p.at) && reaches(p.at, p));
    for (const { cell, d } of cells) this.wearCell(cell, damage * 4 * (1 - d / reach));
    for (const { p, d } of pieces) this.wearPiece(p, damage * 2 * (1 - d / radius));
  }
  /** Most ammunition that fits for one of the weapons somebody carries. */
  reserveOf(p: Player, w: Carried) {
    const { reserve } = weaponWith(w.id, w.mods, p.powers.includes('deft'));
    return reserve && Math.max(1, Math.round((reserve * this.rules.ammo) / 100));
  }
  /** A weapon with everything that fits. */
  fresh(p: Player, id: string, mods: string[] = []): Carried {
    const w: Carried = { id, mag: weaponWith(id, mods).mag, reserve: 0, ...(mods.length ? { mods } : {}) };
    w.reserve = this.reserveOf(p, w);
    return w;
  }
  newId() {
    return this.nextProjectile++;
  }
  /** Shots and grenades cost nothing. */
  get endless() {
    return !!this.mode.infiniteAmmo || (this.horde?.boosts.endless ?? 0) > 0;
  }

  private seek(p: Player, dt: number) {
    if (isHunter(p) && this.hunt!.phase === 'choose') p.input = { ...idleInput(), yaw: p.input.yaw, pitch: p.input.pitch };
    if (p.form) moveThing(this, p, dt);
    else this.move(p, dt);
    if (!p.alive) return;
    if (isProp(p)) actThing(this, p, dt);
    else this.arm(p, dt);
  }

  /**
   * Inputs of an online player to play in this step: usually one; two to catch up after a hiccup of
   * the network; none while they don't arrive. Never more than time has gone by.
   */
  private takeInputs(p: Player, q: Input[], dt: number): Input[] {
    p.credit = Math.min(MAX_QUEUE, p.credit + 1);
    if (!q.length) {
      p.starved += dt;
      if (p.starved < 0.25) return [];
      p.credit = Math.max(0, p.credit - 1);
      return [{ ...idleInput(), yaw: p.yaw, pitch: p.pitch, crouch: p.input.crouch }];
    }
    p.starved = 0;
    if (q.length > MAX_QUEUE) q.splice(0, q.length - MAX_QUEUE);
    const out = q.splice(0, Math.min(q.length > 4 ? 2 : 1, p.credit));
    p.credit -= out.length;
    if (out.length) p.ack = out[out.length - 1]!.seq ?? p.ack;
    return out;
  }

  /** On a replica: plays an input of the own player ahead of the server. Returns what it would cause. */
  predict(p: Player, input: Input): GameEvent[] {
    const pending = this.events;
    this.events = [];
    p.input = input;
    this.act(p, TICK);
    const out = this.events;
    this.events = pending;
    return out;
  }

  private remember() {
    if (!this.players.some((p) => p.queue)) return;
    this.past.push({ time: this.time, at: new Map(this.players.filter((p) => p.alive).map((p) => [p.id, { x: p.x, y: p.y, z: p.z, crouch: p.crouch, size: p.size, form: p.form, turn: p.form?.yaw }])) });
    while (this.past[0]!.time < this.time - REWIND - 0.1) this.past.shift();
  }

  /** Body of a player as somebody saw it at `view`. */
  seenAt(q: Player, view: number): Body {
    // Whoever rides a lift is drawn on its floor, which every client knows for the present moment.
    if (this.world.lifts.some((l) => l.y !== l.last && l.holds(q))) return q;
    const t = Math.max(view, this.time - REWIND);
    for (let i = this.past.length - 1; i > 0; i--) {
      const [a, b] = [this.past[i - 1]!, this.past[i]!];
      if (a.time > t) continue;
      const p = a.at.get(q.id);
      const n = b.at.get(q.id);
      // Just come back to life, or beyond what's known.
      if (!p || !n || t > b.time || Math.hypot(p.x - n.x, p.z - n.z) > 1) break;
      const k = (t - a.time) / Math.max(1e-6, b.time - a.time);
      return { x: p.x + (n.x - p.x) * k, y: p.y + (n.y - p.y) * k, z: p.z + (n.z - p.z) * k, crouch: p.crouch + (n.crouch - p.crouch) * k, size: q.size, form: q.form, turn: p.turn !== undefined && n.turn !== undefined && p.form?.thing === n.form?.thing ? p.turn + Math.atan2(Math.sin(n.turn - p.turn), Math.cos(n.turn - p.turn)) * k : undefined };
    }
    return q;
  }

  private checkEnd() {
    const top = this.mode.teams ? Math.max(this.teamScore.a, this.teamScore.b) : Math.max(...this.players.map((p) => p.score), 0);
    if ((this.scoreLimit && top >= this.scoreLimit) || (this.timeLimit && this.time >= this.timeLimit)) this.finish();
  }
  finish() {
    if (this.over) return;
    this.over = true;
    this.events.push({ type: 'end' });
  }

  /** Players from first to last. */
  ranking(): Player[] {
    if (this.chase) {
      const { fallen, won } = this.chase;
      const at = (p: Player) => (p.team === (won === 'hunters' ? 'a' : 'b') ? 1e6 : 0) + (p.alive ? 1e5 : Math.max(0, fallen.indexOf(p.id)) * 10) + p.score;
      return this.people.sort((a, b) => at(b) - at(a));
    }
    if (this.arena) {
      // The later one falls, the better.
      const { out } = this.arena;
      const at = (p: Player) => (p.alive ? 1e6 + p.kills : out.indexOf(p.id));
      return this.people.sort((a, b) => at(b) - at(a));
    }
    return this.people.sort((a, b) => b.score - a.score || b.kills - a.kills || b.assists - a.assists || a.deaths - b.deaths);
  }

  /** Winning team or player ids; empty on a draw. */
  winners(): string[] {
    if (this.mode.coop) return [];
    if (this.chase) return this.chase.won ? this.people.filter((p) => p.team === (this.chase!.won === 'hunters' ? 'a' : 'b')).map((p) => p.id) : [];
    if (this.arena) return this.arena.won ? [this.arena.won] : [];
    if (this.hunt) return this.hunt.won ? this.people.filter((p) => (this.hunt!.won === 'hunters' ? isHunter(p) : isProp(p))).map((p) => p.id) : [];
    if (this.mode.teams) {
      const { a, b } = this.teamScore;
      if (a === b) return [];
      return this.players.filter((p) => p.team === (a > b ? 'a' : 'b')).map((p) => p.id);
    }
    const [first, second] = this.ranking();
    if (!first || (second && second.score === first.score)) return [];
    return [first.id];
  }

  nextZone(seconds: number) {
    const zones = this.prepared.map.zones;
    if (!zones.length) return;
    const index = this.zone ? (this.zone.index + 1) % zones.length : 0;
    const z = zones[index]!;
    this.zone = { index, ...spotToWorld(this.prepared.map.plan, z), r: z.r, left: seconds, owner: null, contested: false, acc: 0 };
    this.events.push({ type: 'zone', index });
  }

  // ---------- movement ----------
  /** On wheels: the same as on foot. */
  roll(p: Player, dt: number) {
    this.move(p, dt);
  }
  private move(p: Player, dt: number) {
    const i = p.input;
    const w = this.world;
    p.yaw = i.yaw;
    p.pitch = Math.max(-1.5, Math.min(1.5, i.pitch));
    const { def } = this.weapon(p);

    // Stand up only where there's room.
    let want = i.crouch ? 1 : 0;
    if (!want && p.crouch > 0 && w.ceilingHeight(p.x, p.z, p.y + 0.9) < p.y + HEIGHT.stand) want = 1;
    p.crouch += Math.max(-dt * 7, Math.min(dt * 7, want - p.crouch));

    let f = i.forward;
    let r = i.right;
    const mag = Math.hypot(f, r);
    if (mag > 1) {
      f /= mag;
      r /= mag;
    }
    // (The undead don't mind the water.)
    const wading = !p.foe && w.depth(p) > WADE.from;
    p.sprinting = !wading && i.sprint && f > 0.4 && p.crouch < 0.5 && !i.ads && !i.fire && p.throwing <= 0;
    let speed = p.sprinting ? SPEED.sprint : SPEED.run + (SPEED.crouch - SPEED.run) * p.crouch;
    if (p.down > 0) speed = SPEED.crawl;
    if (p.foe) speed = p.foe.speed;
    else if (p.ride) speed = RIDES[p.ride.kind].speed;
    else speed *= def.mobility * (p.powers.includes('legs') ? POWER.speed : 1) * (p.perk === 'turbo' ? PERK.speed : 1) * (1 + (SPEED.ads - 1) * p.ads);
    if (wading) speed *= WADE.slow;
    if (p.slow > 0 && !(p.foe && foeById(p.foe.kind).boss)) speed *= STATUS.slow;
    if (p.foe && p.foe.cold > 0) speed *= 0.5;
    speed *= (1 - 0.5 * p.chill) * (p.shrunk > 0 ? SHRUNK.speed : 1);
    const sin = Math.sin(p.yaw);
    const cos = Math.cos(p.yaw);
    const tx = (-sin * f + cos * r) * speed;
    const tz = (-cos * f - sin * r) * speed;
    const out = this.gadgets.length ? throughPortal(this, p, tx, tz) : null;
    if (out) {
      Object.assign(p, out);
      this.events.push({ type: 'warp', player: p.id, at: chestAt(p) });
    }
    const k = 1 - Math.exp(-dt * (p.grounded ? 14 : 3));
    p.vx += (tx - p.vx) * k;
    p.vz += (tz - p.vz) * k;

    // Ladders: towards it goes up, away from it goes down, and a jump lets go. The undead don't know how.
    const ladder = !p.ride && p.down <= 0 && p.float <= 0 && !p.foe && w.ladders.length ? w.ladderAt(p) : null;
    let held = false;
    if (ladder) {
      const go = Math.hypot(tx, tz);
      const to = go > 0.3 ? -(tx * ladder.nx + tz * ladder.nz) / go : 0;
      held = p.grounded ? to > 0.35 && ladder.y1 > p.y + STEP : p.vy <= (to > 0.35 ? 0.5 : 0) || p.vy === CLIMB.up;
      if (held && i.jump && !p.prevJump && !p.grounded) {
        held = false;
        p.vy = CLIMB.leap;
        p.vx = ladder.nx * CLIMB.off;
        p.vz = ladder.nz * CLIMB.off;
        this.events.push({ type: 'jump', player: p.id, at: pos(p) });
      } else if (held) {
        p.grounded = false;
        p.vy = to > 0.35 ? CLIMB.up : to < -0.35 ? -CLIMB.down : 0;
        // Close to it: not pushed out by going down, nor sideways in a hurry.
        const out = (p.x - ladder.x) * ladder.nx + (p.z - ladder.z) * ladder.nz;
        const pull = Math.min(p.vx * ladder.nx + p.vz * ladder.nz, out > 0.45 ? -1.5 : 0);
        const side = (p.vx * -ladder.nz + p.vz * ladder.nx) * 0.7;
        p.vx = ladder.nx * pull - ladder.nz * side;
        p.vz = ladder.nz * pull + ladder.nx * side;
        p.stride += Math.abs(p.vy) * dt;
        if (p.stride > 0.75) {
          p.stride = 0;
          this.events.push({ type: 'step', player: p.id, at: pos(p), loud: false });
        }
      }
    }

    if (i.jump && !p.prevJump && p.grounded && p.crouch < 0.7) {
      // In front of a low fence, as much as it takes to get over it.
      const go = Math.hypot(tx, tz);
      const top = go > 0.5 && !p.foe ? w.vaultAhead(p, tx / go, tz / go) : null;
      const jump = JUMP * (p.perk === 'turbo' ? PERK.jump : 1);
      p.vy = top === null ? jump : Math.max(jump, Math.sqrt(2 * this.gravity * (top - p.y - 0.12)));
      p.grounded = false;
      this.events.push({ type: 'jump', player: p.id, at: pos(p) });
    }
    p.prevJump = i.jump;

    // Horizontal, in short steps so nothing thin is skipped.
    // (The tall ones stoop to go through the doors.)
    const height = tall(p.crouch);
    const n = Math.max(1, Math.ceil((Math.hypot(p.vx, p.vz) * dt) / 0.1));
    const step = p.grounded ? STEP : 0.25;
    const [startX, startZ] = [p.x, p.z];
    for (let s = 0; s < n; s++) {
      const x0 = p.x;
      const z0 = p.z;
      const [x1, z1] = [x0 + (p.vx * dt) / n, z0 + (p.vz * dt) / n];
      // In the air over a flight of stairs, its slope lifts the feet: sinking into it would throw the body out sideways.
      const slope = p.grounded ? null : w.slopeUnder(x1, z1, p.y - 0.05, p.y + STEP);
      if (slope !== null && slope > p.y) {
        if (w.ceilingHeight(x1, z1, p.y + 0.9) < slope + height) continue;
        p.y = slope;
      }
      const q = w.resolve(x1, z1, p.y + step, p.y + height - 0.02);
      // Nothing moves a body further than it walked: that would take it to the other side of a wall.
      if (Math.hypot(q.x - x1, q.z - z1) > LEAP && !w.resolve(x0, z0, p.y + step, p.y + height - 0.02).hit) continue;
      // Over a wall or down from somewhere: that's not a way into a closed room either.
      if (this.prepared.nav.shut && this.shut({ x: q.x, y: p.y, z: q.z }) && !this.shut({ x: x0, y: p.y, z: z0 })) continue;
      p.x = q.x;
      p.z = q.z;
      if (p.grounded) {
        // Follow steps and slopes, up or down.
        const g = w.groundHeight(p.x, p.z, p.y + STEP);
        if (g > p.y - STEP) p.y = g > p.y + 0.02 && w.ceilingHeight(p.x, p.z, p.y + 0.9) < g + height ? ((p.x = x0), (p.z = z0), p.y) : g;
        else p.grounded = false;
      }
    }

    if (p.foe && p.foe.toss > 0) this.brain?.crash(p, Math.hypot(p.x - startX, p.z - startZ) / dt);
    if (p.tossed > 0) crashed(this, p, Math.hypot(p.x - startX, p.z - startZ) / dt);

    if (!p.grounded) {
      if (!held) p.vy -= this.gravity * dt;
      let y = p.y + p.vy * dt;
      if (p.vy > 0) {
        const c = w.ceilingHeight(p.x, p.z, p.y + height - 0.3);
        // Under a low ceiling the legs tuck in, so a jump still reaches the top of a crate.
        if (y + height > c) p.crouch = Math.min(1, Math.max(p.crouch, (HEIGHT.stand - (c - y)) / (HEIGHT.stand - HEIGHT.crouch)));
        const tucked = tall(p.crouch);
        if (y + tucked > c + 1e-6) {
          y = Math.max(p.y - 0.05, c - tucked);
          p.vy = 0;
        }
        // Jumping up a steep bank, not into it.
        const bed = w.ground ? w.bed(p.x, p.z) : -Infinity;
        if (y < bed && bed - y < 0.4) y = bed;
      } else {
        const g = w.groundHeight(p.x, p.z, p.y + 0.25);
        if (y <= g) {
          y = g;
          p.grounded = true;
          if (p.vy < -4 && !p.foe) this.events.push({ type: 'land', player: p.id, at: pos(p) });
          const speed = -p.vy;
          const fall = speed - 9.5;
          p.vy = 0;
          if (p.foe) {
            p.y = y;
            this.brain?.landed(p, speed);
          } else if (p.tossed > 0) {
            p.y = y;
            landed(this, p, speed);
          } else if (p.powers.includes('stomp')) {
            p.y = y;
            if (speed > 4) this.brain?.stomp(p);
          } else if (fall > 0) {
            p.y = y;
            this.damage(null, p, fall * 14 * this.splash(p), 'fall', false, pos(p), { x: 0, y: -1, z: 0 });
          }
        }
      }
      p.y = y;
    } else {
      p.vy = 0;
      const v = Math.hypot(p.vx, p.vz);
      p.stride += v * dt;
      if (p.stride > (p.sprinting ? 2.3 : 1.75)) {
        p.stride = 0;
        if (v > 1 && !p.foe) this.events.push({ type: 'step', player: p.id, at: pos(p), loud: v > 3.2 });
      }
    }
    // Bodies don't overlap. On stairs and ladders people do go through each other, or nobody would get up while somebody comes down.
    let aside: boolean | null = null;
    for (const q of this.players) {
      if (q === p || !q.alive || Math.abs(q.y - p.y) > 1.5 || (q.form && (q.form.fixed || p.y > q.y + q.form.thing.h - 0.05))) continue;
      const dx = p.x - q.x;
      const dz = p.z - q.z;
      const d = Math.hypot(dx, dz);
      const min = BODY_RADIUS * 2;
      if (d >= min) continue;
      if (!p.foe && !q.foe && ((aside ??= this.onSteps(p)) || this.onSteps(q))) continue;
      const push = Math.min(min - d, dt * 3);
      const [ux, uz] = d > 1e-4 ? [dx / d, dz / d] : [1, 0];
      const r2 = w.resolve(p.x + ux * push, p.z + uz * push, p.y + STEP, p.y + height - 0.02);
      p.x = r2.x;
      p.z = r2.z;
    }
  }

  private onSteps(p: Player): boolean {
    return !!this.world.ladderAt(p) || this.world.slopeUnder(p.x, p.z, p.y - 0.1, p.y + 0.1) !== null;
  }
  /** What's left of a fall's damage: water softens it. */
  splash(p: Vec3): number {
    return this.world.depth(p) > WADE.from ? WADE.fall : 1;
  }

  // ---------- weapons ----------
  private arm(p: Player, dt: number) {
    const i = p.input;
    // What's left over of a step counts for the next shot, so that fast weapons keep their rate.
    p.cooldown = Math.max(-dt, p.cooldown - dt);
    p.swapping = Math.max(0, p.swapping - dt);
    const [soon, free] = [KNIFE_SPEC.every - KNIFE_SPEC.strike, KNIFE_SPEC.every - KNIFE_SPEC.busy];
    const blade = p.knife;
    p.knife = Math.max(0, p.knife - dt);
    if (blade > soon && p.knife <= soon) this.stab(p);
    else if (i.knife && p.knife <= 0 && p.throwing <= 0) {
      p.knife = KNIFE_SPEC.every;
      p.reloading = 0;
      p.protectedFor = 0;
      this.events.push({ type: 'stab', player: p.id });
    }
    p.bloom *= Math.exp(-dt * 5);

    if (i.slot !== null && i.slot !== p.current && p.weapons[i.slot] && p.throwing <= 0) {
      p.current = i.slot;
      p.reloading = 0;
      p.swapping = 0.45;
      p.cooldown = p.burst = 0;
      p.bloom = 0;
      this.events.push({ type: 'swap', player: p.id, weapon: p.weapons[p.current]!.id });
    }
    const { def, state } = this.weapon(p);
    const stabbing = p.knife > free;
    const busy = p.swapping > 0 || p.throwing > 0 || stabbing;
    const aiming = i.ads && !busy && (p.reloading <= 0 || !!def.shellByShell);
    p.ads += Math.max(-dt / def.adsTime, Math.min(dt / def.adsTime, (aiming ? 1 : 0) - p.ads));
    if (def.projectile?.against) {
      // This one takes its time, and as long as it's kept on the same one.
      const on = def.projectile.homing && p.ads > 0.6 && p.reloading <= 0 && state.mag > 0 ? this.findLock(p) : null;
      p.homing = on && on === p.aims ? Math.min(CHASE.missile.lock, p.homing + dt) : 0;
      p.aims = on;
      p.lock = p.homing >= CHASE.missile.lock ? on : null;
    } else {
      p.lock = def.projectile?.homing && p.ads > 0.6 ? this.findLock(p) : null;
      p.homing = 0;
    }

    // Hand grenade.
    if (p.throwing > 0) {
      const before = p.throwing;
      p.throwing = Math.max(0, p.throwing - dt);
      if (before > 0.3 && p.throwing <= 0.3) this.throwGrenade(p);
    } else if (i.grenade && !p.prevGrenade && p.grenades > 0 && p.swapping <= 0 && !stabbing) {
      p.throwing = 0.6;
      p.reloading = 0;
      if (!this.endless) p.grenades--;
      this.events.push({ type: 'throw', player: p.id });
    }
    p.prevGrenade = i.grenade;
    if (i.power && !p.prevPower && !this.replica) this.usePower(p);
    p.prevPower = i.power;

    // Reload.
    const wantsFire = i.fire && (def.auto || !p.prevFire);
    if (p.reloading > 0) {
      p.reloading -= dt;
      if (def.shellByShell && wantsFire && state.mag > 0) p.reloading = 0;
      else if (p.reloading <= 0) {
        p.reloading = 0;
        const n = Math.min(def.shellByShell ? 1 : def.mag - state.mag, this.endless ? Infinity : state.reserve);
        state.mag += n;
        if (!this.endless) state.reserve -= n;
        if (def.shellByShell && state.mag < def.mag && (this.endless || state.reserve > 0)) this.startReload(p, def);
      }
    } else if (!busy && p.cooldown <= 0 && state.mag < def.mag && (i.reload || state.mag === 0) && (state.reserve > 0 || this.endless)) {
      this.startReload(p, def);
    }

    if (busy || p.reloading > 0 || state.mag <= 0) p.burst = 0;
    if ((wantsFire || p.burst > 0) && !busy && p.reloading <= 0 && p.cooldown <= 0) {
      if (state.mag > 0) {
        this.fire(p, def, state);
        if (def.burst) {
          p.burst = p.burst > 0 ? p.burst - 1 : def.burst.shots - 1;
          if (!p.burst) p.cooldown = def.burst.pause;
        }
      } else if (!p.prevFire) this.events.push({ type: 'dry', player: p.id });
    }
    p.prevFire = i.fire;
  }

  private startReload(p: Player, def: WeaponDef) {
    p.reloading = def.reload;
    this.events.push({ type: 'reload', player: p.id, weapon: def.id, time: def.reload });
  }

  /** Current half angle of the shot cone. */
  spreadOf(p: Player): number {
    const { def } = this.weapon(p);
    // (At the wheel it shakes, though less than on foot; in the air, hardly anything.)
    const v = (Math.hypot(p.vx, p.vz) / SPEED.run) * (p.ride?.kind === 'heli' ? 0.5 : p.ride?.kind === 'jeep' ? 1.5 : 1);
    const { moon } = this.weather;
    const still = def.steady && p.crouch > 0.7 ? def.steady : 1;
    // In low gravity only whoever caused it, and their team, shoot well in the air.
    // On a map with little of it everybody spends half their time up there: it matters less.
    const air = p.grounded ? 0 : !moon ? ((this.prepared.map.gravity ?? 1) < 0.7 ? 0.4 : 1) : moon.owner === p.id || (moon.team && moon.team === p.team) ? 0 : 1.6;
    const hip = def.spread * (1 + v * 0.7 + air * 1.4 - p.crouch * 0.3);
    const aim = def.adsSpread * (1 + v * 1.2 + air * 4 - p.crouch * 0.25);
    return (hip + (aim - hip) * p.ads) * still + p.bloom * (1 - p.ads * 0.55);
  }

  private aimRay(p: Player, spread: number, rng: Rng): Vec3 {
    const a = rng.next() * Math.PI * 2;
    // Denser towards the centre.
    const r = spread * Math.sqrt(rng.next()) * (0.5 + 0.5 * rng.next());
    return forwardOf(p.yaw + (Math.cos(a) * r) / Math.max(0.2, Math.cos(p.pitch)), p.pitch + Math.sin(a) * r);
  }

  private fire(p: Player, def: WeaponDef, state: Carried) {
    if (!(this.horde && this.endless)) state.mag--;
    p.cooldown += 1 / def.rate;
    p.protectedFor = 0;
    if (!def.silenced) for (const q of this.players) if (q.bot && q.alive && this.enemies(q, p) && Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z) < EARSHOT) q.bot.hears(p);
    const from = eyeAt(p);
    let hit = false;
    const rng = new Rng(textHash(p.id) ^ Math.imul(this.seed + ++p.shots, 0x9e3779b1));
    if (def.projectile && !def.crazy?.reach) {
      this.launch(p, def.id, def.projectile, this.aimRay(p, this.spreadOf(p), rng), 0.5, p.lock);
      this.events.push({ type: 'launch', player: p.id, weapon: def.id, from });
    } else if (def.crazy) {
      this.events.push({ type: 'shot', player: p.id, weapon: def.id, from, traces: unleash(this, p, def, this.aimRay(p, this.spreadOf(p) * 0.3, rng), state) });
    } else {
      const traces: Extract<GameEvent, { type: 'shot' }>['traces'] = [];
      const spread = this.spreadOf(p);
      const hurt = new Map<Player, { dmg: number; head: boolean; at: Vec3; dir: Vec3 }>();
      const worn: { t: ReturnType<Match['trace']>; power: number }[] = [];
      for (let n = 0; n < def.pellets; n++) {
        const d = this.aimRay(p, spread, rng);
        const t = this.trace(p, from, d, 200, 1, shotNumber(p, n));
        const power = damageAt(def, t.t) * t.kept;
        worn.push({ t, power });
        if (t.victim) {
          const base = power * (t.part === 'head' ? def.headshot : t.part === 'legs' ? 0.8 : 1);
          const h = hurt.get(t.victim);
          if (h) {
            h.dmg += base;
            h.head ||= t.part === 'head';
          } else hurt.set(t.victim, { dmg: base, head: t.part === 'head', at: t.to, dir: d });
        } else if (t.gadget) this.hitGadget(p, t.gadget, power, t.to);
        traces.push({ to: t.to, n: t.hit?.n ?? null, surface: t.victim ? 'body' : (t.hit?.surface ?? null) });
      }
      this.events.push({ type: 'shot', player: p.id, weapon: def.id, from, traces });
      hit = hurt.size > 0;
      // Once every pellet is on its way, so that they all meet the same.
      if (!this.replica)
        for (const { t, power } of worn) {
          const roller = this.world.rolling && t.hit?.box?.item !== undefined ? this.world.rollers.find((r) => r.thing.index === t.hit!.box!.item) : undefined;
          if (roller) {
            const l = Math.hypot(t.to.x - from.x, t.to.z - from.z) || 1;
            const k = Math.min(1.6, power * 0.025);
            shove(roller, t.to, ((t.to.x - from.x) / l) * k, ((t.to.z - from.z) / l) * k);
          }
          for (const q of t.pieces) this.wearPiece(q, power);
          if (t.cell !== null) this.wearCell(t.cell, power);
        }
      for (const [v, h] of hurt) {
        this.damage(p, v, h.dmg, def.id, h.head, h.at, h.dir);
        this.taint(p, v);
      }
    }
    if (!hit) this.toll(p, tollOf(def));
    p.bloom = Math.min(0.12, p.bloom + def.bloom);
  }

  /** The blow of the knife: whoever is closest in front, unless there's something solid in between. */
  private stab(p: Player) {
    if (this.replica) return;
    const from = eyeAt(p);
    const view = p.queue ? p.input.view : undefined;
    const fists = p.powers.includes('fists');
    let best: { t: number; player: Player; d: Vec3 } | null = null;
    for (const yaw of [0, 0.16, -0.16, 0.32, -0.32])
      for (const pitch of [0, -0.25, -0.5, 0.2]) {
        const d = forwardOf(p.yaw + yaw, Math.max(-1.5, Math.min(1.5, p.pitch + pitch)));
        const h = this.hitBody(p, from, d, best?.t ?? (fists ? POWER.reach : KNIFE_SPEC.reach), view);
        if (h && !this.world.raycast(from, d, h.t, 'shot', (b) => !!b.loose)) best = { t: h.t, player: h.player, d };
      }
    if (best) {
      if (fists) this.brain?.punch(p, best.player, best.d);
      this.damage(p, best.player, KNIFE_SPEC.damage * (fists ? POWER.knife : 1), KNIFE, false, along(from, best.d, best.t), best.d);
    }
    // Nobody there: it still breaks a window.
    else {
      this.trace(p, from, forwardOf(p.yaw, p.pitch), KNIFE_SPEC.reach, 1);
      if (this.hunt && this.world.raycast(from, forwardOf(p.yaw, p.pitch), KNIFE_SPEC.reach, 'shot')?.box?.item !== undefined) this.toll(p, HUNT.blade);
    }
  }

  /** Hide and seek: what a hunter pays for shooting at nobody. */
  private toll(p: Player, cost: number) {
    if (this.replica || this.hunt?.phase !== 'hunt' || !isHunter(p)) return;
    this.events.push({ type: 'toll', player: p.id, cost });
    this.damage(null, p, cost, 'toll', false, pos(p), { x: 0, y: -1, z: 0 });
  }

  /**
   * A bullet's way: knocks loose objects, breaks panes and stops at a body or something solid. Damaged
   * furniture may let it through, weaker: `shot` decides, the same everywhere. `pieces` and `cell` are
   * what it wears down.
   */
  private trace(shooter: Player, o: Vec3, d: Vec3, max: number, force: number, shot = 0) {
    const { breaks } = this.world;
    const pieces: Piece[] = [];
    let kept = 1;
    const through = new Set<object>();
    let hit: RayHit | null = null;
    const body = this.hitBody(shooter, o, d, max, shooter.queue ? shooter.input.view : undefined);
    const drone = this.gadgetAhead(shooter, o, d, body?.t ?? max);
    const hull = this.chase ? hullAhead(this, shooter, o, d, drone?.t ?? body?.t ?? max) : null;
    const limit = hull?.t ?? drone?.t ?? body?.t ?? max;
    for (let guard = 0; guard < 20; guard++) {
      hit = this.world.raycast(o, d, limit, 'shot', (b) => through.has(b));
      if (!hit?.box) break;
      const at = along(o, d, hit.t);
      if (this.replica && (hit.box.loose || hit.box.pane)) {
        // The server will tell.
      } else if (hit.box.loose) this.events.push({ type: 'prop', id: hit.box.loose, at, dir: d, force });
      else if (hit.box.pane) {
        if (this.world.breakPane(hit.box.pane)) this.events.push({ type: 'glass', id: hit.box.pane, at, dir: d });
      } else {
        const piece = breaks?.pieceOf(hit.box, at);
        if (piece) pieces.push(piece);
        if (!piece || !breaks!.lets(piece, shot)) break;
        kept *= WEAKER;
        for (const b of piece.boxes) through.add(b);
      }
      through.add(hit.box);
      hit = null;
    }
    // Railings don't stop bullets, but one in three hits a bar.
    if (breaks && !this.replica)
      for (const f of this.world.fencesAhead(o, d, hit?.t ?? limit)) {
        const piece = f.box.shot ? null : breaks.pieceOf(f.box, along(o, d, f.t));
        if (piece && chance(shot + 77, piece.index) < 1 / 3) pieces.push(piece);
      }
    const end = hit?.t ?? limit;
    const cell = breaks && hit?.panel !== undefined ? breaks.cellAt(hit.panel, along(o, d, end)) : null;
    const spent = { kept, pieces, cell };
    if (hit) return { ...spent, t: hit.t, to: along(o, d, hit.t), hit, victim: null, part: null, gadget: null };
    if (hull) return { ...spent, t: limit, to: along(o, d, limit), hit: { t: limit, n: { x: -d.x, y: -d.y, z: -d.z }, surface: 'metal' } as RayHit, victim: null, part: null, gadget: null };
    if (drone) return { ...spent, t: limit, to: along(o, d, limit), hit: null, victim: null, part: null, gadget: drone.gadget };
    return { ...spent, t: limit, to: along(o, d, limit), hit: null, victim: body?.player ?? null, part: body?.part ?? null, gadget: null };
  }

  private hitBody(shooter: Player | null, o: Vec3, d: Vec3, max: number, view?: number) {
    let best: { t: number; player: Player; part: BodyPart } | null = null;
    for (const q of this.players) {
      if (!q.alive || q === shooter || (shooter && !this.enemies(shooter, q))) continue;
      const h = rayBody(o, d, view === undefined ? q : this.seenAt(q, view), best?.t ?? max);
      if (h) best = { ...h, player: q };
    }
    return best;
  }

  /** Visible enemy closest to the crosshair, for the guided missile. */
  private findLock(p: Player): string | null {
    const eye = eyeAt(p);
    const f = forwardOf(p.yaw, p.pitch);
    const against = this.weapon(p).def.projectile?.against;
    let best: string | null = null;
    let bestC = Math.cos(0.2);
    for (const q of this.players) {
      if (!q.alive || !this.enemies(p, q) || (against && q.ride?.kind !== against)) continue;
      const c = this.heart(q);
      const d = { x: c.x - eye.x, y: c.y - eye.y, z: c.z - eye.z };
      const l = Math.hypot(d.x, d.y, d.z);
      const cos = (d.x * f.x + d.y * f.y + d.z * f.z) / Math.max(l, 1e-6);
      if (cos > bestC && this.world.sees(eye, c) && !(this.chase && veiled(this, eye, c))) {
        bestC = cos;
        best = q.id;
      }
    }
    return best;
  }

  /** Where a missile goes for. */
  heart(q: Player): Vec3 {
    if (!isHull(q.ride?.kind)) return chestAt(q);
    const c = hullAt(q);
    return { x: c.x, y: c.y + 1, z: c.z };
  }

  private throwGrenade(p: Player) {
    const d = forwardOf(p.yaw, Math.min(1.4, p.pitch + 0.14));
    p.protectedFor = 0;
    this.launch(p, p.throwable, projectileSpec(p.throwable), d, 0.35, null);
  }

  launch(p: Player, weapon: string, spec: ProjectileSpec, d: Vec3, ahead: number, target: string | null) {
    if (this.replica) return;
    const o = eyeAt(p);
    // Never born on the far side of a wall.
    const wall = this.world.raycast(o, d, ahead + 0.1, 'shot', (b) => !!b.loose);
    const at = along(o, d, wall ? Math.max(0, wall.t - 0.1) : ahead);
    this.projectiles.push({
      id: this.nextProjectile++, owner: p.id, weapon, spec, ...at, age: 0, target,
      vx: d.x * spec.speed + (spec.bounce || spec.sticks ? p.vx * 0.5 : 0),
      vy: d.y * spec.speed,
      vz: d.z * spec.speed + (spec.bounce || spec.sticks ? p.vz * 0.5 : 0),
    });
  }

  private stepProjectiles(dt: number) {
    for (let k = this.projectiles.length - 1; k >= 0; k--) {
      const r = this.projectiles[k]!;
      const owner = this.player(r.owner) ?? null;
      r.age += dt;
      if (r.fuse !== undefined) {
        const on = this.player(r.stuck?.player);
        if (on?.alive) Object.assign(r, { x: on.x + r.stuck!.x, y: on.y + r.stuck!.y, z: on.z + r.stuck!.z });
        else r.stuck = undefined;
        if ((r.fuse -= dt) > 0) continue;
        this.projectiles.splice(k, 1);
        this.explode(r, owner);
        continue;
      }
      if (r.spec.back) {
        if (stepDisc(this, r, owner, dt)) this.projectiles.splice(k, 1);
        continue;
      }
      r.vy -= r.spec.gravity * dt;
      const target = this.player(r.target);
      if (r.spec.homing && target?.alive && r.age > 0.15) {
        const c = this.heart(target);
        const v = Math.hypot(r.vx, r.vy, r.vz);
        const l = Math.hypot(c.x - r.x, c.y - r.y, c.z - r.z) || 1;
        // Turn the velocity towards the target, at most homing·dt radians.
        const a = { x: r.vx / v, y: r.vy / v, z: r.vz / v };
        const b = { x: (c.x - r.x) / l, y: (c.y - r.y) / l, z: (c.z - r.z) / l };
        const ang = Math.acos(Math.max(-1, Math.min(1, a.x * b.x + a.y * b.y + a.z * b.z)));
        const t = ang < 1e-4 ? 1 : Math.min(1, (r.spec.homing * dt) / ang);
        const m = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t };
        const ml = Math.hypot(m.x, m.y, m.z) || 1;
        const v2 = Math.min(r.spec.against ? r.spec.speed : 26, v + dt * 7);
        r.vx = (m.x / ml) * v2;
        r.vy = (m.y / ml) * v2;
        r.vz = (m.z / ml) * v2;
      }
      let left = dt;
      let done = r.age >= r.spec.life;
      for (let guard = 0; guard < 4 && left > 1e-5 && !done; guard++) {
        const v = Math.hypot(r.vx, r.vy, r.vz);
        if (v < 1e-3) break;
        const d = { x: r.vx / v, y: r.vy / v, z: r.vz / v };
        const reach = v * left;
        const body = r.spec.bounce ? null : this.hitBody(r.age > 0.4 ? null : owner, r, d, reach + 0.05);
        // (It goes off close enough, without having to touch it.)
        const hull = this.chase && !r.spec.bounce ? hullAhead(this, owner, r, d, reach + 0.05, 0.35) : null;
        const hit = this.world.raycast(r, d, reach + 0.05, r.spec.bounce ? 'throw' : 'shot', (b) => {
          if (b.loose) return true;
          if (b.pane && !r.spec.bounce) return false;
          return false;
        });
        const inside = hull ?? (r.spec.against && body?.player.ride ? body : null);
        if (inside && (!hit || inside.t < hit.t)) {
          Object.assign(r, along(r, d, Math.max(0, inside.t - 0.05)));
          if (!owner || this.enemies(owner, inside.player)) r.into = inside.player.id;
          done = true;
        } else if (body && (!hit || body.t < hit.t) && (body.player === owner || !owner || this.enemies(owner, body.player))) {
          Object.assign(r, along(r, d, Math.max(0, body.t - 0.05)));
          const b = body.player;
          if (r.spec.sticks) r.stuck = { player: b.id, x: r.x - b.x, y: r.y - b.y, z: r.z - b.z };
          done = true;
        } else if (hit) {
          if (hit.box?.pane && this.world.breakPane(hit.box.pane)) {
            this.events.push({ type: 'glass', id: hit.box.pane, at: along(r, d, hit.t), dir: d });
            continue;
          }
          Object.assign(r, along(r, d, Math.max(0, hit.t - 0.05)));
          if (!r.spec.bounce) done = true;
          else {
            const vn = r.vx * hit.n.x + r.vy * hit.n.y + r.vz * hit.n.z;
            const e = 1 + r.spec.bounce;
            r.vx = (r.vx - e * vn * hit.n.x) * 0.78;
            r.vy = (r.vy - e * vn * hit.n.y) * (hit.n.y ? 1 : 0.78);
            r.vz = (r.vz - e * vn * hit.n.z) * 0.78;
            if (hit.n.y > 0 && Math.abs(r.vy) < 0.6) r.vy = 0;
            if (Math.abs(vn) > 1.2) this.events.push({ type: 'bounce', at: pos(r) });
            left -= left * Math.min(1, hit.t / Math.max(reach, 1e-6)) + 1e-4;
          }
        } else {
          Object.assign(r, along(r, d, reach));
          left = 0;
        }
      }
      r.y = Math.max(r.y, this.world.bed(r.x, r.z) + 0.02);
      if (done && r.spec.sticks && r.age < r.spec.life) {
        r.fuse = r.spec.sticks;
        r.vx = r.vy = r.vz = 0;
        this.events.push({ type: 'stick', at: pos(r) });
      } else if (done) {
        this.projectiles.splice(k, 1);
        this.explode(r, owner);
      }
    }
  }

  explode(r: Projectile, owner: Player | null) {
    if (r.spec.land) return land(this, r, owner);
    if (r.spec.smoke) {
      this.gadgets.push({ id: this.newId(), kind: 'smoke', owner: r.owner, x: r.x, y: r.y + 1, z: r.z, yaw: 0, health: 1, left: CHASE.smoke, wait: 0, think: 0, target: null, path: [], spec: r.spec });
      this.events.push({ type: 'smoke', at: pos(r) });
      return;
    }
    if (r.spec.against) {
      const at = pos(r);
      this.events.push({ type: 'explosion', at, radius: r.spec.radius, weapon: r.weapon });
      const q = this.player(r.into);
      if (q) this.chaser?.strike(owner, q, r.spec, at);
      return;
    }
    const at = { x: r.x, y: r.y + 0.05, z: r.z };
    const R = r.spec.radius;
    if (r.spec.flash) return this.dazzle(at, R, owner);
    const foes = ['spit', 'rock', 'feather', 'flask'].includes(r.weapon);
    /** Nothing bursts: it only splashes. */
    const soft = foes && r.weapon !== 'rock';
    if (r.weapon === 'flask') puddle(this, r.owner, r);
    this.events.push({ type: 'explosion', at, radius: R, weapon: r.weapon });
    if (!soft) {
      this.shatter(at, R, r.spec.damage);
      if (!this.replica) blowRollers(this, at, R, 7);
    }
    for (const b of this.world.boxes) {
      if (b.gone || (!b.pane && !b.loose)) continue;
      const c = { x: b.cx, y: (b.y0 + b.y1) / 2, z: b.cz };
      const d = Math.hypot(c.x - at.x, c.y - at.y, c.z - at.z);
      if (d > R || (b.pane ? this.shutPane(b) : this.shut(c))) continue;
      const dir = d > 1e-3 ? { x: (c.x - at.x) / d, y: (c.y - at.y) / d, z: (c.z - at.z) / d } : { x: 0, y: 1, z: 0 };
      if (b.loose) this.events.push({ type: 'prop', id: b.loose, at: c, dir, force: 3 * (1 - d / R) + 1 });
      else if (this.world.breakPane(b.pane!)) this.events.push({ type: 'glass', id: b.pane!, at: c, dir });
    }
    for (const g of [...this.gadgets]) if (g.kind === 'drone' && Math.hypot(g.x - at.x, g.y - at.y, g.z - at.z) < R && (!owner || this.against(owner, g))) this.hitGadget(owner, g, r.spec.damage * 0.6, pos(g));
    for (const q of [...this.players]) {
      if (!q.alive || (owner && q !== owner && !this.enemies(owner, q)) || (q === owner && r.weapon === 'storm') || (foes && q.foe) || (r.spec.safe && (q === owner || (!q.foe && !!this.mode.coop)))) continue;
      const c = chestAt(q);
      const d = Math.max(0, Math.hypot(c.x - at.x, c.y - at.y, c.z - at.z) - 0.35);
      if (d >= R) continue;
      const clear = [c, eyeAt(q), { x: q.x, y: q.y + 0.3, z: q.z }].some((t) => this.blastReaches(at, t));
      if (!clear) continue;
      const k = 1 - d / R;
      const l = Math.hypot(c.x - at.x, c.y - at.y, c.z - at.z) || 1;
      const dir = { x: (c.x - at.x) / l, y: (c.y - at.y) / l, z: (c.z - at.z) / l };
      const heavy = !!q.foe && (q.foe.kind === 'egg' || !!foeById(q.foe.kind).boss);
      const push = heavy || soft ? 0 : 9 * k;
      q.vx += dir.x * push;
      q.vz += dir.z * push;
      if (k > 0.25 && push) {
        q.vy = Math.max(q.vy, 5 * k);
        q.grounded = false;
      }
      this.damage(owner, q, r.spec.damage * (0.25 + 0.75 * k) * (q === owner ? 0.55 : 1), r.weapon, false, c, dir, true);
      if (r.weapon === 'spit' && q.alive && q.down <= 0 && !q.decoyOf) Object.assign(q, { poison: Math.max(q.poison, 3), harmBy: r.owner });
      if (owner && r.weapon !== 'storm') this.taint(owner, q);
    }
  }

  /** Everybody who sees it is left blind: for longer the closer it is and the more they look at it. */
  private dazzle(at: Vec3, radius: number, owner: Player | null) {
    this.events.push({ type: 'flash', at });
    for (const q of this.players) {
      if (!q.alive || q.protectedFor > 0 || (owner && q !== owner && !this.enemies(owner, q))) continue;
      const eye = eyeAt(q);
      const d = { x: at.x - eye.x, y: at.y - eye.y, z: at.z - eye.z };
      const l = Math.hypot(d.x, d.y, d.z);
      if (l >= radius || !this.blastReaches(at, eye)) continue;
      const f = forwardOf(q.yaw, q.pitch);
      const cos = (d.x * f.x + d.y * f.y + d.z * f.z) / Math.max(l, 1e-6);
      q.blind = Math.max(q.blind, 3 * Math.sqrt(1 - l / radius) * (cos > 0.4 ? 1 : cos > -0.1 ? 0.6 : 0.2));
    }
  }

  // ---------- effects and rewards ----------
  /** Special ammunition leaves its effect on whoever it hits. */
  taint(by: Player, victim: Player) {
    if (this.replica || !by.ammo || by.ammoFor <= 0 || by === victim || !victim.alive || victim.protectedFor > 0) return;
    const { status, time } = AMMO[by.ammo];
    victim[status] = Math.max(victim[status], time);
    if (status !== 'slow') victim.harmBy = by.id;
  }

  private suffer(p: Player, dt: number) {
    if (p.burn > 0 || p.poison > 0) {
      p.harm += dt;
      if (p.harm >= 0.5) {
        p.harm -= 0.5;
        const by = this.player(p.harmBy) ?? null;
        for (const k of ['burn', 'poison'] as const) if (p[k] > 0) this.damage(by, p, STATUS[k] / 2, k, false, chestAt(p), { x: 0, y: 1, z: 0 });
      }
    } else p.harm = 0;
    for (const k of ['blind', 'burn', 'poison', 'slow', 'ammoFor', 'perkFor', 'pulse'] as const) p[k] = Math.max(0, p[k] - dt);
    if (p.perkFor <= 0) p.perk = null;
  }

  /** One more kill in a row: maybe a reward. */
  private reward(p: Player) {
    if (this.hunt || this.arena || this.chase || !this.rules.streaks || this.mode.loadout === 'ladder' || (p.bot && ['easy', 'dummy'].includes(p.bot.level))) return;
    p.run++;
    const level = STREAK_LEVELS[this.rewards.indexOf(p.run)];
    if (p.run >= this.rewards[2]) p.run = 0;
    const s = level && streakFor(level, p.loadout.streaks, this.mode.teams, this.locked);
    if (!s) return;
    p.bank.push(s.id);
    if (p.bank.length > 3) p.bank.shift();
    this.events.push({ type: 'earned', player: p.id, streak: s.id });
  }

  private usePower(p: Player) {
    const s = streakById(p.bank.pop() ?? '');
    if (!s) return;
    this.events.push({ type: 'power', player: p.id, streak: s.id });
    const all = { left: s.time, owner: p.id, team: p.team };
    switch (s.id) {
      case 'fire':
      case 'poison':
      case 'stun':
        p.ammo = s.id;
        p.ammoFor = s.time;
        break;
      case 'pulse':
        p.pulse = s.time;
        break;
      case 'owl':
        for (const q of this.players) if (q === p || (q.alive && !q.foe && !q.decoyOf && !this.enemies(p, q))) q.pulse = Math.max(q.pulse, s.time);
        break;
      case 'drone':
        this.gadgets.push({ id: this.nextProjectile++, kind: 'drone', owner: p.id, x: p.x, y: p.y + 1.2, z: p.z, yaw: p.yaw, health: DRONE.health, left: s.time, wait: 0.8, think: 0, target: null, path: [] });
        break;
      case 'decoys':
        for (const d of this.players) if (d.decoyOf === p.id) d.lasts = 0;
        for (let i = 0; i < DECOYS; i++) this.addDecoy(p);
        break;
      case 'turbo':
      case 'leech':
      case 'carom':
      case 'cloak':
      case 'gold':
        p.perk = s.id;
        p.perkFor = s.time;
        break;
      case 'mines': {
        const { nav } = this.prepared;
        const turn = this.rng.next() * 6.28;
        for (let i = 0; i < MINES.count; i++) {
          const a = turn + (i * Math.PI * 2) / MINES.count;
          const n = nav.nearest({ x: p.x + Math.cos(a) * 2.1, y: p.y, z: p.z + Math.sin(a) * 2.1 }, 1.2);
          const at = n >= 0 ? nav.nodes[n]! : p;
          this.gadgets.push({ id: this.nextProjectile++, kind: 'mine', owner: p.id, weapon: 'mine', spec: MINE, x: at.x, y: this.world.groundHeight(at.x, at.z, at.y + 0.4), z: at.z, yaw: a, health: 1, left: s.time, wait: MINES.wait, think: 0, target: null, path: [] });
        }
        break;
      }
      case 'wasps': {
        const near = this.players.filter((q) => q.alive && q.protectedFor <= 0 && this.enemies(p, q)).map((q) => ({ q, l: far(p, q) * (this.world.sees(eyeAt(p), chestAt(q)) ? 1 : 4) })).sort((a, b) => a.l - b.l).slice(0, WASPS);
        const o = eyeAt(p);
        for (let i = 0; i < WASPS; i++) {
          const a = (i / WASPS) * Math.PI * 2;
          this.projectiles.push({ id: this.nextProjectile++, owner: p.id, weapon: 'wasp', spec: WASP, x: o.x, y: o.y + 0.1, z: o.z, vx: Math.cos(a) * 3.5, vy: 1.2, vz: Math.sin(a) * 3.5, age: -0.05 * i, target: near.length ? near[i % near.length]!.q.id : null });
        }
        break;
      }
      case 'tornado':
        this.gadgets.push({ id: this.nextProjectile++, kind: 'tornado', owner: p.id, weapon: 'tornado', x: p.x, y: p.y, z: p.z, yaw: 0, health: 1, left: s.time, wait: 0.6, think: 0, target: null, path: [] });
        break;
      case 'quake':
        this.weather.quake = all;
        this.shakeAt = 0.6;
        break;
      case 'chaos':
        this.weather.chaos = { ...all, team: p.team === 'a' ? 'b' : 'a' };
        break;
      case 'moon':
      case 'storm':
        this.weather[s.id] = all;
    }
  }

  private vanish(p: Player) {
    p.alive = false;
    this.events.push({ type: 'poof', at: chestAt(p) });
  }

  private fallAt = 0;
  private closed: boolean | null = null;
  private stepWeather(dt: number) {
    const w = this.weather;
    for (const k of ['moon', 'chaos', 'storm', 'quake'] as const) if (w[k] && (w[k].left -= dt) <= 0) w[k] = null;
    if (w.quake && (this.shakeAt -= dt) <= 0) this.tremble(this.player(w.quake.owner) ?? null);
    if (!w.storm) return;
    this.fallAt -= dt;
    if (this.fallAt > 0) return;
    this.fallAt = 0.1;
    const { nav } = this.prepared;
    const node = () => nav.nodes[nav.mainNodes[Math.floor(this.rng.next() * nav.mainNodes.length)]!]!;
    const sky = (p: Vec3) => this.world.ceilingHeight(p.x, p.z, p.y + 1);
    // Under a single roof there's no sky to fall from: it comes from the ceiling.
    this.closed ??= Array.from({ length: 60 }, node).filter((p) => sky(p) === Infinity).length < 5;
    const owner = this.player(w.storm.owner);
    const foes = owner ? this.players.filter((q) => q.alive && this.enemies(owner, q)) : [];
    const foe = foes.length && this.rng.next() < 0.4 ? foes[Math.floor(this.rng.next() * foes.length)]! : null;
    const spread = () => (this.rng.next() - 0.5) * 7;
    const at = foe ? { x: foe.x + spread(), y: foe.y, z: foe.z + spread() } : node();
    const top = this.closed ? Math.min(at.y + 6, sky(at)) - 0.15 : at.y + 24;
    this.projectiles.push({ id: this.nextProjectile++, owner: w.storm.owner, weapon: 'storm', spec: STORM, x: at.x, y: top, z: at.z, vx: 0, vy: this.closed ? -5 : -STORM.speed, vz: 0, age: 0, target: null });
  }

  private shakeAt = 0;
  /** One shake of the earthquake: whoever is in the air doesn't feel it. */
  private tremble(owner: Player | null) {
    this.shakeAt = QUAKE.every;
    if (!owner) return;
    let shown = 0;
    for (const q of [...this.players]) {
      if (!q.alive || !q.grounded || q.protectedFor > 0 || !this.enemies(owner, q)) continue;
      if (shown++ < 6) this.events.push({ type: 'slam', at: pos(q), radius: 1.6 });
      q.slow = Math.max(q.slow, QUAKE.slow);
      this.damage(owner, q, QUAKE.damage, 'quake', false, pos(q), { x: 0, y: 1, z: 0 }, true);
    }
  }

  /** Whether a gadget is on the other side. */
  private against(p: Player, g: Gadget): boolean {
    const o = this.player(g.owner);
    return !!o && this.enemies(p, o);
  }
  private gadgetAhead(p: Player, o: Vec3, d: Vec3, max: number): { t: number; gadget: Gadget } | null {
    let best: { t: number; gadget: Gadget } | null = null;
    for (const g of this.gadgets) {
      if (g.kind !== 'drone') continue;
      const t = raySphere(o, d, g, DRONE.radius);
      if (t !== null && t < (best?.t ?? max) && this.against(p, g)) best = { t, gadget: g };
    }
    return best;
  }
  private hitGadget(by: Player | null, g: Gadget, damage: number, at: Vec3) {
    if (this.replica) return;
    g.health -= damage;
    this.events.push({ type: 'gadget', attacker: by?.id ?? null, at, gone: g.health <= 0 });
  }

  /** Drones: towards the closest rival by the same paths people take, and shooting once it's in sight. */
  private stepGadgets(dt: number) {
    const w = this.world;
    for (let k = this.gadgets.length - 1; k >= 0; k--) {
      const g = this.gadgets[k]!;
      const owner = this.player(g.owner);
      g.left -= dt;
      if (g.kind !== 'drone') {
        if (stepHavoc(this, g, owner ?? null, dt)) this.gadgets.splice(this.gadgets.indexOf(g), 1);
        continue;
      }
      if (g.left <= 0 || g.health <= 0 || !owner) {
        this.gadgets.splice(k, 1);
        if (g.health > 0) this.events.push({ type: 'gadget', attacker: null, at: pos(g), gone: true });
        continue;
      }
      let t = this.player(g.target);
      const seen = (q: Player) => Math.hypot(q.x - g.x, q.y - g.y, q.z - g.z) < DRONE.range && w.sees(g, chestAt(q));
      g.think -= dt;
      if (g.think <= 0) {
        g.think = 0.5;
        const foes = this.players.filter((q) => q.alive && q.protectedFor <= 0 && this.enemies(owner, q)).sort((a, b) => far(a, g) - far(b, g));
        t = foes.find(seen) ?? foes[0];
        g.target = t?.id ?? null;
        g.path = t && !seen(t) ? (this.prepared.nav.path({ x: g.x, y: w.groundHeight(g.x, g.z, g.y), z: g.z }, t, undefined, false, false) ?? []) : [];
      }
      g.wait -= dt;
      let to: Vec3 | undefined = g.path[0];
      if (t?.alive && !g.path.length) {
        const c = chestAt(t);
        const d = Math.hypot(c.x - g.x, c.y - g.y, c.z - g.z);
        g.yaw = Math.atan2(-(c.x - g.x), -(c.z - g.z));
        if (d > 7) to = t;
        if (g.wait <= 0 && seen(t)) {
          g.wait = DRONE.every;
          const hit = this.rng.next() < Math.max(0.35, 0.85 - d / 30);
          const off = () => (hit ? 0 : (this.rng.next() - 0.5) * 1.4);
          this.events.push({ type: 'zap', from: pos(g), to: { x: c.x + off(), y: c.y + off(), z: c.z + off() } });
          if (hit) this.damage(owner, t, DRONE.damage, 'drone', false, c, { x: (c.x - g.x) / d, y: (c.y - g.y) / d, z: (c.z - g.z) / d });
        }
      }
      if (to) {
        const [dx, dz] = [to.x - g.x, to.z - g.z];
        const l = Math.hypot(dx, dz);
        if (l < 0.25) g.path.shift();
        else {
          const s = Math.min(l, DRONE.speed * dt);
          if (g.path.length) g.yaw = Math.atan2(-dx, -dz);
          const r = w.resolve(g.x + (dx / l) * s, g.z + (dz / l) * s, g.y - 0.15, g.y + 0.15, 0.2);
          g.x = r.x;
          g.z = r.z;
        }
      }
      const floor = to && g.path.length ? to.y : w.groundHeight(g.x, g.z, g.y);
      const want = Math.min(floor + DRONE.height, w.ceilingHeight(g.x, g.z, floor + 1) - 0.35);
      g.y += (want - g.y) * (1 - Math.exp(-dt * 5));
    }
  }

  blastReaches(a: Vec3, b: Vec3): boolean {
    const d = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z };
    const l = Math.hypot(d.x, d.y, d.z);
    if (l < 1e-3) return true;
    return !this.world.raycast(a, { x: d.x / l, y: d.y / l, z: d.z / l }, l, 'shot', (x) => !!x.loose || !!x.pane);
  }

  damage(attacker: Player | null, victim: Player, amount: number, weapon: string, head: boolean, at: Vec3, dir: Vec3, blast = false) {
    if (this.replica || this.calm || !victim.alive || victim.down > 0 || this.over || (this.hunt && this.hunt.phase !== 'hunt') || (this.chase && this.chase.phase !== 'open')) return;
    const through = this.arena ? lets(this.arena, attacker, victim) : 1;
    if (!through) {
      if (this.arena!.phase === 'peace' && attacker && attacker !== victim) this.events.push({ type: 'block', attacker: attacker.id, victim: victim.id, at });
      return;
    }
    amount *= through;
    if (victim.protectedFor > 0 && attacker !== victim) {
      if (attacker) this.events.push({ type: 'block', attacker: attacker.id, victim: victim.id, at });
      return;
    }
    if (victim.decoyOf) {
      if (attacker) this.events.push({ type: 'hit', attacker: attacker.id, victim: victim.id, weapon, damage: amount, head, at, killed: false });
      victim.alive = false;
      return;
    }
    if (victim.ride && !isHull(victim.ride.kind)) {
      // What it's driving takes it all.
      const { ride } = victim;
      Object.assign(victim, { burn: 0, poison: 0 });
      ride.health -= amount;
      this.events.push({ type: 'hit', attacker: attacker?.id ?? null, victim: victim.id, weapon, damage: amount, head, at, killed: false });
      if (ride.health <= 0) dismount(this, victim, true);
      return;
    }
    let dmg = victim.foe && this.brain ? this.brain.soften(victim, amount, weapon, head, dir, blast) : amount;
    if (!victim.foe && victim.powers.includes('hide')) dmg *= POWER.soak;
    if (!victim.foe && attacker && !attacker.foe && attacker !== victim) dmg *= onPeople(attacker, victim, weapon);
    if (victim.foe && attacker && !attacker.foe && (this.horde?.boosts.kill ?? 0) > 0) dmg = foeById(victim.foe.kind).boss ? dmg * 3 : Math.max(dmg, victim.health);
    if (victim.armor > 0 && weapon !== 'fall' && weapon !== 'ring' && weapon !== 'astray') {
      const soak = Math.min(victim.armor, dmg * 0.5);
      victim.armor -= soak;
      dmg -= soak;
    }
    // (Only what comes out of the weapon itself.)
    const shot = !!attacker && attacker !== victim && isWeapon(weapon);
    if (shot && attacker?.perk === 'gold') dmg = victim.foe && foeById(victim.foe.kind).boss ? dmg * 3 : Math.max(dmg, victim.health);
    if (attacker?.perk === 'leech' && attacker !== victim && attacker.alive && attacker.down <= 0) attacker.health = Math.max(attacker.health, Math.min(fullHealth(attacker), attacker.health + Math.min(dmg, victim.health) * PERK.leech));
    if (victim.foe && attacker && !attacker.foe) this.brain?.earn(attacker, Math.min(dmg, victim.health) * POINTS.damage * (weapon.startsWith('turret') ? 0.5 : 1));
    // While trying things out they hit, but nobody falls.
    if (this.mode.lab && !victim.foe && (!attacker || attacker.foe)) dmg = Math.max(0, Math.min(dmg, victim.health - 1));
    victim.health -= dmg;
    victim.sinceHurt = 0;
    victim.mending = 0;
    if (attacker && attacker !== victim) {
      const h = victim.hurts.get(attacker.id);
      victim.hurts.set(attacker.id, { damage: (h?.damage ?? 0) + dmg, at: this.time });
    }
    // Against the undead one falls first, and may get up again.
    if (victim.foe && attacker && !attacker.foe) touched(this, attacker, victim, dmg, weapon, victim.health <= 0, fullHealth(attacker));
    const falls = victim.health <= 0 && !!this.mode.coop && !!this.brain && !victim.foe && !victim.hired;
    const killed = victim.health <= 0 && !falls;
    this.events.push({ type: 'hit', attacker: attacker?.id ?? null, victim: victim.id, weapon, damage: dmg, head, at, killed });
    if (attacker) victim.bot?.hurtBy(attacker);
    if (attacker && attacker !== victim) this.chaser?.fed(attacker, killed);
    if (falls) this.brain!.fall(victim, attacker);
    if (shot && attacker?.perk === 'carom') this.carom(attacker, victim, amount);
    if (!killed) return;
    victim.health = 0;
    victim.alive = false;
    victim.deaths++;
    victim.streak = 0;
    const [soon, late] = RESPAWN.bots;
    victim.respawnIn = !victim.bot ? RESPAWN.auto : victim.bot.level === 'dummy' ? RESPAWN.dummies : soon + this.rng.next() * (late - soon);
    // Friends killed in the chaos go to whoever caused it.
    const { chaos } = this.weather;
    if (attacker && attacker !== victim && attacker.team && attacker.team === victim.team) {
      attacker = this.player(chaos?.owner) ?? null;
      weapon = 'chaos';
    }
    if (attacker && attacker !== victim) {
      attacker.kills++;
      attacker.streak++;
      if (!BY_REWARD.has(weapon) && attacker.perk !== 'gold') this.reward(attacker);
    }
    const assists: string[] = [];
    for (const [id, h] of victim.hurts) {
      const p = this.player(id);
      if (!p || p === attacker || h.damage < ASSIST.damage || this.time - h.at > ASSIST.time) continue;
      p.assists++;
      assists.push(id);
    }
    if (victim.hired) this.events.push({ type: 'poof', at: chestAt(victim) });
    this.events.push({ type: 'kill', killer: attacker?.id ?? null, victim: victim.id, weapon, head, dir, assists });
    if (victim.foe) this.brain?.killed(victim, attacker, head);
    this.keeper?.killed(victim, attacker);
    this.host?.killed(victim);
    this.chaser?.killed(victim);
    this.mode.onKill?.(this, attacker, victim, weapon);
  }

  /** From whoever has been hit to the closest one. */
  private carom(by: Player, from: Player, damage: number) {
    const o = chestAt(from);
    const next = this.players.filter((q) => q !== from && q.alive && q.down <= 0 && this.enemies(by, q) && far(from, q) < PERK.hop && this.blastReaches(o, chestAt(q))).sort((a, b) => far(from, a) - far(from, b))[0];
    if (!next) return;
    const to = chestAt(next);
    const l = far(o, to) || 1;
    this.events.push({ type: 'arc', from: o, to: [to] });
    this.damage(by, next, damage * PERK.carom, 'carom', false, to, { x: (to.x - o.x) / l, y: (to.y - o.y) / l, z: (to.z - o.z) / l });
  }

  // ---------- starting over ----------
  /** Whoever threw them, or has just hurt them: a way out isn't a way of not being beaten. */
  private culprit(p: Player): Player | null {
    const last = [...p.hurts].filter(([, h]) => this.time - h.at < REBORN.calm).sort((a, b) => b[1].at - a[1].at)[0];
    return this.player(p.foe ? p.foe.tossedBy : p.tossed > 0 ? p.tossedBy : null) ?? this.player(last?.[0]) ?? null;
  }
  /** Puts somebody at a spawn with what they had. */
  private relocate(p: Player, health = p.health) {
    if (p.ride) dismount(this, p, false);
    // (Somebody disguised would come back as one of those who seek.)
    p.form = null;
    const { weapons, current, grenades, throwable, armor, streak, perk, perkFor, ammo, ammoFor } = p;
    this.spawn(p);
    Object.assign(p, { weapons, current, grenades, throwable, armor, streak, perk, perkFor, ammo, ammoFor, health });
  }
  /** Into the sea: there's no way back up, so it's over for whoever falls, whatever they had left. */
  private drown(p: Player) {
    this.events.push({ type: 'splash', at: { x: p.x, y: this.world.sea!, z: p.z } });
    if (p.ride) return dismount(this, p, true);
    const by = this.culprit(p);
    if (p.foe) {
      if (foeById(p.foe.kind).boss) return this.brain?.surface(p);
      Object.assign(p, { protectedFor: 0, armor: 0 });
      this.damage(by, p, 1e6, 'sea', false, pos(p), { x: 0, y: -1, z: 0 });
    } else if (this.calm || this.mode.lab || (this.hunt && this.hunt.phase !== 'hunt') || (this.arena && this.arena.phase !== 'open')) this.relocate(p);
    else if (this.mode.coop && !p.hired) this.lose(p, 'sea');
    else {
      p.protectedFor = 0;
      this.damage(by, p, 1e6, 'sea', false, pos(p), { x: 0, y: -1, z: 0 });
    }
  }
  /**
   * Somebody asks to start over, because they're stuck somewhere. It's a death like any other, except where
   * dying costs the match (against the undead) or a side (playing hide and seek): there it takes them
   * to a spawn with what they had, but not to get out of trouble nor to travel.
   */
  rebirth(p: Player): boolean {
    if (this.replica || this.over || !p.alive || p.bot || p.foe) return false;
    if (this.calm || (this.arena && this.arena.phase !== 'open') || (this.chase && this.chase.phase !== 'open')) {
      // (Who hunts isn't stuck anywhere yet.)
      if (!p.ride || this.calm) this.relocate(p);
      return true;
    }
    const seeks = !!this.hunt && !(isProp(p) && this.hunt.phase === 'hunt');
    if (!this.mode.coop && !this.mode.lab && !seeks) {
      if (p.ride) dismount(this, p, false);
      p.protectedFor = 0;
      this.damage(this.culprit(p), p, 1e6, 'reborn', false, pos(p), { x: 0, y: -1, z: 0 });
      return !p.alive;
    }
    const why: Stuck | null = this.mode.lab ? null : p.down > 0 ? 'down' : p.sinceHurt < REBORN.calm ? 'hurt' : this.time - (this.reborn.get(p.id) ?? -99) < REBORN.every ? 'soon' : null;
    if (why) {
      this.events.push({ type: 'stuck', player: p.id, why });
      return false;
    }
    this.reborn.set(p.id, this.time);
    p.deaths++;
    p.streak = 0;
    if (this.mode.coop) Object.assign(p, { armor: 0 });
    this.relocate(p, this.mode.coop ? Math.min(p.health, fullHealth(p) / 2) : p.health);
    return true;
  }
  /** When each one did it last. */
  private reborn = new Map<string, number>();

  // ---------- against the undead ----------
  /** Nobody came in time: out until the next round. */
  lose(p: Player, weapon = 'bled') {
    Object.assign(p, { alive: false, down: 0, helped: 0, health: 0, respawnIn: 9999 });
    p.deaths++;
    this.events.push({ type: 'kill', killer: null, victim: p.id, weapon, head: false, dir: { x: 0, y: -1, z: 0 }, assists: [] });
  }

  /** Spends points. False if it can't be. */
  buy(p: Player, item: string): boolean {
    const price = this.mode.lab ? 0 : priceIn(this, item, p);
    if (this.replica || this.over || !this.brain || !p.alive || p.down > 0 || p.ride || price === null || p.points < price || noSale(this, p, item)) return false;
    p.points -= price;
    deliver(this, p, item);
    this.events.push({ type: 'bought', player: p.id, item });
    return true;
  }

  /** Where a barricade would go: right in front, from wall to wall if they're close. */
  wallSpot(p: Player, kind: BuiltKind = 'wall'): Omit<WallRow, 'id' | 'health'> | null {
    if (!p.grounded) return null;
    const turret = kind !== 'wall';
    const f = forwardOf(p.yaw, 0);
    const c = { x: p.x + f.x * WALL.ahead, y: p.y, z: p.z + f.z * WALL.ahead };
    const mid = (q: Vec3) => ({ x: q.x, y: p.y + 0.55, z: q.z });
    if (this.world.raycast(mid(p), f, WALL.ahead + 0.1, 'shot') || Math.abs(this.world.groundHeight(c.x, c.z, p.y + STEP) - p.y) > 0.1) return null;
    const side = { x: Math.cos(p.yaw), y: 0, z: -Math.sin(p.yaw) };
    const reach = (k: 1 | -1) => this.world.raycast(mid(c), { x: side.x * k, y: 0, z: side.z * k }, WALL.max, 'shot')?.t ?? WALL.max * 0.85;
    const [r, l] = [reach(1), reach(-1)];
    const half = (r + l) / 2;
    // A turret moves aside from what it has too close.
    const room = 0.36;
    const aside = r < room ? r - room : l < room ? room - l : 0;
    if (half < (turret ? room : 0.35)) return null;
    const at = turret ? { x: c.x + side.x * aside, y: p.y, z: c.z + side.z * aside, yaw: p.yaw, half: 0.3, kind, aim: p.yaw } : { x: c.x + (side.x * (r - l)) / 2, y: p.y, z: c.z + (side.z * (r - l)) / 2, yaw: p.yaw, half };
    if (this.walls.some((w) => far(w, at) < 0.8) || this.players.some((q) => q.alive && q !== p && new Wall({ ...at, id: 0, health: 1 }).gap(q) < BODY_RADIUS) || this.shut(at)) return null;
    return at;
  }
  raiseWall(p: Player, kind: BuiltKind = 'wall') {
    const at = this.wallSpot(p, kind);
    if (at) this.putWall({ ...at, id: this.nextProjectile++, health: buildById(kind).health, owner: p.id });
  }
  private putWall(row: WallRow) {
    const w = new Wall(row);
    w.box = this.world.putUp(w.shape());
    this.walls.push(w);
    if (!this.replica) this.events.push({ type: 'wall', at: { x: w.x, y: w.y + 0.5, z: w.z }, gone: false });
    this.brain?.wallsChanged();
  }
  hitWall(w: Wall, damage: number) {
    w.health -= damage;
    if (!this.walls.includes(w)) return;
    if (w.health <= 0) this.dropWall(w);
    if (w.health <= 0 && w.kind === 'bait') this.brain?.boom(w);
    this.events.push({ type: 'wall', at: { x: w.x, y: w.y + 0.5, z: w.z }, gone: w.health <= 0 });
  }
  private dropWall(w: Wall) {
    if (w.box) this.world.takeDown(w.box);
    this.walls.splice(this.walls.indexOf(w), 1);
    this.brain?.wallsChanged();
  }
  /** On a replica: the barricades there are. */
  setWalls(rows: readonly WallRow[]) {
    for (const w of [...this.walls]) if (!rows.some((r) => r.id === w.id)) this.dropWall(w);
    for (const r of rows) {
      const w = this.walls.find((x) => x.id === r.id);
      if (w) Object.assign(w, { health: r.health, aim: r.aim });
      else this.putWall(r);
    }
  }

  // ---------- pickups ----------
  private collect(p: Player) {
    for (const u of this.pickups) {
      if (u.backIn > 0 || Math.abs(u.y - p.y) > 1.2 || Math.hypot(u.x - p.x, u.z - p.z) > 0.75 || this.shut(u)) continue;
      if (!this.take(p, u)) continue;
      u.backIn = PICKUP_BACK[u.kind];
      this.events.push({ type: 'pickup', player: p.id, id: u.id, kind: u.kind, weapon: u.weapon });
    }
  }

  /** Leaves it somewhere else, whatever it is but a weapon: nobody can wait for it by the place where it was. */
  private scatter(u: PickupState) {
    const { spots } = this.prepared;
    if (u.kind === 'weapon' || !spots.length) return;
    const gap = (a: Vec3) => Math.hypot(a.x - at.x, a.z - at.z) + Math.abs(a.y - at.y) * 2;
    let at: Vec3 = u;
    let [best, score] = [-1, -1];
    for (let i = 0; i < 24 && score < 3; i++) {
      const k = Math.floor(this.lots.next() * spots.length);
      at = spots[k]!;
      // Not in the hole where there was a floor, nor inside a barricade.
      if (Math.abs(this.world.groundHeight(at.x, at.z, at.y + 0.3) - at.y) > 0.1 || this.walls.some((w) => w.gap(at) < 0.5) || this.shut(at)) continue;
      const near = (list: readonly Vec3[], far: number) => list.reduce((n, o) => Math.min(n, gap(o) / far), 1);
      const s = near(this.pickups.filter((o) => o !== u), PICKUP_FAR.others) + near(this.players.filter((p) => p.alive && !p.foe), PICKUP_FAR.people) + near([u], PICKUP_FAR.before);
      if (s > score) [best, score] = [k, s];
    }
    if (best >= 0) this.lay(u, best);
  }
  /** Puts a pickup in one of the spots of the map; -1: where the map says. */
  lay(u: PickupState, spot: number) {
    if (u.spot === spot) return;
    u.spot = spot;
    const { x, y, z } = this.prepared.spots[spot] ?? u.home;
    Object.assign(u, { x, y, z });
  }

  private take(p: Player, u: PickupState): boolean {
    switch (u.kind) {
      case 'health':
        if (p.health >= fullHealth(p)) return false;
        p.health = Math.min(fullHealth(p), p.health + 50);
        return true;
      case 'armor':
        if (p.armor >= MAX_ARMOR) return false;
        p.armor = Math.min(MAX_ARMOR, p.armor + 50);
        return true;
      case 'ammo': {
        let used = false;
        for (const c of p.weapons) {
          if (!c) continue;
          const most = this.reserveOf(p, c);
          if (c.reserve < most) {
            c.reserve = Math.min(most, c.reserve + Math.max(1, Math.ceil(most / 2)));
            used = true;
          }
        }
        if (p.grenades < this.rules.nades) {
          p.grenades = this.rules.nades;
          used = true;
        }
        return used;
      }
      case 'weapon': {
        if (!u.weapon) return false;
        const have = p.weapons.find((c) => c?.id === u.weapon);
        if (have) {
          const reserve = this.reserveOf(p, have);
          if (have.reserve >= reserve) return false;
          have.reserve = reserve;
          return true;
        }
        // Third slot: found weapons don't replace the loadout, only each other.
        p.weapons[2] = this.fresh(p, u.weapon);
        if (p.bot || p.current === 2) {
          p.current = 2;
          p.reloading = 0;
          p.swapping = 0.45;
        }
        return true;
      }
    }
  }
}

const textHash = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h;
};
/** One number for each pellet of each shot of each player. */
const shotNumber = (p: Player, pellet: number) => textHash(p.id) ^ Math.imul(p.shots * 32 + pellet, 0x9e3779b1);
const far = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const pos = (p: Vec3): Vec3 => ({ x: p.x, y: p.y, z: p.z });
const along = (o: Vec3, d: Vec3, t: number): Vec3 => ({ x: o.x + d.x * t, y: o.y + d.y * t, z: o.z + d.z * t });
export const eyeAt = (p: Player): Vec3 => ({ x: p.x, y: p.y + eyeOf(p), z: p.z });
/** Camouflaged, and not giving itself away by shooting. */
export const unseen = (p: Player) => (p.foe ? p.foe.veiled > 0 : p.perk === 'cloak' && p.cooldown <= 0);
export const chestAt = (p: Player): Vec3 => ({ x: p.x, y: p.y + heightOf(p) * 0.68, z: p.z });

// ---------- body hits ----------
/** Enough of somebody to know what a bullet hits. */
export type Body = Vec3 & { crouch: number; size?: number; form?: Form | null; turn?: number };
export type BodyPart = 'head' | 'torso' | 'legs';

/** Ray against a body: a sphere for the head and two upright capsules. */
export function rayBody(o: Vec3, d: Vec3, p: Body | Player, max: number): { t: number; part: BodyPart } | null {
  if (p.form) {
    const t = rayThing(o, d, p.form.thing, p, ('turn' in p ? p.turn : undefined) ?? p.form.yaw, max);
    return t === null ? null : { t, part: 'torso' };
  }
  const h = heightOf(p);
  const s = p.size ?? 1;
  // Quick reject by the vertical cylinder around the body.
  const wx = p.x - o.x;
  const wz = p.z - o.z;
  const dl2 = d.x * d.x + d.z * d.z;
  const a = wx * d.x + wz * d.z;
  if (wx * wx + wz * wz - (dl2 > 1e-9 ? (a * a) / dl2 : 0) > 0.16 * s * s) return null;
  let best: { t: number; part: BodyPart } | null = null;
  const take = (t: number | null, part: BodyPart) => {
    if (t !== null && t < (best?.t ?? max)) best = { t, part };
  };
  take(raySphere(o, d, { x: p.x, y: p.y + h - 0.13 * s, z: p.z }, 0.14 * s), 'head');
  take(rayCapsule(o, d, p.x, p.z, p.y + h * 0.5, p.y + h - 0.45 * s, 0.23 * s), 'torso');
  take(rayCapsule(o, d, p.x, p.z, p.y + 0.16 * s, p.y + h * 0.46, 0.17 * s), 'legs');
  return best;
}

function raySphere(o: Vec3, d: Vec3, c: Vec3, r: number): number | null {
  const x = o.x - c.x;
  const y = o.y - c.y;
  const z = o.z - c.z;
  const b = x * d.x + y * d.y + z * d.z;
  const q = b * b - (x * x + y * y + z * z - r * r);
  if (q < 0) return null;
  const t = -b - Math.sqrt(q);
  return t > 1e-6 ? t : null;
}

function rayCapsule(o: Vec3, d: Vec3, cx: number, cz: number, y0: number, y1: number, r: number): number | null {
  const x = o.x - cx;
  const z = o.z - cz;
  const a = d.x * d.x + d.z * d.z;
  if (a > 1e-9) {
    const b = x * d.x + z * d.z;
    const q = b * b - a * (x * x + z * z - r * r);
    if (q >= 0) {
      const t = (-b - Math.sqrt(q)) / a;
      const y = o.y + d.y * t;
      if (t > 1e-6 && y >= y0 && y <= y1) return t;
    }
  }
  const s0 = raySphere(o, d, { x: cx, y: y0, z: cz }, r);
  const s1 = raySphere(o, d, { x: cx, y: y1, z: cz }, r);
  return s0 === null ? s1 : s1 === null ? s0 : Math.min(s0, s1);
}
