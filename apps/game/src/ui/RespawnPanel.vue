<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import type { Game } from '../engine/Game';
import { actionOf } from '../engine/bindings';
import { device, hint } from '../engine/device';
import { settings } from '../settings';
import Arsenal from './Arsenal.vue';

/** While waiting to come back: the weapons for the next life and the button to return. */
const props = defineProps<{ game: Game; free: boolean }>();
const hud = computed(() => props.game.hud);
const horde = computed(() => !!hud.value.horde);
const hunt = computed(() => hud.value.hunt);
/** In the menus, the pad always accepts with the same button. */
const jump = computed(() => (device.pad ? '' : hint('jump')));
/** Whoever falls while shooting is still clicking: the first ones don't count. */
const armed = ref(false);
const timer = setTimeout(() => (armed.value = true), 450);

function onKey(e: KeyboardEvent) {
  const action = actionOf(settings.keys, e.code);
  if (e.type === 'keydown' && e.code === 'Escape') props.game.pause();
  else if (action === 'scoreboard') props.game.controls.scoreboard = e.type === 'keydown';
  else if (action === 'jump') {
    if (e.type === 'keydown' && !e.repeat && armed.value) props.game.comeBack();
  } else return;
  // The space bar would also press whatever has the focus.
  e.preventDefault();
}
onMounted(() => {
  addEventListener('keydown', onKey);
  addEventListener('keyup', onKey);
});
onBeforeUnmount(() => {
  clearTimeout(timer);
  removeEventListener('keydown', onKey);
  removeEventListener('keyup', onKey);
});
</script>

<template>
  <div class="respawn" :class="{ armed }" data-pad-scope="go">
    <h2 v-if="horde">Nadie ha llegado a tiempo</h2>
    <h2 v-else-if="hunt">{{ hunt.hunter ? 'Has disparado demasiado' : `Te ha encontrado ${hud.killedBy || 'alguien'}` }}</h2>
    <h2 v-else>{{ hud.killedBy ? `Te ha eliminado ${hud.killedBy}` : 'Has caído' }}</h2>
    <div v-if="free" class="panel">
      <Arsenal compact :teams="game.match.mode.teams" :hunt="!!game.match.mode.hide" :locked="game.match.locked" />
    </div>
    <p v-if="horde">Vuelves en la ronda siguiente, con las armas que has comprado.</p>
    <p v-else-if="hunt">{{ hunt.hunter ? 'Vuelves' : 'Vuelves como cazador' }} en {{ hud.respawnIn }} s</p>
    <button v-else class="primary back" :disabled="hud.backIn > 0" @click="game.comeBack()">
      {{ hud.backIn > 0 ? `Volver al campo de batalla en ${hud.backIn}` : 'Volver al campo de batalla' }}
    </button>
    <p v-if="!horde && !hunt">Vuelves sin pulsar nada en {{ hud.respawnIn }} s<template v-if="jump"> · también con <b>{{ jump }}</b></template></p>
    <button v-if="game.touch" class="ghost pause" @click="game.pause()">Pausa</button>
  </div>
</template>

<style scoped>
.respawn {
  position: absolute;
  inset: auto 0 0;
  padding: 40px max(16px, env(safe-area-inset-right)) max(18px, env(safe-area-inset-bottom)) max(16px, env(safe-area-inset-left));
  background: linear-gradient(transparent, rgb(8 11 14 / 0.82) 45%);
  display: grid;
  justify-items: center;
  gap: 10px;
  text-align: center;
  pointer-events: none;
  animation: in 0.45s ease-out;
}
.armed {
  pointer-events: auto;
}
@keyframes in {
  from {
    opacity: 0;
  }
}
h2 {
  font-size: 22px;
}
h2,
p {
  text-shadow: 0 1px 4px rgb(0 0 0 / 0.9);
}
.panel {
  text-align: left;
  width: min(940px, 100%);
}
.back {
  min-width: 300px;
  padding: 11px 26px;
  font-size: 17px;
  font-variant-numeric: tabular-nums;
}
.back:disabled {
  opacity: 0.75;
}
.pause {
  position: absolute;
  right: max(16px, env(safe-area-inset-right));
  bottom: max(18px, env(safe-area-inset-bottom));
}
@media (max-height: 480px) {
  .respawn {
    gap: 6px;
    padding-top: 16px;
    padding-bottom: max(8px, env(safe-area-inset-bottom));
  }
  h2 {
    font-size: 17px;
  }
  .back {
    padding: 8px 20px;
    font-size: 15px;
  }
}
</style>
