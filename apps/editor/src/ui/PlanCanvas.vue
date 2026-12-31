<script setup lang="ts">
import { catalogById, dist, nodeMap, pointInRing, projectOnWall, snapToWalls, wallKindInfo, wallLength, type Vec2 } from '@wts/core';
import { TEAM_COLORS } from '@wts/render';
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { DEPOT_INK, GATE_INK, draw, handles, PICKUP_LOOK, toPlan, toScreen, type Ghost, type Handle, type Viewport } from '../draw';
import * as ops from '../ops';
import * as st from '../store';
import { ready } from '../thumbs';

const canvas = ref<HTMLCanvasElement>();
const { tool } = st;
const vp: Viewport = { s: 34, x: 200, y: 400 };
let [W, H] = [1, 1];
let ghost: Ghost = {};
let hover: ops.Sel | null = null;
let raf = 0;
const cursor = ref('default');

function redraw() {
  if (raf) return;
  raf = requestAnimationFrame(() => {
    raf = 0;
    const c = canvas.value;
    if (!c || !st.map.value || !st.view.value) return;
    const k = Math.min(2, devicePixelRatio);
    const ctx = c.getContext('2d')!;
    ctx.setTransform(k, 0, 0, k, 0, 0);
    draw(ctx, W, H, vp, st.map.value, st.level.value, st.view.value, st.sel.value, hover, ghost, st.tool.value === 'select' || st.tool.value === 'wall', st.zoneColors.value);
  });
}
watch([st.map, st.level, st.sel, st.zoneColors, ready], redraw);
watch(st.tool, () => {
  chain = null;
  corner = null;
  trace = [];
  ghost = {};
  hover = null;
  if (st.tool.value !== 'select') st.sel.value = null;
  cursor.value = st.tool.value === 'select' ? 'default' : 'crosshair';
  redraw();
});

function fit() {
  const c = st.view.value;
  const pts = c?.walls.nodes.map((n) => n.p) ?? [];
  const [x0, x1] = pts.length ? [Math.min(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[0]))] : [-2, 18];
  const [y0, y1] = pts.length ? [Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[1]))] : [-2, 12];
  vp.s = Math.min(160, Math.max(6, Math.min((W - 90) / Math.max(4, x1 - x0), (H - 90) / Math.max(4, y1 - y0))));
  vp.x = W / 2 - ((x0 + x1) / 2) * vp.s;
  vp.y = H / 2 + ((y0 + y1) / 2) * vp.s;
  redraw();
}
function zoom(x: number, y: number, k: number) {
  const p = toPlan(vp, x, y);
  vp.s = Math.min(400, Math.max(5, vp.s * k));
  vp.x = x - p[0] * vp.s;
  vp.y = y + p[1] * vp.s;
  redraw();
}
defineExpose({ fit, zoomBy: (k: number) => zoom(W / 2, H / 2, k) });

// ---------- picking ----------
const px = (n: number) => n / vp.s;
function pick(p: Vec2): ops.Sel | null {
  const [m, c, level] = [st.map.value!, st.view.value!, st.level.value];
  const near = <T extends { id: string }>(list: T[], at: (t: T) => Vec2, r: number) => list.filter((t) => dist(at(t), p) < px(r)).sort((a, b) => dist(at(a), p) - dist(at(b), p))[0];
  const here = <T extends { level: string | null }>(l: T[]) => l.filter((s) => s.level === level);
  const g = near(here(m.gates), (x) => x.p, 13);
  if (g) return { kind: 'gates', id: g.id };
  if (m.depot?.level === level && dist(m.depot.p, p) < px(14)) return { kind: 'depot', id: 'depot' };
  const u = near(here(m.pickups), (s) => s.p, 12);
  if (u) return { kind: 'pickups', id: u.id };
  const s = near(here(m.spawns), (x) => x.p, 11);
  if (s) return { kind: 'spawns', id: s.id };
  const l = near(c.lights, (x) => [x.position[0], x.position[1]], 9);
  if (l) return { kind: 'light', id: l.id };
  const n = near(c.walls.nodes, (x) => x.p, 8);
  if (n) return { kind: 'node', id: n.id };
  const pos = nodeMap(c.walls);
  const edge = c.walls.edges
    .map((e) => ({ e, ...projectOnWall(p, pos.get(e.a)!, pos.get(e.b)!, e.sagitta) }))
    .filter((x) => x.d < Math.max(x.e.thickness / 2, px(6)))
    .sort((a, b) => a.d - b.d)[0];
  const o = edge && c.openings.find((x) => x.edgeId === edge.e.id && Math.abs(x.offset - edge.t) < x.width / 2);
  if (o) return { kind: 'opening', id: o.id };
  // The highest piece under the pointer, as it's seen from above.
  const f = c.furniture.filter((x) => ops.inFurniture(x, p, px(2))).sort((a, b) => b.position[2] + b.size.h - a.position[2] - a.size.h)[0];
  if (f) return { kind: 'furniture', id: f.id };
  if (edge) return { kind: 'wall', id: edge.e.id };
  const lift = m.lifts.find((x) => ops.inLift(x, p));
  if (lift) return { kind: 'lifts', id: lift.id };
  const z = here(m.zones).find((x) => dist(x.p, p) < x.r);
  if (z) return { kind: 'zones', id: z.id };
  const t = ops.reliefAt(c, p);
  if (t) return { kind: 'relief', id: t.id };
  const r = c.rooms.find((x) => pointInRing(p, x.polygon));
  return r ? { kind: 'room', id: r.id } : null;
}

const grid = (v: number) => Math.round(v / st.options.grid) * st.options.grid;
const snap = (p: Vec2, free: boolean): Vec2 => (free ? p : [+grid(p[0]).toFixed(3), +grid(p[1]).toFixed(3)]);
/** Corners and walls first; then, if there's a previous point, straight lines every 15°; then the grid. */
function snapWall(p: Vec2, from: Vec2 | null, free: boolean, ignore?: string): Vec2 {
  const g = st.view.value!.walls;
  const s = snapToWalls(ignore ? { nodes: g.nodes.filter((n) => n.id !== ignore), edges: g.edges.filter((e) => e.a !== ignore && e.b !== ignore) } : g, p, px(11));
  if (s) return s.p;
  if (free || !from) return snap(p, free);
  const a = Math.round(Math.atan2(p[1] - from[1], p[0] - from[0]) / (Math.PI / 12)) * (Math.PI / 12);
  const l = grid(dist(p, from));
  return [+(from[0] + Math.cos(a) * l).toFixed(4), +(from[1] + Math.sin(a) * l).toFixed(4)];
}

// ---------- tools ----------
let chain: Vec2 | null = null;
let corner: Vec2 | null = null;
/** Points of the ground being drawn. */
let trace: Vec2[] = [];
function finishTrace() {
  const points = trace;
  trace = [];
  ghost = {};
  if (points.length) {
    const made = ops.addRelief(st.view.value!, points, st.options.ground);
    if (made) st.editFloor(() => made.content);
    else st.say((st.view.value!.relief?.length ?? 0) >= ops.MOST_RELIEF ? `Un mapa puede tener hasta ${ops.MOST_RELIEF} desniveles.` : st.options.ground.shape === 'river' ? 'Un río necesita al menos dos puntos.' : 'Marca al menos tres puntos.');
  }
  redraw();
}
type Drag = { sel: ops.Sel; handle?: Handle['kind']; i?: number; grab: Vec2; from: Vec2; applied: Vec2; started: boolean };
let drag: Drag | null = null;

function hoverAt(p: Vec2, free: boolean) {
  const c = st.view.value!;
  const o = st.options;
  ghost = {};
  switch (st.tool.value) {
    case 'select':
      hover = pick(p);
      cursor.value = hover && hover.kind !== 'room' ? 'pointer' : 'default';
      break;
    case 'wall': {
      const q = snapWall(p, chain, free);
      ghost.point = q;
      if (chain) ghost.walls = [{ a: chain, b: q, kind: o.wall, thickness: wallKindInfo(o.wall).thickness ?? c.settings.wallThickness }];
      break;
    }
    case 'rect': {
      const q = snapWall(p, null, free);
      ghost.point = q;
      if (corner) {
        const t = wallKindInfo(o.wall).thickness ?? c.settings.wallThickness;
        const pts: Vec2[] = [corner, [q[0], corner[1]], q, [corner[0], q[1]]];
        ghost.walls = pts.map((a, i) => ({ a, b: pts[(i + 1) % 4]!, kind: o.wall, thickness: t })).filter((w) => dist(w.a, w.b) > 0.01);
      }
      break;
    }
    case 'opening': {
      const e = nearestWall(p);
      const spec = ops.OPENINGS.find((x) => x.id === o.opening)!;
      if (e) ghost.opening = { edgeId: e.id, offset: Math.min(Math.max(spec.size.width / 2, e.t), Math.max(spec.size.width / 2, e.len - spec.size.width / 2)), width: spec.size.width, ok: e.len >= spec.size.width + 0.1 };
      break;
    }
    case 'object':
      ghost.furniture = ops.makeFurniture(c, o.object, snap(p, free), o.turn);
      break;
    case 'relief': {
      const q = snap(p, free);
      ghost.point = q;
      const points = [...trace, q];
      if (trace.length) ghost.relief = { points, ring: ops.reliefRing(points, o.ground) };
      break;
    }
    case 'light':
      ghost.spot = { p: snap(p, free), color: '#fff1d6' };
      break;
    case 'spot':
      if (o.spot.kind === 'lifts') ghost.lift = ops.makeLift(c, snap(p, free), o.turn);
      else if (o.spot.kind === 'gates') {
        const at = ops.wayAt(c, p, Math.max(1, px(24)));
        ghost.spot = at && { p: at, color: GATE_INK };
      } else if (o.spot.kind === 'depot') ghost.spot = { p: snap(p, free), color: DEPOT_INK };
      else ghost.spot = { p: snap(p, free), color: o.spot.kind === 'zones' ? '#c38bff' : o.spot.kind === 'pickups' ? PICKUP_LOOK[o.spot.pickup][0] : o.spot.team ? TEAM_COLORS[o.spot.team] : '#f4f7f9' };
  }
  redraw();
}
function nearestWall(p: Vec2) {
  const c = st.view.value!;
  const pos = nodeMap(c.walls);
  let best: { id: string; t: number; d: number; len: number } | null = null;
  for (const e of c.walls.edges) {
    const [a, b] = [pos.get(e.a)!, pos.get(e.b)!];
    const q = projectOnWall(p, a, b, e.sagitta);
    if (q.d < px(24) && (!best || q.d < best.d)) best = { id: e.id, t: q.t, d: q.d, len: wallLength(a, b, e.sagitta) };
  }
  return best;
}

function press(p: Vec2, free: boolean, at: Vec2) {
  const o = st.options;
  const c = st.view.value!;
  switch (st.tool.value) {
    case 'select': {
      const h = handles(vp, st.map.value!, c, st.sel.value).find((x) => dist(x.at, at) < 13);
      if (h) {
        drag = { sel: st.sel.value!, handle: h.kind, i: h.i, grab: [0, 0], from: at, applied: [0, 0], started: false };
        return;
      }
      const s = pick(p);
      const again = s?.kind === st.sel.value?.kind && s?.id === st.sel.value?.id;
      st.sel.value = s;
      // A wall moves only once it's selected, so that choosing one never shifts it by accident.
      if (!s || s.kind === 'room' || ((s.kind === 'wall' || s.kind === 'relief') && !again)) return 'pan';
      const o0 = origin(s);
      drag = { sel: s, grab: [o0[0] - p[0], o0[1] - p[1]], from: at, applied: [0, 0], started: false };
      return;
    }
    case 'wall': {
      const q = snapWall(p, chain, free);
      if (chain && dist(chain, q) > 0.02) {
        const from = chain;
        const closes = c.walls.nodes.some((n) => dist(n.p, q) < 0.02);
        st.editFloor((x) => ops.drawWall(x, from, q, o.wall));
        // Reaching an existing corner ends the line.
        chain = closes ? null : q;
      } else chain = q;
      break;
    }
    case 'rect': {
      const q = snapWall(p, null, free);
      if (corner && dist(corner, q) > 0.3) {
        const a = corner;
        corner = null;
        st.editFloor((x) => ops.drawRect(x, a, q, o.wall));
      } else corner = q;
      break;
    }
    case 'opening': {
      const e = nearestWall(p);
      if (!e) return 'pan';
      const spec = ops.OPENINGS.find((x) => x.id === o.opening)!;
      const before = c.openings.length;
      st.editFloor((x) => ops.addOpening(x, e.id, p, spec.kind, spec.size)?.content ?? x);
      if (st.view.value!.openings.length === before) st.say('No cabe en esa pared.');
      break;
    }
    case 'object': {
      const f = ops.makeFurniture(c, o.object, snap(p, free), o.turn);
      if (f) st.editFloor((x) => ops.addFurniture(x, f));
      break;
    }
    case 'relief': {
      if (st.level.value !== null) {
        st.say('El terreno solo cambia en la planta baja.');
        break;
      }
      const q = snap(p, free);
      // Back to the first point: done.
      if (o.ground.shape === 'area' && trace.length > 2 && dist(q, trace[0]!) < Math.max(0.1, px(10))) finishTrace();
      else if (!trace.length || dist(q, trace.at(-1)!) > 0.05) trace.push(q);
      break;
    }
    case 'light':
      st.editFloor((x) => ({ ...x, lights: [...x.lights, ops.makeLight(x, snap(p, free))] }));
      break;
    case 'spot': {
      const { kind, team, pickup, weapon } = o.spot;
      if (kind === 'gates') {
        const way = ops.wayAt(c, p, Math.max(1, px(24)));
        const made = way && ops.addGate(st.map.value!, st.level.value, way, o.spot.gate.trim() || 'Puerta', o.spot.price);
        if (!way) st.say('Pulsa sobre un hueco de puerta: es lo que se cierra.');
        else if (!made) st.say('Ese hueco ya tiene su puerta de pago.');
        else if (st.map.value!.gates.length >= 30) st.say('Un mapa puede tener hasta 30 puertas de pago.');
        else st.edit(() => made.map);
        break;
      }
      if (kind === 'depot') {
        st.edit((m) => ({ ...m, depot: { p: snap(p, free), level: st.level.value } }));
        break;
      }
      if (kind === 'lifts') {
        if (st.map.value!.lifts.length >= 8) st.say('Un mapa puede tener hasta 8 ascensores.');
        else st.edit((m) => ops.addLift(m, ops.makeLift(c, snap(p, free), o.turn)).map);
        break;
      }
      st.edit((m) => ops.addSpot(m, st.level.value, kind, snap(p, free), kind === 'spawns' ? { team, yaw: o.turn } : { kind: pickup, weapon: pickup === 'weapon' ? weapon : undefined }).map);
    }
  }
  hoverAt(p, free);
}

function origin(s: ops.Sel): Vec2 {
  const c = st.view.value!;
  if (ops.isSpot(s.kind)) return ops.spotOf(st.map.value!, s)!.p;
  if (s.kind === 'relief') return c.relief!.find((r) => r.id === s.id)!.ring[0]!;
  if (s.kind === 'node') return c.walls.nodes.find((n) => n.id === s.id)!.p;
  if (s.kind === 'wall') return c.walls.nodes.find((n) => n.id === c.walls.edges.find((e) => e.id === s.id)!.a)!.p;
  const x = s.kind === 'furniture' ? c.furniture.find((f) => f.id === s.id) : c.lights.find((l) => l.id === s.id);
  return x ? [x.position[0], x.position[1]] : [0, 0];
}

function dragTo(p: Vec2, at: Vec2, free: boolean) {
  const d = drag!;
  if (!d.started) {
    if (dist(at, d.from) < 4) return;
    d.started = true;
    st.beginGesture();
  }
  const live = { live: true };
  const { sel } = d;
  if (d.handle === 'rotate') {
    const o = origin(sel);
    let a = Math.atan2(p[1] - o[1], p[0] - o[0]) - Math.PI / 2;
    if (!free) a = Math.round(a / (Math.PI / 12)) * (Math.PI / 12);
    if (sel.kind === 'spawns') st.edit((m) => ops.patch(m, st.level.value, sel, { yaw: a }), live);
    else if (sel.kind === 'lifts') st.edit((m) => ops.patch(m, st.level.value, sel, { rot: a }), live);
    else st.editFloor((c) => ops.moveFurniture(c, sel.id, o, a), live);
    return;
  }
  if (d.handle === 'corner') {
    const [q, o] = [snap(p, free), st.view.value!.relief!.find((r) => r.id === sel.id)!.ring[d.i!]!];
    return st.editFloor((c) => ops.moveRelief(c, sel.id, [q[0] - o[0], q[1] - o[1]], d.i), live);
  }
  if (d.handle === 'bend') return st.editFloor((c) => ops.bendWallTo(c, sel.id, p), live);
  if (d.handle === 'radius') return st.edit((m) => ops.patch(m, st.level.value, sel, { r: Math.min(10, Math.max(0.8, +dist(p, origin(sel)).toFixed(1))) }), live);
  const raw: Vec2 = [p[0] + d.grab[0], p[1] + d.grab[1]];
  if (sel.kind === 'opening') {
    st.editFloor((c) => {
      const o = c.openings.find((x) => x.id === sel.id)!;
      const e = c.walls.edges.find((x) => x.id === o.edgeId)!;
      const pos = nodeMap(c.walls);
      const t = projectOnWall(p, pos.get(e.a)!, pos.get(e.b)!, e.sagitta).t;
      return { ...c, openings: c.openings.map((x) => (x === o ? { ...o, offset: free ? t : Math.round(t / 0.05) * 0.05 } : x)) };
    }, live);
    return;
  }
  const to = sel.kind === 'node' ? snapWall(raw, null, free, sel.id) : snap(raw, free);
  if (sel.kind === 'lifts') {
    // It sticks to the outer wall it's closest to.
    const l = st.map.value!.lifts.find((x) => x.id === sel.id)!;
    const s = free ? { p: to, rot: l.rot } : ops.makeLift(st.view.value!, to, l.rot, { w: l.w, d: l.d });
    return st.edit((m) => ops.patch(m, st.level.value, sel, { p: s.p, rot: s.rot }), live);
  }
  if (sel.kind === 'gates') {
    // From one way through to another that's free.
    const way = ops.wayAt(st.view.value!, p, Math.max(1, px(24)));
    if (way && !st.map.value!.gates.some((g) => g.id !== sel.id && g.level === st.level.value && dist(g.p, way) < 0.3)) st.edit((m) => ops.patch(m, st.level.value, sel, { p: way }), live);
    return;
  }
  if (ops.isSpot(sel.kind)) return st.edit((m) => ops.patch(m, st.level.value, sel, { p: to }), live);
  st.editFloor((c) => {
    if (sel.kind === 'node') return ops.moveNodeTo(c, sel.id, to);
    if (sel.kind === 'wall') {
      const o = origin(sel);
      return ops.moveWallBy(c, sel.id, [to[0] - o[0], to[1] - o[1]]);
    }
    if (sel.kind === 'relief') {
      const o = origin(sel);
      return ops.moveRelief(c, sel.id, [to[0] - o[0], to[1] - o[1]]);
    }
    if (sel.kind === 'light') return { ...c, lights: c.lights.map((l) => (l.id === sel.id ? { ...l, position: [to[0], to[1], l.position[2]] } : l)) };
    const f = c.furniture.find((x) => x.id === sel.id)!;
    const item = catalogById(f.catalogId);
    if (item?.wallMounted) {
      const s = ops.makeFurniture(c, f.catalogId, to, f.rotationY)!;
      return ops.moveFurniture(c, sel.id, [s.position[0], s.position[1]], s.rotationY);
    }
    const next = ops.moveFurniture(c, sel.id, to);
    // Loose things climb onto tables and crates, and come back down, as they're dragged.
    const resting = Math.abs(f.position[2] - ops.restingHeight(c, f)) < 0.01;
    if (!resting || item?.fullHeight || item?.toNextFloor) return next;
    const y = ops.restingHeight(next, { ...f, position: [to[0], to[1], 0] });
    const dy = y - f.position[2];
    if (Math.abs(dy) < 0.005) return next;
    const moved = new Set(next.furniture.filter((x) => x.id === sel.id || (x !== c.furniture.find((q) => q.id === x.id) && x.position[2] > f.position[2])).map((x) => x.id));
    return { ...next, furniture: next.furniture.map((x) => (moved.has(x.id) ? { ...x, position: [x.position[0], x.position[1], Math.max(0, x.position[2] + dy)] } : x)) };
  }, live);
}

// ---------- pointer ----------
const fingers = new Map<number, Vec2>();
let panning = false;
let pinch: { d: number; at: Vec2 } | null = null;
const local = (e: PointerEvent | WheelEvent | MouseEvent): Vec2 => {
  const r = canvas.value!.getBoundingClientRect();
  return [e.clientX - r.left, e.clientY - r.top];
};
function down(e: PointerEvent) {
  const at = local(e);
  canvas.value!.setPointerCapture(e.pointerId);
  (document.activeElement as HTMLElement | null)?.blur();
  fingers.set(e.pointerId, at);
  if (fingers.size === 2) {
    // Second finger: whatever the first one was doing becomes a pinch.
    drag = null;
    corner = null;
    panning = false;
    const [a, b] = [...fingers.values()] as [Vec2, Vec2];
    pinch = { d: dist(a, b), at: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] };
    return;
  }
  if (e.button === 1 || e.button === 2 || space) panning = true;
  else panning = press(toPlan(vp, ...at), e.shiftKey, at) === 'pan';
  redraw();
}
function move(e: PointerEvent) {
  const at = local(e);
  const before = fingers.get(e.pointerId);
  if (before) fingers.set(e.pointerId, at);
  if (pinch && fingers.size === 2) {
    const [a, b] = [...fingers.values()] as [Vec2, Vec2];
    const mid: Vec2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    vp.x += mid[0] - pinch.at[0];
    vp.y += mid[1] - pinch.at[1];
    const d = dist(a, b);
    zoom(...mid, d / pinch.d);
    pinch = { d, at: mid };
    return;
  }
  if (before && panning) {
    vp.x += at[0] - before[0];
    vp.y += at[1] - before[1];
    return redraw();
  }
  if (before && drag) return dragTo(toPlan(vp, ...at), at, e.shiftKey);
  if (!pinch) hoverAt(toPlan(vp, ...at), e.shiftKey);
}
function up(e: PointerEvent) {
  const at = local(e);
  fingers.delete(e.pointerId);
  if (pinch) {
    if (!fingers.size) pinch = null;
    return;
  }
  panning = false;
  if (drag?.started && (drag.sel.kind === 'node' || drag.sel.kind === 'wall') && !drag.handle) st.editFloor(ops.weld, { live: true });
  drag = null;
  if (corner) {
    const a = corner;
    const b = snapWall(toPlan(vp, ...at), null, e.shiftKey);
    // Dragged: done. A plain click waits for the second corner.
    if (dist(a, b) > 0.3) {
      corner = null;
      st.editFloor((c) => ops.drawRect(c, a, b, st.options.wall));
      hoverAt(b, false);
    }
  }
}
function leave() {
  hover = null;
  if (!chain && !corner && !trace.length) ghost = {};
  redraw();
}
function wheel(e: WheelEvent) {
  if (e.ctrlKey || Math.abs(e.deltaX) < 1) zoom(...local(e), Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)));
  else {
    vp.x -= e.deltaX;
    vp.y -= e.deltaY;
    redraw();
  }
}

// ---------- keyboard ----------
let space = false;
function key(e: KeyboardEvent) {
  if (e.type === 'keyup') {
    if (e.code === 'Space') space = false;
    return;
  }
  if (!st.map.value || /INPUT|SELECT|TEXTAREA/.test((e.target as HTMLElement).tagName ?? '')) return;
  const ctrl = e.ctrlKey || e.metaKey;
  const k = e.key.toLowerCase();
  const step = e.shiftKey ? 0.5 : st.options.grid;
  const act: Record<string, () => void> = ctrl
    ? { z: () => (e.shiftKey ? st.redo() : st.undo()), y: st.redo, d: st.duplicateSelected, s: st.saveNow }
    : {
        escape: () => {
          if (chain || corner || trace.length) (chain = corner = null), (trace = []);
          else if (st.tool.value !== 'select') st.tool.value = 'select';
          else st.sel.value = null;
          ghost = {};
          redraw();
        },
        enter: () => (st.tool.value === 'relief' ? finishTrace() : ((chain = null), (ghost = {}), redraw())),
        delete: st.removeSelected,
        backspace: st.removeSelected,
        ' ': () => (space = true),
        r: () => {
          const by = (e.shiftKey ? 1 : 6) * (Math.PI / 12);
          if (st.sel.value) return st.rotateSelected(by);
          st.options.turn += by;
          if (ghost.furniture) (ghost.furniture = { ...ghost.furniture, rotationY: ghost.furniture.rotationY + by }), redraw();
        },
        v: () => (st.tool.value = 'select'),
        w: () => (st.tool.value = 'wall'),
        q: () => (st.tool.value = 'rect'),
        e: () => (st.tool.value = 'opening'),
        o: () => (st.tool.value = 'object'),
        l: () => (st.tool.value = 'light'),
        t: () => (st.tool.value = 'relief'),
        p: () => (st.tool.value = 'spot'),
        f: fit,
        arrowleft: () => st.nudge(-step, 0),
        arrowright: () => st.nudge(step, 0),
        arrowup: () => st.nudge(0, step),
        arrowdown: () => st.nudge(0, -step),
      };
  const f = act[k];
  if (!f) return;
  e.preventDefault();
  f();
}

let observer: ResizeObserver;
let fitted = false;
onMounted(() => {
  const c = canvas.value!;
  observer = new ResizeObserver(() => {
    const [w, h] = [c.clientWidth, c.clientHeight];
    if (!w || !h) return;
    vp.x += (w - W) / 2;
    vp.y += (h - H) / 2;
    [W, H] = [w, h];
    const k = Math.min(2, devicePixelRatio);
    c.width = w * k;
    c.height = h * k;
    if (!fitted) (fitted = true), fit();
    // Straight away: resizing a canvas clears it.
    cancelAnimationFrame(raf);
    raf = 0;
    redraw();
  });
  observer.observe(c);
  addEventListener('keydown', key);
  addEventListener('keyup', key);
  if (import.meta.env.DEV) Object.assign(window, { __plan: { at: (p: Vec2) => toScreen(vp, p), st } });
});
onBeforeUnmount(() => {
  observer.disconnect();
  cancelAnimationFrame(raf);
  removeEventListener('keydown', key);
  removeEventListener('keyup', key);
});
</script>

<template>
  <canvas
    ref="canvas"
    :style="{ cursor }"
    aria-label="Plano del mapa"
    @pointerdown="down"
    @pointermove="move"
    @pointerup="up"
    @pointercancel="up"
    @pointerleave="leave"
    @wheel.prevent="wheel"
    @contextmenu.prevent
    @dblclick="tool === 'relief' ? finishTrace() : ((chain = null), (ghost = {}), redraw())"
  />
</template>

<style scoped>
canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  touch-action: none;
}
</style>
