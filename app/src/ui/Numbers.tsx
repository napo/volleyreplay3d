import { useEffect, useMemo, useRef, useState } from 'react';
import { makeProjector, type Calibration } from '../core/geometry';
import { suggestIdentities, type Identity, type NumbersFile } from '../core/numbers';
import { useI18n } from './i18n';

// Jersey numbers screen (phase 1): port of tools/numeri.html.
// Automatic number recognition is not reliable at this resolution, so a
// human confirms each number once per player; later rallies suggest the
// most similar identity by hair, jersey and leg colours.

interface PlayerTrack {
  team: 'R' | 'B';
  id: string;
  x: number[];
  y: number[];
  o: string; // per-sample observed flags, '1' = observed
}

interface Rally {
  vt: number; // start time inside its rally video file
  vf?: number; // index into meta.videos
  before: [number, number];
  pl: PlayerTrack[];
}

interface MatchData {
  meta: { phz: number; videos?: string[] };
  rallies: Rally[];
}

interface Crop {
  url: string;
  feat: number[];
  t: number;
}

interface Draft {
  sel?: string;
  num?: string;
  name?: string;
}

const STORAGE_KEY = 'vr3d-numeri';

function loadSaved(): { identities: Identity[]; assignments: NumbersFile['assignments']; nextId: number } {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (saved) {
      return {
        identities: saved.identities || [],
        assignments: saved.assignments || {},
        nextId: saved.nextId || 1,
      };
    }
  } catch {
    // fresh start
  }
  return { identities: [], assignments: {}, nextId: 1 };
}

function identityLabel(
  idn: Identity,
  t: (source: string, vars?: Record<string, string | number>) => string,
): string {
  return `${idn.number ? '#' + idn.number : t('no number')}${idn.name ? ' ' + idn.name : ''} (${idn.team})`;
}

/** Appearance feature from a crop canvas: hair/torso/legs mean colours. */
function feature(canvas: HTMLCanvasElement): number[] {
  const ctx = canvas.getContext('2d')!;
  const w = canvas.width;
  const h = canvas.height;
  const bands: [number, number][] = [
    [0.04, 0.2],
    [0.24, 0.46],
    [0.54, 0.78],
  ];
  const feat: number[] = [];
  for (const [a, b] of bands) {
    const img = ctx.getImageData(
      Math.floor(w * 0.3),
      Math.floor(h * a),
      Math.max(1, Math.floor(w * 0.4)),
      Math.max(1, Math.floor(h * (b - a))),
    );
    let r = 0;
    let g = 0;
    let bl = 0;
    let cnt = 0;
    for (let i = 0; i < img.data.length; i += 16) {
      r += img.data[i];
      g += img.data[i + 1];
      bl += img.data[i + 2];
      cnt++;
    }
    feat.push(r / cnt / 255, g / cnt / 255, bl / cnt / 255);
  }
  return feat;
}

interface Moment {
  i: number;
  x: number;
  y: number;
}

/** Best moments per label: observed, slow, isolated, large. Same scoring as tools/numeri.html. */
function bestMoments(
  rally: Rally,
  phz: number,
  proj: (x: number, y: number, z: number) => [number, number],
): Record<string, Moment[]> {
  const players = rally.pl;
  const n = players[0]?.x.length ?? 0;
  const out: Record<string, Moment[]> = {};
  players.forEach((p, pi) => {
    const cands: (Moment & { score: number })[] = [];
    for (let i = 2; i < n - 2; i++) {
      if (p.o[i] !== '1') continue;
      const x = p.x[i];
      const y = p.y[i];
      const speed = (Math.hypot(p.x[i + 2] - p.x[i - 2], p.y[i + 2] - p.y[i - 2]) * phz) / 4;
      const feet = proj(x, y, 0);
      const head = proj(x, y, 1.75);
      const h = Math.abs(feet[1] - head[1]);
      let iso = 999;
      players.forEach((q, pj) => {
        if (pj === pi) return;
        const qq = proj(q.x[i], q.y[i], 0.9);
        iso = Math.min(iso, Math.hypot(qq[0] - (feet[0] + head[0]) / 2, qq[1] - (feet[1] + head[1]) / 2));
      });
      cands.push({ score: h - 25 * speed + Math.min(iso, 120) * 0.25, i, x, y });
    }
    cands.sort((a, b) => b.score - a.score);
    const picks: Moment[] = [];
    for (const c of cands) {
      if (picks.every((q) => Math.abs(c.i - q.i) > 15)) picks.push({ i: c.i, x: c.x, y: c.y });
      if (picks.length === 3) break;
    }
    out[p.id] = picks;
  });
  return out;
}

function seekTo(vid: HTMLVideoElement, t: number): Promise<void> {
  return new Promise((res) => {
    let done = false;
    const finish = () => {
      if (!done) {
        done = true;
        vid.removeEventListener('seeked', finish);
        res();
      }
    };
    vid.addEventListener('seeked', finish);
    vid.currentTime = t;
    setTimeout(finish, 2500); // never hang the UI on a stubborn seek
  });
}

export default function Numbers() {
  const { t } = useI18n();
  const [data, setData] = useState<MatchData | null>(null);
  const [calib, setCalib] = useState<Calibration | null>(null);
  const [videos, setVideos] = useState<Record<string, string>>({});
  const [rallyIdx, setRallyIdx] = useState(0);
  const [crops, setCrops] = useState<Record<string, Crop[]>>({});
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [status, setStatus] = useState<{ source: string; vars?: Record<string, string | number> } | null>(null);
  const [generating, setGenerating] = useState(false);
  const [saved] = useState(loadSaved);
  const [identities, setIdentities] = useState<Identity[]>(saved.identities);
  const [assignments, setAssignments] = useState<NumbersFile['assignments']>(saved.assignments);
  const [nextId, setNextId] = useState(saved.nextId);
  const videoRef = useRef<HTMLVideoElement>(null);

  // Autosave identities and assignments in the browser.
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ identities, assignments, nextId }));
    } catch {
      // storage full or unavailable: export still works
    }
  }, [identities, assignments, nextId]);

  const rally = data?.rallies[rallyIdx];
  const assignedHere = assignments[String(rallyIdx)] || {};

  const suggestions = useMemo(() => {
    if (!rally) return {};
    return suggestIdentities(
      identities,
      rally.pl
        .filter((p) => (crops[p.id] || []).length > 0)
        .map((p) => ({
          label: p.id,
          team: p.team,
          feat: crops[p.id][0].feat,
          assigned: assignedHere[p.id],
        })),
    );
    // assignedHere is derived from assignments + rallyIdx
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [identities, rally, crops, assignments, rallyIdx]);

  async function readJson<T>(file: File): Promise<T> {
    return JSON.parse(await file.text()) as T;
  }

  async function generate() {
    if (!data || !calib || !rally) {
      setStatus({ source: 'Load data.json and calib.json first.' });
      return;
    }
    const fname = (data.meta.videos || [])[rally.vf || 0];
    const url = (fname && videos[fname]) || Object.values(videos)[rally.vf || 0];
    if (!url) {
      setStatus({ source: 'Missing the video {name} for this rally.', vars: { name: fname || '' } });
      return;
    }
    const vid = videoRef.current;
    if (!vid) return;
    setGenerating(true);
    try {
      if (vid.src !== url) {
        vid.src = url;
        await new Promise<void>((r) => {
          vid.onloadedmetadata = () => r();
          setTimeout(r, 3000);
        });
      }
      setStatus({ source: 'Generating crops for rally {n}…', vars: { n: rallyIdx + 1 } });
      const proj = makeProjector(calib);
      const picks = bestMoments(rally, data.meta.phz, proj);
      const byTime = new Map<number, { label: string; p: Moment }[]>();
      for (const [label, ps] of Object.entries(picks)) {
        for (const p of ps) {
          const t = Math.round((rally.vt + p.i / data.meta.phz) * 100) / 100;
          if (!byTime.has(t)) byTime.set(t, []);
          byTime.get(t)!.push({ label, p });
        }
      }
      const next: Record<string, Crop[]> = {};
      const scaleX = vid.videoWidth / calib.width;
      const scaleY = vid.videoHeight / calib.height;
      for (const [t, items] of [...byTime.entries()].sort((a, b) => a[0] - b[0])) {
        await seekTo(vid, t);
        for (const { label, p } of items) {
          const feet = proj(p.x, p.y, 0);
          const head = proj(p.x, p.y, 1.85);
          const cx = ((feet[0] + head[0]) / 2) * scaleX;
          const top = head[1] * scaleY - 6;
          const bot = feet[1] * scaleY + 4;
          const w = Math.max(34, (bot - top) * 0.55);
          const canvas = document.createElement('canvas');
          canvas.width = 150;
          canvas.height = 260;
          canvas.getContext('2d')!.drawImage(vid, cx - w / 2, top, w, bot - top, 0, 0, 150, 260);
          (next[label] = next[label] || []).push({
            url: canvas.toDataURL('image/jpeg', 0.85),
            feat: feature(canvas),
            t: p.i / data.meta.phz,
          });
        }
      }
      setCrops(next);
      setDrafts({});
      setStatus({ source: 'Crops ready: rally {n}.', vars: { n: rallyIdx + 1 } });
    } finally {
      setGenerating(false);
    }
  }

  /** Confirm one label; returns the updated state pieces for bulk confirm. */
  function confirmOne(
    state: { identities: Identity[]; assignments: NumbersFile['assignments']; nextId: number },
    player: PlayerTrack,
    draft: Draft,
    effectiveSel: string,
  ): typeof state {
    const num = draft.num?.trim();
    const name = draft.name?.trim();
    let identities = state.identities.map((x) => ({ ...x, feats: [...x.feats] }));
    let idn = identities.find((x) => x.id === Number(effectiveSel));
    let nextId = state.nextId;
    if (!idn) {
      idn = { id: nextId++, team: player.team, number: num ? Number(num) : null, name: name || '', feats: [] };
      identities = [...identities, idn];
    } else {
      if (num) idn.number = Number(num);
      if (name) idn.name = name;
    }
    for (const c of crops[player.id] || []) idn.feats.push(c.feat);
    idn.feats = idn.feats.slice(-24); // keep recent exemplars only
    const assignments = {
      ...state.assignments,
      [String(rallyIdx)]: { ...(state.assignments[String(rallyIdx)] || {}), [player.id]: idn.id },
    };
    return { identities, assignments, nextId };
  }

  function effectiveDraft(player: PlayerTrack): { draft: Draft; sel: string } {
    const draft = drafts[player.id] || {};
    const assigned = assignedHere[player.id];
    const sug = suggestions[player.id];
    const sel = draft.sel ?? (assigned !== undefined ? String(assigned) : sug ? String(sug.identity.id) : '');
    return { draft, sel };
  }

  function confirm(player: PlayerTrack) {
    const { draft, sel } = effectiveDraft(player);
    const next = confirmOne({ identities, assignments, nextId }, player, draft, sel);
    setIdentities(next.identities);
    setAssignments(next.assignments);
    setNextId(next.nextId);
    const idn = next.identities.find((x) => x.id === next.assignments[String(rallyIdx)][player.id])!;
    setStatus({
      source: '{player} → {identity} (rally {n}).',
      vars: { player: player.id, identity: identityLabel(idn, t), n: rallyIdx + 1 },
    });
  }

  function confirmAll() {
    if (!rally) return;
    let state = { identities, assignments, nextId };
    let count = 0;
    for (const player of rally.pl) {
      const { draft, sel } = effectiveDraft(player);
      if (!sel) continue;
      state = confirmOne(state, player, draft, sel);
      count++;
    }
    setIdentities(state.identities);
    setAssignments(state.assignments);
    setNextId(state.nextId);
    setStatus(
      count
        ? { source: 'Confirmed {count} identities in rally {n}.', vars: { count, n: rallyIdx + 1 } }
        : { source: 'No suggestions to confirm.' },
    );
  }

  function exportJson() {
    const file: NumbersFile = { identities, assignments };
    const blob = new Blob([JSON.stringify(file, null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'numeri.json';
    a.click();
    URL.revokeObjectURL(a.href);
  }

  function changeRally(idx: number) {
    setRallyIdx(idx);
    setCrops({});
    setDrafts({});
  }

  return (
    <section className="numbers">
      <style>{`
        .numbers .hint { color:#aab3c0; max-width:980px; }
        .numbers .bar { display:flex; flex-wrap:wrap; gap:10px; align-items:center; margin:12px 0; }
        .numbers .bar label { color:#aab3c0; font-size:13px; }
        .numbers button, .numbers select, .numbers input[type=number], .numbers input[type=text] {
          background:#242a34; color:#e8ebf0; border:1px solid #39424f; border-radius:6px;
          padding:6px 10px; font:inherit; font-size:14px; }
        .numbers button:hover:not(:disabled) { background:#2d3542; }
        .numbers button.primary { background:#2456a6; border-color:#2f6bd0; }
        .numbers button:disabled { opacity:.55; cursor:default; }
        .numbers .status { color:#ffd479; font-size:13px; }
        .numbers .summary { color:#aab3c0; }
        .numbers .cards { display:grid; grid-template-columns:repeat(auto-fill,minmax(330px,1fr)); gap:14px; }
        .numbers .card { background:#1b1f26; border:1px solid #2a303b; border-radius:10px; padding:10px; }
        .numbers .card.R { border-top:4px solid #c33; } .numbers .card.B { border-top:4px solid #36c; }
        .numbers .card h3 { margin:0 0 8px; font-size:17px; display:flex; justify-content:space-between; }
        .numbers .card h3 .done { color:#7dd87d; font-size:13px; }
        .numbers .crops { display:flex; gap:6px; }
        .numbers .crops figure { margin:0; flex:1; }
        .numbers .crops img { width:100%; height:230px; object-fit:cover; border-radius:6px; background:#0d0f12; }
        .numbers .crops figcaption { font-size:11px; color:#8b95a5; text-align:center; }
        .numbers .row { display:flex; gap:6px; margin-top:8px; align-items:center; }
        .numbers .row select { flex:1; min-width:0; }
        .numbers .row input[type=number] { width:64px; }
        .numbers .row input[type=text] { flex:1; min-width:0; }
        .numbers .suggest { font-size:12px; color:#ffd479; min-height:16px; margin-top:4px; }
        .numbers video { display:none; }
      `}</style>
      <h2>{t('Jersey numbers')}</h2>
      <p className="hint">
{t('Automatic number recognition is not reliable at this resolution: confirm each number once per player here. Load')}{' '}
        <b>data.json</b>, <b>calib.json</b> {t('and the')} <b>{t('rally videos')}</b>{' '}
        {t('(rallies1.mp4, rallies2.mp4…), pick a rally and generate the best crops per label. Type the number (and a name if you like): an identity is born. In later rallies the app suggests the most similar identity by hair, jersey and leg colours: check the crops and confirm. Finally download')}{' '}
        <b>numeri.json</b>.
      </p>
      <div className="bar">
        <label>
          data.json{' '}
          <input
            type="file"
            accept=".json"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              const loaded = await readJson<MatchData>(file);
              setData(loaded);
              changeRally(0);
              setStatus({ source: 'data.json loaded: {count} rallies.', vars: { count: loaded.rallies.length } });
            }}
          />
        </label>
        <label>
          calib.json{' '}
          <input
            type="file"
            accept=".json"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              setCalib(await readJson<Calibration>(file));
              setStatus({ source: 'calib.json loaded.' });
            }}
          />
        </label>
        <label>
          {t('rally videos')}{' '}
          <input
            type="file"
            accept="video/*"
            multiple
            onChange={(e) => {
              const next = { ...videos };
              for (const f of e.target.files || []) next[f.name] = URL.createObjectURL(f);
              setVideos(next);
              setStatus({ source: 'Videos loaded: {names}', vars: { names: Object.keys(next).join(', ') } });
            }}
          />
        </label>
        <button disabled={!data || rallyIdx === 0} onClick={() => changeRally(Math.max(0, rallyIdx - 1))}>
          {'‹ '}{t('Rally')}
        </button>
        <select
          value={rallyIdx}
          disabled={!data}
          onChange={(e) => changeRally(Number(e.target.value))}
        >
          {(data?.rallies || []).map((r, i) => (
            <option key={i} value={i}>
              {t('Rally {n} ({score})', { n: i + 1, score: `${r.before[0]}-${r.before[1]}` })}
            </option>
          ))}
        </select>
        <button
          disabled={!data || rallyIdx >= (data?.rallies.length ?? 1) - 1}
          onClick={() => changeRally(Math.min((data?.rallies.length ?? 1) - 1, rallyIdx + 1))}
        >
          {t('Rally')}{' ›'}
        </button>
        <button className="primary" disabled={generating} onClick={generate}>
          {generating ? t('Generating…') : t('Generate crops')}
        </button>
        <button onClick={confirmAll}>{t('Confirm suggestions')}</button>
        <button onClick={exportJson}>{t('Download numeri.json')}</button>
        <label>
          {t('import')}{' '}
          <input
            type="file"
            accept=".json"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              const loaded = await readJson<NumbersFile>(file);
              setIdentities(loaded.identities || []);
              setAssignments(loaded.assignments || {});
              setNextId(Math.max(0, ...(loaded.identities || []).map((x) => x.id)) + 1);
              setStatus({ source: 'numeri.json imported.' });
            }}
          />
        </label>
        <span className="status">{status ? t(status.source, status.vars) : ''}</span>
      </div>
      <p className="summary">
{data && rally
          ? t(
              'Rally {n} of {total} · identities created: {identities} · rallies with assignments: {assignedRallies} · labels assigned here: {labels}',
              {
                n: rallyIdx + 1,
                total: data.rallies.length,
                identities: identities.length,
                assignedRallies: Object.keys(assignments).length,
                labels: Object.keys(assignedHere).length,
              },
            )
          : t('No data loaded.')}
      </p>
      <div className="cards">
        {rally?.pl.map((player) => {
          const assigned = assignedHere[player.id];
          const idn = identities.find((x) => x.id === assigned);
          const cs = crops[player.id] || [];
          const sug = suggestions[player.id];
          const { draft, sel } = effectiveDraft(player);
          const setDraft = (patch: Draft) =>
            setDrafts((d) => ({ ...d, [player.id]: { ...d[player.id], ...patch } }));
          return (
            <div key={player.id} className={`card ${player.team}`}>
              <h3>
                {player.id} <span className="done">{idn ? `✓ ${identityLabel(idn, t)}` : ''}</span>
              </h3>
              <div className="crops">
                {cs.length > 0 ? (
                  cs.map((c, i) => (
                    <figure key={i}>
                      <img src={c.url} alt={t('{player} crop at t={time}s', { player: player.id, time: c.t.toFixed(1) })} />
                      <figcaption>t={c.t.toFixed(1)}s</figcaption>
                    </figure>
                  ))
                ) : (
                  <p className="hint">{t('No crops yet: press “Generate crops”.')}</p>
                )}
              </div>
              <div className="suggest">
{sug
                  ? t('Suggested: {identity} (distance {distance}) — check the crops.', {
                      identity: identityLabel(sug.identity, t),
                      distance: sug.distance.toFixed(2),
                    })
                  : ''}
              </div>
              <div className="row">
                <select value={sel} onChange={(e) => setDraft({ sel: e.target.value })}>
                  <option value="">{t('— new identity —')}</option>
                  {identities
                    .filter((x) => x.team === player.team)
                    .map((x) => (
                      <option key={x.id} value={x.id}>
                        {identityLabel(x, t)}
                      </option>
                    ))}
                </select>
              </div>
              <div className="row">
                <input
                  type="number"
                  min={1}
                  max={99}
                  placeholder={t('no.')}
                  value={draft.num ?? (idn?.number ?? '')}
                  onChange={(e) => setDraft({ num: e.target.value })}
                />
                <input
                  type="text"
                  placeholder={t('name (optional)')}
                  value={draft.name ?? (idn?.name || '')}
                  onChange={(e) => setDraft({ name: e.target.value })}
                />
                <button className="primary" onClick={() => confirm(player)}>
                  {t('Confirm')}
                </button>
              </div>
            </div>
          );
        })}
      </div>
      <video ref={videoRef} muted playsInline preload="auto" />
    </section>
  );
}
