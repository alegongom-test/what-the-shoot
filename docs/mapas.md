# Crear mapas

Hay dos maneras de hacer un mapa:

- **Con el editor** (<http://localhost:5180/editor/>). Se dibuja, se prueba y se guarda en el navegador, o se exporta como fichero. No hay que tocar código.
- **En código**, para los que vienen con el juego. Es lo que explica este documento.

Los dos producen lo mismo: un `GameMap` (`packages/maps/src/schema.ts`), que es un plano con sus plantas más los puntos de aparición, los objetos que se recogen, las zonas y los ascensores.

## Los pasos

1. Crea `packages/maps/src/<nombre>.ts` con una función que devuelva `buildPlan(...)`. Los mejores ejemplos son `submarine.ts` (pequeño, tres plantas) y `castle.ts` (grande, con patio al aire libre).
2. Regístralo en `BUILTIN_MAPS`, en `builtin.ts`:

   ```ts
   make('faro', 'El Faro', 'Una frase que cuente cómo se juega.', faro, { max: 16, bots: 6, sky: 'night', border: 'cliffs' }),
   ```

3. Pasa las pruebas y míralo en el juego (más abajo).

No hace falta nada más: el menú, la miniatura, el editor, los bots, los no muertos y el servidor lo cogen de esa lista. El `id` no se cambia después de publicar, porque las partidas guardadas lo llevan.

| Opción | Valores | Si no se pone |
| --- | --- | --- |
| `max` | De 2 a 24 personas | 16 |
| `bots` | Los que se sugieren | 5 |
| `sky` | `day`, `sunset`, `night`, `space` | `day` |
| `border` | `hills`, `cliffs`, `forest`, `crater`, `sea`, `none` | `hills` |
| `sea` | Con `border: 'sea'`, altura del agua respecto al suelo de la planta baja. El submarino usa `4.5`, para quedar medio hundido | `-0.6` |
| `gravity` | De 0.2 a 1 (la de la Tierra). Con 0.4 se saltan unos 2,4 m | `1` |
| `sealed` | `true` pone una cúpula: nadie pasa del muro exterior, sube a los tejados ni se queda de pie en algo de más de 1,6 m | `false` |
| `arena` | `{ p: [x, y], r }`: centro y radio del corro donde empiezan los Juegos del hambre. Tiene que ser llano y estar despejado | Se usan los puntos de aparición |
| `lifts` | Hasta 8 ascensores | Ninguno |
| `spawns`, `pickups`, `zones` | Puntos a mano, solo en la planta baja | Se reparten solos por todo el mapa |

Lo normal es no poner los tres últimos: el reparto automático ya busca sitios buenos en todas las plantas.

De la munición, la vida y los chalecos, el mapa solo decide **cuántos hay**. En cada partida salen en sitios al azar, con hueco alrededor y repartidos por las plantas, y cada vez que alguien coge uno vuelve en otra parte. Las armas sí se quedan donde diga el mapa.

## El plano

Todo va en metros, vistos desde arriba: `x` hacia la derecha e `y` hacia abajo si se dibuja en un papel. Las coordenadas negativas valen.

Cada planta es un `FloorSpec`:

```ts
const planta: FloorSpec = {
  outline: [[0, 0, 20, 12]],                       // Rectángulos [x, y, ancho, fondo] que ocupa el edificio
  facade: 'ashlar',                                // Acabado de los muros por fuera
  roomFinishes: { Cocina: 'tile-metro' },          // Acabado por dentro, según la sala
  walls: [
    rect(0, 0, 20, 12),
    { pts: [[12, 0], [12, 12]], t: 0.15 },
    { pts: [[0, 12], [0, 18], [20, 18], [20, 12]], kind: 'brick-wall', h: 2.4 },
  ],
  rooms: [
    { at: [6, 6], name: 'Salón', floor: 'parquet-oak' },
    { at: [16, 6], name: 'Cocina', floor: 'tile-white' },
    { at: [10, 15], name: 'Patio', kind: 'patio', floor: 'paving' },
  ],
  openings: [
    { at: [12, 3], type: 'door', w: 1.1 },
    { at: [12, 9], type: 'balcony', w: 1.6 },      // Hueco ancho, sin hoja
    { at: [6, 0], type: 'window', w: 1.6 },
  ],
  items: [{ c: 'sofa', at: [6, 4], face: 'E' }],
  lights: [{ at: [6, 6], lumens: 1800 }],
};
export const casa = () => buildPlan('house', planta, [{ name: 'Primera', floor: otra }], { wallHeight: 3 });
```

- **Muros:** se escriben por su línea central. Donde uno toca a otro se unen solos. `t` es el grosor y `h` la altura. Los tipos bajos (`parapet`, `railing`, `fence`, `stone-wall`…) están en `WALL_KINDS`, en `packages/core/src/schema.ts`. `glass-wall` es una pared entera de cristal que se rompe por paneles, y `armor-glass`, una que no se rompe. En las dos valen las puertas, pero no las ventanas.
- **Salas:** cada recinto cerrado necesita una entrada en `rooms` con un punto que caiga dentro. Si falta o sobra alguna, `buildPlan` da un error que dice dónde.
- **Huecos:** `at` tiene que estar justo sobre la línea del muro y caber entero en su tramo. Un muro que llega a otro lo parte en dos tramos.
- **Objetos:** `c` es el identificador del catálogo (`packages/core/src/catalog.ts`, `objects.ts` y `themed.ts`). `w`, `d`, `h` y `color` lo cambian, `z` lo eleva, `turn` lo gira esos grados de más, `wall: true` lo pega a la pared y `onPrev: true` lo pone sobre el anterior.
- **Suelos y acabados:** `FLOOR_TYPES` y `WALL_FINISHES`, en `catalog.ts`. Para pintar las salas por su nombre está `paint(plano, { Salón: '#e3d6bf' })`.

### Al aire libre

- `kind: 'patio'` en la planta baja y `kind: 'terrace'` en las demás: sin techo.
- `kind: 'void'` es un hueco en el suelo de una planta, para ver la de abajo.
- Un hueco rodeado por una terraza queda abierto al cielo. Si lo rodean varias, como en el patio del castillo, hay que ponerle `hasCeiling: false` después de `buildPlan`. Mira el final de `castle.ts`.

### Escaleras

Una escalera (`c: 'stairs'`) sube a la planta siguiente y abre sola el hueco en el suelo de arriba.

| `face` | Sube hacia |
| --- | --- |
| `S` (la habitual) | `y` mayor |
| `N` | `y` menor |
| `W` | `x` mayor |
| `E` | `x` menor |

- Fondo (`d`): alrededor de 1,4 veces la altura de la planta. Ancho (`w`): 1,6 como mínimo, y mejor 1,8 o 2.
- Deja al menos **1 metro libre** delante del primer peldaño y detrás del último, en las dos plantas, contando con el grosor de los muros.
- Pégala al muro (a 5 cm) o deja 90 cm entre los dos: por una rendija más estrecha no se cabe, pero se cae.
- En la planta de arriba, no pongas nada sobre el hueco.
- Pon dos o más por planta y lejos entre sí. Con una sola, quien la guarda gana.

### Escaleras de mano

`wall-ladder` (de pared) y `tree-ladder` (de cuerda) unen dos alturas sin abrir hueco en el suelo.

- `h` es la altura entre plantas: la de los muros más `SLAB_THICKNESS`.
- Arriba hace falta por dónde salir: un hueco `balcony` de 1 m en la barandilla o el murete, justo detrás de la escalera.
- Se pega sola al muro. Para dejarla suelta, por ejemplo al borde de una escotilla, ponle `wall: false`.
- Deja 1 metro libre delante, y también detrás en la planta de arriba.
- Que sea un atajo: quien va por ella no se cubre. Pon además escaleras normales.
- Los no muertos no las usan. Si solo se llega por ellas, se quedan debajo y golpean o disparan a quien alcancen.

### Rampas, puentes y agua

- `ramp` sube a la planta siguiente, como una escalera. `wood-ramp` sube a una caja o a un escalón alto.
- `wood-bridge` y `stone-bridge` se cruzan a lo largo. Van sobre `stream` o `moat`, que se alargan con `d`.
- El agua de esos objetos es solo un dibujo: no frena ni corta el paso. Para un río de verdad, usa el terreno.

### Terreno

La planta baja puede hundirse o elevarse. En el editor es la herramienta **Terreno**. En código se añade al plano, en `relief`:

```ts
const plano = buildPlan('house', planta, [], { wallHeight: 3 });
return {
  ...plano,
  relief: [
    { id: 'rio', ring: riverRing([[2, 30], [12, 18], [40, 4]], 4), height: -0.9, bank: 1.4, water: 0.5 },
    { id: 'loma', ring: [[30, 26], [38, 26], [38, 33], [30, 33]], height: 1.2, bank: 3 },
  ],
};
```

- `height`: de −2 a 3 m. `bank`: ancho de la orilla. Si es poco para la altura, se ensancha sola.
- `water`: profundidad en el fondo, solo en los hundimientos. Desde 18 cm frena a la gente, pero no a los no muertos.
- Los objetos se apoyan en el terreno. Las escaleras, rampas, puentes y columnas no: ponlos donde el suelo sea llano.
- Deja 1 metro llano junto a las puertas y al pie de las escaleras.
- Los ejemplos completos son `jungle.ts` (río, lomas y hondonada) y, para objetos con ruedas, `market.ts`.

### El mar

Con `border: 'sea'` el mapa queda rodeado de agua, sin orilla. Quien cae muere y vuelve a aparecer, como en cualquier otra baja; si alguien lo empujó o le acababa de dar, la baja es suya. Los no muertos que caen vuelven a salir en otro sitio.

### Objetos en los que se entra

Con los demás objetos se choca como si fueran una caja entera. Los del catálogo con `hollow` solo paran donde hay algo dibujado: se entra en el vagón y en el avión, y se pasa bajo la pérgola.

- El suelo de dentro cuenta como suelo: bots y no muertos también entran, si hay por dónde subir.
- Hasta 42 cm se sube andando. Para los 90 cm de un vagón o del avión, pon una `airstair` delante de la puerta.
- Deja 1,8 m libres por dentro y huecos de 1,1 m como mínimo.
- El avión va por piezas (`plane-nose`, `plane-cabin`, `plane-tail`, `plane-wing` y `plane-engine`). Las medidas para encajarlas están en `hangar.ts`.

### Objetos con ruedas

Los del catálogo con `wheels` se apartan al chocar con ellos. Pon doce como mucho en un mapa, para no cargar la red.

En No muertos se quedan 20 objetos sueltos y 4 con ruedas como mucho, repartidos por el mapa: lo hace solo `mapFor`, en `packages/sim/src/setup.ts`.

## Que se juegue bien

- **Sin callejones:** dos salidas por sala, y puertas que no estén enfrentadas de una punta a otra del mapa.
- **Pasos** de 1,1 m como mínimo.
- **Coberturas** cada 5 u 8 metros en lo abierto, unas de un metro (se dispara por encima) y otras de dos.
- **Tamaño** orientativo: hasta 400 m² para 14 personas, y a partir de 1200 m², sumando plantas, para 24.
- **Luz:** cada sala sin luces recibe una en el centro. En las largas, pon una cada 6 u 8 metros.

## Puertas de pago

Solo se cierran en No muertos ([cómo se juega](no-muertos.md#puertas-de-pago)). En el editor: **Juego → Puerta de pago**, sobre un hueco de puerta que ya exista. En el código, la planta 0 es la baja:

```ts
gates: [[x, y, 750, 'Capilla'], [x, y, 2000, 'Refuerzos', 1]], // x, y, precio, nombre, planta
depot: { p: [x, y], level: null }, // la caja de refuerzos
```

- Hay que cerrar **todas** las entradas de una parte, en todas sus plantas. Si queda una, el comprobador avisa de que la puerta no cierra nada.
- Las que llevan el mismo nombre se abren con un solo pago.
- La gente empieza en la parte con más puntos de aparición. Deja ahí sitio de sobra para defenderse.
- Las ventanas que dan a una parte cerrada se cierran solas.
- Sirven los edificios sueltos y los módulos. No sirve un mapa unido por arriba, como la Estación, donde la galería comunica todo.

## Comprobarlo

Estas pruebas recorren todos los mapas de `BUILTIN_MAPS`, así que el nuevo entra solo:

```
cd packages/maps && npx vitest run
cd packages/sim && npx vitest run test/maps.test.ts test/stairs.test.ts test/floors.test.ts test/horde-maps.test.ts test/fences.test.ts test/gates.test.ts
cd packages/render && npx vitest run test/solid.test.ts
```

| Prueba | Qué asegura |
| --- | --- |
| `maps` | Se llega a todas las salas, nadie aparece mirando a una pared y los bots juegan dos minutos |
| `stairs` | Cada escalera se sube y se baja por el centro y por los lados |
| `floors` | Bots y no muertos van de cualquier planta a cualquier otra |
| `horde-maps` | Los no muertos encuentran a la gente |
| `gates` | Con las puertas cerradas nadie se cuela, y se pueden pagar todas |
| `solid` | Lo que se ve es lo que choca |

Para añadir otro que se pueda probar solo: `npx vitest run test/maps.test.ts -t faro`.

Después, juégalo en **Práctica**, sin que nadie dispare, y en **No muertos** con bots, que es donde antes se notan los atascos.

## Errores frecuentes

| Mensaje | Qué pasa |
| --- | --- |
| `room without a name around (x, y)` | Un recinto cerrado sin su entrada en `rooms`. A veces es una rendija entre dos muros que casi coinciden |
| `no room found at (x, y)` | El punto no está en ningún recinto, o ya lo usa otra sala: falta cerrar un muro |
| `no wall under the door at (x, y)` | El hueco no está sobre la línea central del muro |
| `doesn't fit its wall` | El hueco es más ancho que su tramo o se sale por un extremo |
| `pie: no cabe a 0.6 m` | Falta sitio delante de una escalera: sepárala del muro |
| Muros blancos hacia un patio interior | El hueco de encima cuenta como sala: dale acabado en `roomFinishes` con su nombre |
