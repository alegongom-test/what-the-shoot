<script setup lang="ts">
import { KEPT, levelOf, MEDALS, noTotals, progressOf, type GlobalStats, type MatchList, type Ranking, type RankingId, type Source, type StoredMatch, type Totals } from '@wts/account';
import { modeById } from '@wts/sim';
import { computed, onMounted, ref, shallowRef, watch } from 'vue';
import { account, changePassword, deleteAccount, globalFigures, keepMatch, myMatches, myStats, rankingOf, rename, signOut, withGoogle } from '../account';
import Choice from './Choice.vue';
import { num, RANKING_LIST, rankValue, time, when } from './figures';
import TotalsView from './TotalsView.vue';

const emit = defineEmits<{ out: [] }>();
const TABS = [['stats', 'Mis números'], ['matches', 'Partidas'], ['ranking', 'Clasificación'], ['all', 'Todo el mundo'], ['me', 'Cuenta']] as const;
const LISTS = [['recent', 'Últimas'], ['best', 'Mejores'], ['saved', 'Guardadas']] as const;
const tab = ref<(typeof TABS)[number][0]>('stats');
/** Online and against bots never mix. */
const source = ref<Source>('online');
const list = ref<MatchList>('recent');
const by = ref<RankingId>('xp');
const error = ref('');
const busy = ref(false);
const stats = shallowRef<{ local: Totals; online: Totals } | null>(null);
const matches = shallowRef<StoredMatch[]>([]);
const ranking = shallowRef<Ranking | null>(null);
const everybody = shallowRef<GlobalStats | null>(null);

/** Only the last thing asked for counts, however late the previous one arrives. */
let turn = 0;
async function load<T>(ask: () => Promise<T>, got: (v: T) => void) {
  const mine = ++turn;
  error.value = '';
  busy.value = true;
  try {
    const v = await ask();
    if (mine === turn) got(v);
  } catch (e) {
    if (mine === turn) error.value = (e as Error).message;
  }
  if (mine === turn) busy.value = false;
}
function refresh() {
  if (tab.value === 'stats') void load(myStats, (v) => (stats.value = v));
  else if (tab.value === 'matches') void load(() => myMatches(list.value, source.value), (v) => (matches.value = v));
  else if (tab.value === 'ranking') void load(() => rankingOf(source.value, by.value), (v) => (ranking.value = v));
  else if (tab.value === 'all') void load(globalFigures, (v) => (everybody.value = v));
  else error.value = '';
}
onMounted(refresh);
watch([tab, source, list, by], refresh);

const both = computed(() => stats.value ?? { local: noTotals(), online: noTotals() });
const xp = computed(() => both.value.local.xp + both.value.online.xp);
const level = computed(() => levelOf(xp.value));
/** Medals count everything played, wherever it was. */
const medals = computed(() => MEDALS.map((m) => ({ ...m, now: progressOf(m, both.value) })).sort((a, b) => b.now / b.goal - a.now / a.goal));

async function toggle(m: StoredMatch) {
  await load(() => keepMatch(m.id, !m.saved), () => {});
  if (!error.value) refresh();
}

// ---------- the account ----------
const name = ref(account.profile?.name ?? '');
const [old, fresh, bye] = [ref(''), ref(''), ref('')];
const leaving = ref(false);
const message = ref('');
async function act(f: () => Promise<unknown>, done: string) {
  message.value = '';
  await load(f, () => (message.value = done));
}
const change = () => act(() => changePassword(old.value, fresh.value), 'Contraseña cambiada. Se ha cerrado la sesión en los demás dispositivos.').then(() => (error.value ? undefined : (old.value = fresh.value = '')));
const out = (f: () => Promise<unknown>) => load(f, () => emit('out'));
</script>

<template>
  <div class="account">
    <div class="seg tabs" role="group" aria-label="Apartados de la cuenta">
      <button v-for="[id, n] in TABS" :key="id" :class="{ on: tab === id }" :aria-pressed="tab === id" @click="tab = id">{{ n }}</button>
    </div>
    <div v-if="tab !== 'me'" class="row">
      <span class="seg" role="group" aria-label="Partidas que cuentan">
        <button :class="{ on: source === 'online' }" :aria-pressed="source === 'online'" @click="source = 'online'">En línea</button>
        <button :class="{ on: source === 'local' }" :aria-pressed="source === 'local'" @click="source = 'local'">Contra bots</button>
      </span>
      <span v-if="tab === 'matches'" class="seg" role="group" aria-label="Lista de partidas">
        <button v-for="[id, n] in LISTS" :key="id" :class="{ on: list === id }" :aria-pressed="list === id" @click="list = id">{{ n }}</button>
      </span>
      <Choice v-if="tab === 'ranking'" v-model="by" label="Ordenar por" :options="RANKING_LIST.map(([id, n]) => ({ id, name: n }))" />
    </div>
    <p v-if="error" class="error" role="alert">{{ error }}</p>

    <template v-if="tab === 'stats' && stats">
      <div class="level">
        <b>Nivel {{ level.level }}</b><span class="dim">{{ num(level.into) }} de {{ num(level.size) }} para el siguiente</span>
        <div class="bar"><i :style="{ width: `${(100 * level.into) / level.size}%` }" /></div>
      </div>
      <TotalsView v-if="stats[source].matches" :totals="stats[source]" />
      <p v-else class="dim">{{ source === 'online' ? 'Aún no has terminado ninguna partida en línea.' : 'Aún no has terminado ninguna partida contra bots.' }}</p>
      <section>
        <h3>Logros <small class="dim">{{ medals.filter((m) => m.now >= m.goal).length }} de {{ medals.length }}</small></h3>
        <ul class="medals"><li v-for="m in medals" :key="m.id" :class="{ won: m.now >= m.goal }"><b>{{ m.name }}</b><small>{{ m.tell }}</small><small>{{ m.now >= m.goal ? 'Conseguida' : `${num(m.now)} de ${num(m.goal)}` }}</small></li></ul>
      </section>
    </template>

    <template v-else-if="tab === 'matches'">
      <p class="dim">{{ { recent: `Tus últimas ${KEPT.recent} partidas.`, best: `Las ${KEPT.best} que más experiencia te han dado.`, saved: `Hasta ${KEPT.saved} que elijas tú: no se borran.` }[list] }}</p>
      <ul v-if="matches.length" class="matches">
        <li v-for="m in matches" :key="m.id">
          <span class="what"><b>{{ modeById(m.result.mode).name }}</b> en {{ m.result.mapName }}<small>{{ when(m.at) }} · {{ time(m.result.seconds) }}{{ m.result.left ? ' · sin terminar' : '' }}</small></span>
          <span class="how"><b :class="{ win: m.result.won, lose: m.result.won === false }">{{ m.result.round ? `Ronda ${m.result.round}` : m.result.won === null ? `${m.result.place}.º` : m.result.won ? 'Victoria' : 'Derrota' }}</b><small>{{ m.result.kills }} / {{ m.result.deaths }} / {{ m.result.assists }}</small></span>
          <span class="xp"><template v-if="m.odd.length">No cuenta: cifras imposibles</template><template v-else>+{{ num(m.worth) }}</template></span>
          <button :class="{ on: m.saved }" :aria-pressed="m.saved" :disabled="busy" @click="toggle(m)">{{ m.saved ? 'Quitar' : 'Guardar' }}</button>
        </li>
      </ul>
      <p v-else-if="!busy" class="dim">Todavía no hay ninguna.</p>
    </template>

    <template v-else-if="tab === 'ranking' && ranking">
      <table v-if="ranking.rows.length">
        <thead><tr><th>Puesto</th><th>Nombre</th><th>{{ RANKING_LIST.find(([id]) => id === by)![1] }}</th><th>Partidas</th></tr></thead>
        <tbody><tr v-for="r in [...ranking.rows, ...(ranking.mine ? [ranking.mine] : [])]" :key="r.place + r.name" :class="{ me: r.me }"><td>{{ r.place }}</td><td>{{ r.name }}</td><td>{{ rankValue(by, r.value) }}</td><td>{{ num(r.matches) }}</td></tr></tbody>
      </table>
      <p v-else class="dim">Aún no hay nadie en esta clasificación.</p>
      <p v-if="by === 'ratio'" class="dim">Hacen falta 10 partidas para aparecer.</p>
    </template>

    <template v-else-if="tab === 'all' && everybody">
      <p class="dim">{{ num(everybody.players) }} jugadores, {{ num(everybody.active) }} en las últimas 24 horas. Se calcula cada {{ everybody.every }} minutos; la última vez, {{ when(everybody.at) }}.</p>
      <TotalsView v-if="everybody[source].matches" :totals="everybody[source]" />
      <p v-else class="dim">Aún no se ha terminado ninguna partida de este tipo.</p>
    </template>

    <template v-else-if="tab === 'me' && account.profile">
      <p v-if="message" class="note" role="status">{{ message }}</p>
      <form class="row" @submit.prevent="act(() => rename(name), 'Nombre cambiado.')">
        <label>Nombre en el juego<input v-model="name" maxlength="16" required /></label><button :disabled="busy">Cambiar nombre</button>
      </form>
      <p class="dim">Correo: {{ account.profile.email }}</p>
      <form v-if="account.profile.password" class="row" @submit.prevent="change">
        <input :value="account.profile.email" type="email" autocomplete="username" hidden />
        <label>Contraseña actual<input v-model="old" type="password" required autocomplete="current-password" /></label>
        <label>Contraseña nueva<input v-model="fresh" type="password" required minlength="8" maxlength="128" autocomplete="new-password" /></label>
        <button :disabled="busy">Cambiar contraseña</button>
      </form>
      <p v-else class="dim">Entras con Google: no tienes contraseña en el juego.</p>
      <div class="row">
        <button v-if="account.info.google && account.profile.password" :disabled="busy" @click="load(() => withGoogle(true), () => {})">Conectar con Google</button>
        <button :disabled="busy" @click="out(signOut)">Cerrar sesión</button>
        <button v-if="!leaving" @click="leaving = true">Borrar mi cuenta</button>
      </div>
      <form v-if="leaving" class="bye" @submit.prevent="out(() => deleteAccount(bye))">
        <p>Se borran tu cuenta, tus personajes, tus partidas y tus estadísticas. No se puede deshacer.</p>
        <label v-if="account.profile.password">Contraseña<input v-model="bye" type="password" required autocomplete="current-password" /></label>
        <div class="row"><button class="danger" :disabled="busy">Borrar para siempre</button><button type="button" @click="leaving = false">Cancelar</button></div>
      </form>
    </template>
    <p v-else-if="busy" class="dim" role="status">Cargando…</p>
  </div>
</template>

<style scoped>
.account {
  display: grid;
  gap: 18px;
}
.tabs {
  flex-wrap: wrap;
}
.row {
  gap: 12px;
  align-items: end;
}
label {
  display: grid;
  gap: 5px;
}
.level {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 6px 12px;
  align-items: baseline;
}
.level b {
  font-size: 22px;
}
.bar {
  grid-column: 1 / -1;
  height: 8px;
  border-radius: 4px;
  background: var(--raised);
  overflow: hidden;
}
.bar i {
  display: block;
  height: 100%;
  background: var(--accent);
}
ul {
  list-style: none;
  margin: 0;
  padding: 0;
}
.medals {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(190px, 1fr));
  gap: 8px;
}
.medals li {
  display: grid;
  gap: 2px;
  border: 1px solid var(--line);
  border-radius: 8px;
  padding: 9px 12px;
}
.medals .won {
  border-color: var(--accent);
}
.medals .won b {
  color: var(--accent);
}
.matches {
  display: grid;
  gap: 8px;
}
.matches li {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 90px 80px auto;
  gap: 12px;
  align-items: center;
  border-bottom: 1px solid var(--line);
  padding-bottom: 8px;
}
.what small,
.how small {
  display: block;
}
.xp,
.how small {
  font-variant-numeric: tabular-nums;
}
.xp {
  color: var(--dim);
  font-size: 13px;
}
.win {
  color: var(--good);
}
.lose {
  color: var(--bad);
}
table {
  border-collapse: collapse;
  width: 100%;
}
th {
  text-align: left;
  color: var(--dim);
  font-size: 13px;
  font-weight: 600;
}
th,
td {
  padding: 6px 8px;
  font-variant-numeric: tabular-nums;
}
tbody tr {
  border-top: 1px solid var(--line);
}
.me td {
  color: var(--accent);
  font-weight: 700;
}
.dim,
small {
  color: var(--dim);
}
.note {
  color: var(--accent);
}
.error {
  color: #ffb4ad;
}
.bye {
  display: grid;
  gap: 12px;
  border: 1px solid var(--bad);
  border-radius: 10px;
  padding: 14px 16px;
}
.danger {
  background: #8f2a22;
}
@media (max-width: 560px) {
  .matches li {
    grid-template-columns: minmax(0, 1fr) auto;
  }
}
</style>
