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
/** Out for good: whoever seeks and runs out of health. */
const lost = computed(() => !!hunt.value?.hunter);
/** Out, until the next round or for good, looking at somebody. */
const watch = computed(() => (horde.value || lost.value ? hud.value.watch : null));
const touching = computed(() => props.game.touch && !device.pad);
const fire = computed(() => hint('fire'));
const see = computed(() => hint('jump'));
/** A finger over the picture turns the camera. */
const RAD_PER_PIXEL = 0.0062;
let finger: { id: number; x: number; y: number } | null = null;
function drag(e: PointerEvent) {
  if (e.type === 'pointerdown') {
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    finger ??= { id: e.pointerId, x: e.clientX, y: e.clientY };
  } else if (finger?.id === e.pointerId) {
    if (e.type !== 'pointermove') return void (finger = null);
    props.game.controls.look((e.clientX - finger.x) * RAD_PER_PIXEL, (e.clientY - finger.y) * RAD_PER_PIXEL);
    Object.assign(finger, { x: e.clientX, y: e.clientY });
  }
}
/** Whoever falls while shooting is still clicking: the first ones don't count. */
const armed = ref(false);
const timer = setTimeout(() => (armed.value = true), 450);

function onKey(e: KeyboardEvent) {
  const action = actionOf(settings.keys, e.code);
  if (e.type === 'keydown' && e.code === 'Escape') props.game.pause();
  else if (action === 'scoreboard') props.game.controls.scoreboard = e.type === 'keydown';
  else if (action === 'jump') {
    // (Whoever is out has nothing to come back to, and it's for changing the view.)
    if (e.type === 'keydown' && !e.repeat && armed.value && !horde.value && !lost.value) props.game.comeBack();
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
  <div v-if="touching && watch" class="drag" @pointerdown="drag" @pointermove="drag" @pointerup="drag" @pointercancel="drag" />
  <div class="respawn" :class="{ armed, watching: watch }" data-pad-scope="go">
    <template v-if="watch">
      <h2>{{ watch.inside ? 'Ves lo que ve' : 'Viendo a' }} {{ watch.name }}</h2>
      <div v-if="touching" class="who">
        <button v-if="watch.many" aria-label="Jugador anterior" @click="game.watchNext(-1)">‹ Anterior</button>
        <button :aria-pressed="watch.first" @click="game.watchInside()">{{ watch.first ? 'Ver desde fuera' : 'Ver lo que ve' }}</button>
        <button v-if="watch.many" aria-label="Jugador siguiente" @click="game.watchNext(1)">Siguiente ›</button>
      </div>
      <p v-else><template v-if="watch.many"><b>{{ fire }}</b> otro jugador · </template><b>{{ see }}</b> {{ watch.first ? 'ver desde fuera' : 'ver lo que ve' }}</p>
    </template>
    <h2 v-else-if="horde">Nadie ha llegado a tiempo</h2>
    <h2 v-else-if="hunt">{{ lost ? 'Te has quedado sin vida' : `Te ha encontrado ${hud.killedBy || 'alguien'}` }}</h2>
    <h2 v-else>{{ hud.killedBy ? `Te ha eliminado ${hud.killedBy}` : 'Has caído' }}</h2>
    <div v-if="free" class="panel">
      <Arsenal compact :teams="game.match.mode.teams" :hunt="!!game.match.mode.hide" :locked="game.match.locked" :counts="game.match.rewards" />
    </div>
    <p v-if="horde">Vuelves en la ronda siguiente{{ watch ? '' : ', con las armas que has comprado' }}.</p>
    <p v-else-if="lost">Eliminado: no vuelves en esta partida. Si caen todos los cazadores, ganan los objetos.</p>
    <p v-else-if="hunt">Vuelves como cazador en {{ hud.respawnIn }} s</p>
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
/* Little room taken: what matters is what's behind. */
.watching {
  padding-top: 30px;
  gap: 6px;
  background: linear-gradient(transparent, rgb(8 11 14 / 0.6));
}
.watching h2 {
  font-size: 18px;
}
.drag {
  position: absolute;
  inset: 0;
  touch-action: none;
}
.who {
  display: flex;
  gap: 8px;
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
