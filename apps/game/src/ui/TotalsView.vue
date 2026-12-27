<script setup lang="ts">
import type { Totals } from '@wts/account';
import { modeById, weaponName, type ModeId } from '@wts/sim';
import { computed } from 'vue';
import { mapName, num, pct, ratio, time, top } from './figures';

/** Sums of one person or of everybody: figures, and what's used and played the most. */
const props = defineProps<{ totals: Totals }>();
const figures = computed(() => {
  const t = props.totals;
  return [
    ['Partidas', num(t.matches)], ['Victorias', num(t.wins)], ['Tiempo jugado', time(t.seconds)], ['Bajas', num(t.kills)], ['Muertes', num(t.deaths)], ['Asistencias', num(t.assists)],
    ['Bajas por muerte', ratio(t.kills, t.deaths)], ['A la cabeza', pct(t.heads, t.kills)], ['Balas gastadas', num(t.shots)], ['Puntería', t.aimed ? pct(t.landed, t.aimed) : '—'], ['Mejor racha', num(t.streak)], ['Más bajas en una partida', num(t.bestKills)],
    ['Ronda más alta', num(t.round)], ['Jefes', num(t.bosses)], ['Reparaciones', num(t.mends)],
  ];
});
const lists = computed(() => {
  const { weapons, maps, modes } = props.totals;
  return [
    { name: 'Armas con más bajas', rows: top(weapons, (w) => w.kills).map(([id, w]) => [weaponName(id), w.kills, `${num(w.kills)} bajas`] as const) },
    { name: 'Mapas más jugados', rows: top(maps, (m) => m.n).map(([id, m]) => [mapName(id), m.n, `${num(m.n)} · ${time(m.seconds)}`] as const) },
    { name: 'Modos más jugados', rows: top(modes, (m) => m.n).map(([id, m]) => [modeById(id as ModeId)?.name ?? id, m.n, num(m.n)] as const) },
  ].filter((l) => l.rows.length);
});
</script>

<template>
  <div class="totals">
    <dl><div v-for="[k, v] in figures" :key="k"><dt>{{ k }}</dt><dd>{{ v }}</dd></div></dl>
    <div class="lists">
      <section v-for="l in lists" :key="l.name">
        <h3>{{ l.name }}</h3>
        <ol><li v-for="[name, n, text] in l.rows" :key="name"><span>{{ name }}</span><b>{{ text }}</b><i :style="{ width: `${(100 * n) / l.rows[0]![1]}%` }" /></li></ol>
      </section>
    </div>
  </div>
</template>

<style scoped>
.totals {
  display: grid;
  gap: 20px;
}
dl {
  margin: 0;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(125px, 1fr));
  gap: 12px 16px;
}
dt {
  color: var(--dim);
  font-size: 13px;
}
dd {
  margin: 0;
  font-size: 19px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}
.lists {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
  gap: 20px;
}
ol {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 8px;
}
li {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 3px 10px;
}
li b {
  font-weight: 500;
  color: var(--dim);
  font-variant-numeric: tabular-nums;
}
li i {
  grid-column: 1 / -1;
  height: 4px;
  border-radius: 2px;
  background: var(--accent);
}
</style>
