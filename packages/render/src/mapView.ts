import { catalogById, groundOf, listLevels, type Ground, pointInRing, signedArea, subtractShape, type MultiPolygon, type PlanContent, type Ring } from '@wts/core';
import { liftRing, type GameMap } from '@wts/maps';
import { buildBorder, canHide, Lift, type Roller, type Thing, type World } from '@wts/sim';
import { buildingItems, LevelStack, setBreakable, setHighDetail } from '@wts/three-builder';
import { floorThumbnail, installFloorTextures } from '@wts/three-builder/textures';
import {
  BufferAttribute,
  BufferGeometry,
  type Box3,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  MeshStandardMaterial,
  Path,
  PlaneGeometry,
  PointLight,
  RepeatWrapping,
  Shape,
  ShapeGeometry,
  SRGBColorSpace,
  TextureLoader,
  Vector2,
  Vector3,
  type Material,
  type Object3D,
  type Texture,
} from 'three';
import { BorderView, DomeView } from './borderView';
import { Holes } from './holes';
import { LiftView } from './liftView';
import { mergeChunks, type Chunk } from './merge';
import type { Quality } from './quality';
import { SeaView } from './seaView';
import { waterMaterial } from './water';
import { Wreckage, type Stretch } from './wreckage';

/**
 * Graphics of a map, built with the plan engine and then batched for the game: a plan is
 * hundreds of small meshes, one per part of each piece of furniture, which would be thousands of
 * draw calls. Everything that never moves is merged by kind of surface (colours go into the
 * vertices) and split into areas, so that what's out of view isn't drawn.
 */
export interface LampSpot {
  at: Vector3;
  color: Color;
  intensity: number;
  range: number;
}

export interface LooseProp {
  id: string;
  /** It on its own. Empty until it's woken. */
  object: Object3D;
  /** It's about to move: from now on it's drawn by itself, not with those around. */
  wake: () => void;
}

/** A chunk, and what it's part of: a piece of furniture, a fence, or a surface that may get holes. */
interface Tagged extends Chunk {
  thing?: string;
  fence?: boolean;
  skin?: boolean;
}

/** Side of the areas the map is split into, metres. */
const AREA = 14;

const LOOSE = (id: string) => !!catalogById(id)?.loose;

interface Surface {
  color?: Color;
  map?: Texture | null;
  alphaMap?: Texture | null;
  bumpMap?: Texture | null;
  bumpScale?: number;
  roughnessMap?: Texture | null;
  roughness?: number;
  metalness?: number;
  emissive?: Color;
  emissiveIntensity?: number;
}

/** Turns the engine's materials into the few the game uses. */
class Materials {
  private cache = new Map<string, Material>();
  constructor(private q: Quality) {}

  get(source: Material): { key: string; material: Material; color: Color } {
    const s = source as Material & Surface;
    const color = (s.color ?? new Color(1, 1, 1)).clone();
    const glow = s.emissive && (s.emissiveIntensity ?? 1) > 0 && s.emissive.getHex() ? s.emissive : null;
    const basic = source instanceof MeshBasicMaterial;
    const rough = Math.round((s.roughness ?? 0.9) * 5) / 5;
    const metal = Math.round((s.metalness ?? 0) * 3) / 3;
    const see = source.transparent;
    const detail = this.q.detail && !basic;
    // Details of furniture all get the same small pull, whatever their order: one material does for all of them.
    const [factor, units] = source.polygonOffset ? [source.polygonOffsetFactor, source.polygonOffsetFactor ? source.polygonOffsetUnits : -6] : [0, 0];
    if (source.userData.water) {
      const key = `water|${source.opacity}`;
      const material = this.cache.get(key) ?? waterMaterial(source, this.q.detail);
      this.cache.set(key, material);
      return { key, material, color };
    }
    const key = [
      basic ? 'b' : 's', s.map?.uuid, s.alphaMap?.uuid, detail && s.bumpMap?.uuid, detail && s.roughnessMap?.uuid, detail && rough, detail && metal,
      glow && `${glow.getHexString()}${s.emissiveIntensity}`, source.side, see && source.opacity.toFixed(2), source.alphaTest, source.depthWrite, factor, units,
    ].join('|');
    let material = this.cache.get(key);
    if (!material) {
      const common = {
        map: s.map ?? null, side: source.side, transparent: see, opacity: source.opacity, alphaTest: source.alphaTest, depthWrite: source.depthWrite, vertexColors: true,
        polygonOffset: source.polygonOffset, polygonOffsetFactor: factor, polygonOffsetUnits: units,
      };
      const lit = { ...common, emissive: glow ?? new Color(0), emissiveIntensity: glow ? (s.emissiveIntensity ?? 1) : 0 };
      if (basic) material = new MeshBasicMaterial({ ...common, alphaMap: s.alphaMap ?? null });
      else if (!detail) material = new MeshLambertMaterial(lit);
      else
        material = new MeshStandardMaterial({
          ...lit, roughness: Math.max(0.15, rough), metalness: metal * 0.85, bumpMap: s.bumpMap ?? null, bumpScale: s.bumpScale ?? 1, roughnessMap: s.roughnessMap ?? null,
        });
      // Walls and ceilings block the sun whichever way they face.
      material.shadowSide = DoubleSide;
      this.cache.set(key, material);
    }
    return { key, material, color };
  }

  get all() {
    return [...this.cache.values()];
  }
}

/**
 * What's painted on the ground: lanes and the rosette of the arena, which cross and pile up. They don't count for
 * depth and are drawn after the rest, in the order of the plan: the last one is on top, without any flicker.
 */
const PAINTED = new Set(['dirt-track', 'arena-floor']);

/** Something flat, in small triangles that follow the ground. Already where it goes. `base`: height it was put at. */
function draped(geo: BufferGeometry, matrix: Matrix4, ground: Ground, base: number): BufferGeometry {
  const names = ['position', 'normal', 'uv', 'color'].filter((n) => geo.getAttribute(n));
  const of = (i: number) => names.map((name) => {
    const a = geo.getAttribute(name)!;
    const v = Array.from({ length: a.itemSize }, (_, k) => a.getComponent(i, k));
    return name === 'position' ? new Vector3(...(v as [number, number, number])).applyMatrix4(matrix).toArray() : name === 'normal' ? new Vector3(...(v as [number, number, number])).transformDirection(matrix).toArray() : v;
  });
  type Corner = number[][];
  const out: number[][] = names.map(() => []);
  const gap = (a: Corner, b: Corner) => Math.hypot(a[0]![0]! - b[0]![0]!, a[0]![2]! - b[0]![2]!);
  const half = (a: Corner, b: Corner): Corner => a.map((v, k) => v.map((x, i) => (x + b[k]![i]!) / 2));
  const cut = (a: Corner, b: Corner, c: Corner) => {
    const [ab, bc, ca] = [gap(a, b), gap(b, c), gap(c, a)];
    const most = Math.max(ab, bc, ca);
    if (most > 0.6) {
      // (Always across the longest side, so that neighbours agree.)
      if (most === ab) { const m = half(a, b); cut(a, m, c); cut(m, b, c); }
      else if (most === bc) { const m = half(b, c); cut(a, b, m); cut(a, m, c); }
      else { const m = half(c, a); cut(a, b, m); cut(m, b, c); }
      return;
    }
    for (const v of [a, b, c]) v.forEach((x, k) => out[k]!.push(...(k ? x : [x[0]!, x[1]! - base + ground.at(x[0]!, -x[2]!), x[2]!])));
  };
  const n = geo.index?.count ?? geo.getAttribute('position')!.count;
  const at = (i: number) => of(geo.index ? geo.index.getX(i) : i);
  for (let i = 0; i + 2 < n; i += 3) cut(at(i), at(i + 1), at(i + 2));
  const g = new BufferGeometry();
  names.forEach((name, k) => g.setAttribute(name, new BufferAttribute(new Float32Array(out[k]!), geo.getAttribute(name)!.itemSize)));
  return g;
}

/** The triangles of one material group, on their own. */
function subGeometry(g: BufferGeometry, start: number, count: number): BufferGeometry {
  const out = new BufferGeometry();
  const n = Math.min(count, (g.index?.count ?? g.getAttribute('position').count) - start);
  for (const name of ['position', 'normal', 'uv', 'color']) {
    const a = g.getAttribute(name);
    if (!a) continue;
    const data = new Float32Array(n * a.itemSize);
    for (let i = 0; i < n; i++) {
      const j = g.index ? g.index.getX(start + i) : start + i;
      for (let k = 0; k < a.itemSize; k++) data[i * a.itemSize + k] = a.getComponent(j, k);
    }
    out.setAttribute(name, new BufferAttribute(data, a.itemSize));
  }
  return out;
}

export class MapView {
  readonly root = new Group();
  readonly lamps: LampSpot[] = [];
  readonly props: LooseProp[] = [];
  readonly lifts: LiftView[];
  /** Window panes by opening id, and curtains and glass screens by the piece of furniture or the stretch of wall. */
  readonly panes = new Map<string, Object3D>();
  /** Resolves when it's complete. */
  readonly ready: Promise<void>;
  readonly stats = { meshes: 0, sourceMeshes: 0, triangles: 0 };
  private materials: Materials;
  private geometries: BufferGeometry[] = [];
  private flats: Material[] = [];
  /** Where the lamps that hang are, as `x,z`. */
  private ceilingLamps = new Set<string>();
  /** Pieces of each object that can be copied, and the copies made: one of each, however many wear it. */
  private pieces = new Map<string, Map<string, { material: Material; cast: boolean; list: Chunk[] }>>();
  private copies = new Map<string, Group>();

  constructor(
    readonly map: GameMap,
    private quality: Quality,
    /** Objects can be copied: it keeps what they're made of. */
    private copying = false,
    /** What can break in it, if anything can. */
    private world: World | null = null,
  ) {
    const breaks = world?.breaks;
    if (breaks) this.wreckage = new Wreckage(world!, breaks);
    if (breaks?.panels.length) this.holes = new Holes(world!, breaks);
    this.materials = new Materials(quality);
    installFloorTextures();
    setHighDetail(quality.hd);
    const stack = new LevelStack();
    setBreakable(breaks ? 1.5 : 0);
    stack.update(buildingItems(map.plan));
    setBreakable(0);
    setHighDetail(false);
    stack.root.updateMatrixWorld(true);
    for (const l of [map.plan, ...map.plan.levels]) for (const x of l.lights) if (x.kind === 'ceiling') this.ceilingLamps.add(`${x.position[0].toFixed(2)},${(-x.position[1]).toFixed(2)}`);
    this.batch(stack.root, map.plan);
    stack.dispose();
    if (this.holes) this.root.add(this.holes.rims);
    this.hang();
    const floors = listLevels(map.plan).map((l) => l.elevation);
    this.lifts = map.lifts.map((l) => new LiftView(new Lift(l, floors)));
    for (const l of this.lifts) this.root.add(l.root);
    const border = buildBorder(map.plan, map.border, map.lifts.flatMap(liftRing));
    if (border?.kind === 'sea') this.root.add((this.sea = new SeaView(map, border, this.quality.detail, pierced)).root);
    else if (border) {
      this.border = new BorderView(border);
      this.root.add(this.border.root);
      if (map.sealed) this.root.add((this.dome = new DomeView(border)).root);
    }
    this.ready = this.sea ? Promise.resolve() : this.addGround();
  }

  private batch(source: Object3D, plan: PlanContent) {
    const buckets = new Map<string, { material: Material; chunks: Tagged[]; cast: boolean; receive: boolean }>();
    /** Things on wheels, each on its own to be moved: around the middle of its base, but at its real height. */
    const wheeled = new Map((this.world?.rolling ? this.world.rollers : []).map((r) => [r.thing.id, { roller: r, chunks: new Map<string, { material: Material; list: Tagged[]; cast: boolean }>() }] as const));
    const loose = new Map<string, { origin: Vector3; chunks: Map<string, { material: Material; list: Chunk[] }> }>();
    const furniture = new Map([plan, ...plan.levels].flatMap((l) => l.furniture.map((f) => [f.id, f] as const)));
    const nested = nestedRooms(plan);
    const ground = groundOf(plan);
    /** One for each colour and finish: in the order they come, and never split by areas. */
    const painted: { material: Material; chunks: Tagged[] }[] = [];
    const centre = new Vector3();
    const visit = (o: Object3D, item: string | null) => {
      const u = o.userData as { doorLeaf?: boolean; pick?: boolean; glass?: boolean; kind?: string; id?: string; frail?: boolean };
      if (u.doorLeaf || u.pick || !o.visible) return;
      if (u.kind === 'furniture' && u.id) item = u.id;
      if (o instanceof PointLight) {
        this.lamps.push({ at: o.getWorldPosition(new Vector3()), color: o.color.clone(), intensity: o.intensity, range: o.distance });
        return;
      }
      if (o instanceof Mesh && (!(o.material as Material | undefined)?.isMaterial || (o.material as Material).visible)) {
        const geo = o.geometry as BufferGeometry;
        const mats = (Array.isArray(o.material) ? o.material : [o.material]) as Material[];
        const pos = geo.getAttribute('position');
        if (pos?.count) {
          this.stats.sourceMeshes++;
          const groups = mats.length > 1 && geo.groups.length ? geo.groups : [{ start: 0, count: Infinity, materialIndex: 0 }];
          let matrix = o.matrixWorld;
          // Rooms inside other rooms share the floor's height: lift them a hair.
          const depth = u.kind === 'floor' && u.id ? (nested.get(u.id) ?? 0) : 0;
          if (depth) matrix = new Matrix4().makeTranslation(0, depth * 0.006, 0).multiply(matrix);
          for (const gr of groups) {
            const src = mats[gr.materialIndex ?? 0] ?? mats[0]!;
            if (!src.visible || (src.transparent && src.opacity === 0)) continue;
            const { key, material, color } = this.materials.get(src);
            const part = groups.length > 1 ? subGeometry(geo, gr.start, gr.count) : geo;
            const f = item ? furniture.get(item) : undefined;
            const chunk: Tagged = { geo: part, matrix, color, thing: f?.id, fence: u.frail, skin: (!f || f.size.h < 0.05) && !src.userData.water };
            if (f && this.copying && canHide(f)) {
              let p = this.pieces.get(f.id);
              if (!p) this.pieces.set(f.id, (p = new Map()));
              const c = p.get(key);
              if (c) c.list.push(chunk);
              else p.set(key, { material, cast: o.castShadow || LOOSE(f.catalogId), list: [chunk] });
            }
            const screen = f && catalogById(f.catalogId)?.screen;
            if ((u.glass && u.kind === 'opening' && u.id) || screen) {
              const m = this.mesh([chunk], material);
              if (src.transparent) m.renderOrder = 2;
              else m.castShadow = m.receiveShadow = true;
              const id = screen ? f!.id : u.id!;
              const g = this.panes.get(id) ?? new Group();
              g.add(m);
              this.panes.set(id, g);
              this.root.add(g);
            } else if (f && LOOSE(f.catalogId)) {
              let l = loose.get(f.id);
              if (!l) loose.set(f.id, (l = { origin: new Vector3(f.position[0], 0, -f.position[1]), chunks: new Map() }));
              const c = l.chunks.get(key);
              if (c) c.list.push(chunk);
              else l.chunks.set(key, { material, list: [chunk] });
            } else if (f && wheeled.has(f.id)) {
              const { chunks } = wheeled.get(f.id)!;
              const c = chunks.get(key);
              if (c) c.list.push(chunk);
              else chunks.set(key, { material, list: [chunk], cast: o.castShadow });
            } else if (f && PAINTED.has(f.catalogId)) {
              if (ground) Object.assign(chunk, { geo: draped(part, matrix, ground, ground.at(f.position[0], f.position[1])), matrix: undefined });
              const last = painted[painted.length - 1];
              if (last?.material === material) last.chunks.push(chunk);
              else painted.push({ material, chunks: [chunk] });
            } else {
              if (!part.boundingBox) part.computeBoundingBox();
              part.boundingBox!.getCenter(centre).applyMatrix4(matrix);
              const k = `${key}|${o.castShadow}|${Math.floor(centre.x / AREA)}|${Math.floor(centre.z / AREA)}`;
              const b = buckets.get(k);
              if (b) b.chunks.push(chunk);
              else buckets.set(k, { material, chunks: [chunk], cast: o.castShadow, receive: o.receiveShadow });
            }
          }
        }
      }
      for (const c of o.children) visit(c, item);
    };
    visit(source, null);
    const solid: Chunk[] = [];
    const waiting: { stretch: Stretch; at: number }[] = [];
    let shadowed = 0;
    for (const b of buckets.values()) {
      const m = this.mesh(b.chunks, b.material);
      const stretches = this.breakable(m, b.chunks);
      const cast = b.cast && !b.material.transparent;
      // Those with holes in their texture cast their own shadow; the rest, all at once.
      m.castShadow = cast && b.material.alphaTest > 0;
      if (cast && !m.castShadow) {
        solid.push({ geo: m.geometry });
        for (const stretch of stretches) waiting.push({ stretch, at: shadowed + stretch.v0 });
        shadowed += m.geometry.getAttribute('position').count;
      }
      m.receiveShadow = true;
      if (b.material.transparent) m.renderOrder = 1;
      this.root.add(m);
    }
    if (solid.length) {
      const caster = (this.shadow = this.caster(solid));
      this.root.add(caster);
      for (const { stretch, at } of waiting) stretch.shadow = { geo: caster.geometry, v0: at };
    }
    painted.forEach(({ material, chunks }, i) => {
      const flat = material.clone();
      Object.assign(flat, { depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 });
      this.flats.push(flat);
      const m = this.mesh(chunks, flat);
      this.breakable(m, chunks);
      m.receiveShadow = true;
      m.renderOrder = 0.1 + i * 1e-4;
      this.root.add(m);
    });
    for (const { roller, chunks } of wheeled.values()) {
      const { home } = roller;
      const object = new Group();
      const back = new Matrix4().makeTranslation(-home.x, -home.y, -home.z);
      for (const { material, list, cast } of chunks.values()) {
        const own = list.map((c) => ({ ...c, skin: false, matrix: back.clone().multiply(c.matrix!) }));
        const m = this.mesh(own, material);
        this.breakable(m, own);
        m.castShadow = cast && !material.transparent;
        m.receiveShadow = true;
        if (material.transparent) m.renderOrder = 1;
        object.add(m);
      }
      object.position.set(home.x, home.y, home.z);
      this.rollers.push({ roller, object, went: 0 });
      this.root.add(object);
    }
    /** Until somebody knocks them, those of an area are drawn together: there may be a hundred. */
    const still = new Map<string, { material: Material; list: Chunk[]; count: number; hide: ((g: BufferGeometry) => void)[] }>();
    for (const [id, l] of loose) {
      // Around its own centre, so it can tumble.
      const object = new Group();
      const box = { lo: Infinity, hi: -Infinity };
      for (const { list } of l.chunks.values())
        for (const c of list) {
          c.geo.computeBoundingBox();
          const b = c.geo.boundingBox!.clone().applyMatrix4(c.matrix!);
          box.lo = Math.min(box.lo, b.min.y);
          box.hi = Math.max(box.hi, b.max.y);
        }
      l.origin.y = (box.lo + box.hi) / 2;
      const back = new Matrix4().makeTranslation(-l.origin.x, -l.origin.y, -l.origin.z);
      /** Takes it out of those that are still. */
      const gone: (() => void)[] = [];
      for (const [key, { material, list }] of l.chunks) {
        const k = `${key}|${Math.floor(l.origin.x / AREA)}|${Math.floor(l.origin.y / 3)}|${Math.floor(l.origin.z / AREA)}`;
        let s = still.get(k);
        if (!s) still.set(k, (s = { material, list: [], count: 0, hide: [] }));
        const from = s.count;
        s.list.push(...list);
        for (const c of list) s.count += c.geo.index?.count ?? c.geo.getAttribute('position').count;
        const to = s.count;
        s.hide.push((g) => gone.push(() => {
          g.index!.array.fill(0, from, to);
          g.index!.addUpdateRange(from, to - from);
          g.index!.needsUpdate = true;
        }));
      }
      object.position.copy(l.origin);
      object.userData.half = (box.hi - box.lo) / 2;
      let awake = false;
      const wake = () => {
        if (awake) return;
        awake = true;
        for (const f of gone) f();
        for (const { material, list } of l.chunks.values()) {
          const m = this.mesh(list.map((c) => ({ ...c, matrix: back.clone().multiply(c.matrix!) })), material);
          m.castShadow = m.receiveShadow = true;
          object.add(m);
        }
      };
      this.props.push({ id, object, wake });
      this.root.add(object);
    }
    for (const { material, list, hide } of still.values()) {
      const m = this.mesh(list, material);
      m.castShadow = m.receiveShadow = true;
      for (const f of hide) f(m.geometry);
      this.root.add(m);
    }
  }

  private readonly rollers: { roller: Roller; object: Group; went: number }[] = [];
  /** Takes what has wheels to where it is, smoothly, and tells which ones are to be heard. */
  roll(dt: number, heard?: (at: { x: number; y: number; z: number }, fast: boolean) => void) {
    const k = 1 - Math.exp(-dt * 22);
    for (const r of this.rollers) {
      const { roller, object: o } = r;
      const turn = roller.yaw - roller.home.yaw - o.rotation.y;
      const off = Math.atan2(Math.sin(turn), Math.cos(turn));
      const [dx, dy, dz] = [roller.x - o.position.x, roller.y - o.position.y, roller.z - o.position.z];
      const d = Math.hypot(dx, dy, dz);
      if (d < 1e-4 && Math.abs(off) < 1e-4) continue;
      // (Back in its place for a new match: at once.)
      const go = d > 3 ? 1 : k;
      o.position.set(o.position.x + dx * go, o.position.y + dy * go, o.position.z + dz * go);
      o.rotation.y += off * go;
      r.went += d * go;
      if (r.went > 0.55) {
        r.went = 0;
        if (go < 1) heard?.(o.position, (d * go) / Math.max(dt, 1e-3) > 2.6);
      }
    }
  }

  /** Another one just like it, around its own origin: the middle of its base. */
  copy(t: Thing): Group {
    let made = this.copies.get(t.id);
    if (!made) {
      made = new Group();
      const home = new Matrix4().makeRotationY(t.yaw).setPosition(t.x, t.y, t.z).invert();
      for (const { material, cast, list } of this.pieces.get(t.id)?.values() ?? []) {
        const m = this.mesh(list.map((c) => ({ ...c, matrix: home.clone().multiply(c.matrix!) })), material);
        m.castShadow = cast && !material.transparent;
        m.receiveShadow = true;
        if (material.transparent) m.renderOrder = 1;
        made.add(m);
      }
      this.copies.set(t.id, made);
    }
    return made.clone();
  }

  /** What casts the shadow of everything fixed, in one draw call. It's only there while the shadows are drawn. */
  private caster(chunks: Chunk[]): Mesh {
    const g = mergeChunks(chunks);
    if (this.holes && this.quality.shadows === 'live') {
      const data = new Float32Array(g.getAttribute('position').count * 4);
      let at = 0;
      for (const c of chunks) {
        const own = c.geo.getAttribute('aHole') as BufferAttribute | undefined;
        const n = c.geo.getAttribute('position').count * 4;
        if (own) data.set(own.array, at);
        else for (let i = 2; i < n; i += 4) data[at + i] = -1;
        at += n;
      }
      g.setAttribute('aHole', new BufferAttribute(data, 4));
    }
    for (const k of ['normal', 'uv', 'color']) g.deleteAttribute(k);
    this.geometries.push(g);
    const m = new Mesh(g, new MeshBasicMaterial({ side: DoubleSide, shadowSide: DoubleSide, colorWrite: false, depthWrite: false }));
    m.castShadow = true;
    m.frustumCulled = false;
    g.setDrawRange(0, 0);
    m.onBeforeShadow = () => g.setDrawRange(0, Infinity);
    m.onAfterShadow = () => g.setDrawRange(0, 0);
    return m;
  }

  private mesh(chunks: Chunk[], material: Material): Mesh {
    const g = mergeChunks(chunks);
    g.computeBoundingSphere();
    this.geometries.push(g);
    this.stats.meshes++;
    this.stats.triangles += g.index!.count / 3;
    const m = new Mesh(g, material);
    m.matrixAutoUpdate = true;
    return m;
  }

  /** A lamp with its ceiling far above (a void, two floors high) hangs from a cable. */
  private hang() {
    const { world } = this;
    if (!world) return;
    const chunks: Chunk[] = [];
    for (const { at } of this.lamps) {
      const top = world.ceilingHeight(at.x, at.z, at.y - 0.4);
      const length = top - at.y;
      if (!(length > 0.4) || length > 12 || !this.ceilingLamps.has(`${at.x.toFixed(2)},${at.z.toFixed(2)}`)) continue;
      chunks.push({ geo: new CylinderGeometry(0.018, 0.018, length, 6), matrix: new Matrix4().makeTranslation(at.x, at.y + length / 2, at.z), color: new Color('#25282b') }, { geo: new CylinderGeometry(0.05, 0.24, 0.2, 14), matrix: new Matrix4().makeTranslation(at.x, at.y + 0.19, at.z), color: new Color('#3a4045') });
    }
    if (!chunks.length) return;
    const { material } = this.materials.get(new MeshStandardMaterial({ roughness: 0.6 }));
    this.root.add(this.mesh(chunks, material));
    chunks.forEach((c) => c.geo.dispose());
  }

  // ---------- what breaks ----------
  private holes: Holes | null = null;
  private wreckage: Wreckage | null = null;
  private shadow: Mesh | null = null;
  /** Areas with walls or floors that may get holes. */
  private skins: { mesh: Mesh; whole: Material; box: Box3 }[] = [];

  private breakable(mesh: Mesh, chunks: Tagged[]): Stretch[] {
    if (!this.world?.breaks) return [];
    const out: Stretch[] = [];
    const skins: [number, number][] = [];
    let [v, i] = [0, 0];
    for (const c of chunks) {
      const nv = c.geo.getAttribute('position').count;
      const ni = c.geo.index?.count ?? nv;
      if (c.skin) skins.push([v, v + nv]);
      if (c.thing || c.fence) {
        const s: Stretch = { geo: mesh.geometry, v0: v, v1: v + nv, i0: i, i1: i + ni };
        this.wreckage!.add(s, c.thing ?? null);
        out.push(s);
      }
      v += nv;
      i += ni;
    }
    if (skins.length && this.holes?.mark(mesh.geometry, skins)) {
      mesh.geometry.computeBoundingBox();
      this.skins.push({ mesh, whole: mesh.material as Material, box: mesh.geometry.boundingBox!.clone().expandByScalar(0.2) });
    }
    return out;
  }
  /** Draws some cells and pieces as they are now in the world. */
  showBreaks(cells: Iterable<number>, pieces: Iterable<number>) {
    const breaks = this.world?.breaks;
    if (!breaks) return;
    let any = false;
    for (const c of cells) {
      any = true;
      if (!breaks.state[c]) continue;
      const { at } = breaks.place(c);
      const p = new Vector3(at.x, at.y, at.z);
      for (const s of this.skins) if (s.mesh.material === s.whole && s.box.containsPoint(p)) s.mesh.material = this.holes!.variant(s.whole);
    }
    if (any) {
      this.holes?.refresh();
      if (this.shadow && this.quality.shadows === 'live') this.shadow.customDepthMaterial = this.holes!.depth;
    }
    for (const i of pieces) {
      const p = breaks.pieces[i];
      if (p) this.tints.set(i, this.wreckage!.show(p));
    }
  }
  private tints = new Map<number, Color>();
  /** Colour of a piece, once it has been drawn broken. */
  tintOf(piece: number): Color | undefined {
    return this.tints.get(piece);
  }
  /** With every wall as if it had holes, for the graphics card to get ready. Returns how to undo it. */
  rehearse(): (() => void) | null {
    if (!this.holes) return null;
    const { rims } = this.holes;
    const was = { depth: this.shadow?.customDepthMaterial, rims: rims.visible, mats: this.skins.map((s) => s.mesh.material) };
    for (const s of this.skins) s.mesh.material = this.holes.variant(s.whole);
    if (this.shadow && this.quality.shadows === 'live') this.shadow.customDepthMaterial = this.holes.depth;
    return () => {
      this.skins.forEach((s, i) => (s.mesh.material = was.mats[i]!));
      if (this.shadow) this.shadow.customDepthMaterial = was.depth;
      rims.visible = was.rims;
    };
  }

  /** The surroundings, down to the horizon. */
  private async addGround() {
    const outdoor = this.map.border !== 'crater' && this.map.plan.rooms.some((r) => r.kind === 'patio');
    const tex = await new TextureLoader().loadAsync(floorThumbnail(this.map.border === 'crater' ? 'moon-dust' : outdoor ? 'grass' : 'gravel'));
    tex.wrapS = tex.wrapT = RepeatWrapping;
    tex.colorSpace = SRGBColorSpace;
    tex.repeat.set(220, 220);
    tex.anisotropy = 8;
    const material = new MeshLambertMaterial({ map: tex, color: outdoor ? '#c9d0bd' : '#a8a59e' });
    const hollows = (this.map.plan.relief ?? []).filter((r) => r.height < 0);
    const geo = hollows.length ? pierced(hollows.map((r) => r.ring)).geo : new PlaneGeometry(440, 440).rotateX(-Math.PI / 2);
    this.geometries.push(geo);
    const m = new Mesh(geo, material);
    m.position.y = -0.03;
    m.receiveShadow = true;
    this.ground = m;
    this.root.add(m);
  }
  private ground: Mesh | null = null;
  private border: BorderView | null = null;
  private dome: DomeView | null = null;
  private sea: SeaView | null = null;

  dispose() {
    this.root.removeFromParent();
    this.border?.dispose();
    this.dome?.dispose();
    this.sea?.dispose();
    this.holes?.dispose();
    this.lifts.forEach((l) => l.dispose());
    this.geometries.forEach((g) => g.dispose());
    [...this.materials.all, ...this.flats].forEach((m) => m.dispose());
    const g = this.ground?.material as MeshLambertMaterial | undefined;
    g?.map?.dispose();
    g?.dispose();
  }
}

/** The plane of the surroundings, without the places where the ground sinks, and the outlines of these. */
function pierced(rings: Ring[]): { geo: BufferGeometry; edges: Ring[] } {
  let left: MultiPolygon = [[[[-220, -220], [220, -220], [220, 220], [-220, 220]]]];
  for (const r of rings) left = subtractShape(left, r);
  const loop = (r: Ring) => r.map((p) => new Vector2(p[0], p[1]));
  const g = new ShapeGeometry(left.map((p) => {
    const s = new Shape(loop(p[0]!));
    s.holes = p.slice(1).map((h) => new Path(loop(h)));
    return s;
  }));
  const uv = g.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) + 220) / 440, (uv.getY(i) + 220) / 440);
  return { geo: g.rotateX(-Math.PI / 2), edges: left.flatMap((p, i) => (i ? p : p.slice(1))) };
}

/** Room id → how many rooms it's inside of. */
function nestedRooms(plan: PlanContent): Map<string, number> {
  const out = new Map<string, number>();
  for (const l of [plan, ...plan.levels]) {
    const size = l.rooms.map((r) => Math.abs(signedArea(r.polygon)));
    l.rooms.forEach((r, i) => {
      const n = l.rooms.filter((s, j) => size[j]! > size[i]! && r.polygon.every((p) => pointInRing(p, s.polygon))).length;
      if (n) out.set(r.id, n);
    });
  }
  return out;
}
