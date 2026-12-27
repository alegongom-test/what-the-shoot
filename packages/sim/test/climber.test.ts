import { BUILTIN_MAPS } from '@wts/maps';
import { describe, expect, it } from 'vitest';
import { foeById, Match, prepareMap, TICK, type FoeKind, type Player, type Vec3 } from '../src';

const HIGH = ['warehouse', 'tower', 'station', 'freighter', 'house'];
const LOW = 'curved-garden';
const prepared = new Map([...HIGH, LOW].map((id) => [id, prepareMap(BUILTIN_MAPS.find((m) => m.id === id)!.build())]));
const navOf = (id: string) => prepared.get(id)!.nav;

/** Somebody who doesn't move at one place, and one of the undead at another. */
function scene(id: string, at: Vec3, from: Vec3, kind: FoeKind = 'climber') {
  for (const b of prepared.get(id)!.world.boxes) if (b.pane) b.gone = false;
  const m = new Match(prepared.get(id)!, { mode: 'horde', seed: 5 });
  const me = m.add({ id: 'me', name: 'Yo', loadout: { primary: 'smg', secondary: 'pistol' } });
  Object.assign(me, { x: at.x, y: at.y, z: at.z, grounded: true });
  m.horde!.left = 99;
  const foe = m.brain!.bring(kind, from);
  return { m, me, foe };
}
/** Steps until something happens; the seconds it took, or null. */
function until(m: Match, me: Player, time: number, what: () => boolean): number | null {
  for (let t = 0; t < time; t += TICK) {
    me.health = me.base;
    m.step();
    if (what()) return t;
  }
  return null;
}
/** One wall of every kind there is in a map, spread out. */
const some = (id: string, n = 6) => {
  const all = navOf(id).ledges;
  return all.filter((_, i) => i % Math.ceil(all.length / n) === 0);
};

describe('escalador', () => {
  it('hay paredes que escalar en los mapas con pisos, y ninguna en los llanos', () => {
    for (const id of HIGH) expect(navOf(id).ledges.length, id).toBeGreaterThan(3);
    expect(navOf(LOW).ledges.length).toBe(0);
    const { world } = prepared.get('tower')!;
    expect(world.boxes.some((b) => b.pane && b.gone)).toBe(false);
  });
  it.each(HIGH)('en %s sube por cualquiera y acaba de pie en el piso de arriba', (id) => {
    const nav = navOf(id);
    for (const ledge of some(id)) {
      const [foot, to] = [nav.nodes[ledge.foot]!, nav.nodes[ledge.to]!];
      const { m, me, foe } = scene(id, to, foot);
      foe.foe!.climb = { ledge, path: [], left: 9 };
      Object.assign(me, { x: to.x, y: to.y, z: to.z });
      let glass = 0;
      const took = until(m, me, 9, () => {
        glass += m.events.filter((e) => e.type === 'glass').length;
        return foe.foe!.act !== 'climb' && foe.grounded && Math.abs(foe.y - to.y) < 0.3;
      });
      expect(took, `${id} ${ledge.foot}→${ledge.to}`).not.toBeNull();
      if (ledge.pane) expect(glass).toBeGreaterThan(0);
    }
  });
  it('elige la fachada cuando hay alguien arriba y ataja frente a uno normal', () => {
    let [climbs, tried] = [0, 0];
    for (const id of ['warehouse', 'tower', 'station', 'freighter']) {
      const nav = navOf(id);
      for (const ledge of some(id, 3)) {
        const [foot, to] = [nav.nodes[ledge.foot]!, nav.nodes[ledge.to]!];
        const { m, me, foe } = scene(id, to, foot);
        tried++;
        if (until(m, me, 12, () => foe.foe!.act === 'climb') !== null) climbs++;
      }
    }
    expect(climbs / tried).toBeGreaterThan(0.6);
  });
  it('no trepa si la persona está abajo, y los demás no trepan nunca', () => {
    const nav = navOf('tower');
    const ledge = nav.ledges[0]!;
    const foot = nav.nodes[ledge.foot]!;
    const low = nav.nodes.find((n) => n.y < 0.2 && Math.hypot(n.x - foot.x, n.z - foot.z) > 9 && nav.path(foot, n))!;
    const a = scene('tower', low, foot);
    expect(until(a.m, a.me, 6, () => a.foe.foe!.act === 'climb')).toBeNull();
    const b = scene('tower', nav.nodes[ledge.to]!, foot, 'walker');
    expect(until(b.m, b.me, 6, () => b.foe.foe!.act === 'climb')).toBeNull();
  });
  it('un buen golpe o el hielo lo tiran de la pared, y la caída duele', () => {
    const nav = navOf('tower');
    const ledge = nav.ledges.find((l) => l.y > 7.5)!;
    for (const how of ['blow', 'ice'] as const) {
      const { m, me, foe } = scene('tower', nav.nodes[ledge.to]!, nav.nodes[ledge.foot]!);
      foe.foe!.climb = { ledge, path: [], left: 9 };
      foe.health = foe.foe!.max = 500;
      expect(until(m, me, 8, () => foe.y > 6)).not.toBeNull();
      if (how === 'blow') m.damage(me, foe, 60, 'sniper', false, foe, { x: 0, y: 0, z: 1 });
      else foe.foe!.frozen = 1.5;
      const before = foe.health;
      expect(until(m, me, 3, () => foe.grounded && foe.y < 1), how).not.toBeNull();
      expect(foe.health, how).toBeLessThan(before);
    }
  });
  it('sale desde la ronda 7, pero solo donde hay algo que escalar', () => {
    expect(foeById('climber').from).toBe(7);
    const kinds = (id: string) => {
      const m = new Match(prepared.get(id)!, { mode: 'horde', seed: 2 });
      m.add({ id: 'me', name: 'Yo', loadout: { primary: 'smg', secondary: 'pistol' } });
      return Array.from({ length: 300 }, () => (m.brain as unknown as { pick(r: number): FoeKind }).pick(9));
    };
    expect(kinds('tower')).toContain('climber');
    expect(kinds(LOW)).not.toContain('climber');
  });
});
