<script setup lang="ts">
import { loadMap } from '@wts/maps';
import type { MatchStart } from '@wts/net';
import { MODES, type ModeId } from '@wts/sim';
import { onBeforeUnmount, onMounted, ref, shallowRef, watchEffect } from 'vue';
import type { GameOptions } from './engine/Game';
import { device } from './engine/device';
import { link } from './engine/link';
import { startPadMenu } from './engine/padMenu';
import { character, loadout, settings } from './settings';
import CharacterEditor from './ui/CharacterEditor.vue';
import GameView from './ui/GameView.vue';
import MainMenu from './ui/MainMenu.vue';

let stopPad = () => {};
onMounted(() => (stopPad = startPadMenu()));
onBeforeUnmount(() => stopPad());
// The focus is drawn thicker while it's moved with the pad.
watchEffect(() => document.documentElement.classList.toggle('pad', device.pad));

const screen = ref<'menu' | 'character' | 'game'>('menu');
const options = shallowRef<GameOptions>();
const round = ref(0);
const error = ref('');
const joining = ref('');

/** What a match takes from the player's preferences. */
function mine() {
  const { level, bots, allies, enemies, playerName } = settings;
  return { rules: { ...settings.rules }, role: settings.role, level, bots, allies, enemies, loadout: loadout(), skin: JSON.parse(JSON.stringify(character.skin)), name: playerName.trim() || 'Yo' };
}
function open(o: GameOptions) {
  error.value = joining.value = '';
  options.value = o;
  round.value++;
  screen.value = 'game';
}

function play() {
  const map = loadMap(settings.map);
  if (map) open({ map, mode: settings.mode, ...mine() });
  else error.value = 'Ese mapa ya no existe.';
}
link.onStart = (start: MatchStart) => {
  // With the code in the address, reloading the page comes back to the match.
  history.replaceState(null, '', `${location.pathname}?room=${start.code}`);
  open({ map: start.map, mode: start.setup.mode, ...mine(), rules: start.setup.rules, online: { link, start } });
};
link.onLost = (why) => leave(why);

function leave(message = '') {
  if (link.state.code) link.leave();
  history.replaceState(null, '', location.pathname);
  error.value = message;
  screen.value = 'menu';
}

// Addresses: /?map=<id>&mode=<mode> (the editor, to try a map) and /?room=<code> (an invitation).
const q = new URLSearchParams(location.search);
const id = q.get('map');
const room = q.get('room');
if (room) {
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
}
</script>

<template>
  <GameView v-if="screen === 'game' && options" :key="round" :options="options" @leave="leave" @again="play" />
  <CharacterEditor v-else-if="screen === 'character'" @close="screen = 'menu'" />
  <MainMenu v-else :error="error" @play="play" @character="screen = 'character'" />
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
