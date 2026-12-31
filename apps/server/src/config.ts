import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ALL_WEAPONS, MODS, POWERS, REWARDS, STREAKS, THROWABLES, WEAPONS, type RewardCounts, type RewardKind, type StreakCounts } from '@wts/sim';

export interface ServerConfig {
  /** Weapons, attachments, grenades and rewards nobody may use, by id. */
  locked: string[];
  /** Kills in a row that earn each of the three rewards: usually, against the undead and against bosses only. */
  rewards?: RewardCounts;
}

/** Only what's well written; the rest stays as usual. */
function parseRewards(data: unknown, warn: (text: string) => void): RewardCounts | undefined {
  if (data === undefined) return undefined;
  const kinds = Object.keys(REWARDS);
  if (typeof data !== 'object' || !data || Array.isArray(data)) return void warn(`«rewards» tiene que ser un objeto con ${kinds.join(', ')}.`);
  const out: Partial<Record<RewardKind, StreakCounts>> = {};
  for (const [kind, list] of Object.entries(data)) {
    if (!kinds.includes(kind)) warn(`«rewards.${kind}» no existe: se ignora. Valen ${kinds.join(', ')}.`);
    else if (!Array.isArray(list) || list.length !== 3 || !list.every((n, i) => Number.isInteger(n) && n >= 1 && n <= 1000 && (!i || n > list[i - 1]))) warn(`«rewards.${kind}» tiene que ser tres números enteros de menor a mayor: se usan ${REWARDS[kind as RewardKind].join(', ')}.`);
    else out[kind as RewardKind] = list as unknown as StreakCounts;
  }
  return out;
}

/** Checks what's written by hand: unknown names are reported and ignored. */
export function parseConfig(data: unknown, warn: (text: string) => void = () => {}): ServerConfig {
  const rewards = parseRewards((data as { rewards?: unknown } | null)?.rewards, warn);
  return { ...parseLocked(data, warn), ...(rewards && { rewards }) };
}
function parseLocked(data: unknown, warn: (text: string) => void): { locked: string[] } {
  const list = (data as { locked?: unknown } | null)?.locked ?? [];
  if (!Array.isArray(list)) {
    warn('«locked» tiene que ser una lista.');
    return { locked: [] };
  }
  const known = new Set([...ALL_WEAPONS, ...MODS, ...THROWABLES, ...STREAKS, ...POWERS].map((x) => x.id));
  let locked = [...new Set(list.filter((x): x is string => typeof x === 'string' && known.has(x)))];
  for (const x of list) if (!locked.includes(x as string)) warn(`«${String(x)}» no existe: se ignora.`);
  for (const slot of ['primary', 'secondary'] as const) {
    const all = WEAPONS.filter((w) => w.slot === slot).map((w) => w.id);
    if (!all.every((id) => locked.includes(id))) continue;
    warn(`No se pueden bloquear todas las armas ${slot === 'primary' ? 'principales' : 'secundarias'}: quedan permitidas.`);
    locked = locked.filter((id) => !all.includes(id));
  }
  return { locked };
}

/** server.config.json in the folder the server starts from, or the file WTS_CONFIG says. */
export function readConfig(): ServerConfig {
  const file = resolve(process.env.WTS_CONFIG ?? 'server.config.json');
  const warn = (t: string) => console.warn(`  Configuración (${file}): ${t}`);
  let text: string;
  try {
    text = readFileSync(file, 'utf8');
  } catch {
    if (process.env.WTS_CONFIG) warn('no se puede leer.');
    return { locked: [] };
  }
  try {
    return parseConfig(JSON.parse(text), warn);
  } catch {
    warn('no es un JSON válido: no se tiene en cuenta.');
    return { locked: [] };
  }
}
