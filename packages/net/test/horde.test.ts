import { PRESETS } from '@wts/render/skin';
import { chestAt, idleInput, TICK, type GameEvent, type Input, portalAt } from '@wts/sim';
import { describe, expect, it } from 'vitest';
import { OnlineMatch, PROTOCOL, type ClientMessage, type MatchStart, type RoomInfo, type RoomSetup, type ServerMessage } from '../src';
import { Lobby, type Peer } from '../src/server';

const setup: RoomSetup = { mode: 'horde', map: 'warehouse', level: 'hard', bots: 9, allies: 1, enemies: 2, coop: false, open: true, min: 1 };
const loadout = { primary: 'rifle', secondary: 'pistol' };
const LATENCY = 0.05;

function net() {
  const lobby = new Lobby();
  let now = 0;
  let wire: { at: number; run: () => void }[] = [];
  const later = (run: () => void) => wire.push({ at: now + LATENCY, run });
  const list: Browser[] = [];
  interface Browser {
    id: string;
    online: OnlineMatch;
    start: MatchStart;
    events: GameEvent[];
    errors: string[];
    input: Input;
    bytes: number[];
    rooms: RoomInfo[];
    send(m: ClientMessage): void;
  }
  const browser = (name: string) => {
    const c = { id: '', events: [], errors: [], input: idleInput(), bytes: [] } as unknown as Browser;
    c.send = (m) => later(() => peer.receive(JSON.stringify(m)));
    const peer: Peer = lobby.connect((text) => later(() => {
      const m = JSON.parse(text) as ServerMessage;
      if (m.t === 'welcome') c.id = m.id;
      if (m.t === 'rooms') c.rooms = m.list;
      if (m.t === 'error') c.errors.push(m.text);
      if (m.t === 'match') {
        c.start = m;
        c.online = new OnlineMatch(m, c.id, name, (i) => c.send({ t: 'i', i }));
      }
      if (m.t === 'join') c.online?.join(m.p);
      if (m.t === 'gone') c.online?.leave(m.id);
      if (m.t === 'go') c.online?.begin();
      if (m.t !== 's') return;
      c.bytes.push(text.length);
      c.events.push(...c.online.receive(m, now));
    }), () => {});
    c.send({ t: 'hello', v: PROTOCOL, name, skin: PRESETS[0]! });
    list.push(c);
    return c;
  };
  const run = (seconds: number, each?: () => void) => {
    for (let t = 0; t < seconds; t += TICK) {
      now += TICK;
      const due = wire.filter((w) => w.at <= now);
      wire = wire.filter((w) => w.at > now);
      for (const w of due) w.run();
      each?.();
      lobby.step();
      for (const c of list) if (c.online) c.events.push(...c.online.tick({ ...c.input }), ...c.online.frame(now));
    }
  };
  /** A match of these people, already going. */
  const play = (names: string[], over: Partial<RoomSetup> = {}) => {
    const people = names.map(browser);
    people[0]!.send({ t: 'create', setup: { ...setup, ...over } });
    run(0.3);
    const room = [...lobby.rooms.values()][0]!;
    for (const p of people.slice(1)) p.send({ t: 'join', code: room.code });
    run(0.3);
    for (const p of people) p.send({ t: 'ready', loadout });
    run(0.3);
    room.left = TICK;
    run(0.9);
    return { people, room, match: room.match };
  };
  return { lobby, browser, run, play };
}

describe('contra los no muertos, en línea', () => {
  it('cada persona ve a los mismos, en su sitio, y desaparecen al acabar', () => {
    const { play, run } = net();
    const { people: [a, b], match } = play(['Ana', 'Leo']);
    expect(match.people).toHaveLength(2);
    match.brain!.begin(6);
    const keep = () => match.people.forEach((p) => (p.health = 100));
    run(12, keep);
    const foes = match.players.filter((p) => p.foe && p.alive);
    expect(foes.length).toBeGreaterThan(5);
    for (const c of [a!, b!]) {
      const seen = c.online.match.players.filter((p) => p.foe);
      expect(Math.abs(seen.length - match.players.filter((p) => p.foe).length)).toBeLessThanOrEqual(2);
      for (const f of foes) {
        const s = c.online.match.player(f.id);
        if (!s) continue;
        expect(s.foe!.kind).toBe(f.foe!.kind);
        expect(Math.hypot(s.x - f.x, s.z - f.z)).toBeLessThan(1.6);
      }
      expect(c.online.match.horde).toMatchObject({ round: 6, phase: 'fight' });
      // Nothing piles up in the copy.
      expect(c.online.match.events).toHaveLength(0);
    }
    for (const f of match.players) if (f.foe) match.damage(null, f, 1e5, 'fall', false, chestAt(f), { x: 0, y: 0, z: 0 });
    run(3.4, keep);
    expect(a!.online.match.players.some((p) => p.id === foes[0]!.id)).toBe(false);
  });

  it('los modificadores llegan a todos y salen en la lista', () => {
    const { play, browser, run } = net();
    const { people: [a, b], match } = play(['Ana', 'Leo'], { rules: { ammo: 50, health: 150, crazy: 0 } });
    for (const m of [match, a!.online.match, b!.online.match]) expect(m.rules).toMatchObject({ ammo: 50, health: 150, crazy: 0, walls: 8 });
    expect(match.people.map((p) => p.health)).toEqual([150, 150]);
    const c = browser('Eva');
    c.send({ t: 'rooms' });
    run(0.4);
    expect(c.rooms[0]!.rules).toEqual(['Munición al 50 %', 'Vida al 150 %', 'Sin armas locas']);
  });

  it('por un portal se pasa sin tirones, y todos ven los dos lados', () => {
    const { play, run } = net();
    const { people: [a, b], match } = play(['Ana', 'Leo']);
    const me = match.player(a!.id)!;
    const { nav } = match.prepared;
    // Somewhere in front of a wall with something behind.
    let yaw = 0;
    const from = nav.mainNodes.map((i) => nav.nodes[i]!).find((n) => [0, 1, 2, 3].some((k) => {
      yaw = (k * Math.PI) / 2;
      const d = { x: -Math.sin(yaw), y: 0, z: -Math.cos(yaw) };
      const way = portalAt(match, { x: n.x, y: n.y + 1.6, z: n.z }, d, 3);
      return !!way && Math.hypot(way.a.x - n.x, way.a.z - n.z) > 1.5 && nav.straight(n, { x: way.a.x - d.x * 0.5, y: n.y, z: way.a.z - d.z * 0.5 });
    }))!;
    Object.assign(me, { x: from.x, y: from.y, z: from.z, weapons: [match.fresh(me, 'portales')], current: 0, vx: 0, vz: 0 });
    a!.input = { ...idleInput(), yaw };
    run(0.5);
    a!.input = { ...idleInput(), yaw, fire: true };
    run(0.1);
    a!.input = { ...idleInput(), yaw };
    run(0.4);
    const [portal] = match.gadgets;
    expect(portal?.kind).toBe('portal');
    for (const c of [a!, b!]) {
      const seen = c.online.match.gadgets.find((g) => g.kind === 'portal')!;
      expect(seen.yaw).toBeCloseTo(portal!.yaw, 3);
      expect(Math.hypot(seen.far!.x - portal!.far!.x, seen.far!.z - portal!.far!.z)).toBeLessThan(0.01);
      expect(seen.left).toBeGreaterThan(5);
    }
    a!.input = { ...idleInput(), yaw, forward: 1 };
    a!.online.takeShift();
    let worst = 0;
    run(1.2, () => {
      const s = a!.online.takeShift();
      worst = Math.max(worst, Math.hypot(s.x, s.z));
    });
    const side = (p: { x: number; z: number }) => (p.x - portal!.far!.x) * Math.sin(portal!.yaw) + (p.z - portal!.far!.z) * Math.cos(portal!.yaw);
    expect(side(me)).toBeLessThan(0);
    expect(side(a!.online.me)).toBeLessThan(0);
    expect(side(b!.online.match.player(a!.id)!)).toBeLessThan(0);
    expect(worst).toBeLessThan(0.3);
  });

  it('la caja de refuerzos: quien conduce, y quienes vienen a ayudar, se ven en todas partes', () => {
    const { play, run } = net();
    const { people: [a, b], match } = play(['Ana', 'Leo']);
    const me = match.player(a!.id)!;
    const home = { x: me.x, z: me.z };
    const gift = (g: 'drone' | 'squad') => {
      match.brain!.aid(g, { x: me.x, y: me.y, z: me.z });
      me.points = 5000;
      expect(match.buy(me, 'x:aid')).toBe(true);
    };
    gift('squad');
    gift('drone');
    a!.input = { ...idleInput(), forward: 1, jump: true };
    run(2);
    for (const c of [a!, b!]) {
      const seen = c.online.match.player(a!.id)!;
      expect(seen.ride?.kind).toBe('drone');
      expect(Math.hypot(seen.x - me.x, seen.y - me.y, seen.z - me.z)).toBeLessThan(1.6);
      expect(c.online.match.hired.map((p) => p.id).sort()).toEqual(match.hired.map((p) => p.id).sort());
      expect(c.online.match.people).toHaveLength(2);
      expect(c.events.filter((e) => e.type === 'ride')).toHaveLength(1);
    }
    a!.input = { ...idleInput(), use: true };
    run(0.4);
    a!.input = idleInput();
    const [one] = match.hired;
    match.damage(null, one!, 1e4, 'claw', false, chestAt(one!), { x: 0, y: 0, z: 0 });
    run(0.6);
    for (const c of [a!, b!]) {
      const seen = c.online.match.player(a!.id)!;
      expect(seen.ride).toBeNull();
      expect(Math.hypot(seen.x - home.x, seen.z - home.z)).toBeLessThan(0.3);
      expect(c.online.match.hired).toHaveLength(1);
    }
  });

  it('lo roto se ve igual en todas partes, también para quien entra tarde, y las reparaciones llegan', () => {
    const { play, browser, run } = net();
    const { people: [a, b], room, match } = play(['Ana', 'Leo'], { rules: { breaks: 2 } });
    const { breaks } = match.world;
    const p = match.people[0]!;
    // (From some corners there's no wall within reach.)
    for (const q of [p, ...match.prepared.spots.filter((_, i) => i % 200 === 0)]) if (!breaks!.list().cells.length || !breaks!.list().pieces.length) match.shatter({ x: q.x, y: q.y + 1.4, z: q.z }, 12, 4000);
    run(0.5);
    const full = breaks!.list();
    expect(full.cells.length).toBeGreaterThan(0);
    expect(full.pieces.length).toBeGreaterThan(0);
    const c = browser('Eva');
    c.send({ t: 'join', code: room.code });
    run(0.6);
    for (const x of [a!, b!, c]) expect(x.online.match.world.breaks!.list()).toEqual(breaks!.list());

    // Al tapar un hueco, desaparece para todos.
    const before = breaks!.list().cells.length;
    const cell = full.cells[0]! >> 2;
    for (const x of breaks!.mendStretch(breaks!.stretchOf(cell))) (match as unknown as { events: GameEvent[] }).events.push({ type: 'hole', cell: x, state: 0 });
    run(0.5);
    expect(breaks!.list().cells.length).toBeLessThan(before);
    for (const x of [a!, b!, c]) expect(x.online.match.world.breaks!.list()).toEqual(breaks!.list());
  });

  it('un disparo cuenta contra lo que se ve, y los puntos llegan', () => {
    const { play, run } = net();
    const { people: [a], match } = play(['Ana'], { map: 'range', allies: 0 });
    const p = match.player(a!.id)!;
    const f = { x: -Math.sin(p.yaw), z: -Math.cos(p.yaw) };
    const foe = match.brain!.bring('walker', { x: p.x + f.x * 4, y: p.y, z: p.z + f.z * 4 });
    a!.input = { ...idleInput(), yaw: p.yaw };
    run(0.4, () => (p.health = 100));
    for (let i = 0; i < 60 && foe.alive; i++) {
      const s = a!.online.match.player(foe.id)!;
      const me = a!.online.me;
      a!.input = { ...idleInput(), yaw: Math.atan2(-(s.x - me.x), -(s.z - me.z)), pitch: -0.12, fire: i % 2 === 0 };
      run(0.1, () => (p.health = 100));
    }
    expect(foe.alive).toBe(false);
    run(0.3);
    expect(a!.online.me.points).toBe(p.points);
    expect(p.points).toBeGreaterThan(580);
  });

  it('la tienda, las barricadas y las caídas llegan a todos', () => {
    const { play, run } = net();
    const { people: [a, b], match } = play(['Ana', 'Leo']);
    const [p, q] = [match.player(a!.id)!, match.player(b!.id)!];
    a!.send({ t: 'buy', item: 'w:rifle' });
    a!.send({ t: 'buy', item: 'w:<script>' });
    run(0.3);
    expect(p.weapons).toHaveLength(1);
    p.points = 5000;
    a!.send({ t: 'buy', item: 'w:rifle' });
    a!.send({ t: 'buy', item: 'm:reddot' });
    run(0.4);
    expect(a!.online.me.weapons.map((w) => w.id)).toEqual(['pistol', 'rifle']);
    expect(a!.online.me.weapons[1]!.mods).toEqual(['reddot']);
    expect(a!.online.me.points).toBe(p.points);
    // What one leaves in the box, the other takes.
    const had = q.points;
    a!.send({ t: 'buy', item: 'c:+1000' });
    run(0.3);
    expect(b!.online.match.horde!.box).toBe(500);
    expect(b!.events.some((e) => e.type === 'box' && e.player === a!.id)).toBe(true);
    b!.send({ t: 'buy', item: 'c:-500' });
    run(0.3);
    expect([q.points - had, a!.online.match.horde!.box]).toEqual([500, 0]);
    // The barricade is there for both, also to bump into it.
    for (let k = 0; k < 16 && !match.wallSpot(p); k++) {
      a!.input = { ...idleInput(), yaw: k * 0.4 };
      run(0.15);
    }
    a!.send({ t: 'buy', item: 'wall' });
    run(0.3);
    expect(match.walls).toHaveLength(1);
    for (const c of [a!, b!]) expect(c.online.match.walls.map((w) => w.id)).toEqual(match.walls.map((w) => w.id));
    match.hitWall(match.walls[0]!, 1e4);
    run(0.3);
    expect(b!.online.match.walls).toHaveLength(0);
    // One falls, and the other one gets them up.
    q.protectedFor = 0;
    match.damage(null, q, 500, 'fall', false, q, { x: 0, y: 0, z: 0 });
    run(0.4);
    expect(b!.online.me.down).toBeGreaterThan(18);
    expect(a!.online.match.player(b!.id)!.down).toBeGreaterThan(18);
    Object.assign(p, { x: q.x + 0.7, y: q.y, z: q.z });
    a!.input = idleInput();
    run(4.2);
    expect(q.down).toBe(0);
    expect(b!.online.me.down).toBe(0);
    expect(a!.events.some((e) => e.type === 'up' && e.by === a!.id)).toBe(true);
  });

  it('las armas locas, las mejoras y las torretas llegan a todos', () => {
    const { play, run } = net();
    const { people: [a, b], match } = play(['Ana', 'Leo'], { map: 'range', allies: 0 });
    const p = match.player(a!.id)!;
    const keep = () => match.people.forEach((q) => (q.health = 100));
    p.points = 60000;
    // Three weapons, and one says which one goes.
    a!.send({ t: 'buy', item: 'w:dragon' });
    a!.send({ t: 'buy', item: 'w:gallinero@0' });
    a!.send({ t: 'buy', item: 'pocket' });
    a!.send({ t: 'buy', item: 'w:discoteca' });
    a!.send({ t: 'buy', item: 'm:venom' });
    a!.send({ t: 'buy', item: 'tough' });
    run(0.5, keep);
    expect(p.weapons.map((w) => w.id)).toEqual(['gallinero', 'dragon', 'discoteca']);
    expect(a!.online.me.weapons.map((w) => w.id)).toEqual(['gallinero', 'dragon', 'discoteca']);
    expect(a!.online.me.weapons[2]!.mods).toEqual(['venom']);
    expect([...a!.online.me.powers].sort()).toEqual([...p.powers].sort());
    expect(p.powers).toEqual(expect.arrayContaining(['pocket', 'tough']));
    for (let k = 0; k < 16 && !match.wallSpot(p, 'tesla'); k++) {
      a!.input = { ...idleInput(), yaw: k * 0.4 };
      run(0.15, keep);
    }
    a!.send({ t: 'buy', item: 'tesla' });
    run(0.4, keep);
    expect(match.walls.map((w) => w.kind)).toEqual(['tesla']);
    for (const c of [a!, b!]) expect(c.online.match.walls.map((w) => w.kind)).toEqual(['tesla']);
    // And taking it away gives something back.
    const before = p.points;
    const w = match.walls[0]!;
    const yaw = Math.atan2(-(w.x - p.x), -(w.z - p.z));
    a!.input = { ...idleInput(), yaw };
    run(0.2, keep);
    a!.input = { ...idleInput(), yaw, use: true };
    run(0.4, keep);
    expect(match.walls).toHaveLength(0);
    expect(b!.online.match.walls).toHaveLength(0);
    expect(p.points).toBe(before + 1000);
    expect(a!.online.me.points).toBe(p.points);
  });

  it('las gallinas, los congelados, el baúl y los potenciadores se ven en todas partes', () => {
    const { play, run } = net();
    const { people: [a, b], match } = play(['Ana', 'Leo'], { map: 'range', allies: 0 });
    const p = match.player(a!.id)!;
    const keep = () => match.people.forEach((q) => (q.health = 100));
    p.points = 9000;
    a!.send({ t: 'buy', item: 'w:gallinero' });
    run(1, keep);
    const f = { x: -Math.sin(p.yaw), z: -Math.cos(p.yaw) };
    const foe = match.brain!.bring('armored', { x: p.x + f.x * 9, y: p.y, z: p.z + f.z * 9 });
    foe.foe!.frozen = foe.foe!.veiled = 3;
    run(0.4, keep);
    for (const c of [a!, b!]) for (const k of ['frozen', 'veiled'] as const) expect(c.online.match.player(foe.id)!.foe![k]).toBeGreaterThan(0);
    foe.health = foe.foe!.max = 9999;
    a!.input = { ...idleInput(), yaw: p.yaw, pitch: -0.4, fire: true };
    run(0.9, keep);
    a!.input = idleInput();
    expect(match.gadgets.some((g) => g.kind === 'hen')).toBe(true);
    for (const c of [a!, b!]) expect(c.online.match.gadgets.some((g) => g.kind === 'hen')).toBe(true);
    match.brain!.crate('sumidero', { x: p.x, y: p.y, z: p.z });
    match.brain!.drop('gold', { x: p.x, y: p.y, z: p.z });
    run(0.4, keep);
    for (const c of [a!, b!]) {
      expect(c.online.match.horde!.crate).toMatchObject({ weapon: 'sumidero' });
      expect(c.online.match.horde!.boosts.gold).toBeGreaterThan(20);
      expect(c.events.some((e) => e.type === 'boost' && e.kind === 'gold')).toBe(true);
    }
    // The button takes what's in the crate, for less than in the shop.
    p.points = 1500;
    a!.input = { ...idleInput(), use: true };
    run(0.4, keep);
    expect(p.weapons.some((w) => w.id === 'sumidero')).toBe(true);
    expect(p.points).toBe(0);
    expect(a!.online.me.weapons.map((w) => w.id)).toEqual(p.weapons.map((w) => w.id));
  });

  it('nadie entra a otro modo con un arma loca', () => {
    const { play, run } = net();
    const { people: [a], match } = play(['Ana'], { mode: 'ffa' });
    a!.send({ t: 'loadout', loadout: { primary: 'dragon', secondary: 'pistol' } });
    run(0.3);
    expect(match.player(a!.id)!.loadout.primary).toBe('rifle');
    a!.send({ t: 'buy', item: 'w:dragon' });
    run(0.3);
    expect(match.player(a!.id)!.weapons.some((w) => w.id === 'dragon')).toBe(false);
  });

  it('caben diez, y los bots dejan sitio', () => {
    const { lobby, browser, run } = net();
    const people = Array.from({ length: 11 }, (_, i) => browser(`P${i}`));
    people[0]!.send({ t: 'create', setup: { ...setup, allies: 11 } });
    run(0.3);
    const room = [...lobby.rooms.values()][0]!;
    expect(room.max).toBe(10);
    for (const p of people.slice(1)) p.send({ t: 'join', code: room.code });
    run(0.4);
    expect(room.members.size).toBe(10);
    expect(people[10]!.errors).toEqual(['Esa partida está completa.']);
    expect(room.match.people.length).toBeLessThanOrEqual(10);
  }, 20000);

  it('con treinta a la vez, lo que se envía sigue siendo poco', () => {
    const { play, run } = net();
    const { people: [a], match } = play(['Ana'], { allies: 9 });
    for (const p of match.people) p.bot = null;
    match.brain!.begin(20);
    const keep = () => match.people.forEach((p) => (p.health = 100));
    run(14, keep);
    expect(match.players.filter((p) => p.foe).length).toBeGreaterThan(24);
    a!.bytes.length = 0;
    run(2, keep);
    const mean = a!.bytes.reduce((x, y) => x + y, 0) / a!.bytes.length;
    console.log(`${Math.round(mean)} bytes por envío, ${Math.round((mean * 30) / 1024)} KB/s`);
    expect(mean).toBeLessThan(4500);
  });
});

describe('fuera de la ronda', () => {
  it('quien mira a otro recibe su vida, su chaleco y su munición, y puede hablar', () => {
    const { run, play } = net();
    const { people: [a, b], match } = play(['Ana', 'Bea']);
    const [pa, pb] = [match.player(a!.id)!, match.player(b!.id)!];
    Object.assign(pb, { health: 63, armor: 40 });
    match.lose(pa);
    a!.send({ t: 'watch', id: b!.id });
    // Somebody alive doesn't get anything about the rest.
    b!.send({ t: 'watch', id: a!.id });
    run(0.5, () => Object.assign(pb, { health: 63, armor: 40, sinceHurt: 0 }));
    const seen = a!.online.watching!;
    expect([seen.id, seen.health, seen.armor, seen.weapons.map((w) => w.id), seen.weapons[seen.current]!.mag]).toEqual([b!.id, 63, 40, pb.weapons.map((w) => w.id), pb.weapons[pb.current]!.mag]);
    expect(b!.online.watching).toBeNull();
    a!.events.length = 0;
    expect(match.chat.say(pa, 'come')).toBe(true);
  });
  it('renacer se pide al servidor', () => {
    const { run, play } = net();
    const { people: [a], match } = play(['Ana']);
    const p = match.player(a!.id)!;
    p.sinceHurt = 99;
    a!.send({ t: 'reborn' });
    run(0.3);
    expect([p.alive, p.deaths]).toEqual([true, 1]);
    p.sinceHurt = 99;
    a!.send({ t: 'reborn' });
    run(0.3);
    expect(p.deaths).toBe(1);
    expect(a!.events.some((e) => e.type === 'stuck' && e.why === 'soon')).toBe(true);
  });
  it('un mapa aleatorio es uno de los del juego, y cambia en la siguiente', () => {
    const { run, play } = net();
    const { people: [a], room } = play(['Ana'], { map: 'random', mode: 'tdm' });
    const first = a!.start.map.id;
    expect(first).not.toBe('random');
    room.match.time = 1e5;
    run(16);
    expect(a!.start.map.id).not.toBe(first);
  });
});
