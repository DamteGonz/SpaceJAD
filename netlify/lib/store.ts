import { getStore } from '@netlify/blobs';
import { GameError, type Game } from '../../shared/game.ts';

export const games = () => getStore({ name: 'piramide-games', consistency: 'strong' });
export const photos = () => getStore({ name: 'piramide-photos', consistency: 'strong' });

export async function loadGame(code: string): Promise<{ game: Game; etag: string } | null> {
  const entry = await games().getWithMetadata(code, { type: 'json' });
  if (!entry) return null;
  return { game: entry.data as Game, etag: entry.etag as string };
}

/**
 * Lee, modifica y guarda la partida con control de concurrencia (onlyIfMatch).
 * Si otro móvil escribió a la vez, se reintenta con el estado nuevo.
 */
export async function updateGame<T>(code: string, fn: (game: Game) => T): Promise<{ game: Game; result: T }> {
  for (let attempt = 0; attempt < 8; attempt++) {
    const loaded = await loadGame(code);
    if (!loaded) throw new GameError('Esa partida no existe');
    const result = fn(loaded.game);
    const { modified } = await games().setJSON(code, loaded.game, { onlyIfMatch: loaded.etag });
    if (modified) return { game: loaded.game, result };
    await new Promise((r) => setTimeout(r, 40 + Math.random() * 120));
  }
  throw new Error('Demasiada gente tocando a la vez, prueba otra vez');
}

export const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });

export function errorResponse(e: unknown) {
  if (e instanceof GameError) return json({ error: e.message }, 400);
  console.error(e);
  return json({ error: e instanceof Error ? e.message : 'Error del servidor' }, 500);
}

export const rng = () => {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return a[0] / 2 ** 32;
};
