<script setup lang="ts">
import { TEAM_COLORS } from '@wts/render';
import type { ModeDef } from '@wts/sim';
import { computed } from 'vue';
import type { Hud } from '../engine/Game';

/** The table: over the game with Tab, inside the pause menu, or as the end of the match. */
const props = defineProps<{ hud: Hud; mode: ModeDef; plain?: boolean }>();
const title = computed(() => (!props.hud.over ? props.mode.name : props.hud.arena ? (props.hud.won ? 'Has ganado' : `Gana ${props.hud.arena.won || 'nadie'}`) : props.hud.chase?.won ? (props.hud.chase.won === 'ground' ? 'Ganan los de a pie' : 'Ganan los cazadores') : props.hud.hunt?.won ? `${props.hud.hunt.won === 'props' ? 'Ganan los objetos' : 'Ganan los cazadores'}` : props.hud.horde ? `Habéis llegado a la ronda ${props.hud.horde.round}` : props.hud.won === null ? 'Empate' : props.hud.won ? 'Victoria' : 'Derrota'));
const groups = computed(() => (props.hud.teams ? (['a', 'b'] as const).map((t) => ({ team: t, rows: props.hud.table.filter((r) => r.team === t) })) : [{ team: null, rows: props.hud.table }]));
const TEAM = { a: 'Azules', b: 'Rojos' };
</script>

<template>
  <div :class="plain ? 'plain' : 'board'">
    <div class="card">
      <h2 v-if="!plain" :class="{ win: hud.over && hud.won, lose: hud.over && hud.won === false }">{{ title }}</h2>
      <table v-for="g in groups" :key="g.team ?? 'all'">
        <thead>
          <tr>
            <th :style="g.team ? { color: TEAM_COLORS[g.team] } : {}">{{ g.team ? `${TEAM[g.team]} · ${hud.teams![g.team]}` : 'Nombre' }}</th>
            <th v-if="hud.arena">Puesto</th>
            <th v-else>Puntos</th>
            <th>{{ mode.hide ? 'Encontrados' : 'Bajas' }}</th>
            <th>Asist.</th>
            <th v-if="!hud.arena">{{ mode.coop ? 'Caídas' : 'Muertes' }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(r, i) in g.rows" :key="r.id" :class="{ me: r.me }"><td>{{ r.name }}<small v-if="hud.chase && r.team"> · {{ r.team === 'a' ? 'cazador' : 'a pie' }}</small></td><td>{{ hud.arena ? (r.alive && !hud.over ? 'En pie' : `${i + 1}.º`) : r.score }}</td><td>{{ r.kills }}</td><td>{{ r.assists }}</td><td v-if="!hud.arena">{{ r.deaths }}</td></tr>
        </tbody>
      </table>
      <slot />
    </div>
  </div>
</template>

<style scoped>
.board {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  pointer-events: none;
}
.board.end {
  background: rgb(10 14 18 / 0.5);
  pointer-events: auto;
}
.board .card {
  width: min(560px, 94vw);
  max-height: 92dvh;
  overflow-y: auto;
  background: rgb(18 23 28 / 0.9);
  border-radius: 14px;
  padding: 20px 24px;
}
.card {
  display: grid;
  gap: 14px;
}
h2 {
  font-size: 22px;
}
.end h2 {
  font-size: 40px;
  letter-spacing: -0.02em;
}
.win {
  color: var(--accent);
}
.lose {
  color: var(--bad);
}
table {
  width: 100%;
  border-collapse: collapse;
  font-variant-numeric: tabular-nums;
}
th {
  font-size: 13px;
  color: var(--dim);
  text-align: right;
  font-weight: 600;
  padding: 3px 8px;
}
td {
  text-align: right;
  padding: 4px 8px;
  border-top: 1px solid var(--line);
}
th:first-child,
td:first-child {
  text-align: left;
}
.me td {
  color: var(--accent);
  font-weight: 700;
}
</style>
