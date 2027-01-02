import { type GameMap } from '@wts/maps';
import { Lift, type PreparedMap, type Vec3 } from '@wts/sim';
import { listLevels } from '@wts/core';
import { buildingItems, LevelStack } from '@wts/three-builder';
import { type Color, DoubleSide, Mesh, Vector3, type Material, type Object3D } from 'three';
import { LiftView } from '../src/liftView';

/** What a ray meets first in what's drawn. */
export interface Seen {
  t: number;
  /** It's the side of a surface that isn't drawn: one sees through it. */
  back: boolean;
  kind: string;
  name: string;
  /** Colour of something else drawn in the very same place: they flicker. */
  flicker?: string;
}
interface Tri {
  a: Vector3;
  e1: Vector3;
  e2: Vector3;
  double: boolean;
  glass: boolean;
  kind: string;
  name: string;
  color: string;
  /** Steps of depth it's pulled towards whoever looks. */
  pull: number;
  stamp: number;
}

const CELL = 1;
const key = (i: number, j: number) => (i + 3000) * 8192 + (j + 3000);

/** Everything drawn of a map that doesn't move, as triangles to cast rays at. */
export class Drawn {
  private grid = new Map<number, Tri[]>();
  private run = 0;

  constructor(map: GameMap) {
    const stack = new LevelStack();
    stack.update(buildingItems(map.plan));
    this.add(stack.root);
    const floors = listLevels(map.plan).map((l) => l.elevation);
    for (const l of map.lifts) this.add(new LiftView(new Lift(l, floors)).root, 'lift');
  }

  private add(root: Object3D, as?: string) {
    root.updateMatrixWorld(true);
    const visit = (o: Object3D, kind: string, name: string) => {
      const u = o.userData as { doorLeaf?: boolean; pick?: boolean; glass?: boolean; kind?: string };
      if (u.doorLeaf || u.pick || !o.visible) return;
      if (!as && u.kind && kind !== 'furniture') kind = u.kind;
      name = o.name || name;
      if (o instanceof Mesh) {
        const pos = o.geometry.getAttribute('position');
        const index = o.geometry.index;
        const mats = (Array.isArray(o.material) ? o.material : [o.material]) as Material[];
        const n = index?.count ?? pos.count;
        const at = (i: number) => new Vector3().fromBufferAttribute(pos, index ? index.getX(i) : i).applyMatrix4(o.matrixWorld);
        for (const g of mats.length > 1 ? o.geometry.groups : [{ start: 0, count: n, materialIndex: 0 }]) {
          const m = mats[g.materialIndex ?? 0]!;
          if (!m.visible || (m.transparent && m.opacity === 0)) continue;
          for (let i = g.start; i + 2 < Math.min(n, g.start + g.count); i += 3) {
            const [a, b, c] = [at(i), at(i + 1), at(i + 2)];
            const t: Tri = { a, e1: b.clone().sub(a), e2: c.clone().sub(a), double: m.side === DoubleSide, glass: m.transparent || !!u.glass, kind, name, color: (m as Material & { color?: Color }).color?.getHexString() ?? '', pull: m.polygonOffset ? (m.polygonOffsetFactor ? -m.polygonOffsetUnits : 6) : 0, stamp: 0 };
            const [x0, x1] = [Math.min(a.x, b.x, c.x), Math.max(a.x, b.x, c.x)];
            const [z0, z1] = [Math.min(a.z, b.z, c.z), Math.max(a.z, b.z, c.z)];
            for (let ci = Math.floor(x0 / CELL - 1e-6); ci <= Math.floor(x1 / CELL + 1e-6); ci++)
              for (let cj = Math.floor(z0 / CELL - 1e-6); cj <= Math.floor(z1 / CELL + 1e-6); cj++) {
                const k = key(ci, cj);
                const list = this.grid.get(k);
                if (list) list.push(t);
                else this.grid.set(k, [t]);
              }
          }
        }
      }
      for (const c of o.children) visit(c, kind, name);
    };
    visit(root, as ?? '', '');
  }

  /** Everything a ray goes through that faces it, each with how far it is. */
  all(o: Vec3, d: Vec3, max: number): { t: number; kind: string; name: string; color: string; pull: number }[] {
    const run = ++this.run;
    const out: { t: number; kind: string; name: string; color: string; pull: number }[] = [];
    let [i, j] = [Math.floor(o.x / CELL), Math.floor(o.z / CELL)];
    const [si, sj] = [Math.sign(d.x), Math.sign(d.z)];
    const next = (p: number, v: number, c: number) => (v > 0 ? ((c + 1) * CELL - p) / v : v < 0 ? (c * CELL - p) / v : Infinity);
    let [ti, tj] = [next(o.x, d.x, i), next(o.z, d.z, j)];
    // (Whatever is well behind the first thing doesn't matter.)
    let first = max;
    for (let from = 0; from <= first + CELL; ) {
      for (const t of this.grid.get(key(i, j)) ?? []) {
        if (t.stamp === run || t.glass) continue;
        t.stamp = run;
        const { a, e1, e2 } = t;
        const px = d.y * e2.z - d.z * e2.y, py = d.z * e2.x - d.x * e2.z, pz = d.x * e2.y - d.y * e2.x;
        const det = e1.x * px + e1.y * py + e1.z * pz;
        if (Math.abs(det) < 1e-9 || (det < 0 && !t.double)) continue;
        const sx = o.x - a.x, sy = o.y - a.y, sz = o.z - a.z;
        const u = (sx * px + sy * py + sz * pz) / det;
        if (u < 0 || u > 1) continue;
        const qx = sy * e1.z - sz * e1.y, qy = sz * e1.x - sx * e1.z, qz = sx * e1.y - sy * e1.x;
        const v = (d.x * qx + d.y * qy + d.z * qz) / det;
        if (v < 0 || u + v > 1) continue;
        const h = (e2.x * qx + e2.y * qy + e2.z * qz) / det;
        if (h <= 1e-5 || h > max) continue;
        first = Math.min(first, h);
        out.push({ t: h, kind: t.kind, name: t.name, color: t.color, pull: t.pull });
      }
      if (ti < tj) { from = ti; ti += CELL / Math.abs(d.x); i += si; }
      else { from = tj; tj += CELL / Math.abs(d.z); j += sj; }
      if (!Number.isFinite(from)) break;
    }
    return out;
  }

  cast(o: Vec3, d: Vec3, max: number, glass = false): Seen | null {
    const run = ++this.run;
    let best: Seen | null = null;
    let color = '';
    let far = max;
    let i = Math.floor(o.x / CELL);
    let j = Math.floor(o.z / CELL);
    const [si, sj] = [Math.sign(d.x), Math.sign(d.z)];
    const next = (p: number, v: number, c: number) => (v > 0 ? ((c + 1) * CELL - p) / v : v < 0 ? (c * CELL - p) / v : Infinity);
    let ti = next(o.x, d.x, i);
    let tj = next(o.z, d.z, j);
    for (let from = 0; from <= far; ) {
      for (const t of this.grid.get(key(i, j)) ?? []) {
        if (t.stamp === run || (t.glass && !glass)) continue;
        t.stamp = run;
        const { a, e1, e2 } = t;
        const px = d.y * e2.z - d.z * e2.y, py = d.z * e2.x - d.x * e2.z, pz = d.x * e2.y - d.y * e2.x;
        const det = e1.x * px + e1.y * py + e1.z * pz;
        if (Math.abs(det) < 1e-9) continue;
        const sx = o.x - a.x, sy = o.y - a.y, sz = o.z - a.z;
        const u = (sx * px + sy * py + sz * pz) / det;
        if (u < -1e-6 || u > 1 + 1e-6) continue;
        const qx = sy * e1.z - sz * e1.y, qy = sz * e1.x - sx * e1.z, qz = sx * e1.y - sy * e1.x;
        const v = (d.x * qx + d.y * qy + d.z * qz) / det;
        if (v < -1e-6 || u + v > 1 + 1e-6) continue;
        const h = (e2.x * qx + e2.y * qy + e2.z * qz) / det;
        if (h <= 1e-5 || h > far) continue;
        const back = det < 0 && !t.double;
        // Two surfaces together: the drawn one wins.
        if (best && back && h > best.t - 1e-3) continue;
        const was = best as Seen | null;
        const same: boolean = !!was && !was.back && !back && Math.abs(h - was!.t) < 4e-4 && t.color !== color && Math.abs(det) > 0.2 * e1.length() * e2.length();
        best = { t: h, back, kind: t.kind, name: t.name, ...(same ? { flicker: `${was!.kind} ${was!.name.split(' ')[0]} / ${t.kind} ${t.name.split(' ')[0]}` } : {}) };
        color = t.color;
        far = h + 1e-3;
      }
      if (ti < tj) { from = ti; ti += CELL / Math.abs(d.x); i += si; }
      else { from = tj; tj += CELL / Math.abs(d.z); j += sj; }
      if (!Number.isFinite(from)) break;
    }
    return best;
  }
}

/** Leaves of trees and frames of doors: made to be seen through or walked under. */
const LOOSE = ['furniture', 'light', 'opening'];

export type Faults = Map<string, { n: number; at: string }>;

/** Goes over everywhere one can walk and compares what's drawn with what stops people and bullets. */
export function scan(prepared: PreparedMap, rays = 26, every = 5): Faults {
  const { world: w, nav, map } = prepared;
  const drawn = new Drawn(map);
  const out: Faults = new Map();
  const f = (v: number) => v.toFixed(1);
  const report = (what: string, p: Vec3, d: Vec3, t: number, by: string) => {
    const e = { x: p.x + d.x * t, y: p.y + d.y * t, z: p.z + d.z * t };
    const k = `${what} | ${by} | ${Math.round(e.x / 2) * 2},${Math.round(e.y)},${-Math.round(e.z / 2) * 2}`;
    const was = out.get(k);
    if (was) was.n++;
    else out.set(k, { n: 1, at: `from ${f(p.x)},${f(p.y)},${f(-p.z)} to ${f(e.x)},${f(e.y)},${f(-e.z)} (plan x, height, plan y)` });
  };
  nav.mainNodes.forEach((n, i) => {
    const q = nav.nodes[n]!;
    if (i % every) return;
    const eye = { x: q.x, y: q.y + 1.65, z: q.z };
    // Floor under the feet, and what's overhead.
    const down = { x: 0.0001, y: -1, z: 0.0001 };
    const g = drawn.cast(eye, down, 4);
    if (q.y > 0.6 && (!g || g.back || g.t > 1.65 + 0.5)) report('no floor drawn', eye, down, 1.65, g?.name ?? '');
    const up = { x: 0.0001, y: 1, z: 0.0001 };
    const c = drawn.cast(eye, up, 12);
    const roof = w.raycast(eye, up, 12, 'shot');
    if (roof && !roof.box?.loose && roof.box?.item === undefined && (!c || c.t > roof.t + 0.25)) report('ceiling not drawn', eye, up, roof.t, roof.box ? 'box' : 'slab');
    if (c && !LOOSE.includes(c.kind) && !c.name.startsWith('Barrera') && c.t < (roof?.t ?? 99) - 0.25) report('ceiling one goes through', eye, up, c.t, `${c.kind} ${c.name.split(' ')[0]}`);
    for (let k = 0; k < rays; k++) {
      const a = i * 0.7 + k * 2.39996;
      const pitch = [0, -0.35, 0.3, 0.75, -0.9][k % 5]!;
      const d = { x: Math.cos(a) * Math.cos(pitch), y: Math.sin(pitch), z: Math.sin(a) * Math.cos(pitch) };
      const s = drawn.cast(eye, d, 40);
      if (s?.flicker && !s.flicker.includes('furniture') && drawn.cast({ x: eye.x + 0.013, y: eye.y + 0.007, z: eye.z - 0.011 }, d, 40)?.flicker) report('flickers', eye, d, s.t, s.flicker);
      if (s?.back && s.kind !== 'furniture') report('seen from behind', eye, d, s.t, `${s.kind} ${s.name.split(' ')[0]}`);
      // (The bank around the map, its rocks and the sea are drawn apart.)
      const h = w.raycast(eye, d, 40, 'shot', (b) => b.y0 === -1);
      const gap = h && s ? (s.t - h.t) * Math.abs(h.n.x * d.x + h.n.y * d.y + h.n.z * d.z) : Infinity;
      if (h && (!h.box || (h.surface === 'wall' && h.box.item === undefined)) && h.surface !== 'ground' && h.surface !== 'water' && gap > 0.12 && !(s && s.t > h.t && s.kind === 'furniture')) report('not drawn', eye, d, h.t, h.box ? 'box' : 'slab');
      if (s && !s.back && s.t < 12 && ['wall', 'floor', 'ceiling'].includes(s.kind)) {
        // What's drawn has to stop bodies: standing in the middle of it isn't possible.
        const e = { x: eye.x + d.x * (s.t + 0.02), y: eye.y + d.y * (s.t + 0.02), z: eye.z + d.z * (s.t + 0.02) };
        if (Math.abs(pitch) < 0.1) {
          const r = w.resolve(e.x, e.z, e.y - 0.3, e.y + 0.1, 0.05);
          // (A hill isn't bumped into, it's climbed: enough if the ground is there.)
          if (!r.hit && Math.abs(w.bed(e.x, e.z) - e.y) > 0.12) report('one walks through it', eye, d, s.t, `${s.kind} ${s.name.split(' ')[0]}`);
        }
      }
    }
  });
  return out;
}
