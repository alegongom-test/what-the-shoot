<script setup lang="ts">
import { computed } from 'vue';
import type { Hud } from '../engine/Game';

/** Who's playing and how they are, always in sight. The whole table is in the Scoreboard. */
const props = defineProps<{ hud: Hud }>();
const MOST = 10;
/** The first ones, and oneself wherever one is. */
const rows = computed(() => props.hud.table.filter((r, i) => i < MOST || r.me));
</script>

<template>
  <ul class="players" aria-label="Jugadores">
    <li v-for="r in rows" :key="r.id" :class="{ me: r.me, out: !r.alive, down: r.alive && r.down, seen: hud.watch?.id === r.id }">
      <i :style="{ background: r.color }" /><span>{{ r.name }}</span>
      <em v-if="!r.alive">{{ hud.arena || hud.chase ? 'eliminado' : !hud.hunt ? 'fuera' : r.team === 'a' ? 'eliminado' : 'encontrado' }}</em>
      <em v-else-if="r.down">caído · {{ r.down }} s</em>
      <b v-else>{{ r.score }}</b>
    </li>
  </ul>
</template>

<style scoped>
.players {
  list-style: none;
  margin: 0;
  padding: 5px 0;
  width: 196px;
  max-width: 100%;
  border-radius: 8px;
  background: rgb(18 23 28 / 0.6);
  font-size: 13px;
  line-height: 1.55;
}
li {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 0 10px;
}
i {
  flex: none;
  width: 7px;
  height: 7px;
  border-radius: 50%;
}
span {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
b,
em {
  flex: none;
  font-style: normal;
  font-weight: 650;
  font-variant-numeric: tabular-nums;
}
.me span {
  font-weight: 700;
  color: var(--accent);
}
.seen {
  background: rgb(255 255 255 / 0.14);
}
.down em {
  color: #ff7a6e;
}
.out {
  color: #aab4bc;
}
.out i {
  opacity: 0.4;
}
@media (max-height: 480px) {
  .players {
    width: 150px;
    padding: 3px 0;
    font-size: 11px;
    line-height: 1.45;
  }
  li {
    padding: 0 8px;
  }
  li:nth-child(n + 7):not(.me) {
    display: none;
  }
}
</style>
