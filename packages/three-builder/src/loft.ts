import { BufferGeometry, Float32BufferAttribute } from 'three';

/**
 * Lofted solids: a skin stretched over a stack of cross-sections. Used for everything that isn't
 * boxy: limbs, torsos, shoes, bottles. Sections run along +y; each is a superellipse.
 */
export interface Section {
  y: number;
  /** Half width (x) and half depth (z). */
  rx: number;
  rz: number;
  /** Centre offset. */
  cx?: number;
  cz?: number;
  /** Superellipse exponent: 2 = ellipse, 4 = rounded rectangle. */
  p?: number;
}

export interface LoftOptions {
  /** Points around each section. */
  seg?: number;
  /** Extra smooth sections interpolated between each given pair (Catmull–Rom). */
  sub?: number;
}

const FIELDS = ['y', 'rx', 'rz', 'cx', 'cz', 'p'] as const;
type Full = Required<Section>;
const full = (s: Section): Full => ({ cx: 0, cz: 0, p: 2, ...s });

function smooth(list: Full[], sub: number): Full[] {
  if (sub <= 0 || list.length < 3) return list;
  const out: Full[] = [];
  for (let i = 0; i + 1 < list.length; i++) {
    const [p0, p1, p2, p3] = [list[Math.max(0, i - 1)]!, list[i]!, list[i + 1]!, list[Math.min(list.length - 1, i + 2)]!];
    for (let k = 0; k <= sub; k++) {
      const t = k / (sub + 1);
      const s = {} as Full;
      for (const f of FIELDS) {
        const [a, b, c, d] = [p0[f], p1[f], p2[f], p3[f]];
        const v = 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
        // Heights stay monotonic and radii positive: no overshoot past the neighbours.
        s[f] = f === 'cx' || f === 'cz' ? v : Math.min(Math.max(v, Math.min(b, c)), Math.max(b, c));
      }
      out.push(s);
    }
  }
  out.push(list[list.length - 1]!);
  return out;
}

/** UVs are in metres (u around the girth, v along the length), so patterns keep their scale on every part. */
export function loft(sections: Section[], opts: LoftOptions = {}): BufferGeometry {
  const seg = opts.seg ?? 16;
  const list = smooth(sections.map(full), opts.sub ?? 2);
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const row = seg + 1;
  for (const s of list) {
    const girth = Math.PI * (s.rx + s.rz);
    for (let i = 0; i <= seg; i++) {
      // Starts at the back (-z), so the UV seam is behind.
      const a = (i / seg) * Math.PI * 2 - Math.PI / 2;
      const [c, n] = [Math.cos(a), Math.sin(a)];
      const e = 2 / s.p;
      pos.push(s.cx + s.rx * Math.sign(c) * Math.abs(c) ** e, s.y, s.cz + s.rz * Math.sign(n) * Math.abs(n) ** e);
      uv.push((i / seg - 0.5) * girth, s.y);
    }
  }
  const up = list[list.length - 1]!.y >= list[0]!.y;
  const face = (a: number, b: number, c: number) => {
    if (up) idx.push(a, b, c);
    else idx.push(a, c, b);
  };
  for (let j = 0; j + 1 < list.length; j++)
    for (let i = 0; i < seg; i++) {
      const a = j * row + i;
      face(a, a + row, a + 1);
      face(a + 1, a + row, a + row + 1);
    }
  // Caps, with their own vertices so a flat end keeps a crisp edge.
  const cap = (j: number, top: boolean) => {
    const s = list[j]!;
    const base = pos.length / 3;
    pos.push(s.cx, s.y, s.cz);
    uv.push(0, 0);
    for (let i = 0; i <= seg; i++) {
      const k = (j * row + i) * 3;
      pos.push(pos[k]!, pos[k + 1]!, pos[k + 2]!);
      uv.push(pos[k]! - s.cx, pos[k + 2]! - s.cz);
    }
    for (let i = 0; i < seg; i++) {
      if (top) face(base, base + i + 2, base + i + 1);
      else face(base, base + i + 1, base + i + 2);
    }
  };
  cap(0, false);
  cap(list.length - 1, true);
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  // First and last column are the same points: average their normals to hide the seam.
  const n = g.getAttribute('normal');
  for (let j = 0; j < list.length; j++) {
    const [a, b] = [j * row, j * row + seg];
    const v = [n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)] as const;
    const l = Math.hypot(...v) || 1;
    n.setXYZ(a, v[0] / l, v[1] / l, v[2] / l);
    n.setXYZ(b, v[0] / l, v[1] / l, v[2] / l);
  }
  return g;
}
