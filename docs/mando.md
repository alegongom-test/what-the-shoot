# Plan: jugar con mando

Estado: el menú de configuración (paso 2) está hecho, en Ajustes > Mando. Falta que el mando sirva para jugar.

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
| Recargar, cambiar de arma | X, Y | □, △ |
| Granada | RB | R1 |
| Correr | Pulsar la palanca izquierda | L3 |
| Armas directas | Cruceta | Cruceta |
| Marcador, pausa | Vista, Menú | Create, Options |

## Pasos

### 1. Jugar

- `engine/gamepad.ts`: lee el mando en cada imagen y escribe en `Controls`, igual que hacen ya el teclado y los botones táctiles. La simulación y las partidas en línea no cambian.
- Zona muerta y curva en las palancas, para apuntar fino cerca del centro.
- Empezar y seguir con un botón, sin capturar el ratón.
- Cambio automático entre teclado y mando según lo último que se use.
- Si el mando se desconecta, pausa.

### 2. Configurar (hecho)

- Sección «Mando» en Ajustes: reasignar botones con el mismo sistema que las teclas, sensibilidad, zona muerta, invertir el eje, cambiar las palancas de lado y vibración.
- Nombres de botones según el mando (A o ✕). En las ayudas de la partida llegarán con el paso 1.
- Dibujo del mando que se ilumina con lo que se pulsa, y asistente para asignar las palancas.
- Pulsar la palanca derecha es el cuchillo. La cruceta izquierda queda para las recompensas.

- Falta decidir el botón de la tienda del modo No muertos. El ascensor puede usar el de recargar cuando se está cerca.

### 3. Que se juegue bien

- Ayuda de apuntado: reutiliza la del móvil, que frena la vista sobre un rival, ajustada a la palanca.
- Vibración al disparar y al recibir daño, donde el navegador la admita.

### 4. Menús con el mando

- Mover el foco con la cruceta, aceptar con A y volver con B, en el menú, la sala y la pausa. El editor de mapas se queda con ratón.

## Pruebas

- Automáticas: un mando simulado para la zona muerta, la reasignación, las pulsaciones cortas y la desconexión.
- A mano: hace falta un mando real de cada tipo. La vibración y la disposición de los botones no se pueden dar por buenas sin él.

## Por decidir

1. **Ayuda de apuntado en línea.** Propuesta: activa con mando, como ya lo está en móvil. Sin ella, quien juega con mando sale perdiendo frente al ratón.
2. **Alcance de la primera entrega.** Propuesta: pasos 1, 2 y 3 juntos, y los menús después.
3. **Mandos disponibles para probar.** De ellos depende cuáles se dan por comprobados.
