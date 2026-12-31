import {
  allLevelViews, floorTypeById, isLowWall, isOutdoor, isStair, levelIndex, nodeMap, stairRing, stairsOf, stairUp, wallLength, wallPoint, wallSamples, wallTangent,
  type FurnitureItem, type LevelId, type PlanContent, type Room, type Vec2, type WallKind,
} from '@wts/core';
import { liftRing, type GameMap, type Lift } from '@wts/maps';
import { TEAM_COLORS } from '@wts/render';
import type { Sel } from './ops';
import { picture } from './thumbs';

/** Plan ↔ screen. `s`: pixels per metre; (x, y): where the origin of the plan is on screen. */
export interface Viewport {
  s: number;
  x: number;
  y: number;
}
export const toScreen = (v: Viewport, p: Vec2): Vec2 => [v.x + p[0] * v.s, v.y - p[1] * v.s];
export const toPlan = (v: Viewport, x: number, y: number): Vec2 => [(x - v.x) / v.s, (v.y - y) / v.s];

export const PICKUP_LOOK = { weapon: ['#ffc247', 'Arma'], health: ['#3ddc84', 'Botiquín'], armor: ['#58b4ff', 'Blindaje'], ammo: ['#c9a27a', 'Munición'] } as const;
const ACCENT = '#ffc247';
export const GATE_INK = '#e0a21c';
export const DEPOT_INK = '#5f7a42';
const INK: Record<WallKind, string> = {
  wall: '#dfe6ec', parapet: '#b9b4aa', railing: '#8f9aa5', glass: '#7cc4ea', fence: '#b58a5f', hedge: '#5f9a47', 'brick-wall': '#c06a4c', 'stone-wall': '#a79c8d', picket: '#e8e4da', mesh: '#7fa58a', reed: '#c4a45e', 'glass-wall': '#9fd8f5', 'armor-glass': '#5f9fb8',
};

/** What's being drawn or placed right now. */
export interface Ghost {
  walls?: { a: Vec2; b: Vec2; kind: WallKind; thickness: number }[];
  furniture?: FurnitureItem | null;
  lift?: Lift;
  opening?: { edgeId: string; offset: number; width: number; ok: boolean } | null;
  point?: Vec2 | null;
  spot?: { p: Vec2; color: string } | null;
  /** Ground being drawn: its points so far, and what they'd make. */
  relief?: { points: Vec2[]; ring: Vec2[] | null };
}

/** Outline of a stretch of wall, following its curve. */
export function band(a: Vec2, b: Vec2, sagitta: number | undefined, half: number, t0 = 0, t1 = Infinity): Vec2[] {
  const len = wallLength(a, b, sagitta);
  const [lo, hi] = [Math.max(0, t0), Math.min(len, t1)];
  const ts = [lo, ...wallSamples(a, b, sagitta).filter((t) => t > lo + 1e-9 && t < hi - 1e-9), hi];
  return [...ts.map((t) => wallPoint(a, b, sagitta, t, half)), ...ts.map((t) => wallPoint(a, b, sagitta, t, -half)).reverse()];
}

const alpha = (hex: string, a: number) => `${hex}${Math.round(a * 255).toString(16).padStart(2, '0')}`;

export function draw(ctx: CanvasRenderingContext2D, W: number, H: number, v: Viewport, map: GameMap, level: LevelId, c: PlanContent, sel: Sel | null, hover: Sel | null, ghost: Ghost, showNodes: boolean, zones: ReadonlyMap<string, string> | null = null) {
  const X = (p: Vec2) => v.x + p[0] * v.s;
  const Y = (p: Vec2) => v.y - p[1] * v.s;
  const path = (pts: Vec2[]) => {
    ctx.beginPath();
    pts.forEach((p, i) => ctx[i ? 'lineTo' : 'moveTo'](X(p), Y(p)));
    ctx.closePath();
  };
  const is = (s: Sel | null, kind: Sel['kind'], id: string) => s?.kind === kind && s.id === id;
  ctx.clearRect(0, 0, W, H);

  // Grid: one line per metre, stronger every five.
  const step = v.s >= 14 ? 1 : 5;
  const [x0, y1] = toPlan(v, 0, 0);
  const [x1, y0] = toPlan(v, W, H);
  ctx.lineWidth = 1;
  for (const strong of [false, true]) {
    ctx.beginPath();
    for (let x = Math.ceil(x0 / step) * step; x <= x1; x += step) if ((Math.round(x) % 5 === 0) === strong) (ctx.moveTo(Math.round(X([x, 0])) + 0.5, 0), ctx.lineTo(Math.round(X([x, 0])) + 0.5, H));
    for (let y = Math.ceil(y0 / step) * step; y <= y1; y += step) if ((Math.round(y) % 5 === 0) === strong) (ctx.moveTo(0, Math.round(Y([0, y])) + 0.5), ctx.lineTo(W, Math.round(Y([0, y])) + 0.5));
    ctx.strokeStyle = strong ? '#27313a' : '#1b2229';
    ctx.stroke();
  }

  // The floor below, faint, and the openings where its stairs arrive.
  const i = levelIndex(map.plan, level);
  const below = i > 0 ? allLevelViews(map.plan)[i - 1]!.content : null;
  if (below) {
    const pos = nodeMap(below.walls);
    ctx.fillStyle = '#2a343d';
    for (const e of below.walls.edges) (path(band(pos.get(e.a)!, pos.get(e.b)!, e.sagitta, e.thickness / 2)), ctx.fill());
  }

  // Rooms.
  for (const r of c.rooms) {
    path(r.polygon);
    const hollow = r.kind === 'void' && i > 0;
    const zone = zones?.get(r.id);
    ctx.fillStyle = hollow ? '#12171cd0' : zone ? alpha(zone, 0.4) : alpha(floorColor(r), 0.34);
    ctx.fill();
    if (hollow) {
      ctx.strokeStyle = '#ff7a5c';
      ctx.setLineDash([5, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    if (is(sel, 'room', r.id) || is(hover, 'room', r.id)) {
      ctx.fillStyle = alpha(ACCENT, is(sel, 'room', r.id) ? 0.16 : 0.06);
      ctx.fill();
    }
  }
  // Hollows, mounds and water.
  for (const r of c.relief ?? []) {
    path(r.ring);
    ctx.fillStyle = r.water && r.height < 0 ? '#4b9ab080' : r.height < 0 ? '#1a120a70' : '#e8d9a045';
    ctx.fill();
    const on = is(sel, 'relief', r.id);
    ctx.strokeStyle = on ? ACCENT : is(hover, 'relief', r.id) ? '#ffe0a0' : r.water && r.height < 0 ? '#6fc3da' : r.height < 0 ? '#a98f6c' : '#d9c98a';
    ctx.lineWidth = on ? 2.5 : 1.5;
    ctx.stroke();
    const [p, q] = [r.ring[0]!, r.ring[Math.floor(r.ring.length / 2)]!];
    if (v.s > 14) text(ctx, `${r.height > 0 ? '+' : '−'}${Math.abs(r.height).toFixed(1)} m`, (X(p) + X(q)) / 2, (Y(p) + Y(q)) / 2 + 14, '#ffffffc0', 11);
  }
  if (below)
    for (const f of stairsOf(below)) {
      path(stairRing(f));
      ctx.fillStyle = '#12171cd0';
      ctx.fill();
      ctx.strokeStyle = '#ff7a5c';
      ctx.setLineDash([5, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
      arrow(ctx, toScreen(v, [f.position[0], f.position[1]]), stairUp(f), (f.size.d * v.s) / 3, '#ff7a5c');
    }

  // Walls.
  const pos = nodeMap(c.walls);
  for (const low of [true, false])
    for (const e of c.walls.edges) {
      if (isLowWall(e.kind) !== low) continue;
      const [a, b] = [pos.get(e.a)!, pos.get(e.b)!];
      const on = is(sel, 'wall', e.id);
      path(band(a, b, e.sagitta, Math.max(e.thickness / 2, 1.4 / v.s)));
      ctx.fillStyle = on ? ACCENT : INK[e.kind ?? 'wall'];
      ctx.fill();
      if (!low)
        for (const p of [a, b]) {
          ctx.beginPath();
          ctx.arc(X(p), Y(p), (e.thickness / 2) * v.s, 0, 7);
          ctx.fill();
        }
      if (is(hover, 'wall', e.id) && !on) {
        ctx.strokeStyle = ACCENT;
        ctx.lineWidth = 1.5;
        path(band(a, b, e.sagitta, Math.max(e.thickness / 2, 1.4 / v.s)));
        ctx.stroke();
      }
    }

  // Doors and windows.
  const edges = new Map(c.walls.edges.map((e) => [e.id, e]));
  const opening = (edgeId: string, offset: number, width: number, kind: string, ink: string) => {
    const e = edges.get(edgeId);
    if (!e) return;
    const [a, b] = [pos.get(e.a)!, pos.get(e.b)!];
    path(band(a, b, e.sagitta, e.thickness / 2 + 0.01, offset - width / 2, offset + width / 2));
    ctx.fillStyle = kind === 'window' ? '#2d5a75' : '#1b2229';
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    if (kind !== 'window' && width < 1.3) {
      const p = wallPoint(a, b, e.sagitta, offset - width / 2);
      const t = wallTangent(a, b, e.sagitta, offset);
      const ang = -Math.atan2(t[1], t[0]);
      ctx.beginPath();
      ctx.moveTo(X(p), Y(p));
      ctx.arc(X(p), Y(p), width * v.s, ang - Math.PI / 2, ang);
      ctx.closePath();
      ctx.globalAlpha = 0.6;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  };
  for (const o of c.openings) opening(o.edgeId, o.offset, o.width, o.kind, is(sel, 'opening', o.id) ? ACCENT : is(hover, 'opening', o.id) ? '#ffe0a0' : o.kind === 'window' ? '#7cc4ea' : '#8f9aa5');

  // Furniture, from the bottom up.
  const piece = (f: FurnitureItem, look: 'on' | 'hover' | 'ghost' | null) => {
    const [w, d] = [f.size.w * v.s, f.size.d * v.s];
    ctx.save();
    ctx.translate(v.x + f.position[0] * v.s, v.y - f.position[1] * v.s);
    ctx.rotate(-f.rotationY);
    if (look === 'ghost') ctx.globalAlpha = 0.7;
    const img = picture(f.catalogId, 'top', f.color);
    if (img) ctx.drawImage(img, -w / 2, -d / 2, w, d);
    else {
      ctx.fillStyle = f.color ?? '#7b8794';
      ctx.fillRect(-w / 2, -d / 2, w, d);
    }
    if (look) {
      ctx.strokeStyle = ACCENT;
      ctx.lineWidth = look === 'hover' ? 1 : 2;
      ctx.strokeRect(-w / 2 - 1, -d / 2 - 1, w + 2, d + 2);
    }
    ctx.restore();
    if (isStair(f)) arrow(ctx, toScreen(v, [f.position[0], f.position[1]]), stairUp(f), d / 3, '#ffffff');
  };
  for (const f of [...c.furniture].sort((a, b) => a.position[2] + a.size.h - b.position[2] - b.size.h)) piece(f, is(sel, 'furniture', f.id) ? 'on' : is(hover, 'furniture', f.id) ? 'hover' : null);

  // Lights.
  for (const l of c.lights) {
    const p: Vec2 = [l.position[0], l.position[1]];
    const g = ctx.createRadialGradient(X(p), Y(p), 0, X(p), Y(p), 26);
    g.addColorStop(0, alpha(l.color, l.on ? 0.55 : 0.1));
    g.addColorStop(1, alpha(l.color, 0));
    ctx.fillStyle = g;
    ctx.fillRect(X(p) - 26, Y(p) - 26, 52, 52);
    disc(ctx, X(p), Y(p), 6, l.on ? l.color : '#59636d', is(sel, 'light', l.id) ? ACCENT : is(hover, 'light', l.id) ? '#ffe0a0' : '#12171c');
  }

  // Names of the rooms.
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (v.s > 18)
    for (const r of c.rooms) {
      const xs = r.polygon.map((p) => p[0]);
      const ys = r.polygon.map((p) => p[1]);
      if ((Math.max(...xs) - Math.min(...xs)) * v.s < 70) continue;
      const at: Vec2 = [(Math.max(...xs) + Math.min(...xs)) / 2, (Math.max(...ys) + Math.min(...ys)) / 2];
      text(ctx, r.name, X(at), Y(at), '#ffffffb0', 12);
    }

  // Spawns, pickups and zones of this floor.
  for (const z of map.zones) {
    if (z.level !== level) continue;
    const on = is(sel, 'zones', z.id);
    ctx.beginPath();
    ctx.arc(X(z.p), Y(z.p), z.r * v.s, 0, 7);
    ctx.fillStyle = '#c38bff26';
    ctx.fill();
    ctx.strokeStyle = on ? ACCENT : '#c38bff';
    ctx.lineWidth = on || is(hover, 'zones', z.id) ? 3 : 1.5;
    ctx.stroke();
    text(ctx, 'Zona', X(z.p), Y(z.p), '#e2cbff', 12, true);
  }
  for (const l of [...map.lifts, ...(ghost.lift ? [ghost.lift] : [])]) {
    const on = l === ghost.lift || is(sel, 'lifts', l.id);
    const ring = liftRing(l);
    path(ring);
    ctx.fillStyle = '#6fb7e055';
    ctx.fill();
    ctx.strokeStyle = on ? ACCENT : is(hover, 'lifts', l.id) ? '#ffe0a0' : '#6fb7e0';
    ctx.lineWidth = on ? 3 : 2;
    ctx.stroke();
    // The doors.
    ctx.beginPath();
    ctx.moveTo(X(ring[0]!), Y(ring[0]!));
    ctx.lineTo(X(ring[1]!), Y(ring[1]!));
    ctx.lineWidth = 6;
    ctx.stroke();
    text(ctx, 'Ascensor', X(l.p), Y(l.p), '#d6efff', 11, true);
  }
  for (const s of map.spawns) {
    if (s.level !== level) continue;
    const color = s.team ? TEAM_COLORS[s.team] : '#f4f7f9';
    const [x, y] = [X(s.p), Y(s.p)];
    const ang = -Math.PI / 2 - s.yaw;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.arc(x, y, 26, ang - 0.5, ang + 0.5);
    ctx.closePath();
    ctx.fillStyle = alpha(color, 0.35);
    ctx.fill();
    disc(ctx, x, y, 8, color, is(sel, 'spawns', s.id) ? ACCENT : is(hover, 'spawns', s.id) ? '#ffe0a0' : '#12171c');
  }
  // Doors to pay for: a shutter over the way through, with what it says.
  for (const g of map.gates) {
    if (g.level !== level) continue;
    const on = is(sel, 'gates', g.id);
    const [x, y] = [X(g.p), Y(g.p)];
    ctx.fillStyle = GATE_INK;
    ctx.fillRect(x - 9, y - 9, 18, 18);
    ctx.fillStyle = '#12171c';
    for (const k of [-5, -1, 3]) ctx.fillRect(x - 6, y + k, 12, 2);
    ctx.strokeStyle = on ? '#ffffff' : is(hover, 'gates', g.id) ? '#ffe0a0' : '#12171c';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(x - 9, y - 9, 18, 18);
    if (on || v.s > 18) text(ctx, `${g.name} · ${g.price}`, x, y - 19, '#ffe2a0', 12, true);
  }
  if (map.depot && map.depot.level === level) {
    const [x, y] = [X(map.depot.p), Y(map.depot.p)];
    ctx.fillStyle = DEPOT_INK;
    ctx.fillRect(x - 13, y - 8, 26, 16);
    ctx.fillStyle = '#f0f3ea';
    ctx.fillRect(x - 5, y - 1.5, 10, 3);
    ctx.fillRect(x - 1.5, y - 5, 3, 10);
    ctx.strokeStyle = is(sel, 'depot', 'depot') ? ACCENT : is(hover, 'depot', 'depot') ? '#ffe0a0' : '#12171c';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(x - 13, y - 8, 26, 16);
    if (v.s > 18) text(ctx, 'Refuerzos', x, y + 18, '#cdeba8', 12, true);
  }
  for (const u of map.pickups) {
    if (u.level !== level) continue;
    const [x, y] = [X(u.p), Y(u.p)];
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = PICKUP_LOOK[u.kind][0];
    ctx.strokeStyle = is(sel, 'pickups', u.id) ? '#ffffff' : is(hover, 'pickups', u.id) ? '#ffe0a0' : '#12171c';
    ctx.lineWidth = 2.5;
    ctx.fillRect(-7, -7, 14, 14);
    ctx.strokeRect(-7, -7, 14, 14);
    ctx.restore();
  }

  // Handles of the selected thing.
  if (showNodes)
    for (const n of c.walls.nodes) {
      const on = is(sel, 'node', n.id);
      disc(ctx, X(n.p), Y(n.p), on ? 6 : 3.5, on ? ACCENT : '#12171c', on || is(hover, 'node', n.id) ? ACCENT : '#9aa8b5');
    }
  for (const h of handles(v, map, c, sel)) {
    if (h.from) {
      ctx.beginPath();
      ctx.moveTo(...h.from);
      ctx.lineTo(...h.at);
      ctx.strokeStyle = ACCENT;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    disc(ctx, h.at[0], h.at[1], 7, '#12171c', ACCENT);
  }

  // What's about to be placed.
  if (ghost.walls)
    for (const w of ghost.walls) {
      path(band(w.a, w.b, undefined, Math.max(w.thickness / 2, 1.5 / v.s)));
      ctx.fillStyle = alpha(ACCENT, 0.75);
      ctx.fill();
      const l = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]);
      if (l > 0.05) text(ctx, `${l.toFixed(2)} m`, (X(w.a) + X(w.b)) / 2, (Y(w.a) + Y(w.b)) / 2 - 14, '#fff', 13, true);
    }
  if (ghost.relief) {
    const { points, ring } = ghost.relief;
    if (ring) (path(ring), (ctx.fillStyle = alpha(ACCENT, 0.2)), ctx.fill());
    ctx.beginPath();
    points.forEach((p, k) => ctx[k ? 'lineTo' : 'moveTo'](X(p), Y(p)));
    ctx.strokeStyle = ACCENT;
    ctx.lineWidth = 2;
    ctx.stroke();
    for (const p of points) disc(ctx, X(p), Y(p), 4, '#12171c', ACCENT);
  }
  if (ghost.opening) opening(ghost.opening.edgeId, ghost.opening.offset, ghost.opening.width, 'door', ghost.opening.ok ? ACCENT : '#ff5a4d');
  if (ghost.furniture) piece(ghost.furniture, 'ghost');
  if (ghost.spot) disc(ctx, X(ghost.spot.p), Y(ghost.spot.p), 8, alpha(ghost.spot.color, 0.7), ACCENT);
  if (ghost.point) disc(ctx, X(ghost.point), Y(ghost.point), 4, ACCENT, '#12171c');
}

export interface Handle {
  kind: 'rotate' | 'bend' | 'radius' | 'corner';
  /** Which corner. */
  i?: number;
  at: Vec2;
  from?: Vec2;
}
/** Grips of the selection, in screen pixels. */
export function handles(v: Viewport, map: GameMap, c: PlanContent, sel: Sel | null): Handle[] {
  if (sel?.kind === 'furniture') {
    const f = c.furniture.find((x) => x.id === sel.id);
    if (!f) return [];
    const dir: Vec2 = [-Math.sin(f.rotationY), Math.cos(f.rotationY)];
    const from = toScreen(v, [f.position[0] + (dir[0] * f.size.d) / 2, f.position[1] + (dir[1] * f.size.d) / 2]);
    return [{ kind: 'rotate', from, at: [from[0] + dir[0] * 24, from[1] - dir[1] * 24] }];
  }
  if (sel?.kind === 'lifts') {
    const l = map.lifts.find((x) => x.id === sel.id);
    if (!l) return [];
    const dir: Vec2 = [-Math.sin(l.rot), Math.cos(l.rot)];
    const from = toScreen(v, [l.p[0] + (dir[0] * l.d) / 2, l.p[1] + (dir[1] * l.d) / 2]);
    return [{ kind: 'rotate', from, at: [from[0] + dir[0] * 24, from[1] - dir[1] * 24] }];
  }
  if (sel?.kind === 'spawns') {
    const s = map.spawns.find((x) => x.id === sel.id);
    if (!s) return [];
    const from = toScreen(v, s.p);
    return [{ kind: 'rotate', from, at: [from[0] - Math.sin(s.yaw) * 38, from[1] - Math.cos(s.yaw) * 38] }];
  }
  if (sel?.kind === 'zones') {
    const z = map.zones.find((x) => x.id === sel.id);
    return z ? [{ kind: 'radius', at: toScreen(v, [z.p[0] + z.r, z.p[1]]) }] : [];
  }
  if (sel?.kind === 'relief') return c.relief?.find((x) => x.id === sel.id)?.ring.map((p, i) => ({ kind: 'corner', i, at: toScreen(v, p) })) ?? [];
  if (sel?.kind === 'wall') {
    const e = c.walls.edges.find((x) => x.id === sel.id);
    const pos = nodeMap(c.walls);
    if (!e) return [];
    const [a, b] = [pos.get(e.a)!, pos.get(e.b)!];
    return [{ kind: 'bend', at: toScreen(v, wallPoint(a, b, e.sagitta, wallLength(a, b, e.sagitta) / 2)) }];
  }
  return [];
}

function floorColor(r: Room): string {
  const id = r.floorMaterial?.id ?? (r.kind === 'patio' ? 'grass' : r.kind === 'terrace' ? 'outdoor-tile' : undefined);
  return r.floorMaterial?.color ?? floorTypeById(id)?.color ?? (isOutdoor(r) ? '#5f8a3e' : '#8b98a5');
}
function disc(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string, stroke: string) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, 7);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = stroke;
  ctx.stroke();
}
function text(ctx: CanvasRenderingContext2D, t: string, x: number, y: number, color: string, size: number, bold = false) {
  ctx.font = `${bold ? 700 : 500} ${size}px 'Segoe UI', system-ui, sans-serif`;
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#12171cb0';
  ctx.strokeText(t, x, y);
  ctx.fillStyle = color;
  ctx.fillText(t, x, y);
}
function arrow(ctx: CanvasRenderingContext2D, [x, y]: Vec2, dir: Vec2, l: number, color: string) {
  const [dx, dy] = [dir[0], -dir[1]];
  const [tx, ty] = [x + dx * l, y + dy * l];
  const h = Math.min(8, l / 2);
  ctx.beginPath();
  ctx.moveTo(x - dx * l, y - dy * l);
  ctx.lineTo(tx, ty);
  ctx.lineTo(tx - dx * h - dy * h, ty - dy * h + dx * h);
  ctx.moveTo(tx, ty);
  ctx.lineTo(tx - dx * h + dy * h, ty - dy * h - dx * h);
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.stroke();
}
