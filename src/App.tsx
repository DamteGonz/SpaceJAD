import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { RANK_LABEL, ROW_OF, ROUNDS, SUIT_SYMBOL, decksFor, type Action, type Card, type GameView, type PublicClaim } from '../shared/game';
import * as api from './api';
import { CardView } from './Card';
import { Camera } from './Camera';
import { Finale } from './Finale';

const NAME_KEY = 'piramide-name';
const tragos = (n: number) => `${n} trago${n === 1 ? '' : 's'}`;
const cardName = (c: Card) => `${RANK_LABEL[c.rank]}${SUIT_SYMBOL[c.suit]}`;

export default function App() {
  const [session, setSession] = useState<api.Session | null>(api.loadSession);
  const [view, setView] = useState<GameView | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<number>(undefined);

  const say = useCallback((msg: string) => {
    setToast(msg);
    clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2800);
  }, []);

  const leave = useCallback(() => {
    api.saveSession(null);
    setSession(null);
    setView(null);
  }, []);

  // Sondeo del estado: cada ~1,2 s con la app en primer plano, más despacio en segundo plano.
  const versionRef = useRef(0);
  useEffect(() => {
    versionRef.current = view?.version ?? 0;
  }, [view?.version]);
  useEffect(() => {
    if (!session) return;
    let stop = false;
    let timer: number;
    let failures = 0;
    const tick = async () => {
      try {
        const v = await api.fetchState(session, versionRef.current);
        failures = 0;
        if (v && !stop) setView((old) => (old && old.version > v.version ? old : v));
      } catch (e) {
        const status = (e as { status?: number }).status;
        if (status === 404 || status === 400) {
          say((e as Error).message);
          leave();
          return;
        }
        failures++;
      }
      if (!stop) timer = window.setTimeout(tick, document.hidden ? 5000 : Math.min(1200 * (1 + failures), 6000));
    };
    tick();
    const wake = () => {
      if (!document.hidden) {
        clearTimeout(timer);
        tick();
      }
    };
    document.addEventListener('visibilitychange', wake);
    return () => {
      stop = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', wake);
    };
  }, [session, leave, say]);

  const act = useCallback(
    async (action: Action) => {
      if (!session) return;
      try {
        const res = await api.sendAction(session, action);
        setView((old) => (old && old.version > res.view.version ? old : res.view));
        return res.created;
      } catch (e) {
        say((e as Error).message);
      }
    },
    [session, say],
  );

  const onJoined = (j: api.Session & { view: GameView }) => {
    const s = { code: j.code, pid: j.pid, token: j.token };
    api.saveSession(s);
    setSession(s);
    setView(j.view);
    history.replaceState(null, '', '/');
  };

  let screen;
  if (!session) screen = <Home onJoined={onJoined} />;
  else if (!view) screen = <div className="screen center muted">Conectando…</div>;
  else if (view.phase === 'lobby') screen = <Lobby view={view} act={act} leave={leave} say={say} />;
  else if (view.phase === 'finished') screen = <Finale view={view} session={session} />;
  else screen = <Table view={view} session={session} act={act} say={say} leave={leave} />;

  return (
    <>
      {screen}
      {view?.phase === 'finished' && (
        <div className="bottom-bar">
          <button className="btn ghost" onClick={leave}>
            Salir
          </button>
        </div>
      )}
      {toast && <div className="toast">{toast}</div>}
    </>
  );
}

// ---------------------------------------------------------------- Inicio

function Home({ onJoined }: { onJoined: (j: api.Session & { view: GameView }) => void }) {
  const params = new URLSearchParams(location.search);
  const [name, setName] = useState(localStorage.getItem(NAME_KEY) ?? '');
  const [code, setCode] = useState((params.get('g') ?? '').toUpperCase());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const invited = !!params.get('g');

  const go = async (kind: 'create' | 'join') => {
    setError('');
    if (!name.trim()) return setError('Pon tu nombre');
    if (kind === 'join' && code.trim().length !== 4) return setError('El código tiene 4 letras');
    setBusy(true);
    localStorage.setItem(NAME_KEY, name.trim());
    try {
      onJoined(kind === 'create' ? await api.createGame(name) : await api.joinGame(code, name));
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <div className="screen home">
      <div className="logo">
        <svg viewBox="0 0 120 100" aria-hidden>
          <path d="M60 6 114 94H6Z" />
          <path d="M33 72h54M46 50h28M54 30h12" />
        </svg>
        <h1>La Pirámide</h1>
        <p>Memoria, farol y tragos. Cada uno con su móvil.</p>
      </div>
      <label className="field">
        <span>Tu nombre</span>
        <input value={name} maxLength={16} onChange={(e) => setName(e.target.value)} placeholder="Cómo te llaman" autoComplete="nickname" />
      </label>
      {invited ? (
        <>
          <p className="invite">
            Te han invitado a la partida <b>{code}</b>
          </p>
          <button className="btn primary big" disabled={busy} onClick={() => go('join')}>
            Entrar
          </button>
        </>
      ) : (
        <>
          <button className="btn primary big" disabled={busy} onClick={() => go('create')}>
            Crear partida
          </button>
          <div className="divider">o únete con un código</div>
          <div className="row">
            <input
              className="code-input"
              value={code}
              maxLength={4}
              onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, ''))}
              placeholder="ABCD"
              autoCapitalize="characters"
            />
            <button className="btn" disabled={busy} onClick={() => go('join')}>
              Unirme
            </button>
          </div>
        </>
      )}
      {error && <p className="error">{error}</p>}
      <p className="muted small rules-hint">
        Si sale una carta que tienes (o dices tener), mandas beber lo que vale su fila. Si te pillan mintiendo, bebes el doble. Si
        dudan de ti y era verdad, bebe el doble quien dudó.
      </p>
    </div>
  );
}

// ---------------------------------------------------------------- Sala de espera

interface ScreenProps {
  view: GameView;
  act: (a: Action) => Promise<string | undefined>;
  say: (m: string) => void;
  leave: () => void;
}

function Lobby({ view, act, leave }: ScreenProps) {
  const isHost = view.me === view.hostId;
  const link = `${location.origin}/?g=${view.code}`;
  const [qr, setQr] = useState('');
  useEffect(() => {
    QRCode.toDataURL(link, { margin: 1, width: 360, color: { dark: '#16120f', light: '#f4ecdf' } }).then(setQr);
  }, [link]);
  const host = view.players.find((p) => p.id === view.hostId);
  const decks = decksFor(view.players.length);

  const share = () => {
    if (navigator.share) navigator.share({ title: 'La Pirámide', text: `Entra en la partida ${view.code}`, url: link }).catch(() => {});
    else navigator.clipboard?.writeText(link);
  };

  return (
    <div className="screen lobby">
      <p className="muted center">Código de la partida</p>
      <div className="big-code">{view.code}</div>
      {qr && <img className="qr" src={qr} alt="QR para entrar" />}
      <button className="btn" onClick={share}>
        Compartir enlace
      </button>

      <section className="panel">
        <h3>
          Jugadores <span className="muted">({view.players.length})</span>
        </h3>
        <ul className="players">
          {view.players.map((p) => (
            <li key={p.id}>
              <span>
                {p.name}
                {p.id === view.hostId && <em> · anfitrión</em>}
                {p.id === view.me && <em> · tú</em>}
              </span>
              {isHost && p.id !== view.hostId && (
                <button className="link" onClick={() => act({ type: 'kick', playerId: p.id })}>
                  echar
                </button>
              )}
            </li>
          ))}
        </ul>
        {decks > 1 && <p className="muted small">Más de 6 jugadores: se juega con 2 barajas.</p>}
      </section>

      <section className="panel">
        <h3>Reglas de la mesa</h3>
        <div className="setting">
          <span>Cartas por jugador</span>
          <div className="seg">
            {[2, 3, 4].map((n) => (
              <button
                key={n}
                className={view.settings.cardsPerHand === n ? 'on' : ''}
                disabled={!isHost}
                onClick={() => act({ type: 'settings', cardsPerHand: n })}
              >
                {n}
              </button>
            ))}
          </div>
        </div>
        <div className="setting">
          <span>
            Se pueden volver a mirar
            <small>Si está apagado, sólo las ves al principio de cada ronda</small>
          </span>
          <button
            className={`switch ${view.settings.allowPeek ? 'on' : ''}`}
            disabled={!isHost}
            onClick={() => act({ type: 'settings', allowPeek: !view.settings.allowPeek })}
            aria-pressed={view.settings.allowPeek}
          />
        </div>
        <p className="muted small">Pirámide de 4 filas (4-3-2-1 → 1 a 4 tragos) · {ROUNDS} rondas.</p>
      </section>

      <div className="bottom-bar">
        <button className="btn ghost" onClick={leave}>
          Salir
        </button>
        {isHost ? (
          <button className="btn primary" disabled={view.players.length < 2} onClick={() => act({ type: 'start' })}>
            Empezar
          </button>
        ) : (
          <span className="muted">Esperando a que {host?.name} empiece…</span>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Mesa (memorizar + jugar)

const ROWS: number[][] = [[9], [7, 8], [4, 5, 6], [0, 1, 2, 3]];

function Table({ view, session, act, say, leave }: ScreenProps & { session: api.Session }) {
  const me = view.players.find((p) => p.id === view.me)!;
  const names = useMemo(() => Object.fromEntries(view.players.map((p) => [p.id, p.name])), [view.players]);
  const isHost = view.me === view.hostId;
  const current = view.revealed > 0 ? view.revealed - 1 : -1;
  const currentCard = current >= 0 ? view.pyramid[current] : null;
  const [picking, setPicking] = useState(false);
  const [zoom, setZoom] = useState<{ card: Card; label: string } | null>(null);
  const [menu, setMenu] = useState(false);

  // ----- Avisos: envíos nuevos y resoluciones de "¡Mientes!"
  const seen = useRef<Set<string> | null>(null);
  const [reveals, setReveals] = useState<PublicClaim[]>([]);
  useEffect(() => {
    const key = (c: PublicClaim) => `${c.id}:${c.status}`;
    if (!seen.current) {
      seen.current = new Set(view.claims.map(key));
      return;
    }
    for (const c of view.claims) {
      const k = key(c);
      if (seen.current.has(k)) continue;
      seen.current.add(k);
      if (c.status === 'pending' && c.to !== view.me && c.from !== view.me)
        say(`${names[c.from]} manda ${tragos(c.base)} a ${names[c.to]}`);
      if (c.status === 'drunk' && c.from === view.me) say(`${names[c.to]} se lo bebe`);
      if (c.status === 'challenged') setReveals((r) => [...r, c]);
    }
  }, [view.claims, view.me, names, say]);

  const incoming = view.claims.find((c) => c.to === view.me && c.status === 'pending');
  const photoDue = view.claims.find((c) => c.drinker === view.me && c.photo === 'needed');
  const reveal = reveals[0];
  const closeReveal = useCallback(() => setReveals((r) => r.slice(1)), []);

  const roundClaims = view.claims.filter((c) => c.round === view.round).slice().reverse();

  const canPeek = view.phase === 'memorize' || view.settings.allowPeek;
  const tapCard = (i: number) => {
    const card = me.hand[i];
    const st = me.handState[i];
    if (!card) return;
    if (canPeek || st !== 'hidden')
      setZoom({ card, label: st === 'used' ? 'Ya la has usado' : st === 'shown' ? 'Todos la han visto' : 'Tu carta' });
    else say('Modo memoria: no se pueden volver a mirar');
  };

  const claim = async (to: string) => {
    setPicking(false);
    const id = await act({ type: 'claim', to, pyramidIndex: current, nonce: Math.random().toString(36).slice(2) });
    if (id) say(`Mandado a ${names[to]}`);
  };

  // ----- Memorizar
  if (view.phase === 'memorize') {
    const waiting = view.players.filter((p) => !p.memorized);
    return (
      <div className="screen memorize">
        <p className="eyebrow">
          Ronda {view.round} de {ROUNDS}
        </p>
        {!me.memorized ? (
          <>
            <h1 className="title">Memoriza tus cartas</h1>
            <p className="muted center">{view.settings.allowPeek ? 'Podrás volver a mirarlas.' : 'Luego se dan la vuelta y no las vuelves a ver.'}</p>
            <div className="memo-hand">
              {me.hand.map((c, i) => (
                <CardView key={i} card={c} size="lg" />
              ))}
            </div>
            <button className="btn primary big" onClick={() => act({ type: 'memorized' })}>
              Ya me las sé
            </button>
          </>
        ) : (
          <>
            <h1 className="title">Esperando…</h1>
            <p className="muted center">Faltan: {waiting.map((p) => p.name).join(', ')}</p>
            {isHost && (
              <button className="btn" onClick={() => act({ type: 'skipMemorize' })}>
                Empezar sin esperar
              </button>
            )}
          </>
        )}
      </div>
    );
  }

  // ----- Jugar
  return (
    <div className="screen table">
      <header className="topbar">
        <span>
          Ronda {view.round}/{ROUNDS}
        </span>
        <span className="muted">{view.code}</span>
        <button className="link" onClick={() => setMenu(!menu)}>
          ···
        </button>
        {menu && (
          <div className="menu">
            {view.players.map((p) => (
              <div key={p.id} className="menu-row">
                <span>{p.name}</span>
                <span className="muted">{tragos(p.stats.drinks)}</span>
              </div>
            ))}
            <button
              className="btn ghost"
              onClick={() => {
                if (confirm('¿Salir de la partida? Ya no podrás volver a entrar en esta.')) leave();
              }}
            >
              Salir de la partida
            </button>
          </div>
        )}
      </header>

      <div className="pyramid">
        {ROWS.map((row) => (
          <div className="pyr-row" key={row[0]}>
            <span className="row-label">×{ROW_OF[row[0]]}</span>
            {row.map((i) => (
              <CardView
                key={i}
                card={view.pyramid[i]}
                size="md"
                highlight={i === current}
                dim={i < current}
                onClick={view.pyramid[i] ? () => setZoom({ card: view.pyramid[i]!, label: `Fila ${ROW_OF[i]}` }) : undefined}
              />
            ))}
          </div>
        ))}
      </div>

      <div className="status">
        {currentCard ? (
          <p>
            Ha salido <b>{cardName(currentCard)}</b> · fila {ROW_OF[current]} · <b>{tragos(ROW_OF[current])}</b>
          </p>
        ) : (
          <p className="muted">Destapad la primera carta</p>
        )}
      </div>

      <div className="actions">
        {currentCard && (
          <button className="btn primary big" onClick={() => setPicking(true)}>
            ¡Tengo esa carta! Mandar beber
          </button>
        )}
        {view.revealed < 10 ? (
          <button className="btn" onClick={() => act({ type: 'reveal', expected: view.revealed })}>
            {view.revealed === 0 ? 'Destapar primera carta' : 'Siguiente carta'}
          </button>
        ) : (
          <button className="btn" onClick={() => act({ type: 'endRound', round: view.round })}>
            {view.round < ROUNDS ? 'Terminar ronda y repartir otra vez' : 'Terminar partida'}
          </button>
        )}
      </div>

      <ul className="feed">
        {roundClaims.map((c) => (
          <li key={c.id} className={c.status}>
            <span>
              {c.from === view.me ? 'Tú' : names[c.from]} → {c.to === view.me ? 'ti' : names[c.to]} · {RANK_LABEL[c.rank]}
              {c.from === view.me && c.truthful === false && <em className="bad"> (farol)</em>}
            </span>
            <span className="feed-res">
              {c.status === 'pending' && 'esperando…'}
              {c.status === 'drunk' && `bebe ${c.total}`}
              {c.status === 'challenged' &&
                (c.outcome === 'bluff' ? `¡farol! ${names[c.drinker!]} bebe ${c.total}` : `verdad, ${names[c.drinker!]} bebe ${c.total}`)}
            </span>
          </li>
        ))}
      </ul>

      <div className="hand-bar">
        <span className="hand-label">Tus cartas</span>
        <div className="hand">
          {me.hand.map((c, i) => {
            const st = me.handState[i];
            const faceUp = st !== 'hidden' || view.settings.allowPeek;
            return (
              <CardView
                key={i}
                card={faceUp ? c : null}
                size="sm"
                dim={st === 'used'}
                tag={st === 'used' ? 'usada' : st === 'shown' ? 'vista' : undefined}
                onClick={() => tapCard(i)}
              />
            );
          })}
        </div>
      </div>

      {/* ----- Capas por encima, de menos a más prioritaria ----- */}

      {picking && currentCard && (
        <div className="overlay sheet" onClick={() => setPicking(false)}>
          <div className="sheet-body" onClick={(e) => e.stopPropagation()}>
            <h2>¿A quién le mandas {tragos(ROW_OF[current])}?</h2>
            <div className="targets">
              {view.players
                .filter((p) => p.id !== view.me)
                .map((p) => (
                  <button key={p.id} className="btn" onClick={() => claim(p.id)}>
                    {p.name}
                  </button>
                ))}
            </div>
            <button className="link" onClick={() => setPicking(false)}>
              Cancelar
            </button>
          </div>
        </div>
      )}

      {zoom && (
        <div className="overlay zoom" onClick={() => setZoom(null)}>
          <CardView card={zoom.card} size="xl" />
          <p>{zoom.label}</p>
          <p className="muted small">Toca para cerrar</p>
        </div>
      )}

      {reveal && <RevealOverlay claim={reveal} view={view} names={names} onClose={closeReveal} />}

      {incoming && !reveal && (
        <div className="overlay incoming">
          <p className="eyebrow">{names[incoming.from]} dice que tiene un</p>
          <CardView card={view.pyramid[incoming.pyramidIndex]} size="lg" />
          <h1>
            y te manda <span className="accent">{tragos(incoming.base)}</span>
          </h1>
          <div className="choice">
            <button className="btn big" onClick={() => act({ type: 'respond', claimId: incoming.id, choice: 'drink' })}>
              Me lo bebo
            </button>
            <button className="btn danger big" onClick={() => act({ type: 'respond', claimId: incoming.id, choice: 'doubt' })}>
              ¡Mientes!
              <small>Si aciertas bebe {incoming.base * 2}; si no, tú {incoming.base * 2}</small>
            </button>
          </div>
        </div>
      )}

      {photoDue && !incoming && !reveal && (
        <Camera
          key={photoDue.id}
          title={`¡Te toca beber ${tragos(photoDue.total)}!`}
          subtitle="Foto mientras bebes 📸"
          onPhoto={async (jpeg) => {
            await api.uploadPhoto(session, photoDue.id, jpeg);
            say('Foto guardada');
          }}
          onSkip={() => act({ type: 'photo', claimId: photoDue.id, result: 'skipped' })}
        />
      )}
    </div>
  );
}

function RevealOverlay({
  claim,
  view,
  names,
  onClose,
}: {
  claim: PublicClaim;
  view: GameView;
  names: Record<string, string>;
  onClose: () => void;
}) {
  useEffect(() => {
    const t = setTimeout(onClose, 5000);
    return () => clearTimeout(t);
  }, [claim.id, onClose]);
  const bluff = claim.outcome === 'bluff';
  const sender = view.players.find((p) => p.id === claim.from);
  const shownCard = sender?.hand.find((c, i) => c && c.rank === claim.rank && sender.handState[i] === 'shown') ?? null;
  const mine = claim.from === view.me;
  return (
    <div className={`overlay reveal ${bluff ? 'is-bluff' : 'is-truth'}`} onClick={onClose}>
      <p className="eyebrow">
        {names[claim.to]} le dice a {names[claim.from]}: ¡Mientes!
      </p>
      {bluff ? (
        <>
          <h1 className="huge">¡FAROL!</h1>
          <p>{mine ? 'Te han pillado.' : `${names[claim.from]} no tenía ningún ${RANK_LABEL[claim.rank]}.`}</p>
        </>
      ) : (
        <>
          {mine && <p className="eyebrow">¡Enséñala!</p>}
          <CardView card={shownCard} size="xl" />
          <h1>Era verdad</h1>
        </>
      )}
      <h2>
        {claim.drinker === view.me ? 'Bebes' : `${names[claim.drinker!]} bebe`} <span className="accent">{tragos(claim.total)}</span>
      </h2>
    </div>
  );
}
