# Plan: arsenal, rachas, mapas grandes y no muertos

Estado: terminadas todas las fases. Después se hizo el modo Objetos: [objetos.md](objetos.md).

## Orden

| Fase | Contenido | Por qué ahí |
| --- | --- | --- |
| 1. Arreglos y combate básico | Esquinas, partidas privadas, protección al renacer, espera con cambio de armas, cuchillo | Se nota enseguida y no depende de nada |
| 3. Arsenal | 12 armas, accesorios, granadas cegadoras y pegajosas | La pantalla para elegir armas de la fase 1 ya está |
| 4. Rachas | Mejoras por bajas seguidas | Aprovecha los efectos de estado de las granadas |
| 5. Mapas grandes | Ascensores y tres mapas | Hay que medir el rendimiento antes de la fase 6 |
| 6. No muertos | Cooperativo de hasta 10 personas, con jefes | Usa todo lo anterior |
| 2. Jugar con mando | [mando.md](mando.md) | Se dejó para el final |

## Fase 1. Arreglos y combate básico (hecha)

- **Esquinas.** Donde dos paredes se juntaban con una valla, un seto o una tapia más baja, quedaba una ranura sin dibujar por encima. Era solo visual: las balas sí chocaban. Corregido en `packages/three-builder/src/walls.ts`. `packages/render/test/junctions.test.ts` lo comprueba en todos los mapas incluidos y con cada tipo de pared.
- **Partidas privadas.** Al crear la partida se elige **Pública** o **Privada**. En las privadas solo se entra con el código o el enlace, y la sala lo indica.
- **Protección al renacer.** 1,5 segundos. Se ve un halo azul en el personaje, hay un aviso en pantalla y suena distinto al darle. Se pierde al disparar, lanzar una granada o usar el cuchillo.
- **Espera de 10 segundos.** Se eligen armas para esa misma vuelta. A los 3 segundos se activa **Volver al campo de batalla** (o la tecla de saltar) y a los 10 se vuelve solo. En carrera de armas no se eligen armas. Los bots vuelven entre 3 y 6 segundos, para que los mapas no se queden vacíos.
- **Cuchillo.** Tecla V o botón en móvil, sin cambiar de arma. 50 de daño, 1,8 m de alcance y 0,6 ataques por segundo. No atraviesa paredes. En el mando, pulsar la palanca derecha.

## Fase 3. Arsenal (hecha)

### Bloquear armas desde el servidor

Todo está desbloqueado. `server.config.json` lleva una lista de armas, accesorios, granadas y recompensas bloqueadas:

- El servidor la aplica: si alguien pide un arma bloqueada, recibe otra permitida de su tipo.
- El juego la recibe al entrar en la sala y muestra esas armas con un candado.
- Sin conexión no hay servidor, así que todo queda disponible.

### 12 armas nuevas (22 entonces)

| Tipo | Arma | Carácter |
| --- | --- | --- |
| Subfusil | Tábano | El más rápido y con más retroceso |
| Subfusil | Mochuelo | Con silenciador: no delata a los bots |
| Subfusil | Erizo | Cargador de 50, más lento |
| Fusil de asalto | Bora | Ráfagas de tres |
| Fusil de asalto | Galerna | Lento y muy dañino |
| Fusil de asalto | Terral | Ligero, para moverse mucho |
| Pistola | Grillo | Automática, de cargador corto |
| Pistola | Tordo | Un disparo muy potente; se recarga cada vez |
| Francotirador | Susurro | Semiautomático, menos daño por disparo |
| Francotirador | Vigía | De palanca, sin mira telescópica y rápido al apuntar |
| Escopeta | Bisagra | De dos cañones |
| Escopeta | Aldaba | Automática, con menos daño por disparo |

- Cada una con su modelo y su sonido. El Bora estrena el modo de ráfaga.
- La carrera de armas se queda con las 9 actuales, para que no se alargue.
- Prueba de equilibrio: ningún arma debe ganar claramente a todas las de su tipo en tiempo hasta la baja.

### 14 armas más (36 en total)

| Tipo | Armas |
| --- | --- |
| Subfusil | Vencejo (ráfagas de dos), Zorzal (lento y fuerte) |
| Fusil de asalto | Levante (un disparo cada vez, muy preciso), Siroco (60 balas, poco retroceso) |
| Pistola | Urraca (ráfagas de tres), Perdigón (escopeta de bolsillo) |
| Francotirador | Lechuza (silenciado), Faro (una sola bala enorme) |
| Escopeta | Cerrojo (bala única), Postigo (recortada) |
| Ametralladora | Fragua (100 balas muy rápidas), Martinete (lenta y fuerte) |
| Lanzamisiles | Tirachinas (cuatro cohetes pequeños), Enjambre (cuatro misiles guiados de golpe) |

### Accesorios

Uno por hueco, tres como mucho por arma. Todos tienen una pega, para que no haya uno obligatorio.

| Hueco | Accesorio | A favor | En contra |
| --- | --- | --- | --- |
| Mira | Punto rojo | Se apunta con más claridad | Apuntar cuesta un poco más |
| Mira | Holográfica | Algo más de aumento | Tarda más en apuntar |
| Mira | Telescópica ×3 | Larga distancia | Mal de cerca |
| Cañón | Corto | Apunta y se mueve más rápido | Menos alcance |
| Cañón | Largo | Más alcance | Más lento al apuntar |
| Cañón | Silenciador | Los bots no oyen el disparo | Menos daño lejos |
| Cargador | Ampliado | 50 % más de balas | Recarga más lenta |
| Cargador | Rápido | Recarga un 30 % antes | Menos munición de reserva |
| Empuñadura | Vertical | Menos retroceso | Más lento al moverse |
| Empuñadura | Láser | Más precisión sin apuntar | Los rivales ven el haz |

Cada arma indica cuáles admite: un lanzacohetes no lleva cargador ampliado. Los accesorios se ven en el modelo y se guardan por arma.

### Granadas

Se elige un tipo junto a las armas, con dos unidades.

- **Cegadora:** pantalla en blanco y pitido hasta 3 segundos, según la distancia y si se mira hacia ella. Los bots cegados no disparan. No afecta al equipo. Hay una opción de destello suave, porque los fogonazos pueden causar problemas a personas fotosensibles.
- **Pegajosa:** se queda en paredes, objetos y rivales, y explota a los 2 segundos. Menos radio que la normal.

## Fase 4. Rachas (hecha)

Se elige una mejora por nivel junto a las armas. Al llegar a las bajas se guarda y se activa con F, un botón en móvil o la cruceta izquierda. Las bajas hechas con una racha no suman para la siguiente. Al caer se pierde la cuenta, no lo ya ganado.

| Nivel | Racha | Efecto |
| --- | --- | --- |
| 3 bajas | Munición incendiaria | 15 segundos: quema durante 3 segundos más |
| 3 bajas | Munición venenosa | 15 segundos: daño lento e impide recuperar vida |
| 3 bajas | Munición aturdidora | 15 segundos: frena y descoloca la vista |
| 5 bajas | Dron | 25 segundos: busca rivales y les dispara. Se puede derribar |
| 5 bajas | Señuelos | Tres copias tuyas corren y engañan a bots y personas |
| 5 bajas | Pulso | Se ve a los rivales a través de las paredes durante 6 segundos |
| 8 bajas | Lluvia de fuego | Cae por todo el mapa durante 8 segundos. Bajo techo se está a salvo |
| 8 bajas | Desconcierto | 10 segundos: los rivales ven a todos iguales, sin nombres ni colores, y se hacen daño entre ellos. Solo por equipos |
| 8 bajas | Gravedad lunar | 15 segundos: todos saltan muy alto, pero solo tú y los tuyos apuntáis bien en el aire |
| 3 bajas | Turbo | 14 segundos: un 35 % más de velocidad y saltos más altos |
| 3 bajas | Sanguijuela | 15 segundos: la mitad del daño hecho cura |
| 3 bajas | Carambola | 15 segundos: cada bala que acierta salta también al rival más cercano |
| 5 bajas | Camuflaje | 14 segundos casi invisible, salvo al disparar |
| 5 bajas | Campo de minas | Cinco minas alrededor, durante un minuto |
| 5 bajas | Avispero | Ocho avispas explosivas buscan a los rivales más cercanos |
| 8 bajas | Terremoto | 7 segundos: una sacudida por segundo a los rivales con los pies en el suelo |
| 8 bajas | Bala de oro | 10 segundos: cada bala que acierta es una baja. Los jefes reciben el triple |
| 8 bajas | Tornado | 14 segundos: persigue a los rivales, los levanta y los deja caer |
| 8 bajas | Ojos de búho | 15 segundos: tú y tu equipo veis a los rivales a través de las paredes. Es el potenciador de No muertos, en todos los modos |

En carrera de armas no hay rachas. Los bots también las consiguen, menos en nivel fácil.

Por dentro, los efectos de estado (quemar, envenenar, frenar, cegar) son un sistema común de la simulación. Lo usan las granadas, las rachas y los no muertos.

## Fase 5. Mapas grandes (hecha)

### Ascensores

El formato de mapa y el editor tienen un elemento nuevo, el ascensor, que para en todas las plantas. Un mapa admite hasta 8.

- La cabina la mueve la simulación, así que en línea todos la ven en el mismo sitio.
- Se llama desde fuera y se elige planta dentro. Las puertas no aplastan a nadie y las balas atraviesan el cristal.
- Los bots lo esperan, o van por la escalera si tardan menos.

### Mapas

| Mapa | Tamaño | Idea |
| --- | --- | --- |
| Torre Mirador | 3 plantas de unos 34 × 24 m | Tres ascensores de cristal en la pared exterior, dos escaleras y un hueco central desde el que se ven las tres plantas |
| El Carguero | Unos 60 × 18 m, 2 alturas | Barco atracado: contenedores en cubierta, puente de mando arriba, bodega y pasarelas al muelle |
| Estación Central | Unos 50 × 36 m, 2 alturas | Vestíbulo con tiendas, andenes con trenes parados que sirven de pasillo y una pasarela por encima |
| Base Lunar | Unos 48 × 36 m, 2 alturas | Módulos unidos por túneles, hangar e invernadero sueltos y un cráter bajo una cúpula. Gravedad 0,4, y nadie puede salir ni ponerse fuera del alcance de los no muertos |

Como referencia, la nave actual más grande mide 28 × 24 m y la casa, 11 × 9 m por planta.

- El límite es de 24 en lugar de 16 participantes entre personas y bots, solo en estos mapas.
- Con 24 participantes se midieron entre 50 y 70 imágenes por segundo en una gráfica integrada (Intel UHD), con mínimos de 35. Los personajes lejanos se dibujan simplificados. Falta medirlo en un móvil real.

## Fase 6. Cooperativo contra no muertos (hecha)

Lo añadido después (armas locas, mejoras, torretas, potenciadores) y las cifras actuales están en [no-muertos.md](no-muertos.md).

De 1 a 10 personas, en línea o sin conexión. Nadie ataca a los suyos.

- **Rondas:** cada una trae más enemigos, más rápidos y resistentes. La cantidad depende de cuántas personas juegan. Entre rondas hay 15 segundos para reponerse. Desde la ronda 13 ganan vida y fuerza más deprisa.
- **Caer:** quien cae puede ser reanimado durante 20 segundos. Si no, vuelve en la ronda siguiente. Si caen todos, se acaba.
- **Puntos:** se ganan con daño, bajas y reanimaciones, y se gastan en armas, accesorios, munición, chaleco, granadas y barricadas. La tienda también abre durante la ronda, sin detener la partida.

| Enemigo | Aparece | Comportamiento |
| --- | --- | --- |
| Errante | Ronda 1 | Lento, en grupo |
| Corredor | Ronda 3 | Rápido y frágil |
| Saltarín | Ronda 4 | Salta barricadas y sube a sitios altos |
| Relleno | Ronda 5 | Al caer suelta tres pequeños y rápidos |
| Escupidor | Ronda 6 | Veneno a distancia |
| Blindado | Ronda 8 | Solo es débil por la cabeza y la espalda |
| Camaleón | Ronda 9 | Cada pocos segundos se vuelve casi invisible |
| Reventón | Ronda 11 | Explota al caer, también contra los suyos |

**Jefes,** cada 5 rondas y por turnos. Al repetirse vuelven más fuertes:

1. **El Carnicero:** embiste y rompe barricadas; tras chocar queda aturdido.
2. **La Matriarca:** invoca errantes y se cura si no se rompen sus huevos.
3. **El Coloso:** lanza objetos y golpea el suelo; hay que saltar.

Por dentro, los no muertos son más ligeros que un bot: comparten un único mapa de caminos hacia las personas en lugar de calcular uno cada uno. Como mucho hay 30 a la vez y el resto espera.

Medido con 30 no muertos y 10 participantes, en un ordenador con gráfica integrada (Intel UHD):

- **Imagen a 1080p:** entre 45 y 50 imágenes por segundo. Para lograrlo, la resolución baja sola hasta un 61 %.
- **Red:** unos 66 KB/s por persona.
- **Simulación:** 0,5 ms de los 16,7 disponibles en cada paso.

## Pruebas

- Automáticas en cada fase: reglas, equilibrio, mensajes de red y mapas (todo accesible, sin huecos en las paredes).
- En navegador: escritorio y móvil emulado, y varias personas en línea.
- A mano: móvil real, mando real y partidas por Internet.

## Decidido

1. **Armas y accesorios:** todo desbloqueado, con la posibilidad de bloquearlos en la configuración del servidor (fase 3).
2. **Rachas:** en todos los modos menos carrera de armas.
3. **Orden de las fases:** el de la tabla.
