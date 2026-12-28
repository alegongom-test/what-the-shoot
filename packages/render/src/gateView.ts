import { GATE, type Gates, type Shutter } from '@wts/sim';
import { BoxGeometry, CanvasTexture, Color, Group, Mesh, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace, type BufferGeometry } from 'three';
import { place } from './body';
import { sharedMaterial } from './materials';
import { mergeChunks, type Chunk } from './merge';

const SLAT = 0.13;
const STEEL = ['#76808a', '#626c76'] as const;
const EDGE = '#e0a21c';

/** What a door says: where it leads to and what it costs. */
function sign(name: string, price: number): CanvasTexture {
  const c = document.createElement('canvas');
  [c.width, c.height] = [512, 288];
  const g = c.getContext('2d')!;
  g.fillStyle = '#14191e';
  g.fillRect(0, 0, 512, 288);
  g.strokeStyle = EDGE;
  g.lineWidth = 12;
  g.strokeRect(12, 12, 488, 264);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const write = (text: string, y: number, size: number, color: string) => {
    g.font = `800 ${size}px system-ui, sans-serif`;
    // Long names get smaller instead of leaving the sign.
    const wide = g.measureText(text).width;
    if (wide > 440) g.font = `800 ${Math.floor((size * 440) / wide)}px system-ui, sans-serif`;
    g.fillStyle = color;
    g.fillText(text, 256, y);
  };
  write(name, 98, 74, '#ffffff');
  write(`${price}`, 200, 104, '#ffc93c');
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Doors to pay for: a steel shutter in each way through, that rolls up when it's bought. */
export class GateView {
  readonly root = new Group();
  private list: { of: Shutter; all: Group; blind: Mesh; signs: Mesh[]; up: number }[] = [];
  private geometries: BufferGeometry[] = [];
  private signs: MeshBasicMaterial[] = [];

  constructor(gates: Gates) {
    this.signs = gates.list.map((g) => new MeshBasicMaterial({ map: sign(g.name, g.price), toneMapped: false }));
    for (const s of gates.shutters) {
      const b = s.box;
      const [w, h] = [b.hx * 2, b.y1 - b.y0];
      const all = new Group();
      // It hangs from the top: that's where it rolls up to.
      all.position.set(b.cx, b.y1, b.cz);
      all.rotation.y = Math.atan2(-b.uz, b.ux);
      const deep = Math.max(0.1, b.hz * 1.7);
      const n = Math.max(3, Math.round(h / SLAT));
      const chunks: Chunk[] = Array.from({ length: n }, (_, i) => ({ geo: new BoxGeometry(w, h / n, deep - (i % 2) * 0.03), matrix: place({ at: [0, -(i + 0.5) * (h / n), 0] }), color: new Color(i === n - 1 ? EDGE : STEEL[i % 2]) }));
      const geo = mergeChunks(chunks);
      geo.computeBoundingSphere();
      const blind = new Mesh(geo, sharedMaterial('coat'));
      blind.castShadow = blind.receiveShadow = true;
      all.add(blind);
      this.geometries.push(geo);
      const signs: Mesh[] = [];
      if (s.gate !== null) {
        const wide = Math.min(1.25, w * 0.86);
        const face = new PlaneGeometry(wide, (wide * 288) / 512);
        this.geometries.push(face);
        for (const k of [1, -1]) {
          const m = new Mesh(face, this.signs[s.gate]);
          m.position.set(0, Math.min(-0.4, b.y0 + 1.5 - b.y1), k * (deep / 2 + 0.012));
          if (k < 0) m.rotation.y = Math.PI;
          all.add(m);
          signs.push(m);
        }
      }
      this.root.add(all);
      this.list.push({ of: s, all, blind, signs, up: s.open ? 1 : 0 });
    }
    this.update(0);
  }

  update(dt: number) {
    for (const x of this.list) {
      x.up = x.of.open ? Math.min(1, x.up + dt / GATE.time) : 0;
      x.all.visible = x.up < 1;
      x.blind.scale.y = Math.max(0.02, 1 - x.up * x.up * (3 - 2 * x.up));
      for (const s of x.signs) s.visible = !x.of.open;
    }
  }

  dispose() {
    this.root.removeFromParent();
    this.geometries.forEach((g) => g.dispose());
    for (const m of this.signs) {
      m.map?.dispose();
      m.dispose();
    }
  }
}
