# Modo Objetos

Estado: hecho, sin conexión y en línea. Falta probarlo con varias personas a la vez y con un mando real.

## La idea

Hasta 16 jugadores. Uno empieza como **cazador** y el resto como **objetos**: eligen un mueble o un trasto del mapa, toman su forma y se esconden. El cazador tiene 5 minutos para encontrarlos, y cada bala que falla le quita vida. El objeto que muere se convierte en cazador.

Al jugar sin conexión se elige el papel en el menú: al azar, buscar o esconderse.

## Cómo se juega

| Fase | Duración | Objetos | Cazador |
| --- | --- | --- | --- |
| Elegir y esconderse | 30 s | Son personas translúcidas. Apuntan a un objeto, que se ilumina, y disparan para copiarlo. Después buscan sitio | Pantalla a oscuras con la cuenta atrás. El servidor no le envía dónde están los demás |
| Caza | 5 min | Sobreviven | Busca y dispara |
| Final | 10 s | Se ven todos los escondites | Igual |

- **Ganan los objetos** si queda al menos uno al acabar el tiempo. **Ganan los cazadores** si los encuentran a todos.
- Quien no elige a tiempo recibe un objeto al azar.
- El objeto original se queda en su sitio: siempre hay dos iguales, y esa es la duda del cazador.
- El objeto encontrado vuelve como cazador a los 5 segundos.
- El cazador que se queda sin vida queda **eliminado**: no vuelve en esa partida y solo puede ver a los cazadores que quedan. Si caen todos, ganan los objetos. Si en ese momento hay un objeto recién encontrado, la partida sigue con él.
- El primer cazador se sortea, y no se repite en la misma sala hasta que lo hayan sido todos.

### Qué se puede elegir

Todo lo que el mapa tiene como objeto. Quedan fuera paredes, suelos, techos, puertas, ventanas, ascensores, escaleras, columnas, alfombras, lo colgado de la pared o del techo y lo que no quepa por una puerta, como un contenedor o un coche.

Contados en los mapas incluidos, antes de quitar lo colgado y lo que no cabe:

| Mapa | Objetos | Tipos |
| --- | --- | --- |
| Torre Mirador | 157 | 33 |
| Casa de dos plantas con jardín | 83 | 52 |
| Estación Central | 80 | 23 |
| La Plaza | 66 | 52 |
| El Carguero | 65 | 25 |
| Almacén 47 | 59 | 37 |
| Oficina | 59 | 21 |
| Piso de 2 dormitorios | 40 | 32 |
| Campo de tiro | 22 | 12 |
| Casa con terraza y jardín curvos | 15 | 14 |

Los dos últimos tienen pocos: el menú avisa y caben menos jugadores, como mucho la mitad de los objetos que se pueden copiar.

## Ser un objeto

| Acción | Teclado | Mando |
| --- | --- | --- |
| Copiar un objeto (al elegir) y golpear (en la caza) | Clic izquierdo | RT |
| Saltar | Espacio | A |
| Fijarse en el sitio; otra vez, girar un cuarto de vuelta | C | B |
| Silbar | G | RB |
| Cambiar de forma | R | X |

En móvil se usan los mismos botones de ahora, con otro icono. No hacen falta teclas nuevas.

- **Cámara por detrás.** En primera persona, una papelera solo vería el suelo y no sabría si asoma. Se acerca sola cuando hay una pared detrás.
- **Mirar no gira el objeto.** Solo gira al andar. Si no, cualquiera que mirase alrededor se delataría.
- **Fijarse.** El objeto se queda quieto y recto, alineado con la pared más cercana. Ocupa el botón de agacharse, que aquí no se usa. Si se pulsa otra vez, gira un cuarto de vuelta. Al moverse se suelta.
- **Tamaño real.** El cuerpo mide lo que el objeto: una caja pequeña cabe bajo una mesa y un armario no. Si la forma nueva no cabe donde está el jugador, se busca hueco a menos de un metro. Si no lo hay, no cambia y se avisa.
- **Golpe.** 2 de daño, cada 2 segundos, a 1,8 m.
- **Vida según el tamaño**, de 25 (un jarrón) a 120 (un armario): lo pequeño se esconde mejor y aguanta menos.

## Ser cazador

- **Cada disparo que no da a un jugador quita una décima parte de su daño**, redondeada y con un mínimo de 2. Así ningún arma sale gratis:

| Arma | Vida que cuesta fallar | Fallos hasta caer |
| --- | --- | --- |
| Avispa (subfusil) | 2 | 50 |
| Cierzo (fusil), Lince 9 (pistola) | 3 | 34 |
| Silencio .50 (francotirador) | 10 | 10 |
| Portazo (escopeta) | 12 | 9 |

- La escopeta cuenta el disparo entero: basta con que acierte un perdigón.
- **El cuchillo también cuesta 5 si da a un objeto de verdad.** Sin esto, lo mejor sería acuchillarlo todo.
- La vida no se recupera sola. Se recuperan 35 por cada objeto encontrado. En este modo no hay botiquines.
- Se usan las armas elegidas en el menú, sin lanzadores, granadas ni recompensas: una explosión registraría una habitación entera.

## Para que no aburra

El riesgo de este modo es que esconderse bien consista en no tocar nada durante 5 minutos, y que al cazador se le haga eterno. Lo que lo evita, por orden de importancia:

1. **Silbido obligado.** Cada 45 segundos, cada objeto hace un ruido que se oye según la distancia y la dirección. En el último minuto, cada 15. El cazador siempre tiene una pista y el objeto un momento de tensión.
2. **Silbar a propósito da puntos**, más cuanto más cerca esté un cazador. Premia arriesgarse, no solo esperar.
3. **Cambiar de forma una vez** durante la caza, apuntando a otro objeto a menos de 3 m. Permite escapar al doblar una esquina.
4. **Último objeto.** Cuando queda uno, todos lo saben, a quien se esconde le suena un latido y cada 20 segundos se indica la zona en la que está.
5. **Los encontrados siguen jugando.** Ya venía en la idea original y es lo mejor que tiene: la presión crece sola. Solo se queda mirando el cazador que agota su vida.

| Puntos | |
| --- | --- |
| Objeto: cada 30 s con vida | 10 |
| Objeto: silbar con un cazador a menos de 8 m, cada 15 s como mucho | 15 |
| Objeto: cada golpe | 5 |
| Objeto: llegar al final | 100 |
| Cazador: encontrar un objeto | 50 |

Quien pasa de objeto a cazador conserva sus puntos.

**El golpe de 2 puntos** se queda como se pidió, pero un objeto solo necesitaría 100 segundos para matar a un cazador. Sirve para molestar y puntuar, o para rematar a quien ha fallado mucho, no para defenderse.

## Lo que delataría a un objeto

Es la parte más delicada: basta un detalle distinto para que el modo no funcione.

| Pista falsa | Solución |
| --- | --- |
| La mira se pone roja sobre un rival | No reacciona ante objetos |
| La ayuda de apuntado (móvil y mando) y el disparo automático se frenan o disparan sobre ellos | Desactivados frente a objetos, aunque estén activados en Ajustes |
| Un mueble de verdad no se mueve al empujarlo | Un objeto fijado es un cuerpo sólido, como las barricadas, y se puede subir encima |
| La copia se ve distinta del original | Se crea con los mismos materiales, luces y sombras del mapa |
| Las balas atraviesan el hueco bajo una mesa | Se usan las mismas piezas de choque que ya tiene cada mueble |
| Los trastos pequeños salen volando al dispararles | El cazador ve el impacto y al jugador herido: es la confirmación de que ha acertado |
| Nombres, pasos y polvo al caer | Sin nombre. Los pasos se sustituyen por un roce suave |
| Un mueble largo asoma al otro lado de la pared | El choque sigue la forma del mueble, no un círculo |

Límite: el servidor tiene que enviar la posición de los objetos durante la caza, así que alguien con un programa trucado podría verlos.

## Bots

Sirven para jugar sin conexión y para completar partidas.

- **Bot objeto:** elige algo que abunde cerca, se coloca junto a objetos parecidos y se fija. Huye si le disparan o si un cazador lo mira de cerca varios segundos.
- **Bot cazador:** no puede saber quién es quién, o no sería justo. Recorre las salas y sospecha de lo que se mueve, de lo que ha silbado y, con algo de memoria, de lo que antes no estaba. Mirar varias veces lo mismo le dice cada vez menos. A veces dispara a un mueble de verdad y paga por ello. El nivel cambia lo rápido que sospecha y cuánto se equivoca.

### Equilibrio

Victorias de los objetos en partidas solo de bots, en los 10 mapas:

| Nivel | Jugadores | Ganan los objetos |
| --- | --- | --- |
| Fácil | 8 | 21 de 30 |
| Normal | 8 | 10 de 20 |
| Difícil | 8 | 8 de 30 |

Desde que el cazador sin vida no vuelve y no hay botiquines, en 8 mapas: 14 de 16 en fácil, 9 de 13 en normal y 5 de 15 en difícil. Ninguna terminó por quedarse sin cazadores.

La misma prueba en normal con 4 y con 14 jugadores, antes del último ajuste de los bots, dio 10 y 9 de 20. En normal con 8, los objetos ganaron las dos partidas en la Torre, la Estación, el Carguero y el Campo de tiro, y ninguna en La Plaza, las dos casas y el Piso. Son dos partidas por mapa: orienta, no demuestra. Con personas puede cambiar.

## Por dentro

- `packages/sim/src/things.ts`: qué se puede copiar, cuánto mide, su vida y cómo choca.
- `packages/sim/src/props.ts`: fases, reparto, puntos, coste de fallar y lo que hace un objeto.
- `packages/sim/src/seek.ts`: los bots.
- `packages/render/src/disguise.ts`: las copias.
- Los bandos usan los equipos que ya existían, con cazadores en `a` y objetos en `b`, sin mostrarlos como equipos.
- En línea (`PROTOCOL` 7), mientras se elige, los mensajes a quien caza no contienen posiciones.

## Decidido

1. **Un cazador al empezar, siempre.** En la Torre y la Estación puede quedarse corto; se verá con personas.
2. **Silbido obligado**, desde el principio.
3. **Un cambio de forma** durante la caza.
4. **Armas libres para el cazador**, porque el coste de fallar ya las iguala.
