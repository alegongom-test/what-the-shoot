# Puertas que se compran, en No muertos

Estado: **hecho**, en la Base Lunar, el Castillo del Cuervo y La Plaza. Lo de abajo es el plan; aquí, lo que cambió al hacerlo:

- **La Plaza en lugar de la Estación.** La galería de la Estación comunica todas las salas por arriba: solo se podrían cerrar los trenes y los quioscos.
- **Por decidir:** se han seguido las cuatro propuestas del final.
- **Pared invisible:** si pese a todo alguien llegara al borde de una zona cerrada, no puede entrar. El comprobador avisa de esos sitios, y en los tres mapas no hay ninguno.

Rondas a las que llegan cuatro bots difíciles, de media, con un tope de 15 minutos:

| Mapa | Partidas de cada tipo | Todo abierto | Con puertas |
| --- | --- | --- | --- |
| Base Lunar | 12 | 11,8 | 14,3 |
| Castillo del Cuervo | 8 | 14 | 13,4 |
| La Plaza | 8 | 15,3 | 16,4 |

En la Base Lunar la diferencia (2,5) pasa un poco del margen de dos: con partes cerradas llegan por menos sitios. Los bots no compran refuerzos, así que falta ver cuánto ayudan jugando personas.

## La idea en corto

- El mapa empieza **cerrado por partes**. El equipo sale en una zona y paga con sus puntos para abrir las demás.
- Una puerta abierta **se queda abierta** hasta el final de la partida, para todos.
- Solo existen en No muertos. En los demás modos el mapa está abierto, como ahora.
- El **baúl nuevo** es el de los refuerzos: dron, minitanque y compañeros. Deja de salir al azar y pasa a estar fijo detrás de una puerta: es lo que da ganas de abrir.
- **De una sala cerrada no se usa nada** hasta que se abre: ni portales, ni objetos, ni baúles.
- Un mapa sin puertas funciona igual que hoy, así que se pueden ir añadiendo mapa a mapa.

## Cómo se juega

| Regla | Propuesta |
| --- | --- |
| Quién paga | Quien pulsa el botón de acción delante de la puerta. Lo paga entero |
| Precio | Lo pone el mapa: 750 las primeras, 1250 las intermedias, 2000 la última |
| ¿Sube con cada compra? | No. Los 500 de más son para armas y mejoras; aquí el precio se ve en la puerta y no cambia |
| Cuándo | En cualquier momento, también en plena ronda |
| Qué se ve | Una persiana con el precio y el nombre de la zona. Al pagar se levanta en un segundo y suena para todos |
| Bots | Abren solo si no queda ninguna persona en pie. Si no, gastarían los puntos en puertas que nadie ha pedido |

## Las zonas

Una zona es lo que queda entre puertas. **No se dibuja a mano:** al cargar el mapa se cierran todas las puertas y se mira qué trozos quedan separados. Así no puede haber una zona mal pintada.

En el mapa solo se declara cada puerta:

```ts
gates: [{ p: [12, 18], level: null, price: 750, name: 'Hábitat' }]
```

- `p` cae sobre un hueco de puerta que ya existe en el plano. Si no hay ninguno, el mapa da error al comprobarlo.
- Varias puertas pueden llevar el mismo nombre: pagar una las abre todas.
- La zona inicial es la que contiene los puntos de aparición. En el modo, quien aparece o vuelve en la ronda siguiente lo hace en una zona abierta.

### Lo que se puede escapar

Cerrar la puerta no basta. Hay otras formas de cruzar, y cada una necesita respuesta:

| Por dónde | Qué se hace |
| --- | --- |
| Ventanas: rotas, se salta por ellas | Las que dan a una zona cerrada llevan persiana, que se levanta con la puerta |
| Barandillas y huecos entre plantas | El comprobador de mapas avisa si se llega a una zona cerrada saltando o cayendo |
| Ascensores | No paran en plantas de zonas cerradas |
| Abrepuertas (portales) | No funciona en salas cerradas: si la salida cae en una, el portal no se abre |
| Escaladores | No usan paredes que acaben en una zona cerrada |
| Dron, coche teledirigido y demás aparatos | Chocan con la persiana, como con un muro |
| Balas y explosiones | No pasan: la persiana es maciza |

### Nada se usa a través de la pared

Mientras una sala está cerrada, lo que hay dentro **no existe para quien está fuera**, aunque lo tenga a un palmo, al otro lado del muro:

- No se compra en el baúl nuevo ni en ningún otro, y no sale el aviso para hacerlo.
- No se recogen munición, vida, chalecos ni armas.
- No se ponen defensas dentro.
- Las explosiones no rompen ni mueven nada de dentro.

Es una sola regla en la simulación: antes de cualquier interacción se comprueba que la zona del objeto esté abierta. La decide el servidor, así que tampoco vale trucar el navegador. Al abrir la puerta todo empieza a funcionar en el mismo instante.

## El baúl nuevo

Es la **caja de refuerzos** de ahora, la verde con antena, cambiada de sitio y de reglas:

| | Hoy | Con puertas |
| --- | --- | --- |
| Cuándo está | Desde la ronda 3, un 35 % de las veces al acabar cada ronda | Siempre, en cuanto se abre su sala |
| Dónde | En cualquier punto, al azar | En un sitio fijo que marca el mapa, dentro de una sala cerrada |
| Qué ofrece | Una de las tres cosas, al azar | Las tres, y se elige: dron de combate, minitanque o dos compañeros |
| Precio | Minitanque 2000, dron 2500, soldados 5000 | Minitanque 2000, dron 2500, soldados 5000 |
| Después de comprar | Desaparece | Se queda, y vuelve a vender en el descanso siguiente |

- Una compra por ronda **para todo el equipo**. Sin ese límite, con puntos de sobra habría siempre un tanque en marcha.
- Sigue habiendo como mucho cuatro compañeros a la vez.
- Mientras se conduce el dron o el tanque, el cuerpo se queda a salvo junto al baúl, como ahora.
- El cartel de su puerta dice qué hay detrás: «Refuerzos».
- El otro baúl, el de las armas locas, sigue saliendo al azar, pero solo en zonas abiertas.
- En los mapas que aún no tengan puertas, los refuerzos siguen saliendo al azar como hoy. Si no, desaparecerían de casi todos.

## Cómo se hace por dentro

| Parte | Cambio |
| --- | --- |
| Mapa (`schema.ts`) | Lista `gates` y sitio del baúl (`depot`), vacíos si no se ponen. Los mapas guardados siguen valiendo |
| Choques (`world.ts`) | Cada puerta cerrada es una caja que para cuerpos, balas y vista, con lo que ya usan las barricadas (`putUp` y `takeDown`) |
| Caminos (`nav.ts`) | El mapa se calcula abierto, una sola vez. Cada punto lleva su número de zona y las puertas, los puntos que tapan |
| No muertos (`flow.ts`) | El reparto de caminos no entra en puntos tapados. Con eso basta para que no aparezcan en zonas cerradas: ya solo salen donde hay camino hasta la gente |
| Objetos del suelo (`match.ts`) | Munición, vida, chalecos y el baúl de armas locas solo salen en zonas abiertas |
| Interacciones (`powers.ts`, `shop.ts`) | Una comprobación común, «¿está abierta su zona?», antes de usar, comprar, recoger o colocar |
| Portales (`havoc.ts`) | La salida tiene que caer en una zona abierta |
| Refuerzos (`rides.ts`, `horde.ts`) | Con `depot` en el mapa no se sortea la caja: está fija, deja elegir y recuerda si ya vendió en esta ronda |
| Red | Un bit por puerta en cada actualización, y si el baúl ya ha vendido en esta ronda. Sube la versión del protocolo |
| Predicción | La puerta no se abre en el navegador de quien paga hasta que responde el servidor. Son unas décimas, que tapa la animación |
| Editor | Herramienta «Puerta de pago» sobre un hueco existente, y los colores de las zonas en el plano |

**Riesgo principal:** los caminos. Bots, no muertos y objetos preguntan hoy por «la parte a la que se llega», que es fija. Habrá que sustituirla por «la zona abierta» en todos esos sitios. Por eso va en la primera fase y con pruebas antes de dibujar nada.

## Por dónde empezar

La **Base Lunar** es buena candidata: el Hábitat, el Laboratorio, el Hangar y el Invernadero ya son módulos separados. La zona inicial sería el Módulo central con el cráter, y el baúl nuevo iría en el **Hangar**, la puerta más cara. Cada módulo tiene tres puertas, que se abrirían con un solo pago.

Después, el Castillo y la Estación, que tienen más plantas y ponen a prueba las ventanas y los huecos.

| Fase | Qué queda hecho | Cómo se comprueba |
| --- | --- | --- |
| 1. Reglas | Puertas, zonas, pago y caminos, en un mapa de prueba | Nadie, persona ni no muerto, entra en una zona cerrada saltando, rompiendo cristales, con portales ni con aparatos. Desde fuera no se usa nada de dentro, tampoco pegado al muro. Al abrirla, todo funciona y los no muertos la usan |
| 2. En línea y en pantalla | Red, persiana, cartel con el precio y sonido | Quien entra a media partida ve las puertas como están. Dos que pagan a la vez: solo se cobra a uno |
| 3. Primer mapa | Base Lunar con cuatro zonas y precios ajustados | Partidas de bots: se llega a las mismas rondas que hoy, con un margen de dos |
| 4. Baúl nuevo | Refuerzos fijos en el Hangar, con las tres opciones | No se puede comprar antes de abrir la sala ni dos veces en una ronda. En los mapas sin puertas, la caja sale como hoy |
| 5. Editor y más mapas | Herramienta, avisos y dos mapas más | El comprobador detecta un mapa con una zona que se puede saltar |

## Por decidir

1. **¿Se elige en el baúl o da una de las tres cosas al azar?** Propuesta: se elige. Después de pagar una puerta, que toque lo que no quieres sabe mal.
2. **¿Cuánto se puede comprar?** Propuesta: una vez por ronda para todo el equipo.
3. **¿Se puede pagar una puerta entre varios?** Propuesta: no. Complica el cartel y la red, y con cuatro personas las puertas ya salen baratas.
4. **¿Puertas también para jugar en solitario?** Propuesta: sí, con el mismo precio. Si en las pruebas se hace cuesta arriba, la primera baja a 500.
