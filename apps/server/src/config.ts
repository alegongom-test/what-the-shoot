import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ALL_WEAPONS, MODS, POWERS, STREAKS, THROWABLES, WEAPONS } from '@wts/sim';

export interface ServerConfig {
  /** Weapons, attachments, grenades and rewards nobody may use, by id. */
  locked: string[];
}

/** Checks what's written by hand: unknown names are reported and ignored. */
export function parseConfig(data: unknown, warn: (text: string) => void = () => {}): ServerConfig {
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
    warn('no es un JSON válido: no se bloquea nada.');
    return { locked: [] };
  }
}
