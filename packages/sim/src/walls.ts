import type { BoxCollider, Vec3 } from './world';

/** Barricades: bodies stop at them; bullets and sight go through. People can jump over; the undead have to break them. */
export const WALL = { height: 0.9, thick: 0.07, health: 300, ahead: 1.15, max: 1.25 };

export interface WallRow extends Vec3 {
  id: number;
  /** Way it faces, half its length and what it still holds. */
  yaw: number;
  half: number;
  health: number;
}

export class Wall implements WallRow {
  id!: number;
  x!: number;
  y!: number;
  z!: number;
  yaw!: number;
  half!: number;
  health!: number;
  box: BoxCollider | null = null;

  constructor(row: WallRow) {
    Object.assign(this, row);
  }

  shape(): Omit<BoxCollider, 'r'> {
    return {
      cx: this.x, cz: this.z, hx: this.half, hz: WALL.thick, ux: Math.cos(this.yaw), uz: -Math.sin(this.yaw),
      y0: this.y, y1: this.y + WALL.height, move: true, shot: false, see: false, surface: 'wood',
    };
  }

  /** Metres from a point to it, in plan. Infinity on another floor. */
  gap(p: Vec3): number {
    if (Math.abs(p.y - this.y) > 1.4) return Infinity;
    const [dx, dz] = [p.x - this.x, p.z - this.z];
    const [ux, uz] = [Math.cos(this.yaw), -Math.sin(this.yaw)];
    return Math.hypot(Math.max(0, Math.abs(dx * ux + dz * uz) - this.half), Math.max(0, Math.abs(-dx * uz + dz * ux) - WALL.thick));
  }
}
