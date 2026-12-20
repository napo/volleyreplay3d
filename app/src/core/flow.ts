// Guided friend flow (W6): what is done, what is next, in plain
// language. Pure module — the UI feeds it presence flags read from
// browser storage, so the checklist survives reloads. The video file
// itself is never persisted (by design); after a reload the flow says
// to pick the same file again instead of pretending it is loaded.

export interface FlowPresence {
  /** Project metadata saved (a video was picked at some point). */
  projectSaved: boolean;
  /** Video File loaded in this session. */
  videoLoaded: boolean;
  calibration: boolean;
  rallies: boolean;
  ballCandidates: boolean;
  playerDetections: boolean;
  reconstruction: boolean;
}

export interface FlowStep {
  id: 'video' | 'calibration' | 'rallies' | 'ball' | 'players' | 'reconstruction' | 'publish';
  label: string;
  screen: string;
  done: boolean;
  /** Plain-language hint shown for the next step (and blockers). */
  hint: string;
}

export function computeFlow(p: FlowPresence): { steps: FlowStep[]; next: FlowStep | null } {
  const steps: FlowStep[] = [
    {
      id: 'video',
      label: 'Pick your match video',
      screen: 'projects',
      done: p.videoLoaded,
      hint: p.projectSaved
        ? 'Pick the same video file again — the browser remembers the project, not the video itself.'
        : 'One fixed-camera video your browser can play (MP4/H.264 or WebM). It never leaves this computer.',
    },
    {
      id: 'calibration',
      label: 'Calibrate the court',
      screen: 'calibration',
      done: p.calibration,
      hint: 'Click the known court points on a frame from your video. Without this, positions cannot be measured.',
    },
    {
      id: 'rallies',
      label: 'Mark the rallies',
      screen: 'rallies',
      done: p.rallies,
      hint: 'Mark each rally start/end and winner. The score you mark is the ground truth for everything after.',
    },
    {
      id: 'ball',
      label: 'Find ball candidates',
      screen: 'processing',
      done: p.ballCandidates,
      hint: 'Runs in your browser on a segment. Well under real time — start with one rally, not a whole set.',
    },
    {
      id: 'players',
      label: 'Detect the players',
      screen: 'processing',
      done: p.playerDetections,
      hint: 'Needs the 36 MB YOLOX model once (licence shown, your click). If the download is blocked, the app guides you to save and pick the file.',
    },
    {
      id: 'reconstruction',
      label: 'Reconstruct the rallies',
      screen: 'processing',
      done: p.reconstruction,
      hint: 'Joins ball, players, calibration and rallies into the 3D result, with observed/estimated/lost quality per rally.',
    },
    {
      id: 'publish',
      label: 'Replay + export DVW',
      screen: 'publish',
      done: false,
      hint: 'Watch the synced 3D replay, download data.json, or export a .dvw scout for OpenVolleyScout (video + DVW).',
    },
  ];
  const next = steps.find((s) => !s.done) ?? null;
  return { steps, next };
}

/** Plain-language version of the failures a friend can actually hit. */
export function plainError(message: string): string {
  const m = message.toLowerCase();
  if (m.includes('quota') || m.includes('storage') || m.includes('indexeddb'))
    return 'The browser ran out of storage for this site. Download data.json now, then free space (shorter segments store much less) and try again.';
  if (m.includes('cors') || m.includes('failed to fetch') || m.includes('network'))
    return 'The model download was blocked by the browser (the official file sends no CORS headers). Use the guided route: open the official link, save yolox_s.onnx, then pick it here — it is verified and cached.';
  if (m.includes('decode') || m.includes('codec') || m.includes('cannot play'))
    return 'This browser cannot decode that video. Use MP4 (H.264) or WebM — most phone recordings are fine, exotic codecs are not.';
  if (m.includes('no calibration'))
    return 'No calibration saved yet. Go to Calibration and click the court points first — positions cannot be measured without it.';
  if (m.includes('no marked rallies'))
    return 'No rallies marked yet. Go to Rallies and mark at least one rally (start, end, winner) first.';
  if (m.includes('no ball candidates'))
    return 'No ball candidates saved yet. Run “Find ball candidates” on a segment first.';
  if (m.includes('no player detections'))
    return 'No player detections saved yet. Run “Detect persons” on the same segment first.';
  if (m.includes('barely overlap'))
    return 'Ball and player results cover different segments. Run both on the same segment, then reconstruct.';
  if (m.includes('cancel'))
    return 'Cancelled. Nothing was lost — saved steps stay saved, and you can run this again.';
  return message;
}
