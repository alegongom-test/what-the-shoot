import type { Bot } from './bot';
import { hullAt, veiled, type Chase } from './chase';
import { chestAt, eyeAt, type Input, type Player } from './match';
import { weaponById } from './weapons';
import type { Vec3 } from './world';

/**
 * Bots in the hunt of the humans. As everywhere, they go by what they see: whoever keeps still behind
 * something, or in smoke, isn't there for the one in the helicopter.
 */
const flat = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const by = (level: Bot['level'], easy: number, normal: number, hard: number) => (level === 'hard' ? hard : level === 'normal' ? normal : easy);
const far = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/** Walks or drives towards somewhere, wherever it's looking. */
function head(i: Input, yaw: number, dx: number, dz: number, k = 1) {
  const l = Math.hypot(dx, dz);
  if (l < 1e-6) return;
  const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)];
  i.forward = ((-sin * dx - cos * dz) / l) * k;
  i.right = ((cos * dx - sin * dz) / l) * k;
}

/** The hand of a bot: the same as with any other weapon, but in both kinds of vehicle and with missiles. */
class Hand {
  private t = 0;
  steadyFor = 0;
  constructor(private bot: Bot) {}
  /** Turns towards a point. Returns how far off it still is. */
  aim(at: Vec3, dt: number, settle: number): number {
    const { me, skill } = this.bot;
    const eye = eyeAt(me);
    this.t += dt;
    const k = Math.exp(-settle * 1.2);
    const err = skill.error[1] * 0.9 + (skill.error[0] - skill.error[1]) * k;
    const ex = Math.sin(this.t * 2.3) * 0.65 + Math.sin(this.t * 5.1 + 1) * 0.35;
    const ey = Math.sin(this.t * 2.9 + 2) * 0.5 + Math.sin(this.t * 4.3) * 0.3;
    const yaw = Math.atan2(-(at.x - eye.x), -(at.z - eye.z));
    const pitch = Math.atan2(at.y - eye.y, Math.hypot(at.x - eye.x, at.z - eye.z));
    this.bot.turnTo(yaw + ex * err, pitch + ey * err, dt);
    return Math.hypot(wrap(yaw - this.bot.yaw), pitch - this.bot.pitch);
  }
}

// ---------- those who hunt ----------
export class Pilot {
  private hand: Hand;
  private lookIn = 0;
  private noticed = new Map<string, number>();
  private target: Player | null = null;
  private visible = false;
  private seenFor = 0;
  private last: { at: Vec3; time: number } | null = null;
  private side = 1;
  private sideIn = 0;
  private path: Vec3[] = [];
  private pathIn = 0;
  private goal: Vec3 | null = null;
  private stuck = 0;
  private backing = 0;
  private height = 0.5;
  constructor(private bot: Bot, private run: Chase) {
    this.hand = new Hand(bot);
  }

  think(dt: number, i: Input) {
    const { m, me } = this.bot;
    if (!this.run.open) return;
    if ((this.lookIn -= dt) <= 0) {
      this.lookIn = 0.15;
      this.look(0.15);
    }
    const t = this.target;
    if (t && this.visible) {
      // (Each shot is aimed anew.)
      if (me.reloading > 0) this.seenFor = Math.min(this.seenFor, 0.3);
      this.seenFor += dt;
      this.last = { at: { x: t.x, y: t.y, z: t.z }, time: m.time };
      const c = chestAt(t);
      // (A bullet takes no time, but the eye does.)
      const off = this.hand.aim({ x: c.x + t.vx * 0.06, y: c.y, z: c.z + t.vz * 0.06 }, dt, this.seenFor);
      const { state } = m.weapon(me);
      i.ads = state.mag > 0 && me.reloading <= 0;
      const calm = Math.hypot(me.vx, me.vz) < (me.ride?.kind === 'heli' ? 4 : 7);
      const d = flat(me, t);
      if (i.ads && me.ads > 0.95 && calm && !me.prevFire && this.seenFor > this.bot.skill.reaction * 2 + by(this.bot.level, 1.1, 0.7, 0.3) && off < Math.max(0.018, 0.5 / d) + this.bot.skill.error[1] * 0.6) i.fire = true;
    } else {
      this.seenFor = 0;
      if (this.last && m.time - this.last.time > 7) this.last = null;
      const to = this.last?.at ?? this.goal ?? this.middle();
      const eye = eyeAt(me);
      // Searching it sweeps from side to side.
      const sweep = this.last ? 0 : Math.sin(m.time * 0.8) * 0.7;
      this.bot.turnTo(Math.atan2(-(to.x - eye.x), -(to.z - eye.z)) + sweep, Math.atan2(to.y + 1 - eye.y, Math.max(4, flat(eye, to))), dt, 2.6);
    }
    if (me.ride?.kind === 'heli') this.hover(dt, i);
    else this.drive(dt, i);
  }
  private middle(): Vec3 {
    const { zone, next } = this.run.state;
    const z = next ?? zone;
    return { x: z.x, y: 0, z: z.z };
  }

  private look(dt: number) {
    const { m, me, skill, level, yaw } = this.bot;
    const eye = eyeAt(me);
    let [best, low]: [Player | null, number] = [null, Infinity];
    for (const q of this.run.prey()) {
      const c = chestAt(q);
      const d = far(c, eye);
      const known = this.run.shown(q);
      let sees = d < 75 && Math.abs(wrap(Math.atan2(-(c.x - eye.x), -(c.z - eye.z)) - yaw)) < skill.fov + 0.25;
      sees &&= (m.world.sees(eye, c) || m.world.sees(eye, eyeAt(q))) && !veiled(m, eye, c);
      const had = this.noticed.get(q.id) ?? 0;
      if (!sees) {
        this.noticed.set(q.id, Math.max(0, had - dt * 0.8));
        if (known && !this.visible && (!this.last || m.time - this.last.time > 2)) this.last = { at: { x: q.x, y: q.y, z: q.z }, time: m.time };
        continue;
      }
      // Whoever runs or shoots is seen at once; whoever keeps low and still, hardly.
      const moving = Math.hypot(q.vx, q.vz);
      const loud = moving > 3 || q.cooldown > 0 ? 3 : moving > 0.5 ? 1.4 : q.crouch > 0.6 ? 0.45 : 0.8;
      const now = Math.min(3, had + dt * loud * (known ? 3 : 1) * Math.min(2.5, 28 / Math.max(6, d)) * by(level, 0.15, 0.24, 0.45));
      this.noticed.set(q.id, now);
      if (now < 1) continue;
      const score = d * (q === this.target ? 0.55 : 1) * (q.health < 50 ? 0.75 : 1);
      if (score < low) [best, low] = [q, score];
    }
    if (best !== this.target) this.seenFor = 0;
    this.visible = !!best;
    this.target = best;
  }

  private hover(dt: number, i: Input) {
    const { m, me, yaw, level } = this.bot;
    const { sky } = this.run;
    const c = hullAt(me);
    const missile = m.projectiles.find((r) => r.target === me.id);
    const aimed = missile ? null : m.players.find((q) => q.alive && q.aims === me.id && q.homing > 0.5);
    if ((missile || aimed) && m.time % 3 < by(level, 1, 1.9, 2.7)) {
      // Across its way, and up or down: it doesn't turn that fast. Better still to be moving already when it comes.
      const way = missile ? { x: missile.vx, z: missile.vz } : { x: c.x - aimed!.x, z: c.z - aimed!.z };
      const l = Math.hypot(way.x, way.z) || 1;
      const [dx, dz] = [-way.z / l, way.x / l];
      const mid = { x: (sky.x0 + sky.x1) / 2, z: (sky.z0 + sky.z1) / 2 };
      const s = me.vx * dx + me.vz * dz || (mid.x - c.x) * dx + (mid.z - c.z) * dz;
      head(i, yaw, dx * Math.sign(s), dz * Math.sign(s));
      i.ads = i.fire = false;
      if (c.y > (sky.low + sky.high) / 2) i.crouch = true;
      else i.jump = true;
      return;
    }
    // Round whatever it has an eye on.
    const o = (this.visible && this.target) || this.last?.at || this.middle();
    if ((this.sideIn -= dt) <= 0) {
      this.sideIn = 5 + m.rng.next() * 7;
      if (m.rng.next() < 0.4) this.side *= -1;
      this.height = m.rng.next();
    }
    const d = flat(c, o) || 1;
    const want = this.visible ? 24 : 27;
    const [rx, rz] = [(c.x - o.x) / d, (c.z - o.z) / d];
    const pull = Math.max(-1, Math.min(1, (want - d) / 10));
    let [dx, dz] = [-rz * this.side + rx * pull * 1.6, rx * this.side + rz * pull * 1.6];
    // (At the edge, the other way round.)
    if ((c.x + dx * 4 < sky.x0 || c.x + dx * 4 > sky.x1 || c.z + dz * 4 < sky.z0 || c.z + dz * 4 > sky.z1) && this.sideIn < 4.5) {
      this.side *= -1;
      this.sideIn = 5;
      [dx, dz] = [-rz * this.side + rx * pull, rx * this.side + rz * pull];
    }
    // Aiming it lets go, to hang still.
    if (!i.ads) head(i, yaw, dx, dz, 0.9);
    const y = sky.low + (sky.high - sky.low) * (0.1 + 0.6 * this.height);
    if (c.y < y - 0.8) i.jump = true;
    else if (c.y > y + 0.8) i.crouch = true;
  }

  private drive(dt: number, i: Input) {
    const { m, me, yaw } = this.bot;
    const { roads } = this.run;
    const c = hullAt(me);
    const v = Math.hypot(me.vx, me.vz);
    if (this.backing > 0) {
      // Out of wherever it got stuck: backwards, and then another way.
      this.backing -= dt;
      const f = { x: -Math.sin(me.ride!.yaw), z: -Math.cos(me.ride!.yaw) };
      head(i, yaw, -f.x * this.side + f.z * 0.15, -f.z * this.side - f.x * 0.15);
      return;
    }
    const o = (this.visible && this.target) || this.last?.at || null;
    if (!this.goal || flat(this.goal, c) < 4 || (this.pathIn -= dt) <= 0) {
      this.pathIn = o ? 1.6 : 7;
      // Around whoever it's after, or around the place to be: not to the middle of it, where missiles come from everywhere.
      const mid = o ?? this.middle();
      const a = Math.atan2(c.z - mid.z, c.x - mid.x) + this.side * (0.5 + m.rng.next() * 0.9);
      const r = o ? 13 + m.rng.next() * 8 : 10 + m.rng.next() * 14;
      if (m.rng.next() < 0.12) this.side *= -1;
      // (Somebody weak or close, over them.)
      const over = o && this.target && flat(c, o) < 18 && m.rng.next() < by(this.bot.level, 0.15, 0.3, 0.45);
      this.goal = roads.near(over ? { x: o.x, z: o.z } : { x: mid.x + Math.cos(a) * r, z: mid.z + Math.sin(a) * r });
      this.path = this.goal ? roads.way(c, this.goal) : [];
    }
    while (this.path.length > 1 && (flat(this.path[0]!, c) < 2.4 || (flat(this.path[1]!, c) < 9 && roads.straight(c, this.path[1]!)))) this.path.shift();
    const to = this.path[0];
    if (to) head(i, yaw, to.x - c.x, to.z - c.z, i.ads && this.seenFor > 0.4 ? 0.75 : 1);
    this.stuck = to && v < 0.5 ? this.stuck + dt : 0;
    if (this.stuck > 1) {
      this.stuck = 0;
      this.backing = 0.9 + m.rng.next() * 0.6;
      this.goal = null;
      // (Ahead, if behind it's no better.)
      this.side = m.rng.next() < 0.75 ? 1 : -1;
    }
  }
}

// ---------- those on foot ----------
export class Runner {
  private hand: Hand;
  private hide: Vec3 | null = null;
  /** Which place it was chosen for. */
  private zone = -1;
  private lookIn = 0;
  private foe: Player | null = null;
  private seenFor = 0;
  /** Seconds until it dares again, and until it moves somewhere else. */
  private nerve = 4;
  private moveIn = 0;
  private from: Vec3 | null = null;
  private puff = 0;
  private shots = 0;
  /** How well it has judged the speed of the 4x4 this time. */
  private lead = 1;
  constructor(private bot: Bot, private run: Chase) {
    this.hand = new Hand(bot);
    this.nerve = 3 + bot.m.rng.next() * by(bot.level, 105, 80, 55);
  }

  think(dt: number, i: Input) {
    const { bot, run } = this;
    const { m, me } = bot;
    const s = run.state;
    const zone = s.next ?? s.zone;
    if ((this.lookIn -= dt) <= 0) {
      this.lookIn = 0.2;
      this.look();
    }
    this.nerve -= dt;
    this.moveIn -= dt;
    this.puff -= dt;
    if (this.zone !== Math.round(zone.x * 100) || (this.moveIn <= 0 && run.open) || !this.hide) {
      this.zone = Math.round(zone.x * 100);
      this.hide = this.cover(zone);
      this.moveIn = 22 + m.rng.next() * 25;
    }
    const inside = Math.hypot(me.x - zone.x, me.z - zone.z) < zone.r - 1;
    const hurt = me.sinceHurt < 1.2;
    if (hurt && this.from !== this.hide) {
      // Somewhere else, and quick.
      this.from = this.hide = this.cover(zone);
      this.nerve = Math.max(this.nerve, 2.5);
    }
    const t = this.foe;
    const shot = t && run.open && !hurt ? this.weaponFor(t) : -1;
    // With a hunter watching and a stretch to run: smoke first.
    if (run.open && t && me.grenades > 0 && this.puff <= 0 && flat(t, me) < 50 && (hurt || (!inside && flat(this.hide, me) > 10))) {
      this.puff = 2;
      if (m.rng.next() < by(bot.level, 0.35, 0.65, 0.9)) {
        bot.turnTo(bot.yaw, -0.9, dt, 12);
        i.grenade = true;
      }
    }
    if (shot >= 0 && (this.nerve <= 0 || this.shots)) return this.attack(t!, shot, dt, i);
    this.shots = 0;
    this.seenFor = 0;
    const d = flat(this.hide, me);
    if (d > 0.9) bot.follow(this.hide, dt, i, true);
    else {
      i.crouch = true;
      const to = t ?? (run.hunters()[0] as Player | undefined);
      if (to) bot.turnTo(Math.atan2(-(to.x - me.x), -(to.z - me.z)), t ? Math.atan2(to.y - me.y, flat(to, me)) : 0.1, dt, 2.5);
    }
    const { state, def } = m.weapon(me);
    if (state.mag < def.mag && state.reserve > 0) i.reload = true;
  }

  private look() {
    const { m, me } = this.bot;
    const eye = eyeAt(me);
    let [best, low]: [Player | null, number] = [null, Infinity];
    for (const q of this.run.hunters()) {
      const c = m.heart(q);
      const d = far(c, eye);
      if (d > 72 || !m.world.sees(eye, c) || veiled(m, eye, c)) continue;
      const score = d + (this.weaponFor(q) < 0 ? 200 : 0);
      if (score < low) [best, low] = [q, score];
    }
    if (best !== this.foe) this.seenFor = 0;
    this.foe = best;
  }
  /** What it has for that one, if it's worth it from here. -1: nothing. */
  private weaponFor(t: Player): number {
    const { me } = this.bot;
    const d = flat(t, me);
    const k = me.weapons.findIndex((w) => w && w.mag + w.reserve > 0 && weaponById(w.id).projectile?.against === t.ride?.kind);
    if (k >= 0 && d < (t.ride?.kind === 'heli' ? 60 : 42)) return k;
    return d < 32 ? me.weapons.findIndex((w) => w?.id === 'pistol' && w.mag > 0) : -1;
  }

  private attack(t: Player, k: number, dt: number, i: Input) {
    const { bot } = this;
    const { m, me, level } = bot;
    if (me.current !== k) {
      i.slot = k;
      return;
    }
    this.seenFor += dt;
    const { def, state } = m.weapon(me);
    const spec = def.projectile;
    const d = far(m.heart(t), eyeAt(me));
    const at = spec ? m.heart(t) : chestAt(t);
    if (spec && t.ride?.kind === 'jeep') {
      const time = (d / spec.speed) * this.lead;
      Object.assign(at, { x: at.x + t.vx * time, z: at.z + t.vz * time, y: at.y - 0.3 });
    }
    const off = this.hand.aim(at, dt, this.seenFor);
    i.ads = state.mag > 0;
    const ready = me.ads > 0.95 && state.mag > 0 && me.cooldown <= 0 && !me.prevFire && this.seenFor > bot.skill.reaction + 0.3;
    const missile = !!spec;
    if (ready && (t.ride?.kind === 'heli' && missile ? me.lock === t.id : off < (missile ? 1.3 : 0.5) / d + bot.skill.error[1] * 0.5)) {
      i.fire = true;
      // Whoever shoots is seen: after that, away. With a pistol, some more first.
      this.shots++;
      if (missile || this.shots > 4) {
        this.shots = 0;
        this.nerve = by(level, 85, 64, 40) * (0.6 + m.rng.next() * 0.8);
        this.lead = 1 + (m.rng.next() - 0.5) * by(level, 2.2, 1.6, 0.9);
        const { next, zone } = this.run.state;
        this.hide = this.cover(next ?? zone);
        this.moveIn = 20;
      }
    } else if (state.mag <= 0) this.shots = 0;
    if (this.seenFor > 7) this.nerve = 3;
  }

  /** Somewhere to hide in the place to be: out of sight of both, with something around, and not where there's somebody already. */
  private cover(zone: { x: number; z: number; r: number }): Vec3 {
    const { m, me } = this.bot;
    const { spots } = m.prepared;
    const hunters = this.run.hunters();
    const mates = this.run.prey().filter((q) => q !== me);
    let [best, low]: [Vec3, number] = [{ x: me.x, y: me.y, z: me.z }, Infinity];
    for (let n = 0, tries = 0; n < 18 && tries < 400; tries++) {
      const q = spots[Math.floor(m.rng.next() * spots.length)];
      if (!q || Math.hypot(q.x - zone.x, q.z - zone.z) > zone.r - 2) continue;
      n++;
      const eye = { x: q.x, y: q.y + 1, z: q.z };
      let score = flat(q, me) * 0.25 + m.rng.next() * 5;
      for (const h of hunters) if (m.world.sees(eye, eyeAt(h))) score += 12;
      // (Something at hand to get behind, or over one's head.)
      if (m.world.ceilingHeight(q.x, q.z, q.y + 1.2) < q.y + 12) score -= 7;
      for (const [x, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) if (!m.world.sees(eye, { x: q.x + x * 2.4, y: q.y + 1, z: q.z + z * 2.4 })) score -= 3;
      for (const o of mates) score += Math.max(0, 7 - flat(o, q)) * 1.2;
      if (score < low) [best, low] = [q, score];
    }
    return { x: best.x, y: best.y, z: best.z };
  }
}
