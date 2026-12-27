import { describe, expect, it } from 'vitest';
import { Controls } from '../src/engine/controls';
import { DEFAULT_PAD, type PadSettings, type PadState } from '../src/engine/gamepad';
import { menuKeys, nextBox, PadInput, Presses, turnOf } from '../src/engine/padInput';

const pad = (axes: number[] = [0, 0, 0, 0], down: number[] = [], mapping = 'standard'): PadState => ({
  id: 'x', mapping, axes, buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: down.includes(i), value: +down.includes(i) })),
});
const CTX = { live: true, lift: false, shop: false };

function setup(over: Partial<PadSettings> = {}, ctx = CTX) {
  const c = new Controls();
  const input = new PadInput(c);
  const s = { ...DEFAULT_PAD, ...over };
  let mine = true;
  let taken = 0;
  const run = (p: PadState, x = ctx) => input.update(p, s, 1 / 60, mine, x, () => (taken++, (mine = true)));
  run(pad());
  return { c, input, run, other: () => (mine = false), taken: () => taken };
}

describe('jugar con mando', () => {
  it('las palancas mueven y giran, con más precisión cerca del centro', () => {
    const { c, run } = setup();
    run(pad([0, -1, 1, 0]));
    expect([c.forward, c.right]).toEqual([1, 0]);
    expect(c.takeTurn().x).toBeCloseTo(4 / 60);
    expect(turnOf({ x: 0.3, y: 0 }).x).toBeLessThan(4 * 0.3 * 0.5);
  });
  it('una pulsación corta cuenta aunque se suelte antes del siguiente paso', () => {
    const { c, run } = setup();
    run(pad([], [7]));
    run(pad());
    expect(c.takeButtons().fire).toBe(true);
    expect(c.takeButtons().fire).toBe(false);
  });
  it('mantener el gatillo sigue disparando hasta soltarlo', () => {
    const { c, run } = setup();
    for (let i = 0; i < 5; i++) {
      run(pad([], [7]));
      expect(c.takeButtons().fire).toBe(true);
    }
    run(pad());
    c.takeButtons();
    expect(c.takeButtons().fire).toBe(false);
  });
  it('tocar el botón del marcador abre los mensajes; mantenerlo enseña el marcador', () => {
    const { c, run } = setup();
    for (let i = 0; i < 5; i++) run(pad([], [8]));
    expect(c.scoreboard).toBe(false);
    run(pad());
    expect(c.talk).toBe(true);
    c.talk = false;
    for (let i = 0; i < 20; i++) run(pad([], [8]));
    expect(c.scoreboard).toBe(true);
    run(pad());
    expect([c.scoreboard, c.talk]).toEqual([false, false]);
  });
  it('con los mensajes abiertos, la cruceta elige y saltar envía en vez de saltar', () => {
    const { c, run } = setup();
    const open = { ...CTX, talk: true };
    run(pad([0, -1, 0, 0], [13]), open);
    expect([c.talkMove, c.slot, c.forward]).toEqual([1, null, 1]);
    run(pad([], [0]), open);
    expect(c.talkPick).toBe(true);
    expect(c.takeButtons().jump).toBe(false);
  });
  it('el botón con el que se sigue la partida no hace nada en ella hasta volver a pulsarlo', () => {
    const { c, run } = setup();
    run(pad([], [0]), { ...CTX, live: false });
    run(pad([], [0]));
    run(pad([], [0]));
    expect(c.takeButtons().jump).toBe(false);
    run(pad());
    run(pad([], [0]));
    expect(c.takeButtons().jump).toBe(true);
  });
  it('correr dura hasta soltar la palanca, y apuntar lo corta', () => {
    const { c, run } = setup();
    run(pad([0, -1, 0, 0], [10]));
    run(pad([0, -1, 0, 0]));
    expect(c.sprint).toBe(true);
    run(pad([0, -0.3, 0, 0]));
    expect(c.sprint).toBe(false);
    run(pad([0, -1, 0, 0], [10]));
    run(pad([0, -1, 0, 0], [6]));
    expect([c.sprint, c.ads]).toEqual([false, true]);
  });
  it('agacharse con una pulsación o manteniendo; saltar agachado levanta', () => {
    const a = setup();
    a.run(pad([], [1]));
    a.run(pad());
    expect(a.c.crouch).toBe(true);
    a.run(pad([], [0]));
    expect([a.c.crouch, a.c.takeButtons().jump]).toEqual([false, false]);
    const b = setup({ toggleCrouch: false });
    b.run(pad([], [1]));
    expect(b.c.crouch).toBe(true);
    b.run(pad());
    expect(b.c.crouch).toBe(false);
  });
  it('recargar usa el ascensor y el arma recogida abre la tienda, solo cuando toca', () => {
    const { c, run } = setup();
    run(pad([], [2]), { ...CTX, lift: true });
    // Moving away with the button down still lets go of the right one.
    run(pad());
    expect(c.takeButtons()).toMatchObject({ use: true, reload: false });
    expect(c.takeButtons().use).toBe(false);
    run(pad([], [2]));
    expect(c.takeButtons()).toMatchObject({ use: false, reload: true });
    run(pad([], [13]));
    expect([c.slot, c.shop]).toEqual([2, false]);
    c.slot = null;
    run(pad());
    run(pad([], [13]), { ...CTX, shop: true });
    expect([c.slot, c.shop]).toEqual([null, true]);
  });
  it('si se usa otra cosa, solo vuelve al mando con un botón o un empujón claro', () => {
    const { c, run, other, taken } = setup();
    other();
    c.forward = 1;
    // A worn stick that doesn't come back to the middle.
    run(pad([0.2, 0.1, 0.25, 0]));
    expect([c.forward, taken()]).toEqual([1, 0]);
    run(pad([0, 0.9, 0, 0]));
    expect(taken()).toBe(1);
    expect(c.forward).toBeLessThan(-0.8);
  });
  it('pide la pausa una vez por pulsación', () => {
    const { run } = setup();
    expect(run(pad([], [9])).pause).toBe(true);
    expect(run(pad([], [9])).pause).toBe(false);
  });
});

describe('menús con el mando', () => {
  it('no hereda lo que ya estaba pulsado', () => {
    const p = new Presses();
    expect(p.poll(['b0'], true)).toEqual([]);
    expect(p.poll([], true)).toEqual([]);
    expect(p.poll(['b0'], true)).toEqual(['b0']);
    p.reset();
    expect(p.poll(['b0'], true)).toEqual([]);
  });
  it('entiende cruceta y palanca, y en un mando desconocido usa los botones elegidos', () => {
    expect(menuKeys(pad([], [13, 0]), DEFAULT_PAD)).toEqual(['down', 'ok']);
    expect(menuKeys(pad([0.9, 0.2, 0, 0]), DEFAULT_PAD)).toEqual(['right']);
    expect(menuKeys(pad([0, 0, -0.9, 0]), { ...DEFAULT_PAD, swap: true })).toEqual(['left']);
    const s = { ...DEFAULT_PAD, keys: { ...DEFAULT_PAD.keys, jump: 'b3', next: 'b0' } };
    expect(menuKeys(pad([], [3]), s)).toEqual([]);
    expect(menuKeys(pad([], [3], ''), s)).toEqual(['ok']);
  });
  it('elige lo que está enfrente antes que lo que está de lado', () => {
    const b = (left: number, top: number, w = 80, h = 30) => ({ left, top, right: left + w, bottom: top + h });
    const from = b(100, 100);
    expect(nextBox(from, [b(300, 135), b(100, 180), b(100, 20)], 'down')).toBe(1);
    expect(nextBox(from, [b(190, 100), b(300, 100), b(185, 60)], 'right')).toBe(0);
    expect(nextBox(from, [b(190, 100)], 'left')).toBe(-1);
    // From something wide to what's under one of its ends.
    expect(nextBox(b(0, 0, 600), [b(500, 50)], 'down')).toBe(0);
  });
});
