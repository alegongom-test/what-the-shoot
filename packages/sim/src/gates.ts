import { levelView, listLevels, nodeMap, roomAt, wallKindInfo, wallLength, wallPoint, wallTangent, type Opening, type PlanContent } from '@wts/core';
import type { GameMap } from '@wts/maps';
import { DIRS, type Nav } from './nav';
import { spotToWorld } from './rooms';
import { BODY_RADIUS, STEP, type BoxCollider, type Vec3, type World } from './world';

/**
 * Doors to pay for, against the undead. A zone is whatever is left between doors: nobody draws it. With
 * all of them closed, what can still be walked to from a place is its zone; the first one is where most
 * people appear. A zone opens when some open door joins it to one that's open already.
 *
 * It belongs to the prepared map and starts open; a match closes it (see `reset`). The state is a number
 * with a bit for each door, so that a client's copy can be told how they are.
 */
export const GATE = { reach: 1.3, /** Seconds it takes to go up. */ time: 1 };

/** Something that closes a way through: a door, or a window that would let one into a closed zone. */
export interface Shutter {
  /** The door it's part of; null: a window, which opens by itself once both sides are open. */
  gate: number | null;
  box: BoxCollider;
  /** Zones at its sides. */
  zones: number[];
  open: boolean;
}
export interface GateDef {
  index: number;
  name: string;
  price: number;
}
/** What comes before the number of a door in the shop. */
export const GATE_ITEM = 'g:';

export class Gates {
  /** One for each name: what's paid for at once. */
  readonly list: GateDef[] = [];
  readonly shutters: Shutter[] = [];
  /** Zone of each node; -1: under a door, or out of the paths. */
  readonly zone: Int16Array;
  zones = 0;
  /** The zone people start in. */
  start = 0;
  /** Where the box of reinforcements stays, if there's one. */
  readonly depot: Vec3 | null;
  /** Doors of the map that aren't on any way through, by name. */
  readonly astray: string[] = [];
  /** Doors opened so far, a bit for each. */
  bits = 0;
  /** Zones that are open now. */
  open: boolean[] = [];
  /** Changes whenever something opens or closes. */
  version = 0;
  /** Door over each node, or -1. */
  private cover: Int16Array;
  private all: number[];
  private rooms: { plan: PlanContent; elevation: number; zone: Map<string, number> }[];
  /** Zones that only a lift gets to, and those it comes from. */
  private lifted = new Map<number, Set<number>>();
  private jumps: Set<string>[] = [];

  constructor(
    map: GameMap,
    private world: World,
    private nav: Nav,
  ) {
    const n = nav.nodes.length;
    this.zone = new Int16Array(n).fill(-1);
    this.cover = new Int16Array(n).fill(-1);
    this.all = nav.mainNodes;
    this.rooms = listLevels(map.plan).map((l) => ({ plan: levelView(map.plan, l.id), elevation: l.elevation, zone: new Map() }));
    for (const g of map.gates) {
      const level = listLevels(map.plan).findIndex((l) => l.id === g.level);
      const found = level < 0 ? null : this.opening(level, g.p);
      if (!found) {
        this.astray.push(g.name);
        continue;
      }
      let gate = this.list.find((x) => x.name === g.name);
      if (!gate) this.list.push((gate = { index: this.list.length, name: g.name, price: g.price }));
      if (this.shutters.some((s) => s.box === found || (s.box.cx === found.cx && s.box.cz === found.cz && s.box.y0 === found.y0))) continue;
      this.shutters.push({ gate: gate.index, box: world.addShutter(found), zones: [], open: false });
    }
    this.flood();
    this.vote();
    const at = map.spawns.map((s) => this.zoneAt(spotToWorld(map.plan, s)));
    const size = this.count(this.zone);
    const people = this.count(at);
    for (let z = 1; z < this.zones; z++) if (people[z]! > people[this.start]! || (people[z] === people[this.start] && size[z]! > size[this.start]!)) this.start = z;
    this.windows();
    const depot = map.depot && spotToWorld(map.plan, map.depot);
    this.depot = depot && nav.reachable(depot) ? depot : null;
    this.reset(false);
  }

  private count(zones: ArrayLike<number>): number[] {
    const out = Array<number>(this.zones).fill(0);
    for (let i = 0; i < zones.length; i++) if (zones[i]! >= 0) out[zones[i]!]!++;
    return out;
  }

  /** The way through a wall closest to a point of a floor, closed. */
  private opening(level: number, p: readonly [number, number]): BoxCollider | null {
    const { plan } = this.rooms[level]!;
    const pos = nodeMap(plan.walls);
    let best: { box: BoxCollider; d: number } | null = null;
    for (const o of plan.openings) {
      if (o.kind === 'window' || o.sillHeight > STEP) continue;
      const box = this.shape(level, o, pos);
      const d = box ? Math.hypot(box.cx - p[0], box.cz + p[1]) : Infinity;
      if (box && d < Math.max(0.6, o.width / 2) && d < (best?.d ?? Infinity)) best = { box, d };
    }
    return best?.box ?? null;
  }
  private shape(level: number, o: Opening, pos: ReturnType<typeof nodeMap>): BoxCollider | null {
    const { plan, elevation } = this.rooms[level]!;
    const e = plan.walls.edges.find((x) => x.id === o.edgeId);
    const [a, b] = [e && pos.get(e.a), e && pos.get(e.b)];
    if (!e || !a || !b) return null;
    const c = wallPoint(a, b, e.sagitta, o.offset);
    const t = wallTangent(a, b, e.sagitta, o.offset);
    const wall = e.height ?? wallKindInfo(e.kind).height ?? plan.settings.wallHeight;
    const y0 = elevation + (o.sillHeight > 0.01 ? o.sillHeight : 0);
    // Between two low walls there's nothing over it: high enough for nobody to get over.
    const y1 = wall < 2 && o.kind !== 'window' ? elevation + 2.6 : elevation + Math.min(wall, o.sillHeight + o.height);
    const [hx, hz] = [Math.min(o.width, wallLength(a, b, e.sagitta)) / 2, Math.max(0.05, e.thickness / 2 - 0.02)];
    return { cx: c[0], cz: -c[1], hx, hz, ux: t[0], uz: -t[1], y0, y1, r: Math.hypot(hx, hz), move: true, shot: true, see: true, surface: 'metal' };
  }

  // ---------- zones ----------
  private flood() {
    const { nav, zone, cover } = this;
    this.shutters.forEach((s, i) => {
      for (const n of this.all) if (this.touches(s.box, nav.nodes[n]!)) cover[n] = i;
    });
    for (const s of this.all) {
      if (zone[s] !== -1 || cover[s] !== -1) continue;
      const stack = [s];
      zone[s] = this.zones;
      while (stack.length) {
        const a = stack.pop()!;
        for (let k = 0; k < 8; k++) {
          const b = nav.links[a * 8 + k]!;
          if (b < 0) continue;
          if (cover[b] !== -1) {
            const at = this.shutters[cover[b]!]!.zones;
            if (!at.includes(this.zones)) at.push(this.zones);
          } else if (zone[b] === -1) {
            zone[b] = this.zones;
            stack.push(b);
          }
        }
      }
      this.zones++;
    }
    const gated = new Set(this.shutters.flatMap((s) => s.zones));
    for (const stops of nav.stops) {
      const at = [...new Set(stops.filter((n) => n >= 0).map((n) => zone[n]!))].filter((z) => z >= 0);
      for (const z of at) if (!gated.has(z)) this.lifted.set(z, new Set([...(this.lifted.get(z) ?? []), ...at.filter((x) => x !== z)]));
    }
    for (const [i] of this.shutters.entries()) {
      const over = new Set<string>();
      for (const [a, list] of nav.hops) for (const b of list) if (this.crosses(this.shutters[i]!.box, nav.nodes[a]!, nav.nodes[b]!)) over.add(`${a}-${b}`);
      this.jumps.push(over);
    }
  }
  /** Whether a body standing there would be in the way of something. */
  private touches(b: BoxCollider, p: Vec3) {
    if (p.y + 1.7 < b.y0 || p.y > b.y1 - 0.05) return false;
    const [dx, dz] = [p.x - b.cx, p.z - b.cz];
    return Math.hypot(Math.max(0, Math.abs(dx * b.ux + dz * b.uz) - b.hx), Math.max(0, Math.abs(-dx * b.uz + dz * b.ux) - b.hz)) < BODY_RADIUS;
  }
  private crosses(b: BoxCollider, p: Vec3, q: Vec3) {
    const n = Math.ceil(Math.hypot(q.x - p.x, q.z - p.z) / 0.1);
    for (let i = 0; i <= n; i++) if (this.touches(b, { x: p.x + ((q.x - p.x) * i) / n, y: Math.max(p.y, q.y), z: p.z + ((q.z - p.z) * i) / n })) return true;
    return false;
  }
  /** Which zone each room is in: walls are what separates them, so it's nearly always a single one. */
  private vote() {
    const votes = new Map<string, number[]>();
    this.all.forEach((n) => {
      const z = this.zone[n]!;
      const at = z < 0 ? null : this.roomAt(this.nav.nodes[n]!);
      if (!at) return;
      const key = `${at.level}|${at.id}`;
      const list = votes.get(key) ?? Array<number>(this.zones).fill(0);
      list[z]!++;
      votes.set(key, list);
    });
    for (const [key, list] of votes) {
      const best = list.indexOf(Math.max(...list));
      const [level, id] = key.split('|') as [string, string];
      // (Shared by two: each point goes with the closest path.)
      if (list[best]! >= 0.95 * list.reduce((a, b) => a + b, 0)) this.rooms[Number(level)]!.zone.set(id, best);
    }
  }
  private roomAt(p: Vec3): { level: number; id: string } | null {
    for (let level = this.rooms.length - 1; level >= 0; level--) {
      const l = this.rooms[level]!;
      if (p.y < l.elevation - 0.6) continue;
      const room = roomAt(l.plan.rooms, [p.x, -p.z]);
      if (room && (room.kind !== 'void' || level === 0)) return { level, id: room.id };
    }
    return null;
  }
  /** Zone of a point, or -1: nobody's. A wall in between is enough for it to be another. */
  zoneAt(p: Vec3): number {
    const at = this.roomAt(p);
    const known = at ? this.rooms[at.level]!.zone.get(at.id) : undefined;
    if (known !== undefined) return known;
    const { nav } = this;
    const { shut } = nav;
    nav.shut = null;
    const n = nav.nearest(p, 1);
    nav.shut = shut;
    return n < 0 ? -1 : this.zone[n]!;
  }
  /** Windows next to a zone that starts closed are closed too. */
  private windows() {
    const { world } = this;
    this.rooms.forEach(({ plan, elevation }, level) => {
      const pos = nodeMap(plan.walls);
      for (const o of plan.openings) {
        const box = o.kind === 'window' ? this.shape(level, o, pos) : null;
        if (!box) continue;
        const zones = [1, -1].map((s) => {
          const [x, z] = [box.cx - box.uz * (box.hz + 0.5) * s, box.cz + box.ux * (box.hz + 0.5) * s];
          return this.zoneAt({ x, y: world.groundHeight(x, z, elevation + 0.3), z });
        });
        if (zones[0] === zones[1] || zones.every((z) => z < 0 || z === this.start)) continue;
        this.shutters.push({ gate: null, box: world.addShutter(box), zones: zones.filter((z) => z >= 0), open: false });
        this.jumps.push(new Set());
      }
    });
  }
  /** Zone of a room of a floor (counted from the ground one), if all of it is in the same. */
  zoneOfRoom(level: number, room: string): number | undefined {
    return this.rooms[level]?.zone.get(room);
  }
  /** How people call a zone: by the door that leads to it. */
  nameOf(zone: number): string {
    const s = zone === this.start ? undefined : this.shutters.find((x) => x.gate !== null && x.zones.includes(zone));
    return s ? this.list[s.gate!]!.name : 'Zona inicial';
  }

  // ---------- state ----------
  /** At the start of a match: closed, or as if there were none. */
  reset(closed: boolean) {
    this.set(closed ? 0 : -1);
  }
  isOpen(gate: number) {
    return !!(this.bits & (1 << gate));
  }
  /** Leaves open those of a number, and only those. */
  set(bits: number, force = false) {
    if (this.version && !force && bits === this.bits) return;
    this.bits = bits;
    this.version++;
    const { nav, zone, cover } = this;
    const every = this.list.every((g) => this.isOpen(g.index));
    this.open = every ? Array<boolean>(this.zones).fill(true) : this.spread(bits);
    for (const s of this.shutters) s.box.gone = s.open = s.gate !== null ? this.isOpen(s.gate) : s.zones.every((z) => this.open[z]);
    if (every) {
      Object.assign(nav, { shut: null, cut: null, closedAt: null, mainNodes: this.all });
      for (const l of this.world.lifts) l.barred = [];
      return;
    }
    const shut = new Uint8Array(zone.length);
    for (const n of this.all) if (cover[n] !== -1 ? !this.shutters[cover[n]!]!.open : !this.open[zone[n]!]) shut[n] = 1;
    // (An open door between two zones that are still closed.)
    this.shutters.forEach((s, i) => s.gate !== null && s.open && !s.zones.some((z) => this.open[z]) && this.all.forEach((n) => cover[n] === i && (shut[n] = 1)));
    const cut = new Set<string>();
    this.shutters.forEach((s, i) => !s.open && this.jumps[i]!.forEach((k) => cut.add(k)));
    Object.assign(nav, { shut, cut, closedAt: (p: Vec3) => this.closedAt(p), mainNodes: this.all.filter((n) => !shut[n]) });
    this.world.lifts.forEach((l, i) => (l.barred = nav.stops[i]!.map((n) => n >= 0 && !!shut[n])));
  }
  /** Zones one gets to with some doors open. */
  private spread(bits: number): boolean[] {
    const open = Array.from({ length: this.zones }, (_, z) => z === this.start);
    for (let again = true; again; ) {
      again = false;
      const add = (z: number) => {
        if (open[z]) return;
        open[z] = again = true;
      };
      for (const s of this.shutters) if (s.gate !== null && bits & (1 << s.gate) && s.zones.some((z) => open[z])) s.zones.forEach(add);
      for (const [z, from] of this.lifted) if ([...from].some((x) => open[x])) add(z);
    }
    return open;
  }
  closedAt(p: Vec3): boolean {
    const z = this.zoneAt(p);
    return z >= 0 && !this.open[z];
  }
  /** The closed door somebody has in front, if any. */
  near(p: Vec3, reach = GATE.reach): GateDef | null {
    let best: Shutter | null = null;
    let least = reach;
    for (const s of this.shutters) {
      const { box: b } = s;
      if (s.gate === null || s.open || p.y < b.y0 - 1.2 || p.y > b.y1 - 0.6) continue;
      const [dx, dz] = [p.x - b.cx, p.z - b.cz];
      const d = Math.hypot(Math.max(0, Math.abs(dx * b.ux + dz * b.uz) - b.hx), Math.max(0, Math.abs(-dx * b.uz + dz * b.ux) - b.hz));
      if (d < least) [best, least] = [s, d];
    }
    return best && this.list[best.gate!]!;
  }
  /** Where to stand to pay for a door, on the side that's open. */
  before(gate: number): Vec3 | null {
    for (const s of this.shutters) {
      const at = s.gate === gate ? this.front(s) : null;
      if (at) return at;
    }
    return null;
  }
  private front(s: Shutter): Vec3 | null {
    for (const k of [1, -1]) {
      const n = this.nav.nearest({ x: s.box.cx - s.box.uz * (s.box.hz + 0.6) * k, y: s.box.y0, z: s.box.cz + s.box.ux * (s.box.hz + 0.6) * k }, 0.7);
      const at = n < 0 ? null : this.nav.nodes[n]!;
      if (at && !this.closedAt(at) && this.near(at)?.index === s.gate) return at;
    }
    return null;
  }
  /** The closed door closest to somebody, of those one can walk to, and where to stand to pay for it. */
  closest(p: Vec3): { gate: GateDef; at: Vec3 } | null {
    let best: { gate: GateDef; at: Vec3 } | null = null;
    let least = Infinity;
    for (const s of this.shutters) {
      const at = s.gate === null || s.open ? null : this.front(s);
      // (Another floor is further than it looks.)
      const d = at ? Math.hypot(at.x - p.x, at.z - p.z) + Math.abs(at.y - p.y) * 4 : Infinity;
      if (d < least) [best, least] = [{ gate: this.list[s.gate!]!, at: at! }, d];
    }
    return best;
  }

  // ---------- for whoever makes the map ----------
  /** Doors with the same zone at both sides: they close nothing. */
  idle(): string[] {
    return this.list.filter((g) => this.shutters.filter((s) => s.gate === g.index).every((s) => s.zones.length < 2)).map((g) => g.name);
  }
  /** Zones no door leads to, starting from the first one. */
  lost(): number {
    return this.spread(-1).filter((o) => !o).length;
  }
  /** Zones one could get into without paying, jumping or letting oneself fall. */
  leaks(): string[] {
    const { nav, world, zone } = this;
    const { bits } = this;
    const { guarded } = world;
    this.set(0);
    world.guard(true);
    for (const s of this.shutters) s.box.gone = false;
    // Low fences are jumped over, as `Nav` does to look for its ways.
    const low = world.rails.filter((r) => r.box.vault);
    for (const r of low) r.box.y1 = Math.min(r.top, r.floor + 0.9);
    const out = new Set<string>();
    const found = (a: number, b: number) => b >= 0 && a !== b && out.add(this.nameOf(b === this.start ? a : b));
    for (const n of this.all) {
      const [p, z] = [nav.nodes[n]!, zone[n]!];
      if (z < 0) continue;
      for (let k = 0; k < 8; k++) {
        if (nav.links[n * 8 + k]! >= 0) continue;
        const a = Math.atan2(DIRS[k]![1], DIRS[k]![0]);
        for (let d = 0.3; d < 2; d += 0.15) {
          const [x, w] = [p.x + Math.cos(a) * d, p.z + Math.sin(a) * d];
          // As high as a jump gets.
          const y = p.y + 0.95;
          const r = world.resolve(x, w, y, y + 1.2);
          if (Math.hypot(r.x - x, r.z - w) > 0.03 || world.ceilingHeight(x, w, p.y + 0.8) < y + 1.2) break;
          const floor = world.groundHeight(x, w, y);
          if (!world.fits(x, w, floor, 1.7)) continue;
          const at = this.zoneAt({ x, y: floor, z: w });
          if (at !== z) found(z, at);
        }
      }
    }
    world.guard(guarded);
    this.set(bits, true);
    return [...out];
  }
}
