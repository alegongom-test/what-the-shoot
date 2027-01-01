import type { Nav } from './nav';
import { STEP, type Vec3 } from './world';

/** Work per step, in nodes: a big map takes about a quarter of a second. */
const CHUNK = 2500;
const CELL = 0.3;
const BUCKETS = 256;
const FAR = 0xffffffff;

/**
 * How far everything is from the closest of some points, on foot. Many bodies going to the same
 * places share it instead of looking for a path each. It's worked out little by little, over and
 * over; meanwhile the previous one answers. It's for the undead: ladders aren't a way. Costs are whole numbers, ten per cell.
 */
export class FlowField {
  private dist: Uint32Array;
  private next: Uint32Array;
  private buckets: number[][] = Array.from({ length: BUCKETS }, () => []);
  private at = 0;
  private left = 0;
  /** In the middle of working it out. */
  busy = false;
  /** Times it has been completed. */
  runs = 0;
  /** Extra cost of some nodes, in metres: what a barricade delays. */
  readonly toll = new Map<number, number>();

  constructor(private nav: Nav) {
    this.dist = new Uint32Array(nav.nodes.length).fill(FAR);
    this.next = new Uint32Array(nav.nodes.length).fill(FAR);
  }

  /** Goes on with the work; `goals` are only looked at when starting again. */
  advance(goals: () => readonly Vec3[], chunk = CHUNK) {
    const { nav, next, buckets } = this;
    if (!this.busy) {
      next.fill(FAR);
      this.at = this.left = 0;
      for (const g of goals()) {
        let n = nav.nearest(g, 2.4);
        if (n < 0) {
          // On top of something: the closest place to wait for them.
          const down = nav.wayDown(g, 12);
          if (down) n = nav.nearest(down);
        }
        if (n >= 0 && next[n] !== 0) this.put(n, 0);
        // Up a ladder nobody follows: they wait under it.
        const low = n >= 0 ? nav.under(n) : -1;
        if (low >= 0 && !nav.shut?.[low] && next[low] !== 0) this.put(low, 0);
      }
      if (!this.left) return;
      this.busy = true;
    }
    const { links, tight } = nav;
    for (let done = 0; this.left > 0 && done < chunk; ) {
      const a = buckets[this.at % BUCKETS]!.pop();
      if (a === undefined) {
        this.at++;
        continue;
      }
      this.left--;
      if (next[a] !== this.at) continue;
      done++;
      for (let k = 0; k < 8; k++) {
        const b = links[a * 8 + k]!;
        if (b < 0 || nav.shut?.[b] || nav.rungs(a, b)) continue;
        const toll = this.toll.size ? Math.min(200, ((this.toll.get(b) ?? 0) / CELL) * 10) : 0;
        const cost = this.at + (k < 4 ? 10 : 14) + Math.round(tight[b]! * 10 + Math.min(220, toll));
        if (cost < next[b]!) this.put(b, cost);
      }
    }
    if (this.left > 0) return;
    this.busy = false;
    this.runs++;
    [this.dist, this.next] = [next, this.dist];
  }
  private put(n: number, cost: number) {
    this.next[n] = cost;
    this.buckets[cost % BUCKETS]!.push(n);
    this.left++;
  }

  /** Metres to walk from a node; Infinity: there's no way. */
  from(node: number): number {
    const d = node < 0 ? FAR : this.dist[node]!;
    return d === FAR ? Infinity : (d / 10) * CELL;
  }

  /** Where to walk next from a point: some steps ahead, as long as the way there is straight. */
  ahead(p: Vec3, steps = 5): { to: Vec3; left: number } | null {
    const { nav, dist } = this;
    let n = nav.nearest(p);
    if (n < 0 || dist[n] === FAR) return null;
    const left = this.from(n);
    let to = nav.nodes[n]!;
    // Off the grid by a good step: first get onto it.
    if (Math.hypot(to.x - p.x, to.z - p.z) > 0.5) return { to, left };
    for (let i = 0; i < steps; i++) {
      let best = -1;
      let low = dist[n]!;
      for (let k = 0; k < 8; k++) {
        const b = nav.links[n * 8 + k]!;
        if (b >= 0 && dist[b]! < low && !nav.rungs(n, b)) {
          low = dist[b]!;
          best = b;
        }
      }
      if (best < 0) break;
      const q = nav.nodes[best]!;
      if (i > 0 && (Math.abs(q.y - p.y) > STEP || !nav.straight(p, q))) break;
      n = best;
      to = q;
    }
    return { to, left };
  }
}
