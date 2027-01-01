# Plan: mejores modelos y partidas sin tirones

Estado: propuesta, sin nada hecho. Amplía [modelos.md](modelos.md) y [servidor.md](servidor.md) con medidas nuevas del 1 de enero de 2027.

## Respuesta corta

- **El lag con las armas locas apunta a la gráfica, no al servidor ni a la RAM.** Una partida gasta un 10 % de un núcleo. En pantalla, en cambio, el Dragón sube los triángulos entre un 30 % y el doble, y en los picos multiplica por 20 o más lo que pintan las partículas. Falta confirmarlo con registros de tu PC.
- **Modelos: no hace falta cambiar de PC ni comprar gráfica.** Claude puede usar Blender por código en su propio entorno, sin gráfica. Está probado.
- **El PC de gama baja sirve para probar**, no para modelar: si ahí va fluido, irá bien en casi todos.
- **VPS:** 2 vCPU y 4 GB en Europa. Sobra para empezar.
- **Las dos dists ya existen:** `npm run build` crea `dist/` y `dist-server/`, y `npm start` lanza el juego completo. Faltan los registros y poder lanzarlas por separado, como en producción.

**Orden:** registros → una partida tuya → arreglar lo que salga → modelos. Mejorar los modelos antes cargaría más lo que parece ir justo.

## Qué se ha medido

No muertos, ronda 12, 4 participantes, todos con la misma arma y disparando casi sin parar. En un contenedor con un Xeon a 2,3 GHz y sin gráfica: valen los recuentos y el tiempo de CPU, **no** las imágenes por segundo. Cada partida es distinta, así que las cifras bailan; donde hay dos pasadas se dan las dos.

### Servidor: va sobrado

Cada paso de la simulación tiene 16,7 ms.

| | Media | p99 | Peor paso |
| --- | --- | --- | --- |
| Almacén, fusil | 1,2 ms | 3,1 ms | 9,3 ms |
| Almacén, 17 armas locas | 0,4-3,0 ms | 1,1-7,0 ms | 8,8 ms |
| Torre, fusil | 3,0 ms | 7,5 ms | 12,3 ms |
| Torre, Dragón, Sumidero, Gallinero y Traca | 3,1-4,9 ms | 8,3-14,1 ms | **38 ms** |

- La más cara es la Discoteca: 3 ms de media.
- Con el servidor compilado y `carga.mjs`, una partida de 2 personas y bots hasta 8: 10 % de un núcleo, 108 MB y 39 KB/s por persona. Son rondas bajas.
- En la Torre hay pasos sueltos que se pasan de tiempo. Encaja con la búsqueda de caminos que ya señala [servidor.md](servidor.md). Puede dar un tirón, no un lag continuo.

### Pantalla: se pasa del límite

Calidad media, la que elige **Auto** en cualquier ordenador. El límite propuesto en [modelos.md](modelos.md) es de 300.000 triángulos y 400 llamadas de dibujo. «Repintado» es cuántas pantallas enteras suman las partículas a 1080p.

| Mapa y arma | Triángulos, mediana | Triángulos, p95 | Llamadas, mediana | Repintado, mediana | Repintado, p95 |
| --- | --- | --- | --- | --- | --- |
| Almacén, fusil | 235.000-324.000 | 284.000-426.000 | 210-269 | 0,03 | 0,05 |
| Almacén, Dragón | **425.000-533.000** | **591.000-1.098.000** | 281-358 | 0,17-0,41 | 1,0-1,6 |
| Almacén, Discoteca | 331.000 | 436.000 | **607** | 0,38 | 1,8 |
| Almacén, Traca | 243.000 | 357.000 | 261 | 0,64 | **5,4** |
| Torre, fusil | 336.000 | 458.000 | 356 | sin medir | sin medir |
| Torre, Sumidero | **507.000** | 626.000 | **733** | sin medir | sin medir |

Parte de la diferencia es que con unas armas hay más no muertos cerca que con otras.

**Las sombras son más de la mitad del trabajo.** En calidad media se rehacen una imagen sí y otra no: las que las llevan tienen entre 282.000 y 570.000 triángulos, y las que no, entre 149.000 y 246.000. Además del coste, ese vaivén puede notarse como tirones aunque la media de fps parezca buena.

**Auto no ayuda lo bastante.** Cuando va lento solo baja la resolución, y tras dos segundos por debajo de 45 fps. Nunca quita sombras ni partículas.

### Otras causas posibles

1. **El navegador usa la gráfica integrada** aunque haya otra. Chrome suele hacerlo en portátiles con Windows. El juego pide la potente, pero en Windows esa petición no siempre se atiende.
2. **Todo en el mismo PC:** servidor, base de datos, Vite y una o dos ventanas del juego. `npm run dev` pesa más que la versión compilada.
3. **La red**, si la otra persona iba por wifi.

**Dos pruebas de un minuto que puedes hacer ya:**

- Abre `chrome://gpu` y mira qué gráfica sale en `GL_RENDERER`. Si es la integrada y tienes otra, en Windows: Configuración > Pantalla > Gráficos > Chrome > Alto rendimiento.
- Repite la partida en calidad **Baja**. Si desaparece el lag, era la gráfica.

---

# Parte 1. Partidas fluidas

## Fase 1. Registros y lanzamiento local

### Una orden para probar

`npm run prueba` compila, arranca y guarda registros, sin cuentas ni base de datos.

| Opción | Qué hace |
| --- | --- |
| (nada) | Todo en un puerto, como `npm start` |
| `--separado` | `dist/` en un puerto y `dist-server/` en otro, como con la web en Vercel y las partidas en un VPS |
| `--vps` | Ata el servidor a un núcleo y 768 MB |
| `--ping 60` | Añade ese retraso a los mensajes, en milisegundos |
| `--sin-compilar` | Reutiliza la última compilación |

Las direcciones de `.env` (`VITE_WTS_SERVER`, `VITE_WTS_API`) quedan grabadas al compilar. Esta orden las sustituye para no acabar jugando contra lo publicado sin darse cuenta.

### Qué se guarda

En `logs/<fecha>/`, una línea JSON por segundo. Fuera del repositorio, y apagado salvo con `WTS_LOG=1`.

| Fichero | Contenido |
| --- | --- |
| `servidor.jsonl` | CPU, memoria, pausas de limpieza, retraso. Por partida: duración del paso (media, p99, peor), no muertos, artefactos, proyectiles, KB/s, fotos descartadas y tiempo perdido |
| `cliente-<n>.jsonl` | fps, duración de imagen (p50, p95, peor), milisegundos de simulación, dibujo y gráfica, llamadas, triángulos, partículas, resolución, ping, huecos entre fotos y tamaño de las correcciones |
| `tirones.jsonl` | Cada imagen de más de 50 ms y cada paso de más de 12 ms, con lo que pasaba: arma, ronda, qué parte tardó |
| `equipo.json` | Gráfica, núcleos, navegador, calidad elegida, mapa, modo y versión del código |

- El navegador manda lo suyo al servidor de pruebas: **los registros de las dos personas acaban juntos** y con el mismo reloj de partida.
- El tiempo de gráfica usa `EXT_disjoint_timer_query_webgl2`. No todos los navegadores lo tienen: si falta, queda vacío.
- **F8** marca «aquí he notado lag». Es lo que mejor señala dónde mirar.
- Sin nombres, correos, IP ni claves. El servidor solo acepta registros cuando están encendidos, con un tope de tamaño.
- Un panel opcional en pantalla, junto al contador de fps, enseña lo mismo en directo.

### Cómo pasármelos

`npm run registros` resume la última partida en `resumen.md`: peores momentos, arma que llevaba cada cual y culpable probable (gráfica, simulación, servidor o red). Con ese fichero suele bastar; si no, se adjunta la carpeta comprimida. Deberían ser pocos MB por media hora.

| Si en los registros… | El problema es… |
| --- | --- |
| La imagen tarda y el JavaScript no | La gráfica |
| Simulación o dibujo pasan de 8 ms | El procesador del jugador |
| Suben el retraso y el paso del servidor | El servidor |
| Hay huecos entre fotos con el servidor tranquilo | La red |

**Terminada cuando** una partida con dos navegadores deja los cuatro ficheros, y tener los registros encendidos cuesta menos del 2 % del tiempo de imagen.

## Fase 2. Tu prueba

La misma partida, 10 minutos cada vez: No muertos, 2 personas, 2 bots, armas locas.

1. PC actual, calidad Auto.
2. PC actual, calidad Baja.
3. PC de gama baja como jugador, con el servidor en el actual.
4. Solo si 1 y 2 van mal por igual: el servidor en un PC y los dos jugadores en otros.

## Fase 3. Arreglos

Por orden de lo que hoy parece rendir más. **Los registros pueden cambiarlo.**

| Arreglo | Dónde | Qué se espera |
| --- | --- | --- |
| Sombra con el modelo sencillo siempre, y ninguna para los no muertos lejanos | `character.ts`, `undead.ts` | Lo mayor: atacar más de la mitad de los triángulos |
| Repartir el coste de las sombras, para que no haya una imagen cara y otra barata | `lighting.ts` | Menos tirones |
| Tope de partículas por superficie pintada, no solo por cantidad; menos y más opacas en fuego y humo | `effects.ts`, `hordeView.ts` | Dragón, Traca y Discoteca |
| Dibujar juntas las cosas repetidas de las armas locas | `hordeView.ts` | Discoteca y Sumidero, menos llamadas |
| **Auto** que baje también sombras y partículas, y que empiece en Baja si detecta una gráfica integrada | `quality.ts`, `Game.ts` | Equipos modestos |
| Trocear la búsqueda de caminos | `nav.ts` | Los pasos de 20-38 ms en mapas grandes |

Uno cada vez, midiendo antes y después con la misma escena. El banco usado para este documento se convierte en `npm run medir`, para que no se vuelva a perder lo ganado.

**Objetivos**, con 4 participantes y ronda 12:

- PC actual: 60 fps en Media, con p95 por debajo de 20 ms por imagen.
- PC de gama baja: 60 fps en Baja, con p95 por debajo de 25 ms.
- Menos de 300.000 triángulos y 400 llamadas en p95, con cualquier arma.
- Servidor: ningún paso por encima de 16 ms.

## Fase 4. El VPS

**Máquina:** 2 vCPU, 4 GB, en Alemania o cerca. Precios y opciones en [servidor.md](servidor.md#dónde). Importa la velocidad de un núcleo, no la cantidad de memoria. La gráfica no pinta nada: el servidor no dibuja.

**Instalación:** Node 24, Caddy para HTTPS y WebSocket, un servicio de systemd que lo reinicie y cortafuegos con solo 80, 443 y SSH.

**Falta en el código antes de abrirlo al público:**

- Una dirección `/salud` para saber desde fuera si está vivo.
- Apagado ordenado: avisar, no admitir partidas nuevas y esperar a las que hay.
- Límite de conexiones por IP y comprobar desde qué web se conectan.
- Registros con rotación, para no llenar el disco.

**Prueba antes de darlo por bueno:** `carga.mjs` en la propia máquina, con partidas de No muertos en rondas altas y armas locas, que hoy no cubre. Después, una partida real con los registros encendidos.

---

# Parte 2. Modelos

## Qué hace falta en tu PC

| | ¿Hace falta? |
| --- | --- |
| Instalar algo para la primera prueba | **No** |
| Cambiar al PC con gráfica de gama baja | **No** |
| Blender (gratis) | Opcional: para abrir los modelos y retocarlos a mano. Las guías piden unos 2 GB de memoria de vídeo |
| Gráfica potente | Solo para generar modelos con IA en local, y no se recomienda |

## El as en la manga

Blender también se distribuye como paquete de Python (`bpy`). Claude puede escribir el modelo como código, ejecutarlo en su entorno, mirar el resultado en imágenes y corregirlo.

**Probado para este plan:** Blender 5.3.1, sin gráfica ni pantalla. Una pieza con bordes biselados, un hueco recortado, sombreado de rincones horneado a 512 px y exportada a glTF: 1,6 segundos y 29 KB. Era una pieza de prueba: demuestra que el camino funciona, no que el resultado sea bonito.

Encaja con el proyecto: los modelos siguen siendo código que se revisa y se cambia, como ahora, pero con herramientas que Three.js no tiene:

- Recortes y biseles limpios en piezas complejas.
- **Detalle horneado:** se modela con mucho detalle y se guarda en una textura sobre una versión ligera. Se ve mejor con *menos* triángulos.
- Versiones de lejos hechas a partir del mismo modelo.

**Dónde funciona bien:** armas, objetos, máquinas, muebles. **Dónde no tanto:** caras, manos y ropa, que necesitan ojo de escultor. Para eso, modelos CC0 adaptados o una persona.

## Por qué no IA que genere modelos

| Opción | Problema |
| --- | --- |
| TRELLIS.2 | Pide una gráfica NVIDIA de 24 GB |
| TripoSG | NVIDIA de 8 GB o más, y revisar las licencias de las piezas que usa |
| Hunyuan3D | Su licencia excluye la Unión Europea |
| Servicios de pago | Licencia según el plan, y la malla suele haber que rehacerla |

Además, sacan una sola pieza: aquí el cargador se mueve, los accesorios se enganchan y el jugador pinta cada parte. Sí pueden servir para bocetos.

## Fases

**Fase 5. Una sola arma, la Cierzo.** Hecha en Blender por código y comparada con la actual en la galería, con los límites de [modelos.md](modelos.md): 8.000 triángulos de cerca, 1.500 de lejos, 150 KB, mismos anclajes y pintura del jugador. **Tú decides viendo las dos juntas.** Si no gana claramente, se para aquí y se mejora lo que hay.

**Fase 6. Si gana:** las 9 de la carrera de armas, luego las locas y después el resto. Se generan con `npm run modelos` y los `.glb` se guardan en el repositorio, para que compilar no exija Blender.

**Fase 7. Mapa y luz:** materiales con más variación, desgaste en los bordes y reflejos según la sala. Es lo que más llena la pantalla.

**Fase 8. Personajes y no muertos.** Al final: son los más difíciles y los que más se repiten. Primero, menos triángulos; después, mejor forma. Animaciones, aparte.

Cada fase respeta los objetivos de la fase 3: un modelo nuevo no puede empeorar los fps del PC de gama baja.

---

# Qué necesito de ti

1. Las dos pruebas de un minuto: qué sale en `chrome://gpu` y si en calidad Baja sigue el lag.
2. Modelos exactos de las gráficas de los dos PC.
3. Cómo jugasteis aquella partida: mapa, `npm run dev` o `npm start`, y si la otra persona usaba otro ordenador.
4. Visto bueno para empezar por la fase 1.

# Lo que no se sabe todavía

- La causa del lag está deducida, no vista en tu PC.
- Las medidas de pantalla son de una partida sin conexión. En línea, el navegador se ahorra la simulación de los demás, pero recalcula sus propios movimientos con cada foto.
- No se han medido la destrucción activada, un VPS real ni Internet.
- Los requisitos de la IA y las licencias vienen de una búsqueda, en parte de páginas de terceros: hay que leer la licencia original antes de usar nada.

Fuentes: [Chrome y la elección de gráfica](https://developer.chrome.com/docs/web-platform/webgpu/troubleshooting-tips?hl=en), [forzar la gráfica dedicada](https://groups.google.com/g/webgl-dev-list/c/gf0NHCFQkMM), [`bpy`](https://pypi.org/project/bpy/), [requisitos de Blender](https://www.renderahouse.com/blog/blender-system-requirements), [TRELLIS.2](https://huggingface.co/microsoft/trellis.2-4b), [TripoSG](https://huggingface.co/VAST-AI/TripoSG), [licencia de Hunyuan3D](https://huggingface.co/tencent/Hunyuan3D-2/blob/main/LICENSE).
