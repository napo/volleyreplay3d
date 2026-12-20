// Frame engine (WEB.md W2): extract frames from a picked video file in
// the browser — no ffmpeg, no server, the video never leaves the
// machine. Frames come from a <video> element seeked to each requested
// time and drawn to a canvas; each frame is converted from canvas RGBA
// to BGR24, the byte order the ball module (core/ball.ts) and the
// Python pipeline use, so candidate records stay identical.
//
// Honest limits: only browser-decodable codecs work (MP4/H.264, WebM);
// seeking is the slow part, so a whole set takes much longer than the
// desktop pipeline. Callers get progress + cancel and should process a
// segment, not blindly the whole file.

export interface VideoInfo {
  duration: number;
  width: number;
  height: number;
}

export interface FrameBatch {
  /** BGR24 frames, in the order of the requested times. */
  frames: Uint8Array[];
  width: number;
  height: number;
  info: VideoInfo;
}

export interface ExtractOptions {
  /** Called after each frame: done count, total count. */
  onProgress?: (done: number, total: number) => void;
  /** AbortSignal to cancel between frames. */
  signal?: AbortSignal;
}

const CODEC_ERROR =
  'This browser cannot decode that video. Use a browser-decodable format ' +
  'such as MP4 (H.264) or WebM — most phone recordings are fine, exotic ' +
  'codecs are not.';

function openVideo(file: File): Promise<{ video: HTMLVideoElement; url: string; info: VideoInfo }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.preload = 'auto';
    video.muted = true;
    video.playsInline = true;
    video.addEventListener(
      'loadedmetadata',
      () => {
        if (!video.videoWidth || !video.videoHeight) {
          URL.revokeObjectURL(url);
          reject(new Error(CODEC_ERROR));
          return;
        }
        resolve({
          video,
          url,
          info: {
            duration: isFinite(video.duration) ? video.duration : 0,
            width: video.videoWidth,
            height: video.videoHeight,
          },
        });
      },
      { once: true },
    );
    video.addEventListener(
      'error',
      () => {
        URL.revokeObjectURL(url);
        reject(new Error(CODEC_ERROR));
      },
      { once: true },
    );
    video.src = url;
  });
}

function seekTo(video: HTMLVideoElement, time: number): Promise<void> {
  return new Promise((resolve, reject) => {
    if (Math.abs(video.currentTime - time) < 1e-4 && video.readyState >= 2) {
      resolve();
      return;
    }
    const onSeeked = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(new Error(CODEC_ERROR));
    };
    const cleanup = () => {
      video.removeEventListener('seeked', onSeeked);
      video.removeEventListener('error', onError);
    };
    video.addEventListener('seeked', onSeeked);
    video.addEventListener('error', onError);
    video.currentTime = time;
  });
}

/**
 * Extract BGR24 frames at the requested times (seconds in the file).
 * Times are clamped into the video. Frames are returned in request
 * order; processing them streaming is the caller's job for long
 * segments (see extractFrameStream).
 */
export async function extractFrames(
  file: File,
  times: number[],
  options: ExtractOptions = {},
): Promise<FrameBatch> {
  const frames: Uint8Array[] = [];
  let info: VideoInfo | null = null;
  let width = 0;
  let height = 0;
  for await (const item of extractFrameStream(file, times, options)) {
    frames.push(item.frame);
    info = item.info;
    width = item.width;
    height = item.height;
  }
  if (!info) throw new Error('No frames requested.');
  return { frames, width, height, info };
}

/**
 * Streaming variant: yields one BGR24 frame at a time so a long
 * segment never holds all frames in memory. The consumer may be async
 * (yield to the UI, run detection) between frames.
 */
export async function* extractFrameStream(
  file: File,
  times: number[],
  options: ExtractOptions = {},
): AsyncGenerator<{ time: number; frame: Uint8Array; width: number; height: number; info: VideoInfo }> {
  const { video, url, info } = await openVideo(file);
  try {
    const canvas = document.createElement('canvas');
    canvas.width = info.width;
    canvas.height = info.height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Canvas 2D is not available in this browser.');
    const maxTime = Math.max(0, info.duration - 0.001);
    let done = 0;
    for (const requested of times) {
      if (options.signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
      const time = Math.min(maxTime, Math.max(0, requested));
      await seekTo(video, time);
      ctx.drawImage(video, 0, 0, info.width, info.height);
      const rgba = ctx.getImageData(0, 0, info.width, info.height).data;
      // RGBA -> BGR24 (alpha dropped), the pipeline's byte order.
      const frame = new Uint8Array(info.width * info.height * 3);
      for (let i = 0, j = 0; i < rgba.length; i += 4, j += 3) {
        frame[j] = rgba[i + 2];
        frame[j + 1] = rgba[i + 1];
        frame[j + 2] = rgba[i];
      }
      done++;
      options.onProgress?.(done, times.length);
      yield { time, frame, width: info.width, height: info.height, info };
    }
  } finally {
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
  }
}

/** Probe duration/dimensions without extracting frames. */
export async function probeVideoFile(file: File): Promise<VideoInfo> {
  const { video, url, info } = await openVideo(file);
  video.removeAttribute('src');
  video.load();
  URL.revokeObjectURL(url);
  return info;
}
