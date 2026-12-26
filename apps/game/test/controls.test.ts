import { expect, it } from 'vitest';
import { Controls } from '../src/engine/controls';

const none = { fire: false, jump: false, reload: false, grenade: false, knife: false, power: false, use: false, respawn: false };

it('un toque más corto que un paso de la simulación cuenta una vez', () => {
  const c = new Controls();
  c.press('fire', true);
  c.press('fire', false);
  expect(c.takeButtons()).toEqual({ ...none, fire: true });
  expect(c.takeButtons()).toEqual(none);
});

it('un botón mantenido sigue pulsado hasta soltarlo', () => {
  const c = new Controls();
  c.press('jump', true);
  expect([c.takeButtons().jump, c.takeButtons().jump]).toEqual([true, true]);
  c.press('jump', false);
  expect(c.takeButtons().jump).toBe(false);
});

it('al soltar los mandos no queda nada pendiente', () => {
  const c = new Controls();
  c.press('grenade', true);
  c.look(1, 1);
  c.release();
  expect(c.takeButtons()).toEqual(none);
  expect(c.takeTurn()).toEqual({ x: 0, y: 0 });
});
