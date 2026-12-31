# Jugar con mando

Estado: hecho. Falta probarlo con mandos reales.

## Es posible

Los navegadores leen mandos con la Gamepad API. Los de Xbox y PlayStation (DualShock 4 y DualSense), por cable o Bluetooth, suelen llegar con la misma disposición «estándar» de botones y palancas. También debería servir en móvil con un mando Bluetooth.

- El mando no aparece hasta que se pulsa un botón con la página abierta: lo exige el navegador.
- Algunos navegadores solo lo permiten por HTTPS o en `localhost`.
- Los mandos antiguos o genéricos (PSX con adaptador USB, por ejemplo) pueden llegar con los botones en otro orden. Para ellos hace falta poder reasignarlo todo, palancas incluidas.

## Controles de serie

| Acción | Xbox | PlayStation |
| --- | --- | --- |
| Moverse, mirar | Palanca izquierda, derecha | Igual |
| Disparar, apuntar | RT, LT | R2, L2 |
| Saltar, agacharse | A, B | ✕, ○ |
| Recargar, arma siguiente, anterior | X, Y, LB | □, △, L1 |
| Granada, cuchillo | RB, pulsar la palanca derecha | R1, R3 |
| Correr | Pulsar la palanca izquierda | L3 |
| Armas directas | Cruceta arriba, derecha y abajo | Igual |
| Usar recompensa | Cruceta izquierda | Igual |
| Marcador, pausa | Vista (mantener), Menú | Create (mantener), Options |
| Mensajes rápidos | Vista (tocar) | Create (tocar) |
| Lista de jugadores | La última de los mensajes rápidos | Igual |
| Pedir a un bot que abra una puerta | «Abrid esa puerta», en los mensajes rápidos | Igual |
| Fuera de la ronda: otro jugador, ver lo que ve | RT, A | R2, ✕ |

## Cómo funciona (hecho)

### En la partida

- El juego cambia solo entre mando, teclado y pantalla táctil, según lo último que se use. Los avisos muestran el botón que toca (A o ✕) y en móvil se ocultan los botones táctiles.
- Se empieza y se sigue con un botón, sin capturar el ratón. Un clic o una tecla lo vuelve a capturar.
- Zona muerta y curva en las palancas, para apuntar fino cerca del centro.
- Correr: se pulsa la palanca una vez y dura hasta soltarla.
- Agacharse es con una pulsación y apuntar, manteniendo. Las dos cosas se pueden cambiar.
- Botones con doble uso, porque no quedan libres: recargar llama al ascensor cuando se está cerca y, con el cargador lleno o sin balas de reserva, también compra del baúl y quita torretas y barricadas. En No muertos, el del arma recogida (cruceta abajo) abre la tienda. Allí se cambia de arma con Y y LB. En Objetos, quien se esconde copia y golpea con RT, se queda quieto con B, silba con RB y cambia de forma con X. Con la lista de mensajes abierta, la cruceta elige, A envía y B cierra.
- Vibra al disparar, al recibir daño y con las explosiones cercanas, donde el navegador lo admite.
- Si el mando se desconecta, la partida se pausa y avisa.

### Ayuda de apuntado

La vista va a la mitad de velocidad sobre un rival. No mueve la mira sola. Se activa o desactiva en Ajustes > Mando, y también vale en línea. La de la pantalla táctil es otra opción, en Ajustes > General. De serie, las dos están activadas.

### En los menús

Cruceta o palanca izquierda para moverse, A para aceptar, B para volver y la palanca derecha para desplazarse. Las listas (modo, personas, arma) se abren con A y se cierran con B; izquierda y derecha las cambian sin abrirlas. El mapa se elige en una ventana que enseña el plano de cada uno. Los colores del personaje se ajustan con tres barras, porque la ventana de color del sistema solo atiende al ratón. Sirve en el menú, la sala, la pausa, los ajustes, la tienda y al reaparecer. Quedan fuera el editor de mapas, que necesita ratón, y escribir texto, que necesita teclado.

### Dónde está

| Fichero de `apps/game/src/engine` | Qué hace |
| --- | --- |
| `gamepad.ts` | Botones, ejes, nombres y ajustes guardados |
| `padInput.ts` | Convierte el mando en lo que quiere el jugador |
| `padMenu.ts` | Mueve el foco por los menús |
| `../ui/Popup.vue`, `Choice.vue`, `MapPicker.vue`, `ColorField.vue` | Ventanas y listas que sirven con mando, teclado, ratón y táctil. No se usan los `<select>` del navegador: un mando no puede abrirlos |
| `device.ts` | Qué se está usando, avisos y vibración |

## Pruebas

- Automáticas: zona muerta, reasignación, pulsaciones cortas, cambio de dispositivo, botones con doble uso y movimiento por los menús.
- En Chrome, con un mando simulado: menús, partida, tienda, muerte, desconexión y vuelta al teclado.
- **Falta con mandos reales:** la sensibilidad, la vibración y la disposición de botones de cada modelo, en ordenador y en móvil.
