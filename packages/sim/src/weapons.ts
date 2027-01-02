import { CRAZY, type CrazyDef } from './crazy';

/** Weapon data. Fictional models; everything the simulation needs to know, no graphics. */
export type WeaponClass = 'pistol' | 'smg' | 'shotgun' | 'rifle' | 'lmg' | 'sniper' | 'launcher';

export interface ProjectileSpec {
  speed: number;
  /** Downward acceleration, m/s². */
  gravity: number;
  /** Blast radius and damage at its centre. */
  radius: number;
  damage: number;
  /** Seconds until it goes off by itself. */
  life: number;
  /** Turns towards its target, rad/s. */
  homing?: number;
  /** Bounces off surfaces instead of exploding (hand grenades). */
  bounce?: number;
  /** Stays where it lands, on people too, and goes off this many seconds later. */
  sticks?: number;
  /** Blinds instead of hurting. */
  flash?: boolean;
  /** Leaves a cloud of smoke. */
  smoke?: boolean;
  /** Made for one of the vehicles of the hunt of the humans: nothing else notices. */
  against?: 'heli' | 'jeep';
  /** Where it lands, something begins instead (see havoc.ts). */
  land?: 'hole' | 'hen' | 'disco' | 'swarm';
  /** Goes through people, and this many seconds later turns round and comes back to whoever threw it. */
  back?: number;
  /** Doesn't hurt whoever fired it. */
  safe?: boolean;
}

export interface WeaponDef {
  id: string;
  name: string;
  class: WeaponClass;
  slot: 'primary' | 'secondary';
  description: string;
  auto: boolean;
  /** Shots per second. */
  rate: number;
  /** Damage per pellet, at close range and past `range[1]`. */
  damage: number;
  farDamage: number;
  /** Distance where damage starts and ends dropping, metres. */
  range: [number, number];
  headshot: number;
  pellets: number;
  mag: number;
  reserve: number;
  /** Seconds. Shotguns that load shell by shell repeat it. */
  reload: number;
  shellByShell?: boolean;
  /** Half angle of the shot cone in radians: from the hip, aiming, and added by each shot. */
  spread: number;
  adsSpread: number;
  bloom: number;
  /** View kick per shot, radians: up and random sideways. */
  recoil: [number, number];
  /** Magnification when aiming, and seconds to aim. */
  zoom: number;
  adsTime: number;
  scope?: boolean;
  /** Not for hands: it's part of something one drives (see rides.ts). */
  vehicle?: boolean;
  /** Speed multiplier while carried. */
  mobility: number;
  projectile?: ProjectileSpec;
  /** One click fires several shots at `rate`, and then there's a pause. */
  burst?: { shots: number; pause: number };
  /** Bots don't hear it. */
  silenced?: boolean;
  /** Shows a beam everybody can see. */
  laser?: boolean;
  /** Attachments it takes, when they aren't those of its class. */
  mods?: string[];
  /** Less spread and recoil while crouching: what's left of them. */
  steady?: number;
  /** One of the crazy ones, and what it does. */
  crazy?: CrazyDef;
  /** Position in the ladder of its gun game (absent: not in it). */
  ladder?: number;
}

const D = Math.PI / 180;

export const WEAPONS: WeaponDef[] = [
  {
    id: 'pistol', name: 'Lince 9', class: 'pistol', slot: 'secondary', description: 'Pistola semiautomática, precisa y rápida de sacar.',
    auto: false, rate: 6.5, damage: 26, farDamage: 16, range: [12, 30], headshot: 2, pellets: 1, mag: 15, reserve: 60, reload: 1.4,
    spread: 1.3 * D, adsSpread: 0.35 * D, bloom: 0.5 * D, recoil: [0.9 * D, 0.35 * D], zoom: 1.2, adsTime: 0.14, mobility: 1.05, ladder: 8,
  },
  {
    id: 'revolver', name: 'Trueno .44', class: 'pistol', slot: 'secondary', description: 'Revólver de seis tiros. Lento, pero contundente.',
    auto: false, rate: 2.4, damage: 58, farDamage: 38, range: [15, 35], headshot: 2, pellets: 1, mag: 6, reserve: 30, reload: 2.3,
    spread: 1.6 * D, adsSpread: 0.25 * D, bloom: 1.6 * D, recoil: [3.4 * D, 0.8 * D], zoom: 1.25, adsTime: 0.18, mobility: 1.03, ladder: 7, mods: ['reddot', 'long', 'brake', 'quick', 'laser'],
  },
  {
    id: 'smg', name: 'Avispa', class: 'smg', slot: 'primary', description: 'Subfusil muy rápido, ideal para pasillos y habitaciones.',
    auto: true, rate: 14, damage: 19, farDamage: 11, range: [9, 22], headshot: 1.5, pellets: 1, mag: 32, reserve: 128, reload: 1.8,
    spread: 2 * D, adsSpread: 0.8 * D, bloom: 0.28 * D, recoil: [0.5 * D, 0.32 * D], zoom: 1.25, adsTime: 0.17, mobility: 1.02, ladder: 1,
  },
  {
    id: 'shotgun', name: 'Portazo', class: 'shotgun', slot: 'primary', description: 'Escopeta de corredera. Definitiva a bocajarro.',
    auto: false, rate: 1.25, damage: 13, farDamage: 3, range: [5, 15], headshot: 1.3, pellets: 9, mag: 6, reserve: 30, reload: 0.52, shellByShell: true,
    spread: 3.6 * D, adsSpread: 2.6 * D, bloom: 0, recoil: [3.6 * D, 0.8 * D], zoom: 1.15, adsTime: 0.2, mobility: 0.98, ladder: 2,
  },
  {
    id: 'rifle', name: 'Cierzo', class: 'rifle', slot: 'primary', description: 'Fusil de asalto equilibrado para cualquier distancia.',
    auto: true, rate: 10.5, damage: 27, farDamage: 19, range: [22, 50], headshot: 1.8, pellets: 1, mag: 30, reserve: 120, reload: 2.1,
    spread: 1.9 * D, adsSpread: 0.3 * D, bloom: 0.26 * D, recoil: [0.62 * D, 0.28 * D], zoom: 1.45, adsTime: 0.21, mobility: 0.96, ladder: 0,
  },
  {
    id: 'lmg', name: 'Yunque', class: 'lmg', slot: 'primary', description: 'Ametralladora con cinta de 80. Pesada, pero no para.',
    auto: true, rate: 11.5, damage: 25, farDamage: 18, range: [25, 55], headshot: 1.6, pellets: 1, mag: 80, reserve: 160, reload: 4,
    spread: 3 * D, adsSpread: 0.6 * D, bloom: 0.12 * D, recoil: [0.55 * D, 0.42 * D], zoom: 1.35, adsTime: 0.33, mobility: 0.84, ladder: 3,
  },
  {
    id: 'sniper', name: 'Silencio .50', class: 'sniper', slot: 'primary', description: 'Rifle de cerrojo con mira telescópica. Un disparo, una baja.',
    auto: false, rate: 0.8, damage: 95, farDamage: 95, range: [100, 200], headshot: 2.5, pellets: 1, mag: 5, reserve: 25, reload: 2.8,
    spread: 5 * D, adsSpread: 0.02 * D, bloom: 0, recoil: [4.2 * D, 0.7 * D], zoom: 4, adsTime: 0.3, scope: true, mobility: 0.9, ladder: 4,
  },
  {
    id: 'grenade-launcher', name: 'Pepona', class: 'launcher', slot: 'primary', description: 'Lanzagranadas de tambor. Los proyectiles caen en parábola.',
    auto: false, rate: 1.7, damage: 0, farDamage: 0, range: [0, 0], headshot: 1, pellets: 1, mag: 6, reserve: 12, reload: 0.7, shellByShell: true,
    spread: 1 * D, adsSpread: 0.5 * D, bloom: 0, recoil: [2.6 * D, 0.5 * D], zoom: 1.2, adsTime: 0.25, mobility: 0.92, ladder: 5,
    projectile: { speed: 24, gravity: 11, radius: 3.6, damage: 105, life: 5 },
  },
  {
    id: 'rocket-launcher', name: 'Mazazo', class: 'launcher', slot: 'primary', description: 'Lanzacohetes. Vuela recto y arrasa una habitación.',
    auto: false, rate: 0.9, damage: 0, farDamage: 0, range: [0, 0], headshot: 1, pellets: 1, mag: 1, reserve: 5, reload: 2.4,
    spread: 0.8 * D, adsSpread: 0.2 * D, bloom: 0, recoil: [3.5 * D, 0.8 * D], zoom: 1.4, adsTime: 0.3, mobility: 0.84, ladder: 6,
    projectile: { speed: 30, gravity: 0, radius: 4.6, damage: 145, life: 6 },
  },
  {
    id: 'missile-launcher', name: 'Azor', class: 'launcher', slot: 'primary', description: 'Lanzamisiles guiado: apunta a un rival visible y el misil lo persigue.',
    auto: false, rate: 0.7, damage: 0, farDamage: 0, range: [0, 0], headshot: 1, pellets: 1, mag: 1, reserve: 4, reload: 3,
    spread: 0.8 * D, adsSpread: 0.2 * D, bloom: 0, recoil: [3 * D, 0.6 * D], zoom: 1.7, adsTime: 0.38, mobility: 0.8,
    projectile: { speed: 17, gravity: 0, radius: 4, damage: 130, life: 7, homing: 2.6 },
  },
  {
    id: 'tabano', name: 'Tábano', class: 'smg', slot: 'primary', description: 'El subfusil más rápido, y el que más se levanta.',
    auto: true, rate: 17, damage: 17, farDamage: 8, range: [7, 17], headshot: 1.5, pellets: 1, mag: 30, reserve: 120, reload: 1.7,
    spread: 2.4 * D, adsSpread: 1.1 * D, bloom: 0.34 * D, recoil: [0.72 * D, 0.5 * D], zoom: 1.2, adsTime: 0.15, mobility: 1.04,
  },
  {
    id: 'mochuelo', name: 'Mochuelo', class: 'smg', slot: 'primary', description: 'Con silenciador de serie: los bots no lo oyen.',
    auto: true, rate: 11, damage: 22, farDamage: 14, range: [11, 26], headshot: 1.6, pellets: 1, mag: 28, reserve: 112, reload: 1.9,
    spread: 1.8 * D, adsSpread: 0.6 * D, bloom: 0.26 * D, recoil: [0.42 * D, 0.24 * D], zoom: 1.3, adsTime: 0.18, mobility: 1.01, silenced: true, mods: ['reddot', 'holo', 'extended', 'quick', 'grip', 'laser', 'padded', 'skeleton'],
  },
  {
    id: 'erizo', name: 'Erizo', class: 'smg', slot: 'primary', description: 'Cargador de 50 balas. Más lento, pero aguanta.',
    auto: true, rate: 10, damage: 23, farDamage: 13, range: [10, 25], headshot: 1.5, pellets: 1, mag: 50, reserve: 150, reload: 2.6,
    spread: 2.1 * D, adsSpread: 0.7 * D, bloom: 0.2 * D, recoil: [0.46 * D, 0.3 * D], zoom: 1.25, adsTime: 0.2, mobility: 0.98,
  },
  {
    id: 'bora', name: 'Bora', class: 'rifle', slot: 'primary', description: 'Ráfagas de tres: la que acierta en la cabeza, gana.',
    auto: false, rate: 15, damage: 32, farDamage: 24, range: [26, 58], headshot: 1.8, pellets: 1, mag: 30, reserve: 120, reload: 2.1,
    spread: 1.7 * D, adsSpread: 0.22 * D, bloom: 0.2 * D, recoil: [0.5 * D, 0.2 * D], zoom: 1.5, adsTime: 0.22, mobility: 0.96, burst: { shots: 3, pause: 0.34 },
  },
  {
    id: 'galerna', name: 'Galerna', class: 'rifle', slot: 'primary', description: 'Lento y muy dañino: tres balas bastan.',
    auto: true, rate: 6, damage: 42, farDamage: 32, range: [26, 56], headshot: 1.7, pellets: 1, mag: 20, reserve: 80, reload: 2.4,
    spread: 2.3 * D, adsSpread: 0.35 * D, bloom: 0.6 * D, recoil: [1.3 * D, 0.5 * D], zoom: 1.5, adsTime: 0.25, mobility: 0.92,
  },
  {
    id: 'terral', name: 'Terral', class: 'rifle', slot: 'primary', description: 'Fusil ligero, para disparar sin dejar de moverse.',
    auto: true, rate: 12, damage: 23, farDamage: 14, range: [16, 38], headshot: 1.7, pellets: 1, mag: 28, reserve: 112, reload: 1.8,
    spread: 1.6 * D, adsSpread: 0.5 * D, bloom: 0.26 * D, recoil: [0.56 * D, 0.36 * D], zoom: 1.35, adsTime: 0.17, mobility: 1.02,
  },
  {
    id: 'grillo', name: 'Grillo', class: 'pistol', slot: 'secondary', description: 'Pistola automática de cargador corto.',
    auto: true, rate: 15, damage: 16, farDamage: 8, range: [6, 15], headshot: 1.5, pellets: 1, mag: 18, reserve: 90, reload: 1.5,
    spread: 2.4 * D, adsSpread: 1.2 * D, bloom: 0.42 * D, recoil: [0.8 * D, 0.6 * D], zoom: 1.15, adsTime: 0.13, mobility: 1.05,
  },
  {
    id: 'tordo', name: 'Tordo', class: 'pistol', slot: 'secondary', description: 'Un solo disparo muy potente. Se recarga cada vez.',
    auto: false, rate: 2, damage: 88, farDamage: 70, range: [18, 40], headshot: 2, pellets: 1, mag: 1, reserve: 16, reload: 1.25,
    spread: 1.4 * D, adsSpread: 0.2 * D, bloom: 0 * D, recoil: [4.4 * D, 0.9 * D], zoom: 1.35, adsTime: 0.2, mobility: 1.02, mods: ['reddot', 'long', 'silencer', 'quick', 'laser'],
  },
  {
    id: 'susurro', name: 'Susurro', class: 'sniper', slot: 'primary', description: 'Francotirador semiautomático: menos daño, más ritmo.',
    auto: false, rate: 2.4, damage: 62, farDamage: 58, range: [70, 150], headshot: 2, pellets: 1, mag: 8, reserve: 32, reload: 2.6,
    spread: 4.6 * D, adsSpread: 0.05 * D, bloom: 1.4 * D, recoil: [2.2 * D, 0.5 * D], zoom: 3.5, adsTime: 0.28, mobility: 0.91, scope: true,
  },
  {
    id: 'vigia', name: 'Vigía', class: 'sniper', slot: 'primary', description: 'De palanca y sin mira telescópica: apunta enseguida.',
    auto: false, rate: 1.35, damage: 80, farDamage: 66, range: [40, 90], headshot: 2.1, pellets: 1, mag: 7, reserve: 35, reload: 0.5,
    spread: 2.6 * D, adsSpread: 0.12 * D, bloom: 0 * D, recoil: [2.8 * D, 0.6 * D], zoom: 1.7, adsTime: 0.17, mobility: 0.97, shellByShell: true, mods: ['reddot', 'x3', 'short', 'long', 'silencer', 'padded'],
  },
  {
    id: 'bisagra', name: 'Bisagra', class: 'shotgun', slot: 'primary', description: 'Dos cañones, dos disparos casi seguidos.',
    auto: false, rate: 4, damage: 13, farDamage: 2, range: [4.5, 12], headshot: 1.3, pellets: 10, mag: 2, reserve: 28, reload: 2.2,
    spread: 4.4 * D, adsSpread: 3.4 * D, bloom: 0 * D, recoil: [4.2 * D, 1 * D], zoom: 1.1, adsTime: 0.17, mobility: 1.01,
  },
  {
    id: 'aldaba', name: 'Aldaba', class: 'shotgun', slot: 'primary', description: 'Escopeta automática, con menos daño por disparo.',
    auto: true, rate: 2.8, damage: 8, farDamage: 2, range: [5, 14], headshot: 1.3, pellets: 8, mag: 8, reserve: 40, reload: 2.5,
    spread: 4 * D, adsSpread: 3.1 * D, bloom: 0.5 * D, recoil: [2.4 * D, 0.9 * D], zoom: 1.15, adsTime: 0.24, mobility: 0.94, mods: ['reddot', 'short', 'long', 'brake', 'extended', 'quick', 'grip', 'laser', 'padded'],
  },
  {
    id: 'vencejo', name: 'Vencejo', class: 'smg', slot: 'primary', description: 'Ráfagas de dos, muy juntas: el subfusil que más lejos llega.',
    auto: false, rate: 16, damage: 26, farDamage: 18, range: [14, 32], headshot: 1.6, pellets: 1, mag: 30, reserve: 120, reload: 1.8,
    spread: 1.6 * D, adsSpread: 0.38 * D, bloom: 0.22 * D, recoil: [0.42 * D, 0.2 * D], zoom: 1.4, adsTime: 0.18, mobility: 1.01, burst: { shots: 2, pause: 0.17 },
  },
  {
    id: 'zorzal', name: 'Zorzal', class: 'smg', slot: 'primary', description: 'Lento para ser un subfusil, pero cada bala pesa.',
    auto: true, rate: 8, damage: 31, farDamage: 18, range: [10, 24], headshot: 1.5, pellets: 1, mag: 24, reserve: 96, reload: 2.1,
    spread: 2.2 * D, adsSpread: 0.75 * D, bloom: 0.36 * D, recoil: [0.85 * D, 0.4 * D], zoom: 1.25, adsTime: 0.2, mobility: 0.99,
  },
  {
    id: 'urraca', name: 'Urraca', class: 'pistol', slot: 'secondary', description: 'Tres balas cada vez que aprietas.',
    auto: false, rate: 18, damage: 20, farDamage: 12, range: [9, 22], headshot: 1.6, pellets: 1, mag: 18, reserve: 72, reload: 1.6,
    spread: 1.7 * D, adsSpread: 0.6 * D, bloom: 0.34 * D, recoil: [0.7 * D, 0.35 * D], zoom: 1.2, adsTime: 0.15, mobility: 1.04, burst: { shots: 3, pause: 0.32 },
  },
  {
    id: 'perdigon', name: 'Perdigón', class: 'pistol', slot: 'secondary', description: 'Una escopeta que cabe en el bolsillo. Dos disparos, y de muy cerca.',
    auto: false, rate: 3, damage: 13, farDamage: 2, range: [3.5, 9], headshot: 1.3, pellets: 6, mag: 2, reserve: 20, reload: 1.7,
    spread: 4.6 * D, adsSpread: 3.6 * D, bloom: 0, recoil: [3.8 * D, 0.9 * D], zoom: 1.1, adsTime: 0.15, mobility: 1.04, mods: ['reddot', 'quick', 'laser'],
  },
  {
    id: 'tirachinas', name: 'Tirachinas', class: 'launcher', slot: 'primary', description: 'Cuatro cohetes pequeños y muy rápidos. Hay que apuntar bien.',
    auto: false, rate: 1.9, damage: 0, farDamage: 0, range: [0, 0], headshot: 1, pellets: 1, mag: 4, reserve: 12, reload: 2.7,
    spread: 1.2 * D, adsSpread: 0.25 * D, bloom: 0, recoil: [2 * D, 0.5 * D], zoom: 1.4, adsTime: 0.24, mobility: 0.94,
    projectile: { speed: 40, gravity: 2, radius: 2.4, damage: 68, life: 4 },
  },
  {
    id: 'enjambre', name: 'Enjambre', class: 'launcher', slot: 'primary', description: 'Suelta cuatro misiles pequeños de golpe: apunta a un rival visible y lo persiguen.',
    auto: false, rate: 8, damage: 0, farDamage: 0, range: [0, 0], headshot: 1, pellets: 1, mag: 4, reserve: 8, reload: 3.2,
    spread: 5 * D, adsSpread: 3.4 * D, bloom: 0, recoil: [1.1 * D, 0.6 * D], zoom: 1.5, adsTime: 0.34, mobility: 0.85, burst: { shots: 4, pause: 0.8 },
    projectile: { speed: 15, gravity: 0, radius: 2.1, damage: 42, life: 6, homing: 3 },
  },
  {
    id: 'cerrojo', name: 'Cerrojo', class: 'shotgun', slot: 'primary', description: 'Escopeta de bala única: una sola, enorme y con puntería.',
    auto: false, rate: 1.2, damage: 84, farDamage: 46, range: [14, 34], headshot: 1.6, pellets: 1, mag: 5, reserve: 25, reload: 0.55, shellByShell: true,
    spread: 2.6 * D, adsSpread: 0.35 * D, bloom: 0, recoil: [3.8 * D, 0.7 * D], zoom: 1.4, adsTime: 0.23, mobility: 0.95,
  },
  {
    id: 'postigo', name: 'Postigo', class: 'shotgun', slot: 'primary', description: 'Recortada: abarca una puerta entera y no pesa nada.',
    auto: false, rate: 2, damage: 11, farDamage: 1, range: [3.5, 10], headshot: 1.3, pellets: 11, mag: 4, reserve: 28, reload: 0.5, shellByShell: true,
    spread: 6.2 * D, adsSpread: 5 * D, bloom: 0, recoil: [3.6 * D, 1 * D], zoom: 1.08, adsTime: 0.14, mobility: 1.05,
  },
  {
    id: 'levante', name: 'Levante', class: 'rifle', slot: 'primary', description: 'Un disparo cada vez, muy preciso: para quien no tiene prisa.',
    auto: false, rate: 5, damage: 49, farDamage: 41, range: [35, 75], headshot: 2, pellets: 1, mag: 14, reserve: 56, reload: 2.2,
    spread: 2.4 * D, adsSpread: 0.1 * D, bloom: 0.8 * D, recoil: [1.5 * D, 0.35 * D], zoom: 1.9, adsTime: 0.24, mobility: 0.94,
  },
  {
    id: 'siroco', name: 'Siroco', class: 'rifle', slot: 'primary', description: 'Sesenta balas y casi nada de retroceso, a cambio de menos daño.',
    auto: true, rate: 10, damage: 22, farDamage: 15, range: [20, 46], headshot: 1.7, pellets: 1, mag: 60, reserve: 120, reload: 3,
    spread: 2 * D, adsSpread: 0.32 * D, bloom: 0.14 * D, recoil: [0.36 * D, 0.18 * D], zoom: 1.45, adsTime: 0.25, mobility: 0.92,
  },
  {
    id: 'lechuza', name: 'Lechuza', class: 'sniper', slot: 'primary', description: 'Francotirador silenciado: los bots no saben de dónde viene.',
    auto: false, rate: 1.05, damage: 84, farDamage: 72, range: [60, 130], headshot: 2.3, pellets: 1, mag: 5, reserve: 25, reload: 2.5,
    spread: 4.8 * D, adsSpread: 0.03 * D, bloom: 0, recoil: [2.6 * D, 0.5 * D], zoom: 3.4, adsTime: 0.28, mobility: 0.93, scope: true, silenced: true, mods: ['extended', 'quick', 'padded', 'skeleton'],
  },
  {
    id: 'faro', name: 'Faro', class: 'sniper', slot: 'primary', description: 'Una bala enorme, y a recargar. Donde da, no se levanta nadie.',
    auto: false, rate: 0.7, damage: 145, farDamage: 145, range: [120, 220], headshot: 2, pellets: 1, mag: 1, reserve: 14, reload: 2.4,
    spread: 6 * D, adsSpread: 0.01 * D, bloom: 0, recoil: [6 * D, 0.9 * D], zoom: 5, adsTime: 0.42, mobility: 0.82, scope: true, mods: ['long', 'brake', 'quick', 'padded'],
  },
  {
    id: 'fragua', name: 'Fragua', class: 'lmg', slot: 'primary', description: 'Cien balas en un suspiro. A lo lejos, solo hace ruido.',
    auto: true, rate: 16, damage: 19, farDamage: 11, range: [16, 38], headshot: 1.5, pellets: 1, mag: 100, reserve: 200, reload: 4.4,
    spread: 3.4 * D, adsSpread: 0.95 * D, bloom: 0.1 * D, recoil: [0.5 * D, 0.5 * D], zoom: 1.25, adsTime: 0.34, mobility: 0.83,
  },
  {
    id: 'martinete', name: 'Martinete', class: 'lmg', slot: 'primary', description: 'Lenta como un martillo, y pega igual.',
    auto: true, rate: 5.6, damage: 45, farDamage: 35, range: [28, 60], headshot: 1.6, pellets: 1, mag: 45, reserve: 90, reload: 4.2,
    spread: 3.2 * D, adsSpread: 0.45 * D, bloom: 0.4 * D, recoil: [1.3 * D, 0.5 * D], zoom: 1.45, adsTime: 0.36, mobility: 0.82,
  },
];

const MOUNTED = { slot: 'primary', description: '', auto: true, headshot: 1.5, pellets: 1, reserve: 999, scope: false, mobility: 1, vehicle: true } as const;
/** Only in the hunt of the humans (see chase.ts). */
const HUNTING = { slot: 'primary', auto: false, headshot: 1.5, pellets: 1, vehicle: true, mods: [] as string[], bloom: 0 } satisfies Partial<WeaponDef>;
const VEHICLES: WeaponDef[] = [
  { ...MOUNTED, id: 'drone-gun', name: 'Ametralladora del dron', class: 'smg', rate: 11, damage: 24, farDamage: 18, range: [20, 45], mag: 70, reload: 1.3, spread: 1 * D, adsSpread: 0.4 * D, bloom: 0.05 * D, recoil: [0.2 * D, 0.15 * D], zoom: 1.4, adsTime: 0.2 },
  { ...MOUNTED, id: 'tank-cannon', name: 'Cañón', class: 'launcher', auto: false, rate: 1.1, damage: 0, farDamage: 0, range: [0, 0], mag: 4, reload: 2.2, spread: 0.4 * D, adsSpread: 0.1 * D, bloom: 0, recoil: [1.6 * D, 0.4 * D], zoom: 1.5, adsTime: 0.25, projectile: { speed: 32, gravity: 0, radius: 3.6, damage: 170, life: 4, safe: true } },
  { ...MOUNTED, id: 'tank-gun', name: 'Ametralladora del tanque', class: 'lmg', rate: 11, damage: 27, farDamage: 20, range: [25, 55], mag: 90, reload: 1.8, spread: 1.4 * D, adsSpread: 0.5 * D, bloom: 0.06 * D, recoil: [0.25 * D, 0.2 * D], zoom: 1.4, adsTime: 0.2 },
  { ...HUNTING, id: 'montero', name: 'Montero', class: 'sniper', description: 'Fusil de caza de una sola bala. Nunca se queda sin munición.', rate: 1, damage: 70, farDamage: 62, range: [45, 90], mag: 1, reserve: 9999, reload: 2.8, spread: 2.2 * D, adsSpread: 0.12 * D, recoil: [3 * D, 0.5 * D], zoom: 2.6, adsTime: 0.35, mobility: 1 },
  { ...HUNTING, id: 'alcion', name: 'Alción antiaéreo', class: 'launcher', description: 'Apunta al helicóptero segundo y medio y el misil lo persigue.', rate: 0.7, damage: 0, farDamage: 0, range: [0, 0], mag: 1, reserve: 2, reload: 2.8, spread: 0.6 * D, adsSpread: 0.15 * D, recoil: [3 * D, 0.6 * D], zoom: 1.7, adsTime: 0.35, mobility: 0.9, projectile: { speed: 24, gravity: 0, radius: 2.5, damage: 30, life: 5, homing: 0.5, safe: true, against: 'heli' } },
  { ...HUNTING, id: 'ariete', name: 'Ariete antivehículos', class: 'launcher', description: 'Vuela recto y deprisa contra el todoterreno. Apunta un poco por delante.', rate: 0.7, damage: 0, farDamage: 0, range: [0, 0], mag: 1, reserve: 2, reload: 2.8, spread: 0.6 * D, adsSpread: 0.15 * D, recoil: [3.4 * D, 0.7 * D], zoom: 1.5, adsTime: 0.3, mobility: 0.9, projectile: { speed: 42, gravity: 0, radius: 2.5, damage: 30, life: 4, safe: true, against: 'jeep' } },
];
/** The usual ones, the crazy ones and those of what's driven. The order matters: the network sends positions in this list. */
export const ALL_WEAPONS: WeaponDef[] = [...WEAPONS, ...CRAZY, ...VEHICLES];
const BY_ID = new Map(ALL_WEAPONS.map((w) => [w.id, w]));
export const weaponById = (id: string): WeaponDef => {
  const w = BY_ID.get(id);
  if (!w) throw new Error(`Arma desconocida: ${id}`);
  return w;
};
export const isWeapon = (id: string | undefined): id is string => !!id && BY_ID.has(id);
/** One of those anybody may choose, find or put on a map. */
export const isUsual = (id: string | undefined): id is string => isWeapon(id) && !weaponById(id).crazy && !weaponById(id).vehicle;

/** Gun game order: a kill with each one wins. */
export const LADDER: readonly string[] = WEAPONS.filter((w) => w.ladder !== undefined)
  .sort((a, b) => a.ladder! - b.ladder!)
  .map((w) => w.id);

export const GRENADE = 'grenade';
export const GRENADE_SPEC: ProjectileSpec = { speed: 15, gravity: 13, radius: 4.2, damage: 120, life: 2.2, bounce: 0.42 };

export interface ThrowableDef {
  id: string;
  name: string;
  description: string;
  spec: ProjectileSpec;
}
export const THROWABLES: ThrowableDef[] = [
  { id: GRENADE, name: 'Granada', description: 'Rebota y explota a los dos segundos.', spec: GRENADE_SPEC },
  { id: 'flash', name: 'Cegadora', description: 'Deja en blanco la pantalla de quien la mira. No hace daño.', spec: { speed: 16, gravity: 13, radius: 15, damage: 0, life: 1.5, bounce: 0.42, flash: true } },
  { id: 'sticky', name: 'Pegajosa', description: 'Se queda pegada en paredes, objetos y rivales. Menos radio.', spec: { speed: 17, gravity: 13, radius: 3.2, damage: 135, life: 8, sticks: 2 } },
];
export const throwableById = (id: string | undefined) => THROWABLES.find((t) => t.id === id);

export const KNIFE = 'knife';
/** `every`: seconds between stabs. The blow lands `strike` seconds in, and hands are free after `busy`. */
export const KNIFE_SPEC = { damage: 50, reach: 1.8, every: 1 / 0.6, strike: 0.12, busy: 0.45 };

/** Display name of whatever killed somebody. */
const OTHERS: Record<string, string> = { [KNIFE]: 'Cuchillo', burn: 'Fuego', poison: 'Veneno', drone: 'Dron', storm: 'Lluvia de fuego', chaos: 'Desconcierto', claw: 'Zarpazo', charge: 'Embestida', spit: 'Ácido', acid: 'Ácido', flask: 'Ácido', feather: 'Pluma', swoop: 'Picado', rock: 'Pedrada', slam: 'Temblor', burst: 'Reventón', bled: 'Sin ayuda a tiempo', sea: 'Al agua', ring: 'Fuera de la zona', astray: 'Fuera de la zona', wreck: 'Vehículo destruido', hull: 'Misil', smoke: 'Granada de humo', reborn: 'Renacer', toll: 'Disparar a lo loco', blow: 'Golpe', fall: 'Caída', crash: 'Contra la pared', petardo: 'Traca', squash: 'Aplastamiento', thorns: 'Piel de erizo', stomp: 'Pisotón', bait: 'Muñeco', carom: 'Carambola', mine: 'Mina', wasp: 'Avispa', quake: 'Terremoto', tornado: 'Tornado', tracks: 'Atropello', scrap: 'Chatarra', laugh: 'Última risa', trail: 'Pies de fuego', confetti: 'Piñata', 'turret-gun': 'Ametralladora', 'turret-rocket': 'Lanzamisiles', 'turret-tesla': 'Bobina' };
export const weaponName = (id: string) => OTHERS[id] ?? throwableById(id)?.name ?? BY_ID.get(id)?.name ?? id;

export function damageAt(w: WeaponDef, dist: number): number {
  const [a, b] = w.range;
  const t = Math.min(1, Math.max(0, (dist - a) / Math.max(1e-6, b - a)));
  return w.damage + (w.farDamage - w.damage) * t;
}
