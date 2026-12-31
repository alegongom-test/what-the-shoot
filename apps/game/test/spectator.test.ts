import type { Player } from '@wts/sim';
import { describe, expect, it } from 'vitest';
import { pick, Spectator, watchable } from '../src/engine/spectator';

describe('la cámara de quien ha caído', () => {
  it('ve lo que ve esa persona: los escalones y los giros llegan suaves, y a otra se pasa de golpe', () => {
    const cam = new Spectator();
    const t = { id: 'a', x: 0, y: 0, z: 0, yaw: 0, pitch: 0, eye: 1.6 };
    expect(cam.through(t, 1 / 60)).toMatchObject({ x: 0, y: 1.6, z: 0, yaw: 0 });
    const step = cam.through({ ...t, x: 0.1, y: 0.18, yaw: 0.5 }, 1 / 60);
    expect(step.x).toBe(0.1);
    expect(step.y).toBeGreaterThan(1.6);
    expect(step.y).toBeLessThan(1.7);
    expect(step.yaw).toBeGreaterThan(0.1);
    expect(step.yaw).toBeLessThan(0.4);
    // The short way round.
    cam.through({ ...t, id: 'c', yaw: 3.1 }, 1 / 60);
    expect(Math.abs(cam.through({ ...t, id: 'c', yaw: -3.1 }, 1 / 60).yaw)).toBeGreaterThan(3);
    expect(cam.through({ ...t, id: 'b', x: 9, y: 3, yaw: 2, pitch: -0.4 }, 1 / 60)).toEqual({ x: 9, y: 4.6, z: 0, yaw: 2, pitch: -0.4 });
  });

  it('se pasa de uno a otro, y a quien cae se le deja si queda alguien en pie', () => {
    const who = (id: string, alive = true, down = 0) => ({ id, alive, down }) as Player;
    const [me, a, b, c] = [who('me', false), who('a'), who('b', true, 12), who('c')];
    expect(watchable([me, a, b, c], me).map((p) => p.id)).toEqual(['a', 'c']);
    expect(watchable([me, who('d', false), b], me)).toEqual([b]);
    const list = [a, b, c];
    expect(pick(list, 'a', 1)).toBe(b);
    expect(pick(list, 'a', -1)).toBe(c);
    expect(pick(list, 'c', 1)).toBe(a);
    expect(pick(list, 'b')).toBe(b);
    expect(pick(list, 'nadie')).toBe(a);
    expect(pick([], 'a', 1)).toBeUndefined();
  });
});
