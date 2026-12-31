import { allLevelViews, area, groundOf, interiorPoint, pointInRing, catalogById, CUSTOM_PREFIX, isLow, levelStairs, levelVoids, SLAB_THICKNESS, stairRing, type FurnitureItem, type LevelStairs, type LevelVoids, type PlanContent, type Room } from '@wts/core';
import { Group, Light, Mesh, type Material, type Object3D } from 'three';
import { buildCeilingMesh, buildFloorMesh, buildFloors, buildSlabMesh, ceilingHeight, hasCeiling, innerRing } from './floors';
import { buildFurniture } from './furniture';
import { buildLight, lightRange } from './lights';
import { buildStairwell } from './stairwell';
import { buildRelief } from './relief';
import { buildRoomTrim } from './trim';
import { buildWallMesh, wallDescriptors } from './walls';

export type EntityKind = 'wall' | 'floor' | 'ceiling' | 'furniture' | 'light';

/** Display name of a furniture item (catalog name or the user's custom model name). */
export function furnitureName(content: PlanContent, catalogId: string): string {
  if (catalogId.startsWith(CUSTOM_PREFIX)) {
    const id = catalogId.slice(CUSTOM_PREFIX.length);
    return content.customModels?.find((m) => m.id === id)?.name ?? 'Objeto';
  }
  return catalogById(catalogId)?.name ?? catalogId;
}

interface Entry {
  key: string;
  obj: Object3D;
}

export function disposeObject(obj: Object3D) {
  obj.traverse((o) => {
    if (o instanceof Light) o.dispose();
    if (o instanceof Mesh && !o.userData.keepResources) {
      // keepGeometry: geometry shared between instances (loaded models), materials per instance.
      if (!o.userData.keepGeometry) o.geometry.dispose();
      const mats: Material[] = Array.isArray(o.material) ? o.material : [o.material];
      mats.forEach((m) => m.dispose());
    }
  });
}

/**
 * Builds and incrementally updates the 3D scene of a plan. Each entity is cached with a key
 * derived from everything that affects its geometry/material; only changed entities are rebuilt.
 * Every mesh carries userData { kind, id, roomId? | roomIds? } for raycasting.
 */
export class SceneBuilder {
  readonly root = new Group();
  readonly layers: Record<EntityKind, Group> = {
    wall: new Group(),
    floor: new Group(),
    ceiling: new Group(),
    furniture: new Group(),
    light: new Group(),
  };
  private cache: Record<EntityKind, Map<string, Entry>> = {
    wall: new Map(),
    floor: new Map(),
    ceiling: new Map(),
    furniture: new Map(),
    light: new Map(),
  };

  constructor() {
    for (const [k, g] of Object.entries(this.layers)) {
      g.name = { wall: 'Paredes', floor: 'Suelos', ceiling: 'Techos', furniture: 'Muebles', light: 'Luces' }[k as EntityKind];
      this.root.add(g);
    }
  }

  private sync(kind: EntityKind, items: { id: string; key: string; build: () => Object3D }[]) {
    const cache = this.cache[kind];
    const layer = this.layers[kind];
    const alive = new Set(items.map((i) => i.id));
    for (const [id, e] of cache) {
      if (!alive.has(id)) {
        layer.remove(e.obj);
        disposeObject(e.obj);
        cache.delete(id);
      }
    }
    for (const it of items) {
      const prev = cache.get(it.id);
      if (prev?.key === it.key) continue;
      if (prev) {
        layer.remove(prev.obj);
        disposeObject(prev.obj);
      }
      const obj = it.build();
      layer.add(obj);
      cache.set(it.id, { key: it.key, obj });
    }
  }

  /**
   * Build/refresh the scene of one floor (a level view). `wallBase` < 0 extends walls down to
   * cover the slab edge (upper floors). `stairs`: staircases that cut this floor's slab
   * (arriving from below) and its ceilings (leaving upwards).
   */
  update(content: PlanContent, opts: { wallBase?: number; stairs?: LevelStairs; voids?: LevelVoids } = {}): Group {
    const arriving = opts.stairs?.arriving ?? [];
    const own = opts.voids?.own ?? [];
    const ground = groundOf(content);
    const floorCuts = [...arriving.map(stairRing), ...own, ...(ground?.list ?? []).filter((r) => r.height < 0).map((r) => r.ring)];
    const ceilingCuts = [...(opts.stairs?.leaving ?? []).map(stairRing), ...(opts.voids?.above ?? [])];
    // The rooms that have a floor.
    const solid = own.length ? content.rooms.filter((r) => r.kind !== 'void') : content.rooms;
    // A house in the middle of a yard or of a deck: each has its own floor, and the big one goes around it.
    const middles = content.rooms.map((r) => ({ r, size: area(r.polygon), p: interiorPoint(r.polygon) }));
    const inside = (r: Room) => middles.filter((o) => o.r !== r && o.r.kind !== 'void' && o.size < area(r.polygon) && pointInRing(o.p, r.polygon)).map((o) => o.r.polygon);
    const cutKey = (rings: unknown[]) => (rings.length ? JSON.stringify(rings) : '');
    this.sync(
      'wall',
      wallDescriptors(content, opts.wallBase ?? 0).map((w) => ({
        id: w.edge.id,
        key: JSON.stringify([w.ring, w.base, w.height, w.endCover, w.colors, w.finishes, w.roomIds, w.openings, w.edge.thickness, w.edge.kind, w.entranceId]),
        build: () => buildWallMesh(w),
      })),
    );

    if (content.rooms.length) {
      // Wall faces carrying a finish (tiles stop the skirting): a change rebuilds the trims.
      const tiledKey = JSON.stringify(content.walls.edges.filter((e) => e.materialLeft?.id || e.materialRight?.id).map((e) => [e.id, e.materialLeft?.id, e.materialRight?.id]));
      this.sync(
        'floor',
        [
          ...solid.map((r) => ({ r, cuts: [...floorCuts, ...inside(r)] })).map(({ r, cuts }) => ({
            id: r.id,
            key: JSON.stringify([r.polygon, r.floorMaterial, r.name, r.kind]) + cutKey(cuts),
            build: () => buildFloorMesh(r, cuts),
          })),
          // Upper floors: what the slab shows from below and at its edges.
          ...(opts.wallBase ? solid : []).map((r) => ({ r, within: inside(r) })).map(({ r, within }) => ({
            id: `slab:${r.id}`,
            key: JSON.stringify([r.polygon, r.name, r.kind, r.floorMaterial?.color, opts.wallBase]) + cutKey([...floorCuts, ...within]),
            build: () => buildSlabMesh(r, [...floorCuts, ...within], [...arriving.map(stairRing), ...within], -opts.wallBase!),
          })),
          // Skirting boards and (HD) corner shading: they follow the walls, the doors and tiled faces.
          ...solid.map((r) => ({
            id: `trim:${r.id}`,
            key: JSON.stringify([
              innerRing(content, r.polygon),
              r.kind,
              r.skirting,
              r.skirting?.id === 'ceramic' ? r.floorMaterial : null,
              content.openings.filter((o) => o.kind === 'door' || o.sillHeight < 0.2),
              tiledKey,
            ]),
            build: () => buildRoomTrim(content, r) ?? new Group(),
          })),
          ...stairwellItems(arriving),
          ...(ground ? [{ id: 'relief', key: JSON.stringify([content.relief, content.rooms.map((r) => [r.polygon, r.kind, r.floorMaterial])]), build: () => buildRelief(content, ground) }] : []),
        ],
      );
    } else {
      const meshes = buildFloors(content, floorCuts);
      this.sync('floor', [
        ...meshes.map((m, i) => ({ id: m.userData.id as string, key: JSON.stringify(content.footprint[i]) + cutKey(floorCuts), build: () => m })),
        ...stairwellItems(arriving),
      ]);
      // Unused prebuilt meshes (cache hits) must be released.
      for (const m of meshes) if (!m.parent) disposeObject(m);
    }

    this.sync(
      'ceiling',
      content.rooms
        .filter((r) => hasCeiling(content, r))
        .map((r) => ({ r, cuts: [...(isLow(content, r) ? [] : ceilingCuts), ...inside(r)] }))
        .map(({ r, cuts }) => ({
          id: r.id,
          key: JSON.stringify([innerRing(content, r.polygon, true), r.ceilingMaterial, ceilingHeight(content, r), r.name]) + cutKey(cuts),
          build: () => buildCeilingMesh(content, r, cuts),
        })),
    );

    this.sync(
      'furniture',
      content.furniture.map((f) => {
        const name = furnitureName(content, f.catalogId);
        return { id: f.id, key: JSON.stringify([f, name]), build: () => buildFurniture(f, name) };
      }),
    );

    this.sync(
      'light',
      (content.lights ?? []).map((l) => {
        const range = Math.round(lightRange(content, l) * 100) / 100;
        return { id: l.id, key: JSON.stringify([l, range]), build: () => buildLight(l, { range }) };
      }),
    );
    return this.root;
  }

  /**
   * Force a rebuild on the next update() — e.g. after floor textures or a custom model finished
   * loading. Without `ids`, every entity of that kind is rebuilt.
   */
  invalidate(kind: EntityKind, ids?: Iterable<string>) {
    const cache = this.cache[kind];
    const list = ids ? [...ids] : [...cache.keys()];
    for (const id of list) {
      const e = cache.get(id);
      if (e) e.key = '\u0000stale';
    }
  }

  objectFor(kind: EntityKind, id: string): Object3D | undefined {
    return this.cache[kind].get(id)?.obj;
  }

  dispose() {
    for (const kind of Object.keys(this.cache) as EntityKind[]) {
      for (const e of this.cache[kind].values()) {
        this.layers[kind].remove(e.obj);
        disposeObject(e.obj);
      }
      this.cache[kind].clear();
    }
  }
}

const stairwellItems = (stairs: FurnitureItem[]) =>
  stairs.map((f) => ({ id: `stairwell-${f.id}`, key: JSON.stringify([f.position, f.size, f.rotationY]), build: () => buildStairwell(f) }));

export function buildScene(content: PlanContent): Group {
  return new SceneBuilder().update(content);
}

/** Every floor of the plan stacked at its elevation (exports, read-only viewers). */
export function buildBuilding(content: PlanContent): Group {
  if (!content.levels?.length) return buildScene(content);
  const stack = new LevelStack();
  stack.update(buildingItems(content));
  return stack.root;
}

export interface StackItem {
  /** Stable key (level id, or 'ground'). */
  key: string;
  content: PlanContent;
  /** Vertical offset of this floor. */
  y: number;
  wallBase?: number;
  /** Include the floor's lights (off for context floors: they cost a light each). */
  lights?: boolean;
  /** Stairwells cut in this floor's slab and ceilings. */
  stairs?: LevelStairs;
  voids?: LevelVoids;
}

/** Several floors, each with its own incremental SceneBuilder, under one root. */
export class LevelStack {
  readonly root = new Group();
  private builders = new Map<string, SceneBuilder>();

  update(items: StackItem[]) {
    const alive = new Set(items.map((i) => i.key));
    for (const [k, b] of this.builders) {
      if (alive.has(k)) continue;
      this.root.remove(b.root);
      b.dispose();
      this.builders.delete(k);
    }
    for (const it of items) {
      let b = this.builders.get(it.key);
      if (!b) {
        b = new SceneBuilder();
        this.builders.set(it.key, b);
        this.root.add(b.root);
      }
      b.update(it.lights === false ? { ...it.content, lights: [] } : it.content, { wallBase: it.wallBase, stairs: it.stairs, voids: it.voids });
      b.root.position.y = it.y;
    }
    return this.root;
  }

  get all(): SceneBuilder[] {
    return [...this.builders.values()];
  }

  invalidate(kind: EntityKind) {
    for (const b of this.builders.values()) b.invalidate(kind);
  }

  dispose() {
    for (const b of this.builders.values()) {
      this.root.remove(b.root);
      b.dispose();
    }
    this.builders.clear();
  }
}

/** Stack items for every floor of a plan at its elevation. */
export function buildingItems(content: PlanContent, opts: { lights?: boolean } = {}): StackItem[] {
  return allLevelViews(content).map(({ info, content: v }) => ({
    key: info.id ?? 'ground',
    content: v,
    y: info.elevation,
    wallBase: info.index ? -SLAB_THICKNESS : 0,
    lights: opts.lights,
    stairs: levelStairs(content, info.id),
    voids: levelVoids(content, info.id),
  }));
}
