# Plan: modo Objetos

Estado: planificado, sin empezar. Lo marcado como **propuesta** no se pidió y se puede quitar sin afectar al resto.

## La idea

Hasta 16 jugadores. Uno empieza como **cazador** y el resto como **objetos**: eligen un mueble o un trasto del mapa, toman su forma y se esconden. El cazador tiene 5 minutos para encontrarlos, y cada bala que falla le quita vida. El objeto que muere se convierte en cazador.

Es posible con lo que ya hay. Los mapas tienen objetos de sobra, el servidor decide las partidas, los personajes ya admiten tamaños distintos (los no muertos) y las barricadas ya son cuerpos sólidos que aparecen y desaparecen durante la partida.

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
- El cazador que se queda sin vida vuelve a los 10 segundos. La partida no termina ahí: con un solo cazador, acabaría a los dos minutos por disparar demasiado.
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

Los dos últimos tienen pocos. Ahí el modo avisará y limitará los jugadores, en vez de llenar el mapa de copias.

## Ser un objeto

| Acción | Teclado | Mando |
| --- | --- | --- |
| Copiar un objeto (al elegir) y golpear (en la caza) | Clic izquierdo | RT |
| Saltar | Espacio | A |
| Fijarse en el sitio | C | B |
| Silbar (propuesta) | G | RB |
| Cambiar de forma (propuesta) | R | X |

En móvil se usan los mismos botones de ahora, con otro icono. No hacen falta teclas nuevas.

- **Cámara por detrás.** En primera persona, una papelera solo vería el suelo y no sabría si asoma. Se acerca sola cuando hay una pared detrás.
- **Mirar no gira el objeto.** Solo gira al andar. Si no, cualquiera que mirase alrededor se delataría.
- **Fijarse.** El objeto se queda quieto y recto, alineado con la pared más cercana. Ocupa el botón de agacharse, que aquí no se usa. Al moverse se suelta.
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
- La vida no se recupera sola. Se recuperan 35 por cada objeto encontrado, y con los botiquines del mapa.
- Se usan las armas elegidas en el menú, sin lanzadores, granadas ni recompensas: una explosión registraría una habitación entera.

## Para que no aburra

El riesgo de este modo es que esconderse bien consista en no tocar nada durante 5 minutos, y que al cazador se le haga eterno. Propuestas, por orden de importancia:

1. **Silbido obligado.** Cada 45 segundos, cada objeto hace un ruido que se oye según la distancia y la dirección. En el último minuto, cada 15. El cazador siempre tiene una pista y el objeto un momento de tensión.
2. **Silbar a propósito da puntos**, más cuanto más cerca esté un cazador. Premia arriesgarse, no solo esperar.
3. **Cambiar de forma una vez** durante la caza, apuntando a otro objeto a menos de 3 m. Permite escapar al doblar una esquina.
4. **Último objeto.** Cuando queda uno, todos lo saben, suena otra música y cada 20 segundos se indica la zona en la que está.
5. **Los encontrados siguen jugando.** Ya venía en la idea original y es lo mejor que tiene: nadie se queda mirando y la presión crece sola.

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

Hacen falta para jugar sin conexión y para completar partidas. Son la parte con más trabajo.

- **Bot objeto:** elige algo que abunde cerca, se coloca junto a objetos parecidos y se fija. Huye si le disparan o si un cazador lo mira de cerca varios segundos.
- **Bot cazador:** no puede saber quién es quién, o no sería justo. Recorre las salas y sospecha de lo que se mueve, de lo que ha silbado y de lo que está fuera de sitio. A veces dispara a un mueble de verdad y paga por ello. El nivel cambia lo rápido que sospecha y cuánto se equivoca.

## Pasos

Cada paso se puede probar antes de seguir.

1. **Reglas.** `packages/sim/src/props.ts`, al estilo de `horde.ts`: fases, reparto, conversión, puntos y daño por fallar. Se añade el modo a `modes.ts`. Los bandos usan los equipos que ya existen, con cazadores en `a` y objetos en `b`, sin mostrarlos como equipos.
2. **Cuerpo de objeto.** El jugador gana una forma: objeto copiado, giro, radio y alto. La usan el movimiento, los disparos y la corrección por retardo en línea. Las cajas de los muebles guardan a qué objeto pertenecen, para poder elegirlos.
3. **Gráficos.** Personaje translúcido, objeto iluminado al apuntar, copias, cámara por detrás y transformación.
4. **Interfaz y sonido.** Cuenta atrás, objetos que quedan, avisos, silbidos, controles táctiles y del mando.
5. **En línea.** Mensajes nuevos (`PROTOCOL` 7), posiciones ocultas mientras se elige, y sorteo del cazador en la sala.
6. **Bots.** Primero objeto, luego cazador.
7. **Equilibrio.** Con partidas de bots se ajustan tiempo, coste de fallar y vida, para que ganen los objetos entre el 40 y el 60 % de las veces. Después, con personas.

Con los pasos 1 a 5 ya se puede jugar en línea entre personas.

### Pruebas

- **Reglas:** fases, conversión, quién gana, coste de cada arma al fallar, golpe cada 2 segundos y que ni la pared ni el suelo se puedan elegir.
- **Cuerpo:** cada tipo de objeto de cada mapa se puede copiar sin quedar atascado, y lo pequeño cabe donde una persona no.
- **Pistas falsas:** una prueba por fila de la tabla de arriba.
- **En línea:** mientras se elige, los mensajes al cazador no contienen posiciones.

## Por decidir

1. **¿Un cazador siempre, o dos a partir de 12 jugadores?** Propuesta: uno, como se pidió, y revisarlo en el paso 7. En la Torre y la Estación, con más de 2000 m², puede quedarse corto.
2. **¿El silbido obligado entra desde el principio?** Propuesta: sí. Es lo que más cambia el ritmo.
3. **¿Se puede cambiar de forma durante la caza?** Propuesta: una vez.
4. **¿Armas libres o fijas para el cazador?** Propuesta: libres, porque el coste de fallar ya las iguala.
