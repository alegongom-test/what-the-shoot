import { isWeapon, weaponById, WEAPONS, type WeaponDef } from './weapons';

/** Weapon attachments: one per slot, each with something in its favour and something against. */
export type ModSlot = 'sight' | 'barrel' | 'mag' | 'under' | 'stock' | 'core' | 'amp' | 'quirk';
export const MOD_SLOTS: { id: ModSlot; name: string }[] = [
  { id: 'sight', name: 'Mira' },
  { id: 'barrel', name: 'Cañón' },
  { id: 'mag', name: 'Cargador' },
  { id: 'under', name: 'Empuñadura' },
  { id: 'stock', name: 'Culata' },
  // Only for the crazy ones.
  { id: 'core', name: 'Núcleo' },
  { id: 'amp', name: 'Amplificador' },
  { id: 'quirk', name: 'Capricho' },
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
  /** Only fits the crazy weapons. */
  crazy?: boolean;
}

const longer = (w: WeaponDef, k: number): [number, number] => [w.range[0] * k, w.range[1] * k];

/** A crazy weapon that gets further and takes up more, or less. */
const wider = (w: WeaponDef, k: number): Partial<WeaponDef> => ({
  ...(w.crazy ? { crazy: { ...w.crazy, reach: w.crazy.reach * k, cone: w.crazy.cone * (k > 1 ? 1.15 : 1) } } : {}),
  ...(w.projectile ? { projectile: { ...w.projectile, radius: w.projectile.radius * k } } : {}),
});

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
  { id: 'brake', slot: 'barrel', name: 'Freno de boca', pro: 'Bastante menos retroceso', con: 'Menos precisión sin apuntar', change: (w) => ({ recoil: [w.recoil[0] * 0.6, w.recoil[1] * 0.75], spread: w.spread * 1.2 }) },
  { id: 'bipod', slot: 'under', name: 'Bípode', pro: 'Muy estable cuando te agachas', con: 'Tarda más en apuntar', change: (w) => ({ steady: 0.45, adsTime: w.adsTime * 1.15 }) },
  { id: 'padded', slot: 'stock', name: 'Acolchada', pro: 'Menos retroceso y disparos seguidos más juntos', con: 'Te mueves más despacio', change: (w) => ({ recoil: [w.recoil[0] * 0.82, w.recoil[1] * 0.82], bloom: w.bloom * 0.7, mobility: w.mobility - 0.03 }) },
  { id: 'skeleton', slot: 'stock', name: 'Ligera', pro: 'Más velocidad y apuntas antes', con: 'Más retroceso', change: (w) => ({ mobility: w.mobility + 0.05, adsTime: w.adsTime * 0.88, recoil: [w.recoil[0] * 1.25, w.recoil[1] * 1.25] }) },
  // What the following do besides changing numbers is in havoc.ts.
  { id: 'ember', slot: 'core', crazy: true, name: 'Núcleo ígneo', pro: 'Todo lo que toca sale ardiendo', con: 'Un poco menos de alcance', change: (w) => wider(w, 0.92) },
  { id: 'frost', slot: 'core', crazy: true, name: 'Núcleo helado', pro: 'Todo lo que toca queda a media velocidad', con: 'Recarga más lenta', change: (w) => ({ reload: w.reload * 1.2 }) },
  { id: 'venom', slot: 'core', crazy: true, name: 'Núcleo tóxico', pro: 'Todo lo que toca queda envenenado', con: 'Menos munición de reserva', change: (w) => ({ reserve: Math.round(w.reserve * 0.8) }) },
  { id: 'xl', slot: 'amp', crazy: true, name: 'Talla XL', pro: 'Un tercio más de alcance y de tamaño', con: 'Dispara más despacio', change: (w) => ({ ...wider(w, 1.33), rate: w.rate * 0.85, reload: w.reload * 1.12 }) },
  { id: 'turbo', slot: 'amp', crazy: true, name: 'Turbo', pro: 'Dispara y recarga mucho más rápido', con: 'Menos daño', change: (w) => ({ rate: w.rate * 1.35, reload: w.reload * 0.65, damage: w.damage * 0.85, ...(w.projectile ? { projectile: { ...w.projectile, damage: w.projectile.damage * 0.85 } } : {}) }) },
  { id: 'vampire', slot: 'quirk', crazy: true, name: 'Colmillos', pro: 'Te cura una parte del daño que haces', con: 'Cargador más pequeño', change: (w) => ({ mag: Math.max(1, Math.floor(w.mag * 0.75)), reserve: Math.round(w.reserve * 0.85) }) },
  { id: 'pinata', slot: 'quirk', crazy: true, name: 'Piñata', pro: 'Uno de cada tres revienta en confeti y daña a los de al lado', con: 'Pesa más', change: (w) => ({ mobility: w.mobility - 0.06 }) },
  { id: 'bottomless', slot: 'quirk', crazy: true, name: 'Bolsillo sin fondo', pro: 'La munición vuelve sola, poco a poco', con: 'Caben menos balas de reserva', change: (w) => ({ reserve: Math.round(w.reserve * 0.6) }) },
];
const BY_ID = new Map(MODS.map((m) => [m.id, m]));
export const modById = (id: string) => BY_ID.get(id);

const BY_CLASS: Record<WeaponDef['class'], string[]> = {
  pistol: ['reddot', 'long', 'silencer', 'brake', 'extended', 'quick', 'laser'],
  smg: ['reddot', 'holo', 'short', 'long', 'silencer', 'brake', 'extended', 'quick', 'grip', 'laser', 'padded', 'skeleton'],
  rifle: ['reddot', 'holo', 'x3', 'short', 'long', 'silencer', 'brake', 'extended', 'quick', 'grip', 'laser', 'bipod', 'padded', 'skeleton'],
  lmg: ['reddot', 'holo', 'x3', 'short', 'long', 'brake', 'quick', 'grip', 'laser', 'bipod', 'padded', 'skeleton'],
  sniper: ['short', 'long', 'silencer', 'extended', 'quick', 'bipod', 'padded'],
  shotgun: ['reddot', 'short', 'long', 'grip', 'laser', 'padded', 'skeleton'],
  launcher: [],
};
/** Attachments a weapon takes. */
export function modsFor(id: string): ModDef[] {
  const w = weaponById(id);
  if (w.crazy) return MODS.filter((m) => m.crazy);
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
/** What's left of the time to reload for whoever has quick hands (see powers.ts). */
const DEFT = 0.6;
/** A weapon as it behaves with its attachments. `mods` must be clean. */
export function weaponWith(id: string, mods: readonly string[] = NONE, deft = false): WeaponDef {
  const base = weaponById(id);
  if (!mods.length && !deft) return base;
  const key = `${id}+${mods.join('+')}${deft ? '!' : ''}`;
  let w = built.get(key);
  if (!w) {
    w = { ...base };
    for (const m of mods) Object.assign(w, BY_ID.get(m)?.change(w));
    if (deft) Object.assign(w, { reload: w.reload * DEFT });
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
  /** Against the undead: what one starts with besides the pistol (see gifts). */
  first?: string;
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
  const w = weaponById(id);
  // The crazy ones aren't chosen: they're bought.
  if (!locked?.has(id) && !w.crazy) return id;
  const free = WEAPONS.filter((x) => x.slot === w.slot && !locked?.has(x.id));
  return (free.find((x) => x.class === w.class) ?? free[0] ?? w).id;
}
