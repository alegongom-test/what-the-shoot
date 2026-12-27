import type { Ledge } from './nav';
import type { Vec3 } from './world';

/** The undead: what each kind is like, and what they can be doing. */
export type FoeKind = 'walker' | 'runner' | 'spitter' | 'armored' | 'bloater' | 'egg' | 'butcher' | 'matron' | 'colossus' | 'leaper' | 'climber';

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
];
const BY_ID = new Map(FOES.map((f) => [f.id, f]));
export const foeById = (id: FoeKind) => BY_ID.get(id)!;
/** They take turns, one every BOSS_EVERY rounds. */
export const BOSSES: FoeKind[] = ['butcher', 'matron', 'colossus'];
export const BOSS_EVERY = 5;

/** The rounds of nothing but bosses: which ones come, one more every two rounds, and how tough they are. */
export function bossRound(round: number, people: number) {
  const usual = roundPlan(round, people);
  const count = Math.min(6, 1 + Math.floor((round - 1) / 2));
  return { ...usual, bosses: Array.from({ length: count }, (_, i) => BOSSES[(round - 1 + i) % BOSSES.length]!), boss: BOSSES[(round - 1) % BOSSES.length]!, again: 0.25 * (round - 1), count: 0, every: 4 };
}

/**
 * What a foe is doing, and how long it takes, in seconds. The order matters for the network.
 * `windup`: about to charge. `fuse`: dead and about to burst.
 * `leap`: crouching to jump, and then in the air. `climb`: up a wall.
 */
export const ACTS = { walk: 1, hit: 0.75, spit: 0.8, windup: 0.8, charge: 1.7, stunned: 3, lay: 1.3, throw: 1, slam: 1.2, fuse: 0.45, leap: 2, climb: 8 } as const;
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
  /** The blow of this act has landed already. */
  done: boolean;
  /** Seconds to the next blow, the next special and the next thought. */
  wait: number;
  special: number;
  think: number;
  /** Where it's walking to, and whom it's after. */
  to: { x: number; y: number; z: number } | null;
  target: string | null;
  /** Barricade it's hitting, and where it was a step ago, charging. */
  wall: number | null;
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
  /** On the way to the foot of a wall: which one, by where, and seconds until it looks for another. */
  climb: { ledge: Ledge; path: Vec3[]; left: number } | null;
  /** Who sent it flying: the fall is theirs. */
  tossedBy: string | null;
}

/** What they throw, what the bloater leaves behind and the blow on the ground. */
export const SPIT = { speed: 13, gravity: 5, radius: 1.3, damage: 14, life: 4 };
export const ROCK = { speed: 15, gravity: 8, radius: 2.4, damage: 48, life: 5 };
export const BURST = { radius: 3.5, damage: 70 };
export const SLAM = { radius: 7, damage: 42 };

export const MAX_FOES = 30;
/** How one round compares with the first. `people`: how many play, bots included. */
export function roundPlan(round: number, people: number) {
  const n = Math.max(1, people);
  const boss = round % BOSS_EVERY === 0 ? BOSSES[(round / BOSS_EVERY - 1) % BOSSES.length]! : null;
  return {
    boss,
    /** Times this boss has come before. */
    again: boss ? Math.floor((round / BOSS_EVERY - 1) / BOSSES.length) : 0,
    count: Math.round((6 + 2.2 * round) * (0.6 + 0.4 * n) * (boss ? 0.5 : 1)),
    alive: Math.min(MAX_FOES, Math.round(6 + 2 * n + round)),
    // From round 12 on people have crazy weapons and powers: they have to keep up, and there's no end to it.
    health: 1 + 0.08 * (round - 1) + 0.12 * Math.max(0, round - 12),
    pace: Math.min(1.35, 1 + 0.02 * (round - 1)),
    force: Math.min(3, 1 + 0.03 * (round - 1) + 0.04 * Math.max(0, round - 12)),
    every: Math.max(0.3, 1.7 - round * 0.07) / (0.7 + 0.3 * n),
  };
}
