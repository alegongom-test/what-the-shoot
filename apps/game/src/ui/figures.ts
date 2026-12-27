import { RANKINGS, type RankingId } from '@wts/account';
import { BUILTIN_MAPS } from '@wts/maps';

const whole = new Intl.NumberFormat('es-ES', { useGrouping: 'always' } as Intl.NumberFormatOptions);
const two = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const num = (v: number) => whole.format(Math.round(v));
export const ratio = (a: number, b: number) => two.format(a / Math.max(1, b));
export const pct = (a: number, b: number) => (b > 0 ? `${Math.round((100 * Math.min(a, b)) / b)} %` : '—');
export function time(seconds: number): string {
  const [h, m] = [Math.floor(seconds / 3600), Math.floor((seconds % 3600) / 60)];
  return h ? `${num(h)} h ${m} min` : m ? `${m} min` : `${Math.round(seconds)} s`;
}
export const when = (ms: number) => new Date(ms).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
export const mapName = (id: string) => (id === 'custom' ? 'Mapas de jugadores' : (BUILTIN_MAPS.find((m) => m.id === id)?.name ?? id));
export const rankValue = (by: RankingId, v: number) => (by === 'seconds' ? time(v) : by === 'ratio' ? two.format(v) : num(v));
export const RANKING_LIST = Object.entries(RANKINGS) as [RankingId, string][];
/** The first ones of a list of things by name. */
export const top = <T>(o: Record<string, T>, by: (v: T) => number, n = 5): [string, T][] => Object.entries(o).filter(([, v]) => by(v) > 0).sort((a, b) => by(b[1]) - by(a[1])).slice(0, n);
