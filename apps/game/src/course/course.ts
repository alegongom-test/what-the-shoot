import { levelElevation } from '@wts/core';
import type { BotLevel, ChaseRole, GameEvent, Loadout, Match, ModeId, Player, RuleChanges, Vec3 } from '@wts/sim';
import type { Action } from '../engine/bindings';

/**
 * The tutorial. A lesson is a match like any other, on some map and in some mode, with missions on
 * top: things to do, one after another. They're data (see chapters.ts); this runs them. It knows
 * nothing of the screen, so a test can play a whole lesson.
 */
export type Key = Action | 'move' | 'look' | 'pause';

/** What a mission sees of the match, in each step. */
export interface Stage {
  m: Match;
  me: Player;
  /** What has happened in this step, and how long it is. */
  events: readonly GameEvent[];
  dt: number;
  /** Seconds the mission has been on. */
  time: number;
  /** What's open on the screen. */
  ui: Readonly<Seen>;
  /** Whatever the mission wants to remember. It starts empty. */
  mem: Record<string, number>;
  /** A place of the map: plan metres and floor. */
  spot(p: Spot): Vec3;
}
export interface Seen {
  shop: boolean;
  board: boolean;
  /** No scoreboard button on a touch screen, and messages can be off: what needs them is left out. */
  touch: boolean;
  chat: boolean;
}
export type Spot = readonly [x: number, y: number, floor: number];

export interface Mission {
  id: string;
  title: string;
  text: string;
  /** Buttons it's about; with a text, what they do here. */
  keys?: readonly (Key | readonly [Key, string])[];
  /** How many times, if more than one. */
  need?: number;
  /** Before the first step, to set things up. */
  start?(s: Stage): void;
  /** In every step: true when it's done or, with `need`, how many more it has got. */
  check(s: Stage): boolean | number;
  /** Where to go. */
  at?(s: Stage): Vec3 | null | undefined;
  /** Somebody prefers not to do it: leaves the match as the next one expects it. */
  skip?(s: Stage): void;
  /** It can't be done here. */
  unless?(ui: Seen): boolean;
}

export interface Chapter {
  id: string;
  name: string;
  /** The part of the tutorial it belongs to. */
  part: string;
  /** What one learns, in a sentence. */
  about: string;
  /** To be read at the end: what there's no mission for. */
  tips: readonly string[];
  minutes: number;
  map: string;
  mode: ModeId;
  bots?: number;
  allies?: number;
  enemies?: number;
  level?: BotLevel;
  rules?: RuleChanges;
  role?: 'hunter' | 'prop';
  /** Hunt of the humans: what one is in it. */
  seat?: ChaseRole;
  /** Weapons for the lesson, if they aren't those of the player. */
  loadout?: Loadout;
  /** Where one begins, and comes back to, and where one looks (degrees, as in the maps). */
  start?: { at: Spot; yaw: number };
  /** Still targets: one in each place, and back there whenever they get up. */
  dummies?: readonly Spot[];
  /** In every step, whatever the mission. */
  always?(s: Stage): void;
  missions: readonly Mission[];
}

/** What the screen shows about the lesson. */
export interface LessonState {
  index: number;
  total: number;
  id: string;
  title: string;
  text: string;
  keys: NonNullable<Mission['keys']>;
  got: number;
  need: number;
  /** Just done: for a moment, before the next one. */
  ok: boolean;
  /** It's taking long. */
  slow: boolean;
  done: boolean;
}

/** Seconds a mission stays on screen once it's done, and until it's offered to go past it. */
const PRAISE = 1.1;
const SLOW = 50;

export class Course {
  readonly missions: readonly Mission[];
  private index = 0;
  private stage: Stage;
  private got = 0;
  private ok = 0;
  private begun = false;
  done = false;
  /** Grows each time a mission is done, to be heard. */
  cleared = 0;

  constructor(
    readonly chapter: Chapter,
    m: Match,
    me: Player,
    ui: Seen,
  ) {
    this.missions = chapter.missions.filter((x) => !x.unless?.(ui));
    const { plan } = m.prepared.map;
    const spot = ([x, y, floor]: Spot): Vec3 => ({ x, y: levelElevation(plan, floor ? plan.levels[floor - 1]!.id : null), z: -y });
    this.stage = { m, me, events: [], dt: 0, time: 0, ui, mem: {}, spot };
    for (const p of m.people) this.settle(p);
    this.pin();
  }

  get mission(): Mission {
    return this.missions[this.index]!;
  }

  /** After each step of the match, with what it has brought. */
  tick(events: readonly GameEvent[], dt: number, ui: Seen) {
    if (this.done) return;
    Object.assign(this.stage, { events, dt, ui });
    const { stage, chapter } = this;
    for (const e of events) if (e.type === 'spawn') this.settle(stage.m.player(e.player));
    this.pin();
    if (!this.begun) this.begin();
    chapter.always?.(stage);
    if (this.ok > 0) {
      if ((this.ok -= dt) <= 0) this.next();
      return;
    }
    stage.time += dt;
    const r = this.mission.check(stage);
    this.got += Number(r);
    if (this.got < (this.mission.need ?? 1)) return;
    this.cleared++;
    this.ok = PRAISE;
  }

  private begin() {
    this.begun = true;
    this.got = 0;
    Object.assign(this.stage, { time: 0, mem: {} });
    this.mission.start?.(this.stage);
  }
  private next() {
    this.ok = 0;
    if (++this.index >= this.missions.length) {
      this.index = this.missions.length - 1;
      this.done = true;
    } else this.begin();
  }
  /** Goes past the mission there is. Whoever had to get somewhere is taken there. */
  skip() {
    if (this.done) return;
    const { stage, mission } = this;
    if (!this.begun) this.begin();
    if (mission.skip) mission.skip(stage);
    else if (this.ok <= 0 && this.chapter.start) {
      const at = mission.at?.(stage);
      if (at) Object.assign(stage.me, { ...at, vx: 0, vy: 0, vz: 0, grounded: true, crouch: 0 });
    }
    this.next();
  }

  /** Where the lesson wants somebody who has just been born. */
  private settle(p: Player | undefined) {
    const { chapter, stage } = this;
    if (!p) return;
    const own = p === stage.me;
    const spot = own ? chapter.start?.at : p.bot?.level === 'dummy' ? chapter.dummies?.[Number(p.id.slice(4))] : undefined;
    if (!spot) return;
    const yaw = own ? (chapter.start!.yaw * Math.PI) / 180 : Math.PI / 2;
    Object.assign(p, { ...stage.spot(spot), yaw, grounded: true, protectedFor: 0 });
    Object.assign(p.input, { yaw });
  }
  /** In a lesson with places of its own, things lie where the map says: not at random. */
  private pin() {
    if (this.chapter.start) for (const u of this.stage.m.pickups) if (u.x !== u.home.x || u.z !== u.home.z || u.y !== u.home.y) Object.assign(u, u.home);
  }

  get at(): Vec3 | null {
    return this.done || this.ok > 0 || !this.begun ? null : (this.mission.at?.(this.stage) ?? null);
  }
  get state(): LessonState {
    const { mission: x, got, ok, done } = this;
    const need = x.need ?? 1;
    return { index: this.index, total: this.missions.length, id: x.id, title: x.title, text: x.text, keys: x.keys ?? [], got: Math.min(got, need), need, ok: ok > 0 || done, slow: this.stage.time > SLOW && ok <= 0, done };
  }
}

/** How a lesson sets its match up. */
export const lessonMatch = (c: Chapter) => ({
  mode: c.mode, rules: c.rules, timeLimit: 0, ...(c.mode === 'gungame' || c.mode === 'madgame' ? {} : { scoreLimit: 0 }),
});
