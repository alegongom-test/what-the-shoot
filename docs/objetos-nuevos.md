# Objetos nuevos

Los objetos para los mapas actuales y los nuevos. Todo está ya en el juego.

## Hecho

Todos salen en el editor y se escriben en `themed.ts` o en `places.ts` (trenes, parque, pueblo y hangar): en `packages/core/src` el tamaño y el comportamiento, y en `packages/three-builder/src` el dibujo.

| Grupo | Qué hay | Cómo se comporta |
| --- | --- | --- |
| Agua | Charco, estanque, arroyo, agua recta y suelo mojado | Se mueve y refleja el cielo. Estos son solo un dibujo: el agua que frena es la del terreno (más abajo) |
| Plantas | Arbusto, helecho, hierba alta, bambú, palmera, árbol de la selva y mangle | Se atraviesan, menos los troncos. El arbusto y el bambú tapan la vista, pero no paran balas |
| Rocas y troncos | Roca pequeña, roca, peñasco, tronco caído y tocón | Paran balas y no se rompen. La pequeña se pisa andando, la mediana se salta y el peñasco cubre de pie |
| Escaleras de mano | De pared y de cuerda | Se sube andando hacia ella, se baja hacia atrás y se suelta con un salto. También las usan los bots, pero no los no muertos |
| Rampas y puentes | Rampa entre plantas, rampa de tablones, puente de madera y puente de piedra | Se suben andando. Los puentes tienen barandilla |
| Paredes de cristal | Normal y blindada | La normal se rompe por paneles de 1,5 m. La blindada no se rompe, y a través de ella nadie dispara ni pega |
| Calle, muelle y almacén | Moto, Vespa, farola, banco, fuente, carretillas, salvavidas, ancla, cuerdas, norays y nasas | Se rompen, menos la fuente y los norays |
| Tiendas y oficinas | Carritos de la compra y de bebé, carro con baldas, puesto y cajas de fruta, caja registradora, fotocopiadora, dispensador de agua, recreativa, máquina de billetes y carro de equipaje | Se rompen |
| De shooter | Caja de armas, caja de munición, armero, tienda de campaña y radio | Se rompen. Son decorado: no dan nada |
| Castillo, submarino y espacio | Cañón, balas, armadura, tonel, cofre, torpedo, periscopio, bombonas y traje espacial | El cañón, las balas, el torpedo y el periscopio no se rompen |
| Trenes | Vías, vagón de mercancías, plataforma, cisterna, locomotora, topera y semáforo | No se rompen, menos el semáforo. En el vagón de mercancías se entra y a la plataforma se sube |
| Parque | Tobogán, torre de juegos, balancín, columpios, caballito, tiovivo, estructura para trepar, arenero, fuente para beber, papelera, mesas de merendero y de ping-pong, parterre, arbusto recortado, pérgola, templete, estatua y puerta | Por el tobogán se sube y se baja. Bajo los columpios, la pérgola y el templete se pasa. El parterre no frena |
| Pueblo | Pozo, leña, carro de paja, yunque, fragua y tejado a dos aguas | El pozo, el yunque, la fragua y el tejado no se rompen |
| Hangar | Avión por piezas, escalerilla, tractor, camión cisterna, carro de herramientas y motor en su soporte | En el avión se entra y por las alas se anda. El carro de herramientas se empuja |
| Arena | Monumento, losa redonda y camino de tierra | El monumento cubre y no se rompe. Los otros dos son suelo |
| Valle y cantera | Maíz, tractor, coche desguazado, chatarra, neumáticos apilados, excavadora, refugio de roca, techo de gasolinera y surtidor | El maíz se atraviesa y tapa la vista. El refugio y el techo tapan desde el aire |
| Para el modo Objetos | Libro gordo, globo terráqueo, enano de jardín, cactus, tetera, robot, trofeo, farol, casco, calabaza, sandía, pato de goma y máquina de escribir | De 13 a 50 cm de alto: se ven, pero cuesta encontrarlos |

El móvil y los espejos ya estaban en el catálogo.

### Dónde se han puesto

| Mapa | Novedades |
| --- | --- |
| Carguero | Dos escaleras de mano (del muelle a cubierta y de la bodega a la escotilla), norays, anclas, salvavidas, cuerdas y charcos |
| Almacén | Moto, charcos, armero, caja de armas y una rampa de tablones hasta las cajas |
| La Plaza | Dos puestos de mercado, cajas de fruta, farolas, Vespa y balas de paja |
| Castillo | Foso con puente ante la puerta, cañones, armaduras, cofres y armero |
| Estación | Taquillas de cristal blindado, máquinas de billetes, recreativas y carros de equipaje. Vías bajo los trenes y, detrás, una playa de vías con vagones y locomotora |
| La Aldea | Pozo, fragua, carro de paja, leña y tejados |
| Parque de las Acacias | Todo lo de parque |
| Hangar 7 | El avión y lo que lo rodea |
| Torre | Sala de reuniones de cristal, carritos de la compra y fotocopiadoras |
| Submarino | Torpedos, periscopio, bombonas y salvavidas |
| Base Lunar | Rocas en el cráter, trajes espaciales y bombonas |
| Casa del jardín curvo | Arroyo con puente, rocas, helecho y hierba alta |
| Casa, oficina y campo de tiro | Objetos sueltos según el sitio |

### Por qué el agua no da tirones

Toda el agua de un mapa es un solo material que calcula unas ondas sencillas. No dibuja la escena otra vez para el reflejo, no usa texturas y no pasa por la red.

## Lo que estaba por decidir, ya hecho

### 1. Selva del Jaguar

Mapa de 46 × 36 m para 18 personas. Un río lo cruza en diagonal, con el campamento en una orilla, el templo en ruinas en la otra y la casa del árbol en el centro.

- **A la casa se sube** por una escalera, por dos escalas de cuerda y por el puente colgante que viene de la azotea del templo.
- **El río** se cruza por los dos puentes o a pie, por cualquier parte.
- Los helechos, arbustos y bambúes no frenan a nadie: solo tapan la vista.

### 2. Hipermercado Ganga

Mapa centrado en los objetos, de 44 × 34 m y dos plantas, para 20 personas. Tiene pasillos con góndolas llenas de cosas, frutería, cajas, almacén, cafetería, aparcamiento y una exposición de muebles arriba. Lleva doce objetos con ruedas.

Estrena la **góndola de supermercado**, que también sale en el editor.

### 3. Estación, aldea, parque y hangar

- **Estación Central** gana un patio detrás de los andenes, con dos vías: locomotora, cisternas, plataformas y tres vagones de mercancías en los que se entra.
- **La Aldea** (50 × 38 m, 24 personas): seis edificios y dos plazas. Cuatro tienen dos plantas, y el ayuntamiento, además, una buhardilla con vistas a las dos plazas y una sola escalera. Un pasadizo lo une con la azotea de la tienda.
- **Parque de las Acacias** (54 × 40 m, 20 personas): plaza con templete, rosaleda, zona infantil, estanque con puente y pérgola, loma con estatua y una cafetería con mirador, al que se sube por escalera o por rampa.
- **Hangar 7** (40 × 30 m y tres plantas, 24 personas): un avión de carga en medio. Se entra por la rampa o por las puertas, y las alas unen las dos galerías de la primera planta. En la última, una pasarela cruza por encima del morro.

### 4. Terreno con desniveles y agua con profundidad

La planta baja puede tener hundimientos de hasta 2 m y elevaciones de hasta 3 m, con agua o sin ella. Se dibujan en el editor con la herramienta **Terreno** (tecla T). En código, mira [Terreno](mapas.md#terreno).

- **La gente** va un 30 % más lenta en el agua, no puede correr y chapotea.
- **Los no muertos** no notan el agua.
- Las orillas siempre se pueden subir andando.

### 5. Objetos que se empujan

Seis tipos ruedan al andar o correr contra ellos: silla de oficina, carrito de bebé, carrito de la compra, carretilla de obra, carro de equipaje y carro con baldas. Los más pesados cuestan más. También los mueven los disparos y las explosiones.

- **Dejan pasar:** quien camina contra uno lo aparta, y si no tiene hueco lo atraviesa. No frenan, porque en línea eso daría tirones. Nadie se queda atascado, tampoco los no muertos.
- **Los mueve el servidor**, así que todos los ven en el mismo sitio.
- **En el modo Objetos no ruedan**, para que no delaten a nadie.

### 6. Boquetes

Los agujeros que se tocan se unen en uno solo. Una explosión abre hasta cinco por pared, y cada tramo admite nueve. Se puede mirar y disparar por ellos, pero no pasar.

### 7. Espejos

Se quedan como estaban, sin reflejo de verdad: dibujar el mapa otra vez por cada espejo gasta demasiado en equipos modestos.
