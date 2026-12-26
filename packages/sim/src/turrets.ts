import { chestAt, type Match, type Player } from './match';
import { WALL, type BuiltKind, type Wall } from './walls';
import type { ProjectileSpec } from './weapons';
import type { Vec3 } from './world';

/** What can be put up in the shop, barricades included. Each shot of a turret wears it out a little. */
export interface BuildDef {
  id: BuiltKind;
  name: string;
  description: string;
  price: number;
  health: number;
  range: number;
  /** Seconds between shots, damage of each and health it costs. */
  every: number;
  damage: number;
  wear: number;
}
/** The order matters: the network sends positions in this list. */
export const BUILDS: BuildDef[] = [
  { id: 'wall', name: 'Barricada', description: 'Se levanta delante de ti: se dispara a través y se salta por encima.', price: 400, health: WALL.health, range: 0, every: 0, damage: 0, wear: 0 },
  { id: 'gun', name: 'Ametralladora', description: 'Dispara sin parar a quien tenga más cerca.', price: 1500, health: 380, range: 16, every: 0.16, damage: 9, wear: 0.4 },
  { id: 'rocket', name: 'Lanzamisiles', description: 'Un misil guiado cada poco: ideal contra grupos. No te hace daño.', price: 2500, health: 380, range: 24, every: 2.6, damage: 100, wear: 5 },
  { id: 'freezer', name: 'Congeladora', description: 'Los que estén cerca van a la mitad de velocidad.', price: 1600, health: 420, range: 7, every: 0.3, damage: 0, wear: 0.7 },
  { id: 'tesla', name: 'Bobina', description: 'Una descarga que salta entre los que se acercan.', price: 2000, health: 400, range: 6.5, every: 1.3, damage: 48, wear: 2.2 },
  { id: 'bait', name: 'Muñeco', description: 'Baila y los atrae. Cuando lo rompen, explota.', price: 1000, health: 260, range: 10, every: 0, damage: 190, wear: 0 },
];
export const buildById = (id: BuiltKind | undefined) => BUILDS.find((b) => b.id === (id ?? 'wall'))!;
/** Of all there can be at once, not counting barricades. */
export const MAX_TURRETS = 6;
const REFUND = 0.5;
const ROCKET: ProjectileSpec = { speed: 15, gravity: 0, radius: 2.8, damage: 100, life: 3, homing: 4, safe: true };
export const turretSpec = (id: string) => (id === 'turret-rocket' ? ROCKET : undefined);

/** Points one gets back for taking it away: half of what it cost, less the wear. */
export const refundOf = (w: Wall) => Math.round((buildById(w.kind).price * REFUND * Math.max(0, w.health)) / buildById(w.kind).health / 10) * 10;
export const muzzleOf = (w: Vec3): Vec3 => ({ x: w.x, y: w.y + 1.15, z: w.z });

const gap = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/** One step of all of them. Only where the match is decided. */
export function stepTurrets(m: Match, dt: number) {
  for (const w of [...m.walls]) {
    if (!w.kind || w.kind === 'wall' || w.kind === 'bait') continue;
    const d = buildById(w.kind);
    const from = muzzleOf(w);
    const owner = m.player(w.owner) ?? m.people[0] ?? null;
    const near = (q: Player) => !!q.foe && q.alive && gap(from, chestAt(q)) < d.range && m.world.sees(from, chestAt(q));
    w.wait = Math.max(-dt, w.wait - dt);
    if ((w.think -= dt) <= 0) {
      w.think = 0.25;
      w.target = m.players.filter(near).sort((a, b) => gap(from, a) - gap(from, b))[0]?.id ?? null;
    }
    const t = m.player(w.target);
    if (!t?.alive) continue;
    const c = chestAt(t);
    const l = gap(from, c) || 1;
    const dir = { x: (c.x - from.x) / l, y: (c.y - from.y) / l, z: (c.z - from.z) / l };
    w.aim = Math.atan2(-dir.x, -dir.z);
    if (w.wait > 0) continue;
    w.wait += d.every;
    switch (w.kind) {
      case 'gun': {
        const hit = m.rng.next() < 0.85;
        const off = () => (hit ? 0 : (m.rng.next() - 0.5) * 1.2);
        m.events.push({ type: 'zap', from, to: { x: c.x + off(), y: c.y + off(), z: c.z + off() }, gun: true });
        if (hit) m.damage(owner, t, d.damage, 'turret-gun', false, c, dir);
        break;
      }
      case 'rocket':
        m.projectiles.push({ id: m.newId(), owner: owner?.id ?? '', weapon: 'turret-rocket', spec: ROCKET, x: from.x + dir.x * 0.5, y: from.y + 0.15, z: from.z + dir.z * 0.5, vx: dir.x * ROCKET.speed, vy: dir.y * ROCKET.speed + 1.5, vz: dir.z * ROCKET.speed, age: 0, target: t.id });
        m.events.push({ type: 'pop', at: from });
        break;
      case 'freezer':
        for (const q of m.players) if (near(q)) q.foe!.cold = Math.max(q.foe!.cold, 0.6);
        break;
      case 'tesla': {
        const chain = hops(m, from, t, 3, 4.5);
        m.events.push({ type: 'arc', from, to: chain.map(chestAt) });
        for (const q of chain) {
          q.foe!.cold = Math.max(q.foe!.cold, 0.4);
          m.damage(owner, q, d.damage, 'turret-tesla', false, chestAt(q), dir, true);
        }
      }
    }
    w.health -= d.wear;
    if (w.health <= 0) m.hitWall(w, 0);
  }
}

/** Where a ray goes that jumps from one to the closest next one, never back. */
export function hops(m: Match, from: Vec3, first: Player, more: number, reach: number): Player[] {
  const out = [first];
  while (out.length <= more) {
    const last = chestAt(out[out.length - 1]!);
    let best: Player | null = null;
    let far = reach;
    for (const q of m.players) {
      if (!q.foe || !q.alive || out.includes(q)) continue;
      const l = gap(last, chestAt(q));
      if (l < far && m.world.sees(last, chestAt(q))) {
        far = l;
        best = q;
      }
    }
    if (!best) break;
    out.push(best);
  }
  return out;
}
