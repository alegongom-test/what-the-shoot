import { BUILTIN_MAPS } from '@wts/maps';
import { prepareMap } from '@wts/sim';
import { Mesh, Raycaster, Texture, TextureLoader, Vector3, type BufferAttribute } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { MapView } from '../src/mapView';
import { QUALITY } from '../src/quality';

const pen: unknown = new Proxy(() => {}, {
  get: (_, k) => (k === 'getImageData' || k === 'createImageData' ? (...a: number[]) => ({ data: new Uint8ClampedArray(a.at(-1)! * a.at(-2)! * 4) }) : pen),
  apply: () => pen,
  set: () => true,
});
vi.stubGlobal('document', { createElement: () => ({ width: 1, height: 1, getContext: () => pen, toDataURL: () => '' }) });
vi.spyOn(TextureLoader.prototype, 'loadAsync').mockResolvedValue(new Texture() as never);

describe('huecos dibujados', () => {
  for (const id of BUILTIN_MAPS.map((m) => m.id))
    it(`en ${id}, cada celda se dibuja donde la pone la simulación`, () => {
      const prepared = prepareMap(BUILTIN_MAPS.find((m) => m.id === id)!.build());
      prepared.world.allowBreaks(2);
      const breaks = prepared.world.breaks!;
      const view = new MapView(prepared.map, QUALITY.medium, false, prepared.world);
      view.root.updateMatrixWorld(true);
      const meshes: Mesh[] = [];
      view.root.traverse((o) => (o as Mesh).isMesh && (o as Mesh).geometry.getAttribute('aHole') && !(o as Mesh).castShadow && meshes.push(o as Mesh));
      const ray = new Raycaster();
      const wrong: string[] = [];
      let [good, all] = [0, 0];
      for (let c = 0; c < breaks.state.length; c += 7) {
        if (!breaks.canBreak(c)) continue;
        const { at, n, thick } = breaks.place(c);
        for (const side of [1, -1]) {
          all++;
          const d = new Vector3(n.x, n.y, n.z).multiplyScalar(-side);
          ray.set(new Vector3(at.x, at.y, at.z).addScaledVector(d, -(thick / 2 + 0.05)), d);
          ray.far = 0.12;
          const hit = ray.intersectObjects(meshes, false)[0];
          let k = 'nada';
          if (hit) {
            const a = (hit.object as Mesh).geometry.getAttribute('aHole') as BufferAttribute;
            const base = a.getZ(hit.face!.a);
            const p = breaks.panelOf(c);
            const [u, v] = breaks.coords(p, hit.point);
            k = base < 0 ? 'sin panel' : base !== p.base ? 'otro panel' : Math.floor(u) + Math.floor(v) * p.nx + p.base === c ? 'bien' : 'otra celda';
          }
          if (k === 'bien') good++;
          else wrong.push(`${k} ${c} ${side} ${[at.x, at.y, at.z].map((x) => x.toFixed(2))} n ${n.x.toFixed(1)},${n.y},${n.z.toFixed(1)}`);
        }
      }
      // Alguna queda detrás de algo pegado a la pared.
      expect(good / all, wrong.slice(0, 6).join(' | ')).toBeGreaterThan(0.995);
    }, 60000);
});
