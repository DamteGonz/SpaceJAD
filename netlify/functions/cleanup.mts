import type { Config } from '@netlify/functions';
import type { Game } from '../../shared/game.ts';
import { games, photos } from '../lib/store.ts';

// Borra partidas y fotos de más de 24 horas. Las fotos no se guardan para siempre.
const MAX_AGE = 24 * 60 * 60 * 1000;

export default async () => {
  const now = Date.now();
  const { blobs } = await games().list();
  let deleted = 0;
  for (const { key } of blobs) {
    const game = (await games().get(key, { type: 'json' })) as Game | null;
    if (game && now - game.updatedAt < MAX_AGE) continue;
    const { blobs: pics } = await photos().list({ prefix: `${key}/` });
    for (const p of pics) await photos().delete(p.key);
    await games().delete(key);
    deleted++;
  }
  console.log(`cleanup: ${deleted} partidas borradas`);
};

export const config: Config = { schedule: '@hourly' };
