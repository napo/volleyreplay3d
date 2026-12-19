# Detection in the Rust core — design

Status: design, not implemented. Written 2026-12-20, after the geometry,
physics, ballistic-fit and drag modules landed in `app/core-rs/`.
Companion to [APP.md](APP.md) phase 5.

## What detection is today

Two very different detectors, and only one of them is machine learning:

- **Players** (`pipeline/det.py`, step 5): YOLOX-s, an ONNX model, run on
  CPU through onnxruntime. The 1280×720 frame is covered with 640×640
  tiles over the court (from `detector_tiles` in `config.json`, or computed
  from the calibration by `auto_tiles()`), each tile padded with grey 114,
  fed as float32 NCHW **without normalisation** (YOLOX convention). The raw
  output is decoded by hand: grids at strides 8/16/32, centre
  `(o[:, :2] + grid) * stride`, size `exp(o[:, 2:4]) * stride`, score
  `objectness * class[0]` (person). Boxes from all tiles are merged with
  NMS (IoU 0.5, confidence 0.25). Two CPU threads.
- **Ball** (`pipeline/02_palla.py`, step 2): classical computer vision, no
  model. Median background (`bgmed.png`), per-pixel threshold raised where
  the background has strong edges, motion gate against the frame two steps
  back, connected components filtered by area (5–220 px), size (≤24 px),
  fill ratio and aspect ratio. Large blobs are saved too (people), to mask
  them out later. Frames come from an ffmpeg raw-video pipe at 30 fps.

This split is deliberate and stays: a generic detector does not see a small
fast ball at this resolution (measured on a real rally video in Kinetika,
2026-12-18: people found, ball zero detections), while background
subtraction plus flight physics does.

## Goal

The same detections from the Rust core, on desktop first and on the web
later, with the Python pipeline kept as the alternative engine and as the
reference for parity tests. Nothing about the match-folder format changes:
the Rust steps write the same intermediate results the Python steps write,
so steps can be mixed (e.g. Rust players, Python export) while parity is
being established.

## Players: ONNX in Rust

Three layers, only the middle one touches a runtime:

1. **Pre/post-processing in pure Rust** (`core-rs/src/detect.rs`, no
   dependencies): tile planning from the calibration (port of
   `auto_tiles`), tile extraction with 114 padding, YOLOX output decoding
   (grids, strides, exp sizes, person score), NMS. This is the part that
   must match Python exactly, and it is unit-testable with a synthetic
   output tensor — no model file needed.
2. **Inference runtime**, behind a trait so the core stays dependency-free:
   - Desktop (Tauri): the `ort` crate (ONNX Runtime bindings), CPU
     execution provider, 2 intra-op threads like today. GPU providers are
     a later, optional decision; CPU-first is the rule (the coach's laptop
     may have no usable GPU).
   - Web: onnxruntime-web (WASM, optionally WebGPU) called from
     TypeScript, feeding the same pure-Rust decode/NMS compiled to
     WebAssembly. Frames come from a `<video>` element + canvas instead of
     ffmpeg.
3. **Frame source**: desktop keeps the ffmpeg raw pipe (system ffmpeg,
   already a declared dependency of the Linux packages); the Rust step
   reads BGR24 frames exactly like `02_palla.py` does.

### The model file

- YOLOX-s weights are Apache-2.0 (Megvii), but they are **not bundled**
  silently: the app offers a one-click download, like Kinetika does for
  its model, showing size, source URL and licence before downloading.
  The file lands in the app data directory (or `modelli/` in a checkout),
  verified against a pinned SHA-256; a mismatch deletes the file and says
  so. `detector_model` in `config.json` keeps working for a local path.
- No model, no detection step: the Processing screen shows the download
  offer instead of failing mid-run. The Python engine remains available
  meanwhile.

## Ball: classical port, no model

Port `02_palla.py` to pure Rust (`core-rs/src/ball.rs`): background
threshold map from the median image, motion gate, connected components
(8-connectivity, union-find), the same area/size/fill/aspect filters, the
same candidate record (centroid, area, w, h, mean difference, mean colour)
and large-blob list. All integer/float arithmetic, no OpenCV. The median
background step (`01_sfondo.py`) ports with it, since the threshold map
depends on it.

## Parity acceptance

Each module is accepted when, on the demo match, it reproduces the Python
output within declared tolerances — not when its unit tests pass:

- Players: same boxes per frame on a sample of demo frames (IoU ≥ 0.9
  matching, count differences explained), then the full step 5 output
  compared track by track.
- Ball: candidate lists per frame on a sample segment (centroids within
  1 px, same count in ≥ 99% of frames), then rally reconstruction quality
  (observed/estimated/lost percentages) unchanged within noise.
- Speed reported on the same machine for both engines; Rust does not need
  to win, it needs to not regress the ~30 min/set budget.

## Phases

- **D1 — decode + NMS, pure Rust.** `detect.rs` with synthetic-tensor
  tests (known boxes in, known boxes out; NMS suppression; tile offsets).
  No runtime, no model. Small, like the fit/drag modules.
- **D2 — desktop inference.** `ort` in the Tauri shell, ffmpeg frame pipe,
  step 5 runnable from the Processing screen with the Rust engine;
  parity check against Python on demo frames.
- **D3 — model download.** One-click offer with size/licence/checksum,
  Processing-screen state, `detector_model` override honoured.
- **D4 — ball candidates in Rust.** Background + threshold + components,
  parity on a demo segment, then full step 2.
- **D5 — web detection.** onnxruntime-web + WASM decode/NMS; ball port is
  already WASM-ready from D4. Only after D2–D4 prove parity on desktop.

## Decisions for napo

- Model source for the one-click download (official YOLOX release asset
  vs a mirror under napo's control) and whether to also offer YOLOX-m for
  accuracy at CPU cost.
- Whether `ort`'s bundled ONNX Runtime binary is acceptable in the
  installers (size) or it should be downloaded with the model.
- Licence of the project itself (still open) — it interacts with how the
  model download is presented.
- Web before desktop parity, or desktop first (this design assumes
  desktop first).
