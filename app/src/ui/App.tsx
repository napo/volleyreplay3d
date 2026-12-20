import { useEffect, useState } from 'react';
import { platform } from '../platform/platform';
import type { StepId } from '../core/project';
import {
  NEW_MATCH_STORAGE_KEY,
  formatBytes,
  formatDuration,
  parseSavedProject,
  starterConfig,
  titleFromFilename,
  type NewMatchProject,
} from '../core/newMatch';
import Calibration from './Calibration';
import Rallies from './Rallies';
import Numbers from './Numbers';
import Replay from './Replay';
import Processing from './Processing';
import Publish from './Publish';
import { computeFlow, type FlowPresence } from '../core/flow';
import { idbGet } from '../platform/modelStore';
import { LanguagePicker, useI18n } from './i18n';

// One interface for web and desktop. Phase 1: calibration, rallies and
// numbers screens inside the app, reading/writing the same files as the
// single-file tools. 3D replay lands in phase 2, desktop processing in
// phase 3 (see APP.md).
// W1 (WEB.md): guided "New match" start on the Projects screen. The picked
// video File lives in App state and is shared with Calibration and Rallies,
// so the user picks it once; only its metadata persists in localStorage.
// All user-visible strings go through t() (English source, Italian
// dictionary in core/i18nItApp.ts); flow labels/hints come from
// core/flow.ts in English and are translated here at render time.

const SCREENS = [
  { id: 'projects', title: 'Projects' },
  { id: 'calibration', title: 'Calibration' },
  { id: 'processing', title: 'Processing' },
  { id: 'rallies', title: 'Rallies' },
  { id: 'numbers', title: 'Jersey numbers' },
  { id: 'replay', title: '3D replay' },
  { id: 'publish', title: 'Publish' },
] as const;

type ScreenId = (typeof SCREENS)[number]['id'];

export default function App() {
  const { t } = useI18n();
  const [screen, setScreen] = useState<ScreenId>('projects');
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [presence, setPresence] = useState<FlowPresence>({
    projectSaved: false, videoLoaded: false, calibration: false,
    rallies: false, ballCandidates: false, playerDetections: false,
    reconstruction: false,
  });
  // W6 friend flow: read saved-step presence from browser storage so
  // the checklist is truthful after a reload (video re-pick included).
  useEffect(() => {
    let alive = true;
    const has = (key: string) => {
      try { return localStorage.getItem(key) !== null; } catch { return false; }
    };
    const ralliesSaved = (() => {
      try {
        const r = JSON.parse(localStorage.getItem('vr3d-rallies') || 'null');
        return Array.isArray(r?.rows) && r.rows.some((row: any) => row.start !== null);
      } catch { return false; }
    })();
    Promise.all([
      idbGet('vr3d-players').catch(() => null),
      idbGet('vr3d-reconstruction').catch(() => null),
    ]).then(([players, reconstruction]) => {
      if (!alive) return;
      setPresence({
        projectSaved: has(NEW_MATCH_STORAGE_KEY),
        videoLoaded: videoFile !== null,
        calibration: has('vr3d-calib'),
        rallies: ralliesSaved,
        ballCandidates: has('vr3d-ball-candidates'),
        playerDetections: players !== null,
        reconstruction: reconstruction !== null,
      });
    });
    return () => { alive = false; };
  }, [screen, videoFile]);
  const flow = computeFlow(presence);
  return (
    <div className="layout">
      <aside>
        <h1>VolleyReplay3D</h1>
        <LanguagePicker />
        <p className="shell-note">
          {platform.kind === 'desktop'
            ? t('Desktop app · local-first, videos never leave this computer')
            : t('Web app · local-first, videos never leave this computer')}
        </p>
        <nav>
          {SCREENS.map((s) => (
            <button key={s.id} aria-pressed={screen === s.id} onClick={() => setScreen(s.id)}>
              {t(s.title)}
            </button>
          ))}
        </nav>
        <div className="flow-checklist">
          <h2>{t('Your match, step by step')}</h2>
          <ol>
            {flow.steps.map((step) => (
              <li key={step.id} className={step.done ? 'done' : step === flow.next ? 'next' : ''}>
                <button onClick={() => setScreen(step.screen as ScreenId)}>
                  {step.done ? '✓ ' : step === flow.next ? '→ ' : '· '}
                  {t(step.label)}
                </button>
              </li>
            ))}
          </ol>
          {flow.next && <p className="flow-hint">{t('Next: {hint}', { hint: t(flow.next.hint) })}</p>}
        </div>
      </aside>
      <main>
        {screen === 'projects' && (
          <Projects
            videoFile={videoFile}
            onVideoFile={setVideoFile}
            goTo={(id) => setScreen(id)}
          />
        )}
        {screen === 'calibration' && <Calibration videoFile={videoFile} />}
        {screen === 'processing' && <Processing videoFile={videoFile} />}
        {screen === 'rallies' && <Rallies videoFile={videoFile} />}
        {screen === 'numbers' && <Numbers />}
        {screen === 'replay' && <Replay videoFile={videoFile} onVideoFile={setVideoFile} />}
        {screen === 'publish' && <Publish videoFile={videoFile} />}
      </main>
    </div>
  );
}

function loadSavedProject(): NewMatchProject | null {
  try {
    return parseSavedProject(localStorage.getItem(NEW_MATCH_STORAGE_KEY));
  } catch {
    return null;
  }
}

function Projects({
  videoFile,
  onVideoFile,
  goTo,
}: {
  videoFile: File | null;
  onVideoFile: (file: File | null) => void;
  goTo: (id: ScreenId) => void;
}) {
  const { t } = useI18n();
  const [project, setProject] = useState<NewMatchProject | null>(loadSavedProject);
  const [probing, setProbing] = useState(false);
  // Error state holds the English source string; rendering through t()
  // retranslates it when the language switches.
  const [error, setError] = useState('');

  // Persist metadata only — never the video bytes.
  useEffect(() => {
    try {
      if (project) localStorage.setItem(NEW_MATCH_STORAGE_KEY, JSON.stringify(project));
      else localStorage.removeItem(NEW_MATCH_STORAGE_KEY);
    } catch {
      /* storage may be unavailable; the session still works */
    }
  }, [project]);

  const config = project ? starterConfig(project) : null;
  const needsRepik = project !== null && videoFile === null;

  function onPick(file: File) {
    setError('');
    setProbing(true);
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;
    const cleanup = () => URL.revokeObjectURL(url);
    video.addEventListener('loadedmetadata', () => {
      const duration = isFinite(video.duration) ? video.duration : null;
      setProject((prev) => ({
        // Keep an edited title when the same video is re-picked.
        title:
          prev && prev.videoName === file.name && prev.videoSize === file.size
            ? prev.title
            : titleFromFilename(file.name),
        videoName: file.name,
        videoSize: file.size,
        videoType: file.type,
        duration,
        width: video.videoWidth || null,
        height: video.videoHeight || null,
        savedAt: new Date().toISOString(),
      }));
      onVideoFile(file);
      setProbing(false);
      if (duration === null)
        setError(
          'The browser could not read this video’s duration, so no starter config.json can be generated yet. Calibration and rally marking can still be tried.',
        );
      cleanup();
    });
    video.addEventListener('error', () => {
      setProbing(false);
      setError(
        'This browser cannot decode that video. Use a browser-decodable format such as MP4 (H.264) or WebM — most phone recordings are fine, exotic codecs are not.',
      );
      cleanup();
    });
    video.src = url;
  }

  function downloadConfig() {
    if (!config) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify(config, null, 1) + '\n'], { type: 'application/json' }),
    );
    a.download = 'config.json';
    a.click();
    URL.revokeObjectURL(a.href);
  }

  return (
    <section className="projects">
      <h2>{t('New match')}</h2>
      <p>
        {t(
          'Turn one fixed-camera match video into a 3D replay. Nothing to install, and the video never leaves this computer: everything runs in your browser, and the file is not uploaded anywhere.',
        )}
      </p>
      <ol className="flow">
        <li>
          <b>{t('Pick your video below — once.')}</b>{' '}
          {t('Calibration and rally marking reuse it, so you do not pick it again on every screen.')}
        </li>
        <li>
          <b>{t('Calibrate the court.')}</b>{' '}
          {t('Click the known court points on a frame from your video, then download calib.json.')}
        </li>
        <li>
          <b>{t('Mark the rallies.')}</b> {t('Later, confirm the jersey numbers.')}
        </li>
        <li>
          <b>{t('Download the starter config.json.')}</b>{' '}
          {t('Keep it with calib.json and rallies.csv in one folder, next to the video.')}
        </li>
      </ol>
      <div className="limits">
        <h3>{t('Honest limits — read before you start')}</h3>
        <ul>
          <li>
            <b>{t('One fixed camera.')}</b>{' '}
            {t('The camera must not move during the match; a phone on a tripod behind the court works, a panning broadcast does not.')}
          </li>
          <li>
            <b>{t('Processing is slow.')}</b>{' '}
            {t('Everything runs in your browser, well under real time (player detection is the slowest step). Start with one rally or a short segment, not a whole set; progress and cancel are always shown, and finished steps stay saved after a reload.')}
          </li>
          <li>
            <b>{t('Browser-decodable formats only.')}</b>{' '}
            {t('Only videos your browser can decode (MP4/H.264, WebM). Most phone recordings are fine.')}
          </li>
          <li>
            <b>{t('Observed vs estimated.')}</b>{' '}
            {t('The 3D result distinguishes what was actually detected from what was reconstructed between detections, with a quality percentage per rally. Touch types and statistics evaluations are inferred and can be wrong; blocks are often missed.')}
          </li>
          <li>
            <b>{t('Jersey numbers are not read automatically.')}</b>{' '}
            {t('Confirm them yourself on the Jersey numbers screen, or exports use declared placeholder numbers.')}
          </li>
          <li>
            <b>{t('Your video stays here.')}</b>{' '}
            {t('Nothing is uploaded. After a reload you pick the same file again — the project, calibration, rallies and results are remembered, the video bytes are not stored.')}
          </li>
        </ul>
      </div>

      <div className="pick">
        <label>
          {needsRepik
            ? t('Pick the same video again')
            : project
              ? t('Pick a different video')
              : t('Your match video')}{' '}
          <input
            type="file"
            accept="video/*,.mp4,.webm,.mov"
            onChange={(e) => e.target.files?.[0] && onPick(e.target.files[0])}
          />
        </label>
        {probing && <span>{t('Reading video…')}</span>}
      </div>
      {error && <p className="error">{t(error)}</p>}

      {project && (
        <div className="project-card">
          <h3>{needsRepik ? t('Saved project — video needed again') : t('Your project')}</h3>
          {needsRepik && (
            <p>
              {t(
                'This browser remembers the project below, but not the video itself (by design: the video never leaves your computer, and it is too big to store here). Pick {name} again above to continue where you left off.',
                { name: project.videoName },
              )}
            </p>
          )}
          <dl>
            <dt>{t('Title')}</dt>
            <dd>
              <input
                type="text"
                value={project.title}
                aria-label={t('Project title')}
                onChange={(e) =>
                  setProject({ ...project, title: e.target.value, savedAt: new Date().toISOString() })
                }
              />
            </dd>
            <dt>{t('Video')}</dt>
            <dd>
              {videoFile
                ? t('{name} · {size} · loaded in this session ✓', {
                    name: project.videoName,
                    size: formatBytes(project.videoSize),
                  })
                : t('{name} · {size} · not loaded in this session', {
                    name: project.videoName,
                    size: formatBytes(project.videoSize),
                  })}
            </dd>
            <dt>{t('Duration')}</dt>
            <dd>{t(formatDuration(project.duration))}</dd>
            <dt>{t('Dimensions')}</dt>
            <dd>
              {project.width && project.height
                ? `${project.width}×${project.height}`
                : t('unknown')}
            </dd>
          </dl>
          <div className="actions">
            <button disabled={!videoFile} onClick={() => goTo('calibration')}>
              {t('1 · Calibrate on this video')}
            </button>
            <button disabled={!videoFile} onClick={() => goTo('rallies')}>
              {t('2 · Mark rallies')}
            </button>
            <button disabled={!config} onClick={downloadConfig}>
              {t('Download starter config.json')}
            </button>
            <button
              onClick={() => {
                setProject(null);
                onVideoFile(null);
                setError('');
              }}
            >
              {t('Forget saved project')}
            </button>
          </div>
          {config ? (
            <>
              <p>
                {t(
                  'The starter config.json covers the whole file (offset 0, from 0 to {duration}), with default Red/Blue teams. Put it in a folder with the video, calib.json and rallies.csv:',
                  { duration: t(formatDuration(project.duration)) },
                )}
              </p>
              <pre>{JSON.stringify(config, null, 1)}</pre>
            </>
          ) : (
            <p className="warn">
              {t(
                'No starter config.json yet: the video duration is unknown, and the pipeline needs a real end time rather than a guessed one.',
              )}
            </p>
          )}
        </div>
      )}

      <h3>{t('Existing match folder')}</h3>
      <p>
        {t(
          'A match is also a folder like partite/demo: config.json, calib.json, rallies.csv, numeri.json, work/, out/. The Python pipeline stays available as an alternative engine; the app drives the same files.',
        )}
      </p>
    </section>
  );
}

export type { StepId };
