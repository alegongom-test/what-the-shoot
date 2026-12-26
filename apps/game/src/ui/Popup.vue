<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue';

/**
 * Something on top of everything else that closes with Esc, with B or by pressing outside. The focus
 * goes in when it opens (to what has `data-first`) and back to where it was when it closes.
 */
defineProps<{ label: string; role?: string; dim?: boolean }>();
const emit = defineEmits<{ close: [] }>();
const root = ref<HTMLElement>();
const before = document.activeElement as HTMLElement | null;

onMounted(async () => {
  await nextTick();
  const first = root.value?.querySelector<HTMLElement>('[data-first]') ?? root.value?.querySelector<HTMLElement>('.inside button, .inside input');
  first?.focus({ preventScroll: true });
  first?.scrollIntoView({ block: 'nearest' });
});
onBeforeUnmount(() => before?.isConnected && before.focus({ preventScroll: true }));

function onKey(e: KeyboardEvent) {
  // What's below listens to Esc too: this only closes what's on top.
  e.stopPropagation();
  if (e.key === 'Escape') {
    e.preventDefault();
    emit('close');
  } else if (e.key === 'Tab') {
    const list = [...root.value!.querySelectorAll<HTMLElement>('.inside button:not(:disabled), .inside input, .inside a')];
    const i = list.indexOf(document.activeElement as HTMLElement);
    e.preventDefault();
    list[(i + (e.shiftKey ? -1 : 1) + list.length) % list.length]?.focus();
  }
}
</script>

<template>
  <Teleport to="body">
    <div ref="root" class="popup" data-pad-scope @keydown="onKey">
      <div class="shade" :class="{ dim }" data-pad-back @click="$emit('close')" />
      <div class="inside" :role="role ?? 'dialog'" :aria-label="label"><slot /></div>
    </div>
  </Teleport>
</template>

<style scoped>
.popup {
  position: fixed;
  inset: 0;
  z-index: 40;
  display: grid;
  place-items: center;
}
.shade {
  position: absolute;
  inset: 0;
}
.dim {
  background: rgb(8 11 14 / 0.7);
}
.inside {
  position: relative;
  min-height: 0;
}
</style>
