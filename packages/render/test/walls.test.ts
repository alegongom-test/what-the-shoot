import { emptyPlanContent, footprintToWalls, rectFootprint } from '@wts/core';
import { ALL_WEAPONS, World } from '@wts/sim';
import { Mesh, SkinnedMesh, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { Character, drawnAt, fallRoom, PRESETS, roomFor, type Pose } from '../src';

const plan = emptyPlanContent();
plan.footprint = rectFootprint(12, 8);
plan.walls = footprintToWalls(plan.footprint, plan.walls, { thickness: 0.2 });
const world = new World(plan);
/** Inner face of the wall on the right. */
const WALL = 11.9;
const idle: Pose = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, vx: 0, vz: 0, crouch: 0, grounded: true, sprinting: false, ads: 0, reload: null, throwing: null };

/** How far the model gets into the wall, metres. */
function into(c: Character): number {
  c.object.updateMatrixWorld(true);
  const v = new Vector3();
  let most = -Infinity;
  c.object.traverse((o) => {
    if (!(o instanceof Mesh) || !o.visible) return;
    const n = o.geometry.getAttribute('position').count;
    for (let i = 0; i < n; i += 2) {
      if (o instanceof SkinnedMesh) o.getVertexPosition(i, v);
      else v.fromBufferAttribute(o.geometry.getAttribute('position'), i);
      most = Math.max(most, v.applyMatrix4(o.matrixWorld).x);
    }
  });
  return most - WALL;
}
const EAST = -Math.PI / 2;
/** As close as the simulation lets a body get. */
const p = { x: WALL - 0.28, y: 0, z: -4 };

describe('models stay on their side of a wall', () => {
  const poses: Record<string, Partial<Pose>> = { still: {}, aiming: { ads: 1 }, 'looking up': { pitch: 0.7 }, 'looking down': { pitch: -0.7 }, crouched: { crouch: 1 }, reloading: { reload: 0.4 } };
  it.each(ALL_WEAPONS.map((w) => w.id))('%s', (weapon) => {
    // The one with the bulkiest gear.
    const c = new Character(PRESETS[0]!);
    c.setWeapon(weapon);
    const bad: string[] = [];
    for (const [name, pose] of Object.entries(poses))
      for (const [side, turn] of [['facing it', 0], ['half turned', 0.8], ['sideways', Math.PI / 2], ['other side', -Math.PI / 2], ['back to it', Math.PI]] as const) {
        const s: Pose = { ...idle, ...p, ...pose, yaw: EAST + turn };
        Object.assign(s, drawnAt(world, s));
        s.room = roomFor(world, s);
        for (let i = 0; i < 60; i++) c.update(1 / 30, s);
        const n = into(c);
        if (n >= 0.06) bad.push(`${name}, ${side}: ${n.toFixed(3)}`);
      }
    expect(bad).toEqual([]);
    c.dispose();
  });

  it('falls where there is room', () => {
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0.7, 0.7]] as const)
      for (const yaw of [EAST, EAST + 1.6, EAST + Math.PI, 0.4]) {
        const c = new Character(PRESETS[0]!);
        c.setWeapon('rifle');
        const s: Pose = { ...idle, ...p, yaw };
        c.update(1 / 30, s);
        c.die({ x: dx, z: dz }, yaw, (x, z) => fallRoom(world, p, x, z));
        for (let i = 0; i < 60; i++) c.update(1 / 30, s);
        expect(into(c), `shot towards ${dx},${dz} looking ${yaw.toFixed(1)}`).toBeLessThan(0.08);
        c.dispose();
      }
  });

  it('stays in the middle of a narrow passage', () => {
    const narrow = emptyPlanContent();
    narrow.footprint = rectFootprint(12, 0.86);
    narrow.walls = footprintToWalls(narrow.footprint, narrow.walls, { thickness: 0.2 });
    const w = new World(narrow);
    const d = drawnAt(w, { x: 6, y: 0, z: -0.4, crouch: 0 });
    expect(d.z).toBeCloseTo(-0.43, 1);
  });
});
