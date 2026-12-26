import type { BoxCollider, Vec3 } from './world';

/** Barricades: bodies stop at them; bullets and sight go through. People can jump over; the undead have to break them. */
export const WALL = { height: 0.9, thick: 0.07, health: 300, ahead: 1.15, max: 1.25 };

/** What can be built. All but the barricade are in turrets.ts. */
export type BuiltKind = 'wall' | 'gun' | 'rocket' | 'freezer' | 'tesla' | 'bait';

export interface WallRow extends Vec3 {
  id: number;
  /** Way it faces, half its length and what it still holds. */
  yaw: number;
  half: number;
  health: number;
  /** Absent: a barricade. */
  kind?: BuiltKind;
  owner?: string;
  /** Where a turret points, radians. */
  aim?: number;
}

export class Wall implements WallRow {
  id!: number;
  x!: number;
  y!: number;
  z!: number;
  yaw!: number;
  half!: number;
  health!: number;
  kind?: BuiltKind;
  owner?: string;
  aim?: number;
  box: BoxCollider | null = null;
  /** Turrets: seconds to the next shot and to the next look around, and whom it's after. */
  wait = 0;
  think = 0;
  target: string | null = null;

  constructor(row: WallRow) {
    Object.assign(this, row);
  }

  /** Half of how thick it is. */
  get deep() {
    return this.kind && this.kind !== 'wall' ? this.half : WALL.thick;
  }

  shape(): Omit<BoxCollider, 'r'> {
    return {
      cx: this.x, cz: this.z, hx: this.half, hz: this.deep, ux: Math.cos(this.yaw), uz: -Math.sin(this.yaw),
      y0: this.y, y1: this.y + (this.deep > WALL.thick ? 1.6 : WALL.height), move: true, shot: false, see: false, surface: 'wood',
    };
  }

  /** Metres from a point to it, in plan. Infinity on another floor. */
  gap(p: Vec3): number {
    if (Math.abs(p.y - this.y) > 1.4) return Infinity;
    const [dx, dz] = [p.x - this.x, p.z - this.z];
    const [ux, uz] = [Math.cos(this.yaw), -Math.sin(this.yaw)];
    return Math.hypot(Math.max(0, Math.abs(dx * ux + dz * uz) - this.half), Math.max(0, Math.abs(-dx * uz + dz * ux) - this.deep));
  }
}
