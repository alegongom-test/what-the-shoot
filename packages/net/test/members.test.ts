import { DEFAULT_SKIN } from '@wts/render/skin';
import { idleInput, TICK } from '@wts/sim';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { PROTOCOL, type ClientMessage, type RoomSetup, type ServerMessage } from '../src';
import { Lobby, type Outcome } from '../src/server';

const setup: RoomSetup = { mode: 'ffa', map: 'office', level: 'easy', bots: 2, allies: 1, enemies: 1, coop: false, open: true, min: 1 };
let now = 0;
beforeEach(() => {
  now = 0;
  vi.spyOn(Date, 'now').mockImplementation(() => 1e12 + now * 1000);
});
afterEach(() => void vi.restoreAllMocks());

function lobby() {
  const outcomes: Outcome[] = [];
  const l = new Lobby({ members: true, who: (t) => (t.startsWith('pase-') ? { user: t.slice(5), name: `De ${t.slice(5)}` } : null), onOutcomes: (o) => outcomes.push(...o) });
  const run = (s: number) => {
    for (let i = 0; i < s / TICK; i++, now += TICK) l.step();
  };
  const person = (ticket?: string) => {
    const got: ServerMessage[] = [];
    const peer = l.connect((t) => got.push(JSON.parse(t) as ServerMessage), () => {});
    const send = (m: ClientMessage) => peer.receive(JSON.stringify(m));
    send({ t: 'hello', v: PROTOCOL, name: 'Impostor', skin: DEFAULT_SKIN, ...(ticket ? { ticket } : {}) });
    return { got, send, close: () => peer.close(), find: <T extends ServerMessage['t']>(t: T) => got.find((m) => m.t === t) as Extract<ServerMessage, { t: T }> | undefined };
  };
  return { outcomes, run, person };
}

it('sin pase no se entra, y con él se lleva el nombre de la cuenta', () => {
  const { person, run } = lobby();
  expect(person().find('error')?.fatal).toBe(true);
  expect(person('falso').find('welcome')).toBeUndefined();
  const ana = person('pase-ana');
  run(2);
  ana.send({ t: 'create', setup });
  expect(ana.find('wait')!.people[0]!.name).toBe('De ana');
});

it('quien se va a medias deja su resultado una sola vez', () => {
  const { person, run, outcomes } = lobby();
  const ana = person('pase-ana');
  run(2);
  ana.send({ t: 'create', setup });
  ana.send({ t: 'ready', loadout: { primary: 'rifle', secondary: 'pistol' } });
  run(11);
  ana.send({ t: 'i', i: [{ ...idleInput(), fire: true }] } as unknown as ClientMessage);
  run(30);
  ana.send({ t: 'leave' });
  ana.close();
  expect(outcomes).toHaveLength(1);
  expect(outcomes[0]).toMatchObject({ user: 'ana', name: 'De ana', report: { result: { mode: 'ffa', map: 'office', left: true, won: null, people: 1 } } });
  expect(outcomes[0]!.report.result.seconds).toBeGreaterThanOrEqual(20);
});

it('salir enseguida no cuenta como partida', () => {
  const { person, run, outcomes } = lobby();
  const ana = person('pase-ana');
  run(2);
  ana.send({ t: 'create', setup });
  ana.send({ t: 'ready', loadout: { primary: 'rifle', secondary: 'pistol' } });
  run(13);
  ana.send({ t: 'leave' });
  expect(outcomes).toHaveLength(0);
});
