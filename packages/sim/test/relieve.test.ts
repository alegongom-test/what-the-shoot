import { buildPlan, groundOf, rect, riverRing, type PlanContent } from '@wts/core';
import { newMap } from '@wts/maps';
import { describe, expect, it } from 'vitest';
import { idleInput, Match, prepareMap, SPEED, TICK, WADE } from '../src';

const field = (relief: PlanContent['relief'], items: Parameters<typeof buildPlan>[1]['items'] = []) => ({
  ...buildPlan('house', { outline: [[0, 0, 24, 16]], walls: [{ ...rect(0, 0, 24, 16), kind: 'hedge' }], rooms: [{ at: [12, 8], name: 'Prado', kind: 'patio' }], openings: [], items, lights: [] }),
  relief,
});
const river = { id: 'rio', ring: riverRing([[12, 1], [12, 15]], 6), height: -1, bank: 1.5, water: 0.6 };
const hill = { id: 'loma', ring: rect(2, 4, 8, 12).pts, height: 1.2, bank: 2 };
const map = prepareMap(newMap('prado', 'Prado', field([river, hill], [{ c: 'rock', at: [12, 8] }, { c: 'wood-bridge', at: [12, 12], face: 'E', w: 2, d: 7 }])));
const { world, nav } = map;
const g = groundOf(map.map.plan)!;

describe('relieve del suelo', () => {
  it('se hunde y se eleva con orillas, y fuera sigue plano', () => {
    expect(world.groundHeight(12, -5, 1)).toBeCloseTo(-1, 1);
    expect(world.groundHeight(5, -8, 3)).toBeCloseTo(1.2, 1);
    expect(world.groundHeight(20, -8, 1)).toBe(0);
    expect(g.at(9.05, 5)).toBeGreaterThan(-0.05);
    expect(g.water(12, 5)).toBeCloseTo(-0.4);
    expect(g.water(9.05, 5)).toBeNull();
  });

  it('las balas dan en el fondo y en la loma, y la loma tapa la vista', () => {
    const down = world.raycast({ x: 12, y: 2, z: -5 }, { x: 0, y: -1, z: 0 }, 10)!;
    expect(down.t).toBeCloseTo(3, 1);
    expect(down.n.y).toBeGreaterThan(0.95);
    expect(world.sees({ x: 1, y: 0.8, z: -8 }, { x: 9, y: 0.8, z: -8 })).toBe(false);
    expect(world.sees({ x: 1, y: 1.6, z: -8 }, { x: 9, y: 1.6, z: -8 })).toBe(true);
    // De orilla a orilla, por encima del agua.
    expect(world.sees({ x: 8, y: 0.3, z: -5 }, { x: 16, y: 0.3, z: -5 })).toBe(true);
  });

  it('los objetos se posan en el suelo hundido y los puentes no', () => {
    const [rock, bridge] = [world.things.find((t) => t.kind === 'rock')!, world.things.find((t) => t.kind === 'wood-bridge')!];
    expect(rock.y).toBeCloseTo(-1, 1);
    expect(bridge.y).toBe(0);
  });

  it('se cruza andando, más despacio por el agua y sin correr, y por el puente a la velocidad normal', () => {
    const m = new Match(map, { mode: 'practice', seed: 1 });
    const p = m.add({ id: 'a', name: 'A', loadout: { primary: 'pistol', secondary: 'pistol' } });
    const cross = (y: number) => {
      Object.assign(p, { x: 8, y: 0, z: -y, vx: 0, vy: 0, vz: 0, grounded: true });
      let [slow, low, ran] = [Infinity, 0, false];
      for (let t = 0; t < 6 && p.x < 16.5; t += TICK) {
        m.predict(p, { ...idleInput(), forward: 1, sprint: true, yaw: -Math.PI / 2 });
        low = Math.min(low, p.y);
        if (p.x > 11.5 && p.x < 12.5) {
          slow = Math.min(slow, Math.hypot(p.vx, p.vz));
          ran ||= p.sprinting;
        }
      }
      return { x: p.x, slow, low, ran };
    };
    const wet = cross(5);
    expect(wet.x).toBeGreaterThan(16);
    expect(wet.low).toBeCloseTo(-1, 1);
    expect(wet.ran).toBe(false);
    expect(wet.slow).toBeLessThan(SPEED.run * WADE.slow * 1.1);
    const dry = cross(12);
    expect(dry.x).toBeGreaterThan(16);
    expect(dry.low).toBeGreaterThan(-0.05);
    expect(dry.ran).toBe(true);
  });

  it('los caminos cruzan el río, pero rodean por el puente si está cerca', () => {
    expect(nav.reachable({ x: 12, y: -1, z: -5 })).toBe(true);
    const far = nav.path({ x: 8, y: 0, z: -2 }, { x: 16, y: 0, z: -2 })!;
    expect(Math.min(...far.map((w) => w.z))).toBeGreaterThan(-5);
    const near = nav.path({ x: 7.5, y: 0, z: -10.8 }, { x: 16.5, y: 0, z: -10.8 })!;
    expect(near.some((w) => w.y > 0.2)).toBe(true);
  });

  it('una granada se queda en el fondo', () => {
    const m = new Match(map, { mode: 'practice', seed: 1 });
    const p = m.add({ id: 'a', name: 'A', loadout: { primary: 'pistol', secondary: 'pistol' } });
    Object.assign(p, { x: 20, z: -2 });
    m.projectiles.push({ id: 9, owner: 'a', weapon: 'grenade', spec: { speed: 0, gravity: 12, radius: 1, damage: 1, life: 2, bounce: 0.3 }, x: 12, y: 1, z: -5, vx: 0, vy: 0, vz: 0, age: 0, target: null });
    for (let i = 0; i < 100; i++) m.step();
    expect(m.projectiles[0]!.y).toBeLessThan(-0.8);
  });

  it('un mapa sin relieve no cambia', () => {
    expect(prepareMap(newMap('x', 'X', field(undefined))).world.ground).toBeNull();
  });
});
