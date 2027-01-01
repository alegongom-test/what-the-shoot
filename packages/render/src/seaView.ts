import type { Ring } from '@wts/core';
import { liftRing, type GameMap } from '@wts/maps';
import { Rng, type Border } from '@wts/sim';
import { BoxGeometry, BufferAttribute, BufferGeometry, Color, ConeGeometry, CylinderGeometry, DoubleSide, Euler, Group, IcosahedronGeometry, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial, PlaneGeometry, Quaternion, SphereGeometry, Vector3, type Material } from 'three';
import { horizonOf } from './lighting';
import { mergeChunks, type Chunk } from './merge';
import { foamMaterial, seaMaterial } from './water';

/** Where the quay ends, if the sea is lower than the ground floor. */
const DEEP = 3;

/** The sea all around a map: it's open everywhere but under the ground floor, with foam along the edge and things in the distance. */
export class SeaView {
  readonly root = new Group();
  private parts: { geo: BufferGeometry; material: Material }[] = [];

  /** `pierce`: a flat plane without those outlines (in plan coordinates), and the edges it's left with. */
  constructor(map: GameMap, { ring, seed }: Border, detail: boolean, pierce: (rings: Ring[]) => { geo: BufferGeometry; edges: Ring[] }) {
    const { geo, edges } = pierce([...map.plan.rooms.map((r) => r.polygon), ...map.lifts.map(liftRing)]);
    const sky = new Color(horizonOf(map.sky));
    const dark = map.sky === 'night';
    const body = new Color(dark ? '#143f58' : '#1d6177').lerp(sky, dark ? 0.06 : 0.1);
    const water = this.add(geo, seaMaterial(body, sky, detail));
    water.position.y = map.sea;
    water.receiveShadow = true;
    // What's seen through it.
    const bed = this.add(new PlaneGeometry(440, 440).rotateX(-Math.PI / 2), new MeshLambertMaterial({ color: body.clone().multiplyScalar(0.35) }));
    bed.position.y = Math.min(map.sea - 1.6, -DEEP);
    const foam = this.add(strip(edges), foamMaterial(dark ? 0.35 : 0.6));
    foam.position.y = map.sea + 0.02;
    foam.renderOrder = 1;
    if (map.sea < 0) this.add(skirt(edges), new MeshLambertMaterial({ color: '#4c4a47', side: DoubleSide })).position.y = -0.02;
    this.scenery(ring, seed, map.sea, sky, dark);
  }

  private add(geo: BufferGeometry, material: Material): Mesh {
    this.parts.push({ geo, material });
    const m = new Mesh(geo, material);
    this.root.add(m);
    return m;
  }

  /** Buoys, rocks, a lighthouse and some ships: nobody gets to them. */
  private scenery(ring: Border['ring'], seed: number, sea: number, sky: Color, dark: boolean) {
    const rng = new Rng(seed ^ 0x5ea);
    const [cx, cz] = [ring.reduce((s, p) => s + p.x, 0) / ring.length, ring.reduce((s, p) => s + p.z, 0) / ring.length];
    const reach = Math.max(...ring.map((p) => Math.hypot(p.x - cx, p.z - cz)));
    const solid: Chunk[] = [];
    const lit: Chunk[] = [];
    const box = new BoxGeometry(1, 1, 1);
    const tube = new CylinderGeometry(0.5, 0.5, 1, 10);
    const cone = new ConeGeometry(0.5, 1, 10);
    const ball = new SphereGeometry(0.5, 10, 8);
    const rock = new IcosahedronGeometry(1, 1);
    const spot = (angle: number, far: number) => new Vector3(cx + Math.cos(angle) * far, sea, cz + Math.sin(angle) * far);
    /** Something at `at`, turned, whose parts are placed from there. */
    const at = (o: Vector3, turn: number, tilt = 0) => {
      const base = new Matrix4().compose(o, new Quaternion().setFromEuler(new Euler(tilt, turn, tilt * 0.7)), new Vector3(1, 1, 1));
      return (geo: BufferGeometry, x: number, y: number, z: number, w: number, h: number, d: number, color: string, light = false, spin = 0) => {
        const own = new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromEuler(new Euler(0, 0, spin)), new Vector3(w, h, d));
        (light ? lit : solid).push({ geo, matrix: base.clone().multiply(own), color: new Color(color) });
      };
    };
    for (let i = 0; i < 6; i++) {
      const p = ring[Math.floor(((i + rng.next() * 0.7) / 6) * ring.length) % ring.length]!;
      const out = 5 + rng.next() * 12;
      const put = at(new Vector3(p.x + p.nx * out, sea, p.z + p.nz * out), rng.next() * 6, 0.1 + rng.next() * 0.1);
      const color = i % 2 ? '#b8322a' : '#2f7d4c';
      put(tube, 0, 0.1, 0, 1.5, 0.7, 1.5, color);
      put(cone, 0, 1.3, 0, 1, 1.8, 1, color);
      put(tube, 0, 2.1, 0, 0.34, 0.3, 0.34, '#2c2f33');
      put(ball, 0, 2.35, 0, 0.3, 0.3, 0.3, i % 2 ? '#ff6a4a' : '#7dffab', true);
    }
    const start = rng.next() * 6.28;
    // The lighthouse, on its rock.
    {
      const o = spot(start, reach + 42);
      const put = at(o, 0);
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * 6.28;
        const s = 2 + rng.next() * 2.6;
        put(rock, Math.cos(a) * (2 + rng.next() * 4), -0.3, Math.sin(a) * (2 + rng.next() * 4), s, s * 0.75, s, rng.next() < 0.5 ? '#57544f' : '#6a665f');
      }
      ['#e9e4da', '#b3392f', '#e9e4da', '#b3392f', '#e9e4da'].forEach((c, i) => put(tube, 0, 3.6 + i * 2.4, 0, 4 - i * 0.35, 2.4, 4 - i * 0.35, c));
      put(tube, 0, 15, 0, 3.4, 0.3, 3.4, '#33363a');
      put(tube, 0, 16, 0, 1.7, 1.8, 1.7, '#ffe9a8', true);
      put(cone, 0, 17.5, 0, 2.6, 1.4, 2.6, '#b3392f');
    }
    for (let i = 0; i < 4; i++) {
      const s = 1 + rng.next() * 1.8;
      const put = at(spot(start + 1 + i * 1.5 + rng.next() * 0.5, reach + 14 + rng.next() * 26), rng.next() * 6);
      put(rock, 0, 0, 0, s * 1.6, s * 0.8, s, '#5b5852');
      put(rock, s * 1.5, -0.2, s * 0.6, s, s * 0.6, s * 0.9, '#68645c');
    }
    // Ships going by: one with containers, one that fishes, one that sails.
    const ships = [0, 1, 2].map((i) => at(spot(start + 1.5 + i * 1.55 + rng.next() * 0.4, reach + (i === 0 ? 62 : 34) + rng.next() * 12), rng.next() * 6.28));
    {
      const put = ships[0]!;
      put(box, 0, 1.6, 0, 44, 5, 8, '#2d3a4a');
      put(box, 0, 0, 0, 44.2, 0.9, 8.2, '#8c2f28');
      put(rock, 22, 1.4, 0, 5, 2.7, 3.9, '#2d3a4a');
      put(box, -17, 7.5, 0, 6, 7.5, 7, '#dcd8cd');
      put(box, -17, 12, 0, 3, 2, 3, '#b5482f');
      for (let x = -11; x < 18; x += 6.4) for (let y = 0; y < 1 + Math.floor(rng.next() * 3); y++) put(box, x, 5.4 + y * 2.5, 0, 6, 2.4, 7.4, ['#b5482f', '#2f6f8f', '#3f7f4a', '#c9992e', '#7a3b6b'][Math.floor(rng.next() * 5)]!);
      for (const z of [-2, 0, 2]) put(box, -13.95, 9.8, z, 0.1, 0.6, 1.1, '#ffdf9a', true);
    }
    {
      const put = ships[1]!;
      put(box, 0, 0.6, 0, 11, 2, 3.6, '#2f6f8f');
      put(cone, 6.6, 0.6, 0, 2, 2.6, 3.4, '#2f6f8f', false, -Math.PI / 2);
      put(box, 1.6, 2.7, 0, 3, 2.4, 2.6, '#ece7dc');
      put(tube, -2.4, 4, 0, 0.18, 6, 0.18, '#5c4630');
      put(box, -4, 5.4, 0, 4.4, 0.14, 0.14, '#5c4630', false, 0.5);
      put(box, 3.15, 3, 0, 0.05, 0.7, 1.8, '#ffdf9a', true);
    }
    {
      const put = ships[2]!;
      put(rock, 0, 0.3, 0, 5, 1, 1.5, '#ece7dc');
      put(tube, 0.4, 5.5, 0, 0.16, 10, 0.16, '#6d5335');
      const sail = new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array([0.5, 1.8, 0, 0.5, 10.2, 0, -4.2, 1.9, 0, 0.7, 9.4, 0, 0.7, 1.8, 0, 4.4, 1.5, 0]), 3));
      for (const flip of [1, -1]) put(sail, 0, 0, flip * 0.02, 1, 1, flip, '#f2ecdf');
    }
    const far = new MeshLambertMaterial({ vertexColors: true, flatShading: true, side: DoubleSide });
    // (At night, what's far away is only told by its lights.)
    if (dark) far.color.set('#9aa6b8');
    this.add(mergeChunks(solid), far);
    const glow = new MeshBasicMaterial({ vertexColors: true });
    glow.color.lerp(sky, 0.1);
    this.add(mergeChunks(lit), glow);
    for (const g of [box, tube, cone, ball, rock]) g.dispose();
  }

  dispose() {
    this.root.removeFromParent();
    for (const { geo, material } of this.parts) (geo.dispose(), material.dispose());
  }
}

/** Direction away from a ring, in plan, of each of its sides. */
function sides(ring: Ring) {
  let area = 0;
  ring.forEach((p, i) => {
    const q = ring[(i + 1) % ring.length]!;
    area += p[0] * q[1] - q[0] * p[1];
  });
  const k = area > 0 ? 1 : -1;
  return ring.flatMap((p, i) => {
    const q = ring[(i + 1) % ring.length]!;
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    return l < 1e-6 ? [] : [{ p, q, l, nx: (k * (q[1] - p[1])) / l, ny: (-k * (q[0] - p[0])) / l }];
  });
}

/** A band of foam along the edge. Its uv: metres along, and 0…1 across. */
function strip(edges: Ring[]): BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const WIDE = 0.9;
  for (const ring of edges) {
    let s = 0;
    for (const { p, q, l, nx, ny } of sides(ring)) {
      const put = (at: number[], out: number, u: number, v: number) => (pos.push(at[0]! + nx * out, 0, -(at[1]! + ny * out)), uv.push(u, v));
      const [a, b] = [0.05, WIDE];
      put(p, a, s, 0), put(q, a, s + l, 0), put(q, b, s + l, 1);
      put(p, a, s, 0), put(q, b, s + l, 1), put(p, b, s, 1);
      s += l;
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  return g;
}

/** The side of the quay and of whatever is moored, down into the water. */
function skirt(edges: Ring[]): BufferGeometry {
  const pos: number[] = [];
  for (const ring of edges)
    for (const { p, q, nx, ny } of sides(ring)) {
      const v = (at: readonly number[], y: number) => pos.push(at[0]! + nx * 0.1, y, -(at[1]! + ny * 0.1));
      v(p, 0), v(q, 0), v(q, -DEEP), v(p, 0), v(q, -DEEP), v(p, -DEEP);
    }
  const g = new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.computeVertexNormals();
  return g;
}
