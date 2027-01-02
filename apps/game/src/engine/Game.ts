import { catalogById, listLevels } from '@wts/core';
import { BUILTIN_MAPS, type GameMap, type Team } from '@wts/maps';
import { botProfiles, OnlineMatch, type MatchStart, type RosterEntry } from '@wts/net';
import {
  autoQuality, BOOST_COLORS, Character, ChaseView, Disguises, drawnAt, Effects, fallRoom, flowWater, GateView, HordeView, isTouch, Lighting, LootView, MapView, Pickups, PRESETS, QUALITY, REACH, RingView, roomFor, Sight, TEAM_COLORS, teamSkin, Undead, ViewModel, WallsView, ZoneMarker, type CharacterSkin, type Pose, type Quality, type Rider,
} from '@wts/render';
import {
  aimedThing, AMMO, ARENA, CHASE, hullAt, inCore, isHull, type ChaseRole, type HullKind, isChest, BOOSTS, boostById, buildById, BURST, carryOf, chestAt, CRATE_PRICE, CRAZY_LADDER, foeById, fullHealth, eyeAt, eyeOf, forwardOf, giftById, RIDES, heightOf, hidersFit, HOLE, HUNT, HUNT_POINTS, idleInput, isHunter, isProp, leastGift, mapFor, Match, maxHealth, MEND, noSale, prepareMap, rayBody, REBORN, RESPAWN, streakById, TICK, unseen, useOf, viewOf, weaponById, weaponName, FOES, heard, Pace, phraseById, sayable, STREAK_LEVELS, type Phrase, type PhraseId, type FoeKind, type BotLevel, type GameEvent, type Input, type Loadout, type ModeId, type Player, type MatchResult, type RuleChanges, type Vec3, describeRules, Tally, WADE, applyRoll,
} from '@wts/sim';
import { ACESFilmicToneMapping, Color, PCFShadowMap, PerspectiveCamera, Scene, Vector3, WebGLRenderer } from 'three';
import { reactive } from 'vue';
import { Course, lessonMatch, type Chapter, type LessonState } from '../course/course';
import { settings, verticalFov } from '../settings';
import { Sound } from './audio';
import { Controls, DesktopInput } from './controls';
import { device, hint, leavePad, onDevice, rumble, usePad } from './device';
import { currentPad } from './gamepad';
import type { Link } from './link';
import { PadInput } from './padInput';
import { pick, Spectator, watchable, type Shot } from './spectator';

export interface GameOptions {
  map: GameMap;
  mode: ModeId;
  bots: number;
  /** Bots at each side in team modes. */
  allies: number;
  enemies: number;
  level: BotLevel;
  loadout: Loadout;
  skin: CharacterSkin;
  name: string;
  /** Hide and seek against bots: the side one starts on. */
  role: 'any' | 'hunter' | 'prop';
  /** Hunt of the humans against bots: what one would like to be. */
  part?: 'any' | ChaseRole;
  /** What's different from usual. */
  rules?: RuleChanges;
  /** A lesson of the tutorial: what to do in this match (see src/course). */
  lesson?: Chapter;
  /** A match played on the server. */
  online?: { link: Link; start: MatchStart };
  /** How it went, when it ends or is left. Online it's the server that counts. */
  onResult?: (r: MatchResult) => void;
  /** Against bots, every few seconds: how it's going. */
  onProgress?: (r: MatchResult | null) => void;
  /** Online: the match is over. */
  onEnd?: () => void;
  /** Filmed instead of played (src/film): the match comes made, `me` isn't in it, and each frame says where it's seen from. It moves only when it's told to. */
  film?: { match: Match; me: Player; skins: ReadonlyMap<string, CharacterSkin>; view: (dt: number) => { at: Vec3; look: Vec3; fov: number } | null };
}

export interface FeedLine {
  id: number;
  killer: string;
  /** Names of those who helped. */
  assists: string;
  victim: string;
  weapon: string;
  head: boolean;
  mine: boolean;
  colors: [string, string];
}
/** Something pointed at on screen: the zone, or a teammate. */
export interface Marker {
  key: string;
  kind: 'zone' | 'mate';
  label: string;
  x: number;
  y: number;
  color: string;
}
/** A quick message on screen. */
export interface Said {
  id: number;
  name: string;
  color: string;
  text: string;
}
export interface Row {
  id: string;
  name: string;
  team: Team | null;
  score: number;
  kills: number;
  deaths: number;
  assists: number;
  me: boolean;
  color: string;
  alive: boolean;
  /** Seconds it has left on the ground, waiting for help. */
  down: number;
}

const newHud = () => ({
  ready: false,
  paused: true,
  /** Walking around while the match doesn't start. */
  calm: false,
  /** Not playing yet (see Game.waiting). */
  waiting: true,
  /** Paused because the pad has gone away. */
  padLost: false,
  over: false,
  won: null as boolean | null,
  health: 100,
  armor: 0,
  alive: true,
  /** Whether health, weapons and the rest are known: one's own or, once out, those of whoever one watches. */
  vitals: true,
  /** Seconds until coming back alone, and until it can be asked for. */
  respawnIn: 0,
  backIn: 0,
  /** Can't be hurt yet. */
  shielded: false,
  killedBy: '',
  /** With what, or how, one fell. */
  how: '',
  /** Out, until the next round or for good: whose eyes one is looking through, and whether there are more to choose from. */
  watch: null as null | { id: string; name: string; many: boolean },
  mag: 0,
  reserve: 0 as number | null,
  weapon: '',
  /** Size of its magazine, with the attachments. */
  magSize: 1,
  weapons: [] as { id: string; name: string; active: boolean }[],
  grenades: 0,
  throwable: 'grenade',
  /** Rewards kept; the first one is the next to be used. */
  bank: [] as { id: string; name: string }[],
  /** Special ammunition in use, and what's going on for everybody. */
  boosts: [] as { id: string; text: string; left: number; bad: boolean }[],
  /** A lift within reach: whether it's inside it, and its floors. */
  lift: null as null | { inside: boolean; moving: boolean; here: boolean; called: boolean; at: number; pick: number; floors: string[] },
  /** What the "use" button would do besides lifts: take what's in the crate, or take away something built. `loses`: the weapon it would replace. `ready`: the pad's button isn't busy reloading. */
  use: null as null | { kind: 'crate' | 'chest' | 'swap' | 'aid' | 'ride' | 'built' | 'mend' | 'gate' | 'depot'; name: string; points: number; loses: string; no: string; ready: boolean; /** The mate it belongs to, who has to be asked. */ whose: string },
  /** 0…1: how far the repair it's making has got. */
  mending: 0,
  /** Powers bought. */
  powers: [] as string[],
  /** Against the undead: the round, the boss there is, and how the player is. `helping`: a mate it's lifting, and how far it's got. */
  horde: null as null | { round: number; phase: 'break' | 'fight'; /** There are doors to ask a bot for, and it's the moment. */ asks: boolean; left: number; foes: number; points: number; bosses: { id: string; name: string; health: number }[]; down: number; helped: number; alone: boolean; spare: boolean; helping: { name: string; done: number } | null },
  /** Hide and seek: how it's going, and how the player is doing at it. */
  hunt: null as null | {
    phase: 'choose' | 'hunt' | 'reveal'; left: number; hidden: number; total: number; hunter: boolean; won: 'hunters' | 'props' | null;
    /** The shape one has, whether it's settled, what could be copied right now, and what's left to use. */
    form: string; fixed: boolean; copy: string; swaps: number; whistle: number; quiet: boolean; knock: boolean;
  },
  /** Hunger games: who's left, what comes next, and the little drawing of the ring (everything from 0 to 100). */
  arena: null as null | {
    phase: 'ready' | 'peace' | 'open'; left: number; alive: number; total: number; closing: boolean; timer: number; last: boolean; outside: boolean;
    /** During the truce: seconds left of the weapon in the middle (0: none for one any more), and whether one is where it hurts. */
    offer: number; core: boolean;
    /** Metres to where it will be safe; 0: already there. */
    far: number;
    ring: [number, number, number]; next: [number, number, number] | null; me: [number, number, number];
    won: string; place: number;
  },
  /** Hunt of the humans: how it's going, what each hunter has left, and what threatens the player. */
  chase: null as null | {
    phase: 'ready' | 'open'; left: number; alive: number; total: number; role: ChaseRole; won: 'hunters' | 'ground' | null;
    hulls: { id: string; kind: HullKind; name: string; health: number; body: number }[];
    /** Seconds to the next place, when it's about to change; metres to where one has to be; seconds out of it. */
    timer: number; moving: boolean; far: number; out: number; seen: boolean; hurt: boolean;
    /** 0…1: how long the launcher has been on the helicopter. */
    homing: number;
    /** In the air: 1, somebody aims at it; 2, a missile on its way. */
    warned: number;
    /** The drawing of the map, from 0 to 100. */
    zone: [number, number, number]; next: [number, number, number] | null; me: [number, number, number];
  },
  /** Most health one can have in this shape. */
  full: 100,
  /** Health just lost by shooting at nobody. */
  tolls: [] as { id: number; n: number }[],
  /** Points just earned. */
  gains: [] as { id: number; n: number }[],
  shop: false,
  /** It was opened from the box of reinforcements. */
  atDepot: false,
  /** There's a shop in this mode; in practice everything in it is free. */
  sells: false,
  lab: false,
  /** Quick messages: whether the list is open, the one the pad is on, and what has been said. */
  talk: false,
  talkAt: 0,
  /** What can be said in this match. */
  phrases: [] as Phrase[],
  says: [] as Said[],
  /** Effects on the own player. */
  ills: [] as string[],
  /** 0…1: how much frost there is on the edges; 1: frozen. */
  ice: 0,
  /** 0…1: how blind a flashbang has left the player. */
  blind: 0,
  reloading: false,
  ads: 0,
  scoped: false,
  /** Radius of the crosshair in CSS pixels. */
  spread: 10,
  onEnemy: false,
  lock: false,
  /** Counters: the HUD replays an animation each time they change. */
  hits: 0,
  blocks: 0,
  hitHead: false,
  hitKill: false,
  hurts: [] as { id: number; angle: number }[],
  time: 0,
  score: 0,
  best: 0,
  scoreLimit: 0,
  teams: null as null | { a: number; b: number; mine: Team },
  feed: [] as FeedLine[],
  notice: null as null | { id: number; text: string; sub: string },
  /** What's different from usual in this match, for a while at the start. */
  rules: [] as string[],
  markers: [] as Marker[],
  zone: null as null | { owner: Team | null; contested: boolean; left: number },
  table: [] as Row[],
  fps: 0,
  /** In the tutorial: what there is to do now. */
  lesson: null as LessonState | null,
  /** Copies of the controls the interface shows. */
  board: false,
  aiming: false,
  crouching: false,
});
export type Hud = ReturnType<typeof newHud>;

/** What to know about each boss, and about those that appear for the first time. */
const BOSS_TIPS: Partial<Record<FoeKind, string>> = {
  butcher: 'esquiva su embestida; si choca, queda aturdido',
  matron: 'rompe sus huevos o se curará',
  colossus: 'salta cuando golpee el suelo',
  harpy: 'apártate cuando se lance en picado; si falla, queda aturdida en el suelo',
  blight: 'no pises el ácido y no te quedes quieto',
  chimera: 'al morir se divide en tres: una quema, otra envenena y otra aturde',
};
const NEWS: Record<number, string> = {
  3: 'Llegan los corredores: rápidos y frágiles',
  4: 'Llegan los saltarines: pasan por encima de las barricadas y suben adonde estés',
  5: 'Llegan los rellenos: al caer sueltan tres pequeños',
  6: 'Llegan los escupidores: envenenan desde lejos',
  7: 'Llegan los escaladores: si estás arriba, suben por la fachada',
  8: 'Llegan los blindados: a la cabeza o por la espalda',
  9: 'Llegan los camaleones: cada poco se vuelven casi invisibles',
  11: 'Llegan los reventones: explotan al morir',
};

const PLASTER = new Color('#b9b0a3');
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** Whether somebody is out of sight inside what they drive. */
const boxed = (p: Player) => !!p.ride && !isHull(p.ride.kind);
const tmp = new Vector3();
const tmp2 = new Vector3();

interface Actor {
  p: Player;
  body: Character;
  /** Seconds lying there: the undead sink. */
  gone: number;
  prev: { x: number; y: number; z: number; crouch: number; turn: number };
  /** The weapon in its hands and the attachments, joined. */
  weapon: string;
  /** How far from its place it's drawn, not to touch the walls, and the free distance around. */
  off: { x: number; z: number };
  /** Dead in the air: how far down the ground is, and how much of it has been fallen. */
  drop: number;
  fell: number;
  room: { ahead: number; behind: number };
  /** Online: seconds the body has been saying something else than the player. */
  odd: number;
  /** Drawn in its light version. */
  far: boolean;
  /** Behind the walls: not drawn. */
  sight: Sight;
}

/** One match on screen: runs the simulation, draws it, plays it and feeds the HUD. */
export class Game {
  readonly hud: Hud = reactive(newHud());
  readonly controls = new Controls();
  readonly sound = new Sound();
  readonly match: Match;
  readonly me: Player;
  readonly quality: Quality;
  readonly touch = isTouch();
  private input: DesktopInput | null = null;
  private pad = new PadInput(this.controls);
  private off = new AbortController();
  private renderer: WebGLRenderer;
  private scene = new Scene();
  private camera = new PerspectiveCamera(68, 1, 0.05, 420);
  private view: MapView;
  private light: Lighting;
  private effects: Effects;
  private pickups: Pickups;
  private zone = new ZoneMarker();
  /** Hunger games: what there is to find, and the ring. */
  private loot: LootView | null = null;
  private ring: RingView | null = null;
  /** Hunt of the humans: the helicopter, the 4x4 and the smoke. */
  private hulls: ChaseView | null = null;
  /** The tutorial: its missions, where the one there is wants the player, and what has happened since it last looked. */
  private course: Course | null = null;
  private spot: ZoneMarker | null = null;
  private news: GameEvent[] = [];
  private walls = new WallsView();
  private crazy: HordeView;
  private gates: GateView | null = null;
  private disguises: Disguises | null = null;
  private hands: ViewModel;
  private actors: Actor[] = [];
  private mine: Actor;
  readonly online: OnlineMatch | null = null;
  /** What's left to hide of the server's corrections. */
  private slip = { x: 0, y: 0, z: 0 };
  private frameNo = 0;
  private skins = new Map<string, CharacterSkin>();
  /** Where the player looks; the simulation gets it through the input. */
  private look = { yaw: 0, pitch: 0 };
  private recoil = { pitch: 0, yaw: 0 };
  private shake = 0;
  private bob = 0;
  private step = { y: 0 };
  private raf = 0;
  private last = 0;
  private acc = 0;
  private clock = 0;
  /** 0…1, eases the wider view of sprinting. */
  private rush = 0;
  private frames = { n: 0, t: 0, bad: 0, good: 0, most: Infinity, raised: false };
  private ratio = 1;
  private sunlit = 1;
  private death = { at: new Vector3(), yaw: 0, pitch: 0, eye: 1.6, t: 0, killer: null as Player | null };
  private deaf = false;
  /** Curtains of the map, with their colour. */
  private curtains = new Map<string, string>();
  /** Whom one watches after falling, and what was held a moment ago. */
  private watch = { id: '', held: { fire: true, side: 0 } };
  private spectator = new Spectator();
  /** Whose sleeves the hands on screen wear. */
  private sleeves = '';
  private readonly floors: string[];
  private puffs = 0;
  private hums = 0;
  private nextId = 1;
  private observer: ResizeObserver;
  private stopped = false;
  /** Only against bots. */
  private tally: Tally | null = null;

  constructor(
    private canvas: HTMLCanvasElement,
    private opts: GameOptions,
  ) {
    this.quality = QUALITY[settings.quality === 'auto' ? autoQuality() : settings.quality];
    const { online, film } = opts;
    if (online) this.online = new OnlineMatch(online.start, online.link.state.id, opts.name, (i) => online.link.send({ t: 'i', i }));
    const prepared = this.online?.prepared ?? film?.match.prepared ?? prepareMap(mapFor(opts.map, opts.mode));
    this.floors = listLevels(prepared.map.plan).map((l) => l.name);
    this.match = this.online?.match ?? film?.match ?? new Match(prepared, { mode: opts.mode, rules: opts.rules, ...(opts.lesson && lessonMatch(opts.lesson)), seed: (Math.random() * 2 ** 31) | 0, hunter: opts.role === 'hunter' ? 'me' : opts.role === 'prop' ? 'bot-0' : undefined, wishes: new Map(opts.part && opts.part !== 'any' ? [['me', opts.part]] : []) });

    // Players.
    const { teams } = this.match.mode;
    const me = (this.me = this.online?.me ?? film?.me ?? this.match.add({ id: 'me', name: opts.name || 'Yo', loadout: opts.loadout, team: teams ? 'a' : undefined }));
    Object.assign(me.loadout, opts.loadout);
    this.skins.set(me.id, opts.skin);
    if (film) for (const [id, skin] of film.skins) this.skins.set(id, skin);
    else if (online) for (const p of online.start.players) this.skins.set(p.id, p.skin);
    else {
      const profile = botProfiles();
      const dummies = opts.mode === 'practice';
      const { hide } = this.match.mode;
      const count = Math.min((hide ? Math.min(prepared.map.max, hidersFit(prepared.map.plan)) : Math.min(prepared.map.max, this.match.mode.max ?? Infinity)) - 1, teams ? opts.allies + opts.enemies : this.match.mode.coop ? Math.min(9, opts.allies) : hide ? Math.max(1, opts.bots) : opts.bots);
      for (let i = 0; i < count; i++) {
        const { name, skin, loadout } = profile(dummies);
        const id = `bot-${i}`;
        this.match.add({ id, name, bot: dummies ? 'dummy' : opts.level, loadout, team: teams ? (i < opts.allies ? 'a' : 'b') : undefined });
        this.skins.set(id, skin);
      }
    }

    if (opts.lesson) this.course = new Course(opts.lesson, this.match, me, this.seen);

    if (!online && opts.onResult) {
      this.tally = new Tally(this.match, { id: BUILTIN_MAPS.some((m) => m.id === opts.map.id) ? opts.map.id : 'custom', name: opts.map.name.slice(0, 60) });
      this.tally.enter(me.id);
    }

    // Graphics.
    const r = (this.renderer = new WebGLRenderer({ canvas, antialias: this.quality.antialias, powerPreference: 'high-performance' }));
    r.toneMapping = ACESFilmicToneMapping;
    r.shadowMap.type = PCFShadowMap;
    r.autoClear = false;
    this.ratio = Math.min(devicePixelRatio, this.quality.pixelRatio);
    if (this.match.mode.coop) void prepared.nav.ledges;
    this.view = new MapView(prepared.map, this.quality, !!this.match.mode.hide, prepared.world);
    this.scene.add(this.view.root);
    for (const l of [prepared.map.plan, ...prepared.map.plan.levels]) for (const f of l.furniture) if (catalogById(f.catalogId)?.screen === 'cloth') this.curtains.set(f.id, f.color ?? catalogById(f.catalogId)!.color);
    this.light = new Lighting(r, this.scene, prepared.map.sky, this.quality, this.view.lamps, prepared.world.bounds);
    this.effects = new Effects(prepared.world, this.view, this.light, this.quality);
    this.pickups = new Pickups(this.match.pickups);
    this.scene.add(this.effects.root, this.pickups.root, this.zone.root, this.walls.root);
    // (By its mode: online one comes in before it starts, when there's nothing of it yet.)
    if (this.match.mode.last) this.scene.add((this.loot = new LootView()).root, (this.ring = new RingView()).root);
    if (this.match.mode.chase) {
      this.hulls = new ChaseView({
        smoke: ([x, y, z]) => this.effects.emit({ at: { x, y, z }, n: 1, color: '#2f2c2a', speed: [0.2, 0.8], spread: 1, size: [0.5, 0.9], grow: 2, life: [1, 2.2], gravity: -1.2, alpha: 0.5 }),
        crash: ([x, y, z]) => {
          this.effects.explosion({ x, y, z }, 6);
          this.sound.explosion({ x, y, z }, false);
        },
        ground: (x, z, y) => prepared.world.groundHeight(x, z, y + 0.5),
      });
      this.ring = new RingView({ color: '#3fd6a0', next: '#ffd23e', height: 12, always: true });
      this.scene.add(this.hulls.root, this.ring.root);
    }
    if (this.course) this.scene.add((this.spot = new ZoneMarker()).root);
    if (this.match.mode.hide) this.scene.add((this.disguises = new Disguises(this.view)).root);
    this.crazy = new HordeView(this.effects);
    this.scene.add(this.crazy.root);
    if (this.match.gates) this.scene.add((this.gates = new GateView(this.match.gates)).root);
    for (const p of this.match.players) this.addActor(p);
    this.mine = this.actor(me.id) ?? this.addActor(me);
    this.mine.body.object.visible = false;
    // It only lends its eyes.
    if (film) this.actors.splice(this.actors.indexOf(this.mine), 1);
    this.hands = new ViewModel(this.mine.body.skin);
    this.hands.setLight(this.light.sunDir, this.light.look.sun, this.light.look.sunPower * 0.8, this.light.look.hemi, this.scene.environment);
    this.look.yaw = me.yaw;
    this.step.y = me.y;

    if (!this.touch && !film) {
      this.input = new DesktopInput(canvas, this.controls, () => this.pause());
      this.wakeMouse();
    }
    onDevice(() => {
      this.pad.reset();
      this.controls.release();
    });
    this.sound.setVolume(settings.volume);
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(canvas);
    this.resize();
    document.addEventListener('visibilitychange', this.onHide);
    this.match.drain();
    this.refreshHud();
  }

  private addActor(p: Player): Actor {
    // Those who come to help wear the colour of friends.
    const skin = p.hired ? teamSkin(PRESETS[Number(p.id.slice(1)) % PRESETS.length]!, 'a') : this.skins.get(p.decoyOf ?? p.id)!;
    const a: Actor = {
      p, gone: 0, drop: 0, fell: 0, body: p.foe ? new Undead(p.foe.kind, Number(p.id.slice(1)) || 0) : new Character(p.team && this.match.mode.teams ? teamSkin(skin, p.team) : skin), prev: { x: p.x, y: p.y, z: p.z, crouch: 0, turn: 0 }, weapon: '', off: { x: 0, z: 0 }, room: { ahead: REACH, behind: REACH }, odd: 0, far: false, sight: new Sight(),
    };
    this.actors.push(a);
    this.scene.add(a.body.object);
    return a;
  }
  private removeActor(id: string) {
    const a = this.actor(id);
    if (!a) return;
    a.body.dispose();
    this.actors.splice(this.actors.indexOf(a), 1);
  }

  /** Decoys and undead come and go in the middle of the match. */
  private syncDecoys() {
    for (const a of [...this.actors]) if ((a.p.decoyOf || a.p.foe || a.p.hired) && this.match.player(a.p.id) !== a.p) this.removeActor(a.p.id);
    for (const p of this.match.players) if ((p.decoyOf || p.foe || p.hired) && !this.actor(p.id)) this.addActor(p);
  }

  // ---------- online ----------
  /** Somebody comes into the match, or changes team. */
  private join(e: RosterEntry) {
    const own = e.id === this.me.id;
    this.skins.set(e.id, own ? this.opts.skin : e.skin);
    this.online!.join(e);
    this.removeActor(e.id);
    const a = this.addActor(this.match.player(e.id)!);
    if (!own) {
      a.body.object.visible = a.p.alive;
      return;
    }
    this.mine = a;
    a.body.object.visible = false;
    this.hands.setSkin(a.body.skin);
  }
  /** From now on, whatever arrives goes to the screen. What came while loading is caught up with. */
  private listen({ link, start }: { link: Link; start: MatchStart }) {
    const online = this.online!;
    const now = link.start ?? start;
    const gone = (id: string) => {
      online.leave(id);
      if (id !== this.me.id) this.removeActor(id);
    };
    for (const p of [...this.match.players]) if (p !== this.me && !now.players.some((q) => q.id === p.id)) gone(p.id);
    for (const p of now.players) if (!this.actor(p.id) || p.id === this.me.id) this.join(p);
    for (const id of now.panes) {
      this.match.world.breakPane(id);
      const pane = this.view.panes.get(id);
      if (pane) pane.visible = false;
    }
    for (const r of now.rolls) applyRoll(this.match.world, r);
    const { breaks } = this.match.world;
    if (breaks) {
      breaks.load(now.broken);
      this.showDamage();
    }
    link.listener = { snapshot: (s) => this.handle(online.receive(s, performance.now() / 1000)), join: (p) => this.join(p), gone, go: () => this.begin(), say: (from, phrase) => this.hear(from ? (this.match.player(from) ?? null) : 'nameless', phrase) };
    if (!this.match.calm) return;
    if (now.waiting) link.send({ t: 'stroll' });
    else this.begin();
  }
  /** Draws all the damage there is, for whoever comes in halfway. */
  private showDamage() {
    const { cells, pieces } = this.match.world.breaks!.list();
    this.view.showBreaks(cells.map((n) => n >> 2), pieces.map((n) => n >> 2));
  }
  /** The wait is over: everything starts from zero on the same map. */
  private begin() {
    this.online!.begin();
    this.earned = null;
    this.hud.calm = false;
    // It has started without this player: at the door, with the menu to come in.
    if (!this.ready) this.pause();
    this.tellRules();
  }
  private told = false;
  private tellRules() {
    if (this.told || this.match.calm) return;
    this.told = true;
    this.hud.rules = describeRules(this.match.rules, this.match.mode);
    setTimeout(() => (this.hud.rules = []), 9000);
  }

  /** Resolves when the first frame can be shown. */
  async load() {
    await this.view.ready;
    if (this.stopped) return;
    this.holdNow();
    this.warmUp();
    if (this.opts.online) this.listen(this.opts.online);
    this.hud.ready = true;
    if (this.opts.film) return;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  /**
   * Draws one frame with everything in it, hidden or out of sight included. Compiling isn't enough:
   * graphics drivers finish the job on the first real use, and the first explosion would stutter.
   */
  private warmUp() {
    const undo: (() => void)[] = [];
    const holes = this.view.rehearse();
    if (holes) undo.push(holes);
    // One of each of the undead: from then on, more of them cost next to nothing.
    const horde = this.match.mode.coop || this.match.mode.lab ? FOES.flatMap((f) => [0, 1, 2].slice(0, f.id === 'walker' ? 3 : f.id === 'runner' ? 2 : 1).map((n) => new Undead(f.id, n))) : [];
    for (const u of horde) this.scene.add(u.object);
    if (horde.length || this.mad) undo.push(this.crazy.rehearse());
    horde[0]?.mad({ frozen: true, cold: false, dance: false, float: false });
    horde[1]?.mad({ frozen: false, cold: true, dance: false, float: false });
    for (const a of this.actors) {
      this.arm(a);
      a.body.setShield(true);
      if (a !== this.mine) a.body.setGhost(true);
    }
    this.scene.traverse((o) => {
      const { visible, frustumCulled } = o;
      undo.push(() => Object.assign(o, { visible, frustumCulled }));
      o.visible = true;
      o.frustumCulled = false;
    });
    this.draw(0);
    undo.forEach((f) => f());
    for (const u of horde) u.dispose();
    for (const a of this.actors) a.body.setGhost(false);
    this.renderer.shadowMap.needsUpdate = true;
  }

  /** Whether the mode hands out the crazy weapons. */
  private get mad() {
    return this.match.mode.ladder === CRAZY_LADDER;
  }

  /** The weapon a character has in its hands. */
  private arm(a: Actor) {
    if (boxed(a.p)) return;
    const { id, mods } = this.match.weapon(a.p).state;
    const key = [id, ...(mods ?? [])].join('+');
    if (key !== a.weapon) a.body.setWeapon(id, mods);
    a.weapon = key;
  }
  private holdNow() {
    const { id, mods } = this.match.weapon(this.me).state;
    this.hands.setWeapon(id, true, mods);
  }

  // ---------- flow ----------
  private onHide = () => {
    if (document.hidden && !this.opts.film) this.pause();
  };

  /** Looking at the match with nothing on top, alive or not. */
  private get present() {
    const { hud } = this;
    return hud.ready && !hud.paused && !hud.over && !hud.shop;
  }
  /** Whether the player is on the field, with nothing on top. */
  private get playing() {
    return this.present && this.me.alive;
  }
  /** Playing with the pad the mouse is free: a click or a key captures it again. */
  private wakeMouse() {
    const o = { signal: this.off.signal };
    addEventListener('keydown', this.onDigit, { ...o, capture: true });
    const wake = () => {
      if (this.playing && !this.input!.locked) this.input!.lock().catch(() => {});
    };
    this.canvas.addEventListener('mousedown', wake, o);
    addEventListener('keydown', (e) => {
      if (!this.playing || this.input!.locked || e.metaKey || /^F\d+$/.test(e.key)) return;
      if (e.code === 'Escape') this.pause();
      else {
        e.preventDefault();
        wake();
      }
    }, o);
  }
  private readPad(dt: number) {
    const { hud } = this;
    const p = currentPad();
    device.playing = this.playing;
    if (!p) {
      if (!device.pad) return;
      const was = !hud.paused && !hud.over;
      leavePad();
      if (!was) return;
      this.pause();
      hud.padLost = true;
      return;
    }
    // Waiting to come back, it can still pause or look at the scores.
    const live = hud.ready && !hud.paused && !hud.over && !hud.shop && !device.busy;
    const { lift, use } = hud;
    const { pause } = this.pad.update(p, settings.pad, dt, device.pad, { live, lift: (!!lift && !lift.moving && (lift.inside || !lift.here)) || (!!use && use.ready && !use.no), shop: hud.sells, talk: hud.talk }, () => usePad(p));
    if (pause) this.pause();
    device.playing = this.playing;
  }

  /** Starts or resumes. Call it from a click or a touch. */
  async play(ready = true) {
    this.sound.unlock();
    if (this.hud.over) return;
    // Waiting to come back, the mouse is for choosing weapons.
    if (this.input && !device.pad && (this.me.alive || this.match.mode.coop || this.match.hunt || this.match.arena || this.match.chase)) await this.input.lock();
    this.hud.paused = this.hud.padLost = false;
    if (this.course) this.hud.lesson = this.course.state;
    this.tellRules();
    const { online } = this.opts;
    if (online && ready && (this.match.calm || !this.online!.joined)) this.ready = true;
    if (online && ready && (this.match.calm || !this.online!.joined)) online.link.send({ t: 'ready', loadout: { ...this.me.loadout } });
  }
  private ready = false;
  /** Online, before the start: it isn't time yet. */
  unready() {
    this.ready = false;
    this.opts.online?.link.send({ t: 'unready' });
  }
  pause() {
    if (this.hud.over) return;
    this.hud.paused = true;
    this.hud.talk = false;
    this.controls.release();
    this.input?.unlock();
  }
  /** Stuck somewhere: starts over from a spawn, at the cost of a death (see Match.rebirth). */
  rebirth() {
    if (!this.me.alive || this.hud.over) return;
    if (this.online) return this.opts.online!.link.send({ t: 'reborn' });
    this.match.rebirth(this.me);
    this.flush();
  }
  /** Back to the match without waiting any longer. From a click or a key, so that the mouse can be captured. */
  comeBack() {
    if (this.me.alive || this.hud.backIn > 0) return;
    this.capture();
    this.controls.press('respawn', true);
    this.controls.press('respawn', false);
  }
  private capture() {
    if (device.pad) return;
    this.input?.lock().catch(() => this.pause());
  }
  /** What points buy: the mouse is needed there, and the match goes on. */
  openShop(atDepot = false) {
    const { hud, me } = this;
    if (!this.match.horde || hud.paused || hud.over || !me.alive || me.down > 0 || me.ride) return;
    this.controls.release();
    this.input?.free();
    hud.atDepot = atDepot;
    hud.shop = true;
  }
  closeShop() {
    if (!this.hud.shop) return;
    this.hud.shop = false;
    this.controls.release();
    if (!this.hud.paused && !this.hud.over) this.capture();
  }
  // ---------- quick messages ----------
  private pace = new Pace();
  toggleTalk() {
    const { hud } = this;
    hud.talk = !hud.talk && this.present && settings.chat;
    hud.talkAt = 0;
    hud.phrases = sayable(this.match);
  }
  /** The list of players, in the corner. */
  toggleRoster() {
    this.hud.talk = false;
    settings.roster = !settings.roster;
  }
  /** What the keys and the pad ask about the list. */
  private runTalk() {
    const { hud, controls: c } = this;
    if (c.talk) this.toggleTalk();
    else if (hud.talk && c.talkPick) {
      const p = hud.phrases[hud.talkAt];
      if (p) this.say(p.id);
      else this.toggleRoster();
    } else if (hud.talk && c.talkMove) {
      // After the messages, the list of players.
      const n = hud.phrases.length + 1;
      hud.talkAt = (hud.talkAt + c.talkMove + n * 9) % n;
    }
    if (c.roster) this.toggleRoster();
    if (c.gate) this.askGate();
    c.talk = c.talkPick = c.roster = c.gate = false;
    c.talkMove = 0;
    if (hud.talk && !this.present) hud.talk = false;
  }
  /** With the list open, the numbers are for it and not for the weapons. */
  private onDigit = (e: KeyboardEvent) => {
    const n = /^(?:Digit|Numpad)(\d)$/.exec(e.code);
    if (!n || !this.hud.talk || e.repeat) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    this.say(this.hud.phrases[(Number(n[1]) + 9) % 10]!.id);
  };
  /** Whether anybody here is a bot. */
  private get bots() {
    return this.online ? !!this.opts.online!.link.start?.players.some((p) => !p.human) : this.match.people.some((p) => p.bot);
  }
  /** Asks a bot to open the closest door. */
  private askGate() {
    if (!this.playing || !sayable(this.match).some((p) => p.id === 'gate')) return;
    if (this.bots) this.say('gate');
    else this.notice('No hay bots a los que pedírselo', 'La puerta se abre desde delante, con el botón de usar');
  }
  say(phrase: string) {
    this.hud.talk = false;
    // The server would ignore it anyway.
    if (!this.pace.take(performance.now() / 1000)) return this.notice('Espera un momento', 'No se pueden mandar tantos mensajes seguidos');
    if (this.online) return this.opts.online!.link.send({ t: 'say', phrase: phrase as PhraseId });
    this.match.chat.say(this.me, phrase);
    this.flush();
  }
  private hear(by: Player | 'nameless' | null, phrase: string) {
    const p = phraseById(phrase);
    if (!p || !by) return;
    // (The answer to something one has asked for is always told.)
    if (!settings.chat) return void (p.bots && by !== 'nameless' && this.notice(by.name, p.text, 3000));
    const { hud } = this;
    const id = this.nextId++;
    hud.says = [...hud.says.slice(-3), { id, text: p.text, ...(by === 'nameless' ? { name: 'Un objeto', color: '#9fe0b4' } : { name: by.name, color: this.color(by) }) }];
    this.sound.chat();
    setTimeout(() => (hud.says = hud.says.filter((s) => s.id !== id)), 7000);
  }
  buy(item: string) {
    if (this.online) this.opts.online!.link.send({ t: 'buy', item });
    else this.match.buy(this.me, item);
  }
  /** Not playing yet: before the start or, online, at the door of a match that's already going. */
  get waiting() {
    return this.online ? this.match.calm || !this.online.joined : this.match.time === 0;
  }
  /** Against bots: the first weapon out of those drawn. Online the server hands it over. */
  setFirst(weapon: string | null) {
    if (this.online || !this.waiting) return;
    this.me.loadout.first = weapon ?? undefined;
    this.match.outfit(this.me);
  }
  /** While an advert is on. */
  hush(quiet: boolean) {
    this.sound.setVolume(quiet ? 0 : settings.volume);
  }
  /** Weapons for the next life. */
  setLoadout(l: Loadout) {
    Object.assign(this.me.loadout, l);
    if (!this.online && this.match.mode.loadout === 'shop' && this.waiting) this.match.outfit(this.me);
    if (this.online) this.opts.online!.link.send({ t: 'loadout', loadout: { ...l } });
  }

  /** Once: at the end, or on leaving before it. */
  private report(left: boolean) {
    const r = this.tally?.result(this.me.id, 1, left);
    this.tally = null;
    if (r && (!left || r.seconds >= 20)) this.opts.onResult!(r);
  }

  dispose() {
    if (!this.stopped) this.report(true);
    this.stopped = true;
    this.off.abort();
    onDevice(null);
    device.playing = false;
    this.walls.dispose();
    this.crazy.dispose();
    this.gates?.dispose();
    this.disguises?.dispose();
    if (this.opts.online) this.opts.online.link.listener = null;
    cancelAnimationFrame(this.raf);
    document.removeEventListener('visibilitychange', this.onHide);
    this.observer.disconnect();
    this.input?.dispose();
    this.sound.close();
    this.actors.forEach((a) => a.body.dispose());
    this.hands.dispose();
    this.pickups.dispose();
    this.loot?.dispose();
    this.ring?.dispose();
    this.zone.dispose();
    this.spot?.dispose();
    this.effects.dispose();
    this.light.dispose();
    this.view.dispose();
    this.renderer.dispose();
  }

  private resize() {
    const w = this.canvas.clientWidth || 1;
    const h = this.canvas.clientHeight || 1;
    this.renderer.setPixelRatio(this.ratio);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  // ---------- frame ----------
  private frame = (now: number) => {
    if (this.stopped) return;
    this.raf = requestAnimationFrame(this.frame);
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    this.measure(dt);
    this.readPad(dt);
    this.runTalk();
    this.advance(dt);
    this.draw(dt);
  };

  /** What the match has to tell, for the screen and, in the tutorial, for its missions. */
  private flush() {
    const events = this.match.drain();
    if (this.course) this.news.push(...events);
    this.handle(events);
  }
  /** What the tutorial wants to know about the screen. */
  private get seen() {
    return { shop: this.hud.shop, board: this.controls.scoreboard, touch: this.touch && !device.pad, chat: settings.chat };
  }
  private learn(course: Course) {
    const { hud, me } = this;
    const events = [...this.news.splice(0), ...this.match.drain()];
    const { cleared, done } = course;
    course.tick(events, TICK, this.seen);
    // (After the lesson has put them in their places.)
    this.handle(events);
    if (course.cleared > cleared) this.sound.earned();
    hud.lesson = course.state;
    if (course.done && !done) this.pause();
    else if (!me.alive && hud.shop) this.closeShop();
  }
  /** Goes past the mission there is. */
  skipMission() {
    const { course, hud } = this;
    if (!course) return;
    course.skip();
    hud.lesson = course.state;
  }

  /** Runs the simulation for `dt` seconds. */
  advance(dt: number) {
    const { hud, match } = this;
    if (this.online) return this.advanceOnline(dt, this.online);
    if (hud.paused || hud.over) return;
    this.turn(dt);
    this.acc += dt;
    let n = 0;
    while (this.acc >= TICK && n++ < 8) {
      this.acc -= TICK;
      for (const a of this.actors) Object.assign(a.prev, { x: a.p.x, y: a.p.y, z: a.p.z, crouch: a.p.crouch, turn: a.p.form?.yaw ?? a.p.ride?.yaw ?? 0 });
      this.me.input = this.readInput();
      match.step(TICK);
      this.controls.slot = null;
      this.controls.cycle = 0;
      if (this.course) this.learn(this.course);
      else this.handle(match.drain());
      if (match.over || hud.paused) break;
    }
    if (n >= 8) this.acc = 0;
    if (this.tally && match.time > this.nextLook) {
      this.nextLook = match.time + 2;
      this.opts.onProgress?.(this.tally.result(this.me.id, 1));
    }
  }

  private nextLook = 5;

  /** The own player ahead of the server, and everybody else as they were a moment ago. It never stops. */
  private advanceOnline(dt: number, online: OnlineMatch) {
    const { hud, mine, me, slip } = this;
    // A correction moves the player, but the camera gets there little by little.
    const s = online.takeShift();
    for (const k of ['x', 'y', 'z'] as const) {
      mine.prev[k] += s[k];
      slip[k] = (slip[k] - s[k]) * Math.exp(-dt * 12);
    }
    if (Math.hypot(slip.x, slip.y, slip.z) > 1.5) Object.assign(slip, { x: 0, y: 0, z: 0 });
    if (!hud.paused) this.turn(dt);
    this.acc = Math.min(0.15, this.acc + dt);
    while (this.acc >= TICK) {
      this.acc -= TICK;
      Object.assign(mine.prev, { x: me.x, y: me.y, z: me.z, crouch: me.crouch, turn: me.form?.yaw ?? me.ride?.yaw ?? 0 });
      const input = hud.paused || hud.over ? { ...idleInput(), yaw: this.look.yaw, pitch: this.look.pitch } : this.readInput();
      this.handle(online.tick(input));
      this.controls.slot = null;
      this.controls.cycle = 0;
    }
    this.handle(online.frame(performance.now() / 1000));
  }

  /** Mouse, finger or stick movement, recoil and its recovery. */
  private turn(dt: number) {
    const { me, look } = this;
    const t = this.controls.takeTurn();
    if (!me.alive) {
      return;
    }
    const { pad } = device;
    let k = pad ? settings.pad.sensitivity : this.touch ? settings.touchSensitivity : settings.sensitivity;
    // Same feel at any zoom.
    if (me.ads > 0 && !isProp(me)) k *= 1 + ((this.zoomed() / verticalFov(settings.fov)) * settings.aimSensitivity - 1) * me.ads;
    if (this.assisted && this.hud.onEnemy) k *= 0.5;
    if (me.slow > 0) {
      // Stunned: the view drifts by itself.
      look.yaw += Math.cos(this.clock * 2.1) * dt * 0.32;
      look.pitch += Math.sin(this.clock * 3.3) * dt * 0.2;
    }
    look.yaw = wrap(look.yaw - t.x * k);
    look.pitch = clamp(look.pitch - t.y * k * ((pad ? settings.pad.invertY : settings.invertY) ? -1 : 1), -1.5, 1.5);
    // The view comes back most of the way when the shooting stops.
    const back = 1 - Math.exp(-dt * (me.cooldown > 0 ? 1.5 : 8));
    look.pitch = clamp(look.pitch - this.recoil.pitch * back, -1.5, 1.5);
    look.yaw -= this.recoil.yaw * back;
    this.recoil.pitch *= 1 - back;
    this.recoil.yaw *= 1 - back;
  }

  /** Thumbs get help to aim, unless the player doesn't want it. The mouse never does. */
  private get assisted() {
    return device.pad ? settings.pad.aimAssist : this.touch && settings.aimAssist;
  }

  private crouched = false;
  private readInput(): Input {
    const c = this.controls;
    const b = c.takeButtons();
    if (this.out) {
      const { held } = this.watch;
      const side = Math.abs(c.right) > 0.6 ? Math.sign(c.right) : 0;
      const step = (b.fire && !held.fire ? 1 : 0) || c.cycle || (side !== held.side ? side : 0);
      if (step) this.watchNext(step);
      this.watch.held = { fire: b.fire, side };
      return { ...idleInput(), yaw: this.look.yaw, pitch: this.look.pitch };
    }
    // There one chooses, so the button opens the list.
    if (b.use && this.hud.use?.kind === 'depot' && !this.hud.use.no && !this.hud.shop) this.openShop(true);
    const i: Input = {
      ...idleInput(), ...b, forward: c.forward, right: c.right, yaw: this.look.yaw, pitch: this.look.pitch, crouch: c.crouch, sprint: c.sprint, slot: c.slot,
      fire: b.fire || (!this.match.hunt && this.touch && !device.pad && settings.autoFire && this.hud.onEnemy), ads: c.ads,
    };
    if (this.match.hunt && isProp(this.me)) {
      // Settling down is a press, though crouching may be set to stay.
      const stays = device.pad ? settings.pad.toggleCrouch : this.touch || settings.toggleCrouch;
      i.crouch = c.crouch !== this.crouched && (c.crouch || stays);
    }
    this.crouched = c.crouch;
    if (c.cycle) {
      const n = this.me.weapons.length;
      let k = this.me.current;
      do k = (k + c.cycle + n) % n;
      while (!this.me.weapons[k]);
      i.slot = k;
    }
    return i;
  }

  // ---------- watching, once out ----------
  /** Not coming back until the next round or, if one was seeking, in the whole match. */
  private get out() {
    const { me, match } = this;
    return match.isOut(me);
  }
  /** Those one may look at. Whoever was seeking, only those who still are: never where the rest are hiding. */
  private get others(): Player[] {
    const { me, match } = this;
    return watchable(match.hunt ? match.people.filter(isHunter) : match.chase ? match.people.filter((p) => p.team === me.team) : match.people, me);
  }
  /** Whom one is looking at, if there's anybody left. */
  private get watched(): Player | undefined {
    // (First, for a moment, how one fell.)
    return !this.out || this.death.t < 2.5 ? undefined : pick(this.others, this.watch.id);
  }
  watchNext(step: number) {
    const { death } = this;
    if (!this.out) return;
    const next = pick(this.others, this.watch.id, death.t < 2.5 ? 0 : step);
    if (next) this.watch.id = next.id;
    death.t = Math.max(death.t, 2.5);
  }
  /** Whoever's eyes and hands the picture has: one's own or, once out, those of somebody else. Driving or on the ground, there are no hands. */
  private get eyes(): Actor | null {
    if (this.me.alive) return this.mine;
    const p = this.watched;
    return p && !boxed(p) && p.down <= 0 ? (this.actor(p.id) ?? null) : null;
  }
  /** Whose health, weapons and the rest are on screen. Online, those of somebody else come apart. */
  private get shown(): Player | undefined {
    if (this.me.alive) return this.me;
    const p = this.watched;
    return !p || !this.online ? p : this.online.watching?.id === p.id ? this.online.watching : undefined;
  }
  private follow(p: Player, dt: number, k: number): Shot {
    this.watch.id = p.id;
    const a = this.actor(p.id);
    // Between the last two steps of the simulation: following only the steps is what makes a camera shake.
    const smooth = !!a && !this.online && Math.hypot(p.x - a.prev.x, p.z - a.prev.z) < 1;
    const at = (q: 'x' | 'y' | 'z') => (smooth ? a.prev[q] + (p[q] - a.prev[q]) * k : p[q]);
    const t = { id: p.id, x: at('x'), y: at('y'), z: at('z'), yaw: p.yaw, pitch: p.pitch, eye: eyeOf(p) - (p.down > 0 ? 0.5 : 0) };
    // Its body would be in the way.
    if (a) a.body.object.visible = false;
    return this.spectator.through(t, dt);
  }

  // ---------- events ----------
  private actor(id: string | null | undefined) {
    return this.actors.find((a) => a.p.id === id);
  }
  private muffled(at: Vec3) {
    return !this.match.world.sees(this.camera.position, { x: at.x, y: at.y + 0.3, z: at.z });
  }

  /** Muzzle of a weapon, on this side of the wall it may be touching. */
  private muzzleOf(a: Actor): Vector3 {
    const own = a === this.eyes;
    if (boxed(a.p)) {
      const [e, f] = [eyeAt(a.p), forwardOf(a.p.yaw, a.p.pitch)];
      return tmp.set(e.x + f.x * 0.8, e.y - 0.12 + f.y * 0.8, e.z + f.z * 0.8);
    }
    const at = own ? this.hands.muzzle(this.camera, tmp) : a.body.muzzle(tmp);
    const o = own ? this.camera.position : tmp2.set(a.p.x, a.p.y + heightOf(a.p) * 0.75, a.p.z);
    const d = at.distanceTo(o);
    if (d < 0.01) return at;
    const hit = this.match.world.raycast(o, { x: (at.x - o.x) / d, y: (at.y - o.y) / d, z: (at.z - o.z) / d }, d, 'shot', (b) => !!b.loose);
    return hit ? at.lerp(o, 1 - Math.max(0, hit.t - 0.06) / d) : at;
  }

  private handle(events: GameEvent[]) {
    const { hud, effects, sound, me } = this;
    this.tally?.feed(events);
    // Until the hunt starts, whoever seeks neither sees nor hears.
    const deaf = this.match.hunt?.phase === 'choose' && isHunter(me);
    const [cells, pieces]: [number[], number[]] = [[], []];
    for (const e of events) {
      if (deaf && 'player' in e && e.player !== me.id) continue;
      switch (e.type) {
        case 'shot': {
          const own = e.player === me.id;
          const a = this.actor(e.player);
          if (!a) break;
          const held = this.match.weapon(a.p).def;
          const def = held.id === e.weapon ? held : weaponById(e.weapon);
          const from = this.muzzleOf(a);
          const crazy = def.crazy?.kind;
          if (crazy) {
            this.crazy.shot(crazy, from, forwardOf(a.p.yaw, a.p.pitch), def.crazy!.reach, e.traces.map((t) => t.to));
            sound.crazy(crazy, own ? { gain: 0.8 } : { at: e.from, muffled: this.muffled(e.from) });
            if (own) this.kick(def.recoil);
            else a.body.fire(crazy === 'fire' || crazy === 'ice' ? 0.3 : 1.2);
            break;
          }
          const size = def.silenced ? 0.3 : def.class === 'shotgun' || def.class === 'sniper' ? 1.5 : def.class === 'smg' ? 0.8 : 1;
          const seen = a === this.eyes;
          if (!seen || !hud.scoped) effects.muzzle(from, forwardOf(a.p.yaw, a.p.pitch), size, seen);
          if (seen && !own) this.hands.fire(clamp(def.recoil[0] / 0.018, 0.45, 1.5));
          e.traces.forEach((t, i) => {
            if (def.pellets === 1 || i % 3 === 0) effects.tracer(from, t.to);
            effects.impact(t.to, t.n, t.surface);
          });
          const hit = e.traces[0];
          if (hit && hit.surface && hit.surface !== 'body') sound.impact(hit.to, hit.surface === 'metal');
          sound.shot(def.pellets > 1 ? 'shotgun' : def.class, { silenced: def.silenced, ...(own ? { gain: 0.8 } : { at: e.from, muffled: this.muffled(e.from) }) });
          if (own) {
            this.kick(def.recoil);
            tmp2.set(1, 0, 0).applyQuaternion(this.camera.quaternion);
            if (!['revolver', 'tordo', 'bisagra', 'perdigon'].includes(def.id)) effects.casing(tmp.lerp(this.camera.position, 0.55), tmp2, def.class === 'shotgun');
          } else a.body.fire(size);
          break;
        }
        case 'launch': {
          const own = e.player === me.id;
          const a = this.actor(e.player);
          if (!a) break;
          const def = weaponById(e.weapon);
          const from = this.muzzleOf(a);
          if (def.crazy) sound.crazy(def.crazy.kind, own ? { gain: 0.9 } : { at: e.from, muffled: this.muffled(e.from) });
          else {
            effects.muzzle(from, forwardOf(a.p.yaw, a.p.pitch), 1.8, own);
            sound.shot('launcher', own ? { gain: 0.9 } : { at: e.from, muffled: this.muffled(e.from) });
          }
          if (own) this.kick(def.recoil);
          else a.body.fire(1.3);
          break;
        }
        case 'dry':
          if (e.player === me.id) sound.dry();
          break;
        case 'reload': {
          const p = this.match.player(e.player);
          if (p) sound.reload(e.time, p === me ? undefined : p);
          break;
        }
        case 'swap':
          if (e.player === me.id) sound.swap();
          break;
        case 'stab':
          if (e.player === me.id) {
            this.hands.stab();
            sound.stab();
          } else {
            const a = this.actor(e.player);
            a?.body.stab();
            if (a && a === this.eyes) this.hands.stab();
            if (a) sound.stab(a.p);
          }
          break;
        case 'block':
          if (e.attacker === me.id) {
            sound.block();
            hud.blocks++;
          }
          break;
        case 'bounce':
          sound.bounce(e.at);
          break;
        case 'hit':
          this.onHit(e);
          break;
        case 'kill':
          this.onKill(e);
          break;
        case 'explosion': {
          if (e.weapon === 'feather') {
            effects.splat(e.at, 0.3, '#8f6aa8');
            break;
          }
          if (e.weapon === 'spit' || e.weapon === 'flask') {
            effects.splat(e.at, e.weapon === 'spit' ? 0.8 : 1.5);
            sound.splat(e.at, this.muffled(e.at));
            break;
          }
          if (e.weapon === 'pianista') this.crazy.crash(e.at);
          else if (e.weapon === 'rock') effects.quake(e.at, 2);
          else if (e.weapon === 'burst') effects.splat(e.at, BURST.radius, '#d76bb0');
          else if (e.weapon === 'confetti') {
            this.crazy.confetti(e.at);
            sound.pop(e.at);
            break;
          } else effects.explosion(e.at, e.radius);
          if (e.weapon === 'gallinero') {
            this.crazy.feathers(e.at);
            sound.cluck(e.at, true);
          } else if (e.weapon === 'discoteca') this.crazy.confetti(e.at, 9);
          else if (e.weapon === 'traca') this.crazy.confetti(e.at, 14);
          else if (e.weapon === 'petardo') this.crazy.confetti(e.at, 4);
          if (e.weapon === 'pianista') sound.piano(e.at, this.muffled(e.at));
          else sound.explosion(e.at, this.muffled(e.at));
          if (e.weapon === 'burst') sound.splat(e.at, false);
          const d = this.camera.position.distanceTo(tmp.set(e.at.x, e.at.y, e.at.z));
          this.shake = Math.min(1, this.shake + Math.max(0, 1 - d / 16) * 0.9);
          if (d < 16) rumble(0.9 * (1 - d / 16), 0.4, 300);
          break;
        }
        case 'flash':
          effects.dazzle(e.at);
          sound.dazzle(e.at, this.muffled(e.at));
          break;
        case 'lift':
          sound.lift(e.at, e.arrives);
          break;
        case 'stick':
          sound.stick(e.at);
          break;
        case 'zap':
          effects.sparks(e.from, 3);
          effects.tracer(tmp.set(e.from.x, e.from.y, e.from.z), e.to);
          if (e.gun) sound.shot('smg', { at: e.from, gain: 0.45, muffled: this.muffled(e.from) });
          else sound.zap(e.from);
          break;
        case 'arc':
          this.crazy.bolt(e.from, e.to);
          sound.crazy('arc', { at: e.from, gain: 0.5, muffled: this.muffled(e.from) });
          break;
        case 'freeze':
          this.crazy.freeze(e.at);
          sound.freeze(e.at);
          break;
        case 'crash':
          effects.quake({ ...e.at, y: e.at.y - 0.8 }, 0.8);
          sound.land(e.at);
          break;
        case 'squash':
          effects.splat(e.at, 0.7, '#8f2f2a');
          sound.splat(e.at, false);
          break;
        case 'slots': {
          const own = e.player === me.id;
          sound.prize(e.roll, own ? undefined : e.at);
          if (e.roll === 3) {
            const by = this.actor(e.player);
            if (by) this.crazy.confetti(chestAt(by.p), 26);
          }
          if (own && e.roll) this.notice(['', '¡Doble!', '¡Triple, y a bailar!', '¡PREMIO GORDO!'][e.roll]!, e.roll === 3 ? (this.match.horde ? '+300 puntos, y no queda nadie en pie' : 'No queda nadie en pie') : '', e.roll === 3 ? 2600 : 900);
          break;
        }
        case 'stomp':
          effects.quake(e.at, 2.2);
          sound.explosion(e.at, true);
          break;
        case 'pop':
          effects.sparks(e.at, 10);
          sound.shot('launcher', { at: e.at, gain: 0.6, muffled: this.muffled(e.at) });
          break;
        case 'crate':
          effects.poof(e.at);
          sound.chime();
          this.notice('Ha aparecido un baúl', 'Un arma loca por 1500, hasta la próxima ronda', 5200);
          break;
        case 'aid':
          effects.poof(e.at);
          sound.chime();
          {
            const gift = giftById(this.match.horde?.aid?.gift ?? '');
            this.notice('Ha llegado una caja de refuerzos', gift ? `${gift.name} por ${gift.price}, hasta que acabe la próxima ronda` : 'Está hasta que acabe la próxima ronda', 5200);
          }
          break;
        case 'gate': {
          for (const s of this.match.gates?.shutters ?? []) if (s.gate === e.gate) sound.shutter({ x: s.box.cx, y: s.box.y0 + 1.2, z: s.box.cz });
          const { depot, gates } = this.match;
          const here = !!depot && !!gates!.shutters.find((s) => s.gate === e.gate)?.zones.includes(gates!.zoneAt(depot));
          this.notice(`Puerta abierta: ${e.name}`, here ? `Dentro hay refuerzos: elige uno desde ${leastGift(this.match.locked)} puntos, una vez por ronda` : e.player === me.id ? '' : `La paga ${this.match.player(e.player)?.name ?? 'el equipo'}`, here ? 5200 : 2800);
          break;
        }
        case 'ride':
          effects.poof(e.at);
          sound.power(e.on);
          if (e.player !== me.id) break;
          if (e.on) {
            this.boom = 0;
            this.closeShop();
            this.notice(giftById(e.kind)!.name, e.kind === 'drone' ? 'Sube con saltar, baja con agacharte. Tu cuerpo te espera en la caja' : 'Cañón y ametralladora: cambia de arma como siempre. Tu cuerpo te espera en la caja', 5200);
          } else this.notice('De vuelta en tu cuerpo', '');
          break;
        case 'drop':
          sound.chime(e.at);
          break;
        case 'boost': {
          const b = boostById(e.kind);
          const by = this.match.player(e.player);
          sound.earned();
          if (e.kind === 'party' && by) this.crazy.confetti(chestAt(by), 20);
          this.notice(b.name, by && by !== me ? `${b.description} Gracias a ${by.name}` : b.description, 3200);
          break;
        }
        case 'sold':
          if (e.player === me.id) sound.pickup();
          break;
        case 'ask': {
          const what = buildById(e.kind).name.toLowerCase();
          const [by, owner] = [this.match.player(e.player), this.match.player(e.owner)];
          if (e.player === me.id) this.notice('Aviso enviado', owner?.bot ? `${owner.name} la quita` : `${owner?.name ?? 'Su dueño'} decide si quita su ${what}`, 2600);
          else if (e.owner === me.id && by) {
            sound.chat();
            this.asked = { at: e.at, name: by.name, until: this.clock + 12 };
            this.notice(`${by.name} pide que quites tu ${what}`, `Solo tú puedes: acércate${hint('use') ? ` y pulsa ${hint('use')}` : ''}`, 5200);
          }
          break;
        }
        case 'gadget':
          effects.sparks(e.at, e.gone ? 40 : 8);
          if (e.gone) sound.explosion(e.at, true);
          else if (e.attacker === me.id) {
            sound.hit(false);
            hud.hits++;
            hud.hitHead = hud.hitKill = false;
          }
          break;
        case 'splash':
          effects.splash(e.at);
          sound.dive(e.at, this.muffled(e.at));
          break;
        case 'stuck':
          if (e.player === me.id) this.notice('Ahora no puedes renacer', { down: 'Espera a que alguien te levante', hurt: `Acaban de herirte: espera ${REBORN.calm} segundos a salvo`, soon: `Solo una vez cada ${REBORN.every} segundos` }[e.why], 3600);
          break;
        case 'poof':
          effects.poof(e.at);
          sound.poof(e.at);
          break;
        case 'earned': {
          const s = streakById(e.streak);
          if (e.player !== me.id || !s) break;
          sound.earned();
          this.notice(s.name, `Recompensa por ${this.match.rewards[STREAK_LEVELS.indexOf(s.level)]} bajas seguidas`, 2600);
          break;
        }
        case 'power':
          this.onPower(e);
          break;
        case 'glass':
          effects.glass(e.id, e.at, e.dir, this.curtains.get(e.id));
          if (this.curtains.has(e.id)) sound.cloth(e.at);
          else sound.glass(e.at);
          break;
        case 'hole':
          cells.push(e.cell);
          this.onHole(e.cell, e.state);
          break;
        case 'piece':
          pieces.push(e.piece);
          break;
        case 'mend':
          sound.hammer(e.player === me.id ? undefined : e.at, e.player !== me.id && this.muffled(e.at), e.done);
          if (e.done) effects.poof(e.at);
          break;
        case 'prop':
          effects.prop(e.id, e.at, e.dir, e.force);
          break;
        case 'step':
          if (this.match.player(e.player)?.form) sound.slide(e.player === me.id ? undefined : e.at, e.loud, e.player !== me.id && this.muffled(e.at));
          else if (this.match.world.depth(e.at) > WADE.from) sound.splash(e.player === me.id ? undefined : e.at, e.player !== me.id && this.muffled(e.at));
          else if (e.player === me.id) sound.step(undefined, e.loud);
          else sound.step(e.at, e.loud, this.muffled(e.at));
          break;
        case 'jump':
          sound.jump(e.player === me.id ? undefined : e.at);
          break;
        case 'land':
          if (e.what) {
            sound.thing(e.what, e.at);
            break;
          }
          if (this.match.player(e.player)?.form) {
            sound.slide(e.player === me.id ? undefined : e.at, true);
            break;
          }
          if (this.match.world.depth(e.at) > WADE.from) {
            effects.splash(e.at, 0.7);
            sound.dive(e.player === me.id ? undefined : e.at, e.player !== me.id && this.muffled(e.at));
          } else sound.land(e.player === me.id ? undefined : e.at);
          if (e.player === me.id) this.hands.land(6);
          break;
        case 'spawn':
          this.onSpawn(e.player);
          break;
        case 'pickup':
          if (e.player === me.id) {
            sound.pickup();
            this.notice(e.kind === 'weapon' ? weaponName(e.weapon!) : { health: 'Botiquín', armor: 'Blindaje', ammo: 'Munición' }[e.kind], e.kind === 'weapon' ? 'Arma recogida' : '');
          }
          break;
        case 'round': {
          const boss = e.boss && foeById(e.boss);
          sound.horn(!!boss);
          // Those who climb only come where there's something to climb.
          const news = e.round === foeById('climber').from && !this.match.prepared.nav.ledges.length ? '' : NEWS[e.round] ?? '';
          this.notice(boss ? boss.name : `Ronda ${e.round}`, boss ? `Ronda ${e.round}: ${BOSS_TIPS[boss.id]}${news ? `. ${news}` : ''}` : news, boss || news ? 5200 : 2200);
          break;
        }
        case 'cleared':
          sound.fanfare(true);
          this.notice('Ronda superada', hint('shop') ? `Tienda: ${hint('shop')}` : 'Gasta tus puntos en la tienda', 4000);
          break;
        case 'down': {
          const p = this.match.player(e.player);
          sound.power(false);
          if (e.player === me.id) this.closeShop();
          else if (p) this.notice(`${p.name} necesita ayuda`, 'Quédate a su lado unos segundos', 3200);
          break;
        }
        case 'up':
          if (e.player === me.id || e.by === me.id) {
            sound.earned();
            this.notice(e.player === me.id ? 'De nuevo en pie' : `Has levantado a ${this.match.player(e.player)?.name ?? ''}`, e.player === me.id && e.by ? `Gracias a ${this.match.player(e.by)?.name ?? ''}` : '');
          }
          break;
        case 'box': {
          const own = e.player === me.id;
          const who = this.match.player(e.player)?.name ?? 'Alguien';
          if (own) sound.pickup();
          this.notice(e.points > 0 ? `${own ? 'Has dejado' : `${who} ha dejado`} puntos en la caja` : `${own ? 'Has sacado' : `${who} ha sacado`} ${-e.points} de la caja`, `En la caja hay ${e.left}`, 2800);
          break;
        }
        case 'bought':
          if (e.player === me.id) sound.pickup();
          break;
        case 'roar': {
          const p = this.match.player(e.player);
          if (p?.foe) sound.groan(e.at, foeById(p.foe.kind).boss ? 1 : 0.3, this.muffled(e.at), true);
          break;
        }
        case 'slam': {
          effects.quake(e.at, e.radius);
          sound.explosion(e.at, e.radius < 2 || this.muffled(e.at));
          const d = this.camera.position.distanceTo(tmp.set(e.at.x, e.at.y, e.at.z));
          this.shake = Math.min(1, this.shake + Math.max(0, 1 - d / 14) * 0.8);
          break;
        }
        case 'wall':
          sound.impact(e.at, false);
          effects.splat(e.at, e.gone ? 1.4 : 0.35, '#8a6a45');
          break;
        case 'say': {
          const by = this.match.player(e.player);
          const how = by && heard(this.match, by, me, e.phrase);
          if (how) this.hear(how === 'named' ? by : how, e.phrase);
          break;
        }
        case 'zone':
          this.notice('Nueva zona', 'Ve hacia la señal');
          break;
        case 'arena':
          sound.horn(false);
          if (e.phase === 'peace') this.notice('¡Al centro!', this.match.arena?.offer ? `Hay un arma para cada uno durante ${ARENA.offer} segundos: ${weaponName(this.match.arena.offer)}` : `Hay un arma para cada uno durante ${ARENA.offer} segundos`, 4200);
          else this.notice('Se acabó la tregua', 'Gana el último en pie', 3200);
          break;
        case 'chase':
          sound.horn(false);
          if (e.what === 'open') this.notice(me.team === 'a' ? '¡A por ellos!' : '¡Ya vienen!', me.team === 'a' ? 'Cada acierto os cura a ti y a tu vehículo' : `Aguanta ${CHASE.time / 60} minutos o derriba a los dos cazadores`, 4200);
          else if (e.what === 'next') this.notice('La zona va a cambiar', me.team === 'a' ? `En ${CHASE.zone.warn} segundos tendrán que moverse` : `Tienes ${CHASE.zone.warn} segundos: ve hacia el círculo amarillo`, 4200);
          else this.notice('Zona nueva', me.team === 'a' ? 'Quien se quede fuera se delata' : 'Fuera de ella te ven y pierdes vida', 3200);
          break;
        case 'wreck': {
          this.hulls!.wreck(e.kind, e.at, e.yaw, e.vx, e.vz);
          effects.explosion({ x: e.at.x, y: e.at.y + 1, z: e.at.z }, 5);
          sound.explosion(e.at, false);
          const good = (me.team === 'a') === (this.match.player(e.player)?.team !== 'a');
          if (e.player !== me.id) this.notice(e.kind === 'heli' ? 'Helicóptero derribado' : 'Todoterreno destruido', good ? '' : 'Sigues tú solo', 3600);
          break;
        }
        case 'smoke':
          sound.poof(e.at);
          break;
        case 'ring':
          if (e.closing) sound.horn(false);
          this.notice(e.closing ? 'La zona se cierra' : 'La zona se ha parado', e.closing ? 'Fuera del círculo pierdes vida' : 'Ya se sabe dónde será la próxima', 3200);
          break;
        case 'supply':
          sound.chime();
          this.notice('Cae una entrega', 'Lleva lo mejor que hay. Sigue la columna de luz', 4200);
          break;
        case 'open':
          effects.poof(e.at);
          sound.poof(e.at);
          break;
        case 'hunt':
          sound.horn(false);
          this.notice(isHunter(me) ? '¡A buscar!' : '¡Que no te encuentren!', isHunter(me) ? 'Cada disparo que no da a nadie quita vida' : `Aguanta ${HUNT.hunt / 60} minutos. Harás ruido cada ${HUNT.whistle.every} segundos`, 4200);
          break;
        case 'found':
          sound.fanfare(e.won === (isHunter(me) ? 'hunters' : 'props'));
          this.notice(e.won === 'props' ? 'Ganan los objetos' : 'No queda ninguno', e.won === 'props' ? 'Estos eran sus escondites' : 'Ganan los cazadores', 6000);
          break;
        case 'morph':
          effects.poof(e.at);
          sound.poof(e.at);
          break;
        case 'warp':
          sound.warp(e.player === me.id ? undefined : e.at);
          this.crazy.warp(e.at);
          break;
        case 'trade': {
          const own = e.player === me.id || e.victim === me.id;
          sound.warp(own ? undefined : e.to);
          this.crazy.trade(e.from, e.to);
          if (e.victim === me.id) this.notice('¡Cambiazo!', `Te lo ha hecho ${this.match.player(e.player)?.name ?? 'alguien'}`);
          break;
        }
        case 'fizzle':
          if (e.player !== me.id) break;
          sound.dry();
          this.notice('Ahí no hay salida', 'Dispara a una pared con sitio al otro lado. No has gastado el tiro', 2400);
          break;
        case 'cramped':
          if (e.player !== me.id) break;
          sound.dry();
          this.notice('Aquí no cabe', 'Copia ese objeto desde un sitio con más espacio');
          break;
        case 'whistle': {
          const own = e.player === me.id;
          const voice = [...e.player].reduce((n, c) => n + c.charCodeAt(0), 0);
          sound.whistle(own ? undefined : e.at, voice, !own && this.muffled(e.at));
          break;
        }
        case 'dare':
          if (e.player !== me.id) break;
          sound.earned();
          this.notice(`+${HUNT_POINTS.dare} puntos`, 'Por silbar con un cazador cerca');
          break;
        case 'blow':
          this.disguises?.knock(e.player);
          sound.knock(e.player === me.id ? undefined : e.at);
          break;
        case 'toll': {
          if (e.player !== me.id) break;
          sound.toll();
          const id = this.nextId++;
          hud.tolls = [...hud.tolls.slice(-3), { id, n: e.cost }];
          setTimeout(() => (hud.tolls = hud.tolls.filter((t) => t.id !== id)), 900);
          break;
        }
        case 'end': {
          const w = this.match.winners();
          hud.won = w.length ? w.includes(me.id) : null;
          hud.over = true;
          this.report(false);
          this.opts.onEnd?.();
          hud.shop = hud.talk = false;
          sound.fanfare(hud.won !== false && !hud.horde);
          this.controls.release();
          this.input?.unlock();
          break;
        }
      }
    }
    if (cells.length || pieces.length) this.view.showBreaks(cells, pieces);
    // After the shot that opened it has left its own mark.
    for (const c of cells) {
      const { breaks } = this.match.world;
      const { at, n } = breaks!.place(c);
      if (breaks!.state[c] === 2) effects.unmark(at, HOLE.most + 0.02, n);
    }
    // Only now is it known what colour they are.
    for (const id of new Set(pieces)) this.onPiece(id);
  }

  /** Somebody uses a reward. Everybody hears about those that change the match. */
  private onPower(e: { player: string; streak: string }) {
    const s = streakById(e.streak);
    const by = this.match.player(e.player);
    if (!s || !by) return;
    const own = by === this.me;
    if (!own && !['storm', 'chaos', 'moon', 'drone', 'quake', 'tornado', 'mines', 'owl'].includes(s.id)) return;
    const friend = own || !!this.match.mode.coop || (!!by.team && by.team === this.me.team);
    this.sound.power(friend);
    this.notice(s.name, own ? s.description : friend ? `De ${by.name}` : s.id === 'storm' ? `De ${by.name}: ¡ponte a cubierto!` : s.id === 'quake' ? `De ${by.name}: ¡salta!` : s.id === 'mines' ? `De ${by.name}: mira dónde pisas` : s.id === 'owl' ? `De ${by.name}: te ven a través de las paredes` : `De ${by.name}`, 2600);
  }

  private kick([up, side]: [number, number]) {
    const { me } = this;
    const k = (1 - me.ads * 0.2) * (1 - me.crouch * 0.18);
    const dp = up * k * (0.85 + Math.random() * 0.3);
    const dy = (Math.random() - 0.5) * 2 * side * k;
    this.look.pitch = clamp(this.look.pitch + dp, -1.5, 1.5);
    this.look.yaw += dy;
    this.recoil.pitch += dp * 0.75;
    this.recoil.yaw += dy * 0.5;
    this.hands.fire(clamp(up / 0.018, 0.45, 1.5));
    const force = clamp(up / 0.05, 0.15, 1);
    rumble(force * 0.35, force * 0.7, 60 + force * 80);
  }

  private onHit(e: Extract<GameEvent, { type: 'hit' }>) {
    const { hud, me } = this;
    if (e.attacker === me.id && e.victim !== me.id) {
      hud.hits++;
      hud.hitHead = e.head;
      hud.hitKill = e.killed;
      if (!e.killed) this.sound.hit(e.head);
    }
    // (What a miss costs has its own sign.)
    if (this.match.hunt && e.victim === me.id && !e.attacker) return;
    if (e.victim === me.id) {
      this.sound.hurt();
      this.shake = Math.min(1, this.shake + e.damage / 160);
      rumble(0.4 + e.damage / 100, 0.5, 180);
      const from = e.attacker && e.attacker !== me.id ? this.match.player(e.attacker) : null;
      const at = from ?? e.at;
      const angle = wrap(Math.atan2(-(at.x - me.x), -(at.z - me.z)) - this.look.yaw);
      const id = this.nextId++;
      hud.hurts.push({ id, angle: (-angle * 180) / Math.PI });
      setTimeout(() => (hud.hurts = hud.hurts.filter((h) => h.id !== id)), 1100);
    } else this.actor(e.victim)?.body.hurt();
  }

  private color(p: Player) {
    if (this.match.hunt) return isHunter(p) ? '#ff9a5c' : '#9fe0b4';
    return p.team ? TEAM_COLORS[p.team] : p === this.me ? '#ffc247' : '#ffffff';
  }

  private onKill(e: Extract<GameEvent, { type: 'kill' }>) {
    const { hud, me, match } = this;
    const victim = match.player(e.victim);
    const a = this.actor(e.victim);
    if (!victim || !a) return;
    const helpers = e.assists.map((x) => match.player(x)).filter((x) => !!x);
    const killer = match.player(e.killer) ?? null;
    const id = this.nextId++;
    const own = !killer || killer === victim;
    // One line for each of the undead would be too many.
    if (!victim.foe || foeById(victim.foe.kind).boss) hud.feed.push({ id, killer: own ? '' : killer.name, assists: helpers.map((x) => x.name).join(' + '), victim: victim.name, weapon: e.weapon, head: e.head, mine: killer === me || victim === me || helpers.includes(me), colors: [killer ? this.color(killer) : '#fff', this.color(victim)] });
    if (hud.feed.length > 5) hud.feed.shift();
    setTimeout(() => (hud.feed = hud.feed.filter((f) => f.id !== id)), 6000);
    if (victim.form) {
      const c = chestAt(victim);
      this.effects.poof(c);
      this.effects.sparks(c, 18);
      this.sound.glass(c);
    } else a.body.object.visible = true;
    const at = { x: victim.x + a.off.x, y: victim.y, z: victim.z + a.off.z };
    a.fell = 0;
    a.drop = e.weapon === 'sea' ? 0 : Math.max(0, at.y - match.world.groundHeight(at.x, at.z, at.y + 0.3));
    // (The sea takes them: there's only the splash.)
    if (e.weapon === 'sea') a.body.object.visible = false;
    else if (!victim.form) a.body.die(e.dir, victim.yaw, (dx, dz) => fallRoom(match.world, at, dx, dz));
    if (killer === me && victim.foe) this.sound.kill();
    else if (killer === me && !own) {
      this.sound.kill();
      const streak = ({ 3: 'Triple', 5: 'Imparable', 8: 'Leyenda' } as Record<number, string>)[me.streak];
      // With a reward, its own notice comes right after.
      if (match.hunt) this.notice(`Has encontrado a ${victim.name}`, `+${HUNT.heal} de vida y ${HUNT_POINTS.find} puntos`);
      else this.notice(streak ?? `Has eliminado a ${victim.name}`, streak ? `${me.streak} bajas seguidas` : e.head ? 'Tiro a la cabeza' : '');
    }
    if (helpers.includes(me) && !victim.foe) this.notice('Asistencia', `En la baja de ${victim.name}`);
    if (victim === me) {
      this.death = { at: new Vector3(me.x, Math.max(me.y, e.weapon === 'sea' ? match.world.sea! + 0.2 : -Infinity), me.z), yaw: this.look.yaw, pitch: this.look.pitch, eye: eyeOf(me), t: 0, killer: own ? null : killer };
      this.watch = { id: '', held: { fire: true, side: Math.sign(this.controls.right) } };
      hud.how = e.weapon;
      hud.killedBy = own ? '' : `${killer.name} · ${weaponName(e.weapon)}`;
      this.recoil = { pitch: 0, yaw: 0 };
      hud.shop = false;
      // Against the undead there's nothing to choose while waiting.
      if (match.mode.coop || match.hunt || match.arena || match.chase) this.capture();
      else this.input?.free();
    }
  }

  private onSpawn(id: string) {
    const a = this.actor(id);
    if (!a) return;
    a.body.revive();
    Object.assign(a.prev, { x: a.p.x, y: a.p.y, z: a.p.z, crouch: 0, turn: 0 });
    if (a !== this.mine) return;
    a.body.object.visible = false;
    this.look = { yaw: a.p.yaw, pitch: a.p.ride ? a.p.pitch : 0 };
    Object.assign(this.slip, { x: 0, y: 0, z: 0 });
    this.step.y = a.p.y;
    this.controls.release();
    if (!this.hud.paused && !this.hud.over) this.capture();
    this.holdNow();
    if (this.match.chase && !this.match.calm) {
      const [title, sub] = { heli: ['Pilotas el helicóptero', 'Te mueves hacia donde miras; saltar sube y agacharse baja. Al apuntar frena hasta quedarse quieto'], jeep: ['Conduces el todoterreno', 'Va hacia donde mires y disparas desde atrás. Puedes atropellar'], ground: ['Vas a pie', 'Antiaéreo para el helicóptero, antivehículos para el todoterreno y una granada de humo. Escóndete dentro del círculo'] }[this.part];
      this.notice(title!, sub!, 7000);
    }
    if (this.match.hunt?.phase === 'hunt') this.notice('Ahora buscas tú', 'Encuentra a los que quedan', 3200);
  }

  private notice(text: string, sub: string, time = 1900) {
    const id = this.nextId++;
    this.hud.notice = { id, text, sub };
    setTimeout(() => this.hud.notice?.id === id && (this.hud.notice = null), time);
  }

  // ---------- drawing ----------
  private zoomed(p = this.me) {
    const base = verticalFov(settings.fov);
    const { def } = this.match.weapon(p);
    return (Math.atan(Math.tan((base * Math.PI) / 360) / def.zoom) * 360) / Math.PI;
  }

  /** Real speed: against a wall one may want to run and not move. */
  private speedOf({ p, prev }: Actor) {
    // (Standing on what it drives.)
    if (p.ride) return { vx: 0, vz: 0 };
    if (this.online && p !== this.me) return { vx: p.vx, vz: p.vz };
    const [vx, vz] = [(p.x - prev.x) / TICK, (p.z - prev.z) / TICK];
    return Math.hypot(vx, vz) > 15 ? { vx: 0, vz: 0 } : { vx, vz };
  }

  private pose(a: Actor): Pose {
    const { p } = a;
    const { def } = this.match.weapon(p);
    const { vx, vz } = this.speedOf(a);
    return {
      x: p.x, y: p.y, z: p.z, yaw: p.yaw, pitch: p.pitch, vx, vz, crouch: p.crouch, grounded: p.grounded, sprinting: p.sprinting && Math.hypot(vx, vz) > 2.5, room: a.room, ads: Math.max(p.ads, p.cooldown > 0 ? 0.6 : 0),
      reload: p.reloading > 0 ? 1 - p.reloading / def.reload : null, throwing: p.throwing > 0 ? 1 - p.throwing / 0.6 : null,
    };
  }

  draw(dt: number) {
    const { me, hud, camera, match } = this;
    const frozen = !this.online && (hud.paused || hud.over);
    this.frameNo++;
    const step = frozen ? 0 : dt;
    const k = frozen ? 1 : this.acc / TICK;
    this.clock += step;
    this.syncDecoys();
    const { chaos } = match.weather;
    // In the chaos, those who suffer it can't tell friends from enemies.
    const confused = !!chaos && !!me.team && chaos.team === me.team;
    this.puffs += step;
    const puff = this.puffs > 0.07;
    if (puff) this.puffs = 0;

    this.walls.update(match.walls);
    this.gates?.update(step);
    this.crazy.update(step, match.horde, match.walls, match.gadgets, this.riders(k), match.depot && { ...match.depot, on: !match.horde?.sold && !match.shut(match.depot) });
    this.moans(step);
    for (const [i, a] of this.actors.entries()) {
      const { p, prev, body } = a;
      const foe = p.foe && body instanceof Undead ? body : null;
      a.gone = p.alive ? 0 : a.gone + step;
      if (this.online && a !== this.mine) this.checkBody(a, step);
      if (foe) {
        const f = p.foe!;
        foe.doing(f.act, f.t);
        foe.mad({ frozen: p.alive && f.frozen > 0, cold: p.alive && (f.cold > 0 || f.chill > 0.25), dance: f.dance > 0, float: f.float > 0, veiled: p.alive && f.veiled > 0 });
        foe.tall(p.size / foeById(f.kind).size, dt);
      }
      else if (p.alive) this.arm(a);
      if (this.disguises) {
        body.setFaint(!!match.hunt && isProp(p) && !p.form);
        if (this.disguise(a, k, step)) continue;
      } else if (a !== this.mine && !foe) {
        body.setDaze({ frozen: p.alive && p.frozen > 0, cold: p.alive && p.chill > 0.25, dance: p.alive && p.dance > 0, float: p.alive && p.float > 0 }, boxed(p) ? 1 : p.size, step);
        body.setCloak(p.alive && unseen(p) ? (match.enemies(me, p) ? 'foe' : 'mate') : null, confused);
      }
      if (a !== this.mine) {
        body.setGhost(p.alive && me.alive && (me.pulse > 0 || (match.horde?.boosts.sight ?? 0) > 0) && match.enemies(me, p));
        if (puff && p.alive) for (const k of ['burn', 'poison', 'slow'] as const) if (p[k] > 0) this.effects.ailing(chestAt(p), k);
      }
      // It's inside of what it's driving.
      if (boxed(p)) {
        body.object.visible = false;
        continue;
      }
      if (!body.object.visible && a !== this.mine && (p.alive || body.dead)) body.object.visible = true;
      body.setShield(p.alive && p.protectedFor > 0);
      if (a === this.mine && p.alive) continue;
      const s = this.pose(a);
      // Between the last two steps of the simulation, for a smooth picture at any frame rate.
      if ((!this.online || a === this.mine) && Math.hypot(p.x - prev.x, p.z - prev.z) < 1) {
        s.x = prev.x + (p.x - prev.x) * k;
        s.y = prev.y + (p.y - prev.y) * k;
        s.z = prev.z + (p.z - prev.z) * k;
      }
      if (foe && a.gone > 1.8) s.y -= (a.gone - 1.8) * 0.7;
      // Whoever dies in the air ends on the ground.
      if (!p.alive && !foe && a.drop > 0) {
        a.fell = Math.min(a.drop, a.fell + (4 + a.fell * 1.6) * step);
        s.y -= a.fell;
      }
      if (p.alive && !(foe && a.far)) {
        // Elbows, backpacks and weapons need more room than the simulation knows about.
        const d = drawnAt(match.world, s);
        const e = 1 - Math.exp(-step * 18);
        a.off.x += (d.x - s.x - a.off.x) * e;
        a.off.z += (d.z - s.z - a.off.z) * e;
        if ((this.frameNo + i) % 3 === 0) a.room = roomFor(match.world, { ...s, x: s.x + a.off.x, z: s.z + a.off.z });
      }
      s.x += a.off.x;
      s.z += a.off.z;
      body.update(step, s);
      // The simple version from some distance on; a sight brings it closer.
      const away = Math.hypot(s.x - camera.position.x, s.y - camera.position.y, s.z - camera.position.z) * Math.tan((camera.fov * Math.PI) / 360);
      a.far = away > (this.quality.id === 'high' ? 14 : this.quality.id === 'medium' ? 8 : 5) * (foe ? 0.5 : 1) * (a.far ? 0.92 : 1);
      body.setFar(a.far);
      foe?.showEyes(away < 22);
      body.setHidden(away > 8 && a.sight.look(match.world, camera.position, s, 1.8 * (foe ? foeById(p.foe!.kind).size : 1), p.alive));
    }

    this.placeCamera(step, k);
    this.hulls?.update(step, this.riding(k), match.gadgets, this.eyes?.p.id ?? '');
    this.watchHunt(step);
    this.effects.setScale(this.canvas.height, camera.fov);
    flowWater(step);
    this.view.roll(step, (at, fast) => this.sound.trundle(at, fast));
    this.effects.update(step, match.projectiles);
    this.effects.gadgets(match.gadgets, step, (id) => {
      const o = match.player(id);
      return !o || match.enemies(me, o) ? '#ff4a3a' : '#4ade80';
    });
    this.hums += step;
    if (this.hums > 0.28) {
      this.hums = 0;
      for (const g of match.gadgets) {
        if (g.kind === 'drone') this.sound.hum(g);
        else this.sound.thing(g.kind, g, true);
      }
      for (const p of match.players) if (p.ride) this.sound.hum(p, p.ride.kind === 'heli' ? 'rotor' : p.ride.kind === 'tank' || p.ride.kind === 'jeep');
    }
    match.world.lifts.forEach((l, i) => this.view.lifts[i]?.update(l, k));
    this.lasers();
    this.pickups.update(step);
    this.loot?.update(step, match.loot, match.lootAt, match.time, camera.position);
    const { chase } = match;
    this.ring?.update(step, match.arena ?? (chase && { ring: chase.zone, next: chase.next, closing: !!chase.next, timer: chase.timer }));
    const near = match.hunt?.zone;
    this.zone.update(step, near ? { ...near, index: 0, owner: null, contested: true, acc: 0 } : match.zone);
    const to = this.course?.at;
    this.spot?.update(step, to ? { x: to.x, y: to.y, z: to.z, r: 0.7, index: 0, left: 1, owner: null, contested: true, acc: 0 } : null);
    this.light.update(dt, camera.position);
    this.sound.listen(camera.position, me.alive ? this.look.yaw : camera.rotation.y);

    const r = this.renderer;
    r.clear();
    r.render(this.scene, camera);
    const seer = this.eyes;
    if (seer && !boxed(seer.p) && !(match.hunt && isProp(seer.p))) {
      const { p } = seer;
      const own = seer === this.mine;
      const { def } = match.weapon(p);
      if (Math.floor(this.clock * 8) !== Math.floor((this.clock - step) * 8)) {
        const o = camera.position;
        const s = this.light.sunDir;
        this.sunlit = +!match.world.raycast(o, { x: s.x, y: s.y, z: s.z }, 60, 'see');
      }
      const { id, mods } = match.weapon(p).state;
      const other = this.sleeves !== p.id;
      if (other) {
        if (this.sleeves || !own) this.hands.setSkin(seer.body.skin);
        this.sleeves = p.id;
      }
      this.hands.setExposure(this.sunlit, step);
      this.hands.setWeapon(id, other, mods);
      const { vx, vz } = this.speedOf(seer);
      const speed = Math.hypot(vx, vz);
      const [yaw, pitch] = own ? [this.look.yaw, this.look.pitch] : [camera.rotation.y, camera.rotation.x];
      this.hands.update(step, {
        yaw, pitch, speed, grounded: p.grounded, sprinting: p.sprinting && speed > 2.5, ads: p.ads, scoped: !!def.scope && p.ads > 0.92,
        room: match.world.raycast(camera.position, forwardOf(yaw, pitch), 2, 'shot', (b) => !!b.loose)?.t ?? 2,
        reload: p.reloading > 0 ? 1 - p.reloading / def.reload : null, throwing: p.throwing > 0 ? 1 - p.throwing / 0.6 : null,
      });
      this.hands.render(r, camera);
    }
    this.refreshHud();
  }

  /** What the player does in the hunt of the humans. */
  private get part(): ChaseRole {
    const { ride } = this.me;
    return ride && isHull(ride.kind) ? ride.kind : this.me.team === 'a' ? (this.wasRiding ?? 'heli') : 'ground';
  }
  private wasRiding: HullKind | null = null;
  /** Those in the helicopter and the 4x4, where they're drawn. */
  private riding(k: number) {
    return this.actors.filter((a) => a.p.alive && isHull(a.p.ride?.kind)).map((a) => {
      const { p, prev } = a;
      const own = a === this.mine;
      const smooth = (!this.online || own) && Math.hypot(p.x - prev.x, p.z - prev.z) < 1;
      const at = (q: 'x' | 'y' | 'z') => (smooth ? prev[q] + (p[q] - prev[q]) * k : p[q]) + (own ? this.slip[q] : 0);
      return { p, at: { x: at('x'), y: at('y'), z: at('z'), yaw: smooth ? prev.turn + wrap(p.ride!.yaw - prev.turn) * k : p.ride!.yaw } };
    });
  }

  /** What people are driving, between the last two steps. */
  private riders(k: number): Rider[] {
    const list: Rider[] = [];
    for (const a of this.actors) {
      const { p, prev } = a;
      if (!p.ride || !p.alive || isHull(p.ride.kind)) continue;
      const own = a === this.mine;
      const smooth = (!this.online || own) && Math.hypot(p.x - prev.x, p.z - prev.z) < 1;
      const at = (q: 'x' | 'y' | 'z') => (smooth ? prev[q] + (p[q] - prev[q]) * k : p[q]) + (own ? this.slip[q] : 0);
      list.push({ id: p.id, kind: p.ride.kind as Rider['kind'], x: at('x'), y: at('y'), z: at('z'), yaw: own ? this.look.yaw : p.yaw, pitch: own ? this.look.pitch : p.pitch, vx: p.vx, vz: p.vz, hidden: own ? this.boom < 0.7 : p === this.watched });
    }
    return list;
  }
  /** Behind what one drives, right in the line of its shots. */
  private chase(dt: number, k: number) {
    const { me, match, camera, look } = this;
    const at = this.riders(k).find((r) => r.id === me.id) ?? me;
    const drone = me.ride!.kind === 'drone';
    const eye = { x: at.x, y: at.y + eyeOf(me), z: at.z };
    const f = forwardOf(look.yaw, look.pitch);
    const far = (drone ? 2.4 : 3.2) * (1 - 0.45 * me.ads);
    const wall = match.world.raycast(eye, { x: -f.x, y: -f.y, z: -f.z }, far + 0.25, 'shot', (b) => !!b.loose);
    const back = wall ? Math.max(0.05, wall.t - 0.25) : far;
    this.boom = Math.min(back, this.boom + (back - this.boom) * (1 - Math.exp(-dt * 7)) + 0.002);
    // (Not through the floor, when it looks up.)
    camera.position.set(eye.x - f.x * this.boom, Math.max(at.y + 0.12, eye.y - f.y * this.boom), eye.z - f.z * this.boom);
    const [sh, n] = [this.shake * this.shake * 0.05, this.clock * 37];
    camera.rotation.set(look.pitch + Math.sin(n) * sh, look.yaw + Math.sin(n * 1.3 + 1) * sh, 0, 'YXZ');
    this.step.y = me.y;
  }

  /** Every so often one of those around makes itself heard. */
  private moans(dt: number) {
    if (!this.match.horde || (this.nextMoan -= dt) > 0) return;
    const near = this.actors.filter((a) => a.p.foe && a.p.alive && a.p.foe.kind !== 'egg' && this.camera.position.distanceTo(tmp.set(a.p.x, a.p.y + 1.5, a.p.z)) < 22);
    const a = near[Math.floor(Math.random() * near.length)];
    this.nextMoan = a ? 0.35 + Math.random() * 1.6 / Math.sqrt(near.length) : 0.5;
    if (a) this.sound.groan({ x: a.p.x, y: a.p.y + 1.5, z: a.p.z }, foeById(a.p.foe!.kind).boss ? 1 : a.p.foe!.kind === 'runner' ? 0 : 0.35 + Math.random() * 0.3, this.muffled(a.p));
  }
  private nextMoan = 1;

  /** The beams of the weapons that have one: from its lens to the first thing they meet. */
  private lasers() {
    const { match, effects, me } = this;
    for (const a of this.actors) {
      const { p } = a;
      if (!p.alive || (match.hunt && isProp(p)) || p.reloading > 0 || p.swapping > 0 || p.sprinting || !match.weapon(p).def.laser) continue;
      const own = a === this.eyes;
      if (own && this.hud.scoped) continue;
      const from = (own ? this.hands.muzzle(this.camera, tmp2, true) : a.body.muzzle(tmp2, true)).clone();
      const o = own ? this.camera.position : tmp.set(p.x, p.y + eyeOf(p), p.z);
      const d = p === me ? forwardOf(this.look.yaw, this.look.pitch) : forwardOf(p.yaw, p.pitch);
      let t = match.world.raycast(o, d, 60, 'shot')?.t ?? 60;
      for (const q of match.players) if (q !== p && q.alive) t = Math.min(t, rayBody(o, d, q, t)?.t ?? t);
      // Up close and against a wall it would come out through the other side.
      if (t < 0.7 || (p !== me && from.distanceTo(this.camera.position) > 70)) continue;
      effects.laser(from, { x: o.x + d.x * t, y: o.y + d.y * t, z: o.z + d.z * t });
    }
    effects.endLasers();
  }

  /** After joining late, or a while in the background, a body may have missed its death or its return. */
  private checkBody(a: Actor, dt: number) {
    const { p, body } = a;
    a.odd = p.alive === body.dead ? a.odd + dt : 0;
    if (a.odd < 0.6) return;
    if (p.alive) body.revive();
    else body.object.visible = false;
  }

  // ---------- hide and seek ----------
  /** The object the player could turn into right now. */
  private aimed: ReturnType<typeof aimedThing> = null;
  private boom = 0;
  private beat = 0;
  /** Draws whoever has the shape of something. False: it's a person. */
  private disguise(a: Actor, k: number, dt: number): boolean {
    const { p, prev } = a;
    const { hunt } = this.match;
    const on = p.alive && p.form;
    if (!on) {
      this.disguises!.remove(p.id);
      // Found: there's no body left behind.
      if (p.alive || !isProp(p)) return false;
      a.body.object.visible = false;
      return true;
    }
    a.body.object.visible = false;
    const own = a === this.mine;
    const smooth = (!this.online || own) && Math.hypot(p.x - prev.x, p.z - prev.z) < 1;
    const at = smooth ? { x: prev.x + (p.x - prev.x) * k, y: prev.y + (p.y - prev.y) * k, z: prev.z + (p.z - prev.z) * k, yaw: prev.turn + wrap(p.form!.yaw - prev.turn) * k } : { x: p.x, y: p.y, z: p.z, yaw: p.form!.yaw };
    if (own) for (const q of ['x', 'y', 'z'] as const) at[q] += this.slip[q];
    this.disguises!.place(p.id, p.form!, at, dt, { hidden: own && this.boom < 0.45, shown: hunt?.phase === 'reveal' && !own });
    return true;
  }
  /** The camera behind the object: it comes closer at once when there's a wall, and goes back little by little. */
  private trail(dt: number, k: number) {
    const { me, match, camera, look, slip } = this;
    const { prev } = this.mine;
    const jump = Math.hypot(me.x - prev.x, me.z - prev.z) > 1;
    const at = (q: 'x' | 'y' | 'z') => slip[q] + (jump ? me[q] : prev[q] + (me[q] - prev[q]) * k);
    const y = at('y');
    const d = y - this.step.y;
    this.step.y = !me.grounded || Math.abs(d) > 0.6 ? y : this.step.y + d * (1 - Math.exp(-dt * 18));
    const { eye, back } = viewOf(match, Object.assign(Object.create(me) as Player, { x: at('x'), y: this.step.y, z: at('z'), yaw: look.yaw, pitch: look.pitch }));
    this.boom = Math.min(back, this.boom + (back - this.boom) * (1 - Math.exp(-dt * 7)) + 0.002);
    const f = forwardOf(look.yaw, look.pitch);
    const near = back - this.boom;
    camera.position.set(eye.x + f.x * near, eye.y + f.y * near, eye.z + f.z * near);
    const [sh, n] = [this.shake * this.shake * 0.05, this.clock * 37];
    camera.rotation.set(look.pitch + Math.sin(n) * sh, look.yaw + Math.sin(n * 1.3 + 1) * sh, 0, 'YXZ');
  }
  private watchHunt(dt: number) {
    const { match, me, disguises } = this;
    const h = match.hunt;
    if (!h || !disguises) return;
    disguises.keep(new Set(match.players.map((p) => p.id)));
    if (this.frameNo % 3 === 0) this.aimed = this.playing ? aimedThing(match, me) : null;
    // Copying during the hunt is only worth pointing out when it's within reach, and that it already is.
    disguises.aim(this.aimed, this.clock);
    if (h.phase !== 'hunt' || h.hidden !== 1 || h.total < 2 || this.hud.over) return;
    this.beat -= dt;
    if (this.beat > 0) return;
    const fast = h.left < HUNT.whistle.end;
    this.beat = fast ? 0.75 : 1.15;
    this.sound.heart(fast);
  }

  /** How much closer to the ground the eyes are after falling. */
  private low = 0;
  /** How tall it feels, and how much it sways. */
  private tiny = 1;
  private sway = 0;
  private placeCamera(dt: number, k: number) {
    const { me, camera, match } = this;
    const { film } = this.opts;
    if (film) {
      const v = film.view(dt);
      if (!v) return;
      camera.position.set(v.at.x, v.at.y, v.at.z);
      camera.up.set(0, 1, 0);
      camera.lookAt(v.look.x, v.look.y, v.look.z);
      camera.fov = v.fov;
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      return;
    }
    const { prev } = this.mine;
    this.shake *= Math.exp(-dt * 5);
    let fov = verticalFov(settings.fov);
    if (me.alive && me.form) {
      this.trail(dt, k);
    } else if (me.alive && boxed(me)) {
      this.chase(dt, k);
      fov += (this.zoomed() - fov) * me.ads;
    } else if (me.alive) {
      const jump = Math.hypot(me.x - prev.x, me.z - prev.z) > 1;
      const x = this.slip.x + (jump ? me.x : prev.x + (me.x - prev.x) * k);
      const z = this.slip.z + (jump ? me.z : prev.z + (me.z - prev.z) * k);
      const y = this.slip.y + (jump ? me.y : prev.y + (me.y - prev.y) * k);
      // Steps and kerbs are smoothed; falls aren't.
      const d = y - this.step.y;
      this.step.y = !me.grounded || me.ride || Math.abs(d) > 0.6 ? y : this.step.y + d * (1 - Math.exp(-dt * 18));
      const real = this.speedOf(this.mine);
      const speed = me.grounded ? Math.hypot(real.vx, real.vz) : 0;
      this.bob += dt * (3.2 + speed * 1.35) * Math.min(1, speed);
      const b = settings.headBob * Math.min(1, speed / 5) * (1 - me.ads * 0.8);
      this.low += ((me.down > 0 ? 0.5 : 0) - this.low) * (1 - Math.exp(-dt * 6));
      this.tiny += (me.size - this.tiny) * (1 - Math.exp(-dt * 9));
      const eye = eyeOf({ crouch: prev.crouch + (me.crouch - prev.crouch) * k, size: this.tiny }) - this.low;
      // On the dance floor, or with no weight, the world sways.
      this.sway += ((me.frozen > 0 ? 0 : me.dance > 0 ? 1 : me.float > 0 ? 0.6 : 0) * settings.headBob - this.sway) * (1 - Math.exp(-dt * 6));
      const roll = Math.sin(this.clock * (me.dance > 0 ? 7.5 : 2)) * 0.09 * this.sway;
      const n = this.clock * 37;
      const sh = this.shake * this.shake * 0.05;
      camera.position.set(x + Math.cos(this.look.yaw) * Math.sin(this.bob) * 0.018 * b, this.step.y + eye - Math.abs(Math.cos(this.bob)) * 0.03 * b, z - Math.sin(this.look.yaw) * Math.sin(this.bob) * 0.018 * b);
      camera.rotation.set(this.look.pitch + Math.sin(n) * sh, this.look.yaw + Math.sin(n * 1.3 + 1) * sh, Math.sin(n * 0.9 + 2) * sh * 0.8 + roll, 'YXZ');
      if (!(match.hunt && isProp(me))) fov += (this.zoomed() - fov) * me.ads;
      this.rush += (+me.sprinting - this.rush) * (1 - Math.exp(-dt * 8));
      fov += this.rush * 4;
    } else {
      const g = this.death;
      g.t += dt;
      // Out until the next round: with whoever is still there.
      const other = this.watched;
      if (other) {
        const s = this.follow(other, dt, k);
        camera.position.set(s.x, s.y, s.z);
        camera.rotation.set(s.pitch, s.yaw, 0, 'YXZ');
        if (this.eyes) fov += (this.zoomed(other) - fov) * other.ads;
        this.zoomTo(fov);
        return;
      }
      // Through one's own eyes: down to the floor, on one side, turning towards whoever did it.
      const t = Math.min(1, g.t / 0.9);
      const e = t * t * (3 - 2 * t);
      if (g.killer?.alive) {
        const want = Math.atan2(-(g.killer.x - g.at.x), -(g.killer.z - g.at.z));
        g.yaw += wrap(want - g.yaw) * (1 - Math.exp(-dt * 2.5));
      }
      this.mine.body.object.visible = false;
      camera.position.set(g.at.x, g.at.y + g.eye + (0.32 - g.eye) * e, g.at.z);
      camera.rotation.set(g.pitch + (0.12 - g.pitch) * e, g.yaw, 0.35 * e, 'YXZ');
    }
    this.zoomTo(fov);
  }
  private zoomTo(fov: number) {
    const { camera } = this;
    if (Math.abs(camera.fov - fov) > 0.01) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    camera.updateMatrixWorld();
  }

  // ---------- HUD ----------
  private refreshHud() {
    const { hud, me, match, camera } = this;
    const { shown } = this;
    const who = shown ?? me;
    const { def, state } = match.weapon(who);
    hud.health = Math.ceil(boxed(who) ? who.ride!.health : who.health);
    hud.armor = who.ride ? 0 : Math.ceil(who.armor);
    hud.alive = me.alive;
    hud.vitals = !!shown;
    if (!match.horde && !match.hunt) hud.full = fullHealth(who);
    this.refreshArena(who);
    this.refreshChase(who);
    hud.calm = match.calm;
    hud.waiting = this.waiting;
    hud.respawnIn = Math.max(0, Math.ceil(me.respawnIn));
    hud.backIn = me.alive ? 0 : match.hunt || match.arena || match.chase ? hud.respawnIn : Math.max(0, Math.ceil(me.respawnIn - (RESPAWN.auto - RESPAWN.least)));
    hud.shielded = me.alive && (me.protectedFor > 0 || (match.arena?.phase === 'peace' && !inCore(match.arena, me))) && !(this.course && (match.hunt || match.arena || match.chase));
    hud.mag = state.mag;
    hud.reserve = match.mode.infiniteAmmo || (match.horde?.boosts.endless ?? 0) > 0 || state.reserve > 5000 ? null : state.reserve;
    hud.weapon = def.id;
    hud.magSize = def.mag;
    hud.grenades = who.grenades;
    hud.throwable = who.throwable;
    this.refreshLift();
    this.refreshUse();
    this.refreshRewards(who);
    this.refreshHorde(who);
    this.refreshHunt(who);
    hud.reloading = who.reloading > 0;
    hud.ads = Math.round(who.ads * 20) / 20;
    const seer = this.eyes?.p;
    hud.scoped = !!seer && !!match.weapon(seer).def.scope && seer.ads > 0.92;
    const other = this.watched;
    const next = other ? { id: other.id, name: other.name, many: this.others.length > 1 } : null;
    if (JSON.stringify(next) !== JSON.stringify(hud.watch)) hud.watch = next;
    if (this.online && next && next.id !== this.askedFor) this.opts.online!.link.send({ t: 'watch', id: (this.askedFor = next.id) });
    hud.lock = !!me.lock;
    hud.board = this.controls.scoreboard;
    hud.aiming = this.controls.ads;
    hud.crouching = this.controls.crouch;
    const key = who.weapons.map((w, i) => `${w?.id}${i === who.current}`).join();
    if (key !== this.weaponsKey) {
      this.weaponsKey = key;
      hud.weapons = who.weapons.map((w, i) => ({ id: w.id, name: weaponById(w.id).name, active: i === who.current }));
      // Nobody knows them by heart: each one says what it does.
      if (this.mad && me.alive && !match.calm && def.id !== this.given) {
        this.given = def.id;
        this.notice(def.name, def.description, 4200);
      }
    }
    const px = this.canvas.clientHeight / 2 / Math.tan((camera.fov * Math.PI) / 360);
    hud.spread = Math.round(Math.max(3, Math.tan(match.spreadOf(who)) * px));
    hud.time = match.timeLimit ? Math.max(0, Math.ceil(match.timeLimit - match.time)) : Math.floor(match.time);
    hud.score = me.score;
    hud.scoreLimit = match.scoreLimit;
    let best = 0;
    for (const p of match.people) if (p !== me) best = Math.max(best, p.score);
    hud.best = best;
    if (me.team && match.mode.teams) {
      const { a, b } = match.teamScore;
      if (!hud.teams || hud.teams.a !== a || hud.teams.b !== b) hud.teams = { a, b, mine: me.team };
    }
    const z = match.zone;
    if (z) {
      const left = Math.ceil(z.left);
      if (!hud.zone || hud.zone.left !== left || hud.zone.owner !== z.owner || hud.zone.contested !== z.contested) hud.zone = { owner: z.owner, contested: z.contested, left };
    }
    // The crosshair doesn't give anybody away in the chaos, nor while blind.
    const { chaos } = match.weather;
    hud.onEnemy = me.alive && !(chaos && chaos.team === me.team) && me.blind <= 0 && this.enemyAhead(px);
    if (hud.over || this.controls.scoreboard || !hud.table.length || Math.floor(this.clock * 2) !== this.tableAt) {
      this.tableAt = Math.floor(this.clock * 2);
      hud.table = match.ranking().map((p) => ({ id: p.id, name: p.name, team: p.team, score: p.score, kills: p.kills, deaths: p.deaths, assists: p.assists, me: p === me, color: this.color(p), alive: p.alive, down: Math.ceil(p.down) }));
    }
    this.mark();
  }
  private weaponsKey = '';
  /** Online: whose details the server has been asked for. */
  private askedFor = '';
  private given = '';
  private bankKey = '';
  private boostKey = '';

  private huntKey = '';
  private refreshHunt(who: Player) {
    const { hud, me, match } = this;
    const h = match.hunt;
    if (!h) return;
    hud.full = maxHealth(who);
    const next: Hud['hunt'] = {
      phase: h.phase, left: Math.ceil(h.left), hidden: h.hidden, total: h.total, hunter: isHunter(me), won: h.won, form: me.form?.thing.name ?? '', fixed: !!me.form?.fixed, copy: this.aimed?.name ?? '', swaps: me.swaps,
      whistle: Math.max(0, Math.ceil(me.whistle)), quiet: me.hush > 0, knock: me.cooldown <= 0,
    };
    const key = JSON.stringify(next);
    if (key === this.huntKey) return;
    const last = h.phase === 'hunt' && h.hidden === 1 && h.total > 1 && hud.hunt?.hidden !== 1;
    this.huntKey = key;
    hud.hunt = next;
    if (last) this.notice(isProp(me) && me.alive ? 'Solo quedas tú' : 'Queda un objeto', `Cada ${HUNT.zone.every} segundos se verá por dónde está`, 4200);
  }

  private arenaKey = '';
  private refreshArena(who: Player) {
    const { hud, me, match } = this;
    const a = match.arena;
    if (!a) return;
    const { whole, ring, next } = a;
    const map = (c: { x: number; z: number }) => [Math.round(50 + ((c.x - whole.x) / whole.r) * 50), Math.round(50 + ((c.z - whole.z) / whole.r) * 50)] as const;
    const circle = (c: typeof ring): [number, number, number] => [...map(c), Math.round((c.r / whole.r) * 500) / 10];
    const to = next ?? ring;
    const state: Hud['arena'] = {
      phase: a.phase, left: Math.max(0, Math.ceil(a.left)), alive: a.alive, total: a.total, closing: a.closing, timer: Math.max(0, Math.ceil(a.timer)), last: !next,
      offer: a.phase === 'peace' && a.offer && me.alive && !me.weapons.some((w) => w?.id === a.offer) ? Math.max(0, Math.ceil(a.left - (ARENA.peace - ARENA.offer))) : 0, core: a.phase === 'peace' && who.alive && inCore(a, who),
      outside: who.alive && Math.hypot(who.x - ring.x, who.z - ring.z) > ring.r,
      far: who.alive ? Math.max(0, Math.round(Math.hypot(who.x - to.x, who.z - to.z) - to.r)) : 0,
      ring: circle(ring), next: next ? circle(next) : null, me: [...map(who), Math.round((-(who === me ? this.look.yaw : who.yaw) * 180) / Math.PI / 5) * 5],
      won: a.won ? (match.player(a.won)?.name ?? '') : '', place: me.alive || !a.out.includes(me.id) ? 0 : a.total - a.out.indexOf(me.id),
    };
    const key = JSON.stringify(state);
    if (key === this.arenaKey) return;
    this.arenaKey = key;
    hud.arena = state;
  }

  private chaseKey = '';
  private refreshChase(who: Player) {
    const { hud, me, match } = this;
    const c = match.chase;
    if (!c) return;
    if (me.ride && isHull(me.ride.kind)) this.wasRiding = me.ride.kind;
    hud.full = who.ride ? CHASE.health : 100;
    const { minX, maxX, minZ, maxZ } = match.world.bounds;
    const wide = Math.max(maxX - minX, maxZ - minZ);
    const map = (q: { x: number; z: number }) => [Math.round(50 + ((q.x - (minX + maxX) / 2) / wide) * 100), Math.round(50 + ((q.z - (minZ + maxZ) / 2) / wide) * 100)] as const;
    const circle = (q: { x: number; z: number; r: number }): [number, number, number] => [...map(q), Math.round((q.r / wide) * 1000) / 10];
    const to = c.next ?? c.zone;
    const out = c.out[who.id] ?? 0;
    const state: Hud['chase'] = {
      phase: c.phase, left: Math.max(0, Math.ceil(c.left)), alive: c.alive, total: c.total, role: this.part, won: c.won,
      hulls: c.hulls.map((h) => ({ ...h, name: match.player(h.id)?.name ?? '' })),
      timer: Math.max(0, Math.ceil(c.timer)), moving: !!c.next, far: who.alive && who.team === 'b' ? Math.max(0, Math.round(Math.hypot(who.x - to.x, who.z - to.z) - to.r)) : 0,
      out: Math.floor(out), seen: out > CHASE.out.seen, hurt: out > CHASE.out.hurt,
      homing: Math.round(Math.min(1, me.homing / CHASE.missile.lock) * 20) / 20, warned: me.alive ? (c.warned[me.id] ?? 0) : 0,
      zone: circle(c.zone), next: c.next ? circle(c.next) : null, me: [...map(who), Math.round((-(who === me ? this.look.yaw : who.yaw) * 180) / Math.PI / 5) * 5],
    };
    if (state.warned && this.clock > this.alarm) {
      this.alarm = this.clock + (state.warned > 1 ? 0.22 : 0.6);
      this.sound.beep(state.warned > 1);
    }
    const key = JSON.stringify(state);
    if (key === this.chaseKey) return;
    this.chaseKey = key;
    hud.chase = state;
  }
  private alarm = 0;

  private onHole(cell: number, state: number) {
    if (!state) return;
    const { at, n } = this.match.world.breaks!.place(cell);
    const open = state === 2;
    this.effects.debris(at, PLASTER, { n: open ? 6 : 3, size: open ? 0.07 : 0.035, spread: 0.08, dir: n });
    this.sound.crack(at, 'wall', open ? 1 : 0.2, this.muffled(at));
  }
  private onPiece(id: number) {
    const p = this.match.world.breaks!.pieces[id];
    if (!p?.state) return;
    const broken = p.state === 2;
    const color = this.view.tintOf(id) ?? PLASTER;
    this.effects.unmark(p.at, p.size * 0.5);
    this.effects.debris(p.at, color, { n: (broken ? 8 : 4) - (p.metal ? 1 : 0), size: (broken ? 0.09 : 0.06) * (p.metal ? 0.6 : 1), spread: Math.min(0.5, p.size * 0.35), long: !p.metal });
    this.sound.crack(p.at, p.metal ? 'metal' : 'wood', broken ? 1 : 0.4, this.muffled(p.at));
  }

  /** What a mate wants taken away, pointed at for a while. */
  private asked: { at: Vec3; name: string; until: number } | null = null;
  private hordeKey = '';
  private earned: number | null = null;
  private refreshHorde(who: Player) {
    const { hud, me, match } = this;
    const h = match.horde;
    if (!h) return;
    hud.full = who.ride ? RIDES[who.ride.kind].health : fullHealth(who);
    if (hud.powers.join() !== who.powers.join()) hud.powers = [...who.powers];
    if (this.controls.shop) {
      this.controls.shop = false;
      this.openShop();
    }
    hud.sells = true;
    hud.lab = !!match.mode.lab;
    if (match.mode.coop && this.earned !== null && me.score > this.earned) {
      const id = this.nextId++;
      hud.gains = [...hud.gains.slice(-2), { id, n: Math.round(me.score - this.earned) }];
      setTimeout(() => (hud.gains = hud.gains.filter((g) => g.id !== id)), 900);
    }
    this.earned = me.score;
    if (!match.mode.coop) return;
    const bosses = match.players.filter((p) => p.foe && p.alive && (foeById(p.foe.kind).boss || foeById(p.foe.kind).kin));
    const near = (p: Player) => Math.hypot(p.x - me.x, p.z - me.z) < 2.2 && Math.abs(p.y - me.y) < 1.3;
    const mate = me.alive && me.down <= 0 ? match.people.find((p) => p !== me && p.alive && p.down > 0 && p.helped > 0 && near(p)) : undefined;
    const next: Hud['horde'] = {
      asks: h.phase === 'break' && !match.calm && !!match.gates?.list.some((g) => !match.gates!.isOpen(g.index)) && this.bots,
      round: h.round, phase: h.phase, left: Math.ceil(h.left), foes: h.foes, points: who.points, spare: who.spare, down: Math.ceil(me.down), helped: Math.round(me.helped * 100),
      alone: me.spare && !match.people.some((p) => p !== me && p.alive && p.down <= 0 && near(p)),
      bosses: bosses.map((b) => ({ id: b.id, name: b.name, health: Math.ceil((b.health / b.foe!.max) * 100) })), helping: mate ? { name: mate.name, done: Math.round(mate.helped * 100) } : null,
    };
    const key = JSON.stringify(next);
    if (key === this.hordeKey) return;
    this.hordeKey = key;
    hud.horde = next;
  }

  private useKey = '';
  private refreshUse() {
    const { hud, me, match } = this;
    hud.mending = Math.round(Math.min(1, me.mending / MEND.time) * 50) / 50;
    const u = me.alive && !hud.shop && !match.calm && (match.horde || match.arena || match.world.breaks) ? useOf(match, me) : null;
    const { state, def } = match.weapon(me);
    let next: Hud['use'] = null;
    const ready = !device.pad || state.mag >= def.mag || state.reserve <= 0;
    if (me.ride && me.alive && boxed(me)) next = { kind: 'ride', name: giftById(me.ride.kind)!.name, points: Math.ceil(me.ride.left), loses: '', no: '', ready: true, whose: '' };
    else if (u?.kind === 'aid') {
      const { name, price } = giftById(u.aid.gift)!;
      const no = noSale(match, me, 'x:aid') ?? (me.points < price ? 'No te llega' : '');
      next = { kind: 'aid', name, points: price, loses: '', no, ready, whose: '' };
    } else if (u?.kind === 'gate') next = { kind: 'gate', name: u.gate.name, points: u.gate.price, loses: '', no: me.points < u.gate.price ? 'No te llega' : '', ready, whose: '' };
    else if (u?.kind === 'depot') next = { kind: 'depot', name: 'Refuerzos', points: leastGift(match.locked), loses: '', no: match.horde!.sold ? 'Vuelve en el próximo descanso' : me.points < leastGift(match.locked) ? 'No te llega' : '', ready, whose: '' };
    else if (u?.kind === 'crate') {
      const no = noSale(match, me, 'x:crate') ?? (me.points < CRATE_PRICE ? 'No te llega' : '');
      next = { kind: 'crate', name: weaponName(u.crate.weapon), points: CRATE_PRICE, loses: me.weapons.length >= carryOf(me) ? def.name : '', no, ready, whose: '' };
    } else if (u?.kind === 'loot') {
      const chest = isChest(u.loot);
      next = { kind: chest ? 'chest' : 'swap', name: chest ? (u.loot.kind === 'prize' ? 'la entrega' : 'el cofre') : weaponName(u.loot.weapon!), points: 0, loses: chest ? '' : def.name, no: '', ready, whose: '' };
    } else if (u?.kind === 'built') next = { kind: 'built', name: buildById(u.wall.kind).name, points: u.refund, loses: '', no: '', ready, whose: u.whose?.name ?? '' };
    else if (u?.kind === 'mend') next = { kind: 'mend', name: u.what.name, points: u.what.cost, loses: '', no: me.points < u.what.cost ? 'No te llega' : '', ready: true, whose: '' };
    const key = JSON.stringify(next);
    if (key === this.useKey) return;
    this.useKey = key;
    hud.use = next;
  }

  private liftKey = '';
  private refreshLift() {
    const by = this.me.alive ? this.match.liftBy(this.me) : null;
    const s = by?.lift.state;
    const next: Hud['lift'] = by && s ? {
      inside: by.inside, moving: s.shut !== null, here: by.lift.openAt === by.floor, called: s.calls.includes(by.floor) || (s.shut !== null && s.to === by.floor),
      at: s.shut === null ? s.at : -1, pick: s.shut === null ? (s.pick ?? -1) : s.to, floors: this.floors,
    } : null;
    const key = JSON.stringify(next);
    if (key === this.liftKey) return;
    this.liftKey = key;
    this.hud.lift = next;
  }

  private refreshRewards(who: Player) {
    const { hud, me, match } = this;
    // The last one earned is the first one used.
    const bank = who.bank.join();
    if (bank !== this.bankKey) {
      this.bankKey = bank;
      hud.bank = [...who.bank].reverse().map((id) => ({ id, name: streakById(id)?.name ?? id }));
    }
    const list: Hud['boosts'] = [];
    const add = (id: string, left: number, bad = false, text = streakById(id)?.name ?? id) => left > 0 && list.push({ id, text, left: Math.ceil(left), bad });
    if (who.ammo) add(who.ammo, who.ammoFor);
    if (match.horde) for (const b of BOOSTS) add(b.id, match.horde.boosts[b.id], false, b.name);
    add('pulse', who.pulse, false, 'Visión');
    if (who.perk) add(who.perk, who.perkFor);
    for (const g of match.gadgets) if (g.owner === who.id && !this.online && (g.kind === 'drone' || g.kind === 'tornado')) add(g.kind, g.left);
    for (const k of ['storm', 'chaos', 'moon', 'quake'] as const) {
      const w = match.weather[k];
      const friend = !!w && (w.owner === me.id || (!!w.team && (k === 'chaos' ? w.team !== me.team : w.team === me.team)));
      if (w) add(k, w.left, !friend);
    }
    const ills = who.alive ? (['burn', 'poison', 'slow', 'frozen', 'dance', 'float', 'shrunk'] as const).filter((k) => who[k] > 0).map((k) => ({ burn: 'Ardiendo', poison: 'Envenenado', slow: 'Aturdido', frozen: 'Congelado', dance: 'Bailando', float: 'Sin peso', shrunk: 'Encogido' })[k]) : [];
    hud.ice = !who.alive ? 0 : who.frozen > 0 ? 1 : Math.round(who.chill * 5) / 10;
    const key = JSON.stringify([list, ills]);
    if (key !== this.boostKey) {
      this.boostKey = key;
      hud.boosts = list;
      hud.ills = ills;
    }
    hud.blind = who.alive ? Math.round(Math.min(1, who.blind / 1.1) * 50) / 50 : 0;
    if (me.blind > 0.4 && !this.deaf) this.sound.ringing(Math.min(1, me.blind / 2));
    this.deaf = me.blind > 0;
  }
  private tableAt = -1;

  private enemyAhead(px: number): boolean {
    const { me, match, camera } = this;
    const d = forwardOf(this.look.yaw, this.look.pitch);
    const o = camera.position;
    for (const q of match.players) {
      if (!q.alive || !match.tells(me, q)) continue;
      const h = rayBody(o, d, q, 80);
      if (h && match.world.sees(o, { x: o.x + d.x * h.t, y: o.y + d.y * h.t, z: o.z + d.z * h.t })) return true;
      if (!(device.pad ? this.assisted : this.touch)) continue;
      // Fingers are less precise: a bit around the body counts too.
      const c = chestAt(q);
      tmp.set(c.x, c.y, c.z);
      const dist = tmp.distanceTo(o);
      tmp.project(camera);
      if (tmp.z < 1 && Math.hypot(tmp.x * camera.aspect, tmp.y) * (this.canvas.clientHeight / 2) < (heightOf(q) * 0.42 * px) / dist && match.world.sees(o, c)) return true;
    }
    return false;
  }

  /** Projects the zone and the teammates to the screen, kept inside its edges. */
  private mark() {
    const { me, match, camera, hud } = this;
    const list: Marker[] = [];
    // Not over the one whose eyes these are.
    const inside = me.alive ? '' : this.eyes?.p.id;
    // Far enough from the edge for what they say to fit, and above what's at the bottom corners.
    const far = 1 - Math.min(0.5, 160 / Math.max(1, this.canvas.clientWidth));
    const add = (key: string, kind: Marker['kind'], label: string, color: string, x: number, y: number, z: number, edge: boolean) => {
      if (key === inside) return;
      tmp.set(x, y, z).applyMatrix4(camera.matrixWorldInverse);
      const behind = tmp.z > 0;
      if (behind && !edge) return;
      tmp.applyMatrix4(camera.projectionMatrix);
      let [sx, sy] = [tmp.x, tmp.y];
      if (behind) [sx, sy] = [-sx * 10, -0.9];
      if (!edge && (Math.abs(sx) > 1 || Math.abs(sy) > 1)) return;
      list.push({ key, kind, label, color, x: Math.round((clamp(sx, -far, far) + 1) * 5000) / 100, y: Math.round((1 - clamp(sy, -0.5, 0.8)) * 5000) / 100 });
    };
    const z = match.zone;
    if (z && me.alive) add('zone', 'zone', `${Math.round(Math.hypot(z.x - me.x, z.z - me.z))} m`, z.contested ? '#ffd23e' : z.owner ? TEAM_COLORS[z.owner] : '#ffffff', z.x, z.y + 1.7, z.z, true);
    if (match.arena && !hud.over) {
      const { next, ring } = match.arena;
      const far = hud.arena?.far ?? 0;
      // Where to go, for whoever isn't there and hasn't much time left.
      if (me.alive && far > 0 && (match.arena.closing || match.arena.timer < 60 || hud.arena?.outside)) add('ring', 'zone', `Zona segura · ${far} m`, '#ffffff', (next ?? ring).x, me.y + 1.7, (next ?? ring).z, true);
      if (me.alive && hud.arena?.offer) add('offer', 'zone', `${weaponName(match.arena.offer!)} · ${hud.arena.offer} s`, '#ffd98a', match.arena.core.x, me.y + 2.2, match.arena.core.z, true);
      for (const l of match.loot) if (l.kind === 'prize' && !l.open && me.alive) add(`prize${l.id}`, 'zone', `${l.due > match.time ? 'Cae una entrega' : 'Entrega'} · ${Math.round(Math.hypot(l.x - me.x, l.z - me.z))} m`, '#ffd98a', l.x, l.y + 2, l.z, true);
    }
    if (match.chase && !hud.over && me.alive) {
      const { zone, next, hulls } = match.chase;
      const far = hud.chase?.far ?? 0;
      const to = next ?? zone;
      if (me.team === 'b' && far > 0) add('ring', 'zone', `${next ? 'Zona nueva' : 'Zona'} · ${far} m`, next ? '#ffd23e' : '#3fd6a0', to.x, me.y + 1.7, to.z, true);
      for (const h of hulls) {
        const p = match.player(h.id);
        if (!p || p === me) continue;
        const c = hullAt(p);
        if (me.team === 'a') add(`hull${h.id}`, 'mate', p.name, '#9fe0b4', c.x, c.y + 3.4, c.z, false);
      }
      // Whoever stays out of it for too long, for those who hunt.
      if (me.team === 'a') for (const p of match.people) if (p.alive && p.team === 'b' && (match.chase.out[p.id] ?? 0) > CHASE.out.seen) add(`out${p.id}`, 'zone', `${p.name} · ${Math.round(Math.hypot(p.x - me.x, p.z - me.z))} m`, '#ff5a4d', p.x, p.y + 2, p.z, true);
    }
    const zone = match.hunt?.zone;
    if (zone && !hud.over) add('zone', 'zone', isProp(me) && me.alive ? 'Te buscan aquí' : 'Por aquí', '#ffb02e', zone.x, zone.y + 1.7, zone.z, true);
    if (me.team && !(match.chase && me.team === 'a') && (!match.hunt || match.hunt.phase !== 'reveal') && match.weather.chaos?.team !== me.team) for (const p of match.people) if (p !== me && p.alive && p.team === me.team) add(p.id, 'mate', p.name, this.color(p), p.x, p.y + heightOf(p) + 0.25, p.z, false);
    if (match.horde && !hud.over) {
      const c = match.horde.crate;
      if (c && me.alive) add('crate', 'zone', `${weaponName(c.weapon)} · ${Math.round(Math.hypot(c.x - me.x, c.z - me.z))} m`, '#c79bff', c.x, c.y + 1.9, c.z, true);
      const { aid } = match.horde;
      if (aid && me.alive && !me.ride) add('aid', 'zone', `${giftById(aid.gift)!.name} · ${Math.round(Math.hypot(aid.x - me.x, aid.z - me.z))} m`, '#a6e86a', aid.x, aid.y + 1.9, aid.z, true);
      const { depot } = match;
      // In a break it's pointed at from anywhere; in the middle of a round, only when looking its way.
      if (depot && me.alive && !me.ride && !match.horde.sold && !match.shut(depot)) add('depot', 'zone', `Refuerzos · ${Math.round(Math.hypot(depot.x - me.x, depot.z - me.z))} m`, '#a6e86a', depot.x, depot.y + 1.9, depot.z, match.horde.phase === 'break');
      if (this.asked && (this.asked.until < this.clock || !match.walls.some((w) => Math.hypot(w.x - this.asked!.at.x, w.z - this.asked!.at.z) < 0.1))) this.asked = null;
      if (this.asked) add('asked', 'zone', `${this.asked.name}: quita esto`, '#ffb02e', this.asked.at.x, this.asked.at.y + 1.2, this.asked.at.z, true);
      for (const d of match.horde.drops) add(`drop${d.id}`, 'zone', boostById(d.kind).name, BOOST_COLORS[d.kind], d.x, d.y + 1.7, d.z, true);
    }
    if (match.horde && !hud.over)
      for (const p of match.mode.coop ? match.crew : match.hired) {
        if (p === me || !p.alive) continue;
        const far = `${Math.round(Math.hypot(p.x - me.x, p.z - me.z))} m`;
        if (p.down > 0) add(p.id, 'zone', `${p.name} · ${Math.ceil(p.down)} s · ${far}`, p.helped > 0 ? '#3ddc84' : '#ff5a4d', p.x, p.y + 1.3, p.z, true);
        else add(p.id, 'mate', p.name, '#9fe0b4', p.x, p.y + heightOf(p) + 0.25, p.z, false);
      }
    if (match.hunt?.phase === 'reveal') for (const p of match.people) if (p !== me && p.alive && p.form) add(p.id, 'mate', p.name, '#9fe0b4', p.x, p.y + heightOf(p) + 0.2, p.z, false);
    const to = this.course?.at;
    // (Over somebody's head, not in front of it.)
    const on = to && match.people.find((p) => p !== me && p.alive && !p.form && Math.hypot(p.x - to.x, p.z - to.z) < 0.6 && Math.abs(p.y - to.y) < 1);
    if (to && me.alive && !hud.over) add('spot', 'zone', `${Math.round(Math.hypot(to.x - me.x, to.y - me.y, to.z - me.z))} m`, '#ffd23e', to.x, to.y + (on ? heightOf(on) + 0.45 : 1.5), to.z, true);
    // What already has a mark of its own doesn't need another one on top.
    const own = list.findIndex((m) => m.key === 'spot');
    if (own >= 0 && list.some((m, i) => i !== own && Math.abs(m.x - list[own]!.x) < 4 && Math.abs(m.y - list[own]!.y) < 8)) list.splice(own, 1);
    hud.markers = list;
  }

  private measure(dt: number) {
    const f = this.frames;
    f.n++;
    f.t += dt;
    if (f.t < 1) return;
    const fps = f.n / f.t;
    this.hud.fps = Math.round(fps);
    f.n = f.t = 0;
    // Too slow for two seconds in a row: draw fewer pixels.
    f.bad = fps < 45 && !document.hidden ? f.bad + 1 : 0;
    if (f.bad >= 2 && this.ratio > 0.6) {
      // (If it had just gone back up, it isn't worth trying again.)
      if (f.raised) f.most = Math.min(f.most, this.ratio * 0.95);
      this.ratio = Math.max(0.6, this.ratio * 0.85);
      f.bad = f.good = 0;
      f.raised = false;
      this.resize();
    }
    // Fine for a good while: the pixels come back, little by little.
    f.good = fps > 57 && !document.hidden ? f.good + 1 : 0;
    const most = Math.min(f.most, devicePixelRatio, this.quality.pixelRatio);
    if (f.good >= 8 && this.ratio < most - 0.01) {
      this.ratio = Math.min(most, this.ratio * 1.15);
      f.good = 0;
      f.raised = true;
      this.resize();
    }
  }
}
