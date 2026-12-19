import { useState } from 'react';
import { platform } from '../platform/platform';
import type { StepId } from '../core/project';
import Calibration from './Calibration';
import Rallies from './Rallies';
import Numbers from './Numbers';
import Replay from './Replay';
import Processing from './Processing';

// One interface for web and desktop. Phase 1: calibration, rallies and
// numbers screens inside the app, reading/writing the same files as the
// single-file tools. 3D replay lands in phase 2, desktop processing in
// phase 3 (see APP.md).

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
        {screen === 'projects' && <Projects />}
        {screen === 'calibration' && <Calibration />}
        {screen === 'processing' && <Processing />}
        {screen === 'rallies' && <Rallies />}
        {screen === 'numbers' && <Numbers />}
        {screen === 'replay' && <Replay />}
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

function Projects() {
  return (
    <section>
      <h2>Projects</h2>
      <p>
        A match is a folder like <code>partite/demo</code>: <code>config.json</code>,{' '}
        <code>calib.json</code>, <code>rallies.csv</code>, <code>numeri.json</code>,{' '}
        <code>work/</code>, <code>out/</code>. The Python pipeline stays available as an
        alternative engine; the app drives the same files.
      </p>
      <p>Open an existing match folder or start a new one from a fixed-camera video (1280×720).</p>
    </section>
  );
}


export type { StepId };
