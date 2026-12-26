import type { Bot, BotLevel } from './bot';
import { chestAt, eyeAt, type Input, type Player } from './match';
import { aimedThing, HUNT, HUNT_POINTS, isHunter, viewOf, type Form } from './props';
import { wrapAngle, type Thing } from './things';
import type { Vec3 } from './world';

/**
 * Bots that play hide and seek. The one that seeks isn't told who is who: it looks at objects, real
 * or not, and goes by what a person would notice. Its mistakes cost it as much as anybody's.
 */
const flat = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.z - b.z);
const gap = (a: Vec3, b: Vec3) => flat(a, b) + Math.abs(a.y - b.y) * 2.5;
const yawTo = (a: Vec3, b: Vec3) => Math.atan2(-(b.x - a.x), -(b.z - a.z));
const pitchTo = (a: Vec3, b: Vec3) => Math.atan2(b.y - a.y, Math.max(0.05, flat(a, b)));
type Level = BotLevel | 'dummy' | 'decoy';
const by = <T>(level: Level, easy: T, normal: T, hard: T) => (level === 'hard' ? hard : level === 'normal' ? normal : easy);

/** Something that might be somebody: a real object, or a player that looks like one. */
interface Suspect {
  key: string;
  thing: Thing;
  at: Vec3;
  yaw: number;
  /** Null: it's real, though the bot only finds out by shooting. */
  who: Player | null;
}

/** Middle of the biggest piece: that of a table isn't where the table is empty. */
function middle(s: Suspect): Vec3 {
  const size = (p: Thing['parts'][number]) => (p[1] - p[0]) * (p[3] - p[2]) + (p[5] - p[4]) * (p[3] - p[2]) + (p[1] - p[0]) * (p[5] - p[4]);
  const p = s.thing.parts.reduce((a, b) => (size(b) > size(a) ? b : a));
  const [x, y, z] = [(p[0] + p[1]) / 2, (p[2] + p[3]) / 2, (p[4] + p[5]) / 2];
  const [ux, uz] = [Math.cos(s.yaw), -Math.sin(s.yaw)];
  return { x: s.at.x + x * ux - z * uz, y: s.at.y + y, z: s.at.z + x * uz + z * ux };
}

export class Seeker {
  private doubts = new Map<string, number>();
  /** Those it has shot to no avail, and until when it takes them for real. */
  private cleared = new Map<string, number>();
  private been = new Map<number, number>();
  /** Seconds it has spent looking at each: the first look says more than the tenth. */
  private stares = new Map<string, number>();
  private last = new Map<string, Vec3>();
  private prey: Suspect | null = null;
  private sure = false;
  private seen = false;
  private seenFor = 0;
  private lostFor = 0;
  private misses = 0;
  private health = 100;
  private goal: Vec3 | null = null;
  private place = -1;
  private lookIn = 0;
  private around = 0;
  private pause = 0;
  private noise = 0;
  private blocked = 0;

  constructor(private bot: Bot) {}

  notices(at: Vec3) {
    const { m, me, level } = this.bot;
    if (m.rng.next() > by(level, 0.55, 0.65, 0.7) || (this.prey && this.sure)) return;
    // The further, the less it knows where it came from.
    const off = gap(at, me) * by(level, 0.2, 0.13, 0.08);
    const spot = { x: at.x + (m.rng.next() - 0.5) * off, y: at.y, z: at.z + (m.rng.next() - 0.5) * off };
    for (const s of this.suspects(spot, 3)) this.doubt(s.key, 0.22 * (1 - flat(s.at, spot) / 3.2));
    if (gap(at, me) < by(level, 12, 20, 30)) {
      this.goal = spot;
      this.place = -1;
    }
  }

  private doubt(key: string, n: number) {
    if ((this.cleared.get(key) ?? 0) > this.bot.m.time) return;
    this.doubts.set(key, Math.min(2, (this.doubts.get(key) ?? 0) + n));
  }

  /** Whatever looks like an object around a point. */
  private suspects(at: Vec3, r: number): Suspect[] {
    const { m } = this.bot;
    const near = (p: Vec3) => Math.abs(p.x - at.x) < r && Math.abs(p.z - at.z) < r && Math.abs(p.y - at.y) < 2.6;
    const out: Suspect[] = m.world.things.filter((t) => t.hides && near(t)).map((t) => ({ key: `t${t.index}`, thing: t, at: t, yaw: t.yaw, who: null }));
    for (const p of m.players) if (p.alive && p.form && !isHunter(p) && near(p)) out.push(this.asSuspect(p, p.form));
    return out;
  }
  private asSuspect = (p: Player, f: Form): Suspect => ({ key: p.id, thing: f.thing, at: p, yaw: f.yaw, who: p });

  private sees(s: Suspect): boolean {
    return this.bot.m.world.sees(eyeAt(this.bot.me), middle(s));
  }

  private look(dt: number) {
    const { me, m, level, skill } = this.bot;
    const eye = eyeAt(me);
    // The good ones look less sure because they shoot better: what's found is what has to come out even.
    const rate = by(level, 0.034, 0.0245, 0.02) * dt;
    // How much better it remembers what was there than what wasn't.
    const memory = by(level, 1.5, 1.7, 1.8);
    let best: Suspect | null = null;
    let most = me.health < 30 ? 1.5 : 1;
    for (const s of this.suspects(me, 22)) {
      const c = middle(s);
      const d = Math.hypot(c.x - eye.x, c.y - eye.y, c.z - eye.z);
      if (Math.abs(wrapAngle(yawTo(eye, c) - this.bot.yaw)) > skill.fov) continue;
      const before = this.last.get(s.key);
      const moved = !!s.who && !!before && flat(before, s.at) > 0.07;
      if (!moved && d > 10) {
        if (s.who) this.last.set(s.key, { ...s.at });
        continue;
      }
      if (!this.sees(s)) continue;
      if (s.who) this.last.set(s.key, { ...s.at });
      if (moved) this.doubt(s.key, by(level, 0.7, 0.8, 0.9));
      const stare = moved ? 0 : (this.stares.get(s.key) ?? 0);
      this.stares.set(s.key, stare + dt);
      if (!moved) this.doubt(s.key, (rate / (1 + stare / 2)) * (s.who ? memory : 1) * (1.6 - d / 10) * (0.5 + m.rng.next()));
      const n = this.doubts.get(s.key) ?? 0;
      if (n >= most) [best, most] = [s, n];
    }
    if (best && best.key !== this.prey?.key && !(this.prey && this.sure && this.seen)) this.aimAt(best);
  }
  private aimAt(s: Suspect) {
    this.prey = s;
    this.sure = false;
    this.misses = this.seenFor = this.lostFor = 0;
  }

  think(dt: number, i: Input) {
    const { bot } = this;
    const { me, m, level } = bot;
    if (m.hunt!.phase !== 'hunt') {
      bot.yaw += Math.sin(m.time * 0.7) * dt * 0.6;
      this.health = me.health;
      return;
    }
    // A shot that costs health hit nobody.
    if (me.health < this.health - 1 && this.prey) this.misses++;
    if (me.health > this.health + 5) this.prey = null;
    this.health = me.health;
    this.lookIn -= dt;
    if (this.lookIn <= 0) {
      this.lookIn = 0.2;
      this.look(0.2);
      const s = this.prey;
      this.seen = !!s && this.sees(s);
      if (s?.who?.hurts.has(me.id)) this.sure = true;
    }
    const s = this.prey;
    if (s?.who && (!s.who.alive || !s.who.form)) this.prey = null;
    else if (s) {
      if (s.who) [s.at, s.yaw, s.thing] = [s.who, s.who.form!.yaw, s.who.form!.thing];
      if (this.misses >= (this.sure ? 8 : by(level, 3, 2, 2))) {
        this.cleared.set(s.key, m.time + (s.who ? 25 : 200));
        this.doubts.delete(s.key);
        this.prey = null;
      } else return this.attack(s, dt, i);
    }
    this.roam(dt, i);
  }

  private attack(s: Suspect, dt: number, i: Input) {
    const { bot } = this;
    const { me, m, level } = bot;
    const { def, state } = m.weapon(me);
    const c = middle(s);
    const eye = eyeAt(me);
    const d = Math.hypot(c.x - eye.x, c.y - eye.y, c.z - eye.z);
    if (!this.seen) {
      this.seenFor = 0;
      this.lostFor += dt;
      if (this.lostFor > (this.sure ? 6 : 3)) {
        this.doubts.set(s.key, 0.6);
        this.prey = null;
        return;
      }
      bot.visible = false;
      return bot.follow({ x: s.at.x, y: s.at.y, z: s.at.z }, dt, i, true);
    }
    this.lostFor = 0;
    this.seenFor += dt;
    bot.visible = true;
    this.noise += dt;
    const err = bot.skill.error[1] + (bot.skill.error[0] - bot.skill.error[1]) * Math.exp(-this.seenFor * 1.6);
    const yaw = yawTo(eye, c) + Math.sin(this.noise * 3.1) * err;
    const pitch = pitchTo(eye, c) + Math.sin(this.noise * 2.3 + 1) * err * 0.7;
    const off = bot.turnTo(yaw, pitch, dt) + Math.abs(pitch - bot.pitch) * 0.5;
    const reach = def.class === 'shotgun' ? 5 : def.class === 'sniper' ? 14 : 9;
    if (d > reach) bot.follow({ x: s.at.x, y: s.at.y, z: s.at.z }, dt, i, false);
    i.ads = d > 5;
    this.pause -= dt;
    const size = Math.max(0.03, Math.atan2(Math.min(Math.max(s.thing.w, s.thing.d), s.thing.h) * 0.4, d));
    if (state.mag === 0) i.reload = true;
    if (this.seenFor < bot.skill.reaction || off > size || this.pause > 0 || d > reach * 2 || (i.ads && me.ads < 0.8) || me.cooldown > 0) return;
    i.fire = !me.prevFire;
    // One, and it waits to see what happens; once sure, as fast as it can.
    this.pause = this.sure ? 0.05 + m.rng.next() * by(level, 0.25, 0.12, 0.04) : 0.4;
  }

  private roam(dt: number, i: Input) {
    const { bot } = this;
    const { me, m, level } = bot;
    bot.visible = false;
    if (this.around > 0) {
      this.around -= dt;
      bot.turnTo(bot.yaw + 1.2, -0.12, dt, 2.6);
      return;
    }
    if (!this.goal) this.choose();
    const g = this.goal!;
    if (flat(g, me) < 1.7 && Math.abs(g.y - me.y) < 1.6) {
      if (this.place >= 0) this.been.set(this.place, m.time);
      this.goal = null;
      this.around = by(level, 1.2, 1.8, 2.2);
      return;
    }
    bot.follow(g, dt, i, flat(g, me) > 9);
    const { state, def } = m.weapon(me);
    if (state.mag < def.mag * 0.5) i.reload = true;
    // Something in the way where there was nothing.
    this.blocked = Math.hypot(me.vx, me.vz) < 0.6 ? this.blocked + dt : 0;
    if (this.blocked > 0.5) for (const s of this.suspects(me, 1.3)) if (s.who) this.doubt(s.key, dt * by(level, 0.4, 0.8, 1.5));
    if (this.blocked > 2.5 || bot.lost) {
      if (this.place >= 0) this.been.set(this.place, m.time);
      this.goal = null;
      this.blocked = 0;
    }
  }
  private choose() {
    const { me, m } = this.bot;
    const { nav } = m.prepared;
    this.place = -1;
    const care = me.health < 55 ? m.pickups.filter((u) => u.kind === 'health' && u.backIn <= 0 && nav.reachable(u)).sort((a, b) => gap(a, me) - gap(b, me))[0] : undefined;
    if (care) {
      this.goal = { x: care.x, y: care.y, z: care.z };
      return;
    }
    // From one object to the next, those it hasn't looked at for longest first.
    const list = m.world.things.filter((t) => t.hides);
    let best = Infinity;
    for (let k = 0; k < 8 && list.length; k++) {
      const t = list[Math.floor(m.rng.next() * list.length)]!;
      const n = nav.nearest(t, 2);
      if (n < 0 || nav.comp[n] !== nav.main) continue;
      const cost = gap(t, me) + Math.max(0, 90 - (m.time - (this.been.get(t.index) ?? -90))) * 0.6;
      if (cost < best) [best, this.goal, this.place] = [cost, { ...nav.nodes[n]! }, t.index];
    }
    this.goal ??= { ...nav.nodes[nav.mainNodes[Math.floor(m.rng.next() * nav.mainNodes.length)]!]! };
  }
}

export class Hider {
  private wait: number;
  private want: Thing | null = null;
  private tryFor = 0;
  private spot: Vec3 | null = null;
  private running = 0;
  private stared = 0;
  private checkIn = 0;
  private threat: { p: Player; d: number; looks: boolean } | null = null;
  private daring = 0;
  private walked = 0;

  constructor(private bot: Bot) {
    this.wait = 0.3 + bot.m.rng.next() * 2.5;
  }

  think(dt: number, i: Input) {
    const { bot } = this;
    const { me, m } = bot;
    const h = m.hunt!;
    bot.visible = false;
    if ((this.wait -= dt) > 0 || h.phase === 'reveal') return;
    if (!me.form) return this.shape(dt, i);
    if (h.phase === 'hunt') this.watch(dt, i);
    if (!me.form.fixed) this.settle(dt, i);
  }

  /** Looks for something to copy, goes there and copies it. */
  private shape(dt: number, i: Input) {
    const { bot } = this;
    const { me, m } = bot;
    const { nav } = m.prepared;
    this.tryFor -= dt;
    if (!this.want || this.tryFor <= 0) {
      this.tryFor = 9;
      const all = m.world.things.filter((t) => t.hides);
      let best = -Infinity;
      for (let k = 0; k < 12 && all.length; k++) {
        const t = all[Math.floor(m.rng.next() * all.length)]!;
        const n = nav.nearest(t, 2);
        if (n < 0 || nav.comp[n] !== nav.main) continue;
        const v = t.w * t.d * t.h;
        // Something there's more of, neither tiny nor huge, and close by.
        const score = Math.min(4, all.filter((o) => o.kind === t.kind).length) * 2 - gap(t, me) * 0.35 - (v > 0.8 ? 3 : v < 0.01 ? 2 : 0) + m.rng.next() * 5;
        if (score > best) [best, this.want] = [score, t];
      }
      if (!this.want) return;
    }
    const t = this.want;
    const s = middle({ key: '', thing: t, at: t, yaw: t.yaw, who: null });
    const eye = eyeAt(me);
    const far = Math.hypot(s.x - eye.x, s.y - eye.y, s.z - eye.z);
    const way = { x: (s.x - eye.x) / far, y: (s.y - eye.y) / far, z: (s.z - eye.z) / far };
    // In sight, from as far as it can be copied.
    if (gap(t, me) < 9 && m.world.raycast(eye, way, far + 1, 'shot')?.box?.item === t.index) {
      bot.turnTo(yawTo(eye, s), pitchTo(eye, s), dt);
      if (aimedThing(m, me)) i.fire = !me.prevFire;
      else if (gap(t, me) > 1.4) i.forward = 0.6;
      return;
    }
    const n = nav.nodes[nav.nearest(t, 2)]!;
    // There already, and something hides it: another one.
    if (flat(n, me) < 0.5) this.tryFor = 0;
    bot.follow(n, dt, i, true);
  }

  /** Somewhere to stay, near others alike or against a wall, and still once there. */
  private settle(dt: number, i: Input) {
    const { bot } = this;
    const { me, m } = bot;
    const h = m.hunt!;
    if (this.running > 0) this.running -= dt;
    if (!this.spot) {
      this.spot = this.running > 0 ? this.refuge() : this.corner();
      this.walked = 0;
    }
    const s = this.spot;
    const left = h.phase === 'choose' ? h.left : 60;
    this.walked += dt;
    if (flat(s, me) < 0.5 || left < 1.5 || (this.walked > 0.5 && bot.lost) || this.walked > 14) {
      // Still in sight: further.
      if (this.running > 0 && this.threat && this.seenBy(this.threat.p) && left > 5) {
        this.spot = null;
        return;
      }
      this.running = 0;
      if (Math.hypot(me.vx, me.vz) < 0.4 && me.grounded) {
        i.crouch = !me.prevCrouch;
        this.spot = null;
        this.stared = 0;
      }
      return;
    }
    bot.follow(s, dt, i, true);
    if (this.running > 0) this.change(dt, i);
  }
  private corner(): Vec3 {
    const { me, m } = this.bot;
    const { nav } = m.prepared;
    const like = m.world.things.filter((t) => t.kind === me.form!.thing.kind);
    const time = m.hunt!.phase === 'choose' ? m.hunt!.left : 8;
    let best = -Infinity;
    let at: Vec3 = me;
    for (let k = 0; k < 24; k++) {
      const beside = k % 2 && like.length ? like[Math.floor(m.rng.next() * like.length)]! : null;
      const a = m.rng.next() * Math.PI * 2;
      const n = beside ? nav.nearest({ x: beside.x + Math.cos(a) * 1.3, y: beside.y, z: beside.z + Math.sin(a) * 1.3 }, 1) : nav.mainNodes[Math.floor(m.rng.next() * nav.mainNodes.length)]!;
      const p = nav.nodes[n];
      if (!p || nav.comp[n] !== nav.main || gap(p, me) * 1.6 > time * 4.2) continue;
      const crowd = m.players.filter((q) => q !== me && q.alive && gap(q, p) < 3).length;
      const score = (nav.tight[n]! > 0 ? 3 : 0) + (like.some((t) => gap(t, p) < 2.5) ? 3 : 0) - crowd * 2 + m.rng.next() * 3;
      if (score > best) [best, at] = [score, p];
    }
    return { x: at.x, y: at.y, z: at.z };
  }
  private seenBy(p: Player) {
    return this.bot.m.world.sees(eyeAt(p), chestAt(this.bot.me));
  }
  private refuge(): Vec3 {
    const { me, m } = this.bot;
    const { nav } = m.prepared;
    const foes = m.players.filter((p) => p.alive && isHunter(p));
    let best = -Infinity;
    let at: Vec3 = me;
    for (let k = 0; k < 20; k++) {
      const p = nav.nodes[nav.mainNodes[Math.floor(m.rng.next() * nav.mainNodes.length)]!]!;
      const away = Math.min(30, ...foes.map((f) => gap(f, p)));
      const seen = foes.some((f) => gap(f, p) < 25 && m.world.sees(eyeAt(f), { x: p.x, y: p.y + 0.6, z: p.z }));
      const score = away - gap(p, me) * 0.5 - (seen ? 12 : 0);
      if (score > best) [best, at] = [score, p];
    }
    return { x: at.x, y: at.y, z: at.z };
  }

  /** On the run and out of sight: another shape, if there's one at hand. */
  private change(dt: number, i: Input) {
    const { bot } = this;
    const { me, m } = bot;
    if (me.swaps <= 0 || bot.level === 'easy' || (this.threat && this.seenBy(this.threat.p))) return;
    const t = m.world.things.find((o) => o.hides && o.kind !== me.form!.thing.kind && gap(o, me) < 2.2);
    if (!t) return;
    const c = middle({ key: '', thing: t, at: t, yaw: t.yaw, who: null });
    const { eye } = viewOf(m, me);
    bot.turnTo(yawTo(eye, c), pitchTo(eye, c), dt, 9);
    i.forward = i.right = 0;
    if (aimedThing(m, me)) i.reload = !me.prevReload;
  }

  /** Who's around, and what to do about it. */
  private watch(dt: number, i: Input) {
    const { bot } = this;
    const { me, m, level } = bot;
    if ((this.checkIn -= dt) <= 0) {
      this.checkIn = 0.25;
      this.threat = null;
      for (const p of m.players) {
        if (!p.alive || !isHunter(p)) continue;
        const d = gap(p, me);
        if (d > 18 || d >= (this.threat?.d ?? Infinity) || !this.seenBy(p)) continue;
        const eye = eyeAt(p);
        const looks = Math.abs(wrapAngle(yawTo(eye, me) - p.yaw)) < Math.atan2(0.6, d) + 0.08;
        this.threat = { p, d, looks };
      }
      const t = this.threat;
      this.stared = t?.looks && t.d < 6 ? this.stared + 0.25 : Math.max(0, this.stared - 0.1);
      this.daring = m.rng.next();
    }
    const t = this.threat;
    const found = me.sinceHurt < 0.6;
    if (this.running <= 0 && (found || this.stared > by(level, 1.5, 4, 8))) {
      this.running = 7;
      this.spot = this.refuge();
      this.walked = this.stared = 0;
      if (me.form!.fixed) i.jump = !me.prevJump;
    }
    if (t && t.d < HUNT.blow.reach && me.sinceHurt < 3) i.fire = !me.prevFire;
    // Better now, with nobody close, than when it's due.
    if (me.hush > 0 || level === 'easy') return;
    const near = m.players.some((p) => p.alive && isHunter(p) && gap(p, me) < (this.threat ? HUNT_POINTS.near : 16));
    if (me.whistle < 5 && !near && this.daring < by(level, 0, 0.1, 0.4)) i.grenade = !me.prevGrenade;
  }
}
