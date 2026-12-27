import { modeById, type MatchResult } from '@wts/sim';
import { z } from 'zod';

/**
 * The most that's believable. Whatever goes over is kept but doesn't count, and is marked for
 * somebody to look at. The server may change any of them (STATS_LIMITS, as JSON).
 */
export const Limits = z.object({
  /** Per minute; against the undead there's a lot more to shoot at. */
  kills: z.number().positive().default(30),
  coopKills: z.number().positive().default(120),
  shots: z.number().positive().default(1500),
  damage: z.number().positive().default(6000),
  coopDamage: z.number().positive().default(80_000),
  /** Headshots out of all kills, from 30 kills on. */
  heads: z.number().min(0).max(1).default(0.95),
  /** Seconds a round against the undead takes at least. */
  round: z.number().min(0).default(8),
  /** Length of a match, seconds. */
  shortest: z.number().min(0).default(20),
  longest: z.number().positive().default(4 * 3600),
  /** Matches sent by a browser in an hour. */
  perHour: z.number().positive().default(40),
});
export type Limits = z.infer<typeof Limits>;

/** Reads what's written by hand: with a mistake in it, the usual ones. */
export function readLimits(text: string | undefined, warn: (t: string) => void = () => {}): Limits {
  if (!text) return Limits.parse({});
  try {
    return Limits.parse(JSON.parse(text));
  } catch {
    warn('STATS_LIMITS no es válido: se usan los límites de siempre.');
    return Limits.parse({});
  }
}

/** What doesn't add up in a match. Empty: nothing. */
export function oddities(r: MatchResult, l: Limits): string[] {
  const coop = !!modeById(r.mode).coop;
  // Somebody can do a lot in the first seconds: a minute is the least that's looked at.
  const minutes = Math.max(1, r.seconds / 60);
  const byWeapon = Object.values(r.weapons);
  const sum = (k: 'shots' | 'kills') => byWeapon.reduce((n, w) => n + w[k], 0);
  return [
    r.kills > (coop ? l.coopKills : l.kills) * minutes && 'bajas',
    r.shots > l.shots * minutes && 'disparos',
    r.damage > (coop ? l.coopDamage : l.damage) * minutes && 'daño',
    r.kills >= 30 && r.heads > r.kills * l.heads && 'cabeza',
    r.round > 1 && r.seconds < (r.round - 1) * l.round && 'rondas',
    r.seconds > l.longest && 'duración',
    (r.streak > r.kills || r.heads > r.kills || r.bosses > r.kills || sum('kills') > r.kills || sum('shots') > r.shots || (r.landed ?? 0) > r.shots || (!coop && r.round > 0) || r.place > r.players) && 'cuentas',
  ].filter((x): x is string => !!x);
}
