import { BUILTIN_MAPS, loadMap, RANDOM_MAP } from '@wts/maps';
import { PROTOCOL, SOCKET_PATH, type ClientMessage, type MatchStart, type RoomInfo, type RoomSetup, type RosterEntry, type ServerMessage, type Snapshot, type Waiter } from '@wts/net';
import { cleanRules, modeById } from '@wts/sim';
import { reactive } from 'vue';
import { ticket } from '../account';
import { character, settings } from '../settings';

/** What a match on screen does with what arrives. */
export interface Listener {
  snapshot(s: Snapshot): void;
  join(p: RosterEntry): void;
  gone(id: string): void;
  /** The wait is over and the match starts. */
  go(): void;
  say(from: string | null, phrase: string): void;
}

/** Address of the server: the one the page came from, unless the build says another. */
function address(): string {
  const other = import.meta.env.VITE_WTS_SERVER as string | undefined;
  const base = other || location.origin;
  return base.replace(/\/$/, '').replace(/^http/, 'ws') + SOCKET_PATH;
}

/** The connection with the server: rooms, people and messages. One for the whole game. */
export class Link {
  readonly state = reactive({
    status: 'off' as 'off' | 'connecting' | 'on',
    error: '',
    /** Asked for a match and still waiting for it: until there's an answer nothing else is asked. */
    busy: '' as '' | 'create' | 'join' | 'next',
    id: '',
    rooms: [] as RoomInfo[],
    /** Room: '' when in none. */
    code: '',
    host: '',
    people: [] as { id: string; name: string; team: 'a' | 'b' | null }[],
    coop: false,
    /** Hunt of the humans: one may ask for what to be. */
    chase: false,
    /** When the next match starts (performance.now), once this one is over. */
    nextAt: 0,
    /** Before the match: who's ready, and when it starts (performance.now) once everybody is. */
    wait: null as null | { people: Waiter[]; startAt: number; /** When it starts without those who aren't ready. */ dueAt: number },
    /** Weapons to choose the first one from. */
    gifts: null as null | { list: string[]; first: string | null },
    min: 2,
    open: true,
    ping: 0,
  });
  /** The current match, kept up to date for whoever is still loading it. */
  start: MatchStart | null = null;
  listener: Listener | null = null;
  onStart: (s: MatchStart) => void = () => {};
  /** Out of the room without asking for it. */
  onLost: (why: string) => void = () => {};
  private ws: WebSocket | null = null;
  private opening: Promise<void> | null = null;
  private timer = 0;

  connect(): Promise<void> {
    if (this.state.status === 'on') return Promise.resolve();
    return (this.opening ??= new Promise<void>((resolve, reject) => {
      const s = this.state;
      s.status = 'connecting';
      s.error = '';
      const ws = (this.ws = new WebSocket(address()));
      const slow = setTimeout(() => ws.close(), 8000);
      ws.onopen = () =>
        this.introduce().catch((e: Error) => {
          s.error = e.message;
          ws.close();
        });
      ws.onmessage = (e) => {
        const m = JSON.parse(e.data as string) as ServerMessage;
        if (m.t === 'welcome') {
          clearTimeout(slow);
          s.id = m.id;
          s.status = 'on';
          this.opening = null;
          this.beat();
          resolve();
        } else this.receive(m);
      };
      ws.onclose = () => {
        clearTimeout(slow);
        clearInterval(this.timer);
        if (this.ws !== ws) return;
        const was = s.status;
        const playing = !!s.code;
        this.ws = null;
        this.opening = null;
        this.forget();
        s.status = 'off';
        if (was === 'connecting') {
          s.error ||= navigator.onLine ? 'No se puede conectar con el servidor de partidas.' : 'No tienes conexión. Contra bots puedes jugar igual.';
          reject(new Error(s.error));
        } else if (playing) this.onLost(s.error || 'Se ha perdido la conexión con el servidor.');
      };
    }));
  }

  private beat() {
    const ping = () => this.send({ t: 'ping', c: performance.now() });
    ping();
    clearInterval(this.timer);
    this.timer = window.setInterval(ping, 2000);
  }

  send(m: ClientMessage) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m));
  }

  private receive(m: ServerMessage) {
    const s = this.state;
    switch (m.t) {
      case 's':
        if (this.listener) this.listener.snapshot(m);
        else if (this.start) {
          this.start.rolls.push(...(m.k ?? []));
          for (const e of m.e) {
            if (e.type === 'glass') this.start.panes.push(e.id);
            // The last one of each is what counts.
            else if (e.type === 'hole') this.start.broken.cells.push(e.cell * 4 + e.state);
            else if (e.type === 'piece') this.start.broken.pieces.push(e.piece * 4 + e.state);
          }
        }
        break;
      case 'match':
        this.settle();
        this.start = m;
        this.listener = null;
        Object.assign(s, { code: m.code, host: m.host, nextAt: 0, wait: null, gifts: null, error: '', coop: m.setup.coop, chase: !!modeById(m.setup.mode)?.chase, min: m.setup.min, open: m.setup.open });
        // What one usually asks to be.
        if (s.chase && m.waiting && settings.part !== 'any') this.send({ t: 'role', role: settings.part });
        this.count();
        this.onStart(m);
        break;
      case 'join': {
        const list = this.start?.players;
        if (!list) break;
        const i = list.findIndex((p) => p.id === m.p.id);
        if (i >= 0) list[i] = m.p;
        else list.push(m.p);
        this.count();
        this.listener?.join(m.p);
        break;
      }
      case 'gone':
        if (this.start) this.start.players = this.start.players.filter((p) => p.id !== m.id);
        this.count();
        this.listener?.gone(m.id);
        break;
      case 'wait':
        s.wait = { people: m.people, startAt: m.left === null ? 0 : performance.now() + m.left * 1000, dueAt: m.due === null ? 0 : performance.now() + m.due * 1000 };
        s.people = m.people.map(({ id, name, team }) => ({ id, name, team }));
        break;
      case 'gifts':
        s.gifts = { list: m.list, first: m.first };
        break;
      case 'say':
        this.listener?.say(m.from, m.phrase);
        break;
      case 'go':
        s.wait = null;
        if (this.start) this.start.waiting = false;
        this.listener?.go();
        this.count();
        break;
      case 'out':
        this.forget();
        this.onLost(m.text);
        break;
      case 'host':
        s.host = m.id;
        break;
      case 'over':
        s.nextAt = performance.now() + m.next * 1000;
        break;
      case 'rooms':
        s.rooms = m.list;
        break;
      case 'pong':
        s.ping = Math.round(performance.now() - m.c);
        break;
      case 'error':
        this.settle();
        s.error = m.text;
        if (m.fatal) this.ws?.close();
        break;
    }
  }
  private count() {
    if (this.state.wait) return;
    this.state.people = (this.start?.players ?? []).filter((p) => p.human).map(({ id, name, team }) => ({ id, name, team }));
  }
  private giveUp = 0;
  /** Asks for a match, unless one has already been asked for. */
  private async ask(what: 'create' | 'join' | 'next', send: () => void) {
    const s = this.state;
    if (s.busy) return;
    s.busy = what;
    clearTimeout(this.giveUp);
    // (An answer that never comes doesn't leave the buttons locked for good.)
    this.giveUp = window.setTimeout(() => this.settle(), 10_000);
    try {
      if (what !== 'next') await this.connect();
      s.error = '';
      if (what !== 'next') await this.meet();
      send();
    } catch (e) {
      this.settle();
      throw e;
    }
  }
  private settle() {
    clearTimeout(this.giveUp);
    this.state.busy = '';
  }
  private forget() {
    this.settle();
    this.start = null;
    this.listener = null;
    Object.assign(this.state, { code: '', host: '', people: [], nextAt: 0, wait: null, gifts: null });
  }

  /** Who one is. Name and clothes may have changed since the last time. */
  private async introduce() {
    const pass = await ticket();
    this.send({ t: 'hello', v: PROTOCOL, name: settings.playerName.trim() || 'Yo', skin: JSON.parse(JSON.stringify(character.skin)), ...(pass ? { ticket: pass } : {}) });
  }
  private async meet() {
    try {
      await this.introduce();
    } catch (e) {
      this.state.error = (e as Error).message;
      throw e;
    }
  }
  close() {
    this.ws?.close();
  }
  create() {
    return this.ask('create', () => this.send({ t: 'create', ...chosen() }));
  }
  join(code: string) {
    return this.ask('join', () => this.send({ t: 'join', code }));
  }
  /** Another match for the same people. */
  next() {
    void this.ask('next', () => this.send({ t: 'next', ...chosen() }));
  }
  leave() {
    this.send({ t: 'leave' });
    this.forget();
  }
}

/** What's chosen in the menu, for the server. Maps made in the editor travel whole. */
function chosen(): { setup: RoomSetup; map?: unknown } {
  const { mode, map, level, bots, allies, enemies, coop, open, min, wait } = settings;
  const rules = cleanRules(settings.rules, modeById(mode));
  const builtin = map === RANDOM_MAP || BUILTIN_MAPS.some((m) => m.id === map);
  return { setup: { mode, map: builtin ? map : '', level, bots, allies, enemies, coop, open, min, wait, rules }, ...(builtin ? {} : { map: loadMap(map) }) };
}

export const link = new Link();
