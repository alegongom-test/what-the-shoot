import { z } from 'zod';

/** All lengths are in metres. 2D plan space is (x, y); in 3D, plan y maps to -z and height is +y. */
export const Vec2 = z.tuple([z.number(), z.number()]);
export type Vec2 = z.infer<typeof Vec2>;

export const Vec3 = z.tuple([z.number(), z.number(), z.number()]);
export type Vec3 = z.infer<typeof Vec3>;

/** A ring is a closed loop of points (first point NOT repeated at the end). */
export const Ring = z.array(Vec2);
export type Ring = z.infer<typeof Ring>;

/** Polygon = [outer, ...holes]. MultiPolygon = list of polygons. */
export const Polygon = z.array(Ring).min(1);
export type Polygon = z.infer<typeof Polygon>;
export const MultiPolygon = z.array(Polygon);
export type MultiPolygon = z.infer<typeof MultiPolygon>;

/** Material reference: a catalog id (texture) and/or a flat colour override. */
export const Material = z.object({
  id: z.string().optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
});
export type Material = z.infer<typeof Material>;

export const WallNode = z.object({ id: z.string(), p: Vec2 });
export type WallNode = z.infer<typeof WallNode>;

/**
 * What a wall edge is built as. Low barriers (parapets, railings, fences, hedges) are for
 * terraces, balconies and patios: they enclose rooms like walls but default to ~1 m high.
 */
export const WallKind = z.enum(['wall', 'parapet', 'railing', 'glass', 'fence', 'hedge', 'brick-wall', 'stone-wall', 'picket', 'mesh', 'reed', 'glass-wall', 'armor-glass']);
export type WallKind = z.infer<typeof WallKind>;
export const WALL_KINDS: { id: WallKind; name: string; thickness?: number; height?: number }[] = [
  { id: 'wall', name: 'Muro' },
  { id: 'parapet', name: 'Murete / antepecho', thickness: 0.2, height: 1.05 },
  { id: 'railing', name: 'Barandilla metálica', thickness: 0.06, height: 1.05 },
  { id: 'glass', name: 'Barandilla de cristal', thickness: 0.05, height: 1.05 },
  { id: 'fence', name: 'Valla de madera', thickness: 0.06, height: 1.2 },
  { id: 'hedge', name: 'Seto', thickness: 0.5, height: 1.3 },
  { id: 'brick-wall', name: 'Tapia de ladrillo', thickness: 0.24, height: 1.4 },
  { id: 'stone-wall', name: 'Muro de piedra seca', thickness: 0.45, height: 1 },
  { id: 'picket', name: 'Valla blanca de estacas', thickness: 0.06, height: 0.95 },
  { id: 'mesh', name: 'Valla de malla metálica', thickness: 0.05, height: 1.5 },
  { id: 'reed', name: 'Cañizo', thickness: 0.05, height: 1.6 },
  { id: 'glass-wall', name: 'Pared de cristal', thickness: 0.06 },
  { id: 'armor-glass', name: 'Pared de cristal blindado', thickness: 0.1 },
];
/** Garden kinds: a room closed only by these (and walls) is a patio rather than a terrace. */
export const GARDEN_KINDS: WallKind[] = ['fence', 'hedge', 'brick-wall', 'stone-wall', 'picket', 'mesh', 'reed'];
export const wallKindInfo = (k: WallKind | undefined) => WALL_KINDS.find((w) => w.id === (k ?? 'wall'))!;
/** Kinds that don't reach the ceiling and let light and views through (everything but full walls). */
export const isLowWall = (k: WallKind | undefined) => !!k && k !== 'wall' && !isGlassWall(k);
/** From floor to ceiling, but of glass. */
export const isGlassWall = (k: WallKind | undefined) => k === 'glass-wall' || k === 'armor-glass';

export const WallEdge = z.object({
  id: z.string(),
  a: z.string(),
  b: z.string(),
  thickness: z.number().positive(),
  /** Explicit height; default: plan wall height for walls, the kind's height for low barriers. */
  height: z.number().positive().optional(),
  kind: WallKind.optional(),
  /**
   * Curved wall: the arc's middle point lies this far (m) off the straight line a→b, to its left
   * (negative: to its right). Absent or ~0: straight. At most half the a–b distance (half circle).
   */
  sagitta: z.number().optional(),
  /** Material on the side to the left of a→b, and on the right. */
  materialLeft: Material.optional(),
  materialRight: Material.optional(),
});
export type WallEdge = z.infer<typeof WallEdge>;

export const WallGraph = z.object({
  nodes: z.array(WallNode),
  edges: z.array(WallEdge),
});
export type WallGraph = z.infer<typeof WallGraph>;

/**
 * Interior rooms have a ceiling; terraces/balconies and patios are open to the sky. A void has no
 * floor: from it one sees, and falls to, the floor below.
 */
export const RoomKind = z.enum(['interior', 'terrace', 'patio', 'void']);
export type RoomKind = z.infer<typeof RoomKind>;
export const ROOM_KINDS: { id: RoomKind; name: string; floor?: string }[] = [
  { id: 'interior', name: 'Interior' },
  { id: 'terrace', name: 'Terraza / balcón', floor: 'outdoor-tile' },
  { id: 'patio', name: 'Patio / jardín', floor: 'grass' },
  { id: 'void', name: 'Hueco sin suelo' },
];
export const isOutdoor = (r: { kind?: RoomKind }) => r.kind === 'terrace' || r.kind === 'patio';

export const Room = z.object({
  id: z.string(),
  name: z.string(),
  kind: RoomKind.optional(),
  /** Counter-clockwise ring along wall centre lines. */
  polygon: Ring,
  floorMaterial: Material.optional(),
  ceilingMaterial: Material.optional(),
  wallMaterial: Material.optional(),
  ceilingHeight: z.number().positive().optional(),
  hasCeiling: z.boolean().optional(),
  /**
   * Skirting boards along the room's walls (SKIRTING_TYPES id, 'none' for none; absent: the
   * default board). `color` and `height` override the type's. Not on tiled wall faces.
   */
  skirting: z
    .object({
      id: z.string().optional(),
      color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
      height: z.number().positive().optional(),
    })
    .optional(),
});
export type Room = z.infer<typeof Room>;

export const Opening = z.object({
  id: z.string(),
  edgeId: z.string(),
  kind: z.enum(['door', 'window']),
  /** Distance from edge start (node a) to the opening centre, metres. */
  offset: z.number(),
  width: z.number().positive(),
  height: z.number().positive(),
  sillHeight: z.number().nonnegative(),
});
export type Opening = z.infer<typeof Opening>;

export const FurnitureItem = z.object({
  id: z.string(),
  catalogId: z.string(),
  /** Centre of the footprint on the floor (x, y plan coords) and elevation. */
  position: Vec3,
  rotationY: z.number(),
  size: z.object({ w: z.number().positive(), d: z.number().positive(), h: z.number().positive() }),
  color: z.string().optional(),
  roomId: z.string().optional(),
});
export type FurnitureItem = z.infer<typeof FurnitureItem>;

export const BackgroundImage = z.object({
  url: z.string(),
  /** Metres per image pixel. */
  scale: z.number().positive(),
  offset: Vec2,
  rotation: z.number(),
  opacity: z.number().min(0).max(1),
});
export type BackgroundImage = z.infer<typeof BackgroundImage>;

/** Standard interior door height in metres. */
export const STANDARD_DOOR_HEIGHT = 2.03;
/** Entrance doors are wider and taller than interior ones. */
export const ENTRANCE_DOOR = { width: 1.0, height: 2.1 };

export const PlanSettings = z.object({
  wallHeight: z.number().positive(),
  wallThickness: z.number().positive(),
  ceiling: z.boolean(),
  gridSize: z.number().positive(),
  /** Default height for new doors (wall is filled above it up to the ceiling). */
  doorHeight: z.number().positive().default(STANDARD_DOOR_HEIGHT),
  /** Eye height for walk mode, 1.10–2.20 m. */
  walkEyeHeight: z.number().min(1.1).max(2.2).default(1.65),
});
export type PlanSettings = z.infer<typeof PlanSettings>;

/**
 * Property type. Apartments can't paint the exterior face of perimeter walls
 * (the outside of the building is not theirs); the rest can.
 */
export const PropertyType = z.enum(['house', 'apartment', 'commercial', 'office']);
export type PropertyType = z.infer<typeof PropertyType>;
export const PROPERTY_TYPES: { id: PropertyType; name: string; exteriorPaintable: boolean }[] = [
  { id: 'house', name: 'Casa', exteriorPaintable: true },
  { id: 'apartment', name: 'Apartamento', exteriorPaintable: false },
  { id: 'commercial', name: 'Local', exteriorPaintable: true },
  { id: 'office', name: 'Oficina', exteriorPaintable: true },
];
export const exteriorPaintable = (t: PropertyType) => PROPERTY_TYPES.find((p) => p.id === t)?.exteriorPaintable ?? true;

export const Light = z.object({
  id: z.string(),
  /** Ceiling lights hang just under the ceiling; floor lights are lamps standing on the floor. */
  kind: z.enum(['ceiling', 'floor']),
  /** Plan x, y and elevation of the light source. */
  position: Vec3,
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  /** Dimmer, 0–1 (older plans stored 0–3: clamped). */
  intensity: z.preprocess((v) => (typeof v === 'number' ? Math.min(1, Math.max(0, v)) : v), z.number().min(0).max(1)),
  /** Bulb power in lumens at full dimmer (≈800 lm is a typical 60 W-equivalent bulb). */
  lumens: z.number().min(50).max(10000).default(800),
  on: z.boolean().default(true),
  roomId: z.string().optional(),
});
export type Light = z.infer<typeof Light>;

/**
 * A user-imported 3D model ("objeto de estancia"). Furniture items reference it with
 * catalogId = `custom:<id>`. The model is normalised to a unit box and scaled to the item size.
 */
export const CustomModel = z.object({
  id: z.string(),
  name: z.string(),
  /** GLB location: https URL (Vercel Blob), data: URL, or `idb:<key>` for browser-local storage. */
  url: z.string(),
  /** Default size chosen by the user at import time. */
  size: z.object({ w: z.number().positive(), d: z.number().positive(), h: z.number().positive() }),
});
export type CustomModel = z.infer<typeof CustomModel>;
export const CUSTOM_PREFIX = 'custom:';

/**
 * An upper floor. The ground floor is the plan content itself (its footprint, walls, rooms…);
 * `levels` stacks further floors above it, each with its own geometry and objects.
 * Settings, custom models and the property type are shared by all floors.
 */
export const Level = z.object({
  id: z.string(),
  name: z.string(),
  footprint: MultiPolygon.default([]),
  walls: WallGraph.default({ nodes: [], edges: [] }),
  rooms: z.array(Room).default([]),
  openings: z.array(Opening).default([]),
  furniture: z.array(FurnitureItem).default([]),
  lights: z.array(Light).default([]),
  backgroundImage: BackgroundImage.optional(),
});
export type Level = z.infer<typeof Level>;

/** A photo of a room. `url`: https (Vercel Blob) or a data: URL (no account / offline). */
export const RoomPhoto = z.object({
  id: z.string(),
  url: z.string(),
  roomId: z.string().optional(),
  takenAt: z.string(),
});
export type RoomPhoto = z.infer<typeof RoomPhoto>;

/**
 * A stretch of the ground floor that sinks or rises: from its outline, a bank goes down or up to
 * `height` (see relief.ts). `water`: how deep it is at the bottom of a hollow.
 */
export const Relief = z.object({
  id: z.string(),
  ring: Ring.min(3),
  height: z.number().min(-2).max(3),
  bank: z.number().min(0.3).max(12).default(1.5),
  water: z.number().min(0.1).max(2).optional(),
  /** Of its bed; default: whatever the room it's in has. */
  material: Material.optional(),
});
export type Relief = z.infer<typeof Relief>;

/** The editable content of a plan (what the editor works on and the API stores). */
export const PlanContent = z.object({
  propertyType: PropertyType.default('apartment'),
  footprint: MultiPolygon,
  walls: WallGraph,
  rooms: z.array(Room),
  openings: z.array(Opening),
  furniture: z.array(FurnitureItem),
  lights: z.array(Light).default([]),
  customModels: z.array(CustomModel).default([]),
  /** Where the walk starts: an entrance door (preferred) or a room. */
  entrance: z.object({ kind: z.enum(['opening', 'room']), id: z.string() }).optional(),
  /** Exact walk start chosen by the user (overrides the entrance): plan point and facing (camera yaw). */
  startPoint: z.object({ p: Vec2, yaw: z.number() }).optional(),
  settings: PlanSettings,
  backgroundImage: BackgroundImage.optional(),
  /** Photos of the rooms, taken while measuring them with the phone (kept if the user chose to). */
  photos: z.array(RoomPhoto).optional(),
  /** Hollows and mounds of the ground floor. */
  relief: z.array(Relief).max(40).optional(),
  /** Floors above the ground floor, bottom to top. */
  levels: z.array(Level).default([]),
});
export type PlanContent = z.infer<typeof PlanContent>;

/** Fill defaults for plans saved by older versions. Throws if the content is invalid. */
export const normalizeContent = (c: unknown): PlanContent => PlanContent.parse(c);

/**
 * Versions of a plan ("variants" in code, so they're not confused with `Plan.version`, the
 * optimistic-concurrency counter). The plan's `content` is the version being edited, described by
 * `variant`; `variants` holds the other versions with their content. At most MAX_PLAN_VARIANTS in all.
 */
export const MAX_PLAN_VARIANTS = 5;
export const VariantInfo = z.object({
  id: z.string().min(1).max(40),
  name: z.string().trim().min(1).max(60),
  createdAt: z.string(),
});
export type VariantInfo = z.infer<typeof VariantInfo>;
export const PlanVariant = VariantInfo.extend({ updatedAt: z.string(), content: PlanContent });
export type PlanVariant = z.infer<typeof PlanVariant>;
const Variants = z.array(PlanVariant).max(MAX_PLAN_VARIANTS - 1);

export const Visibility = z.enum(['private', 'public']);
export type Visibility = z.infer<typeof Visibility>;

export const Plan = z.object({
  id: z.string(),
  ownerId: z.string(),
  name: z.string().min(1).max(120),
  version: z.number().int().nonnegative(),
  createdAt: z.string(),
  updatedAt: z.string(),
  thumbnailUrl: z.string().optional(),
  shareToken: z.string().optional(),
  /** 'public' plans appear in the Discover feed and on the owner's profile. Missing = private. */
  visibility: Visibility.optional(),
  publishedAt: z.string().optional(),
  content: PlanContent,
  /** The version `content` is (absent: the plan has never been versioned). */
  variant: VariantInfo.optional(),
  /** The other versions. */
  variants: Variants.optional(),
  /** Users the owner let edit the plan (after accepting their request). */
  collaborators: z.array(z.string()).optional(),
  /** Who last saved it. */
  updatedBy: z.string().optional(),
  /** Set by the API in lists and reads: the caller's role and, for shared plans, the owner. */
  role: z.enum(['owner', 'editor']).optional(),
  owner: z.object({ id: z.string(), name: z.string() }).optional(),
});
export type Plan = z.infer<typeof Plan>;

/** Client-generated ids let plans created offline keep their id once uploaded. */
export const PlanId = z.string().regex(/^[A-Za-z0-9_-]{8,32}$/);

/** Payloads accepted by the API. */
export const CreatePlanInput = z.object({
  id: PlanId.optional(),
  name: z.string().min(1).max(120),
  content: PlanContent.optional(),
  visibility: Visibility.optional(),
  variant: VariantInfo.optional(),
  variants: Variants.optional(),
});
export type CreatePlanInput = z.infer<typeof CreatePlanInput>;

export const UpdatePlanInput = z.object({
  name: z.string().min(1).max(120).optional(),
  content: PlanContent.optional(),
  thumbnailUrl: z.string().optional(),
  visibility: Visibility.optional(),
  variant: VariantInfo.optional(),
  variants: Variants.optional(),
  /** Version the client last saw; the update is rejected if the stored version differs. */
  version: z.number().int().nonnegative(),
});
export type UpdatePlanInput = z.infer<typeof UpdatePlanInput>;

export const DEFAULT_SETTINGS: PlanSettings = {
  wallHeight: 2.5,
  wallThickness: 0.15,
  ceiling: true,
  gridSize: 0.05,
  doorHeight: STANDARD_DOOR_HEIGHT,
  walkEyeHeight: 1.65,
};

export function emptyPlanContent(): PlanContent {
  return {
    propertyType: 'apartment',
    footprint: [],
    walls: { nodes: [], edges: [] },
    rooms: [],
    openings: [],
    furniture: [],
    lights: [],
    customModels: [],
    settings: { ...DEFAULT_SETTINGS },
    levels: [],
  };
}

