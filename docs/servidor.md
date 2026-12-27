# Qué servidor hace falta

## Respuesta corta

- **Para empezar:** 2 vCPU compartidas y 2 GB de RAM. Da para unas 20 partidas de duelo a la vez (80 personas) o unas 10 de No muertos (40 personas).
- **Mínimo que funciona:** 1 vCPU y 1 GB, para la mitad de eso, si la base de datos y la web están fuera (Vercel y MongoDB Atlas).
- **Lo que limita es la velocidad de un núcleo**, no la memoria ni tener muchos: las partidas van en un solo proceso de Node y ese proceso usa un núcleo.
- La red también cuenta: 30-40 KB/s por persona, entre 100 y 140 GB por cada 1000 horas jugadas entre todos.

## Lo medido

Con `tools/load/carga.mjs`: el servidor compilado, atado a **un solo núcleo** de este ordenador (i9-11900H), con la memoria de JavaScript limitada, y personas de mentira que corren y disparan sin parar. Cuatro personas y bots difíciles hasta completar la partida.

| Modo | Partidas | Personas | Memoria permitida | Uso del núcleo | Memoria real | Retraso (p99) |
| --- | --- | --- | --- | --- | --- | --- |
| Duelo | 1 | 4 | 512 MB | 11 % | 105 MB | 19 ms |
| Duelo | 10 | 40 | 512 MB | 23 % | 255 MB | 26 ms |
| Duelo | 20 | 80 | 512 MB | 32 % | 337 MB | 34 ms |
| Duelo | 40 | 160 | 512 MB | 80 % | 475 MB | 38 ms |
| Duelo | 20 | 80 | **192 MB** | **100 %** | 306 MB | **165 ms** |
| No muertos | 5 | 20 | 512 MB | 17 % | 166 MB | 22 ms |
| No muertos | 20 | 80 | 512 MB | 71 % | 344 MB | 49 ms |
| No muertos | 20 | 80 | **128 MB** | **100 %** | 314 MB | **586 ms** |

Lectura:

- Hasta el 70-80 % del núcleo todo llega a su ritmo: una foto de la partida cada 32 ms de media, como tiene que ser.
- **Quedarse corto de memoria se paga en CPU.** Node pasa el tiempo limpiando y las partidas van a tirones. Cada partida pide unos 8-10 MB y el servidor vacío, unos 90. Con 512 MB para JavaScript sobra hasta el máximo de 40 partidas.
- No muertos cuesta el doble que un duelo. Sus filas son de antes de la mejora que se cuenta abajo.

Un núcleo de un VPS barato es más lento que el de este portátil, quizá la mitad, y se comparte con otros. Las recomendaciones de arriba ya cuentan con eso, pero es una estimación: hay que repetir la prueba en la máquina elegida.

No están medidos: más de 10 partidas largas de No muertos, las rondas por encima de la 5 en línea, la destrucción activada ni la latencia real por Internet.

## Lo que se ha optimizado

En No muertos, casi un 40 % del tiempo de la simulación se iba en calcular sin parar a qué distancia está cada rincón de las personas. Ahora descansa 0,2 segundos entre un cálculo y el siguiente. Diez partidas han pasado del 50 % al 42 % del núcleo, y las rondas duran lo mismo.

Lo siguiente, si hiciera falta, por orden:

1. **Repartir en varios procesos.** Uno por núcleo, y que el código de la sala diga en cuál está. Es lo que permite pasar de unas 40 partidas.
2. **Búsqueda de caminos de los bots** (`Nav.path`): entre el 9 % y el 37 % del tiempo de la simulación. En la Torre, un solo cálculo ha llegado a frenar un paso 74 ms, y mientras tanto esperan todas las partidas. Se puede partir en trozos, como ya se hace con las distancias.
3. **Fotos binarias en lugar de JSON**, para bajar la red.

## Dónde

Precios vistos el 27 de diciembre de 2026 en páginas de terceros, sin IVA. Este año han cambiado mucho: compruébalos antes de contratar.

| Opción | Máquina | Precio | Comentario |
| --- | --- | --- | --- |
| Hetzner CX23 | 2 vCPU, 4 GB | unos 5,49 € al mes, más 0,50 € de IPv4 | La mejor relación, en Europa. Varias páginas dicen que a ratos está agotada |
| Hetzner CAX11 | 2 vCPU Arm, 4 GB | unos 5,99 € al mes | Node funciona igual en Arm |
| Hetzner CPX22 | 2 vCPU AMD, 4 GB | unos 19,49 € al mes | Solo si no hay de las otras |
| Oracle Always Free | 2 OCPU Arm, 12 GB | 0 € | En junio lo recortaron a la mitad sin avisar, y cuesta conseguir máquina. Para probar, no para depender de ello |

Vercel no sirve para las partidas: necesitan un proceso siempre encendido con WebSocket. Sí sirve para la web y las cuentas.

**Recomendación:** web y cuentas en Vercel, MongoDB Atlas para los datos y una CX23 o una CAX11 en Alemania para las partidas. Si más adelante se quiere salir de Vercel, todo cabe en esa misma máquina con `npm start` (ver [cuentas.md](cuentas.md)).

## Ponerlo en marcha

1. Node 24, y delante un servidor que ponga HTTPS y deje pasar WebSocket (Caddy lo hace solo).
2. `npm ci && npm run build`.
3. `node --max-old-space-size=768 dist-server/index.mjs` como servicio que se reinicie solo.
4. Con `WTS_STATS=5` escribe cada 5 segundos el uso de CPU, la memoria y el retraso.

Al reiniciar se cortan las partidas en curso: mejor actualizar cuando no haya nadie.

## Repetir la medida

```
npm run build
node tools/load/carga.mjs mode=horde rooms=5,10,20 mb=512 cores=1 seconds=20
```

Fuentes: [subida de Hetzner](https://wz-it.com/en/blog/hetzner-price-increase-june-2026-cpx-ccx-alternatives/), [precios y disponibilidad de Hetzner](https://trackvps.com/hetzner-cloud-pricing), [recorte de Oracle](https://www.infoq.com/news/2026/07/oracle-cloud-free-tier-limits/).
