import type { Action, GameView } from '../shared/game';

export interface Session {
  code: string;
  pid: string;
  token: string;
}

const KEY = 'piramide-session';

export const loadSession = (): Session | null => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? 'null');
  } catch {
    return null;
  }
};
export const saveSession = (s: Session | null) =>
  s ? localStorage.setItem(KEY, JSON.stringify(s)) : localStorage.removeItem(KEY);

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** POST con reintentos si falla la red o el servidor (no si es un error de reglas). */
async function post<T>(route: string, body: unknown): Promise<T> {
  let lastError = 'Error de conexión';
  for (let attempt = 0; attempt < 4; attempt++) {
    if (attempt) await sleep(350 * attempt);
    let res: Response;
    try {
      res = await fetch(`/api/${route}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
    } catch {
      lastError = 'Sin conexión';
      continue;
    }
    const data = await res.json().catch(() => ({}));
    if (res.ok) return data as T;
    lastError = data.error ?? 'Error de conexión';
    if (res.status < 500) break;
  }
  throw new Error(lastError);
}

type Joined = Session & { view: GameView };

export const createGame = (name: string) => post<Joined>('create', { name });
export const joinGame = (code: string, name: string) => post<Joined>('join', { code, name });
export const sendAction = (s: Session, action: Action) =>
  post<{ created?: string; view: GameView }>('action', { ...s, action });

/** Devuelve la vista nueva, o null si no ha cambiado desde `version`. */
export async function fetchState(s: Session, version: number): Promise<GameView | null> {
  const q = new URLSearchParams({ code: s.code, pid: s.pid, token: s.token, v: String(version) });
  const res = await fetch(`/api/state?${q}`, { cache: 'no-store' });
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error ?? 'Error de conexión') as Error & { status: number };
    err.status = res.status;
    throw err;
  }
  return data as GameView;
}

export const photoUrl = (s: Session, claimId: string) =>
  `/api/photo?${new URLSearchParams({ code: s.code, pid: s.pid, token: s.token, claim: claimId })}`;

const toBase64 = (b: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] ?? '');
    r.onerror = () => reject(new Error('No se pudo leer la foto'));
    r.readAsDataURL(b);
  });

export async function uploadPhoto(s: Session, claimId: string, jpeg: Blob) {
  const body = JSON.stringify({ jpeg: await toBase64(jpeg) });
  let lastError = 'No se pudo subir la foto';
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt) await sleep(600 * attempt);
    try {
      const res = await fetch(photoUrl(s, claimId), { method: 'POST', body, headers: { 'content-type': 'application/json' } });
      if (res.ok) return;
      const data = await res.json().catch(() => ({}));
      lastError = data.error ?? lastError;
      if (res.status < 500) break;
    } catch {
      lastError = 'Sin conexión, prueba otra vez';
    }
  }
  throw new Error(lastError);
}
