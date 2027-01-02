# Juegos del hambre

Estado: hecho en individual, sin conexión y en línea. Falta probarlo con varias personas a la vez. El modo por parejas está planteado al final, sin hacer.

## Cómo se juega

Hasta 16 jugadores, cada uno por su cuenta y con una sola vida. Gana el último en pie.

| Fase | Cuándo | Qué pasa |
| --- | --- | --- |
| Cuenta atrás | 5 s | Todos en corro alrededor del centro, con una pistola. Nadie se mueve |
| Tregua | 20 s | Ya se corre y se recoge. Solo hay daño dentro del centro, y es la mitad |
| Partida | Hasta el final | Se dispara de verdad. A los 3 minutos empieza a cerrarse el anillo |

- **Arma del centro:** un fusil, el mismo para todos, que cambia en cada partida. Solo está los 10 primeros segundos de la tregua y cada uno se lleva uno. También hay chalecos, botiquín, munición y una granada.
- **Daño en la tregua:** solo entre quienes están los dos dentro del centro. Al salir se es invulnerable hasta que acaba la tregua, y desde fuera no se puede hacer daño a quien está dentro.
- **Cofres:** cuarenta, en otros sitios cada partida y la mayoría bajo techo. Dan un arma y dos cosas más.
- **Entregas:** caen del cielo a los 3 y a los 5 minutos, dentro de la próxima zona segura. Todo el mundo ve dónde. Traen lo mejor y, a veces, un arma loca.
- **Armas:** caben tres. Se recogen andando por encima. Con los tres huecos llenos, el botón de usar cambia la que se lleva en la mano por la del suelo.
- **Vida:** sin botiquín solo se recupera hasta 50.
- **Quien cae** deja lo suyo en el suelo y se queda mirando a los demás. «Rendirse», en la pausa, cuenta como caer.
- **Quien llega tarde** a una partida en línea solo mira hasta la siguiente.

### El anillo

| Parte | Espera | Tarda en cerrarse | Queda del radio inicial | Vida por segundo fuera |
| --- | --- | --- | --- | --- |
| 1 | 180 s | 45 s | 60 % | 2 |
| 2 | 60 s | 45 s | 34 % | 3 |
| 3 | 50 s | 40 s | 17 % | 5 |
| 4 | 40 s | 35 s | 7 % | 8 |
| 5 | 30 s | 30 s | Nada | 14 |

Cada parte queda dentro de la anterior, en un sitio al azar. El chaleco no protege del anillo. En mapas más pequeños todo va más deprisa.

La partida más larga posible dura unos 9 minutos y medio. Con 16 bots, ocho partidas de prueba duraron entre 3:56 y 5:35. Unos quince segundos después de la tregua ya han caído entre 5 y 9.

## Dónde está cada cosa

| Qué | Archivo |
| --- | --- |
| Reglas, números y lo que buscan los bots | `packages/sim/src/arena.ts` (`ARENA`, `ARENA_LOOT`, `STAGES`) |
| El mapa | `packages/maps/src/arena.ts` |
| Cofres, entregas y anillo en pantalla | `packages/render/src/lootView.ts` |
| Lo que viaja por la red | `packages/net/src/protocol.ts` (`c`: cómo va la partida; `i`: lo que hay en el suelo, solo cuando cambia) |
| La lección del tutorial | `games`, en `apps/game/src/course/chapters.ts` |
| Pruebas | `arena.test.ts`, en `packages/sim/test` y `packages/net/test` |

Se puede jugar en cualquier mapa, aunque está pensado para La Arena. Los bots van a por el arma del centro, tratan igual a personas y a bots, y evitan pelear al principio si no les disparan: sin eso, la partida acababa en un minuto.

Preparar La Arena lleva de 2 a 3 segundos. El servidor lo hace al arrancar y lo guarda, para que crear una partida no frene a las demás.

## Plan para jugar por parejas

Ocho parejas. Gana la última con alguien en pie.

### Reglas propuestas

1. Al caer, si la pareja sigue en pie, uno queda **en el suelo** 30 segundos: se arrastra, no dispara y pierde vida si le dan.
2. La pareja le levanta quedándose a su lado 5 segundos. Vuelve con 30 de vida.
3. Si caen los dos, quedan fuera y dejan lo suyo.
4. Cada vez que uno cae aguanta 10 segundos menos, para que las peleas acaben.
5. No se hacen daño entre ellos, salvo con explosivos propios.
6. Empiezan juntos en el corro. Cada uno ve siempre dónde está el otro.
7. Quien queda fuera ve solo a su pareja. Cuando cae la pareja, a cualquiera.

### Qué se aprovecha

- Caer, levantar y el aviso de «te están levantando» ya existen en No muertos (`down`, `helped`).
- El nombre encima de los compañeros, los mensajes de equipo y ver con los ojos de otro.
- El anillo, los cofres, las entregas y el mapa valen tal cual.

### Qué hay que cambiar

| Paso | Qué | Dificultad |
| --- | --- | --- |
| 1 | Un número de pareja por jugador (`squad`). Los equipos de ahora son solo dos, azul y rojo, y muchas cosas cuentan con ello: es mejor añadir un dato que ampliar los equipos | Media |
| 2 | `enemies()` en `match.ts` mira la pareja. De ahí salen el daño, a quién atacan los bots y los nombres en pantalla | Baja |
| 3 | Final y clasificación por parejas en `Arena.tick`, `winners`, `ranking` y `tally.ts` | Baja |
| 4 | Sacar «caer y levantar» de No muertos, donde depende de las rondas, para usarlo en los dos modos | Media |
| 5 | Empezar de dos en dos en el corro (`Arena.seat`) | Baja |
| 6 | Bots: seguir a la pareja, levantarla si no hay nadie cerca y no llevarse lo que le hace falta al otro | **Alta** |
| 7 | Sala en línea: elegir pareja, emparejar a quien va solo y completar con bots. Si alguien se va, su pareja sigue sola | Media |
| 8 | Pantalla: vida de la pareja, marca, cuántas parejas quedan y tabla final de dos en dos | Media |
| 9 | Pruebas, dos misiones más en la lección y una versión nueva del protocolo | Baja |

Orden recomendado: del 1 al 5 con pruebas y sin pantalla, después los bots, y al final la sala y la pantalla. Conviene que sea una opción del mismo modo («Individual» o «Parejas») y no un modo aparte.

### Por decidir

- Si se puede elegir pareja o se sortea siempre.
- Con un número impar de personas, si la que sobra va con un bot o sola.
- Si 30 segundos en el suelo es mucho, teniendo en cuenta que el anillo sigue cerrándose.
