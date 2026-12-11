// Reglas de La Pirámide (versión de 4 filas, 2 rondas). Código puro: sin red ni almacenamiento.

export type Suit = 'S' | 'H' | 'D' | 'C';
export interface Card {
  id: string;
  rank: number; // 1 (A) .. 13 (K)
  suit: Suit;
}

export type HandSlot = 'hidden' | 'used' | 'shown';

export interface Stats {
  drinks: number; // tragos bebidos en total
  sent: number; // veces que mandó beber
  bluffs: number; // faroles hechos
  bluffsCaught: number; // faroles en los que le pillaron
  goodDoubts: number; // "¡Mientes!" acertados
  badDoubts: number; // "¡Mientes!" fallados
}

export interface Player {
  id: string;
  name: string;
  token: string;
  hand: Card[];
  handState: HandSlot[];
  memorized: boolean;
  stats: Stats;
}

export type ClaimStatus = 'pending' | 'drunk' | 'challenged';
export type PhotoState = 'none' | 'needed' | 'done' | 'skipped';

export interface Claim {
  id: string;
  round: number;
  pyramidIndex: number;
  from: string;
  to: string;
  rank: number;
  base: number; // tragos de la fila
  truthful: boolean; // secreto hasta que se resuelve una duda (o se acaba la partida)
  handIndex: number | null; // secreto
  status: ClaimStatus;
  outcome: 'truth' | 'bluff' | null; // sólo tras "¡Mientes!"
  drinker: string | null;
  total: number;
  photo: PhotoState;
  createdAt: number;
  nonce?: string; // id del envío en el móvil: un reintento no crea un envío doble
}

export type Phase = 'lobby' | 'memorize' | 'playing' | 'finished';

export interface Settings {
  cardsPerHand: number; // 2..4
  allowPeek: boolean; // permitir volver a mirar tus cartas durante la partida
}

export interface Game {
  code: string;
  version: number;
  createdAt: number;
  updatedAt: number;
  hostId: string;
  settings: Settings;
  phase: Phase;
  round: number; // 0 en el lobby, luego 1 y 2
  decks: number;
  pyramid: Card[];
  revealed: number; // cartas de la pirámide destapadas (0..10)
  players: Player[];
  claims: Claim[];
}

export const ROUNDS = 2;
export const PYRAMID_SIZE = 10;
export const MAX_PLAYERS = 12;
export const MIN_PLAYERS = 2;
// Fila (1..4) de cada posición de la pirámide, en orden de destape: base de 4, luego 3, 2 y la cúspide.
export const ROW_OF = [1, 1, 1, 1, 2, 2, 2, 3, 3, 4];
export const drinksFor = (pyramidIndex: number) => ROW_OF[pyramidIndex];

export class GameError extends Error {}
const fail = (msg: string): never => {
  throw new GameError(msg);
};

export type Rng = () => number;

export function randomId(rng: Rng, len = 12): string {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let s = '';
  for (let i = 0; i < len; i++) s += chars[Math.floor(rng() * chars.length)];
  return s;
}

export function buildDeck(decks: number): Card[] {
  const suits: Suit[] = ['S', 'H', 'D', 'C'];
  const cards: Card[] = [];
  for (let d = 0; d < decks; d++)
    for (const suit of suits)
      for (let rank = 1; rank <= 13; rank++) cards.push({ id: `${rank}${suit}${d}`, rank, suit });
  return cards;
}

export function shuffle<T>(arr: T[], rng: Rng): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const emptyStats = (): Stats => ({ drinks: 0, sent: 0, bluffs: 0, bluffsCaught: 0, goodDoubts: 0, badDoubts: 0 });

export function cleanName(name: unknown): string {
  const n = String(name ?? '').trim().replace(/\s+/g, ' ').slice(0, 16);
  if (!n) fail('Pon un nombre');
  return n;
}

export function createGame(code: string, hostName: string, rng: Rng, now: number): { game: Game; player: Player } {
  const player = newPlayer(hostName, rng);
  const game: Game = {
    code,
    version: 1,
    createdAt: now,
    updatedAt: now,
    hostId: player.id,
    settings: { cardsPerHand: 4, allowPeek: false },
    phase: 'lobby',
    round: 0,
    decks: 1,
    pyramid: [],
    revealed: 0,
    players: [player],
    claims: [],
  };
  return { game, player };
}

function newPlayer(name: string, rng: Rng): Player {
  return {
    id: randomId(rng, 8),
    name: cleanName(name),
    token: randomId(rng, 24),
    hand: [],
    handState: [],
    memorized: false,
    stats: emptyStats(),
  };
}

export function findPlayer(game: Game, id: string, token: string): Player {
  const p = game.players.find((x) => x.id === id);
  if (!p || p.token !== token) fail('No estás en esta partida');
  return p as Player;
}

export function joinGame(game: Game, name: string, rng: Rng): Player {
  if (game.phase !== 'lobby') fail('La partida ya ha empezado');
  if (game.players.length >= MAX_PLAYERS) fail(`Máximo ${MAX_PLAYERS} jugadores`);
  const clean = cleanName(name);
  if (game.players.some((p) => p.name.toLowerCase() === clean.toLowerCase())) fail('Ese nombre ya está cogido');
  const p = newPlayer(clean, rng);
  game.players.push(p);
  return p;
}

export function decksFor(players: number): number {
  return players > 6 ? 2 : 1;
}

function deal(game: Game, rng: Rng) {
  game.decks = decksFor(game.players.length);
  const deck = shuffle(buildDeck(game.decks), rng);
  const need = PYRAMID_SIZE + game.players.length * game.settings.cardsPerHand;
  if (need > deck.length) fail('No hay cartas suficientes');
  game.pyramid = deck.slice(0, PYRAMID_SIZE);
  let pos = PYRAMID_SIZE;
  for (const p of game.players) {
    p.hand = deck.slice(pos, pos + game.settings.cardsPerHand);
    p.handState = p.hand.map(() => 'hidden');
    p.memorized = false;
    pos += game.settings.cardsPerHand;
  }
  game.revealed = 0;
  game.phase = 'memorize';
}

export type Action =
  | { type: 'settings'; cardsPerHand?: number; allowPeek?: boolean }
  | { type: 'start' }
  | { type: 'memorized' }
  | { type: 'skipMemorize' }
  | { type: 'reveal'; expected: number }
  | { type: 'endRound'; round: number }
  | { type: 'claim'; to: string; pyramidIndex: number; nonce?: string }
  | { type: 'respond'; claimId: string; choice: 'drink' | 'doubt' }
  | { type: 'photo'; claimId: string; result: 'done' | 'skipped' }
  | { type: 'kick'; playerId: string };

/** Aplica una acción de `actor` sobre `game` (mutándolo). Devuelve un id si la acción lo crea. */
export function applyAction(game: Game, actor: Player, action: Action, rng: Rng, now: number): string | undefined {
  const isHost = actor.id === game.hostId;
  let created: string | undefined;
  switch (action.type) {
    case 'settings': {
      if (!isHost) fail('Sólo quien crea la partida puede cambiar esto');
      if (game.phase !== 'lobby') fail('La partida ya ha empezado');
      if (action.cardsPerHand !== undefined) {
        const n = Math.round(Number(action.cardsPerHand));
        if (!(n >= 2 && n <= 4)) fail('Entre 2 y 4 cartas');
        game.settings.cardsPerHand = n;
      }
      if (action.allowPeek !== undefined) game.settings.allowPeek = !!action.allowPeek;
      break;
    }
    case 'kick': {
      if (!isHost) fail('Sólo quien crea la partida puede echar a alguien');
      if (game.phase !== 'lobby') fail('Sólo antes de empezar');
      if (action.playerId === game.hostId) fail('No puedes echarte a ti');
      game.players = game.players.filter((p) => p.id !== action.playerId);
      break;
    }
    case 'start': {
      if (!isHost) fail('Sólo quien crea la partida puede empezar');
      if (game.phase !== 'lobby') fail('La partida ya ha empezado');
      if (game.players.length < MIN_PLAYERS) fail(`Hacen falta al menos ${MIN_PLAYERS} jugadores`);
      game.round = 1;
      deal(game, rng);
      break;
    }
    case 'memorized': {
      if (game.phase !== 'memorize') fail('Ahora no toca');
      actor.memorized = true;
      if (game.players.every((p) => p.memorized)) game.phase = 'playing';
      break;
    }
    case 'skipMemorize': {
      if (!isHost) fail('Sólo quien crea la partida puede saltar la espera');
      if (game.phase !== 'memorize') fail('Ahora no toca');
      game.phase = 'playing';
      break;
    }
    case 'reveal': {
      if (game.phase !== 'playing') fail('Ahora no toca');
      if (action.expected !== game.revealed) break; // doble toque o dos móviles a la vez: se ignora
      if (game.revealed >= PYRAMID_SIZE) fail('Ya no quedan cartas');
      game.revealed++;
      break;
    }
    case 'endRound': {
      if (game.phase !== 'playing' || game.revealed < PYRAMID_SIZE) fail('Aún quedan cartas');
      if (action.round !== game.round) break; // ya se pasó de ronda
      if (game.round >= ROUNDS) {
        game.phase = 'finished';
      } else {
        game.round++;
        deal(game, rng);
      }
      break;
    }
    case 'claim': {
      const nonce = action.nonce ? String(action.nonce).slice(0, 40) : undefined;
      const dup = nonce && game.claims.find((c) => c.from === actor.id && c.nonce === nonce);
      if (dup) return dup.id;
      if (game.phase !== 'playing') fail('Ahora no toca');
      if (game.revealed === 0 || action.pyramidIndex !== game.revealed - 1) fail('Esa carta ya ha pasado');
      if (action.to === actor.id) fail('No puedes mandarte a ti');
      if (!game.players.some((p) => p.id === action.to)) fail('Ese jugador no existe');
      const card = game.pyramid[action.pyramidIndex];
      const idx = actor.hand.findIndex((c, i) => c.rank === card.rank && actor.handState[i] === 'hidden');
      const truthful = idx >= 0;
      if (truthful) actor.handState[idx] = 'used';
      const claim: Claim = {
        id: randomId(rng, 10),
        round: game.round,
        pyramidIndex: action.pyramidIndex,
        from: actor.id,
        to: action.to,
        rank: card.rank,
        base: drinksFor(action.pyramidIndex),
        truthful,
        handIndex: truthful ? idx : null,
        status: 'pending',
        outcome: null,
        drinker: null,
        total: 0,
        photo: 'none',
        createdAt: now,
        nonce,
      };
      game.claims.push(claim);
      actor.stats.sent++;
      if (!truthful) actor.stats.bluffs++;
      created = claim.id;
      break;
    }
    case 'respond': {
      const claim = game.claims.find((c) => c.id === action.claimId) ?? fail('No existe');
      if (claim.to !== actor.id) fail('Esto no va contigo');
      if (claim.status !== 'pending') break; // ya respondido
      const from = game.players.find((p) => p.id === claim.from);
      if (action.choice === 'drink') {
        claim.status = 'drunk';
        claim.drinker = actor.id;
        claim.total = claim.base;
      } else {
        claim.status = 'challenged';
        claim.total = claim.base * 2;
        if (claim.truthful) {
          claim.outcome = 'truth';
          claim.drinker = actor.id;
          actor.stats.badDoubts++;
          if (from && claim.handIndex !== null) from.handState[claim.handIndex] = 'shown';
        } else {
          claim.outcome = 'bluff';
          claim.drinker = claim.from;
          actor.stats.goodDoubts++;
          if (from) from.stats.bluffsCaught++;
        }
      }
      const drinker = game.players.find((p) => p.id === claim.drinker);
      if (drinker) drinker.stats.drinks += claim.total;
      claim.photo = 'needed';
      break;
    }
    case 'photo': {
      const claim = game.claims.find((c) => c.id === action.claimId) ?? fail('No existe');
      if (claim.drinker !== actor.id) fail('Esta foto no es tuya');
      if (claim.photo === 'needed' || (claim.photo === 'skipped' && action.result === 'done')) claim.photo = action.result;
      break;
    }
    default:
      fail('Acción desconocida');
  }
  game.version++;
  game.updatedAt = now;
  return created;
}

// ---------- Vista que recibe cada móvil (sin información secreta) ----------

export interface PublicPlayer {
  id: string;
  name: string;
  memorized: boolean;
  stats: Stats;
  hand: (Card | null)[]; // null = boca abajo para ti
  handState: HandSlot[];
}

export type PublicClaim = Omit<Claim, 'truthful' | 'handIndex' | 'nonce'> & { truthful: boolean | null };

export interface GameView {
  code: string;
  version: number;
  hostId: string;
  me: string;
  settings: Settings;
  phase: Phase;
  round: number;
  decks: number;
  pyramid: (Card | null)[];
  revealed: number;
  players: PublicPlayer[];
  claims: PublicClaim[];
}

export function viewFor(game: Game, meId: string): GameView {
  const finished = game.phase === 'finished';
  return {
    code: game.code,
    version: game.version,
    hostId: game.hostId,
    me: meId,
    settings: game.settings,
    phase: game.phase,
    round: game.round,
    decks: game.decks,
    pyramid: game.pyramid.map((c, i) => (i < game.revealed ? c : null)),
    revealed: game.revealed,
    players: game.players.map((p) => ({
      id: p.id,
      name: p.name,
      memorized: p.memorized,
      stats: p.stats,
      hand: p.hand.map((c, i) => (p.id === meId || finished || p.handState[i] === 'shown' ? c : null)),
      // A los demás no se les dice qué cartas has gastado: delataría si dijiste la verdad.
      handState: p.id === meId || finished ? p.handState : p.handState.map((s) => (s === 'shown' ? 'shown' : 'hidden')),
    })),
    claims: game.claims.map(({ truthful, handIndex: _h, nonce: _n, ...c }) => ({
      ...c,
      truthful: finished || c.status === 'challenged' || c.from === meId ? truthful : null,
    })),
  };
}

export const RANK_LABEL = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
export const SUIT_SYMBOL: Record<Suit, string> = { S: '♠', H: '♥', D: '♦', C: '♣' };
