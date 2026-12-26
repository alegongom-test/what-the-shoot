<script setup lang="ts">
import type { ButtonId } from '../engine/touchLayout';

type Icon = ButtonId | 'copy' | 'blow' | 'settle' | 'whistle';
defineProps<{ id: Icon }>();
const D: Record<Icon, string> = {
  copy: 'M4 8l6-3 6 3v7l-6 3-6-3zM4 8l6 3 6-3M10 11v7M19 4v5M16.5 6.5h5',
  blow: 'M4 8h8v9H4zM15 9l5-3M15.5 12.5H21M15 16l5 3',
  settle: 'M7 5h10v9H7zM4 19h16M9 14v5M15 14v5',
  whistle: 'M10 10h11v3h-5a5 5 0 1 1-6-3zM10 14.9v.1M5 4l2 2M11 3v3',
  stick: '',
  fire: 'M12 2v6M12 16v6M2 12h6M16 12h6M18 12a6 6 0 1 1-12 0 6 6 0 0 1 12 0',
  aim: 'M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0M12 11.5v1',
  jump: 'M5 14l7-8 7 8M5 20h14',
  crouch: 'M5 6l7 8 7-8M5 20h14',
  reload: 'M19 12a7 7 0 1 1-2.2-5.1M19 3v5h-5',
  swap: 'M4 9h14l-4-4M20 15H6l4 4',
  nade: 'M17.5 14a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0M11 7V4h5l3 4',
  knife: 'M20 4c-6 1-10 5-12 9l3 3c4-2 8-6 9-12M10 14l-5 5M6 12l6 6',
  power: 'M13 2L5 14h6l-1 8 9-13h-6z',
  use: 'M8 10l4-5 4 5M8 14l4 5 4-5',
  shop: 'M3 4h3l2.5 11h9L20 7H7M10 19.5v.1M16.5 19.5v.1',
  chat: 'M4 5h16v11h-9l-4 4v-4H4zM8 10.5v.1M12 10.5v.1M16 10.5v.1',
  pause: 'M8 5v14M16 5v14',
};
</script>

<template>
  <i v-if="id === 'stick'" />
  <svg v-else viewBox="0 0 24 24"><path :d="D[id]" /></svg>
</template>

<style scoped>
svg {
  width: 48%;
  fill: none;
  stroke: #fff;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
}
i {
  width: 43%;
  height: 43%;
  border-radius: 50%;
  background: rgb(255 255 255 / 0.55);
}
</style>
