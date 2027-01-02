<script setup lang="ts">
import { loadMap, RANDOM_MAP, randomMap } from '@wts/maps';
import type { MatchStart } from '@wts/net';
import { MODES, type ModeId } from '@wts/sim';
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch, watchEffect } from 'vue';
import { account, askMedals, countMedals, entered, finished, lookWho, mayPlayOnline, seeMedals } from './account';
import type { Chapter } from './course/course';
import { begins, leaveCourse, left } from './course/progress';
import type { GameOptions } from './engine/Game';
import { device } from './engine/device';
import { link } from './engine/link';
import { startPadMenu } from './engine/padMenu';
import { character, loadout, settings } from './settings';
import CharacterEditor from './ui/CharacterEditor.vue';
import GameView from './ui/GameView.vue';
import LessonsScreen from './ui/LessonsScreen.vue';
import LoginPanel from './ui/LoginPanel.vue';
import MainMenu from './ui/MainMenu.vue';
import MedalToast from './ui/MedalToast.vue';

let stopPad = () => {};
onMounted(() => (stopPad = startPadMenu()));
onBeforeUnmount(() => stopPad());
// The focus is drawn thicker while it's moved with the pad.
watchEffect(() => document.documentElement.classList.toggle('pad', device.pad));

const screen = ref<'menu' | 'character' | 'lessons' | 'game'>('menu');
const options = shallowRef<GameOptions>();
const round = ref(0);
const error = ref('');
const joining = ref('');

/** What a match takes from the player's preferences. */
function mine() {
  const { level, bots, allies, enemies, playerName } = settings;
  return { rules: { ...settings.rules }, role: settings.role, part: settings.part, level, bots, allies, enemies, loadout: loadout(), skin: JSON.parse(JSON.stringify(character.skin)), name: playerName.trim() || 'Yo' };
}
function open(o: GameOptions) {
  error.value = joining.value = '';
  options.value = o;
  void countMedals();
  round.value++;
  screen.value = 'game';
}

function play() {
  // By chance, never the same one twice in a row.
  const map = settings.map === RANDOM_MAP ? randomMap(options.value?.map.id).build() : loadMap(settings.map);
  if (map) open({ map, mode: settings.mode, ...mine(), onResult: finished, onProgress: seeMedals });
  else error.value = 'Ese mapa ya no existe.';
}
/** A lesson of the tutorial: always the same match, whatever one likes to play. */
function study(lesson: Chapter) {
  const { map, mode, level = 'easy', bots = 0, allies = 0, enemies = 0, rules = {}, role = 'any', seat = 'any' } = lesson;
  open({ map: loadMap(map)!, mode, ...mine(), level, bots, allies, enemies, rules, role, part: seat, ...(lesson.loadout && { loadout: lesson.loadout }), lesson });
}
/** Out of a lesson. Whoever goes away from the tutorial isn't put in it again. */
function leaveLesson(to: 'menu' | 'lessons') {
  leaveCourse();
  leave();
  screen.value = to;
}
link.onStart = (start: MatchStart) => {
  // With the code in the address, reloading the page comes back to the match.
  history.replaceState(null, '', `${location.pathname}?room=${start.code}`);
  open({ map: start.map, mode: start.setup.mode, ...mine(), rules: start.setup.rules, online: { link, start }, onEnd: () => void askMedals() });
};
link.onLost = (why) => leave(why);

function leave(message = '') {
  if (options.value?.online && screen.value === 'game') void askMedals();
  if (link.state.code) link.leave();
  history.replaceState(null, '', location.pathname);
  error.value = message;
  screen.value = 'menu';
}

// Addresses: /?map=<id>&mode=<mode> (the editor, to try a map) and /?room=<code> (an invitation).
// And what comes back from a mail (/?reset=1&token=…) or from Google (/?error=…).
const q = new URLSearchParams(location.search);
const id = q.get('map');
const room = q.get('room');
const token = ref(q.get('reset') ? (q.get('token') ?? '') : '');
const failed = q.get('error');
const note = !failed ? '' : q.get('reset') ? 'El enlace ha caducado o ya se ha usado. Pide otro.' : failed === 'account_not_linked' ? 'Ya hay una cuenta con ese correo. Entra con tu contraseña y conecta Google desde «Cuenta».' : 'No se ha podido entrar con Google.';
if (failed || token.value) {
  // The pass doesn't stay in the address or in the history.
  for (const k of ['error', 'error_description', 'reset', 'token', 'state']) q.delete(k);
  history.replaceState(null, '', location.pathname + (q.size ? `?${q}` : ''));
}
const inside = computed(() => entered() && !token.value);
void lookWho();
// Whoever leaves the account leaves the match server too.
watch(() => account.status, (s) => s === 'out' && link.close());
let arrived = false;
watch(inside, (yes) => {
  if (!yes || arrived) return;
  arrived = true;
  arrive();
}, { immediate: true });

function arrive() {
  if (note) error.value = note;
  if (room && !mayPlayOnline()) {
    history.replaceState(null, '', location.pathname);
    error.value = 'Para entrar en una partida con otras personas hay que iniciar sesión.';
  } else if (room) {
    joining.value = room.toUpperCase();
    link.join(room).then(
      // Either the match opens, or the server says why not.
      () => setTimeout(() => {
        if (screen.value === 'game') return;
        error.value = link.state.error || 'El servidor no responde.';
        joining.value = '';
        history.replaceState(null, '', location.pathname);
      }, 2500),
      (e: Error) => {
        joining.value = '';
        error.value = e.message;
      },
    );
  } else if (id) {
    history.replaceState(null, '', location.pathname);
    settings.map = id;
    const mode = q.get('mode');
    if (MODES.some((m) => m.id === mode)) settings.mode = mode as ModeId;
    play();
  } else if (!note && begins()) study(left.value[0]!);
}
</script>

<template>
  <LoginPanel v-if="!inside" :token="token" :note="note" @reset="token = ''" />
  <GameView v-else-if="screen === 'game' && options" :key="round" :options="options" @leave="(m) => (options!.lesson && !m ? leaveLesson('menu') : leave(m))" @again="play" @lesson="study" @lessons="leaveLesson('lessons')" />
  <CharacterEditor v-else-if="screen === 'character'" @close="screen = 'menu'" />
  <LessonsScreen v-else-if="screen === 'lessons'" @lesson="study" @close="screen = 'menu'" />
  <MainMenu v-else :error="error" @play="play" @character="screen = 'character'" @lessons="screen = 'lessons'" @lesson="study" />
  <MedalToast />
  <div v-if="joining" class="joining" role="status">Entrando en la partida {{ joining }}…</div>
</template>

<style scoped>
.joining {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  background: rgb(18 23 28 / 0.86);
  font-size: 20px;
  z-index: 10;
}
</style>
