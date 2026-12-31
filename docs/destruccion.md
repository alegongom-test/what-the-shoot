# Escenario destructible

Estado: **hecho, las cuatro fases**. Falta probarlo en un móvil de verdad y confirmar las dos cifras del final.

## Cómo ha quedado

| Qué se ha medido | Resultado |
| --- | --- |
| Lo que se ve frente a lo que dejan pasar las balas | 19.172 de 19.173 celdas coinciden en los diez mapas. La otra está detrás de un objeto pegado a la pared |
| Coste sin daños | Ninguno por imagen. En la Torre, preparar el mapa tarda unas tres décimas más |
| Coste con 460 celdas rotas alrededor, muchas más de lo normal | Cada imagen tarda un 18 % más en calidad baja y un 21 % en alta, en ordenador |
| Partidas de bots, con y sin destrucción (todos contra todos, equipos, zona y No muertos) | Bajas por minuto y puntería casi iguales |
| Huecos por partida con 8 bots, de 2 a 4 minutos | Entre 9 y 46, según el mapa |

**Sin medir:** el rendimiento en teléfonos. Si va justo, lo primero es bajar el máximo de huecos por tramo.

Diferencias con el plan:

- Las tapias de ladrillo y piedra, los setos y las vallas curvas no se rompen. Tampoco lo que llega del suelo al techo, como estanterías altas o contenedores apilados.
- Las balas que cruzan una barandilla dan en un barrote una de cada tres veces. Así se va rompiendo aunque se dispare entre ellos.

El código está en `packages/sim/src/breaks.ts` (reglas y cifras), `packages/sim/src/mend.ts` (reparar), `packages/render/src/holes.ts` (huecos) y `packages/render/src/wreckage.ts` (muebles y vallas). Para ver daños sin jugar: `npx vite tools/gallery` y `/?set=mapa&map=house&rotos=0.3`.

## La idea en corto

- **Muros y suelos no desaparecen.** Se les abren huecos pequeños, hasta un máximo por tramo, por los que se ve y se dispara. Nadie pasa por ellos ni se cae.
- **Muebles y barandillas se rompen a la vista**, en dos pasos: dañado y roto. Siguen ocupando su sitio, pero cada vez paran menos balas.
- **Los trozos que saltan** caen, se quedan un rato y desaparecen, como los cuerpos.
- **Se elige al crear la partida**, con los demás modificadores, y quien entra ve el aviso.

| Parte | Qué le pasa | Por dónde pasan las balas |
| --- | --- | --- |
| Tabiques | Huecos, hasta 9 por tramo de 1,5 × 1,5 m. Los que se tocan se unen en un boquete | Solo por el hueco |
| Muros exteriores | Igual, pero aguantan el triple | Solo por el hueco |
| Suelos de pisos altos, con el techo de debajo | Igual, por losetas de 1,5 × 1,5 m | Solo por el hueco, hacia arriba y hacia abajo |
| Muebles, vallas y barandillas | Dañado y roto | Al azar: 3 de cada 10 si está dañado, 7 de cada 10 si está roto |
| Cristales y paredes de cristal | Se rompen al primer disparo, panel a panel | Siempre |
| Cristal blindado | Nada | Nunca |
| Cortinas | Caen al primer disparo o cuchillazo. Hasta entonces nadie pasa | Siempre |
| Escaleras, ascensores, columnas, planta baja y cierre del mapa | Nada | Nunca |

## Los huecos: cómo hacerlo bien

La duda era si hay que tener preparados los estados de daño de cada pared. **Sí, pero no como modelos.** Lo que se prepara es dónde puede haber un hueco, y qué huecos están abiertos se guarda como una lista de números.

### Opciones

| Opción | A favor | En contra |
| --- | --- | --- |
| Varios modelos de cada pared, de sana a rota | Sencilla de dibujar | El hueco sale donde diga el modelo, no donde se dispara. Hay que multiplicar cada pared por sus estados |
| Recortar la pared durante la partida | El hueco sale en el punto exacto | Lento, da tirones en móvil, y servidor y navegador pueden acabar con recortes distintos |
| **Cuadrícula fija de huecos posibles** (propuesta) | Sale donde se dispara, con un margen de 15 cm. Pesa muy poco, no recalcula nada y todos ven lo mismo | Ningún hueco suelto pasa de 25 cm: los boquetes salen al unirse varios |

### La cuadrícula

- Cada pared se divide en celdas de 30 cm, y cada celda admite un hueco de entre 14 y 25 cm, de borde irregular y sin centrar. El tamaño y la forma salen del número de la celda, así que todos ven lo mismo sin enviarlo.
- Una celda tiene **tres estados**: sana, agrietada y abierta. El agrietado avisa de que está a punto de ceder.
- Cada tramo de 5 × 5 celdas admite 9 abiertas. Las que quedan pegadas forman una sola abertura. Al llegar al máximo, las demás se agrietan pero no ceden. Así la pared sigue sirviendo para cubrirse.
- No hay celdas a menos de 15 cm de esquinas, puertas, ventanas ni encuentros con otra pared.
- Los números son manejables: el mapa con más pared, la Estación, tiene unos 1.700 m², que son unas 18.500 celdas.

### Las balas

Cuando un disparo da en una pared con algún hueco, se mira en qué celda entra y en cuál sale. Si las dos caen dentro de un hueco abierto, la bala sigue sin perder fuerza. Si no, desgasta esa celda. Disparar muy de lado choca con el borde, igual que se ve.

La vista de los bots y de los no muertos usa la misma cuenta: si te ven por un hueco, te pueden disparar por él.

### El dibujo

- Los huecos abiertos se guardan en una imagen diminuta, con un punto por celda: 64 KB por mapa.
- La tarjeta gráfica la consulta al pintar la pared y deja sin pintar lo que cae dentro de un hueco. La pared no cambia de forma.
- El grosor se ve con un aro de escombro por cada hueco. Todos los aros se dibujan de una vez.
- El mapa ya se dibuja en bloques de 14 m. Solo pagan ese coste los bloques que tengan algún hueco: sin daños, el juego va igual que hoy.
- En suelos, el hueco del suelo y el del techo de debajo son el mismo.

### Por la red

El servidor decide y manda la pared, la celda y su estado: unos 5 bytes por cambio. Quien entra tarde recibe la lista completa, unos 2 KB con 400 cambios. El navegador no se adelanta, para que no haya huecos que aparecen y se cierran.

### Por qué no tirar los suelos enteros

Estaban las dos opciones sobre la mesa. Propongo quedarnos con los huecos:

- Los no muertos no pierden el camino y no hace falta que nadie repare para que la partida siga.
- **Las rutas no cambian.** En la primera versión del plan, recalcularlas en plena partida era la parte más difícil y con más riesgo de dejar a alguien encerrado.
- Las barricadas, las torretas y lo que haya encima no se caen.

Si más adelante se quieren suelos que se hundan, se pueden añadir como un cuarto valor del modificador.

## Muebles y barandillas

- **Aspecto:** a partir de las piezas de cada modelo se quitan unas cuantas y se tuercen otras, siempre las mismas para cada mueble. No hay que modelar a mano cada uno roto.
- **Choque:** el cuerpo sigue chocando con ellos. Un mueble roto no abre camino, y una barandilla rota sigue evitando caídas.
- **Balas al azar, pero igual para todos:** el resultado sale del número de disparo y del número de mueble, así que servidor y navegador obtienen lo mismo. La bala que pasa pierde un 25 % de daño.
- El metal (archivadores, contenedores) se abolla, pero no deja pasar nada.
- Romper un mueble no tira lo que hay encima, salvo lo que ya se mueve hoy.

## Trozos

- Saltan entre 3 y 8 por rotura, con el color y el material de lo roto. No chocan con nadie.
- Se quedan 12 segundos y se hunden, como los cuerpos.
- Máximo a la vez: 120 en calidad alta, 60 en media y 25 en baja. Al llegar, se retira el más antiguo.
- Son cosa de cada navegador: no viajan por la red.

## Cuánto aguanta cada cosa

Propuesta para empezar y ajustar jugando. Se rompe poco a poco, también con balas.

| Parte | Vida | En la práctica |
| --- | --- | --- |
| Celda de tabique | 120 | 4 o 5 balas de fusil en el mismo sitio |
| Celda de suelo | 200 | 7 u 8 balas |
| Celda de muro exterior | 360 | Medio cargador |
| Mueble de madera o tela | 150 dañado, 300 roto | Un cargador para romperlo |
| Tramo de barandilla o valla | 80 dañado, 160 roto | 6 balas |

- Una explosión abre hasta 3 huecos por pared, donde más cerca esté.
- El Carnicero, al embestir, y el Coloso, al golpear, también abren huecos.
- El Escupidor puede escupir por ellos: no solo ganan las personas.

## Reparar

Se mira la pared, el suelo o el mueble de cerca y se mantiene el botón de acción (E, X en el mando, su botón en móvil) durante 2 segundos. Se arregla el tramo entero.

| | No muertos | Resto de modos |
| --- | --- | --- |
| Coste | 50 puntos por tramo | Gratis |
| Ruido | No importa | Martillazos que se oyen a 25 m. Los bots van a mirar |
| Mientras se repara | No se dispara, y se corta si te dan | Igual |

En el mando, X también recarga. Manda reparar solo si se está mirando de cerca algo roto; si no, recarga como siempre.

## En la partida

Un modificador más, **Destrucción**, junto a munición, vida y los demás:

| Valor | Qué se rompe |
| --- | --- |
| No (lo habitual) | Solo cristales, como hoy |
| Muebles y barandillas | Sin huecos en paredes |
| Todo | Muebles, barandillas, paredes y suelos |

Quien entra ve «Partida con modificadores: se rompe el escenario». En Objetos no aparece: romper muebles delataría a quien se esconde.

## Fases

| Fase | Qué incluye | Cómo se sabe que está |
| --- | --- | --- |
| 1. Huecos en tabiques y muros | Cuadrícula, balas, vista, dibujo, red y modificador | En todos los mapas, con 200 huecos al azar, lo que se ve abierto deja pasar la bala y lo demás no. Quien entra tarde ve lo mismo |
| 2. Suelos y techos | La misma cuadrícula en horizontal | La misma prueba, de arriba abajo y de abajo arriba |
| 3. Muebles, barandillas y trozos | Aspecto dañado y roto, balas al azar, trozos que desaparecen | Servidor y navegador coinciden en mil disparos |
| 4. Reparar y ajustar | Botón de acción, ruido, jefes, cifras por modo | Partidas de bots en todos los modos sin cambios raros en la duración |

Empiezo por los huecos porque son lo más nuevo: si algo no convence, se ve pronto. Cada fase se puede jugar por sí sola.

## Riesgos

- **Rendimiento en móvil.** Dejar sin pintar trozos de pared cuesta más en teléfonos. Por eso solo lo pagan los bloques con huecos. Se mide al acabar la fase 1; si no llega, en calidad baja habrá menos huecos por mapa.
- **Sombras.** La luz no entrará por los huecos en calidad baja. En media y alta, sí.
- **Equilibrio.** Disparar a través del suelo puede ser muy fuerte en la Torre. El máximo por tramo es la primera palanca para ajustarlo.
- **Mapas del editor.** Funcionan sin cambios, porque la cuadrícula sale del plano.

## Decisiones tomadas

1. Es una opción de la partida, con aviso a quien juega.
2. Las balas rompen poco a poco.
3. Se repara en No muertos. En los demás modos también, con el botón de acción y haciendo ruido.
4. Muros y suelos no se destruyen del todo.

## Queda por confirmar

Los huecos son de unos 22 cm, y cada tramo admite nueve (empezó en cinco). Son las dos cifras que más cambian el juego, y las dos se pueden cambiar sin rehacer nada.
