import { detectRooms, emptyPlanContent, footprintToWalls, rectFootprint } from '@wts/core';
import { newMap } from '@wts/maps';
import { beforeEach, describe, expect, it } from 'vitest';
import { chestAt, CRAZY, CRAZY_LADDER, eyeAt, idleInput, isWeapon, LADDER, Match, modeById, PEOPLE, prepareMap, SHRUNK, TICK, weaponById, type GameEvent, type Player } from '../src';

const c = emptyPlanContent();
c.footprint = rectFootprint(30, 12);
c.walls = footprintToWalls(c.footprint, c.walls, { thickness: 0.2 });
c.rooms = detectRooms(c.walls);
const prepared = prepareMap(newMap('sala', 'Sala', c));

let m: Match;
let a: Player;
let b: Player;
let events: GameEvent[];
const loadout = { primary: 'rifle', secondary: 'pistol' };
const place = (p: Player, x: number, z = -6) => Object.assign(p, { x, y: 0, z, vx: 0, vy: 0, vz: 0, grounded: true, protectedFor: 0 });
beforeEach(() => {
  m = new Match(prepared, { mode: 'madgame', seed: 5 });
  a = m.add({ id: 'a', name: 'A', loadout });
  b = m.add({ id: 'b', name: 'B', loadout });
  place(a, 10);
  place(b, 15);
  events = [];
});
const run = (s: number, each?: () => void) => {
  for (let t = 0; t < s; t += TICK) {
    each?.();
    m.step();
    events.push(...m.drain());
  }
};
const aim = (fire: boolean) => {
  const [e, t] = [eyeAt(a), chestAt(b)];
  const yaw = Math.atan2(-(t.x - e.x), -(t.z - e.z));
  a.input = { ...idleInput(), yaw, pitch: Math.atan2(t.y - e.y, Math.hypot(t.x - e.x, t.z - e.z)), fire, ads: true };
};
const hold = (id: string) => {
  a.score = CRAZY_LADDER.indexOf(id);
  Object.assign(a, { weapons: [m.fresh(a, id)], current: 0, swapping: 0, reloading: 0, cooldown: 0, ads: 1 });
};
/** One shot, or as long as the trigger is held. */
const shoot = (s = TICK * 2) => {
  run(s, () => aim(true));
  aim(false);
};

describe('la carrera loca', () => {
  it('es otra forma de jugar la carrera de armas, con todas las locas menos la que abre puertas', () => {
    const mode = modeById('madgame');
    expect(mode.of).toBe('gungame');
    expect([...CRAZY_LADDER].sort()).toEqual(CRAZY.map((w) => w.id).filter((id) => id !== 'portales').sort());
    expect(new Set(CRAZY.filter((w) => w.ladder !== undefined).map((w) => w.ladder)).size).toBe(CRAZY_LADDER.length);
    expect(mode.scoreLimit).toBe(CRAZY_LADDER.length);
    expect(modeById('gungame').ladder).toBe(LADDER);
    expect(a.weapons.map((w) => w.id)).toEqual([CRAZY_LADDER[0]]);
  });

  it.each([...CRAZY_LADDER])('%s mata a una persona, no a quien la usa, y da la siguiente', (id) => {
    hold(id);
    const { score } = a;
    let t = 0;
    for (; t < 14 && a.score === score; t += TICK) {
      run(TICK, () => {
        // Where they were, unless something is taking them somewhere.
        if (!b.alive) return;
        if (b.grounded && b.shrunk <= 0 && id !== 'cambiazo') place(b, 15);
        aim(a.prevFire ? !!weaponById(id).auto : true);
        if (b.shrunk > 0) Object.assign(a.input, { forward: 1, fire: false, ads: false });
      });
    }
    expect([id, a.score, t < 12]).toEqual([id, score + 1, true]);
    expect(a.health).toBe(100);
    expect(a.deaths).toBe(0);
    expect(a.weapons[0]!.id).toBe(CRAZY_LADDER[score + 1] ?? id);
  });

  it('lo que mata de rebote cuenta para su arma, y para ninguna otra', () => {
    const by: [string, string, number][] = [['dragon', 'burn', 1], ['traca', 'petardo', 1], ['pulgarcito', 'squash', 1], ['ingravida', 'fall', 1], ['vendaval', 'crash', 1], ['ventisca', 'burn', 0], ['gallinero', 'knife', 0], ['cana', 'sumidero', 0]];
    for (const [id, weapon, more] of by) {
      hold(id);
      const { score } = a;
      Object.assign(b, { alive: true, health: 1, protectedFor: 0 });
      m.damage(a, b, 500, weapon, false, chestAt(b), { x: 1, y: 0, z: 0 });
      expect([id, weapon, a.score - score]).toEqual([id, weapon, more]);
    }
  });

  it('gana quien acaba la lista', () => {
    a.score = CRAZY_LADDER.length - 1;
    m.damage(a, b, 500, CRAZY_LADDER[CRAZY_LADDER.length - 1]!, false, chestAt(b), { x: 1, y: 0, z: 0 });
    run(TICK);
    expect(m.over).toBe(true);
    expect(m.winners()).toEqual(['a']);
  });
});

describe('lo que las armas locas hacen a las personas', () => {
  const push = (over = {}) => (b.input = { ...idleInput(), forward: 1, yaw: 0, ...over });
  it('congelado no se mueve ni dispara, y se le pasa', () => {
    b.health = 1e4;
    hold('ventisca');
    shoot(1.3);
    expect(b.frozen).toBeGreaterThan(0);
    const [z, shots] = [b.z, b.shots];
    run(0.4, () => push({ fire: true, jump: true }));
    expect([b.shots, b.y]).toEqual([shots, 0]);
    expect(Math.abs(b.z - z)).toBeLessThan(0.05);
    run(PEOPLE.frozen, () => push());
    expect(b.frozen).toBe(0);
    expect(b.z).toBeLessThan(z - 0.3);
  });
  it('en la pista de baile no se dispara, y da tiempo a salir', () => {
    b.health = 1e4;
    hold('discoteca');
    shoot();
    run(1.5);
    expect(b.dance).toBeGreaterThan(0);
    const { shots } = b;
    run(0.3, () => push({ fire: true }));
    expect(b.shots).toBe(shots);
    expect(events.some((e) => e.type === 'explosion')).toBe(false);
    run(3);
    expect(events.some((e) => e.type === 'explosion' && e.weapon === 'discoteca')).toBe(true);
  });
  it('sin peso sube y cae de golpe; quien lo subió se lleva el daño', () => {
    b.health = 1e4;
    hold('ingravida');
    shoot();
    let top = 0;
    run(3, () => (top = Math.max(top, b.y)));
    expect(top).toBeGreaterThan(0.6);
    expect(b.grounded).toBe(true);
    expect(events.some((e) => e.type === 'hit' && e.weapon === 'fall' && e.attacker === 'a')).toBe(true);
  });
  it('encogido mide menos, recibe más y pega menos', () => {
    b.health = 1e4;
    hold('pulgarcito');
    shoot();
    run(0.1);
    expect(b.size).toBe(SHRUNK.size);
    expect(chestAt(b).y).toBeLessThan(0.6);
    const lost = (by: Player, to: Player) => {
      const h = to.health;
      m.damage(by, to, 10, 'rifle', false, chestAt(to), { x: 1, y: 0, z: 0 });
      return h - to.health;
    };
    expect(lost(a, b)).toBeCloseTo(10 * SHRUNK.frail);
    expect(lost(b, a)).toBeCloseTo(5);
    run(PEOPLE.shrunk);
    expect(b.size).toBe(1);
  });
  it('la Caña lo trae a los pies', () => {
    b.health = 1e4;
    place(b, 19);
    hold('cana');
    shoot();
    run(1);
    expect(b.x - a.x).toBeLessThan(4.5);
    expect(b.x).toBeGreaterThan(a.x);
  });
  it('el Cambiazo cambia a los dos de sitio, y la explosión es para el otro', () => {
    b.health = 1e4;
    hold('cambiazo');
    shoot(TICK);
    expect(events.find((e) => e.type === 'trade')).toMatchObject({ player: 'a', victim: 'b' });
    expect(a.x).toBeCloseTo(15, 0);
    expect(b.x).toBeCloseTo(10, 0);
    expect(b.health).toBeLessThan(1e4 - 60);
    expect(a.health).toBe(100);
  });
  it('el Bumerán da a la ida y a la vuelta, y vuelve a la mano', () => {
    b.health = 1e4;
    hold('bumeran');
    shoot();
    run(0.4);
    const once = events.filter((e) => e.type === 'hit').length;
    run(2);
    expect([once, events.filter((e) => e.type === 'hit').length]).toEqual([1, 2]);
    expect(m.projectiles).toHaveLength(0);
  });
  it('el piano cae a su hora, y corriendo en línea recta no se libra nadie', () => {
    hold('pianista');
    shoot();
    run(0.5, () => push());
    expect(b.health).toBe(100);
    run(0.6, () => push());
    expect(b.alive).toBe(false);
  });
  it('a quien acaba de volver no le pasa nada', () => {
    for (const id of CRAZY_LADDER) {
      hold(id);
      place(b, 15);
      Object.assign(b, { alive: true, health: 100 });
      run(0.4, () => {
        b.protectedFor = 1;
        aim(true);
      });
      expect([id, b.health, b.frozen, b.dance, b.float, b.shrunk, b.tossed, b.burn, b.slow]).toEqual([id, 100, 0, 0, 0, 0, 0, 0, 0]);
      m.gadgets.length = m.projectiles.length = 0;
    }
  });
  it('todas dicen si su otra forma de matar existe', () => {
    for (const w of CRAZY) for (const n of w.crazy!.counts ?? []) expect(isWeapon(n)).toBe(false);
  });
});
