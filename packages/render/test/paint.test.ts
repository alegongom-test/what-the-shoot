import { describe, expect, it } from 'vitest';
import { buildRig, kindOf, paintAll, patternPixels, PATTERNS, PIECE_KINDS, PIECES, PRESETS, type Paint, type PatternId, type PieceId, type PieceKind } from '../src';
import { bodyParts } from '../src/body';
import { mergeChunks } from '../src/merge';
import { paintMaterial } from '../src/materials';
import { PATTERN_TILE } from '../src/patterns';

const COLORS: Paint['colors'] = ['#ff0000', '#00ff00', '#0000ff', '#ffffff'];
const patterns = Object.keys(PATTERNS) as PatternId[];
const kinds = Object.keys(PIECE_KINDS) as PieceKind[];
const paint = (pattern: PatternId): Paint => ({ pattern, colors: [...COLORS], scale: 1, finish: 'satin' });
const uncovered = { hand: ['bare', 'fingerless'], forearm: ['bare'], arm: ['short'], shin: ['shorts'] } as Partial<Record<PieceKind, string[]>>;

/** Share of the painted surface of a piece that shows each colour of the pattern. */
function shares(id: PieceId, model: string, pattern: PatternId): number[] | null {
  const s = structuredClone(PRESETS[0]!);
  s.pieces[id].model = model;
  const parts = bodyParts(s, [id]).filter((p) => p.role === 'paint' && p.piece === id);
  if (!parts.length) return null;
  const SIZE = 128;
  const px = patternPixels(paint(pattern), SIZE);
  const g = mergeChunks(parts);
  const [pos, uv, ix] = [g.getAttribute('position'), g.getAttribute('uv'), g.index!];
  const seen = [0, 0, 0, 0];
  const cell = (v: number) => Math.floor(((((v / PATTERN_TILE) % 1) + 1) % 1) * SIZE);
  for (let i = 0; i < ix.count; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => ix.getX(i + k)) as [number, number, number];
    const d = (q: number) => [pos.getX(q) - pos.getX(a), pos.getY(q) - pos.getY(a), pos.getZ(q) - pos.getZ(a)] as [number, number, number];
    const [u, v] = [d(b), d(c)];
    const size = Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]);
    for (const [x, y, z] of [[1 / 3, 1 / 3, 1 / 3], [0.8, 0.1, 0.1], [0.1, 0.8, 0.1], [0.1, 0.1, 0.8]] as const) {
      const at = (k: 'getX' | 'getY') => cell(uv[k](a) * x + uv[k](b) * y + uv[k](c) * z);
      const o = (at('getY') * SIZE + at('getX')) * 4;
      const [r, gr, bl] = [px[o]! > 100, px[o + 1]! > 100, px[o + 2]! > 100];
      seen[r && gr && bl ? 3 : r ? 0 : gr ? 1 : 2]! += size;
    }
  }
  const all = seen.reduce((p, q) => p + q);
  return seen.map((n) => n / all);
}

describe('la misma pintura en todo el cuerpo', () => {
  it.each(patterns)('%s llega a todas las piezas, sea cual sea la malla de cada una', (pattern) => {
    for (const preset of PRESETS)
      for (const kind of kinds)
        for (const model of Object.keys(PIECE_KINDS[kind].models)) {
          const before = structuredClone(preset);
          for (const p of PIECES) if (kindOf(p) === kind) before.pieces[p].model = model;
          const after = paintAll(before, paint(pattern), 'body');
          for (const p of PIECES) {
            const bare = kindOf(p) === 'head' && after.pieces[p].model === 'face';
            if (bare) expect(after.pieces[p]).toEqual(before.pieces[p]);
            else expect(after.pieces[p]).toEqual({ ...paint(pattern), model: after.pieces[p].model });
            expect(uncovered[kindOf(p)] ?? []).not.toContain(after.pieces[p].model);
          }
          // The one it came from stays as it was.
          expect(before.pieces.torso).toEqual({ ...preset.pieces.torso, model: before.pieces.torso.model });
        }
  });
  it('manos y pies llevan ese material en el cuerpo y en primera persona', () => {
    const material = paintMaterial(paint('woodland'));
    for (const preset of PRESETS) {
      const s = paintAll(preset, paint('woodland'), 'body');
      for (const only of [PIECES, ['armL', 'armR', 'forearmL', 'forearmR', 'handL', 'handR'] as PieceId[]]) {
        const rig = buildRig(s, only, true);
        for (const id of only) {
          if (['none', 'face', 'belt'].includes(s.pieces[id].model)) continue;
          expect(rig.meshes.some((m) => m.userData.piece === id && m.material === material), `${preset.name}: ${id}`).toBe(true);
        }
        rig.dispose();
      }
    }
  });
  it('solo en la ropa, deja como estaban la cabeza, los guantes y las botas', () => {
    const s = paintAll(PRESETS[6]!, paint('hex'), 'cloth');
    for (const p of PIECES) {
      if (['head', 'hand', 'foot'].includes(kindOf(p))) expect(s.pieces[p]).toEqual(PRESETS[6]!.pieces[p]);
      else expect(s.pieces[p]).toEqual({ ...paint('hex'), model: PRESETS[6]!.pieces[p].model });
    }
  });
});

describe('el estampado se distingue en cada pieza', () => {
  it.each(patterns.filter((p) => p !== 'solid'))('%s: ninguna pieza parece lisa', (pattern) => {
    for (const id of PIECES)
      for (const model of Object.keys(PIECE_KINDS[kindOf(id)].models)) {
        const s = shares(id, model, pattern);
        if (s) expect(Math.max(...s), `${id} ${model}`).toBeLessThan(0.86);
      }
  });
});
