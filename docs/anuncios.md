# Anuncios

## Qué hay hecho

En No muertos, antes de empezar, se puede ver un anuncio y elegir una de tres armas normales al azar. Verlo es voluntario y se puede repetir para sacar otras tres. Hasta que empieza la partida se puede cambiar de idea. Si quien creó la partida cambia el mapa o el modo antes de que se use, se conservan las tres armas y la elegida; si alguna ya no está permitida, salen otras tres sin ver otro anuncio.

Al compilar, `VITE_WTS_ADS` dice de dónde salen:

| Valor | Qué pasa |
| --- | --- |
| `test` | Un anuncio de mentira de 10 segundos, nuestro. Es lo que hay con `npm run dev` |
| `ca-pub-…` | Los de Google para juegos web |
| vacío | No hay anuncios: las tres armas se sacan sin ver nada |

Si no hay anuncio disponible, falla la red o hay un bloqueador, se dan las armas igual. Si se cierra a medias, no.

Todo está en `apps/game/src/ads.ts`. El resto del juego solo llama a `watchAd()`, así que cambiar de red es cambiar ese fichero. El código de Google no se carga hasta que alguien abre la pantalla de una partida de No muertos con anuncio.

Quien crea la partida puede quitar el anuncio o el arma con el modificador **Arma inicial**.

## Cómo funciona el de Google

El producto se llama **H5 Games Ads** y es parte de AdSense. Su API, *Ad Placement API*, tiene un tipo `reward` para anuncios a cambio de algo:

1. El juego pide un hueco con `adBreak({ type: 'reward', … })`.
2. Si hay anuncio, Google llama a `beforeReward` con una función para mostrarlo. Hay que llamarla desde un clic de la persona.
3. `beforeAd` y `afterAd` avisan para silenciar el juego.
4. Al final, `adBreakDone` dice cómo ha ido: visto, cerrado, sin anuncio, límite de frecuencia…

Para usarlo:

1. Tener el juego publicado en un dominio propio y una cuenta de AdSense aprobada.
2. Pedir el acceso a H5 Games Ads. No lo dan siempre.
3. Poner `VITE_WTS_ADS=ca-pub-…` y `VITE_WTS_ADS_TEST=on`, compilar y probar. Con lo segundo, Google sirve anuncios de prueba.
4. Quitar `VITE_WTS_ADS_TEST` al publicar.

Reglas que afectan al juego:

- El anuncio a cambio de algo tiene que ser voluntario, y hay que decir antes qué se gana.
- El premio solo puede servir dentro del juego. No se puede animar a pulsar en el anuncio.
- Para anuncios personalizados en Europa, Reino Unido y Suiza hace falta una ventana de consentimiento certificada por Google. AdSense trae una en **Privacidad y mensajes**. Sin ella solo puede haber anuncios limitados.

## Lo que no se puede comprobar

El navegador es quien dice que el anuncio se ha visto, y alguien que sepa puede saltárselo. El servidor sí sortea las armas, solo acepta una de las tres y no las cambia más de una vez cada 5 segundos. Como lo que se gana es un arma normal para empezar, no compensa complicarlo más.

## Otras opciones

| Opción | Cuándo tiene sentido |
| --- | --- |
| Google Ad Manager | Más adelante, con mucho tráfico. También tiene anuncios a cambio de algo |
| AppLixir, AdinPlay, Playwire | Redes con anuncios de vídeo para juegos web, si Google no nos acepta |
| CrazyGames, Poki | Son portales: ponen el juego en su web y solo dejan usar sus anuncios. Traen jugadores, pero habría que resolver allí el inicio de sesión |

**Recomendación:** pedir H5 Games Ads cuando el juego tenga dominio. Mientras responden, publicar con `VITE_WTS_ADS` vacío.

## Pendiente

- Probarlo con una cuenta de verdad: con Google no se ha probado nada todavía.
- La página de privacidad, que AdSense pide.

Fuentes: [Ad Placement API](https://developers.google.com/ad-placement/apis), [adBreak](https://developers.google.com/ad-placement/apis/adbreak), [ejemplo](https://developers.google.com/ad-placement/docs/example), [acceso a H5 Games Ads](https://support.google.com/adsense/answer/1705831), [consentimiento](https://support.google.com/adsense/answer/13554116), [normas de CrazyGames](https://docs.crazygames.com/requirements/ads/), [Poki](https://developers.poki.com/guide/monetization).
