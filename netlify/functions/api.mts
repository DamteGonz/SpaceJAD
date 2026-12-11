import type { Config } from '@netlify/functions';
import { applyAction, createGame, findPlayer, joinGame, viewFor, GameError, type Action } from '../../shared/game.ts';
import { errorResponse, games, json, loadGame, rng, updateGame } from '../lib/store.ts';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // sin I ni O para no confundir

function newCode() {
  let s = '';
  for (let i = 0; i < 4; i++) s += CODE_CHARS[Math.floor(rng() * CODE_CHARS.length)];
  return s;
}

const normCode = (c: unknown) => String(c ?? '').trim().toUpperCase();

export default async (req: Request) => {
  try {
    const url = new URL(req.url);
    const route = url.pathname.replace(/^\/api\//, '');

    if (req.method === 'GET' && route === 'state') {
      const code = normCode(url.searchParams.get('code'));
      const loaded = await loadGame(code);
      if (!loaded) return json({ error: 'Esa partida no existe' }, 404);
      const me = findPlayer(loaded.game, url.searchParams.get('pid') ?? '', url.searchParams.get('token') ?? '');
      const since = Number(url.searchParams.get('v') ?? 0);
      if (since === loaded.game.version) return new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } });
      return json(viewFor(loaded.game, me.id));
    }

    if (req.method !== 'POST') return json({ error: 'Método no permitido' }, 405);
    const body = await req.json().catch(() => ({}));

    if (route === 'create') {
      for (let i = 0; i < 10; i++) {
        const code = newCode();
        const { game, player } = createGame(code, body.name, rng, Date.now());
        const { modified } = await games().setJSON(code, game, { onlyIfNew: true });
        if (modified) return json({ code, pid: player.id, token: player.token, view: viewFor(game, player.id) });
      }
      throw new Error('No se pudo crear la partida, prueba otra vez');
    }

    if (route === 'join') {
      const code = normCode(body.code);
      const { game, result: player } = await updateGame(code, (g) => {
        const p = joinGame(g, body.name, rng);
        g.version++;
        g.updatedAt = Date.now();
        return p;
      });
      return json({ code, pid: player.id, token: player.token, view: viewFor(game, player.id) });
    }

    if (route === 'action') {
      const code = normCode(body.code);
      const action = body.action as Action;
      if (!action || typeof action !== 'object') throw new GameError('Acción inválida');
      // El "foto hecha" sólo lo marca el servidor al recibir la foto.
      if (action.type === 'photo' && action.result !== 'skipped') throw new GameError('Acción inválida');
      const { game, result } = await updateGame(code, (g) => {
        const me = findPlayer(g, body.pid, body.token);
        return { me: me.id, created: applyAction(g, me, action, rng, Date.now()) };
      });
      return json({ created: result.created, view: viewFor(game, result.me) });
    }

    return json({ error: 'No encontrado' }, 404);
  } catch (e) {
    return errorResponse(e);
  }
};

export const config: Config = { path: ['/api/state', '/api/create', '/api/join', '/api/action'] };
