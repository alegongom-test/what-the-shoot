# Escenario destructible (plan)

Estado: **sin empezar**. Este documento es la propuesta; al final están las decisiones que hacen falta.

## Qué se podrá romper

| Parte | ¿Se rompe? | Cómo |
| --- | --- | --- |
| Cristales | Ya se rompen | — |
| Tabiques interiores | Sí | Por paneles de 1 m de ancho y media altura, así que se puede abrir una ventana o una puerta |
| Barandillas, vallas, setos y pretiles | Sí | Por tramos de 1 m |
| Suelos de pisos superiores (y el techo de debajo) | Sí | Por losetas de 1 × 1 m. Quien esté encima cae |
| Cubierta del último piso | Sí | Por losetas de 1 × 1 m |
| Muebles de madera | Sí | Enteros, con dos aspectos: dañado y roto |
| Muros exteriores | Solo se abren huecos | Nunca los paneles de las esquinas |
| Suelo de la planta baja, escaleras y su contorno, ascensores, columnas y cierre del mapa | **No** | Sostienen la partida: sin ellos habría sitios sin salida |

**Con qué:** los explosivos rompen lo que alcancen. Las balas desgastan tabiques y madera poco a poco; un muro exterior solo cede con explosivos. Los no muertos grandes (Carnicero y Coloso) también abren hueco.

## Reglas para que no falle

1. **Todo son piezas fijadas de antemano.** Al preparar el mapa se corta en piezas numeradas, siempre igual en el servidor y en cada navegador. No se calculan cortes durante la partida.
2. **Una pieza está o no está.** Al romperse desaparecen a la vez el dibujo, el choque y el paso de balas. La prueba que hoy recorre cada mapa comparando lo que se ve con lo que choca servirá también con piezas rotas al azar.
3. **Nada queda flotando.** Una loseta sin ninguna vecina que llegue a un muro cae también. Lo que hay encima de una pieza rota (muebles, barricadas, torretas, objetos por recoger) cae o se rompe.
4. **Siempre queda camino.** Romper solo añade pasos. Los huecos en el suelo son la excepción: cortan un paso, así que alrededor de escaleras y ascensores hay una franja que no se rompe.
5. **Máximo de piezas rotas a la vez** (400). Al llegar, las más antiguas y alejadas de todos no vuelven: simplemente se deja de romper más, para que nadie quede dentro de un muro que reaparece.

## Cómo se haría

### Simulación (`packages/sim`)

- Nuevo `pieces.ts`: corta muros (`addWalls`) y forjados (`addSlab`) en piezas con identificador, vida, material y vecinas. Los muros ya son cajas; los forjados ya admiten huecos (`cuts`), que es como se abren hoy los de las escaleras.
- `World.breakPiece(id)`: igual que `breakPane` con los cristales, más el hueco en el forjado. Para los suelos conviene una rejilla de losetas en lugar de añadir polígonos, porque la altura del suelo se consulta muchas veces por paso.
- `Match` decide el daño y emite `broken` con las piezas, el punto y la dirección.

### Rutas

- La malla se calcula una sola vez y tarda demasiado para repetirla en plena partida. Hay que poder **rehacer solo las celdas afectadas**: unas 30 por pieza.
- Se prepara con holgura para nodos nuevos, y el campo de los no muertos se vuelve a llenar solo, como ya hace con las barricadas.
- Los bots ya saltan y se dejan caer, así que pueden usar los agujeros del suelo.

### Red (`packages/net`)

- El servidor manda. Cada rotura es un aviso con los números de pieza.
- Quien entra tarde o se reconecta recibe la lista completa: un bit por pieza, menos de 1 KB en el mapa más grande.
- El navegador no adelanta roturas: espera al servidor. Así no hay muros que desaparecen y vuelven.

### Dibujo (`packages/render`)

- Hoy todo lo fijo se une en bloques de 14 m para dibujar rápido. Las piezas seguirían dentro de esos bloques, anotando qué triángulos son de cada una; romperla es vaciar esos triángulos, sin rehacer el bloque.
- Al abrir un hueco hay que ver el grosor del muro: cada pieza lleva ya sus cantos, ocultos hasta que cae la de al lado.
- Escombros y polvo con las partículas que ya existen, con límite por calidad. Los cascotes no chocan con nadie.
- Las sombras fijas de la calidad baja se redibujan solo al romperse algo, como mucho dos veces por segundo.

## Fases

| Fase | Qué incluye | Cómo se sabe que está |
| --- | --- | --- |
| 1. Muebles y barandillas | Vida, dos aspectos, escombros, red y rutas locales. Es lo más sencillo y estrena todas las partes | Partidas en línea con bots sin atascos; quien entra tarde ve lo mismo |
| 2. Tabiques | Corte en paneles, cantos, huecos por los que se dispara y se pasa | La prueba de «lo que se ve es lo que choca» pasa con 200 roturas al azar por mapa |
| 3. Suelos y cubiertas | Losetas, caídas, sostén entre vecinas | Nadie se queda encerrado: desde cualquier punto se llega a cualquier otro tras romper al azar |
| 4. Muros exteriores y ajuste | Huecos con explosivos, jefes que rompen, equilibrio por modo | Rendimiento medido en ordenador y móvil |

Cada fase se puede jugar por sí sola. Conviene parar tras la 2 y probar con gente antes de seguir: los suelos son lo que más cambia los mapas.

## Riesgos

- **Rendimiento en móvil:** más triángulos por los cantos. Límite propuesto: un 25 % más que ahora; si se pasa, piezas de 1,5 m.
- **Equilibrio:** con todo roto desaparecen las coberturas. Por eso los exteriores solo se abren con explosivos y hay un máximo.
- **Objetos:** romper muebles delataría a quien se esconde. En ese modo no se rompe nada.
- **Mapas del editor:** funcionan sin cambios, porque el corte se calcula a partir del plano. Más adelante se podría marcar un muro como irrompible.

## Decisiones

1. **¿En qué modos?** Propuesta: opción de la partida (nada, muebles y tabiques, o todo), apagada en Objetos.
2. **¿Las balas rompen tabiques?** Propuesta: sí, pero despacio: unos dos cargadores de fusil por panel.
3. **¿Se repara algo?** Propuesta: solo en No muertos, entre rondas, pagando puntos.
4. **¿Se entierra a quien esté debajo?** Propuesta: un techo que cae hace 25 de daño, sin matar a quien esté sano.
