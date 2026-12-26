import { metricUVs } from '@wts/three-builder';
import { BufferGeometry, Color, ExtrudeGeometry, Shape, TorusGeometry, Vector2, Vector3 } from 'three';
import { cyl, place, rbox, stick } from './body';
import type { Chunk } from './merge';

/**
 * Weapon models. Origin at the right hand's grip; barrel along -z, +y up, metres. Fictional
 * designs made of simple parts, all procedural.
 */
export interface Anchors {
  muzzle: Vector3;
  /** Where the left hand holds, and how: under the barrel, or a fist (foregrip, two-handed pistol). */
  left: Vector3;
  leftHold: 'under' | 'fist';
  /** The eye sits on this line (x, y) when aiming, `z` metres behind the grip. */
  sight: Vector3;
  /** Held against the shoulder, on top of it, or with both arms out. */
  stance: 'shoulder' | 'bazooka' | 'pistol';
  length: number;
  /** Where the beam of a laser comes out. */
  laser?: Vector3;
}
export interface Design {
  color: string;
  build: (g: Gun) => Anchors;
}
export const v = (x: number, y: number, z: number) => new Vector3(x, y, z);

export type Role = 'paint' | 'steel' | 'black' | 'wood' | 'accent' | 'lens' | 'gloss';
export const COLORS: Record<Exclude<Role, 'paint'>, string> = { steel: '#3b3f44', black: '#17191b', wood: '#7a4a26', accent: '#d8742a', lens: '#7fc7e8', gloss: '#20262b' };

export type V = [number, number, number];

export class Gun {
  parts: { role: Role; chunk: Chunk; mag: boolean; optic: boolean }[] = [];
  private inMag = false;
  private inOptic = false;
  /** Where a sight goes: height of the rail and position along it. */
  at: [y: number, z: number] | null = null;
  constructor(private base: string) {}
  put(role: Role, geo: BufferGeometry, at: V = [0, 0, 0], rot: V = [0, 0, 0], tint?: string) {
    const color = new Color(tint ?? (role === 'paint' ? this.base : COLORS[role]));
    this.parts.push({ role, chunk: { geo, matrix: place({ at, rot }), color }, mag: this.inMag, optic: this.inOptic });
    return this;
  }
  /** Rounded box by centre and size. */
  box(role: Role, at: V, size: V, rot: V = [0, 0, 0], r = 0.004) {
    return this.put(role, rbox(...size, r), at, rot);
  }
  /** Tube along the barrel from z0 (radius r) to z1 (radius r1). */
  tube(role: Role, y: number, z0: number, z1: number, r: number, r1 = r, x = 0, seg = 16) {
    const [front, rear] = z1 < z0 ? [r1, r] : [r, r1];
    return this.put(role, cyl(front, rear, Math.abs(z1 - z0), seg), [x, y, (z0 + z1) / 2], [-Math.PI / 2, 0, 0]);
  }
  /** Profile drawn in the (z, y) plane, `w` thick. Points are [z, y]. */
  side(role: Role, pts: [number, number][], w: number, x = 0, bevel = 0.003) {
    const s = new Shape(pts.map(([z, y]) => new Vector2(-z, y)));
    const g = new ExtrudeGeometry(s, { depth: Math.max(1e-3, w - bevel * 2), bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 1 });
    // Shape x = forward: turn it so that forward is -z and the extrusion runs along x.
    g.translate(0, 0, -(w - bevel * 2) / 2).rotateY(Math.PI / 2);
    return this.put(role, metricUVs(g, [1, 1]), [x, 0, 0]);
  }
  stick(role: Role, a: V, b: V, r: number) {
    return this.put(role, stick(a, b, r));
  }
  mag(f: () => void) {
    this.inMag = true;
    f();
    this.inMag = false;
    return this;
  }
  /** Its own sights: they go away when another one is mounted. */
  optic(f: () => void) {
    this.inOptic = true;
    f();
    this.inOptic = false;
    return this;
  }
  mount(y: number, z: number) {
    this.at = [y, z];
    return this;
  }
  /** Pistol grip, trigger and guard. */
  grip(role: Role = 'black', y = 0.02, tall = 0.1) {
    this.side(role, [[-0.012, y + 0.01], [0.026, y + 0.01], [0.05, y - tall], [0.012, y - tall - 0.008], [-0.012, y - 0.03]], 0.03);
    this.put('steel', new TorusGeometry(0.02, 0.003, 6, 16, Math.PI), [0, y + 0.002, -0.034], [Math.PI, Math.PI / 2, 0]);
    this.box('steel', [0, y - 0.004, -0.03], [0.006, 0.022, 0.006], [0.25, 0, 0], 0.002);
    return this;
  }
  /** Accessory rail with notches. */
  rail(y: number, z0: number, z1: number, w = 0.02) {
    this.box('black', [0, y, (z0 + z1) / 2], [w, 0.006, Math.abs(z1 - z0)], [0, 0, 0], 0.001);
    const n = Math.floor(Math.abs(z1 - z0) / 0.016);
    for (let i = 0; i < n; i++) this.box('black', [0, y + 0.005, Math.min(z0, z1) + 0.008 + i * 0.016], [w, 0.005, 0.008], [0, 0, 0], 0.001);
    return this;
  }
  /** Red dot sight: a small frame with its lens. */
  redDot(y: number, z: number) {
    this.mount(y, z);
    return this.optic(() => {
      this.box('black', [0, y + 0.006, z], [0.028, 0.012, 0.05]);
      for (const x of [-1, 1]) this.box('black', [x * 0.017, y + 0.03, z - 0.012], [0.004, 0.04, 0.016], [0, 0, 0], 0.0015);
      this.box('black', [0, y + 0.051, z - 0.012], [0.038, 0.004, 0.016], [0, 0, 0], 0.0015);
    });
  }
  /** Holographic sight: a wide window with a hood. */
  holo(y: number, z: number) {
    this.box('black', [0, y + 0.007, z], [0.044, 0.014, 0.085]);
    for (const x of [-1, 1]) this.box('black', [x * 0.027, y + 0.034, z - 0.01], [0.005, 0.048, 0.05], [0, 0, 0], 0.002);
    this.box('black', [0, y + 0.06, z - 0.01], [0.059, 0.006, 0.05], [0, 0, 0], 0.002);
    return this.box('accent', [0.0225, y + 0.007, z + 0.02], [0.002, 0.007, 0.016], [0, 0, 0], 0.0005);
  }
  scope(y: number, z0: number, z1: number, r = 0.017) {
    this.tube('black', y, z0, z1, r);
    this.tube('black', y, z0 + 0.03, z0 - 0.03, r * 1.3);
    this.tube('black', y, z1 + 0.05, z1 - 0.02, r * 1.25, r * 1.5);
    this.tube('lens', y, z1 - 0.021, z1 - 0.022, r * 1.38);
    this.tube('lens', y, z0 + 0.032, z0 + 0.031, r * 1.15);
    const mid = (z0 + z1) / 2;
    this.box('black', [0, y + r + 0.006, mid], [0.018, 0.02, 0.018]).box('black', [r + 0.006, y, mid], [0.02, 0.018, 0.018]);
    for (const z of [z0 - 0.06, z1 + 0.07]) this.box('steel', [0, y - r - 0.004, z], [0.02, 0.026, 0.016]);
    return this;
  }
}
