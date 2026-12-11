import { useEffect, useRef, useState } from 'react';

const MAX_SIDE = 900;

async function toJpeg(source: CanvasImageSource, w: number, h: number, mirror: boolean): Promise<Blob> {
  const scale = Math.min(1, MAX_SIDE / Math.max(w, h));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  const ctx = canvas.getContext('2d')!;
  if (mirror) {
    ctx.translate(canvas.width, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('No se pudo hacer la foto'))), 'image/jpeg', 0.78),
  );
}

interface Props {
  title: string;
  subtitle: string;
  onPhoto: (jpeg: Blob) => Promise<void>;
  onSkip: () => void;
}

/** Selfie con la cámara frontal. Si el navegador no deja usarla, se ofrece el selector de fotos del sistema. */
export function Camera({ title, subtitle, onPhoto, onSkip }: Props) {
  const video = useRef<HTMLVideoElement>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState<{ blob: Blob; url: string } | null>(null);
  const [count, setCount] = useState<number | null>(null);

  useEffect(() => {
    let s: MediaStream | null = null;
    let cancelled = false;
    navigator.mediaDevices
      ?.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 } }, audio: false })
      .then((st) => {
        if (cancelled) return st.getTracks().forEach((t) => t.stop());
        s = st;
        setStream(st);
      })
      .catch(() => setFailed(true)) ?? setFailed(true);
    return () => {
      cancelled = true;
      s?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  useEffect(() => {
    if (video.current && stream) video.current.srcObject = stream;
  }, [stream, preview]);

  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview.url);
  }, [preview]);

  const shoot = async () => {
    const v = video.current;
    if (!v || !v.videoWidth) return;
    setPreview(null);
    for (let i = 3; i > 0; i--) {
      setCount(i);
      await new Promise((r) => setTimeout(r, 700));
    }
    setCount(null);
    const blob = await toJpeg(v, v.videoWidth, v.videoHeight, true);
    setPreview({ blob, url: URL.createObjectURL(blob) });
  };

  const fromFile = async (file: File | undefined) => {
    if (!file) return;
    const img = await createImageBitmap(file);
    const blob = await toJpeg(img, img.width, img.height, false);
    setPreview({ blob, url: URL.createObjectURL(blob) });
  };

  const send = async () => {
    if (!preview) return;
    setBusy(true);
    setError('');
    try {
      await onPhoto(preview.blob);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <div className="overlay camera">
      <div className="camera-head">
        <h2>{title}</h2>
        <p>{subtitle}</p>
      </div>
      <div className="viewfinder">
        {preview ? (
          <img src={preview.url} alt="Tu foto" />
        ) : stream ? (
          <video ref={video} autoPlay playsInline muted />
        ) : (
          <div className="no-cam">{failed ? 'No se puede abrir la cámara aquí. Usa el botón de abajo.' : 'Abriendo cámara…'}</div>
        )}
        {count && <div className="countdown">{count}</div>}
      </div>
      {error && <p className="error">{error}</p>}
      <div className="camera-actions">
        {preview ? (
          <>
            <button className="btn ghost" onClick={() => setPreview(null)} disabled={busy}>
              Repetir
            </button>
            <button className="btn primary" onClick={send} disabled={busy}>
              {busy ? 'Subiendo…' : 'Usar esta'}
            </button>
          </>
        ) : stream ? (
          <button className="shutter" onClick={shoot} disabled={count !== null} aria-label="Hacer foto" />
        ) : (
          <label className="btn primary">
            Hacer foto
            <input type="file" accept="image/*" capture="user" hidden onChange={(e) => fromFile(e.target.files?.[0])} />
          </label>
        )}
      </div>
      <button className="link" onClick={onSkip} disabled={busy}>
        Saltar foto
      </button>
    </div>
  );
}
