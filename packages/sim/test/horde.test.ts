import { BUILTIN_MAPS } from '@wts/maps';
import { describe, expect, it } from 'vitest';
import {
  BOSSES, chestAt, DOWN, eyeAt, FlowField, idleInput, Match, noSale, POINTS, prepareMap, priceOf, roundPlan, TICK, weaponById, type FoeKind, type GameEvent, type Player, type PreparedMap, type Vec3,
} from '../src';

const maps = new Map<string, PreparedMap>();
const prepared = (id: string) => {
  if (!maps.has(id)) maps.set(id, prepareMap(BUILTIN_MAPS.find((m) => m.id === id)!.build()));
  return maps.get(id)!;
};
const loadout = { primary: 'rifle', secondary: 'pistol' };

function game(people = 1, map = 'warehouse', seed = 3) {
  // Barricades stay in the world: each match gets its own.
  const m = new Match(prepared(map), { mode: 'horde', seed });
  const list = Array.from({ length: people }, (_, i) => m.add({ id: `p${i}`, name: `P${i}`, loadout }));
  const events: GameEvent[] = [];
  const run = (seconds: number, each?: () => void) => {
    for (let t = 0; t < seconds && !m.over; t += TICK) {
      each?.();
      m.step();
      events.push(...m.drain());
    }
  };
  // The first map of paths.
  run(0.7);
  return { m, list, me: list[0]!, events, run, brain: m.brain! };
}
/** An open place of the map, and another at some distance in a straight line. */
function apart(m: Match, d: number): [Vec3, Vec3] {
  const { nav } = m.prepared;
  for (let k = 0; k < nav.mainNodes.length; k += 7) {
    const a = nav.nodes[nav.mainNodes[k]!]!;
    for (const [x, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const n = nav.nearest({ x: a.x + x * d, y: a.y, z: a.z + z * d }, 0.3);
      if (n < 0) continue;
      const b = nav.nodes[n]!;
      const past = { x: a.x + x * (d + 1.5), y: a.y, z: a.z + z * (d + 1.5) };
      const before = { x: a.x - x * 1.5, y: a.y, z: a.z - z * 1.5 };
      if (Math.abs(b.y - a.y) < 0.1 && nav.straight(a, b) && nav.straight(b, past) && nav.straight(a, before)) return [{ ...a }, { ...b }];
    }
  }
  throw new Error('No hay sitio');
}
const put = (p: Player, at: Vec3) => Object.assign(p, { x: at.x, y: at.y, z: at.z, vx: 0, vz: 0, protectedFor: 0 });
const aim = (p: Player, at: Vec3) => {
  const e = eyeAt(p);
  p.input = { ...idleInput(), yaw: Math.atan2(-(at.x - e.x), -(at.z - e.z)), pitch: Math.atan2(at.y - e.y, Math.hypot(at.x - e.x, at.z - e.z)) };
  p.yaw = p.input.yaw;
};
const bring = (g: ReturnType<typeof game>, kind: FoeKind, at: Vec3) => g.brain.bring(kind, at);

describe('los caminos comunes', () => {
  it('bajan siempre hacia la persona más cercana', () => {
    const { nav } = prepared('warehouse');
    const field = new FlowField(nav);
    const goal = nav.nodes[nav.mainNodes[50]!]!;
    while (!field.runs) field.advance(() => [goal]);
    let p: Vec3 = nav.nodes[nav.mainNodes[nav.mainNodes.length - 1]!]!;
    let left = Infinity;
    for (let i = 0; i < 400 && Math.hypot(p.x - goal.x, p.z - goal.z) > 0.4; i++) {
      const a = field.ahead(p)!;
      expect(a.left).toBeLessThan(left);
      left = a.left;
      p = a.to;
    }
    expect(Math.hypot(p.x - goal.x, p.z - goal.z)).toBeLessThan(0.5);
  });
});

describe('las rondas', () => {
  it('crecen con el número y con la gente, y cada cinco viene un jefe distinto', () => {
    expect(roundPlan(4, 1).count).toBeGreaterThan(roundPlan(1, 1).count);
    expect(roundPlan(4, 10).count).toBeGreaterThan(roundPlan(4, 1).count * 3);
    expect(roundPlan(60, 10).alive).toBe(30);
    expect([...BOSSES, BOSSES[0]].map((_, i) => roundPlan(5 * (i + 1), 1).boss)).toEqual([...BOSSES, BOSSES[0]]);
    expect(roundPlan(5 * (BOSSES.length + 1), 1).again).toBe(1);
    expect(roundPlan(7, 1).boss).toBeNull();
  });

  it('una ronda empieza, vienen todos, se acaba y hay descanso con puntos', () => {
    const g = game();
    expect(g.m.horde!.phase).toBe('break');
    const seen = new Set<string>();
    g.run(90, () => {
      g.me.health = 100;
      for (const p of g.m.players) if (p.foe && p.alive && !seen.has(p.id)) {
        seen.add(p.id);
        // Out of sight and not on top of anybody.
        expect(Math.hypot(p.x - g.me.x, p.z - g.me.z)).toBeGreaterThan(2);
        g.m.damage(g.me, p, 999, 'rifle', false, chestAt(p), { x: 0, y: 0, z: 1 });
      }
      if (g.m.horde!.round === 1 && g.m.horde!.phase === 'break') g.m.horde!.left = 99;
    });
    expect(seen.size).toBe(roundPlan(1, 1).count);
    expect(g.events.filter((e) => e.type === 'cleared')).toHaveLength(1);
    expect(g.me.kills).toBe(seen.size);
    expect(g.me.points).toBe(POINTS.start + seen.size * (40 + 50) + POINTS.round + POINTS.perRound);
    // Bodies don't stay.
    expect(g.m.players).toHaveLength(1);
  });

  it('nadie se queda atrás: a los atascados se los trae por otro sitio', () => {
    const g = game();
    const [a, b] = apart(g.m, 3);
    put(g.me, a);
    const p = bring(g, 'walker', b);
    g.m.horde!.phase = 'fight';
    // Somewhere without a way.
    g.run(25, () => {
      if (!p.alive) return;
      g.me.health = 100;
      if (p.foe!.idle < 15 && p.y < 5) put(p, { x: g.m.world.bounds.minX + 0.3, y: 30, z: g.m.world.bounds.minZ + 0.3 });
    });
    expect(p.y).toBeLessThan(10);
  });
});

describe('la gente', () => {
  it('cae, y otra persona la levanta quedándose a su lado', () => {
    const g = game(2);
    const [a, b] = apart(g.m, 6);
    const mate = g.list[1]!;
    put(g.me, a);
    put(mate, b);
    g.m.damage(null, g.me, 500, 'fall', false, a, { x: 0, y: 0, z: 0 });
    expect(g.me).toMatchObject({ alive: true });
    expect(g.me.down).toBe(DOWN.time);
    g.run(2);
    expect(g.me.helped).toBe(0);
    put(mate, { ...a, x: a.x + 0.8 });
    g.run(DOWN.help + 0.2);
    expect(g.me.down).toBe(0);
    expect(g.me.health).toBeGreaterThanOrEqual(100 * DOWN.health);
    expect(mate.points).toBe(POINTS.start + POINTS.revive);
    expect(g.events.filter((e) => e.type === 'up')).toEqual([{ type: 'up', player: 'p0', by: 'p1' }]);
  });

  it('sin ayuda se queda fuera hasta la ronda siguiente, y conserva lo comprado', () => {
    const g = game(2);
    const [a, b] = apart(g.m, 6);
    put(g.me, a);
    put(g.list[1]!, b);
    g.me.points = 5000;
    expect(g.m.buy(g.me, 'w:rifle')).toBe(true);
    g.brain.begin(1);
    g.m.damage(null, g.me, 500, 'fall', false, a, { x: 0, y: 0, z: 0 });
    g.run(DOWN.time + 0.5, () => {
      g.list[1]!.health = 100;
      put(g.list[1]!, b);
    });
    expect(g.me.alive).toBe(false);
    expect(g.me.deaths).toBe(1);
    g.me.input.respawn = true;
    g.run(3, () => (g.list[1]!.health = 100));
    expect(g.me.alive).toBe(false);
    (g.brain as unknown as { queue: string[] }).queue.length = 0;
    for (const p of g.m.players) if (p.foe) g.m.damage(g.list[1]!, p, 9999, 'burst', true, a, { x: 0, y: 0, z: 0 });
    g.run(0.1);
    expect(g.me.alive).toBe(true);
    expect(g.me.weapons.map((w) => w.id)).toEqual(['pistol', 'rifle']);
  });

  it('si caen todos, se acaba; con segundo aliento, no', () => {
    const g = game(1);
    g.me.points = 3000;
    expect(g.m.buy(g.me, 'spare')).toBe(true);
    const at = { x: 0, y: 0, z: 0 };
    g.run(1);
    g.m.damage(null, g.me, 500, 'fall', false, at, at);
    g.run(DOWN.alone + 0.3);
    expect(g.me).toMatchObject({ down: 0, alive: true, spare: false });
    g.run(2);
    g.m.damage(null, g.me, 500, 'fall', false, at, at);
    g.run(0.1);
    expect(g.m.over).toBe(true);
    expect(g.events.some((e) => e.type === 'end')).toBe(true);
  });

  it('no se hace daño entre sí, y en el suelo nadie le pega', () => {
    const g = game(2);
    const [a, b] = apart(g.m, 4);
    put(g.me, a);
    put(g.list[1]!, b);
    aim(g.me, chestAt(g.list[1]!));
    g.run(1, () => {
      aim(g.me, chestAt(g.list[1]!));
      g.me.input.fire = !g.me.prevFire;
    });
    expect(g.me.shots).toBeGreaterThan(1);
    expect(g.list[1]!.health).toBe(100);
    g.m.damage(null, g.me, 500, 'fall', false, a, { x: 0, y: 0, z: 0 });
    g.m.damage(bring(g, 'walker', b), g.me, 50, 'claw', false, a, { x: 0, y: 0, z: 0 });
    expect(g.me.down).toBeGreaterThan(0);
    expect(g.me.health).toBe(1);
  });
});

describe('la tienda', () => {
  it('la caja guarda la mitad de lo que dejan las personas, para cualquiera', () => {
    const { m, me } = game();
    const mate = m.add({ id: 'otra', name: 'Otra', loadout: { primary: 'rifle', secondary: 'pistol' } });
    const bot = m.add({ id: 'bot', name: 'Bot', bot: 'normal', loadout: { primary: 'rifle', secondary: 'pistol' } });
    for (const p of [me, mate, bot]) Object.assign(p, { alive: true, points: 1000 });
    m.drain();
    for (const x of ['c:+1001', 'c:+5', 'c:+0', 'c:-1', 'c:+1.5', 'c:+1e3', 'c:+-20', 'c:']) expect([x, m.buy(me, x)]).toEqual([x, false]);
    expect(m.buy(me, 'c:+501')).toBe(true);
    expect([me.points, m.horde!.box]).toEqual([499, 250]);
    expect(m.drain().find((e) => e.type === 'box')).toMatchObject({ player: me.id, points: 501, left: 250 });
    expect(m.buy(bot, 'c:+100')).toBe(false);
    expect(m.buy(bot, 'c:-100')).toBe(false);
    expect(m.buy(mate, 'c:-251')).toBe(false);
    expect(m.buy(mate, 'c:-200')).toBe(true);
    expect([mate.points, m.horde!.box]).toEqual([1200, 50]);
  });
  it('vende armas, accesorios y lo demás, si hay puntos y tiene sentido', () => {
    const g = game();
    const { m, me } = g;
    expect(me.weapons.map((w) => w.id)).toEqual(['pistol']);
    expect(m.buy(me, 'w:rifle')).toBe(false);
    me.points = 10000;
    expect(m.buy(me, 'w:rifle')).toBe(true);
    expect(me.points).toBe(10000 - priceOf('w:rifle')!);
    expect(m.buy(me, 'w:rifle')).toBe(false);
    expect(m.buy(me, 'm:reddot')).toBe(true);
    expect(m.buy(me, 'm:holo')).toBe(true);
    expect(me.weapons[1]!.mods).toEqual(['holo']);
    for (const x of ['m:extended', 'm:grip']) expect(m.buy(me, x)).toBe(true);
    expect(me.weapons[1]!.mag).toBe(Math.ceil(weaponById('rifle').mag * 1.5));
    expect(noSale(m, me, 'm:long')).toBe('No caben más');
    me.weapons[1]!.reserve = 0;
    expect(m.buy(me, 'ammo')).toBe(true);
    expect(me.weapons[1]!.reserve).toBe(m.weapon(me).def.reserve);
    expect(m.buy(me, 'ammo')).toBe(false);
    expect(m.buy(me, 'armor')).toBe(true);
    expect(me.armor).toBe(100);
    // A third weapon takes the place of the one in hand.
    expect(m.buy(me, 'w:sniper')).toBe(true);
    expect(me.weapons.map((w) => w.id)).toEqual(['pistol', 'sniper']);
    for (const x of ['w:nada', 'm:nada', '', 'w:', 'todo']) expect(m.buy(me, x)).toBe(false);
  });

  it('lo bloqueado en el servidor no se vende', () => {
    const m = new Match(prepared('warehouse'), { mode: 'horde', locked: ['rifle', 'reddot'] });
    const me = m.add({ id: 'a', name: 'A', loadout });
    me.points = 9999;
    expect([m.buy(me, 'w:rifle'), m.buy(me, 'm:reddot'), m.buy(me, 'w:smg')]).toEqual([false, false, true]);
  });

  it('una barricada frena a los no muertos hasta que la rompen; se dispara a través', () => {
    const g = game();
    const { m, me } = g;
    const [a, b] = apart(m, 4);
    put(me, a);
    aim(me, { ...b, y: b.y + 1.65 });
    me.points = 9999;
    expect(m.buy(me, 'wall')).toBe(true);
    const w = m.walls[0]!;
    // Bodies don't go through.
    const past = m.world.resolve(w.x, w.z, w.y + 0.42, w.y + 1.7);
    expect(Math.hypot(past.x - w.x, past.z - w.z)).toBeGreaterThan(0.25);
    const foe = bring(g, 'walker', b);
    aim(me, chestAt(foe));
    me.input.fire = true;
    g.run(0.1);
    expect(foe.health).toBeLessThan(foe.foe!.max);
    me.input.fire = false;
    // Held against it, it ends up breaking it.
    w.health = 30;
    foe.health = 1e4;
    g.run(8, () => {
      me.health = 100;
      // There's no other way than through it.
      Object.assign(foe.foe!, { think: 1, to: { ...a }, target: me.id });
      if (m.walls.length) put(foe, { x: w.x + (b.x - a.x) * 0.12, y: b.y, z: w.z + (b.z - a.z) * 0.12 });
    });
    expect(m.walls).toHaveLength(0);
    expect(m.world.boxes.some((x) => x === w.box)).toBe(false);
  });
});

describe('cada no muerto, a lo suyo', () => {
  const duel = (kind: FoeKind, d: number, people = 1) => {
    const g = game(people);
    const [a, b] = apart(g.m, d);
    put(g.me, a);
    g.list.slice(1).forEach((p) => put(p, a));
    const foe = bring(g, kind, b);
    aim(g.me, chestAt(foe));
    return { ...g, a, b, foe };
  };

  it('el blindado solo es débil por la cabeza y por detrás', () => {
    const { m, me, foe, a, b } = duel('armored', 4);
    const l = Math.hypot(b.x - a.x, b.z - a.z);
    const dir = { x: (b.x - a.x) / l, y: 0, z: (b.z - a.z) / l };
    const hit = (head: boolean, yaw: number) => {
      foe.health = 1000;
      foe.yaw = yaw;
      m.damage(me, foe, 100, 'rifle', head, chestAt(foe), dir);
      return Math.round(1000 - foe.health);
    };
    const facing = Math.atan2(dir.x, dir.z);
    expect(hit(false, facing)).toBe(15);
    expect(hit(false, facing + Math.PI)).toBe(100);
    expect(hit(true, facing)).toBe(100);
  });

  it('el reventón explota al morir, también para los suyos', () => {
    const g = duel('bloater', 2);
    const other = bring(g, 'walker', { ...g.b, x: g.b.x + 0.6 });
    g.m.damage(g.me, g.foe, 9999, 'rifle', true, chestAt(g.foe), { x: 0, y: 0, z: 0 });
    g.run(0.8);
    expect(g.events.some((e) => e.type === 'explosion' && e.weapon === 'burst')).toBe(true);
    expect(other.health).toBeLessThan(other.foe!.max * 0.6);
    expect(g.me.health).toBeLessThan(100);
  });

  it('el escupidor envenena desde lejos', () => {
    const g = duel('spitter', 6);
    let poison = 0;
    g.run(6, () => {
      put(g.me, g.a);
      poison = Math.max(poison, g.me.poison);
    });
    expect(poison).toBeGreaterThan(1);
  });

  it('el Carnicero embiste, y si da contra algo se queda aturdido', () => {
    const g = duel('butcher', 6);
    g.foe.foe!.special = 0;
    const acts = new Set<string>();
    g.run(30, () => {
      acts.add(g.foe.foe!.act);
      g.me.health = 100;
      // Stepping aside in time.
      if (g.foe.foe!.act === 'charge') put(g.me, { ...g.b, y: g.b.y + 40 });
      else put(g.me, g.a);
    });
    expect([...acts]).toEqual(expect.arrayContaining(['windup', 'charge', 'stunned']));
  });

  it('la Matriarca pone huevos: la curan, y de ellos salen más', () => {
    const g = duel('matron', 6);
    Object.assign(g.foe.foe!, { special: 0 });
    g.m.horde!.phase = 'fight';
    g.run(2);
    const eggs = g.m.players.filter((p) => p.foe?.kind === 'egg');
    expect(eggs.length).toBeGreaterThan(0);
    g.foe.health = 100;
    g.run(1, () => (g.me.health = 100));
    expect(g.foe.health).toBeGreaterThan(108);
    g.run(13, () => {
      g.me.health = 100;
      g.foe.foe!.special = 9;
    });
    expect(g.m.players.some((p) => p.foe && ['walker', 'runner'].includes(p.foe.kind))).toBe(true);
  });

  it('el Coloso lanza rocas, y su golpe en el suelo no alcanza a quien salta', () => {
    const g = duel('colossus', 7);
    g.foe.foe!.special = 0;
    g.run(3, () => put(g.me, g.a));
    expect(g.me.health).toBeLessThan(100);
    for (const jumps of [false, true]) {
      const h = duel('colossus', 4);
      h.foe.foe!.special = 0;
      h.run(1.15, () => {
        const f = h.foe.foe!;
        h.me.input.jump = jumps && f.act === 'slam' && f.t > 0.6;
      });
      if (jumps) expect(h.me.health).toBe(100);
      else expect(h.me.health).toBeLessThan(90);
    }
  });
});
