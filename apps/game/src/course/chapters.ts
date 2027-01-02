import { ACADEMY } from '@wts/maps';
import { ARENA_LOOT, BUILDS, CRATE_PRICE, GIFTS, GRENADE, isProp, isWeapon, KNIFE, maxHealth, POWERS, weaponById, type GameEvent, type Loadout, type Player, type Vec3 } from '@wts/sim';
import type { Chapter, Mission, Spot, Stage } from './course';

/**
 * The lessons, in order. To teach something new, add a mission to the lesson it suits or a lesson of
 * its own: the list, the progress and the notice for those who had already finished come by themselves.
 * A test fails if some mode or some button of the game isn't taught anywhere (apps/game/test/course.test.ts).
 * Ids stay as they are once published: they're what each account has done.
 */
const flat = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.z - b.z);
/** Whether one is at a place. */
const near = (s: Stage, to: Vec3 | null | undefined, r = 1.3) => !!to && flat(s.me, to) < r && Math.abs(s.me.y - to.y) < 1.2;
/** (Some events share a shape: their type is one of several.) */
type Of<T extends GameEvent['type'], E = GameEvent> = E extends { type: infer U } ? (T extends U ? E : never) : never;
/** How many of some kind there have been in this step. */
const count = <T extends GameEvent['type']>(s: Stage, type: T, keep: (e: Of<T>) => boolean) => s.events.filter((e) => e.type === type && keep(e as Of<T>)).length;
const kills = (s: Stage, keep: (e: Of<'kill'>) => boolean = () => true) => count(s, 'kill', (e) => e.killer === s.me.id && e.victim !== s.me.id && keep(e));
const buys = (s: Stage, keep: (item: string) => boolean) => count(s, 'bought', (e) => e.player === s.me.id && keep(e.item)) > 0;
/** Enough points for something, without taking any away. */
const atLeast = (s: Stage, points: number) => (s.me.points = Math.max(s.me.points, points));
/** Somewhere to walk to, in front of the player if possible. */
function ahead(s: Stage, far: number): Vec3 {
  const { nav } = s.m.prepared;
  for (const off of [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.4, -2.4, 3.1]) {
    const a = s.me.yaw + off;
    const n = nav.nearest({ x: s.me.x - Math.sin(a) * far, y: s.me.y, z: s.me.z - Math.cos(a) * far }, 1.2);
    const at = n >= 0 ? nav.nodes[n]! : null;
    if (at && nav.straight(s.me, at) && !s.m.shut(at)) return { x: at.x, y: at.y, z: at.z };
  }
  return { x: s.me.x, y: s.me.y, z: s.me.z };
}
const closest = <T extends Vec3>(s: Stage, list: readonly T[]): T | null => list.reduce<T | null>((a, b) => (!a || flat(s.me, b) < flat(s.me, a) ? b : a), null);
const foes = (s: Stage) => s.m.players.filter((p) => p.alive && s.m.enemies(s.me, p));

/** Get to a place of the map. */
const reach = (id: string, title: string, text: string, to: Spot, keys: Mission['keys'] = [], r = 1.3): Mission => ({ id, title, text, keys, at: (s) => s.spot(to), check: (s) => near(s, s.spot(to), r) });

const KIT: Loadout = { primary: 'rifle', secondary: 'pistol', throwable: GRENADE, streaks: ['fire', 'drone', 'storm'] };
const A = ACADEMY;
const EAST = -90;

// ---------- against the undead ----------
const fighting = (s: Stage) => s.m.horde?.phase === 'fight';
/** Nobody comes until the mission wants, and nobody is lost for good. */
const calm = (s: Stage) => {
  const { m, me } = s;
  if (!fighting(s) && !s.mem.round) m.horde!.left = Math.max(m.horde!.left, 20);
  // (With both on the ground it would be over at once.)
  if (me.down > 0 || m.people.some((p) => p !== me && p.down > 0)) me.spare = true;
};
const round = (n: number, id: string, title: string, text: string): Mission => ({
  id, title, text, keys: ['fire', 'shop'],
  start: (s) => {
    s.mem.round = 1;
    s.m.brain!.begin(n);
  },
  check: (s) => count(s, 'cleared', () => true) > 0,
  skip: (s) => s.m.brain!.cutShort(),
});
const door = (s: Stage, name?: string) => {
  const g = s.m.gates;
  const list = (g?.list ?? []).filter((x) => !g!.isOpen(x.index) && (!name || x.name === name));
  return closest(s, list.map((x) => g!.before(x.index)).filter((p) => p !== null));
};
/** Opens a door for free: whoever skips it finds it open. */
const unlock = (s: Stage, name: string) => s.m.openGates(s.m.gates!.list.filter((g) => g.name === name).reduce((bits, g) => bits | (1 << g.index), s.m.gates!.bits));
const mate = (s: Stage): Player | undefined => s.m.people.find((p) => p.bot);

// ---------- hunger games ----------
/** Nobody is out for good, whoever it is, and the ring waits. */
const games = (s: Stage) => {
  const { host, people } = s.m;
  if (!host) return;
  host.paused = true;
  for (const p of people) {
    if (!p.alive) host.raise(p);
    // (Only those close by can be beaten, and only when that's what it's about.)
    p.protectedFor = p !== s.me && s.mem.prey && flat(s.me, p) < 50 ? 0 : 0.2;
  }
};
const lying = (s: Stage, kind: string) => closest(s, s.m.loot.filter((l) => l.kind === kind && !l.open));
/** A weapon on the ground, in front. */
function leave(s: Stage, weapon: string) {
  const { mag, reserve } = s.m.fresh(s.me, weapon);
  s.m.loot.push({ id: s.m.newId(), kind: 'weapon', weapon, mag, reserve, mods: [], yaw: 0, open: false, due: 0, ...ahead(s, 4) });
  s.m.lootAt++;
}

// ---------- hunt of the humans ----------
/** Nobody is out for good, missiles don't run out, and the place to be waits. */
const chased = (s: Stage) => {
  const { chaser, chase, people } = s.m;
  // (Until everybody has been given something to be.)
  if (!chaser || !chase || !chaser.late) return;
  chaser.held = true;
  if (chase.phase === 'open') chase.left = Math.max(chase.left, 300);
  for (const p of people) {
    if (!p.alive) chaser.raise(p);
    const prey = p !== s.me && !!s.mem.prey;
    p.protectedFor = prey ? 0 : 0.2;
    // Somebody to bring down has little left; the rest hold on.
    if (p.ride) p.ride.health = prey ? Math.min(p.ride.health, 100) : Math.max(p.ride.health, 250);
  }
  if (!s.me.ride) for (const w of s.me.weapons) w.reserve = Math.max(w.reserve, 2);
};
const hull = (s: Stage, kind: string) => s.m.people.find((p) => p.alive && p.ride?.kind === kind);
const struck = (s: Stage, kind: string) => count(s, 'hit', (e) => e.attacker === s.me.id && e.weapon === 'hull' && e.victim === s.m.chaser!.pilots[kind as 'heli']) > 0;
const middle = (s: Stage) => ({ x: s.m.chase!.zone.x, y: 0, z: s.m.chase!.zone.z });
const waiting: Mission['skip'] = (s) => void (s.m.chase!.left = 0);

// ---------- hide and seek ----------
const held = (s: Stage, most: number) => (s.m.hunt!.left = Math.max(s.m.hunt!.left, most));

export const CHAPTERS: readonly Chapter[] = [
  {
    id: 'steps', part: 'Lo básico', name: 'Primeros pasos', about: 'Moverte, saltar, agacharte y subir de planta por escaleras, escaleras de mano y ascensor.', minutes: 2, map: 'academy', mode: 'practice',
    bots: 0, loadout: KIT, start: { at: A.start, yaw: EAST },
    tips: ['Caer desde muy alto hace daño; caer al agua, mucho menos.', 'Si te quedas atrapado, en la pausa está «Renacer».', 'Las teclas se cambian en Ajustes.'],
    missions: [
      {
        id: 'look', title: 'Mira a tu alrededor', text: 'Da una vuelta con la vista. Si va muy rápido o muy lento, cambia la sensibilidad en Ajustes.', keys: ['look'],
        check: (s) => {
          const was = s.mem.yaw ?? s.me.yaw;
          s.mem.yaw = s.me.yaw;
          s.mem.seen = (s.mem.seen ?? 0) + Math.abs(Math.atan2(Math.sin(s.me.yaw - was), Math.cos(s.me.yaw - was)));
          return s.mem.seen > 4.5;
        },
      },
      reach('walk', 'Camina hasta la marca', 'La marca amarilla dice adónde ir y a cuántos metros está.', A.walk, ['move']),
      {
        id: 'sprint', title: 'Corre', text: 'Llegas antes, pero corriendo no se puede disparar.', keys: ['move', 'sprint'], at: (s) => s.spot(A.sprint),
        check: (s) => {
          if (s.me.sprinting) s.mem.run = (s.mem.run ?? 0) + s.dt;
          return (s.mem.run ?? 0) > 1;
        },
      },
      reach('jump', 'Salta el murete', 'Acércate y salta hacia delante. Así se pasan vallas y se sube a las cajas.', A.jump, ['jump']),
      reach('crouch', 'Pasa agachado', 'El hueco es bajo. Agachado también apuntas mejor y haces menos ruido.', A.crouch, ['crouch']),
      reach('stairs', 'Sube a la primera planta', 'Por la escalera de la sala siguiente. En las escaleras puedes atravesar a los demás jugadores.', A.stairs, [], 1.6),
      {
        ...reach('ladder', 'Sube por la escalera de mano', 'Sal a la terraza y camina hacia la escalera: se sube sola. Hacia atrás se baja, y con saltar te sueltas.', A.ladder, [['move', 'Subir'], ['jump', 'Soltarse']]),
      },
      {
        id: 'lift', title: 'Baja en ascensor', text: 'Llámalo, entra del todo y elige la planta baja. Cada pulsación pasa a la siguiente planta.', keys: [['use', 'Llamar y elegir planta']],
        at: (s) => (s.m.liftBy(s.me)?.inside ? null : s.spot(A.lift)),
        check: (s) => s.me.y < 0.4 && !!s.m.liftBy(s.me)?.inside,
      },
    ],
  },
  {
    id: 'weapons', part: 'Lo básico', name: 'Galería de tiro', about: 'Disparar, apuntar, recargar, cambiar de arma, granadas, cuchillo y lo que se recoge del suelo.', minutes: 3, map: 'academy', mode: 'practice',
    bots: A.dummies.length, loadout: KIT, start: { at: A.gallery, yaw: EAST }, dummies: A.dummies,
    tips: ['La vida vuelve sola si pasas seis segundos sin recibir daño.', 'En el menú eliges armas, accesorios y qué granada llevas.', 'En el modo Práctica puedes probarlo todo gratis.'],
    missions: [
      { id: 'fire', title: 'Derriba un maniquí', text: 'Ponle la cruz encima y dispara. En ráfagas cortas se desvía menos.', keys: ['fire'], at: (s) => s.spot(A.dummies[0]), check: (s) => kills(s) },
      { id: 'ads', title: 'Acierta apuntando', text: 'Con el arma a la altura de los ojos se acierta mucho más lejos, aunque andas más despacio.', keys: ['ads', 'fire'], need: 3, at: (s) => s.spot(A.dummies[1]), check: (s) => count(s, 'hit', (e) => e.attacker === s.me.id && s.me.ads > 0.7) },
      { id: 'head', title: 'Dispara a la cabeza', text: 'Hace mucho más daño. Lo verás en la marca del acierto.', keys: ['ads', 'fire'], at: (s) => s.spot(A.dummies[0]), check: (s) => count(s, 'hit', (e) => e.attacker === s.me.id && e.head) },
      {
        id: 'reload', title: 'Recarga', text: 'Hazlo a cubierto: mientras recargas no disparas.', keys: ['reload'],
        start: (s) => {
          const { state } = s.m.weapon(s.me);
          state.mag = Math.min(state.mag, 4);
        },
        check: (s) => count(s, 'reload', (e) => e.player === s.me.id),
      },
      { id: 'swap', title: 'Saca la pistola y vuelve al fusil', text: 'Si te quedas sin balas en mitad de un tiroteo, cambiar es más rápido que recargar.', keys: ['weapon2', 'weapon1', 'next', 'prev'], need: 2, check: (s) => count(s, 'swap', (e) => e.player === s.me.id) },
      { id: 'grenade', title: 'Alcanza a alguien con una granada', text: 'Apunta un poco por encima de los dos del fondo: bota y explota a los pocos segundos.', keys: ['grenade'], at: (s) => s.spot(A.dummies[3]), check: (s) => count(s, 'hit', (e) => e.attacker === s.me.id && e.victim !== s.me.id && e.weapon === GRENADE) },
      { id: 'knife', title: 'Usa el cuchillo', text: 'Acércate a un maniquí y derríbalo. No gasta balas, pero hay que estar al lado.', keys: ['knife'], at: (s) => s.spot(A.dummies[0]), check: (s) => kills(s, (e) => e.weapon === KNIFE) },
      { id: 'pickup', title: 'Recoge la escopeta', text: 'Pasa por encima. Las armas del suelo van al tercer hueco y vuelven a salir al rato.', at: (s) => s.spot(A.weapon), check: (s) => count(s, 'pickup', (e) => e.player === s.me.id && e.kind === 'weapon') > 0 || s.me.weapons.length > 2, skip: (s) => void (s.me.weapons[2] = s.m.fresh(s.me, 'shotgun')) },
      { id: 'third', title: 'Derriba a alguien con ella', text: 'De cerca es definitiva; de lejos casi no hace daño.', keys: ['weapon3', 'next', 'fire'], at: (s) => s.spot(A.dummies[0]), check: (s) => kills(s, (e) => e.weapon === 'shotgun') },
      {
        id: 'heal', title: 'Coge el botiquín y el chaleco', text: 'Estás herido. El botiquín cura al momento, y el chaleco para la mitad de cada golpe.', need: 2, at: (s) => s.spot(s.mem.health ? A.armor : A.health),
        start: (s) => Object.assign(s.me, { health: 35, armor: 0, sinceHurt: 0 }),
        check: (s) => {
          const got = (kind: 'health' | 'armor') => !s.mem[kind] && count(s, 'pickup', (e) => e.player === s.me.id && e.kind === kind) > 0 && !!(s.mem[kind] = 1);
          // (It would heal by itself while one looks for it.)
          if (!s.mem.health && !got('health')) s.me.health = Math.min(s.me.health, 60);
          else if (s.mem.health === 1 && !s.mem.told) {
            s.mem.told = 1;
            return 1;
          }
          return got('armor');
        },
      },
    ],
  },
  {
    id: 'rivals', part: 'Contra otros', name: 'Todos contra todos', about: 'Tu primera partida contra bots: bajas, marcador, mensajes, recompensas y cómo volver con otra arma.', minutes: 4, map: 'warehouse', mode: 'ffa', bots: 4, level: 'easy',
    tips: ['Con 3, 5 y 8 bajas seguidas sin caer ganas una recompensa. Las eliges en el menú.', 'Al volver tienes un momento de protección: se acaba si disparas.'],
    missions: [
      { id: 'kills', title: 'Consigue dos bajas', text: 'Aquí disparan de verdad. Si caes, vuelves a los pocos segundos con las armas que elijas.', keys: ['fire', 'ads'], need: 2, check: (s) => kills(s) },
      { id: 'board', title: 'Mira el marcador', text: 'Mantenlo pulsado para ver quién va ganando.', keys: ['scoreboard', ['roster', 'Lista de jugadores']], unless: (ui) => ui.touch, check: (s) => (s.mem.seen = (s.mem.seen ?? 0) + (s.ui.board ? s.dt : 0)) > 0.4 },
      { id: 'say', title: 'Di algo a los demás', text: 'Abre los mensajes rápidos y elige uno.', keys: ['chat'], unless: (ui) => !ui.chat, check: (s) => count(s, 'say', (e) => e.player === s.me.id) },
      { id: 'power', title: 'Usa una recompensa', text: 'Te regalamos un dron que busca rivales. Normalmente se ganan con bajas seguidas sin caer.', keys: ['power'], start: (s) => void (s.me.bank.includes('drone') || s.me.bank.push('drone')), check: (s) => count(s, 'power', (e) => e.player === s.me.id) },
      {
        id: 'equip', title: 'Cambia de arma', text: 'Abre la pausa y elige otra arma principal. La llevarás la próxima vez que aparezcas.', keys: ['pause'],
        start: (s) => void (s.mem.was = index(s.me.loadout.primary)),
        check: (s) => index(s.me.loadout.primary) !== s.mem.was,
      },
      { id: 'reborn', title: 'Renace', text: 'En la pausa, pulsa «Renacer» y confírmalo. Cuenta como una muerte, y te saca de cualquier sitio en el que te quedes atrapado.', keys: ['pause'], check: (s) => count(s, 'kill', (e) => e.victim === s.me.id) > 0 },
      { id: 'again', title: 'Estrena el arma nueva', text: 'Una baja más y lección superada.', keys: ['fire'], check: (s) => kills(s) },
    ],
  },
  {
    id: 'teams', part: 'Contra otros', name: 'Duelo por equipos', about: 'Azules contra rojos: todas las bajas suman para el equipo.', minutes: 2, map: 'hamlet', mode: 'tdm', allies: 4, enemies: 3, level: 'easy',
    tips: ['Tus disparos no hieren a los tuyos.', 'Ayudar a una baja también cuenta: es una asistencia.'],
    missions: [
      { id: 'join', title: 'Ve con un compañero', text: 'Los tuyos llevan su nombre encima, en azul. Juntos se gana más.', keys: ['move', 'sprint'], at: (s) => closest(s, s.m.people.filter((p) => p !== s.me && p.alive && p.team === s.me.team)), check: (s) => s.m.people.some((p) => p !== s.me && p.alive && p.team === s.me.team && near(s, p, 4)) },
      { id: 'kill', title: 'Elimina a un rival', text: 'Los rojos. En La Aldea hay pasos por los tejados y una buhardilla para francotiradores.', keys: ['fire', 'ads'], at: (s) => (s.time > 20 ? closest(s, foes(s)) : null), check: (s) => kills(s) },
      { id: 'score', title: 'Que tu equipo llegue a cinco', text: 'Cuentan las bajas de todos. Mira los dos números de arriba.', check: (s) => s.m.teamScore[s.me.team!] >= 5 },
    ],
  },
  {
    id: 'zone', part: 'Contra otros', name: 'Zona caliente', about: 'Dos equipos y un círculo que hay que ocupar.', minutes: 2, map: 'park', mode: 'zone', allies: 3, enemies: 3, level: 'easy',
    tips: ['La zona cambia de sitio cada minuto: ve hacia la siguiente antes de que acabe.', 'Con alguien de cada equipo dentro, nadie suma.'],
    missions: [
      { id: 'enter', title: 'Entra en la zona', text: 'Sigue la marca hasta el círculo.', keys: ['move', 'sprint'], at: (s) => s.m.zone, check: (s) => inZone(s) },
      { id: 'hold', title: 'Consigue diez puntos', text: 'Uno por segundo mientras solo haya gente de tu equipo. Agáchate tras algo sin salir del círculo.', keys: ['crouch'], at: (s) => (inZone(s) ? null : s.m.zone), need: 10, start: (s) => void (s.mem.score = s.m.teamScore[s.me.team!]), check: (s) => {
        const was = s.mem.score!;
        s.mem.score = s.m.teamScore[s.me.team!];
        return s.mem.score - was;
      } },
      { id: 'kill', title: 'Echa a un rival', text: 'Vendrán a quitártela.', keys: ['fire'], at: (s) => (s.time > 20 ? closest(s, foes(s)) : null), check: (s) => kills(s) },
    ],
  },
  {
    id: 'race', part: 'Contra otros', name: 'Carrera de armas', about: 'Cada baja te da el arma siguiente: gana quien pase por todas.', minutes: 2, map: 'house', mode: 'gungame', bots: 4, level: 'easy',
    tips: ['Solo cuenta la baja con el arma que te toca.', 'Si te matas tú, bajas un arma.'],
    always: slowly,
    missions: [
      { id: 'first', title: 'Consigue una baja', text: 'No eliges el arma: la pone la carrera.', keys: ['fire'], at: (s) => (s.time > 15 ? closest(s, foes(s)) : null), check: (s) => s.me.score >= 1, skip: (s) => climb(s, 1) },
      { id: 'third', title: 'Llega a la tercera arma', text: 'Cada una se usa de una manera: con unas conviene acercarse y con otras no.', keys: ['fire', 'ads', 'reload'], at: (s) => (s.time > 15 ? closest(s, foes(s)) : null), check: (s) => s.me.score >= 2 },
    ],
  },
  {
    id: 'crazy', part: 'Contra otros', name: 'Carrera loca', about: 'La misma carrera con las armas locas: congelan, hacen bailar, encogen…', minutes: 2, map: 'office', mode: 'madgame', bots: 4, level: 'easy',
    tips: ['Al recibir un arma loca, el aviso cuenta lo que hace.', 'Contra los no muertos también se consiguen, en la tienda o en el baúl.'],
    always: slowly,
    missions: [
      { id: 'hit', title: 'Alcanza a alguien con un arma loca', text: 'Lee el aviso: no todas hacen daño a la primera.', keys: ['fire'], at: (s) => (s.time > 12 ? closest(s, foes(s)) : null), check: (s) => count(s, 'hit', (e) => e.attacker === s.me.id && e.victim !== s.me.id) },
      { id: 'kill', title: 'Consigue una baja con ella', text: 'Y pasas a la siguiente.', keys: ['fire', 'reload'], at: (s) => (s.time > 12 ? closest(s, foes(s)) : null), check: (s) => s.me.score >= 1 },
    ],
  },
  {
    id: 'games', part: 'Contra otros', name: 'Juegos del hambre', about: 'Empiezas con una pistola y una sola vida: buscar cofres, cambiar de arma, seguir el anillo y las entregas.', minutes: 4, map: 'arena', mode: 'arena', bots: 4, level: 'easy',
    tips: ['Cada partida los cofres están en otros sitios, y casi todos bajo techo.', 'Sin botiquín, la vida solo se recupera hasta la mitad.', 'Quien cae deja en el suelo lo que llevaba.'],
    always: games,
    missions: [
      { id: 'wait', title: 'Espera la salida', text: 'Nadie se mueve hasta que acabe la cuenta. Después empieza una tregua de veinte segundos.', check: (s) => s.m.arena!.phase !== 'ready', skip: (s) => void (s.m.arena!.left = 0) },
      {
        id: 'arm', title: 'Coge el arma del centro', text: 'Es igual para todos y solo está diez segundos. Ahí te pueden dar, con la mitad de daño. Fuera, nadie puede hacerte nada hasta que acabe la tregua.', keys: ['move', 'sprint'],
        at: (s) => lying(s, 'offer'), check: (s) => s.me.weapons.length > 1,
      },
      { id: 'chest', start: (s) => s.m.host?.withdraw(), title: 'Abre un cofre', text: 'Da siempre un arma y dos cosas más. En las partidas hay cuarenta repartidos.', keys: ['use', 'sprint'], at: (s) => lying(s, 'chest'), check: (s) => count(s, 'open', (e) => e.player === s.me.id) },
      {
        id: 'swap', title: 'Cambia la pistola por el fusil', text: 'Con los tres huecos llenos, mira el arma del suelo y pulsa usar: se queda allí la que tengas en la mano.', keys: ['use', 'weapon1'],
        start: (s) => {
          s.m.give(s.me, [ARENA_LOOT.basic, 'smg', 'shotgun']);
          leave(s, 'rifle');
        },
        at: (s) => closest(s, s.m.loot.filter((l) => l.weapon === 'rifle')), check: (s) => s.me.weapons.some((w) => w.id === 'rifle'),
        skip: (s) => s.m.give(s.me, ['rifle', 'smg', 'shotgun']),
      },
      {
        id: 'ring', title: 'Entra en la zona segura', text: 'El anillo se cierra por partes. Fuera de él se pierde vida, y cada vez más. Mira el mapa pequeño.', keys: ['sprint'],
        start: (s) => {
          const r = s.m.arena!.whole.r * 0.34;
          const { spots } = s.m.prepared;
          const off = (p: Vec3) => Math.abs(flat(p, s.me) - r - 18) + Math.abs(p.y) * 9;
          s.m.host!.send(spots.reduce((a, b) => (off(b) < off(a) ? b : a)));
        },
        at: (s) => s.m.arena!.next && { ...s.m.arena!.next, y: 0 },
        check: (s) => flat(s.me, { ...(s.m.arena!.closing ? s.m.arena!.next! : s.m.arena!.ring), y: 0 }) < s.m.arena!.whole.r * 0.34 - 2,
      },
      {
        id: 'supply', title: 'Abre la entrega', text: 'Cae del cielo dos veces por partida, con lo mejor que hay. Todo el mundo la ve: cuidado.', keys: ['use'],
        at: (s) => lying(s, 'prize'),
        check: (s) => {
          if (!lying(s, 'prize')) s.m.host!.supply();
          return count(s, 'open', (e) => e.player === s.me.id && !!e.prize);
        },
      },
      {
        id: 'kill', title: 'Elimina a un rival', text: 'En una partida gana el último en pie. Aquí no te pueden eliminar.', keys: ['fire', 'ads'],
        start: (s) => void (s.mem.prey = 1), at: (s) => closest(s, foes(s)), check: (s) => kills(s),
      },
    ],
  },
  {
    id: 'prey', part: 'Contra otros', name: 'Caza del humano: a pie', about: 'Te buscan desde el aire y desde un todoterreno: seguir la zona, taparte con humo y usar cada misil contra lo suyo.', minutes: 4, map: 'valley', mode: 'chase', bots: 4, level: 'easy', seat: 'ground',
    tips: ['En una partida solo hay tres misiles de cada y un cargador de pistola.', 'Cuatro misiles derriban cualquiera de los dos. La pistola hiere al cazador, no a su vehículo.', 'Bajo los árboles y los techos no se te ve desde arriba.'],
    always: chased,
    missions: [
      { id: 'wait', title: 'Busca un escondite', text: 'Tienes doce segundos antes de que puedan hacerte daño. Después, una sola vida.', check: (s) => s.m.chase!.phase === 'open', skip: waiting },
      { id: 'zone', title: 'Ve a la zona', text: 'Cambia de sitio cada minuto y medio. Fuera, a los 5 segundos te ven los cazadores y a los 10 pierdes vida.', keys: ['move', 'sprint'], start: (s) => s.m.chaser!.send(s.me, 30, 50), at: middle, check: (s) => s.m.chaser!.inZone(s.me) },
      { id: 'smoke', title: 'Tira la granada de humo', text: 'Solo llevas una. Dentro del humo no te ven ni pueden apuntarte: guárdala para cambiar de zona.', keys: ['grenade'], start: (s) => void (s.me.grenades = Math.max(1, s.me.grenades)), check: (s) => s.m.gadgets.some((g) => g.kind === 'smoke' && g.owner === s.me.id) },
      { id: 'heli', title: 'Dale al helicóptero', text: 'Con el antiaéreo, apunta hasta que lo fije y dispara. El piloto recibe un aviso y puede esquivarlo.', keys: ['weapon1', 'ads', 'fire'], at: (s) => hull(s, 'heli'), check: (s) => struck(s, 'heli') },
      { id: 'jeep', title: 'Dale al todoterreno', text: 'El antivehículos va recto: dispara un poco por delante. Cada misil hace poco daño a lo que no es lo suyo.', keys: ['weapon2', 'fire'], at: (s) => hull(s, 'jeep'), check: (s) => struck(s, 'jeep') },
      { id: 'down', title: 'Derriba a un cazador', text: 'Les queda un misil de vida. Ganáis si caen los dos, o si alguien aguanta diez minutos.', keys: ['fire'], start: (s) => void (s.mem.prey = 1), at: (s) => closest(s, foes(s)), check: (s) => kills(s) },
    ],
  },
  {
    id: 'hunter', part: 'Contra otros', name: 'Caza del humano: cazador', about: 'Pilotar el helicóptero, frenarlo para disparar, curarte con cada acierto y conducir el todoterreno.', minutes: 4, map: 'quarry', mode: 'chase', bots: 3, level: 'easy', seat: 'heli',
    tips: ['Si caes tú, cae tu vehículo, y al revés. El otro cazador sigue.', 'Cuando suene el aviso de misil, crúzate y cambia de altura.', 'Quien pasa mucho rato fuera de la zona te sale marcado en rojo.'],
    always: chased,
    missions: [
      { id: 'wait', title: 'Espera a que se escondan', text: 'Ya puedes ir acercándote. Una vez dentro del mapa no se puede salir.', keys: ['move', 'look'], check: (s) => s.m.chase!.phase === 'open', skip: waiting },
      { id: 'enter', title: 'Vuela hasta la zona', text: 'El helicóptero va hacia donde mires y gira solo, para que siempre tengas el lado libre.', keys: ['move', 'look'], at: middle, check: (s) => s.m.chaser!.inZone(s.me) },
      {
        id: 'height', title: 'Sube y baja', text: 'Abajo apuntas mejor, pero te dan antes. No se puede pasar de cierta altura.', keys: [['jump', 'Subir'], ['crouch', 'Bajar']],
        start: (s) => void (s.mem.y = s.me.y),
        check: (s) => {
          // So much up and so much down, in any order.
          const d = s.me.y - s.mem.y!;
          s.mem.y = s.me.y;
          s.mem.up = (s.mem.up ?? 0) + Math.max(0, d);
          s.mem.down = (s.mem.down ?? 0) + Math.max(0, -d);
          return s.mem.up > 2 && s.mem.down > 2;
        },
      },
      { id: 'still', title: 'Apunta hasta quedarte quieto', text: 'Al apuntar, el helicóptero frena poco a poco. Así se acierta, pero también eres un blanco fácil.', keys: ['ads'], check: (s) => s.me.ads > 0.95 && Math.hypot(s.me.vx, s.me.vy, s.me.vz) < 0.6 },
      { id: 'hit', title: 'Acierta a alguien', text: 'Una bala por cargador. Cada acierto te cura a ti y a tu vehículo, y una baja, el doble.', keys: ['ads', 'fire'], start: (s) => void (s.mem.prey = 1), at: (s) => closest(s, foes(s)), check: (s) => count(s, 'hit', (e) => e.attacker === s.me.id && e.weapon === 'montero') },
      { id: 'drive', title: 'Conduce el todoterreno', text: 'Ahora llevas el otro vehículo. Va hacia donde mires, y marcha atrás si le pides lo contrario.', keys: ['move', 'look'], start: (s) => {
        s.m.chaser!.hand(s.me, 'jeep');
        s.m.chaser!.send(s.me, 30, 55);
      }, at: middle, check: (s) => s.m.chaser!.inZone(s.me) },
      { id: 'kill', title: 'Elimina a alguien', text: 'Se dispara en marcha, con menos puntería. Atropellar hace daño, pero no basta para eliminar.', keys: ['fire', 'move'], start: (s) => void (s.mem.prey = 1), at: (s) => closest(s, foes(s)), check: (s) => kills(s) },
    ],
  },
  {
    id: 'undead', part: 'No muertos', name: 'Las rondas', about: 'Gastar los puntos, abrir puertas, barricadas, torretas, levantar a un compañero y pedir refuerzos.', minutes: 7, map: 'village', mode: 'horde', allies: 1, level: 'normal',
    tips: ['Cada cinco rondas viene un jefe.', 'Los no muertos no suben por las escaleras de mano, pero alcanzan a quien esté cerca.', 'Si caes, tienes veinte segundos para que alguien te levante.'],
    always: calm,
    missions: [
      { id: 'shop', title: 'Compra un arma', text: 'Empiezas con poco. En la tienda se gastan los puntos, que salen de herir y eliminar no muertos.', keys: ['shop'], start: (s) => void atLeast(s, 1600), check: (s) => buys(s, (i) => i.startsWith('w:')) },
      round(1, 'round', 'Sobrevive a la primera ronda', 'Ya vienen. Retrocede mientras disparas y no dejes que te rodeen.'),
      { id: 'stock', title: 'Repón munición, chaleco o granadas', text: 'Entre rondas hay un descanso para comprar. Aquí esperan a que acabes.', keys: ['shop'], start: (s) => {
        atLeast(s, 1000);
        // (There's always something to fill up.)
        s.me.armor = 0;
      }, check: (s) => buys(s, (i) => ['ammo', 'armor', 'nades'].includes(i)) },
      { id: 'door', title: 'Abre la casa pequeña', text: 'Las puertas cerradas se pagan, y quedan abiertas para todos hasta el final.', keys: ['use'], start: (s) => void atLeast(s, 1000), at: (s) => door(s, 'Casa pequeña'), check: (s) => count(s, 'gate', () => true) > 0 || !door(s, 'Casa pequeña'), skip: (s) => unlock(s, 'Casa pequeña') },
      { id: 'ask', title: 'Pide a tu compañero que abra otra', text: 'Un bot con puntos va y la paga. Solo lo hacen en los descansos.', keys: ['gate'], start: (s) => {
        const p = mate(s);
        if (p) p.points = Math.max(p.points, 3000);
      }, check: (s) => count(s, 'say', (e) => e.player === s.me.id && e.phrase === 'gate') },
      { id: 'wall', title: 'Levanta una barricada', text: 'Está en la tienda y sale delante de ti. Se dispara a través, y a ellos los frena. Mejor en una puerta.', keys: ['shop'], start: (s) => void atLeast(s, 1000), check: (s) => buys(s, (i) => i === 'wall') },
      { id: 'sell', title: 'Quítala', text: 'Mírala de cerca y pulsa usar: te devuelve parte de los puntos. Si es de otra persona, se lo pides.', keys: ['use'], start: (s) => {
        // (Whoever skipped the one before has none.)
        if (!s.m.walls.some((w) => w.owner === s.me.id)) s.m.raiseWall(s.me);
      }, at: (s) => closest(s, s.m.walls.filter((w) => w.owner === s.me.id)), check: (s) => count(s, 'sold', (e) => e.player === s.me.id) > 0 || !s.m.walls.some((w) => w.owner === s.me.id) },
      { id: 'turret', title: 'Monta una torreta', text: 'Dispara sola. Cada tipo sirve para algo, y todas se gastan con el uso.', keys: ['shop'], start: (s) => void atLeast(s, 2600), check: (s) => buys(s, (i) => i !== 'wall' && BUILDS.some((b) => b.id === i)) },
      { id: 'drop', title: 'Coge la mejora', text: 'A veces sueltan una al caer: pasa por encima. Dura poco y vale para todos.', start: (s) => void s.m.horde!.drops.push({ id: s.m.newId(), kind: 'gold', left: 600, ...ahead(s, 5) }), at: (s) => s.m.horde!.drops[0], check: (s) => count(s, 'boost', () => true) },
      {
        id: 'revive', title: 'Levanta a tu compañero', text: 'Ha caído. Quédate a su lado unos segundos.', at: mate,
        start: (s) => {
          const p = mate(s);
          if (p?.alive && p.down <= 0) s.m.brain!.fall(p, null);
        },
        check: (s) => {
          const p = mate(s);
          if (p && p.down > 0) p.down = Math.max(p.down, 15);
          return !p || (p.alive && p.down <= 0);
        },
        skip: (s) => {
          const p = mate(s);
          if (p) Object.assign(p, { down: 0, helped: 0, health: p.base });
        },
      },
      { id: 'depot', title: 'Abre el taller de los refuerzos', text: 'Es la puerta más cara, porque dentro está el baúl.', keys: ['use'], start: (s) => void atLeast(s, 2000), at: (s) => door(s, 'Refuerzos'), check: (s) => !door(s, 'Refuerzos'), skip: (s) => unlock(s, 'Refuerzos') },
      { id: 'aid', title: 'Pide refuerzos en el baúl', text: 'Un dron o un minitanque que conduces tú, o dos soldados. Una compra por ronda.', keys: ['use'], start: (s) => {
        atLeast(s, Math.max(...GIFTS.map((g) => g.price)));
        s.m.horde!.sold = false;
      }, at: (s) => s.m.depot, check: (s) => buys(s, (i) => i.startsWith('d:')) },
      round(2, 'second', 'Supera la segunda ronda', 'Con todo lo que tienes ahora será más fácil. Quédate cerca de tu compañero.'),
    ],
  },
  {
    id: 'bosses', part: 'No muertos', name: 'Solo jefes', about: 'Mejoras, el baúl de las armas locas y un jefe, con la gravedad de la Luna.', minutes: 3, map: 'lunar', mode: 'bosses', allies: 2, level: 'normal',
    tips: ['El jefe de esta lección tiene menos vida de lo normal.', 'Cada jefe tiene su truco: lo cuenta el aviso del principio.'],
    always: (s) => {
      calm(s);
      for (const p of s.m.players) if (p.foe && p.alive && p.foe.max > 0 && !(s.mem[p.id] ??= 0) && p.health > p.foe.max * 0.5) p.health = p.foe.max * 0.5;
    },
    missions: [
      { id: 'power', title: 'Compra una mejora', text: 'Más vida, recargar antes, un tercer hueco… Están en la tienda y duran hasta el final.', keys: ['shop'], start: (s) => void atLeast(s, 2600), check: (s) => buys(s, (i) => POWERS.some((p) => p.id === i)) },
      { id: 'crate', title: 'Abre el baúl', text: 'Aparece en algunos descansos, con un arma loca dentro por mucho menos que en la tienda.', keys: ['use'], start: (s) => {
        atLeast(s, CRATE_PRICE + 200);
        s.m.horde!.crate = { weapon: 'calambrazo', ...ahead(s, 7) };
      }, at: (s) => s.m.horde!.crate, check: (s) => buys(s, (i) => i === 'x:crate') || !s.m.horde!.crate },
      round(1, 'boss', 'Acaba con el jefe', 'Muévete y dispárale a la cabeza. En la Luna se salta muy alto: aprovéchalo.'),
    ],
  },
  {
    id: 'hide', part: 'Objetos', name: 'Esconderse', about: 'Convertirte en un objeto, quedarte quieto, silbar y cambiar de forma.', minutes: 3, map: 'market', mode: 'props', role: 'prop', bots: 1, level: 'easy',
    tips: ['Cuanto más pequeño el objeto, menos vida tienes.', 'Gana quien aguante hasta el final sin que lo encuentren; en las partidas, a quien encuentran le toca buscar.'],
    // Nobody is found in a lesson, and it lasts as long as one needs.
    always: (s) => {
      if (isProp(s.me)) Object.assign(s.me, { health: maxHealth(s.me), protectedFor: 0.2 });
      held(s, s.m.hunt!.phase === 'hunt' ? 90 : s.mem.hunt ? 0 : 20);
    },
    missions: [
      { id: 'copy', title: 'Copia un objeto', text: 'Apunta a uno de los que te rodean y conviértete en él. Mejor si hay más iguales cerca.', keys: [['fire', 'Copiar']], at: (s) => (s.time > 12 ? closest(s, s.m.world.things.filter((t) => t.hides && Math.abs(t.y - s.me.y) < 2)) : null), check: (s) => !!s.me.form, skip: (s) => void (s.m.hunt!.left = 0) },
      { id: 'still', title: 'Quédate quieto', text: 'Busca un sitio donde no llames la atención. Quieto te alineas con la pared y pareces de verdad.', keys: [['crouch', 'Quedarse quieto']], check: (s) => !!s.me.form?.fixed },
      { id: 'turn', title: 'Gírate', text: 'Ya quieto, pulsa otra vez para dar un cuarto de vuelta. Si te mueves, tendrás que volver a colocarte.', keys: [['crouch', 'Girar']], check: (s) => {
        const pressed = s.me.input.crouch && !s.mem.down && !!s.mem.fixed;
        s.mem.down = Number(s.me.input.crouch);
        s.mem.fixed = Number(!!s.me.form?.fixed);
        return pressed;
      } },
      {
        id: 'whistle', title: 'Silba', text: 'Ya te buscan. Cada 45 segundos silbas sin querer; si lo haces tú con alguien cerca, ganas puntos.', keys: [['grenade', 'Silbar']],
        start: (s) => {
          s.mem.hunt = 1;
          s.m.hunt!.left = Math.min(s.m.hunt!.left, 0.3);
        },
        check: (s) => count(s, 'whistle', (e) => e.player === s.me.id && !e.forced),
      },
      { id: 'knock', title: 'Da un golpe', text: 'Hace poco daño, pero asusta. Solo alcanza a quien esté al lado.', keys: [['fire', 'Golpear']], check: (s) => count(s, 'blow', (e) => e.player === s.me.id) },
      { id: 'swap', title: 'Cambia de forma', text: 'Durante la búsqueda puedes cambiar una vez, y solo por algo que tengas muy cerca.', keys: [['reload', 'Cambiar']], start: (s) => void (s.me.swaps = Math.max(1, s.me.swaps)), at: (s) => closest(s, s.m.world.things.filter((t) => t.hides && t.kind !== s.me.form?.thing.kind && Math.abs(t.y - s.me.y) < 1.5)), check: (s) => count(s, 'morph', (e) => e.player === s.me.id) },
      { id: 'last', title: 'Aguanta quince segundos', text: 'Quieto y callado. En el tutorial no te pueden eliminar.', need: 15, check: (s) => {
        const was = Math.floor(s.time - s.dt);
        return Math.floor(s.time) - was;
      } },
    ],
  },
  {
    id: 'seek', part: 'Objetos', name: 'Buscar', about: 'Encontrar a los que se han convertido en objetos sin malgastar balas.', minutes: 3, map: 'house', mode: 'props', role: 'hunter', bots: 2, level: 'easy',
    tips: ['El último que queda se señala cada veinte segundos.', 'Fíjate en lo que no cuadra: dos iguales muy juntos, algo en mitad del paso…'],
    always: (s) => {
      const h = s.m.hunt!;
      if (h.phase === 'choose') h.left = Math.min(h.left, 12);
      else if (h.phase === 'hunt') held(s, 90);
      if (s.me.health < 50) s.me.health = 100;
    },
    missions: [
      { id: 'wait', title: 'Espera a que se escondan', text: 'Mientras eligen objeto no ves ni oyes nada.', check: (s) => s.m.hunt!.phase !== 'choose', skip: (s) => void (s.m.hunt!.left = 0) },
      { id: 'find', title: 'Encuentra a uno', text: 'Dispara a lo que te parezca raro: cada fallo te quita vida y cada acierto te la devuelve. Escucha los silbidos.', keys: ['fire', 'knife'], at: (s) => hint(s, 35), check: (s) => kills(s) },
      { id: 'all', title: 'Encuentra al que queda', text: 'Cuando solo queda uno, de vez en cuando se ve por dónde está.', keys: ['fire'], at: (s) => hint(s, 35), check: (s) => s.m.hunt!.phase === 'reveal' || !s.m.people.some((p) => isProp(p) && p.alive) },
    ],
  },
  {
    id: 'workshop', part: 'Para terminar', name: 'El taller', about: 'Romper paredes y arreglarlas, empujar cosas, probar armas locas y pilotar.', minutes: 4, map: 'academy', mode: 'practice', bots: 0, loadout: KIT, rules: { breaks: 2 }, start: { at: A.workshop, yaw: EAST },
    tips: ['La destrucción se activa en «Modificadores», antes de empezar.', 'En el editor de mapas puedes hacer los tuyos.', 'Para jugar con amigos, crea una sala en «Jugar online» y pásales el código.'],
    missions: [
      { id: 'push', title: 'Empuja el carrito', text: 'Lo que lleva ruedas se mueve al andar contra ello. También vale para cubrirse.', keys: ['move'], at: (s) => closest(s, s.m.world.rollers), check: (s) => s.m.world.rollers.some((r) => Math.hypot(r.x - r.home.x, r.z - r.home.z) > 1.2) },
      { id: 'break', title: 'Haz un boquete en la pared', text: 'Te hemos dado un lanzacohetes. Por el hueco se ve y se dispara, pero no se pasa. Apártate antes.', keys: ['fire'], start: (s) => s.m.give(s.me, ['rocket-launcher', 'rifle']), at: (s) => s.spot(A.partition), check: (s) => count(s, 'hole', (e) => e.state === 2) > 0 },
      { id: 'mend', title: 'Repárala', text: 'Mira el agujero de cerca y mantén pulsado hasta que acabe.', keys: [['use', 'Mantener']], at: (s) => s.spot(A.partition), check: (s) => count(s, 'mend', (e) => e.player === s.me.id && e.done) },
      { id: 'crazy', title: 'Coge un arma loca', text: 'En Práctica, la tienda es gratis. Busca las locas entre las armas.', keys: ['shop'], check: (s) => buys(s, (i) => i.startsWith('w:') && isCrazy(i.slice(2).split('@')[0]!)) },
      { id: 'undead', title: 'Pruébala con un no muerto', text: 'Llámalo desde la tienda y acaba con él.', keys: ['shop', 'fire'], at: (s) => closest(s, foes(s)), check: (s) => count(s, 'kill', (e) => e.killer === s.me.id && !!s.m.player(e.victim)?.foe) },
      { id: 'ride', title: 'Pilota un dron o un minitanque', text: 'Están en la tienda, en refuerzos. El dron sube con saltar y baja con agacharse.', keys: ['shop'], check: (s) => count(s, 'ride', (e) => e.player === s.me.id && e.on) },
      { id: 'land', title: 'Vuelve a tu cuerpo', text: 'Cuando te canses, pulsa usar. También vuelves si lo destruyen o se acaba el tiempo.', keys: ['use'], check: (s) => !s.me.ride },
    ],
  },
];

function inZone(s: Stage) {
  const z = s.m.zone;
  return !!z && s.me.alive && flat(s.me, z) < z.r && Math.abs(s.me.y - z.y) < 1.5;
}
/** The rest don't win the race while one is learning. */
function slowly(s: Stage) {
  for (const p of s.m.people) if (p !== s.me) p.score = Math.min(p.score, 3);
}
/** In the race, as if one had got the kills. */
function climb(s: Stage, score: number) {
  const next = s.m.mode.ladder?.[score];
  if (s.me.score >= score || !next) return;
  s.me.score = score;
  s.m.give(s.me, [next]);
}
/** After a while, somebody who hides is pointed at: always the same one, so that the mark doesn't jump about. */
function hint(s: Stage, after: number) {
  return s.time > after ? s.m.people.find((p) => isProp(p) && p.alive) : null;
}
function isCrazy(id: string) {
  return isWeapon(id) && !!weaponById(id).crazy;
}
/** A weapon as a number, to be remembered. */
function index(id: string) {
  return [...id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) | 0, 7);
}
export const chapterById = (id: string) => CHAPTERS.find((c) => c.id === id);
