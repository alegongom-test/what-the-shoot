import { isOutdoor, nodeMap, surfaceOf, wallLength, wallPieces, type PlanContent } from '@wts/core';
import { liftRing, type Lift } from '@wts/maps';

/** Draws the ground floor of a map, fitted to the canvas. */
export function drawPlan(canvas: HTMLCanvasElement, plan: PlanContent, lifts: readonly Lift[] = []) {
  const ctx = canvas.getContext('2d')!;
  const [w, h] = [canvas.width, canvas.height];
  ctx.clearRect(0, 0, w, h);
  const pts = [...plan.walls.nodes.map((n) => n.p), ...lifts.flatMap(liftRing)];
  if (!pts.length) return;
  const [x0, x1] = [Math.min(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[0]))];
  const [y0, y1] = [Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[1]))];
  const k = Math.min((w * 0.88) / Math.max(1, x1 - x0), (h * 0.84) / Math.max(1, y1 - y0));
  const X = (x: number) => w / 2 + (x - (x0 + x1) / 2) * k;
  const Y = (y: number) => h / 2 - (y - (y0 + y1) / 2) * k;
  const area = (r: PlanContent['rooms'][number]) => Math.abs(r.polygon.reduce((s, p, i) => s + p[0] * r.polygon[(i + 1) % r.polygon.length]![1] - p[1] * r.polygon[(i + 1) % r.polygon.length]![0], 0));
  for (const r of [...plan.rooms].sort((a, b) => area(b) - area(a))) {
    ctx.beginPath();
    r.polygon.forEach((p, i) => ctx[i ? 'lineTo' : 'moveTo'](X(p[0]), Y(p[1])));
    ctx.closePath();
    ctx.fillStyle = isOutdoor(r) ? '#3d5a3a' : '#33404d';
    ctx.fill();
  }
  for (const r of plan.relief ?? []) {
    ctx.beginPath();
    r.ring.forEach((p, i) => ctx[i ? 'lineTo' : 'moveTo'](X(p[0]), Y(p[1])));
    ctx.closePath();
    ctx.fillStyle = surfaceOf(r) !== null ? '#3f7480' : r.height < 0 ? '#2f4530' : '#4d6b47';
    ctx.fill();
  }
  ctx.fillStyle = '#5b6b7a';
  for (const f of plan.furniture) {
    if (f.size.h < 0.4) continue;
    ctx.save();
    ctx.translate(X(f.position[0]), Y(f.position[1]));
    ctx.rotate(-f.rotationY);
    ctx.fillRect((-f.size.w / 2) * k, (-f.size.d / 2) * k, f.size.w * k, f.size.d * k);
    ctx.restore();
  }
  for (const l of lifts) {
    ctx.beginPath();
    liftRing(l).forEach((p, i) => ctx[i ? 'lineTo' : 'moveTo'](X(p[0]), Y(p[1])));
    ctx.closePath();
    ctx.fillStyle = '#6fb7e0';
    ctx.fill();
  }
  const pos = nodeMap(plan.walls);
  for (const e of plan.walls.edges) {
    const a = pos.get(e.a);
    const b = pos.get(e.b);
    if (!a || !b) continue;
    const low = !!e.kind && e.kind !== 'wall';
    const len = wallLength(a, b, e.sagitta);
    const line = (t0: number, t1: number, style: string) => {
      ctx.strokeStyle = style;
      ctx.beginPath();
      for (const [p, q] of wallPieces(a, b, e.sagitta, t0, t1)) {
        ctx.moveTo(X(p[0]), Y(p[1]));
        ctx.lineTo(X(q[0]), Y(q[1]));
      }
      ctx.stroke();
    };
    ctx.lineWidth = Math.max(low ? 1 : 1.8, e.thickness * k);
    line(0, len, low ? '#8fa587' : '#dfe6ec');
    for (const o of plan.openings) if (o.edgeId === e.id) line(Math.max(0, o.offset - o.width / 2), Math.min(len, o.offset + o.width / 2), o.kind === 'door' ? '#33404d' : '#6fb7e0');
  }
}
