# Puertas que se compran, en No muertos

Estado: **plan, sin empezar**.

## La idea en corto

- El mapa empieza **cerrado por partes**. El equipo sale en una zona y paga con sus puntos para abrir las demás.
- Una puerta abierta **se queda abierta** hasta el final de la partida, para todos.
- Solo existen en No muertos. En los demás modos el mapa está abierto, como ahora.
- El **baúl nuevo** saldrá en zonas que hayan estado cerradas: es lo que da ganas de abrir.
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
| Abrepuertas (portales) | No se abre si la salida cae en una zona cerrada. Falla y devuelve el disparo, como cuando no hay sitio detrás |
| Escaladores | No usan paredes que acaben en una zona cerrada |
| Dron, coche teledirigido y demás aparatos | Chocan con la persiana, como con un muro |
| Balas y explosiones | No pasan: la persiana es maciza |

## El baúl nuevo

Hoy hay un baúl que sale en algunas rondas en cualquier punto del mapa, con un arma loca a precio fijo. El plan supone que el nuevo es **otro**, fijo en su sitio. Falta decidir qué da.

- El mapa marca **sitios posibles** (`chests`), al menos tres y ninguno en la zona inicial.
- Está en uno cada vez, elegido al azar **entre las zonas abiertas**. Con todo cerrado no hay baúl, y al abrir la primera zona aparece en ella.
- Cada pocos usos se cambia a otro sitio abierto, para que nadie se quede a vivir a su lado.
- Una luz vertical lo señala desde lejos, también cuando está en una zona sin explorar.

## Cómo se hace por dentro

| Parte | Cambio |
| --- | --- |
| Mapa (`schema.ts`) | Listas `gates` y `chests`, vacías si no se ponen. Los mapas guardados siguen valiendo |
| Choques (`world.ts`) | Cada puerta cerrada es una caja que para cuerpos, balas y vista, con lo que ya usan las barricadas (`putUp` y `takeDown`) |
| Caminos (`nav.ts`) | El mapa se calcula abierto, una sola vez. Cada punto lleva su número de zona y las puertas, los puntos que tapan |
| No muertos (`flow.ts`) | El reparto de caminos no entra en puntos tapados. Con eso basta para que no aparezcan en zonas cerradas: ya solo salen donde hay camino hasta la gente |
| Objetos del suelo (`match.ts`) | Munición, vida, chalecos, baúl actual y caja de refuerzos solo salen en zonas abiertas |
| Red | Un bit por puerta en cada actualización, y el sitio del baúl. Sube la versión del protocolo |
| Predicción | La puerta no se abre en el navegador de quien paga hasta que responde el servidor. Son unas décimas, que tapa la animación |
| Editor | Herramienta «Puerta de pago» sobre un hueco existente, y los colores de las zonas en el plano |

**Riesgo principal:** los caminos. Bots, no muertos y objetos preguntan hoy por «la parte a la que se llega», que es fija. Habrá que sustituirla por «la zona abierta» en todos esos sitios. Por eso va en la primera fase y con pruebas antes de dibujar nada.

## Por dónde empezar

La **Base Lunar** es buena candidata: el Hábitat, el Laboratorio, el Hangar y el Invernadero ya son módulos separados. La zona inicial sería el Módulo central con el cráter. Cada módulo tiene entre dos y tres puertas, que se abrirían con un solo pago.

Después, el Castillo y la Estación, que tienen más plantas y ponen a prueba las ventanas y los huecos.

| Fase | Qué queda hecho | Cómo se comprueba |
| --- | --- | --- |
| 1. Reglas | Puertas, zonas, pago y caminos, en un mapa de prueba | Nadie, persona ni no muerto, entra en una zona cerrada saltando, rompiendo cristales, con portales ni con aparatos. Al abrirla, los no muertos la usan |
| 2. En línea y en pantalla | Red, persiana, cartel con el precio y sonido | Quien entra a media partida ve las puertas como están. Dos que pagan a la vez: solo se cobra a uno |
| 3. Primer mapa | Base Lunar con cuatro zonas y precios ajustados | Partidas de bots: se llega a las mismas rondas que hoy, con un margen de dos |
| 4. Baúl nuevo | Sitios, traslados y señal | Nunca sale en una zona cerrada ni dos veces seguidas en el mismo sitio |
| 5. Editor y más mapas | Herramienta, avisos y dos mapas más | El comprobador detecta un mapa con una zona que se puede saltar |

## Por decidir

1. **¿Qué da el baúl nuevo?** Propuesta: un arma al azar de todo el arsenal, sin ver cuál antes de pagar. El actual se queda con las locas, que sí se ven.
2. **¿Se puede pagar una puerta entre varios?** Propuesta: no. Complica el cartel y la red, y con cuatro personas las puertas ya salen baratas.
3. **¿Puertas también para jugar en solitario?** Propuesta: sí, con el mismo precio. Si en las pruebas se hace cuesta arriba, la primera baja a 500.
