import { chestAt, type Match, type Player } from './match';
import { cleanMods, MAX_MODS, modById, modsFor, weaponWith, type Locked, type ModDef } from './mods';
import { CRATE_PRICE, CRAZY, CRAZY_PRICE } from './crazy';
import { GATE, GATE_ITEM } from './gates';
import { byDepot, CRATE, POWER, powerById } from './powers';
import { AID, giftById, hire, mount, type Gift, type RideKind } from './rides';
import { BOOSTS, type BoostKind } from './powers';
import { FOES, type FoeKind } from './foes';
import { LAB_FOES } from './horde';
import { streakById } from './streaks';
import { BUILDS } from './turrets';
import { isWeapon, THROWABLES, weaponById, WEAPONS, type WeaponClass } from './weapons';

/**
 * What points buy against the undead. Ids: `w:rifle` (`w:rifle@1`, instead of the one carried in that place;
 * without it, instead of the one in hand), `m:reddot` (for the weapon in hand), `x:crate` for what's in the crate,
 * `x:aid` for the box of reinforcements, `d:tank` for what one chooses in the one that never leaves, `g:0` for a door,
 * or that of an extra, something to build or a power. Only where everything is free: `s:drone` (a reward),
 * `b:sight` (what the undead drop) and `z:walker` (one of them; `z:none`: they all go), `a:tank` (what comes in that box).
 */
const BY_CLASS: Record<WeaponClass, number> = { pistol: 500, smg: 900, shotgun: 1000, rifle: 1400, sniper: 1500, lmg: 2000, launcher: 2600 };
export const EXTRAS = [
  { id: 'ammo', name: 'Munición', description: 'Llena todas las armas que llevas.', price: 500 },
  { id: 'armor', name: 'Chaleco', description: 'Para la mitad de cada golpe.', price: 400 },
  { id: 'nades', name: 'Dos granadas', description: 'De las que has elegido en el menú.', price: 250 },
  { id: 'spare', name: 'Segundo aliento', description: 'La próxima vez que caigas te levantas sin ayuda.', price: 1500 },
] as const;
export const MOD_PRICE = 500;
export const CRAZY_MOD_PRICE = 1200;
/** What each weapon bought adds to the price of the next ones, and each power to that of the next powers. */
export const DEARER = 500;
/** Ammunition for whoever carries three. */
const AMMO_THREE = 750;
/** Weapons one can carry. */
export const CARRY = 2;
export const carryOf = (p: Pick<Player, 'powers'>) => CARRY + (p.powers.includes('pocket') ? 1 : 0);
const VEST = 100;
/** Grenades that fit, next to those one starts with. */
const NADES = 2;

export const weaponPrice = (id: string) => (weaponById(id).crazy ? (weaponById(id).crazy!.price ?? CRAZY_PRICE) : BY_CLASS[weaponById(id).class]);
export const crazyForSale = (locked?: Locked) => CRAZY.filter((w) => !locked?.has(w.id));
/** Weapons for sale, cheapest first. */
export const weaponsForSale = (locked?: Locked) => WEAPONS.filter((w) => !locked?.has(w.id)).sort((a, b) => weaponPrice(a.id) - weaponPrice(b.id));
export const modsForSale = (weapon: string, locked?: Locked): ModDef[] => modsFor(weapon).filter((m) => !locked?.has(m.id));

/** Three weapons to choose the first one from, never a crazy one. `rnd`: 0…1. */
export function gifts(locked?: Locked, rnd: () => number = Math.random): string[] {
  const left = WEAPONS.filter((w) => w.slot === 'primary' && !locked?.has(w.id)).map((w) => w.id);
  return Array.from({ length: Math.min(3, left.length) }, () => left.splice(Math.floor(rnd() * left.length), 1)[0]!);
}

/** The weapon of an item, and the place it would take. */
const split = (item: string) => {
  const [id = '', at] = item.slice(2).split('@');
  return { id, at: at === undefined ? null : Number(at) };
};

/** What's left in the box of what somebody puts in. */
export const BOX = { item: 'c:', keeps: 0.5, least: 10 };
/** Points that go into the box (or, below zero, come out of it) with an item such as `c:+500`; null: it isn't one. */
export const intoBox = (item: string) => (/^c:[+-][1-9]\d{0,6}$/.test(item) ? Number(item.slice(2)) : null);

/** The price of ammunition, weapons and powers depends on who buys them; without anybody, what it costs at first. */
export function priceOf(item: string, p?: Player): number | null {
  const { id } = split(item);
  const put = intoBox(item);
  if (put !== null) return Math.max(0, put);
  if (item === 'x:crate') return CRATE_PRICE;
  if (item.startsWith('d:')) return giftById(id)?.price ?? null;
  if (item === 'ammo' && p && p.weapons.length > CARRY) return AMMO_THREE;
  if (item.startsWith('w:')) return isWeapon(id) ? weaponPrice(id) + (p?.bought ?? 0) * DEARER : null;
  if (item.startsWith('m:')) return modById(id) ? (modById(id)!.crazy ? CRAZY_MOD_PRICE : MOD_PRICE) : null;
  const power = powerById(item);
  if (power) return power.price + (p?.powers.length ?? 0) * DEARER;
  return [...EXTRAS, ...BUILDS].find((e) => e.id === item)?.price ?? null;
}

/** The same, doors included, since each map says what its own cost, and the box of reinforcements, which depends on what it brings. */
export const priceIn = (m: Match, item: string, p?: Player): number | null => (item === 'x:aid' ? (giftById(m.horde?.aid?.gift ?? '')?.price ?? null) : item.startsWith(GATE_ITEM) ? (m.gates?.list[Number(split(item).id)]?.price ?? null) : priceOf(item, p));

/** Why somebody can't have something right now, in words; null: they can. Points aren't looked at. */
export function noSale(m: Match, p: Player, item: string): string | null {
  const { id, at } = split(item);
  const owned = (w: string) => (p.weapons.some((x) => x?.id === w) ? 'Ya la llevas' : null);
  if (item === 'x:crate') {
    const crate = m.horde?.crate;
    if (!crate) return 'No disponible';
    return Math.hypot(crate.x - p.x, crate.z - p.z) < CRATE.reach + 0.3 && Math.abs(crate.y - p.y) < 1.5 ? owned(crate.weapon) : 'Está lejos';
  }
  const full = () => (m.hired.length > AID.squad - AID.each ? `Ya hay ${m.hired.length} ayudando` : null);
  if (p.ride) return 'Ahora no';
  const put = intoBox(item);
  if (put !== null) {
    if (!m.horde || m.mode.lab || p.bot || p.hired || p.foe) return 'No disponible';
    return put > 0 ? (put < BOX.least ? `Mínimo ${BOX.least}` : null) : m.horde.box < -put ? 'No hay tanto' : null;
  }
  if (item === 'x:aid') {
    const aid = m.horde?.aid;
    if (!aid) return 'No disponible';
    if (Math.hypot(aid.x - p.x, aid.z - p.z) > AID.reach + 0.3 || Math.abs(aid.y - p.y) > 1.5) return 'Está lejos';
    return aid.gift === 'squad' ? full() : null;
  }
  if (item.startsWith('d:')) {
    if (!m.depot || !giftById(id) || m.locked.has(id)) return 'No disponible';
    if (!byDepot(m, p, 0.3)) return 'Está lejos';
    return m.horde!.sold ? 'Vuelve en el próximo descanso' : id === 'squad' ? full() : null;
  }
  if (item.startsWith(GATE_ITEM)) {
    const gate = m.gates?.list[Number(id)];
    if (!m.horde || !gate) return 'No disponible';
    return m.gates!.isOpen(gate.index) ? 'Ya está abierta' : m.gates!.near(p, GATE.reach + 0.3)?.index === gate.index ? null : 'Está lejos';
  }
  if (/^[asbz]:/.test(item)) {
    if (!m.mode.lab || m.locked.has(id)) return 'No disponible';
    if (item.startsWith('a:')) return !giftById(id) ? 'No disponible' : id === 'squad' ? full() : null;
    if (item.startsWith('b:')) return BOOSTS.some((b) => b.id === id) ? null : 'No disponible';
    if (item.startsWith('s:')) {
      const s = streakById(id);
      return !s ? 'No disponible' : s.teams && !m.mode.teams ? 'Solo por equipos' : p.bank.length >= 3 ? 'Usa antes las que tienes' : null;
    }
    if (id === 'none') return m.horde?.foes ? null : 'No hay ninguno';
    if (!FOES.some((f) => f.id === id && f.id !== 'egg')) return 'No disponible';
    return (m.horde?.foes ?? 0) >= LAB_FOES ? 'Hay demasiados' : null;
  }
  if (item.startsWith('w:')) {
    if (!isWeapon(id) || weaponById(id).vehicle || m.locked.has(id) || (at !== null && !p.weapons[at])) return 'No disponible';
    return owned(id);
  }
  const { state } = m.weapon(p);
  if (item.startsWith('m:')) {
    if (!modsForSale(state.id, m.locked).some((x) => x.id === id)) return 'No encaja';
    if (state.mods?.includes(id)) return 'Puesto';
    const { slot } = modById(id)!;
    return (state.mods ?? []).filter((x) => modById(x)!.slot !== slot).length >= MAX_MODS ? 'No caben más' : null;
  }
  switch (item) {
    case 'ammo':
      return p.weapons.every((w) => w.reserve >= m.reserveOf(p, w)) ? 'Llena' : null;
    case 'armor':
      return p.armor >= VEST ? 'Al máximo' : null;
    case 'nades':
      if (!m.rules.nades || THROWABLES.every((t) => m.locked.has(t.id))) return 'No disponible';
      return p.grenades >= NADES * m.rules.nades ? 'No caben más' : null;
    case 'spare':
      return p.spare ? 'Ya lo tienes' : null;
    case 'wall':
      if (!m.rules.walls) return 'No disponible';
      return m.walls.filter((w) => !w.kind || w.kind === 'wall').length >= m.rules.walls ? 'Hay demasiadas' : m.wallSpot(p) ? null : 'Aquí no cabe';
    default: {
      if (powerById(item)) return p.powers.includes(item) ? 'Ya lo tienes' : m.locked.has(item) ? 'No disponible' : null;
      const b = BUILDS.find((x) => x.id === item);
      if (!b || !m.rules.turrets) return 'No disponible';
      return m.walls.filter((w) => w.kind && w.kind !== 'wall').length >= m.rules.turrets ? 'Hay demasiadas' : m.wallSpot(p, b.id) ? null : 'Aquí no cabe';
    }
  }
}

/** Hands over what has been paid for. */
export function deliver(m: Match, p: Player, item: string) {
  const { id: named, at } = split(item);
  const id = item === 'x:crate' ? m.horde!.crate!.weapon : named;
  const put = intoBox(item);
  if (put !== null) {
    if (put > 0) m.horde!.box += Math.floor(put * BOX.keeps);
    else {
      m.horde!.box += put;
      p.points -= put;
    }
    m.events.push({ type: 'box', player: p.id, points: put, left: m.horde!.box });
    return;
  }
  if (item.startsWith(GATE_ITEM)) {
    const gate = m.gates!.list[Number(id)]!;
    m.openGates(m.gates!.bits | (1 << gate.index));
    m.events.push({ type: 'gate', player: p.id, gate: gate.index, name: gate.name, at: chestAt(p) });
    return;
  }
  if (item.startsWith('d:')) {
    m.horde!.sold = true;
    return id === 'squad' ? hire(m, p) : mount(m, p, id as RideKind, m.depot!);
  }
  if (item === 'x:aid' || item.startsWith('a:')) {
    const box = m.horde!.aid;
    const gift = item === 'x:aid' ? box!.gift : (id as Gift);
    if (item === 'x:aid') m.horde!.aid = null;
    return gift === 'squad' ? hire(m, p) : mount(m, p, gift, item === 'x:aid' ? box! : p);
  }
  if (item.startsWith('s:')) return void p.bank.push(id);
  if (item.startsWith('b:')) return void (m.horde!.boosts[id as BoostKind] = BOOSTS.find((b) => b.id === id)!.time);
  if (item.startsWith('z:')) return void (id === 'none' ? m.brain!.dismiss() : m.brain!.summon(p, id as FoeKind));
  const { state } = m.weapon(p);
  if (item.startsWith('w:') || item === 'x:crate') {
    const w = m.fresh(p, id);
    if (at === null && p.weapons.length < carryOf(p)) p.weapons.push(w);
    else p.weapons[at ?? p.current] = w;
    p.current = p.weapons.indexOf(w);
    // (What the chest gives has a price of its own, and doesn't count.)
    if (item !== 'x:crate' && !m.mode.lab) p.bought++;
  } else if (item.startsWith('m:')) {
    const { slot } = modById(id)!;
    const before = weaponWith(state.id, state.mods);
    state.mods = cleanMods(state.id, [...(state.mods ?? []).filter((x) => modById(x)!.slot !== slot), id], m.locked);
    const after = weaponWith(state.id, state.mods);
    // What it had left goes on being the same part of the whole.
    state.reserve = Math.round((state.reserve / Math.max(1, before.reserve)) * after.reserve);
    state.mag = after.mag;
  } else if (item === 'ammo') for (const w of p.weapons) w.reserve = Math.max(w.reserve, m.reserveOf(p, w));
  else if (item === 'armor') p.armor = VEST;
  else if (item === 'nades') p.grenades = Math.min(NADES * m.rules.nades, p.grenades + 2);
  else if (item === 'spare') p.spare = true;
  else if (powerById(item)) {
    p.powers = [...p.powers, item];
    if (item === 'tough') p.health += POWER.health;
  } else {
    const b = BUILDS.find((x) => x.id === item);
    if (b) m.raiseWall(p, b.id);
  }
  if (item.includes(':')) Object.assign(p, { reloading: 0, burst: 0, bloom: 0, ads: 0, cooldown: 0, swapping: 0.45 });
}
