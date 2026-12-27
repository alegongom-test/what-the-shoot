import { BUILTIN_MAPS, newMap } from '@wts/maps';
import { roomAt } from '@wts/core';
import { describe, expect, it } from 'vitest';
import { idleInput, Match, prepareMap, TICK, World, type Player } from '../src';

const map = BUILTIN_MAPS.find((m) => m.id === 'lunar')!.build();
const prepared = prepareMap(map);
const { nav, world } = prepared;
const loadout = { primary: 'rifle', secondary: 'pistol' };
const panes = (gone: boolean) => world.boxes.forEach((b) => b.pane && (b.gone = gone));

/** Within the outer wall, and, standing, where one of the undead on its feet nearby gets to it. */
function astray(p: Player): string | null {
  const at = `${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)}`;
  if (!roomAt(map.plan.rooms, [p.x, -p.z])) return `fuera: ${at}`;
  if (!p.grounded) return null;
  const near = nav.mainNodes.some((i) => {
    const n = nav.nodes[i]!;
    return Math.hypot(n.x - p.x, n.z - p.z) < 1.25 && Math.abs(n.y - p.y) < 2.2;
  });
  return near ? null : `a salvo: ${at}`;
}

describe('la base lunar', () => {
  it('se salta más y se cae más despacio, y la racha de gravedad la baja otro poco', () => {
    const height = (id: string, moon = false) => {
      const m = new Match(prepareMap(BUILTIN_MAPS.find((x) => x.id === id)!.build()), { mode: 'practice', seed: 1 });
      const p = m.add({ id: 'a', name: 'A', loadout });
      const n = m.prepared.nav.nodes[m.prepared.nav.nearest({ x: 8, y: 0, z: -10 }, 3)]!;
      Object.assign(p, { ...n, vx: 0, vy: 0, vz: 0, grounded: true });
      if (moon) m.weather.moon = { left: 9, owner: 'a', team: null };
      let [top, time] = [0, 0];
      do {
        m.predict(p, { ...idleInput(), jump: true });
        top = Math.max(top, p.y - n.y);
        time += TICK;
      } while (!p.grounded && time < 6);
      return { top, time };
    };
    const [earth, here, less] = [height('village'), height('lunar'), height('lunar', true)];
    expect(here.top).toBeGreaterThan(earth.top * 2.2);
    expect(here.time).toBeGreaterThan(1.5);
    expect(less.top).toBeGreaterThan(here.top * 1.3);
    expect(less.time).toBeLessThan(4);
  });

  it('un mapa sin esos datos sigue como siempre', () => {
    const m = newMap('x', 'X', map.plan);
    expect([m.gravity, m.sealed]).toEqual([1, false]);
    expect(new World(map.plan).boxes.length).toBeLessThan(world.boxes.length);
  });

  it.each([['con los cristales', false], ['con todos rotos', true]] as const)('nadie sale ni se pone a salvo saltando, %s', (_name, broken) => {
    panes(broken);
    const m = new Match(prepared, { mode: 'practice', seed: 1 });
    const p = m.add({ id: 'a', name: 'A', loadout });
    p.perk = 'turbo';
    const out = new Set<string>();
    let n = 0;
    const starts = nav.mainNodes.filter((_, i) => i % 12 === 0);
    for (const [k, i] of starts.entries())
      for (let a = 0; a < 5; a++) {
        const yaw = ((a + (k % 7) / 7) * Math.PI * 2) / 5;
        Object.assign(p, { ...nav.nodes[i]!, yaw, vx: -Math.sin(yaw) * 6, vy: 0, vz: -Math.cos(yaw) * 6, grounded: true, prevJump: false });
        for (let t = 0; t < 4; t += TICK) {
          m.predict(p, { ...idleInput(), yaw, forward: 1, sprint: true, jump: Math.floor(t * 8) % 2 === 0 });
          // (Every so often: looking for what's around takes far longer than moving.)
          const wrong = ++n % 12 ? null : astray(p);
          if (wrong) out.add(wrong);
        }
      }
    panes(false);
    expect([...out].slice(0, 12)).toEqual([]);
  }, 60_000);

  it('ni lanzándolos por los aires salen los no muertos', () => {
    const m = new Match(prepared, { mode: 'horde', seed: 4 });
    const me = m.add({ id: 'p', name: 'P', loadout });
    m.brain!.begin(9);
    const out = new Set<string>();
    let [most, k] = [0, 0];
    for (let t = 0; t < 40; t += TICK) {
      m.step();
      m.drain();
      me.health = me.base;
      if (++k % 90 === 0)
        for (const [i, f] of m.players.filter((q) => q.foe && q.grounded).entries()) Object.assign(f, { vx: Math.cos(i + t) * 14, vz: Math.sin(i + t) * 14, vy: 8, grounded: false });
      if (k % 6 === 0) for (const f of m.players) if (f.foe && f.alive) {
        most++;
        const wrong = astray(f);
        if (wrong?.startsWith('fuera')) out.add(`${f.foe.kind} ${wrong}`);
      }
    }
    expect(most).toBeGreaterThan(300);
    expect([...out].slice(0, 12)).toEqual([]);
  }, 60_000);
});
