# Full web porting — design

Status: chosen by napo 2026-12-20 ("Porting web completo").
W1 pushed 2026-12-20 (54b5fdc, CI #12 green, app live at `/app/`):
guided "New match" start, picked File shared into Calibration and
Rallies, built app committed in `docs/app/`.
W2 implemented locally 2026-12-20, awaiting napo's push approval:
pure TypeScript ball module (`app/src/core/ball.ts`, BGR24 frames,
exact Rust/Python semantics), frame engine
(`app/src/platform/frames.ts`, video+canvas seeking, RGBA->BGR24,
progress/cancel, honest codec error), Processing screen web section
(segment selectable, prefilled from first marked rally or first
minute, progress, cancel, summary, candidates persisted in
localStorage for W4). Measured headless on the real demo cut
`rallies1.mp4` (854x480), segment 34-44 s: 300 frames, 8,450 raw
candidates (28.17/frame — raw small moving blobs incl. limbs/shoes;
flight filtering is W4), 1,545 person blobs, 26.5 s wall including
60 background frames (11.3 frames/s effective; seeking dominates).
Extrapolated, a 26-minute set at 30 fps would take ~70 minutes in
this headless shell — a real browser/GPU may differ, and WebCodecs
remains the fast path to evaluate. Parity vs Python on identical
frames not yet measured (no OpenCV in the dev VM; synthetic tests
mirror the Rust suite, 19/19 app tests green). Note: background is
sampled over the chosen segment (identical to Python when the
segment is the whole match; sampling outside it poisons the median
on files with cuts, as the rally-cut demo proved).
Publish-route tradeoff: committing the built `docs/app/` (what is prepared
now) needs no workflow file and works with the current Pages setup, but
every app change means committing ~850 kB of minified JS with hashed names;
a GitHub Actions Pages deploy keeps built output out of git and rebuilds
from source, but the workflow file needs napo's hand (the GitHub App cannot
write workflow files) and Pages source settings must switch to Actions.
Goal: a friend opens the GitHub Pages link, loads his own match video,
calibrates by clicking, marks rallies, runs the processing in the
browser and sees the 3D replay — no install, no Python, no server.
Everything runs locally in his browser; the video never leaves his
machine.

## Where we start from

Already in the web app: calibration, rally marking, jersey numbers,
3D replay, project state. Already in the Rust core (WASM-compilable,
CI-checked): geometry, physics, ballistic fit, drag fit, YOLOX
decode+NMS, ball candidates, median background. Missing: frame
extraction from video in the browser, YOLOX inference in the browser
(D5), flight segmentation/reconstruction/tracking/export logic
(today Python: 03_voli, 04_candidati, 05_giocatrici tracking, ptrack,
recon, 06_esporta, 07_video), publishing the app on Pages, and a
guided new-match flow.

## Hard constraints, stated plainly

- **Frame extraction**: no ffmpeg in the browser. Frames come from a
  `<video>` element + canvas seeking, or WebCodecs where available.
  Seeking frame-by-frame through a 26-minute set is the slow part;
  expect processing several times slower than desktop. Mitigation:
  process at reduced rate where the pipeline allows (players already
  at 6/s), Web Workers, progress + cancel + resume from saved state.
- **Video formats**: browser-decodable only (MP4/H.264, WebM).
  Phone recordings are usually fine; exotic codecs are not.
- **Memory**: frames are processed streaming, never all held; the
  model is 36 MB, downloaded once and cached (same one-click,
  licence-shown flow as desktop D3; onnxruntime-web WASM runtime
  alongside).
- **Quality parity**: same acceptance rule as DETECTION.md — each
  module is accepted when it reproduces the Python output on the demo
  within declared tolerances, not when its unit tests pass. The demo
  set is the reference; a friend's gym is the real generality test
  (jersey colours, ball thresholds), same as desktop.

## Phases

- **W1 — app on Pages + guided start.** Publish the web app under
  `docs/app/` (or a Pages workflow), landing explains the flow and
  its limits; "New match" flow: pick video file, create project in
  browser storage, calibration screen on a frame from his video.
  Acceptance: friend opens link, loads video, calibrates, exports
  calib.json — no install.
- **W2 — frame engine.** Frame extraction (video+canvas seeking;
  WebCodecs fast path still to evaluate), median background + ball
  candidates in pure TypeScript mirroring the Rust core (WASM swap
  possible later without semantic change). Implemented locally,
  timing measured (see Status); acceptance vs Python counts/centroids
  on identical frames still open.
- **W3 — players in browser (D5).** onnxruntime-web, one-click model
  download with licence + SHA-256, tile/decode/NMS from core.
  Acceptance: person boxes on demo frames match desktop/Python
  (IoU ≥ 0.9), as in the D2 parity probe.
- **W4 — reconstruction.** Port flight segmentation, fit/drag
  orchestration, rally candidates, player tracking/team assignment,
  touch inference and data.json export to TypeScript over the Rust
  core. This is the biggest phase; port module by module with
  parity checks against Python intermediates.
- **W5 — rally video + replay.** Cut rally clips in browser
  (MediaRecorder/canvas capture or WebCodecs encode where available;
  fallback: replay without synced video), open the 3D replay on the
  result. Acceptance: end-to-end on the demo video in a browser.
- **W6 — friend-proofing.** Progress/cancel/resume, error messages a
  non-technical coach understands, limits page, DVW export from the
  same data (see DVW.md) so video + DVW reach OpenVolleyScout.

## Decisions for napo

- Publish route: commit built app into `docs/app/` vs GitHub Actions
  Pages deploy (workflow file needs his hand, as always).
- Acceptable processing time for a set in browser (drives W2 design).
- Whether synced rally video (W5) is required for the friend trial
  or replay-only is enough first.
