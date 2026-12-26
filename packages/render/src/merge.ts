import { BufferAttribute, BufferGeometry, Color, Matrix3, Matrix4, Vector3 } from 'three';

/** A geometry to be merged, with its place, tint and the bone it hangs from. */
export interface Chunk {
  geo: BufferGeometry;
  matrix?: Matrix4;
  color?: Color;
  bone?: number;
}

const WHITE = new Color(1, 1, 1);

/**
 * Joins geometries into one, with position, normal, uv and vertex colours (and rigid bone weights
 * when `skinned`). Accepts indexed and plain ones; mirrored matrices keep their faces outwards.
 */
export function mergeChunks(chunks: Chunk[], skinned = false): BufferGeometry {
  let nv = 0;
  let ni = 0;
  for (const c of chunks) {
    const n = c.geo.getAttribute('position').count;
    nv += n;
    ni += c.geo.index?.count ?? n;
  }
  const pos = new Float32Array(nv * 3);
  const nor = new Float32Array(nv * 3);
  const uv = new Float32Array(nv * 2);
  const col = new Float32Array(nv * 3);
  const idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  const bones = skinned ? new Uint16Array(nv * 4) : null;
  const weights = skinned ? new Float32Array(nv * 4) : null;
  const v = new Vector3();
  const nm = new Matrix3();
  let v0 = 0;
  let i0 = 0;
  for (const c of chunks) {
    const g = c.geo;
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    const t = g.getAttribute('uv');
    const k = g.getAttribute('color');
    const tint = c.color ?? WHITE;
    if (c.matrix) nm.getNormalMatrix(c.matrix);
    for (let i = 0; i < p.count; i++) {
      const o = v0 + i;
      v.fromBufferAttribute(p, i);
      if (c.matrix) v.applyMatrix4(c.matrix);
      v.toArray(pos, o * 3);
      v.fromBufferAttribute(n, i);
      if (c.matrix) v.applyMatrix3(nm).normalize();
      v.toArray(nor, o * 3);
      if (t) {
        uv[o * 2] = t.getX(i);
        uv[o * 2 + 1] = t.getY(i);
      }
      col[o * 3] = tint.r * (k ? k.getX(i) : 1);
      col[o * 3 + 1] = tint.g * (k ? k.getY(i) : 1);
      col[o * 3 + 2] = tint.b * (k ? k.getZ(i) : 1);
      if (bones) {
        bones[o * 4] = c.bone ?? 0;
        weights![o * 4] = 1;
      }
    }
    const count = g.index?.count ?? p.count;
    const flip = !!c.matrix && c.matrix.determinant() < 0;
    for (let i = 0; i < count; i++) {
      const j = flip ? i - (i % 3) + (2 - (i % 3)) : i;
      idx[i0 + i] = v0 + (g.index ? g.index.getX(j) : j);
    }
    v0 += p.count;
    i0 += count;
  }
  const out = new BufferGeometry();
  out.setAttribute('position', new BufferAttribute(pos, 3));
  out.setAttribute('normal', new BufferAttribute(nor, 3));
  out.setAttribute('uv', new BufferAttribute(uv, 2));
  out.setAttribute('color', new BufferAttribute(col, 3));
  if (bones) {
    out.setAttribute('skinIndex', new BufferAttribute(bones, 4));
    out.setAttribute('skinWeight', new BufferAttribute(weights!, 4));
  }
  out.setIndex(new BufferAttribute(idx, 1));
  return out;
}

/**
 * A much lighter version of a merged geometry, to be seen from afar: vertices closer than `cell`
 * metres become one, and the triangles that shrink to nothing go away. Pieces on different bones
 * are kept apart.
 */
export function thin(g: BufferGeometry, cell: number): BufferGeometry {
  const [p, n, t, c, b] = (['position', 'normal', 'uv', 'color', 'skinIndex'] as const).map((k) => g.getAttribute(k) as BufferAttribute | undefined);
  // Where each group of vertices ends up...
  const spots = new Map<string, { x: number; y: number; z: number; n: number }>();
  const spotOf = Array.from({ length: p!.count }, (_, i) => {
    const [x, y, z] = [p!.getX(i), p!.getY(i), p!.getZ(i)];
    const key = `${Math.round(x / cell)},${Math.round(y / cell)},${Math.round(z / cell)},${b ? b.getX(i) : 0}`;
    let s = spots.get(key);
    if (!s) spots.set(key, (s = { x: 0, y: 0, z: 0, n: 0 }));
    s.x += x;
    s.y += y;
    s.z += z;
    s.n++;
    return s;
  });
  // ...and, in each place, one vertex per side it looks to and colour.
  const made = new Map<string, number>();
  const ids = new Map<object, number>();
  const data = { position: [] as number[], normal: [] as number[], uv: [] as number[], color: [] as number[], skinIndex: [] as number[], skinWeight: [] as number[] };
  const vertex = Array.from({ length: p!.count }, (_, i) => {
    const s = spotOf[i]!;
    if (!ids.has(s)) ids.set(s, ids.size);
    const [nx, ny, nz] = [n!.getX(i), n!.getY(i), n!.getZ(i)];
    const key = `${ids.get(s)}|${Math.round(nx)},${Math.round(ny)},${Math.round(nz)}|${c ? [c.getX(i), c.getY(i), c.getZ(i)].map((k) => Math.round(k * 6)).join() : ''}`;
    let v = made.get(key);
    if (v === undefined) {
      made.set(key, (v = made.size));
      data.position.push(s.x / s.n, s.y / s.n, s.z / s.n);
      data.normal.push(nx, ny, nz);
      data.uv.push(t?.getX(i) ?? 0, t?.getY(i) ?? 0);
      data.color.push(c?.getX(i) ?? 1, c?.getY(i) ?? 1, c?.getZ(i) ?? 1);
      if (b) {
        data.skinIndex.push(b.getX(i), 0, 0, 0);
        data.skinWeight.push(1, 0, 0, 0);
      }
    }
    return v;
  });
  const index: number[] = [];
  const seen = new Set<string>();
  const count = g.index?.count ?? p!.count;
  for (let i = 0; i < count; i += 3) {
    const at = [0, 1, 2].map((k) => (g.index ? g.index.getX(i + k) : i + k));
    const [x, y, z] = at.map((k) => ids.get(spotOf[k]!)!) as [number, number, number];
    if (x === y || y === z || z === x) continue;
    const low = Math.min(x, y, z);
    const key = low === x ? `${x},${y},${z}` : low === y ? `${y},${z},${x}` : `${z},${x},${y}`;
    if (seen.has(key)) continue;
    seen.add(key);
    index.push(...at.map((k) => vertex[k]!));
  }
  const out = new BufferGeometry();
  for (const [k, size] of [['position', 3], ['normal', 3], ['uv', 2], ['color', 3]] as const) out.setAttribute(k, new BufferAttribute(new Float32Array(data[k]), size));
  if (b) {
    out.setAttribute('skinIndex', new BufferAttribute(new Uint16Array(data.skinIndex), 4));
    out.setAttribute('skinWeight', new BufferAttribute(new Float32Array(data.skinWeight), 4));
  }
  out.setIndex(index);
  return out;
}
