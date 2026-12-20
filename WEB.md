# Full web porting — design

Status: chosen by napo 2026-12-20 ("Porting web completo").
Bilingual IT/EN interface implemented locally 2026-12-20, awaiting
push approval: flag picker in the sidebar (inline SVG flags — flag
emoji do not render on Windows/Linux), Italiano/English menu, choice
persisted in localStorage `vr3d-lang`, default from browser language.
English is the source language; a typed dictionary keyed by the
English string supplies Italian for every UI string (completeness
test extracts t('...') literals and fails on missing keys), touch
labels from data.json display in the chosen language, exported files
unchanged. Standalone docs viewer/tools remain Italian-only (out of
scope). 47/47 tests, docs/app rebuilt, ORT wasm hash unchanged;
headless switch + reload persistence verified, zero console errors.
W1 pushed 2026-12-20 (54b5fdc, CI #12 green, app live at `/app/`):
guided "New match" start, picked File shared into Calibration and
Rallies, built app committed in `docs/app/`.
W2 pushed 2026-12-20 (40eb72e, CI #13 green).
W3 pushed 2026-12-20 (00b101e, CI #14 green; napo committed the ORT .wasm binary a22eb23; /app/ verified live): pure TS detect module mirroring Rust (autoTiles/tileTensor/decode/NMS/jersey colour), onnxruntime-web 1.31.1 WASM, model one-click attempt + guided download-then-pick fallback — GitHub release assets send no CORS headers (verified: redirect to release-assets.githubusercontent.com, no Access-Control-Allow-Origin), so direct browser fetch is expected blocked; SHA-256 verified, cached in IndexedDB, results persisted in IndexedDB for W4. docs/app now also carries the 15 MB ORT WASM runtime (~3.8 MB gzip transfer; the git blob is paid once per ORT version, not per push). Alternative for napo's decision: commit the 36 MB model under docs/ so Pages serves it same-origin (one-click then truly works, repo grows). Parity vs desktop/Python boxes not yet measured.
W3 threads (coi-serviceworker, added 2026-12-20 on napo's choice): Pages sends no COOP/COEP, so vendored coi-serviceworker v0.1.7 (MIT, app/public/coi-serviceworker.js, scope = /app/ only) registers a service worker adding those headers; first visit reloads once automatically (upstream sessionStorage loop guard, plus our own guarded reload when the cold-visit race leaves the page uncontrolled — measured headless). Web only: index.html skips it inside Tauri. Update behaviour: upstream install=skipWaiting, activate=clients.claim, no cache storage of its own (it only rewrites response headers), so deploys are not stuck behind a stale cache; when the SW file itself changes, upstream reloads once on updatefound. To update it, replace the vendored file with a newer upstream release. Thread budget: cross-origin isolated ? min(2, hardwareConcurrency) : 1, surfaced in the Processing summary/log. Measured headless (serve.mjs sends no COOP/COEP, so isolation came from the SW alone; rallies1.mp4 854x480, segment 34-37 s at 6 fps, 18 frames, 366 detections identical across configs): 2 threads 64.9 s (0.28 frames/s effective incl. extraction), 4 threads 97.0 s — oversubscription on this 1.5-shared-CPU VM, hence the cap of 2 like desktop ort. Earlier single-thread: 60 frames/218.1 s (0.28 frames/s) on 34-44 s. Speed remains the main W3 risk: a 26-min set at 6 fps would take hours in these headless conditions; real-browser/GPU numbers and WebGPU (jsep build, docs/app ~30.5 MB) remain to evaluate on napo's PC.
W4 pushed 2026-12-20 (49ed247).
W5 pushed 2026-12-20 (19f7198). W5 as implemented: synced replay from the friend's own source video file (object URL, vt + rally time, play/pause/scrub/slow-motion; pause snaps the 3D clock to the footage clock), re-pick prompt after reload (video bytes never persisted), quality badges and clickable touch list in English, optional per-rally clip export via MediaRecorder canvas capture (realtime, no audio, WebM/MP4 by browser, honest unsupported fallback). One W4 bug fixed: with video offset 0, vt was cumulative instead of source-file time; vt is now always t0 - offset and meta.sourceVideo names the file. Measured headless (seeded reconstruction from demo rally 4, real rallies1.mp4): split view synced, sync error after play+pause -2 ms, after scrub 0 ms, slow-motion 0.25x +4 ms, zero console errors; clip export started (4% in ~2.5 s) and cancelled cleanly — a full clip download was not run to completion headless. 37/37 tests, typecheck/build green, docs/app rebuilt, ORT wasm hash unchanged.
W6 implemented locally 2026-12-20, awaiting napo's push approval:
friend-proofing + DVW export. Sidebar checklist ("Your match, step
by step") reads saved-step presence from browser storage on every
screen change, so done/next is truthful after reload, including the
video re-pick prompt (bytes never persisted); plain-language errors
(codec, model CORS fallback, storage quota, missing
calibration/rallies/ball/players, cancel) via core/flow.ts;
honest-limits section on Projects (fixed camera, slow processing,
formats, observed vs estimated, numbers not auto-read, video stays
local). Publish screen is real: download data.json or export a
DataVolley .dvw scout (core/dvw.ts, DVW1+DVW2 clean write from the
documented layout — no OVS code copied, AGPL decision still napo's)
with confirmed numeri.json numbers or declared placeholders,
conservative evaluations capped below # unless the outcome proves
it, zones from 3D positions, lineups from first rally + side-out
rotations + most-frequent setter, no substitutions/libero invented,
videoTime = vt + rally time per video file. Measured: DVW from
published demo data.json = 369 scout rows, 282 touches, 41 points,
final 25-19, score sequence and per-file videoTime monotonicity
checked; 43/43 tests (strict DVW layout checker in dvw.test.ts),
typecheck/build green, docs/app rebuilt, ORT wasm hash unchanged;
headless fresh-profile walkthrough + Publish export, zero console
errors. Remaining: DVW3 lineup confirmation screen, DVW4 OVS
roundtrip in CI, real friend/PC speed numbers.
W4 as implemented:
pure TS ports of the Python reconstruction — fit.ts (ballistic
closed-form + LM drag fit, soft_l1 as scipy), flights.ts
(balltrack.py + 03_voli chunking; one declared deviation: hot-cell
threshold max(N*0.004, 8) instead of N*0.004 so a single-rally
browser segment does not erase the ball path; identical for
N > 2000 frames), ptrack.ts (tracking + team assignment, incl. the
red-vs-non-red jersey rule near the net tuned to the demo gym —
declared in the UI and in the exported notes), recon.ts
(recon.py + build.py + 06_esporta.py: serve detection, node
joining with estimated contacts, floor/lost ending, touch typing
with the same Italian labels, observed/estimated/lost quality;
node refinement LM uses plain loss where scipy used the default
too — drag fits keep soft_l1). Processing gains "Reconstruct
(browser)": reads stored W2 candidates + W3 detections + active
calibration (persisted by the Calibration screen) + marked
rallies, reconstructs the rallies overlapping the processed
segment (skipped ones are reported, never invented), persists
data.json in IndexedDB, offers the download, and the 3D replay
screen opens it directly ("Open browser reconstruction"); synced
rally video remains W5, so vf=0 and vt points into the source
file. Measured headless on the real demo cut (rallies1.mp4
854x480, segment 36-46 s covering most of demo rally 4, demo
calibration, rally marked 37.3-44.5): ball 8,780 candidates in
32.9 s, players 1,264 detections in 217.3 s, reconstruction
itself 0.6 s — 5 flights linked, 8 events, quality ball observed
65% / estimated 17% / lost 18%, players 12 tracks 64% observed.
The published data.json for the full rally 4 (23.8 s window) says
67/21/12 and 67% players: close, but windows differ (partial
segment, serve estimated because the segment starts after the
toss), so this is sanity parity, not identical-frame parity —
that still needs the Python pipeline on the same frames (no
OpenCV in the dev VM). Limits carried over from desktop: block
detection weak, touch types inferred, team-colour rule tuned to
one gym, missing/truncated rallies stay missing, and overall
speed is dominated by W2/W3 extraction+detection, not by W4.
W2 as implemented:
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
- **W3 — players in browser (D5).** Implemented locally (see Status);
  acceptance vs desktop/Python boxes (IoU ≥ 0.9) still open, speed is
  the declared risk.
- **W4 — reconstruction.** Implemented locally (see Status):
  flight segmentation, fit/drag, player tracking/team assignment,
  touch inference and data.json export in pure TypeScript;
  identical-frame parity vs Python intermediates still open.
- **W5 — rally video + replay.** Implemented locally (see Status):
  synced source-video replay (no re-encode), optional MediaRecorder
  rally clips with honest fallback, quality badges + touch list.
  Full clip download and friend's-browser behaviour still to confirm.
- **W6 — friend-proofing.** Implemented locally (see Status):
  step checklist across screens, resume/re-pick after reload,
  plain-language errors, honest-limits section, DVW export
  (DVW1+DVW2) from the same data so video + DVW reach
  OpenVolleyScout.

## Decisions for napo

- Publish route: commit built app into `docs/app/` vs GitHub Actions
  Pages deploy (workflow file needs his hand, as always).
- Acceptable processing time for a set in browser (drives W2 design).
