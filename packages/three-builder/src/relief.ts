import { GROUND_CELL, pointInRing, projectOnSegment, roomAt, surfaceOf, type Ground, type PlanContent, type Room, type Vec2 } from '@wts/core';
import { BufferGeometry, Float32BufferAttribute, Group, Mesh, Shape, ShapeGeometry, Vector2, type Material } from 'three';
import { effectiveFloor, floorMaterialOf } from './floors';
import { water } from './furniture';

export const WATER_COLOR = '#4b7a6e';
/** The flat floor covers the rim of what sinks by this little. */
const UNDER = 0.004;

/** The ground where it isn't flat, made of what each room has on its floor, and the water in it. */
export function buildRelief(content: PlanContent, ground: Ground): Group {
  const out = new Group();
  out.name = 'Relieve';
  const nowhere: Room = { id: 'outside', name: 'Exterior', kind: 'patio', polygon: [] };
  const parts = new Map<string, { room: Room; at: number[]; normal: number[]; uv: number[] }>();
  const hollows = ground.list.filter((r) => r.height < 0);
  /** Whether the floor has been cut there, even if it hardly sinks. */
  const cut = (p: Vec2) => hollows.some((r) => pointInRing(p, r.ring) || r.ring.some((a, i) => projectOnSegment(p, a, r.ring[(i + 1) % r.ring.length]!).d < GROUND_CELL * 0.75));
  const h = (i: number, j: number) => ground.corner(Math.min(ground.nx, Math.max(0, i)), Math.min(ground.ny, Math.max(0, j)));
  for (let j = 0; j < ground.ny; j++)
    for (let i = 0; i < ground.nx; i++) {
      const mid: Vec2 = [ground.x0 + (i + 0.5) * GROUND_CELL, ground.y0 + (j + 0.5) * GROUND_CELL];
      if (![h(i, j), h(i + 1, j), h(i, j + 1), h(i + 1, j + 1)].some((v) => Math.abs(v) > 1e-5) && !cut(mid)) continue;
      const own = ground.list.find((r) => r.material && pointInRing(mid, r.ring));
      const room = roomAt(content.rooms, mid) ?? nowhere;
      const key = own ? own.id : room.id;
      let p = parts.get(key);
      if (!p) parts.set(key, (p = { room: effectiveFloor(own ? { ...room, floorMaterial: own.material } : room), at: [], normal: [], uv: [] }));
      // Split the same way as in Ground.at.
      for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]] as const) {
        const [x, y] = [ground.x0 + (i + a) * GROUND_CELL, ground.y0 + (j + b) * GROUND_CELL];
        const [sx, sy] = [(h(i + a + 1, j + b) - h(i + a - 1, j + b)) / (2 * GROUND_CELL), (h(i + a, j + b + 1) - h(i + a, j + b - 1)) / (2 * GROUND_CELL)];
        const l = Math.hypot(sx, sy, 1);
        p.at.push(x, h(i + a, j + b) - UNDER, -y);
        p.normal.push(-sx / l, 1 / l, sy / l);
        p.uv.push(x, y);
      }
    }
  const add = (g: BufferGeometry, m: Material, name: string) => {
    const mesh = new Mesh(g, m);
    mesh.name = name;
    mesh.receiveShadow = true;
    mesh.userData = { kind: 'floor' };
    out.add(mesh);
  };
  for (const p of parts.values()) {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(p.at, 3));
    g.setAttribute('normal', new Float32BufferAttribute(p.normal, 3));
    g.setAttribute('uv', new Float32BufferAttribute(p.uv, 2));
    add(g, floorMaterialOf(p.room), `Relieve - ${p.room.name}`);
  }
  for (const r of ground.list) {
    const s = surfaceOf(r);
    if (s === null) continue;
    const g = new ShapeGeometry(new Shape(r.ring.map((p) => new Vector2(p[0], p[1]))));
    g.rotateX(-Math.PI / 2).translate(0, s, 0);
    add(g, water(WATER_COLOR, 0.78), 'Agua');
  }
  return out;
}
