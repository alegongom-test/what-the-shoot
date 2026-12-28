# Vídeos de los mapas

`npm run film` juega un **Duelo por equipos** entre bots en cada mapa y lo graba, sin IA que genere vídeo: es el propio juego.

```
npm run film                             todos los mapas
npm run film -- castle lunar             solo esos
npm run film -- --lista                  los nombres de los mapas
npm run film -- castle --semilla 7       otra partida, y por tanto otras tomas
```

| Opción | Qué cambia | Si no se pone |
| --- | --- | --- |
| `--tomas` | Cuántas tomas | 6 |
| `--segundos` | Lo que dura cada una | 4 |
| `--fps` | Imágenes por segundo | 30 |
| `--tam` | Tamaño | 1280x720 |
| `--semilla` | La partida: mismo número, misma partida | 1 |
| `--salida` | La carpeta | `previews` |

## Qué deja

En `previews/<mapa>/`, que no se sube al repositorio:

- `preview`: todas las tomas seguidas.
- `toma-1`, `toma-2`…: cada una por separado.
- `portada.jpg`: el instante de la mejor baja.
- `tomas.json`: qué se ve en cada toma y en qué segundo de la partida ocurre.

Al repetir un mapa se sustituye lo que hubiera de él. No llevan sonido.

## Qué hace falta

- **El navegador de Playwright** (`npx playwright-core install chromium-headless-shell`). No usa nunca tu Chrome ni tu Edge, ni aunque falte este: abrir Chrome con un perfil vacío dejaba cada vez un inicio de sesión fallido en Windows, y con diez se bloquea la cuenta.
- **ffmpeg.** Con uno completo en el PATH, o en `FFMPEG`, salen `.mp4`. Si no hay, usa el pequeño de Playwright (`npx playwright-core install ffmpeg`), que solo hace `.webm`.

Con una gráfica integrada, cada mapa tarda entre uno y dos minutos. El vídeo sale igual de fluido en un ordenador lento: se dibuja imagen a imagen, no en directo.

## Cómo funciona

1. **Ensayo.** Se juega la partida entera sin dibujarla y se apunta dónde está cada uno, las bajas y las explosiones.
2. **Elección.** Se puntúan las bajas: valen más las seguidas, las que tienen gente o explosiones cerca y las que no están ni pegadas ni lejísimos. Se evita repetir protagonista y sitio.
3. **Rodaje.** Se repite la misma partida y solo se dibujan los segundos elegidos.

| Toma | Cuándo |
| --- | --- |
| Desde arriba | La primera, si se juega sobre todo al aire libre |
| Paseo | Recorre el mapa. Abre en los mapas con techo, donde va siempre por dentro (y más despacio si es pequeño), y va también en la pausa más larga |
| Cámara fija | En un punto desde el que se ve a los dos casi todo el rato |
| Al hombro | Una de cada tres, o cuando no hay un buen sitio fijo |

El código está en `apps/game/src/film` (el director y la página) y `scripts/film.mjs`. La página no forma parte de lo que se publica.
