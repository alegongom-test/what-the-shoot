import { BUILTIN_MAPS } from '@wts/maps';
import { describe, expect, it } from 'vitest';
import { Match, prepareMap, TICK } from '../src';

const prepared = (id: string) => prepareMap(BUILTIN_MAPS.find((m) => m.id === id)!.build());
const loadout = { primary: 'rifle', secondary: 'pistol' };

describe('en los mapas del juego', () => {
  it.each(BUILTIN_MAPS.map((m) => m.id))('los no muertos llegan hasta la gente y le pegan: %s', (id) => {
    const m = new Match(prepared(id), { mode: 'horde', seed: 8 });
    const me = m.add({ id: 'p', name: 'P', loadout });
    m.brain!.begin(4);
    let hits = 0;
    for (let t = 0; t < 45; t += TICK) {
      m.step();
      if (me.health < 100) hits++;
      me.health = 100;
    }
    expect(hits).toBeGreaterThan(5);
  }, 30000);
});

describe('una partida entera de bots', () => {
  it('llega a unas cuantas rondas, sin comerse el tiempo de cálculo', () => {
    const m = new Match(prepared('station'), { mode: 'horde', seed: 5 });
    for (let i = 0; i < 6; i++) m.add({ id: `b${i}`, name: `B${i}`, bot: 'hard', loadout });
    const cost: number[] = [];
    let most = 0;
    for (let t = 0; t < 300 && !m.over; t += TICK) {
      const s = performance.now();
      m.step();
      cost.push(performance.now() - s);
      most = Math.max(most, m.players.length);
      for (const p of m.players) if (![p.x, p.y, p.z, p.health, p.points].every(Number.isFinite)) throw new Error(`${p.id} no está en ningún sitio`);
      m.drain();
    }
    cost.sort((a, b) => a - b);
    const mean = cost.reduce((a, b) => a + b, 0) / cost.length;
    console.log(`ronda ${m.horde!.round}, ${Math.round(m.time)} s, hasta ${most} cuerpos, ${mean.toFixed(2)} ms por paso, p99 ${cost[Math.floor(cost.length * 0.99)]!.toFixed(2)}, bajas ${m.people.map((p) => p.kills)}`);
    expect(m.horde!.round).toBeGreaterThanOrEqual(3);
    expect(mean).toBeLessThan(5);
  }, 60000);
});
