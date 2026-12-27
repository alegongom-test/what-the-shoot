# Plan y decisiones

## Qué se pedía y dónde está

| Petición | Solución |
| --- | --- |
| Reutilizar mapas, motor y visor de Walk Your Place | Copiados y adaptados en `packages/core` y `packages/three-builder`. El original no se ha tocado |
| Mapa jugable en primera persona, con mejor campo de visión, velocidad y giro | `packages/sim` (movimiento) y `apps/game`. Campo de visión y sensibilidad ajustables |
| Personaje con piezas y mallas editables | 17 piezas con varios modelos, 12 estampados y 3 acabados. Editor dentro del juego |
| Crear mapas fuera del juego | `apps/editor`, una aplicación aparte que comparte los mapas con el juego |
| Armas, de pistolas a lanzamisiles | 36 armas con accesorios y tres tipos de granada |
| Varios modos de juego | Todos contra todos, por equipos, zona, carrera de armas, no muertos, objetos y práctica |
| Asistencias | Cuentan desde 20 de daño en los 10 segundos anteriores a la baja, en todos los modos |
| Controles configurables | Teclas y ratón en ordenador; posición, tamaño y opacidad en móvil; botones y palancas en el mando |
| Mapas cerrados con barreras naturales | Lomas, riscos o bosque alrededor de cada mapa, a elegir en el editor |
| Aliados y enemigos | Se eligen por separado en los modos por equipos |
| Armas y personajes que atravesaban paredes | El arma se recoge o se levanta según el hueco que haya, y los cuerpos caen hacia donde caben |
| Multijugador | Salas con código o enlace, bots en los huecos y partidas seguidas |
| Limitar torretas, barricadas, munición y más | Modificadores de partida, con aviso a quien juega |
| Objetos que faltaban (sillas, zapatillas…) | Catálogo ampliado, con choque de balas según la forma de cada objeto |

## Decisiones

1. **Simulación separada de los gráficos.** `packages/sim` no usa navegador ni Three.js, avanza a 60 pasos por segundo y es determinista. El servidor de las partidas en línea ejecuta el mismo código.
2. **Copia del motor en lugar de dependencia.** Los dos proyectos pueden evolucionar por separado. A cambio, las mejoras de uno hay que llevarlas a mano al otro.
3. **Modelos hechos con código, no con Claude 3D Builds.** 3D Builds está pensado para piezas físicas e imprimibles, no tiene API y su política no permite armas. Con código, cada pieza se colorea y se anima sin descargar ficheros.
4. **Mapas en el navegador.** Se guardan en `localStorage` y se exportan e importan como fichero. No hace falta servidor. En una partida en línea, el mapa de quien la crea se envía al servidor, que lo comprueba antes de usarlo.
5. **Tres calidades gráficas.** Baja en móvil y media en ordenador por defecto. La resolución baja sola si el juego no llega a 45 imágenes por segundo.
6. **El servidor manda.** El navegador envía lo que se pulsa, no dónde está ni a quién da. Su movimiento se adelanta para que responda al instante y se corrige con lo que diga el servidor. Al disparar, el servidor retrocede hasta 0,35 segundos para juzgar lo que veía quien disparó.
7. **Nadie juega antes de tiempo.** En línea, el servidor prepara la partida pero no la avanza hasta que hay gente suficiente y toda está lista. Mientras, se pasea por el mismo mapa en una partida aparte en la que nada cuenta, que se tira al empezar.
8. **Sin conexión, todo o nada.** El navegador guarda el juego y el editor completos. Con conexión pide antes la página al servidor, para recibir las versiones nuevas.
9. **Mensajes fijos en lugar de escribir.** Se mandan con una tecla, no hay que moderarlos y el servidor decide a quién le llega cada uno, sin decir desde dónde. Una persona puede mandar 4 cada 12 segundos; entre todos los bots, uno cada 7, salvo que contesten a alguien.
10. **El cierre del mapa se calcula a partir del plano**, así que también lo tienen los mapas ya hechos.
11. **Lo que se ve es lo que choca.** `packages/render/test/solid.test.ts` recorre cada mapa incluido y compara lo dibujado con lo sólido desde todas partes. Un muro que se ve y se atraviesa, o un techo que falta, hace fallar la prueba.
12. **Las escaleras son un bloque macizo.** No se pasa por debajo, y el hueco del piso de arriba tiene barandilla sólida. Los bots y los no muertos solo entran por el pie o por arriba, nunca por un lado.
13. **Los bots saltan y se agachan; los no muertos, no.** Las rutas marcan qué pasos exigen un salto y solo los usa quien puede darlo. Las vallas bajas (hasta 1,45 m) las salta cualquiera si a los dos lados hay camino y desde arriba no se alcanza un tejado: `Nav` lo decide al preparar el mapa. En No muertos, las demás vallas y las barandillas no las salta nadie, para que no haya sitios a los que no lleguen los jefes.

## Límites conocidos

- Las salas viven en la memoria de un solo proceso: al reiniciarlo se pierden. Las cuentas y las partidas jugadas están en MongoDB: [cuentas.md](cuentas.md).
- La red se ha probado con retardos simulados de hasta 100 ms y con varios navegadores en el mismo ordenador, no entre equipos por Internet.
- El servidor evita correr de más o inventarse impactos, pero no detecta programas que apunten solos.
- El navegador se queda algunas combinaciones, como Ctrl+W: por eso agacharse no está en Ctrl de serie.
- Los mapas propios se quedan en el navegador donde se crean, salvo que se exporten.
- La calidad alta va a unas 24 imágenes por segundo en una gráfica integrada Intel UHD (1440×900, mapa del almacén). La media va entre 48 y 65.
- Probado en Chrome de escritorio y con móvil emulado. Falta probar en un teléfono real, Firefox y Safari, y el editor en pantallas pequeñas.
- El editor no incluye escaleras de caracol.

## Siguientes pasos

1. Probar en teléfonos reales y ajustar los controles táctiles.
2. Publicar el servidor y probar partidas reales por Internet.
3. Arsenal, rachas, mapas grandes y no muertos: [mejoras.md](mejoras.md). Incluye jugar con mando: [mando.md](mando.md). Modo Objetos: [objetos.md](objetos.md).
4. Romper partes del escenario: hecho, en [destruccion.md](destruccion.md).
5. Modelos de armas y personajes hechos con Blender o similar (GLB), con un acabado más detallado.
6. Compartir mapas mediante un enlace.
