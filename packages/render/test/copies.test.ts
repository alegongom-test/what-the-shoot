import { BUILTIN_MAPS } from '@wts/maps';
import { prepareMap, World } from '@wts/sim';
import { Box3, Mesh, Texture, TextureLoader, type Material, type Object3D } from 'three';
import { expect, it, vi } from 'vitest';
import { MapView } from '../src/mapView';

// Sin navegador no hay dónde pintar las texturas, y aquí no importa cómo queden.
const pen: unknown = new Proxy(() => {}, {
  get: (_, k) => (k === 'getImageData' || k === 'createImageData' ? (...a: number[]) => ({ data: new Uint8ClampedArray(a.at(-1)! * a.at(-2)! * 4) }) : pen),
  apply: () => pen,
  set: () => true,
});
vi.stubGlobal('document', { createElement: () => ({ width: 1, height: 1, getContext: () => pen, toDataURL: () => '' }) });
vi.spyOn(TextureLoader.prototype, 'loadAsync').mockResolvedValue(new Texture() as never);

const meshes = (o: Object3D) => {
  const out: Mesh[] = [];
  o.traverse((m) => m instanceof Mesh && out.push(m));
  return out;
};

it('la copia de un objeto está hecha con los materiales del mapa y mide lo mismo', () => {
  const p = prepareMap(BUILTIN_MAPS.find((m) => m.id === 'warehouse')!.build());
  const { things } = new World(p.map.plan);
  const view = new MapView(p.map, { hd: false, detail: false } as never, true);
  const own = new Set(meshes(view.root).map((m) => m.material as Material));
  const seen = new Set<string>();
  for (const t of things) {
    if (!t.hides || seen.has(t.kind)) continue;
    seen.add(t.kind);
    const copy = view.copy(t);
    const list = meshes(copy);
    expect(list.length, t.kind).toBeGreaterThan(0);
    for (const m of list) {
      expect(own.has(m.material as Material), t.kind).toBe(true);
      expect(m.receiveShadow).toBe(true);
    }
    // Las mismas piezas para todos los que la lleven.
    expect(meshes(view.copy(t))[0]!.geometry).toBe(list[0]!.geometry);
    copy.updateMatrixWorld(true);
    const b = new Box3().setFromObject(copy);
    expect(b.min.y, t.kind).toBeGreaterThan(-0.03);
    expect(Math.abs(b.max.y - t.h), t.kind).toBeLessThan(0.15);
    expect(Math.abs(b.max.x - b.min.x - t.w), t.kind).toBeLessThan(0.2);
    expect(Math.abs(b.max.z - b.min.z - t.d), t.kind).toBeLessThan(0.2);
  }
  expect(seen.size).toBeGreaterThan(3);
}, 30_000);

it('lo suelto se dibuja junto, y solo se separa lo que alguien golpea', () => {
  const p = prepareMap(BUILTIN_MAPS.find((m) => m.id === 'market')!.build());
  const view = new MapView(p.map, { hd: false, detail: false } as never, true);
  view.root.updateMatrixWorld(true);
  expect(view.props.length).toBeGreaterThan(60);
  for (const q of view.props) expect(meshes(q.object), q.id).toHaveLength(0);
  /** Triángulos con algo de superficie. */
  const drawn = (m: Mesh) => {
    const i = m.geometry.index!;
    let n = 0;
    for (let k = 0; k < i.count; k += 3) n += +(i.getX(k) !== i.getX(k + 1));
    return n;
  };
  const all = meshes(view.root);
  const before = all.reduce((n, m) => n + drawn(m), 0);
  const one = view.props[Math.floor(view.props.length / 2)]!;
  one.wake();
  const own = meshes(one.object);
  expect(own.length).toBeGreaterThan(0);
  const left = all.reduce((n, m) => n + drawn(m), 0);
  expect(before - left).toBe(own.reduce((n, m) => n + drawn(m), 0));
  one.wake();
  expect(meshes(one.object)).toHaveLength(own.length);
}, 30_000);
