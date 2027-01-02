import { inRooms } from './rooms';
import { STEP, VAULT, WADE, type Ladder, type Vec3, type World } from './world';

/**
 * Walkable grid of a map, over every floor: a cell can hold several nodes, one per surface.
 * Stairs link floors by themselves (neighbours a step apart in height are connected).
 */
const CELL = 0.3;
const HEIGHT = 1.75;
/** How far from the sides of a flight of stairs paths keep, when it's wide enough. */
const ASIDE = 0.28;
/** What a jump can do: how high it gets, how far down it's worth letting go, how far away, and what it costs in metres. */
const HOP = { up: 1.02, down: 1.9, cells: 6, cost: 2 };
/** Boxes one can climb onto. */
const TOP = { min: 0.43, max: 2.9, half: 0.24 };
export const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const;

/** A point of a path. `lift`: it's reached riding that lift from one floor to another; `hop`: jumping from the one before; `climb`: by a ladder, up or down. */
export type Waypoint = Vec3 & { hop?: boolean; climb?: boolean; lift?: { index: number; from: number; to: number } };
/** A way up a wall, for those who climb: from the foot, straight up to `y`, and across to a place upstairs. */
export interface Ledge {
  foot: number;
  to: number;
  y: number;
  /** Window it goes through. */
  pane?: string;
}
/** Lowest and highest climb, how far the wall may be from the place upstairs, in cells, and room one needs to squeeze through. */
const CLIMB = { min: 1.7, max: 9, cells: 4, tall: 0.95, sills: [0, 0.3, 0.6, 0.85, 1, 1.15, 1.3] };

/** What a ladder costs, in metres of walking: some for each metre up, and the bother. */
const RUNGS = { metre: 1.4, extra: 0.8 };

/** What a ride costs, in metres of walking. */
export type RideCost = (lift: number, from: number, to: number) => number;

export class Nav {
  readonly nodes: Vec3[] = [];
  /** 8 neighbours per node, -1 when there's none. */
  readonly links: Int32Array;
  /** Extra cost of nodes next to obstacles, so paths keep off the corners. */
  readonly tight: Float32Array;
  /** Flight of stairs each node is on, or -1. */
  private readonly flight: number[] = [];
  private cells = new Map<number, number[]>();
  /** Connected component of each node; `main` is the playable one. */
  readonly comp: Int32Array;
  readonly main: number;
  /** Those one can get to right now: all of the playable ones, but for closed zones. */
  mainNodes: number[] = [];
  /** All of the playable ones. */
  private readonly whole: number[];
  /** Nodes in closed zones, and under closed doors (see gates.ts). Null: everything is open. */
  shut: Uint8Array | null = null;
  /** Jumps over a closed door, as `from-to`. */
  cut: ReadonlySet<string> | null = null;
  /** Whether a point is in a closed zone, however close it is to an open one. */
  closedAt: ((p: Vec3) => boolean) | null = null;
  private cols: number;
  /** Node in front of the doors of each lift, by floor; -1: there's no way out. */
  readonly stops: number[][];
  private rides = new Map<number, { index: number; floor: number }[]>();
  /** Where one can jump to from a node: over something low, onto a box or off it. */
  readonly hops = new Map<number, number[]>();
  /** Those that go over railings, which not every mode allows (see `World.guard`). */
  private readonly fenced = new Set<string>();
  /** Both ends of each ladder: they're linked like neighbours, but they aren't a walk away. */
  readonly climbs = new Map<number, number[]>();
  /** Where the undead get, who never use a ladder: 1 for the nodes of the largest part joined without them. Null: there are no ladders. */
  private afoot: Uint8Array | null = null;
  private found: Ledge[] | null = null;
  /** Components again, jumps included. */
  private readonly far: Int32Array;

  constructor(readonly world: World) {
    // Curtains don't close the way: whoever meets one brings it down.
    const curtains = world.boxes.filter((b) => b.pane && b.surface === 'soft' && !b.gone);
    for (const b of curtains) b.gone = true;
    const { minX, maxX, minZ, maxZ } = world.bounds;
    this.cols = Math.ceil((maxX - minX) / CELL);
    const rows = Math.ceil((maxZ - minZ) / CELL);
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < this.cols; i++) {
        const x = minX + (i + 0.5) * CELL;
        const z = minZ + (j + 0.5) * CELL;
        for (const level of this.levelsAt(x, z)) this.tryNode(i, j, x, z, level);
      }
    const n = this.nodes.length;
    this.links = new Int32Array(n * 8).fill(-1);
    this.tight = new Float32Array(n);
    for (const [key, list] of this.cells) {
      const i = key % this.cols;
      const j = Math.floor(key / this.cols);
      for (const a of list)
        DIRS.forEach(([di, dj], k) => {
          const ni = i + di;
          if (ni < 0 || ni >= this.cols) return;
          for (const b of this.cells.get((j + dj) * this.cols + ni) ?? []) if (this.linked(a, b)) this.links[a * 8 + k] = b;
        });
    }
    for (let a = 0; a < n; a++) {
      let free = 0;
      for (let k = 0; k < 8; k++) if (this.links[a * 8 + k]! >= 0) free++;
      this.tight[a] = (8 - free) * 0.08 + (world.depth(this.nodes[a]!) > WADE.from ? WADE.toil : 0);
    }
    for (const l of world.ladders) this.ladder(l);
    // Components. The playable one has the most nodes inside rooms (the street around may be larger).
    this.comp = new Int32Array(n).fill(-1);
    this.stops = world.lifts.map((l, index) =>
      l.floors.map((_, floor) => {
        const [a, b] = [l.front(floor, 0.3), l.front(floor)];
        const s = this.nearest(b, 0.6);
        if (s < 0 || Math.abs(this.nodes[s]!.y - b.y) > 0.3 || !this.straight(a, b)) return -1;
        this.rides.set(s, [...(this.rides.get(s) ?? []), { index, floor }]);
        return s;
      }),
    );
    let best = -1;
    let main = 0;
    let c = 0;
    for (let s = 0; s < n; s++) {
      if (this.comp[s] !== -1) continue;
      const stack = [s];
      this.comp[s] = c;
      let score = 0;
      while (stack.length) {
        const a = stack.pop()!;
        score += inRooms(world.plan, this.nodes[a]!) ? 1 : 0.01;
        for (let k = 0; k < 8; k++) {
          const b = this.links[a * 8 + k]!;
          if (b >= 0 && this.comp[b] === -1) {
            this.comp[b] = c;
            stack.push(b);
          }
        }
        for (const { index } of this.rides.get(a) ?? [])
          for (const b of this.stops[index]!)
            if (b >= 0 && this.comp[b] === -1) {
              this.comp[b] = c;
              stack.push(b);
            }
      }
      if (score > best) {
        best = score;
        main = c;
      }
      c++;
    }
    this.main = main;
    for (let a = 0; a < n; a++) if (this.comp[a] === main) this.mainNodes.push(a);
    this.afoot = this.climbs.size ? this.walkable() : null;
    const w = this.world;
    this.judge();
    // (Whoever jumps in front of one of those gets as high as it takes.)
    const low = w.rails.filter((r) => r.box.vault);
    for (const r of low) r.box.y1 = Math.min(r.top, r.floor + 0.9);
    this.findHops();
    w.guard(true);
    for (const r of low) r.box.y1 = Math.min(r.top, r.floor + 0.9);
    for (const [a, list] of this.hops) for (const b of list) if (!this.leaps(w, this.nodes[a]!, this.nodes[b]!)) this.fenced.add(`${a}-${b}`);
    w.guard(false);
    // Joins the components that some jump links.
    const root = Int32Array.from({ length: c }, (_, i) => i);
    const top = (i: number): number => (root[i] === i ? i : (root[i] = top(root[i]!)));
    for (const [a, list] of this.hops) for (const b of list) root[top(this.comp[a]!)] = top(this.comp[b]!);
    this.far = Int32Array.from(this.comp, (k) => top(k));
    for (const b of curtains) delete b.gone;
    this.whole = this.mainNodes;
  }

  /** The same net for a new copy of the same map. Working it out takes a while, and a match only changes which doors are open. */
  over(world: World): Nav {
    world.rails.forEach(({ box }, i) => (box.vault = this.world.rails[i]!.box.vault));
    world.guard(false);
    return Object.assign(Object.create(Nav.prototype) as Nav, this, { world, shut: null, cut: null, closedAt: null, mainNodes: this.whole, g: null });
  }

  private ladder(l: Ladder) {
    const at = (out: number, y: number) => this.nearest({ x: l.x + l.nx * out, y, z: l.z + l.nz * out }, 0.45, true);
    const foot = at(0.4, l.y0);
    const top = at(-l.deep - 0.3, l.y1);
    if (foot < 0 || top < 0 || Math.abs(this.nodes[foot]!.y - l.y0) > STEP || Math.abs(this.nodes[top]!.y - l.y1) > 0.3) return;
    for (const [a, b] of [[foot, top], [top, foot]] as const) {
      // In a free place, or instead of a diagonal, which is no loss.
      let k = 7;
      while (k > 3 && this.links[a * 8 + k]! >= 0) k--;
      this.links[a * 8 + (k > 3 ? k : 7)] = b;
      this.climbs.set(a, [...(this.climbs.get(a) ?? []), b]);
    }
  }
  private walkable(): Uint8Array {
    const part = new Int32Array(this.nodes.length).fill(-1);
    let best: number[] = [];
    for (const s of this.mainNodes) {
      if (part[s] !== -1) continue;
      const group = [s];
      part[s] = s;
      for (let i = 0; i < group.length; i++) {
        const a = group[i]!;
        for (let k = 0; k < 8; k++) {
          const b = this.links[a * 8 + k]!;
          if (b < 0 || part[b] !== -1 || this.rungs(a, b)) continue;
          part[b] = s;
          group.push(b);
        }
      }
      if (group.length > best.length) best = group;
    }
    const out = new Uint8Array(this.nodes.length);
    for (const n of best) out[n] = 1;
    return out;
  }
  /** Whether two linked nodes are the ends of a ladder. */
  rungs(a: number, b: number): boolean {
    return this.climbs.size > 0 && !!this.climbs.get(a)?.includes(b);
  }
  /** For a node one only gets to by a ladder: the closest one under it that's reached on foot. -1: it's reached on foot itself. */
  under(n: number): number {
    if (!this.afoot || this.afoot[n]) return -1;
    const p = this.nodes[n]!;
    let best = -1;
    let low = Infinity;
    for (const i of this.mainNodes) {
      const q = this.nodes[i]!;
      if (!this.afoot[i] || q.y > p.y + 0.4) continue;
      const d = Math.hypot(q.x - p.x, q.z - p.z);
      if (d >= low) continue;
      low = d;
      best = i;
    }
    return best;
  }
  /** Metres that going from one node to a linked one costs on top of the walk: none, but by a ladder. */
  toil(a: number, b: number): number {
    return this.rungs(a, b) ? Math.abs(this.nodes[a]!.y - this.nodes[b]!.y) * RUNGS.metre + RUNGS.extra : 0;
  }

  /** Looked for the first time somebody asks: only the undead climb. */
  get ledges(): readonly Ledge[] {
    return (this.found ??= this.findLedges());
  }

  /** Where one gets upstairs by the outside of a wall: through a window, over a railing or by the edge of a floor. */
  private findLedges() {
    const w = this.world;
    const list: Ledge[] = [];
    // Without glass, and with the railings as low as they look.
    const panes = w.boxes.filter((b) => b.pane || b.shutter);
    const gone = panes.map((b) => b.gone);
    const tops = w.rails.map((r) => r.box.y1);
    for (const b of panes) b.gone = true;
    for (const r of w.rails) r.box.y1 = r.top;
    const sky = new Map<number, number>();
    const taken = new Set<string>();
    const free = (x: number, z: number, y0: number, y1: number, r?: number) => {
      const o = w.resolve(x, z, y0, y1, r);
      return Math.hypot(o.x - x, o.z - z) < 0.05;
    };
    for (const [key, here] of this.cells) {
      const i = key % this.cols;
      const j = Math.floor(key / this.cols);
      for (const h of here) {
        const q = this.nodes[h]!;
        if (q.y < CLIMB.min || this.far[h] !== this.far[this.mainNodes[0]!] || this.flight[h]! >= 0) continue;
        for (let k = 0; k < 4; k++) {
          if (this.links[h * 8 + k]! >= 0) continue;
          const [di, dj] = DIRS[k]!;
          const name = [k, Math.round(q.x / 1.1), Math.round(q.z / 1.1), Math.round(q.y)].join();
          for (let s = 1; s <= CLIMB.cells && !taken.has(name); s++) {
            if (i + di * s < 0 || i + di * s >= this.cols) break;
            for (const foot of this.cells.get((j + dj * s) * this.cols + i + di * s) ?? []) {
              const p = this.nodes[foot]!;
              const up = q.y - p.y;
              // (By a ladder it would look as if they used it.)
              if (w.ladders.some((l) => Math.hypot(l.x - p.x, l.z - p.z) < 1.4 && q.y > l.y0 + 0.5 && p.y < l.y1 - 0.5)) continue;
              if (this.comp[foot] !== this.main || this.flight[foot]! >= 0 || up < CLIMB.min || up > CLIMB.max) continue;
              if (!sky.has(foot)) sky.set(foot, w.ceilingHeight(p.x, p.z, p.y + 1));
              const roof = sky.get(foot)!;
              if (roof < q.y + CLIMB.tall) continue;
              const sill = CLIMB.sills.find((o) => {
                const y = q.y + o;
                if (roof < y + CLIMB.tall || !free(p.x, p.z, p.y + STEP, y + CLIMB.tall)) return false;
                for (let t = 0.1; t < 1; t += 0.15) {
                  const [x, z] = [p.x + (q.x - p.x) * t, p.z + (q.z - p.z) * t];
                  if (w.ceilingHeight(x, z, y + 0.05) < y + CLIMB.tall || !free(x, z, y + 0.03, y + CLIMB.tall, 0.2)) return false;
                }
                return true;
              });
              if (sill === undefined) continue;
              // Something to hold on to all the way, but for the thickness of the floor. Low ones are reached from the ground.
              let held = true;
              for (let y = p.y + 0.5; up > 2.6 && y < q.y - 0.8 && held; y += 0.5) held = !free(p.x, p.z, y, y + 0.3, 0.75);
              if (!held) continue;
              taken.add(name);
              const y = q.y + sill;
              const [mx, mz, half] = [(p.x + q.x) / 2, (p.z + q.z) / 2, Math.hypot(q.x - p.x, q.z - p.z) / 2];
              const pane = panes.find((b) => b.y1 > y + 0.05 && b.y0 < y + CLIMB.tall && Math.abs((mx - b.cx) * b.ux + (mz - b.cz) * b.uz) < b.hx && Math.abs((mz - b.cz) * b.ux - (mx - b.cx) * b.uz) < half + 0.05)?.pane;
              list.push({ foot, to: h, y, ...(pane ? { pane } : {}) });
              break;
            }
          }
        }
      }
    }
    panes.forEach((b, n) => (b.gone = gone[n]!));
    w.rails.forEach((r, n) => (r.box.y1 = tops[n]!));
    return list;
  }

  /**
   * Which low fences are there only to be jumped over: the ways around reach both sides, so nobody is out of
   * the reach of the undead, and from their top one doesn't get to a roof or anywhere paths don't.
   */
  private judge() {
    const w = this.world;
    const known = (p: Vec3) => {
      const n = this.nearest(p, 0.7);
      return n >= 0 && this.comp[n] === this.main && Math.abs(this.nodes[n]!.y - p.y) < STEP ? this.nodes[n]! : null;
    };
    for (const { box: b, top, floor } of w.rails) {
      if (top - floor > VAULT) continue;
      /** Whether one gets up to somewhere from a place, in a few jumps. */
      const leads = (x: number, z: number, y: number, more: number): boolean => {
        for (let r = 0.5; r < 2.6; r += 0.5)
          for (let k = 0; k < 12; k++) {
            const [px, pz] = [x + Math.cos((k * Math.PI) / 6) * r, z + Math.sin((k * Math.PI) / 6) * r];
            const g = w.groundHeight(px, pz, y + 1.19);
            if (g < y + 0.3 || g < floor + VAULT + 0.01) continue;
            if (g > floor + 1.9 ? !known({ x: px, y: g, z: pz }) : more > 0 && leads(px, pz, g, more - 1)) return true;
          }
        return false;
      };
      const n = Math.max(1, Math.ceil((b.hx * 2) / 0.6));
      b.vault = Array.from({ length: n }, (_, i) => ((i + 0.5) / n - 0.5) * 2 * b.hx).every((t) => {
        const [x, z] = [b.cx + b.ux * t, b.cz + b.uz * t];
        const sides = [1, -1].every((s) => {
          const d = s * (b.hz + 0.45);
          const at = known({ x: x - b.uz * d, y: floor, z: z + b.ux * d });
          return !!at && ((at.x - x) * -b.uz + (at.z - z) * b.ux) * s > 0;
        });
        return sides && !leads(x, z, top, 2);
      });
    }
  }

  /** Jumps between nodes that aren't a walk away. Only around the places where the way is cut. */
  private findHops() {
    const w = this.world;
    for (const [key, list] of this.cells) {
      const i = key % this.cols;
      const j = Math.floor(key / this.cols);
      for (const a of list) {
        if (this.flight[a]! >= 0) continue;
        const p = this.nodes[a]!;
        for (let k = 0; k < 8; k++) {
          if (this.links[a * 8 + k]! >= 0) continue;
          const [di, dj] = DIRS[k]!;
          let found = -1;
          for (let s = 1; s <= (k < 4 ? HOP.cells : HOP.cells - 2) && found < 0; s++) {
            const ni = i + di * s;
            if (ni < 0 || ni >= this.cols) break;
            for (const b of this.cells.get((j + dj * s) * this.cols + ni) ?? []) {
              const q = this.nodes[b]!;
              if (Math.hypot(q.x - p.x, q.z - p.z) < 0.45) continue;
              if (q.y - p.y > HOP.up || p.y - q.y > HOP.down || this.flight[b]! >= 0) continue;
              // (On the same level it has to lead over something, not just round it.)
              if (Math.abs(q.y - p.y) <= STEP && this.straight(p, q)) continue;
              if (this.leaps(w, p, q)) found = b;
            }
          }
          if (found >= 0) this.hops.set(a, [...(this.hops.get(a) ?? []), found]);
        }
      }
    }
  }
  /** Whether a body gets from p to q in a jump: there's nothing on the way at the height it goes by. */
  private leaps(w: World, p: Vec3, q: Vec3): boolean {
    const n = Math.ceil(Math.hypot(q.x - p.x, q.z - p.z) / 0.15);
    const y = Math.max(p.y + 0.92, q.y);
    for (let i = 0; i <= n; i++) {
      const [x, z] = [p.x + ((q.x - p.x) * i) / n, p.z + ((q.z - p.z) * i) / n];
      const r = w.resolve(x, z, y, y + 1.2);
      if (Math.hypot(r.x - x, r.z - z) > 0.03 || w.ceilingHeight(x, z, p.y + 0.8) < y + 1.2) return false;
    }
    return true;
  }

  private levelsAt(x: number, z: number): number[] {
    const out = [this.world.bed(x, z)];
    for (const s of this.world.slabs) if (!s.roof && x >= s.minX && x <= s.maxX && z >= s.minZ && z <= s.maxZ) out.push(this.world.groundHeight(x, z, s.y1 + 0.01));
    for (const r of this.world.ramps) {
      const h = this.world.rampHeight(r, x, z);
      if (h !== null) out.push(h);
    }
    for (const b of this.world.tops(x, z)) if (b.hx >= TOP.half && b.hz >= TOP.half && (b.deck || b.y1 - b.y0 >= TOP.min) && b.y1 - b.y0 <= TOP.max) out.push(b.y1);
    return out;
  }

  private tryNode(i: number, j: number, x: number, z: number, level: number) {
    const w = this.world;
    // A cell half inside an obstacle still counts, nudged to where a body fits (doorways).
    const p = w.resolve(x, z, level + STEP, level + HEIGHT);
    if (Math.hypot(p.x - x, p.z - z) > 0.2) return;
    const y = w.groundHeight(p.x, p.z, level + STEP);
    // (Nudged down a bank, the ground is somewhat lower.)
    if (y < level - (this.world.ground ? 0.3 : 0.05) || !w.fits(p.x, p.z, y, HEIGHT)) return;
    if (w.atSea({ x: p.x, y, z: p.z })) return;
    const on = this.flightAt(p.x, p.z, y);
    if (on >= 0 && !this.inside(on, p.x, p.z, 0)) return;
    const key = j * this.cols + i;
    const list = this.cells.get(key) ?? [];
    if (list.some((n) => Math.abs(this.nodes[n]!.y - y) < 0.5)) return;
    list.push(this.nodes.length);
    this.cells.set(key, list);
    this.nodes.push({ x: p.x, y, z: p.z });
    this.flight.push(on);
  }

  /** The flight whose steps are what's underfoot, or -1. */
  private flightAt(x: number, z: number, y: number): number {
    return this.world.ramps.findIndex((r) => {
      const h = this.world.rampHeight(r, x, z);
      return h !== null && Math.abs(h - y) < 0.03;
    });
  }
  /** Clear of the sides of a flight. */
  private inside(flight: number, x: number, z: number, slack: number): boolean {
    const r = this.world.ramps[flight]!;
    return Math.abs((x - r.x) * r.uz - (z - r.z) * r.ux) <= Math.max(0.16, r.hw - ASIDE) + slack;
  }
  /** Whether a flight can be got on or off at a point: at its foot or at its top, not over a side. */
  private atEnd(flight: number, x: number, z: number): boolean {
    const r = this.world.ramps[flight]!;
    const t = (x - r.x) * r.ux + (z - r.z) * r.uz;
    return (t < 0.32 || t > r.len - 0.32) && this.inside(flight, x, z, 0.12);
  }

  private linked(a: number, b: number): boolean {
    const p = this.nodes[a]!;
    const q = this.nodes[b]!;
    const [f, g] = [this.flight[a]!, this.flight[b]!];
    if (f !== g && ((f >= 0 && !this.atEnd(f, (p.x + q.x) / 2, (p.z + q.z) / 2)) || (g >= 0 && !this.atEnd(g, (p.x + q.x) / 2, (p.z + q.z) / 2)))) return false;
    if (Math.abs(p.y - q.y) > STEP) return false;
    const x = (p.x + q.x) / 2;
    const z = (p.z + q.z) / 2;
    const y = Math.min(p.y, q.y);
    const m = this.world.resolve(x, z, y + STEP + 0.02, y + HEIGHT);
    return Math.hypot(m.x - x, m.z - z) < 0.06;
  }

  /**
   * Closest node to a point on the same floor. A playable one if there's any within `maxR`, even if
   * an isolated one is closer: after a jump somebody may be standing in a gap between furniture.
   * `any`: whichever is closest, for those who can jump.
   */
  nearest(p: Vec3, maxR = 1.5, any = false): number {
    const { minX, minZ } = this.world.bounds;
    const i0 = Math.floor((p.x - minX) / CELL);
    const j0 = Math.floor((p.z - minZ) / CELL);
    let best = -1;
    let bestD = Infinity;
    const R = Math.ceil(maxR / CELL);
    for (let r = 0; r <= R && (best < 0 || (any ? r < 3 : this.comp[best] !== this.main)); r++)
      for (let j = j0 - r; j <= j0 + r; j++)
        for (let i = i0 - r; i <= i0 + r; i++) {
          if (Math.max(Math.abs(i - i0), Math.abs(j - j0)) !== r || i < 0 || i >= this.cols) continue;
          for (const n of this.cells.get(j * this.cols + i) ?? []) {
            if (this.shut?.[n]) continue;
            const q = this.nodes[n]!;
            const d = Math.hypot(q.x - p.x, q.z - p.z) + Math.abs(q.y - p.y) * 2 + (any || this.comp[n] === this.main ? 0 : 50);
            if (Math.abs(q.y - p.y) < 1.4 && d < bestD) {
              bestD = d;
              best = n;
            }
          }
        }
    return best;
  }

  /** From a place out of the paths (the roof of something): the closest point of them further down, at least `minR` away. */
  wayDown(p: Vec3, maxR = 8, minR = 0): Vec3 | null {
    let best: Vec3 | null = null;
    let far = maxR;
    for (const i of this.mainNodes) {
      const q = this.nodes[i]!;
      const d = Math.hypot(q.x - p.x, q.z - p.z);
      if (q.y > p.y + 0.4 || d >= far || d < minR) continue;
      far = d;
      best = q;
    }
    return best;
  }

  reachable(p: Vec3): boolean {
    if (this.closedAt?.(p)) return false;
    const n = this.nearest(p, 0.7);
    return n >= 0 && this.comp[n] === this.main;
  }

  // Reused between searches (stamped, so there's nothing to clear).
  private g: Float32Array | null = null;
  private from!: Int32Array;
  private stamp!: Int32Array;
  private closed!: Int32Array;
  private run = 0;

  /** A* path as points (start excluded), or null. Without `ride`, lifts aren't used; with `hop`, it may jump; without `climb`, no ladders. */
  path(a: Vec3, b: Vec3, ride?: RideCost, hop = false, climb = true): Waypoint[] | null {
    const s = this.nearest(a, 1.5, hop);
    const t = this.nearest(b, 1.5, hop);
    const part = hop ? this.far : this.comp;
    if (s < 0 || t < 0 || part[s] !== part[t]) return null;
    const n = this.nodes.length;
    if (!this.g) {
      this.g = new Float32Array(n);
      this.from = new Int32Array(n);
      this.stamp = new Int32Array(n);
      this.closed = new Int32Array(n);
    }
    const { g, from, stamp, closed } = this;
    const run = ++this.run;
    const goal = this.nodes[t]!;
    // Across a big map, a good way found soon is worth more than the best one.
    const haste = Math.hypot(a.x - b.x, a.z - b.z) > 25 ? 1.35 : 1;
    const h = (i: number) => {
      const p = this.nodes[i]!;
      return Math.hypot(p.x - goal.x, p.z - goal.z, p.y - goal.y) * haste;
    };
    const heap = new Heap();
    g[s] = 0;
    stamp[s] = run;
    from[s] = -1;
    heap.push(s, h(s));
    while (heap.size) {
      const cur = heap.pop();
      if (cur === t) break;
      if (closed[cur] === run) continue;
      closed[cur] = run;
      const p = this.nodes[cur]!;
      for (let k = 0; k < 8; k++) {
        const nb = this.links[cur * 8 + k]!;
        if (nb < 0 || closed[nb] === run || this.shut?.[nb]) continue;
        const q = this.nodes[nb]!;
        const toil = this.toil(cur, nb);
        if (toil && !climb) continue;
        const cost = g[cur]! + Math.hypot(p.x - q.x, p.z - q.z) * (1 + this.tight[nb]!) + toil;
        if (stamp[nb] === run && cost >= g[nb]!) continue;
        stamp[nb] = run;
        g[nb] = cost;
        from[nb] = cur;
        heap.push(nb, cost + h(nb));
      }
      if (hop)
        for (const nb of this.hops.get(cur) ?? []) {
          if (this.shut?.[nb] || this.cut?.has(`${cur}-${nb}`)) continue;
          if (this.world.guarded && this.fenced.has(`${cur}-${nb}`)) continue;
          const q = this.nodes[nb]!;
          const cost = g[cur]! + Math.hypot(p.x - q.x, p.z - q.z) + HOP.cost;
          if (closed[nb] === run || (stamp[nb] === run && cost >= g[nb]!)) continue;
          stamp[nb] = run;
          g[nb] = cost;
          from[nb] = cur;
          heap.push(nb, cost + h(nb));
        }
      if (ride)
        for (const { index, floor } of this.rides.get(cur) ?? [])
          this.stops[index]!.forEach((nb, to) => {
            if (nb < 0 || to === floor || closed[nb] === run || this.shut?.[nb]) return;
            const cost = g[cur]! + Math.max(ride(index, floor, to), Math.abs(this.nodes[nb]!.y - p.y));
            if (!Number.isFinite(cost) || (stamp[nb] === run && cost >= g[nb]!)) return;
            stamp[nb] = run;
            g[nb] = cost;
            from[nb] = cur;
            heap.push(nb, cost + h(nb));
          });
    }
    if (stamp[t] !== run) return null;
    // Stretches on foot, and the rides between them.
    const out: Waypoint[] = [];
    let raw: Vec3[] = [];
    const nodes: number[] = [];
    for (let i = t; i !== -1; i = from[i]!) nodes.push(i);
    nodes.reverse();
    nodes.forEach((n, i) => {
      const before = nodes[i - 1];
      if (before !== undefined && this.hops.get(before)?.includes(n)) {
        out.push(...this.smooth(raw), { ...this.nodes[before]! }, { ...this.nodes[n]!, hop: true });
        raw = [];
      } else if (before !== undefined && this.climbs.get(before)?.includes(n)) {
        out.push(...this.smooth(raw), { ...this.nodes[before]! }, { ...this.nodes[n]!, climb: true });
        raw = [];
      } else if (before !== undefined && Math.abs(this.nodes[n]!.y - this.nodes[before]!.y) > STEP) {
        const one = this.rides.get(before)!.find((r) => this.stops[r.index]!.includes(n))!;
        out.push(...this.smooth(raw), { ...this.nodes[n]!, lift: { index: one.index, from: one.floor, to: this.stops[one.index]!.indexOf(n) } });
        raw = [];
      }
      raw.push(this.nodes[n]!);
    });
    out.push(...this.smooth(raw));
    // Starting off the grid: get onto it first.
    const first = this.nodes[s]!;
    if (Math.hypot(first.x - a.x, first.z - a.z) > 0.45) out.unshift(first);
    return out;
  }

  /** Drops the points that can be skipped walking straight. */
  private smooth(p: Vec3[]): Waypoint[] {
    const out: Waypoint[] = [];
    let i = 0;
    while (i < p.length - 1) {
      let j = Math.min(p.length - 1, i + 14);
      while (j > i + 1 && !this.straight(p[i]!, p[j]!)) j--;
      out.push(p[j]!);
      i = j;
    }
    return out;
  }

  /** Whether a body can walk in a straight line from a to b. */
  straight(a: Vec3, b: Vec3): boolean {
    const d = Math.hypot(b.x - a.x, b.z - a.z);
    const n = Math.ceil(d / 0.15);
    let y = a.y;
    let on = this.flightAt(a.x, a.z, a.y);
    for (let i = 1; i <= n; i++) {
      const x = a.x + ((b.x - a.x) * i) / n;
      const z = a.z + ((b.z - a.z) * i) / n;
      const g = this.world.groundHeight(x, z, y + STEP);
      if (Math.abs(g - y) > STEP) return false;
      y = g;
      const f = this.flightAt(x, z, y);
      if (f !== on) {
        if ((on >= 0 && !this.atEnd(on, x, z)) || (f >= 0 && !this.atEnd(f, x, z))) return false;
        on = f;
      }
      const r = this.world.resolve(x, z, y + STEP, y + HEIGHT);
      if (Math.hypot(r.x - x, r.z - z) > 0.03) return false;
    }
    return Math.abs(y - b.y) < STEP;
  }
}

class Heap {
  private ids: number[] = [];
  private pri: number[] = [];
  get size() {
    return this.ids.length;
  }
  push(id: number, p: number) {
    let i = this.ids.length;
    this.ids.push(id);
    this.pri.push(p);
    while (i > 0) {
      const u = (i - 1) >> 1;
      if (this.pri[u]! <= p) break;
      this.ids[i] = this.ids[u]!;
      this.pri[i] = this.pri[u]!;
      i = u;
    }
    this.ids[i] = id;
    this.pri[i] = p;
  }
  pop(): number {
    const top = this.ids[0]!;
    const id = this.ids.pop()!;
    const p = this.pri.pop()!;
    const n = this.ids.length;
    if (n) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= n) break;
        if (c + 1 < n && this.pri[c + 1]! < this.pri[c]!) c++;
        if (this.pri[c]! >= p) break;
        this.ids[i] = this.ids[c]!;
        this.pri[i] = this.pri[c]!;
        i = c;
      }
      this.ids[i] = id;
      this.pri[i] = p;
    }
    return top;
  }
}
