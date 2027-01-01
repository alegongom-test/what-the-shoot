import { Rng, type Border } from '@wts/sim';
import { BufferAttribute, BufferGeometry, Color, ConeGeometry, CylinderGeometry, DoubleSide, Group, IcosahedronGeometry, LineBasicMaterial, LineSegments, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial, Quaternion, Vector3, Euler } from 'three';
import { mergeChunks, type Chunk } from './merge';

/** Section of the bank: distance outwards from its foot, and height relative to its own. */
const SECTION: [number, number][] = [[-0.12, -0.12], [0.06, 0.34], [0.2, 0.7], [0.5, 0.97], [1.3, 1.1], [3, 1.16], [6.5, 1.3], [12, 1.35], [22, 0.9], [40, -0.15]];
const SECTORS = 8;

const TONES = {
  hills: { face: ['#7c6d52', '#8a7c62'], top: '#6d7f4b' },
  cliffs: { face: ['#7d7a74', '#96918a'], top: '#8b8878' },
  forest: { face: ['#5f5740', '#6d6a48'], top: '#52663a' },
  crater: { face: ['#75736f', '#8b8884'], top: '#97948f' },
};

function heightAt(out: number, h: number): number {
  for (let i = 1; i < SECTION.length; i++) {
    const [a, b] = [SECTION[i - 1]!, SECTION[i]!];
    if (out <= b[0]) return (a[1] + ((b[1] - a[1]) * (out - a[0])) / (b[0] - a[0])) * h;
  }
  return 0;
}

/** Sphere of flat faces with an uneven surface. */
function lump(rng: Rng, detail: number, rough: number): BufferGeometry {
  const g = new IcosahedronGeometry(1, detail);
  const p = g.getAttribute('position');
  // The same corner appears in several faces: it has to move the same in all.
  const moved = new Map<string, number>();
  for (let i = 0; i < p.count; i++) {
    const key = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
    let k = moved.get(key);
    if (k === undefined) moved.set(key, (k = 1 + (rng.next() - 0.5) * rough));
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k);
  }
  return g;
}

/** The dome over a sealed map: ribs and hoops from the foot of the bank, with something that shines a little between them. */
export class DomeView {
  readonly root = new Group();
  private parts: { geo: BufferGeometry; material: LineBasicMaterial | MeshBasicMaterial }[] = [];

  constructor({ ring }: Border) {
    const RIBS = 28;
    const HOOPS = 9;
    const [cx, cz] = [ring.reduce((s, p) => s + p.x, 0) / ring.length, ring.reduce((s, p) => s + p.z, 0) / ring.length];
    const high = Math.max(9, Math.max(...ring.map((p) => Math.hypot(p.x - cx, p.z - cz))) * 0.5);
    const at = (i: number, j: number) => {
      const p = ring[Math.floor(((i % RIBS) * ring.length) / RIBS)]!;
      const a = (j / HOOPS) * (Math.PI / 2);
      const k = Math.cos(a);
      return [cx + (p.x + p.nx * 2 - cx) * k, 0.5 + Math.sin(a) * high, cz + (p.z + p.nz * 2 - cz) * k];
    };
    const lines: number[] = [];
    const skin: number[] = [];
    for (let i = 0; i < RIBS; i++)
      for (let j = 0; j < HOOPS; j++) {
        const [a, b, c, d] = [at(i, j), at(i + 1, j), at(i, j + 1), at(i + 1, j + 1)];
        lines.push(...a, ...c, ...a, ...b, ...((i + j) % 2 ? [...a, ...d] : [...b, ...c]));
        skin.push(...a, ...b, ...c, ...b, ...d, ...c);
      }
    const geo = (list: number[]) => new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(list), 3));
    const how = { transparent: true, depthWrite: false, fog: false } as const;
    this.parts = [
      { geo: geo(lines), material: new LineBasicMaterial({ ...how, color: '#9fc4dd', opacity: 0.3 }) },
      { geo: geo(skin), material: new MeshBasicMaterial({ ...how, color: '#5f9ed0', opacity: 0.035, side: DoubleSide }) },
    ];
    this.root.add(new LineSegments(this.parts[0]!.geo, this.parts[0]!.material), new Mesh(this.parts[1]!.geo, this.parts[1]!.material));
  }

  dispose() {
    this.root.removeFromParent();
    for (const { geo, material } of this.parts) (geo.dispose(), material.dispose());
  }
}

/** The natural edge of a map: bank, boulders, trees and bushes, in a few meshes. */
export class BorderView {
  readonly root = new Group();
  private material = new MeshLambertMaterial({ vertexColors: true, flatShading: true });
  private geometries: BufferGeometry[] = [];

  constructor(b: Border) {
    if (b.kind === 'none' || b.kind === 'sea') return;
    const rng = new Rng(b.seed);
    const tone = TONES[b.kind];
    const sectors: Chunk[][] = Array.from({ length: SECTORS }, () => []);
    const n = b.ring.length;
    const per = Math.ceil(n / SECTORS);
    const add = (i: number, geo: BufferGeometry, at: Vector3, scale: Vector3, turn: number, color: string, shade = 0.12, tilt = 0) => {
      const c = new Color(color).multiplyScalar(1 + (rng.next() - 0.5) * 2 * shade);
      sectors[Math.floor(i / per)]!.push({ geo, matrix: new Matrix4().compose(at, new Quaternion().setFromEuler(new Euler(tilt, turn, 0)), scale), color: c });
    };

    // Bank: a grid of points along the ring and outwards.
    const cols = SECTION.length;
    const points: Vector3[] = [];
    const colors: Color[] = [];
    const steep = b.kind === 'cliffs' || b.kind === 'crater' ? 0.3 : 0.16;
    for (const p of b.ring)
      SECTION.forEach(([out, k], j) => {
        const loose = j === 0 || j === cols - 1 ? 0 : j < 4 ? steep : 0.5;
        const d = out + (j > 0 && j < 4 ? (rng.next() - 0.3) * steep * 0.7 : 0);
        points.push(new Vector3(p.x + p.nx * d, k * p.h + (rng.next() - 0.5) * loose, p.z + p.nz * d));
        const face = j < 4;
        const c = new Color(face ? tone.face[Math.floor(rng.next() * 2)] : tone.top).multiplyScalar(0.88 + rng.next() * 0.24);
        if (j === 3 && b.kind !== 'cliffs' && b.kind !== 'crater') c.lerp(new Color(tone.top), 0.6);
        colors.push(c);
      });
    for (let s = 0; s * per < n; s++) {
      const rows = Math.min(per, n - s * per);
      const pos = new Float32Array((rows + 1) * cols * 3);
      const col = new Float32Array((rows + 1) * cols * 3);
      for (let r = 0; r <= rows; r++)
        for (let j = 0; j < cols; j++) {
          const from = ((s * per + r) % n) * cols + j;
          points[from]!.toArray(pos, (r * cols + j) * 3);
          colors[from]!.toArray(col, (r * cols + j) * 3);
        }
      const idx: number[] = [];
      for (let r = 0; r < rows; r++)
        for (let j = 0; j < cols - 1; j++) {
          const a = r * cols + j;
          idx.push(a, a + cols, a + 1, a + 1, a + cols, a + cols + 1);
        }
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(pos, 3));
      g.setAttribute('color', new BufferAttribute(col, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      // The ring may run either way: the faces have to look up.
      if (g.getAttribute('normal').getY(cols + 5) < 0) {
        for (let k = 0; k < idx.length; k += 3) [idx[k], idx[k + 1]] = [idx[k + 1]!, idx[k]!];
        g.setIndex(idx);
        g.computeVertexNormals();
      }
      sectors[s]!.push({ geo: g });
    }

    const near = (x: number, z: number) => {
      let best = 0;
      let d = Infinity;
      b.ring.forEach((p, i) => {
        const q = Math.hypot(p.x - x, p.z - z);
        if (q < d) [best, d] = [i, q];
      });
      return best;
    };
    const stones = [0, 1, 2].map(() => lump(rng, 1, 0.35));
    for (const r of b.rocks) add(near(r.x, r.z), stones[Math.floor(rng.next() * 3)]!, new Vector3(r.x, r.h * 0.3, r.z), new Vector3(r.r, r.h * 0.68, r.r * 0.92), -r.turn, tone.face[1]!);
    // Rocks sticking out of the slope.
    const extra = Math.round(n * (b.kind === 'cliffs' ? 0.8 : b.kind === 'crater' ? 0.5 : 0.22));
    for (let k = 0; k < extra; k++) {
      const i = Math.floor(rng.next() * n);
      const p = b.ring[i]!;
      const out = 0.35 + rng.next() * 1.6;
      const s = 0.3 + rng.next() * 0.6;
      add(i, stones[k % 3]!, new Vector3(p.x + p.nx * out, heightAt(out, p.h) - s * 0.2, p.z + p.nz * out), new Vector3(s, s * (0.7 + rng.next() * 0.5), s), rng.next() * 6, tone.face[0]!);
    }

    // Plants.
    const trunk = new CylinderGeometry(0.09, 0.14, 1, 6).translate(0, 0.5, 0);
    const cone = new ConeGeometry(1, 1, 7).translate(0, 0.5, 0);
    const crown = [0, 1].map(() => lump(rng, 1, 0.3));
    const up = new Vector3();
    const tree = (i: number, out: number) => {
      const p = b.ring[i]!;
      const side = (rng.next() - 0.5) * 1.2;
      const x = p.x + p.nx * out - p.nz * side;
      const z = p.z + p.nz * out + p.nx * side;
      const y = heightAt(out, p.h) - 0.25;
      const s = 0.8 + rng.next() * 0.7;
      const turn = rng.next() * 6;
      if (rng.next() < (b.kind === 'cliffs' ? 0.9 : 0.55)) {
        add(i, trunk, up.set(x, y, z).clone(), new Vector3(s, 1.3 * s, s), turn, '#5c4630');
        [[1.25, 1.7, 0.8], [1, 1.5, 1.7], [0.7, 1.4, 2.6]].forEach(([r, h, at]) => add(i, cone, new Vector3(x, y + at! * s, z), new Vector3(r! * s, h! * s, r! * s), turn + at!, '#3f5e38'));
      } else {
        add(i, trunk, new Vector3(x, y, z), new Vector3(1.2 * s, 2 * s, 1.2 * s), turn, '#6b5138');
        add(i, crown[0]!, new Vector3(x, y + 2.7 * s, z), new Vector3(1.3 * s, 1.15 * s, 1.3 * s), turn, '#5c7a3c');
        add(i, crown[1]!, new Vector3(x + 0.6 * s, y + 2.2 * s, z + 0.3 * s), new Vector3(0.85 * s, 0.75 * s, 0.85 * s), turn, '#668544');
      }
    };
    const trees = { hills: 0.3, cliffs: 0.14, forest: 0.95, crater: 0 }[b.kind];
    for (let i = 0; i < n; i++) {
      if (rng.next() < trees) tree(i, 1.7 + rng.next() * (b.kind === 'forest' ? 3 : 6));
      if (b.kind === 'forest' && rng.next() < 0.5) tree(i, 5 + rng.next() * 5);
    }
    const bushes = { hills: 0.4, cliffs: 0.15, forest: 1, crater: 0 }[b.kind];
    for (let i = 0; i < n; i++) {
      if (rng.next() > bushes) continue;
      const p = b.ring[i]!;
      const out = 0.5 + rng.next() * 1.1;
      const s = 0.45 + rng.next() * 0.45;
      add(i, crown[i % 2]!, new Vector3(p.x + p.nx * out, heightAt(out, p.h) + s * 0.25, p.z + p.nz * out), new Vector3(s * 1.2, s * 0.85, s), rng.next() * 6, '#56733a', 0.18);
    }

    for (const chunks of sectors) {
      if (!chunks.length) continue;
      const g = mergeChunks(chunks);
      g.computeBoundingSphere();
      this.geometries.push(g);
      const m = new Mesh(g, this.material);
      m.castShadow = m.receiveShadow = true;
      this.root.add(m);
    }
    for (const g of [...stones, ...crown, trunk, cone]) g.dispose();
  }

  dispose() {
    this.root.removeFromParent();
    this.geometries.forEach((g) => g.dispose());
    this.material.dispose();
  }
}
