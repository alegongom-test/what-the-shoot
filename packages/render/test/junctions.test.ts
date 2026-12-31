import { addWall, allLevelViews, emptyPlanContent, footprintToWalls, rectFootprint, WALL_KINDS, type PlanContent } from '@wts/core';
import { BUILTIN_MAPS } from '@wts/maps';
import { World } from '@wts/sim';
import { Raycaster, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { buildWallMesh, wallDescriptors } from '@wts/three-builder';

/**
 * Looks at every wall junction from close by, all around. The first thing drawn has to be where the
 * first real wall is: further away means seeing through it.
 */
function leaks(plan: PlanContent): string[] {
  const world = new World(plan, 'none');
  const ray = new Raycaster();
  const out: string[] = [];
  allLevelViews(plan).forEach(({ info, content }, level) => {
    const walls = wallDescriptors(content, level ? -0.3 : 0).map((d) => {
      const mesh = buildWallMesh(d);
      mesh.position.y += info.elevation;
      mesh.updateMatrixWorld(true);
      return { d, mesh };
    });
    const top = info.elevation + Math.max(...walls.map((w) => w.d.height), 0);
    for (const n of content.walls.nodes) {
      const near = walls.filter(({ d }) => d.edge.a === n.id || d.edge.b === n.id || reach(d.ring, n.p) < 4).map((w) => w.mesh);
      let bad = 0;
      for (let i = 0; i < 16; i++)
        for (const r of [0.45, 0.9]) {
          const a = (i * Math.PI) / 8 + 0.1;
          const o = { x: n.p[0] + Math.cos(a) * r, y: info.elevation + 1.65, z: -n.p[1] + Math.sin(a) * r };
          if (!world.fits(o.x, o.z, info.elevation, 1.8)) continue;
          for (let j = -6; j <= 6; j++)
            for (const up of [-0.7, -0.15, 0.5, 1.1]) {
              const g = a + Math.PI + j * 0.07;
              const d = { x: Math.cos(g) * Math.cos(up), y: Math.sin(up), z: Math.sin(g) * Math.cos(up) };
              const h = world.raycast(o, d, 3, 'see');
              // Walls of this floor only; railings and panes are thinner than what's drawn.
              if (!h?.box || h.box.surface !== 'wall' || h.box.item || h.box.hz < 0.04 || o.y + d.y * h.t > top - 0.01) continue;
              ray.set(new Vector3(o.x, o.y, o.z), new Vector3(d.x, d.y, d.z));
              ray.far = 6;
              if ((ray.intersectObjects(near, true)[0]?.distance ?? Infinity) > h.t + 0.12) bad++;
            }
        }
      if (bad) out.push(`${info.name} ${n.p.map((v) => v.toFixed(1))}: ${bad}`);
    }
  });
  return out;
}

/** Distance from a point to the box around a wall. */
const reach = (ring: [number, number][], p: [number, number]) =>
  Math.hypot(...([0, 1] as const).map((k) => Math.max(0, Math.min(...ring.map((q) => q[k])) - p[k], p[k] - Math.max(...ring.map((q) => q[k])))));

describe('nobody sees through a corner', () => {
  it.each(BUILTIN_MAPS.map((m) => [m.id, m] as const))('%s', (_id, m) => expect(leaks(m.build().plan)).toEqual([]), 30_000);

  it.each(WALL_KINDS.filter((k) => k.id !== 'wall').map((k) => k.id))('walls met by: %s', (kind) => {
    const info = WALL_KINDS.find((k) => k.id === kind)!;
    // Going on from a corner of a building, leaving it at an angle, and from the middle of a wall.
    for (const [from, to] of [[[0, 0], [0, -4]], [[0, 0], [-3, -3]], [[6, 8], [6, 12]]] as const) {
      const c = emptyPlanContent();
      c.footprint = rectFootprint(12, 8);
      c.walls = footprintToWalls(c.footprint, c.walls, { thickness: 0.2 });
      c.walls = addWall(c.walls, [...from], [...to], { thickness: info.thickness ?? 0.2, kind }).graph;
      expect(leaks(c), `${from} → ${to}`).toEqual([]);
    }
  });
});
