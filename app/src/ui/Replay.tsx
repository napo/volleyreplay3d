import { useEffect, useRef, useState } from 'react';
import { initViewer, type ViewerHandle } from '../viewer/viewer';
import { idbGet } from '../platform/modelStore';

// 3D replay screen: load data.json (and optionally numeri.json for confirmed
// jersey numbers and the rally videos), then play the reconstruction with
// the same cameras as the published viewer. Everything stays local.

const CAMS: [string, string][] = [
  ['free', 'Free'], ['tv', 'TV'], ['top', 'Overhead'], ['side', 'Courtside'],
  ['orig', 'Real camera'], ['follow', 'Follow'], ['fp', 'First person'],
];
const RATES = [0.1, 0.25, 0.5, 1];

export default function Replay() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const viewerRef = useRef<ViewerHandle | null>(null);
  const videosRef = useRef<Record<string, string>>({});
  const [data, setData] = useState<any>(null);
  const [numbers, setNumbers] = useState<any>(null);
  const [rally, setRally] = useState(0);
  const [cam, setCam] = useState('free');
  const [rate, setRate] = useState(1);
  const [split, setSplit] = useState(false);
  const [clock, setClock] = useState({ t: 0, dur: 0, playing: false });
  const [status, setStatus] = useState('Load data.json to start. numeri.json and rally videos are optional.');

  const readJson = async (file: File) => JSON.parse(await file.text());

  useEffect(() => {
    if (!data || !canvasRef.current) return;
    const viewer = initViewer({
      canvas: canvasRef.current,
      data,
      numbers,
      video: videoRef.current,
      onTick: (t, dur, playing) => setClock({ t, dur, playing }),
      onRallyChange: (_ri, vf) => {
        const name = data.meta.videos?.[vf];
        const url = (name && videosRef.current[name]) || Object.values(videosRef.current)[vf];
        if (videoRef.current && url && videoRef.current.src !== url) videoRef.current.src = url;
      },
    });
    viewerRef.current = viewer;
    viewer.setCam(cam);
    viewer.setRate(rate);
    if (rally !== 0) viewer.loadRally(rally);
    setStatus(numbers
      ? 'Confirmed jersey numbers loaded; unconfirmed players show their label digit.'
      : 'No numeri.json: jerseys show the label digit, not a real number.');
    return () => { viewer.dispose(); viewerRef.current = null; };
    // Rebuild when data or numbers change so figures pick up assignments.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, numbers]);

  const pickRally = (i: number) => {
    const next = Math.max(0, Math.min((data?.rallies.length ?? 1) - 1, i));
    setRally(next);
    viewerRef.current?.loadRally(next);
  };

  return (
    <section className="replay">
      <style>{`
        .replay .bar { display:flex; flex-wrap:wrap; gap:10px; align-items:center; margin-bottom:10px; }
        .replay .bar label { color:#aab3c0; font-size:13px; }
        .replay button, .replay select {
          background:#242a34; color:#e8ebf0; border:1px solid #39424f; border-radius:6px;
          padding:6px 10px; font:inherit; font-size:14px; cursor:pointer; }
        .replay button[aria-pressed='true'] { background:#2456a6; border-color:#2f6bd0; }
        .replay .views { display:grid; grid-template-columns:1fr; gap:10px; }
        .replay .views.split { grid-template-columns:1fr 1fr; }
        .replay .stage { position:relative; aspect-ratio:16/9; background:#0a0f1a; border-radius:10px; overflow:hidden; }
        .replay canvas, .replay video { width:100%; height:100%; display:block; }
        .replay video { object-fit:contain; background:#000; }
        .replay input[type='range'] { flex:1; min-width:160px; }
        .replay .status { color:#ffd479; font-size:13px; }
        @media (max-width:900px) { .replay .views.split { grid-template-columns:1fr; } }
      `}</style>
      <h2>3D replay</h2>
      <div className="bar">
        <label>data.json <input type="file" accept=".json" onChange={async (e) => {
          const f = e.target.files?.[0]; if (!f) return;
          setData(await readJson(f)); setRally(0);
        }} /></label>
        <label>numeri.json <input type="file" accept=".json" onChange={async (e) => {
          const f = e.target.files?.[0]; if (f) setNumbers(await readJson(f));
        }} /></label>
        <label>rally videos <input type="file" accept="video/*" multiple onChange={(e) => {
          for (const f of e.target.files ?? []) videosRef.current[f.name] = URL.createObjectURL(f);
          setStatus(`Videos loaded: ${Object.keys(videosRef.current).join(', ')}`);
          if (data) pickRally(rally);
        }} /></label>
        <button onClick={async () => {
          const saved = await idbGet<any>('vr3d-reconstruction').catch(() => null);
          if (saved?.data) { setData(saved.data); setRally(0); }
          else setStatus('No browser reconstruction saved yet — run Reconstruct (browser) in Processing.');
        }}>Open browser reconstruction</button>
        <span className="status">{status}</span>
      </div>
      <div className={`views ${split ? 'split' : ''}`}>
        <div className="stage"><canvas ref={canvasRef} /></div>
        {/* one video element, always mounted: the viewer keeps a reference to it */}
        <div className="stage" style={{ display: split ? undefined : 'none' }}>
          <video ref={videoRef} muted playsInline preload="auto" />
        </div>
      </div>
      <div className="bar" style={{ marginTop: 10 }}>
        <button onClick={() => pickRally(rally - 1)} disabled={!data}>‹ Rally</button>
        <select value={rally} disabled={!data} onChange={(e) => pickRally(+e.target.value)}>
          {(data?.rallies ?? []).map((r: any, i: number) => (
            <option key={i} value={i}>Rally {i + 1} ({r.before[0]}-{r.before[1]} → {r.score[0]}-{r.score[1]})</option>
          ))}
        </select>
        <button onClick={() => pickRally(rally + 1)} disabled={!data}>Rally ›</button>
        <button disabled={!data} onClick={() => {
          const v = viewerRef.current; if (!v) return;
          if (v.state.playing) v.pause(); else v.play();
        }}>{clock.playing ? 'Pause' : 'Play'}</button>
        <input type="range" min={0} max={1000} disabled={!data}
          value={clock.dur ? Math.round((clock.t / clock.dur) * 1000) : 0}
          onChange={(e) => viewerRef.current?.seek((+e.target.value / 1000) * clock.dur)} />
        <span>{clock.t.toFixed(2)} / {clock.dur.toFixed(2)} s</span>
        {RATES.map((r) => (
          <button key={r} aria-pressed={rate === r} onClick={() => { setRate(r); viewerRef.current?.setRate(r); }}>{r}×</button>
        ))}
        <button aria-pressed={split} onClick={() => setSplit(!split)}>Split video</button>
      </div>
      <div className="bar">
        {CAMS.map(([k, name]) => (
          <button key={k} aria-pressed={cam === k} onClick={() => { setCam(k); viewerRef.current?.setCam(k); }}>{name}</button>
        ))}
      </div>
      <p style={{ color: '#aab3c0' }}>
        Click a player in the 3D view to follow them. Estimated players are transparent and cast
        no solid shadow; the ball trail is green when observed, orange when estimated.
      </p>
    </section>
  );
}
