import { chance, CELL, HOLE, holeEdge, holeShape, type Breaks, type Panel, type World } from '@wts/sim';
import {
  BufferAttribute, BufferGeometry, Color, DataTexture, DoubleSide, DynamicDrawUsage, Mesh, MeshDepthMaterial, MeshLambertMaterial, NearestFilter, RedFormat, RGBADepthPacking, UnsignedByteType, Vector3,
  type Material,
} from 'three';

/**
 * Holes in walls and floors, without touching their geometry: each vertex knows where it is in the
 * grid of its wall (see breaks.ts in sim), a small texture says which cells are open, and the
 * material leaves out what falls in a hole. Only the areas with some damage use that material.
 */
const WIDE = 256;
/** Cells along and up a panel, in one number. */
const PACK = 4096;
const n1 = (x: number) => x.toFixed(6);

const VERTEX = `
attribute vec4 aHole;
varying vec2 vHole;
flat varying vec2 vPanel;
`;
/** Same sums as \`holeEdge\` and \`Breaks\`. */
const FRAGMENT = `
uniform sampler2D uHoles;
varying vec2 vHole;
flat varying vec2 vPanel;
float holeShade() {
  if (vPanel.x < 0.0) return 1.0;
  vec2 c = floor(vHole);
  float nx = floor(vPanel.y / ${n1(PACK)}), ny = vPanel.y - nx * ${n1(PACK)};
  if (c.x < 0.0 || c.y < 0.0 || c.x >= nx || c.y >= ny) return 1.0;
  float id = floor(vPanel.x + c.y * nx + c.x + 0.5);
  int i = int(id);
  float s = texelFetch(uHoles, ivec2(i % ${WIDE}, i / ${WIDE}), 0).r * 255.0;
  if (s < 0.5) return 1.0;
  float k = fract(float(i % 61) * 0.7548777) - 0.5;
  float size = ${n1(HOLE.least)} + ${n1(HOLE.most - HOLE.least)} * (0.5 + 4.0 * k * k * k);
  float turn = fract(float(i % 59) * 0.5698403) * 6.2831853;
  vec2 mid = (vHole - c - 0.5) * ${n1(CELL)};
  vec2 q = mid - vec2(cos(turn), sin(turn)) * min(0.35 * size, ${n1(CELL / 2)} - 1.18 * size);
  float r = length(q), a = atan(q.y, q.x), p = fract(float(i % 64) * 0.618034) * 6.2831853;
  float e = size * (0.92 + 0.12 * sin(2.0 * a + 3.0 * p) + 0.08 * sin(3.0 * a + p) + 0.06 * sin(5.0 * a + 2.0 * p));
  if (s > 1.5 && r < e) discard;
  // Cracks that run out of the middle, unevenly spread and each as long as it likes, and pieces about to fall between them.
  float w = (a + 0.45 * sin(a + p) + 0.2 * sin(2.0 * a + 2.3 * p)) * 3.0 + p + 0.16 * sin(r * 95.0 + p) + 0.1 * sin(r * 210.0 + 3.0 * a);
  float leg = floor(w / 3.14159265 + 0.5);
  float far = 0.07 + 0.075 * fract(sin(leg * 12.9 + p * 7.0) * 437.58);
  float line = (1.0 - smoothstep(0.0009, 0.0011 + 0.0035 * (1.0 - r / 0.15), abs(sin(w)) * r / (3.0 + 1.35 * cos(a + p) + 1.2 * cos(2.0 * a + 2.3 * p)))) * (1.0 - smoothstep(far * 0.8, far, r));
  float ring = s > 1.5 ? 0.0 : (1.0 - smoothstep(0.0005, 0.0022, abs(r - 0.045 - 0.012 * sin(3.0 * a + p) - 0.006 * sin(7.0 * a)))) * step(0.1, sin(2.0 * a + p * 3.0));
  float fade = 1.0 - smoothstep(0.125, 0.148, length(mid));
  float dust = s > 1.5 ? 0.35 * (1.0 - smoothstep(e, e + 0.03, r)) : 0.18 * (1.0 - smoothstep(0.02, 0.09, r));
  return 1.0 - max(max(line, ring * 0.8) * 0.72 * fade, dust);
}
`;

function pierce(m: Material, texture: { value: DataTexture }, shade: boolean) {
  m.onBeforeCompile = (s) => {
    s.uniforms.uHoles = texture;
    s.vertexShader = s.vertexShader.replace('void main() {', `${VERTEX}\nvoid main() {\n  vHole = aHole.xy;\n  vPanel = aHole.zw;`);
    s.fragmentShader = s.fragmentShader.replace('void main() {', `${FRAGMENT}\nvoid main() {\n  float holed = holeShade();`);
    if (shade) s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n  diffuseColor.rgb *= holed;');
  };
  m.customProgramCacheKey = () => (shade ? 'holes' : 'holes-depth');
  return m;
}

const SIDES = 22;
/** Corners of the rim along its section: just outside each face, a crooked lip, and the way through. */
const SECTION = 4;
const RUBBLE = [new Color('#c4bbad'), new Color('#d6cfc3'), new Color('#a39a8c')];

export class Holes {
  readonly texture: DataTexture;
  /** What gives thickness to the holes: rubble all around each of them, in one draw call. */
  readonly rims: Mesh<BufferGeometry, MeshLambertMaterial>;
  readonly depth: MeshDepthMaterial;
  private uniform: { value: DataTexture };
  private variants = new Map<Material, Material>();
  private near = new Map<string, number[]>();
  private room = 0;

  constructor(
    private world: World,
    private breaks: Breaks,
  ) {
    const tall = Math.max(1, Math.ceil(breaks.state.length / WIDE));
    this.texture = new DataTexture(new Uint8Array(WIDE * tall), WIDE, tall, RedFormat, UnsignedByteType);
    this.texture.magFilter = this.texture.minFilter = NearestFilter;
    this.texture.unpackAlignment = 1;
    this.uniform = { value: this.texture };
    this.depth = pierce(new MeshDepthMaterial({ depthPacking: RGBADepthPacking, side: DoubleSide }), this.uniform, false) as MeshDepthMaterial;
    this.rims = new Mesh(new BufferGeometry(), new MeshLambertMaterial({ vertexColors: true, side: DoubleSide }));
    this.rims.frustumCulled = false;
    this.rims.receiveShadow = true;
    for (const p of breaks.panels) {
      const b = p.box;
      if (!b) continue;
      for (let i = Math.floor((b.cx - b.r) / 2); i <= Math.floor((b.cx + b.r) / 2); i++)
        for (let j = Math.floor((b.cz - b.r) / 2); j <= Math.floor((b.cz + b.r) / 2); j++) {
          const k = `${i},${j}`;
          this.near.set(k, [...(this.near.get(k) ?? []), p.index]);
        }
    }
    this.refresh();
  }

  /** The wall or floor a triangle is part of. */
  private panelAt(c: Vector3, n: Vector3): Panel | null {
    if (Math.abs(n.y) > 0.9) return this.breaks.panels.find((p) => !p.box && c.y < p.top + 0.03 && c.y > p.top - 0.45) ?? null;
    if (Math.abs(n.y) > 0.1) return null;
    for (const i of this.near.get(`${Math.floor(c.x / 2)},${Math.floor(c.z / 2)}`) ?? []) {
      const p = this.breaks.panels[i]!;
      const b = p.box!;
      if (c.y < b.y0 - 0.01 || c.y > b.y1 + 0.01 || Math.abs(-n.x * b.uz + n.z * b.ux) < 0.9) continue;
      const [dx, dz] = [c.x - b.cx, c.z - b.cz];
      if (Math.abs(dx * b.ux + dz * b.uz) < b.hx + 0.01 && Math.abs(Math.abs(-dx * b.uz + dz * b.ux) - b.hz) < 0.03) return p;
    }
    return null;
  }

  /** Tells the vertices of a merged geometry where they are. `skins`: stretches of vertices that may have holes. False: none is in a wall. */
  mark(g: BufferGeometry, skins: readonly [number, number][]): boolean {
    const pos = g.getAttribute('position');
    const index = g.index!;
    const data = new Float32Array(pos.count * 4);
    for (let i = 0; i < pos.count; i++) data[i * 4 + 2] = -1;
    const [a, b, c, n, mid] = [new Vector3(), new Vector3(), new Vector3(), new Vector3(), new Vector3()];
    let any = false;
    let k = 0;
    for (let i = 0; i < index.count; i += 3) {
      const at = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
      while (k < skins.length && skins[k]![1] <= at[0]!) k++;
      if (k >= skins.length) break;
      if (at[0]! < skins[k]![0]) continue;
      a.fromBufferAttribute(pos, at[0]!);
      b.fromBufferAttribute(pos, at[1]!);
      c.fromBufferAttribute(pos, at[2]!);
      mid.copy(a).add(b).add(c).divideScalar(3);
      n.copy(b).sub(a).cross(c.clone().sub(a)).normalize();
      const p = this.panelAt(mid, n);
      if (!p) continue;
      any = true;
      [a, b, c].forEach((v, j) => data.set([...this.breaks.coords(p, v), p.base, p.nx * PACK + p.ny], at[j]! * 4));
    }
    if (any) g.setAttribute('aHole', new BufferAttribute(data, 4));
    return any;
  }

  /** The same material, but with holes. */
  variant(m: Material): Material {
    let v = this.variants.get(m);
    if (!v) this.variants.set(m, (v = pierce(m.clone(), this.uniform, true)));
    return v;
  }

  /** After any change of the cells. */
  refresh() {
    (this.texture.image.data as Uint8Array).set(this.breaks.state);
    this.texture.needsUpdate = true;
    const open: number[] = [];
    this.breaks.state.forEach((s, c) => s === 2 && open.push(c));
    this.rims.visible = open.length > 0;
    if (open.length) this.buildRims(open);
  }

  private buildRims(open: number[]) {
    const per = (SIDES + 1) * SECTION;
    const { geometry: g } = this.rims;
    if (open.length > this.room) {
      this.room = Math.max(32, this.room * 2, open.length);
      for (const k of ['position', 'normal', 'color']) g.setAttribute(k, new BufferAttribute(new Float32Array(this.room * per * 3), 3).setUsage(DynamicDrawUsage));
      const index = new Uint32Array(this.room * SIDES * (SECTION - 1) * 6);
      let i = 0;
      for (let h = 0; h < this.room; h++)
        for (let s = 0; s < SIDES; s++)
          for (let k = 0; k + 1 < SECTION; k++) {
            const v = h * per + s * SECTION + k;
            index.set([v, v + SECTION, v + 1, v + 1, v + SECTION, v + SECTION + 1], i);
            i += 6;
          }
      g.setIndex(new BufferAttribute(index, 1));
    }
    const [pos, nor, col] = ['position', 'normal', 'color'].map((k) => g.getAttribute(k) as BufferAttribute) as [BufferAttribute, BufferAttribute, BufferAttribute];
    open.forEach((cell, h) => {
      const { at, n, thick } = this.breaks.place(cell);
      const box = this.breaks.panelOf(cell).box;
      const [u, v] = box ? [new Vector3(box.ux, 0, box.uz), new Vector3(0, 1, 0)] : [new Vector3(1, 0, 0), new Vector3(0, 0, 1)];
      const { x: ox, y: oy } = holeShape(cell);
      for (let s = 0; s <= SIDES; s++) {
        const a = ((s % SIDES) / SIDES) * Math.PI * 2;
        const e = holeEdge(cell, a);
        const [cos, sin] = [Math.cos(a), Math.sin(a)];
        for (let k = 0; k < SECTION; k++) {
          const i = h * per + s * SECTION + k;
          const rnd = chance(cell * 97 + (s % SIDES), k);
          const lip = k === 0 || k === SECTION - 1;
          // The lip lies over the face; the way through is never narrower than what bullets get.
          const r = lip ? e + 0.012 + rnd * 0.022 : e;
          const z = (k < SECTION / 2 ? -1 : 1) * (thick / 2 + (lip ? 0.002 : 0.004 + rnd * 0.006));
          const [du, dv] = [ox + cos * r, oy + sin * r];
          const x = u.x * du + v.x * dv + n.x * z;
          const y = u.y * du + v.y * dv + n.y * z;
          const w = u.z * du + v.z * dv + n.z * z;
          pos.setXYZ(i, at.x + x, at.y + y, at.z + w);
          const out = lip ? Math.sign(z) : 0;
          nor.setXYZ(i, lip ? n.x * out : -(u.x * cos + v.x * sin), lip ? n.y * out : -(u.y * cos + v.y * sin), lip ? n.z * out : -(u.z * cos + v.z * sin));
          const c = RUBBLE[Math.floor(rnd * 3)]!;
          const dark = 0.75 + rnd * 0.35;
          col.setXYZ(i, c.r * dark, c.g * dark, c.b * dark);
        }
      }
    });
    for (const x of [pos, nor, col]) {
      x.clearUpdateRanges();
      x.addUpdateRange(0, open.length * per * 3);
      x.needsUpdate = true;
    }
    g.setDrawRange(0, open.length * SIDES * (SECTION - 1) * 6);
  }

  dispose() {
    this.texture.dispose();
    this.depth.dispose();
    this.rims.geometry.dispose();
    this.rims.material.dispose();
    this.variants.forEach((m) => m.dispose());
  }
}
