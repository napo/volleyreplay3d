// Optional per-rally clip export in the browser (W5).
//
// There is no ffmpeg here: a clip is cut by playing the rally window
// from the source video into a canvas and recording that canvas with
// MediaRecorder. That means realtime (a 20 s rally takes 20 s), no
// audio, and the container is whatever the browser records (WebM on
// Chrome/Firefox, MP4 on Safari where supported). When MediaRecorder
// or canvas capture is missing, this fails honestly and the replay
// keeps working without clips — the synced source video is the main
// path, clips are a convenience.

export interface ClipResult {
  blob: Blob;
  ext: string;
  mimeType: string;
}

const MIME_CANDIDATES = [
  'video/webm;codecs=vp9',
  'video/webm;codecs=vp8',
  'video/webm',
  'video/mp4',
];

export function clipSupport(): { ok: boolean; mimeType: string | null; reason?: string } {
  if (typeof MediaRecorder === 'undefined')
    return { ok: false, mimeType: null, reason: 'This browser has no MediaRecorder, so rally clips cannot be cut here. The synced replay still works.' };
  const mimeType = MIME_CANDIDATES.find((m) => MediaRecorder.isTypeSupported(m)) ?? null;
  if (!mimeType)
    return { ok: false, mimeType: null, reason: 'This browser cannot record WebM or MP4 video, so rally clips cannot be cut here. The synced replay still works.' };
  return { ok: true, mimeType };
}

function seek(video: HTMLVideoElement, t: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const done = () => { cleanup(); resolve(); };
    const fail = () => { cleanup(); reject(new Error('The browser could not seek in this video.')); };
    const cleanup = () => {
      video.removeEventListener('seeked', done);
      video.removeEventListener('error', fail);
    };
    video.addEventListener('seeked', done);
    video.addEventListener('error', fail);
    video.currentTime = t;
  });
}

/**
 * Record [start, end] seconds of `file` into a downloadable clip.
 * Realtime by construction; onProgress reports 0..1; abort via signal.
 */
export async function cutRallyClip(
  file: File,
  start: number,
  end: number,
  opts: { onProgress?: (frac: number) => void; signal?: AbortSignal } = {},
): Promise<ClipResult> {
  const support = clipSupport();
  if (!support.ok || !support.mimeType) throw new Error(support.reason);
  if (!(end > start)) throw new Error('Empty rally window: nothing to cut.');

  const url = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.src = url;
  try {
    await new Promise<void>((resolve, reject) => {
      video.addEventListener('loadedmetadata', () => resolve(), { once: true });
      video.addEventListener('error', () =>
        reject(new Error('This browser cannot decode that video, so no clip can be cut.')), { once: true });
    });
    const width = video.videoWidth || 854;
    const height = video.videoHeight || 480;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx || typeof canvas.captureStream !== 'function')
      throw new Error('Canvas capture is not available in this browser, so rally clips cannot be cut here.');
    const stream = canvas.captureStream(30);
    const recorder = new MediaRecorder(stream, { mimeType: support.mimeType });
    const chunks: Blob[] = [];
    recorder.addEventListener('dataavailable', (e) => { if (e.data.size) chunks.push(e.data); });
    const stopped = new Promise<void>((resolve) =>
      recorder.addEventListener('stop', () => resolve(), { once: true }));

    await seek(video, start);
    ctx.drawImage(video, 0, 0, width, height);
    recorder.start(250);
    await video.play();
    await new Promise<void>((resolve, reject) => {
      let raf = 0;
      const onAbort = () => {
        cancelAnimationFrame(raf);
        video.pause();
        if (recorder.state !== 'inactive') recorder.stop();
        reject(new Error('Clip export cancelled.'));
      };
      opts.signal?.addEventListener('abort', onAbort, { once: true });
      const tick = () => {
        if (opts.signal?.aborted) {
          cancelAnimationFrame(raf);
          video.pause();
          recorder.stop();
          reject(new Error('Clip export cancelled.'));
          return;
        }
        ctx.drawImage(video, 0, 0, width, height);
        opts.onProgress?.(Math.min(1, (video.currentTime - start) / (end - start)));
        if (video.currentTime >= end || video.ended) {
          video.pause();
          recorder.stop();
          resolve();
          return;
        }
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    });
    await stopped;
    const blob = new Blob(chunks, { type: support.mimeType });
    if (!blob.size) throw new Error('The recorder produced an empty clip; nothing was saved.');
    return { blob, ext: support.mimeType.includes('mp4') ? 'mp4' : 'webm', mimeType: support.mimeType };
  } finally {
    video.pause();
    video.removeAttribute('src');
    URL.revokeObjectURL(url);
  }
}
