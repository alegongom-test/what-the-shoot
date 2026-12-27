import type { ModeDef } from './modes';

/**
 * Changes to a match its host may make. All of them are numbers out of a short list, so that a menu
 * can offer them and a server can check them without knowing what they do.
 */
export type RuleId = 'ammo' | 'nades' | 'health' | 'streaks' | 'walls' | 'turrets' | 'crazy' | 'breaks';
export type Rules = Record<RuleId, number>;
/** The unusual ones: what's missing stays as always. */
export type RuleChanges = Partial<Rules>;

export interface RuleDef {
  id: RuleId;
  name: string;
  values: readonly number[];
  usual: number;
  /** In a menu, and when telling the players about it. */
  label(v: number): string;
  tell(v: number): string;
  fits(mode: ModeDef): boolean;
}

const percent = (v: number) => `${v} %`;
const onOff = (v: number) => (v ? 'Sí' : 'No');
const upTo = (one: string, many: string, none: string) => (v: number) => (v === 0 ? none : `Hasta ${v} ${v === 1 ? one : many}`);
const fights = (m: ModeDef) => !m.hide;
const coop = (m: ModeDef) => !!m.coop;

export const RULES: readonly RuleDef[] = [
  { id: 'ammo', name: 'Munición máxima', values: [25, 50, 75, 100, 150, 200], usual: 100, label: percent, tell: (v) => `Munición al ${percent(v)}`, fits: (m) => !m.infiniteAmmo },
  { id: 'nades', name: 'Granadas', values: [0, 1, 2, 3, 4, 6], usual: 2, label: String, tell: (v) => (v === 0 ? 'Sin granadas' : v === 1 ? '1 granada' : `${v} granadas`), fits: (m) => fights(m) && m.loadout !== 'ladder' },
  { id: 'health', name: 'Vida', values: [50, 75, 100, 150, 200], usual: 100, label: percent, tell: (v) => `Vida al ${percent(v)}`, fits: fights },
  { id: 'streaks', name: 'Recompensas', values: [1, 0], usual: 1, label: onOff, tell: () => 'Sin recompensas', fits: (m) => fights(m) && m.loadout !== 'ladder' },
  { id: 'walls', name: 'Barricadas', values: [0, 2, 4, 8, 12, 16], usual: 8, label: String, tell: upTo('barricada', 'barricadas', 'Sin barricadas'), fits: coop },
  { id: 'turrets', name: 'Torretas', values: [0, 1, 2, 3, 4, 6, 8, 10], usual: 6, label: String, tell: upTo('torreta', 'torretas', 'Sin torretas'), fits: coop },
  { id: 'crazy', name: 'Armas locas', values: [1, 0], usual: 1, label: onOff, tell: () => 'Sin armas locas', fits: coop },
  // Broken furniture would tell on those who hide among it.
  { id: 'breaks', name: 'Destrucción', values: [0, 1, 2], usual: 0, label: (v) => ['No', 'Muebles y barandillas', 'Todo'][v] ?? 'No', tell: (v) => (v === 1 ? 'Se rompen los muebles' : 'Se rompe el escenario'), fits: fights },
];
export const ruleById = (id: RuleId) => RULES.find((r) => r.id === id)!;
export const rulesFor = (mode: ModeDef) => RULES.filter((r) => r.fits(mode));

/** Only what's different from usual, valid and has a meaning in that mode. Whatever else comes is left out. */
export function cleanRules(o: unknown, mode?: ModeDef): RuleChanges {
  const from = (o && typeof o === 'object' ? o : {}) as Record<string, unknown>;
  const out: RuleChanges = {};
  for (const r of mode ? rulesFor(mode) : RULES) {
    const v = from[r.id];
    if (typeof v === 'number' && v !== r.usual && r.values.includes(v)) out[r.id] = v;
  }
  return out;
}
export const fullRules = (o: unknown, mode: ModeDef): Rules => ({ ...(Object.fromEntries(RULES.map((r) => [r.id, r.usual])) as Rules), ...cleanRules(o, mode) });
/** What the players have to know before playing. Empty: a match like any other. */
export const describeRules = (o: unknown, mode: ModeDef): string[] => {
  const changes = cleanRules(o, mode);
  return RULES.filter((r) => changes[r.id] !== undefined).map((r) => r.tell(changes[r.id]!));
};
