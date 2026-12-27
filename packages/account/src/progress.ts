import { CRAZY, KNIFE, modeById, type MatchResult } from '@wts/sim';
import type { Totals } from './shapes';

/** Experience a match gives. It also says which matches were the best ones. */
export function worth(r: MatchResult): number {
  const coop = !!modeById(r.mode).coop;
  const n = r.kills * (coop ? 4 : 25) + r.assists * (coop ? 2 : 10) + r.heads * (coop ? 1 : 5) + r.bosses * 60 + r.round * 30 + r.mends * 5 + (r.won ? 150 : 0) + Math.min(60, r.seconds / 60) * 5;
  // With people it's harder than against bots.
  return Math.round(n * (r.people > 1 ? 1.5 : 1) * (r.mode === 'practice' ? 0 : 1));
}

/** What a match adds to somebody's sums, by the path of each one. */
export function sumsOf(r: MatchResult): Record<string, number> {
  const out: Record<string, number> = {};
  const add = (k: string, n: number) => n && (out[k] = n);
  add('matches', 1);
  add('wins', +(r.won === true));
  add('losses', +(r.won === false));
  add('xp', worth(r));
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
  return out;
}
/** And what only stays if it's better than before. */
export const bestsOf = (r: MatchResult) => ({ streak: r.streak, round: r.round, bestKills: r.kills });

/** The sums as they'd be with one more match. */
export function plus(t: Totals, r: MatchResult): Totals {
  const out = structuredClone(t);
  for (const [path, n] of Object.entries(sumsOf(r))) {
    const keys = path.split('.');
    const last = keys.pop()!;
    const at = keys.reduce<Record<string, unknown>>((o, k) => (o[k] ??= {}) as Record<string, unknown>, out as unknown as Record<string, unknown>);
    at[last] = ((at[last] as number) ?? 0) + n;
  }
  for (const [k, n] of Object.entries(bestsOf(r)) as [keyof ReturnType<typeof bestsOf>, number][]) out[k] = Math.max(out[k], n);
  return out;
}

/** Level 1 begins at 0; each one takes 500 more than the last. */
export function levelOf(xp: number): { level: number; into: number; size: number } {
  const level = Math.floor((1 + Math.sqrt(1 + (8 * xp) / 500)) / 2);
  const from = 250 * level * (level - 1);
  return { level, into: xp - from, size: 500 * level };
}

export interface Medal {
  id: string;
  name: string;
  tell: string;
  goal: number;
  of(t: Totals): number;
}
const killsWith = (t: Totals, ids: readonly string[]) => ids.reduce((n, id) => n + (t.weapons[id]?.kills ?? 0), 0);
const HOUR = 3600;
const most = (o: Record<string, { n: number }>) => Object.values(o).reduce((a, b) => Math.max(a, b.n), 0);
/** Things to go for. They come out of the totals, so new ones also count what's already been played. */
export const MEDALS: readonly Medal[] = [
  { id: 'first', name: 'Bautismo', tell: 'Juega tu primera partida', goal: 1, of: (t) => t.matches },
  { id: 'regular', name: 'De la casa', tell: 'Juega 100 partidas', goal: 100, of: (t) => t.matches },
  { id: 'winner', name: 'Costumbre', tell: 'Gana 25 partidas', goal: 25, of: (t) => t.wins },
  { id: 'hunter', name: 'Puntería', tell: 'Consigue 500 bajas', goal: 500, of: (t) => t.kills },
  { id: 'legend', name: 'Leyenda', tell: 'Consigue 5.000 bajas', goal: 5000, of: (t) => t.kills },
  { id: 'heads', name: 'Entre ceja y ceja', tell: '250 bajas a la cabeza', goal: 250, of: (t) => t.heads },
  { id: 'streak', name: 'Imparable', tell: '10 bajas seguidas sin caer', goal: 10, of: (t) => t.streak },
  { id: 'mate', name: 'Buen compañero', tell: '100 asistencias', goal: 100, of: (t) => t.assists },
  { id: 'lead', name: 'Lluvia de plomo', tell: 'Gasta 10.000 balas', goal: 10_000, of: (t) => t.shots },
  { id: 'mason', name: 'Chapuzas', tell: 'Repara 50 cosas rotas', goal: 50, of: (t) => t.mends },
  { id: 'night', name: 'Noche larga', tell: 'Llega a la ronda 15 contra los no muertos', goal: 15, of: (t) => t.round },
  { id: 'boss', name: 'Cazajefes', tell: 'Acaba con 20 jefes', goal: 20, of: (t) => t.bosses },
  { id: 'arsenal', name: 'Coleccionista', tell: 'Consigue bajas con 20 armas distintas', goal: 20, of: (t) => Object.values(t.weapons).filter((w) => w.kills > 0).length },
  { id: 'tourist', name: 'Turista', tell: 'Juega en 8 mapas distintos', goal: 8, of: (t) => Object.keys(t.maps).length },
  { id: 'home', name: 'Como en casa', tell: 'Juega 30 veces en el mismo mapa', goal: 30, of: (t) => most(t.maps) },
  { id: 'veteran', name: 'Veterano', tell: 'Juega 500 partidas', goal: 500, of: (t) => t.matches },
  { id: 'hooked', name: 'Una más y lo dejo', tell: 'Juega 10 horas', goal: 10, of: (t) => Math.floor(t.seconds / HOUR) },
  { id: 'sleepless', name: 'Sin dormir', tell: 'Juega 50 horas', goal: 50, of: (t) => Math.floor(t.seconds / HOUR) },
  { id: 'champion', name: 'Campeón', tell: 'Gana 100 partidas', goal: 100, of: (t) => t.wins },
  { id: 'exterminator', name: 'Exterminador', tell: 'Consigue 25.000 bajas', goal: 25_000, of: (t) => t.kills },
  { id: 'surgeon', name: 'Cirujano', tell: '1.000 bajas a la cabeza', goal: 1000, of: (t) => t.heads },
  { id: 'hawk', name: 'Ojo de halcón', tell: 'Acierta 5.000 disparos', goal: 5000, of: (t) => t.landed },
  { id: 'untouched', name: 'Intocable', tell: '50 bajas seguidas sin caer', goal: 50, of: (t) => t.streak },
  { id: 'immortal', name: 'Inmortal', tell: '250 bajas seguidas sin caer', goal: 250, of: (t) => t.streak },
  { id: 'massacre', name: 'Barra libre', tell: '100 bajas en una sola partida', goal: 100, of: (t) => t.bestKills },
  { id: 'guardian', name: 'Ángel de la guarda', tell: '500 asistencias', goal: 500, of: (t) => t.assists },
  { id: 'wrecker', name: 'Bola de demolición', tell: 'Haz 250.000 puntos de daño', goal: 250_000, of: (t) => t.damage },
  { id: 'foreman', name: 'Maestro de obras', tell: 'Repara 250 cosas rotas', goal: 250, of: (t) => t.mends },
  { id: 'dawn', name: 'Hasta el amanecer', tell: 'Llega a la ronda 25 contra los no muertos', goal: 25, of: (t) => t.round },
  { id: 'endless', name: 'La noche no acaba', tell: 'Llega a la ronda 40 contra los no muertos', goal: 40, of: (t) => t.round },
  { id: 'throne', name: 'Rey de los jefes', tell: 'Acaba con 100 jefes', goal: 100, of: (t) => t.bosses },
  { id: 'lunatic', name: 'Científico loco', tell: '1.000 bajas con armas locas', goal: 1000, of: (t) => killsWith(t, [...CRAZY.map((w) => w.id), 'petardo']) },
  { id: 'blade', name: 'Sin hacer ruido', tell: '50 bajas a cuchillo', goal: 50, of: (t) => killsWith(t, [KNIFE]) },
  { id: 'engineer', name: 'Que trabajen ellas', tell: '250 bajas con torretas', goal: 250, of: (t) => killsWith(t, ['turret-gun', 'turret-rocket', 'turret-tesla']) },
  { id: 'allround', name: 'Todoterreno', tell: 'Juega a 6 modos distintos', goal: 6, of: (t) => Object.keys(t.modes).length },
];
/** Against bots and with people they aren't added up: the best of both counts. */
export const progressOf = (m: Medal, both: { local: Totals; online: Totals }) => Math.min(m.goal, Math.max(m.of(both.local), m.of(both.online)));
export const medalsOf = (both: { local: Totals; online: Totals }) => MEDALS.filter((m) => progressOf(m, both) >= m.goal);
