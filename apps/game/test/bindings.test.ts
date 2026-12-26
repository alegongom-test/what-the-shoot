import { describe, expect, it } from 'vitest';
import { actionOf, bind, bindable, DEFAULT_KEYS, keysOf, parseBindings, type Action } from '../src/engine/bindings';
import { BUTTONS, DEFAULT_LAYOUT, mirror, parseLayout, spotAt, styleOf, type ButtonId } from '../src/engine/touchLayout';

const all = (k: typeof DEFAULT_KEYS) => Object.values(k).flat().filter(Boolean);

describe('teclas', () => {
  it('las de serie no se repiten y todas las acciones tienen una', () => {
    expect(new Set(all(DEFAULT_KEYS)).size).toBe(all(DEFAULT_KEYS).length);
    for (const a of Object.keys(DEFAULT_KEYS) as Action[]) expect(keysOf(DEFAULT_KEYS, a)).not.toBe('sin tecla');
  });
  it('una acción nueva no borra las teclas ya elegidas, ni les quita ninguna', () => {
    const { knife: _, ...old } = bind(DEFAULT_KEYS, 'reload', 0, 'KeyE').keys;
    expect(parseBindings(old)).toMatchObject({ reload: ['KeyE', ''], knife: ['KeyV', ''] });
    expect(parseBindings({ ...old, reload: ['KeyV', ''] })).toMatchObject({ reload: ['KeyV', ''], knife: ['', ''] });
  });
  it('asignar una tecla ocupada las intercambia', () => {
    const { keys, swapped } = bind(DEFAULT_KEYS, 'reload', 0, 'KeyG');
    expect(swapped).toBe('grenade');
    expect(actionOf(keys, 'KeyG')).toBe('reload');
    expect(actionOf(keys, 'KeyR')).toBe('grenade');
    expect(DEFAULT_KEYS.reload[0]).toBe('KeyR');
  });
  it('cualquier serie de cambios deja cada tecla en una sola acción y si una se queda vacía se avisa', () => {
    let keys = DEFAULT_KEYS;
    const names = Object.keys(DEFAULT_KEYS) as Action[];
    const codes = [...all(DEFAULT_KEYS), 'KeyE', 'KeyF', 'Mouse3'];
    for (let i = 0; i < 400; i++) {
      const before = keys;
      const r = bind(keys, names[(i * 7) % names.length]!, ((i >> 1) % 2) as 0 | 1, codes[(i * 13) % codes.length]!);
      keys = r.keys;
      expect(new Set(all(keys)).size).toBe(all(keys).length);
      for (const a of names) if (before[a].some(Boolean) && !keys[a].some(Boolean)) expect(r.swapped, `${a} tras ${i}`).toBe(a);
    }
  });
  it('lo guardado se recupera; lo roto vuelve a lo de serie', () => {
    const { keys } = bind(DEFAULT_KEYS, 'crouch', 0, 'KeyX');
    expect(parseBindings(JSON.parse(JSON.stringify(keys)))).toEqual(keys);
    for (const bad of [null, 3, 'x', {}, { forward: 'KeyW' }]) expect(parseBindings(bad)).toEqual(DEFAULT_KEYS);
    expect(bindable('Escape')).toBe(false);
    expect(bindable('F5')).toBe(false);
  });
});

describe('botones táctiles', () => {
  const ids = Object.keys(BUTTONS) as ButtonId[];
  it('de serie no se tapan en el móvil más pequeño', () => {
    const [w, h] = [568, 320];
    const c = ids.map((id) => {
      const p = DEFAULT_LAYOUT[id];
      return { id, x: p.h === 'l' ? p.x : w - p.x, y: p.v === 't' ? p.y : h - p.y, r: BUTTONS[id].size / 2 };
    });
    for (const a of c) for (const b of c) if (a.id < b.id) expect(Math.hypot(a.x - b.x, a.y - b.y), `${a.id} y ${b.id}`).toBeGreaterThanOrEqual(a.r + b.r - 1);
  });
  it('se guardan respecto a la esquina más cercana', () => {
    expect(spotAt(700, 300, 800, 360, 1.2)).toEqual({ h: 'r', v: 'b', x: 100, y: 60, s: 1.2 });
    expect(styleOf('fire', spotAt(20, 20, 800, 360, 1))).toHaveProperty('left');
  });
  it('el espejo para zurdos se deshace repitiéndolo', () => expect(mirror(mirror(DEFAULT_LAYOUT))).toEqual(DEFAULT_LAYOUT));
  it('lo guardado roto vuelve a su sitio de serie', () => {
    expect(parseLayout({ fire: { h: 'x' }, jump: { h: 'l', v: 't', x: 50, y: 60, s: 9 } })).toEqual({ ...DEFAULT_LAYOUT, jump: { h: 'l', v: 't', x: 50, y: 60, s: 2 } });
  });
});
