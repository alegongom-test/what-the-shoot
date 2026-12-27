<script setup lang="ts">
import { closeSample, sample } from '../ads';

/** A pretend advert, to try what happens before and after a real one. */
</script>

<template>
  <div v-if="sample.on" class="ad" data-pad-scope role="dialog" aria-label="Anuncio de prueba">
    <div class="film" aria-hidden="true"><i v-for="n in 5" :key="n" :style="{ animationDelay: `${n * -0.7}s` }" /></div>
    <div class="text"><h2>Aquí iría un anuncio</h2><p>Es de prueba: no sale de este ordenador ni paga nadie.</p></div>
    <div class="foot">
      <p role="status">{{ sample.left ? `Faltan ${sample.left} s para elegir arma` : 'Ya puedes elegir arma' }}</p>
      <button :class="{ primary: !sample.left }" @click="closeSample">{{ sample.left ? 'Cerrar sin arma' : 'Continuar' }}</button>
    </div>
  </div>
</template>

<style scoped>
.ad {
  position: absolute;
  inset: 0;
  z-index: 20;
  background: #101418;
  display: grid;
  grid-template-rows: 1fr auto;
}
.film {
  position: absolute;
  inset: 0;
  overflow: hidden;
}
.film i {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 12vw;
  left: -20vw;
  background: var(--accent);
  opacity: 0.16;
  transform: skewX(-18deg);
  animation: go 3.5s linear infinite;
}
@keyframes go {
  to {
    left: 120vw;
  }
}
.text {
  position: relative;
  place-self: center;
  text-align: center;
  padding: 20px;
}
h2 {
  font-size: 32px;
}
.foot {
  position: relative;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 16px;
  padding: 14px max(20px, env(safe-area-inset-left)) max(14px, env(safe-area-inset-bottom));
  background: var(--panel);
}
@media (prefers-reduced-motion: reduce) {
  .film {
    display: none;
  }
}
</style>
