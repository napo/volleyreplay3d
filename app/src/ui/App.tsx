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

// One interface for web and desktop. Phase 1: calibration, rallies and
// numbers screens inside the app, reading/writing the same files as the
// single-file tools. 3D replay lands in phase 2, desktop processing in
// phase 3 (see APP.md).
// W1 (WEB.md): guided "New match" start on the Projects screen. The picked
// video File lives in App state and is shared with Calibration and Rallies,
// so the user picks it once; only its metadata persists in localStorage.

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
  const [screen, setScreen] = useState<ScreenId>('projects');
  const [videoFile, setVideoFile] = useState<File | null>(null);
  return (
    <div className="layout">
      <aside>
        <h1>VolleyReplay3D</h1>
        <p className="shell-note">
          {platform.kind === 'desktop' ? 'Desktop app' : 'Web app'} · local-first, videos never leave this computer
        </p>
        <nav>
          {SCREENS.map((s) => (
            <button key={s.id} aria-pressed={screen === s.id} onClick={() => setScreen(s.id)}>
              {s.title}
            </button>
          ))}
        </nav>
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
        {screen === 'publish' && (
          <section>
            <h2>{SCREENS.find((s) => s.id === screen)?.title}</h2>
            <p>
              This screen lands in the next phase (see APP.md).
            </p>
          </section>
        )}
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
  const [project, setProject] = useState<NewMatchProject | null>(loadSavedProject);
  const [probing, setProbing] = useState(false);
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
      <h2>New match</h2>
      <p>
        Turn one fixed-camera match video into a 3D replay. Nothing to install, and the video
        never leaves this computer: everything runs in your browser, and the file is not uploaded
        anywhere.
      </p>
      <ol className="flow">
        <li>
          <b>Pick your video</b> below — once. Calibration and rally marking reuse it, so you do
          not pick it again on every screen.
        </li>
        <li>
          <b>Calibrate:</b> click the known court points on a frame from your video, then download{' '}
          <code>calib.json</code>.
        </li>
        <li>
          <b>Mark the rallies</b> and, later, confirm the jersey numbers.
        </li>
        <li>
          <b>Download the starter <code>config.json</code></b> and keep it with{' '}
          <code>calib.json</code> and <code>rallies.csv</code> in one folder, next to the video.
        </li>
      </ol>
      <p className="warn">
        Honest limits, today: calibration, rally marking, jersey numbers, ball
        candidates, player detection and reconstruction all run in your browser
        (W2-W4 in WEB.md), and the result opens in the 3D replay — but processing
        is well under real time, so work on segments, not a whole set at once.
        The 3D replay plays synced with your own video file (W5); optional
        per-rally clips can be cut in the browser. Only videos your browser can decode
        work here (MP4/H.264, WebM).
      </p>

      <div className="pick">
        <label>
          {needsRepik ? 'Pick the same video again ' : project ? 'Pick a different video ' : 'Your match video '}
          <input
            type="file"
            accept="video/*,.mp4,.webm,.mov"
            onChange={(e) => e.target.files?.[0] && onPick(e.target.files[0])}
          />
        </label>
        {probing && <span>Reading video…</span>}
      </div>
      {error && <p className="error">{error}</p>}

      {project && (
        <div className="project-card">
          <h3>{needsRepik ? 'Saved project — video needed again' : 'Your project'}</h3>
          {needsRepik && (
            <p>
              This browser remembers the project below, but not the video itself (by design: the
              video never leaves your computer, and it is too big to store here). Pick{' '}
              <code>{project.videoName}</code> again above to continue where you left off.
            </p>
          )}
          <dl>
            <dt>Title</dt>
            <dd>
              <input
                type="text"
                value={project.title}
                aria-label="Project title"
                onChange={(e) =>
                  setProject({ ...project, title: e.target.value, savedAt: new Date().toISOString() })
                }
              />
            </dd>
            <dt>Video</dt>
            <dd>
              <code>{project.videoName}</code> · {formatBytes(project.videoSize)}
              {videoFile ? ' · loaded in this session ✓' : ' · not loaded in this session'}
            </dd>
            <dt>Duration</dt>
            <dd>{formatDuration(project.duration)}</dd>
            <dt>Dimensions</dt>
            <dd>
              {project.width && project.height ? `${project.width}×${project.height}` : 'unknown'}
            </dd>
          </dl>
          <div className="actions">
            <button disabled={!videoFile} onClick={() => goTo('calibration')}>
              1 · Calibrate on this video
            </button>
            <button disabled={!videoFile} onClick={() => goTo('rallies')}>
              2 · Mark rallies
            </button>
            <button disabled={!config} onClick={downloadConfig}>
              Download starter config.json
            </button>
            <button
              onClick={() => {
                setProject(null);
                onVideoFile(null);
                setError('');
              }}
            >
              Forget saved project
            </button>
          </div>
          {config ? (
            <>
              <p>
                The starter <code>config.json</code> covers the whole file (offset 0, from 0 to{' '}
                {formatDuration(project.duration)}), with default Red/Blue teams. Put it in a
                folder with the video, <code>calib.json</code> and <code>rallies.csv</code>:
              </p>
              <pre>{JSON.stringify(config, null, 1)}</pre>
            </>
          ) : (
            <p className="warn">
              No starter <code>config.json</code> yet: the video duration is unknown, and the
              pipeline needs a real end time rather than a guessed one.
            </p>
          )}
        </div>
      )}

      <h3>Existing match folder</h3>
      <p>
        A match is also a folder like <code>partite/demo</code>: <code>config.json</code>,{' '}
        <code>calib.json</code>, <code>rallies.csv</code>, <code>numeri.json</code>,{' '}
        <code>work/</code>, <code>out/</code>. The Python pipeline stays available as an
        alternative engine; the app drives the same files.
      </p>
    </section>
  );
}

export type { StepId };
