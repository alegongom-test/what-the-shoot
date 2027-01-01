import { BUILTIN_MAPS } from '@wts/maps';
import { describe, expect, it } from 'vitest';
import { idleInput, Match, prepareMap, TICK } from '../src';

/** People who get in each other's way, and falls into the water. */
const jungle = prepareMap(BUILTIN_MAPS.find((m) => m.id === 'jungle')!.build());
const loadout = { primary: 'rifle', secondary: 'pistol' };

describe('cruzarse en una escalera', () => {
  it('dos personas se atraviesan en los peldaños y chocan en llano', () => {
    const { world, nav } = jungle;
    const m = new Match(jungle, { mode: 'practice', seed: 1 });
    const [a, b] = ['a', 'b'].map((id) => m.add({ id, name: id, loadout }));
    const step = nav.nodes.find((n) => world.slopeUnder(n.x, n.z, n.y - 0.1, n.y + 0.1))!;
    expect(step).toBeTruthy();
    const apart = (at: { x: number; y: number; z: number }) => {
      Object.assign(a!, at, { vx: 0, vy: 0, vz: 0, grounded: true });
      Object.assign(b!, at, { x: at.x + 0.2, vx: 0, vy: 0, vz: 0, grounded: true });
      a!.input = b!.input = idleInput();
      for (let t = 0; t < 0.3; t += TICK) m.step();
      return Math.hypot(a!.x - b!.x, a!.z - b!.z);
    };
    expect(apart(step)).toBeLessThan(0.35);
    const flat = nav.nodes[nav.mainNodes.find((i) => !world.slopeUnder(nav.nodes[i]!.x, nav.nodes[i]!.z, -1, 9) && world.depth(nav.nodes[i]!) === 0)!]!;
    expect(apart({ x: flat.x, y: flat.y, z: flat.z })).toBeGreaterThan(0.45);
  });
});

describe('caer al agua', () => {
  it('duele mucho menos que caer en seco', () => {
    const { world, nav } = jungle;
    const hurt = (at: { x: number; y: number; z: number }) => {
      const m = new Match(jungle, { mode: 'practice', seed: 1 });
      const p = m.add({ id: 'a', name: 'a', loadout });
      Object.assign(p, at, { y: at.y + 7, vx: 0, vy: 0, vz: 0, grounded: false, protectedFor: 0 });
      for (let t = 0; t < 2; t += TICK) m.step();
      return 100 - p.health;
    };
    const open = (n: { x: number; y: number; z: number }) => !world.raycast({ x: n.x, y: n.y + 0.2, z: n.z }, { x: 0, y: 1, z: 0 }, 9);
    const wet = nav.nodes.find((n) => world.depth(n) > 0.4 && open(n))!;
    const dry = nav.nodes.find((n) => world.depth(n) === 0 && Math.abs(n.y) < 0.05 && open(n))!;
    const [w, d] = [hurt(wet), hurt(dry)];
    expect(d).toBeGreaterThan(20);
    expect(w).toBeLessThan(d * 0.45);
  });
});
