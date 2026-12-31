import { BUILTIN_MAPS } from '@wts/maps';
import { describe, expect, it } from 'vitest';
import {
  BOOSTS, BUILDS, chestAt, cleanMods, CRAZY, CRATE_PRICE, eyeAt, foeById, idleInput, Match, modsFor, noSale, permitted, POWER, POWERS, prepareMap, priceOf, refundOf, roundPlan, TICK, useOf, weaponById, weaponWith, WEAPONS,
  type FoeKind, type GameEvent, type Player, type PreparedMap, type Vec3,
} from '../src';

const maps = new Map<string, PreparedMap>();
const prepared = (id: string) => {
  if (!maps.has(id)) maps.set(id, prepareMap(BUILTIN_MAPS.find((m) => m.id === id)!.build()));
  return maps.get(id)!;
};
const loadout = { primary: 'rifle', secondary: 'pistol' };
const zero = { x: 0, y: 0, z: 0 };

/** Two open places at a distance, with room behind both. */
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
const aim = (p: Player, at: Vec3, fire = false) => {
  const e = eyeAt(p);
  p.input = { ...idleInput(), fire, yaw: Math.atan2(-(at.x - e.x), -(at.z - e.z)), pitch: Math.atan2(at.y - e.y, Math.hypot(at.x - e.x, at.z - e.z)) };
  p.yaw = p.input.yaw;
};

/** Somebody at a place and one of the undead at a distance, in front. */
function scene(d: number, kind: FoeKind = 'walker', weapon?: string, mods: string[] = []) {
  const m = new Match(prepared('warehouse'), { mode: 'horde', seed: 5 });
  const me = m.add({ id: 'p0', name: 'P0', loadout });
  const events: GameEvent[] = [];
  const run = (seconds: number, each?: () => void) => {
    for (let t = 0; t < seconds; t += TICK) {
      m.horde!.left = Math.max(m.horde!.left, 50);
      each?.();
      m.step();
      events.push(...m.drain());
    }
  };
  run(0.7);
  const [a, b] = apart(m, d);
  put(me, a);
  if (weapon) m.give(me, [weapon], { [weapon]: mods });
  const bring = (k: FoeKind, at: Vec3) => m.brain!.bring(k, at);
  const foe = bring(kind, b);
  aim(me, chestAt(foe));
  run(0.5, () => {
    put(me, a);
    put(foe, b);
  });
  return { m, me, foe, a, b, events, run, bring, brain: m.brain!, hold: () => put(me, a) };
}
/** Shoots the first of its bullets at whoever it is. */
const shoot = (g: ReturnType<typeof scene>, seconds: number) =>
  g.run(seconds, () => {
    g.hold();
    aim(g.me, chestAt(g.foe), !g.me.prevFire || !!g.m.weapon(g.me).def.auto);
  });

describe('las armas locas', () => {
  it('no se eligen ni se mezclan con las normales', () => {
    for (const w of CRAZY) {
      expect(WEAPONS.some((x) => x.id === w.id)).toBe(false);
      expect(weaponById(permitted(w.id, undefined)).crazy).toBeUndefined();
      expect(modsFor(w.id).length).toBeGreaterThan(4);
      expect(modsFor(w.id).every((x) => x.crazy)).toBe(true);
      expect(priceOf(`w:${w.id}`)).toBe(w.crazy!.price ?? 5000);
    }
    for (const w of WEAPONS) expect(modsFor(w.id).some((x) => x.crazy)).toBe(false);
    expect(cleanMods('rifle', ['turbo', 'vampire'])).toEqual([]);
    expect(new Set(CRAZY.map((w) => w.crazy!.kind)).size).toBe(CRAZY.length);
  });

  it.each(CRAZY.map((w) => w.id))('%s acaba con uno normal, y a quien dispara no le pasa nada', (id) => {
    // (The one that opens portals hardly hurts: it takes its time, and up close they'd get to whoever shoots.)
    const g = scene(id === 'portales' ? 11 : 5, 'walker', id);
    let shots = 0;
    for (; shots < 14 && g.foe.alive; shots++) shoot(g, 1);
    expect(g.foe.alive).toBe(false);
    expect(g.me.health).toBe(100);
    expect(g.me.kills).toBe(1);
  });

  it('el Dragón deja ardiendo', () => {
    const g = scene(5, 'armored', 'dragon');
    shoot(g, 0.3);
    expect(g.foe.burn).toBeGreaterThan(3);
    const h = g.foe.health;
    g.run(1.5, g.hold);
    expect(g.foe.health).toBeLessThan(h - 8);
  });

  it('la Ventisca congela: no se mueve, y todo le hace más daño', () => {
    const g = scene(5, 'walker', 'ventisca');
    g.foe.health = g.foe.foe!.max = 1000;
    shoot(g, 1.2);
    expect(g.foe.foe!.frozen).toBeGreaterThan(0);
    const at = { x: g.foe.x, z: g.foe.z };
    g.run(0.5, g.hold);
    expect(Math.hypot(g.foe.x - at.x, g.foe.z - at.z)).toBeLessThan(0.05);
    const h = g.foe.health;
    g.m.damage(g.me, g.foe, 50, 'rifle', false, chestAt(g.foe), { x: 1, y: 0, z: 0 });
    expect(h - g.foe.health).toBeCloseTo(110, 0);
  });

  it('el Calambrazo salta de uno a otro', () => {
    const g = scene(6, 'walker', 'calambrazo');
    const more = [1, 2, 3].map((k) => g.bring('walker', { ...g.b, x: g.b.x + k * 0.1, z: g.b.z + k * 0.7 }));
    shoot(g, 0.1);
    expect([g.foe, ...more].filter((q) => q.health < q.foe!.max).length).toBeGreaterThanOrEqual(3);
  });

  it('la Ingrávida los sube y los deja caer: la caída es lo que duele', () => {
    const g = scene(5, 'walker', 'ingravida');
    g.foe.health = g.foe.foe!.max = 400;
    let top = 0;
    shoot(g, 0.1);
    const h = g.foe.health;
    g.run(3.5, () => {
      g.hold();
      g.me.input.fire = false;
      top = Math.max(top, g.foe.y - g.b.y);
    });
    expect(top).toBeGreaterThan(1.5);
    expect(g.foe.health).toBeLessThan(h - 150);
    expect(g.foe.grounded).toBe(true);
  });

  it('el Vendaval se los lleva volando', () => {
    const g = scene(3, 'walker', 'vendaval');
    g.foe.health = 1000;
    const from = Math.hypot(g.foe.x - g.a.x, g.foe.z - g.a.z);
    shoot(g, 0.1);
    g.run(0.5, () => {
      g.hold();
      g.me.input.fire = false;
    });
    expect(Math.hypot(g.foe.x - g.a.x, g.foe.z - g.a.z)).toBeGreaterThan(from + 2);
  });

  it('el Sumidero los junta en el mismo sitio', () => {
    const g = scene(7, 'walker', 'sumidero');
    const other = g.bring('walker', { ...g.b, z: g.b.z + 2.5 });
    for (const q of [g.foe, other]) q.health = q.foe!.max = 5000;
    shoot(g, 0.1);
    g.run(2.2, () => {
      g.hold();
      g.me.input.fire = false;
    });
    expect(g.m.gadgets.some((x) => x.kind === 'hole')).toBe(true);
    expect(Math.hypot(g.foe.x - other.x, g.foe.z - other.z)).toBeLessThan(1.6);
    g.run(2, g.hold);
    expect(g.m.gadgets).toHaveLength(0);
    expect(g.events.some((e) => e.type === 'explosion' && e.weapon === 'sumidero')).toBe(true);
  });

  it('la Discoteca los pone a bailar: nadie pega', () => {
    const g = scene(4, 'runner', 'discoteca');
    g.foe.health = g.foe.foe!.max = 5000;
    shoot(g, 0.1);
    g.run(4, () => {
      g.hold();
      g.me.input.fire = false;
    });
    expect(g.foe.foe!.dance).toBeGreaterThan(0);
    expect(g.me.health).toBe(100);
  });

  it('a los jefes no se les congela mucho ni se les levanta', () => {
    const g = scene(6, 'butcher', 'ingravida');
    shoot(g, 0.2);
    g.run(0.5, g.hold);
    expect(g.foe.y - g.b.y).toBeLessThan(0.3);
    expect(g.foe.health).toBeLessThan(g.foe.foe!.max);
  });

  it('los modificadores hacen lo que dicen', () => {
    const v = scene(5, 'walker', 'dragon', ['venom', 'vampire']);
    v.foe.health = v.foe.foe!.max = 5000;
    v.me.health = 40;
    v.me.sinceHurt = 0;
    shoot(v, 1);
    expect(v.foe.poison).toBeGreaterThan(3);
    expect(v.me.health).toBeGreaterThan(45);
    expect(weaponWith('sumidero', ['xl']).projectile!.radius).toBeGreaterThan(weaponById('sumidero').projectile!.radius * 1.3);
    const b = scene(5, 'walker', 'dragon', ['bottomless']);
    b.me.weapons[0]!.reserve = 0;
    b.me.weapons[0]!.mag = 5;
    b.run(5, () => put(b.foe, { ...b.b, y: 40 }));
    expect(b.me.weapons[0]!.reserve).toBeGreaterThan(4);
  });
});

describe('caer duele también a los no muertos', () => {
  it('desde un piso, sí; un escalón, no', () => {
    for (const [height, hurts] of [[3.2, true], [0.8, false]] as const) {
      const g = scene(5);
      put(g.foe, { ...g.b, y: g.b.y + height });
      Object.assign(g.foe, { grounded: false, vy: 0 });
      g.run(1.2, g.hold);
      if (hurts) expect(g.foe.health).toBeLessThan(g.foe.foe!.max);
      else expect(g.foe.health).toBe(g.foe.foe!.max);
    }
  });
});

describe('el saltarín', () => {
  it('es el único que salta', () => {
    expect(foeById('leaper').jumps).toBe(true);
    for (const k of ['walker', 'runner', 'spitter', 'armored', 'bloater', 'butcher', 'matron', 'colossus'] as const) {
      expect(foeById(k).jumps).toBeFalsy();
      const g = scene(5, k);
      let up = 0;
      g.run(4, () => {
        g.hold();
        g.me.health = 100;
        up = Math.max(up, g.foe.vy);
      });
      expect(up, k).toBeLessThanOrEqual(0.5);
    }
  });
  it('se abalanza de lejos y pasa por encima de una barricada', () => {
    const g = scene(6, 'leaper');
    let top = 0;
    aim(g.me, chestAt(g.foe));
    g.me.points = 9999;
    expect(g.m.buy(g.me, 'wall')).toBe(true);
    const health = g.m.walls[0]!.health;
    let hurt = false;
    g.run(6, () => {
      g.hold();
      top = Math.max(top, g.foe.y - g.b.y);
      hurt ||= g.me.health < 100;
      g.me.health = 100;
    });
    expect(top).toBeGreaterThan(0.9);
    expect(hurt).toBe(true);
    // It may still hit it once, while it gets its breath back.
    expect(g.m.walls[0]!.health).toBeGreaterThan(health - 40);
  });
});

describe('comprar un arma con las manos llenas', () => {
  it('se elige cuál se pierde', () => {
    const { m, me } = scene(5);
    me.points = 99999;
    m.buy(me, 'w:rifle');
    expect(me.current).toBe(1);
    expect(m.buy(me, 'w:sniper@0')).toBe(true);
    expect(me.weapons.map((w) => w.id)).toEqual(['sniper', 'rifle']);
    expect(me.current).toBe(0);
    for (const bad of ['w:smg@2', 'w:smg@-1', 'w:smg@x', 'w:smg@1.5', 'w:rifle@0']) expect(m.buy(me, bad), bad).toBe(false);
  });
  it('con el tercer hueco caben tres, y la munición sube a 750 para todas', () => {
    const { m, me } = scene(5);
    me.points = 99999;
    m.buy(me, 'w:rifle');
    expect(priceOf('ammo', me)).toBe(500);
    expect(m.buy(me, 'pocket')).toBe(true);
    expect(m.buy(me, 'w:dragon')).toBe(true);
    expect(me.weapons).toHaveLength(3);
    expect(priceOf('ammo', me)).toBe(750);
    for (const w of me.weapons) w.reserve = 0;
    const had = me.points;
    expect(m.buy(me, 'ammo')).toBe(true);
    expect(had - me.points).toBe(750);
    for (const w of me.weapons) expect(w.reserve).toBe(weaponById(w.id).reserve);
  });
});

describe('los potenciadores', () => {
  it('cuestan más que el segundo aliento y no se compran dos veces', () => {
    const { m, me } = scene(5);
    me.points = 99999;
    for (const p of POWERS) {
      expect(p.price).toBeGreaterThan(priceOf('spare')!);
      expect(m.buy(me, p.id)).toBe(true);
      expect(noSale(m, me, p.id)).toBe('Ya lo tienes');
    }
  });
  it('vida, protección, velocidad y recarga', () => {
    const { m, me, run, a, foe } = scene(6);
    put(foe, { ...a, y: 40 });
    const speed = () => {
      put(me, a);
      me.input = { ...idleInput(), yaw: me.yaw, forward: 1 };
      run(0.5);
      return Math.hypot(me.vx, me.vz);
    };
    const slow = speed();
    me.points = 99999;
    for (const x of ['tough', 'hide', 'legs', 'deft']) m.buy(me, x);
    expect(speed() / slow).toBeCloseTo(POWER.speed, 1);
    expect(me.health).toBe(160);
    me.protectedFor = 0;
    m.damage(null, me, 40, 'claw', false, a, zero);
    expect(me.health).toBe(130);
    expect(m.weapon(me).def.reload).toBeCloseTo(weaponById('pistol').reload * 0.6);
  });
  it('puño de hierro, piel de erizo, pisotón y última risa', () => {
    const k = scene(1.4);
    k.foe.health = k.foe.foe!.max = 1000;
    k.me.powers = ['fists'];
    k.run(0.3, () => {
      k.hold();
      aim(k.me, chestAt(k.foe));
      k.me.input.knife = true;
    });
    expect(k.foe.health).toBeLessThanOrEqual(800);

    const t = scene(1.2);
    t.me.powers = ['thorns'];
    t.foe.health = 40;
    t.run(3, () => {
      if (t.foe.alive) t.hold();
    });
    expect(t.foe.alive).toBe(false);

    const s = scene(1.2);
    s.me.powers = ['stomp'];
    s.me.input = { ...idleInput(), jump: true };
    s.run(1);
    expect(s.foe.health).toBeLessThan(s.foe.foe!.max);

    const l = scene(2);
    l.me.powers = ['laugh'];
    l.m.damage(null, l.me, 999, 'fall', false, l.a, zero);
    expect(l.foe.alive).toBe(false);
  });
});

describe('las torretas', () => {
  const built = (kind: string, d = 5) => {
    const g = scene(d);
    aim(g.me, chestAt(g.foe));
    g.me.points = 9999;
    expect(noSale(g.m, g.me, kind)).toBeNull();
    expect(g.m.buy(g.me, kind)).toBe(true);
    return { ...g, w: g.m.walls[0]! };
  };
  it.each(['gun', 'rocket', 'tesla'])('%s dispara sola, y se gasta', (kind) => {
    const g = built(kind);
    g.foe.health = g.foe.foe!.max = 3000;
    g.run(6, () => {
      g.hold();
      put(g.foe, g.b);
      g.me.health = 100;
    });
    expect(g.foe.health).toBeLessThan(2900);
    expect(g.w.health).toBeLessThan(BUILDS.find((b) => b.id === kind)!.health);
    expect(g.me.health).toBe(100);
  });
  it('la congeladora los deja a la mitad de velocidad', () => {
    const g = built('freezer');
    g.run(0.6, g.hold);
    expect(g.foe.foe!.cold).toBeGreaterThan(0);
    const cold = Math.hypot(g.foe.vx, g.foe.vz);
    g.m.walls[0]!.think = g.m.walls[0]!.wait = 99;
    g.foe.foe!.cold = 0;
    g.run(0.4, g.hold);
    expect(cold / Math.hypot(g.foe.vx, g.foe.vz)).toBeCloseTo(0.5, 1);
  });
  it('el muñeco los atrae y revienta', () => {
    const g = built('bait', 6);
    // (One blow is enough.)
    g.w.health = 15;
    g.run(12, () => {
      g.me.health = 100;
      put(g.me, { ...g.a, y: g.a.y });
    });
    expect(g.m.walls).toHaveLength(0);
    expect(g.events.some((e) => e.type === 'explosion' && e.weapon === 'bait')).toBe(true);
    expect(g.foe.alive).toBe(false);
  });
  it('se quitan con el botón de usar, y devuelven parte', () => {
    for (const kind of ['gun', 'wall']) {
      const g = built(kind);
      put(g.foe, { ...g.b, y: 40 });
      const had = g.me.points;
      const back = refundOf(g.w);
      expect(back).toBe(Math.round((priceOf(kind)! * 0.5) / 10) * 10);
      expect(useOf(g.m, g.me)).toMatchObject({ kind: 'built', refund: back });
      g.me.input.use = true;
      g.run(0.05);
      expect(g.m.walls).toHaveLength(0);
      expect(g.me.points).toBe(had + back);
    }
  });
});

describe('lo que aparece', () => {
  it('la caja vende el arma por 1500 a quien esté al lado', () => {
    const g = scene(6);
    g.brain.crate('gallinero', g.b);
    expect(priceOf('x:crate')).toBe(CRATE_PRICE);
    g.me.points = 1600;
    expect(g.m.buy(g.me, 'x:crate')).toBe(false);
    put(g.foe, { ...g.b, y: 40 });
    put(g.me, g.b);
    g.me.input = { ...idleInput(), use: true };
    g.run(0.1);
    expect(g.me.weapons.map((w) => w.id)).toEqual(['pistol', 'gallinero']);
    expect(g.me.points).toBe(100);
  });
  it('sale en unas rondas sí y en otras no', () => {
    let n = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const m = new Match(prepared('warehouse'), { mode: 'horde', seed });
      m.add({ id: 'a', name: 'A', loadout });
      (m.brain as unknown as { cleared(): void }).cleared.call(Object.assign(m.brain!, {}));
      m.horde!.round = 3;
      (m.brain as unknown as { cleared(): void }).cleared();
      if (m.horde!.crate) n++;
    }
    expect(n).toBeGreaterThan(6);
    expect(n).toBeLessThan(30);
  });
  it('lo que sueltan es para todos y dura un rato', () => {
    for (const b of BOOSTS) {
      const g = scene(5);
      g.foe.health = g.foe.foe!.max = 9000;
      g.brain.drop(b.id, g.a);
      g.run(0.1, g.hold);
      expect(g.m.horde!.boosts[b.id]).toBeGreaterThan(b.time - 1);
      expect(g.m.horde!.drops).toHaveLength(0);
      if (b.id === 'kill') {
        g.m.damage(g.me, g.foe, 1, 'pistol', false, g.b, zero);
        expect(g.foe.alive).toBe(false);
      }
      if (b.id === 'endless') {
        const { mag } = g.me.weapons[0]!;
        shoot(g, 1);
        expect(g.me.shots).toBeGreaterThan(1);
        expect(g.me.weapons[0]!.mag).toBe(mag);
      }
      if (b.id === 'party') {
        g.run(1, g.hold);
        expect(g.foe.foe!.dance).toBeGreaterThan(0);
      }
      if (b.id === 'gold') {
        const had = g.me.points;
        g.brain.earn(g.me, 100);
        expect(g.me.points - had).toBe(200);
      }
      g.run(b.time + 0.5, () => {
        g.hold();
        g.me.health = 100;
      });
      expect(g.m.horde!.boosts[b.id]).toBe(0);
    }
  });
});

describe('los bots', () => {
  it('se gastan los puntos en lo nuevo', () => {
    const m = new Match(prepared('warehouse'), { mode: 'horde', seed: 2 });
    const bots = Array.from({ length: 6 }, (_, i) => m.add({ id: `b${i}`, name: `B${i}`, bot: 'hard', loadout }));
    for (let t = 0; t < 1; t += TICK) m.step();
    for (let k = 0; k < 5; k++) {
      for (const b of bots) b.points = 9000;
      (m.brain as unknown as { cleared(): void }).cleared();
      m.horde!.left = 5;
      for (let t = 0; t < 4; t += TICK) m.step();
    }
    expect(bots.filter((b) => b.weapons.some((w) => weaponById(w.id).crazy)).length).toBeGreaterThan(3);
    expect(bots.some((b) => b.powers.length > 0)).toBe(true);
    expect(m.walls.some((w) => w.kind && w.kind !== 'wall')).toBe(true);
  });
  it('un escupidor con una pared delante no se queda quieto para siempre', () => {
    const m = new Match(prepared('house'), { mode: 'horde', seed: 5 });
    const me = m.add({ id: 'yo', name: 'Yo', loadout });
    m.brain!.begin(1);
    (m.brain as unknown as { queue: FoeKind[] }).queue.length = 0;
    const { nav } = m.prepared;
    const nodes = nav.mainNodes.map((n) => nav.nodes[n]!);
    let pair: [Vec3, Vec3] | null = null;
    for (let i = 0; i < nodes.length && !pair; i += 5)
      for (let k = 0; k < nodes.length && !pair; k += 3) {
        const [a, b] = [nodes[i]!, nodes[k]!];
        const d = Math.hypot(a.x - b.x, a.z - b.z);
        if (Math.abs(a.y - b.y) < 0.1 && d > 3 && d < 5 && [0.5, 1, 1.6].every((h) => !m.world.sees({ ...a, y: a.y + h }, { ...b, y: b.y + h }))) pair = [a, b];
      }
    put(me, pair![0]);
    const foe = m.brain!.bring('spitter', pair![1]);
    let spat = false;
    for (let t = 0; t < 8; t += TICK) {
      me.health = 100;
      m.step();
      spat ||= m.projectiles.some((r) => r.owner === foe.id);
    }
    // It has gone round until it could see whom it's after.
    expect(spat).toBe(true);
  });

  it('las rondas altas siguen creciendo, sin tocar las primeras', () => {
    expect(roundPlan(1, 1).health).toBe(1);
    expect(roundPlan(12, 1).health).toBeCloseTo(1.88);
    expect(roundPlan(30, 1).health).toBeGreaterThan(5);
    expect(roundPlan(30, 1).force).toBeLessThanOrEqual(3);
  });
});
