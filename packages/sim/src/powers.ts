import { lootBy, type Loot } from './arena';
import { eyeAt, forwardOf, type Match, type Player } from './match';
import { mendable, type Mendable } from './mend';
import type { GateDef } from './gates';
import type { Lift } from './lifts';
import { AID, type Aid } from './rides';
import { refundOf } from './turrets';
import type { Wall } from './walls';
import type { Vec3 } from './world';

/** What the shop sells to change oneself. Kept until the match ends, whatever happens. */
export interface PowerDef {
  id: string;
  name: string;
  description: string;
  price: number;
}
/** The order matters: the network sends them as bits. */
export const POWERS: PowerDef[] = [
  { id: 'tough', name: 'Corazón de toro', description: 'Tienes 60 puntos más de vida.', price: 2500 },
  { id: 'hide', name: 'Piel dura', description: 'Todo te hace un cuarto menos de daño.', price: 2500 },
  { id: 'legs', name: 'Piernas ligeras', description: 'Te mueves un 15 % más rápido.', price: 2000 },
  { id: 'deft', name: 'Manos rápidas', description: 'Recargas en poco más de la mitad de tiempo.', price: 2200 },
  { id: 'pocket', name: 'Tercera arma', description: 'Un hueco más: llevas tres armas.', price: 3500 },
  { id: 'fists', name: 'Puño de hierro', description: 'El cuchillo hace cuatro veces más daño, llega más lejos y los lanza por los aires.', price: 2000 },
  { id: 'thorns', name: 'Piel de erizo', description: 'Quien te pega se lleva una descarga y sale despedido.', price: 2200 },
  { id: 'trail', name: 'Pies de fuego', description: 'Al correr dejas un rastro de llamas.', price: 2400 },
  { id: 'stomp', name: 'Pisotón', description: 'Al caer de un salto aplastas a los de alrededor. Y las caídas no te duelen.', price: 1800 },
  { id: 'laugh', name: 'Última risa', description: 'Si caes, explotas y te los llevas por delante.', price: 1800 },
];
export const powerById = (id: string) => POWERS.find((p) => p.id === id);
export const powersToBits = (ids: readonly string[]) => POWERS.reduce((n, p, i) => (ids.includes(p.id) ? n | (1 << i) : n), 0);
export const bitsToPowers = (bits: number) => POWERS.filter((_, i) => bits & (1 << i)).map((p) => p.id);

export const POWER = { health: 60, soak: 0.75, speed: 1.15, knife: 4, reach: 2.7, thorns: 45, stomp: { damage: 40, radius: 2.4 }, laugh: { damage: 220, radius: 4.5 } };
export const fullHealth = (p: Pick<Player, 'powers' | 'base'>) => p.base + (p.powers.includes('tough') ? POWER.health : 0);

/** What the undead leave behind now and then: for everybody, and for a while. */
export type BoostKind = 'kill' | 'sight' | 'endless' | 'gold' | 'party';
export interface BoostDef {
  id: BoostKind;
  name: string;
  description: string;
  time: number;
}
export const BOOSTS: BoostDef[] = [
  { id: 'kill', name: 'Baja instantánea', description: 'Cualquier golpe acaba con ellos. Los jefes reciben el triple.', time: 15 },
  { id: 'sight', name: 'Ojos de búho', description: 'Los ves a través de las paredes.', time: 25 },
  { id: 'endless', name: 'Munición infinita', description: 'Ni las balas ni las granadas se gastan.', time: 18 },
  { id: 'gold', name: 'Puntos dobles', description: 'Todo da el doble de puntos.', time: 25 },
  { id: 'party', name: 'Hora de la fiesta', description: 'Todos los no muertos se ponen a bailar.', time: 7 },
];
export const boostById = (id: BoostKind) => BOOSTS.find((b) => b.id === id)!;
export type Boosts = Record<BoostKind, number>;
export const noBoosts = (): Boosts => ({ kill: 0, sight: 0, endless: 0, gold: 0, party: 0 });
/** How often one falls, the least time between two, how long it waits for somebody and from how close it's taken. */
export const DROP = { chance: 0.03, every: 30, wait: 25, reach: 1.1 };
export interface Drop extends Vec3 {
  id: number;
  kind: BoostKind;
  left: number;
}

/** A crate with one crazy weapon inside, for much less than in the shop. */
export interface Crate extends Vec3 {
  weapon: string;
}
export const CRATE = { chance: 0.4, from: 2, reach: 1.9 };

/** What the "use" button would do for somebody right now. */
export type Use =
  | { kind: 'lift'; lift: Lift; inside: boolean; floor: number }
  | { kind: 'crate'; crate: Crate }
  | { kind: 'aid'; aid: Aid }
  /** A door to pay for. */
  | { kind: 'gate'; gate: GateDef }
  /** The box that never leaves: one chooses in the shop. */
  | { kind: 'depot'; at: Vec3 }
  /** In the hunger games: a chest, or a weapon that takes the place of the one in the hands. */
  | { kind: 'loot'; loot: Loot }
  /** `whose`: the mate who built it, and has to be asked. */
  | { kind: 'built'; wall: Wall; refund: number; whose: Player | null }
  | { kind: 'mend'; what: Mendable };

/** Whether somebody is next to the box that never leaves, in the same room. */
export function byDepot(m: Match, p: Vec3, more = 0): boolean {
  const { depot } = m;
  return !!depot && Math.abs(depot.y - p.y) < 1.4 && Math.hypot(depot.x - p.x, depot.z - p.z) < AID.reach + more && !m.shut(depot);
}

export function useOf(m: Match, p: Player): Use | null {
  if (p.ride) return null;
  const lift = m.liftBy(p);
  if (lift?.inside) return { kind: 'lift', ...lift };
  const loot = lootBy(m, p);
  if (loot) return { kind: 'loot', loot };
  const crate = m.horde?.crate;
  if (crate && p.down <= 0 && Math.abs(crate.y - p.y) < 1.4 && Math.hypot(crate.x - p.x, crate.z - p.z) < CRATE.reach) return { kind: 'crate', crate };
  const aid = m.horde?.aid;
  if (aid && p.down <= 0 && Math.abs(aid.y - p.y) < 1.4 && Math.hypot(aid.x - p.x, aid.z - p.z) < AID.reach) return { kind: 'aid', aid };
  if (lift) return { kind: 'lift', ...lift };
  if (p.down > 0) return null;
  const gate = m.horde && m.gates?.near(p);
  if (gate) return { kind: 'gate', gate };
  if (byDepot(m, p)) return { kind: 'depot', at: m.depot! };
  let wall: Wall | null = null;
  for (const w of m.walls) {
    // One has to look at it, from close up.
    const facing = -Math.sin(p.yaw) * (w.x - p.x) - Math.cos(p.yaw) * (w.z - p.z);
    if (facing > 0.2 && w.gap(p) < (wall?.gap(p) ?? 1.3)) wall = w;
  }
  if (wall) {
    const owner = m.player(wall.owner);
    return { kind: 'built', wall, refund: refundOf(wall), whose: owner && owner !== p ? owner : null };
  }
  const what = mendable(m, p, eyeAt(p), forwardOf(p.yaw, p.pitch));
  return what && { kind: 'mend', what };
}
