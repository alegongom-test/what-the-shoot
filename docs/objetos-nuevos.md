# Objetos nuevos

Los objetos para los mapas actuales y los nuevos. Todo está ya en el juego.

## Hecho

Todos salen en el editor y se escriben en `packages/core/src/themed.ts` (tamaño y comportamiento) y `packages/three-builder/src/themed.ts` (dibujo).

| Grupo | Qué hay | Cómo se comporta |
| --- | --- | --- |
| Agua | Charco, estanque, arroyo, agua recta y suelo mojado | Se mueve y refleja el cielo. Estos son solo un dibujo: el agua que frena es la del terreno (más abajo) |
| Plantas | Arbusto, helecho, hierba alta, bambú, palmera, árbol de la selva y mangle | Se atraviesan, menos los troncos. El arbusto y el bambú tapan la vista, pero no paran balas |
| Rocas y troncos | Roca pequeña, roca, peñasco, tronco caído y tocón | Paran balas y no se rompen. La pequeña se pisa andando, la mediana se salta y el peñasco cubre de pie |
| Escaleras de mano | De pared y de cuerda | Se sube andando hacia ella, se baja hacia atrás y se suelta con un salto. También las usan los bots y los no muertos |
| Rampas y puentes | Rampa entre plantas, rampa de tablones, puente de madera y puente de piedra | Se suben andando. Los puentes tienen barandilla |
| Paredes de cristal | Normal y blindada | La normal se rompe por paneles de 1,5 m. La blindada no se rompe, y a través de ella nadie dispara ni pega |
| Calle, muelle y almacén | Moto, Vespa, farola, banco, fuente, carretillas, salvavidas, ancla, cuerdas, norays y nasas | Se rompen, menos la fuente y los norays |
| Tiendas y oficinas | Carritos de la compra y de bebé, carro con baldas, puesto y cajas de fruta, caja registradora, fotocopiadora, dispensador de agua, recreativa, máquina de billetes y carro de equipaje | Se rompen |
| De shooter | Caja de armas, caja de munición, armero, tienda de campaña y radio | Se rompen. Son decorado: no dan nada |
| Castillo, submarino y espacio | Cañón, balas, armadura, tonel, cofre, torpedo, periscopio, bombonas y traje espacial | El cañón, las balas, el torpedo y el periscopio no se rompen |
| Para el modo Objetos | Libro gordo, globo terráqueo, enano de jardín, cactus, tetera, robot, trofeo, farol, casco, calabaza, sandía, pato de goma y máquina de escribir | De 13 a 50 cm de alto: se ven, pero cuesta encontrarlos |

El móvil y los espejos ya estaban en el catálogo.

### Dónde se han puesto

| Mapa | Novedades |
| --- | --- |
| Carguero | Dos escaleras de mano (del muelle a cubierta y de la bodega a la escotilla), norays, anclas, salvavidas, cuerdas y charcos |
| Almacén | Moto, charcos, armero, caja de armas y una rampa de tablones hasta las cajas |
| La Plaza | Dos puestos de mercado, cajas de fruta, farolas, Vespa y balas de paja |
| Castillo | Foso con puente ante la puerta, cañones, armaduras, cofres y armero |
| Estación | Taquillas de cristal blindado, máquinas de billetes, recreativas y carros de equipaje |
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

### 3. Terreno con desniveles y agua con profundidad

La planta baja puede tener hundimientos de hasta 2 m y elevaciones de hasta 3 m, con agua o sin ella. Se dibujan en el editor con la herramienta **Terreno** (tecla T). En código, mira [Terreno](mapas.md#terreno).

- **La gente** va un 30 % más lenta en el agua, no puede correr y chapotea.
- **Los no muertos** no notan el agua.
- Las orillas siempre se pueden subir andando.

### 4. Objetos que se empujan

Seis tipos ruedan al andar o correr contra ellos: silla de oficina, carrito de bebé, carrito de la compra, carretilla de obra, carro de equipaje y carro con baldas. Los más pesados cuestan más. También los mueven los disparos y las explosiones.

- **Dejan pasar:** quien camina contra uno lo aparta, y si no tiene hueco lo atraviesa. No frenan, porque en línea eso daría tirones. Nadie se queda atascado, tampoco los no muertos.
- **Los mueve el servidor**, así que todos los ven en el mismo sitio.
- **En el modo Objetos no ruedan**, para que no delaten a nadie.

### 5. Boquetes

Los agujeros que se tocan se unen en uno solo. Una explosión abre hasta cinco por pared, y cada tramo admite nueve. Se puede mirar y disparar por ellos, pero no pasar.

### 6. Espejos

Se quedan como estaban, sin reflejo de verdad: dibujar el mapa otra vez por cada espejo gasta demasiado en equipos modestos.
