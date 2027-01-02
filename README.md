# What the Shoot

Juego de disparos en primera persona para el navegador, en ordenador y móvil, con teclado, pantalla táctil o mando, contra bots, en línea, en equipo contra no muertos o al escondite entre los muebles, con editor de mapas propio.

```bash
npm install
npm run dev
```

- Juego: <http://localhost:5180/>
- Editor de mapas: <http://localhost:5180/editor/>
- Desde un móvil de la misma red: la dirección «Móvil» que muestra la consola

| Orden | Qué hace |
| --- | --- |
| `npm run dev` | Arranca el juego, el editor, las cuentas y las partidas en línea |
| `npm run dev:remote` | Arranca el juego y el editor de aquí con las cuentas y las partidas de lo publicado (`WTS_REMOTE` en `.env`) |
| `npm run build` | Genera `dist/` (juego y editor) y `dist-server/` (servidor) |
| `npm run film` | Graba un vídeo de cada mapa con bots jugando ([docs/tomas.md](docs/tomas.md)) |
| `npm run build:vercel` | Genera `.vercel/output/`: el juego, el editor y las cuentas |
| `npm start` | Sirve lo construido, con partidas en línea, en el puerto 4173 (otro con la variable `PORT`) |
| `npm test` | Pruebas de todos los paquetes |
| `npm run typecheck` | Comprobación de tipos |
| `npx vite tools/gallery` | Galería de modelos para desarrollo |

## Cuentas

Las cuentas nuevas empiezan con un tutorial de doce lecciones con misiones, que se puede saltar y repetir desde el menú. Cómo es y cómo ampliarlo: [docs/tutorial.md](docs/tutorial.md).

Para jugar con otras personas hay que iniciar sesión; sin cuenta se juega contra bots. Cada cuenta guarda tres personajes, estadísticas, partidas y medallas. Cómo funciona y cómo se publica: [docs/cuentas.md](docs/cuentas.md).

## Jugar en línea

1. Elige modo, mapa y bots en el menú y pulsa **Jugar online** y **Crear partida**.
2. Comparte el enlace o el código de 4 letras. Si la partida es **Pública**, también sale en la lista de partidas abiertas; si es **Privada**, solo se entra con el código o el enlace.
3. Cada persona pulsa **Listo**. Con el mínimo de personas (2, se puede cambiar al crear la partida) y todas listas, empieza una cuenta atrás de 10 segundos. Si entra alguien, se corta y vuelve a 10 cuando confirme. Mientras tanto se puede **Pasear por el mapa**, con los bots: nadie dispara ni recibe daño, y al empezar todo vuelve a cero.
   Si alguien no confirma, a los 90 segundos empieza con quien esté listo y el resto puede entrar después. Ese tiempo se cambia, o se quita, al crear la partida.
4. Cada persona que entra ocupa el sitio de un bot, y al irse lo recupera un bot. Con la partida empezada se puede entrar directamente. Quien la creó elige la siguiente y puede sacar a alguien que no responda.

En la misma red basta con abrir la dirección de red que muestra la consola. `localhost` solo funciona en tu ordenador, y el cortafuegos de Windows puede pedir permiso para Node.

Qué máquina hace falta y cuántas partidas aguanta: [docs/servidor.md](docs/servidor.md). Para jugar por Internet, ejecuta `npm run build` y `npm start` en un alojamiento que mantenga un proceso de Node y admita WebSocket, detrás de HTTPS. Un alojamiento de ficheros estáticos sirve el juego contra bots, pero no las partidas en línea. Si el servidor está en otra dirección, constrúyelo con `VITE_WTS_SERVER=https://servidor`.

### Bajas para cada recompensa

En `server.config.json` se puede cambiar cuántas bajas seguidas hacen falta para cada una de las tres recompensas. Se aplica al reiniciar el servidor, y solo a las partidas en línea. Estos son los valores de serie:

```json
{ "rewards": { "normal": [3, 5, 8], "horde": [15, 25, 40], "bosses": [3, 5, 8] } }
```

`horde` es No muertos, `bosses` Solo jefes y `normal` los demás modos. Son tres números enteros de menor a mayor. Si algo está mal escrito, la consola avisa y se usan los de serie.

### Bloquear armas

Todo está desbloqueado. Para quitar algo de las partidas en línea, escribe su identificador en `server.config.json` y reinicia el servidor:

```json
{ "locked": ["rocket-launcher", "silencer", "storm"] }
```

Sirve para armas, accesorios, granadas y recompensas. También para las armas locas y las mejoras de No muertos. Los identificadores están en `weapons.ts`, `crazy.ts`, `mods.ts`, `streaks.ts` y `powers.ts`, en `packages/sim/src`. Si uno no existe, la consola avisa y lo ignora. La variable `WTS_CONFIG` permite usar otro fichero. Contra bots, sin servidor, no se bloquea nada.

## Objetos

Uno busca y el resto toma la forma de un objeto del mapa y se esconde. Si aguanta alguno 5 minutos, ganan los objetos. Cada disparo fallado quita vida a quien busca, y a quien encuentran pasa a buscar. Quien busca y se queda sin vida ya no vuelve: ve a los demás cazadores y, si caen todos, ganan los objetos. Reglas completas: [docs/objetos.md](docs/objetos.md).

## Contra los no muertos

El modo **No muertos** es para entre 1 y 10 personas, en línea o sin conexión, y los bots pueden completar el grupo. Las rondas son cada vez más duras y cada 5 viene un jefe.

- **Solo jefes** es la variante sin relleno: una ronda de jefes tras otra, con 2000 puntos para empezar.
- Antes de empezar se puede ver un anuncio y elegir una de tres armas normales al azar ([docs/anuncios.md](docs/anuncios.md)).
- Se empieza con una pistola y 500 puntos. El daño, las bajas, las reanimaciones y las rondas superadas dan más.
- Los puntos se gastan en la tienda (B, o su botón en móvil): armas, accesorios, munición, chaleco, granadas, mejoras para uno mismo, barricadas y torretas. Se puede abrir en cualquier momento, pero la partida no se detiene.
- Se venden dieciséis **armas locas** (lanzallamas, agujero negro, gallinas que explotan, pianos que caen…), con sus propios accesorios. Cuestan 5000 puntos, o 1500 en el baúl que aparece algunas rondas. La Traca, 25.000 y solo en la tienda.
- Desde la ronda 3 puede llegar una **caja de refuerzos**: un minitanque (2000 puntos) o un dron (2500) para conducir, o dos soldados que ayudan (5000).
- En la Base Lunar, el Castillo y La Plaza, partes del mapa empiezan **cerradas** y se abren pagando. Tras la puerta más cara, la caja de refuerzos está fija y se elige qué trae. Entre rondas se puede pedir a un bot que abra la más cercana.
- A veces un no muerto deja un potenciador para todo el grupo: baja instantánea, munición infinita, ver a través de las paredes…
- Quien cae tiene 20 segundos para que alguien se quede a su lado y le levante. Si no llega nadie, vuelve en la ronda siguiente. Si caen todos, se acaba.

Precios, números y reglas completas: [docs/no-muertos.md](docs/no-muertos.md).

## Juegos del hambre

Hasta 16 jugadores en **La Arena**, un mapa de 120 × 120 m. Se empieza en corro, con una pistola y una sola vida. En el centro espera un arma igual para todos durante los 10 primeros segundos; el resto está en cofres escondidos que cambian de sitio en cada partida. Hay 20 segundos de tregua: solo hay peligro dentro del centro, y con la mitad de daño. A los tres minutos empieza a cerrarse un anillo, y fuera de él se pierde vida. Gana el último en pie. Reglas, números y el plan para jugar por parejas: [docs/juegos-del-hambre.md](docs/juegos-del-hambre.md).

## Caza del humano

Hasta 12 jugadores en dos mapas abiertos de 100 × 100 m, **El Valle** y **La Cantera**. Un cazador en helicóptero y otro en todoterreno, los dos con un fusil de una bala, contra diez a pie con misiles, pistola y una granada de humo. La zona segura cambia de sitio cada minuto y medio. Nadie vuelve: ganan los de a pie si caen los dos cazadores o si alguien aguanta diez minutos. Reglas y números: [docs/caza-del-humano.md](docs/caza-del-humano.md).

## Jugar sin conexión

La versión construida se guarda sola en el navegador la primera vez que se abre. Después, el juego contra bots y el editor funcionan sin conexión y sin servidor, y se puede instalar como aplicación. Ajustes dice si ya está guardada.

Los navegadores solo lo permiten por HTTPS o en `localhost`. Por eso no funciona en un móvil que abre `http://192.168…`: hay que publicar el juego en una dirección HTTPS. Con `npm run dev` tampoco se guarda.

## Controles

Todos se pueden cambiar en Ajustes: las teclas y botones del ratón en ordenador, y la posición, el tamaño y la opacidad de los botones en móvil. Estos son los de serie:

| Acción | Ordenador | Móvil |
| --- | --- | --- |
| Moverse y mirar | WASD y ratón | Joystick izquierdo y arrastrar a la derecha |
| Correr | Mayús | Llevar el joystick más allá de su borde |
| Disparar y apuntar | Clic izquierdo y derecho | Botones |
| Saltar, agacharse | Espacio, C | Botones |
| Escalera de mano: subir, bajar, soltarse | Andar hacia ella, hacia atrás, saltar | Igual, con el joystick |
| Recargar, granada, cuchillo | R, G, V | Botones |
| Activar una recompensa | F | Botón |
| Llamar al ascensor o elegir planta, abrir un cofre, cambiar de arma por la del suelo, comprar del baúl, quitar una torreta o barricada, reparar (mantener) | E | Botón, al acercarse |
| Tienda, contra los no muertos | B | Botón |
| Cambiar de arma | 1, 2, 3, Q o rueda | Botón |
| Mensajes rápidos | T y un número | Botón |
| Mostrar u ocultar la lista de jugadores | L | En los mensajes rápidos |
| Pedir a un bot que abra la puerta más cercana, contra los no muertos | H | En los mensajes rápidos |
| Marcador, pausa | Tab, Esc | Botón de pausa |

Con un mando de Xbox, PlayStation o compatible se juega y se manejan los menús sin tocar nada más: basta con pulsar un botón. Los botones, la sensibilidad y la ayuda de apuntado están en Ajustes > Mando, y los de serie en [docs/mando.md](docs/mando.md).

Al caer se pueden cambiar las armas. A los 3 segundos se puede volver, con el botón o la tecla de saltar, y a los 10 se vuelve solo. Durante 1,5 segundos no se recibe daño, salvo que se ataque antes.

En No muertos, quien se queda fuera hasta la ronda siguiente ve a los que siguen: ve lo que ve esa persona, con su vida, su chaleco y su munición, y con el botón de disparar pasa de una a otra. Mientras tanto puede mandar mensajes rápidos.

Si te quedas atrapado, **Renacer**, en el menú de pausa, te devuelve a otro sitio. Cuenta como una muerte.

En la lista de mapas, **Aleatorio** sortea uno en cada partida, en cualquier modo.

## Mensajes rápidos

Hay diez mensajes fijos, en todos los modos, y uno más en los mapas con puertas de pago: «Abrid esa puerta». Los de equipo solo los lee tu equipo; «¡Bien jugado!» y las dos burlas, todos. Si no hay equipos, todo lo leen todos. Los bots también los usan. En Objetos, a quien busca le llegan sin nombre los de quien se esconde. Se pueden quitar en Ajustes. La lista está en `packages/sim/src/chat.ts`.

## Carrera loca

Es la variante **Armas locas** de la carrera de armas: todos contra todos, y cada baja da la siguiente de las dieciséis armas locas. Gana quien consiga una con cada una. La última es la Pulgarcito, que encoge: hay que rematar a alguien encogido, o pisarlo.

- Sus efectos también valen contra personas: congelan, hacen bailar, dejan flotando, encogen, lanzan por los aires o cambian de sitio. Duran menos que contra los no muertos.
- La baja cuenta para el arma aunque llegue por el fuego, la caída, el golpe contra una pared o el pisotón que ha provocado.
- Al recibir cada arma se lee qué hace.

El orden sale de `ladder`, en `packages/sim/src/crazy.ts`. Qué hace cada arma: [docs/no-muertos.md](docs/no-muertos.md#armas-locas).

## Equipo

Hay 36 armas, con hasta tres accesorios cada una, y tres tipos de granada: normal, cegadora y pegajosa. Con 3, 5 y 8 bajas seguidas (15, 25 y 40 en No muertos) se gana la recompensa elegida en el menú para cada nivel, menos en carrera de armas. Se eligen en Equipo > Recompensas, en una ventana que explica qué hace cada una.

Si los fogonazos molestan, **Destello suave**, en Ajustes, hace que las cegadoras oscurezcan la pantalla en vez de dejarla en blanco.

## Modificadores

Al crear una partida se puede cambiar cuántos puntos hacen falta para ganar, la duración, la munición máxima, las granadas, la vida y las recompensas, y en No muertos también el arma y los puntos con los que se empieza, el descanso entre rondas, cuántas barricadas y torretas caben y si hay armas locas. **Destrucción** hace que se rompan los muebles y barandillas o todo el escenario, con huecos en paredes y suelos por los que se ve y se dispara. Se repara mirando de cerca lo roto y manteniendo el botón de acción 2 segundos: gratis, y por 50 puntos en No muertos. Quien entra ve un aviso con lo que ha cambiado: en la lista de salas, en la espera, al empezar y en la pausa. La lista está en `packages/sim/src/rules.ts`.

## Estructura

```
apps/game        El juego: menú, partida, HUD, editor de personaje, controles
apps/editor      El editor de mapas, una aplicación aparte
apps/api         Las cuentas, las estadísticas y las clasificaciones
apps/server      El servidor: ficheros del juego y partidas en línea
packages/core            Plano: paredes, salas, plantas, catálogo de objetos
packages/three-builder   Del plano a geometría 3D
packages/maps            Formato de mapa, mapas incluidos y guardado
packages/sim             Las reglas: física, armas, modos, bots. Sin gráficos ni navegador
packages/net             En línea: mensajes, salas, predicción en el cliente
packages/render          Gráficos: personajes, armas, mapa, luces, efectos
```

`core` y `three-builder` son copias adaptadas de Walk Your Place, que no se ha modificado.

## Ampliar el juego

- **Arma nueva**: datos en `packages/sim/src/weapons.ts` y modelo en `packages/render/src/weapons.ts`.
- **Accesorio o recompensa**: `packages/sim/src/mods.ts` y `streaks.ts`.
- **Mapa nuevo**: una función con el plano y una línea en `packages/maps/src/builtin.ts`. Guía completa: [docs/mapas.md](docs/mapas.md).
- **Modo nuevo**: una entrada en `packages/sim/src/modes.ts`.
- **Modo o acción nueva**: además, su misión en el tutorial, en `apps/game/src/course/chapters.ts`. Una prueba avisa si falta. Guía: [docs/tutorial.md](docs/tutorial.md).
- **No muerto nuevo**: datos en `packages/sim/src/foes.ts`, comportamiento en `horde.ts` y aspecto en `packages/render/src/undead.ts`.
- **Objeto nuevo**: ficha en `packages/core/src/objects.ts` y modelo en `packages/three-builder/src/objects.ts`. Después, `npm run gen:hitboxes` para que las balas choquen con su forma.
- **Pieza o estampado del personaje**: `packages/render/src/skin.ts`, `body.ts` y `patterns.ts`.

Decisiones: [docs/plan.md](docs/plan.md). Mejoras hechas y pendientes: [docs/mejoras.md](docs/mejoras.md) y [docs/mando.md](docs/mando.md). Modo Objetos: [docs/objetos.md](docs/objetos.md). Escenario destructible: [docs/destruccion.md](docs/destruccion.md). Objetos nuevos y los que faltan: [docs/objetos-nuevos.md](docs/objetos-nuevos.md).
