// Calibration screen: port of tools/calibra.html.
// Load a frame image or a video (grab the current frame), click known court
// points from the catalogue, and the court is redrawn over the image from
// the solved calibration. Downloads calib.json in the same format the
// Python pipeline reads; an existing calib.json can be loaded to view/check.

import { useEffect, useMemo, useRef, useState } from 'react';
import { calibrate, projectPoint, cameraPosition, type CalibParams, type CalibResult, type Vec2, type Vec3 } from '../core/calibSolver';
import { useI18n } from './i18n';

interface CataloguePoint {
  id: string;
  world: Vec3;
  name: string;
}

type View = 'side' | 'end';

// Catalogue: x grows away from the camera, y grows to the right in the image.
function catalogue(netHeight: number, view: View, basket: boolean): CataloguePoint[] {
  const side = view === 'side';
  const nearFar = (x: number) => (x < 0 ? (side ? 'near' : 'right') : side ? 'far' : 'left');
  const lr = (y: number) => (y < 0 ? (side ? 'left' : 'near') : side ? 'right' : 'far');
  const c: CataloguePoint[] = [];
  for (const x of [-4.5, 4.5])
    for (const y of [-9, 9])
      c.push({ id: `ang_${x}_${y}`, world: [x, y, 0], name: `Corner: ${nearFar(x)} sideline, ${lr(y)} baseline` });
  for (const x of [-4.5, 4.5])
    for (const y of [-3, 3])
      c.push({ id: `tre_${x}_${y}`, world: [x, y, 0], name: `3 m line × ${nearFar(x)} sideline, ${lr(y)} court` });
  for (const x of [-4.5, 4.5])
    c.push({ id: `cen_${x}`, world: [x, 0, 0], name: `Centre line × ${nearFar(x)} sideline` });
  for (const x of [-4.5, 4.5])
    c.push({ id: `rete_alto_${x}`, world: [x, 0, netHeight], name: `Net, top edge at the ${nearFar(x)} antenna` });
  for (const x of [-4.5, 4.5])
    c.push({ id: `rete_basso_${x}`, world: [x, 0, netHeight - 1], name: `Net, bottom edge at the ${nearFar(x)} antenna` });
  if (basket) {
    for (const [x, y] of [[0, -1.8], [0, 1.8], [-1.8, 0], [1.8, 0]] as const)
      c.push({ id: `bk_cerchio_${x}_${y}`, world: [x, y, 0], name: `Basketball: centre circle, ${x ? nearFar(x) : lr(y)} extreme` });
    for (const x of [-2.45, 2.45])
      for (const y of [-8.2, 8.2])
        c.push({ id: `bk_area_${x}_${y}`, world: [x, y, 0], name: `Basketball: key corner on the free-throw line, ${nearFar(x)} ${lr(y)}` });
    for (const x of [-7.5, 7.5])
      c.push({ id: `bk_meta_${x}`, world: [x, 0, 0], name: `Basketball: half-court line × ${nearFar(x)} sideline` });
    for (const x of [-7.5, 7.5])
      for (const y of [-14, 14])
        c.push({ id: `bk_ang_${x}_${y}`, world: [x, y, 0], name: `Basketball: corner ${nearFar(x)} ${lr(y)}` });
  }
  return c;
}

interface LoadedCalib {
  params: CalibParams;
  rms: number | null;
  model: string;
}

export default function Calibration({ videoFile = null }: { videoFile?: File | null }) {
  const { t } = useI18n();
  const [img, setImg] = useState<HTMLImageElement | HTMLCanvasElement | null>(null);
  const [size, setSize] = useState<[number, number]>([0, 0]);
  const [pts, setPts] = useState<Record<string, Vec2>>({});
  const [sel, setSel] = useState<string | null>(null);
  const [view, setView] = useState<View>('side');
  const [netHeight, setNetHeight] = useState(2.24);
  const [basket, setBasket] = useState(false);
  const [loaded, setLoaded] = useState<LoadedCalib | null>(null);
  const [error, setError] = useState('');
  const [videoTime, setVideoTime] = useState(10);
  const [hasVideo, setHasVideo] = useState(false);
  const [copied, setCopied] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const loupeRef = useRef<HTMLCanvasElement>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const mouseRef = useRef<Vec2 | null>(null);
  const dragRef = useRef<string | null>(null);

  const cat = useMemo(() => catalogue(netHeight, view, basket), [netHeight, view, basket]);

  const solved: (CalibResult & { ids: string[] }) | null = useMemo(() => {
    if (!img) return null;
    const points = cat.filter((c) => pts[c.id]).map((c) => ({ id: c.id, world: c.world, image: pts[c.id] }));
    const ground = points.filter((p) => p.world[2] === 0).length;
    if (ground < 4 || points.length < 6) return null;
    try {
      const r = calibrate(points, size[0], size[1]);
      return { ...r, ids: points.map((p) => p.id) };
    } catch {
      return null;
    }
  }, [img, cat, pts, size]);

  const solveError = useMemo(() => {
    if (!img || solved) return '';
    const points = cat.filter((c) => pts[c.id]);
    const ground = points.filter((c) => c.world[2] === 0).length;
    if (ground < 4 || points.length < 6) return '';
    try {
      calibrate(points.map((c) => ({ id: c.id, world: c.world, image: pts[c.id] })), size[0], size[1]);
      return '';
    } catch (e) {
      return e instanceof Error ? e.message : String(e);
    }
  }, [img, cat, pts, size, solved]);

  const active: LoadedCalib | null = solved
    ? { params: solved.params, rms: solved.rms, model: solved.model }
    : loaded;

  // W4: persist the active calibration so Processing reconstruction can
  // use it without a file round-trip.
  useEffect(() => {
    if (!active) return;
    try {
      localStorage.setItem('vr3d-calib', JSON.stringify({
        ...active.params,
        width: size[0] || active.params.width,
        height: size[1] || active.params.height,
        net_height: netHeight,
        rms_px: active.rms,
      }));
    } catch { /* storage blocked: calib.json download still works */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active?.params, netHeight]);

  const pointCount = cat.filter((c) => pts[c.id]).length;
  const groundCount = cat.filter((c) => pts[c.id] && c.world[2] === 0).length;

  function nextFree(from: string | null): string | null {
    const i = cat.findIndex((c) => c.id === from);
    for (let k = 1; k <= cat.length; k++) {
      const c = cat[(i + k) % cat.length];
      if (!pts[c.id]) return c.id;
    }
    return from;
  }

  function setImage(src: HTMLImageElement | HTMLCanvasElement, w: number, h: number) {
    setImg(src);
    setSize([w, h]);
    setSel((s) => s ?? cat[0].id);
  }

  function onFile(file: File) {
    const url = URL.createObjectURL(file);
    if (file.type.startsWith('video') || /\.(mp4|webm|mov|m4v)$/i.test(file.name)) {
      const v = document.createElement('video');
      v.muted = true;
      v.playsInline = true;
      v.src = url;
      videoRef.current = v;
      setHasVideo(true);
      v.addEventListener('loadedmetadata', () => {
        v.currentTime = Math.min(videoTime, Math.max(0, v.duration - 0.1));
      });
      v.addEventListener('seeked', () => grabFrame());
    } else {
      setHasVideo(false);
      const im = new Image();
      im.onload = () => setImage(im, im.naturalWidth, im.naturalHeight);
      im.src = url;
    }
  }

  function grabFrame() {
    const v = videoRef.current;
    if (!v || !v.videoWidth) return;
    const c = document.createElement('canvas');
    c.width = v.videoWidth;
    c.height = v.videoHeight;
    c.getContext('2d')!.drawImage(v, 0, 0);
    setImage(c, c.width, c.height);
  }

  // W1: a video picked on the Projects screen is loaded here automatically
  // (frame grab included); the file picker above still overrides it.
  const autoLoadedRef = useRef<File | null>(null);
  useEffect(() => {
    if (videoFile && autoLoadedRef.current !== videoFile) {
      autoLoadedRef.current = videoFile;
      onFile(videoFile);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videoFile]);

  async function onLoadCalib(file: File) {
    try {
      const j = JSON.parse(await file.text());
      if (typeof j.f !== 'number' || !Array.isArray(j.rvec) || !Array.isArray(j.tvec))
        throw new Error('not a calib.json');
      if (j.net_height) setNetHeight(j.net_height);
      if (j.view === 'side' || j.view === 'end') setView(j.view);
      const points: { id: string; image: Vec2 }[] = Array.isArray(j.points) ? j.points : [];
      if (points.some((p) => p.id.startsWith('bk_'))) setBasket(true);
      if (points.length) {
        const restored: Record<string, Vec2> = {};
        for (const p of points) restored[p.id] = [p.image[0], p.image[1]];
        setPts(restored);
        setLoaded(null);
      } else {
        // No clicked points stored (e.g. the demo): view/check the overlay.
        setLoaded({
          params: {
            width: j.width, height: j.height, f: j.f, k1: j.k1 ?? 0, k2: j.k2 ?? 0,
            rvec: j.rvec, tvec: j.tvec, net_height: j.net_height,
          },
          rms: typeof j.rms_px === 'number' ? j.rms_px : null,
          model: j.model ?? 'loaded',
        });
      }
      setError('');
    } catch {
      setError('Unreadable file: it must be a calib.json created by this tool or the pipeline.');
    }
  }

  function outputJson(): string {
    if (!active) return '';
    const p = active.params;
    const r = (x: number) => +x.toFixed(6);
    const points = cat.filter((c) => pts[c.id]);
    return JSON.stringify(
      {
        width: size[0] || p.width,
        height: size[1] || p.height,
        f: r(p.f),
        k1: r(p.k1),
        k2: r(p.k2),
        rvec: p.rvec.map(r),
        tvec: p.tvec.map(r),
        net_height: netHeight,
        view,
        rms_px: active.rms === null ? null : +active.rms.toFixed(3),
        model: active.model,
        camera_position: cameraPosition(p).map((x) => +x.toFixed(3)),
        convention: 'x grows away from the camera, y grows to the right in the image, z up; net at y=0',
        points: points.map((c) => ({
          id: c.id,
          world: c.world,
          image: pts[c.id].map((x) => +x.toFixed(2)),
        })),
      },
      null,
      1,
    );
  }

  function download() {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([outputJson()], { type: 'application/json' }));
    a.download = 'calib.json';
    a.click();
  }

  // ---- drawing ----
  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv || !img) return;
    cv.width = size[0];
    cv.height = size[1];
    const g = cv.getContext('2d')!;
    g.drawImage(img, 0, 0, size[0], size[1]);
    const k = size[0] / (cv.getBoundingClientRect().width || size[0]);
    const poly = (A: Vec3, B: Vec3, n: number, col: string, lw: number) => {
      if (!active) return;
      g.beginPath();
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const u = projectPoint(active.params, [
          A[0] + (B[0] - A[0]) * t,
          A[1] + (B[1] - A[1]) * t,
          A[2] + (B[2] - A[2]) * t,
        ]);
        if (i) g.lineTo(u[0], u[1]);
        else g.moveTo(u[0], u[1]);
      }
      g.strokeStyle = col;
      g.lineWidth = lw;
      g.stroke();
    };
    if (active) {
      const lw = 1.4 * k;
      for (const y of [-9, -3, 0, 3, 9]) poly([-4.5, y, 0], [4.5, y, 0], 24, 'rgba(255,60,90,.9)', lw);
      for (const x of [-4.5, 4.5]) poly([x, -9, 0], [x, 9, 0], 48, 'rgba(255,60,90,.9)', lw);
      for (const z of [netHeight, netHeight - 1]) poly([-4.5, 0, z], [4.5, 0, z], 24, 'rgba(80,255,140,.9)', lw);
      for (const x of [-4.5, 4.5]) poly([x, 0, netHeight - 1], [x, 0, netHeight], 2, 'rgba(80,255,140,.9)', lw);
    }
    cat.forEach((c, i) => {
      const q = pts[c.id];
      if (!q) return;
      const cur = c.id === sel;
      if (solved) {
        const u = projectPoint(solved.params, c.world);
        g.beginPath();
        g.moveTo(q[0], q[1]);
        g.lineTo(u[0], u[1]);
        g.strokeStyle = '#ffd23f';
        g.lineWidth = 1.5 * k;
        g.stroke();
      }
      g.beginPath();
      g.arc(q[0], q[1], (cur ? 7 : 5) * k, 0, 7);
      g.strokeStyle = cur ? '#ffd23f' : '#4fd08a';
      g.lineWidth = 2 * k;
      g.stroke();
      g.beginPath();
      g.moveTo(q[0] - 3 * k, q[1]);
      g.lineTo(q[0] + 3 * k, q[1]);
      g.moveTo(q[0], q[1] - 3 * k);
      g.lineTo(q[0], q[1] + 3 * k);
      g.stroke();
      g.font = `600 ${12 * k}px system-ui`;
      g.fillStyle = '#0d1320';
      g.fillText(String(i + 1), q[0] + 10 * k, q[1] - 5 * k);
      g.fillStyle = cur ? '#ffd23f' : '#4fd08a';
      g.fillText(String(i + 1), q[0] + 9 * k, q[1] - 6 * k);
    });
    drawLoupe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [img, size, pts, sel, cat, active?.params, netHeight]);

  function drawLoupe() {
    const lp = loupeRef.current;
    const cv = canvasRef.current;
    if (!lp) return;
    const lg = lp.getContext('2d')!;
    lg.fillStyle = '#000';
    lg.fillRect(0, 0, lp.width, lp.height);
    if (!img || !mouseRef.current || !cv) return;
    const z = 6;
    const w = lp.width / z;
    const h = lp.height / z;
    lg.imageSmoothingEnabled = false;
    lg.drawImage(cv, mouseRef.current[0] - w / 2, mouseRef.current[1] - h / 2, w, h, 0, 0, lp.width, lp.height);
    lg.strokeStyle = 'rgba(255,210,63,.9)';
    lg.lineWidth = 1;
    lg.beginPath();
    lg.moveTo(lp.width / 2, 0);
    lg.lineTo(lp.width / 2, lp.height);
    lg.moveTo(0, lp.height / 2);
    lg.lineTo(lp.width, lp.height / 2);
    lg.stroke();
  }

  function toImg(e: React.PointerEvent): Vec2 {
    const r = canvasRef.current!.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * size[0], ((e.clientY - r.top) / r.height) * size[1]];
  }

  function onPointerDown(e: React.PointerEvent) {
    if (!img) return;
    const m = toImg(e);
    const k = size[0] / canvasRef.current!.getBoundingClientRect().width;
    let hit: string | null = null;
    let best = 10 * k;
    for (const id in pts) {
      const d = Math.hypot(pts[id][0] - m[0], pts[id][1] - m[1]);
      if (d < best) {
        best = d;
        hit = id;
      }
    }
    if (hit) {
      setSel(hit);
      dragRef.current = hit;
    } else if (sel) {
      setPts((p) => ({ ...p, [sel]: m }));
      dragRef.current = sel;
    }
    canvasRef.current!.setPointerCapture(e.pointerId);
  }

  function onPointerMove(e: React.PointerEvent) {
    mouseRef.current = toImg(e);
    if (dragRef.current) {
      const id = dragRef.current;
      const m = mouseRef.current;
      setPts((p) => ({ ...p, [id]: [m[0], m[1]] }));
    } else drawLoupe();
  }

  function onPointerUp() {
    if (dragRef.current) {
      const was = dragRef.current;
      dragRef.current = null;
      if (was === sel) setSel(nextFree(sel));
    }
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!sel || !pts[sel]) return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (/INPUT|SELECT|TEXTAREA/.test(tag)) return;
      const d: Record<string, Vec2> = {
        ArrowLeft: [-0.5, 0],
        ArrowRight: [0.5, 0],
        ArrowUp: [0, -0.5],
        ArrowDown: [0, 0.5],
      };
      const delta = d[e.key];
      if (!delta) return;
      e.preventDefault();
      setPts((p) => ({ ...p, [sel]: [p[sel][0] + delta[0], p[sel][1] + delta[1]] }));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sel, pts]);

  const mapXY = (w: Vec3): Vec2 => {
    const side = view === 'side';
    const sx = side ? w[1] : -w[0];
    const sy = side ? w[0] : w[1]; // screen: right, up (metres)
    const k = side ? 9.2 : 5.4;
    return [160 + sx * k, 95 - sy * k - w[2] * 3];
  };
  const mapP = (x: number, y: number) => mapXY([x, y, 0]).join(',');

  // solveError / model strings come from core/calibSolver (or a loaded
  // calib.json): t() at display time, stored values unchanged. Their
  // exact English strings live in core/i18nItCalibration.ts.
  const status = !img
    ? t('No image loaded.')
    : solved
      ? t('Mean error {rms} px over {n} points · {model} · focal {f} px · camera {z} m above the floor (x {x}, y {y})', {
          rms: solved.rms.toFixed(2),
          n: pointCount,
          model: t(solved.model),
          f: Math.round(solved.params.f),
          z: solved.camera[2].toFixed(1),
          x: solved.camera[0].toFixed(1),
          y: solved.camera[1].toFixed(1),
        })
      : loaded
        ? loaded.rms !== null
          ? t('Loaded calib.json · RMS {rms} px · {model} · focal {f} px — check the redrawn court against the lines.', {
              rms: loaded.rms.toFixed(2),
              model: t(loaded.model),
              f: Math.round(loaded.params.f),
            })
          : t('Loaded calib.json · {model} · focal {f} px — check the redrawn court against the lines.', {
              model: t(loaded.model),
              f: Math.round(loaded.params.f),
            })
        : solveError
          ? t(solveError)
          : t('Points: {n} ({g} on the ground). At least 6 are needed, 4 of them on the ground.', {
              n: pointCount,
              g: groundCount,
            });

  return (
    <section className="calib">
      <style>{`
        .calib { display:grid; grid-template-columns:minmax(0,1fr) 340px; gap:16px; align-items:start; }
        .calib .stage { background:#05080f; border-radius:8px; overflow:auto; }
        .calib canvas.main { display:block; width:100%; cursor:crosshair; touch-action:none; }
        .calib .empty { padding:28px 22px; color:#aab3c0; max-width:62ch; }
        .calib .bar { display:flex; gap:12px; flex-wrap:wrap; align-items:center; margin-bottom:10px; }
        .calib .status { margin-top:10px; color:#e8ebf0; }
        .calib .err { color:#e2536a; }
        .calib aside { background:#1b1f26; border:1px solid #2a303b; border-radius:10px; padding:12px; }
        .calib h3 { font-size:12px; letter-spacing:.08em; text-transform:uppercase; color:#93a0b8; margin:14px 0 6px; }
        .calib h3:first-child { margin-top:0; }
        .calib .loupe { width:100%; aspect-ratio:1.6; background:#000; border:1px solid #2a303b; border-radius:6px; display:block; }
        .calib .map { width:100%; background:#242a34; border-radius:6px; display:block; }
        .calib .pt { display:grid; grid-template-columns:26px 1fr auto; gap:6px; align-items:center; width:100%;
          text-align:left; border:1px solid transparent; background:none; border-radius:5px; padding:4px 6px; color:inherit; cursor:pointer; font:inherit; }
        .calib .pt:hover { background:#242a34; }
        .calib .pt[aria-current="true"] { border-color:#ffd23f; background:#242a34; }
        .calib .pt .n { display:inline-grid; place-items:center; width:22px; height:22px; border-radius:50%;
          background:#39424f; font-size:11.5px; font-weight:600; }
        .calib .pt.done .n { background:#4fd08a; color:#06210f; }
        .calib .pt .r { font-size:12px; color:#93a0b8; }
        .calib .row { display:flex; gap:8px; align-items:center; flex-wrap:wrap; margin:6px 0; }
        .calib label { color:#aab3c0; }
        .calib input[type=number] { width:78px; background:#242a34; border:1px solid #39424f; border-radius:5px; padding:4px 6px; color:inherit; }
        .calib select { background:#242a34; border:1px solid #39424f; border-radius:5px; padding:4px 6px; color:inherit; }
        .calib button.act { background:#242a34; border:1px solid #39424f; border-radius:6px; padding:6px 10px; color:inherit; cursor:pointer; font:inherit; }
        .calib button.pri { background:#ffd23f; color:#1a1400; border-color:#ffd23f; font-weight:600; }
        .calib button:disabled { opacity:.45; cursor:default; }
        .calib textarea { width:100%; height:120px; background:#242a34; color:inherit; border:1px solid #39424f;
          border-radius:6px; font:12px/1.35 ui-monospace,Menlo,Consolas,monospace; padding:8px; box-sizing:border-box; }
        .calib .hint { color:#93a0b8; font-size:12.5px; }
        @media (max-width:900px) { .calib { grid-template-columns:1fr; } }
      `}</style>
      <div>
        <div className="bar">
          <label>
            {t('Frame or video')}{' '}
            <input type="file" accept="image/*,video/*" onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
          </label>
          {hasVideo && (
            <span>
              <label>
                {t('second')}{' '}
                <input type="number" min={0} step={0.5} value={videoTime}
                  onChange={(e) => setVideoTime(+e.target.value)} />
              </label>{' '}
              <button className="act" onClick={() => {
                const v = videoRef.current;
                if (v) v.currentTime = Math.min(videoTime, Math.max(0, v.duration - 0.1));
              }}>
                {t('Use this frame')}
              </button>
            </span>
          )}
          <label>
            {t('Saved points / calib.json')}{' '}
            <input type="file" accept=".json,application/json"
              onChange={(e) => e.target.files?.[0] && onLoadCalib(e.target.files[0])} />
          </label>
        </div>
        <div className="stage">
          {!img && (
            <div className="empty">
              <p><b>{t('How to use.')}</b> {videoFile ? t('A frame from {name} (picked on the Projects screen) is loaded automatically; change the second above if the lines are covered. You can also load a different frame or video here.', { name: videoFile.name }) : t('Load a frame from the video (or the video itself: pick a moment when the lines are free of players).')}</p>
              <p>{t('Choose a point from the list on the right and click where it is in the image. After each click the tool moves to the next point. Skip points you cannot see. You can drag a point to correct it, or nudge it with the arrow keys.')}</p>
              <p>{t('At least 4 ground points and 6 in total are needed; net points fix the focal length. With 8 or more points, lens distortion is estimated too. When the solve succeeds, the court is redrawn over the image: if the lines match, save {file}.', { file: 'calib.json' })}</p>
            </div>
          )}
          <canvas
            ref={canvasRef}
            className="main"
            hidden={!img}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
          />
        </div>
        <p className="status">{error ? <span className="err">{t(error)}</span> : status}</p>
        {solved && !cat.some((c) => pts[c.id] && c.world[2] > 0) && (
          <p className="status" style={{ color: '#f0a44b' }}>
            {t('No point at height: add the net to fix the focal length better.')}
          </p>
        )}
      </div>
      <aside>
        <h3>{t('Loupe')}</h3>
        <canvas ref={loupeRef} className="loupe" width={320} height={200} />
        <h3>{t('Settings')}</h3>
        <div className="row">
          <label htmlFor="calib-view">{t('The camera is')}</label>
          <select id="calib-view" value={view} onChange={(e) => setView(e.target.value as View)}>
            <option value="side">{t('at the side of the court')}</option>
            <option value="end">{t('behind a baseline')}</option>
          </select>
        </div>
        <div className="row">
          <label htmlFor="calib-neth">{t('Net height')}</label>
          <select
            id="calib-neth"
            value={[2.24, 2.43, 2.15, 2.35].includes(netHeight) ? String(netHeight) : 'custom'}
            onChange={(e) => e.target.value !== 'custom' && setNetHeight(+e.target.value)}
          >
            <option value="2.24">{t('2.24 m (women)')}</option>
            <option value="2.43">{t('2.43 m (men)')}</option>
            <option value="2.15">{t('2.15 m (U14 F)')}</option>
            <option value="2.35">{t('2.35 m (U16 M)')}</option>
            <option value="custom">{t('custom…')}</option>
          </select>
          <input
            type="number" step={0.01} min={1.5} max={3} value={netHeight}
            aria-label={t('Net height in metres')}
            onChange={(e) => setNetHeight(+e.target.value)}
          />
        </div>
        <div className="row">
          <label>
            <input type="checkbox" checked={basket} onChange={(e) => setBasket(e.target.checked)} />{' '}
            {t('Also show basketball court points (FIBA, centred on the volleyball court)')}
          </label>
        </div>
        <h3>{t('Point diagram (camera at the bottom)')}</h3>
        <svg className="map" viewBox="0 0 320 190">
          <polygon
            points={`${mapP(-4.5, -9)} ${mapP(-4.5, 9)} ${mapP(4.5, 9)} ${mapP(4.5, -9)}`}
            fill="#24406e" stroke="#e8edf6" strokeWidth={1.2}
          />
          {[-3, 0, 3].map((y) => (
            <polyline key={y} points={`${mapP(-4.5, y)} ${mapP(4.5, y)}`} stroke="#e8edf6"
              strokeWidth={y ? 0.8 : 2} fill="none" />
          ))}
          {cat.map((c, i) => {
            const [x, y] = mapXY(c.world);
            const done = !!pts[c.id];
            const cur = sel === c.id;
            return (
              <g key={c.id} style={{ cursor: 'pointer' }} onClick={() => setSel(c.id)}>
                <circle cx={x} cy={y} r={cur ? 8 : 6.5} fill={done ? '#4fd08a' : '#39424f'}
                  stroke={cur ? '#ffd23f' : '#0d1320'} strokeWidth={cur ? 2 : 1} />
                <text x={x} y={y + 3.2} textAnchor="middle" fontSize={8} fontWeight={600}
                  fill={done ? '#06210f' : '#e8ebf0'}>
                  {i + 1}
                </text>
              </g>
            );
          })}
          <text x={160} y={186} textAnchor="middle" fontSize={9} fill="#93a0b8">
            {view === 'side' ? t('▲ camera at the side') : t('▲ camera behind the baseline')}
          </text>
        </svg>
        <h3>{t('Points')}</h3>
        <div>
          {cat.map((c, i) => {
            const done = !!pts[c.id];
            let r = '';
            if (solved && done) {
              const k = solved.ids.indexOf(c.id);
              if (k >= 0) r = `${solved.residual[k].toFixed(1)} px`;
            }
            return (
              <button key={c.id} className={`pt ${done ? 'done' : ''}`} aria-current={sel === c.id}
                onClick={() => setSel(c.id)}>
                <span className="n">{i + 1}</span>
                <span>{t(c.name)}</span>
                <span className="r">{r}</span>
              </button>
            );
          })}
        </div>
        <div className="row">
          <button className="act" onClick={() => sel && setPts((p) => { const q = { ...p }; delete q[sel]; return q; })}>
            {t('Remove selected point')}
          </button>
          <button className="act" onClick={() => { setPts({}); setSel(cat[0].id); setLoaded(null); }}>
            {t('Remove all')}
          </button>
        </div>
        <h3>{t('Result')}</h3>
        <div className="row">
          <button className="act pri" disabled={!active} onClick={download}>
            {t('Download calib.json')}
          </button>
          <button className="act" disabled={!active}
            onClick={() => navigator.clipboard?.writeText(outputJson()).then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 1200);
            })}>
            {copied ? t('Copied') : t('Copy')}
          </button>
        </div>
        <textarea readOnly aria-label={t('calib.json content')} value={active ? outputJson() : ''} />
        <p className="hint">
          {t('Always check by eye that the redrawn court matches. A mean error under 2 px with well-spread points is good; above 4 px, recheck the clicks or the net height.')}
        </p>
      </aside>
    </section>
  );
}
