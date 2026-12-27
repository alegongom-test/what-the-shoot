<script setup lang="ts">
import { ref } from 'vue';
import { account, keepSkin, wearSkin } from '../account';

/** The three places for characters of the account: which one to put on, and which one to replace. */
const busy = ref(false);
const message = ref('');
/** Replacing another character takes a second click. */
const sure = ref(-1);
async function act(f: () => Promise<void>, done: string) {
  busy.value = true;
  try {
    await f();
    message.value = done;
  } catch (e) {
    message.value = (e as Error).message;
  }
  busy.value = false;
  sure.value = -1;
}
function keep(i: number) {
  if (account.profile!.skins[i] && sure.value !== i) return void (sure.value = i);
  void act(() => keepSkin(i), 'Guardado en tu cuenta');
}
</script>

<template>
  <section v-if="account.profile">
    <h3>Mis personajes</h3>
    <ol>
      <li v-for="(s, i) in account.profile.skins" :key="i" :class="{ on: s && i === account.profile.active }">
        <b>{{ s?.name ?? 'Hueco libre' }}</b>
        <button v-if="s" :disabled="busy" @click="act(() => wearSkin(i), `Llevas ${s.name}`)">Usar</button>
        <button :disabled="busy" @click="keep(i)">{{ !s ? 'Guardar aquí' : sure === i ? `¿Sustituir ${s.name}?` : 'Sustituir' }}</button>
      </li>
    </ol>
    <p role="status">{{ message || 'Los cambios se quedan en este navegador hasta que los guardes en uno de los tres huecos.' }}</p>
  </section>
</template>

<style scoped>
ol {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 6px;
}
li {
  display: flex;
  gap: 8px;
  align-items: center;
  border: 1px solid var(--line);
  border-radius: 8px;
  padding: 6px 8px 6px 12px;
}
li.on {
  border-color: var(--accent);
}
b {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
p {
  color: var(--dim);
  font-size: 13px;
  margin-top: 8px;
}
</style>
