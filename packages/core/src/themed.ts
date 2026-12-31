import type { CatalogItem } from './catalog';

/** Bridges: how much of their length each ramp takes, and how high the way is compared to the whole, railings included. */
export const BRIDGE = { ramp: 0.3, deck: 0.38 } as const;

/**
 * Nature, water and things that only make sense in some places: a dock, a market, a castle, a street.
 * The flat ones (less than 5 cm high) are only seen: nobody bumps into them.
 */
export const THEMED_OBJECTS: CatalogItem[] = [
  // ---- Ways up and across ----
  { id: 'ramp', name: 'Rampa a la planta siguiente', category: 'estructura', size: { w: 1.8, d: 6.5, h: 2.75 }, color: '#a9a39a', toNextFloor: true, slope: 'ramp' },
  { id: 'wood-ramp', name: 'Rampa de tablones', category: 'estructura', size: { w: 1.4, d: 2.6, h: 1 }, color: '#a9824f', slope: 'ramp', sturdy: true },
  { id: 'wood-bridge', name: 'Puente de madera', category: 'estructura', size: { w: 2, d: 4.6, h: 1.6 }, color: '#8d6748', slope: 'bridge', sturdy: true },
  { id: 'stone-bridge', name: 'Puente de piedra', category: 'estructura', size: { w: 2.4, d: 5, h: 1.6 }, color: '#9c9184', slope: 'bridge', sturdy: true },
  { id: 'wall-ladder', name: 'Escalera de pared', category: 'estructura', size: { w: 0.55, d: 0.12, h: 3 }, color: '#c9a13a', wallMounted: true, ladder: true, sturdy: true },
  { id: 'tree-ladder', name: 'Escala de cuerda', category: 'estructura', size: { w: 0.5, d: 0.1, h: 3 }, color: '#a9824f', wallMounted: true, ladder: true, sturdy: true },

  // ---- Water ----
  { id: 'puddle', name: 'Charco', category: 'naturaleza', size: { w: 1.8, d: 1.3, h: 0.02 }, color: '#5d7480' },
  { id: 'pond', name: 'Estanque', category: 'naturaleza', size: { w: 4, d: 3, h: 0.04 }, color: '#3f7480' },
  { id: 'stream', name: 'Arroyo (tramo)', category: 'naturaleza', size: { w: 2, d: 4, h: 0.03 }, color: '#4a8290' },
  { id: 'moat', name: 'Agua (tramo recto)', category: 'naturaleza', size: { w: 2, d: 4, h: 0.03 }, color: '#3d6a5c' },
  { id: 'wet-ground', name: 'Suelo mojado', category: 'naturaleza', size: { w: 3, d: 2.4, h: 0.012 }, color: '#2b3338' },

  // ---- Plants and rocks ----
  { id: 'bush', name: 'Arbusto', category: 'naturaleza', size: { w: 1.4, d: 1.2, h: 1.15 }, color: '#4f7a3a', solidFrac: 0, soft: true, leafy: true },
  { id: 'fern', name: 'Helecho', category: 'naturaleza', size: { w: 1, d: 1, h: 0.65 }, color: '#5b8a3c', solidFrac: 0, soft: true },
  { id: 'tall-grass', name: 'Hierba alta', category: 'naturaleza', size: { w: 1.2, d: 0.9, h: 0.9 }, color: '#7f9a4a', solidFrac: 0, soft: true },
  { id: 'bamboo', name: 'Bambú', category: 'naturaleza', size: { w: 1.2, d: 0.8, h: 3.4 }, color: '#7f9a45', solidFrac: 0, soft: true, leafy: true },
  { id: 'palm', name: 'Palmera', category: 'naturaleza', size: { w: 3.2, d: 3.2, h: 4.8 }, color: '#4f8a3a', solidFrac: 0.1, soft: true },
  { id: 'jungle-tree', name: 'Árbol de la selva', category: 'naturaleza', size: { w: 4.4, d: 4.4, h: 6.5 }, color: '#3f6b2e', solidFrac: 0.16, soft: true },
  { id: 'mangrove', name: 'Mangle', category: 'naturaleza', size: { w: 3, d: 3, h: 3.8 }, color: '#4f7a45', solidFrac: 0.3, soft: true },
  { id: 'fallen-log', name: 'Tronco caído', category: 'naturaleza', size: { w: 2.6, d: 0.6, h: 0.6 }, color: '#6b4f3a', sturdy: true },
  { id: 'stump', name: 'Tocón', category: 'naturaleza', size: { w: 0.7, d: 0.7, h: 0.5 }, color: '#7a5b3d', sturdy: true },
  { id: 'rock-small', name: 'Roca pequeña', category: 'naturaleza', size: { w: 0.8, d: 0.65, h: 0.3 }, color: '#8d8a82', sturdy: true },
  { id: 'rock', name: 'Roca', category: 'naturaleza', size: { w: 1.4, d: 1.1, h: 0.9 }, color: '#8d8a82', sturdy: true },
  { id: 'boulder', name: 'Peñasco', category: 'naturaleza', size: { w: 2.2, d: 1.8, h: 1.8 }, color: '#85827a', sturdy: true },
  { id: 'hay-bale', name: 'Bala de paja', category: 'naturaleza', size: { w: 1.2, d: 0.7, h: 0.65 }, color: '#d2b45a' },

  // ---- Street, dock and warehouse ----
  { id: 'motorbike', name: 'Moto', category: 'tematicos', size: { w: 0.75, d: 2, h: 1.1 }, color: '#b3232f' },
  { id: 'moped', name: 'Vespa', category: 'tematicos', size: { w: 0.65, d: 1.7, h: 1.1 }, color: '#7fb8a8' },
  { id: 'street-lamp', name: 'Farola', category: 'tematicos', size: { w: 0.5, d: 0.5, h: 3.6 }, color: '#2f3236' },
  { id: 'park-bench', name: 'Banco de parque', category: 'tematicos', size: { w: 1.6, d: 0.6, h: 0.85 }, color: '#8d6748' },
  { id: 'fountain', name: 'Fuente', category: 'tematicos', size: { w: 2.2, d: 2.2, h: 1.7 }, color: '#a9a49a', sturdy: true },
  { id: 'hand-truck', name: 'Carretilla de carga', category: 'tematicos', size: { w: 0.5, d: 0.55, h: 1.25 }, color: '#c8402f' },
  { id: 'wheelbarrow', name: 'Carretilla de obra', category: 'tematicos', size: { w: 0.65, d: 1.4, h: 0.65 }, color: '#3f7f4a', wheels: 1.4 },
  { id: 'lifebuoy', name: 'Salvavidas', category: 'tematicos', size: { w: 0.72, d: 0.16, h: 0.72 }, color: '#d8432f', elevation: 1.2, wallMounted: true },
  { id: 'anchor', name: 'Ancla', category: 'tematicos', size: { w: 1.1, d: 0.35, h: 1.5 }, color: '#3a4148' },
  { id: 'rope-coil', name: 'Rollo de cuerda', category: 'tematicos', size: { w: 0.7, d: 0.7, h: 0.3 }, color: '#c2a56b' },
  { id: 'bollard', name: 'Noray', category: 'tematicos', size: { w: 0.45, d: 0.45, h: 0.55 }, color: '#2b2d31', sturdy: true },
  { id: 'fishing-net', name: 'Nasas de pesca', category: 'tematicos', size: { w: 0.9, d: 0.6, h: 0.75 }, color: '#4b7fa3' },

  // ---- Shops and offices ----
  { id: 'shopping-cart', name: 'Carrito de la compra', category: 'tematicos', size: { w: 0.55, d: 0.95, h: 1 }, color: '#b9bec4', wheels: 1.1 },
  { id: 'pram', name: 'Carrito de bebé', category: 'tematicos', size: { w: 0.55, d: 0.95, h: 1.05 }, color: '#34608a', wheels: 1 },
  { id: 'shelf-cart', name: 'Carro con baldas', category: 'tematicos', size: { w: 1, d: 0.5, h: 1.3 }, color: '#8d939a', wheels: 1.7 },
  { id: 'shop-shelf', name: 'Góndola de supermercado', category: 'tematicos', size: { w: 2.8, d: 0.8, h: 1.35 }, color: '#c8402f' },
  { id: 'fruit-crate', name: 'Caja de fruta', category: 'tematicos', size: { w: 0.6, d: 0.4, h: 0.32 }, color: '#c79a5e' },
  { id: 'market-stall', name: 'Puesto de mercado', category: 'tematicos', size: { w: 2.2, d: 1.3, h: 2.3 }, color: '#c8402f' },
  { id: 'cash-register', name: 'Caja registradora', category: 'tematicos', size: { w: 0.42, d: 0.42, h: 0.36 }, color: '#3a4148' },
  { id: 'photocopier', name: 'Fotocopiadora', category: 'tematicos', size: { w: 0.75, d: 0.65, h: 1.1 }, color: '#dfe3e6' },
  { id: 'water-cooler', name: 'Dispensador de agua', category: 'tematicos', size: { w: 0.34, d: 0.36, h: 1.3 }, color: '#e9ebee' },
  { id: 'arcade', name: 'Máquina recreativa', category: 'tematicos', size: { w: 0.75, d: 0.85, h: 1.8 }, color: '#4a3b8c' },
  { id: 'ticket-machine', name: 'Máquina de billetes', category: 'tematicos', size: { w: 0.8, d: 0.55, h: 1.75 }, color: '#2f6fa8' },
  { id: 'luggage-cart', name: 'Carro de equipaje', category: 'tematicos', size: { w: 0.7, d: 1.2, h: 1.25 }, color: '#c9a545', wheels: 1.5 },

  // ---- Of a shooter ----
  { id: 'weapon-crate', name: 'Caja de armas', category: 'cobertura', size: { w: 1.3, d: 0.6, h: 0.5 }, color: '#5d6a45' },
  { id: 'ammo-box', name: 'Caja de munición', category: 'cobertura', size: { w: 0.42, d: 0.22, h: 0.26 }, color: '#4e5a3a' },
  { id: 'weapon-rack', name: 'Armero', category: 'cobertura', size: { w: 1.4, d: 0.45, h: 1.5 }, color: '#6b4a2e' },
  { id: 'camp-tent', name: 'Tienda de campaña', category: 'cobertura', size: { w: 2, d: 2.6, h: 1.5 }, color: '#5d6a45' },
  { id: 'radio-set', name: 'Radio de campaña', category: 'cobertura', size: { w: 0.5, d: 0.32, h: 0.75 }, color: '#4e5a3a' },

  // ---- Castle, submarine and space ----
  { id: 'cannon', name: 'Cañón', category: 'tematicos', size: { w: 1.1, d: 2.1, h: 1.05 }, color: '#2b2d31', sturdy: true },
  { id: 'cannonballs', name: 'Balas de cañón', category: 'tematicos', size: { w: 0.62, d: 0.62, h: 0.5 }, color: '#2b2d31', sturdy: true },
  { id: 'armour', name: 'Armadura', category: 'tematicos', size: { w: 0.7, d: 0.5, h: 1.85 }, color: '#a9b1b8' },
  { id: 'wine-barrel', name: 'Tonel', category: 'tematicos', size: { w: 0.75, d: 0.75, h: 1 }, color: '#7a5233' },
  { id: 'chest', name: 'Cofre', category: 'tematicos', size: { w: 0.9, d: 0.55, h: 0.62 }, color: '#7a5233' },
  { id: 'torpedo', name: 'Torpedo en su cuna', category: 'tematicos', size: { w: 0.7, d: 3, h: 0.85 }, color: '#4f6a5a', sturdy: true },
  { id: 'periscope', name: 'Periscopio', category: 'tematicos', size: { w: 0.7, d: 0.7, h: 2.3 }, color: '#8d939a', sturdy: true },
  { id: 'oxygen-tanks', name: 'Bombonas de oxígeno', category: 'tematicos', size: { w: 0.8, d: 0.45, h: 1.35 }, color: '#dfe3e6' },
  { id: 'space-suit', name: 'Traje espacial', category: 'tematicos', size: { w: 0.8, d: 0.6, h: 1.85 }, color: '#eceeef' },

  // ---- Small, but not too small to be somebody ----
  { id: 'thick-book', name: 'Libro gordo', category: 'objetos', size: { w: 0.24, d: 0.32, h: 0.13 }, color: '#7a2f3a', loose: true },
  { id: 'globe', name: 'Globo terráqueo', category: 'objetos', size: { w: 0.3, d: 0.28, h: 0.4 }, color: '#3f7fa8', loose: true },
  { id: 'gnome', name: 'Enano de jardín', category: 'objetos', size: { w: 0.24, d: 0.22, h: 0.5 }, color: '#b3232f', loose: true },
  { id: 'cactus', name: 'Cactus', category: 'objetos', size: { w: 0.24, d: 0.2, h: 0.42 }, color: '#4f7a45', loose: true },
  { id: 'teapot', name: 'Tetera', category: 'objetos', size: { w: 0.3, d: 0.2, h: 0.2 }, color: '#4b7fa3', loose: true },
  { id: 'toy-robot', name: 'Robot de juguete', category: 'objetos', size: { w: 0.26, d: 0.16, h: 0.36 }, color: '#8fa3b0', loose: true },
  { id: 'trophy', name: 'Trofeo', category: 'objetos', size: { w: 0.26, d: 0.16, h: 0.38 }, color: '#d9a930', loose: true },
  { id: 'lantern', name: 'Farol', category: 'objetos', size: { w: 0.2, d: 0.2, h: 0.36 }, color: '#2f3236', loose: true },
  { id: 'helmet', name: 'Casco', category: 'objetos', size: { w: 0.27, d: 0.32, h: 0.23 }, color: '#5d6a45', loose: true },
  { id: 'pumpkin', name: 'Calabaza', category: 'objetos', size: { w: 0.34, d: 0.34, h: 0.28 }, color: '#d8792a', loose: true },
  { id: 'watermelon', name: 'Sandía', category: 'objetos', size: { w: 0.26, d: 0.34, h: 0.26 }, color: '#3f7a3a', loose: true },
  { id: 'rubber-duck', name: 'Pato de goma', category: 'objetos', size: { w: 0.18, d: 0.24, h: 0.22 }, color: '#f0c22e', loose: true },
  { id: 'typewriter', name: 'Máquina de escribir', category: 'objetos', size: { w: 0.4, d: 0.36, h: 0.2 }, color: '#2f5d50', loose: true },
];
