import { detectRooms, emptyPlanContent, footprintToWalls, rectFootprint } from '@wts/core';
import { BUILTIN_MAPS, newMap } from '@wts/maps';
import { describe, expect, it } from 'vitest';
import {
  AMMO, bitsToMods, cleanMods, idleInput, LADDER, Match, MAX_MODS, MODS, modsFor, modsToBits, permitted, prepareMap, STREAKS, streakFor, STREAK_LEVELS, TICK, weaponById, WEAPONS, weaponWith,
  type GameEvent, type Input, type Loadout, type MatchOptions, type Player, type WeaponDef,
} from '../src';

const c = emptyPlanContent();
c.footprint = rectFootprint(24, 10);
c.walls = footprintToWalls(c.footprint, c.walls, { thickness: 0.2 });
c.rooms = detectRooms(c.walls);
const prepared = prepareMap(newMap('arena', 'Arena', c));
const L: Loadout = { primary: 'rifle', secondary: 'pistol' };

function place(p: Player, x: number, z = -5, yaw = -Math.PI / 2) {
  Object.assign(p, { x, y: 0, z, yaw, vx: 0, vy: 0, vz: 0, grounded: true, protectedFor: 0, swapping: 0 });
  p.input = { ...idleInput(), yaw };
}
/** A at x = 2 looking at B, `far` metres away. */
function duel(loadout: Loadout = L, far = 8, opts: Partial<MatchOptions> = {}) {
  const m = new Match(prepared, { mode: 'ffa', ...opts });
  const a = m.add({ id: 'a', name: 'A', loadout, team: 'a' });
  const b = m.add({ id: 'b', name: 'B', loadout: L, team: 'b' });
  place(a, 2);
  place(b, 2 + far, -5, Math.PI / 2);
  m.drain();
  return { m, a, b };
}
function run(m: Match, seconds: number, p?: Player, i: Partial<Input> = {}): GameEvent[] {
  if (p) p.input = { ...idleInput(), yaw: p.yaw, pitch: p.pitch, ...i };
  const out: GameEvent[] = [];
  for (let t = 0; t < seconds; t += TICK) {
    m.step();
    out.push(...m.drain());
  }
  return out;
}
const kill = (m: Match, by: Player, v: Player, weapon = 'rifle') => {
  Object.assign(v, { alive: true, health: 100, armor: 0, protectedFor: 0 });
  m.damage(by, v, 500, weapon, false, v, { x: 1, y: 0, z: 0 });
};

describe('weapons', () => {
  it('there are 36, as many of each kind as planned, and the ladder is still the same', () => {
    const n = (k: string) => WEAPONS.filter((w) => w.class === k).length;
    expect(WEAPONS).toHaveLength(36);
    expect(new Set(WEAPONS.map((w) => w.id)).size).toBe(36);
    expect([n('smg'), n('rifle'), n('pistol'), n('sniper'), n('shotgun'), n('launcher'), n('lmg')]).toEqual([6, 6, 6, 5, 5, 5, 3]);
    expect(LADDER).toHaveLength(9);
  });

  it('none is at least as good as another of its kind in everything', () => {
    const time = (dmg: number, w: WeaponDef) => {
      const n = Math.ceil(100 / (dmg * w.pellets)) - 1;
      if (w.mag === 1) return n * w.reload;
      return w.burst ? n / w.rate + Math.floor(n / w.burst.shots) * (w.burst.pause - 1 / w.rate) : n / w.rate;
    };
    /** More is better in all of them. */
    const merits = (w: WeaponDef) => [-time(w.damage, w), -time(w.farDamage, w), w.damage * w.pellets, w.mag, -w.reload, w.range[1], -w.spread, -w.adsSpread, -w.recoil[0], -w.adsTime, w.mobility, +!!w.silenced];
    for (const a of WEAPONS)
      for (const b of WEAPONS)
        if (a !== b && a.class === b.class && a.class !== 'launcher') expect(merits(a).every((v, i) => v >= merits(b)[i]!), `${a.name} > ${b.name}`).toBe(false);
  });

  it('time to kill stays within reason for each kind', () => {
    for (const w of WEAPONS.filter((x) => ['smg', 'rifle'].includes(x.class))) {
      const t = (Math.ceil(100 / w.damage) - 1) / w.rate;
      expect(t, w.name).toBeGreaterThan(0.18);
      expect(t, w.name).toBeLessThan(0.45);
    }
  });

  it('a burst fires three with one click, and waits', () => {
    const { m, a } = duel({ ...L, primary: 'bora' });
    const n = (e: GameEvent[]) => e.filter((x) => x.type === 'shot').length;
    expect(n(run(m, 0.4, a, { fire: true }))).toBe(3);
    expect(n(run(m, 0.5))).toBe(0);
    run(m, 0.05, a, {});
    expect(n(run(m, 0.1, a, { fire: true })) + n(run(m, 0.4, a, {}))).toBe(3);
  });

  it('automatic weapons keep the rate on their card', () => {
    for (const id of ['tabano', 'grillo', 'smg', 'galerna']) {
      const slot = weaponById(id).slot;
      const { m, a } = duel({ ...L, [slot]: id });
      a.current = a.weapons.findIndex((w) => w.id === id);
      const e = run(m, 1, a, { fire: true }).filter((x) => x.type === 'shot').length;
      expect(Math.abs(e - weaponById(id).rate), id).toBeLessThanOrEqual(1.1);
    }
  });

  it('bots hear a shot, but not a silenced one', () => {
    const heard = (primary: string, mods: string[] = []) => {
      const { m, a } = duel({ ...L, primary, mods: { [primary]: mods } });
      const bot = m.add({ id: 'bot', name: 'Bot', bot: 'hard', loadout: L });
      let n = 0;
      bot.bot!.hears = () => void n++;
      run(m, 0.3, a, { fire: true });
      return n;
    };
    expect(heard('rifle')).toBeGreaterThan(0);
    expect(heard('rifle', ['silencer'])).toBe(0);
    expect(heard('mochuelo')).toBe(0);
  });
});

describe('attachments', () => {
  it('each one gives something and takes something', () => {
    const b = weaponById('rifle');
    const change = (w: WeaponDef) => [
      b.adsSpread - w.adsSpread, w.zoom - b.zoom, w.range[1] - b.range[1], w.farDamage - b.farDamage, w.mag - b.mag, w.reserve - b.reserve, b.reload - w.reload,
      b.recoil[0] - w.recoil[0], b.spread - w.spread, b.adsTime - w.adsTime, w.mobility - b.mobility, +!!w.silenced - +!!b.silenced, +!!b.laser - +!!w.laser, (b.steady ?? 1) - (w.steady ?? 1),
      w.rate - b.rate, w.damage - b.damage, (w.projectile?.radius ?? 0) - (b.projectile?.radius ?? 0),
    ];
    for (const m of MODS.filter((x) => !x.crazy)) {
      const d = change(weaponWith('rifle', [m.id]));
      expect(d.some((v) => v > 1e-9), `${m.id} +`).toBe(true);
      expect(d.some((v) => v < -1e-9), `${m.id} -`).toBe(true);
    }
  });
  it('only what fits, one per slot, three at most', () => {
    expect(cleanMods('rifle', ['x3', 'reddot', 'grip', 'silencer', 'quick', 'nada', 7])).toHaveLength(MAX_MODS);
    expect(cleanMods('rifle', ['x3', 'reddot'])).toEqual(['reddot']);
    expect(cleanMods('rocket-launcher', ['extended'])).toEqual([]);
    expect(cleanMods('rifle', ['silencer'], new Set(['silencer']))).toEqual([]);
    for (const w of WEAPONS) for (const x of modsFor(w.id)) expect(bitsToMods(modsToBits([x.id]))).toEqual([x.id]);
  });
  it('reach the match: more bullets, and nothing changes for the rest', () => {
    const { a, b } = duel({ ...L, mods: { rifle: ['extended', 'grip'] } });
    expect(a.weapons[0]).toMatchObject({ mag: 45, mods: ['extended', 'grip'] });
    expect(b.weapons[0]!.mag).toBe(30);
  });
});

describe('what the server locks', () => {
  it('becomes something similar that is allowed', () => {
    expect(permitted('sniper', new Set(['sniper']))).toBe('susurro');
    expect(permitted('rifle', undefined)).toBe('rifle');
    const { m, a } = duel({ ...L, primary: 'sniper', mods: { susurro: ['long'] }, throwable: 'flash' }, 8, { locked: ['sniper', 'long', 'flash'] });
    expect(a.weapons[0]!.id).toBe('susurro');
    expect(a.weapons[0]!.mods).toBeUndefined();
    expect(a.throwable).toBe('grenade');
    expect(m.pickups.some((p) => p.weapon === 'sniper')).toBe(false);
  });
});

describe('grenades', () => {
  it('a flash blinds whoever looks, less whoever does not, and hurts nobody', () => {
    const time = (yaw: number, mode: 'ffa' | 'tdm' = 'ffa', team: 'a' | 'b' = 'b') => {
      const { m, a, b } = duel({ ...L, throwable: 'flash' }, 9, { mode });
      const other = m.add({ id: 'c', name: 'C', loadout: L, team });
      place(other, 16, -3, yaw);
      place(b, 22, -9);
      const e = run(m, 2.2, a, { grenade: true, pitch: -0.4 });
      expect(e.some((x) => x.type === 'flash')).toBe(true);
      expect(e.some((x) => x.type === 'hit')).toBe(false);
      return other.blind;
    };
    expect(time(Math.PI / 2)).toBeGreaterThan(time(-Math.PI / 2) + 0.2);
    expect(time(Math.PI / 2, 'tdm', 'a')).toBe(0);
  });
  it('a sticky one stays on whoever it hits and goes off two seconds later', () => {
    const { m, a, b } = duel({ ...L, throwable: 'sticky' }, 6);
    const e = run(m, 1, a, { grenade: true, pitch: -0.15 });
    expect(e.some((x) => x.type === 'stick')).toBe(true);
    expect(m.projectiles[0]!.stuck?.player).toBe('b');
    b.input = { ...idleInput(), yaw: 0, forward: 1 };
    run(m, 0.5);
    expect(Math.hypot(m.projectiles[0]!.x - b.x, m.projectiles[0]!.z - b.z)).toBeLessThan(0.6);
    expect(run(m, 1.5).some((x) => x.type === 'kill' && x.weapon === 'sticky')).toBe(true);
  });
});

describe('rewards', () => {
  it('come at 3, 5 and 8 in a row, are kept after falling, and start again', () => {
    const { m, a, b } = duel({ ...L, streaks: ['poison', 'pulse', 'moon'] });
    const got: string[] = [];
    for (let i = 0; i < 11; i++) {
      kill(m, a, b);
      for (const e of m.drain()) if (e.type === 'earned') got.push(`${i + 1}:${e.streak}`);
    }
    expect(got).toEqual(['3:poison', '5:pulse', '8:moon', '11:poison']);
    kill(m, b, a);
    expect(a.bank).toHaveLength(3);
    run(m, 10.2);
    expect(a.alive).toBe(true);
    expect([a.bank.length, a.run]).toEqual([3, 0]);
  });
  it('kills made by a reward do not count, and there are none in the gun game', () => {
    const { m, a, b } = duel();
    for (let i = 0; i < 4; i++) kill(m, a, b, 'drone');
    expect([a.kills, a.run, a.bank.length]).toEqual([4, 0, 0]);
    const g = duel(L, 8, { mode: 'gungame' });
    for (let i = 0; i < 4; i++) kill(g.m, g.a, g.b, LADDER[i]);
    expect(g.a.bank).toEqual([]);
  });
  it('without teams, what needs them is replaced', () => {
    expect(streakFor(8, ['chaos'], true)?.id).toBe('chaos');
    expect(streakFor(8, ['chaos'], false)?.id).toBe('storm');
    for (const l of STREAK_LEVELS) expect(STREAKS.filter((s) => s.level === l)).toHaveLength(l === 8 ? 7 : 6);
  });
  it.each(['fire', 'poison', 'stun'] as const)('%s ammunition leaves its effect', (id) => {
    const { m, a, b } = duel();
    a.bank = [id];
    run(m, 0.05, a, { power: true });
    expect([a.ammo, a.bank.length]).toEqual([id, 0]);
    run(m, 0.12, a, { fire: true, ads: true, pitch: -0.06 });
    expect(b[AMMO[id].status]).toBeGreaterThan(0);
    const [before, x] = [b.health, b.x];
    a.input = { ...idleInput(), yaw: a.yaw };
    b.input = { ...idleInput(), yaw: b.yaw, forward: 1 };
    run(m, 1.2);
    if (id === 'stun') expect(x - b.x).toBeLessThan(4.9 * 1.2 * 0.8);
    else expect(b.health).toBeLessThan(before - 5);
  });
  it('the drone finds a rival, shoots, and can be shot down', () => {
    const { m, a, b } = duel(L, 12);
    a.bank = ['drone'];
    const e = run(m, 4, a, { power: true });
    expect(e.some((x) => x.type === 'zap')).toBe(true);
    expect(e.some((x) => x.type === 'hit' && x.victim === 'b')).toBe(true);
    const g = m.gadgets[0]!;
    place(b, 14);
    // Straight at it, as many times as it takes.
    let gone = false;
    for (let i = 0; i < 40 && !gone && m.gadgets.length; i++) {
      b.yaw = Math.atan2(-(g.x - b.x), -(g.z - b.z));
      b.pitch = Math.atan2(g.y - b.y - 1.65, Math.hypot(g.x - b.x, g.z - b.z));
      Object.assign(b, { health: 100, alive: true });
      gone = run(m, 0.15, b, { fire: true, ads: true }).some((x) => x.type === 'gadget' && x.gone);
    }
    expect(gone).toBe(true);
  });
  it('decoys run, fall at the first hit without counting, and leave by themselves', () => {
    const { m, a, b } = duel();
    a.bank = ['decoys'];
    run(m, 1, a, { power: true });
    const copies = m.players.filter((p) => p.decoyOf === 'a');
    expect(copies).toHaveLength(3);
    expect([m.people.length, m.ranking().length]).toEqual([2, 2]);
    expect(copies.some((p) => Math.hypot(p.x - a.x, p.z - a.z) > 1)).toBe(true);
    expect(m.enemies(a, copies[0]!)).toBe(false);
    m.damage(b, copies[0]!, 1, 'rifle', false, copies[0]!, { x: 1, y: 0, z: 0 });
    run(m, 0.05);
    expect([m.players.length, b.kills, a.deaths]).toEqual([4, 0, 0]);
    run(m, 14);
    expect(m.players).toHaveLength(2);
  });
  it('in the chaos one side can hurt its own, and those kills go to whoever caused it', () => {
    const { m, a, b } = duel(L, 8, { mode: 'tdm' });
    const d = m.add({ id: 'c', name: 'C', loadout: L, team: 'b' });
    expect(m.enemies(b, d)).toBe(false);
    a.bank = ['chaos'];
    run(m, 0.05, a, { power: true });
    expect([m.enemies(b, d), m.enemies(a, b), m.enemies(b, a)]).toEqual([true, true, true]);
    kill(m, b, d);
    expect([a.kills, b.kills, m.teamScore.a, m.teamScore.b]).toEqual([1, 0, 1, 0]);
    run(m, 10.1);
    expect(m.enemies(b, d)).toBe(false);
  });
  it('low gravity: everybody jumps higher, only one side aims well up there', () => {
    const top = (moon: boolean) => {
      const { m, a, b } = duel();
      a.bank = ['moon'];
      run(m, 0.05, a, { power: moon });
      a.input = { ...idleInput(), yaw: a.yaw, jump: true };
      b.input = { ...idleInput(), yaw: b.yaw, jump: true };
      let y = 0;
      let better = true;
      for (let t = 0; t < 1.5; t += TICK) {
        m.step();
        y = Math.max(y, b.y);
        if (moon && !a.grounded && !b.grounded) better &&= m.spreadOf(a) < m.spreadOf(b);
      }
      expect(better).toBe(true);
      return y;
    };
    // The arena has a ceiling: it may stop them, but well above a normal jump.
    expect(top(true)).toBeGreaterThan(top(false) * 1.2);
  });
  it('fire from the sky hurts outside, hardly ever under a roof, and never its owner', () => {
    const m = new Match(prepareMap(BUILTIN_MAPS.find((x) => x.id === 'village')!.build()), { mode: 'practice', seed: 3 });
    const a = m.add({ id: 'a', name: 'A', loadout: L });
    for (let i = 0; i < 6; i++) m.add({ id: `d${i}`, name: 'D', bot: 'dummy', loadout: L });
    const outside: boolean[] = [];
    a.bank = ['storm'];
    a.input = { ...idleInput(), power: true };
    for (let t = 0; t < 9; t += TICK) {
      for (const p of m.players) p.protectedFor = 0;
      m.step();
      for (const e of m.drain()) {
        if (e.type !== 'hit') continue;
        const v = m.player(e.victim)!;
        outside.push(m.world.ceilingHeight(v.x, v.z, v.y + 1.7) === Infinity);
      }
    }
    expect(a.health).toBe(100);
    expect(outside.length).toBeGreaterThan(0);
    expect(outside.filter(Boolean).length / outside.length).toBeGreaterThan(0.7);
  });
});
