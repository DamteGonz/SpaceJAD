import type { Config } from '@netlify/functions';
import { applyAction, findPlayer, GameError } from '../../shared/game.ts';
import { errorResponse, json, loadGame, photos, rng, updateGame } from '../lib/store.ts';

const MAX_BYTES = 1_500_000;

// POST /api/photo?code&pid&token&claim   (cuerpo: JSON { jpeg: base64 })
// GET  /api/photo?code&pid&token&claim   (devuelve la imagen; sólo para jugadores de la partida)
export default async (req: Request) => {
  try {
    const url = new URL(req.url);
    const code = (url.searchParams.get('code') ?? '').toUpperCase();
    const pid = url.searchParams.get('pid') ?? '';
    const token = url.searchParams.get('token') ?? '';
    const claimId = url.searchParams.get('claim') ?? '';
    if (!/^[A-Z]{4}$/.test(code) || !/^[a-z0-9]{6,20}$/.test(claimId)) throw new GameError('Petición inválida');
    const key = `${code}/${claimId}`;

    if (req.method === 'GET') {
      const loaded = await loadGame(code);
      if (!loaded) return json({ error: 'Esa partida no existe' }, 404);
      findPlayer(loaded.game, pid, token);
      const data = await photos().get(key, { type: 'arrayBuffer' });
      if (!data) return json({ error: 'Sin foto' }, 404);
      return new Response(data, { headers: { 'content-type': 'image/jpeg', 'cache-control': 'private, max-age=86400' } });
    }

    if (req.method === 'POST') {
      const loaded = await loadGame(code);
      if (!loaded) return json({ error: 'Esa partida no existe' }, 404);
      const me = findPlayer(loaded.game, pid, token);
      const claim = loaded.game.claims.find((c) => c.id === claimId);
      if (!claim || claim.drinker !== me.id) throw new GameError('Esta foto no es tuya');
      // La foto llega en base64 dentro de JSON (más robusto que un cuerpo binario).
      const { jpeg } = (await req.json().catch(() => ({}))) as { jpeg?: string };
      const buf = Buffer.from(String(jpeg ?? ''), 'base64');
      if (buf.byteLength < 100 || buf.byteLength > MAX_BYTES) throw new GameError('Foto no válida o demasiado grande');
      if (buf[0] !== 0xff || buf[1] !== 0xd8) throw new GameError('La foto tiene que ser JPEG');
      await photos().set(key, new Uint8Array(buf).buffer);
      const { game } = await updateGame(code, (g) => {
        applyAction(g, findPlayer(g, pid, token), { type: 'photo', claimId, result: 'done' }, rng, Date.now());
      });
      return json({ ok: true, version: game.version });
    }

    return json({ error: 'Método no permitido' }, 405);
  } catch (e) {
    return errorResponse(e);
  }
};

export const config: Config = { path: '/api/photo' };
