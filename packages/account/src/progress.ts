import { modeById, type MatchResult } from '@wts/sim';
import type { Totals } from './shapes';

/** Experience a match gives. It also says which matches were the best ones. */
export function worth(r: MatchResult): number {
  const coop = !!modeById(r.mode).coop;
  const n = r.kills * (coop ? 4 : 25) + r.assists * (coop ? 2 : 10) + r.heads * (coop ? 1 : 5) + r.bosses * 60 + r.round * 30 + r.mends * 5 + (r.won ? 150 : 0) + Math.min(60, r.seconds / 60) * 5;
  // With people it's harder than against bots.
  return Math.round(n * (r.people > 1 ? 1.5 : 1) * (r.mode === 'practice' ? 0 : 1));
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
];
