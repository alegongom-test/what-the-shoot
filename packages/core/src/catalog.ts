import { SLAB_THICKNESS } from './levels';
import { GAME_OBJECTS } from './objects';
import { PLACE_OBJECTS } from './places';
import { THEMED_OBJECTS } from './themed';

export type CatalogCategory =
  | 'estructura'
  | 'salon'
  | 'cocina'
  | 'dormitorio'
  | 'baño'
  | 'recibidor'
  | 'oficina'
  | 'infantil'
  | 'exterior'
  | 'lavadero'
  | 'trastero'
  | 'decoracion'
  | 'objetos'
  | 'cobertura'
  | 'naturaleza'
  | 'tematicos'
  | 'ferrocarril'
  | 'parque'
  | 'aviacion';

/** Palette order and labels of the catalog categories. */
export const CATALOG_CATEGORIES: { id: CatalogCategory; name: string }[] = [
  { id: 'estructura', name: 'Estructura e instalaciones' },
  { id: 'salon', name: 'Salón / comedor' },
  { id: 'cocina', name: 'Cocina' },
  { id: 'dormitorio', name: 'Dormitorio' },
  { id: 'baño', name: 'Baño' },
  { id: 'recibidor', name: 'Recibidor' },
  { id: 'oficina', name: 'Despacho' },
  { id: 'infantil', name: 'Infantil / juvenil' },
  { id: 'exterior', name: 'Terraza y jardín' },
  { id: 'lavadero', name: 'Lavadero' },
  { id: 'trastero', name: 'Trastero y garaje' },
  { id: 'decoracion', name: 'Decoración' },
  { id: 'objetos', name: 'Objetos cotidianos' },
  { id: 'cobertura', name: 'Coberturas y exteriores' },
  { id: 'naturaleza', name: 'Naturaleza y agua' },
  { id: 'tematicos', name: 'Objetos temáticos' },
  { id: 'ferrocarril', name: 'Trenes y vías' },
  { id: 'parque', name: 'Parque' },
  { id: 'aviacion', name: 'Hangar y avión' },
];

/** Predefined furniture. `model` is a GLB path under the web app's /models; size is the default W×D×H in metres. */
export interface CatalogItem {
  id: string;
  name: string;
  category: CatalogCategory;
  model?: string;
  size: { w: number; d: number; h: number };
  color: string;
  /** Height follows the plan's wall height when placed (columns, pillars). */
  fullHeight?: boolean;
  /** Height reaches the next floor: wall height + slab (stairs). */
  toNextFloor?: boolean;
  /** Initial elevation above the floor, metres (e.g. radiators hang off the floor, a TV sits on its unit). */
  elevation?: number;
  /** Placed against the nearest wall, back (+y local) facing it. */
  wallMounted?: boolean;
  /**
   * Fraction of the footprint (w and d) the walker bumps into, for items whose footprint is mostly
   * empty at body height (a parasol is a pole under a wide canopy). Default 1.
   */
  solidFrac?: number;
  /** Small object: doesn't block movement and is knocked away when shot. */
  loose?: boolean;
  /** Leaves or cloth: only the solid part (solidFrac) stops bullets; 0 lets everything through. */
  soft?: boolean;
  /** Hangs or stands across a way: nobody goes through until a shot, a blow or a blast brings it down. */
  screen?: 'cloth' | 'glass';
  /** One bumps into each of its parts and not into the whole of it: there are ways through it, or a floor to stand on. */
  hollow?: boolean;
  /** Walked up: from the floor at its front to its height at the back, or over it (see BRIDGE). */
  slope?: 'ramp' | 'bridge';
  /** Climbed by its front, up to its height. */
  ladder?: boolean;
  /** Leaves thick enough to hide behind: they stop neither bodies nor bullets, only sight. */
  leafy?: boolean;
  /** It has wheels: whoever walks into it pushes it along. How heavy it is (1: an office chair). */
  wheels?: number;
  /** Stone, thick iron or something that leads somewhere: never breaks. */
  sturdy?: boolean;
}

const W = '#8a6a4a'; // wood
const WH = '#f5f3ef'; // white
const GR = '#5b6b7a'; // upholstery

export const CATALOG: CatalogItem[] = [
  // ---- Estructura e instalaciones ----
  { id: 'radiator', name: 'Radiador', category: 'estructura', size: { w: 0.8, d: 0.1, h: 0.6 }, color: '#f1f1ef', elevation: 0.12, wallMounted: true },
  { id: 'column-square', name: 'Columna cuadrada', category: 'estructura', size: { w: 0.3, d: 0.3, h: 2.5 }, color: '#d9d6d0', fullHeight: true },
  { id: 'column-round', name: 'Columna redonda', category: 'estructura', size: { w: 0.3, d: 0.3, h: 2.5 }, color: '#d9d6d0', fullHeight: true },
  { id: 'pillar', name: 'Pilar / bajante', category: 'estructura', size: { w: 0.2, d: 0.2, h: 2.5 }, color: '#cfccc6', fullHeight: true },
  { id: 'fireplace', name: 'Chimenea', category: 'estructura', size: { w: 1.2, d: 0.4, h: 1.1 }, color: '#bdb6ac', wallMounted: true },
  { id: 'stairs', name: 'Escalera', category: 'estructura', size: { w: 1.0, d: 3.2, h: 2.8 }, color: '#b9a588', toNextFloor: true },
  { id: 'spiral-stairs', name: 'Escalera de caracol', category: 'estructura', size: { w: 1.6, d: 1.6, h: 2.8 }, color: '#4a4d52', toNextFloor: true },
  { id: 'air-conditioner', name: 'Aire acondicionado', category: 'estructura', size: { w: 0.85, d: 0.25, h: 0.3 }, color: '#f4f4f2', elevation: 2.05, wallMounted: true },
  { id: 'boiler', name: 'Caldera / termo', category: 'estructura', size: { w: 0.45, d: 0.35, h: 0.75 }, color: '#eceeef', elevation: 1.3, wallMounted: true },
  // ---- Salón / comedor ----
  { id: 'sofa', name: 'Sofá', category: 'salon', size: { w: 2.0, d: 0.9, h: 0.85 }, color: GR },
  { id: 'sofa-chaise', name: 'Sofá chaise longue', category: 'salon', size: { w: 2.6, d: 1.6, h: 0.85 }, color: GR },
  { id: 'armchair', name: 'Sillón', category: 'salon', size: { w: 0.85, d: 0.85, h: 0.85 }, color: GR },
  { id: 'coffee-table', name: 'Mesa de centro', category: 'salon', size: { w: 1.1, d: 0.6, h: 0.42 }, color: W },
  { id: 'tv-unit', name: 'Mueble TV', category: 'salon', size: { w: 1.8, d: 0.4, h: 0.5 }, color: '#3c3c3c' },
  { id: 'tv', name: 'Televisor', category: 'salon', size: { w: 1.25, d: 0.25, h: 0.78 }, color: '#16171a', elevation: 0.5 },
  { id: 'dining-table', name: 'Mesa de comedor', category: 'salon', size: { w: 1.6, d: 0.9, h: 0.75 }, color: W },
  { id: 'round-table', name: 'Mesa redonda', category: 'salon', size: { w: 1.1, d: 1.1, h: 0.75 }, color: W },
  { id: 'chair', name: 'Silla', category: 'salon', size: { w: 0.45, d: 0.5, h: 0.9 }, color: W },
  { id: 'sideboard', name: 'Aparador', category: 'salon', size: { w: 1.6, d: 0.45, h: 0.8 }, color: '#9a7656' },
  { id: 'bookshelf', name: 'Estantería / librería', category: 'salon', size: { w: 1.0, d: 0.35, h: 1.9 }, color: '#b08a64' },
  // ---- Cocina ----
  { id: 'fridge', name: 'Frigorífico', category: 'cocina', size: { w: 0.6, d: 0.65, h: 1.85 }, color: '#e6e8ea' },
  { id: 'kitchen-counter', name: 'Encimera (muebles bajos)', category: 'cocina', size: { w: 2.4, d: 0.6, h: 0.9 }, color: '#d9d4cc' },
  { id: 'kitchen-sink', name: 'Fregadero', category: 'cocina', size: { w: 0.8, d: 0.6, h: 0.9 }, color: '#d9d4cc' },
  { id: 'cooktop', name: 'Placa de cocina', category: 'cocina', size: { w: 0.6, d: 0.52, h: 0.02 }, color: '#111214', elevation: 0.9 },
  { id: 'oven', name: 'Horno', category: 'cocina', size: { w: 0.6, d: 0.6, h: 0.9 }, color: '#2f2f2f' },
  { id: 'dishwasher', name: 'Lavavajillas', category: 'cocina', size: { w: 0.6, d: 0.6, h: 0.85 }, color: '#e9eaeb' },
  { id: 'microwave', name: 'Microondas', category: 'cocina', size: { w: 0.5, d: 0.38, h: 0.3 }, color: '#2a2b2e', elevation: 0.9 },
  { id: 'hood', name: 'Campana extractora', category: 'cocina', size: { w: 0.6, d: 0.5, h: 0.8 }, color: '#b9bcc0', elevation: 1.5, wallMounted: true },
  { id: 'wall-cabinet', name: 'Mueble alto', category: 'cocina', size: { w: 0.8, d: 0.35, h: 0.7 }, color: '#d9d4cc', elevation: 1.45, wallMounted: true },
  { id: 'tall-cabinet', name: 'Columna / despensa', category: 'cocina', size: { w: 0.6, d: 0.6, h: 2.1 }, color: '#d9d4cc' },
  { id: 'kitchen-island', name: 'Isla de cocina', category: 'cocina', size: { w: 1.8, d: 0.9, h: 0.9 }, color: '#d9d4cc' },
  { id: 'bar-stool', name: 'Taburete alto', category: 'cocina', size: { w: 0.4, d: 0.4, h: 0.75 }, color: '#3c3c3c' },
  { id: 'coffee-maker', name: 'Cafetera', category: 'cocina', size: { w: 0.2, d: 0.28, h: 0.35 }, color: '#2b2b2d', elevation: 0.9, loose: true },
  { id: 'toaster', name: 'Tostadora', category: 'cocina', size: { w: 0.28, d: 0.17, h: 0.2 }, color: '#c9ccd0', elevation: 0.9, loose: true },
  // ---- Dormitorio ----
  { id: 'bed-double', name: 'Cama doble', category: 'dormitorio', size: { w: 1.6, d: 2.0, h: 0.55 }, color: '#c8b8a6' },
  { id: 'bed-single', name: 'Cama individual', category: 'dormitorio', size: { w: 0.9, d: 1.9, h: 0.5 }, color: '#c8b8a6' },
  { id: 'nightstand', name: 'Mesilla de noche', category: 'dormitorio', size: { w: 0.45, d: 0.4, h: 0.5 }, color: '#a0785a' },
  { id: 'table-lamp', name: 'Lámpara de mesilla', category: 'dormitorio', size: { w: 0.28, d: 0.28, h: 0.45 }, color: '#efe3cf', elevation: 0.5, loose: true },
  { id: 'wardrobe', name: 'Armario', category: 'dormitorio', size: { w: 1.2, d: 0.6, h: 2.1 }, color: '#a0785a' },
  { id: 'dresser', name: 'Cómoda', category: 'dormitorio', size: { w: 1.0, d: 0.5, h: 0.85 }, color: '#a0785a' },
  { id: 'floor-mirror', name: 'Espejo de pie', category: 'dormitorio', size: { w: 0.5, d: 0.05, h: 1.6 }, color: '#c9b79c', wallMounted: true },
  { id: 'vanity-table', name: 'Tocador', category: 'dormitorio', size: { w: 1.0, d: 0.45, h: 0.75 }, color: WH },
  // ---- Baño ----
  { id: 'toilet', name: 'Inodoro', category: 'baño', size: { w: 0.4, d: 0.7, h: 0.8 }, color: '#ffffff' },
  { id: 'bidet', name: 'Bidé', category: 'baño', size: { w: 0.38, d: 0.55, h: 0.4 }, color: '#ffffff' },
  { id: 'sink', name: 'Lavabo', category: 'baño', size: { w: 0.6, d: 0.45, h: 0.85 }, color: '#ffffff' },
  { id: 'vanity', name: 'Mueble de lavabo', category: 'baño', size: { w: 0.8, d: 0.46, h: 0.85 }, color: '#b9a58c' },
  { id: 'shower', name: 'Plato de ducha', category: 'baño', size: { w: 0.9, d: 0.9, h: 0.1 }, color: '#dfe7ec' },
  { id: 'shower-screen', name: 'Mampara', category: 'baño', size: { w: 0.9, d: 0.04, h: 1.95 }, color: '#bcd7e8' },
  { id: 'bathtub', name: 'Bañera', category: 'baño', size: { w: 1.7, d: 0.75, h: 0.55 }, color: '#ffffff' },
  { id: 'towel-radiator', name: 'Radiador de baño (toallero)', category: 'baño', size: { w: 0.5, d: 0.1, h: 1.2 }, color: '#e8e9ea', elevation: 0.3, wallMounted: true },
  { id: 'towel-rail', name: 'Toallero de barra', category: 'baño', size: { w: 0.6, d: 0.1, h: 0.08 }, color: '#c9ccd0', elevation: 1.1, wallMounted: true },
  { id: 'bath-mirror', name: 'Espejo de baño', category: 'baño', size: { w: 0.7, d: 0.03, h: 0.8 }, color: '#d7dde2', elevation: 1.05, wallMounted: true },
  { id: 'toilet-paper', name: 'Portarrollos', category: 'baño', size: { w: 0.16, d: 0.1, h: 0.12 }, color: '#c9ccd0', elevation: 0.7, wallMounted: true },
  { id: 'toilet-brush', name: 'Escobilla', category: 'baño', size: { w: 0.12, d: 0.12, h: 0.38 }, color: '#e8e9ea', loose: true },
  { id: 'bath-mat', name: 'Alfombrilla de baño', category: 'baño', size: { w: 0.7, d: 0.45, h: 0.015 }, color: '#8fa9b8' },
  // ---- Recibidor ----
  { id: 'coat-rack', name: 'Perchero', category: 'recibidor', size: { w: 0.45, d: 0.45, h: 1.8 }, color: '#6b4f3a' },
  { id: 'wall-hooks', name: 'Colgador de pared', category: 'recibidor', size: { w: 0.7, d: 0.08, h: 0.14 }, color: '#6b4f3a', elevation: 1.6, wallMounted: true },
  { id: 'shoe-cabinet', name: 'Zapatero', category: 'recibidor', size: { w: 0.8, d: 0.3, h: 1.0 }, color: WH },
  { id: 'console', name: 'Consola / mesa auxiliar', category: 'recibidor', size: { w: 1.0, d: 0.35, h: 0.8 }, color: W },
  { id: 'umbrella-stand', name: 'Paragüero', category: 'recibidor', size: { w: 0.25, d: 0.25, h: 0.5 }, color: '#3c3c3c' },
  { id: 'bench', name: 'Banco / taburete', category: 'recibidor', size: { w: 1.0, d: 0.38, h: 0.45 }, color: W },
  { id: 'doormat', name: 'Felpudo', category: 'recibidor', size: { w: 0.6, d: 0.4, h: 0.015 }, color: '#8b6b45' },
  // ---- Despacho ----
  { id: 'desk', name: 'Escritorio', category: 'oficina', size: { w: 1.4, d: 0.7, h: 0.75 }, color: W },
  { id: 'office-chair', name: 'Silla de oficina', category: 'oficina', size: { w: 0.62, d: 0.62, h: 1.1 }, color: '#2b2d31', wheels: 1 },
  { id: 'monitor', name: 'Monitor', category: 'oficina', size: { w: 0.62, d: 0.2, h: 0.45 }, color: '#16171a', elevation: 0.75 },
  { id: 'laptop', name: 'Ordenador portátil', category: 'oficina', size: { w: 0.34, d: 0.24, h: 0.22 }, color: '#a9adb3', elevation: 0.75, loose: true },
  { id: 'desktop-pc', name: 'Torre de ordenador', category: 'oficina', size: { w: 0.2, d: 0.45, h: 0.45 }, color: '#1e1f22' },
  { id: 'desk-lamp', name: 'Flexo', category: 'oficina', size: { w: 0.18, d: 0.35, h: 0.45 }, color: '#2b2d31', elevation: 0.75, loose: true },
  { id: 'filing-cabinet', name: 'Archivador', category: 'oficina', size: { w: 0.45, d: 0.6, h: 1.0 }, color: '#8d939a' },
  { id: 'bin', name: 'Papelera', category: 'oficina', size: { w: 0.28, d: 0.28, h: 0.35 }, color: '#3c3c3c', loose: true },
  // ---- Infantil / juvenil ----
  { id: 'bunk-bed', name: 'Litera', category: 'infantil', size: { w: 0.95, d: 2.0, h: 1.6 }, color: '#d8c3a5' },
  { id: 'crib', name: 'Cuna', category: 'infantil', size: { w: 0.66, d: 1.26, h: 0.95 }, color: WH },
  { id: 'kids-desk', name: 'Escritorio infantil', category: 'infantil', size: { w: 1.0, d: 0.55, h: 0.6 }, color: '#e9d8b4' },
  { id: 'kids-chair', name: 'Silla infantil', category: 'infantil', size: { w: 0.35, d: 0.35, h: 0.6 }, color: '#e07a5f' },
  { id: 'toy-chest', name: 'Baúl de juguetes', category: 'infantil', size: { w: 0.8, d: 0.45, h: 0.5 }, color: '#81b29a' },
  { id: 'play-mat', name: 'Alfombra de juegos', category: 'infantil', size: { w: 1.5, d: 1.5, h: 0.015 }, color: '#f2cc8f' },
  { id: 'corkboard', name: 'Pizarra / corcho', category: 'infantil', size: { w: 0.9, d: 0.03, h: 0.6 }, color: '#c49a6c', elevation: 1.0, wallMounted: true },
  { id: 'teddy', name: 'Peluche', category: 'infantil', size: { w: 0.32, d: 0.25, h: 0.38 }, color: '#a47551', loose: true },
  // ---- Terraza y jardín ----
  { id: 'outdoor-table', name: 'Mesa de exterior', category: 'exterior', size: { w: 1.2, d: 0.8, h: 0.74 }, color: '#a9a39a' },
  { id: 'outdoor-chair', name: 'Sillón de jardín', category: 'exterior', size: { w: 0.6, d: 0.6, h: 0.85 }, color: '#6d6a65' },
  { id: 'outdoor-sofa', name: 'Sofá de exterior', category: 'exterior', size: { w: 1.8, d: 0.8, h: 0.7 }, color: '#8c8379' },
  { id: 'lounger', name: 'Tumbona', category: 'exterior', size: { w: 0.65, d: 1.95, h: 0.8 }, color: '#d6cdbf' },
  { id: 'parasol', name: 'Sombrilla', category: 'exterior', size: { w: 2.4, d: 2.4, h: 2.4 }, color: '#e8dcc6', solidFrac: 0.1, soft: true },
  { id: 'awning', name: 'Toldo', category: 'exterior', size: { w: 3.0, d: 2.0, h: 0.35 }, color: '#c7553b', elevation: 2.1, wallMounted: true },
  { id: 'planter', name: 'Maceta con planta', category: 'exterior', size: { w: 0.5, d: 0.5, h: 1.1 }, color: '#b5643c' },
  { id: 'planter-box', name: 'Jardinera', category: 'exterior', size: { w: 1.2, d: 0.4, h: 0.6 }, color: '#7a6a58' },
  { id: 'tree', name: 'Árbol', category: 'exterior', size: { w: 2.5, d: 2.5, h: 4.0 }, color: '#4f7a3a', solidFrac: 0.12, soft: true },
  { id: 'clothes-airer', name: 'Tendedero plegable', category: 'exterior', size: { w: 1.5, d: 0.6, h: 1.0 }, color: '#c9ccd0' },
  { id: 'bbq', name: 'Barbacoa', category: 'exterior', size: { w: 1.1, d: 0.6, h: 1.1 }, color: '#2b2b2d' },
  { id: 'garden-hose', name: 'Manguera (enrollador)', category: 'exterior', size: { w: 0.45, d: 0.3, h: 0.5 }, color: '#3f7f4a' },
  { id: 'outdoor-rug', name: 'Alfombra de exterior', category: 'exterior', size: { w: 2.0, d: 1.4, h: 0.01 }, color: '#7d8a8c' },
  { id: 'string-lights', name: 'Guirnalda de luces', category: 'exterior', size: { w: 3.0, d: 0.05, h: 0.2 }, color: '#ffe6a8', elevation: 2.2, wallMounted: true, solidFrac: 0, soft: true },
  // ---- Lavadero ----
  { id: 'washer', name: 'Lavadora', category: 'lavadero', size: { w: 0.6, d: 0.6, h: 0.85 }, color: '#f2f2f2' },
  { id: 'dryer', name: 'Secadora', category: 'lavadero', size: { w: 0.6, d: 0.6, h: 0.85 }, color: '#f2f2f2' },
  { id: 'utility-sink', name: 'Pila de lavar', category: 'lavadero', size: { w: 0.6, d: 0.5, h: 0.85 }, color: '#e9eaeb' },
  { id: 'laundry-basket', name: 'Cesto de la ropa', category: 'lavadero', size: { w: 0.45, d: 0.35, h: 0.55 }, color: '#c8b48a' },
  { id: 'ironing-board', name: 'Tabla de planchar', category: 'lavadero', size: { w: 1.25, d: 0.38, h: 0.9 }, color: '#9fb6c8' },
  { id: 'cleaning-cabinet', name: 'Armario de limpieza', category: 'lavadero', size: { w: 0.6, d: 0.4, h: 1.9 }, color: WH },
  { id: 'mop-bucket', name: 'Fregona y cubo', category: 'lavadero', size: { w: 0.4, d: 0.3, h: 1.25 }, color: '#3a7bd5' },
  // ---- Trastero y garaje ----
  { id: 'metal-shelf', name: 'Estantería metálica', category: 'trastero', size: { w: 1.0, d: 0.4, h: 1.8 }, color: '#7d848c' },
  { id: 'storage-box', name: 'Caja de almacenaje', category: 'trastero', size: { w: 0.6, d: 0.4, h: 0.35 }, color: '#d6dde3', loose: true },
  { id: 'workbench', name: 'Banco de trabajo', category: 'trastero', size: { w: 1.5, d: 0.6, h: 0.9 }, color: '#a07c56' },
  { id: 'toolbox', name: 'Caja de herramientas', category: 'trastero', size: { w: 0.5, d: 0.25, h: 0.25 }, color: '#c0392b', loose: true },
  { id: 'ladder', name: 'Escalera plegable', category: 'trastero', size: { w: 0.45, d: 0.7, h: 1.5 }, color: '#b8bcc2' },
  { id: 'bicycle', name: 'Bicicleta', category: 'trastero', size: { w: 1.75, d: 0.55, h: 1.05 }, color: '#2f6fb0' },
  { id: 'scooter', name: 'Patinete', category: 'trastero', size: { w: 1.1, d: 0.45, h: 1.2 }, color: '#2b2d31' },
  { id: 'suitcase', name: 'Maleta', category: 'trastero', size: { w: 0.45, d: 0.28, h: 0.7 }, color: '#34495e' },
  { id: 'vacuum', name: 'Aspiradora', category: 'trastero', size: { w: 0.28, d: 0.25, h: 1.15 }, color: '#7b5ea7' },
  { id: 'tires', name: 'Neumáticos', category: 'trastero', size: { w: 0.65, d: 0.65, h: 0.8 }, color: '#1c1c1e' },
  { id: 'car', name: 'Coche', category: 'trastero', size: { w: 1.8, d: 4.3, h: 1.5 }, color: '#8a1c1c' },
  { id: 'christmas-tree', name: 'Árbol de Navidad', category: 'trastero', size: { w: 1.0, d: 1.0, h: 1.8 }, color: '#2f6b3a', solidFrac: 0.5, soft: true },
  // ---- Decoración ----
  { id: 'rug', name: 'Alfombra', category: 'decoracion', size: { w: 2.0, d: 1.4, h: 0.01 }, color: '#a36b4f' },
  { id: 'round-rug', name: 'Alfombra redonda', category: 'decoracion', size: { w: 1.6, d: 1.6, h: 0.01 }, color: '#7c8f9e' },
  { id: 'plant', name: 'Planta de interior', category: 'decoracion', size: { w: 0.45, d: 0.45, h: 1.2 }, color: '#4f7a3a', solidFrac: 0.6, soft: true },
  { id: 'curtains', name: 'Cortinas / estores', category: 'decoracion', size: { w: 1.6, d: 0.12, h: 2.4 }, color: '#e6dccb', wallMounted: true, solidFrac: 0, soft: true, screen: 'cloth' },
  { id: 'wall-art', name: 'Cuadro / lámina', category: 'decoracion', size: { w: 0.7, d: 0.03, h: 0.5 }, color: '#c98c5a', elevation: 1.3, wallMounted: true },
  { id: 'wall-mirror', name: 'Espejo de pared', category: 'decoracion', size: { w: 0.6, d: 0.03, h: 0.9 }, color: '#c9b79c', elevation: 1.0, wallMounted: true },
  { id: 'cushions', name: 'Cojines', category: 'decoracion', size: { w: 0.45, d: 0.45, h: 0.15 }, color: '#d9a441', elevation: 0.45, loose: true },
  { id: 'wall-shelf', name: 'Estante de pared', category: 'decoracion', size: { w: 0.9, d: 0.22, h: 0.04 }, color: W, elevation: 1.4, wallMounted: true },
  // ---- Objetos del juego (objects.ts) ----
  ...GAME_OBJECTS,
  ...THEMED_OBJECTS,
  ...PLACE_OBJECTS,
];

/** Initial size and elevation of a catalog item for a plan (full-height items follow the wall height). */
export function catalogPlacement(item: CatalogItem, wallHeight: number): { size: { w: number; d: number; h: number }; elevation: number } {
  return {
    size: { ...item.size, h: item.fullHeight ? wallHeight : item.toNextFloor ? wallHeight + SLAB_THICKNESS : item.size.h },
    elevation: item.elevation ?? 0,
  };
}

export const catalogById = (id: string) => CATALOG.find((c) => c.id === id);

/** Lower-case without accents, for search boxes ("bano" finds "Baño"). */
export const normalizeText = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/**
 * Floor finishes, referenced by Room.floorMaterial.id. The 3D editor renders them as
 * procedural textures (no image assets needed); `color` is the base tint and the 2D fallback.
 */
export interface FloorType {
  id: string;
  name: string;
  pattern: 'planks' | 'herringbone' | 'tiles' | 'marble' | 'concrete' | 'carpet' | 'hexagon' | 'grass' | 'gravel';
  /** Meant for terraces and patios (listed first for outdoor rooms). */
  outdoor?: boolean;
  color: string;
  /** Pattern repeat in metres (plank width, tile size…). */
  unit: number;
}

export const FLOOR_TYPES: FloorType[] = [
  { id: 'parquet-oak', name: 'Parquet roble', pattern: 'planks', color: '#c49a6c', unit: 0.2 },
  { id: 'parquet-walnut', name: 'Parquet nogal', pattern: 'planks', color: '#7a5233', unit: 0.2 },
  { id: 'herringbone', name: 'Espiga', pattern: 'herringbone', color: '#b88a5a', unit: 0.1 },
  { id: 'tile-white', name: 'Baldosa blanca', pattern: 'tiles', color: '#e9e7e2', unit: 0.6 },
  { id: 'tile-grey', name: 'Baldosa gris', pattern: 'tiles', color: '#9a9b9d', unit: 0.6 },
  { id: 'hydraulic', name: 'Hidráulico', pattern: 'hexagon', color: '#7d9aa6', unit: 0.2 },
  { id: 'marble', name: 'Mármol', pattern: 'marble', color: '#efece6', unit: 1.2 },
  { id: 'concrete', name: 'Microcemento', pattern: 'concrete', color: '#a9a6a1', unit: 2 },
  { id: 'carpet', name: 'Moqueta', pattern: 'carpet', color: '#6f7480', unit: 1 },
  { id: 'outdoor-tile', name: 'Gres de exterior', pattern: 'tiles', color: '#b98f6e', unit: 0.45, outdoor: true },
  { id: 'deck', name: 'Tarima exterior', pattern: 'planks', color: '#8d6748', unit: 0.14, outdoor: true },
  { id: 'paving', name: 'Adoquín', pattern: 'tiles', color: '#8f8a83', unit: 0.2, outdoor: true },
  { id: 'grass', name: 'Césped', pattern: 'grass', color: '#5f8a3e', unit: 1, outdoor: true },
  { id: 'gravel', name: 'Grava', pattern: 'gravel', color: '#b5ab9b', unit: 1, outdoor: true },
  { id: 'moon-dust', name: 'Polvo lunar', pattern: 'gravel', color: '#918f8c', unit: 1, outdoor: true },
];

export const floorTypeById = (id: string | undefined) => FLOOR_TYPES.find((f) => f.id === id);

/**
 * Wall finishes, referenced by WallEdge.materialLeft/materialRight.id (one per face). Rendered as
 * procedural textures in 3D; `color` is the base tint (the face's `color`, if set, replaces it)
 * and the 2D / no-texture fallback. Repeat sizes are real-world metres along the wall.
 */
export interface WallFinish {
  id: string;
  name: string;
  pattern:
    | 'brick'
    | 'stone'
    | 'ashlar'
    | 'boards-h'
    | 'boards-v'
    | 'render'
    | 'concrete'
    | 'tiles'
    | 'metro'
    | 'metal'
    | 'slate'
    | 'stucco';
  color: string;
  /** Joint/mortar colour (bricks, stones, tiles) or groove shade. */
  joint: string;
  /** Size of one pattern unit in metres: [along, up] (brick + joint, board width, tile…). */
  unit: [number, number];
  /** Suits outside faces (façades, garden walls) / inside faces (rooms). */
  exterior: boolean;
  interior: boolean;
}

export const WALL_FINISHES: WallFinish[] = [
  { id: 'brick', name: 'Ladrillo visto', pattern: 'brick', color: '#a4553a', joint: '#cfc4b4', unit: [0.25, 0.065], exterior: true, interior: true },
  { id: 'brick-light', name: 'Ladrillo claro', pattern: 'brick', color: '#c9a27a', joint: '#e2dccf', unit: [0.25, 0.065], exterior: true, interior: true },
  { id: 'brick-painted', name: 'Ladrillo pintado', pattern: 'brick', color: '#ebe8e1', joint: '#d6d2c8', unit: [0.25, 0.065], exterior: true, interior: true },
  { id: 'stone', name: 'Mampostería de piedra', pattern: 'stone', color: '#9c9184', joint: '#6e665c', unit: [0.9, 0.6], exterior: true, interior: true },
  { id: 'ashlar', name: 'Sillería', pattern: 'ashlar', color: '#c8b796', joint: '#a8997c', unit: [0.6, 0.3], exterior: true, interior: false },
  { id: 'wood-h', name: 'Lamas de madera horizontales', pattern: 'boards-h', color: '#9a6b45', joint: '#4a3423', unit: [2.4, 0.14], exterior: true, interior: true },
  { id: 'wood-v', name: 'Lamas de madera verticales', pattern: 'boards-v', color: '#b0865b', joint: '#5a4029', unit: [0.12, 2.4], exterior: true, interior: true },
  { id: 'render', name: 'Monocapa', pattern: 'render', color: '#e4dccd', joint: '#cfc6b5', unit: [1, 1], exterior: true, interior: false },
  { id: 'stucco', name: 'Estuco / gotelé', pattern: 'stucco', color: '#eeeae2', joint: '#d4cfc4', unit: [0.5, 0.5], exterior: false, interior: true },
  { id: 'concrete', name: 'Hormigón visto', pattern: 'concrete', color: '#a6a39d', joint: '#8d8a84', unit: [1.2, 0.6], exterior: true, interior: true },
  { id: 'tile-white', name: 'Azulejo blanco', pattern: 'tiles', color: '#f1f0ec', joint: '#c9c7c1', unit: [0.2, 0.2], exterior: false, interior: true },
  { id: 'tile-metro', name: 'Azulejo metro', pattern: 'metro', color: '#e8ebe9', joint: '#b9bdbb', unit: [0.15, 0.075], exterior: false, interior: true },
  { id: 'tile-green', name: 'Azulejo verde', pattern: 'tiles', color: '#6f9a86', joint: '#dcdcd4', unit: [0.15, 0.15], exterior: false, interior: true },
  { id: 'metal', name: 'Panel metálico', pattern: 'metal', color: '#5d6266', joint: '#3e4245', unit: [0.5, 1], exterior: true, interior: false },
  { id: 'slate', name: 'Pizarra', pattern: 'slate', color: '#4b4f55', joint: '#2f3236', unit: [0.3, 0.2], exterior: true, interior: true },
];

export const wallFinishById = (id: string | undefined) => (id ? WALL_FINISHES.find((f) => f.id === id) : undefined);

/**
 * Skirting boards, referenced by Room.skirting.id ('none': no skirting). A room without a
 * `skirting` gets DEFAULT_SKIRTING. `finish` names the 3D builder's material; `matchFloor`
 * boards take the room's floor colour (ceramic skirting cut from the floor tiles).
 */
export interface SkirtingType {
  id: string;
  name: string;
  finish: 'lacquer' | 'wood' | 'ceramic' | 'metal' | 'stone';
  color: string;
  /** Default height and thickness, metres. */
  height: number;
  thick: number;
  /** Stepped top edge (classic moulded board) instead of a flat one. */
  moulded?: boolean;
  matchFloor?: boolean;
}

export const SKIRTING_NONE = 'none';
export const DEFAULT_SKIRTING = 'lacquer-white';
export const SKIRTING_HEIGHT_RANGE = [0.03, 0.3] as const;

export const SKIRTING_TYPES: SkirtingType[] = [
  { id: 'lacquer-white', name: 'Lacado blanco', finish: 'lacquer', color: '#ece7de', height: 0.08, thick: 0.015 },
  { id: 'lacquer-moulded', name: 'Lacado moldurado', finish: 'lacquer', color: '#ece7de', height: 0.12, thick: 0.018, moulded: true },
  { id: 'oak', name: 'Madera de roble', finish: 'wood', color: '#b08a5e', height: 0.08, thick: 0.015 },
  { id: 'walnut', name: 'Madera de nogal', finish: 'wood', color: '#6e4a2f', height: 0.08, thick: 0.015 },
  { id: 'ceramic', name: 'Cerámico (a juego con el suelo)', finish: 'ceramic', color: '#cfcac2', height: 0.08, thick: 0.01, matchFloor: true },
  { id: 'marble', name: 'Mármol', finish: 'stone', color: '#ece8e1', height: 0.07, thick: 0.015 },
  { id: 'aluminium', name: 'Aluminio', finish: 'metal', color: '#c4c8cc', height: 0.06, thick: 0.01 },
];

export const skirtingTypeById = (id: string | undefined) => SKIRTING_TYPES.find((s) => s.id === id);

/** What a room's skirting resolves to (null: none — outdoors, or chosen so). */
export function resolveSkirting(room: {
  kind?: string;
  skirting?: { id?: string; color?: string; height?: number };
  floorMaterial?: { id?: string; color?: string };
}): { type: SkirtingType; color: string; height: number; thick: number } | null {
  if (room.kind === 'terrace' || room.kind === 'patio') return null;
  const s = room.skirting;
  if (s?.id === SKIRTING_NONE) return null;
  const type = skirtingTypeById(s?.id) ?? skirtingTypeById(DEFAULT_SKIRTING)!;
  const floorColor = room.floorMaterial?.color ?? floorTypeById(room.floorMaterial?.id)?.color;
  const color = s?.color ?? (type.matchFloor && floorColor ? floorColor : type.color);
  const [lo, hi] = SKIRTING_HEIGHT_RANGE;
  const height = Math.min(hi, Math.max(lo, s?.height ?? type.height));
  return { type, color, height, thick: type.thick };
}
