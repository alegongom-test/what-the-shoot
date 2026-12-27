<script setup lang="ts">
import { computed, watch } from 'vue';
import { medals } from '../account';

/** A medal just earned, over whatever there is on screen. If there are several, one after another. */
const now = computed(() => medals.fresh[0]);
let timer = 0;
watch(now, (m) => {
  clearTimeout(timer);
  if (m) timer = window.setTimeout(() => medals.fresh.shift(), 4500);
}, { immediate: true });
</script>

<template>
  <Transition name="medal">
    <div v-if="now" :key="now.id" class="medal" role="status">
      <svg viewBox="0 0 40 48" aria-hidden="true"><path d="M10 2h20l-6 18h-8z" fill="#c8452f" /><path d="M16 2h8l-3 18h-2z" fill="#f4efe2" /><circle cx="20" cy="32" r="14" fill="#ffc247" /><circle cx="20" cy="32" r="10.5" fill="none" stroke="#b97a12" stroke-width="1.5" /><path d="m20 24.500 2.400 4.900 5.400.8-3.900 3.800.9 5.400-4.800-2.500-4.800 2.500.9-5.400-3.900-3.800 5.400-.8z" fill="#b97a12" /></svg>
      <p><small>Logro conseguido</small><b>{{ now.name }}</b><span>{{ now.tell }}</span></p>
    </div>
  </Transition>
</template>

<style scoped>
.medal {
  position: fixed;
  right: max(16px, env(safe-area-inset-right));
  bottom: max(120px, calc(env(safe-area-inset-bottom) + 120px));
  z-index: 20;
  display: flex;
  align-items: center;
  gap: 14px;
  max-width: min(340px, calc(100vw - 32px));
  padding: 12px 18px 12px 14px;
  border: 1px solid var(--accent);
  border-radius: 12px;
  background: rgb(18 23 28 / 0.94);
  color: var(--text);
  pointer-events: none;
}
.medal svg {
  width: 40px;
  flex: none;
}
.medal p {
  display: grid;
  gap: 1px;
  margin: 0;
}
.medal small {
  color: var(--accent);
  font-weight: 650;
}
.medal b {
  font-size: 19px;
}
.medal span {
  color: var(--dim);
  font-size: 14px;
}
.medal-enter-active,
.medal-leave-active {
  transition: opacity 0.35s, transform 0.35s;
}
.medal-enter-from,
.medal-leave-to {
  opacity: 0;
  transform: translateX(30px);
}
@media (prefers-reduced-motion: reduce) {
  .medal-enter-from,
  .medal-leave-to {
    transform: none;
  }
}
</style>
