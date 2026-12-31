import { eyeAt, forwardOf, JUMP, SPEED, type Match, type Player } from './match';
import { roomFor, slideThing, thingBox, thingFits, thingHealth, thingRadius, tidySpot, wrapAngle, type Thing } from './things';
import { STEP, WADE, type BoxCollider, type Vec3 } from './world';

/**
 * Hide and seek: everybody but one takes the shape of an object of the map, and has to last until
 * the end. The hunters are team `a` and the objects `b`, though it isn't told as teams.
 */
export const HUNT = {
  /** Seconds to choose and hide, of the hunt itself, and with everything in sight at the end. */
  choose: 30, hunt: 300, reveal: 10,
  /** Seconds to come back as a hunter, once found. A hunter out of health doesn't come back. */
  found: 5,
  /** What a hunter gets back with each find, and loses with each shot at nothing (share of its damage, and the least) and each stab at a real object. */
  heal: 35, toll: 0.1, least: 2, blade: 5,
  /** The blow of an object. */
  blow: { damage: 2, every: 2, reach: 1.8 },
  /** How far one may copy from: choosing, and during the hunt. */
  reach: { choose: 14, hunt: 3 }, swaps: 1,
  /** Seconds between noises: usually, and in the last `end` seconds; and between two on purpose. */
  whistle: { every: 45, last: 15, end: 60, own: 3, heard: 30 },
  /** The last one: how often its area is told, for how long, and how wide it is. */
  zone: { every: 20, shown: 8, r: 6 },
} as const;
export const HUNT_POINTS = { alive: 10, each: 30, dare: 15, near: 8, wait: 15, blow: 5, survive: 100, find: 50 };

/** The shape somebody has taken. */
export interface Form {
  thing: Thing;
  yaw: number;
  /** Still, lined up with the walls and as solid as a real one. */
  fixed: boolean;
}
/** What everybody knows about how it's going. */
export interface HuntState {
  phase: 'choose' | 'hunt' | 'reveal';
  left: number;
  /** Objects not found yet, and how many there were. */
  hidden: number;
  total: number;
  /** Around where the last one is. */
  zone: (Vec3 & { r: number; left: number }) | null;
  won: 'hunters' | 'props' | null;
}
export const freshHunt = (): HuntState => ({ phase: 'choose', left: HUNT.choose, hidden: 0, total: 0, zone: null, won: null });

export const isHunter = (p: Pick<Player, 'team'>) => p.team === 'a';
/** Whether it's one of those who hide, with or without a shape yet. */
export const isProp = (p: Pick<Player, 'team'>) => p.team === 'b';
/** What a shot that hits nobody costs. */
export const tollOf = (def: { damage: number; pellets: number }) => Math.max(HUNT.least, Math.round(def.damage * def.pellets * HUNT.toll));
export const maxHealth = (p: Player) => (p.form ? thingHealth(p.form.thing) : 100);

// ---------- what an object does, also foreseen by a client ----------
/** Where an object sees from: behind and above it, closer when there's something in the way. */
export function viewOf(m: Match, p: Player): { eye: Vec3; back: number } {
  if (!p.form) return { eye: eyeAt(p), back: 0 };
  const { w, d, h } = p.form.thing;
  const real = (b: BoxCollider) => !!b.loose;
  const from = { x: p.x, y: p.y + h * 0.6, z: p.z };
  const up = h * 0.4 + 0.4;
  const roof = m.world.raycast(from, { x: 0, y: 1, z: 0 }, up + 0.15, 'shot', real);
  const eye = { ...from, y: from.y + (roof ? Math.max(0, roof.t - 0.15) : up) };
  const f = forwardOf(p.yaw, p.pitch);
  const far = 1.7 + Math.hypot(w, d, h) * 0.6;
  const wall = m.world.raycast(eye, { x: -f.x, y: -f.y, z: -f.z }, far + 0.2, 'shot', real);
  const back = wall ? Math.max(0.05, wall.t - 0.2) : far;
  return { eye: { x: eye.x - f.x * back, y: Math.max(0.1, eye.y - f.y * back), z: eye.z - f.z * back }, back };
}

/** The object under the crosshair, if one may turn into it now. */
export function aimedThing(m: Match, p: Player): Thing | null {
  const h = m.hunt;
  if (!h || !p.alive || !isProp(p) || h.phase === 'reveal' || (h.phase === 'hunt' && p.swaps <= 0)) return null;
  const reach = HUNT.reach[h.phase];
  const { eye, back } = viewOf(m, p);
  const hit = m.world.raycast(eye, forwardOf(p.yaw, p.pitch), reach + back + 1, 'shot');
  const t = hit?.box?.item !== undefined ? m.world.things[hit.box.item]! : null;
  if (!t?.hides || t.kind === p.form?.thing.kind) return null;
  const f = forwardOf(p.yaw, p.pitch);
  const at = { x: eye.x + f.x * hit!.t, y: eye.y + f.y * hit!.t, z: eye.z + f.z * hit!.t };
  return Math.hypot(at.x - p.x, (at.y - p.y) * 0.5, at.z - p.z) <= reach ? t : null;
}

/** Takes a shape. False when there's no room for it. */
export function become(m: Match, p: Player, t: Thing, force = false): boolean {
  if (p.form) {
    p.form.fixed = false;
    m.settle();
  }
  const spot = roomFor(m.world, t, p, t.yaw) ?? (force ? { x: p.x, y: p.y, z: p.z, yaw: t.yaw } : null);
  if (!spot) return false;
  const share = p.form ? p.health / maxHealth(p) : 1;
  Object.assign(p, { x: spot.x, y: spot.y, z: spot.z, vx: 0, vz: 0, crouch: 0, ads: 0, sprinting: false, form: { thing: t, yaw: spot.yaw, fixed: false } });
  p.health = Math.max(1, Math.round(thingHealth(t) * share));
  m.events.push({ type: 'morph', player: p.id, at: { x: p.x, y: p.y + t.h / 2, z: p.z } });
  return true;
}

function settleDown(m: Match, p: Player, f: Form) {
  if (!f.fixed) {
    if (!p.grounded) return;
    const at = tidySpot(m.world, f.thing, p, f.yaw);
    [p.x, p.z, f.yaw, f.fixed] = [at.x, at.z, wrapAngle(at.yaw), true];
    p.vx = p.vz = 0;
  } else {
    // Once more: a quarter turn, if there's room.
    f.fixed = false;
    m.settle();
    for (const q of [1, 2, 3]) {
      const yaw = wrapAngle(f.yaw + (q * Math.PI) / 2);
      if (!thingFits(m.world, f.thing, p.x, p.z, p.y, yaw)) continue;
      f.yaw = yaw;
      break;
    }
    f.fixed = true;
  }
  m.settle();
}

/** What an object does in one step, instead of shooting. */
export function actThing(m: Match, p: Player, dt: number) {
  const i = p.input;
  const h = m.hunt!;
  p.cooldown = Math.max(0, p.cooldown - dt);
  const press = { fire: i.fire && !p.prevFire, fix: i.crouch && !p.prevCrouch, swap: i.reload && !p.prevReload, whistle: i.grenade && !p.prevGrenade };
  [p.prevFire, p.prevCrouch, p.prevReload, p.prevGrenade] = [i.fire, i.crouch, i.reload, i.grenade];
  if (p.form && press.fix) settleDown(m, p, p.form);
  if (m.replica) return;
  if (h.phase === 'choose' ? press.fire : h.phase === 'hunt' && press.swap) {
    const t = aimedThing(m, p);
    if (t) {
      if (!become(m, p, t)) m.events.push({ type: 'cramped', player: p.id });
      else if (h.phase === 'hunt') p.swaps--;
    }
  }
  if (h.phase !== 'hunt') return;
  if (press.fire && p.cooldown <= 0) blow(m, p);
  if (press.whistle) m.keeper?.dare(p);
}

/** A knock on whichever hunter is closest in front. */
function blow(m: Match, p: Player) {
  const { damage, every, reach } = HUNT.blow;
  p.cooldown = every;
  m.events.push({ type: 'blow', player: p.id, at: { x: p.x, y: p.y + p.form!.thing.h * 0.6, z: p.z } });
  const f = forwardOf(p.yaw, 0);
  const own = Math.max(p.form!.thing.w, p.form!.thing.d) / 2;
  let best: { q: Player; d: number } | null = null;
  for (const q of m.players) {
    if (!q.alive || !isHunter(q) || q.y > p.y + p.form!.thing.h + 1 || q.y + 1.8 < p.y) continue;
    const [dx, dz] = [q.x - p.x, q.z - p.z];
    const d = Math.hypot(dx, dz);
    const ahead = d < 0.6 || (dx * f.x + dz * f.z) / d > 0.5;
    if (d - own > reach || d >= (best?.d ?? Infinity) || !ahead) continue;
    if (m.world.sees({ x: p.x, y: p.y + p.form!.thing.h * 0.8, z: p.z }, eyeAt(q))) best = { q, d };
  }
  if (!best) return;
  const { q, d } = best;
  const was = q.health;
  m.damage(p, q, damage, 'blow', false, { x: q.x, y: q.y + 1, z: q.z }, { x: (q.x - p.x) / (d || 1), y: 0, z: (q.z - p.z) / (d || 1) });
  if (q.health < was || !q.alive) p.score += HUNT_POINTS.blow;
}

/** How somebody with a shape gets around: it turns only by moving, and fits where its size does. */
export function moveThing(m: Match, p: Player, dt: number) {
  const f = p.form!;
  const t = f.thing;
  const i = p.input;
  const w = m.world;
  p.yaw = i.yaw;
  p.pitch = Math.max(-1.5, Math.min(1.5, i.pitch));
  p.crouch = Math.max(0, p.crouch - dt * 7);
  const jump = i.jump && !p.prevJump;
  p.prevJump = i.jump;
  let [a, b] = [i.forward, i.right];
  const mag = Math.hypot(a, b);
  if (mag > 1) [a, b] = [a / mag, b / mag];
  if (f.fixed) {
    if (mag < 0.15 && !jump) {
      p.vx = p.vy = p.vz = 0;
      p.sprinting = false;
      return;
    }
    f.fixed = false;
    m.settle();
  }
  const [sin, cos] = [Math.sin(p.yaw), Math.cos(p.yaw)];
  const wading = w.depth(p) > WADE.from;
  p.sprinting = !wading && i.sprint && a > 0.4;
  // The big ones are a bit slower.
  const speed = (p.sprinting ? SPEED.sprint * 0.95 : SPEED.run) * (1 - 0.14 * Math.min(1, t.w * t.d * t.h)) * (wading ? WADE.slow : 1);
  const k = 1 - Math.exp(-dt * (p.grounded ? 14 : 3));
  p.vx += ((-sin * a + cos * b) * speed - p.vx) * k;
  p.vz += ((-cos * a - sin * b) * speed - p.vz) * k;
  if (jump && p.grounded) {
    p.vy = JUMP;
    p.grounded = false;
    m.events.push({ type: 'jump', player: p.id, at: { x: p.x, y: p.y, z: p.z } });
  }

  const v = Math.hypot(p.vx, p.vz);
  if (v > 0.6 && mag > 0.15) {
    // The long side goes first, or it wouldn't get through a door; the rest, by the shortest way.
    const way = Math.atan2(-p.vx, -p.vz) + (t.w > t.d * 1.3 ? Math.PI / 2 : 0);
    const every = Math.max(t.w, t.d) > Math.min(t.w, t.d) * 1.3 ? Math.PI : Math.PI / 2;
    const off = wrapAngle(way - f.yaw);
    const turn = off - Math.round(off / every) * every;
    const yaw = wrapAngle(f.yaw + Math.max(-dt * 7, Math.min(dt * 7, turn)));
    const q = slideThing(w, t, p.x, p.z, p.y, yaw, p.grounded ? STEP : 0.25);
    if (q.free && Math.hypot(q.x - p.x, q.z - p.z) < 0.15) [f.yaw, p.x, p.z] = [yaw, q.x, q.z];
  }

  const foot = Math.min(0.17, thingRadius(t));
  const tall = Math.min(t.h, 1.95);
  const head = Math.min(0.3, t.h) * 0.5;
  const n = Math.max(1, Math.ceil((v * dt) / 0.08));
  for (let s = 0; s < n; s++) {
    const [x0, z0] = [p.x, p.z];
    const q = slideThing(w, t, x0 + (p.vx * dt) / n, z0 + (p.vz * dt) / n, p.y, f.yaw, p.grounded ? STEP : 0.25);
    // Wedged: it stays, unless it already was.
    if (!q.free && slideThing(w, t, x0, z0, p.y, f.yaw, STEP).free) break;
    [p.x, p.z] = [q.x, q.z];
    if (!p.grounded) continue;
    const g = w.groundHeight(p.x, p.z, p.y + STEP, foot, true);
    if (g <= p.y - STEP) p.grounded = false;
    else if (g > p.y + 0.02 && w.ceilingHeight(p.x, p.z, g + head, foot, true) < g + tall) [p.x, p.z] = [x0, z0];
    else p.y = g;
  }

  if (p.grounded) {
    p.vy = 0;
    p.stride += v * dt;
    if (p.stride > 1.6) {
      p.stride = 0;
      if (v > 1) m.events.push({ type: 'step', player: p.id, at: { x: p.x, y: p.y, z: p.z }, loud: p.sprinting });
    }
  } else {
    p.vy -= m.gravity * dt;
    let y = p.y + p.vy * dt;
    if (p.vy > 0) {
      const c = w.ceilingHeight(p.x, p.z, p.y + tall * 0.5, foot, true);
      if (y + tall > c) {
        y = Math.max(p.y - 0.05, c - tall);
        p.vy = 0;
      }
    } else {
      const g = w.groundHeight(p.x, p.z, p.y + 0.25, foot, true);
      if (y <= g) {
        y = g;
        p.grounded = true;
        if (p.vy < -3) m.events.push({ type: 'land', player: p.id, at: { x: p.x, y, z: p.z } });
        p.vy = 0;
      }
    }
    p.y = y;
  }
  // Bodies don't overlap. (Those that stay put are solid already.)
  for (const q of m.players) {
    if (q === p || !q.alive || q.form?.fixed || q.y > p.y + tall - 0.05 || p.y > q.y + (q.form?.thing.h ?? 1.8) - 0.05) continue;
    const [dx, dz] = [p.x - q.x, p.z - q.z];
    const d = Math.hypot(dx, dz);
    const min = thingRadius(t) + (q.form ? thingRadius(q.form.thing) : 0.28);
    if (d >= min) continue;
    const push = Math.min(min - d, dt * 3);
    const r = slideThing(w, t, p.x + (d > 1e-4 ? dx / d : 1) * push, p.z + (d > 1e-4 ? dz / d : 0) * push, p.y, f.yaw);
    if (r.free) [p.x, p.z] = [r.x, r.z];
  }
}

export const formBox = (p: Player) => thingBox(p.form!.thing, p, p.form!.yaw);

// ---------- who runs it ----------
interface Score {
  alive: number;
  dared: number;
}
/** Roles, time, noises and points. Only where the match is decided: a client's copy gets the result. */
export class Hunt {
  readonly state = freshHunt();
  private scores = new Map<string, Score>();
  private started = false;
  private zoneIn = 0;

  constructor(
    private m: Match,
    /** Who has to be the first hunter, or those who have already been. */
    private first: string | null = null,
    private been: ReadonlySet<string> = new Set(),
  ) {}

  /** Who began as the hunter. */
  hunter: string | null = null;

  private get props() {
    return this.m.people.filter((p) => isProp(p) && p.alive);
  }
  /** Nobody left to seek, nor anybody about to. */
  private get spent() {
    const { people } = this.m;
    return people.some(isHunter) && !people.some((p) => (isHunter(p) ? p.alive : !p.alive));
  }
  private score(p: Player): Score {
    let s = this.scores.get(p.id);
    if (!s) this.scores.set(p.id, (s = { alive: 0, dared: -99 }));
    return s;
  }

  tick(dt: number) {
    const { m, state: s } = this;
    const { people } = m;
    // One alone has nobody to hide from.
    if (s.phase === 'choose' && people.length < 2) return;
    if (!this.started) {
      this.started = true;
      this.draw();
    }
    if (s.phase !== 'reveal' && !people.some(isHunter)) this.draw();
    s.left = Math.max(0, s.left - dt);
    const { props } = this;
    s.hidden = props.length;
    if (s.phase === 'choose') {
      s.total = props.length;
      if (s.left > 0 && props.length) return;
      for (const p of props) {
        if (!p.form) this.random(p);
        p.swaps = HUNT.swaps;
        // Not all at once, so that each one can be told from the rest.
        p.whistle = 20 + m.rng.next() * 25;
      }
      s.phase = 'hunt';
      s.left = HUNT.hunt;
      m.events.push({ type: 'hunt' });
    } else if (s.phase === 'hunt') {
      for (const p of props) {
        const o = this.score(p);
        const was = Math.floor(o.alive / HUNT_POINTS.each);
        if (Math.floor((o.alive += dt) / HUNT_POINTS.each) > was) p.score += HUNT_POINTS.alive;
        p.hush = Math.max(0, p.hush - dt);
        if (s.left < HUNT.whistle.end && s.left + dt >= HUNT.whistle.end) p.whistle = Math.min(p.whistle, HUNT.whistle.last * m.rng.next());
        if ((p.whistle -= dt) <= 0) this.whistle(p, true);
      }
      this.corner(props, dt);
      if (!props.length) this.end('hunters');
      else if (s.left <= 0 || this.spent) {
        for (const p of props) p.score += HUNT_POINTS.survive;
        this.end('props');
      }
    } else if (s.left <= 0) m.finish();
  }

  private end(won: 'hunters' | 'props') {
    Object.assign(this.state, { phase: 'reveal', left: HUNT.reveal, won, zone: null });
    this.m.events.push({ type: 'found', won });
  }

  /** The first hunter, or another when there's none left. */
  private draw() {
    const { m } = this;
    const all = m.people.filter((p) => !isHunter(p));
    if (all.length < 2 && this.hunter) return;
    // Among people, if there are several: bots only when somebody plays alone.
    const humans = all.filter((p) => !p.bot);
    const pool = humans.length > 1 ? humans : all;
    const fresh = pool.filter((p) => !this.been.has(p.id));
    const list = fresh.length ? fresh : pool;
    const p = all.find((q) => q.id === this.first) ?? list[Math.floor(m.rng.next() * list.length)];
    if (!p) return;
    this.first = null;
    this.hunter = p.id;
    p.team = 'a';
    m.spawn(p);
  }

  /** Whoever didn't choose in time. */
  private random(p: Player) {
    const { m } = this;
    const list = m.world.things.filter((t) => t.hides);
    for (let k = 0; k < 30 && list.length; k++) if (become(m, p, list[Math.floor(m.rng.next() * list.length)]!)) return;
    const least = list.sort((a, b) => a.w * a.d * a.h - b.w * b.d * b.h)[0];
    if (least) become(m, p, least, true);
  }

  private whistle(p: Player, forced: boolean) {
    const { m, state: s } = this;
    p.whistle = s.left < HUNT.whistle.end ? HUNT.whistle.last : HUNT.whistle.every;
    p.hush = HUNT.whistle.own;
    const at = { x: p.x, y: p.y + (p.form?.thing.h ?? 1) / 2, z: p.z };
    m.events.push({ type: 'whistle', player: p.id, at, forced });
    for (const q of m.players) if (q.bot && q.alive && isHunter(q) && Math.hypot(q.x - at.x, q.z - at.z) < HUNT.whistle.heard) q.bot.notices(at);
  }
  /** On purpose: worth points with a hunter close. */
  dare(p: Player) {
    if (p.hush > 0 || !p.alive) return;
    this.whistle(p, false);
    const o = this.score(p);
    const near = this.m.players.some((q) => q.alive && isHunter(q) && Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z) < HUNT_POINTS.near);
    if (!near || this.m.time - o.dared < HUNT_POINTS.wait) return;
    o.dared = this.m.time;
    p.score += HUNT_POINTS.dare;
    this.m.events.push({ type: 'dare', player: p.id });
  }

  /** The last one: its area is told now and then. */
  private corner(props: Player[], dt: number) {
    const s = this.state;
    if (s.zone && (s.zone.left -= dt) <= 0) s.zone = null;
    const p = props[0];
    if (props.length !== 1 || !p) {
      this.zoneIn = 0;
      s.zone = null;
      return;
    }
    if ((this.zoneIn -= dt) > 0) return;
    this.zoneIn = HUNT.zone.every;
    const { r, shown } = HUNT.zone;
    const [a, d] = [this.m.rng.next() * Math.PI * 2, Math.sqrt(this.m.rng.next()) * r * 0.8];
    s.zone = { x: p.x + Math.cos(a) * d, y: p.y, z: p.z + Math.sin(a) * d, r, left: shown };
    for (const q of this.m.players) if (q.bot && q.alive && isHunter(q)) q.bot.notices(s.zone);
  }

  /** Somebody has been killed. */
  killed(victim: Player, by: Player | null) {
    victim.respawnIn = isProp(victim) ? HUNT.found : 9999;
    if (!isProp(victim) || !by || !isHunter(by)) return;
    by.health = Math.min(100, by.health + HUNT.heal);
    by.score += HUNT_POINTS.find;
  }
}
