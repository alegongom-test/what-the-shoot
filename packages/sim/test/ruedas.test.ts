import { buildPlan, rect } from '@wts/core';
import { newMap } from '@wts/maps';
import { describe, expect, it } from 'vitest';
import { applyRoll, idleInput, Match, prepareMap, strayed, TICK, type ModeId } from '../src';

const hall = () =>
  prepareMap(
    newMap('sala', 'Sala', buildPlan('commercial', {
      outline: [[0, 0, 16, 10]], walls: [rect(0, 0, 16, 10)], rooms: [{ at: [8, 5], name: 'Sala' }], openings: [], lights: [],
      items: [{ c: 'shopping-cart', at: [6, 5] }, { c: 'office-chair', at: [12, 5] }, { c: 'crate', at: [6, 8] }],
    })),
  );
function start(mode: ModeId = 'practice') {
  const map = hall();
  const m = new Match(map, { mode, seed: 2 });
  const p = m.add({ id: 'a', name: 'A', loadout: { primary: 'rifle', secondary: 'pistol' } });
  return { m, p, w: map.world, map };
}
const walk = (s: ReturnType<typeof start>, at: [number, number], yaw: number, seconds: number, forward = 1) => {
  Object.assign(s.p, { x: at[0], y: 0, z: -at[1], vx: 0, vy: 0, vz: 0, grounded: true });
  for (let t = 0; t < seconds; t += TICK) {
    s.p.input = { ...idleInput(), forward, yaw };
    s.m.step();
  }
};
const EAST = -Math.PI / 2;

describe('objetos con ruedas', () => {
  it('se apartan al andar contra ellos y no cierran el paso', () => {
    const s = start();
    const cart = s.w.rollers.find((r) => r.thing.kind === 'shopping-cart')!;
    walk(s, [4, 5], EAST, 1.2);
    expect(s.p.x).toBeGreaterThan(7);
    expect(cart.x).toBeGreaterThan(7.2);
    // Acaba parándose solo.
    walk(s, [2, 2], 0, 4, 0);
    const x = cart.x;
    for (let i = 0; i < 30; i++) s.m.step();
    expect(cart.x).toBe(x);
  });

  it('no atraviesan paredes, y contra una pared se pasa por encima apretándose', () => {
    const s = start();
    const cart = s.w.rollers.find((r) => r.thing.kind === 'shopping-cart')!;
    walk(s, [4, 5], EAST, 5);
    for (const r of s.w.rollers) {
      expect(r.x).toBeLessThan(15.9);
      expect(Math.abs(r.z + 5)).toBeLessThan(5);
    }
    expect(s.p.x).toBeGreaterThan(14.5);
    expect(cart.x).toBeGreaterThan(9);
  });

  it('las balas les dan donde estén y los empujan un poco', () => {
    const s = start();
    const chair = s.w.rollers.find((r) => r.thing.kind === 'office-chair')!;
    walk(s, [10.5, 5], EAST, 0.6);
    walk(s, [2, 2], 0, 4, 0);
    expect(Math.hypot(chair.x - 12, chair.z + 5)).toBeGreaterThan(0.3);
    const hit = s.w.raycast({ x: chair.x, y: 2, z: chair.z }, { x: 0, y: -1, z: 0 }, 5)!;
    expect(hit.box?.item).toBe(chair.thing.index);
    expect(s.w.raycast({ x: 12, y: 0.45, z: -4 }, { x: 0, y: 0, z: -1 }, 1.4)?.box?.item).not.toBe(chair.thing.index);
  });

  it('una explosión los manda lejos', () => {
    const s = start();
    const cart = s.w.rollers.find((r) => r.thing.kind === 'shopping-cart')!;
    Object.assign(s.p, { x: 1, z: -1 });
    s.m.explode({ id: 1, owner: 'a', weapon: 'grenade', spec: { speed: 0, gravity: 0, radius: 5, damage: 100, life: 1 }, x: 5, y: 0.4, z: -5, vx: 0, vy: 0, vz: 0, age: 0, target: null }, s.p);
    for (let i = 0; i < 60; i++) s.m.step();
    expect(cart.x).toBeGreaterThan(6.8);
  });

  it('jugando a los Objetos están quietos y son sólidos', () => {
    const s = start('props');
    expect(s.w.rolling).toBe(false);
    expect(s.w.resolve(6, -5, 0.45, 1.7).hit).toBe(true);
    const t = start('ffa');
    expect(t.w.rolling).toBe(true);
    expect(t.w.resolve(6, -5, 0.45, 1.7).hit).toBe(false);
    // Y al volver a empezar en el mismo mapa, cada uno en su sitio.
    walk(t, [4, 5], EAST, 1);
    new Match(t.map, { mode: 'props', seed: 1 });
    expect(t.w.rollers[0]!.x).toBeCloseTo(6);
    expect(t.w.resolve(6, -5, 0.45, 1.7).hit).toBe(true);
  });

  it('quien entra a medias los ve donde están', () => {
    const s = start();
    walk(s, [4, 5], EAST, 1.2);
    const other = start();
    for (const r of strayed(s.w)) applyRoll(other.w, r);
    s.w.rollers.forEach((r, i) => {
      expect(other.w.rollers[i]!.x).toBeCloseTo(r.x, 1);
      expect(other.w.rollers[i]!.yaw).toBeCloseTo(r.yaw, 2);
    });
  });
});
