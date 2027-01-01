import { chestAt, type Match, type Player } from './match';
import { SHRUNK } from './havoc';
import { isWeapon, weaponById } from './weapons';

/**
 * What the crazy weapons do to people: freezing, dancing, floating, shrinking and flying about. (The
 * undead have their own, in horde.ts.) It's played with each input, so a client foresees its own.
 */

/** Whether any of it can happen to them now. */
export const ail = (q: Player) => q.alive && !q.foe && !q.ride && !q.decoyOf && q.protectedFor <= 0;

/** How much harder a blow is for people in that state, and with that weapon. */
export function onPeople(by: Player, q: Player, weapon: string): number {
  const own = isWeapon(weapon) ? (weaponById(weapon).crazy?.people ?? 1) : 1;
  return own * (q.frozen > 0 && weapon !== 'ventisca' ? 1.6 : 1) * (q.shrunk > 0 ? SHRUNK.frail : 1) * (by.shrunk > 0 ? 0.5 : 1);
}

/** One step of it: what's left, and what it doesn't let them do. */
export function dazed(m: Match, p: Player, dt: number) {
  if (p.foe || p.decoyOf) return;
  const { frozen, dance, float } = p;
  p.chill = Math.max(0, p.chill - 0.25 * dt);
  // (What travels is rounded: a leftover would last one step more on one side than on the other.)
  for (const k of ['frozen', 'dance', 'float', 'shrunk', 'tossed'] as const) p[k] = p[k] - dt < 1e-3 ? 0 : p[k] - dt;
  p.size = p.shrunk > 0 ? SHRUNK.size : 1;
  const idle = { jump: false, sprint: false, fire: false, ads: false, grenade: false, knife: false, power: false };
  if (frozen > 0) p.input = { ...p.input, ...idle, forward: 0, right: 0, reload: false, use: false, slot: null };
  else if (dance > 0) p.input = { ...p.input, ...idle, forward: p.input.forward * 0.45, right: p.input.right * 0.45 };
  if (float > 0) {
    // Up, a while there, and down all at once.
    p.grounded = false;
    p.vy = p.float > 0 ? Math.max(0, p.float - 0.6) * 2.9 + m.gravity * dt : -10;
  }
  if (p.shrunk > 0 && !m.replica) underfoot(m, p);
}

/** Somebody of the usual size walks over a small one. */
function underfoot(m: Match, p: Player) {
  const by = m.players.find((o) => {
    if (!o.alive || o.foe || o.decoyOf || o.shrunk > 0 || p.protectedFor > 0 || !m.enemies(o, p) || Math.abs(o.y - p.y) > 0.9) return false;
    const [dx, dz] = [p.x - o.x, p.z - o.z];
    const l = Math.hypot(dx, dz);
    return l < 0.8 && (o.vx * dx + o.vz * dz) / (l || 1) > 1.5;
  });
  if (!by) return;
  m.events.push({ type: 'squash', at: { x: p.x, y: p.y, z: p.z } });
  m.damage(by, p, 1e4, 'squash', false, chestAt(p), { x: 0, y: -1, z: 0 });
}

/** Whoever was thrown stops short against something solid. `moved`: how fast it really went, m/s. */
export function crashed(m: Match, p: Player, moved: number) {
  const wanted = Math.hypot(p.vx, p.vz);
  if (wanted < 7 || moved > wanted * 0.35) return;
  const dir = { x: p.vx / wanted, y: 0, z: p.vz / wanted };
  p.vx *= -0.2;
  p.vz *= -0.2;
  if (m.replica) return;
  m.events.push({ type: 'crash', at: chestAt(p) });
  m.damage(m.player(p.tossedBy) ?? null, p, Math.min(60, wanted * 4), 'crash', false, chestAt(p), dir, true);
}

/** And comes back to the ground. */
export function landed(m: Match, p: Player, speed: number) {
  p.tossed = 0;
  if (speed > 7.5) m.damage(m.player(p.tossedBy) ?? null, p, (speed - 7) * 10 * m.splash(p), 'fall', false, chestAt(p), { x: 0, y: -1, z: 0 }, true);
}
