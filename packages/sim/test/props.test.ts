import { BUILTIN_MAPS } from '@wts/maps';
import { describe, expect, it } from 'vitest';
import {
  aimedThing, become, canHide, chestAt, eyeAt, formBox, HUNT, HUNT_POINTS, idleInput, isHunter, Match, prepareMap, rayThing, thingFits, thingHealth, TICK, tollOf, WEAPONS,
  weaponById, type GameEvent, type Input, type MatchOptions, type Player, type Thing, type Vec3,
} from '../src';

const loadout = { primary: 'rifle', secondary: 'pistol' };
const build = (id: string) => prepareMap(BUILTIN_MAPS.find((m) => m.id === id)!.build());

/** A match with `h` as the hunter and the rest as objects, driven by hand. */
function game(map = 'warehouse', others = ['a', 'b'], over: Partial<MatchOptions> = {}) {
  const m = new Match(build(map), { mode: 'props', hunter: 'h', ...over });
  const add = (id: string, primary = 'rifle') => m.add({ id, name: id, loadout: { ...loadout, primary } });
  const h = add('h');
  const props = others.map((id) => add(id));
  const events: GameEvent[] = [];
  const run = (seconds: number, inputs: Record<string, Partial<Input>> = {}) => {
    for (let t = 0; t < seconds - 1e-6; t += TICK) {
      for (const p of m.players) p.input = { ...idleInput(), yaw: p.yaw, pitch: p.pitch, ...inputs[p.id] };
      m.step();
      events.push(...m.drain());
    }
  };
  /** One press of a button. */
  const press = (id: string, input: Partial<Input>) => {
    run(TICK, { [id]: input });
    run(TICK);
  };
  const thing = (kind: string) => m.world.things.find((t) => t.kind === kind && t.hides)!;
  const put = (p: Player, at: Vec3) => Object.assign(p, { x: at.x, y: at.y, z: at.z, vx: 0, vy: 0, vz: 0, grounded: true });
  const node = (k: number) => m.prepared.nav.nodes[m.prepared.nav.mainNodes[k]!]!;
  /** Straight to the hunt, with everybody in the shape of that. */
  const hunt = (kind: string) => {
    run(TICK);
    for (const p of props) become(m, p, thing(kind), true);
    m.hunt!.left = 0.001;
    run(TICK * 2);
    for (const p of m.players) p.protectedFor = 0;
    for (const p of props) p.whistle = 999;
    events.length = 0;
  };
  /** Somewhere open, one in front of the other with nothing in between. */
  const face = (a: Player, b: Player, d: number) => {
    const { nav } = m.prepared;
    for (const i of nav.mainNodes)
      for (let k = 0; k < 8; k++) {
        const p = nav.nodes[i]!;
        const yaw = (k * Math.PI) / 4;
        const q = { x: p.x - Math.sin(yaw) * d, y: p.y, z: p.z - Math.cos(yaw) * d };
        const t = b.form?.thing;
        const clear = [0, 0.7, -0.7].every((s) => !m.world.raycast({ x: p.x + Math.cos(yaw) * s, y: p.y + 0.3, z: p.z - Math.sin(yaw) * s }, { x: -Math.sin(yaw), y: 0, z: -Math.cos(yaw) }, d + 1.2, 'shot'));
        if (!clear || !nav.straight(p, q) || (t && !thingFits(m.world, t, q.x, q.z, q.y, 0))) continue;
        put(a, p);
        put(b, q);
        if (b.form) b.form.yaw = 0;
        const c = t ? { x: q.x, y: q.y + t.h / 2, z: q.z } : chestAt(b);
        const e = eyeAt(a);
        a.input = { ...idleInput(), yaw: (a.yaw = yaw), pitch: (a.pitch = Math.atan2(c.y - e.y, d)) };
        return;
      }
    throw new Error('No hay sitio');
  };
  return { m, h, props, a: props[0]!, b: props[1]!, events, run, press, thing, put, node, hunt, face };
}
const of = <T extends GameEvent['type']>(list: GameEvent[], type: T) => list.filter((e): e is Extract<GameEvent, { type: T }> => e.type === type);

describe('fases y reparto', () => {
  it('uno caza y el resto se esconde; a los 30 segundos empieza la caza', () => {
    const { m, h, props, run, events } = game();
    run(1);
    expect(isHunter(h)).toBe(true);
    expect(props.every((p) => p.team === 'b')).toBe(true);
    expect(m.hunt).toMatchObject({ phase: 'choose', total: 2 });
    run(HUNT.choose);
    expect(m.hunt!.phase).toBe('hunt');
    expect(of(events, 'hunt')).toHaveLength(1);
    // Nobody chose: each one gets something.
    expect(props.every((p) => p.form?.thing.hides)).toBe(true);
  });

  it('mientras se elige, quien caza no se mueve, no dispara y no recibe daño', () => {
    const { m, h, a, run, events } = game();
    run(0.5);
    const at = { x: h.x, z: h.z };
    run(1, { h: { forward: 1, fire: true } });
    expect(Math.hypot(h.x - at.x, h.z - at.z)).toBeLessThan(0.01);
    expect(of(events, 'shot')).toHaveLength(0);
    m.damage(a, h, 50, 'rifle', false, h, { x: 1, y: 0, z: 0 });
    expect(h.health).toBe(100);
  });

  it('no repite cazador mientras quede alguien que no lo haya sido', () => {
    for (let seed = 1; seed < 9; seed++) {
      const { m, run } = game('warehouse', ['a', 'b', 'c'], { hunter: undefined, been: new Set(['h', 'a', 'c']), seed });
      run(TICK);
      expect(m.keeper!.hunter).toBe('b');
    }
  }, 20_000);

  it('ganan los objetos si queda uno al acabar el tiempo, y los cazadores si no queda ninguno', () => {
    const one = game();
    one.hunt('barrel');
    one.m.hunt!.left = 0.01;
    one.run(0.1);
    expect(one.m.hunt).toMatchObject({ phase: 'reveal', won: 'props' });
    expect(one.m.winners().sort()).toEqual(['a', 'b']);
    expect(one.a.score).toBe(HUNT_POINTS.survive);
    one.run(HUNT.reveal + 0.1);
    expect(one.m.over).toBe(true);

    const two = game();
    two.hunt('barrel');
    for (const p of two.props) two.m.damage(two.h, p, 500, 'rifle', false, p, { x: 1, y: 0, z: 0 });
    two.run(0.1);
    expect(two.m.hunt!.won).toBe('hunters');
    expect(two.h.score).toBe(2 * HUNT_POINTS.find);
  });

  it('el objeto encontrado vuelve como cazador a los 5 segundos y conserva sus puntos', () => {
    const { m, h, a, run, hunt } = game();
    hunt('barrel');
    a.score = 20;
    m.damage(h, a, 500, 'rifle', false, a, { x: 1, y: 0, z: 0 });
    run(HUNT.found - 0.2, { a: { respawn: true } });
    expect(a.alive).toBe(false);
    run(0.4);
    expect(a).toMatchObject({ alive: true, team: 'a', form: null, health: 100, score: 20 });
  });

  it('quien caza y se queda sin vida ya no vuelve: siguen los demás cazadores y, si caen todos, ganan los objetos', () => {
    const { m, h, a, b, run, hunt } = game();
    hunt('barrel');
    m.damage(h, a, 500, 'rifle', false, a, { x: 0, y: -1, z: 0 });
    m.damage(null, h, 500, 'toll', false, h, { x: 0, y: -1, z: 0 });
    // The one that has just been found is about to seek: it isn't over.
    run(HUNT.found + 0.2);
    expect(m.hunt!.phase).toBe('hunt');
    expect(a).toMatchObject({ alive: true, team: 'a' });
    run(30, { h: { respawn: true } });
    expect(h.alive).toBe(false);
    a.protectedFor = 0;
    m.damage(null, a, 500, 'toll', false, a, { x: 0, y: -1, z: 0 });
    run(0.1);
    expect(m.hunt).toMatchObject({ phase: 'reveal', won: 'props' });
    expect(m.winners()).toEqual([b.id]);
  });

  it('no hay botiquines: solo las armas del mapa', () => {
    const { m } = game();
    expect(m.prepared.map.pickups.some((p) => p.kind === 'health')).toBe(true);
    expect(m.pickups.every((p) => p.kind === 'weapon')).toBe(true);
  });

  it('si se va quien cazaba, otro ocupa su puesto; quien llega tarde, caza', () => {
    const { m, run, hunt } = game('warehouse', ['a', 'b', 'c']);
    hunt('barrel');
    m.remove('h');
    run(0.1);
    expect(m.players.filter(isHunter)).toHaveLength(1);
    expect(isHunter(m.add({ id: 'z', name: 'z', loadout }))).toBe(true);
  });
});

describe('cazar', () => {
  it('fallar cuesta una décima parte del daño, con un mínimo de 2', () => {
    const cost = (id: string) => tollOf(weaponById(id));
    expect(['smg', 'rifle', 'pistol', 'sniper', 'shotgun'].map(cost)).toEqual([2, 3, 3, 10, 12]);
    for (const w of WEAPONS.filter((x) => !x.projectile)) expect(cost(w.id)).toBeGreaterThanOrEqual(HUNT.least);
  });

  it.each(['rifle', 'shotgun'])('cada disparo con %s se cobra una vez, y solo si no da a nadie', (id) => {
    const { m, h, a, run, hunt, face } = game();
    hunt('barrel');
    m.give(h, [id]);
    face(h, a, 3);
    run(0.5);
    const shoot = () => run(TICK * 2, { h: { fire: true } });
    shoot();
    expect(h.health).toBe(100);
    expect(a.health).toBeLessThan(thingHealth(a.form!.thing));
    run(1.5);
    h.yaw += Math.PI / 2;
    shoot();
    expect(h.health).toBe(100 - tollOf(weaponById(id)));
  });

  it('acuchillar un objeto de verdad cuesta 5, y el aire nada', () => {
    const { h, run, hunt, thing, put, m } = game();
    hunt('barrel');
    const t = thing('crate');
    const n = m.prepared.nav.nodes[m.prepared.nav.nearest({ x: t.x + 0.9, y: t.y, z: t.z }, 2)]!;
    put(h, n);
    h.yaw = Math.atan2(-(t.x - n.x), -(t.z - n.z));
    h.pitch = -0.6;
    run(0.5, { h: { knife: true } });
    expect(h.health).toBe(100 - HUNT.blade);
    run(1.5);
    h.pitch = 1.2;
    run(0.5, { h: { knife: true } });
    expect(h.health).toBe(100 - HUNT.blade);
  });

  it('la vida no vuelve sola, pero sí 35 por cada objeto encontrado', () => {
    const { m, h, a, run, hunt } = game();
    hunt('barrel');
    h.health = 40;
    run(10);
    expect(h.health).toBe(40);
    m.damage(h, a, 500, 'rifle', false, a, { x: 1, y: 0, z: 0 });
    expect(h.health).toBe(75);
  });

  it('sin lanzadores, granadas ni recompensas', () => {
    const m = new Match(build('warehouse'), { mode: 'props', hunter: 'h' });
    const h = m.add({ id: 'h', name: 'h', loadout: { primary: 'rocket-launcher', secondary: 'pistol', throwable: 'sticky' } });
    m.add({ id: 'a', name: 'a', loadout });
    m.step();
    expect(h.weapons.every((w) => !weaponById(w.id).projectile)).toBe(true);
    expect(h.grenades).toBe(0);
    expect(m.pickups.every((u) => u.kind === 'health' || (u.kind === 'weapon' && !weaponById(u.weapon!).projectile))).toBe(true);
  });
});

describe('ser un objeto', () => {
  it('se copia apuntando y disparando, tantas veces como se quiera mientras se elige', () => {
    const { m, a, press, run, thing, put } = game();
    run(TICK);
    for (const kind of ['barrel', 'crate']) {
      const t = thing(kind);
      const spot = m.prepared.nav.nodes[m.prepared.nav.nearest({ x: t.x + 1.4, y: t.y, z: t.z }, 2)]!;
      Object.assign(a, { form: null });
      put(a, spot);
      const e = eyeAt(a);
      const yaw = Math.atan2(-(t.x - e.x), -(t.z - e.z));
      const pitch = Math.atan2(t.y + t.h * 0.8 - e.y, Math.hypot(t.x - e.x, t.z - e.z));
      run(TICK, { a: { yaw, pitch } });
      const seen = aimedThing(m, a);
      expect(seen?.kind).toBe(kind);
      press('a', { yaw, pitch, fire: true });
      expect(a.form?.thing.kind).toBe(kind);
    }
  });

  it('ni paredes, ni suelo, ni lo colgado, ni lo que no cabe por una puerta', () => {
    const size = (w: number, d: number, h: number) => ({ w, d, h });
    for (const [catalogId, s] of [['column-square', size(0.3, 0.3, 2.5)], ['stairs', size(1, 3.2, 2.8)], ['container', size(2.4, 6, 2.5)], ['car', size(1.8, 4.3, 1.5)], ['rug', size(2, 1.4, 0.01)], ['wall-art', size(0.7, 0.03, 0.5)], ['wall-clock', size(0.32, 0.05, 0.32)], ['mug', size(0.12, 0.085, 0.095)]] as const) expect([catalogId, canHide({ catalogId, size: s })]).toEqual([catalogId, false]);
    const { m, a, run } = game();
    run(TICK);
    a.pitch = -1.5;
    expect(aimedThing(m, a)).toBeNull();
    let walls = 0;
    for (let k = 0; k < 32; k++) {
      Object.assign(a, { yaw: (k * Math.PI) / 16, pitch: 0.1 });
      const t = aimedThing(m, a);
      if (!t) walls++;
      else expect(t.hides).toBe(true);
    }
    expect(walls).toBeGreaterThan(0);
  });

  it('el golpe quita 2 cada 2 segundos y da puntos', () => {
    const { h, a, run, hunt, face, events } = game();
    hunt('barrel');
    face(a, h, 1.3);
    h.protectedFor = 0;
    for (let k = 0; k < 40; k++) run(0.1, { a: { fire: k % 2 === 0 } });
    expect(of(events, 'blow')).toHaveLength(2);
    expect(h.health).toBe(100 - 2 * HUNT.blow.damage);
    expect(a.score).toBe(2 * HUNT_POINTS.blow);
  });

  it('se cambia de forma una sola vez durante la caza, y se conserva la parte de vida que quedaba', () => {
    const { m, a, press, run, hunt, thing, put } = game();
    hunt('barrel');
    const to = (kind: string) => {
      const t = thing(kind);
      put(a, m.prepared.nav.nodes[m.prepared.nav.nearest({ x: t.x + 1.3, y: t.y, z: t.z }, 2)]!);
      for (let k = 0; k < 400 && aimedThing(m, a)?.kind !== kind; k++) Object.assign(a, { yaw: (k % 40) * 0.157, pitch: -0.1 - Math.floor(k / 40) * 0.1 });
      run(TICK);
      press('a', { reload: true });
    };
    a.health = thingHealth(a.form!.thing) / 2;
    to('crate');
    expect(a.form!.thing.kind).toBe('crate');
    expect(a.health / thingHealth(a.form!.thing)).toBeCloseTo(0.5, 1);
    to('traffic-cone');
    expect(a.form!.thing.kind).toBe('crate');
  });

  it('todos hacen ruido cada 45 segundos, y cada 15 al final', () => {
    const { m, a, b, run, hunt, events } = game();
    hunt('barrel');
    a.whistle = 5;
    b.whistle = 30;
    run(100);
    const times = of(events, 'whistle').filter((e) => e.player === 'a');
    expect(times).toHaveLength(3);
    expect(times.every((e) => e.forced)).toBe(true);
    events.length = 0;
    m.hunt!.left = HUNT.whistle.end;
    run(HUNT.whistle.end - 1);
    expect(of(events, 'whistle').filter((e) => e.player === 'a').length).toBeGreaterThanOrEqual(4);
    expect(of(events, 'whistle').filter((e) => e.player === 'a').length).toBeLessThanOrEqual(5);
  });

  it('silbar a propósito solo da puntos con un cazador cerca, y no más de una vez cada 15 segundos', () => {
    const { h, a, press, run, hunt, face, put, node, m } = game();
    hunt('barrel');
    const far = m.prepared.nav.mainNodes.length - 1;
    put(a, node(0));
    put(h, node(far));
    press('a', { grenade: true });
    expect(a.score).toBe(0);
    face(h, a, 3);
    run(4);
    press('a', { grenade: true });
    expect(a.score).toBe(HUNT_POINTS.dare);
    run(4);
    press('a', { grenade: true });
    expect(a.score).toBe(HUNT_POINTS.dare);
  });

  it('de la última se avisa de la zona, que siempre la contiene', () => {
    const { m, h, a, b, run, hunt } = game();
    hunt('barrel');
    run(1);
    expect(m.hunt!.zone).toBeNull();
    m.damage(h, b, 500, 'rifle', false, b, { x: 1, y: 0, z: 0 });
    run(0.1);
    const z = m.hunt!.zone!;
    expect(Math.hypot(z.x - a.x, z.z - a.z)).toBeLessThan(z.r);
    run(HUNT.zone.shown + 0.2);
    expect(m.hunt!.zone).toBeNull();
  });
});

describe('cuerpo', () => {
  it.concurrent.each(BUILTIN_MAPS.map((m) => m.id))('todo lo que se puede copiar en %s cabe y se mueve', (id) => {
    const m = new Match(build(id), { mode: 'props', hunter: 'h' });
    m.add({ id: 'h', name: 'h', loadout });
    const a = m.add({ id: 'a', name: 'a', loadout });
    m.step();
    const kinds = new Map<string, Thing>();
    for (const t of m.world.things) if (t.hides && !kinds.has(t.kind)) kinds.set(t.kind, t);
    const { nav } = m.prepared;
    const stuck: string[] = [];
    for (const [kind, t] of kinds) {
      const n = nav.nearest(t, 3);
      if (n < 0 || nav.comp[n] !== nav.main) continue;
      let moved = 0;
      let fits = false;
      // From wherever one copies it, or from the closest open place.
      for (const at of [nav.nodes[n]!, ...m.pickups.slice(0, 1), nav.nodes[nav.mainNodes[Math.floor(nav.mainNodes.length / 2)]!]!]) {
        Object.assign(a, { form: null, x: at.x, y: at.y, z: at.z, vx: 0, vy: 0, vz: 0, grounded: true });
        if (!become(m, a, t)) continue;
        fits = true;
        for (let k = 0; k < 8 && moved < 0.5; k++) {
          const from = { x: a.x, z: a.z };
          for (let s = 0; s < 40; s++) {
            a.input = { ...idleInput(), yaw: (k * Math.PI) / 4, forward: 1 };
            m.step();
            m.hunt!.left = 30;
          }
          moved = Math.hypot(a.x - from.x, a.z - from.z);
        }
        if (moved >= 0.5) break;
      }
      if (!fits || moved < 0.5) stuck.push(`${kind}: ${fits ? 'atascado' : 'no cabe'}`);
    }
    expect(stuck).toEqual([]);
  }, 90_000);

  it('lo pequeño cabe bajo una mesa, y una persona o un armario no', () => {
    const { m, a, run, thing } = game('office');
    run(TICK);
    const desk = m.world.things.filter((t) => t.kind === 'desk');
    const small = m.world.things.find((t) => t.hides && t.h < 0.55 && Math.max(t.w, t.d) < 0.5)!;
    const under = desk.find((t) => thingFits(m.world, small, t.x, t.z, t.y, 0));
    expect(under).toBeDefined();
    expect(m.world.fits(under!.x, under!.z, under!.y, 1.8)).toBe(false);
    expect(thingFits(m.world, thing('filing-cabinet'), under!.x, under!.z, under!.y, 0)).toBe(false);
    expect(a.alive).toBe(true);
  });

  it('mirar no lo gira; andar sí', () => {
    const { a, run, hunt, put, node, m } = game();
    hunt('bench');
    put(a, node(Math.floor(m.prepared.nav.mainNodes.length / 2)));
    const yaw = a.form!.yaw;
    run(1, { a: { yaw: yaw + 1.2, pitch: 0.3 } });
    expect(a.form!.yaw).toBe(yaw);
    run(0.5, { a: { yaw: yaw + 1.2, forward: 1 } });
    expect(a.form!.yaw).not.toBe(yaw);
  });

  it('fijado no se mueve hasta que lo pide, y se suelta al andar', () => {
    const { m, a, h, press, run, hunt, face } = game();
    hunt('crate');
    face(h, a, 3);
    press('a', { crouch: true });
    expect(a.form!.fixed).toBe(true);
    const at = { x: a.x, z: a.z };
    // The hunter bumps into it, as into any other.
    run(2, { h: { forward: 1 } });
    expect({ x: a.x, z: a.z }).toEqual(at);
    const box = formBox(a);
    const lx = Math.abs((h.x - a.x) * box.ux + (h.z - a.z) * box.uz);
    const lz = Math.abs(-(h.x - a.x) * box.uz + (h.z - a.z) * box.ux);
    expect(lx > box.hx + 0.25 || lz > box.hz + 0.25).toBe(true);
    // One can stand on it.
    expect(m.world.groundHeight(a.x, a.z, a.y + 2)).toBeCloseTo(a.y + 1, 2);
    run(0.5, { a: { forward: 1, yaw: h.yaw } });
    expect(a.form!.fixed).toBe(false);
    expect(m.world.groundHeight(at.x, at.z, a.y + 2)).toBeLessThan(a.y + 0.5);
  });

  it('ni la mira ni la ayuda de apuntado reaccionan ante un objeto, pero la bala sí le da', () => {
    const { m, h, a, hunt, face, run, events } = game();
    hunt('crate');
    face(h, a, 4);
    expect(m.enemies(h, a)).toBe(true);
    expect(m.tells(h, a)).toBe(false);
    // El objeto sí distingue a quien lo busca.
    expect(m.tells(a, h)).toBe(true);
    run(0.5);
    const was = a.health;
    run(TICK * 2, { h: { fire: true } });
    expect(a.health).toBeLessThan(was);
    expect(of(events, 'toll')).toHaveLength(0);
  });

  it('las balas dan donde darían en el original', () => {
    const { m, thing, run } = game('office');
    run(TICK);
    const t = thing('desk');
    const o = { x: t.x, y: t.y + 0.3, z: t.z };
    let same = 0;
    for (let k = 0; k < 200; k++) {
      const yaw = k * 0.41;
      const from = { x: o.x + Math.sin(yaw) * 0.95, y: o.y + ((k % 10) - 3) * 0.1, z: o.z + Math.cos(yaw) * 0.95 };
      const l = Math.hypot(o.x - from.x, o.y - from.y, o.z - from.z);
      const d = { x: (o.x - from.x) / l, y: (o.y - from.y) / l, z: (o.z - from.z) / l };
      const real = m.world.raycast(from, d, 1.9, 'shot', (b) => b.item !== t.index);
      const copy = rayThing(from, d, t, t, t.yaw, real && !real.box ? real.t : 1.9);
      if (real?.box ? copy !== null && Math.abs(copy - real.t) < 1e-3 : copy === null) same++;
    }
    expect(same).toBe(200);
  });
});
