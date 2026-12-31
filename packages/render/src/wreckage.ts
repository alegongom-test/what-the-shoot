import { chance, type Breaks, type BreakState, type Piece, type World } from '@wts/sim';
import { Box3, Color, Euler, Matrix4, Quaternion, Vector3, type BufferAttribute, type BufferGeometry } from 'three';

/**
 * Damaged and broken furniture, out of the model itself: some of its parts go and others end up
 * crooked, always the same ones. It moves the vertices where they are, inside the big batches of the
 * map (and in the copy that casts the shadows), so nothing more has to be drawn.
 */
export interface Stretch {
  geo: BufferGeometry;
  /** Vertices and indices it takes up in it. */
  v0: number;
  v1: number;
  i0: number;
  i1: number;
  /** Where the same vertices are in what casts the shadows. */
  shadow?: { geo: BufferGeometry; v0: number };
}
interface Part {
  of: Stretch;
  verts: number[];
  centre: Vector3;
  box: Box3;
  low: number;
  long: number;
  piece: Piece | null;
  /** As it was: positions, normals and colours. */
  was?: Float32Array;
}

const v = new Vector3();
const m = new Matrix4();
const q = new Quaternion();

export class Wreckage {
  private things = new Map<string, Stretch[]>();
  private fences: Stretch[] = [];
  private parts = new Map<Stretch, Part[]>();

  constructor(
    private world: World,
    private breaks: Breaks,
  ) {}

  /** A stretch of a batch that belongs to a piece of furniture or, without one, to a fence. */
  add(s: Stretch, thing: string | null) {
    if (thing === null) this.fences.push(s);
    else this.things.set(thing, [...(this.things.get(thing) ?? []), s]);
  }

  private partsOf(s: Stretch, fence: boolean): Part[] {
    let out = this.parts.get(s);
    if (out) return out;
    const pos = s.geo.getAttribute('position');
    const index = s.geo.index!;
    // Triangles that share a corner go together.
    const up = Array.from({ length: s.v1 - s.v0 }, (_, i) => i);
    const root = (i: number) => {
      while (up[i] !== i) i = up[i] = up[up[i]!]!;
      return i;
    };
    const seen = new Map<string, number>();
    for (let i = s.v0; i < s.v1; i++) {
      const k = `${Math.round(pos.getX(i) * 2000)},${Math.round(pos.getY(i) * 2000)},${Math.round(pos.getZ(i) * 2000)}`;
      const o = seen.get(k);
      if (o === undefined) seen.set(k, i - s.v0);
      else up[root(i - s.v0)] = root(o);
    }
    for (let i = s.i0; i < s.i1; i += 3) for (const k of [1, 2]) up[root(index.getX(i + k) - s.v0)] = root(index.getX(i) - s.v0);
    const groups = new Map<number, number[]>();
    for (let i = 0; i < up.length; i++) {
      const r = root(i);
      const g = groups.get(r);
      if (g) g.push(i + s.v0);
      else groups.set(r, [i + s.v0]);
    }
    out = [...groups.values()].map((verts) => {
      const [lo, hi] = [new Vector3(Infinity, Infinity, Infinity), new Vector3(-Infinity, -Infinity, -Infinity)];
      for (const i of verts) {
        v.fromBufferAttribute(pos, i);
        lo.min(v);
        hi.max(v);
      }
      const centre = lo.clone().add(hi).multiplyScalar(0.5);
      return { of: s, verts, centre, box: new Box3(lo, hi), low: lo.y, long: hi.distanceTo(lo), piece: fence ? this.fenceAt(centre) : null };
    });
    this.parts.set(s, out);
    return out;
  }
  private fenceAt(c: Vector3): Piece | null {
    for (const b of this.world.boxes) {
      if (!b.fence || c.y < b.y0 - 0.1 || c.y > b.fence.top + 0.2) continue;
      const [dx, dz] = [c.x - b.cx, c.z - b.cz];
      if (Math.abs(dx * b.ux + dz * b.uz) < b.hx + 0.03 && Math.abs(-dx * b.uz + dz * b.ux) < b.hz + 0.12) return this.breaks.pieceOf(b, c);
    }
    return null;
  }

  /** Draws a piece as it is now. Returns its colour. */
  show(p: Piece): Color {
    const mine = p.fence ? this.fences.flatMap((s) => (this.close(s, p) ? this.partsOf(s, true).filter((x) => x.piece === p) : [])) : (this.things.get(this.world.things[p.item!]!.id) ?? []).flatMap((s) => this.partsOf(s, false));
    const color = new Color(0, 0, 0);
    // The first ones hold the rest.
    mine.sort((a, b) => b.long - a.long);
    const touch = mine.map((x) => x.box.clone().expandByScalar(0.008));
    mine.forEach((part, k) => {
      // What's small and only touches another part goes wherever that one does: the tip of a picket, a handle.
      const on = mine.flatMap((_, j) => (j !== k && touch[j]!.intersectsBox(part.box) ? [j] : []));
      const lead = on.length === 1 && part.long < mine[on[0]!]!.long * 0.3 ? on[0]! : k;
      color.add(this.draw(part, p, lead, mine[lead]!, mine.length));
    });
    return mine.length ? color.multiplyScalar(1 / mine.length) : new Color('#9a8468');
  }
  private close(s: Stretch, p: Piece) {
    if (!s.geo.boundingBox) s.geo.computeBoundingBox();
    return s.geo.boundingBox!.distanceToPoint(v.set(p.at.x, p.at.y, p.at.z)) < p.size;
  }

  /** What a broken fence no longer holds up: its handrail and top rails and, unless it's made of boards, its panes and meshes. */
  private falls(part: Part, p: Piece): boolean {
    if (!p.fence) return false;
    const size = part.box.getSize(v);
    if (Math.hypot(size.x, size.z) < 0.3) return false;
    return size.y > 0.3 ? p.surface !== 'wood' : part.centre.y > p.boxes[0]!.fence!.top - 0.42;
  }

  /** `k` and `lead`: the part it moves with, usually itself. */
  private draw(part: Part, p: Piece, k: number, lead: Part, of: number): Color {
    const { geo, shadow, v0 } = part.of;
    const [pos, nor, col] = ['position', 'normal', 'color'].map((n) => geo.getAttribute(n) as BufferAttribute) as [BufferAttribute, BufferAttribute, BufferAttribute];
    const attrs = [pos, nor, col];
    if (!part.was) {
      part.was = new Float32Array(part.verts.length * 9);
      part.verts.forEach((i, n) => attrs.forEach((a, j) => part.was!.set([a.getX(i), a.getY(i), a.getZ(i)], n * 9 + j * 3)));
    }
    const { was } = part;
    const r = (n: number) => chance(p.index * 131 + k, n);
    const s = p.state as BreakState;
    const gone = (s === 2 && this.falls(part, p)) || (!p.metal && s > 0 && k > 0 && of > 2 && r(1) < (s === 1 ? 0.14 : 0.42));
    const much = s === 0 ? 0 : (s === 1 ? 0.07 : 0.2) * (p.metal ? 0.35 : 1) * (lead.long > 1.2 ? 0.35 : 1);
    q.setFromEuler(new Euler((r(2) - 0.5) * 2 * much, (r(3) - 0.5) * 2 * much, (r(4) - 0.5) * 2 * much));
    m.makeRotationFromQuaternion(q);
    // Heavier the worse it is, but never into the floor.
    const drop = Math.min(much * 0.3 * r(5), Math.max(0, lead.low - (p.at.y - p.size)));
    const dark = s === 0 ? 1 : s === 1 ? 0.84 : 0.62;
    const cast = shadow?.geo.getAttribute('position') as BufferAttribute | undefined;
    part.verts.forEach((i, n) => {
      const o = n * 9;
      if (gone) v.copy(part.centre);
      else if (s) v.set(was[o]!, was[o + 1]!, was[o + 2]!).sub(lead.centre).applyMatrix4(m).add(lead.centre).setY(Math.max(Math.min(was[o + 1]!, part.low), v.y - drop));
      else v.set(was[o]!, was[o + 1]!, was[o + 2]!);
      pos.setXYZ(i, v.x, v.y, v.z);
      cast?.setXYZ(shadow!.v0 + i - v0, v.x, v.y, v.z);
      v.set(was[o + 3]!, was[o + 4]!, was[o + 5]!).applyMatrix4(m);
      nor.setXYZ(i, v.x, v.y, v.z);
      col.setXYZ(i, was[o + 6]! * dark, was[o + 7]! * dark, was[o + 8]! * dark);
    });
    const [lo, hi] = [part.verts[0]!, part.verts[part.verts.length - 1]!];
    for (const a of attrs) {
      a.addUpdateRange(lo * 3, (hi - lo + 1) * 3);
      a.needsUpdate = true;
    }
    if (cast) {
      cast.addUpdateRange((shadow!.v0 + lo - v0) * 3, (hi - lo + 1) * 3);
      cast.needsUpdate = true;
    }
    return new Color(was[6]!, was[7]!, was[8]!);
  }
}
