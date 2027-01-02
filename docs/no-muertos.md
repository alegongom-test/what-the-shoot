# Modo No muertos

De 1 a 10 personas, en línea o sin conexión, con bots para completar el grupo. Este documento recoge las reglas, los precios y las cifras. Lo básico del modo (rondas, caer, enemigos y jefes) está en [mejoras.md](mejoras.md).

## Rondas

- Vida de los no muertos: un 8 % más por ronda respecto a la primera, y otro 12 % adicional por ronda desde la 13. No hay tope.
- Fuerza de sus golpes: un 3 % más por ronda, y otro 4 % desde la 13, hasta el triple.
- **Saltarín** (desde la ronda 4, 55 de vida): se agacha un instante y salta. Pasa por encima de barricadas, cae sobre quien tiene cerca y sube a sitios altos. Es el único no muerto que salta.
- **Escalador** (desde la ronda 7, 65 de vida): si a quien persigue está en un piso superior, o subido a algo de más de metro y medio, trepa por la pared y entra por una ventana, por encima de una barandilla o por el borde. Solo lo hace si así ataja al menos 3 m. Mientras sube no puede defenderse: una explosión, un golpe de 45 o más, el hielo o una cegadora lo tiran, y la caída le duele. No sale en los mapas donde no hay nada que escalar.
- **Relleno** (desde la ronda 5, 130 de vida): lento y ancho. Al morir suelta tres rellenitos de 25 de vida, la mitad de altos y el doble de rápidos, que pegan poco. La ronda no acaba hasta que caen también ellos.
- **Camaleón** (desde la ronda 9, 75 de vida): cada 8 segundos se vuelve casi invisible durante 4. Vuelve a verse en cuanto recibe un golpe o ataca. Mientras tanto los bots lo pierden de vista a más de 3,5 m y la mira no reacciona a él, pero las torretas y los Ojos de búho lo encuentran.
- **Daño por caída:** un no muerto que cae a más de 7 m/s pierde un 15 % de su vida por cada m/s de más. Los jefes, casi siete veces menos. La baja es de quien lo lanzó. A los saltarines no les duelen sus propios saltos.
- **Vallas bajas:** las de los patios, los setos y las tapias bajas se saltan para atajar, en este modo y en todos. Solo las que no sirven para llegar a un sitio sin salida: las barandillas, y las vallas desde las que se alcanzaría un tejado, no las salta nadie en No muertos.

## Fuera hasta la ronda siguiente

- Tras ver cómo ha caído, uno sigue a quien queda en pie. Si a quien mira cae, pasa solo al siguiente; si no queda nadie en pie, ve a quien espera ayuda.
- Se ve siempre lo que ve esa persona, con su arma y su mira. Disparar, la rueda o ir a los lados cambia de jugador.
- No hay cámara en tercera persona. Está en `apps/game/src/engine/spectator.ts`.

## Solo jefes

Es una variante del mismo modo (`bosses` en `modes.ts`). Todas las rondas son de jefes y no viene nadie más, salvo lo que salga de los huevos de La Matriarca.

- Se empieza con 2000 puntos y 25 segundos para gastarlos.
- Rondas 1 y 2, un jefe; 3 y 4, dos; así hasta seis. Se turnan los seis que hay, en un orden distinto en cada partida.
- Cada ronda tienen más vida: un 15 % más que en la primera por cada ronda, además de lo que ya sube en el modo normal.
- Cada baja cuenta para las recompensas, en lugar de una de cada cinco.

Con bots difíciles, uno solo llega a la ronda 3 o 5 y cuatro pasan de la 5.

## Jefes nuevos

A los tres de siempre ([mejoras.md](mejoras.md)) se suman otros tres. En el modo normal también se turnan, en un orden que cambia en cada partida.

| Jefe | Vida | Qué hace |
| --- | --- | --- |
| La Arpía | 750 | Vuela. Lanza plumas de 15 de daño y baja en picado sobre alguien. Al fallar un picado queda un momento en el suelo |
| La Ponzoña | 950 | Lenta. Arroja frascos que dejan charcos de ácido de 2 m durante 8 segundos |
| La Quimera | 700 | Salta. Al morir se divide en tres copias más pequeñas de 260: la de fuego quema, la de veneno envenena y la de trueno aturde |

## Arma inicial

Antes de empezar, en la pantalla de la partida o en la sala, se eligen la pistola y, si se quiere, una de tres armas normales sacadas al azar tras ver un anuncio. Se lleva en la mano mientras se pasea por el mapa y se puede cambiar hasta que empieza la partida. En línea las sortea el servidor. Quien entra con la partida empezada también puede.

## Tienda

Se abre en cualquier momento, pero la partida no se detiene.

| Lo básico | Precio | |
| --- | --- | --- |
| Munición | 500 | Llena todas las armas que se llevan. 750 con tres |
| Chaleco | 400 | Para la mitad de cada golpe |
| Dos granadas | 250 | Hasta 4 |
| Segundo aliento | 1500 | La próxima vez que se cae, uno se levanta sin ayuda |

| Armas | Precio |
| --- | --- |
| Pistolas | 500 |
| Subfusiles | 900 |
| Escopetas | 1000 |
| Fusiles | 1400 |
| Precisión | 1500 |
| Ametralladoras | 2000 |
| Lanzadores | 2600 |
| Armas locas | 5000 |
| Abrepuertas | 2500 |
| Accesorio normal | 500 |
| Accesorio loco | 1200 |

**Precios que suben:** cada arma que compra una persona le encarece 500 puntos las siguientes, y cada mejora, 500 las siguientes mejoras. Son dos cuentas distintas y duran toda la partida. El arma del baúl cuesta siempre lo mismo y no cuenta.

**Caja de puntos:** en la pestaña «Caja» de la tienda, cualquier jugador puede dejar puntos para los demás. Se queda la mitad de lo que se deja, y cualquiera puede sacarlo. Los bots no la usan, y lo que haya se pierde al acabar la partida.

**Cambiar de arma:** se llevan dos, o tres con la mejora «Tercera arma». Si no queda hueco, la tienda avisa de que se pierde una y deja elegir cuál, con sus accesorios a la vista.

## Armas locas

Se compran en este modo, y todas menos el Abrepuertas se usan también en la **Carrera loca**, contra personas. No hacen daño a los compañeros.

Las cifras son contra los no muertos. A las personas les hacen menos daño (`people`, en `crazy.ts`) y los efectos les duran menos: congelan 1,6 s, dejan flotando 1,9 s, encogen 5 s y la bola de la Discoteca dura 3,5 s (`PEOPLE`, en `havoc.ts`).

| Arma | Qué hace |
| --- | --- |
| Dragón | Lanzallamas de 9 m. Lo que alcanza sigue ardiendo, y el suelo también |
| Ventisca | Congela 3,5 s. Un congelado recibe 2,2 veces el daño de cualquier otra arma |
| Calambrazo | Rayo de 95 de daño que salta hasta a cinco enemigos |
| Ingrávida | Los deja flotando 2,2 s y luego los estampa contra el suelo |
| Vendaval | Golpe de viento que los lanza. Contra una pared duele el doble |
| Sumidero | Agujero negro que los atrae 3 s y revienta con 170 de daño |
| Gallinero | Gallinas que persiguen a los no muertos y explotan con 115 |
| Discoteca | Bola de espejos: bailan 6 s y explota con 110 |
| Pulgarcito (pistola) | Los encoge 8 s: pegan un 60 % menos, reciben 2,2 veces más daño y se pueden pisar. Los jefes solo encogen un poco |
| Tragaperras (escopeta) | Cada disparo es una tirada: normal (46 %), doble (30 %), triple con baile (17 %) o premio gordo (7 %), con 12 veces el daño y 300 puntos |
| Ensartador (francotirador) | Aguja de 210 que atraviesa paredes y a todos los que pille en fila. Gana un 35 % de fuerza con cada uno |
| Pianista (lanzador) | Un piano de cola cae en 0,8 s donde se apunta, con 240 de daño en 2,6 m. Si se da a un enemigo, lo sigue |
| Caña | 65 de daño, y trae volando a quien pique desde 24 m. Llega lento. A los jefes apenas los mueve |
| Bumerán (lanzador) | 95 a todo el que atraviese a la ida, y otra vez a la vuelta. Vuelve siempre |
| Cambiazo | Cambia de sitio con el enemigo apuntado, hasta a 40 m, y le deja una explosión de 125. Los jefes no cambian de sitio, pero se llevan la explosión |
| Traca (lanzamisiles) | Cohete que suelta siete petardos de 62, y cada uno busca a un enemigo. Cuesta **25.000** y no sale en el baúl |

**Abrepuertas** (pistola, 2500 puntos): abre un portal en una pared durante 10 segundos.

- Se pasa andando hacia él, en los dos sentidos. Pasan las personas; los no muertos y los bots, no, ni tampoco las balas.
- Lleva 2 tiros y 6 de reserva, y solo hace 20 de daño a quien pille en medio.
- Cada persona puede tener dos abiertos. El tercero cierra el más antiguo.
- Al otro lado tiene que haber sitio para estar de pie, a la misma altura y a menos de 2,4 m. Si no lo hay, avisa y no gasta el tiro. Así nadie sale del mapa.
- No sale en el baúl.

### Baúl

Desde la ronda 2, cada ronda tiene un 40 % de probabilidad de que aparezca un baúl en el mapa con un arma loca al azar por **1500**. Se ve cuál es antes de pagar. Desaparece al superar la ronda siguiente. Se compra de cerca con E, su botón en móvil o el de recargar en el mando.

### Caja de refuerzos

En los mapas con [puertas de pago](#puertas-de-pago) está fija tras una de ellas. En los demás, desde la ronda 3, al acabar cada ronda hay un 35 % de probabilidad de que llegue una caja verde con antena. Se ve qué trae antes de pagar y desaparece si nadie la compra antes del siguiente descanso.

| Trae | Precio | Qué es |
| --- | --- | --- |
| Dron de combate | 2500 | 40 segundos, 150 de vida. Sube con saltar, baja con agacharse y lleva una ametralladora |
| Minitanque | 2000 | 45 segundos, 600 de vida. Cañón, ametralladora y atropella a los no muertos |
| Refuerzos | 5000 | Dos ayudantes que luchan hasta caer. Como mucho hay cuatro a la vez |

- Mientras se conduce, el cuerpo queda a salvo dentro de la caja. El botón de acción sirve para volver antes.
- Si rompen el vehículo, explota y se vuelve al cuerpo con la vida que se tenía.
- Los ayudantes no reviven, no cuentan para la dificultad y no salen en la clasificación. Si solo quedan ellos, la partida termina.

### Puertas de pago

En la **Base Lunar**, el **Castillo del Cuervo** y **La Plaza**, partes del mapa empiezan cerradas con persianas. Paga quien pulsa el botón de acción delante de la puerta, en cualquier momento, y se abre para todos hasta el final de la partida.

| Mapa | 750 | 1250 | 2000 |
| --- | --- | --- | --- |
| Base Lunar | Hábitat, Invernadero | Laboratorio | Refuerzos (Hangar) |
| Castillo del Cuervo | Capilla, Caballerizas | Campanario | Refuerzos (Gran salón, cocinas y salón del trono) |
| La Plaza | Casa pequeña | Casa grande | Refuerzos (Taller) |

- Un solo pago abre todas las puertas con el mismo nombre, y las ventanas de esa parte.
- De una sala cerrada no se usa nada y en ella no aparece nadie, ni los no muertos.
- En «Refuerzos», la caja verde vende las tres cosas a elegir, cada una a su precio, **una por ronda para todo el equipo**.
- Los bots solo abren puertas por su cuenta si no queda ninguna persona en pie.
- **Se les puede pedir**, entre rondas, con **H** o con «Abrid esa puerta» en los mensajes rápidos (así se hace con mando y en móvil). Es para la puerta más cercana a quien lo pide. Si algún bot tiene puntos para pagarla entera, dice que sí, va y la abre; no juntan entre varios. Si a ninguno le llega, dicen que no.

El plan y las decisiones: [puertas.md](puertas.md).

### Accesorios locos

Uno de cada tipo.

| Tipo | Accesorio | Ventaja | Inconveniente |
| --- | --- | --- | --- |
| Núcleo | Ígneo | Todo sale ardiendo | Menos alcance |
| Núcleo | Helado | Todo queda a media velocidad | Recarga más lenta |
| Núcleo | Tóxico | Todo queda envenenado | Menos reserva |
| Amplificador | Talla XL | Un tercio más de alcance y tamaño | Dispara más despacio |
| Amplificador | Turbo | Dispara y recarga mucho más rápido | Menos daño |
| Capricho | Colmillos | Cura un 5 % del daño hecho | Cargador más pequeño |
| Capricho | Piñata | Una de cada tres bajas revienta y daña a los de al lado | Pesa más |
| Capricho | Bolsillo sin fondo | La munición vuelve poco a poco | Menos reserva |

## Accesorios normales nuevos

Para las armas convencionales y en **todos los modos**.

| Accesorio | Ventaja | Inconveniente |
| --- | --- | --- |
| Freno de boca (cañón) | 40 % menos de retroceso | Menos precisión sin apuntar |
| Bípode (empuñadura) | Muy estable al agacharse | Tarda más en apuntar |
| Culata acolchada | Menos retroceso, disparos más juntos | Más lenta al moverse |
| Culata ligera | Más velocidad y apunta antes | 25 % más de retroceso |

## Mejoras

Duran hasta el final de la partida, aunque se caiga. Los precios son los de la primera: cada una sube 500 puntos las siguientes.

| Mejora | Precio | Efecto |
| --- | --- | --- |
| Corazón de toro | 2500 | 60 de vida más |
| Piel dura | 2500 | Un 25 % menos de daño |
| Piernas ligeras | 2000 | Un 15 % más rápido |
| Manos rápidas | 2200 | Recargar tarda un 40 % menos |
| Tercera arma | 3500 | Un hueco más |
| Puño de hierro | 2000 | Cuchillo con cuatro veces más daño y más alcance, que además los lanza |
| Piel de erizo | 2200 | Quien pega recibe 45 de daño y sale despedido |
| Pies de fuego | 2400 | Al correr se deja un rastro de llamas |
| Pisotón | 1800 | Al caer de un salto, 40 de daño a 2,4 m. Las caídas no duelen |
| Última risa | 1800 | Al caer, explosión de 220 de daño a 4,5 m |

## Defensas

| Defensa | Precio | Vida | Efecto |
| --- | --- | --- | --- |
| Barricada | 400 | 300 | Se dispara a través y la saltan las personas y los saltarines |
| Ametralladora | 1500 | 380 | 9 de daño, unas 6 veces por segundo, a 16 m |
| Lanzamisiles | 2500 | 380 | Misil guiado de 100 cada 2,6 s, a 24 m. No daña a las personas |
| Congeladora | 1600 | 420 | Mitad de velocidad a 7 m |
| Bobina | 2000 | 400 | Descarga de 48 cada 1,3 s que salta entre varios, a 6,5 m |
| Muñeco | 1000 | 260 | Los atrae. Al romperse explota con 190 |

- Como mucho hay 8 barricadas y 6 de las demás a la vez, entre todo el grupo. Los modificadores de la partida pueden cambiarlo.
- Las torretas se desgastan al disparar, además de con los golpes.
- **Quitar:** mirando una de cerca, con el mismo botón que el baúl. Solo puede hacerlo quien la puso, y recupera la mitad del precio, en proporción a la vida que le quede. En la de otra persona, el botón le avisa de que se la quieres quitar.

## Potenciadores

Cada baja tiene un 3 % de probabilidad de dejar uno, con al menos 30 segundos entre dos. Espera 25 segundos en el suelo. Lo coge una persona y vale para todo el grupo.

| Potenciador | Duración | Efecto |
| --- | --- | --- |
| Baja instantánea | 15 s | Cualquier golpe acaba con ellos. Los jefes reciben el triple |
| Ojos de búho | 25 s | Se los ve a través de las paredes |
| Munición infinita | 18 s | No se gastan balas ni granadas |
| Puntos dobles | 25 s | El doble de puntos por todo |
| Hora de la fiesta | 7 s | Todos los no muertos bailan |

## Modificadores

Se eligen al crear la partida, y quien entra ve un aviso con los que han cambiado.

| Modificador | Habitual | Se puede poner |
| --- | --- | --- |
| Munición máxima | 100 % | Del 25 % al 200 % |
| Granadas | 2 | De 0 a 6 |
| Vida | 100 % | Del 50 % al 200 % |
| Recompensas | Sí | Sí o no |
| Barricadas | 8 | De 0 a 16 |
| Torretas | 6 | De 0 a 10 |
| Armas locas | Sí | Sí o no |
| Arma inicial | Con anuncio | Solo pistola, con anuncio o sin anuncio |
| Puntos al empezar | 100 % | Del 0 % al 400 % |
| Descanso entre rondas | 15 s | De 5 a 40 s |
| Destrucción | No | Muebles y barandillas, o todo |

Los cuatro primeros están también en los demás modos donde tienen sentido. En ellos se pueden cambiar además los puntos para ganar (del 50 % al 300 %) y la duración (de 3 a 30 minutos).

## Bots

Compran armas, mejoras, defensas y lo que hay en el baúl, y van a por los potenciadores.

## Probarlo todo

En el modo **Práctica**, la tienda da gratis las armas locas, los accesorios, las mejoras, las defensas, las recompensas y los refuerzos, y permite llamar a cualquier no muerto o jefe, de uno en uno.

## Dónde está cada cosa

En `packages/sim/src`: armas en `crazy.ts`, sus efectos en `havoc.ts` (y lo que les pasa a las personas en `daze.ts`), mejoras y potenciadores en `powers.ts`, defensas en `turrets.ts`, vehículos y ayudantes en `rides.ts`, puertas de pago en `gates.ts`, precios en `shop.ts` y enemigos en `foes.ts`. El aspecto está en `locuras.ts`, `hordeView.ts` y `gateView.ts`, en `packages/render/src`.

El orden de `POWERS` y `BUILDS` viaja por la red: lo nuevo se añade al final y se sube `PROTOCOL`.
