<script setup lang="ts">
import { describeRules, modeById, rulesFor, type RuleId } from '@wts/sim';
import { computed } from 'vue';
import { settings } from '../settings';
import Choice from './Choice.vue';

/** What the chosen mode lets one change. What's as usual isn't kept. */
const mode = computed(() => modeById(settings.mode));
const rules = computed(() => rulesFor(mode.value).map((r) => ({ id: r.id, name: r.name, value: settings.rules[r.id] ?? r.usual, usual: r.usual, options: r.values.map((v) => ({ id: v, name: r.label(v) })) })));
const changed = computed(() => describeRules(settings.rules, mode.value).length > 0);
function set(id: RuleId, v: number, usual: number) {
  const { [id]: _, ...rest } = settings.rules;
  settings.rules = v === usual ? rest : { ...rest, [id]: v };
}
</script>

<template>
  <div class="rules">
    <div class="list">
      <div v-for="r in rules" :key="r.id" class="rule" :class="{ on: r.value !== r.usual }"><span>{{ r.name }}</span><Choice :model-value="r.value" :label="r.name" :options="r.options" @update:model-value="set(r.id, $event, r.usual)" /></div>
    </div>
    <p class="dim">{{ changed ? 'Quien juegue contigo verá un aviso con lo que has cambiado.' : 'Todo está como siempre.' }} <button v-if="changed" type="button" @click="settings.rules = {}">Volver a lo habitual</button></p>
  </div>
</template>

<style scoped>
.rules {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  width: 100%;
  gap: 10px;
}
.list {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(230px, 100%), 1fr));
  gap: 8px 22px;
  max-width: 760px;
}
.rule {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.rule.on span {
  color: var(--accent);
}
.dim {
  color: var(--dim);
}
.dim button {
  margin-left: 6px;
}
</style>
