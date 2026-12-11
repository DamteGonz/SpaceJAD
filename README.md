# La Pirámide

Juego de beber con cartas para jugar en grupo, **cada uno con su móvil**. Web app (PWA): se abre con un enlace o un QR, sin instalar nada.

## Reglas implementadas

- Pirámide de **4 filas** (4-3-2-1 cartas → 1, 2, 3 y 4 tragos). Se destapa de la base a la cúspide.
- **2 rondas**: al acabar la primera pirámide se baraja y se reparte todo de cero.
- Cada jugador recibe 2, 3 o 4 cartas (lo elige el anfitrión). Se memorizan al principio de cada ronda y se dan la vuelta (opción para permitir volver a mirarlas).
- Cuando sale una carta, **cualquiera** puede mandar beber a otro los tragos de la fila diciendo que la tiene (verdad o farol). Con dos cartas iguales se puede mandar dos veces.
- Quien recibe puede beber o decir **«¡Mientes!»**: la app comprueba la mano. Si era verdad, bebe el doble quien dudó y la carta queda a la vista; si era farol, bebe el doble el mentiroso.
- Las cartas no se reponen. Hasta 6 jugadores, 1 baraja; con más (máx. 12), 2 barajas.
- Cada vez que alguien bebe, su móvil le pide un **selfie**. Al final: ranking, envíos con verdad/farol, presentación de fotos y **collage** para compartir.
- Las partidas y fotos se borran del servidor a las 24 horas.

## Arquitectura

- `shared/game.ts`: reglas puras (con pruebas en `shared/game.test.ts`).
- `netlify/functions/api.mts`: crear/unirse/acciones/estado. El servidor guarda las manos y sólo envía a cada móvil lo que puede ver.
- `netlify/functions/photo.mts`: subir y servir fotos (sólo para jugadores de la partida).
- `netlify/functions/cleanup.mts`: borrado horario de partidas de más de 24 h.
- Estado en Netlify Blobs con escrituras condicionales (`onlyIfMatch`). Los móviles consultan el estado cada ~1,2 s.
- `src/`: React + Vite.

## Desarrollo

```bash
npm install
npm run dev      # emula funciones y Blobs en local
npm test
npm run build
```

Despliegue: conectar el repo a Netlify (build `npm run build`, publish `dist`).
