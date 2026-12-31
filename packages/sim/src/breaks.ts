import type { BoxCollider, Slab, Surface, Vec3, World } from './world';

/**
 * What a match can break. Two kinds of things, both a list of small numbers that a server can send:
 *
 * - Holes in walls and floors. Every wall and every floor has a fixed grid of cells, each with room
 *   for one hole; a cell is whole, cracked or open. Shots and sight go through the open ones, and
 *   those side by side become a single opening.
 *   Nobody walks or falls through, so paths never change.
 * - Pieces: furniture and stretches of fence. Whole, damaged or broken. They stay where they are, but
 *   stop fewer bullets.
 */
export const CELL = 0.3;
/** Smallest and biggest radius of a hole, more or less: its edge is ragged. */
export const HOLE = { least: 0.07, most: 0.127 } as const;
/** Cells on each side of a stretch, and how many of them may open. */
export const STRETCH = 5;
export const MOST_OPEN = 9;
/** Holes a blast opens at most in each wall. */
export const BLAST_HOLES = 5;
/** How wide the way between two holes side by side is, next to the smaller of them. */
export const NECK = 0.8;
/** From the middle of a cell to the closest corner, door, window or other wall. */
const CLEAR = 0.26;
const EDGE = 0.15;

export const TOUGH = { inner: 120, outer: 360, floor: 200, damaged: 150, broken: 300, fence: [80, 160] } as const;
/** How many bullets get through a piece, by its state, and what they lose. */
export const THROUGH = [0, 0.3, 0.7] as const;
export const WEAKER = 0.75;
/** Side of a stretch of fence. */
const POST = 1.5;

export type BreakState = 0 | 1 | 2;

/** The grid of one wall between two openings, or of a whole floor. */
export interface Panel {
  index: number;
  /** Its first cell in the list of all, and cells along and up (on a floor: along x and along z). */
  base: number;
  nx: number;
  ny: number;
  /** Where the grid starts: along the wall from the middle of its box, and height; on a floor, x and z. */
  u0: number;
  v0: number;
  hp: number;
  box: BoxCollider | null;
  /** On a floor: its top. The underside depends on the cell. */
  top: number;
  open: number;
}

export interface Piece {
  index: number;
  /** Boxes that belong to it. */
  boxes: BoxCollider[];
  /** Position in `World.things`, or the stretch of a fence. */
  item: number | null;
  fence: { edge: string; level: number; from: number; to: number } | null;
  at: Vec3;
  size: number;
  metal: boolean;
  surface: Surface;
  /** Damage to be damaged, and to be broken. */
  hp: readonly [number, number];
  state: BreakState;
  hurt: number;
}

const TAU = Math.PI * 2;
/** Every cell has its own hole: how big, and how far from the middle. It never gets out of the cell. */
export function holeShape(cell: number): { r: number; x: number; y: number; p: number } {
  const p = (((cell % 64) * 0.618034) % 1) * TAU;
  const k = ((cell % 61) * 0.7548777) % 1;
  // (Most are middling; a few, really small or really big.)
  const r = HOLE.least + (HOLE.most - HOLE.least) * (0.5 + 4 * (k - 0.5) ** 3);
  const off = Math.min(0.35 * r, CELL / 2 - 1.18 * r);
  const a = (((cell % 59) * 0.5698403) % 1) * TAU;
  return { r, x: Math.cos(a) * off, y: Math.sin(a) * off, p };
}
/** Where the edge of a hole is from its own centre, in that direction. The renderer has the same sums (see holes.ts there). */
export function holeEdge(cell: number, angle: number): number {
  const { r, p } = holeShape(cell);
  return r * (0.92 + 0.12 * Math.sin(2 * angle + 3 * p) + 0.08 * Math.sin(3 * angle + p) + 0.06 * Math.sin(5 * angle + 2 * p));
}
/** Whether a point of a cell, from its middle, falls in its hole. */
export function inHole(cell: number, u: number, v: number): boolean {
  const { x, y } = holeShape(cell);
  return Math.hypot(u - x, v - y) < holeEdge(cell, Math.atan2(v - y, u - x));
}

/**
 * The same, counting what has fallen between it and the open cells around. `next` tells which cell is
 * open so many along and up from this one, if it is.
 */
export function inOpening(cell: number, u: number, v: number, next: (i: number, j: number) => number | null): boolean {
  if (inHole(cell, u, v)) return true;
  const { r, x, y } = holeShape(cell);
  const [i, j] = [u > x ? 1 : -1, v > y ? 1 : -1];
  const [a, b] = [next(i, 0), next(0, j)];
  if (a !== null && b !== null && next(i, j) !== null) return true;
  const neck = (to: number | null, di: number, dj: number) => {
    if (to === null) return false;
    const h = holeShape(to);
    const [ex, ey] = [di * CELL + h.x - x, dj * CELL + h.y - y];
    const t = Math.max(0, Math.min(1, ((u - x) * ex + (v - y) * ey) / (ex * ex + ey * ey)));
    return Math.hypot(u - x - ex * t, v - y - ey * t) < NECK * Math.min(r, h.r);
  };
  return neck(a, i, 0) || neck(b, 0, j);
}

export class Breaks {
  readonly panels: Panel[] = [];
  readonly pieces: Piece[] = [];
  /** By cell. */
  state: Uint8Array<ArrayBuffer> = new Uint8Array(0);
  private usable = new Uint8Array(0);
  /** Underside of the floor at each cell. */
  private under = new Float32Array(0);
  private hurt = new Map<number, number>();
  /** Open cells of each stretch, by its first cell. */
  private opened = new Map<number, number>();
  private byItem = new Map<number, Piece>();
  private fences = new Map<string, Piece[]>();
  /** Things for the renderer to redraw since it last looked. */
  changes = 0;

  constructor(
    private world: World,
    /** Walls and floors too, not only furniture and fences. */
    readonly deep: boolean,
  ) {
    this.findPieces();
    if (deep) this.findPanels();
  }

  // ---------- what there is ----------
  private findPanels() {
    const { world } = this;
    const cells: { panel: Panel; ok: (ix: number, iy: number) => number | null }[] = [];
    let base = 0;
    const add = (p: Omit<Panel, 'index' | 'base' | 'open'>, ok: (p: Panel, u: number, v: number) => number | null) => {
      const panel: Panel = { ...p, index: this.panels.length, base, open: 0 };
      this.panels.push(panel);
      base += p.nx * p.ny;
      cells.push({ panel, ok: (ix, iy) => ok(panel, p.u0 + (ix + 0.5) * CELL, p.v0 + (iy + 0.5) * CELL) });
      return panel;
    };
    for (const b of world.boxes) {
      if (!b.wall) continue;
      const [lo, hi] = [Math.max(b.y0, b.wall.floor) + EDGE, b.y1 - EDGE];
      const [nx, ny] = [Math.floor((2 * b.hx - 2 * EDGE) / CELL + 1e-6), Math.floor((hi - lo) / CELL + 1e-6)];
      if (nx < 1 || ny < 1) continue;
      b.panel = add({ nx, ny, u0: (-nx * CELL) / 2, v0: (lo + hi - ny * CELL) / 2, hp: b.wall.outer ? TOUGH.outer : TOUGH.inner, box: b, top: 0 }, (_p, u, y) => (this.wallClear(b, u, y) ? 0 : null)).index;
    }
    for (const deck of new Set(world.slabs.map((s) => s.deck))) {
      if (deck === undefined) continue;
      const all = world.slabs.filter((s) => s.deck === deck);
      const floors = all.filter((s) => s.floor);
      if (!floors.length) continue;
      const min = (f: (s: Slab) => number) => Math.min(...floors.map(f));
      const [x0, x1, z0, z1] = [min((s) => s.minX), -min((s) => -s.maxX), min((s) => s.minZ), -min((s) => -s.maxZ)];
      const panel = add(
        { nx: Math.max(1, Math.ceil((x1 - x0) / CELL)), ny: Math.max(1, Math.ceil((z1 - z0) / CELL)), u0: x0, v0: z0, hp: TOUGH.floor, box: null, top: floors[0]!.y1 },
        (p, x, z) => this.floorClear(p, floors, all.filter((s) => !s.floor), x, z),
      );
      for (const s of all) s.panel = panel.index;
    }
    this.state = new Uint8Array(base);
    this.usable = new Uint8Array(base);
    this.under = new Float32Array(base);
    for (const { panel: p, ok } of cells)
      for (let iy = 0; iy < p.ny; iy++)
        for (let ix = 0; ix < p.nx; ix++) {
          const under = ok(ix, iy);
          if (under === null) continue;
          this.usable[p.base + iy * p.nx + ix] = 1;
          this.under[p.base + iy * p.nx + ix] = under;
        }
  }

  /** Nothing else of the building touches the wall there. */
  private wallClear(b: BoxCollider, u: number, y: number): boolean {
    const [x, z] = [b.cx + b.ux * u, b.cz + b.uz * u];
    if (this.world.structureNear(x, z, y - CLEAR, y + CLEAR, CLEAR, b)) return false;
    return ![1, -1].some((s) => {
      const [px, pz] = [x - b.uz * (b.hz + 0.05) * s, z + b.ux * (b.hz + 0.05) * s];
      return this.world.slabs.some((k) => k.y0 < y + CLEAR && k.y1 > y - CLEAR && this.world.inSlab(k, px, pz));
    });
  }
  /** Underside of the floor there, if there's floor all around, the same underneath, and no wall above or below. */
  private floorClear(p: Panel, floors: Slab[], roofs: Slab[], x: number, z: number): number | null {
    let under: number | null = null;
    for (let k = 0; k < 9; k++) {
      const [px, pz] = k ? [x + Math.cos((k * TAU) / 8) * CLEAR, z + Math.sin((k * TAU) / 8) * CLEAR] : [x, z];
      const f = floors.find((s) => this.world.inSlab(s, px, pz));
      if (!f) return null;
      const y = Math.min(f.y0, ...roofs.filter((s) => this.world.inSlab(s, px, pz)).map((s) => s.y0));
      if (under !== null && Math.abs(y - under) > 1e-3) return null;
      under = y;
    }
    return under !== null && !this.world.structureNear(x, z, under - 0.1, p.top + 0.1, CLEAR) ? under : null;
  }

  private findPieces() {
    const { world } = this;
    const add = (p: Omit<Piece, 'index' | 'state' | 'hurt'>) => {
      const piece: Piece = { ...p, index: this.pieces.length, state: 0, hurt: 0 };
      this.pieces.push(piece);
      return piece;
    };
    const owned = new Map<number, BoxCollider[]>();
    for (const b of world.boxes) if (b.item !== undefined) owned.set(b.item, [...(owned.get(b.item) ?? []), b]);
    for (const t of world.things) {
      const boxes = owned.get(t.index)?.filter((b) => b.shot && !b.loose);
      if (!boxes?.length || t.structure) continue;
      const { surface } = boxes[0]!;
      this.byItem.set(t.index, add({ boxes, item: t.index, fence: null, at: { x: t.x, y: t.y + t.h / 2, z: t.z }, size: Math.max(t.w, t.d, t.h), metal: surface === 'metal', surface, hp: [TOUGH.damaged, TOUGH.broken] }));
    }
    for (const b of world.boxes) {
      const f = b.fence;
      if (!f) continue;
      const list: Piece[] = this.fences.get(`${f.level}|${f.edge}`) ?? [];
      this.fences.set(`${f.level}|${f.edge}`, list);
      const n = Math.max(1, Math.round((f.to - f.from) / POST));
      for (let i = 0; i < n; i++) {
        const [from, to] = [f.from + ((f.to - f.from) * i) / n, f.from + ((f.to - f.from) * (i + 1)) / n];
        const u = (from + to) / 2 - f.origin;
        list.push(add({ boxes: [b], item: null, fence: { edge: f.edge, level: f.level, from, to }, at: { x: b.cx + b.ux * u, y: (b.y0 + f.top) / 2, z: b.cz + b.uz * u }, size: to - from, metal: false, surface: f.wood ? 'wood' : 'metal', hp: TOUGH.fence }));
      }
    }
  }

  /** The piece a box belongs to; of a fence, the stretch at that point. */
  pieceOf(b: BoxCollider | undefined, at: Vec3): Piece | null {
    if (!b) return null;
    if (b.fence) {
      const s = (at.x - b.cx) * b.ux + (at.z - b.cz) * b.uz + b.fence.origin;
      const mine = (this.fences.get(`${b.fence.level}|${b.fence.edge}`) ?? []).filter((p) => p.boxes[0] === b);
      return mine.find((p) => s <= p.fence!.to) ?? mine[mine.length - 1] ?? null;
    }
    return b.item === undefined ? null : (this.byItem.get(b.item) ?? null);
  }

  // ---------- holes ----------
  /** Where a point is in the grid of a panel, in cells. */
  coords(p: Panel, at: Vec3): [number, number] {
    const b = p.box;
    return b ? [((at.x - b.cx) * b.ux + (at.z - b.cz) * b.uz - p.u0) / CELL, (at.y - p.v0) / CELL] : [(at.x - p.u0) / CELL, (at.z - p.v0) / CELL];
  }
  /** The cell at a point of a panel. Null: there's none, or it can't break. */
  cellAt(panel: number, at: Vec3): number | null {
    const p = this.panels[panel]!;
    const [u, v] = this.coords(p, at);
    if (u < 0 || v < 0 || u >= p.nx || v >= p.ny) return null;
    const c = p.base + Math.floor(v) * p.nx + Math.floor(u);
    return this.usable[c] ? c : null;
  }
  /** The open cell whose hole a point falls in. */
  private holeAt(p: Panel, at: Vec3): number | null {
    return this.openAt(p, ...this.coords(p, at));
  }
  /** The same, by its place in the grid. */
  openAt(p: Panel, u: number, v: number): number | null {
    if (u < 0 || v < 0 || u >= p.nx || v >= p.ny) return null;
    const c = p.base + Math.floor(v) * p.nx + Math.floor(u);
    if (this.state[c] !== 2) return null;
    return inOpening(c, ((u % 1) - 0.5) * CELL, ((v % 1) - 0.5) * CELL, (i, j) => this.nextOpen(c, i, j)) ? c : null;
  }
  /** The cell so many along and up from another, if it's open. */
  nextOpen(cell: number, i: number, j: number): number | null {
    const p = this.panelOf(cell);
    const k = cell - p.base;
    const [x, y] = [(k % p.nx) + i, Math.floor(k / p.nx) + j];
    const c = p.base + y * p.nx + x;
    return x >= 0 && y >= 0 && x < p.nx && y < p.ny && this.state[c] === 2 ? c : null;
  }
  /** Whether two cells are the same or touch each other. */
  private together(p: Panel, a: number, b: number): boolean {
    const [i, j] = [a - p.base, b - p.base];
    return Math.abs((i % p.nx) - (j % p.nx)) <= 1 && Math.abs(Math.floor(i / p.nx) - Math.floor(j / p.nx)) <= 1;
  }
  /** Whether a ray that gets to a wall gets out at the other side: in and out through the same opening. */
  crossesWall(panel: number, o: Vec3, d: Vec3): boolean {
    const p = this.panels[panel]!;
    if (!p.open) return false;
    const b = p.box!;
    const oz = -(o.x - b.cx) * b.uz + (o.z - b.cz) * b.ux;
    const dz = -d.x * b.uz + d.z * b.ux;
    if (Math.abs(dz) < 1e-6) return false;
    const at = (t: number) => this.holeAt(p, { x: o.x + d.x * t, y: o.y + d.y * t, z: o.z + d.z * t });
    const c = at((b.hz - oz) / dz);
    const e = c === null ? null : at((-b.hz - oz) / dz);
    return e !== null && (c === e || (this.together(p, c!, e) && at(-oz / dz) !== null));
  }
  crossesFloor(panel: number, o: Vec3, d: Vec3): boolean {
    const p = this.panels[panel]!;
    if (!p.open) return false;
    const at = (y: number) => this.holeAt(p, { x: o.x + (d.x * (y - o.y)) / d.y, y, z: o.z + (d.z * (y - o.y)) / d.y });
    const c = at(p.top);
    const e = c === null ? null : at(this.under[c]!);
    return e !== null && (c === e || (this.together(p, c!, e) && at((p.top + this.under[c!]!) / 2) !== null));
  }

  panelOf(cell: number): Panel {
    let [lo, hi] = [0, this.panels.length - 1];
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this.panels[mid]!.base <= cell) lo = mid;
      else hi = mid - 1;
    }
    return this.panels[lo]!;
  }
  /** First cell of the stretch a cell is in. */
  stretchOf(cell: number): number {
    const p = this.panelOf(cell);
    const k = cell - p.base;
    const down = (n: number) => n - (n % STRETCH);
    return p.base + down(Math.floor(k / p.nx)) * p.nx + down(k % p.nx);
  }
  stretchCells(first: number): number[] {
    const p = this.panelOf(first);
    const k = first - p.base;
    const [ix, iy] = [k % p.nx, Math.floor(k / p.nx)];
    const out: number[] = [];
    for (let y = iy; y < Math.min(p.ny, iy + STRETCH); y++) for (let x = ix; x < Math.min(p.nx, ix + STRETCH); x++) out.push(p.base + y * p.nx + x);
    return out;
  }
  /** The middle of a cell halfway through, the way out of it, and how thick it is. */
  place(cell: number): { at: Vec3; n: Vec3; thick: number } {
    const p = this.panelOf(cell);
    const k = cell - p.base;
    const [u, v] = [p.u0 + ((k % p.nx) + 0.5) * CELL, p.v0 + (Math.floor(k / p.nx) + 0.5) * CELL];
    const b = p.box;
    if (b) return { at: { x: b.cx + b.ux * u, y: v, z: b.cz + b.uz * u }, n: { x: -b.uz, y: 0, z: b.ux }, thick: b.hz * 2 };
    const under = this.under[cell]!;
    return { at: { x: u, y: (p.top + under) / 2, z: v }, n: { x: 0, y: 1, z: 0 }, thick: p.top - under };
  }
  /** The stretch at a point, or the closest one, if something in it is broken. */
  brokenStretch(panel: number, at: Vec3): number | null {
    const p = this.panels[panel]!;
    const [u, v] = this.coords(p, at);
    const k = (n: number, most: number) => Math.min(most - 1, Math.max(0, Math.floor(n)));
    const s = this.stretchOf(p.base + k(v, p.ny) * p.nx + k(u, p.nx));
    return this.stretchCells(s).some((c) => this.state[c]) ? s : null;
  }
  /** Whole again. Returns the cells that change. */
  mendStretch(first: number): number[] {
    const cells = this.stretchCells(first);
    const out = cells.filter((c) => this.state[c]);
    for (const c of cells) {
      this.setCell(c, 0);
      this.hurt.delete(c);
    }
    return out;
  }
  /** Cells of every wall and floor closest to a blast, up to `most` in each, with how far they are. */
  closest(at: Vec3, reach: number, most: number): { cell: number; d: number; on: Vec3 }[] {
    const out: { cell: number; d: number; on: Vec3 }[] = [];
    for (const p of this.panels) {
      const b = p.box;
      if (b) {
        const lz = -(at.x - b.cx) * b.uz + (at.z - b.cz) * b.ux;
        if (Math.abs(lz) - b.hz > reach || Math.hypot(at.x - b.cx, at.z - b.cz) > b.r + reach || at.y < b.y0 - reach || at.y > b.y1 + reach) continue;
      } else if (Math.abs(at.y - p.top) > reach + 0.5) continue;
      const [u, v] = this.coords(p, at);
      const k = reach / CELL;
      const found: { cell: number; d: number; on: Vec3 }[] = [];
      for (let iy = Math.max(0, Math.floor(v - k)); iy <= Math.min(p.ny - 1, v + k); iy++)
        for (let ix = Math.max(0, Math.floor(u - k)); ix <= Math.min(p.nx - 1, u + k); ix++) {
          const cell = p.base + iy * p.nx + ix;
          if (!this.usable[cell] || this.state[cell] === 2) continue;
          const { at: c, n, thick } = this.place(cell);
          // The side it comes from.
          const s = Math.sign((at.x - c.x) * n.x + (at.y - c.y) * n.y + (at.z - c.z) * n.z) * (thick / 2 + 0.01);
          const on = { x: c.x + n.x * s, y: c.y + n.y * s, z: c.z + n.z * s };
          const d = Math.hypot(at.x - on.x, at.y - on.y, at.z - on.z);
          if (d < reach) found.push({ cell, d, on });
        }
      out.push(...found.sort((x, y) => x.d - y.d).slice(0, most));
    }
    return out;
  }
  canBreak(cell: number) {
    return !!this.usable[cell];
  }

  /** Damages a cell. Returns its new state, or null if it's as it was. */
  wear(cell: number, damage: number): BreakState | null {
    if (!this.usable[cell] || this.state[cell] === 2) return null;
    const { hp } = this.panelOf(cell);
    const hurt = (this.hurt.get(cell) ?? 0) + damage;
    this.hurt.set(cell, hurt);
    const next = hurt >= hp && (this.opened.get(this.stretchOf(cell)) ?? 0) < MOST_OPEN ? 2 : hurt >= hp / 2 ? 1 : 0;
    if (next <= this.state[cell]!) return null;
    this.setCell(cell, next);
    return next;
  }
  setCell(cell: number, state: BreakState) {
    if (!this.usable[cell] || state === this.state[cell]) return;
    const by = +(state === 2) - +(this.state[cell] === 2);
    const s = this.stretchOf(cell);
    this.state[cell] = state;
    this.opened.set(s, (this.opened.get(s) ?? 0) + by);
    this.panelOf(cell).open += by;
    if (!state) this.hurt.delete(cell);
    this.changes++;
  }

  // ---------- pieces ----------
  wearPiece(p: Piece, damage: number): BreakState | null {
    if (p.state === 2) return null;
    p.hurt += damage;
    const next = p.hurt >= p.hp[1] ? 2 : p.hurt >= p.hp[0] ? 1 : 0;
    if (next <= p.state) return null;
    this.setPiece(p.index, next);
    return next;
  }
  setPiece(index: number, state: BreakState) {
    const p = this.pieces[index];
    if (!p || p.state === state) return;
    p.state = state;
    if (!state) p.hurt = 0;
    this.changes++;
  }
  /** Whether a bullet gets through a piece. It comes out of the shot and the piece, so that everybody gets the same. */
  lets(p: Piece, shot: number): boolean {
    return !p.metal && chance(shot, p.index) < THROUGH[p.state];
  }

  // ---------- the network ----------
  /** Everything that isn't as it was, as numbers: four times the cell plus its state, and the same for pieces. */
  list(): { cells: number[]; pieces: number[] } {
    const cells: number[] = [];
    this.state.forEach((s, c) => s && cells.push(c * 4 + s));
    return { cells, pieces: this.pieces.filter((p) => p.state).map((p) => p.index * 4 + p.state) };
  }
  load({ cells, pieces }: { cells: readonly number[]; pieces: readonly number[] }) {
    for (const c of cells) this.setCell(c >> 2, (c & 3) as BreakState);
    for (const p of pieces) this.setPiece(p >> 2, (p & 3) as BreakState);
  }
}

/** 0…1, always the same for the same two numbers. */
export function chance(a: number, b: number): number {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x7f4a7c15, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 2 ** 32;
}
