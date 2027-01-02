<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import type { Game } from '../engine/Game';
import { actionOf } from '../engine/bindings';
import { device, hint } from '../engine/device';
import { settings } from '../settings';
import Arsenal from './Arsenal.vue';

/** While waiting to come back: the weapons for the next life and the button to return. */
const props = defineProps<{ game: Game; free: boolean; /** Against bots: another one can start right now. */ solo?: boolean }>();
defineEmits<{ again: [] }>();
const hud = computed(() => props.game.hud);
const horde = computed(() => !!hud.value.horde);
const hunt = computed(() => hud.value.hunt);
/** In the menus, the pad always accepts with the same button. */
const jump = computed(() => (device.pad ? '' : hint('jump')));
const arena = computed(() => hud.value.arena);
/** Out for good: whoever seeks and runs out of health and, in the hunger games, everybody. */
const chase = computed(() => hud.value.chase);
const lost = computed(() => !!hunt.value?.hunter || !!arena.value || !!chase.value);
/** Out, until the next round or for good, looking at somebody. */
const watch = computed(() => (horde.value || lost.value ? hud.value.watch : null));
const touching = computed(() => props.game.touch && !device.pad);
const fire = computed(() => hint('fire'));
/** Whoever falls while shooting is still clicking: the first ones don't count. */
const armed = ref(false);
const timer = setTimeout(() => (armed.value = true), 450);

function onKey(e: KeyboardEvent) {
  const action = actionOf(settings.keys, e.code);
  if (e.type === 'keydown' && e.code === 'Escape') props.game.pause();
  else if (action === 'scoreboard') props.game.controls.scoreboard = e.type === 'keydown';
  else if (action === 'chat') props.game.controls.talk ||= e.type === 'keydown' && !e.repeat;
  else if (action === 'roster') props.game.controls.roster ||= e.type === 'keydown' && !e.repeat;
  else if (action === 'jump') {
    // (Whoever is out has nothing to come back to.)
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
  <div class="respawn" :class="{ armed, watching: watch }" data-pad-scope="go">
    <template v-if="watch">
      <h2>Ves lo que ve {{ watch.name }}</h2>
      <div v-if="touching && watch.many" class="who">
        <button aria-label="Jugador anterior" @click="game.watchNext(-1)">‹ Anterior</button>
        <button aria-label="Jugador siguiente" @click="game.watchNext(1)">Siguiente ›</button>
      </div>
      <p v-else-if="watch.many"><b>{{ fire }}</b> otro jugador</p>
    </template>
    <h2 v-else-if="hud.how === 'sea' && !hud.killedBy">Te has caído al agua</h2>
    <h2 v-else-if="horde">Nadie ha llegado a tiempo</h2>
    <h2 v-else-if="hunt">{{ lost ? 'Te has quedado sin vida' : `Te ha encontrado ${hud.killedBy || 'alguien'}` }}</h2>
    <h2 v-else>{{ hud.killedBy ? `Te ha eliminado ${hud.killedBy}` : hud.how === 'reborn' ? 'Empiezas de nuevo' : 'Has caído' }}</h2>
    <p v-if="arena?.place" class="place"><b>{{ arena.place }}.º</b> de {{ arena.total }}</p>
    <div v-if="free" class="panel">
      <Arsenal compact :teams="game.match.mode.teams" :hunt="!!game.match.mode.hide" :locked="game.match.locked" :counts="game.match.rewards" />
    </div>
    <p v-if="horde">Vuelves en la ronda siguiente{{ watch ? '' : ', con las armas que has comprado' }}.</p>
    <template v-else-if="arena">
      <p>{{ arena.place ? `Quedan ${arena.alive}.` : 'La partida ya había empezado: juegas en la siguiente.' }}{{ solo && !touching ? ' Puedes mirar cómo acaba o empezar otra desde la pausa.' : '' }}</p>
      <button v-if="solo && touching" class="primary" @click="$emit('again')">Otra partida</button>
    </template>
    <template v-else-if="chase">
      <p>{{ chase.role === 'ground' ? (chase.alive === 1 ? 'Queda uno de los tuyos.' : `Quedan ${chase.alive} de los tuyos.`) : 'Tu compañero sigue solo.' }}{{ solo && !touching ? ' Puedes mirar cómo acaba o empezar otra desde la pausa.' : '' }}</p>
      <button v-if="solo && touching" class="primary" @click="$emit('again')">Otra partida</button>
    </template>
    <p v-else-if="lost">Eliminado: no vuelves en esta partida. Si caen todos los cazadores, ganan los objetos.</p>
    <p v-else-if="hunt">Vuelves como cazador en {{ hud.respawnIn }} s</p>
    <button v-else class="primary back" :disabled="hud.backIn > 0" @click="game.comeBack()">
      {{ hud.backIn > 0 ? `Volver al campo de batalla en ${hud.backIn}` : 'Volver al campo de batalla' }}
    </button>
    <p v-if="!horde && !lost && !hunt">Vuelves sin pulsar nada en {{ hud.respawnIn }} s<template v-if="jump"> · también con <b>{{ jump }}</b></template></p>
    <p v-if="settings.chat && hint('chat') && !touching" class="talk"><b>{{ hint('chat') }}</b> mensajes</p>
    <div v-if="game.touch" class="side">
      <button v-if="settings.chat" class="ghost" @click="game.toggleTalk()">Mensajes</button>
      <button class="ghost" @click="game.pause()">Pausa</button>
    </div>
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
.place b {
  font-size: 30px;
  color: var(--accent);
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
.side {
  display: flex;
  gap: 8px;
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
