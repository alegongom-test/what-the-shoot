import type { CatalogItem } from './catalog';

/**
 * What a railway, a park, a village and a hangar are made of. Those marked `hollow` are only solid where
 * there's something: one goes through the door of the wagon, under the pergola and into the aeroplane.
 */
export const PLACE_OBJECTS: CatalogItem[] = [
  // ---- Railway ----
  { id: 'rails', name: 'Vía de tren (tramo)', category: 'ferrocarril', size: { w: 2.6, d: 6, h: 0.045 }, color: '#8b8378' },
  { id: 'boxcar', name: 'Vagón de mercancías', category: 'ferrocarril', size: { w: 2.8, d: 8, h: 3.6 }, color: '#8a3b2e', hollow: true, sturdy: true },
  { id: 'flat-wagon', name: 'Vagón plataforma', category: 'ferrocarril', size: { w: 2.6, d: 8, h: 0.9 }, color: '#4a4f55', sturdy: true },
  { id: 'tank-wagon', name: 'Vagón cisterna', category: 'ferrocarril', size: { w: 2.6, d: 8, h: 3.3 }, color: '#c9ccd0', sturdy: true },
  { id: 'locomotive', name: 'Locomotora', category: 'ferrocarril', size: { w: 2.8, d: 9, h: 3.7 }, color: '#2f6b46', sturdy: true },
  { id: 'buffer-stop', name: 'Topera', category: 'ferrocarril', size: { w: 2.4, d: 0.9, h: 1.15 }, color: '#b3232f', sturdy: true },
  { id: 'rail-signal', name: 'Semáforo de tren', category: 'ferrocarril', size: { w: 0.5, d: 0.5, h: 3.6 }, color: '#2f3236' },

  // ---- Park ----
  { id: 'slide', name: 'Tobogán', category: 'parque', size: { w: 0.9, d: 2.9, h: 1.5 }, color: '#e0a21f', slope: 'ramp', sturdy: true },
  { id: 'play-tower', name: 'Torre de juegos', category: 'parque', size: { w: 1.8, d: 1.8, h: 4.3 }, color: '#c8402f', hollow: true, sturdy: true },
  { id: 'seesaw', name: 'Balancín', category: 'parque', size: { w: 0.5, d: 3, h: 0.95 }, color: '#2f8f9d' },
  { id: 'swings', name: 'Columpios', category: 'parque', size: { w: 3.4, d: 1.7, h: 2.4 }, color: '#2f6fa8', hollow: true },
  { id: 'spring-horse', name: 'Caballito de muelle', category: 'parque', size: { w: 0.4, d: 0.9, h: 0.95 }, color: '#d8432f' },
  { id: 'merry-go-round', name: 'Tiovivo de empuje', category: 'parque', size: { w: 2.2, d: 2.2, h: 1 }, color: '#3f9f6a', hollow: true },
  { id: 'climbing-frame', name: 'Estructura para trepar', category: 'parque', size: { w: 2.6, d: 1.4, h: 2.2 }, color: '#7a4f8c', hollow: true },
  { id: 'sandpit', name: 'Arenero', category: 'parque', size: { w: 3.2, d: 3.2, h: 0.25 }, color: '#d8bd84', hollow: true },
  { id: 'drinking-fountain', name: 'Fuente para beber', category: 'parque', size: { w: 0.55, d: 0.7, h: 1.05 }, color: '#3a5a48', sturdy: true },
  { id: 'litter-bin', name: 'Papelera de parque', category: 'parque', size: { w: 0.5, d: 0.5, h: 0.95 }, color: '#3a5a48' },
  { id: 'picnic-table', name: 'Mesa de merendero', category: 'parque', size: { w: 1.8, d: 1.6, h: 0.76 }, color: '#8d6748' },
  { id: 'ping-pong', name: 'Mesa de ping-pong', category: 'parque', size: { w: 1.5, d: 2.7, h: 0.93 }, color: '#2f6fa8' },
  { id: 'flower-bed', name: 'Parterre de flores', category: 'parque', size: { w: 2.6, d: 1.2, h: 0.5 }, color: '#c94f7c', solidFrac: 0, soft: true },
  { id: 'topiary', name: 'Arbusto recortado', category: 'parque', size: { w: 1, d: 1, h: 1.9 }, color: '#3f6b35' },
  { id: 'pergola', name: 'Pérgola', category: 'parque', size: { w: 3, d: 6, h: 2.9 }, color: '#e9e4d8', hollow: true, sturdy: true },
  { id: 'bandstand', name: 'Templete de música', category: 'parque', size: { w: 6, d: 6, h: 4.9 }, color: '#e9e4d8', hollow: true, sturdy: true },
  { id: 'statue', name: 'Estatua ecuestre', category: 'parque', size: { w: 1.2, d: 2.4, h: 3.4 }, color: '#5f8a7a', sturdy: true },
  { id: 'park-gate', name: 'Puerta de parque', category: 'parque', size: { w: 5, d: 0.8, h: 4 }, color: '#2b2f33', hollow: true, sturdy: true },

  // ---- Village ----
  { id: 'well', name: 'Pozo', category: 'tematicos', size: { w: 1.7, d: 1.7, h: 2.6 }, color: '#9c9184', sturdy: true },
  { id: 'woodpile', name: 'Leña apilada', category: 'tematicos', size: { w: 2, d: 0.55, h: 1.25 }, color: '#8d6748' },
  { id: 'hay-cart', name: 'Carro de paja', category: 'tematicos', size: { w: 1.7, d: 3.2, h: 1.7 }, color: '#8d6748' },
  { id: 'anvil', name: 'Yunque en su tocón', category: 'tematicos', size: { w: 0.75, d: 0.5, h: 0.9 }, color: '#2b2d31', sturdy: true },
  { id: 'forge', name: 'Fragua', category: 'tematicos', size: { w: 1.8, d: 1, h: 2.6 }, color: '#8a5a48', sturdy: true },
  { id: 'gable-roof', name: 'Tejado a dos aguas', category: 'estructura', size: { w: 8, d: 8, h: 2.2 }, color: '#a8553a', hollow: true, sturdy: true },

  // ---- Hangar: the aeroplane comes in pieces. Their front is its nose ----
  { id: 'plane-cabin', name: 'Avión: bodega', category: 'aviacion', size: { w: 3.6, d: 12, h: 3.9 }, color: '#8f9a86', hollow: true, sturdy: true },
  { id: 'plane-nose', name: 'Avión: morro', category: 'aviacion', size: { w: 3.6, d: 4.4, h: 3.9 }, color: '#8f9a86', sturdy: true },
  { id: 'plane-tail', name: 'Avión: cola', category: 'aviacion', size: { w: 9, d: 7.6, h: 6 }, color: '#8f9a86', hollow: true, sturdy: true },
  { id: 'plane-wing', name: 'Avión: alas', category: 'aviacion', size: { w: 20, d: 3.4, h: 0.45 }, color: '#8f9a86', sturdy: true },
  { id: 'plane-engine', name: 'Avión: motor de hélice', category: 'aviacion', size: { w: 3, d: 3.6, h: 3 }, color: '#8f9a86', hollow: true, sturdy: true },
  { id: 'airstair', name: 'Escalerilla', category: 'aviacion', size: { w: 1.4, d: 2.2, h: 0.9 }, color: '#d8a02a', slope: 'ramp', sturdy: true },
  { id: 'tow-tug', name: 'Tractor de remolque', category: 'aviacion', size: { w: 1.6, d: 2.8, h: 1.3 }, color: '#d8a02a' },
  { id: 'fuel-truck', name: 'Camión cisterna', category: 'aviacion', size: { w: 2.3, d: 6, h: 2.7 }, color: '#c8402f', sturdy: true },
  { id: 'tool-cart', name: 'Carro de herramientas', category: 'aviacion', size: { w: 0.8, d: 0.5, h: 1 }, color: '#b3232f', wheels: 1.6 },
  // Hunger games
  { id: 'arena-monument', name: 'Monumento de la arena', category: 'parque', size: { w: 6, d: 6, h: 7.6 }, color: '#d9a92f', hollow: true, sturdy: true },
  { id: 'arena-floor', name: 'Rosetón de piedra', category: 'parque', size: { w: 30, d: 30, h: 0.035 }, color: '#b8ad98' },
  { id: 'dirt-track', name: 'Camino de tierra (tramo)', category: 'parque', size: { w: 3, d: 10, h: 0.02 }, color: '#8a7350' },
  // Farm, quarry and petrol station: where the humans are hunted
  { id: 'corn', name: 'Maíz', category: 'naturaleza', size: { w: 1.5, d: 1.3, h: 2.1 }, color: '#7d9440', solidFrac: 0, soft: true, leafy: true },
  { id: 'tractor', name: 'Tractor de labranza', category: 'tematicos', size: { w: 2, d: 3.6, h: 2.5 }, color: '#3f7f4a', sturdy: true },
  { id: 'car-wreck', name: 'Coche desguazado', category: 'cobertura', size: { w: 1.9, d: 4.2, h: 1.3 }, color: '#8a5a3c', sturdy: true },
  { id: 'scrap-heap', name: 'Montón de chatarra', category: 'cobertura', size: { w: 3.8, d: 3.2, h: 2 }, color: '#7d6a58', sturdy: true },
  { id: 'tyre-stack', name: 'Neumáticos apilados', category: 'cobertura', size: { w: 0.75, d: 0.75, h: 1.05 }, color: '#2a2a2c' },
  { id: 'excavator', name: 'Excavadora', category: 'cobertura', size: { w: 2.8, d: 7.4, h: 4.2 }, color: '#d8a02a', hollow: true, sturdy: true },
  { id: 'rock-shelter', name: 'Abrigo de roca', category: 'naturaleza', size: { w: 5, d: 3.8, h: 3.1 }, color: '#a08c72', hollow: true, sturdy: true },
  { id: 'gas-canopy', name: 'Marquesina de gasolinera', category: 'exterior', size: { w: 11, d: 7, h: 4.9 }, color: '#c8402f', hollow: true, sturdy: true },
  { id: 'gas-pump', name: 'Surtidor', category: 'exterior', size: { w: 0.9, d: 0.5, h: 1.7 }, color: '#c8402f' },
  { id: 'spare-engine', name: 'Motor en su soporte', category: 'aviacion', size: { w: 1.5, d: 2.8, h: 1.7 }, color: '#a9b1b8', sturdy: true },
];
