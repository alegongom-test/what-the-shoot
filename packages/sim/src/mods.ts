import { isWeapon, weaponById, WEAPONS, type WeaponDef } from './weapons';

/** Weapon attachments: one per slot, each with something in its favour and something against. */
export type ModSlot = 'sight' | 'barrel' | 'mag' | 'under';
export const MOD_SLOTS: { id: ModSlot; name: string }[] = [
  { id: 'sight', name: 'Mira' },
  { id: 'barrel', name: 'Cañón' },
  { id: 'mag', name: 'Cargador' },
  { id: 'under', name: 'Empuñadura' },
];
/** Attachments a weapon can carry at once. */
export const MAX_MODS = 3;

export interface ModDef {
  id: string;
  slot: ModSlot;
  name: string;
  pro: string;
  con: string;
  change: (w: WeaponDef) => Partial<WeaponDef>;
}

const longer = (w: WeaponDef, k: number): [number, number] => [w.range[0] * k, w.range[1] * k];

/** The order matters: the network sends them as bits. */
export const MODS: ModDef[] = [
  { id: 'reddot', slot: 'sight', name: 'Punto rojo', pro: 'Más precisión al apuntar', con: 'Apuntar cuesta un poco más', change: (w) => ({ adsSpread: w.adsSpread * 0.7, adsTime: w.adsTime * 1.1 }) },
  { id: 'holo', slot: 'sight', name: 'Holográfica', pro: 'Algo más de aumento', con: 'Tarda más en apuntar', change: (w) => ({ zoom: w.zoom * 1.3, adsTime: w.adsTime * 1.2 }) },
  { id: 'x3', slot: 'sight', name: 'Telescópica ×3', pro: 'Para larga distancia', con: 'Mucho más lenta de cerca', change: (w) => ({ zoom: 3, scope: true, adsSpread: w.adsSpread * 0.6, adsTime: w.adsTime * 1.45 }) },
  { id: 'short', slot: 'barrel', name: 'Cañón corto', pro: 'Apuntas y te mueves más rápido', con: 'Menos alcance', change: (w) => ({ adsTime: w.adsTime * 0.85, mobility: w.mobility + 0.04, range: longer(w, 0.72) }) },
  { id: 'long', slot: 'barrel', name: 'Cañón largo', pro: 'Más alcance', con: 'Tarda más en apuntar', change: (w) => ({ range: longer(w, 1.35), adsTime: w.adsTime * 1.18 }) },
  { id: 'silencer', slot: 'barrel', name: 'Silenciador', pro: 'Los bots no oyen los disparos', con: 'Menos daño de lejos', change: (w) => ({ silenced: true, range: longer(w, 0.85), farDamage: w.farDamage * 0.88 }) },
  { id: 'extended', slot: 'mag', name: 'Ampliado', pro: '50 % más de balas', con: 'Recarga más lenta', change: (w) => ({ mag: Math.ceil(w.mag * 1.5), reload: w.reload * 1.28 }) },
  { id: 'quick', slot: 'mag', name: 'Rápido', pro: 'Recarga un 30 % antes', con: 'Menos munición de reserva', change: (w) => ({ reload: w.reload * 0.7, reserve: Math.round(w.reserve * 0.65) }) },
  { id: 'grip', slot: 'under', name: 'Vertical', pro: 'Menos retroceso', con: 'Te mueves más despacio', change: (w) => ({ recoil: [w.recoil[0] * 0.72, w.recoil[1] * 0.72], bloom: w.bloom * 0.85, mobility: w.mobility - 0.04 }) },
  { id: 'laser', slot: 'under', name: 'Láser', pro: 'Más precisión sin apuntar', con: 'Los rivales ven el haz', change: (w) => ({ spread: w.spread * 0.62, laser: true }) },
];
const BY_ID = new Map(MODS.map((m) => [m.id, m]));
export const modById = (id: string) => BY_ID.get(id);

const BY_CLASS: Record<WeaponDef['class'], string[]> = {
  pistol: ['reddot', 'long', 'silencer', 'extended', 'quick', 'laser'],
  smg: ['reddot', 'holo', 'short', 'long', 'silencer', 'extended', 'quick', 'grip', 'laser'],
  rifle: ['reddot', 'holo', 'x3', 'short', 'long', 'silencer', 'extended', 'quick', 'grip', 'laser'],
  lmg: ['reddot', 'holo', 'x3', 'short', 'long', 'quick', 'grip', 'laser'],
  sniper: ['short', 'long', 'silencer', 'extended', 'quick'],
  shotgun: ['reddot', 'short', 'long', 'grip', 'laser'],
  launcher: [],
};
/** Attachments a weapon takes. */
export function modsFor(id: string): ModDef[] {
  const w = weaponById(id);
  return MODS.filter((m) => (w.mods ?? BY_CLASS[w.class]).includes(m.id));
}

/** The valid part of a list: known, fitting, one per slot. Always in the same order. */
export function cleanMods(weapon: string, list: readonly unknown[] | undefined, locked?: ReadonlySet<string>): string[] {
  if (!list?.length || !isWeapon(weapon)) return NONE;
  const used = new Set<ModSlot>();
  const out: string[] = [];
  for (const m of modsFor(weapon)) {
    if (!list.includes(m.id) || used.has(m.slot) || out.length >= MAX_MODS || locked?.has(m.id)) continue;
    used.add(m.slot);
    out.push(m.id);
  }
  return out;
}
const NONE: string[] = [];

const built = new Map<string, WeaponDef>();
/** A weapon as it behaves with its attachments. `mods` must be clean. */
export function weaponWith(id: string, mods: readonly string[] = NONE): WeaponDef {
  const base = weaponById(id);
  if (!mods.length) return base;
  const key = `${id}+${mods.join('+')}`;
  let w = built.get(key);
  if (!w) {
    w = { ...base };
    for (const m of mods) Object.assign(w, BY_ID.get(m)?.change(w));
    built.set(key, w);
  }
  return w;
}

/** Attachments as a number, for the network. */
export const modsToBits = (mods: readonly string[] = NONE) => MODS.reduce((n, m, i) => (mods.includes(m.id) ? n | (1 << i) : n), 0);
export const bitsToMods = (bits: number): string[] => (bits ? MODS.filter((_, i) => bits & (1 << i)).map((m) => m.id) : NONE);

// ---------- what each one takes to the match ----------
export interface Loadout {
  primary: string;
  secondary: string;
  /** Attachments of each weapon, by its id. */
  mods?: Record<string, string[]>;
  /** What the grenade button throws. */
  throwable?: string;
  /** One reward for each level of kills in a row. */
  streaks?: string[];
}

/** Things a server doesn't let anybody use: ids of weapons, attachments, grenades or rewards. */
export type Locked = ReadonlySet<string>;

/** The weapon itself or, if it's locked, another one like it. */
export function permitted(id: string, locked: Locked | undefined): string {
  if (!locked?.has(id)) return id;
  const w = weaponById(id);
  const free = WEAPONS.filter((x) => x.slot === w.slot && !locked.has(x.id));
  return (free.find((x) => x.class === w.class) ?? free[0] ?? w).id;
}
