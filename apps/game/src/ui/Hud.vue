<script setup lang="ts">
import { TEAM_COLORS } from '@wts/render';
import { CHASE, modeById, powerById, throwableById, weaponById, weaponName, ZONE_TIME } from '@wts/sim';
import { computed } from 'vue';
import type { GameOptions, Hud } from '../engine/Game';
import { device, hint } from '../engine/device';
import { settings } from '../settings';
import Scoreboard from './Scoreboard.vue';
import { weaponThumbs } from './thumbs';

const props = defineProps<{ hud: Hud; options: GameOptions }>();
const mode = computed(() => modeById(props.options.mode));
const thumbs = weaponThumbs();
/** On the pad, with a shop, the third weapon's button opens it. */
const weaponKey = (i: number) => (!props.hud.alive ? '' : device.pad && props.hud.sells && i > 1 ? '' : hint((['weapon1', 'weapon2', 'weapon3'] as const)[i] ?? 'weapon1'));
const powerKey = computed(() => (props.hud.alive ? hint('power') : ''));
const useKey = computed(() => hint('use'));
const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const def = computed(() => weaponById(props.hud.weapon));
const ladder = computed(() => mode.value.loadout === 'ladder');
const low = computed(() => props.hud.vitals && props.hud.health <= 0.3 * props.hud.full);
/** Hide and seek: one of those who hide, still in the game. */
const hiding = computed(() => (props.hud.hunt && !props.hud.hunt.hunter && props.hud.alive ? props.hud.hunt : null));
const dark = computed(() => props.hud.hunt?.phase === 'choose' && props.hud.hunt.hunter && !props.hud.over);
const mine = computed(() => props.hud.teams?.mine ?? 'a');
const other = computed(() => (mine.value === 'a' ? 'b' : 'a'));
const keys = computed(() => ({ fire: hint('fire'), reload: hint('reload'), grenade: hint('grenade'), crouch: hint('crouch') }));
const shopKey = computed(() => hint('shop'));
/** Hunger games: what comes next, in a few words. */
const arenaText = computed(() => {
  const a = props.hud.arena;
  if (!a) return '';
  if (a.phase === 'ready') return `Empieza en ${a.left}`;
  if (a.phase === 'peace') return a.offer ? `Arma del centro: ${a.offer} s` : `Tregua: ${a.left} s`;
  return a.closing ? `La zona se cierra · ${clock(a.timer)}` : a.last ? 'Última zona' : `Zona nueva en ${clock(a.timer)}`;
});
/** Hunt of the humans: what's about to happen with the place to be. */
const chaseText = computed(() => {
  const c = props.hud.chase;
  if (!c) return '';
  if (c.phase === 'ready') return c.role === 'ground' ? `Escóndete: llegan en ${c.left}` : `Empieza en ${c.left}`;
  return c.moving ? `La zona cambia en ${c.timer}` : `Zona nueva en ${clock(c.timer)}`;
});
const zoneText = computed(() => {
  const z = props.hud.zone;
  if (!z) return '';
  return z.contested ? 'Zona en disputa' : !z.owner ? 'Zona libre' : z.owner === mine.value ? 'La zona es vuestra' : 'La zona es del rival';
});
</script>

<template>
  <div class="hud" :class="{ calm: hud.calm }">
    <div v-if="hud.blind" class="blind" :class="{ soft: settings.softFlash }" :style="{ opacity: hud.blind }" />
    <div v-if="hud.ice" class="ice" :style="{ opacity: hud.ice }" />
    <div class="danger" :class="{ on: low }" />

    <div v-if="dark" class="dark" role="status">
      <h2>Buscas tú</h2>
      <b>{{ hud.hunt!.left }}</b>
      <p>{{ hud.hunt!.total === 1 ? 'Alguien se está escondiendo' : `${hud.hunt!.total} se están escondiendo` }} entre los objetos del mapa.</p>
      <p>Cada disparo que no da a nadie te quita vida. Cada uno que encuentres te la devuelve. Escucha: silban cada 45 segundos.</p>
    </div>

    <div v-if="hud.scoped" class="scope"><i /><b /></div>
    <div v-else-if="hud.vitals && !hud.over" class="cross" :class="{ enemy: hud.onEnemy }">
      <template v-if="hud.ads < 0.5 && !hiding"><i v-for="a in [0, 90, 180, 270]" :key="a" :style="{ transform: `rotate(${a}deg) translateY(${-hud.spread - 4}px)` }" /></template>
      <b v-if="hud.ads < 0.5 || hud.ads > 0.85" />
    </div>
    <div v-else-if="hud.watch && !hud.over" class="cross"><b /></div>
    <div v-if="hud.lock" class="lock">Objetivo fijado</div>
    <svg v-if="hud.hits" :key="hud.hits" class="hitmark" :class="{ head: hud.hitHead, kill: hud.hitKill }" viewBox="-20 -20 40 40"><path d="M-14-14-6-6M14-14 6-6M-14 14-6 6M14 14 6 6" /></svg>
    <div v-if="hud.blocks" :key="`b${hud.blocks}`" class="block">Protegido</div>
    <div v-if="hud.shielded && !hud.over" class="shield" role="status">{{ hud.arena ? 'Tregua: fuera del centro no pueden darte' : 'Protección al volver: atacar la quita' }}</div>
    <div v-for="h in hud.hurts" :key="h.id" class="hurt" :style="{ transform: `rotate(${h.angle}deg)` }"><i /></div>

    <div v-for="m in hud.markers" :key="m.key" class="marker" :class="m.kind" :style="{ left: `${m.x}%`, top: `${m.y}%`, color: m.color }"><i />{{ m.label }}</div>

    <div v-if="hud.horde" class="score horde">
      <p class="round"><b>{{ hud.horde.phase === 'break' ? `Ronda ${hud.horde.round + 1} en ${hud.horde.left}` : `Ronda ${hud.horde.round}` }}</b></p>
      <p>{{ hud.horde.phase === 'break' ? '' : hud.horde.foes === 1 ? 'Queda 1' : `Quedan ${hud.horde.foes}` }}</p>
      <div v-for="b in hud.horde.bosses" :key="b.id" class="boss" :class="{ many: hud.horde.bosses.length > 2 }"><span>{{ b.name }}</span><i :style="{ width: `${b.health}%` }" /></div>
    </div>
    <div v-else-if="hud.hunt" class="score hunt">
      <p class="round"><b>{{ clock(hud.hunt.left) }}</b></p>
      <p v-if="hud.hunt.phase === 'choose'">{{ hiding?.form ? 'Busca dónde esconderte' : 'Elige un objeto' }}</p>
      <p v-else-if="hud.hunt.phase === 'reveal'">{{ hud.hunt.won === 'props' ? 'Ganan los objetos' : 'Ganan los cazadores' }}</p>
      <p v-else>{{ hud.hunt.hidden === 1 ? 'Queda 1' : `Quedan ${hud.hunt.hidden}` }} de {{ hud.hunt.total }}</p>
    </div>
    <div v-else-if="hud.arena" class="score hunt">
      <p class="round"><b>{{ hud.arena.alive === 1 ? 'Queda 1' : `Quedan ${hud.arena.alive}` }}</b></p>
      <p :class="{ hot: hud.arena.closing }">{{ arenaText }}</p>
    </div>
    <div v-else-if="hud.chase" class="score hunt chase">
      <p class="round"><b>{{ hud.chase.phase === 'ready' ? hud.chase.left : clock(hud.chase.left) }}</b></p>
      <p>{{ hud.chase.alive === 1 ? 'Queda 1 a pie' : `Quedan ${hud.chase.alive} a pie` }}</p>
      <p :class="{ hot: hud.chase.moving }">{{ chaseText }}</p>
      <div v-for="h in hud.chase.hulls" :key="h.id" class="hull">
        <span>{{ h.kind === 'heli' ? 'Helicóptero' : 'Todoterreno' }}</span>
        <i><u :style="{ width: `${h.health / 4}%` }" /></i><i class="who"><u :style="{ width: `${(h.body / CHASE.health) * 100}%` }" /></i>
      </div>
    </div>
    <div v-else-if="!(hud.lesson && hud.lab)" class="score">
      <template v-if="hud.teams">
        <b :style="{ background: TEAM_COLORS[mine] }">{{ hud.teams[mine] }}</b>
        <span>{{ clock(hud.time) }}</span>
        <b :style="{ background: TEAM_COLORS[other] }">{{ hud.teams[other] }}</b>
      </template>
      <template v-else-if="mode.id === 'practice'"><b>{{ hud.score }}</b><span>bajas</span><p v-if="shopKey && !hud.shop && !hud.lesson"><kbd>{{ shopKey }}</kbd> Probar armas, recompensas y no muertos</p></template>
      <template v-else>
        <b class="me">{{ hud.score }}</b><span>{{ clock(hud.time) }}</span><b>{{ hud.best }}</b>
      </template>
      <p v-if="hud.zone">{{ zoneText }} · {{ Math.min(ZONE_TIME, hud.zone.left) }} s</p>
      <p v-else-if="ladder">Arma {{ Math.min(hud.score + 1, hud.scoreLimit) }} de {{ hud.scoreLimit }}</p>
      <p v-else-if="hud.scoreLimit">Hasta {{ hud.scoreLimit }}</p>
    </div>

    <TransitionGroup name="feed" tag="ul" class="feed">
      <li v-for="f in hud.feed" :key="f.id" :class="{ mine: f.mine }">
        <span v-if="f.killer" :style="{ color: f.colors[0] }">{{ f.killer }}<small v-if="f.assists"> + {{ f.assists }}</small></span>
        <small v-else-if="f.assists">{{ f.assists }}</small>
        <img v-if="thumbs[f.weapon]" :src="thumbs[f.weapon]" :alt="weaponName(f.weapon)" /><em v-else>{{ weaponName(f.weapon) }}</em>
        <em v-if="f.head" class="head">cabeza</em>
        <span :style="{ color: f.colors[1] }">{{ f.victim }}</span>
      </li>
    </TransitionGroup>

    <Transition name="notice"><div v-if="hud.rules.length && !hud.over" class="rules" role="status"><b>Partida con modificadores</b>{{ hud.rules.join(' · ') }}</div></Transition>
    <Transition name="notice"><div v-if="hud.notice && !hud.over" :key="hud.notice.id" class="notice">{{ hud.notice.text }}<small v-if="hud.notice.sub">{{ hud.notice.sub }}</small></div></Transition>

    <div v-if="hud.lift && !hud.over" class="lift" role="status">
      <template v-if="hud.lift.inside">
        <ol><li v-for="(f, i) in hud.lift.floors" :key="f" :class="{ at: i === hud.lift.at, pick: i === hud.lift.pick }">{{ f }}</li></ol>
        <p v-if="hud.lift.moving">{{ hud.lift.floors[hud.lift.pick] }}</p>
        <p v-else><kbd v-if="useKey">{{ useKey }}</kbd>{{ hud.lift.pick >= 0 && hud.lift.floors.length > 2 ? 'Cambiar de planta' : 'Elegir planta' }}</p>
      </template>
      <p v-else-if="hud.lift.here">Ascensor abierto</p>
      <p v-else-if="hud.lift.called">El ascensor viene</p>
      <p v-else><kbd v-if="useKey">{{ useKey }}</kbd>Llamar al ascensor</p>
    </div>
    <div v-else-if="hud.use && !hud.over" class="lift take" role="status">
      <template v-if="hud.use.kind === 'crate'">
        <p><kbd v-if="useKey && !hud.use.no && hud.use.ready">{{ useKey }}</kbd>{{ hud.use.name }} por {{ hud.use.points }}<em v-if="hud.use.no"> · {{ hud.use.no }}</em></p>
        <p v-if="hud.use.loses && !hud.use.no" class="warn">Pierdes {{ hud.use.loses }}. Cambia de arma para dejar otra</p>
      </template>
      <p v-else-if="hud.use.kind === 'chest'"><kbd v-if="useKey && hud.use.ready">{{ useKey }}</kbd>Abrir {{ hud.use.name }}</p>
      <p v-else-if="hud.use.kind === 'swap'"><kbd v-if="useKey && hud.use.ready">{{ useKey }}</kbd>Cambiar {{ hud.use.loses }} por {{ hud.use.name }}</p>
      <p v-else-if="hud.use.kind === 'aid'"><kbd v-if="useKey && !hud.use.no && hud.use.ready">{{ useKey }}</kbd>{{ hud.use.name }} por {{ hud.use.points }}<em v-if="hud.use.no"> · {{ hud.use.no }}</em></p>
      <p v-else-if="hud.use.kind === 'ride'">{{ hud.use.name }}: {{ hud.use.points }} s <template v-if="useKey"> · <kbd>{{ useKey }}</kbd> Volver</template></p>
      <p v-else-if="hud.use.kind === 'gate'"><kbd v-if="useKey && !hud.use.no && hud.use.ready">{{ useKey }}</kbd>Abrir {{ hud.use.name }} por {{ hud.use.points }}<em v-if="hud.use.no"> · {{ hud.use.no }}</em></p>
      <p v-else-if="hud.use.kind === 'depot'"><kbd v-if="useKey && !hud.use.no && hud.use.ready">{{ useKey }}</kbd>{{ hud.use.no ? hud.use.name : 'Elegir refuerzos' }} desde {{ hud.use.points }}<em v-if="hud.use.no"> · {{ hud.use.no }}</em></p>
      <template v-else-if="hud.use.kind === 'mend'">
        <p><kbd v-if="useKey && !hud.use.no">{{ useKey }}</kbd>{{ hud.mending ? 'Reparando' : 'Mantén para reparar' }} {{ hud.use.name }}<template v-if="hud.use.points"> por {{ hud.use.points }}</template><em v-if="hud.use.no"> · {{ hud.use.no }}</em></p>
        <div v-if="hud.mending" class="fix"><i :style="{ width: `${hud.mending * 100}%` }" /></div>
      </template>
      <p v-else-if="hud.use.whose"><kbd v-if="useKey && hud.use.ready">{{ useKey }}</kbd>Pedir a {{ hud.use.whose }} que quite su {{ hud.use.name.toLowerCase() }}</p>
      <p v-else><kbd v-if="useKey && hud.use.ready">{{ useKey }}</kbd>Quitar {{ hud.use.name.toLowerCase() }}: +{{ hud.use.points }}</p>
    </div>

    <div v-if="hud.horde && hud.vitals && !hud.over" class="points">
      <b>{{ hud.horde.points }}</b><span>puntos</span>
      <TransitionGroup name="gain"><em v-for="g in hud.gains" :key="g.id">+{{ g.n }}</em></TransitionGroup>
      <small v-if="shopKey && hud.alive && !hud.shop && !hud.horde.down"><kbd>{{ shopKey }}</kbd> Tienda</small>
      <small v-if="hud.horde.asks && hud.alive && !hud.shop && !hud.horde.down"><kbd v-if="hint('gate')">{{ hint('gate') }}</kbd> {{ device.pad || !hint('gate') ? 'Mensajes: pedir una puerta' : 'Pedir puerta a un bot' }}</small>
      <small v-if="hud.horde.spare">Segundo aliento</small>
      <small v-if="hud.powers.length" class="powers">{{ hud.powers.map((p) => powerById(p)?.name).join(' · ') }}</small>
    </div>
    <div v-if="hud.horde?.down && hud.alive && !hud.over" class="down" role="status">
      <h2>Has caído</h2>
      <p>{{ hud.horde.helped ? (hud.horde.alone ? 'Te estás levantando' : 'Te están ayudando') : `Alguien tiene que llegar antes de ${hud.horde.down} s` }}</p>
      <div><i :style="{ width: `${hud.horde.helped || hud.horde.down * 5}%` }" :class="{ help: hud.horde.helped }" /></div>
    </div>
    <div v-else-if="hud.horde?.helping && !hud.over" class="down helping" role="status">
      <p>Ayudando a {{ hud.horde.helping.name }}: no te alejes</p>
      <div><i class="help" :style="{ width: `${hud.horde.helping.done}%` }" /></div>
    </div>

    <div v-if="hud.arena && hud.arena.phase === 'ready' && hud.alive && !hud.calm && !hud.over" class="startin" role="status"><b>{{ hud.arena.left }}</b></div>
    <div v-if="hud.arena?.core && !hud.over" class="outside" role="status">En el centro te pueden dar<small>Con la mitad de daño. Fuera de él nadie puede hacerte nada durante {{ hud.arena.left }} s</small></div>
    <div v-if="hud.arena?.outside && !hud.over" class="outside" role="status">Fuera de la zona: pierdes vida<small v-if="hud.arena.far">A {{ hud.arena.far }} m de estar a salvo</small></div>
    <svg v-if="hud.arena && hud.vitals && !hud.calm && !hud.over" class="ringmap" viewBox="-4 -4 108 108" role="img" aria-label="Mapa de la zona">
      <circle cx="50" cy="50" r="52" class="all" />
      <circle :cx="hud.arena.ring[0]" :cy="hud.arena.ring[1]" :r="Math.min(50, hud.arena.ring[2])" class="now" />
      <circle v-if="hud.arena.next" :cx="hud.arena.next[0]" :cy="hud.arena.next[1]" :r="Math.max(1.5, hud.arena.next[2])" class="then" />
      <path d="M0-6 4 5 0 2.4-4 5Z" :transform="`translate(${hud.arena.me[0]} ${hud.arena.me[1]}) rotate(${hud.arena.me[2]})`" />
    </svg>
    <template v-if="hud.chase && hud.vitals && !hud.calm && !hud.over">
      <div v-if="hud.chase.warned" class="outside alarm" :class="{ near: hud.chase.warned > 1 }" role="status">{{ hud.chase.warned > 1 ? '¡Misil! Crúzate y cambia de altura' : 'Te están apuntando' }}</div>
      <div v-else-if="hud.chase.out && hud.chase.phase === 'open'" class="outside" :class="{ soft: !hud.chase.seen }" role="status">{{ hud.chase.hurt ? 'Fuera de la zona: pierdes vida' : hud.chase.seen ? `Los cazadores te ven. Perderás vida en ${CHASE.out.hurt - hud.chase.out}` : `Fuera de la zona: te verán en ${CHASE.out.seen - hud.chase.out}` }}<small v-if="hud.chase.far">A {{ hud.chase.far }} m de estar a salvo</small></div>
      <div v-if="hud.chase.homing && hud.chase.homing < 1" class="homing" role="status"><i :style="{ width: `${hud.chase.homing * 100}%` }" />Fijando</div>
      <svg class="ringmap safe" viewBox="0 0 100 100" role="img" aria-label="Mapa de la zona">
        <rect x="1" y="1" width="98" height="98" rx="10" class="all" />
        <circle :cx="hud.chase.zone[0]" :cy="hud.chase.zone[1]" :r="hud.chase.zone[2]" class="now" />
        <circle v-if="hud.chase.next" :cx="hud.chase.next[0]" :cy="hud.chase.next[1]" :r="hud.chase.next[2]" class="then" />
        <path d="M0-6 4 5 0 2.4-4 5Z" :transform="`translate(${hud.chase.me[0]} ${hud.chase.me[1]}) rotate(${hud.chase.me[2]})`" />
      </svg>
    </template>
    <div v-if="hud.hunt && hud.alive && !hud.over && !dark" class="points"><b>{{ hud.score }}</b><span>puntos</span></div>
    <TransitionGroup v-if="hud.hunt" name="gain" tag="div" class="tolls"><em v-for="t in hud.tolls" :key="t.id">−{{ t.n }}</em></TransitionGroup>
    <div v-if="hiding && hiding.phase !== 'reveal' && !hud.over" class="guise">
      <h3 v-if="hiding.form">{{ hiding.form }}<small v-if="hiding.fixed"> · quieto</small></h3>
      <ul>
        <template v-if="hiding.phase === 'choose'">
          <li :class="{ go: hiding.copy }"><kbd v-if="keys.fire">{{ keys.fire }}</kbd>{{ hiding.copy ? `Copiar: ${hiding.copy}` : 'Apunta a un objeto para copiarlo' }}</li>
        </template>
        <template v-else>
          <li v-if="hiding.copy" class="go"><kbd v-if="keys.reload">{{ keys.reload }}</kbd>Cambiar a {{ hiding.copy }}</li>
          <li v-if="keys.fire" :class="{ off: !hiding.knock }"><kbd>{{ keys.fire }}</kbd>Golpear</li>
          <li :class="{ off: hiding.quiet, soon: hiding.whistle <= 5 }"><kbd v-if="keys.grenade">{{ keys.grenade }}</kbd>Silbar · solo en {{ hiding.whistle }} s</li>
        </template>
        <li v-if="hiding.form && keys.crouch"><kbd>{{ keys.crouch }}</kbd>{{ hiding.fixed ? 'Girar' : 'Quedarse quieto' }}</li>
      </ul>
    </div>

    <template v-if="hud.vitals && !dark">
      <div class="life">
        <div v-if="hud.armor" class="armor"><i :style="{ width: `${hud.armor}%` }" /></div>
        <div class="health" :class="{ low }"><i :style="{ width: `${(hud.health / hud.full) * 100}%` }" /></div>
        <b>{{ hud.health }}</b>
      </div>
      <div v-if="!hiding" class="ammo">
        <ul v-if="hud.weapons.length > 1"><li v-for="(w, i) in hud.weapons" :key="i" :class="{ on: w.active }"><kbd v-if="weaponKey(i)">{{ weaponKey(i) }}</kbd><img v-if="thumbs[w.id]" :src="thumbs[w.id]" :alt="w.name" /></li></ul>
        <div class="count" :class="{ empty: hud.mag <= Math.ceil(hud.magSize / 5) }">
          <span>{{ def.name }}<em v-if="hud.reloading"> · recargando</em></span>
          <b>{{ hud.mag }}</b><small>/ {{ hud.reserve ?? '∞' }}</small>
        </div>
        <span v-if="hud.grenades" class="nades" :class="hud.throwable" :aria-label="`${throwableById(hud.throwable)?.name ?? 'Granada de humo'}: ${hud.grenades}`"><i v-for="n in hud.grenades" :key="n" /></span>
      </div>
      <ul v-if="hud.bank.length || hud.boosts.length || hud.ills.length" class="boosts">
        <li v-for="i in hud.ills" :key="i" class="bad">{{ i }}</li>
        <li v-for="b in hud.boosts" :key="b.id" :class="{ bad: b.bad }">{{ b.text }} <b>{{ b.left }}</b></li>
        <li v-for="(b, i) in hud.bank" :key="`${b.id}${i}`" class="ready" :class="{ later: i }"><kbd v-if="!i && powerKey">{{ powerKey }}</kbd>{{ b.name }}</li>
      </ul>
    </template>

    <div v-if="settings.showFps" class="fps">{{ hud.fps }} fps</div>
    <Scoreboard v-if="hud.board && !hud.over && !hud.paused" :hud="hud" :mode="mode" />
  </div>
</template>

<style scoped>
.dark {
  inset: 0;
  z-index: 2;
  display: grid;
  place-content: center;
  justify-items: center;
  gap: 10px;
  padding: 24px;
  text-align: center;
  background: #05070a;
}
.dark h2 {
  font-size: 24px;
}
.dark b {
  font-size: 84px;
  line-height: 1;
  color: var(--accent);
  font-variant-numeric: tabular-nums;
}
.dark p {
  max-width: 46ch;
  color: var(--dim);
}
.score.hunt {
  display: grid;
  grid-template-columns: auto;
  gap: 1px;
}
.hunt .round b {
  font-size: 22px;
  font-variant-numeric: tabular-nums;
}
.score .hot {
  color: #ff9a5c;
}
.startin {
  left: 50%;
  top: 24%;
  translate: -50% 0;
}
.startin b {
  font-size: 96px;
  line-height: 1;
  color: var(--accent);
  font-variant-numeric: tabular-nums;
}
.outside {
  left: 50%;
  top: 21%;
  translate: -50% 0;
  display: grid;
  justify-items: center;
  padding: 6px 16px;
  border-radius: 8px;
  background: rgb(150 36 20 / 0.85);
  font-size: 18px;
  font-weight: 700;
}
.outside small {
  font-size: 14px;
  font-weight: 500;
}
.ringmap {
  position: absolute;
  left: max(20px, env(safe-area-inset-left));
  bottom: 84px;
  width: clamp(84px, 11vw, 148px);
}
/* (Down there is the thumb.) */
@media (pointer: coarse) {
  .ringmap {
    left: auto;
    bottom: auto;
    right: max(14px, env(safe-area-inset-right));
    top: 64px;
    width: 76px;
  }
}
/* (Here the circle is where one has to be.) */
.ringmap.safe .now {
  fill: rgb(63 214 160 / 0.22);
  stroke: #3fd6a0;
}
.ringmap.safe .then {
  stroke: #ffd23e;
}
.hull {
  display: grid;
  grid-template-columns: 92px 74px 34px;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  text-align: left;
}
.score .hull span {
  font-size: 13px;
}
.hull i {
  height: 6px;
  border-radius: 3px;
  background: rgb(255 255 255 / 0.18);
  overflow: hidden;
}
.hull u {
  display: block;
  height: 100%;
  background: #ff9a5c;
}
.hull .who u {
  background: #fff;
}
@media (max-height: 520px) {
  .outside {
    top: 36%;
    padding: 4px 12px;
    font-size: 14px;
  }
  .outside small {
    font-size: 12px;
  }
}
.outside.soft {
  background: rgb(120 84 12 / 0.85);
}
.alarm.near {
  animation: alarm 0.35s steps(2) infinite;
}
@keyframes alarm {
  50% {
    background: rgb(220 50 24 / 0.95);
  }
}
.homing {
  position: absolute;
  left: 50%;
  top: calc(50% + 52px);
  translate: -50% 0;
  width: 120px;
  text-align: center;
  font-weight: 650;
  color: #ffd23e;
}
.homing i {
  display: block;
  height: 5px;
  margin-bottom: 4px;
  border-radius: 3px;
  background: currentcolor;
}
@media (prefers-reduced-motion: reduce) {
  .alarm.near {
    animation: none;
  }
}
.ringmap .all {
  fill: rgb(18 23 28 / 0.66);
}
.ringmap .now {
  fill: rgb(255 255 255 / 0.1);
  stroke: #ff7a4d;
  stroke-width: 2;
}
.ringmap .then {
  fill: none;
  stroke: #fff;
  stroke-width: 1.6;
  stroke-dasharray: 4 3;
}
.ringmap path {
  fill: var(--accent);
  stroke: #17120a;
  stroke-width: 0.8;
}
.tolls {
  left: calc(50% + 34px);
  top: calc(50% + 14px);
  display: grid;
}
.tolls em {
  font-style: normal;
  font-weight: 750;
  font-size: 20px;
  color: #ff7a6e;
}
.guise {
  left: 50%;
  bottom: max(18px, env(safe-area-inset-bottom));
  translate: -50% 0;
  display: grid;
  justify-items: center;
  gap: 7px;
  width: max-content;
  max-width: 60vw;
}
.guise h3 {
  font-size: 17px;
  color: var(--text);
}
.guise small {
  color: var(--good);
}
.guise ul {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 6px;
}
.guise li {
  padding: 4px 11px;
  border-radius: 7px;
  background: rgb(18 23 28 / 0.72);
  font-size: 14px;
  font-variant-numeric: tabular-nums;
}
.guise li.go {
  background: #ffb02e;
  color: #17120a;
  text-shadow: none;
}
.guise li.off {
  opacity: 0.5;
}
.guise li.soon {
  color: #ffb02e;
}
.guise kbd {
  margin-right: 7px;
}
.score.horde {
  display: grid;
  grid-template-columns: auto;
  gap: 1px;
}
.score .round b {
  font-size: 19px;
}
.boss {
  width: min(420px, 44vw);
  margin-top: 5px;
  height: 10px;
  border-radius: 5px;
  background: rgb(0 0 0 / 0.55);
  position: relative;
  margin-bottom: 20px;
}
.boss.many {
  height: 6px;
  margin-bottom: 15px;
}
.boss.many span {
  top: 5px;
  font-size: 12px;
}
.boss i {
  display: block;
  height: 100%;
  border-radius: 5px;
  background: #e0402f;
  transition: width 0.2s;
}
.boss span {
  position: absolute;
  top: 11px;
  left: 0;
  right: 0;
  font-size: 14px;
}
.points {
  left: max(22px, env(safe-area-inset-left));
  top: max(14px, env(safe-area-inset-top));
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 2px 7px;
  max-width: 220px;
}
.points b {
  font-size: 28px;
  line-height: 1.1;
  color: var(--accent);
  font-variant-numeric: tabular-nums;
}
.points em {
  font-style: normal;
  font-weight: 700;
  color: var(--good);
}
.points small {
  flex-basis: 100%;
  font-size: 13px;
}
.points kbd {
  padding: 0 6px;
  border-radius: 4px;
  background: rgb(0 0 0 / 0.75);
}
.gain-leave-active {
  transition: opacity 0.3s;
  position: absolute;
}
.gain-leave-to {
  opacity: 0;
}
.down {
  left: 50%;
  top: 58%;
  translate: -50% 0;
  display: grid;
  justify-items: center;
  gap: 5px;
  text-align: center;
  font-weight: 650;
}
.down h2 {
  font-size: 26px;
  color: #ff7a6e;
}
.down div {
  width: 220px;
  height: 9px;
  border-radius: 5px;
  background: rgb(0 0 0 / 0.55);
  overflow: hidden;
}
.down i {
  display: block;
  height: 100%;
  background: #ff5a4d;
}
.down i.help {
  background: var(--good);
}
.lift {
  left: 50%;
  top: 60%;
  translate: -50% 0;
  display: grid;
  justify-items: center;
  gap: 6px;
  font-size: 15px;
  font-weight: 650;
}
.lift p {
  margin: 0;
  padding: 4px 12px;
  border-radius: 7px;
  background: rgb(18 23 28 / 0.72);
}
.lift.take {
  top: auto;
  bottom: 38%;
}
.lift .warn {
  color: #ffc247;
}
.lift .fix {
  width: 150px;
  height: 6px;
  border-radius: 3px;
  background: rgb(18 23 28 / 0.72);
  overflow: hidden;
}
.lift .fix i {
  display: block;
  height: 100%;
  background: #3ddc84;
}
.lift em {
  font-style: normal;
  color: #ff7a6e;
}
.points .powers {
  color: var(--dim);
  font-size: 12px;
}
.lift kbd {
  margin-right: 8px;
}
.lift ol {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column-reverse;
  gap: 3px;
}
.lift li {
  padding: 2px 12px;
  border-radius: 6px;
  background: rgb(18 23 28 / 0.6);
  text-align: center;
}
.lift li.at {
  box-shadow: inset 0 0 0 1.5px #3ddc84;
}
.lift li.pick {
  background: #ffb02e;
  color: #17120a;
  text-shadow: none;
}
.hud {
  position: absolute;
  inset: 0;
  pointer-events: none;
  overflow: hidden;
  text-shadow: 0 1px 3px rgb(0 0 0 / 0.8);
  user-select: none;
}
.hud > * {
  position: absolute;
}
/* Waiting for the match there's nothing to count: only what helps to walk around. */
.hud.calm > :not(.cross, .lift, .marker, .notice, .fps) {
  display: none;
}
.blind {
  inset: 0;
  background: #fff;
}
.ice {
  position: absolute;
  inset: 0;
  background: radial-gradient(ellipse at center, transparent 35%, rgb(190 232 255 / 45%) 75%, rgb(232 248 255 / 85%));
  transition: opacity 0.15s;
}
.blind.soft {
  background: #0b0d10;
}
.boosts {
  left: max(22px, env(safe-area-inset-left));
  bottom: calc(max(20px, env(safe-area-inset-bottom)) + 74px);
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 4px;
  justify-items: start;
  font-size: 14px;
  font-weight: 650;
}
.boosts li {
  padding: 2px 10px;
  border-radius: 6px;
  background: rgb(18 23 28 / 0.72);
}
.boosts li.bad {
  background: rgb(122 28 18 / 0.82);
}
.boosts b {
  font-variant-numeric: tabular-nums;
}
.boosts .ready {
  background: rgb(255 194 71 / 0.92);
  color: var(--accent-ink);
  text-shadow: none;
}
.boosts .later {
  opacity: 0.65;
}
.boosts kbd {
  margin-right: 8px;
  padding: 0 6px;
  border-radius: 4px;
  background: rgb(0 0 0 / 0.75);
  color: #fff;
}
.danger {
  inset: 0;
  box-shadow: inset 0 0 140px 20px rgb(200 20 10 / 0.6);
  opacity: 0;
  transition: opacity 0.4s;
}
.danger.on {
  opacity: 1;
}
.cross {
  left: 50%;
  top: 50%;
  color: #fff;
}
.cross i,
.cross b {
  position: absolute;
  background: currentColor;
  box-shadow: 0 0 0 1px rgb(0 0 0 / 0.45);
}
.cross i {
  width: 2px;
  height: 8px;
  left: -1px;
  top: -4px;
}
.cross b {
  width: 3px;
  height: 3px;
  left: -1.5px;
  top: -1.5px;
  border-radius: 50%;
}
.cross.enemy {
  color: #ff5a4d;
}
.scope {
  inset: 0;
  background: radial-gradient(circle at center, transparent 43vmin, rgb(0 0 0 / 0.85) 44vmin, #000 46vmin);
}
.scope i,
.scope b {
  position: absolute;
  background: #101010;
}
.scope i {
  left: 0;
  right: 0;
  top: calc(50% - 0.5px);
  height: 1px;
}
.scope b {
  top: 0;
  bottom: 0;
  left: calc(50% - 0.5px);
  width: 1px;
}
.lock {
  left: 50%;
  top: calc(50% + 52px);
  translate: -50% 0;
  color: #ff5a4d;
  font-weight: 700;
}
.lock::before {
  content: '';
  position: absolute;
  left: 50%;
  bottom: 34px;
  width: 64px;
  height: 64px;
  margin-left: -32px;
  border: 2px solid;
  border-radius: 8px;
}
.hitmark {
  left: 50%;
  top: 50%;
  width: 40px;
  height: 40px;
  margin: -20px;
  stroke: #fff;
  stroke-width: 2.4;
  animation: hit 0.32s ease-out forwards;
}
.hitmark.head {
  stroke: var(--accent);
}
.hitmark.kill {
  stroke: #ff5a4d;
  stroke-width: 3.4;
  animation-duration: 0.5s;
}
@keyframes hit {
  0% {
    transform: scale(1.35);
  }
  35% {
    transform: scale(1);
    opacity: 1;
  }
  100% {
    opacity: 0;
  }
}
.hurt {
  left: 50%;
  top: 50%;
}
.hurt i {
  position: absolute;
  width: 110px;
  height: 26px;
  left: -55px;
  top: -150px;
  border-top: 7px solid #ff4a3a;
  border-radius: 50%;
  animation: fade 1.1s ease-in forwards;
}
@keyframes fade {
  to {
    opacity: 0;
  }
}
.marker {
  translate: -50% -50%;
  font-size: 13px;
  font-weight: 700;
  display: grid;
  justify-items: center;
  gap: 2px;
  white-space: nowrap;
}
.marker i {
  width: 14px;
  height: 14px;
  background: currentColor;
  rotate: 45deg;
  border-radius: 3px;
  box-shadow: 0 0 0 2px rgb(0 0 0 / 0.4);
}
.marker.mate {
  font-size: 12px;
  opacity: 0.85;
}
.marker.mate i {
  width: 6px;
  height: 6px;
  order: 2;
}
.score {
  top: max(12px, env(safe-area-inset-top));
  left: 50%;
  translate: -50% 0;
  display: grid;
  grid-template-columns: repeat(3, auto);
  align-items: center;
  justify-content: center;
  gap: 2px 12px;
  text-align: center;
  font-variant-numeric: tabular-nums;
}
.score b {
  min-width: 46px;
  padding: 1px 10px;
  border-radius: 7px;
  font-size: 21px;
  background: rgb(18 23 28 / 0.72);
}
.score .me {
  color: var(--accent);
}
.score span {
  font-size: 17px;
  font-weight: 650;
}
.score p {
  grid-column: 1 / -1;
  font-size: 13px;
}
.feed {
  top: max(12px, env(safe-area-inset-top));
  right: max(14px, env(safe-area-inset-right));
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 4px;
  justify-items: end;
}
.feed li {
  display: flex;
  align-items: center;
  gap: 8px;
  background: rgb(18 23 28 / 0.62);
  border-radius: 6px;
  padding: 2px 10px;
  font-size: 14px;
  font-weight: 650;
}
.feed li.mine {
  background: rgb(18 23 28 / 0.88);
  box-shadow: inset 0 0 0 1px var(--accent);
}
.feed img {
  height: 20px;
  filter: brightness(1.9);
}
.feed em {
  font-style: normal;
  font-weight: 400;
  font-size: 13px;
}
.feed .head {
  color: var(--accent);
}
.feed-leave-active {
  transition: opacity 0.3s;
}
.feed-leave-to {
  opacity: 0;
}
.rules {
  left: 50%;
  top: 19%;
  translate: -50% 0;
  width: max-content;
  max-width: min(520px, 80vw);
  padding: 7px 16px;
  border-radius: 9px;
  background: rgb(18 23 28 / 0.72);
  text-align: center;
  font-size: 15px;
}
.rules b {
  display: block;
  color: var(--accent);
}
.notice {
  left: 50%;
  top: 64%;
  translate: -50% 0;
  text-align: center;
  font-size: 20px;
  font-weight: 700;
}
.notice small {
  display: block;
  font-size: 14px;
  font-weight: 500;
}
.notice-enter-active,
.notice-leave-active {
  transition: opacity 0.2s;
}
.notice-enter-from,
.notice-leave-to {
  opacity: 0;
}
.life {
  left: max(22px, env(safe-area-inset-left));
  bottom: max(20px, env(safe-area-inset-bottom));
  width: min(240px, 26vw);
}
.life b {
  position: absolute;
  bottom: 14px;
  left: 0;
  font-size: 34px;
  line-height: 1.1;
  font-variant-numeric: tabular-nums;
}
.health,
.armor {
  height: 9px;
  border-radius: 5px;
  background: rgb(0 0 0 / 0.5);
  overflow: hidden;
}
.armor {
  height: 5px;
  position: absolute;
  bottom: -9px;
  left: 0;
  right: 0;
}
.health i,
.armor i {
  display: block;
  height: 100%;
  background: #f4f7f9;
  transition: width 0.15s;
}
.health.low i {
  background: var(--bad);
}
.armor i {
  background: #58b4ff;
}
.ammo {
  right: max(22px, env(safe-area-inset-right));
  bottom: max(18px, env(safe-area-inset-bottom));
  display: grid;
  justify-items: end;
  gap: 6px;
  font-variant-numeric: tabular-nums;
}
.ammo ul {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 2px;
  justify-items: end;
}
.ammo li {
  display: flex;
  align-items: center;
  gap: 8px;
  opacity: 0.5;
}
.ammo li.on {
  opacity: 1;
}
.ammo li img {
  height: 30px;
  filter: brightness(1.7) drop-shadow(0 1px 2px rgb(0 0 0 / 0.8));
}
kbd {
  font: inherit;
  font-size: 12px;
}
.count {
  text-align: right;
}
.count span {
  display: block;
  font-size: 13px;
}
.count em {
  font-style: normal;
  color: var(--accent);
}
.count b {
  font-size: 40px;
  line-height: 1;
}
.count.empty b {
  color: #ff7a6e;
}
.count small {
  font-size: 18px;
  margin-left: 6px;
}
.nades {
  display: flex;
  gap: 5px;
}
.nades i {
  width: 9px;
  height: 12px;
  border-radius: 5px;
  background: #b9d08a;
  box-shadow: 0 0 0 1px rgb(0 0 0 / 0.5);
}
.nades.smoke i {
  background: #cfd3d0;
}
.nades.flash i {
  background: #dfe9ef;
}
.nades.sticky i {
  background: #e0604c;
  border-radius: 50%;
  height: 10px;
}
.shield {
  left: 50%;
  bottom: 24%;
  translate: -50% 0;
  padding: 3px 14px;
  border-radius: 7px;
  background: rgb(30 78 108 / 0.8);
  font-weight: 650;
  white-space: nowrap;
}
.block {
  left: calc(50% + 26px);
  top: calc(50% + 12px);
  color: #8fd4ff;
  font-weight: 700;
  animation: fade 0.8s ease-in forwards;
}
.fps {
  left: max(12px, env(safe-area-inset-left));
  top: 10px;
  font-size: 13px;
}
@media (pointer: coarse) {
  .lift {
    top: auto;
    bottom: 64px;
    gap: 4px;
    font-size: 13px;
  }
  .life {
    left: 50%;
    translate: -50% 0;
    bottom: 12px;
    width: 180px;
  }
  .life b {
    font-size: 22px;
    bottom: 11px;
  }
  .ammo {
    right: auto;
    left: max(14px, env(safe-area-inset-left));
    top: 40px;
    bottom: auto;
    justify-items: start;
  }
  .boosts {
    left: max(14px, env(safe-area-inset-left));
    top: 100px;
    bottom: auto;
    font-size: 12px;
  }
  .points {
    left: 50%;
    top: auto;
    bottom: 52px;
    translate: -50% 0;
    justify-content: center;
    white-space: nowrap;
  }
  .points b {
    font-size: 20px;
  }
  .points small {
    flex-basis: auto;
  }
  /* The buttons already say what they do: only the name and what can't be told from them. */
  .guise {
    bottom: 84px;
    display: flex;
    align-items: center;
    max-width: 56vw;
  }
  .hud:has(.guise) .notice {
    top: 22%;
  }
  /* Both would be in the same place on a low screen. */
  .hud:has(.notice) .shield {
    top: 34%;
    bottom: auto;
  }
  .guise h3 {
    font-size: 14px;
    white-space: nowrap;
  }
  .guise li {
    padding: 2px 9px;
    font-size: 13px;
  }
  .down {
    top: 46%;
  }
  .ammo ul,
  .count span {
    display: none;
  }
  .count b {
    font-size: 28px;
  }
  .feed li {
    font-size: 12px;
  }
  .feed {
    top: 58px;
  }
}
</style>
