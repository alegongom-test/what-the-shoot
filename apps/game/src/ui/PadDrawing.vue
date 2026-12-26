<script setup lang="ts">
import { computed } from 'vue';
import type { PadBrand } from '../engine/gamepad';

/** A controller seen from above: lights up what's pressed and follows the sticks. */
const props = defineProps<{ brand: PadBrand; down: string[]; left: { x: number; y: number }; right: { x: number; y: number }; dead: number; on: boolean }>();
const TRAVEL = 11;
// What tells both brands apart is where the left stick and the D-pad go.
const at = computed(() => (props.brand === 'xbox' ? { left: [88, 74], cross: [122, 114], right: [198, 114], face: [232, 74] } : { left: [122, 114], cross: [84, 74], right: [198, 114], face: [236, 74] }));
const face = computed(() => {
  const [x, y] = at.value.face as [number, number];
  const names = props.brand === 'xbox' ? ['A', 'B', 'X', 'Y'] : ['✕', '○', '□', '△'];
  return [[0, 17], [17, 0], [-17, 0], [0, -17]].map(([dx, dy], i) => ({ code: `b${i}`, x: x + dx!, y: y + dy!, name: names[i] }));
});
const cross = computed(() => {
  const [x, y] = at.value.cross as [number, number];
  return [[0, -13], [0, 13], [-13, 0], [13, 0]].map(([dx, dy], i) => ({ code: `b${12 + i}`, x: x + dx! - 6, y: y + dy! - 6 }));
});
const top = computed(() => {
  const n = props.brand === 'xbox' ? ['LB', 'RB', 'LT', 'RT'] : ['L1', 'R1', 'L2', 'R2'];
  return [[62, 25], [206, 25], [68, 6], [212, 6]].map(([x, y], i) => ({ code: `b${4 + i}`, x: x!, y: y!, w: i < 2 ? 52 : 40, name: n[i] }));
});
const lit = (c: string) => ({ lit: props.down.includes(c) });
</script>

<template>
  <svg viewBox="0 0 320 190" :class="{ off: !on }" aria-hidden="true">
    <g v-for="b in top" :key="b.code" :class="lit(b.code)">
      <rect class="b" :x="b.x" :y="b.y" :width="b.w" height="16" rx="6" />
      <text :x="b.x + b.w / 2" :y="b.y + 8.5">{{ b.name }}</text>
    </g>
    <path class="body" d="M92 44 H228 C262 44 276 62 284 94 C292 126 300 178 270 180 C246 182 238 148 214 146 H106 C82 148 74 182 50 180 C20 178 28 126 36 94 C44 62 58 44 92 44 Z" />
    <g v-for="b in face" :key="b.code" :class="lit(b.code)">
      <circle class="b" :cx="b.x" :cy="b.y" r="9.5" />
      <text :x="b.x" :y="b.y + 0.5">{{ b.name }}</text>
    </g>
    <rect v-for="b in cross" :key="b.code" class="b" :class="lit(b.code)" :x="b.x" :y="b.y" width="12" height="12" rx="2.5" />
    <rect v-for="[c, x] in [['b8', 135], ['b9', 169]] as const" :key="c" class="b" :class="lit(c)" :x="x" y="66" width="16" height="9" rx="4.5" />
    <g v-for="[c, p, v] in [['b10', at.left, left], ['b11', at.right, right]] as const" :key="c" :class="lit(c)">
      <circle class="well" :cx="p[0]" :cy="p[1]" r="21" />
      <circle class="b" :cx="p[0]! + v.x * TRAVEL" :cy="p[1]! + v.y * TRAVEL" r="12" />
      <circle class="dead" :cx="p[0]" :cy="p[1]" :r="21 * dead" />
    </g>
  </svg>
</template>

<style scoped>
svg {
  width: min(380px, 100%);
  justify-self: center;
}
.off {
  opacity: 0.5;
}
.body {
  fill: var(--raised);
  stroke: var(--line);
  stroke-width: 1.5;
}
.b {
  fill: #394552;
  stroke: #5a6977;
}
.well {
  fill: var(--bg);
}
.dead {
  fill: none;
  stroke: var(--dim);
  stroke-dasharray: 2 2;
}
.lit .b,
.b.lit {
  fill: var(--accent);
  stroke: var(--accent);
}
text {
  fill: var(--text);
  font-size: 9px;
  font-weight: 650;
  text-anchor: middle;
  dominant-baseline: central;
}
.lit text {
  fill: var(--accent-ink);
}
</style>
