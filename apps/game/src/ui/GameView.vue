<script setup lang="ts">
import { describeRules, modeById } from '@wts/sim';
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
import { Game, type GameOptions } from '../engine/Game';
import { account, keepMatch, latest, medals } from '../account';
import { loadout, settings } from '../settings';
import { keysOf, type Action } from '../engine/bindings';
import { device, hint as press, padHint } from '../engine/device';
import type { Chapter } from '../course/course';
import { CHAPTERS } from '../course/chapters';
import { after, course, learned } from '../course/progress';
import { num } from './figures';
import Arsenal from './Arsenal.vue';
import ChatPanel from './ChatPanel.vue';
import GiftPanel from './GiftPanel.vue';
import Hud from './Hud.vue';
import LessonCard from './LessonCard.vue';
import LessonEnd from './LessonEnd.vue';
import SampleAd from './SampleAd.vue';
import RespawnPanel from './RespawnPanel.vue';
import RoomPanel from './RoomPanel.vue';
import Scoreboard from './Scoreboard.vue';
import SettingsPanel from './SettingsPanel.vue';
import ShopPanel from './ShopPanel.vue';
import TouchControls from './TouchControls.vue';
import WaitStatus from './WaitStatus.vue';

const props = defineProps<{ options: GameOptions }>();
const emit = defineEmits<{ leave: [message?: string]; again: []; lesson: [c: Chapter]; lessons: [] }>();
const canvas = ref<HTMLCanvasElement>();
const game = shallowRef<Game>();
const started = ref(false);
const showSettings = ref(false);
const hint = ref('');
const key = (...a: Action[]) => a.map((x) => keysOf(settings.keys, x).split(' o ')[0]).join(' ');
/** What to press for each thing, on the keyboard or on the pad. */
const help = computed(() => {
  const { swap } = settings.pad;
  const move: [string, string][] = device.pad ? [[swap ? 'Palanca der.' : 'Palanca izq.', 'moverse'], [swap ? 'Palanca izq.' : 'Palanca der.', 'mirar'], [press('fire'), 'disparar'], [press('ads'), 'apuntar']] : [[key('forward', 'left', 'back', 'right'), 'moverse']];
  if (mode.value.hide)
    return [
      ...move, [press('sprint'), 'correr'], [press('jump'), 'saltar'], [press('reload'), 'recargar'], ...(device.pad ? [] : [[press('fire'), 'disparar o copiar']]),
      [press('crouch'), 'siendo objeto, quedarse quieto; otra vez, girar'], [press('grenade'), 'silbar'], [press('reload'), 'cambiar de forma'], [press('scoreboard'), 'marcador'], [press('chat'), 'mensajes'], ...(device.pad ? [] : [[press('roster'), 'lista de jugadores']]), ...(device.pad ? [[padHint('pause'), 'pausa']] : []),
    ];
  if (mode.value.chase)
    return [
      ...move, [press('sprint'), 'correr'], [press('jump'), 'saltar o subir con el helicóptero'], [press('crouch'), 'agacharse o bajar'], [press('ads'), 'apuntar: el helicóptero frena'], [press('reload'), 'recargar'], [press('grenade'), 'granada de humo'],
      [device.pad ? press('next') : key('weapon1', 'weapon2', 'weapon3'), device.pad ? 'cambiar de arma' : 'antiaéreo, antivehículos y pistola'], [press('scoreboard'), 'marcador'], [press('chat'), 'mensajes'], ...(device.pad ? [[padHint('pause'), 'pausa']] : []),
    ];
  return [
    ...move, [press('sprint'), 'correr'], [press('jump'), 'saltar'], [press('crouch'), 'agacharse'], [press('reload'), 'recargar'], [press('grenade'), 'granada'], [press('knife'), 'cuchillo'], [press('power'), 'recompensa'],
    ...(uses.value.length ? [[press('use'), uses.value.join(', ')]] : []), ...(mode.value.coop ? [[press('shop'), 'tienda']] : mode.value.lab ? [[press('shop'), 'probar armas y demás']] : []),
    ...(!device.pad && mode.value.id === 'horde' && props.options.map.gates?.length ? [[press('gate'), 'pedir a un bot que abra la puerta más cercana']] : []),
    [device.pad ? press('next') : key('weapon1', 'weapon2', 'weapon3'), device.pad ? 'cambiar de arma' : 'armas'], [press('scoreboard'), 'marcador'], [press('chat'), 'mensajes'], ...(device.pad ? [] : [[press('roster'), 'lista de jugadores']]), ...(device.pad ? [[padHint('pause'), 'pausa']] : []),
  ];
});
/** What its button is for, on this map and with these rules. */
const uses = computed(() => [...(mode.value.last ? ['abrir cofres y cambiar de arma'] : []), ...(props.options.map.lifts.length ? ['ascensor'] : []), ...(mode.value.coop && props.options.map.gates?.length ? ['abrir puertas'] : []), ...(mode.value.coop ? ['baúl', 'quitar barricada o torreta'] : mode.value.lab ? ['quitar barricada o torreta'] : []), ...(props.options.rules?.breaks && !mode.value.hide ? ['reparar (mantener)'] : [])]);
const wait = computed(() => props.options.online?.link.state.wait);
const ready = computed(() => !!wait.value?.people.find((p) => p.id === props.options.online!.link.state.id)?.ready);
const mode = computed(() => modeById(props.options.mode));
const rules = computed(() => describeRules(props.options.rules, mode.value));
const hud = computed(() => game.value?.hud);
/** Among the five that aren't erased. */
const keeping = ref('');
async function keep() {
  const m = latest.match!;
  try {
    await keepMatch(m.id, !m.saved);
    m.saved = !m.saved;
    keeping.value = '';
  } catch (e) {
    keeping.value = (e as Error).message;
  }
}
/** The lesson of the tutorial this match is, if it's one. */
const lesson = computed(() => props.options.lesson);
const following = computed(() => lesson.value && after(lesson.value));
const free = computed(() => mode.value.loadout === 'free' && !lesson.value?.loadout);
/** Before playing against the undead, what one starts with can still be chosen. */
const arming = computed(() => mode.value.loadout === 'shop' && !!hud.value?.waiting && !lesson.value);
watch(() => hud.value?.lesson?.done, (done) => done && learned(lesson.value!));

onMounted(async () => {
  // Let the loading screen appear before the heavy work.
  await nextTick();
  await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
  if (!canvas.value) return;
  try {
    const g = new Game(canvas.value, props.options);
    game.value = g;
    if (import.meta.env.DEV) Object.assign(window, { __game: g });
    await g.load();
  } catch (e) {
    console.error(e);
    game.value?.dispose();
    game.value = undefined;
    emit('leave', /webgl/i.test(String(e)) ? 'Este navegador no puede mostrar gráficos 3D (WebGL).' : 'No se ha podido abrir el mapa.');
  }
});
onBeforeUnmount(() => {
  game.value?.dispose();
  game.value = undefined;
  if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
});

/** `ready`: before an online match, also says that it may start. */
async function play(ready = true) {
  const g = game.value;
  if (!g) return;
  hint.value = '';
  if (g.touch && !document.fullscreenElement) {
    // More room and no accidental gestures. iPhones don't allow it: the game works without.
    try {
      await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
      await (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }).lock?.('landscape');
    } catch {
      // Not available.
    }
  }
  try {
    await g.play(ready);
    started.value = true;
    showSettings.value = false;
    // Otherwise the space bar would press the button that keeps the focus.
    (document.activeElement as HTMLElement | null)?.blur();
  } catch {
    // Browsers refuse to capture the mouse for a second after Esc.
    hint.value = 'El navegador aún no deja capturar el ratón: espera un segundo y pulsa otra vez.';
  }
}
function skipMission() {
  const g = game.value!;
  g.skipMission();
  if (!g.hud.lesson?.done) void play();
}
/** Starting over costs a death: it's asked twice. */
const sure = ref(false);
function rebirth() {
  if (!sure.value) {
    sure.value = true;
    return;
  }
  game.value?.rebirth();
  void play(!!ready.value);
}
watch(() => hud.value?.paused, () => (sure.value = false));
watch(() => medals.fresh[0]?.id, (id) => id && game.value?.sound.earned());
watch(() => settings.volume, (v) => game.value?.sound.setVolume(v));
watch(loadout, (l, was) => (free.value || arming.value) && JSON.stringify(l) !== JSON.stringify(was) && game.value?.setLoadout(l));
</script>

<template>
  <div class="game">
    <canvas ref="canvas" />
    <template v-if="game && hud?.ready">
      <Hud v-if="started" :hud="hud" :options="options" />
      <div v-if="wait && !hud.paused" class="waiting"><WaitStatus big /><p v-if="rules.length" class="rules">Partida con modificadores: {{ rules.join(' · ') }}</p><p v-if="device.pad || !game.touch" class="dim">{{ device.pad ? padHint('pause') : 'Esc' }} para {{ ready ? 'ver la sala' : 'volver a la sala y decir que estás listo' }}</p></div>
      <TouchControls v-if="game.touch && !device.pad && !hud.paused && !hud.over && hud.alive && !hud.shop" :game="game" />
      <ChatPanel v-if="started && !hud.paused" :hud="hud" @say="(p) => game!.say(p)" @roster="game.toggleRoster()">
        <LessonCard v-if="hud.lesson && !hud.lesson.done && !hud.over" :lesson="hud.lesson" :touch="game.touch" />
      </ChatPanel>
      <ShopPanel v-if="hud.shop && hud.alive && !hud.paused && !hud.over" :game="game" />
      <RespawnPanel v-if="started && !wait && !hud.alive && !hud.paused && !hud.over" :game="game" :free="free && !mode.hide" :solo="!options.online" @again="emit('again')" />
      <Scoreboard v-if="hud.over" class="end" data-pad-scope :hud="hud" :mode="mode">
        <p v-if="!options.online && latest.state !== 'none'" class="dim" role="status">
          <template v-if="latest.state === 'sending'">Guardando la partida…</template>
          <template v-else-if="latest.state === 'waiting'">Sin conexión: la partida se guardará en tu cuenta cuando vuelva.</template>
          <template v-else-if="latest.match!.odd.length">Esta partida no cuenta: tiene cifras imposibles.</template>
          <b v-else class="xp">+{{ num(latest.match!.worth) }} de experiencia</b>
          {{ keeping }}
        </p>
        <p v-else-if="options.online && account.status === 'in' && mode.id !== 'practice'" class="dim">La partida queda en «Cuenta», en tus partidas en línea.</p>
        <p v-if="medals.match.length" class="medals"><b>{{ medals.match.length === 1 ? 'Logro conseguido' : 'Logros conseguidos' }}</b> {{ medals.match.map((m) => m.name).join(' · ') }}</p>
        <div class="buttons">
          <button v-if="lesson" class="primary" @click="emit('lesson', lesson)">Repetir la lección</button>
          <button v-else-if="!options.online" class="primary" @click="emit('again')">Otra partida</button>
          <button v-if="!options.online && latest.match" :aria-pressed="latest.match.saved" @click="keep">{{ latest.match.saved ? 'Partida guardada ✓' : 'Guardar esta partida' }}</button>
          <button v-if="settings.chat" @click="game.say('well')">Decir «¡Bien jugado!»</button>
          <button @click="emit('leave')">Menú</button>
        </div>
        <RoomPanel v-if="options.online" />
      </Scoreboard>
      <LessonEnd v-else-if="lesson && hud.lesson?.done" :chapter="lesson" @lesson="(c) => emit('lesson', c)" @lessons="emit('lessons')" @leave="emit('leave')" />
      <div v-else-if="hud.paused" class="pause" data-pad-scope>
        <div class="box">
          <h2>{{ started && !wait ? (options.online ? 'Menú' : 'Pausa') : lesson ? lesson.name : options.map.name }}</h2>
          <p v-if="hud.padLost" class="hint" role="status">El mando se ha desconectado. Vuelve a conectarlo y pulsa un botón, o sigue sin él.</p>
          <p v-if="started && options.online && !wait" class="dim">La partida sigue mientras tanto.</p>
          <template v-if="lesson">
            <p v-if="!started && lesson === CHAPTERS[0] && !course.done.length">Te damos la bienvenida a What the Shoot. Este tutorial te enseña a jugar con misiones cortas, primero los controles y después cada modo.</p>
            <p v-if="!started" class="dim">{{ lesson.about }} Unos {{ lesson.minutes }} minutos. Puedes saltarte cualquier misión desde la pausa.</p>
            <p v-else-if="hud.lesson"><b>Misión {{ hud.lesson.index + 1 }} de {{ hud.lesson.total }}: {{ hud.lesson.title }}.</b> {{ hud.lesson.text }}</p>
          </template>
          <p v-else-if="!started || wait" class="dim">{{ mode.name }}. {{ mode.description }}</p>
          <p v-if="rules.length" class="rules"><b>Partida con modificadores</b> {{ rules.join(' · ') }}</p>
          <div class="buttons">
            <button class="primary big" data-pad-menu :data-pad-back="started && !showSettings ? '' : null" @click="play(!ready)">{{ wait ? (ready ? 'Volver' : 'Listo') : started ? (hud.waiting ? 'Entrar en la partida' : 'Seguir') : game.touch && !device.pad ? 'Toca para empezar' : 'Empezar' }}</button>
            <button v-if="wait && !ready" @click="play(false)">Pasear por el mapa</button>
            <button v-if="ready" @click="game.unready()">Ya no estoy listo</button>
            <button :data-pad-back="showSettings ? '' : null" @click="showSettings = !showSettings">Ajustes</button>
            <button v-if="started && (hud.arena || hud.chase) && !hud.alive && !options.online" @click="emit('again')">Otra partida</button>
            <button v-if="started && hud.alive && !hud.waiting" :class="{ sure }" :title="hud.arena || hud.chase ? 'Si te has quedado atrapado. Quedas eliminado' : 'Si te has quedado atrapado. Cuenta como una muerte'" @click="rebirth">{{ hud.arena?.phase === 'open' || hud.chase?.phase === 'open' ? (sure ? '¿Rendirte? No vuelves a esta partida' : 'Rendirse') : sure ? '¿Renacer? Cuenta como una muerte' : 'Renacer' }}</button>
            <template v-if="lesson">
              <button v-if="started" @click="skipMission">Saltar esta misión</button>
              <button v-if="following" @click="emit('lesson', following)">Saltar la lección</button>
              <button @click="emit('leave')">{{ course.out ? 'Salir al menú' : 'Saltar el tutorial' }}</button>
            </template>
            <button v-else @click="emit('leave')">{{ started || options.online ? 'Salir de la partida' : 'Volver' }}</button>
          </div>
          <p v-if="hint" class="hint" role="status">{{ hint }}</p>
          <RoomPanel v-if="options.online && !showSettings" />
          <SettingsPanel v-if="showSettings" in-game />
          <template v-else>
            <GiftPanel v-if="arming" :game="game" :online="options.online?.link" />
            <div v-if="free || arming" class="load">
              <Arsenal compact :shop="arming" :teams="mode.teams" :hunt="!!mode.hide" :locked="game.match.locked" :counts="game.match.rewards" />
              <small v-if="started && !wait && !arming">Los cambios llegan al reaparecer.</small>
            </div>
            <Scoreboard v-if="started && !wait && !lesson" :hud="hud" :mode="mode" plain />
            <p v-else-if="!lesson && (device.pad || !game.touch)" class="keys"><template v-for="([k, what], i) in help" :key="what">{{ i ? ' · ' : '' }}<b>{{ k }}</b> {{ what }}</template></p>
          </template>
        </div>
      </div>
    </template>
    <div v-else class="loading"><h2>{{ options.map.name }}</h2><p class="dim">Preparando el mapa…</p></div>
    <SampleAd />
  </div>
</template>

<style scoped>
.game,
canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  overflow: hidden;
}
canvas {
  display: block;
  touch-action: none;
  outline: 0;
}
.waiting {
  position: absolute;
  left: 0;
  right: 0;
  top: 16%;
  text-align: center;
  pointer-events: none;
  text-shadow: 0 1px 4px rgb(0 0 0 / 0.9);
}
.xp {
  color: var(--accent);
}
.waiting .dim {
  color: #dfe5ea;
}
.loading,
.pause {
  position: absolute;
  inset: 0;
  display: grid;
  place-content: center;
  text-align: center;
}
.loading {
  background: var(--bg);
}
.pause {
  background: rgb(10 14 18 / 0.62);
  text-align: left;
}
.box {
  width: min(680px, 94vw);
  max-height: 94dvh;
  overflow-y: auto;
  background: var(--panel);
  border: 1px solid var(--line);
  border-radius: 14px;
  padding: 22px 26px;
  display: grid;
  gap: 16px;
}
.box > * {
  min-width: 0;
}
h2 {
  font-size: 26px;
  letter-spacing: -0.01em;
}
.dim,
small,
.keys {
  color: var(--dim);
}
.keys b {
  color: var(--text);
}
.hint {
  color: var(--accent);
}
.rules {
  color: var(--accent);
}
.box .rules {
  border-left: 3px solid var(--accent);
  padding-left: 12px;
}
.box .rules b {
  display: block;
}
.buttons {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}
.sure {
  border-color: var(--accent);
  color: var(--accent);
}
.big {
  padding: 11px 32px;
  font-size: 17px;
}
.load {
  display: grid;
  gap: 8px;
  min-width: 0;
}
</style>
