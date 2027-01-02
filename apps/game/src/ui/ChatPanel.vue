<script setup lang="ts">
import type { Hud } from '../engine/Game';
import { device, hint, padHint } from '../engine/device';
import { settings } from '../settings';
import PlayerList from './PlayerList.vue';

/** The corner: the list of players and the quick messages, what has just been said and, when asked for, the list to choose from. */
defineProps<{ hud: Hud }>();
const emit = defineEmits<{ say: [phrase: string]; roster: [] }>();
</script>

<template>
  <div class="chat" :class="{ horde: hud.horde || hud.hunt }">
    <slot />
    <PlayerList v-if="settings.roster && !(hud.lesson && hud.lab) && !hud.talk && !hud.board && !hud.over && !hud.shop && !hud.calm && (hud.alive || hud.horde || hud.watch) && !(hud.hunt?.hunter && hud.hunt.phase === 'choose')" :hud="hud" />
    <TransitionGroup v-if="settings.chat" name="said" tag="ul" class="says" role="log" aria-label="Mensajes">
      <li v-for="s in hud.says" :key="s.id"><b :style="{ color: `color-mix(in srgb, ${s.color} 65%, #fff)` }">{{ s.name }}</b> {{ s.text }}</li>
    </TransitionGroup>
    <div v-if="hud.talk" class="list" role="group" aria-label="Mensajes rápidos">
      <button v-for="(p, i) in hud.phrases" :key="p.id" :class="{ on: device.pad && i === hud.talkAt }" @click="emit('say', p.id)"><kbd v-if="hint('chat') && !device.pad && (i < 10 || hint('gate'))">{{ i < 10 ? (i + 1) % 10 : hint('gate') }}</kbd>{{ p.text }}</button>
      <button :class="{ on: device.pad && hud.talkAt === hud.phrases.length }" @click="emit('roster')"><kbd v-if="hint('roster') && !device.pad">{{ hint('roster') }}</kbd>{{ settings.roster ? 'Ocultar' : 'Mostrar' }} la lista de jugadores</button>
      <p v-if="device.pad">Cruceta para elegir · {{ device.standard ? { xbox: 'A', playstation: '✕' }[device.brand] : padHint('jump') }} para enviar</p>
    </div>
  </div>
</template>

<style scoped>
.chat {
  position: absolute;
  left: max(22px, env(safe-area-inset-left));
  top: 40px;
  width: min(330px, 30vw);
  display: grid;
  gap: 8px;
  justify-items: start;
  pointer-events: none;
  text-shadow: 0 1px 3px rgb(0 0 0 / 0.8);
  z-index: 3;
}
/* Below the points and the shop's key. */
.chat.horde {
  top: 104px;
}
.says {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 4px;
  justify-items: start;
}
.says li {
  padding: 3px 10px;
  border-radius: 7px;
  background: rgb(18 23 28 / 0.72);
  font-size: 14px;
  line-height: 1.3;
}
.says b {
  margin-right: 3px;
}
.said-enter-active,
.said-leave-active {
  transition: opacity 0.2s;
}
.said-enter-from,
.said-leave-to {
  opacity: 0;
}
.list {
  pointer-events: auto;
  display: grid;
  gap: 2px;
  padding: 7px;
  border-radius: 10px;
  background: rgb(18 23 28 / 0.86);
}
.list button {
  min-height: 0;
  padding: 3px 9px;
  border: 0;
  border-radius: 6px;
  background: none;
  text-align: left;
  font-size: 14px;
}
.list button:hover,
.list button.on {
  background: var(--accent);
  color: var(--accent-ink);
  text-shadow: none;
}
kbd {
  display: inline-block;
  min-width: 17px;
  margin-right: 8px;
  border-radius: 4px;
  background: rgb(0 0 0 / 0.6);
  color: #fff;
  font: inherit;
  font-size: 12px;
  text-align: center;
}
.list p {
  margin: 4px 9px 0;
  font-size: 12px;
  color: var(--dim);
}
@media (pointer: coarse) {
  /* Between the ammunition and the score, above where the thumbs are. */
  .chat,
  .chat.horde {
    left: calc(max(14px, env(safe-area-inset-left)) + 116px);
    top: 64px;
    width: 30vw;
    gap: 6px;
  }
  .says li {
    padding: 2px 8px;
    font-size: 12px;
  }
  .says li:nth-last-child(n + 4) {
    display: none;
  }
  .list {
    position: fixed;
    left: 50%;
    top: 62px;
    translate: -50% 0;
    width: min(440px, 62vw);
    grid-template-columns: 1fr 1fr;
    gap: 5px;
  }
  .list button {
    min-height: 36px;
    font-size: 13px;
    background: rgb(255 255 255 / 0.08);
  }
}
</style>
