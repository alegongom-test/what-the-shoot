# El tutorial

Quince lecciones con misiones, de moverse a los no muertos. Están en `apps/game/src/course`:

| Archivo | Qué hay |
| --- | --- |
| `chapters.ts` | Las lecciones y sus misiones. Casi siempre basta con tocar este. |
| `course.ts` | El motor: pasa de una misión a otra. No sabe nada de la pantalla. |
| `keys.ts` | Qué tecla, botón del mando o gesto se enseña para cada acción. |
| `progress.ts` | Lo que lleva hecho cada persona. |

Cada lección es una partida normal, en un mapa y un modo, con misiones encima. «Primeros pasos», «Galería de tiro» y «El taller» se juegan en **La Academia** (`packages/maps/src/academy.ts`), un mapa hecho para aprender que no sale en la lista. Las demás usan los mapas del juego.

## Cuándo sale

- **Cuenta nueva:** empieza solo, en la primera lección, hasta que se acaba la parte «Lo básico» o se sale del tutorial. Una invitación a una partida (`?room=`) va antes.
- **Cuentas de antes y jugar sin cuenta:** no se abre solo. Hay un aviso en el menú, que se quita con «Ahora no».
- **Todo el mundo:** botón «Tutorial» en el menú, con todas las lecciones.
- **Saltar:** en la pausa se puede saltar la misión, la lección o el tutorial entero. Si una misión se alarga 50 segundos, la tarjeta lo recuerda.

Lo hecho se guarda en el navegador y en la cuenta (`PUT /api/me/course`). Las partidas del tutorial no cuentan para estadísticas ni logros.

## Añadir una misión

En la lección que corresponda de `chapters.ts`:

```ts
{
  id: 'push',                    // No se cambia después
  title: 'Empuja el carrito',
  text: 'Lo que lleva ruedas se mueve al andar contra ello.',
  keys: ['move'],                // Acciones de los controles, o 'move', 'look', 'pause'
  at: (s) => s.m.world.rollers[0],          // Adónde apunta la marca (opcional)
  start: (s) => { /* preparar la partida */ },
  check: (s) => /* true cuando está hecha */,
  skip: (s) => { /* dejarlo todo como si se hubiera hecho */ },
}
```

`s.m` es la partida, `s.me` quien juega y `s.events` lo que ha pasado en ese paso. Con `need: 3`, `check` devuelve cuántas se suman. `s.mem` guarda números mientras dura la misión. Hace falta `skip` cuando la misión siguiente necesita lo que deja esta: una puerta abierta, una ronda acabada.

## Añadir una lección

Otro elemento de `CHAPTERS`, con su `id`, mapa y modo. Aparece sola en la lista, y quien ya había terminado ve en el menú que le queda una por hacer.

## Cuando haya algo nuevo en el juego

`apps/game/test/course.test.ts` falla si hay un **modo** o una **acción de los controles** que no enseña ninguna lección. Un mapa o un arma no lo hacen fallar: ahí decide uno.

La misma prueba juega todas las lecciones enteras, y también saltando cada misión. Si la nueva no se resuelve peleando, hay que decirle cómo se hace en `HOW`.

Para una sala nueva en La Academia, se añade al plano, y sus sitios a `ACADEMY`: las lecciones los usan por nombre.
