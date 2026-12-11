import { useEffect, useMemo, useState } from 'react';
import { RANK_LABEL, type GameView, type PublicClaim } from '../shared/game';
import { photoUrl, type Session } from './api';

interface Shot {
  claim: PublicClaim;
  name: string;
  url: string;
  img: HTMLImageElement;
}

function caption(c: PublicClaim, names: Record<string, string>) {
  if (c.outcome === 'bluff') return `Pillado de farol por ${names[c.to]}`;
  if (c.outcome === 'truth') return `Dudó de ${names[c.from]} y perdió`;
  return `Se lo mandó ${names[c.from]}`;
}

async function loadShots(s: Session, view: GameView, names: Record<string, string>): Promise<Shot[]> {
  const claims = view.claims.filter((c) => c.photo === 'done' && c.drinker);
  const shots = await Promise.all(
    claims.map(async (claim) => {
      try {
        const res = await fetch(photoUrl(s, claim.id));
        if (!res.ok) return null;
        const url = URL.createObjectURL(await res.blob());
        const img = new Image();
        img.src = url;
        await img.decode();
        return { claim, name: names[claim.drinker!], url, img };
      } catch {
        return null;
      }
    }),
  );
  return shots.filter((x): x is Shot => x !== null);
}

async function makeCollage(shots: Shot[], names: Record<string, string>, ranking: string): Promise<Blob> {
  const W = 1080;
  const cols = shots.length <= 4 ? 2 : 3;
  const gap = 14;
  const cell = Math.floor((W - gap * (cols + 1)) / cols);
  const capH = 64;
  const rows = Math.ceil(shots.length / cols);
  const head = 190;
  const foot = 120;
  const H = head + rows * (cell + capH + gap) + foot;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#16120f';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#f2b33d';
  ctx.textAlign = 'center';
  ctx.font = '900 76px system-ui, sans-serif';
  ctx.fillText('LA PIRÁMIDE', W / 2, 100);
  ctx.fillStyle = '#d8cbb8';
  ctx.font = '500 32px system-ui, sans-serif';
  ctx.fillText(new Date().toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' }), W / 2, 150);
  shots.forEach((s, i) => {
    const x = gap + (i % cols) * (cell + gap);
    const y = head + Math.floor(i / cols) * (cell + capH + gap);
    // recorte cuadrado centrado
    const side = Math.min(s.img.width, s.img.height);
    ctx.save();
    ctx.translate(x + cell / 2, y + cell / 2);
    ctx.rotate(((i % 2 ? 1 : -1) * (1 + (i % 3))) / 120);
    ctx.fillStyle = '#f4ecdf';
    ctx.fillRect(-cell / 2, -cell / 2, cell, cell + capH);
    ctx.drawImage(s.img, (s.img.width - side) / 2, (s.img.height - side) / 2, side, side, -cell / 2 + 10, -cell / 2 + 10, cell - 20, cell - 20);
    ctx.fillStyle = '#16120f';
    ctx.font = `800 ${cols === 2 ? 34 : 26}px system-ui, sans-serif`;
    ctx.fillText(`${s.name} · ${s.claim.total} trago${s.claim.total > 1 ? 's' : ''}`, 0, cell / 2 + 28);
    ctx.fillStyle = '#7a6a58';
    ctx.font = `500 ${cols === 2 ? 22 : 18}px system-ui, sans-serif`;
    ctx.fillText(caption(s.claim, names), 0, cell / 2 + 54);
    ctx.restore();
  });
  ctx.fillStyle = '#d8cbb8';
  ctx.font = '600 30px system-ui, sans-serif';
  ctx.fillText(ranking, W / 2, H - 55);
  return new Promise((r) => canvas.toBlob((b) => r(b!), 'image/jpeg', 0.88));
}

export function Finale({ view, session }: { view: GameView; session: Session }) {
  const names = useMemo(() => Object.fromEntries(view.players.map((p) => [p.id, p.name])), [view.players]);
  const [shots, setShots] = useState<Shot[] | null>(null);
  const [slide, setSlide] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let urls: string[] = [];
    loadShots(session, view, names).then((s) => {
      urls = s.map((x) => x.url);
      setShots(s);
    });
    return () => urls.forEach((u) => URL.revokeObjectURL(u));
    // sólo al llegar al final
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!playing || !shots?.length) return;
    const t = setTimeout(() => {
      if (slide + 1 >= shots.length) setPlaying(false);
      else setSlide(slide + 1);
    }, 1800);
    return () => clearTimeout(t);
  }, [playing, slide, shots]);

  const ranking = [...view.players].sort((a, b) => b.stats.drinks - a.stats.drinks);
  const liar = [...view.players].sort((a, b) => b.stats.bluffs - a.stats.bluffs)[0];
  const sneaky = view.players
    .map((p) => ({ p, n: view.claims.filter((c) => c.from === p.id && c.truthful === false && c.outcome !== 'bluff').length }))
    .sort((a, b) => b.n - a.n)[0];
  const rankingLine = ranking.map((p) => `${p.name} ${p.stats.drinks}`).join(' · ');

  const share = async () => {
    if (!shots?.length) return;
    setBusy(true);
    try {
      const blob = await makeCollage(shots, names, rankingLine);
      const file = new File([blob], 'piramide.jpg', { type: 'image/jpeg' });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: 'La Pirámide' }).catch(() => {});
      } else {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'piramide.jpg';
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="screen finale">
      <h1 className="title">Fin de la partida</h1>

      <section className="panel">
        <h3>Quién ha bebido más</h3>
        <ol className="ranking">
          {ranking.map((p, i) => (
            <li key={p.id}>
              <span className="pos">{i + 1}</span>
              <span className="who">{p.name}</span>
              <span className="num">{p.stats.drinks}</span>
            </li>
          ))}
        </ol>
        <div className="awards">
          {liar && liar.stats.bluffs > 0 && (
            <p>
              <b>Más mentiroso:</b> {liar.name} ({liar.stats.bluffs} farol{liar.stats.bluffs === 1 ? "" : "es"})
            </p>
          )}
          {sneaky && sneaky.n > 0 && (
            <p>
              <b>Faroles que nadie pilló:</b> {sneaky.p.name} ({sneaky.n})
            </p>
          )}
        </div>
      </section>

      <section className="panel">
        <h3>Las fotos</h3>
        {shots === null && <p className="muted">Cargando fotos…</p>}
        {shots?.length === 0 && <p className="muted">Nadie se hizo fotos.</p>}
        {shots && shots.length > 0 && (
          <>
            <div className="slide" onClick={() => setSlide((slide + 1) % shots.length)}>
              <img src={shots[slide].url} alt="" key={shots[slide].claim.id} />
              <div className="slide-cap">
                <b>
                  {shots[slide].name} · {shots[slide].claim.total} trago{shots[slide].claim.total > 1 ? 's' : ''}
                </b>
                <span>
                  Ronda {shots[slide].claim.round} · carta {RANK_LABEL[shots[slide].claim.rank]} · {caption(shots[slide].claim, names)}
                </span>
              </div>
              <div className="slide-n">
                {slide + 1}/{shots.length}
              </div>
            </div>
            <div className="row">
              <button
                className="btn ghost"
                onClick={() => {
                  setSlide(0);
                  setPlaying(true);
                }}
              >
                ▶ Ver resumen
              </button>
              <button className="btn primary" onClick={share} disabled={busy}>
                {busy ? 'Montando…' : 'Compartir collage'}
              </button>
            </div>
          </>
        )}
      </section>

      <section className="panel">
        <h3>Todos los envíos</h3>
        <ul className="history">
          {view.claims.map((c) => (
            <li key={c.id}>
              <span>
                R{c.round} · {RANK_LABEL[c.rank]} · {names[c.from]} → {names[c.to]}
              </span>
              <span className={c.truthful ? 'ok' : 'bad'}>{c.truthful ? 'verdad' : 'farol'}</span>
            </li>
          ))}
        </ul>
        <p className="muted small">Las fotos se borran del servidor a las 24 horas.</p>
      </section>
    </div>
  );
}
