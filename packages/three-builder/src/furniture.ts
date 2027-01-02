import { catalogById, type FurnitureItem } from '@wts/core';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { OBJECT_MODELS } from './objects';
import { PLACE_MODELS } from './places';
import { THEMED_MODELS } from './themed';
import { finishMaterial, finishTile, isHighDetail, metricUVs, type Finish } from './finish';
import {
  BoxGeometry,
  CatmullRomCurve3,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DataTexture,
  LinearFilter,
  MeshBasicMaterial,
  PlaneGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector3,
  type BufferGeometry,
  type Material,
  type Object3D,
} from 'three';

/** The things of themed.ts need this file loaded first: whoever wants something of it takes it from here. */
export { water } from './themed';

/**
 * Furniture is modelled procedurally in a unit box (x ∈ [-.5,.5], y ∈ [0,1], z ∈ [-.5,.5];
 * back = -z, front = +z) and scaled to the item size: w → x, h → y, d → z.
 * `rotationY` is the counter-clockwise angle in the plan (= three.js rotation about +Y).
 */

type Box = [x0: number, x1: number, y0: number, y1: number, z0: number, z1: number];
type Vec = [x: number, y: number, z: number];
type Size = { w: number; h: number; d: number };
/** A colour (a fresh MeshStandardMaterial is made) or a ready material (glass, mirror, glow...). */
type Paint = string | Material;

export type ModelResolver = (item: FurnitureItem) => Object3D | null;
let resolver: ModelResolver | null = null;
/** Hook to replace procedural models with loaded GLBs (must return a unit-size model, see above). */
export function setFurnitureModelResolver(fn: ModelResolver | null) {
  resolver = fn;
}

/** shade() results → the colour they were derived from (HD: a shade of the body keeps its finish). */
const shadeBase = new Map<string, string>();
export function shade(hex: string, f: number): string {
  const c = new Color(hex);
  const out = '#' + (f >= 0 ? c.lerp(new Color('#ffffff'), f) : c.lerp(new Color('#000000'), -f)).getHexString();
  if (shadeBase.size < 4096) shadeBase.set(out, shadeBase.get(hex.toLowerCase()) ?? hex.toLowerCase());
  return out;
}

const paint = (p: Paint, roughness: number): Material => (typeof p === 'string' ? new MeshStandardMaterial({ color: p, roughness }) : p);
const UP = new Vector3(0, 1, 0);

/** Transparent glass (shower screens, carafes...). */
export const glass = (color = '#bcd7e8', opacity = 0.3) =>
  new MeshStandardMaterial({ color, transparent: true, opacity, depthWrite: false, roughness: 0.05, metalness: 0.1 });
/** Reflective-looking mirror surface. */
const mirror = () => new MeshStandardMaterial({ color: '#d4dee6', metalness: 0.9, roughness: 0.05 });
/** Self-lit surface (bulbs, lamp shades, displays). */
export const glow = (color: string, intensity = 1) => new MeshStandardMaterial({ color, emissive: color, emissiveIntensity: intensity, roughness: 0.4 });
/** Dark tinted car/appliance glass (opaque). */
const tint = () => new MeshStandardMaterial({ color: '#1d2630', roughness: 0.1, metalness: 0.4 });

/** HD: what the item's own colour (and its shades) is made of; other parts follow their colour. */
interface HdContext {
  body: Finish;
  color: string;
}

export class Builder {
  group = new Group();
  /** Segments for round parts: more in HD. */
  private seg: number;
  constructor(
    readonly s: Size = { w: 1, h: 1, d: 1 },
    private hd: HdContext | null = null,
  ) {
    this.seg = hd ? 2 : 1;
  }
  box([x0, x1, y0, y1, z0, z1]: Box, color: Paint, roughness = 0.8) {
    const at: Vec = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2];
    if (!this.hd) return this.mesh(new BoxGeometry(x1 - x0, y1 - y0, z1 - z0), paint(color, roughness), at);
    // HD: rounded edges, modelled in metres (so the rounding stays round under the item scale).
    const { w, h, d } = this.s;
    const dims: Vec = [(x1 - x0) * w, (y1 - y0) * h, (z1 - z0) * d];
    const thin = Math.min(...dims);
    const radius = Math.min(0.012, thin * 0.22);
    const geo = radius >= 0.0015 ? new RoundedBoxGeometry(dims[0], dims[1], dims[2], 2, radius) : new BoxGeometry(...dims);
    const mat = this.paint(color, roughness);
    const grain = dims.indexOf(Math.max(...dims)) as 0 | 1 | 2;
    this.uvs(geo, mat, [1, 1, 1], grain, [at[0] * w, at[1] * h, at[2] * d]);
    geo.scale(1 / Math.max(w, 1e-6), 1 / Math.max(h, 1e-6), 1 / Math.max(d, 1e-6));
    return this.mesh(geo, mat, at);
  }
  /** Vertical cylinder (frustum when rTop is given); r is the bottom radius. */
  cyl(x: number, z: number, r: number, y0: number, y1: number, color: Paint, rTop = r) {
    return this.mesh(new CylinderGeometry(rTop, r, y1 - y0, 20 * this.seg), this.paint(color, 0.6), [x, (y0 + y1) / 2, z]);
  }
  cone(x: number, z: number, r: number, y0: number, y1: number, color: Paint, segments = 20) {
    return this.mesh(new ConeGeometry(r, y1 - y0, segments * this.seg), this.paint(color, 0.7), [x, (y0 + y1) / 2, z]);
  }
  sphere(x: number, y: number, z: number, r: number, color: Paint) {
    return this.mesh(new SphereGeometry(r, 16 * this.seg, 12 * this.seg), this.paint(color, 0.8), [x, y, z]);
  }
  /** Cylinder of radius r between two points (bars, tubes, legs). */
  rod(a: Vec, c: Vec, r: number, color: Paint) {
    return this.oriented(new CylinderGeometry(r, r, 1, 10 * this.seg), a, c, color, 0.5);
  }
  /** Box between two points: length along a→c, `width` along x (for a→c in the y-z plane), thickness across. */
  beam(a: Vec, c: Vec, width: number, thick: number, color: Paint, roughness = 0.8) {
    return this.oriented(new BoxGeometry(width, 1, thick), a, c, color, roughness);
  }
  private oriented(geo: BufferGeometry, a: Vec, c: Vec, color: Paint, roughness: number) {
    const A = new Vector3(...a);
    const dir = new Vector3(...c).sub(A);
    const m = this.mesh(geo.scale(1, dir.length(), 1), this.paint(color, roughness), [0, 0, 0]);
    m.position.copy(A).addScaledVector(dir, 0.5);
    m.quaternion.setFromUnitVectors(UP, dir.normalize());
    return m;
  }
  /** Geometry given in metres (kept undistorted by the item scale): wheels, bulbs... */
  metric(geo: BufferGeometry, color: Paint, at: Vec, roughness = 0.6) {
    const mat = this.paint(color, roughness);
    this.uvs(geo, mat, [1, 1, 1]);
    const m = this.mesh(geo, mat, at);
    const k = (v: number) => 1 / Math.max(v, 1e-6);
    m.scale.set(k(this.s.w), k(this.s.h), k(this.s.d));
    return m;
  }
  /** Wheel in metres (radius r, width t) with its axle along x or z. */
  wheel(at: Vec, r: number, t: number, color: Paint, axis: 'x' | 'z') {
    const g = new CylinderGeometry(r, r, t, 24 * this.seg);
    return this.metric(axis === 'x' ? g.rotateZ(Math.PI / 2) : g.rotateX(Math.PI / 2), color, at, 0.85);
  }
  mesh(geo: BufferGeometry, material: Paint, [x, y, z]: Vec) {
    const mat = this.paint(material, 0.8);
    // Unit-box geometry: metres = units × item size (box() and metric() set their own UVs).
    if (this.hd && !geo.userData.metricUV) this.uvs(geo, mat, [this.s.w, this.s.h, this.s.d]);
    const m = new Mesh(geo, mat);
    m.position.set(x, y, z);
    this.add(m);
    return m;
  }
  /** A colour becomes a material; in HD, a physically based finish chosen for the part. */
  paint(p: Paint, roughness: number): Material {
    if (!this.hd || typeof p !== 'string') return paint(p, roughness);
    return finishMaterial(partFinish(p, roughness, this.hd), p);
  }
  private uvs(geo: BufferGeometry, mat: Material, scale: Vec, grain?: 0 | 1 | 2, offset?: Vec) {
    const f = mat.userData.finish as Finish | undefined;
    if (!f || geo.userData.metricUV) return;
    metricUVs(geo, finishTile(f), scale, grain, offset);
    geo.userData.metricUV = true;
  }
  add(m: Mesh) {
    m.castShadow = true;
    m.receiveShadow = true;
    this.layer(m);
    this.group.add(m);
  }
  /**
   * Parts are often drawn flush on top of an earlier one (vent slats on the hood front, a display
   * on an appliance, handles on a door): coplanar faces that z-fight and flicker as the camera moves.
   * Each part is pulled a little towards the camera in depth, more the later it was added, so a
   * detail always wins over the body it sits on. The offset is a few depth-buffer steps: it only
   * decides between surfaces in the same plane, never between parts that are really apart. It mustn't
   * depend on the slope: a shelf seen edge-on would be pulled right through the wall behind it.
   */
  private layer(m: Mesh) {
    if (Array.isArray(m.material)) return;
    const k = this.group.children.length;
    let mat = m.material as Material;
    // A material shared by several parts would get the offset of the last one only.
    if (k > 0 && this.used.has(mat)) mat = m.material = mat.clone();
    this.used.add(mat);
    if (k === 0) return;
    mat.polygonOffset = true;
    mat.polygonOffsetFactor = 0;
    mat.polygonOffsetUnits = -2 * Math.min(k, 12);
  }
  private used = new Set<Material>();
}

const WOOD = '#8a6a4a';
const METAL = '#9aa1a8';
const DARK = '#1e1f22';
const WHITE = '#f5f3ef';
const SOIL = '#3b2a1e';
const LEAF = '#4f7a3a';
const BARK = '#6b4f3a';

/** HD: what each item's own colour is made of. Not listed: wood when the colour looks like wood, else painted. */
const BODY_FINISH: Record<string, Finish> = {
  ...Object.fromEntries(
    ['sofa', 'armchair', 'bed-double', 'bed-single', 'cushions', 'curtains', 'rug', 'round-rug', 'bath-mat', 'doormat', 'play-mat', 'outdoor-rug',
      'outdoor-sofa', 'teddy', 'lounger', 'parasol', 'awning', 'laundry-basket', 'ironing-board', 'office-chair', 'pouf', 'bean-bag'].map((id) => [id, 'fabric']),
  ),
  ...Object.fromEntries(['toilet', 'bidet', 'sink', 'bathtub', 'shower', 'utility-sink', 'table-lamp'].map((id) => [id, 'ceramic'])),
  ...Object.fromEntries(
    ['fridge', 'dishwasher', 'washer', 'dryer', 'oven', 'microwave', 'cooktop', 'coffee-maker', 'boiler', 'air-conditioner', 'radiator',
      'towel-radiator', 'monitor', 'tv', 'desktop-pc', 'bbq', 'car', 'bicycle', 'scooter', 'vacuum', 'toolbox', 'suitcase'].map((id) => [id, 'appliance']),
  ),
  ...Object.fromEntries(
    ['hood', 'toaster', 'towel-rail', 'toilet-paper', 'laptop', 'filing-cabinet', 'metal-shelf', 'ladder', 'clothes-airer', 'spiral-stairs',
      'umbrella-stand', 'desk-lamp', 'string-lights'].map((id) => [id, 'metal']),
  ),
  ...Object.fromEntries(['mop-bucket', 'bin', 'storage-box', 'toilet-brush', 'kids-chair', 'toy-chest', 'garden-hose', 'tires'].map((id) => [id, 'plastic'])),
  ...Object.fromEntries(['column-square', 'column-round', 'pillar', 'fireplace', 'planter', 'planter-box', 'outdoor-table'].map((id) => [id, 'stone'])),
  ...Object.fromEntries(['tree', 'plant', 'christmas-tree'].map((id) => [id, 'leaf'])),
  // Objects of the game (objects.ts).
  ...Object.fromEntries(['sneakers', 'backpack', 'cap', 'umbrella', 'sandbags'].map((id) => [id, 'fabric'])),
  ...Object.fromEntries(['boots', 'handbag'].map((id) => [id, 'leather'])),
  ...Object.fromEntries(['cardboard-boxes', 'pallet-goods', 'pizza-box', 'books', 'book-row'].map((id) => [id, 'plaster'])),
  ...Object.fromEntries(['mug', 'plate', 'vase'].map((id) => [id, 'ceramic'])),
  ...Object.fromEntries(['cooking-pot', 'frying-pan', 'pipes', 'paint-bucket'].map((id) => [id, 'metal'])),
  ...Object.fromEntries(['slippers', 'basketball', 'traffic-cone', 'headphones', 'keyboard', 'game-console', 'dumbbells'].map((id) => [id, 'plastic'])),
  ...Object.fromEntries(['can', 'radio', 'barrel', 'container', 'dumpster', 'generator', 'locker', 'vending-machine', 'fire-extinguisher', 'alarm-clock'].map((id) => [id, 'appliance'])),
  ...Object.fromEntries(['concrete-barrier'].map((id) => [id, 'stone'])),
  // Of some places (themed.ts).
  ...Object.fromEntries(['ramp', 'stone-bridge', 'rock-small', 'rock', 'boulder', 'fountain', 'gnome', 'pumpkin'].map((id) => [id, 'stone'])),
  ...Object.fromEntries(['bush', 'fern', 'tall-grass', 'bamboo', 'palm', 'jungle-tree', 'mangrove', 'cactus'].map((id) => [id, 'leaf'])),
  ...Object.fromEntries(['hay-bale', 'rope-coil', 'pram', 'camp-tent'].map((id) => [id, 'fabric'])),
  ...Object.fromEntries(['wall-ladder', 'anchor', 'bollard', 'shopping-cart', 'shelf-cart', 'cannon', 'cannonballs', 'armour', 'periscope', 'luggage-cart', 'trophy', 'street-lamp'].map((id) => [id, 'metal'])),
  ...Object.fromEntries(['motorbike', 'moped', 'hand-truck', 'wheelbarrow', 'ticket-machine', 'arcade', 'photocopier', 'water-cooler', 'torpedo', 'oxygen-tanks', 'typewriter', 'toy-robot'].map((id) => [id, 'appliance'])),
  ...Object.fromEntries(['teapot'].map((id) => [id, 'ceramic'])),
  // Of a railway, a park, a village and a hangar (places.ts).
  ...Object.fromEntries(['rails', 'well', 'bandstand', 'pergola', 'sandpit', 'gable-roof', 'arena-floor', 'dirt-track', 'rock-shelter'].map((id) => [id, 'stone'])),
  ...Object.fromEntries(['topiary', 'flower-bed', 'corn'].map((id) => [id, 'leaf'])),
  ...Object.fromEntries(['park-gate', 'rail-signal', 'anvil', 'spare-engine', 'flat-wagon', 'arena-monument', 'car-wreck', 'scrap-heap', 'tyre-stack'].map((id) => [id, 'metal'])),
  ...Object.fromEntries(['slide', 'seesaw', 'spring-horse', 'play-tower'].map((id) => [id, 'plastic'])),
  ...Object.fromEntries(['boxcar', 'tank-wagon', 'locomotive', 'buffer-stop', 'statue', 'swings', 'climbing-frame', 'merry-go-round', 'drinking-fountain', 'litter-bin', 'ping-pong', 'plane-cabin', 'plane-nose', 'plane-tail', 'plane-wing', 'plane-engine', 'airstair', 'tow-tug', 'fuel-truck', 'tool-cart', 'tractor', 'excavator', 'gas-canopy', 'gas-pump'].map((id) => [id, 'appliance'])),
};

/** Warm, mid-saturated browns read as wood. */
function looksLikeWood(hex: string) {
  const hsl = new Color(hex).getHSL({ h: 0, s: 0, l: 0 });
  return hsl.h >= 0.04 && hsl.h <= 0.13 && hsl.s >= 0.2 && hsl.s <= 0.75 && hsl.l >= 0.15 && hsl.l <= 0.72;
}

function bodyFinish(catalogId: string, color: string): Finish {
  return BODY_FINISH[catalogId] ?? (looksLikeWood(color) ? 'wood' : 'lacquer');
}

/** HD finish of one part from its colour: the item's colour, a known material colour, or a guess. */
function partFinish(color: string, roughness: number, ctx: HdContext): Finish {
  const c = color.toLowerCase();
  if (c === ctx.color || shadeBase.get(c) === ctx.color) return ctx.body;
  switch (c) {
    case METAL:
      return 'metal';
    case WOOD:
    case BARK:
      return 'wood';
    case DARK:
      return 'plastic';
    case WHITE:
      return 'lacquer';
    case LEAF:
      return 'leaf';
    case SOIL:
      return 'soil';
  }
  if (roughness <= 0.3) return 'appliance';
  if (looksLikeWood(c)) return 'wood';
  return roughness >= 0.9 ? 'fabric' : 'lacquer';
}

function legs(b: Builder, top: number, inset: number, t: number, color: string) {
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      const x = sx * (0.5 - inset);
      const z = sz * (0.5 - inset);
      b.box([x - t / 2, x + t / 2, 0, top, z - t / 2, z + t / 2], color);
    }
}

/** n doors side by side on the front face (z 0.46..0.5) of a carcass ending at z = 0.46. */
function doors(b: Builder, c: string, n: number, y0: number, y1: number, handle: 'high' | 'low' = 'high') {
  const w = 1 / n;
  const hl = Math.min(0.2, (y1 - y0) * 0.3);
  for (let i = 0; i < n; i++) {
    const x0 = -0.5 + i * w + 0.006;
    const x1 = -0.5 + (i + 1) * w - 0.006;
    b.box([x0, x1, y0 + 0.006, y1 - 0.006, 0.46, 0.48], shade(c, 0.05));
    const hx = i % 2 === 0 ? x1 - 0.04 : x0 + 0.04;
    const hy = handle === 'high' ? y1 - 0.05 - hl : y0 + 0.05;
    b.box([hx - 0.01, hx + 0.01, hy, hy + hl, 0.48, 0.5], METAL);
  }
}

/** n stacked full-width drawers on the front face (z 0.46..0.5). */
function drawers(b: Builder, c: string, n: number, y0: number, y1: number) {
  const h = (y1 - y0) / n;
  for (let i = 0; i < n; i++) {
    const a = y0 + i * h;
    b.box([-0.49, 0.49, a + 0.006, a + h - 0.006, 0.46, 0.48], shade(c, 0.05));
    const m = a + h / 2;
    b.box([-0.12, 0.12, m - 0.015, m + 0.015, 0.48, 0.5], METAL);
  }
}

/** Flat framed panel (mirrors, pictures, boards): frame `f` metres wide around an inner panel. */
function framed(b: Builder, frame: string, inner: Paint, f: number) {
  const mx = Math.min(0.2, f / b.s.w);
  const my = Math.min(0.2, f / b.s.h);
  b.box([-0.5, 0.5, 0, my, -0.5, 0.5], frame, 0.6);
  b.box([-0.5, 0.5, 1 - my, 1, -0.5, 0.5], frame, 0.6);
  b.box([-0.5, -0.5 + mx, my, 1 - my, -0.5, 0.5], frame, 0.6);
  b.box([0.5 - mx, 0.5, my, 1 - my, -0.5, 0.5], frame, 0.6);
  b.box([-0.5 + mx, 0.5 - mx, my, 1 - my, -0.5, 0.2], inner, 0.9);
}

/** Pot (from y = 0 to potTop) with a bushy plant on top reaching y = 1. */
function pottedPlant(b: Builder, pot: string, leaf: string, potTop: number) {
  b.cyl(0, 0, 0.3, 0, potTop, pot, 0.38);
  b.cyl(0, 0, 0.35, potTop - 0.03, potTop - 0.01, SOIL);
  const H = 1 - potTop;
  const r = Math.min(0.3, H * 0.4);
  b.cyl(0, 0, 0.025, potTop - 0.02, potTop + H * 0.4, BARK);
  b.sphere(0, 1 - r, 0, r, leaf);
  b.sphere(0.16, potTop + H * 0.45, 0.1, r * 0.75, shade(leaf, 0.1));
  b.sphere(-0.15, potTop + H * 0.5, -0.12, r * 0.8, shade(leaf, -0.12));
}

/** Front-loading washer/dryer. */
function drum(b: Builder, c: string, door: string) {
  b.box([-0.5, 0.5, 0, 1, -0.5, 0.5], c, 0.4);
  const d = b.cyl(0, 0.505, 0.3, -0.01, 0.01, door);
  d.rotation.x = Math.PI / 2;
  d.position.y = 0.48;
  b.box([-0.45, 0.45, 0.85, 0.95, 0.5, 0.506], '#d0d4d8');
}

/** Flat floor covering with an inner panel of a lighter tone. */
function mat(b: Builder, c: string, inner: number) {
  b.box([-0.5, 0.5, 0, 0.9, -0.5, 0.5], c, 0.95);
  b.box([-0.5 + inner, 0.5 - inner, 0, 1, -0.5 + inner, 0.5 - inner], shade(c, 0.18), 0.95);
}

/** Model builders by catalog id (see the unit-box convention at the top). The size is available as `b.s`. */
export const MODELS: Record<string, (b: Builder, c: string) => void> = {
  ...OBJECT_MODELS,
  ...THEMED_MODELS,
  ...PLACE_MODELS,
  'bed-double': (b, c) => bed(b, c, true),
  'bed-single': (b, c) => bed(b, c, false),
  sofa: (b, c) => sofa(b, c, 0.12),
  armchair: (b, c) => sofa(b, c, 0.18),
  wardrobe: (b, c) => {
    b.box([-0.5, 0.5, 0, 1, -0.5, 0.5], c);
    b.box([-0.004, 0.004, 0.02, 0.98, 0.5, 0.506], shade(c, -0.5));
    b.box([-0.06, -0.03, 0.42, 0.58, 0.5, 0.53], METAL);
    b.box([0.03, 0.06, 0.42, 0.58, 0.5, 0.53], METAL);
  },
  nightstand: (b, c) => {
    b.box([-0.5, 0.5, 0, 1, -0.5, 0.5], c);
    b.box([-0.46, 0.46, 0.6, 0.62, 0.5, 0.506], shade(c, -0.5));
    b.box([-0.08, 0.08, 0.72, 0.82, 0.5, 0.54], METAL);
  },
  'coffee-table': (b, c) => table(b, c, 0.1),
  'dining-table': (b, c) => table(b, c, 0.06),
  desk: (b, c) => {
    table(b, c, 0.05);
    b.box([0.15, 0.48, 0.45, 0.92, -0.45, 0.45], shade(c, -0.1));
  },
  chair: (b, c) => {
    legs(b, 0.45, 0.08, 0.08, shade(c, -0.2));
    b.box([-0.5, 0.5, 0.45, 0.52, -0.5, 0.5], c);
    b.box([-0.5, 0.5, 0.52, 1, -0.5, -0.4], c);
  },
  'tv-unit': (b, c) => {
    b.box([-0.5, 0.5, 0.05, 1, -0.5, 0.5], c);
    b.box([-0.49, 0.49, 0, 0.05, -0.45, 0.45], DARK);
    b.box([-0.003, 0.003, 0.1, 0.95, 0.5, 0.505], shade(c, 0.3));
  },
  'kitchen-counter': (b, c) => {
    b.box([-0.5, 0.5, 0.06, 0.94, -0.5, 0.46], WHITE);
    b.box([-0.5, 0.5, 0, 0.06, -0.5, 0.42], DARK);
    b.box([-0.5, 0.5, 0.94, 1, -0.5, 0.5], shade(c, -0.25), 0.4);
    for (let x = -0.25; x < 0.5; x += 0.25) b.box([x - 0.003, x + 0.003, 0.08, 0.92, 0.46, 0.466], '#c8c4bd');
  },
  oven: (b, c) => {
    b.box([-0.5, 0.5, 0, 0.97, -0.5, 0.5], c);
    b.box([-0.5, 0.5, 0.97, 1, -0.5, 0.5], DARK, 0.3);
    b.box([-0.36, 0.36, 0.18, 0.62, 0.5, 0.51], '#0b0b0c', 0.2);
    b.box([-0.3, 0.3, 0.7, 0.74, 0.5, 0.54], METAL);
  },
  fridge: (b, c) => {
    b.box([-0.5, 0.5, 0, 1, -0.5, 0.5], c, 0.4);
    b.box([-0.5, 0.5, 0.615, 0.625, 0.5, 0.506], shade(c, -0.35));
    b.box([0.32, 0.37, 0.67, 0.9, 0.5, 0.53], METAL);
    b.box([0.32, 0.37, 0.38, 0.58, 0.5, 0.53], METAL);
  },
  washer: (b, c) => drum(b, c, '#3a4048'),
  toilet: (b, c) => {
    b.cyl(0, 0.12, 0.22, 0, 0.45, c);
    b.cyl(0, 0.12, 0.42, 0.42, 0.52, c);
    b.box([-0.45, 0.45, 0.42, 1, -0.5, -0.22], c);
  },
  sink: (b, c) => {
    b.cyl(0, -0.1, 0.14, 0, 0.68, c);
    b.box([-0.5, 0.5, 0.68, 0.88, -0.5, 0.5], c, 0.3);
    b.box([-0.38, 0.38, 0.88, 0.89, -0.28, 0.4], '#dfe7ec', 0.2);
    b.box([-0.04, 0.04, 0.88, 1, -0.45, -0.32], METAL);
    b.box([-0.025, 0.025, 0.95, 0.99, -0.32, -0.2], METAL);
  },
  shower: (b, c) => {
    b.box([-0.5, 0.5, 0, 1, -0.5, 0.5], c, 0.3);
    b.cyl(0, 0, 0.06, 1, 1.02, METAL);
  },
  bathtub: (b, c) => {
    b.box([-0.5, 0.5, 0, 1, -0.5, 0.5], c, 0.3);
    b.box([-0.44, 0.44, 1, 1.01, -0.4, 0.4], '#dfe7ec', 0.2);
  },
  // ---- Structure ----
  radiator: (b, c) => {
    // Vertical sections joined by top/bottom manifolds; wall brackets at the back (-z).
    const n = 8;
    for (let i = 0; i < n; i++) {
      const x0 = -0.5 + i / n + 0.012;
      const x1 = -0.5 + (i + 1) / n - 0.012;
      b.box([x0, x1, 0, 1, -0.3, 0.5], c, 0.35);
    }
    b.box([-0.5, 0.5, 0.06, 0.14, -0.2, 0.3], shade(c, -0.08), 0.35);
    b.box([-0.5, 0.5, 0.86, 0.94, -0.2, 0.3], shade(c, -0.08), 0.35);
    for (const x of [-0.38, 0.38]) b.box([x - 0.02, x + 0.02, 0.7, 0.8, -0.5, -0.3], METAL);
    b.cyl(0.47, 0.3, 0.03, 0.94, 0.99, METAL);
  },
  'towel-radiator': (b, c) => {
    // Two vertical rails and horizontal bars.
    for (const x of [-0.46, 0.46]) b.box([x - 0.04, x + 0.04, 0, 1, -0.2, 0.4], c, 0.3);
    for (let y = 0.06; y < 1; y += 0.085) b.box([-0.42, 0.42, y, y + 0.03, -0.05, 0.25], c, 0.3);
    for (const y of [0.15, 0.85]) b.box([-0.44, -0.4, y, y + 0.04, -0.5, -0.2], METAL);
  },
  'column-square': (b, c) => {
    b.box([-0.5, 0.5, 0, 1, -0.5, 0.5], c, 0.9);
  },
  'column-round': (b, c) => {
    b.cyl(0, 0, 0.5, 0, 1, c);
  },
  pillar: (b, c) => {
    b.box([-0.5, 0.5, 0, 1, -0.5, 0.5], c, 0.9);
  },
  fireplace: (b, c) => {
    // Surround with mantel shelf, a dark firebox opening on the front (+z) and a hearth.
    b.box([-0.5, 0.5, 0, 0.9, -0.5, -0.2], c, 0.85);
    b.box([-0.5, -0.28, 0, 0.9, -0.2, 0.38], c, 0.85);
    b.box([0.28, 0.5, 0, 0.9, -0.2, 0.38], c, 0.85);
    b.box([-0.28, 0.28, 0.62, 0.9, -0.2, 0.38], c, 0.85);
    b.box([-0.28, 0.28, 0.06, 0.62, -0.2, -0.18], '#141210', 0.95);
    b.box([-0.28, 0.28, 0, 0.06, -0.2, 0.38], '#141210', 0.95);
    b.box([-0.5, 0.5, 0.9, 1, -0.5, 0.48], shade(c, -0.15), 0.6);
    b.box([-0.5, 0.5, 0, 0.05, 0.38, 0.5], shade(c, -0.25), 0.7);
    for (const x of [-0.12, 0.02, 0.14]) b.box([x - 0.05, x + 0.05, 0.06, 0.12, -0.1, 0.1], '#5a3a22');
  },
  stairs: (b, c) => {
    // Straight flight rising from the front (+z) at floor level to the back (-z) at the top: a solid
    // block, so that there's no gap under it to get caught in.
    const n = 14;
    for (let i = 0; i < n; i++) {
      const y1 = (i + 1) / n;
      const z1 = 0.5 - i / n;
      b.box([-0.5, 0.5, y1 - 0.025, y1, z1 - 1 / n, z1], c, 0.6);
      b.box([-0.48, 0.48, 0, y1 - 0.025, Math.max(-0.5, z1 - 1 / n - 0.012), z1 - 0.012], shade(c, -0.12), 0.7);
    }
    // Handrail on the +x side (stops below the top so it never pokes through the upper slab).
    const rail = (z: number) => 0.5 - z + 0.36;
    b.rod([0.48, rail(0.45), 0.45], [0.48, rail(-0.1), -0.1], 0.012, METAL);
    for (const z of [0.42, 0.15, -0.08]) {
      const step = (Math.floor((0.5 - z) * n) + 1) / n;
      b.cyl(0.48, z, 0.008, step, rail(z), METAL);
    }
  },
  'spiral-stairs': (b, c) => {
    // Central pole with wedge treads turning around it, balusters and a helical handrail.
    b.cyl(0, 0, 0.05, 0, 1, c);
    const n = 13;
    const turn = (Math.PI * 2 * 0.9) / n;
    const rail: Vector3[] = [];
    for (let i = 0; i < n; i++) {
      const y = (i + 1) / n;
      b.mesh(new CylinderGeometry(0.48, 0.48, 0.02, 8, 1, false, i * turn, turn * 1.05), b.paint(c, 0.6), [0, y - 0.01, 0]);
      const a = i * turn + turn / 2;
      const top = y + 0.32;
      if (top > 0.97) continue;
      b.cyl(0.45 * Math.sin(a), 0.45 * Math.cos(a), 0.008, y, top, shade(c, 0.1));
      rail.push(new Vector3(0.45 * Math.sin(a), top, 0.45 * Math.cos(a)));
    }
    b.mesh(new TubeGeometry(new CatmullRomCurve3(rail), 64, 0.012, 6), b.paint(shade(c, 0.1), 0.5), [0, 0, 0]);
  },
  'air-conditioner': (b, c) => {
    b.box([-0.5, 0.5, 0.14, 1, -0.5, 0.48], c, 0.4);
    b.box([-0.5, 0.5, 0, 0.14, -0.5, 0.25], shade(c, -0.06), 0.4);
    b.box([-0.46, 0.46, 0.03, 0.13, 0.25, 0.45], '#2a2c30', 0.6);
    b.box([-0.5, 0.5, 0.86, 0.9, 0.48, 0.5], shade(c, -0.08), 0.4);
    b.box([0.36, 0.42, 0.5, 0.56, 0.48, 0.5], glow('#5ad1ff', 0.8));
  },
  boiler: (b, c) => {
    b.box([-0.5, 0.5, 0.12, 1, -0.5, 0.46], c, 0.4);
    b.box([-0.47, 0.47, 0.15, 0.97, 0.46, 0.48], shade(c, 0.05), 0.4);
    b.box([-0.2, 0.2, 0.22, 0.32, 0.48, 0.5], DARK, 0.3);
    b.box([-0.12, 0.04, 0.25, 0.29, 0.49, 0.5], glow('#7fd0ff', 0.6));
    for (const x of [-0.3, -0.1, 0.1, 0.3]) b.cyl(x, -0.15, 0.035, 0, 0.12, METAL);
  },
  'sofa-chaise': (b, c) => {
    // Three-seater along the back with a chaise extension on the right (+x).
    const z = 0.06;
    b.box([-0.5, 0.5, 0.06, 0.42, -0.5, z], c);
    b.box([0.12, 0.5, 0.06, 0.42, z, 0.5], c);
    b.box([-0.5, 0.5, 0.06, 1, -0.5, -0.32], shade(c, -0.08));
    b.box([-0.5, -0.43, 0.06, 0.7, -0.5, z], shade(c, -0.05));
    b.box([0.45, 0.5, 0.06, 0.7, -0.5, 0.5], shade(c, -0.05));
    b.box([-0.42, 0.44, 0.42, 0.53, -0.31, z - 0.01], shade(c, 0.12));
    b.box([0.13, 0.44, 0.42, 0.53, z, 0.49], shade(c, 0.12));
    for (const [x, zz] of [[-0.46, -0.46], [0.46, -0.46], [-0.46, 0.02], [0.46, 0.46], [0.16, 0.46]] as const)
      b.box([x - 0.025, x + 0.025, 0, 0.06, zz - 0.02, zz + 0.02], DARK);
  },
  tv: (b, c) => {
    b.box([-0.5, 0.5, 0.12, 1, -0.06, 0.04], c, 0.3);
    b.box([-0.48, 0.48, 0.14, 0.98, 0.04, 0.05], '#050608', 0.1);
    b.box([-0.04, 0.04, 0.03, 0.2, -0.1, -0.02], DARK);
    b.box([-0.25, 0.25, 0, 0.03, -0.5, 0.5], DARK, 0.4);
  },
  'round-table': (b, c) => {
    b.cyl(0, 0, 0.5, 0.95, 1, c);
    b.cyl(0, 0, 0.05, 0.05, 0.95, shade(c, -0.15));
    b.cyl(0, 0, 0.28, 0, 0.05, shade(c, -0.2));
  },
  sideboard: (b, c) => {
    b.box([-0.5, 0.5, 0.12, 1, -0.5, 0.46], c);
    legs(b, 0.12, 0.05, 0.04, shade(c, -0.35));
    doors(b, c, 4, 0.12, 0.98);
  },
  bookshelf: (b, c) => {
    b.box([-0.5, -0.47, 0, 1, -0.5, 0.5], c);
    b.box([0.47, 0.5, 0, 1, -0.5, 0.5], c);
    b.box([-0.47, 0.47, 0, 1, -0.5, -0.46], shade(c, -0.15));
    const books = ['#7b3f3f', '#3f5f7b', '#c9a66b', '#4f6b4a', '#d9d4cc', '#5a4a6b'];
    for (let i = 0; i < 5; i++) {
      const y = i * 0.2;
      b.box([-0.47, 0.47, y, y + 0.025, -0.46, 0.5], c);
      let x = -0.45;
      for (let k = 0; k < 3; k++) {
        const wdt = 0.12 + ((i + k) % 3) * 0.05;
        const hh = 0.1 + ((i * 2 + k) % 3) * 0.02;
        b.box([x, x + wdt, y + 0.025, y + 0.025 + hh, -0.42, 0.38], books[(i + k * 2) % books.length]!);
        x += wdt + 0.08;
      }
    }
    b.box([-0.47, 0.47, 0.98, 1, -0.46, 0.5], c);
  },
  // ---- Kitchen ----
  'kitchen-sink': (b, c) => {
    b.box([-0.5, 0.5, 0.06, 0.94, -0.5, 0.46], WHITE);
    b.box([-0.5, 0.5, 0, 0.06, -0.5, 0.42], DARK);
    b.box([-0.003, 0.003, 0.08, 0.92, 0.46, 0.466], '#c8c4bd');
    // Worktop around the bowl opening (x ±0.34, z -0.3..0.32).
    const top = shade(c, -0.25);
    b.box([-0.5, 0.5, 0.94, 1, 0.32, 0.5], top, 0.4);
    b.box([-0.5, 0.5, 0.94, 1, -0.5, -0.3], top, 0.4);
    b.box([-0.5, -0.34, 0.94, 1, -0.3, 0.32], top, 0.4);
    b.box([0.34, 0.5, 0.94, 1, -0.3, 0.32], top, 0.4);
    b.box([-0.34, 0.34, 0.76, 0.78, -0.3, 0.32], METAL, 0.3);
    for (const z of [-0.3, 0.31]) b.box([-0.34, 0.34, 0.78, 0.98, z, z + 0.01], METAL, 0.3);
    for (const x of [-0.34, 0.33]) b.box([x, x + 0.01, 0.78, 0.98, -0.3, 0.32], METAL, 0.3);
    b.cyl(0, -0.4, 0.03, 1, 1.045, METAL);
    b.box([-0.015, 0.015, 1.03, 1.045, -0.4, -0.22], METAL, 0.3);
  },
  cooktop: (b, c) => {
    b.box([-0.5, 0.5, 0, 0.9, -0.5, 0.5], c, 0.15);
    for (const [x, z, r] of [[-0.24, -0.2, 0.17], [0.24, -0.2, 0.13], [-0.24, 0.22, 0.13], [0.24, 0.22, 0.17]] as const) {
      b.cyl(x, z, r, 0.9, 0.95, '#2e3034');
      b.cyl(x, z, r * 0.8, 0.9, 0.96, c);
    }
    b.box([-0.2, 0.2, 0.9, 1, 0.42, 0.47], '#3a3c40', 0.3);
  },
  dishwasher: (b, c) => {
    b.box([-0.5, 0.5, 0.07, 1, -0.5, 0.48], c, 0.4);
    b.box([-0.5, 0.5, 0, 0.07, -0.5, 0.5], DARK);
    b.box([-0.5, 0.5, 0.86, 1, 0.48, 0.5], shade(c, -0.2), 0.4);
    b.box([-0.3, 0.3, 0.76, 0.8, 0.48, 0.5], METAL, 0.3);
    b.box([0.3, 0.38, 0.9, 0.94, 0.49, 0.5], glow('#7fd0ff', 0.6));
  },
  microwave: (b, c) => {
    b.box([-0.5, 0.5, 0.04, 1, -0.5, 0.48], c, 0.4);
    b.box([-0.46, 0.2, 0.12, 0.9, 0.48, 0.5], '#0b0b0c', 0.15);
    b.box([0.24, 0.46, 0.12, 0.9, 0.48, 0.495], shade(c, 0.15), 0.4);
    b.box([0.28, 0.42, 0.74, 0.84, 0.495, 0.5], glow('#6fe08a', 0.7));
    legs(b, 0.04, 0.08, 0.06, DARK);
  },
  hood: (b, c) => {
    b.box([-0.45, 0.45, 0, 0.02, -0.45, 0.45], '#3a3c40', 0.5);
    b.box([-0.5, 0.5, 0.02, 0.17, -0.5, 0.5], c, 0.35);
    b.box([-0.4, 0.4, 0.17, 0.3, -0.5, 0.15], c, 0.35);
    b.box([-0.18, 0.18, 0.3, 1, -0.5, -0.1], c, 0.35);
    for (const x of [0.2, 0.28, 0.36]) b.box([x - 0.025, x + 0.025, 0.07, 0.12, 0.49, 0.5], DARK);
  },
  'wall-cabinet': (b, c) => {
    b.box([-0.5, 0.5, 0, 1, -0.5, 0.46], c);
    doors(b, c, 2, 0, 1, 'low');
  },
  'tall-cabinet': (b, c) => {
    b.box([-0.5, 0.5, 0, 0.05, -0.5, 0.42], DARK);
    b.box([-0.5, 0.5, 0.05, 1, -0.5, 0.46], c);
    doors(b, c, 1, 0.05, 0.62);
    doors(b, c, 1, 0.62, 1, 'low');
  },
  'kitchen-island': (b, c) => {
    // Cabinets on the back side, overhanging worktop on the front (seating) side.
    b.box([-0.48, 0.48, 0.06, 0.94, -0.46, 0.2], WHITE);
    b.box([-0.48, 0.48, 0, 0.06, -0.42, 0.16], DARK);
    b.box([-0.5, 0.5, 0.94, 1, -0.5, 0.5], shade(c, -0.25), 0.4);
    for (const x of [-0.24, 0, 0.24]) b.box([x - 0.003, x + 0.003, 0.08, 0.92, -0.466, -0.46], '#c8c4bd');
    for (const x of [-0.13, 0.13, -0.37, 0.37]) b.box([x - 0.06, x + 0.06, 0.86, 0.88, -0.48, -0.466], METAL);
  },
  'bar-stool': (b, c) => {
    b.cyl(0, 0, 0.48, 0.92, 1, c);
    b.cyl(0, 0, 0.06, 0.05, 0.92, METAL);
    b.cyl(0, 0, 0.4, 0, 0.05, METAL);
    const ring = b.mesh(new TorusGeometry(0.3, 0.025, 8, 24), b.paint(METAL, 0.4), [0, 0.38, 0]);
    ring.rotation.x = Math.PI / 2;
  },
  'coffee-maker': (b, c) => {
    b.box([-0.5, 0.5, 0, 0.12, -0.5, 0.5], c, 0.4);
    b.box([-0.5, 0.5, 0.12, 1, -0.5, -0.1], c, 0.4);
    b.box([-0.5, 0.5, 0.75, 1, -0.1, 0.45], c, 0.4);
    b.cyl(0, 0.18, 0.28, 0.12, 0.55, glass('#3a2a1e', 0.6));
    b.box([-0.2, 0.2, 0.85, 0.92, 0.45, 0.48], glow('#ff6a3d', 0.6));
  },
  toaster: (b, c) => {
    b.box([-0.5, 0.5, 0.04, 0.92, -0.5, 0.42], c, 0.3);
    for (const z of [-0.3, 0.1]) b.box([-0.38, 0.38, 0.92, 0.93, z, z + 0.14], DARK);
    b.box([0.28, 0.4, 0.55, 0.65, 0.42, 0.5], DARK);
    legs(b, 0.04, 0.08, 0.08, DARK);
  },
  // ---- Bedroom ----
  'table-lamp': (b, c) => {
    b.cyl(0, 0, 0.3, 0, 0.05, '#8b8378');
    b.cyl(0, 0, 0.035, 0.05, 0.55, METAL);
    b.cyl(0, 0, 0.5, 0.5, 1, glow(c, 0.45), 0.32);
  },
  dresser: (b, c) => {
    b.box([-0.5, 0.5, 0.07, 1, -0.5, 0.46], c);
    legs(b, 0.07, 0.05, 0.05, shade(c, -0.35));
    drawers(b, c, 4, 0.08, 0.98);
  },
  'floor-mirror': (b, c) => framed(b, c, mirror(), 0.05),
  'vanity-table': (b, c) => {
    table(b, c, 0.05);
    b.box([-0.44, 0.44, 0.82, 0.92, -0.44, 0.44], shade(c, -0.04));
    b.box([-0.1, 0.1, 0.86, 0.88, 0.44, 0.47], METAL);
  },
  // ---- Bathroom ----
  bidet: (b, c) => {
    b.cyl(0, 0.05, 0.28, 0, 0.78, c);
    b.cyl(0, 0.05, 0.42, 0.78, 1, c);
    b.cyl(0, 0.05, 0.34, 0.985, 1, '#dfe7ec');
    b.box([-0.3, 0.3, 0.6, 0.92, -0.5, -0.32], c);
    b.box([-0.05, 0.05, 0.92, 1, -0.46, -0.36], METAL);
  },
  vanity: (b, c) => {
    b.box([-0.5, 0.5, 0.05, 0.85, -0.5, 0.46], c);
    b.box([-0.5, 0.5, 0, 0.05, -0.5, 0.42], DARK);
    doors(b, c, 2, 0.05, 0.85);
    b.box([-0.5, 0.5, 0.85, 0.93, -0.5, 0.5], WHITE, 0.3);
    b.box([-0.32, 0.32, 0.93, 0.935, -0.26, 0.38], '#dfe7ec', 0.2);
    b.box([-0.03, 0.03, 0.93, 1, -0.45, -0.34], METAL, 0.3);
    b.box([-0.02, 0.02, 0.96, 0.99, -0.34, -0.22], METAL, 0.3);
  },
  'shower-screen': (b, c) => {
    b.box([-0.48, 0.49, 0.02, 0.98, -0.3, 0.3], glass(c));
    b.box([-0.5, -0.48, 0, 1, -0.5, 0.5], METAL, 0.3);
    b.box([-0.5, 0.5, 0, 0.02, -0.5, 0.5], METAL, 0.3);
    b.box([-0.48, 0.5, 0.98, 1, -0.4, 0.4], METAL, 0.3);
    b.box([0.3, 0.33, 0.45, 0.6, 0.3, 0.5], METAL, 0.3);
  },
  'towel-rail': (b, c) => {
    for (const x of [-0.42, 0.42]) b.box([x - 0.03, x + 0.03, 0.15, 0.85, -0.5, 0.2], c, 0.3);
    b.rod([-0.5, 0.5, 0.25], [0.5, 0.5, 0.25], 0.24, c);
  },
  'bath-mirror': (b, c) => {
    b.box([-0.5, 0.5, 0, 1, -0.5, -0.1], shade(c, -0.1), 0.6);
    b.box([-0.48, 0.48, 0.02, 0.9, -0.1, 0.5], mirror());
    b.box([-0.3, 0.3, 0.93, 0.97, -0.1, 0.5], glow('#fff4dc', 1));
  },
  'toilet-paper': (b, c) => {
    b.box([-0.5, -0.32, 0.2, 0.95, -0.5, -0.35], c, 0.3);
    b.box([-0.5, -0.36, 0.38, 0.52, -0.35, 0.1], c, 0.3);
    b.rod([-0.36, 0.45, 0.1], [0.45, 0.45, 0.1], 0.4, WHITE);
  },
  'toilet-brush': (b, c) => {
    b.cyl(0, 0, 0.45, 0, 0.4, c, 0.5);
    b.cyl(0, 0, 0.47, 0.4, 0.45, shade(c, -0.15));
    b.cyl(0, 0, 0.08, 0.45, 1, METAL);
  },
  'bath-mat': (b, c) => mat(b, c, 0.06),
  // ---- Hallway ----
  'coat-rack': (b, c) => {
    b.cyl(0, 0, 0.4, 0, 0.03, c);
    b.cyl(0, 0, 0.05, 0.03, 0.96, c);
    b.sphere(0, 0.97, 0, 0.03, c);
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      b.rod([0, 0.82, 0], [0.38 * Math.cos(a), 0.9, 0.38 * Math.sin(a)], 0.025, shade(c, -0.2));
    }
  },
  'wall-hooks': (b, c) => {
    b.box([-0.5, 0.5, 0.15, 0.85, -0.5, -0.2], c);
    for (const x of [-0.36, -0.18, 0, 0.18, 0.36]) {
      b.rod([x, 0.45, -0.2], [x, 0.3, 0.42], 0.05, METAL);
      b.rod([x, 0.3, 0.42], [x, 0.55, 0.42], 0.05, METAL);
    }
  },
  'shoe-cabinet': (b, c) => {
    b.box([-0.5, 0.5, 0.03, 1, -0.5, 0.46], c);
    b.box([-0.5, 0.5, 0, 0.03, -0.5, 0.42], DARK);
    drawers(b, c, 3, 0.03, 0.97);
  },
  console: (b, c) => {
    table(b, c, 0.05);
    b.box([-0.45, 0.45, 0.15, 0.18, -0.45, 0.45], c);
  },
  'umbrella-stand': (b, c) => {
    b.cyl(0, 0, 0.48, 0, 0.84, c, 0.5);
    b.cyl(0, 0, 0.44, 0.8, 0.845, '#111111');
    b.rod([-0.1, 0.5, 0], [-0.2, 0.97, 0.1], 0.06, '#2a4d7a');
    b.rod([0.12, 0.5, -0.05], [0.24, 0.9, -0.16], 0.06, '#8a2c2c');
  },
  bench: (b, c) => {
    b.box([-0.5, 0.5, 0.88, 1, -0.5, 0.5], c);
    for (const x of [-0.43, 0.43]) b.box([x - 0.04, x + 0.04, 0, 0.88, -0.45, 0.45], shade(c, -0.15));
    b.box([-0.39, 0.39, 0.25, 0.3, -0.3, 0.3], shade(c, -0.15));
  },
  doormat: (b, c) => mat(b, c, 0.08),
  // ---- Office ----
  'office-chair': (b, c) => {
    for (let i = 0; i < 5; i++) {
      const a = (i * 2 * Math.PI) / 5;
      const [x, z] = [0.4 * Math.cos(a), 0.4 * Math.sin(a)];
      b.rod([0, 0.08, 0], [x, 0.06, z], 0.025, DARK);
      b.sphere(x, 0.035, z, 0.035, DARK);
    }
    b.cyl(0, 0, 0.05, 0.07, 0.42, METAL);
    b.box([-0.42, 0.42, 0.42, 0.5, -0.4, 0.42], c);
    b.box([-0.04, 0.04, 0.42, 0.6, -0.47, -0.38], DARK);
    b.box([-0.38, 0.38, 0.55, 1, -0.5, -0.42], c);
    for (const x of [-0.44, 0.44]) {
      b.box([x - 0.02, x + 0.02, 0.5, 0.65, -0.05, 0.05], DARK);
      b.box([x - 0.04, x + 0.04, 0.65, 0.68, -0.25, 0.2], DARK);
    }
  },
  monitor: (b, c) => {
    b.box([-0.5, 0.5, 0.25, 1, -0.15, 0.05], c, 0.3);
    b.box([-0.48, 0.48, 0.27, 0.98, 0.05, 0.07], '#06080c', 0.1);
    b.box([-0.05, 0.05, 0.04, 0.55, -0.3, -0.15], shade(c, 0.1));
    b.box([-0.22, 0.22, 0, 0.04, -0.5, 0.3], shade(c, 0.1));
  },
  laptop: (b, c) => {
    b.box([-0.5, 0.5, 0, 0.08, -0.5, 0.5], c, 0.35);
    b.box([-0.44, 0.44, 0.08, 0.09, -0.38, 0.12], DARK);
    b.box([-0.15, 0.15, 0.08, 0.085, 0.2, 0.44], shade(c, -0.1));
    b.box([-0.5, 0.5, 0.08, 1, -0.5, -0.44], c, 0.35);
    b.box([-0.46, 0.46, 0.12, 0.96, -0.44, -0.43], glow('#1a2a3a', 0.6));
  },
  'desktop-pc': (b, c) => {
    b.box([-0.5, 0.5, 0.03, 1, -0.5, 0.46], c, 0.4);
    b.box([-0.5, 0.5, 0.03, 1, 0.46, 0.5], shade(c, 0.08), 0.3);
    b.box([-0.12, 0.12, 0.85, 0.9, 0.5, 0.505], glow('#5ad1ff', 0.9));
    legs(b, 0.03, 0.1, 0.1, DARK);
  },
  'desk-lamp': (b, c) => {
    b.box([-0.45, 0.45, 0, 0.06, -0.5, -0.1], c, 0.5);
    b.rod([0, 0.06, -0.3], [0, 0.62, -0.18], 0.05, c);
    b.sphere(0, 0.62, -0.18, 0.06, METAL);
    b.rod([0, 0.62, -0.18], [0, 0.88, 0.2], 0.05, c);
    b.cyl(0, 0.25, 0.24, 0.68, 0.92, c, 0.1);
    b.sphere(0, 0.7, 0.25, 0.1, glow('#fff1c8', 1.2));
  },
  'filing-cabinet': (b, c) => {
    b.box([-0.5, 0.5, 0, 1, -0.5, 0.46], c, 0.45);
    drawers(b, c, 3, 0.02, 0.98);
  },
  bin: (b, c) => {
    b.cyl(0, 0, 0.4, 0, 1, c, 0.5);
    b.cyl(0, 0, 0.44, 0.9, 0.995, '#111111', 0.47);
  },
  // ---- Kids ----
  'bunk-bed': (b, c) => {
    for (const x of [-0.47, 0.47]) for (const z of [-0.47, 0.47]) b.box([x - 0.03, x + 0.03, 0, 1, z - 0.03, z + 0.03], c);
    for (const y of [0.1, 0.58]) {
      b.box([-0.47, 0.47, y, y + 0.08, -0.47, 0.47], c);
      b.box([-0.45, 0.45, y + 0.08, y + 0.15, -0.45, 0.45], WHITE);
      b.box([-0.46, 0.46, y + 0.12, y + 0.17, -0.1, 0.46], shade(c, -0.3));
      b.box([-0.3, 0.3, y + 0.15, y + 0.21, -0.44, -0.3], '#ffffff');
      b.box([-0.44, 0.44, y, y + 0.35, -0.5, -0.47], c);
      b.box([-0.44, 0.44, y, y + 0.28, 0.47, 0.5], c);
    }
    b.box([0.45, 0.5, 0.82, 0.88, -0.44, 0.1], c);
    for (const z of [0.2, 0.42]) b.box([0.46, 0.5, 0, 0.92, z - 0.02, z + 0.02], c);
    for (let y = 0.14; y < 0.85; y += 0.14) b.box([0.46, 0.5, y, y + 0.025, 0.22, 0.4], c);
  },
  crib: (b, c) => {
    for (const x of [-0.47, 0.47]) for (const z of [-0.47, 0.47]) b.box([x - 0.03, x + 0.03, 0, 1, z - 0.03, z + 0.03], c);
    b.box([-0.46, 0.46, 0.25, 0.3, -0.46, 0.46], c);
    b.box([-0.44, 0.44, 0.3, 0.38, -0.44, 0.44], '#ffffff');
    for (const x of [-0.48, 0.48]) b.box([x - 0.02, x + 0.02, 0.95, 1, -0.45, 0.45], c);
    for (const z of [-0.48, 0.48]) b.box([-0.45, 0.45, 0.95, 1, z - 0.02, z + 0.02], c);
    for (let i = 1; i < 9; i++) {
      const z = -0.44 + (i * 0.88) / 9;
      for (const x of [-0.48, 0.48]) b.box([x - 0.012, x + 0.012, 0.3, 0.95, z - 0.012, z + 0.012], c);
    }
    for (let i = 1; i < 5; i++) {
      const x = -0.44 + (i * 0.88) / 5;
      for (const z of [-0.48, 0.48]) b.box([x - 0.015, x + 0.015, 0.3, 0.95, z - 0.01, z + 0.01], c);
    }
  },
  'kids-desk': (b, c) => {
    table(b, c, 0.08);
    b.box([-0.45, 0.45, 0.25, 0.29, -0.45, 0.45], shade(c, -0.1));
  },
  'kids-chair': (b, c) => {
    legs(b, 0.5, 0.08, 0.09, shade(c, -0.2));
    b.box([-0.5, 0.5, 0.5, 0.58, -0.5, 0.5], c);
    b.box([-0.5, 0.5, 0.75, 1, -0.5, -0.4], c);
    for (const x of [-0.42, 0.42]) b.box([x - 0.045, x + 0.045, 0.58, 0.75, -0.5, -0.4], shade(c, -0.2));
  },
  'toy-chest': (b, c) => {
    b.box([-0.5, 0.5, 0, 0.86, -0.5, 0.46], c);
    b.box([-0.5, 0.5, 0.86, 1, -0.5, 0.5], shade(c, -0.12));
    b.box([-0.3, -0.1, 0.3, 0.62, 0.46, 0.5], '#f2cc8f');
    b.box([-0.02, 0.18, 0.3, 0.5, 0.46, 0.5], '#e07a5f');
    b.box([0.24, 0.36, 0.3, 0.7, 0.46, 0.5], '#3d405b');
  },
  'play-mat': (b, c) => {
    const cols = [c, '#81b29a', '#e07a5f', '#3d85c6'];
    for (let i = 0; i < 3; i++)
      for (let k = 0; k < 3; k++) {
        const x = -0.5 + i / 3;
        const z = -0.5 + k / 3;
        b.box([x, x + 1 / 3, 0, 1, z, z + 1 / 3], cols[(i + k) % 2 === 0 ? 0 : 1 + ((i + 2 * k) % 3)]!, 0.95);
      }
  },
  corkboard: (b, c) => {
    framed(b, '#d9c6a5', c, 0.03);
    for (const [x, y, col] of [[-0.25, 0.6, '#f7e36b'], [0.05, 0.4, '#9ad0f5'], [0.25, 0.65, '#f59a9a']] as const)
      b.box([x - 0.08, x + 0.08, y - 0.12, y + 0.12, 0.2, 0.3], col, 0.9);
  },
  teddy: (b, c) => {
    b.sphere(0, 0.3, 0, 0.3, c);
    b.sphere(0, 0.72, 0, 0.22, c);
    for (const x of [-0.16, 0.16]) b.sphere(x, 0.9, 0, 0.08, shade(c, -0.1));
    for (const x of [-0.3, 0.3]) b.sphere(x, 0.38, 0.08, 0.12, c);
    for (const x of [-0.17, 0.17]) b.sphere(x, 0.1, 0.25, 0.1, c);
    b.sphere(0, 0.67, 0.2, 0.08, shade(c, 0.35));
    for (const x of [-0.08, 0.08]) b.sphere(x, 0.78, 0.19, 0.03, DARK);
  },
  // ---- Outdoor ----
  'outdoor-table': (b, c) => {
    for (let i = 0; i < 6; i++) {
      const x = -0.5 + i / 6;
      b.box([x + 0.006, x + 1 / 6 - 0.006, 0.94, 1, -0.5, 0.5], c, 0.7);
    }
    b.box([-0.46, 0.46, 0.9, 0.94, -0.46, 0.46], shade(c, -0.3));
    legs(b, 0.9, 0.06, 0.05, shade(c, -0.3));
  },
  'outdoor-chair': (b, c) => {
    const f = shade(c, -0.2);
    legs(b, 0.42, 0.06, 0.06, f);
    b.box([-0.5, 0.5, 0.36, 0.42, -0.5, 0.45], c);
    b.box([-0.5, 0.5, 0.42, 1, -0.5, -0.4], c);
    for (const x of [-0.46, 0.46]) b.box([x - 0.04, x + 0.04, 0.42, 0.68, -0.4, 0.45], f);
    b.box([-0.42, 0.42, 0.42, 0.5, -0.4, 0.44], '#e8e2d6');
    b.box([-0.42, 0.42, 0.5, 0.92, -0.4, -0.3], '#e8e2d6');
  },
  'outdoor-sofa': (b, c) => sofa(b, c, 0.1),
  lounger: (b, c) => {
    const frame = '#6d6a65';
    legs(b, 0.2, 0.04, 0.05, frame);
    b.box([-0.5, 0.5, 0.2, 0.27, -0.5, 0.5], frame);
    b.box([-0.46, 0.46, 0.27, 0.36, -0.12, 0.5], c, 0.9);
    b.beam([0, 0.36, -0.1], [0, 0.94, -0.42], 0.92, 0.08, c, 0.9);
    for (const x of [-0.47, 0.47]) b.rod([x, 0.27, -0.42], [x, 0.7, -0.33], 0.025, frame);
  },
  parasol: (b, c) => {
    b.cyl(0, 0, 0.12, 0, 0.03, DARK);
    b.cyl(0, 0, 0.012, 0.03, 0.96, METAL);
    b.cone(0, 0, 0.5, 0.78, 0.96, c, 8);
    b.sphere(0, 0.965, 0, 0.012, METAL);
  },
  awning: (b, c) => {
    // Wall cassette at the back, striped fabric sloping down to the front (+z), arms underneath.
    b.box([-0.5, 0.5, 0.84, 1, -0.5, -0.38], '#d8d8d4', 0.5);
    const n = 8;
    for (let i = 0; i < n; i++) {
      const x = -0.5 + (i + 0.5) / n;
      b.beam([x, 0.88, -0.4], [x, 0.24, 0.47], 1 / n, 0.03, i % 2 ? WHITE : c, 0.9);
    }
    b.box([-0.5, 0.5, 0, 0.24, 0.46, 0.5], shade(c, -0.15), 0.9);
    for (const x of [-0.45, 0.45]) b.rod([x, 0.82, -0.45], [x, 0.2, 0.44], 0.02, METAL);
  },
  planter: (b, c) => pottedPlant(b, c, LEAF, 0.35),
  'planter-box': (b, c) => {
    b.box([-0.5, 0.5, 0, 0.55, -0.5, 0.5], c);
    b.box([-0.46, 0.46, 0.5, 0.56, -0.42, 0.42], SOIL);
    for (const x of [-0.27, 0, 0.27]) b.sphere(x, 0.7, 0, 0.2, x === 0 ? shade(LEAF, 0.1) : LEAF);
    for (const [x, z] of [[-0.12, 0.1], [0.14, -0.05], [0.36, 0.08]] as const) b.sphere(x, 0.88, z, 0.06, '#e86a8a');
  },
  tree: (b, c) => {
    b.cyl(0, 0, 0.05, 0, 0.55, BARK, 0.035);
    b.sphere(0, 0.62, 0, 0.38, c);
    b.sphere(0.18, 0.74, 0.1, 0.25, shade(c, 0.1));
    b.sphere(-0.15, 0.55, -0.15, 0.3, shade(c, -0.12));
  },
  'clothes-airer': (b, c) => {
    for (const x of [-0.46, 0.46]) {
      b.rod([x, 0.02, -0.45], [x, 0.85, 0.4], 0.015, c);
      b.rod([x, 0.02, 0.45], [x, 0.85, -0.4], 0.015, c);
    }
    for (let z = -0.4; z <= 0.401; z += 0.1) b.rod([-0.48, 0.86, z], [0.48, 0.86, z], 0.008, c);
  },
  bbq: (b, c) => {
    for (const x of [-0.27, 0.27]) for (const z of [-0.4, 0.4]) b.box([x - 0.02, x + 0.02, 0, 0.45, z - 0.03, z + 0.03], DARK);
    b.box([-0.28, 0.28, 0.12, 0.15, -0.4, 0.4], DARK);
    b.box([-0.3, 0.3, 0.45, 0.72, -0.45, 0.45], c, 0.5);
    b.box([-0.3, 0.3, 0.72, 0.9, -0.43, 0.43], c, 0.5);
    b.box([-0.3, 0.3, 0.9, 0.96, -0.3, 0.3], c, 0.5);
    b.box([-0.15, 0.15, 0.84, 0.88, 0.43, 0.5], METAL);
    for (const x of [-0.4, 0.4]) b.box([x - 0.1, x + 0.1, 0.55, 0.58, -0.4, 0.4], WOOD);
    b.cyl(0.2, -0.2, 0.03, 0.9, 1, c);
  },
  'garden-hose': (b, c) => {
    const frame = '#3a3d42';
    b.box([-0.48, 0.48, 0, 0.04, -0.45, 0.45], frame);
    for (const x of [-0.45, 0.45]) {
      b.rod([x, 0.03, -0.38], [x, 0.55, 0], 0.025, frame);
      b.rod([x, 0.03, 0.38], [x, 0.55, 0], 0.025, frame);
    }
    for (const x of [-0.42, 0.36]) b.rod([x, 0.55, 0], [x + 0.06, 0.55, 0], 0.42, '#d8d4cc');
    b.rod([-0.36, 0.55, 0], [0.36, 0.55, 0], 0.32, c);
    b.rod([0.42, 0.55, 0], [0.5, 0.55, 0], 0.03, frame);
  },
  'outdoor-rug': (b, c) => mat(b, c, 0.05),
  'string-lights': (b, c) => {
    // Sagging wire with bulbs hanging from it (bulbs are self-lit).
    const pts = 13;
    const y = (x: number) => 0.92 - 0.25 * (1 - (2 * x) ** 2);
    for (let i = 0; i < pts - 1; i++) {
      const x0 = -0.5 + i / (pts - 1);
      const x1 = -0.5 + (i + 1) / (pts - 1);
      b.rod([x0, y(x0), 0], [x1, y(x1), 0], 0.03, DARK);
    }
    for (let i = 1; i < pts - 1; i++) {
      const x = -0.5 + i / (pts - 1);
      b.metric(new SphereGeometry(0.018, 10, 8), glow(c, 1.5), [x, y(x) - 0.25, 0], 0.4);
      b.box([x - 0.003, x + 0.003, y(x) - 0.15, y(x), -0.2, 0.2], DARK);
    }
  },
  // ---- Laundry ----
  dryer: (b, c) => {
    drum(b, c, '#2c3036');
    b.box([0.25, 0.4, 0.87, 0.93, 0.506, 0.51], glow('#ff9a3d', 0.6));
  },
  'utility-sink': (b, c) => {
    for (const x of [-0.45, 0.45]) for (const z of [-0.42, 0.42]) b.box([x - 0.03, x + 0.03, 0, 0.6, z - 0.03, z + 0.03], METAL);
    b.box([-0.5, 0.5, 0.6, 0.66, -0.5, 0.5], c, 0.35);
    for (const z of [-0.5, 0.44]) b.box([-0.5, 0.5, 0.66, 0.92, z, z + 0.06], c, 0.35);
    for (const x of [-0.5, 0.44]) b.box([x, x + 0.06, 0.66, 0.92, -0.44, 0.44], c, 0.35);
    b.box([-0.04, 0.04, 0.92, 1, -0.48, -0.4], METAL, 0.3);
    b.box([-0.025, 0.025, 0.96, 1, -0.4, -0.25], METAL, 0.3);
  },
  'laundry-basket': (b, c) => {
    b.cyl(0, 0, 0.42, 0, 0.93, c, 0.5);
    b.cyl(0, 0, 0.5, 0.93, 0.99, shade(c, -0.15));
    b.cyl(0, 0, 0.45, 0.85, 0.97, '#e8e4dc');
  },
  'ironing-board': (b, c) => {
    b.box([-0.5, 0.36, 0.93, 0.97, -0.45, 0.45], c, 0.9);
    const nose = b.cyl(0.36, 0, 0.45, 0.93, 0.97, c);
    nose.scale.x = 0.3;
    b.rod([-0.32, 0.02, 0], [0.2, 0.92, 0], 0.012, METAL);
    b.rod([0.22, 0.02, 0], [-0.3, 0.92, 0], 0.012, METAL);
    for (const x of [-0.32, 0.22]) b.box([x - 0.03, x + 0.03, 0, 0.03, -0.4, 0.4], METAL);
    b.box([-0.5, -0.42, 0.9, 0.93, -0.4, 0.4], METAL);
  },
  'cleaning-cabinet': (b, c) => {
    b.box([-0.5, 0.5, 0, 0.04, -0.5, 0.42], DARK);
    b.box([-0.5, 0.5, 0.04, 1, -0.5, 0.46], c);
    doors(b, c, 1, 0.04, 1, 'low');
  },
  'mop-bucket': (b, c) => {
    b.cyl(0, 0, 0.4, 0, 0.25, c, 0.48);
    b.box([-0.22, 0.22, 0.2, 0.3, -0.48, -0.15], '#f2c230', 0.6);
    b.cyl(0.05, 0.12, 0.18, 0.12, 0.3, '#e8e4dc');
    b.rod([0.05, 0.25, 0.12], [-0.1, 0.98, -0.2], 0.04, METAL);
  },
  // ---- Storage / garage ----
  'metal-shelf': (b, c) => {
    for (const x of [-0.48, 0.48]) for (const z of [-0.46, 0.46]) b.box([x - 0.02, x + 0.02, 0, 1, z - 0.04, z + 0.04], c, 0.4);
    for (const y of [0.04, 0.27, 0.5, 0.73, 0.96]) b.box([-0.5, 0.5, y, y + 0.02, -0.5, 0.5], shade(c, 0.15), 0.4);
    b.box([-0.42, -0.05, 0.06, 0.2, -0.4, 0.4], '#c9a66b');
    b.box([0.05, 0.42, 0.52, 0.66, -0.4, 0.4], '#d6dde3');
  },
  'storage-box': (b, c) => {
    b.box([-0.48, 0.48, 0, 0.88, -0.48, 0.48], c, 0.3);
    b.box([-0.5, 0.5, 0.88, 1, -0.5, 0.5], shade(c, -0.25), 0.3);
    for (const x of [-0.5, 0.48]) b.box([x, x + 0.02, 0.7, 0.88, -0.15, 0.15], shade(c, -0.25));
  },
  workbench: (b, c) => {
    b.box([-0.5, 0.5, 0.92, 1, -0.5, 0.5], c);
    legs(b, 0.92, 0.05, 0.06, shade(c, -0.25));
    b.box([-0.46, 0.46, 0.15, 0.18, -0.46, 0.46], shade(c, -0.1));
    b.box([-0.45, -0.3, 0.84, 0.92, 0.4, 0.5], METAL, 0.4);
  },
  toolbox: (b, c) => {
    b.box([-0.5, 0.5, 0, 0.68, -0.5, 0.48], c, 0.4);
    b.box([-0.5, 0.5, 0.68, 0.8, -0.5, 0.48], shade(c, -0.15), 0.4);
    for (const x of [-0.3, 0.3]) b.box([x - 0.03, x + 0.03, 0.8, 1, -0.05, 0.05], DARK);
    b.box([-0.3, 0.3, 0.92, 1, -0.06, 0.06], DARK);
    for (const x of [-0.3, 0.3]) b.box([x - 0.05, x + 0.05, 0.6, 0.74, 0.48, 0.5], METAL);
  },
  ladder: (b, c) => {
    for (const x of [-0.42, 0.42]) {
      b.rod([x, 0.01, 0.45], [x, 0.94, -0.12], 0.03, c);
      b.rod([x, 0.01, -0.46], [x, 0.94, -0.14], 0.025, c);
    }
    for (const y of [0.25, 0.5, 0.75]) {
      const z = 0.45 - (y / 0.94) * 0.57;
      b.box([-0.4, 0.4, y - 0.02, y, z - 0.08, z + 0.06], c, 0.5);
    }
    b.box([-0.45, 0.45, 0.94, 1, -0.22, 0], DARK);
  },
  bicycle: (b, c) => {
    // Length along x, wheels kept round whatever the item proportions.
    const { w, h } = b.s;
    const tube = 0.022;
    const R = Math.min(0.19 * w, 0.31 * h);
    const cx = 0.5 - (R + tube) / w;
    const cy = (R + tube) / h;
    for (const x of [-cx, cx]) {
      b.metric(new TorusGeometry(R, tube, 8, 32), DARK, [x, cy, 0], 0.9);
      b.wheel([x, cy, 0], 0.03, 0.08, METAL, 'z');
    }
    const rear: Vec = [-cx, cy, 0];
    const front: Vec = [cx, cy, 0];
    const bb: Vec = [-0.04, cy * 0.9, 0];
    const seat: Vec = [-0.13, 0.78, 0];
    const headTop: Vec = [0.2, 0.8, 0];
    const headBot: Vec = [0.23, 0.62, 0];
    for (const [a, z] of [[bb, seat], [seat, headTop], [bb, headBot], [bb, rear], [seat, rear], [headTop, headBot]] as const) b.rod(a, z, 0.014, c);
    b.rod(headBot, front, 0.012, METAL);
    b.rod(seat, [-0.14, 0.88, 0], 0.01, METAL);
    b.rod(headTop, [0.18, 0.93, 0], 0.012, DARK);
    b.rod([0.18, 0.93, -0.4], [0.18, 0.93, 0.4], 0.012, DARK);
    b.box([-0.24, -0.05, 0.88, 0.93, -0.1, 0.1], DARK);
    b.wheel(bb, 0.09, 0.012, METAL, 'z');
  },
  scooter: (b, c) => {
    const { w, h } = b.s;
    const R = Math.min(0.1, w * 0.09);
    const wx = 0.5 - R / w;
    const wy = R / h;
    for (const x of [-wx, wx]) b.wheel([x, wy, 0], R, 0.04, DARK, 'z');
    b.box([-0.36, 0.3, wy, wy + 0.04, -0.15, 0.15], c, 0.6);
    b.box([-0.46, -0.32, wy + 0.04, wy + 0.08, -0.1, 0.1], c);
    b.rod([wx, wy, 0], [0.3, 0.95, 0], 0.02, METAL);
    b.rod([0.3, 0.95, -0.42], [0.3, 0.95, 0.42], 0.02, DARK);
  },
  suitcase: (b, c) => {
    b.box([-0.5, 0.5, 0.06, 0.86, -0.5, 0.47], c, 0.5);
    for (const x of [-0.25, 0, 0.25]) b.box([x - 0.04, x + 0.04, 0.1, 0.82, 0.47, 0.5], shade(c, -0.15), 0.5);
    for (const x of [-0.25, 0.25]) b.box([x - 0.02, x + 0.02, 0.86, 0.97, -0.42, -0.36], METAL);
    b.box([-0.28, 0.28, 0.95, 1, -0.44, -0.34], DARK);
    for (const x of [-0.42, 0.42]) for (const z of [-0.4, 0.38]) b.cyl(x, z, 0.06, 0, 0.06, DARK);
  },
  vacuum: (b, c) => {
    b.box([-0.5, 0.5, 0, 0.08, -0.15, 0.5], shade(c, -0.4), 0.6);
    b.box([-0.4, 0.4, 0.08, 0.62, -0.45, 0.1], c, 0.4);
    b.cyl(0, 0.15, 0.25, 0.2, 0.55, glass('#cfd6dc', 0.45));
    b.rod([0, 0.62, -0.25], [0, 0.94, -0.28], 0.08, METAL);
    b.box([-0.3, 0.3, 0.93, 1, -0.4, -0.15], DARK);
    for (const x of [-0.42, 0.42]) b.cyl(x, -0.35, 0.1, 0, 0.08, DARK);
  },
  tires: (b, c) => {
    for (let i = 0; i < 4; i++) {
      const y = 0.125 + i * 0.25;
      const t = b.mesh(new TorusGeometry(0.37, 0.12, 12, 32), b.paint(c, 0.95), [0, y, 0]);
      t.rotation.x = Math.PI / 2;
      b.cyl(0, 0, 0.26, y - 0.07, y + 0.07, METAL);
    }
  },
  car: (b, c) => {
    // Length along z (front = +z); wheels kept round whatever the item proportions.
    const { w, h } = b.s;
    const R = Math.min(0.32, h * 0.22);
    const tw = Math.min(0.2, w * 0.11);
    const wx = 0.5 - tw / 2 / w;
    const wy = R / h;
    b.box([-0.46, 0.46, 0.13, 0.48, -0.49, 0.49], c, 0.35);
    b.box([-0.43, 0.43, 0.48, 0.93, -0.28, 0.16], c, 0.35);
    b.box([-0.44, 0.44, 0.53, 0.88, -0.26, 0.14], tint());
    b.beam([0, 0.48, 0.4], [0, 0.92, 0.16], 0.84, 0.015, tint());
    b.beam([0, 0.48, -0.42], [0, 0.92, -0.27], 0.84, 0.015, tint());
    for (const z of [-0.5, 0.47]) b.box([-0.48, 0.48, 0.12, 0.22, z, z + 0.03], DARK);
    for (const x of [-0.36, 0.36]) {
      b.box([x - 0.07, x + 0.07, 0.36, 0.42, 0.49, 0.5], glow('#fff6dc', 0.8));
      b.box([x - 0.07, x + 0.07, 0.36, 0.42, -0.5, -0.49], glow('#d0201a', 0.6));
    }
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) {
        b.wheel([sx * wx, wy, sz * 0.32], R, tw, '#151515', 'x');
        b.wheel([sx * wx, wy, sz * 0.32], R * 0.55, tw * 1.02, METAL, 'x');
      }
  },
  'christmas-tree': (b, c) => {
    b.cyl(0, 0, 0.18, 0, 0.1, '#8a2c2c', 0.22);
    b.cyl(0, 0, 0.04, 0.1, 0.2, BARK);
    b.cone(0, 0, 0.5, 0.15, 0.5, c);
    b.cone(0, 0, 0.4, 0.38, 0.72, shade(c, 0.06));
    b.cone(0, 0, 0.3, 0.6, 0.94, shade(c, 0.12));
    b.sphere(0, 0.955, 0, 0.035, glow('#ffd34d', 1.2));
    for (const [x, y, z, col] of [
      [0.36, 0.22, 0, '#d0201a'],
      [-0.25, 0.24, 0.26, '#ffd34d'],
      [0.05, 0.46, -0.3, '#d0201a'],
      [-0.25, 0.5, -0.05, '#3d85c6'],
      [0.18, 0.7, 0.12, '#ffd34d'],
    ] as const)
      b.sphere(x, y, z, 0.03, col);
  },
  // ---- Decoration ----
  rug: (b, c) => mat(b, c, 0.08),
  'round-rug': (b, c) => {
    b.cyl(0, 0, 0.5, 0, 0.9, c);
    b.cyl(0, 0, 0.38, 0, 1, shade(c, 0.2));
  },
  plant: (b, c) => pottedPlant(b, '#d9d4cc', c, 0.25),
  curtains: (b, c) => {
    b.box([-0.5, 0.5, 0.97, 1, -0.3, 0.1], METAL, 0.3);
    const n = 7;
    for (const [x0, x1] of [[-0.5, -0.06], [0.06, 0.5]] as const) {
      const fw = (x1 - x0) / n;
      for (let i = 0; i < n; i++) {
        const z: [number, number] = i % 2 ? [-0.1, 0.4] : [-0.4, 0.1];
        b.box([x0 + i * fw, x0 + (i + 1) * fw, 0, 0.965, ...z], i % 2 ? c : shade(c, -0.08), 0.95);
      }
    }
  },
  'wall-art': (b, c) => {
    framed(b, '#2a2522', WHITE, 0.03);
    b.box([-0.36, 0.36, 0.14, 0.86, 0.2, 0.25], c, 0.9);
    b.box([-0.25, 0.05, 0.25, 0.6, 0.25, 0.28], shade(c, -0.35), 0.9);
    b.box([0.05, 0.28, 0.45, 0.78, 0.25, 0.28], shade(c, 0.4), 0.9);
  },
  'wall-mirror': (b, c) => framed(b, c, mirror(), 0.05),
  cushions: (b, c) => {
    const a = b.sphere(0, 0.3, -0.05, 0.5, c);
    a.scale.set(0.95, 0.6, 0.9);
    const k = b.sphere(0.04, 0.62, 0.06, 0.5, shade(c, 0.2));
    k.scale.set(0.8, 0.5, 0.75);
    k.rotation.y = 0.4;
  },
  'wall-shelf': (b, c) => {
    b.box([-0.5, 0.5, 0, 1, -0.44, 0.5], c, 0.6);
    b.box([-0.5, 0.5, 0, 1, -0.5, -0.44], shade(c, -0.25));
  },
};

/** Whether a catalog id has a dedicated procedural model (otherwise a plain box is drawn). */
export const hasProceduralModel = (catalogId: string) => Object.prototype.hasOwnProperty.call(MODELS, catalogId);

function bed(b: Builder, c: string, double: boolean) {
  b.box([-0.5, 0.5, 0, 0.35, -0.5, 0.5], WOOD);
  b.box([-0.48, 0.48, 0.35, 0.75, -0.44, 0.49], WHITE);
  b.box([-0.49, 0.49, 0.55, 0.78, -0.1, 0.5], c);
  b.box([-0.5, 0.5, 0, 1, -0.5, -0.44], WOOD);
  const pillows: [number, number][] = double ? [[-0.44, -0.04], [0.04, 0.44]] : [[-0.32, 0.32]];
  for (const [x0, x1] of pillows) b.box([x0, x1, 0.75, 0.9, -0.42, -0.24], '#ffffff');
}

function sofa(b: Builder, c: string, arm: number) {
  const a = 0.5 - arm;
  b.box([-0.5, 0.5, 0.08, 0.5, -0.5, 0.5], c);
  b.box([-0.5, 0.5, 0.08, 1, -0.5, -0.22], shade(c, -0.08));
  b.box([-0.5, -a, 0.08, 0.7, -0.5, 0.5], shade(c, -0.05));
  b.box([a, 0.5, 0.08, 0.7, -0.5, 0.5], shade(c, -0.05));
  b.box([-a + 0.01, a - 0.01, 0.5, 0.6, -0.22, 0.48], shade(c, 0.12));
  for (const x of [-0.45, 0.45]) for (const z of [-0.45, 0.45]) b.box([x - 0.03, x + 0.03, 0, 0.08, z - 0.03, z + 0.03], DARK);
}

function table(b: Builder, c: string, leg: number) {
  b.box([-0.5, 0.5, 0.92, 1, -0.5, 0.5], c);
  legs(b, 0.92, leg / 2 + 0.02, leg, shade(c, -0.15));
}

let blobTex: DataTexture | null = null;
/** Alpha of a soft rounded rectangle: dark under the item, fading out past its edges. */
function blobTexture(): DataTexture {
  if (blobTex) return blobTex;
  const n = 64;
  const data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      // Distance outside a rectangle inset by the fade margin (normalised so the edge is 1).
      const dx = Math.max(0, Math.abs((x + 0.5) / n - 0.5) * 2 - 0.55) / 0.45;
      const dy = Math.max(0, Math.abs((y + 0.5) / n - 0.5) * 2 - 0.55) / 0.45;
      const a = Math.round(Math.pow(Math.max(0, 1 - Math.hypot(dx, dy)), 1.8) * 255);
      data.set([a, a, a, 255], (y * n + x) * 4);
    }
  blobTex = new DataTexture(data, n, n);
  blobTex.magFilter = blobTex.minFilter = LinearFilter;
  blobTex.needsUpdate = true;
  return blobTex;
}

function contactShadow(w: number, d: number): Mesh {
  const pad = 0.12;
  const m = new Mesh(
    new PlaneGeometry(w + 2 * pad, d + 2 * pad).rotateX(-Math.PI / 2),
    new MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.42, alphaMap: blobTexture(), depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }),
  );
  m.position.y = 0.004;
  m.renderOrder = 1;
  m.name = 'Sombra de contacto';
  m.raycast = () => {};
  m.userData.contactShadow = true;
  return m;
}

/**
 * Resolvers may return models that share geometry/materials between instances (e.g. a loaded GLB).
 * Mark such meshes with userData.keepResources = true so disposeObject() leaves them alone,
 * or userData.keepGeometry = true to keep only the geometry (per-instance materials are disposed).
 */
export function buildFurniture(item: FurnitureItem, name?: string): Group {
  const cat = catalogById(item.catalogId);
  const color = item.color ?? cat?.color ?? '#a0a0a0';
  let model: Object3D | null = resolver?.(item) ?? null;
  if (!model) {
    const hd = isHighDetail() ? { body: bodyFinish(item.catalogId, color.toLowerCase()), color: color.toLowerCase() } : null;
    const b = new Builder(item.size, hd);
    (MODELS[item.catalogId] ?? ((bb: Builder, c: string) => bb.box([-0.5, 0.5, 0, 1, -0.5, 0.5], c)))(b, color);
    model = b.group;
  }
  model.scale.set(item.size.w, item.size.h, item.size.d);
  const g = new Group();
  g.add(model);
  // HD: soft contact shadow under items standing on the floor (rugs and mats are the floor).
  if (isHighDetail() && item.position[2] < 0.02 && item.size.h >= 0.05) g.add(contactShadow(item.size.w, item.size.d));
  g.position.set(item.position[0], item.position[2], -item.position[1]);
  g.rotation.y = item.rotationY;
  g.userData = { kind: 'furniture', id: item.id };
  g.name = `Mueble - ${name ?? cat?.name ?? item.catalogId}`;
  g.traverse((o) => {
    if (o !== g) o.userData = { ...o.userData, kind: 'furniture', id: item.id };
  });
  return g;
}
