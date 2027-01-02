# Caza del humano

Estado: hecho, sin conexión y en línea. Falta probarlo con varias personas a la vez y ajustar los números con partidas de verdad.

## Cómo se juega

Hasta 12 jugadores: **dos cazadores** contra **diez a pie**. Una sola vida para todos. Con menos de cinco personas caza uno solo.

- **Ganan los cazadores** si no queda nadie a pie.
- **Ganan los de a pie** si caen los dos cazadores, o si alguno aguanta 10 minutos.

Antes de empezar se puede pedir helicóptero, todoterreno o ir a pie. Si nadie lo pide, o lo piden varios, se sortea; en línea van antes quienes no han cazado en la partida anterior. Hay 12 segundos para esconderse, sin daño.

### Los cazadores

| | Helicóptero | Todoterreno |
| --- | --- | --- |
| Vida del vehículo | 400 | 400 |
| Vida del cazador | 150 | 150 |
| Misil que le hace daño | Antiaéreo: 100 | Antivehículos: 100 |
| El otro misil | 25 | 25 |
| Cómo se lleva | Hacia donde se mira. Saltar sube y agacharse baja | Hacia donde se mira. Hacia atrás, marcha atrás |
| Al disparar | Al apuntar frena poco a poco hasta quedarse quieto | En marcha, con menos puntería |

- **Fusil:** una bala por cargador, 70 de daño y munición infinita.
- **Curarse:** cada acierto da 25 de vida al cazador y a su vehículo. Una baja, 50.
- **Caer:** si cae el cazador cae el vehículo, y al revés. El otro sigue.
- **El helicóptero** entra por una esquina al azar y ya no puede salir. Gira solo para que quien dispara tenga el lado libre, y por eso también se le ve y se le puede dar.
- **Atropellar** quita 45 de vida. No basta para eliminar a alguien sano.

### Los de a pie

- Tres misiles antiaéreos, tres antivehículos, una pistola con un cargador y una granada de humo.
- **Antiaéreo:** hay que apuntar segundo y medio para fijar. El piloto recibe un aviso al apuntarle y otro con el misil en camino, y puede esquivarlo cruzándose y cambiando de altura.
- **Antivehículos:** va recto y deprisa.
- **Pistola:** hiere al cazador, no a su vehículo.
- **Humo:** 14 segundos. Tapa la vista, también a los bots, y no deja fijar misiles.
- Solo se recupera vida hasta 60.

### La zona

Un círculo de 20 m de radio que cambia de sitio cada 90 segundos. El siguiente se enseña 20 segundos antes, y desde ese momento valen los dos. Fuera de la zona:

- a los 5 segundos los cazadores ven dónde está esa persona;
- a los 10 empieza a perder 5 de vida por segundo.

## Los mapas

Los dos miden unos 100 × 100 m y admiten también los demás modos.

- **El Valle:** granja con maizal, bosque, arroyo que se vadea y cinco edificios pequeños y separados.
- **La Cantera:** foso central, escombreras, chatarrería y gasolinera junto a la carretera, al atardecer.

Hay refugios de roca repartidos por los dos: tapan desde el aire, pero quedan abiertos a los lados.

## Los bots

Pilotan y conducen ellos solos. Los cazadores tardan en ver a quien está quieto, agachado o tapado, y los de a pie se reparten los misiles, usan el humo y siguen la zona.

Resultados con 12 bots en nivel normal, 24 partidas: los cazadores ganan 15 y los de a pie 9. Duran entre un minuto y medio y diez. En El Valle ganan más los cazadores (10 de 12), y en La Cantera los de a pie (7 de 12). En fácil suelen ganar los de a pie, y en difícil los cazadores.

## Dónde está cada cosa

| Qué | Archivo |
| --- | --- |
| Reglas, números, vuelo y conducción | `packages/sim/src/chase.ts` (`CHASE`, `HULLS`, `CHASE_KIT`) |
| Cómo piensan los bots | `packages/sim/src/chaseBots.ts` |
| Las tres armas | `packages/sim/src/weapons.ts` (`montero`, `alcion`, `ariete`) |
| Los mapas | `packages/maps/src/open.ts` |
| Vehículos, derribos y humo en pantalla | `packages/render/src/chaseView.ts` |
| Lo que viaja por la red | `packages/net/src/protocol.ts` (`j`: cómo va la partida; `role`: lo que se pide ser) |
| Las lecciones del tutorial | `prey` y `hunter`, en `apps/game/src/course/chapters.ts` |
| Pruebas | `chase.test.ts`, en `packages/sim/test` y `packages/net/test` |

## Para nivelar

Lo primero que tocar, en este orden:

1. `CHASE.missile.right`: con 100 hacen falta cuatro misiles.
2. `CHASE.fed`: lo que se cura el cazador. Es lo que más alarga la partida a su favor.
3. `homing` del `alcion`: lo que gira el misil. Más alto, más difícil de esquivar.
4. `reload` del `montero`: el tiempo entre disparos.
5. Si solo fallan los bots, el ritmo al que ven a alguien, en `chaseBots.ts`. Es muy sensible: con un 10 % menos pasan a ganar los de a pie.
