import { TOUGH, type Piece } from './breaks';
import type { Match, Player } from './match';
import type { Vec3 } from './world';

/** Putting back together what's broken: looking at it from close up, with the "use" button held. */
export const MEND = { time: 2, reach: 2.2, cost: 50, blow: 0.45, earshot: 25 };

export interface Mendable {
  /** Same place, same key. */
  key: string;
  name: string;
  at: Vec3;
  cost: number;
  /** First cell of a stretch of wall or floor, or a piece. */
  stretch: number | null;
  piece: Piece | null;
}

export function mendable(m: Match, p: Player, eye: Vec3, look: Vec3): Mendable | null {
  const { world } = m;
  const { breaks } = world;
  if (!breaks?.changes || !p.alive || p.down > 0) return null;
  const cost = m.mode.coop ? MEND.cost : 0;
  const on = (t: number) => ({ x: eye.x + look.x * t, y: eye.y + look.y * t, z: eye.z + look.z * t });
  const hit = world.raycast(eye, look, MEND.reach, 'shot', (b) => !!b.loose || !!b.pane, true);
  const of = (piece: Piece | null, at: Vec3): Mendable | null => piece && piece.state ? { key: `p${piece.index}`, name: piece.fence ? 'valla' : (world.things[piece.item!]?.name ?? 'mueble').toLowerCase(), at, cost, stretch: null, piece } : null;
  for (const f of world.fencesAhead(eye, look, hit?.t ?? MEND.reach)) {
    const at = on(f.t);
    const found = of(breaks.pieceOf(f.box, at), at);
    if (found) return found;
  }
  if (!hit) return null;
  const at = on(hit.t);
  if (hit.panel === undefined) return of(breaks.pieceOf(hit.box, at), at);
  const stretch = breaks.brokenStretch(hit.panel, at);
  return stretch === null ? null : { key: `s${stretch}`, name: breaks.panels[hit.panel]!.hp === TOUGH.floor ? 'suelo' : 'pared', at, cost, stretch, piece: null };
}
