import { ACADEMY, BUILTIN_MAPS, loadMap } from '@wts/maps';
import { Bot, chestAt, CRAZY, eyeAt, heightOf, idleInput, mapFor, Match, MODES, prepareMap, TICK, type Input, type Player, type Vec3 } from '@wts/sim';
import { describe, expect, it, vi } from 'vitest';
import { Course, lessonMatch, type Chapter, type Seen } from '../src/course/course';
import { CHAPTERS } from '../src/course/chapters';
import { ACTIONS } from '../src/engine/bindings';

const loadout = { primary: 'rifle', secondary: 'pistol', throwable: 'grenade', streaks: ['fire', 'drone', 'storm'] };
/** (No maps of one's own here: there's nowhere to keep them.) */
vi.stubGlobal('localStorage', { getItem: () => null, setItem() {}, removeItem() {}, key: () => null, length: 0 });
const ui: Seen = { shop: false, board: false, touch: false, chat: true };

/** A lesson with its match, set up as the game does it. */
function begin(c: Chapter, seed = 5, seen = ui) {
  const prepared = prepareMap(mapFor(loadMap(c.map)!, c.mode));
  const m = new Match(prepared, { ...lessonMatch(c), seed, wishes: new Map(c.seat ? [['me', c.seat]] : []), hunter: c.role === 'hunter' ? 'me' : c.role === 'prop' ? 'bot-0' : undefined });
  const { teams, coop } = m.mode;
  const me = m.add({ id: 'me', name: 'Yo', loadout: { ...(c.loadout ?? loadout) }, team: teams ? 'a' : undefined });
  const n = teams ? (c.allies ?? 0) + (c.enemies ?? 0) : coop ? (c.allies ?? 0) : (c.bots ?? 0);
  for (let i = 0; i < n; i++) m.add({ id: `bot-${i}`, name: `Bot ${i}`, bot: c.dummies ? 'dummy' : (c.level ?? 'easy'), loadout, team: teams ? (i < (c.allies ?? 0) ? 'a' : 'b') : undefined });
  const course = new Course(c, m, me, seen);
  return { m, me, course, prepared };
}

/** Somebody who does what the mission says, with the same buttons as anybody. */
class Pupil {
  input: Input = idleInput();
  seen = { ...ui };
  n = 0;
  private held = new Set<string>();
  private route: Vec3[] = [];
  private goal: Vec3 | null = null;
  private brain: Bot;
  constructor(readonly m: Match, readonly me: Player) {
    this.brain = new Bot(m, me, 'hard');
  }
  begin() {
    this.input = { ...idleInput(), yaw: this.me.yaw, pitch: this.me.pitch };
    this.me.bot = null;
    this.n++;
  }
  /** Once in a while, as a tap. */
  tap(key: 'jump' | 'crouch' | 'reload' | 'grenade' | 'knife' | 'power' | 'use' | 'fire', every = 40) {
    if (this.n % every < 3) this.input[key] = true;
  }
  look(at: Vec3) {
    const e = eyeAt(this.me);
    this.input.yaw = Math.atan2(-(at.x - e.x), -(at.z - e.z));
    this.input.pitch = Math.atan2(at.y - e.y, Math.hypot(at.x - e.x, at.z - e.z));
  }
  /** True once there. */
  go(to: Vec3, r = 0.6) {
    const { me, m } = this;
    if (Math.hypot(to.x - me.x, to.z - me.z) < r && Math.abs(to.y - me.y) < 1) return true;
    const moved = !this.goal || Math.hypot(this.goal.x - to.x, this.goal.z - to.z, this.goal.y - to.y) > 0.5;
    if (moved || this.n % 60 === 0) {
      this.goal = { x: to.x, y: to.y, z: to.z };
      const { nav } = m.prepared;
      // (The path is from the closest place of the net, not from where one is.)
      const n = nav.nearest(me);
      this.route = [...(n < 0 ? [] : [nav.nodes[n]!]), ...(nav.path(me, to) ?? []), this.goal];
    }
    while (this.route.length > 1 && Math.hypot(this.route[0]!.x - me.x, this.route[0]!.z - me.z) < 0.35) this.route.shift();
    const w = this.route[0]!;
    this.input.yaw = Math.atan2(-(w.x - me.x), -(w.z - me.z));
    this.input.forward = 1;
    // Around a corner it has got caught on.
    if (Math.hypot(me.vx, me.vz) < 0.3) this.input.right = this.n % 120 < 60 ? 1 : -1;
    return false;
  }
  /** Plays by itself. */
  fight() {
    this.me.bot = this.brain;
  }
  shoot(p: Player | undefined, head = false) {
    if (!p) return;
    const at = chestAt(p);
    if (head) at.y = eyeAt(p).y;
    this.look(at);
    this.input.ads = true;
    if (this.me.ads > 0.95 && this.n % 12 < 3) this.input.fire = true;
  }
  has(key: string) {
    return this.held.has(key);
  }
  once(key: string, f: () => void) {
    if (!this.held.has(key)) f();
    this.held.add(key);
  }
}

type Do = (p: Pupil, c: Course) => void;
const to: Do = (p, c) => void (c.at && p.go(c.at, 0.5));
const use: Do = (p, c) => {
  if (c.at && p.go(c.at, 0.5)) p.tap('use');
};
const dummy = (i: number, head = false): Do => (p) => p.shoot(p.m.player(`bot-${i}`), head);
const buy = (...items: string[]): Do => (p) => {
  if (p.n % 30 === 0) items.some((i) => p.m.buy(p.me, i));
};
const fight: Do = (p) => p.fight();
const crazy = CRAZY[0]!.id;

/** How each mission is done. Those that aren't here are won by fighting. */
const HOW: Record<string, Do> = {
  'steps/look': (p) => void (p.input.yaw = p.me.yaw + 0.05),
  'steps/walk': to,
  'steps/sprint': (p, c) => {
    to(p, c);
    p.input.sprint = true;
  },
  'steps/jump': (p, c) => {
    p.look({ ...c.at!, y: eyeAt(p.me).y });
    p.input.forward = 1;
    if (p.n % 30 < 4) p.input.jump = true;
  },
  'steps/crouch': (p, c) => {
    p.look({ ...c.at!, y: eyeAt(p.me).y });
    p.input.forward = 1;
    p.input.crouch = true;
  },
  'steps/stairs': to,
  'steps/ladder': to,
  'steps/lift': (p, c) => {
    const lift = p.m.liftBy(p.me);
    if (!lift && c.at) return void p.go(c.at, 0.5);
    const l = p.m.world.lifts[0]!;
    // (From the doorway it doesn't leave.)
    if (Math.hypot(l.x - p.me.x, l.z - p.me.z) < 0.4) return void (l.state.pick !== 0 && p.tap('use'));
    if (lift?.inside) {
      p.look({ x: l.x, y: eyeAt(p.me).y, z: l.z });
      p.input.forward = 1;
      return;
    }
    p.tap('use', 200);
    if (lift && lift.lift.openAt === lift.floor) p.look({ x: l.x, y: eyeAt(p.me).y, z: l.z });
    if (lift && lift.lift.openAt === lift.floor) p.input.forward = 1;
  },
  'weapons/fire': dummy(0),
  'weapons/ads': dummy(1),
  'weapons/head': dummy(0, true),
  'weapons/reload': (p) => p.tap('reload'),
  'weapons/swap': (p) => void (p.n % 60 === 0 && (p.input.slot = p.me.current ? 0 : 1)),
  'weapons/grenade': (p) => {
    const t = p.m.player('bot-3')!;
    p.look({ x: t.x, y: t.y + 3.4, z: t.z });
    p.me.grenades = 2;
    p.tap('grenade', 200);
  },
  'weapons/knife': (p) => {
    const d = p.m.player('bot-0')!;
    if (!p.go(d, 1.2)) return;
    p.look(chestAt(d));
    p.tap('knife');
  },
  'weapons/pickup': to,
  'weapons/third': (p) => {
    const d = p.m.player('bot-0')!;
    p.input.slot = p.me.current === 2 ? null : 2;
    if (!p.go(d, 2.5)) return;
    p.shoot(d);
  },
  'weapons/heal': to,
  'rivals/board': (p) => void (p.seen.board = true),
  'rivals/say': (p) => void (p.n % 200 === 0 && p.m.chat.say(p.me, 'well')),
  'rivals/power': (p) => p.tap('power'),
  'rivals/equip': (p) => void (p.me.loadout.primary = 'smg'),
  'rivals/reborn': (p) => void (p.me.alive && p.m.rebirth(p.me)),
  'teams/join': to,
  'zone/enter': to,
  'games/wait': () => {},
  'games/chest': use,
  'games/arm': (p, c) => void (c.at && p.go(c.at, 0.3)),
  'games/swap': (p, c) => {
    p.input.slot = p.me.current ? 0 : null;
    if (c.at && p.go(c.at, 0.5)) p.tap('use');
  },
  'games/ring': to,
  'games/supply': use,
  'prey/wait': () => {},
  'prey/zone': to,
  'prey/smoke': (p) => {
    p.input.pitch = -0.4;
    p.tap('grenade');
  },
  'prey/heli': (p) => missile(p, 0, 'heli'),
  'prey/jeep': (p) => missile(p, 1, 'jeep'),
  'hunter/wait': () => {},
  'hunter/enter': (p, c) => steer(p, c.at!),
  'hunter/height': (p) => {
    if (p.n % 240 < 120) p.input.jump = true;
    else p.input.crouch = true;
  },
  'hunter/still': (p) => void (p.input.ads = true),
  'undead/shop': buy('w:smg', 'w:shotgun', 'w:rifle'),
  'undead/stock': buy('armor'),
  'undead/door': use,
  'undead/ask': (p) => void (p.n % 200 === 0 && p.m.chat.say(p.me, 'gate')),
  'undead/wall': (p) => {
    p.input.yaw = p.me.yaw + 0.02;
    buy('wall')(p, null!);
  },
  'undead/sell': (p, c) => {
    if (!c.at) return;
    p.look(c.at);
    if (Math.hypot(c.at.x - p.me.x, c.at.z - p.me.z) > 1.4) p.input.forward = 1;
    p.tap('use');
  },
  'undead/turret': (p) => {
    p.input.yaw = p.me.yaw + 0.02;
    buy('gun')(p, null!);
  },
  'undead/drop': to,
  'undead/revive': (p, c) => void (c.at && p.go(c.at, 1)),
  'undead/depot': use,
  'undead/aid': (p, c) => {
    if (c.at && p.go(c.at, 1)) buy('d:crew', 'd:tank', 'd:drone', 'd:squad')(p, c);
  },
  'bosses/power': buy('tough', 'reload', 'third'),
  'bosses/crate': (p, c) => {
    if (c.at && p.go(c.at, 0.9)) p.tap('use');
  },
  'hide/copy': (p) => {
    const t = near(p, 9);
    if (!t) return;
    p.look({ x: t.x, y: t.y + t.h / 2, z: t.z });
    if (Math.hypot(t.x - p.me.x, t.z - p.me.z) > 1.6) p.input.forward = 1;
    p.tap('fire');
  },
  'hide/still': (p) => p.tap('crouch', 60),
  'hide/turn': (p) => p.tap('crouch', 60),
  'hide/whistle': (p) => p.tap('grenade'),
  'hide/knock': (p) => p.tap('fire', 60),
  'hide/swap': (p, c) => {
    const t = c.at && p.m.world.things.find((x) => x.x === c.at!.x && x.z === c.at!.z);
    if (!t) return;
    if (!p.go(t, 1.7)) return;
    p.look({ x: t.x, y: t.y + t.h / 2, z: t.z });
    p.tap('reload');
  },
  'hide/last': () => {},
  'seek/wait': () => {},
  'seek/find': (p, c) => seek(p, c),
  'seek/all': (p, c) => seek(p, c),
  'workshop/push': (p) => {
    const r = p.m.world.rollers[0]!;
    const back = { x: r.home.x - 1.5, y: p.me.y, z: r.home.z };
    if (!p.has('behind') && !p.go(back, 0.4)) return;
    p.once('behind', () => {});
    p.look({ x: r.x, y: eyeAt(p.me).y, z: r.z });
    p.input.forward = 1;
  },
  'workshop/break': (p, c) => {
    if (!p.go({ ...c.at!, x: c.at!.x - 6 }, 0.6)) return;
    p.look({ ...c.at!, y: 1.2 });
    p.tap('fire', 120);
  },
  'workshop/mend': (p, c) => {
    if (!p.go({ ...c.at!, x: c.at!.x - 1.1 }, 0.5)) return;
    p.look({ ...c.at!, y: 1.2 });
    p.input.use = true;
  },
  'workshop/crazy': buy(`w:${crazy}`),
  'workshop/undead': (p) => {
    p.once('call', () => p.m.buy(p.me, 'z:walker'));
    p.fight();
  },
  'workshop/ride': buy('a:drone', 'a:tank'),
  'workshop/land': (p) => p.tap('use'),
};
/** The one for that, at where it's going to be. The first one waits until it has fixed on it. */
const missile = (p: Pupil, slot: number, kind: string) => {
  const t = p.m.people.find((q) => q.ride?.kind === kind);
  if (!t) return;
  p.input.slot = p.me.current === slot ? null : slot;
  const at = p.m.heart(t);
  const time = slot ? Math.hypot(at.x - p.me.x, at.z - p.me.z) / 42 : 0;
  p.look({ x: at.x + t.vx * time, y: at.y - (slot ? 0.3 : 0), z: at.z + t.vz * time });
  p.input.ads = true;
  if (p.me.ads > 0.95 && p.n % 12 < 3 && (slot || p.me.lock === t.id)) p.input.fire = true;
};
/** What's driven goes where one looks. */
const steer = (p: Pupil, at: Vec3) => {
  p.input.yaw = Math.atan2(-(at.x - p.me.x), -(at.z - p.me.z));
  p.input.forward = 1;
};
/** Looks for them, and goes where the mark says when there's one. */
const seek: Do = (p, c) => {
  if (!c.at) return p.fight();
  // (The other one may be right in the way.)
  const t = p.m.people.find((q) => q.alive && q.form && Math.hypot(q.x - p.me.x, q.z - p.me.z) < 1.5 && Math.abs(q.y - p.me.y) < 1) ?? (c.at as Player);
  const middle = { x: t.x, y: t.y + heightOf(t) / 2, z: t.z };
  const sees = Math.hypot(t.x - p.me.x, t.z - p.me.z) < 5 && Math.abs(t.y - p.me.y) < 1.5 && p.m.world.sees(eyeAt(p.me), middle);
  if (!sees && !p.go(t, 0.9)) return;
  p.look(middle);
  p.input.ads = true;
  p.tap('fire', 20);
};
/** Something to become, close. */
function near(p: Pupil, r: number) {
  return p.m.world.things.filter((t) => t.hides && Math.abs(t.y - p.me.y) < 1.2 && Math.hypot(t.x - p.me.x, t.z - p.me.z) < r).sort((a, b) => Math.hypot(a.x - p.me.x, a.z - p.me.z) - Math.hypot(b.x - p.me.x, b.z - p.me.z))[0];
}

describe('the tutorial', () => {
  it('has lessons and missions with their own ids, short and on maps that exist', () => {
    expect(new Set(CHAPTERS.map((c) => c.id)).size).toBe(CHAPTERS.length);
    for (const c of CHAPTERS) {
      expect(loadMap(c.map), c.id).toBeTruthy();
      expect(new Set(c.missions.map((x) => x.id)).size, c.id).toBe(c.missions.length);
      for (const x of c.missions) expect([x.id, x.title.length < 42, x.text.length < 150]).toEqual([x.id, true, true]);
    }
    // The academy is only for the lessons: it isn't among the maps to choose.
    expect(BUILTIN_MAPS.some((m) => m.id === 'academy')).toBe(false);
  });
  // Something new in the game and not here? It deserves a mission (see docs/tutorial.md).
  it('teaches every mode and every button', () => {
    expect(MODES.map((m) => m.id).filter((id) => !CHAPTERS.some((c) => c.mode === id))).toEqual([]);
    const taught = new Set(CHAPTERS.flatMap((c) => c.missions.flatMap((x) => (x.keys ?? []).flatMap((k) => (typeof k === 'string' ? [k] : [k[0]])))).flatMap((k) => (k === 'move' ? ['forward', 'back', 'left', 'right'] : [k])));
    expect(Object.keys(ACTIONS).filter((a) => !taught.has(a))).toEqual([]);
  });
  it('leaves out what a touch screen or silence cannot do', () => {
    const c = CHAPTERS.find((x) => x.id === 'rivals')!;
    const { course } = begin(c, 5, { ...ui, touch: true, chat: false });
    expect(course.missions.map((x) => x.id)).not.toContain('board');
    expect(course.missions.map((x) => x.id)).not.toContain('say');
  });

  it.each(CHAPTERS.map((c) => [c.id, c] as const))('%s can be finished', (_, c) => {
    const { m, me, course } = begin(c);
    const pupil = new Pupil(m, me);
    let at = '';
    let since = 0;
    const took: string[] = [];
    while (!course.done) {
      const { id } = course.mission;
      if (id !== at) {
        if (at) took.push(`${at} ${Math.round(m.time - since)} s`);
        at = id;
        since = m.time;
      }
      pupil.begin();
      if (!course.state.ok && me.alive && me.down <= 0) (HOW[`${c.id}/${id}`] ?? fight)(pupil, course);
      if (!me.bot) me.input = pupil.input;
      // Nobody learns in four minutes? Then it can't be done.
      if (m.time - since > 240) throw new Error(`${c.id}/${id}: ${took.join(', ')}; at ${me.x.toFixed(1)} ${me.y.toFixed(1)} ${(-me.z).toFixed(1)}, alive ${me.alive}, goal ${course.at ? [course.at.x, course.at.y, -course.at.z].map((v) => v.toFixed(1)) : 'none'}`);
      m.step(TICK);
      course.tick(m.drain(), TICK, pupil.seen);
      expect(m.over, `${c.id}/${id} over`).toBe(false);
    }
    expect(course.cleared).toBe(course.missions.length);
  }, 120_000);

  it.each(CHAPTERS.map((c) => [c.id, c] as const))('%s can be skipped, mission by mission', (_, c) => {
    const { m, me, course } = begin(c, 9);
    for (let i = 0; i < course.missions.length; i++) {
      expect(course.state.index).toBe(i);
      for (let k = 0; k < 30; k++) {
        m.step(TICK);
        course.tick(m.drain(), TICK, ui);
      }
      // (One that was done by itself has already gone past.)
      if (course.state.index === i && !course.done) course.skip();
      expect([me.x, me.y, me.z].every(Number.isFinite)).toBe(true);
    }
    expect(course.done).toBe(true);
    expect(course.cleared).toBeLessThanOrEqual(course.missions.length);
  }, 60_000);
  it('the places of the academy are where the map says', () => {
    const { m, course } = begin(CHAPTERS[0]!);
    expect(course.chapter.start!.at).toBe(ACADEMY.start);
    for (const r of ['gallery', 'workshop', 'stairs', 'ladder', 'lift'] as const) {
      const [x, y, floor] = ACADEMY[r];
      const n = m.prepared.nav.nearest({ x, y: floor * 3.5, z: -y }, 1.5);
      expect([r, n >= 0]).toEqual([r, true]);
    }
  });
});
