import { PRESETS } from '@wts/render/skin';
import { idleInput, TICK, type GameEvent } from '@wts/sim';
import { describe, expect, it } from 'vitest';
import { OnlineMatch, PROTOCOL, type ClientMessage, type RoomSetup, type ServerMessage } from '../src';
import { Lobby, type Peer } from '../src/server';

const setup: RoomSetup = { mode: 'horde', map: 'lunar', level: 'easy', bots: 0, allies: 0, enemies: 0, coop: false, open: true, min: 1 };

function net() {
  const lobby = new Lobby();
  let now = 0;
  let wire: { at: number; run: () => void }[] = [];
  const later = (run: () => void) => wire.push({ at: now + 0.05, run });
  interface Browser {
    id: string;
    online: OnlineMatch;
    events: GameEvent[];
    use: boolean;
    send(m: ClientMessage): void;
  }
  const list: Browser[] = [];
  const browser = (name: string) => {
    const c = { id: '', events: [], use: false } as unknown as Browser;
    c.send = (m) => later(() => peer.receive(JSON.stringify(m)));
    const peer: Peer = lobby.connect((text) => later(() => {
      const m = JSON.parse(text) as ServerMessage;
      if (m.t === 'welcome') c.id = m.id;
      if (m.t === 'match') c.online = new OnlineMatch(m, c.id, name, (i) => c.send({ t: 'i', i }));
      if (m.t === 'join') c.online?.join(m.p);
      if (m.t === 'go') c.online?.begin();
      if (m.t === 's') c.events.push(...c.online.receive(m, now));
    }), () => {});
    c.send({ t: 'hello', v: PROTOCOL, name, skin: PRESETS[0]! });
    list.push(c);
    return c;
  };
  const run = (seconds: number) => {
    for (let t = 0; t < seconds; t += TICK) {
      now += TICK;
      const due = wire.filter((w) => w.at <= now);
      wire = wire.filter((w) => w.at > now);
      for (const w of due) w.run();
      lobby.step();
      for (const c of list) if (c.online) c.events.push(...c.online.tick({ ...idleInput(), use: c.use }), ...c.online.frame(now));
    }
  };
  const ready = (c: Browser) => c.send({ t: 'ready', loadout: { primary: 'rifle', secondary: 'pistol' } });
  const people = ['Ana', 'Leo'].map(browser);
  people[0]!.send({ t: 'create', setup });
  run(0.3);
  const room = [...lobby.rooms.values()][0]!;
  people[1]!.send({ t: 'join', code: room.code });
  run(0.3);
  people.forEach(ready);
  run(0.3);
  room.left = TICK;
  run(0.9);
  return { room, match: room.match, people, browser, ready, run };
}

describe('las puertas, en línea', () => {
  it('cerradas para todos al empezar; dos que pagan a la vez: se cobra a uno, y se abre para los dos', () => {
    const { match, people, run } = net();
    const gates = match.gates!;
    expect(gates.bits).toBe(0);
    for (const c of people) expect(c.online.match.gates!.bits).toBe(0);
    const { index, price } = gates.list[0]!;
    const at = gates.before(index)!;
    match.people.forEach((p) => Object.assign(p, { ...at, points: 5000, vx: 0, vz: 0 }));
    run(0.5);
    people.forEach((c) => (c.use = true));
    // It isn't opened here until the server says so.
    run(TICK);
    for (const c of people) expect(c.online.match.gates!.isOpen(index)).toBe(false);
    run(0.5);
    expect(gates.isOpen(index)).toBe(true);
    expect(match.people.map((p) => p.points).sort((a, b) => a - b)).toEqual([5000 - price, 5000]);
    for (const c of people) {
      expect(c.online.match.gates!.bits).toBe(1 << index);
      expect(c.online.match.gates!.shutters.filter((s) => s.gate === index).every((s) => s.open && s.box.gone)).toBe(true);
      expect(c.events.filter((e) => e.type === 'gate')).toHaveLength(1);
    }
  });

  it('quien entra a media partida ve las puertas como están, y si ya se compraron refuerzos', () => {
    const { room, match, browser, ready, run } = net();
    match.openGates(0b1010);
    match.horde!.sold = true;
    const c = browser('Eva');
    run(0.2);
    c.send({ t: 'join', code: room.code });
    run(0.3);
    ready(c);
    run(1);
    expect(c.online.match.horde).toMatchObject({ gates: 0b1010, sold: true });
    expect(c.online.match.gates!.bits).toBe(0b1010);
    expect(c.online.match.gates!.shutters.filter((s) => s.gate !== null).map((s) => s.open)).toEqual(match.gates!.shutters.filter((s) => s.gate !== null).map((s) => s.open));
  });
});
