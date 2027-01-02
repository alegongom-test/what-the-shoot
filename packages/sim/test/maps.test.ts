import { allLevelViews, interiorPoint, levelElevation } from '@wts/core';
import { BUILTIN_MAPS, GameMap, parseMapFile } from '@wts/maps';
import { describe, expect, it } from 'vitest';
import { checkMap, idleInput, inRooms, isWeapon, Match, MODES, prepareMap, TICK, spotToWorld, type GameEvent, type ModeId } from '../src';

describe.each(BUILTIN_MAPS.map((m) => [m.id, m] as const))('map %s', (_id, def) => {
  const map = def.build();
  const { errors, warnings, prepared } = checkMap(map);

  it('is valid and survives being saved', () => {
    expect(errors).toEqual([]);
    expect(warnings.filter((w) => !w.startsWith('Sin puntos'))).toEqual([]);
    expect(GameMap.parse(JSON.parse(JSON.stringify(map))).plan.rooms.length).toBe(map.plan.rooms.length);
    expect(parseMapFile(JSON.stringify(map), () => 'x').id).toBe(map.id);
  });

  it('every room can be reached, on every floor', () => {
    const { nav, world } = prepared!;
    for (const { info, content } of allLevelViews(map.plan))
      for (const r of content.rooms) {
        if (r.kind === 'void') continue;
        const reach = nav.mainNodes.some((i) => {
          const n = nav.nodes[i]!;
          if (Math.abs(n.y - levelElevation(map.plan, info.id)) > 0.3) return false;
          return inRing([n.x, -n.z], r.polygon);
        });
        expect(reach, `${r.name} (${info.name}) near ${interiorPoint(r.polygon)}`).toBe(true);
      }
    expect(world.boxes.length).toBeGreaterThan(5);
  });

  it('nothing stands in the way of a door', () => {
    const { nav } = prepared!;
    const shut: string[] = [];
    for (const { info, content } of allLevelViews(map.plan)) {
      const y = levelElevation(map.plan, info.id);
      const nodes = new Map(content.walls.nodes.map((n) => [n.id, n.p] as const));
      for (const o of content.openings) {
        const e = content.walls.edges.find((w) => w.id === o.edgeId)!;
        if (o.kind !== 'door' || e.sagitta) continue;
        const [a, b] = [nodes.get(e.a)!, nodes.get(e.b)!];
        const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const [ux, uy] = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
        const at = (s: number) => [a[0] + ux * o.offset - uy * s, a[1] + uy * o.offset + ux * s] as const;
        const sides = [0.7, -0.7].map(at);
        if (!sides.every(([x, z]) => content.rooms.some((r) => r.kind !== 'void' && inRing([x, z], r.polygon)) && !content.rooms.some((r) => r.kind === 'void' && inRing([x, z], r.polygon)))) continue;
        // (Really on that side: not still under the lintel.)
        const near = sides.map(([x, z]) => nav.mainNodes.map((i) => nav.nodes[i]!).filter((n) => Math.abs(n.y - y) < 0.3 && Math.hypot(n.x - x, -n.z - z) < 0.55 && Math.abs((n.x - a[0]) * -uy + (-n.z - a[1]) * ux) > 0.4));
        if (!near[0]!.some((p) => near[1]!.some((q) => nav.straight(p, q)))) shut.push(`${info.name}: ${at(0).map((v) => v.toFixed(1))}`);
      }
    }
    expect(shut).toEqual([]);
  });

  it('gets spawns, pickups and zones where one can stand', () => {
    const m = prepared!.map;
    expect(m.spawns.length).toBeGreaterThanOrEqual(6);
    expect(m.zones.length).toBeGreaterThanOrEqual(2);
    for (const s of [...m.spawns, ...m.pickups, ...m.zones]) expect(prepared!.nav.reachable(spotToWorld(m.plan, s)), s.id).toBe(true);
    for (const p of m.pickups) if (p.kind === 'weapon') expect(isWeapon(p.weapon), p.weapon).toBe(true);
  });

  it('automatic spawns look at the map, not out of it', () => {
    for (const s of map.spawns.length ? [] : prepared!.map.spawns) {
      const p = spotToWorld(map.plan, s);
      expect(inRooms(map.plan, { x: p.x - Math.sin(s.yaw) * 2, y: p.y, z: p.z - Math.cos(s.yaw) * 2 }), s.id).toBe(true);
    }
  });

  it('bots play two minutes on it', () => {
    const m = new Match(prepared!, { mode: 'ffa', seed: 7, scoreLimit: 0 });
    for (let i = 0; i < 6; i++) m.add({ id: `b${i}`, name: `B${i}`, bot: 'normal', loadout: { primary: ['rifle', 'smg', 'shotgun'][i % 3]!, secondary: 'pistol' } });
    const moved = new Map<string, number>();
    const last = new Map<string, [number, number]>();
    let kills = 0;
    for (let t = 0; t < 120; t += TICK) {
      m.step();
      for (const e of m.drain()) if (e.type === 'kill') kills++;
      for (const p of m.players) {
        if (!Number.isFinite(p.x + p.y + p.z)) throw new Error(`${p.id} has no position`);
        const l = last.get(p.id);
        if (l) moved.set(p.id, (moved.get(p.id) ?? 0) + Math.min(0.5, Math.hypot(p.x - l[0], p.z - l[1])));
        last.set(p.id, [p.x, p.z]);
        if (p.alive) expect(p.y).toBeGreaterThan(Math.min(0, m.world.bed(p.x, p.z)) - 0.04);
      }
    }
    expect(kills).toBeGreaterThan(5);
    for (const p of m.players) expect(moved.get(p.id), `${p.id} walks`).toBeGreaterThan(60);
  }, 60_000);
});

it.each(BUILTIN_MAPS.map((m) => [m.id, m] as const))('nobody appears in %s facing an obstacle', (_id, def) => {
  const prepared = prepareMap(def.build());
  const m = new Match(prepared, { mode: 'practice', seed: 1 });
  const p = m.add({ id: 'a', name: 'A', loadout: { primary: 'rifle', secondary: 'pistol' } });
  for (const s of prepared.map.spawns) {
    const n = prepared.nav.nodes[prepared.nav.nearest(spotToWorld(prepared.map.plan, s), 0.7)]!;
    Object.assign(p, { ...n, yaw: s.yaw, vx: 0, vy: 0, vz: 0, grounded: true });
    for (let i = 0; i < 30; i++) m.predict(p, { ...idleInput(), yaw: s.yaw, forward: 1 });
    expect(Math.hypot(p.x - n.x, p.z - n.z), `${s.id} at ${n.x.toFixed(1)}, ${n.z.toFixed(1)}`).toBeGreaterThan(1);
  }
});

describe('modes', () => {
  it.each(MODES.filter((m) => m.id !== 'practice' && !m.coop && !m.hide && !m.last).map((m) => m.id))('%s reaches its score limit with bots', (mode: ModeId) => {
    const { prepared } = checkMap(BUILTIN_MAPS.find((m) => m.id === 'office')!.build());
    const limit = mode === 'gungame' || mode === 'madgame' ? undefined : mode === 'zone' ? 25 : 10;
    const m = new Match(prepared!, { mode, seed: 3, scoreLimit: limit, timeLimit: 900 });
    for (let i = 0; i < 6; i++) m.add({ id: `b${i}`, name: `B${i}`, bot: 'hard', loadout: { primary: 'rifle', secondary: 'pistol' } });
    const events: GameEvent[] = [];
    while (!m.over) {
      m.step();
      events.push(...m.drain());
    }
    const top = m.mode.teams ? Math.max(m.teamScore.a, m.teamScore.b) : m.ranking()[0]!.score;
    expect(top).toBeGreaterThanOrEqual(m.scoreLimit);
    expect(events.at(-1)?.type).toBe('end');
    expect(m.winners().length).toBeGreaterThan(0);
  }, 60_000);
});

// (With doors to pay for, fences to jump and glass: what a match changes.)
it.each(['castle', 'park', 'hamlet'])('%s: the next match finds it as new, and sooner', (id) => {
  const def = BUILTIN_MAPS.find((m) => m.id === id)!;
  const map = def.build();
  const first = prepareMap(map);
  const fresh = prepareMap(def.build());
  const m = new Match(first, { mode: 'horde', seed: 1 });
  m.add({ id: 'me', name: 'Yo', loadout: { primary: 'rifle', secondary: 'pistol' } });
  for (const b of first.world.boxes.filter((x) => x.pane)) first.world.breakPane(b.pane!);
  for (let i = 0; i < 60; i++) m.step(TICK);
  const next = prepareMap(map);
  const boxes = (p: typeof first) => p.world.boxes.map((b) => [b.cx, b.cz, b.y0, b.y1, !!b.vault, !!b.gone]);
  expect(boxes(next)).toEqual(boxes(fresh));
  expect(next.nav.mainNodes).toEqual(fresh.nav.mainNodes);
  expect([next.nav.shut, !!next.gates]).toEqual([null, !!fresh.gates]);
  expect(next.nav.nodes).toBe(first.nav.nodes);
});

function inRing(p: [number, number], ring: [number, number][]) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a, b] = [ring[i]!, ring[j]!];
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}
