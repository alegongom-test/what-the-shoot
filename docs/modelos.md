# Plan: mejores modelos 3D sin perder fluidez

## Cómo está ahora

Todo el 3D se construye con código: personajes, armas, muebles y texturas. No hay ni un fichero de modelo. Eso tiene ventajas que conviene no perder:

- El juego entero, con editor, pesa unos 1,6 MB de código sin comprimir y funciona sin conexión.
- Cada pieza del personaje se pinta con cualquier estampado, y las armas admiten accesorios.
- Las cajas contra las que chocan las balas salen del propio objeto (`npm run gen:hitboxes`).

Medido en calidad media, a 1280×720, contra bots:

| | Almacén | Torre |
| --- | --- | --- |
| Triángulos dibujados en una imagen | 87.000 | 182.000 |
| Llamadas de dibujo | 67 | 331 |
| Triángulos del mapa entero | 106.000 | 210.000 |

Un personaje con su arma tiene entre 36.000 y 55.000 triángulos, sumando la versión de cerca y la de lejos. Las manos y el arma en primera persona, 15.000.

**Conclusión:** no faltan triángulos. Lo que se nota es que las formas son sencillas, las texturas se repiten y falta sombreado en los rincones. Añadir geometría sin más empeoraría los móviles sin que se viera mejor.

## Caminos posibles

| Camino | Qué mejora | Coste | Riesgo |
| --- | --- | --- | --- |
| **A. Mejorar lo que hay** | Rincones oscurecidos, bordes biselados, desgaste, mejores materiales | Bajo | Ninguno: todo sigue funcionando |
| **B. Modelos propios en Blender** para armas y personajes | Formas de verdad | Alto: horas de modelado | Hay que rehacer estampados, accesorios y choques para cada uno |
| **C. Modelos gratuitos** (KayKit, Quaternius, Kenney) | Variedad rápida | Medio | Cada autor tiene su estilo: mezclarlos se nota |
| **D. Animaciones capturadas** (Mixamo) sobre los personajes actuales | Movimiento más natural | Medio | Adaptar el esqueleto |

## Recomendación

Empezar por **A**, y probar **B** con una sola arma antes de decidir nada más.

**Fase 1. Lo que hay, mejor visto.** Es donde más se gana por menos.

1. Sombreado de rincones guardado en los vértices al construir el mapa: no cuesta nada al dibujar.
2. Desgaste en los bordes de armas y muebles, con la misma técnica.
3. Reflejos del entorno según la sala, para que el metal parezca metal.
4. Más variación en paredes y suelos, para que no se vea repetido el dibujo.

**Fase 2. Una prueba de modelo de verdad.** Un arma, la Cierzo, hecha en Blender y cargada como glTF. Se compara con la actual en imagen, peso y fluidez. Tiene que cumplir:

- Hasta 8.000 triángulos de cerca, 1.500 de lejos.
- Hasta 150 KB comprimida.
- Los mismos puntos de anclaje para manos, cargador y accesorios.
- Que se le pueda aplicar la pintura del jugador.

**Fase 3. Según salga la prueba:** las armas más usadas primero, que ahora se saben por las estadísticas globales. Después, cabezas y manos, que es lo que se ve de cerca. Los muebles, al final.

**Fase 4. Animación.** Correr, recargar y caer, con capturas de Mixamo adaptadas o hechas en Blender.

## Herramientas gratuitas

| Herramienta | Para qué |
| --- | --- |
| Blender | Modelar, pintar, hacer versiones de lejos y animar |
| glTF Transform | Comprimir y simplificar modelos por línea de comandos, dentro de `npm run build` |
| meshoptimizer y KTX2 | Compresión de geometría y de texturas; Three.js lee las dos |
| Material Maker | Texturas por nodos, parecido a Substance Designer |
| Poly Haven, ambientCG | Texturas y cielos sin derechos (CC0) |
| Mixamo | Animaciones para personajes |

Licencias, antes de usar nada:

- KayKit y Kenney publican sus personajes con CC0: se pueden usar y modificar sin citar.
- Quaternius pone CC0 en la página de sus personajes, pero otras páginas dicen que no se pueden redistribuir: hay que mirar la licencia de cada paquete.
- Mixamo permite usar sus animaciones en juegos comerciales, pero no repartir los ficheros sueltos. En un juego web los ficheros se pueden descargar, y no he encontrado una respuesta oficial para ese caso. Por eso es preferible convertirlas a nuestro formato, y consultar a Adobe si se acaba dependiendo de ellas.

Los generadores de modelos por IA sirven para bocetos. Lo que sacan suele necesitar rehacer la malla, y la licencia cambia según el servicio y el plan.

## Límites para no perder fluidez

- Móvil, calidad baja: 100.000 triángulos y 150 llamadas de dibujo por imagen. **La Torre ya se pasa** con las cifras de calidad media; falta medirla en baja y en un móvil de verdad.
- Ordenador, calidad media: 300.000 triángulos y 400 llamadas.
- Descarga inicial: no más de 5 MB. Lo demás se carga al necesitarlo, y para jugar sin conexión se guarda después.
- Cada cambio se compara con las mismas escenas de `tools/gallery`.

Estos límites son una propuesta de partida, no una medida.

Fuentes: [KayKit](https://kaylousberg.itch.io/kaykit-adventurers), [Quaternius](https://quaternius.com/packs/universalbasecharacters.html), [Kenney](https://opengameart.org/content/blocky-characters), [licencia de Mixamo](https://community.adobe.com/t5/mixamo-discussions/mixamo-faq-licensing-royalties-ownership-eula-and-tos/td-p/13234775).
