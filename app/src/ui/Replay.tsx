import { useEffect, useRef, useState } from 'react';
import { initViewer, type ViewerHandle } from '../viewer/viewer';
import { idbGet } from '../platform/modelStore';
import { clipSupport, cutRallyClip } from '../platform/clip';
import { clipFilename, eventLabel, isSourceVideoData, qualityBadges } from '../core/replay';

// 3D replay screen (W5): load data.json — or open the browser
// reconstruction directly — and play it synced with the footage.
// For a browser reconstruction the footage is the friend's own source
// video file (vt points into it, vf=0): no re-encode, the video
// element seeks to vt + rally time. Video bytes are never persisted,
// so after a reload the screen asks to pick the same file again.
// Published-demo data keeps the joined rally-videos behaviour.

const CAMS: [string, string][] = [
  ['free', 'Free'], ['tv', 'TV'], ['top', 'Overhead'], ['side', 'Courtside'],
  ['orig', 'Real camera'], ['follow', 'Follow'], ['fp', 'First person'],
];
const RATES = [0.1, 0.25, 0.5, 1];

export default function Replay({
  videoFile,
  onVideoFile,
}: {
  videoFile: File | null;
  onVideoFile: (f: File | null) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const viewerRef = useRef<ViewerHandle | null>(null);
  const videosRef = useRef<Record<string, string>>({});
  const sourceUrlRef = useRef<string | null>(null);
  const clipAbortRef = useRef<AbortController | null>(null);
  const [data, setData] = useState<any>(null);
  const [numbers, setNumbers] = useState<any>(null);
  const [rally, setRally] = useState(0);
  const [cam, setCam] = useState('free');
  const [rate, setRate] = useState(1);
  const [split, setSplit] = useState(false);
  const [clock, setClock] = useState({ t: 0, dur: 0, playing: false });
  const [status, setStatus] = useState(
    'Open the browser reconstruction, or load a data.json. Then press Play: the 3D and the footage run together.',
  );
  const [clipBusy, setClipBusy] = useState(false);
  const [clipMsg, setClipMsg] = useState('');

  const readJson = async (file: File) => JSON.parse(await file.text());
  const sourceData = isSourceVideoData(data);
  const current = data?.rallies?.[rally];
  const needsVideo = !!data && sourceData && !videoFile;

  // Point the footage element at the right file for this data:
  // the picked source video for browser reconstructions, else the
  // joined rally video named by meta.videos[vf].
  const attachVideo = (vf: number) => {
    const video = videoRef.current;
    if (!video || !data) return;
    let url: string | undefined;
    if (sourceData) {
      if (videoFile) {
        if (!sourceUrlRef.current) sourceUrlRef.current = URL.createObjectURL(videoFile);
        url = sourceUrlRef.current;
      }
    } else {
      const name = data.meta.videos?.[vf];
      url = (name && videosRef.current[name]) || Object.values(videosRef.current)[vf];
    }
    if (url && video.src !== url) video.src = url;
  };

  useEffect(() => {
    if (!data || !canvasRef.current) return;
    const viewer = initViewer({
      canvas: canvasRef.current,
      data,
      numbers,
      video: videoRef.current,
      onTick: (t, dur, playing) => setClock({ t, dur, playing }),
      onRallyChange: (_ri, vf) => attachVideo(vf),
    });
    viewerRef.current = viewer;
    viewer.setCam(cam);
    viewer.setRate(rate);
    if (rally !== 0) viewer.loadRally(rally);
    attachVideo(data.rallies[rally]?.vf ?? 0);
    return () => { viewer.dispose(); viewerRef.current = null; };
    // Rebuild when data or numbers change so figures pick up assignments.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, numbers]);

  // A (re-)picked source video: swap the object URL, re-attach, and
  // seek the footage to the current rally instant.
  useEffect(() => {
    if (sourceUrlRef.current) URL.revokeObjectURL(sourceUrlRef.current);
    sourceUrlRef.current = videoFile ? URL.createObjectURL(videoFile) : null;
    if (data && videoFile) {
      setSplit(true);
      attachVideo(current?.vf ?? 0);
      viewerRef.current?.seek(clock.t);
      setStatus(`Footage: ${videoFile.name} — synced to the 3D (rally window starts at ${current?.vt ?? 0} s in the file).`);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videoFile]);

  const openReconstruction = async () => {
    const saved = await idbGet<any>('vr3d-reconstruction').catch(() => null);
    if (saved?.data) {
      setData(saved.data);
      setRally(0);
      setSplit(true);
      setStatus(videoFile
        ? 'Browser reconstruction loaded, footage synced from your picked video.'
        : `Browser reconstruction loaded. Pick ${saved.data.meta?.sourceVideo ?? 'your source video'} again to see the footage next to the 3D — the video itself is never stored in the browser.`);
    } else {
      setStatus('No browser reconstruction saved yet — run Reconstruct (browser) in Processing first.');
    }
  };

  const pickRally = (i: number) => {
    const next = Math.max(0, Math.min((data?.rallies.length ?? 1) - 1, i));
    setRally(next);
    viewerRef.current?.loadRally(next);
  };

  const exportClip = async () => {
    if (!current || clipBusy) return;
    if (!videoFile) {
      setClipMsg('Pick the source video first: the clip is cut from it, in your browser.');
      return;
    }
    const support = clipSupport();
    if (!support.ok) { setClipMsg(support.reason ?? 'Clip export is not available here.'); return; }
    const abort = new AbortController();
    clipAbortRef.current = abort;
    setClipBusy(true);
    setClipMsg(`Cutting rally ${rally + 1} clip… this plays in real time (${current.dur.toFixed(0)} s), no audio.`);
    try {
      const { blob, ext } = await cutRallyClip(videoFile, current.vt, current.vt + current.dur, {
        signal: abort.signal,
        onProgress: (f) => setClipMsg(`Cutting rally ${rally + 1} clip… ${Math.round(f * 100)}% (real time, no audio).`),
      });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = clipFilename(data.meta?.title ?? videoFile.name, rally, ext);
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      setClipMsg(`Clip saved: ${a.download} (${(blob.size / 1e6).toFixed(1)} MB).`);
    } catch (e) {
      setClipMsg(String(e instanceof Error ? e.message : e));
    } finally {
      setClipBusy(false);
      clipAbortRef.current = null;
    }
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
        .replay button:disabled { opacity:.45; cursor:default; }
        .replay .views { display:grid; grid-template-columns:1fr; gap:10px; }
        .replay .views.split { grid-template-columns:1fr 1fr; }
        .replay .stage { position:relative; aspect-ratio:16/9; background:#0a0f1a; border-radius:10px; overflow:hidden; }
        .replay canvas, .replay video { width:100%; height:100%; display:block; }
        .replay video { object-fit:contain; background:#000; }
        .replay input[type='range'] { flex:1; min-width:160px; }
        .replay .status { color:#ffd479; font-size:13px; }
        .replay .badges { display:flex; flex-wrap:wrap; gap:8px; margin:10px 0; }
        .replay .badge { border:1px solid #39424f; border-radius:999px; padding:3px 10px; font-size:13px; }
        .replay .badge b.obs { color:#7ee787; } .replay .badge b.est { color:#f0b35e; }
        .replay .badge b.lost { color:#ff7b72; } .replay .badge b.pl { color:#79c0ff; }
        .replay .events { display:flex; flex-wrap:wrap; gap:6px; margin:6px 0 10px; }
        .replay .events button { font-size:13px; padding:4px 8px; }
        .replay .events button.now { background:#2456a6; border-color:#2f6bd0; }
        @media (max-width:900px) { .replay .views.split { grid-template-columns:1fr; } }
      `}</style>
      <h2>3D replay</h2>
      <div className="bar">
        <button onClick={openReconstruction}>Open browser reconstruction</button>
        <label>data.json <input type="file" accept=".json" onChange={async (e) => {
          const f = e.target.files?.[0]; if (!f) return;
          setData(await readJson(f)); setRally(0);
        }} /></label>
        <label>numeri.json <input type="file" accept=".json" onChange={async (e) => {
          const f = e.target.files?.[0]; if (f) setNumbers(await readJson(f));
        }} /></label>
        <label>{needsVideo ? `Pick ${data.meta.sourceVideo} again ` : 'Source video '}
          <input type="file" accept="video/*,.mp4,.webm,.mov" onChange={(e) => {
            const f = e.target.files?.[0]; if (f) onVideoFile(f);
          }} /></label>
        {!sourceData && (
          <label>rally videos <input type="file" accept="video/*" multiple onChange={(e) => {
            for (const f of e.target.files ?? []) videosRef.current[f.name] = URL.createObjectURL(f);
            setStatus(`Videos loaded: ${Object.keys(videosRef.current).join(', ')}`);
            if (data) pickRally(rally);
          }} /></label>
        )}
        <span className="status">{status}</span>
      </div>
      {!data && (
        <p style={{ color: '#aab3c0' }}>
          Nothing loaded yet. If you reconstructed a match in Processing, press
          “Open browser reconstruction”. The 3D then plays next to your own video
          file, synchronised — play, pause, scrub and slow motion move both.
        </p>
      )}
      <div className={`views ${split ? 'split' : ''}`}>
        <div className="stage"><canvas ref={canvasRef} /></div>
        {/* one video element, always mounted: the viewer keeps a reference to it */}
        <div className="stage" style={{ display: split ? undefined : 'none' }}>
          <video ref={videoRef} muted playsInline preload="auto" />
        </div>
      </div>
      {current && (
        <div className="badges" aria-label="Rally quality">
          <span className="badge">Rally {rally + 1}: {current.before[0]}-{current.before[1]} → {current.score[0]}-{current.score[1]}</span>
          {qualityBadges(current.q).map((b) => (
            <span key={b.key} className="badge">{b.label} <b className={b.key}>{b.percent}%</b></span>
          ))}
          <span className="badge">{current.pl.length} players · {current.ev.length} touches</span>
        </div>
      )}
      {current?.ev?.length > 0 && (
        <div className="events" aria-label="Touches in this rally">
          {current.ev.map((e: any, i: number) => (
            <button key={i} className={Math.abs(clock.t - e.t) < 0.35 ? 'now' : ''}
              title={`${eventLabel(e.type)} at ${e.t.toFixed(2)} s${e.obs ? ' (observed)' : ' (estimated)'}`}
              onClick={() => viewerRef.current?.seek(e.t)}>
              {e.t.toFixed(1)}s {eventLabel(e.type)}{e.obs ? '' : ' ~'}
            </button>
          ))}
        </div>
      )}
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
        <button disabled={!data || clipBusy} onClick={exportClip}>Download rally clip</button>
        {clipBusy && <button onClick={() => clipAbortRef.current?.abort()}>Cancel clip</button>}
        {clipMsg && <span className="status">{clipMsg}</span>}
      </div>
      <div className="bar">
        {CAMS.map(([k, name]) => (
          <button key={k} aria-pressed={cam === k} onClick={() => { setCam(k); viewerRef.current?.setCam(k); }}>{name}</button>
        ))}
      </div>
      <p style={{ color: '#aab3c0' }}>
        Click a player in the 3D view to follow them. Estimated players are transparent and cast
        no solid shadow; the ball trail is green when observed, orange when estimated.
        Touch types are inferred from geometry and can be wrong; “~” marks an estimated contact.
        {numbers
          ? ' Confirmed jersey numbers are shown; unconfirmed players show their label digit.'
          : ' No numeri.json: jerseys show the label digit, not a real number.'}
      </p>
    </section>
  );
}
