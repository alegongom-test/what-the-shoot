import type { MatchResult } from '@wts/sim';
import type { CharacterSkin } from '@wts/render/skin';

/** What the accounts service answers. Shared by it and the game. */
export type Source = 'local' | 'online';
export const SOURCES: readonly Source[] = ['online', 'local'];
export const SKINS = 3;
export const KEPT = { recent: 100, best: 10, saved: 5 } as const;

/** Sums, and the best of each (streak, round, bestKills). Local and online ones never mix. */
export interface Totals {
  matches: number;
  wins: number;
  losses: number;
  seconds: number;
  xp: number;
  kills: number;
  deaths: number;
  assists: number;
  heads: number;
  shots: number;
  /** Shots of the matches that know how many hit, and how many did. */
  aimed: number;
  landed: number;
  damage: number;
  mends: number;
  bosses: number;
  streak: number;
  round: number;
  bestKills: number;
  modes: Record<string, { n: number; wins: number }>;
  maps: Record<string, { n: number; wins: number; seconds: number }>;
  weapons: Record<string, { kills: number; shots: number }>;
}
export const noTotals = (): Totals => ({ matches: 0, wins: 0, losses: 0, seconds: 0, xp: 0, kills: 0, deaths: 0, assists: 0, heads: 0, shots: 0, aimed: 0, landed: 0, damage: 0, mends: 0, bosses: 0, streak: 0, round: 0, bestKills: 0, modes: {}, maps: {}, weapons: {} });

/** How far somebody has got in the tutorial. */
export interface Learned {
  /** Ids of the lessons done. */
  done: string[];
  /** It has been left: it no longer starts by itself. */
  out: boolean;
}
/** Lessons kept for each person, at most. */
export const LESSONS = 100;

export interface Profile {
  id: string;
  name: string;
  email: string;
  /** Places for characters, and the one in use. */
  skins: (CharacterSkin | null)[];
  active: number;
  /** Signs in with a password; otherwise only with Google. */
  password: boolean;
  /** Null in accounts from before the tutorial: it doesn't start by itself for them. Missing with an older service. */
  course?: Learned | null;
}
export interface StoredMatch {
  id: string;
  at: number;
  source: Source;
  worth: number;
  saved: boolean;
  /** Why it doesn't count, if it doesn't. */
  odd: string[];
  result: MatchResult;
}
export type MatchList = 'recent' | 'best' | 'saved';

export const RANKINGS = {
  xp: 'Experiencia',
  kills: 'Bajas',
  wins: 'Victorias',
  ratio: 'Bajas por muerte',
  assists: 'Asistencias',
  streak: 'Mejor racha',
  round: 'Ronda más alta',
  bosses: 'Jefes',
  seconds: 'Tiempo jugado',
} as const;
export type RankingId = keyof typeof RANKINGS;
/** Matches needed to appear in the ranking of kills per death: one lucky match isn't enough. */
export const RATIO_FROM = 10;
export interface RankingRow {
  place: number;
  name: string;
  value: number;
  matches: number;
  me: boolean;
}
export interface Ranking {
  rows: RankingRow[];
  /** The one asking, when it isn't among them. */
  mine: RankingRow | null;
}

export interface GlobalStats {
  /** When they were worked out (ms), and every how many minutes that's done. */
  at: number;
  every: number;
  players: number;
  /** Who has played in the last day. */
  active: number;
  local: Totals;
  online: Totals;
}
export interface ServiceInfo {
  google: boolean;
  /** Whether it can send mail, to recover a password. */
  mail: boolean;
}
