import type { WeaponDef } from './weapons';

/**
 * The crazy weapons: bought against the undead, and handed out one by one in their own gun game. Each one does something no
 * other does; `CrazyDef` is what that something needs to know. What they do is in havoc.ts.
 */
export type CrazyKind = 'fire' | 'ice' | 'arc' | 'lift' | 'wind' | 'hole' | 'hen' | 'disco' | 'shrink' | 'slots' | 'pierce' | 'swarm' | 'portal' | 'piano' | 'hook' | 'disc' | 'swap';

export interface CrazyDef {
  kind: CrazyKind;
  /** Metres it gets to, and half the angle of its cone, radians. Those that throw something have neither. */
  reach: number;
  cone: number;
  /** Seconds its effect lasts, and how strong it is: speed of the push, hops of the ray, hens per shot… */
  time: number;
  power: number;
  /** Has a price of its own, and never comes in a crate. */
  price?: number;
  /** What's left of its damage against people. */
  people?: number;
  /** Other names its kills go by: whoever burns, falls or is stepped on because of it. */
  counts?: string[];
}

const D = Math.PI / 180;
const base = { headshot: 1, pellets: 1, bloom: 0, slot: 'primary' as const, farDamage: 0, range: [0, 0] as [number, number] };

export const CRAZY: WeaponDef[] = [
  {
    ...base, id: 'dragon', name: 'Dragón', class: 'shotgun', description: 'Lanzallamas: todo lo que alcanza sigue ardiendo, y el suelo también.',
    auto: true, rate: 12, damage: 13, mag: 90, reserve: 270, reload: 2.6,
    spread: 10 * D, adsSpread: 8 * D, recoil: [0.08 * D, 0.1 * D], zoom: 1.1, adsTime: 0.25, mobility: 0.94, crazy: { kind: 'fire', reach: 9, cone: 11 * D, time: 4, power: 1, people: 0.65, counts: ['burn'] }, ladder: 1,
  },
  {
    ...base, id: 'ventisca', name: 'Ventisca', class: 'shotgun', description: 'Congela en un segundo. A quien está congelado, todo lo demás le hace más del doble de daño.',
    auto: true, rate: 12, damage: 8, mag: 90, reserve: 270, reload: 2.6,
    spread: 11 * D, adsSpread: 9 * D, recoil: [0.06 * D, 0.08 * D], zoom: 1.1, adsTime: 0.25, mobility: 0.94, crazy: { kind: 'ice', reach: 9, cone: 12 * D, time: 3.5, power: 0.09, people: 0.8 }, ladder: 8,
  },
  {
    ...base, id: 'calambrazo', name: 'Calambrazo', class: 'rifle', description: 'Un rayo que salta de uno a otro, hasta cinco.',
    auto: true, rate: 2.4, damage: 95, mag: 12, reserve: 72, reload: 2.2,
    spread: 3 * D, adsSpread: 1.5 * D, recoil: [1.4 * D, 0.6 * D], zoom: 1.3, adsTime: 0.22, mobility: 0.97, crazy: { kind: 'arc', reach: 26, cone: 4 * D, time: 0, power: 4, people: 0.45 }, ladder: 3,
  },
  {
    ...base, id: 'ingravida', name: 'Ingrávida', class: 'rifle', description: 'Les quita el peso: suben, se quedan flotando y luego caen de golpe.',
    auto: false, rate: 1.7, damage: 22, mag: 8, reserve: 48, reload: 2.1,
    spread: 6 * D, adsSpread: 5 * D, recoil: [1 * D, 0.4 * D], zoom: 1.25, adsTime: 0.22, mobility: 0.98, crazy: { kind: 'lift', reach: 20, cone: 8 * D, time: 2.2, power: 3, counts: ['fall', 'crash'] }, ladder: 10,
  },
  {
    ...base, id: 'vendaval', name: 'Vendaval', class: 'shotgun', description: 'Un golpe de viento que lo barre todo. Contra una pared duele el doble.',
    auto: false, rate: 1.3, damage: 30, mag: 6, reserve: 42, reload: 2,
    spread: 20 * D, adsSpread: 16 * D, recoil: [3.6 * D, 0.8 * D], zoom: 1.1, adsTime: 0.2, mobility: 1, crazy: { kind: 'wind', reach: 10, cone: 27 * D, time: 1.1, power: 15, people: 1.2, counts: ['fall', 'crash'] }, ladder: 11,
  },
  {
    ...base, id: 'sumidero', name: 'Sumidero', class: 'launcher', description: 'Abre un agujero negro que se los traga y luego revienta. A ti no te toca.',
    auto: false, rate: 1, damage: 0, mag: 1, reserve: 9, reload: 2.3,
    spread: 1 * D, adsSpread: 0.3 * D, recoil: [3 * D, 0.6 * D], zoom: 1.25, adsTime: 0.28, mobility: 0.9, crazy: { kind: 'hole', reach: 0, cone: 0, time: 3, power: 1, counts: ['fall', 'crash'] }, ladder: 5,
    projectile: { speed: 17, gravity: 4, radius: 6, damage: 170, life: 2.5, land: 'hole', safe: true },
  },
  {
    ...base, id: 'gallinero', name: 'Gallinero', class: 'launcher', description: 'Dispara gallinas. Corren detrás del enemigo y explotan. Nadie sabe por qué.',
    auto: false, rate: 1.7, damage: 0, mag: 6, reserve: 30, reload: 2.4,
    spread: 2 * D, adsSpread: 1 * D, recoil: [2 * D, 0.8 * D], zoom: 1.15, adsTime: 0.24, mobility: 0.95, crazy: { kind: 'hen', reach: 0, cone: 0, time: 8, power: 1 }, ladder: 2,
    projectile: { speed: 15, gravity: 11, radius: 3.2, damage: 115, life: 4, land: 'hen', safe: true },
  },
  {
    ...base, id: 'discoteca', name: 'Discoteca', class: 'launcher', description: 'Lanza una bola de espejos. Nadie se resiste a bailar… hasta que explota.',
    auto: false, rate: 1, damage: 0, mag: 1, reserve: 8, reload: 2.2,
    spread: 1 * D, adsSpread: 0.4 * D, recoil: [2 * D, 0.5 * D], zoom: 1.2, adsTime: 0.26, mobility: 0.95, crazy: { kind: 'disco', reach: 0, cone: 0, time: 6, power: 1 }, ladder: 9,
    projectile: { speed: 15, gravity: 11, radius: 6.5, damage: 110, life: 4, land: 'disco', safe: true },
  },
  {
    ...base, slot: 'secondary', id: 'pulgarcito', name: 'Pulgarcito', class: 'pistol', description: 'Los encoge. De ese tamaño apenas pegan, cualquier cosa los mata… y se pisan.',
    auto: false, rate: 2.6, damage: 10, mag: 8, reserve: 56, reload: 1.6,
    spread: 1.5 * D, adsSpread: 0.6 * D, recoil: [1.4 * D, 0.5 * D], zoom: 1.3, adsTime: 0.16, mobility: 1.04, crazy: { kind: 'shrink', reach: 24, cone: 4 * D, time: 8, power: 0.42, counts: ['squash'] }, ladder: 15,
  },
  {
    ...base, id: 'tragaperras', name: 'Tragaperras', class: 'shotgun', description: 'Cada disparo es una tirada: doble, triple con baile… o el premio gordo.',
    auto: false, rate: 1.5, damage: 95, mag: 5, reserve: 40, reload: 2.3,
    spread: 7 * D, adsSpread: 5 * D, recoil: [3.4 * D, 0.9 * D], zoom: 1.12, adsTime: 0.2, mobility: 0.98, crazy: { kind: 'slots', reach: 13, cone: 11 * D, time: 3, power: 1, people: 0.6 }, ladder: 4,
  },
  {
    ...base, headshot: 2, id: 'aguja', name: 'Ensartador', class: 'sniper', description: 'Una aguja al rojo que atraviesa paredes y a todos los que pille en fila. Cada uno le da más fuerza.',
    auto: false, rate: 0.85, damage: 210, mag: 4, reserve: 32, reload: 2.7,
    spread: 5 * D, adsSpread: 0.02 * D, recoil: [4 * D, 0.6 * D], zoom: 3, adsTime: 0.3, scope: true, mobility: 0.92, crazy: { kind: 'pierce', reach: 90, cone: 0, time: 0, power: 0.35, people: 0.6 }, ladder: 14,
  },
  {
    ...base, id: 'traca', name: 'Traca', class: 'launcher', description: 'Un cohete que al reventar suelta siete petardos, y cada uno busca a quién.',
    auto: false, rate: 1, damage: 0, mag: 2, reserve: 14, reload: 2.5,
    spread: 1 * D, adsSpread: 0.3 * D, recoil: [3.2 * D, 0.7 * D], zoom: 1.3, adsTime: 0.27, mobility: 0.91, crazy: { kind: 'swarm', reach: 0, cone: 0, time: 0, power: 7, price: 25_000, counts: ['petardo'] }, ladder: 0,
    projectile: { speed: 26, gravity: 2, radius: 3.2, damage: 110, life: 3, land: 'swarm', safe: true },
  },
  {
    ...base, slot: 'secondary', id: 'portales', name: 'Abrepuertas', class: 'pistol', description: 'Abre un portal en la pared durante 10 segundos. Las personas pasan por él, en los dos sentidos; los no muertos, no.',
    auto: false, rate: 1.2, damage: 20, mag: 2, reserve: 6, reload: 2.4,
    spread: 1 * D, adsSpread: 0.2 * D, recoil: [1.6 * D, 0.4 * D], zoom: 1.3, adsTime: 0.18, mobility: 1.02, crazy: { kind: 'portal', reach: 26, cone: 0, time: 10, power: 2, price: 2500 },
  },
  {
    ...base, id: 'pianista', name: 'Pianista', class: 'launcher', description: 'Hace caer un piano de cola justo donde apuntas. Si le das a alguien, el piano lo sigue.',
    auto: false, rate: 1.1, damage: 0, mag: 3, reserve: 24, reload: 2.4,
    spread: 1 * D, adsSpread: 0.3 * D, recoil: [1.6 * D, 0.5 * D], zoom: 1.4, adsTime: 0.24, mobility: 0.95, crazy: { kind: 'piano', reach: 45, cone: 3 * D, time: 0.8, power: 3.4, people: 0.6 }, ladder: 7,
    projectile: { speed: 400, gravity: 0, radius: 2.6, damage: 240, life: 1, safe: true },
  },
  {
    ...base, id: 'cana', name: 'Caña', class: 'rifle', description: 'Pesca a quien pique y te lo trae volando. Llega mareado.',
    auto: false, rate: 1.3, damage: 65, mag: 6, reserve: 48, reload: 2,
    spread: 2 * D, adsSpread: 0.5 * D, recoil: [1.8 * D, 0.6 * D], zoom: 1.3, adsTime: 0.2, mobility: 1, crazy: { kind: 'hook', reach: 24, cone: 3 * D, time: 1.2, power: 24, people: 0.7, counts: ['fall', 'crash'] }, ladder: 12,
  },
  {
    ...base, id: 'bumeran', name: 'Bumerán', class: 'launcher', description: 'Atraviesa a todo el que pille a la ida, y otra vez a la vuelta. Siempre vuelve.',
    auto: false, rate: 1.4, damage: 0, mag: 3, reserve: 30, reload: 1.8,
    spread: 1 * D, adsSpread: 0.3 * D, recoil: [1.4 * D, 0.6 * D], zoom: 1.25, adsTime: 0.2, mobility: 1.02, crazy: { kind: 'disc', reach: 0, cone: 0, time: 0, power: 1, people: 0.6 }, ladder: 6,
    projectile: { speed: 24, gravity: 0, radius: 0.55, damage: 95, life: 4, back: 0.6, safe: true },
  },
  {
    ...base, id: 'cambiazo', name: 'Cambiazo', class: 'rifle', description: 'Te cambia el sitio con quien apuntes, y le deja una explosión de regalo.',
    auto: false, rate: 1, damage: 40, mag: 3, reserve: 30, reload: 2.1,
    spread: 2 * D, adsSpread: 0.4 * D, recoil: [1.6 * D, 0.5 * D], zoom: 1.4, adsTime: 0.22, mobility: 0.98, crazy: { kind: 'swap', reach: 40, cone: 3 * D, time: 0, power: 125, people: 0.55 }, ladder: 13,
  },
];
export const CRAZY_PRICE = 5000;
/** What the crate that shows up on some rounds asks for the one it has. */
export const CRATE_PRICE = 1500;
/** Their own gun game: the easy ones first, and whoever wants to win has to step on somebody. */
export const CRAZY_LADDER: readonly string[] = CRAZY.filter((w) => w.ladder !== undefined)
  .sort((a, b) => a.ladder! - b.ladder!)
  .map((w) => w.id);
