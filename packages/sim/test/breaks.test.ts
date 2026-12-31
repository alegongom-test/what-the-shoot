import { BUILTIN_MAPS, loadMap } from '@wts/maps';
import { describe, expect, it } from 'vitest';
import { BLAST_HOLES, eyeAt, forwardOf, holeEdge, holeShape, inHole, HOLE, idleInput, Match, MEND, modeById, MOST_OPEN, prepareMap, Rng, rulesFor, THROUGH, TICK, World, type ModeId, type Player, type Vec3 } from '../src';
import { tower } from './tower';

const NONE = { getItem: () => null, setItem() {}, removeItem() {}, length: 0, key: () => null };
const loadout = { primary: 'rifle', secondary: 'pistol' };
const solidOnly = (b: { item?: number; pane?: string; fence?: unknown }) => b.item !== undefined || !!b.pane;
const usable = (w: World) => Array.from(w.breaks!.state.keys()).filter((c) => w.breaks!.canBreak(c));
const add = (a: Vec3, n: Vec3, k: number): Vec3 => ({ x: a.x + n.x * k, y: a.y + n.y * k, z: a.z + n.z * k });
const start = (mode: ModeId, breaks = 2, map = loadMap('warehouse', NONE)!) => {
  const m = new Match(prepareMap(map), { mode, seed: 3, rules: { breaks } });
  const p = m.add({ id: 'me', name: 'Yo', loadout });
  return { m, p, b: m.world.breaks! };
};
/** Stands somebody in front of a cell, looking at it. */
function face(m: Match, p: Player, cell: number, gap = 1) {
  const { at, n, thick } = m.world.breaks!.place(cell);
  Object.assign(p, add(at, n, thick / 2 + gap));
  p.y = at.y - (eyeAt(p).y - p.y);
  const e = eyeAt(p);
  p.yaw = Math.atan2(-(at.x - e.x), -(at.z - e.z));
  p.pitch = Math.atan2(at.y - e.y, Math.hypot(at.x - e.x, at.z - e.z));
}

describe('huecos en muros y suelos', () => {
  it('cada hueco tiene su tamaño y no se sale de su celda', () => {
    const sizes = new Set<number>();
    for (let c = 0; c < 5000; c++) {
      const { r, x, y } = holeShape(c);
      sizes.add(Math.round(r * 200));
      expect(r).toBeGreaterThanOrEqual(HOLE.least);
      expect(r).toBeLessThanOrEqual(HOLE.most);
      expect(inHole(c, 0, 0)).toBe(true);
      for (let a = 0; a < 6.28; a += 0.2) for (const v of [x + Math.cos(a) * holeEdge(c, a), y + Math.sin(a) * holeEdge(c, a)]) expect(Math.abs(v)).toBeLessThan(0.1501);
    }
    expect(sizes.size).toBeGreaterThan(8);
  });

  it.each(BUILTIN_MAPS.map((x) => [x.id, x] as const))('%s: solo pasa lo que entra y sale por un hueco', (_id, x) => {
    const w = new World(x.build().plan);
    w.allowBreaks(2);
    const b = w.breaks!;
    const all = usable(w);
    const rng = new Rng(5);
    expect(all.length).toBeGreaterThan(300);
    const open = new Set<number>();
    // Sueltos: los que están juntos se unen (ver más abajo).
    const near = (c: number) => { const p = b.panelOf(c); return [-1, 0, 1].flatMap((i) => [-1, 0, 1].map((j) => c + i + j * p.nx)); };
    for (let tries = 0; open.size < 200 && tries < 20_000; tries++) {
      const c = all[Math.floor(rng.next() * all.length)]!;
      if (!near(c).some((o) => open.has(o))) open.add(c);
    }
    for (const c of open) b.setCell(c, 2);
    let through = 0;
    let checked = 0;
    for (let k = 0; k < 400; k++) {
      const cell = k < 200 ? [...open][k % open.size]! : all[Math.floor(rng.next() * all.length)]!;
      const { at, n, thick } = b.place(cell);
      const side = k % 2 ? 1 : -1;
      const across: Vec3 = n.y ? { x: 1, y: 0, z: 0 } : { x: n.z, y: 0, z: -n.x };
      // Which way the cells of a wall are counted.
      const way = n.y ? 1 : Math.sign(across.x * b.panelOf(cell).box!.ux + across.z * b.panelOf(cell).box!.uz);
      const up: Vec3 = n.y ? { x: 0, y: 0, z: 1 } : { x: 0, y: 1, z: 0 };
      const h = holeShape(cell);
      const flat = (r: number, a: number) => [h.x + Math.cos(a) * r, h.y + Math.sin(a) * r] as const;
      const spot = (s: number, r: number, a: number) => add(add(add(at, n, s), across, flat(r, a)[0] * way), up, flat(r, a)[1]);
      // Clearly inside, clearly outside, and through the middle but too slanted.
      for (const [r0, r1] of [[0.03, 0.03], [h.r * 0.55, h.r * 0.45], [h.r * 1.25, h.r * 1.25], [0.02, h.r * 1.25]] as const) {
        const a = rng.next() * 6.28;
        const [from, to] = [spot((side * thick) / 2, r0, a), spot((-side * thick) / 2, r1, a + 0.4)];
        const l = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z);
        const d = { x: (to.x - from.x) / l, y: (to.y - from.y) / l, z: (to.z - from.z) / l };
        const hit = w.raycast(add(from, d, -0.03), d, l + 0.05, 'shot', solidOnly);
        const passes = open.has(cell) && Math.max(r0, r1) < h.r * 0.6;
        expect([inHole(cell, ...flat(r0, a)), inHole(cell, ...flat(r1, a + 0.4))]).toEqual([r0 < h.r * 0.6, r1 < h.r * 0.6]);
        checked++;
        through += +passes;
        expect(!hit, `celda ${cell} ${JSON.stringify(at)} r ${r0}→${r1}`).toBe(passes);
        expect(!w.raycast(add(from, d, -0.03), d, l + 0.05, 'throw', solidOnly), 'granadas').toBe(false);
      }
    }
    expect([checked, through >= 400]).toEqual([1600, true]);
  });

  it('los que se tocan forman un solo boquete, sin restos en medio', () => {
    const w = new World(loadMap('warehouse', NONE)!.plan);
    w.allowBreaks(2);
    const b = w.breaks!;
    const c = usable(w).find((k) => {
      const p = b.panelOf(k);
      return p.box && [1, p.nx, p.nx + 1].every((o) => b.canBreak(k + o) && b.panelOf(k + o) === p) && (k - p.base) % p.nx < p.nx - 1;
    })!;
    const p = b.panelOf(c);
    const box = p.box!;
    const [i, j] = [(c - p.base) % p.nx, Math.floor((c - p.base) / p.nx)];
    /** Qué parte del cuadrado entre los cuatro centros deja pasar un disparo recto. */
    const clear = (di0: number, di1: number, dj0: number, dj1: number) => {
      let [n, ok] = [0, 0];
      for (let x = di0; x <= di1; x += 0.05)
        for (let y = dj0; y <= dj1; y += 0.05) {
          const u = p.u0 + (i + 0.5 + x) * 0.3;
          const at = { x: box.cx + box.ux * u - box.uz * 0.4, y: p.v0 + (j + 0.5 + y) * 0.3, z: box.cz + box.uz * u + box.ux * 0.4 };
          n++;
          ok += +!w.raycast(at, { x: box.uz, y: 0, z: -box.ux }, 0.8, 'shot', solidOnly);
        }
      return ok / n;
    };
    b.setCell(c, 2);
    expect(clear(0.4, 0.6, 0, 0)).toBeLessThan(0.7);
    b.setCell(c + 1, 2);
    expect(clear(0, 1, 0, 0)).toBe(1);
    expect(clear(0.2, 0.8, 0.45, 0.55)).toBeLessThan(0.2);
    b.setCell(c + p.nx, 2);
    b.setCell(c + p.nx + 1, 2);
    expect(clear(0, 1, 0, 1)).toBe(1);
    // Y nadie pasa andando.
    const mid = { x: box.cx + box.ux * (p.u0 + (i + 1) * 0.3), z: box.cz + box.uz * (p.u0 + (i + 1) * 0.3) };
    expect(w.resolve(mid.x, mid.z, 0.45, 1.7).hit).toBe(true);
  });

  it('las rutas y los cuerpos no cambian', () => {
    const w = new World(tower().plan);
    w.allowBreaks(2);
    const floors = usable(w).filter((c) => !w.breaks!.panelOf(c).box);
    const { at } = w.breaks!.place(floors[100]!);
    const before = [w.groundHeight(at.x, at.z, at.y + 1), w.ceilingHeight(at.x, at.z, at.y - 1.5)];
    for (const c of floors) w.breaks!.setCell(c, 2);
    expect([w.groundHeight(at.x, at.z, at.y + 1), w.ceilingHeight(at.x, at.z, at.y - 1.5)]).toEqual(before);
  });

  it('se agrieta, se abre, y cada tramo tiene su máximo', () => {
    const { b } = start('ffa');
    const c = Array.from(b.state.keys()).find((k) => b.canBreak(k) && b.panelOf(k).box && b.panelOf(k).hp === 120 && b.stretchCells(b.stretchOf(k)).filter((x) => b.canBreak(x)).length > 8)!;
    expect(b.wear(c, 40)).toBeNull();
    expect(b.wear(c, 40)).toBe(1);
    expect(b.wear(c, 40)).toBe(2);
    const others = b.stretchCells(b.stretchOf(c)).filter((x) => b.canBreak(x));
    for (const x of others) for (let i = 0; i < 9; i++) b.wear(x, 100);
    expect(others.filter((x) => b.state[x] === 2)).toHaveLength(MOST_OPEN);
    expect(others.filter((x) => b.state[x] === 1)).toHaveLength(others.length - MOST_OPEN);
    // Another one that sees the list ends up with the same.
    const w = new World(loadMap('warehouse', NONE)!.plan);
    w.allowBreaks(2);
    w.breaks!.load(b.list());
    expect(w.breaks!.list()).toEqual(b.list());
    expect(b.mendStretch(b.stretchOf(c))).toHaveLength(others.length);
    expect(b.list().cells).toEqual([]);
  });

  it('las balas abren un tabique y luego pasan', () => {
    const { m, p, b } = start('practice');
    const c = usable(m.world).find((k) => {
      const q = b.panelOf(k);
      if (!q.box || q.hp !== 120 || Math.abs(b.place(k).at.y - 1.5) > 0.2) return false;
      face(m, p, k);
      return !m.world.raycast(eyeAt(p), forwardOf(p.yaw, p.pitch), 0.95, 'shot');
    })!;
    face(m, p, c);
    const at = { x: p.x, z: p.z };
    p.input = { ...idleInput(), yaw: p.yaw, pitch: p.pitch, fire: true, ads: true };
    let shots = 0;
    for (let i = 0; i < 240 && b.state[c] !== 2; i++) {
      m.step();
      Object.assign(p, at);
      shots += m.drain().filter((e) => e.type === 'shot').length;
    }
    expect(b.state[c]).toBe(2);
    expect(shots).toBeGreaterThan(3);
    expect(shots).toBeLessThan(14);
    face(m, p, c);
    expect(m.world.sees(eyeAt(p), add(eyeAt(p), forwardOf(p.yaw, p.pitch), 1 + b.place(c).thick + 0.1))).toBe(true);
  });

  it('una explosión abre unos cuantos por pared, y no la de la sala de al lado', () => {
    const { m, b } = start('ffa');
    const c = usable(m.world).find((k) => b.panelOf(k).box && b.panelOf(k).hp === 120)!;
    const { at, n, thick } = b.place(c);
    m.shatter(add(at, n, thick / 2 + 0.1), 5, 110);
    const by = new Map<number, number>();
    b.state.forEach((s, k) => s === 2 && by.set(b.panelOf(k).index, (by.get(b.panelOf(k).index) ?? 0) + 1));
    expect(by.get(b.panelOf(c).index)).toBeGreaterThan(0);
    for (const v of by.values()) expect(v).toBeLessThanOrEqual(BLAST_HOLES);
  });
});

describe('muebles y vallas', () => {
  it('dejan pasar más balas cuanto peor están, y siempre las mismas', () => {
    const { b } = start('ffa', 1);
    expect(b.panels).toHaveLength(0);
    const p = b.pieces.find((q) => !q.metal && q.item !== null)!;
    const rate = () => Array.from({ length: 4000 }, (_, i) => +b.lets(p, i * 7919)).reduce((x, y) => x + y, 0) / 4000;
    for (const s of [0, 1, 2] as const) {
      b.setPiece(p.index, s);
      expect(rate()).toBeCloseTo(THROUGH[s], 1);
    }
    const metal = b.pieces.find((q) => q.metal)!;
    b.setPiece(metal.index, 2);
    expect(b.lets(metal, 1)).toBe(false);
  });

  it('servidor y navegador obtienen lo mismo en mil disparos', () => {
    const map = loadMap('warehouse', NONE)!;
    const [real, copy] = [false, true].map((replica) => {
      const m = new Match(prepareMap(map), { mode: 'ffa', seed: 9, rules: { breaks: 2 }, replica });
      return { m, p: m.add({ id: 'me', name: 'Yo', loadout }) };
    }) as [ReturnType<typeof start>, ReturnType<typeof start>];
    const rng = new Rng(2);
    const { nav } = real.m.prepared;
    let differ = 0;
    let kept = 0;
    for (let i = 0; i < 1000; i++) {
      // What the server tells before the shot is all the copy knows.
      copy.m.world.breaks!.load(real.m.world.breaks!.list());
      const at = nav.nodes[nav.mainNodes[Math.floor(rng.next() * nav.mainNodes.length)]!]!;
      const [yaw, pitch] = [rng.next() * 6.28, (rng.next() - 0.6) * 0.6];
      const ends = [real, copy].map(({ m, p }) => {
        m.give(p, ['rifle']);
        Object.assign(p, { ...at, yaw, pitch, shots: i, cooldown: 0, swapping: 0, reloading: 0, bloom: 0, prevFire: false, vx: 0, vz: 0, vy: 0, ads: 0, alive: true, crouch: 0, grounded: true });
        m.drain();
        return m.predict(p, { ...idleInput(), yaw, pitch, fire: true }).find((e) => e.type === 'shot')!.traces[0]!;
      });
      if (JSON.stringify(ends[0]) !== JSON.stringify(ends[1])) differ++;
      if (real.m.world.breaks!.list().pieces.length) kept++;
      for (const q of real.m.world.breaks!.pieces) if (q.state < 1 && rng.next() < 0.01) real.m.world.breaks!.setPiece(q.index, 1);
    }
    expect(differ).toBe(0);
    expect(kept).toBeGreaterThan(500);
  });
});

describe('reparar', () => {
  const setup = (mode: ModeId) => {
    const s = start(mode);
    const { m, p, b } = s;
    const c = usable(m.world).find((k) => {
      if (!b.panelOf(k).box || Math.abs(b.place(k).at.y - 1.5) > 0.2) return false;
      face(m, p, k);
      return m.prepared.nav.reachable({ x: p.x, y: 0, z: p.z }) && !m.world.raycast(eyeAt(p), forwardOf(p.yaw, p.pitch), 0.95, 'shot');
    })!;
    b.setCell(c, 2);
    face(m, p, c);
    p.y = 0;
    p.grounded = true;
    const at = { x: p.x, z: p.z };
    const hold = (seconds: number, use = true) => {
      const events = [];
      for (let t = 0; t < seconds; t += TICK) {
        p.input = { ...idleInput(), yaw: p.yaw, pitch: p.pitch, use, fire: use };
        m.step();
        Object.assign(p, at, { health: 100 });
        events.push(...m.drain());
      }
      return events;
    };
    return { ...s, c, hold };
  };
  it('con el botón mantenido, haciendo ruido y sin disparar', () => {
    const { b, c, hold } = setup('practice');
    const early = hold(MEND.time - 0.2);
    expect(b.state[c]).toBe(2);
    expect(early.filter((e) => e.type === 'mend').length).toBeGreaterThan(3);
    expect(early.some((e) => e.type === 'shot')).toBe(false);
    hold(0.1, false);
    hold(1);
    expect(b.state[c], 'al soltar se empieza de nuevo').toBe(2);
    hold(0.1, false);
    hold(MEND.time + 0.1);
    expect(b.state[c]).toBe(0);
  });
  it('contra los no muertos cuesta puntos', () => {
    const { p, b, c, hold } = setup('horde');
    p.points = MEND.cost - 1;
    hold(MEND.time + 0.1);
    expect(b.state[c]).toBe(2);
    hold(0.1, false);
    p.points = 120;
    hold(MEND.time + 0.1);
    expect([b.state[c], p.points]).toEqual([0, 120 - MEND.cost]);
  });
  it('en Objetos no se ofrece', () => {
    expect(rulesFor(modeById('props')).some((r) => r.id === 'breaks')).toBe(false);
  });
});
