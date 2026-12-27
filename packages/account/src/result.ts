import { MODES, cleanRules, type MatchResult, type ModeId } from '@wts/sim';
import { z } from 'zod';

const count = z.number().int().min(0).max(1e7);
/** Ids end up as names of fields in the database: nothing but plain words. */
export const Word = z.string().regex(/^[a-z0-9][a-z0-9-]{0,39}$/i);

/** A match for one person, as it travels. Whether its numbers are believable is another matter (see limits.ts). */
export const Result = z.object({
  mode: z.enum(MODES.map((m) => m.id) as [ModeId, ...ModeId[]]),
  map: Word,
  mapName: z.string().max(60),
  rules: z.record(z.string().max(12), z.unknown()).transform((o) => cleanRules(o)),
  people: count.max(64),
  players: count.max(64),
  seconds: count,
  won: z.boolean().nullable(),
  place: count.max(64),
  score: z.number().int().min(-1e7).max(1e7),
  kills: count,
  deaths: count,
  assists: count,
  heads: count,
  shots: count,
  landed: count.optional(),
  damage: count,
  streak: count,
  mends: count,
  round: count.max(10_000),
  bosses: count,
  weapons: z.record(Word, z.object({ shots: count, kills: count })).refine((o) => Object.keys(o).length <= 120),
  left: z.boolean(),
}) satisfies z.ZodType<MatchResult, unknown>;

/** Its own id, so that sending it twice doesn't count twice, and when it ended (ms). */
export const Report = z.object({ id: z.string().regex(/^[\w-]{8,60}$/), at: z.number().int().positive(), result: Result });
export type Report = z.infer<typeof Report>;
