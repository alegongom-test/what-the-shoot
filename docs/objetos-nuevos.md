# Objetos nuevos: lo hecho y lo pendiente

Plan de los objetos para los mapas actuales y los próximos. La primera parte ya está en el juego. La segunda necesita una decisión, y cada punto lleva la opción que se recomienda.

## Hecho

Todos salen en el editor y se escriben en `packages/core/src/themed.ts` (tamaño y comportamiento) y `packages/three-builder/src/themed.ts` (dibujo).

| Grupo | Qué hay | Cómo se comporta |
| --- | --- | --- |
| Agua | Charco, estanque, arroyo, agua recta y suelo mojado | Se mueve y refleja el cielo. Es solo visual: se pisa sin mojarse ni ir más lento |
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

## Pendiente de decidir

### 1. Mapa de la jungla, con la casa del árbol

Las piezas están: árboles, mangles, bambú, arroyo, puentes, escala de cuerda y rocas. Falta el mapa.

- **Propuesta:** un río en diagonal con dos puentes, un campamento a un lado, unas ruinas de piedra al otro y la casa del árbol en el centro.
- **La casa:** una plataforma a 3,3 m con barandilla. Se llega por dos escalas de cuerda y por un puente colgante, para que nadie la guarde solo.
- **A decidir:** tamaño. Se recomienda mediano, unos 45 × 35 m para 16 personas.
- **Coste:** medio. Hay que vigilar el rendimiento con tanta planta y dibujar el tronco que atraviesa la casa.

### 2. Ríos con profundidad

Ahora el agua va a ras de suelo. Para que tenga cauce hay que poder hundir el suelo en una zona, algo que los planos no permiten.

- **A decidir:** si el agua frena. Se recomienda que sí, un 30 % y con ruido de chapoteo, y que en ella no se pueda correr.
- **Coste:** medio. Cambia el movimiento, así que hay que tocar también los bots y los no muertos.

### 3. Espejos que reflejan

Un reflejo real dibuja el mapa otra vez por cada espejo a la vista.

- **Recomendación:** dejarlos como están, o reflejar solo el más cercano y solo en calidad alta.
- **Coste:** bajo, pero gasta mucho en equipos modestos.

### 4. Objetos que se empujan

Carritos, sillas de oficina y carros se rompen, pero no ruedan al chocar con ellos. Los objetos pequeños sí salen despedidos, pero solo en la pantalla de cada persona. Con algo que tapa balas eso no vale: todas las personas tienen que verlo en el mismo sitio.

- **Recomendación:** empezar por cinco o seis tipos con ruedas y un máximo de doce por mapa, movidos por el servidor.
- **Coste:** alto. Los bots y los no muertos tienen que contar con que el camino cambia.

### 5. Agujeros grandes

Cada agujero tiene ya su tamaño, de 14 a 25 cm, y su forma. Para tener boquetes mayores habría que unir los que están juntos.

- **A decidir:** si se puede pasar por ellos. Se recomienda que no: solo mirar y disparar. Si se pudiera, cambiarían los caminos y las puertas de pago dejarían de cerrar.
- **Coste:** medio si no se pasa, alto si se pasa.
