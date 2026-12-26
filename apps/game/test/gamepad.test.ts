import { describe, expect, it } from 'vitest';
import { bindPad, brandOf, DEFAULT_PAD, movedAxis, PAD_ACTIONS, padDown, padName, parsePad, pressedCodes, stick, sticks, type PadAction, type PadState } from '../src/engine/gamepad';

const names = Object.keys(PAD_ACTIONS) as PadAction[];
const pad = (axes: number[] = [0, 0, 0, 0], down: number[] = []): PadState => ({
  id: 'x', mapping: 'standard', axes, buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: down.includes(i), value: +down.includes(i) })),
});

describe('mando', () => {
  it('la zona muerta no hace nada y a partir de ella se empieza desde cero', () => {
    expect(stick(0.08, 0.08, 0.12)).toEqual({ x: 0, y: 0 });
    expect(stick(0.13, 0, 0.12).x).toBeCloseTo(0.0114, 3);
    expect(stick(1, 0, 0.12).x).toBeCloseTo(1);
    const d = stick(1, 1, 0.12);
    expect(Math.hypot(d.x, d.y)).toBeCloseTo(1);
  });
  it('cambia las palancas de lado y admite ejes al revés', () => {
    const p = pad([1, 0, 0, -1]);
    expect(sticks(p, DEFAULT_PAD).move.x).toBeCloseTo(1);
    expect(sticks(p, { ...DEFAULT_PAD, swap: true }).look.x).toBeCloseTo(1);
    expect(sticks(p, { ...DEFAULT_PAD, axes: ['a0-', 'a1+', 'a2+', 'a3+'] }).move.x).toBeCloseTo(-1);
  });
  it('un botón ocupado se intercambia: siempre hay uno distinto por acción', () => {
    const r = bindPad(DEFAULT_PAD.keys, 'reload', 'b0');
    expect([r.swapped, r.keys.reload, r.keys.jump]).toEqual(['jump', 'b0', 'b2']);
    let keys = DEFAULT_PAD.keys;
    for (let i = 0; i < 300; i++) {
      keys = bindPad(keys, names[(i * 5) % names.length]!, `b${(i * 7) % 17}`).keys;
      expect(new Set(Object.values(keys)).size).toBe(names.length);
    }
  });
  it('lee botones, gatillos a medias y crucetas que llegan como ejes', () => {
    expect(pressedCodes(pad([1, 0, 0, 0], [3]), DEFAULT_PAD.axes)).toEqual(['b3']);
    expect(pressedCodes(pad([0, 0, 0, 0, 0, -1]), DEFAULT_PAD.axes)).toEqual(['a5-']);
    const p = pad();
    expect(padDown({ ...p, buttons: p.buttons.map((b, i) => (i === 7 ? { pressed: false, value: 0.5 } : b)) }, 'b7')).toBe(true);
    expect(padDown(p, 'b40')).toBe(false);
  });
  it('al asignar palancas no confunde un gatillo en reposo con un movimiento', () => {
    expect(movedAxis(pad([0, 0, -1, 0]), [0, 0, -1, 0])).toBeNull();
    expect(movedAxis(pad([0, -0.9, -1, 0.2]), [0, 0, -1, 0])).toBe('a1-');
  });
  it('lo guardado se recupera y lo roto vuelve a lo de serie', () => {
    expect(parsePad(null)).toEqual(DEFAULT_PAD);
    expect(parsePad({ keys: { fire: 'zz' }, axes: ['a0+', 'a0-', 'a2+', 'a3+'], deadzone: 9, sensitivity: 'x', swap: 1 })).toEqual({ ...DEFAULT_PAD, deadzone: 0.4 });
    const saved = { ...DEFAULT_PAD, keys: bindPad(bindPad(DEFAULT_PAD.keys, 'fire', 'b5').keys, 'pause', 'b0').keys, invertY: true, names: 'playstation' as const };
    expect(parsePad(JSON.parse(JSON.stringify(saved)))).toEqual(saved);
  });
  it('nombra los botones según el mando', () => {
    expect(brandOf('DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)')).toBe('playstation');
    expect(brandOf('Xbox 360 Controller (XInput STANDARD GAMEPAD)')).toBe('xbox');
    expect([padName('b0', 'playstation'), padName('b0', 'xbox'), padName('b0', 'xbox', false), padName('a5-', 'xbox')]).toEqual(['✕', 'A', 'Botón 1', 'Eje 6 −']);
  });
});
