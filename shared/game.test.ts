import { describe, expect, it } from 'vitest';
import { applyAction, createGame, joinGame, viewFor, decksFor, type Game, type Player, GameError } from './game';

function seeded(seed = 1) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
}

function setup(n = 3) {
  const rng = seeded(42);
  const { game, player: host } = createGame('ABCD', 'Ana', rng, 0);
  const others = Array.from({ length: n - 1 }, (_, i) => joinGame(game, `J${i}`, rng));
  const players = [host, ...others];
  const act = (p: Player, a: Parameters<typeof applyAction>[2]) => applyAction(game, p, a, rng, 0);
  return { game, players, act, rng };
}

function toPlaying(g: Game, players: Player[], act: ReturnType<typeof setup>['act']) {
  act(players[0], { type: 'start' });
  for (const p of players) act(p, { type: 'memorized' });
  expect(g.phase).toBe('playing');
}

describe('pirámide', () => {
  it('reparte 10 cartas de pirámide y N por jugador sin repetir', () => {
    const { game, players, act } = setup(4);
    act(players[0], { type: 'start' });
    const ids = [...game.pyramid, ...game.players.flatMap((p) => p.hand)].map((c) => c.id);
    expect(game.pyramid).toHaveLength(10);
    expect(game.players.every((p) => p.hand.length === 4)).toBe(true);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('usa dos barajas con más de 6 jugadores', () => {
    expect(decksFor(6)).toBe(1);
    expect(decksFor(7)).toBe(2);
    const { game, players, act } = setup(12);
    act(players[0], { type: 'start' });
    expect(game.decks).toBe(2);
  });

  it('verdad aceptada: bebe el destinatario los tragos de la fila', () => {
    const { game, players, act } = setup(3);
    toPlaying(game, players, act);
    const [a, b] = players;
    // forzamos que A tenga la carta destapada
    act(a, { type: 'reveal', expected: 0 });
    a.hand[0] = { ...game.pyramid[0], id: 'x' };
    const id = act(a, { type: 'claim', to: b.id, pyramidIndex: 0 })!;
    act(b, { type: 'respond', claimId: id, choice: 'drink' });
    const c = game.claims[0];
    expect(c.truthful).toBe(true);
    expect(c.drinker).toBe(b.id);
    expect(c.total).toBe(1);
    expect(b.stats.drinks).toBe(1);
    expect(a.handState[0]).toBe('used');
  });

  it('duda contra verdad: el que duda bebe el doble y la carta se enseña', () => {
    const { game, players, act } = setup(3);
    toPlaying(game, players, act);
    const [a, b] = players;
    for (let i = 0; i < 9; i++) act(a, { type: 'reveal', expected: i });
    expect(game.revealed).toBe(9); // índice 8 = fila 3
    a.hand[1] = { ...game.pyramid[8], id: 'y' };
    a.hand[0] = { ...a.hand[0], rank: game.pyramid[8].rank === 1 ? 2 : 1 };
    const id = act(a, { type: 'claim', to: b.id, pyramidIndex: 8 })!;
    act(b, { type: 'respond', claimId: id, choice: 'doubt' });
    expect(game.claims[0].outcome).toBe('truth');
    expect(game.claims[0].total).toBe(6);
    expect(b.stats.drinks).toBe(6);
    expect(a.handState[1]).toBe('shown');
    // el resto ve la carta enseñada
    expect(viewFor(game, players[2].id).players[0].hand[1]).not.toBeNull();
  });

  it('duda contra farol: bebe el mentiroso el doble', () => {
    const { game, players, act } = setup(3);
    toPlaying(game, players, act);
    const [a, b] = players;
    for (let i = 0; i < 10; i++) act(a, { type: 'reveal', expected: i });
    a.hand = a.hand.map((c) => ({ ...c, rank: game.pyramid[9].rank === 1 ? 2 : 1 }));
    const id = act(a, { type: 'claim', to: b.id, pyramidIndex: 9 })!;
    act(b, { type: 'respond', claimId: id, choice: 'doubt' });
    expect(game.claims[0].outcome).toBe('bluff');
    expect(game.claims[0].drinker).toBe(a.id);
    expect(a.stats.drinks).toBe(8);
  });

  it('con dos cartas iguales se puede mandar dos veces; la tercera es farol', () => {
    const { game, players, act } = setup(3);
    toPlaying(game, players, act);
    const [a, b, c] = players;
    act(a, { type: 'reveal', expected: 0 });
    const r = game.pyramid[0].rank;
    a.hand = a.hand.map((card, i) => ({ ...card, rank: i < 2 ? r : (r % 13) + 1 }));
    act(a, { type: 'claim', to: b.id, pyramidIndex: 0 });
    act(a, { type: 'claim', to: c.id, pyramidIndex: 0 });
    act(a, { type: 'claim', to: c.id, pyramidIndex: 0 });
    expect(game.claims.map((x) => x.truthful)).toEqual([true, true, false]);
  });

  it('no deja mandar sobre una carta pasada ni a uno mismo', () => {
    const { game, players, act } = setup(3);
    toPlaying(game, players, act);
    act(players[0], { type: 'reveal', expected: 0 });
    act(players[0], { type: 'reveal', expected: 1 });
    expect(() => act(players[1], { type: 'claim', to: players[0].id, pyramidIndex: 0 })).toThrow(GameError);
    expect(() => act(players[1], { type: 'claim', to: players[1].id, pyramidIndex: 1 })).toThrow(GameError);
  });

  it('dos toques a la vez en "destapar" sólo destapan una carta', () => {
    const { game, players, act } = setup(3);
    toPlaying(game, players, act);
    act(players[0], { type: 'reveal', expected: 0 });
    act(players[1], { type: 'reveal', expected: 0 });
    expect(game.revealed).toBe(1);
  });

  it('dos rondas y se acaba; se reparte de cero en la segunda', () => {
    const { game, players, act } = setup(3);
    toPlaying(game, players, act);
    const firstPyramid = game.pyramid.map((c) => c.id).join();
    for (let i = 0; i < 10; i++) act(players[0], { type: 'reveal', expected: i });
    act(players[0], { type: 'endRound', round: 1 });
    expect(game.round).toBe(2);
    expect(game.phase).toBe('memorize');
    expect(game.revealed).toBe(0);
    expect(game.pyramid.map((c) => c.id).join()).not.toBe(firstPyramid);
    for (const p of players) act(p, { type: 'memorized' });
    for (let i = 0; i < 10; i++) act(players[0], { type: 'reveal', expected: i });
    act(players[1], { type: 'endRound', round: 2 });
    expect(game.phase).toBe('finished');
  });

  it('la vista no filtra secretos', () => {
    const { game, players, act } = setup(3);
    toPlaying(game, players, act);
    const [a, b, c] = players;
    act(a, { type: 'reveal', expected: 0 });
    a.hand[0] = { ...game.pyramid[0], id: 'z' };
    act(a, { type: 'claim', to: b.id, pyramidIndex: 0 });
    const v = viewFor(game, c.id);
    expect(v.players[0].hand.every((x) => x === null)).toBe(true);
    expect(v.players[0].handState.every((s) => s === 'hidden')).toBe(true);
    expect(v.claims[0].truthful).toBeNull();
    expect(JSON.stringify(v)).not.toContain(a.token);
    expect(v.pyramid.slice(1).every((x) => x === null)).toBe(true);
    expect(viewFor(game, a.id).claims[0].truthful).toBe(true);
  });
});
