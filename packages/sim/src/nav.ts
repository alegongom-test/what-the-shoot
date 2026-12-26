import { inRooms } from './rooms';
import { STEP, type Vec3, type World } from './world';

/**
 * Walkable grid of a map, over every floor: a cell can hold several nodes, one per surface.
 * Stairs link floors by themselves (neighbours a step apart in height are connected).
 */
const CELL = 0.3;
const HEIGHT = 1.75;
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const;

/** A point of a path. `lift`: it's reached riding that lift from one floor to another. */
export type Waypoint = Vec3 & { lift?: { index: number; from: number; to: number } };
/** What a ride costs, in metres of walking. */
export type RideCost = (lift: number, from: number, to: number) => number;

export class Nav {
  readonly nodes: Vec3[] = [];
  /** 8 neighbours per node, -1 when there's none. */
  readonly links: Int32Array;
  /** Extra cost of nodes next to obstacles, so paths keep off the corners. */
  readonly tight: Float32Array;
  private cells = new Map<number, number[]>();
  /** Connected component of each node; `main` is the playable one. */
  readonly comp: Int32Array;
  readonly main: number;
  readonly mainNodes: number[] = [];
  private cols: number;
  /** Node in front of the doors of each lift, by floor; -1: there's no way out. */
  readonly stops: number[][];
  private rides = new Map<number, { index: number; floor: number }[]>();

  constructor(readonly world: World) {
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
      this.tight[a] = (8 - free) * 0.08;
    }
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
  }

  private levelsAt(x: number, z: number): number[] {
    const out = [0];
    for (const s of this.world.slabs) if (!s.roof && x >= s.minX && x <= s.maxX && z >= s.minZ && z <= s.maxZ) out.push(this.world.groundHeight(x, z, s.y1 + 0.01));
    for (const r of this.world.ramps) {
      const h = this.world.rampHeight(r, x, z);
      if (h !== null) out.push(h);
    }
    return out;
  }

  private tryNode(i: number, j: number, x: number, z: number, level: number) {
    const w = this.world;
    // A cell half inside an obstacle still counts, nudged to where a body fits (doorways).
    const p = w.resolve(x, z, level + STEP, level + HEIGHT);
    if (Math.hypot(p.x - x, p.z - z) > 0.2) return;
    const y = w.groundHeight(p.x, p.z, level + STEP);
    if (y < level - 0.05 || !w.fits(p.x, p.z, y, HEIGHT)) return;
    const key = j * this.cols + i;
    const list = this.cells.get(key) ?? [];
    if (list.some((n) => Math.abs(this.nodes[n]!.y - y) < 0.5)) return;
    list.push(this.nodes.length);
    this.cells.set(key, list);
    this.nodes.push({ x: p.x, y, z: p.z });
  }

  private linked(a: number, b: number): boolean {
    const p = this.nodes[a]!;
    const q = this.nodes[b]!;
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
   */
  nearest(p: Vec3, maxR = 1.5): number {
    const { minX, minZ } = this.world.bounds;
    const i0 = Math.floor((p.x - minX) / CELL);
    const j0 = Math.floor((p.z - minZ) / CELL);
    let best = -1;
    let bestD = Infinity;
    const R = Math.ceil(maxR / CELL);
    for (let r = 0; r <= R && (best < 0 || this.comp[best] !== this.main); r++)
      for (let j = j0 - r; j <= j0 + r; j++)
        for (let i = i0 - r; i <= i0 + r; i++) {
          if (Math.max(Math.abs(i - i0), Math.abs(j - j0)) !== r || i < 0 || i >= this.cols) continue;
          for (const n of this.cells.get(j * this.cols + i) ?? []) {
            const q = this.nodes[n]!;
            const d = Math.hypot(q.x - p.x, q.z - p.z) + Math.abs(q.y - p.y) * 2 + (this.comp[n] === this.main ? 0 : 50);
            if (Math.abs(q.y - p.y) < 1.4 && d < bestD) {
              bestD = d;
              best = n;
            }
          }
        }
    return best;
  }

  /** From a place out of the paths (the roof of something): the closest point of them further down. */
  wayDown(p: Vec3, maxR = 8): Vec3 | null {
    let best: Vec3 | null = null;
    let far = maxR;
    for (const i of this.mainNodes) {
      const q = this.nodes[i]!;
      const d = Math.hypot(q.x - p.x, q.z - p.z);
      if (q.y > p.y + 0.4 || d >= far) continue;
      far = d;
      best = q;
    }
    return best;
  }

  reachable(p: Vec3): boolean {
    const n = this.nearest(p, 0.7);
    return n >= 0 && this.comp[n] === this.main;
  }

  // Reused between searches (stamped, so there's nothing to clear).
  private g: Float32Array | null = null;
  private from!: Int32Array;
  private stamp!: Int32Array;
  private closed!: Int32Array;
  private run = 0;

  /** A* path as points (start excluded), or null. Without `ride`, lifts aren't used. */
  path(a: Vec3, b: Vec3, ride?: RideCost): Waypoint[] | null {
    const s = this.nearest(a);
    const t = this.nearest(b);
    if (s < 0 || t < 0 || this.comp[s] !== this.comp[t]) return null;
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
    const h = (i: number) => {
      const p = this.nodes[i]!;
      return Math.hypot(p.x - goal.x, p.z - goal.z, p.y - goal.y);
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
        if (nb < 0 || closed[nb] === run) continue;
        const q = this.nodes[nb]!;
        const cost = g[cur]! + Math.hypot(p.x - q.x, p.z - q.z) * (1 + this.tight[nb]!);
        if (stamp[nb] === run && cost >= g[nb]!) continue;
        stamp[nb] = run;
        g[nb] = cost;
        from[nb] = cur;
        heap.push(nb, cost + h(nb));
      }
      if (ride)
        for (const { index, floor } of this.rides.get(cur) ?? [])
          this.stops[index]!.forEach((nb, to) => {
            if (nb < 0 || to === floor || closed[nb] === run) return;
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
      if (before !== undefined && Math.abs(this.nodes[n]!.y - this.nodes[before]!.y) > STEP) {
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
    for (let i = 1; i <= n; i++) {
      const x = a.x + ((b.x - a.x) * i) / n;
      const z = a.z + ((b.z - a.z) * i) / n;
      const g = this.world.groundHeight(x, z, y + STEP);
      if (Math.abs(g - y) > STEP) return false;
      y = g;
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
