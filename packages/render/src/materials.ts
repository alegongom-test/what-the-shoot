import { Color, MeshStandardMaterial } from 'three';
import { patternTexture } from './patterns';
import type { Paint } from './skin';

/**
 * Materials shared by characters and weapons. Geometries carry their colours per vertex, so a
 * handful of materials covers everything and each body is drawn in a few calls.
 */
const shared = new Map<string, MeshStandardMaterial>();

const KINDS = {
  /** Cloth, rubber, skin. */
  plain: { roughness: 0.82, metalness: 0 },
  /** Gun steel. */
  metal: { roughness: 0.36, metalness: 0.75 },
  /** Painted metal. */
  coat: { roughness: 0.5, metalness: 0.35 },
  /** Lenses, visors, buckles. */
  gloss: { roughness: 0.12, metalness: 0.35 },
};

export function sharedMaterial(kind: keyof typeof KINDS): MeshStandardMaterial {
  let m = shared.get(kind);
  if (!m) shared.set(kind, (m = new MeshStandardMaterial({ ...KINDS[kind], vertexColors: true })));
  return m;
}

const FINISH = {
  matte: { roughness: 0.88, metalness: 0 },
  satin: { roughness: 0.46, metalness: 0.05 },
  metal: { roughness: 0.3, metalness: 0.8 },
};

/**
 * Material of a paint job, shared between everything painted the same. `divide`: colour already
 * in the vertices, to be cancelled.
 */
export function paintMaterial(p: Paint, opts: { divide?: Color } = {}): MeshStandardMaterial {
  const d = opts.divide;
  const key = `${p.pattern}|${p.colors.join()}|${p.scale}|${p.finish}|${d ? d.getHexString() : ''}`;
  let m = shared.get(key);
  if (m) return m;
  m = new MeshStandardMaterial({ ...FINISH[p.finish], map: patternTexture(p), vertexColors: true });
  if (d) m.color.setRGB(1 / Math.max(d.r, 0.01), 1 / Math.max(d.g, 0.01), 1 / Math.max(d.b, 0.01));
  if (shared.size > 240) {
    // Old paint jobs from the colour pickers.
    for (const [k, old] of shared) {
      if (!k.includes('|')) continue;
      old.dispose();
      shared.delete(k);
      break;
    }
  }
  shared.set(key, m);
  return m;
}
