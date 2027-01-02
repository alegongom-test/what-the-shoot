# Cuentas, estadísticas y clasificaciones

## Qué hay

- Crear cuenta, entrar, cambiar la contraseña, recuperarla y entrar con Google.
- Sin iniciar sesión solo se juega contra bots. El botón se puede quitar al compilar.
- Cada cuenta nueva empieza por el [tutorial](tutorial.md) y recuerda qué lecciones ha hecho. A las cuentas de antes no se les abre solo.
- Tres huecos de personaje por cuenta. Guardar encima de otro pide un segundo clic.
- Estadísticas, clasificaciones y partidas, siempre separadas en **en línea** y **contra bots**.
- De cada jugador se guardan las últimas 100 partidas, las 10 mejores y 5 elegidas a mano.
- Nivel y 35 medallas, que salen de las sumas: una medalla nueva también cuenta lo ya jugado. Al conseguir una, el juego avisa al momento.
- Cifras de todos los jugadores, calculadas como mucho cada 15 minutos.

## Piezas

| Pieza | Qué hace |
| --- | --- |
| `packages/account` | Lo que comparten todos: formato de una partida, límites, experiencia, medallas y pases |
| `apps/api` | El servicio `/api`: Hono, Better Auth y MongoDB. Es una función de petición a respuesta, sin nada propio de Vercel |
| `apps/server` | Las partidas en línea. Reconoce a la gente por su pase y envía los resultados |
| `apps/game/src/account.ts` | La sesión en el juego |

El servidor de partidas no usa la base de datos. El juego pide a `/api/me/ticket` un pase firmado que dura 10 minutos y se lo enseña al servidor. Al acabar la partida, el servidor envía los resultados a `/api/results`. Si no llegan, los guarda en memoria y reintenta; si se reinicia mientras tanto, se pierden.

Las partidas contra bots las cuenta el navegador. Si no hay conexión, espera a que vuelva para enviarlas.

## Trampas

Los resultados en línea los cuenta el servidor. Los de partidas contra bots los manda el navegador, así que alguien que sepa puede inventárselos: por eso van en clasificaciones aparte.

Cada partida se compara con unos máximos: bajas, disparos y daño por minuto, proporción de disparos a la cabeza, segundos por ronda, duración y partidas por hora. Si se pasa, se guarda marcada con el motivo, pero no suma ni aparece en las clasificaciones. Los máximos están en `packages/account/src/limits.ts` y se cambian con `STATS_LIMITS`, sin compilar:

```
STATS_LIMITS={"kills":25,"shots":1200,"perHour":30}
```

Esto detecta cifras imposibles. No detecta a quien apunta con un programa y se queda por debajo.

## Las cifras de todos

No hace falta ninguna tarea programada. La primera persona que las consulta pasados 15 minutos provoca el cálculo; un cerrojo en la base de datos evita que se haga dos veces a la vez, y los demás reciben las anteriores. `STATS_EVERY` cambia los minutos. Para calcularlas aunque nadie mire, existe `/api/cron/global` con la clave `CRON_SECRET`.

## Ponerlo en marcha

Todas las variables están explicadas en `.env.example`.

**Desarrollo.** `npm run dev` no necesita nada: trae una base de datos propia en `.data/`. Los correos salen por la consola. La primera vez descarga MongoDB.

**Desarrollo contra lo publicado.** Pon en `.env` `WTS_REMOTE` con la dirección del juego publicado y, si las partidas están en otra, `WTS_REMOTE_SERVER`. `npm run dev:remote` abre en <http://localhost:5190/> el juego de tu ordenador con las cuentas y las partidas de allí. No hacen falta claves ni cambiar nada en lo publicado.

- Lo que hagas se guarda de verdad: usa una cuenta de pruebas.
- Los cambios de `apps/api`, `apps/server` y de la simulación en línea no se ven hasta publicarlos. Si cambia `PROTOCOL`, las partidas en línea no dejan entrar.
- Entra con correo y contraseña: Google devuelve a la dirección publicada, no a `localhost`.
- También vale desde la dirección de red, por ejemplo en un móvil: la cookie de sesión, que exige HTTPS, se adapta al pasar por aquí.

**Vercel y otro servidor para las partidas.** Vercel sirve el juego y `/api`; las partidas en línea necesitan un proceso que no se apague.

1. Crea una base de datos en MongoDB Atlas y copia su dirección en `MONGODB_URI`.
2. Importa el repositorio en Vercel. `vercel.json` ya dice cómo se compila.
3. En Vercel pon `MONGODB_URI`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `WTS_SERVER_KEY` y `VITE_WTS_SERVER` (la dirección HTTPS del servidor de partidas).
4. En la otra máquina, `npm run build` y `npm start` con la misma `WTS_SERVER_KEY` y `WTS_API_URL` con la dirección de Vercel.

**Todo en una máquina.** `npm run build` y `npm start` con `MONGODB_URI`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` y `WTS_SERVER_KEY`. Es lo más fácil de mover: solo hace falta Node y MongoDB.

**Google.** En la consola de Google Cloud crea un cliente OAuth de tipo web y autoriza `<BETTER_AUTH_URL>/api/auth/callback/google`. Pon sus dos claves en `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET`. Sin ellas, el botón no aparece. Si ya hay una cuenta con ese correo, Google no entra en ella por su cuenta: hay que entrar con la contraseña y pulsar **Conectar con Google**.

## Pendiente

- Elegir servicio de correo. Mientras no haya, `WTS_MAIL=console` escribe el enlace en la consola del servidor y sin esa variable no se ofrece recuperar la contraseña. Se conecta en `apps/api/src/mail.ts`.
- Los correos no se verifican al crear la cuenta, por lo mismo.
- Google está sin probar con claves de verdad.
- No hay pantalla para revisar las partidas marcadas: están en la base de datos, con el campo `odd`.
