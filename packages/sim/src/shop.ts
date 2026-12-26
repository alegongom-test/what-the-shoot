import type { Match, Player } from './match';
import { cleanMods, MAX_MODS, modById, modsFor, weaponWith, type Locked, type ModDef } from './mods';
import { isWeapon, THROWABLES, weaponById, WEAPONS, type WeaponClass } from './weapons';

/** What points buy against the undead. Ids: `w:rifle`, `m:reddot` (for the weapon in hand) or one of EXTRAS. */
const BY_CLASS: Record<WeaponClass, number> = { pistol: 500, smg: 900, shotgun: 1000, rifle: 1400, sniper: 1500, lmg: 2000, launcher: 2600 };
export const EXTRAS = [
  { id: 'ammo', name: 'Munición', description: 'Llena el arma que llevas en la mano.', price: 300 },
  { id: 'armor', name: 'Chaleco', description: 'Para la mitad de cada golpe.', price: 400 },
  { id: 'nades', name: 'Dos granadas', description: 'De las que has elegido en el menú.', price: 250 },
  { id: 'wall', name: 'Barricada', description: 'Se levanta delante de ti: se dispara a través y se salta por encima.', price: 400 },
  { id: 'spare', name: 'Segundo aliento', description: 'La próxima vez que caigas te levantas sin ayuda.', price: 1500 },
] as const;
export const MOD_PRICE = 500;
/** Weapons one can carry, and barricades there can be. */
export const CARRY = 2;
export const MAX_WALLS = 8;
const VEST = 100;
const NADES = 4;

export const weaponPrice = (id: string) => BY_CLASS[weaponById(id).class];
/** Weapons for sale, cheapest first. */
export const weaponsForSale = (locked?: Locked) => WEAPONS.filter((w) => !locked?.has(w.id)).sort((a, b) => weaponPrice(a.id) - weaponPrice(b.id));
export const modsForSale = (weapon: string, locked?: Locked): ModDef[] => modsFor(weapon).filter((m) => !locked?.has(m.id));

export function priceOf(item: string): number | null {
  const id = item.slice(2);
  if (item.startsWith('w:')) return isWeapon(id) ? weaponPrice(id) : null;
  if (item.startsWith('m:')) return modById(id) ? MOD_PRICE : null;
  return EXTRAS.find((e) => e.id === item)?.price ?? null;
}

/** Why somebody can't have something right now, in words; null: they can. Points aren't looked at. */
export function noSale(m: Match, p: Player, item: string): string | null {
  const id = item.slice(2);
  if (item.startsWith('w:')) {
    if (!isWeapon(id) || m.locked.has(id)) return 'No disponible';
    return p.weapons.some((w) => w?.id === id) ? 'Ya la llevas' : null;
  }
  const { state, def } = m.weapon(p);
  if (item.startsWith('m:')) {
    if (!modsForSale(state.id, m.locked).some((x) => x.id === id)) return 'No encaja';
    if (state.mods?.includes(id)) return 'Puesto';
    const { slot } = modById(id)!;
    return (state.mods ?? []).filter((x) => modById(x)!.slot !== slot).length >= MAX_MODS ? 'No caben más' : null;
  }
  switch (item) {
    case 'ammo':
      return state.reserve >= def.reserve ? 'Llena' : null;
    case 'armor':
      return p.armor >= VEST ? 'Al máximo' : null;
    case 'nades':
      if (THROWABLES.every((t) => m.locked.has(t.id))) return 'No disponible';
      return p.grenades >= NADES ? 'No caben más' : null;
    case 'spare':
      return p.spare ? 'Ya lo tienes' : null;
    case 'wall':
      return m.walls.length >= MAX_WALLS ? 'Hay demasiadas' : m.wallSpot(p) ? null : 'Aquí no cabe';
    default:
      return 'No disponible';
  }
}

/** Hands over what has been paid for. */
export function deliver(m: Match, p: Player, item: string) {
  const id = item.slice(2);
  const { state } = m.weapon(p);
  if (item.startsWith('w:')) {
    const { mag, reserve } = weaponById(id);
    const w = { id, mag, reserve };
    if (p.weapons.length < CARRY) p.weapons.push(w);
    else p.weapons[p.current] = w;
    p.current = p.weapons.indexOf(w);
  } else if (item.startsWith('m:')) {
    const { slot } = modById(id)!;
    const before = weaponWith(state.id, state.mods);
    state.mods = cleanMods(state.id, [...(state.mods ?? []).filter((x) => modById(x)!.slot !== slot), id], m.locked);
    const after = weaponWith(state.id, state.mods);
    // What it had left goes on being the same part of the whole.
    state.reserve = Math.round((state.reserve / Math.max(1, before.reserve)) * after.reserve);
    state.mag = after.mag;
  } else if (item === 'ammo') state.reserve = m.weapon(p).def.reserve;
  else if (item === 'armor') p.armor = VEST;
  else if (item === 'nades') p.grenades = Math.min(NADES, p.grenades + 2);
  else if (item === 'spare') p.spare = true;
  else if (item === 'wall') m.raiseWall(p);
  if (item.includes(':')) Object.assign(p, { reloading: 0, burst: 0, bloom: 0, ads: 0, cooldown: 0, swapping: 0.45 });
}
