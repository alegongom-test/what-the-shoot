import type { Ledge } from './nav';
import type { Vec3 } from './world';

/** The undead: what each kind is like, and what they can be doing. */
export type FoeKind = 'walker' | 'runner' | 'spitter' | 'armored' | 'bloater' | 'egg' | 'butcher' | 'matron' | 'colossus' | 'leaper' | 'climber' | 'harpy' | 'blight' | 'chimera' | 'cinder' | 'venom' | 'jolt' | 'stuffed' | 'mini' | 'chameleon';

export interface FoeDef {
  id: FoeKind;
  name: string;
  /** First round it may appear in, and how often among the others (0: never by itself). */
  from: number;
  weight: number;
  health: number;
  /** Metres per second. */
  speed: number;
  damage: number;
  /** Seconds between blows. */
  every: number;
  /** How far its arms get, and its height relative to a person. */
  reach: number;
  size: number;
  /** Extra points for killing it. */
  bounty: number;
  boss?: boolean;
  /** What's left of a boss: as many people as there are, the tougher they get, and their health is on show too. */
  kin?: boolean;
  /** Doesn't walk: it goes through the air (see Horde.fly). */
  flies?: boolean;
  /** The only ones that leave the ground by themselves: over barricades and up to ledges. */
  jumps?: boolean;
  /** Goes up walls, when somebody is upstairs. */
  climbs?: boolean;
}

/** The order matters: the network sends positions in this list. */
export const FOES: FoeDef[] = [
  { id: 'walker', name: 'Errante', from: 1, weight: 10, health: 80, speed: 1.7, damage: 18, every: 1.3, reach: 1.25, size: 1, bounty: 50 },
  { id: 'runner', name: 'Corredor', from: 3, weight: 5, health: 45, speed: 4.6, damage: 12, every: 0.9, reach: 1.25, size: 0.95, bounty: 60 },
  { id: 'spitter', name: 'Escupidor', from: 6, weight: 3, health: 70, speed: 2, damage: 12, every: 2.8, reach: 1.25, size: 1, bounty: 70 },
  { id: 'armored', name: 'Blindado', from: 8, weight: 3, health: 160, speed: 1.5, damage: 28, every: 1.5, reach: 1.3, size: 1.06, bounty: 100 },
  { id: 'bloater', name: 'Reventón', from: 11, weight: 2.5, health: 120, speed: 1.9, damage: 20, every: 1.5, reach: 1.3, size: 1.05, bounty: 80 },
  { id: 'egg', name: 'Huevo', from: 0, weight: 0, health: 60, speed: 0, damage: 0, every: 1, reach: 0, size: 0.5, bounty: 20 },
  { id: 'butcher', name: 'El Carnicero', from: 0, weight: 0, health: 900, speed: 2.3, damage: 34, every: 1.4, reach: 1.6, size: 1.24, bounty: 400, boss: true },
  { id: 'matron', name: 'La Matriarca', from: 0, weight: 0, health: 800, speed: 1.6, damage: 26, every: 1.5, reach: 1.5, size: 1.2, bounty: 400, boss: true },
  { id: 'colossus', name: 'El Coloso', from: 0, weight: 0, health: 1200, speed: 1.6, damage: 40, every: 1.8, reach: 1.7, size: 1.3, bounty: 400, boss: true },
  { id: 'leaper', name: 'Saltarín', from: 4, weight: 3.5, health: 55, speed: 3, damage: 16, every: 1.1, reach: 1.25, size: 0.92, bounty: 80, jumps: true },
  { id: 'climber', name: 'Escalador', from: 7, weight: 3, health: 65, speed: 2.6, damage: 15, every: 1.1, reach: 1.25, size: 0.96, bounty: 80, climbs: true },
  { id: 'harpy', name: 'La Arpía', from: 0, weight: 0, health: 750, speed: 5, damage: 30, every: 1.4, reach: 1.5, size: 1.12, bounty: 400, boss: true, flies: true },
  { id: 'blight', name: 'La Ponzoña', from: 0, weight: 0, health: 950, speed: 1.7, damage: 28, every: 1.6, reach: 1.6, size: 1.25, bounty: 400, boss: true },
  { id: 'chimera', name: 'La Quimera', from: 0, weight: 0, health: 700, speed: 2.7, damage: 28, every: 1.2, reach: 1.55, size: 1.22, bounty: 250, boss: true, jumps: true },
  // What the last one leaves: one burns, another poisons and the third one stuns.
  { id: 'cinder', name: 'Quimera de fuego', from: 0, weight: 0, health: 260, speed: 3, damage: 16, every: 1.2, reach: 1.4, size: 1.02, bounty: 120, kin: true, jumps: true },
  { id: 'venom', name: 'Quimera de veneno', from: 0, weight: 0, health: 260, speed: 3, damage: 16, every: 1.2, reach: 1.4, size: 1.02, bounty: 120, kin: true, jumps: true },
  { id: 'jolt', name: 'Quimera de trueno', from: 0, weight: 0, health: 260, speed: 3, damage: 16, every: 1.2, reach: 1.4, size: 1.02, bounty: 120, kin: true, jumps: true },
  { id: 'stuffed', name: 'Relleno', from: 5, weight: 2.5, health: 130, speed: 1.6, damage: 22, every: 1.5, reach: 1.3, size: 1.12, bounty: 80 },
  { id: 'mini', name: 'Rellenito', from: 0, weight: 0, health: 25, speed: 3.5, damage: 7, every: 0.9, reach: 1, size: 0.52, bounty: 15 },
  { id: 'chameleon', name: 'Camaleón', from: 9, weight: 3, health: 75, speed: 2.5, damage: 18, every: 1.2, reach: 1.25, size: 0.97, bounty: 90 },
];
const BY_ID = new Map(FOES.map((f) => [f.id, f]));
export const foeById = (id: FoeKind) => BY_ID.get(id)!;
/** They take turns, one every BOSS_EVERY rounds; in each match, in a different order. */
export const BOSSES: FoeKind[] = ['butcher', 'matron', 'colossus', 'harpy', 'blight', 'chimera'];
export const KIN: FoeKind[] = ['cinder', 'venom', 'jolt'];
/** How many small ones come out of a stuffed one, unless there are this many foes about already. */
export const STUFFING = { count: 3, most: 42 };
/** Seconds that one passes unseen, and between one time and the next. */
export const VEIL = { time: 4, every: 8 };
export const BOSS_EVERY = 5;

/** The rounds of nothing but bosses: which ones come, one more every two rounds, and how tough they are. */
export function bossRound(round: number, people: number, order = BOSSES) {
  const usual = roundPlan(round, people);
  const count = Math.min(6, 1 + Math.floor((round - 1) / 2));
  return { ...usual, bosses: Array.from({ length: count }, (_, i) => order[(round - 1 + i) % order.length]!), boss: order[(round - 1) % order.length]!, again: 0.25 * (round - 1), count: 0, every: 4 };
}

/**
 * What a foe is doing, and how long it takes, in seconds. The order matters for the network.
 * `windup`: about to charge. `fuse`: dead and about to burst.
 * `leap`: crouching to jump, and then in the air. `climb`: up a wall.
 * `volley`: feathers like knives. `dive`: down on somebody. `douse`: flasks of acid around somebody. `spill`: around itself.
 */
export const ACTS = { walk: 1, hit: 0.75, spit: 0.8, windup: 0.8, charge: 1.7, stunned: 3, lay: 1.3, throw: 1, slam: 1.2, fuse: 0.45, leap: 2, climb: 8, volley: 1, dive: 2.2, douse: 1.1, spill: 1.2 } as const;
export type FoeAct = keyof typeof ACTS;
export const ACT_LIST = Object.keys(ACTS) as FoeAct[];

export interface FoeState {
  kind: FoeKind;
  act: FoeAct;
  /** Seconds doing it. */
  t: number;
  /** Health it started with. */
  max: number;
  /** Speed wanted right now, m/s, and how much faster and stronger than the first ones it is. */
  speed: number;
  pace: number;
  force: number;
  /** The blow of this act has landed already; how many things it has thrown in it. */
  done: boolean;
  thrown: number;
  /** Held by its wings: nothing else moves it, and it doesn't fall. */
  aloft: boolean;
  /** Seconds to the next blow, the next special and the next thought. */
  wait: number;
  special: number;
  think: number;
  /** Where it's walking to, and whom it's after. */
  to: { x: number; y: number; z: number } | null;
  target: string | null;
  /** Barricade it's hitting, and where it was a step ago, charging. */
  wall: number | null;
  /** Pane or curtain it's hitting, to get through. */
  pane: string | null;
  from: { x: number; z: number };
  /** Closest it's been to anybody, and for how long it hasn't got any closer. */
  best: number;
  idle: number;
  /** Seconds left of an egg, or of what's left of a body. */
  hatch: number;
  /** Who will be thanked for what it does when it bursts. */
  killer: string | null;
  /** How cold it is, 0…1, and seconds left frozen, at half speed, dancing, without weight and flying through the air. */
  chill: number;
  frozen: number;
  cold: number;
  dance: number;
  float: number;
  toss: number;
  /** Seconds left as small as a doll. */
  shrunk: number;
  /** Seconds left all but invisible. A blow, given or taken, puts an end to it. */
  veiled: number;
  /** On the way to the foot of a wall: which one, by where, and seconds until it looks for another. */
  climb: { ledge: Ledge; path: Vec3[]; left: number } | null;
  /** Who sent it flying: the fall is theirs. */
  tossedBy: string | null;
}

/** What they throw, what the bloater leaves behind and the blow on the ground. */
export const SPIT = { speed: 13, gravity: 5, radius: 1.3, damage: 14, life: 4 };
export const ROCK = { speed: 15, gravity: 8, radius: 2.4, damage: 48, life: 5 };
export const FEATHER = { speed: 17, gravity: 0, radius: 0.9, damage: 15, life: 3 };
export const FLASK = { speed: 11, gravity: 9, radius: 1.6, damage: 16, life: 4 };
/** Acid on the floor: how far it gets, for how long, what it does every half a second, and most puddles at once. */
export const ACID = { radius: 2.1, time: 8, damage: 7, most: 18 };
export const BURST = { radius: 3.5, damage: 70 };
export const SLAM = { radius: 7, damage: 42 };

export const MAX_FOES = 30;
/** How one round compares with the first. `people`: how many play, bots included. */
export function roundPlan(round: number, people: number, order = BOSSES) {
  const n = Math.max(1, people);
  const boss = round % BOSS_EVERY === 0 ? order[(round / BOSS_EVERY - 1) % order.length]! : null;
  return {
    boss,
    /** Times this boss has come before. */
    again: boss ? Math.floor((round / BOSS_EVERY - 1) / order.length) : 0,
    count: Math.round((6 + 2.2 * round) * (0.6 + 0.4 * n) * (boss ? 0.5 : 1)),
    alive: Math.min(MAX_FOES, Math.round(6 + 2 * n + round)),
    // From round 12 on people have crazy weapons and powers: they have to keep up, and there's no end to it.
    health: 1 + 0.08 * (round - 1) + 0.12 * Math.max(0, round - 12),
    pace: Math.min(1.35, 1 + 0.02 * (round - 1)),
    force: Math.min(3, 1 + 0.03 * (round - 1) + 0.04 * Math.max(0, round - 12)),
    every: Math.max(0.3, 1.7 - round * 0.07) / (0.7 + 0.3 * n),
  };
}
