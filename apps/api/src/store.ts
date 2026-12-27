import {
  KEPT, noTotals, oddities, RATIO_FROM, SKINS, worth, type GlobalStats, type Limits, type MatchList, type Ranking, type RankingId, type RankingRow, type Report, type Source, type StoredMatch, type Totals,
} from '@wts/account';
import type { CharacterSkin } from '@wts/render/skin';
import type { Db } from 'mongodb';

/** What's kept of each person besides the account itself: characters and sums. */
export interface PlayerDoc {
  _id: string;
  name: string;
  skins: (CharacterSkin | null)[];
  active: number;
  created: number;
  /** End of the last match, ms. */
  last: number;
  /** Matches with impossible figures. */
  odd: number;
  local: Totals;
  online: Totals;
}
interface MatchDoc extends Omit<StoredMatch, 'id'> {
  /** `user:match`: the same match can't be kept twice. */
  _id: string;
  user: string;
}
interface GlobalDoc extends GlobalStats {
  _id: 'global';
  lock: number;
}
const players = (db: Db) => db.collection<PlayerDoc>('players');
const matches = (db: Db) => db.collection<MatchDoc>('matches');
const globals = (db: Db) => db.collection<GlobalDoc>('globals');

export async function ensureIndexes(db: Db) {
  const ranked = (['local', 'online'] as const).flatMap((s) => (['xp', 'kills', 'wins'] as const).map((k) => ({ key: { [`${s}.${k}`]: -1 as const } })));
  await Promise.all([matches(db).createIndexes([{ key: { user: 1, at: -1 } }, { key: { user: 1, source: 1, worth: -1 } }]), players(db).createIndexes([...ranked, { key: { last: -1 } }])]);
}

// ---------- the person ----------
export async function playerOf(db: Db, id: string, name: string): Promise<PlayerDoc> {
  const fresh = { skins: Array.from({ length: SKINS }, () => null), active: 0, created: Date.now(), last: 0, odd: 0, local: noTotals(), online: noTotals() };
  const doc = await players(db).findOneAndUpdate({ _id: id }, { $setOnInsert: { name: name.trim().slice(0, 16) || 'Jugador', ...fresh } }, { upsert: true, returnDocument: 'after' });
  return doc!;
}
export const rename = (db: Db, id: string, name: string) => players(db).updateOne({ _id: id }, { $set: { name } });
export const putSkin = (db: Db, id: string, slot: number, skin: CharacterSkin | null) => players(db).updateOne({ _id: id }, { $set: { [`skins.${slot}`]: skin } });
export const wear = (db: Db, id: string, slot: number) => players(db).updateOne({ _id: id }, { $set: { active: slot } });
export async function forget(db: Db, id: string) {
  await Promise.all([players(db).deleteOne({ _id: id }), matches(db).deleteMany({ user: id })]);
}

// ---------- matches ----------
const out = ({ _id, user, ...m }: MatchDoc): StoredMatch => ({ id: _id.slice(user.length + 1), ...m });

/** Keeps a match and adds it up. False: it was already there. */
export async function addMatch(db: Db, user: string, source: Source, report: Report, limits: Limits): Promise<StoredMatch | null> {
  const { result: r } = report;
  // A clock running ahead mustn't leave a match on top of the rest forever.
  const at = Math.min(report.at, Date.now());
  const odd = oddities(r, limits);
  const doc: MatchDoc = { _id: `${user}:${report.id}`, user, at, source, worth: odd.length ? 0 : worth(r), saved: false, odd, result: r };
  try {
    await matches(db).insertOne(doc);
  } catch (e) {
    if ((e as { code?: number }).code === 11000) return null;
    throw e;
  }
  if (odd.length) await players(db).updateOne({ _id: user }, { $inc: { odd: 1 } });
  else {
    const inc: Record<string, number> = {};
    const add = (k: string, n: number) => n && (inc[`${source}.${k}`] = n);
    add('matches', 1);
    add('wins', +(r.won === true));
    add('losses', +(r.won === false));
    add('xp', doc.worth);
    for (const k of ['seconds', 'kills', 'deaths', 'assists', 'heads', 'shots', 'damage', 'mends', 'bosses'] as const) add(k, r[k]);
    // Matches from before the shots that hit were counted say nothing about it.
    if (r.landed !== undefined) {
      add('aimed', r.shots);
      add('landed', Math.min(r.landed, r.shots));
    }
    add(`modes.${r.mode}.n`, 1);
    add(`modes.${r.mode}.wins`, +(r.won === true));
    add(`maps.${r.map}.n`, 1);
    add(`maps.${r.map}.wins`, +(r.won === true));
    add(`maps.${r.map}.seconds`, r.seconds);
    for (const [id, w] of Object.entries(r.weapons)) {
      add(`weapons.${id}.kills`, w.kills);
      add(`weapons.${id}.shots`, w.shots);
    }
    await players(db).updateOne({ _id: user }, { $inc: inc, $max: { last: at, [`${source}.streak`]: r.streak, [`${source}.round`]: r.round, [`${source}.bestKills`]: r.kills } });
  }
  await prune(db, user);
  return out(doc);
}

/** The last hundred, the ten best of each kind and those chosen by hand stay; the rest goes. */
async function prune(db: Db, user: string) {
  const ids = (list: { _id: string }[]) => list.map((m) => m._id);
  const all = matches(db);
  const only = { projection: { _id: 1 } } as const;
  const [recent, ...best] = await Promise.all([
    all.find({ user }, only).sort({ at: -1 }).limit(KEPT.recent).toArray(),
    ...(['local', 'online'] as const).map((source) => all.find({ user, source, odd: { $size: 0 } }, only).sort({ worth: -1 }).limit(KEPT.best).toArray()),
  ]);
  if (recent!.length < KEPT.recent) return;
  await all.deleteMany({ user, saved: false, _id: { $nin: [...ids(recent!), ...best.flatMap(ids)] } });
}

export async function listMatches(db: Db, user: string, list: MatchList, source: Source | null): Promise<StoredMatch[]> {
  const from = { user, ...(source ? { source } : {}) };
  const c = matches(db);
  const found = list === 'recent' ? c.find(from).sort({ at: -1 }).limit(KEPT.recent) : list === 'best' ? c.find({ ...from, odd: { $size: 0 } }).sort({ worth: -1 }).limit(KEPT.best) : c.find({ ...from, saved: true }).sort({ at: -1 });
  return (await found.toArray()).map(out);
}
export async function sentLately(db: Db, user: string): Promise<number> {
  const p = await db.collection<{ _id: string; at: number[] }>('sent').findOneAndUpdate(
    { _id: user },
    [{ $set: { at: { $concatArrays: [{ $filter: { input: { $ifNull: ['$at', []] }, cond: { $gt: ['$$this', Date.now() - 3600_000] } } }, [Date.now()]] } } }],
    { upsert: true, returnDocument: 'after' },
  );
  return p!.at.length;
}
/** 'full': there are already five, and it's up to the player which one goes. */
export async function saveMatch(db: Db, user: string, id: string, saved: boolean): Promise<'ok' | 'full' | 'missing'> {
  const _id = `${user}:${id}`;
  if (saved && (await matches(db).countDocuments({ user, saved: true, _id: { $ne: _id } })) >= KEPT.saved) return 'full';
  const r = await matches(db).updateOne({ _id, user }, { $set: { saved } });
  return r.matchedCount ? 'ok' : 'missing';
}

// ---------- rankings ----------
export async function ranking(db: Db, source: Source, by: RankingId, user: string, top = 50): Promise<Ranking> {
  const c = players(db);
  const value = by === 'ratio' ? { $divide: [`$${source}.kills`, { $max: [1, `$${source}.deaths`] }] } : `$${source}.${by}`;
  const from = by === 'ratio' ? { [`${source}.matches`]: { $gte: RATIO_FROM } } : { [`${source}.${by}`]: { $gt: 0 } };
  const rows = await c
    .aggregate<{ _id: string; name: string; value: number; matches: number }>([{ $match: from }, { $project: { name: 1, value, matches: `$${source}.matches` } }, { $sort: { value: -1, _id: 1 } }, { $limit: top }])
    .toArray();
  const row = (r: (typeof rows)[number], place: number): RankingRow => ({ place, name: r.name, value: Math.round(r.value * 100) / 100, matches: r.matches, me: r._id === user });
  const list = rows.map((r, i) => row(r, i + 1));
  if (list.some((r) => r.me)) return { rows: list, mine: null };
  const [me] = await c.aggregate<(typeof rows)[number]>([{ $match: { ...from, _id: user } }, { $project: { name: 1, value, matches: `$${source}.matches` } }]).toArray();
  if (!me) return { rows: list, mine: null };
  const [ahead] = await c.aggregate<{ n: number }>([{ $match: from }, { $project: { value } }, { $match: { value: { $gt: me.value } } }, { $count: 'n' }]).toArray();
  return { rows: list, mine: row(me, (ahead?.n ?? 0) + 1) };
}

// ---------- everybody together ----------
/**
 * Worked out at most once every so often, by whoever asks first after that. It needs no scheduled
 * task, so it works the same as a function on demand or on a server of one's own. Meanwhile, and if
 * somebody else is already at it, the last ones are given.
 */
export async function globalStats(db: Db, minutes: number, force = false): Promise<GlobalStats> {
  const c = globals(db);
  const now = Date.now();
  const last = await c.findOne({ _id: 'global' });
  if (last?.at && !force && now - last.at < minutes * 60_000) return plain(last);
  const turn = await c
    .updateOne({ _id: 'global', $or: [{ lock: { $lt: now - 60_000 } }, { lock: { $exists: false } }] }, { $set: { lock: now } }, { upsert: true })
    // Somebody holds it: the insertion clashes with the one that's there.
    .catch((e: { code?: number }) => {
      if (e.code === 11000) return null;
      throw e;
    });
  if (!turn && last?.at) return plain(last);
  const fresh = await addUp(db, minutes);
  await c.updateOne({ _id: 'global' }, { $set: { ...fresh, lock: 0 } }, { upsert: true });
  return fresh;
}
const plain = ({ _id, lock: _, ...g }: GlobalDoc): GlobalStats => g;

async function addUp(db: Db, every: number): Promise<GlobalStats> {
  const c = players(db);
  const now = Date.now();
  const [count, active, local, online] = await Promise.all([c.countDocuments({}), c.countDocuments({ last: { $gt: now - 86_400_000 } }), sumOf(db, 'local'), sumOf(db, 'online')]);
  return { at: now, every, players: count, active, local, online };
}
async function sumOf(db: Db, source: Source): Promise<Totals> {
  const c = players(db);
  const total = noTotals();
  const [one] = await c
    .aggregate<Record<string, number>>([{ $group: { _id: null, ...Object.fromEntries(Object.entries(total).flatMap(([k, v]) => (typeof v === 'number' ? [[k, { [['streak', 'round', 'bestKills'].includes(k) ? '$max' : '$sum']: `$${source}.${k}` }]] : []))) } }])
    .toArray();
  for (const k of Object.keys(total) as (keyof Totals)[]) if (typeof total[k] === 'number') Object.assign(total, { [k]: one?.[k] ?? 0 });
  const parts = { modes: ['n', 'wins'], maps: ['n', 'wins', 'seconds'], weapons: ['kills', 'shots'] } as const;
  for (const [part, fields] of Object.entries(parts)) {
    const rows = await c
      .aggregate<{ _id: string } & Record<string, number>>([
        { $project: { x: { $objectToArray: `$${source}.${part}` } } },
        { $unwind: '$x' },
        { $group: { _id: '$x.k', ...Object.fromEntries(fields.map((f) => [f, { $sum: `$x.v.${f}` }])) } },
      ])
      .toArray();
    Object.assign(total, { [part]: Object.fromEntries(rows.map(({ _id, ...v }) => [_id, v])) });
  }
  return total;
}
