import { buildPlan, rect, type FloorSpec } from '@wts/core';
import { newMap, type GameMap } from '@wts/maps';

/** Three floors joined only by a lift, on the south side. */
export function tower(lift = true): GameMap {
  const floor = (n: number): FloorSpec => ({
    outline: [[0, 0, 12, 9]],
    walls: [rect(0, 0, 12, 9)],
    rooms: [{ at: [6, 4], name: `Sala ${n}` }],
    openings: [{ at: [6, 0], type: 'balcony', w: 1.6, h: 2.2 }],
    items: [],
  });
  const plan = buildPlan('house', floor(0), [1, 2].map((n) => ({ name: `Planta ${n}`, floor: floor(n) })), { wallHeight: 2.8 });
  return { ...newMap('tower', 'Torre', plan), lifts: lift ? [{ id: 'l', p: [6, -1.13], rot: Math.PI, w: 2, d: 2, speed: 2.5 }] : [] };
}
