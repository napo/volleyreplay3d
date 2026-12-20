// YOLOX inference in the browser (WEB.md W3 / DETECTION.md D5) via
// onnxruntime-web, WASM execution provider. GitHub Pages sends no
// COOP/COEP headers, so coi-serviceworker (vendored, loaded in
// index.html) adds them via a service worker: after one automatic
// reload the page is cross-origin isolated, SharedArrayBuffer exists
// and WASM threads can run. Without isolation (first visit, private
// mode, unsupported browser) it honestly falls back to 1 thread.
// Actual thread count is surfaced in the UI and measured in WEB.md.
//
// The .wasm runtime file is imported as a Vite asset so it is served
// next to the app on Pages; nothing is fetched from a CDN.

import * as ort from 'onnxruntime-web/wasm';
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import mjsUrl from 'onnxruntime-web/ort-wasm-simd-threaded.mjs?url';
import {
  detectFromTiles,
  frameTiles,
  threadInfo,
  tileTensor,
  TILE,
  type Detection,
  type ThreadInfo,
} from '../core/detect';

export type { ThreadInfo };

/** Current isolation/thread state, for honest UI reporting. */
export function currentThreadInfo(): ThreadInfo {
  return threadInfo(
    typeof crossOriginIsolated !== 'undefined' && crossOriginIsolated,
    typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 1 : 1,
  );
}

let sessionPromise: Promise<ort.InferenceSession> | null = null;
let sessionModelBytes = 0;



/** Create (or reuse) the inference session from verified model bytes. */
export function loadSession(modelBytes: ArrayBuffer): Promise<ort.InferenceSession> {
  if (sessionPromise && sessionModelBytes === modelBytes.byteLength) return sessionPromise;
  sessionModelBytes = modelBytes.byteLength;
  ort.env.wasm.wasmPaths = { mjs: mjsUrl, wasm: wasmUrl };
  ort.env.wasm.numThreads = currentThreadInfo().threads;
  sessionPromise = ort.InferenceSession.create(modelBytes, {
    executionProviders: ['wasm'],
    graphOptimizationLevel: 'all',
  }).catch((e) => {
    sessionPromise = null;
    throw new Error(
      `Could not start the detection model in this browser: ${String(e)}. ` +
        'A recent Chrome/Edge/Firefox/Safari with WebAssembly SIMD is needed.',
    );
  });
  return sessionPromise;
}

/**
 * Detect persons in one BGR24 frame: tile, infer per tile, decode+NMS
 * with the pure core. Confidence 0.2, as pipeline step 5.
 */
export async function detectPersonsInFrame(
  session: ort.InferenceSession,
  frame: Uint8Array,
  width: number,
  height: number,
  tiles: [number, number][] = frameTiles(width, height),
  conf = 0.2,
): Promise<Detection[]> {
  const inputName = session.inputNames[0];
  const outputs: Float32Array[] = [];
  for (const tile of tiles) {
    const tensor = new ort.Tensor('float32', tileTensor(frame, width, height, tile), [
      1,
      3,
      TILE,
      TILE,
    ]);
    const result = await session.run({ [inputName]: tensor });
    const output = result[session.outputNames[0]];
    outputs.push(output.data as Float32Array);
  }
  return detectFromTiles(outputs, tiles, conf);
}
