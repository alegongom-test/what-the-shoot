import { groundOf, isOutdoor, levelElevation, levelView, listLevels, roomAt, type PlanContent, type Room } from '@wts/core';
import type { Vec3 } from './world';

/** Room at a world point (its floor is the one right below), if any. */
export function roomAtPoint(plan: PlanContent, p: Vec3): { room: Room; level: string | null } | null {
  for (const l of [...listLevels(plan)].reverse()) {
    if (l.id !== null && p.y < l.elevation - 0.6) continue;
    const room = roomAt(levelView(plan, l.id).rooms, [p.x, -p.z]);
    // The ground has no voids: there's nothing below.
    if (room && (room.kind !== 'void' || l.id === null)) return { room, level: l.id };
  }
  return null;
}

export const inRooms = (plan: PlanContent, p: Vec3) => !!roomAtPoint(plan, p);
export const isInside = (plan: PlanContent, p: Vec3) => {
  const r = roomAtPoint(plan, p);
  return !!r && !isOutdoor(r.room);
};

/** World position of a map spot (spawn, pickup, zone). */
export const spotToWorld = (plan: PlanContent, s: { p: [number, number]; level: string | null }): Vec3 => ({
  x: s.p[0],
  y: levelElevation(plan, s.level) + (s.level === null ? (groundOf(plan)?.at(s.p[0], s.p[1]) ?? 0) : 0),
  z: -s.p[1],
});
