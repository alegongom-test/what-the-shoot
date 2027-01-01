import { AMMO, DECOYS, DRONE, MINES, PERK, projectileSpec, QUAKE, STATUS, streakById, TORNADO, WASPS } from '@wts/sim';

const n = (v: number) => v.toLocaleString('es-ES', { maximumFractionDigits: 1 });
const percent = (v: number) => `${Math.round(v * 100)} %`;
const storm = projectileSpec('storm');
const wasp = projectileSpec('wasp');

/** The figures of each reward, out of the rules themselves so that they never disagree. */
const FACTS: Record<string, () => string[]> = {
  fire: () => [`Quien recibe una bala pierde ${STATUS.burn} de vida por segundo durante ${AMMO.fire.time} segundos.`],
  poison: () => [`Quien recibe una bala pierde ${STATUS.poison} de vida por segundo durante ${AMMO.poison.time} segundos y mientras tanto no se cura.`],
  stun: () => [`Quien recibe una bala se queda al ${percent(STATUS.slow)} de su velocidad durante ${AMMO.stun.time} segundos.`],
  turbo: () => [`Velocidad: +${percent(PERK.speed - 1)}.`, `Impulso al saltar: +${percent(PERK.jump - 1)}.`],
  leech: () => [`Recuperas el ${percent(PERK.leech)} del daño que haces.`],
  carom: () => [`El rebote llega a ${PERK.hop} m y hace el ${percent(PERK.carom)} del daño.`],
  drone: () => [`${DRONE.damage} de daño cada ${n(DRONE.every)} segundos, a ${DRONE.range} m como mucho.`, `Aguanta ${DRONE.health} de daño.`],
  decoys: () => [`Salen ${DECOYS} copias. No disparan.`],
  pulse: () => ['Solo los ves tú.'],
  cloak: () => [`De cerca, a menos de ${n(PERK.near)} m, sí te notan.`],
  mines: () => [`${MINES.count} minas de ${MINES.damage} de daño, con ${n(MINES.radius)} m de alcance.`, `Tardan ${n(MINES.wait)} segundos en armarse.`],
  wasps: () => [`${WASPS} avispas de ${wasp.damage} de daño.`, 'No te hacen daño a ti.'],
  storm: () => [`Cada proyectil hace hasta ${storm.damage} de daño, a ${n(storm.radius)} m a la redonda.`, 'A ti no te alcanza.'],
  chaos: () => ['En los modos sin equipos recibes otra recompensa en su lugar.'],
  moon: () => ['Afecta a todo el mapa.'],
  quake: () => [`${QUAKE.damage} de daño por sacudida, y frena ${n(QUAKE.slow)} segundos.`],
  gold: () => ['Mientras dura, tus bajas no cuentan para la siguiente recompensa.'],
  tornado: () => [`Atrapa a ${n(TORNADO.radius)} m a la redonda.`],
  owl: () => ['A diferencia del Pulso, también vale para tus compañeros.'],
};
const ICONS: Record<string, string> = {
  fire: '🔥', poison: '☠️', stun: '💫', turbo: '⚡', leech: '🧛', carom: '🎱', drone: '🚁', decoys: '👥', pulse: '📡', cloak: '🦎', mines: '💣', wasps: '🐝', storm: '☄️', chaos: '🌀', moon: '🌙', quake: '🌋', gold: '🏆', tornado: '🌪️', owl: '🦉',
};
export const iconOf = (id: string) => ICONS[id] ?? '🎁';
export const factsOf = (id: string): string[] => FACTS[id]?.() ?? [];
/** How long it lasts, in words. */
export const lastsOf = (id: string) => `${streakById(id)!.time} segundos`;
