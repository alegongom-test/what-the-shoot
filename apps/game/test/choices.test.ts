import { describe, expect, it } from 'vitest';
import { beside, step } from '../src/ui/choices';

const ui = import.meta.glob('../src/**/*.vue', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

describe('listas para elegir', () => {
  const list = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  it('cambia sin abrirse y se para en los extremos', () => {
    expect(step(list, 'a', 1)?.id).toBe('b');
    expect(step(list, 'a', -1)).toBeNull();
    expect(step(list, 'c', 1)).toBeNull();
    // Something that's no longer there: the first one.
    expect(step(list, 'z', 1)?.id).toBe('a');
  });
  it('se abre hacia donde cabe y sin salirse de la pantalla', () => {
    const low = beside({ left: 900, right: 1000, top: 700, bottom: 740 }, 1000, 780, 300);
    expect(low.bottom).toBe('85px');
    expect(low.top).toBeUndefined();
    expect(parseFloat(low.left!) + parseFloat(low.minWidth!)).toBeLessThanOrEqual(992);
    const high = beside({ left: 20, right: 120, top: 40, bottom: 80 }, 360, 640, 900);
    expect(high.top).toBe('85px');
    expect(parseFloat(high.maxHeight!)).toBeLessThanOrEqual(640 - 85);
  });
  it('no queda ningún desplegable del navegador, que con mando no se abre', () => {
    expect(Object.keys(ui).length).toBeGreaterThan(15);
    for (const [file, code] of Object.entries(ui)) expect(code, file).not.toMatch(/<select\b/);
  });
});
