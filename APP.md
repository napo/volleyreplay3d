# Unified Tauri + web app — design

Status: **phase 5 started locally** (app shell, calibration, rallies,
jersey-numbers, 3D replay, desktop processing, CI/release packaging, and
the Rust/WASM geometry+physics core; not yet pushed). Today the pieces are
separate: `tools/calibra.html` (calibration), the Python pipeline run from
a terminal, `tools/scambi.html` (rally marking), `tools/numeri.html`
(jersey numbers), and the 3D viewer in `docs/`. This document describes
how they become one application usable on the web and on the desktop.
All documentation and code are in English. The Python pipeline stays as
an alternative engine (see "Pipeline on the desktop" below).

## Goal

One interface, one codebase, two shells:

- **Web** (GitHub Pages): calibration, rally marking, numbers, 3D replay.
  Everything local in the browser, no server, no video upload.
- **Desktop** (Tauri 2, Linux/Windows/macOS): everything the web does,
  plus the full pipeline processing with progress, logs and resume,
  direct access to project folders, and assisted publishing.

Principles, the same as napo's other projects: local-first, videos never
leave the computer, honesty about observed/estimated/lost, no invented
numbers or identities, documentation and code in English.

## Honest limit of the web

The full pipeline (ball and player detection over a whole set) is today
Python + OpenCV + ONNX and runs in ~30 minutes on 2 cores. Running it
as-is in the browser is not realistic: the web covers the click steps and
the replay; the heavy processing lives on the desktop until the Rust core
also exists as WebAssembly (phase 5). Say so in the interface, do not
hide it: on the web the "Processing" step explains and points to the
desktop.

## Stack

The same as MatchUp and Kinetika, to reuse experience and packaging:

- React 19 + TypeScript + Vite, one interface in `app/`
- Tauri 2 in `app/src-tauri/`, Rust commands for filesystem, processes
  and ffmpeg
- Three.js for the replay (module extracted from `docs/app.js`, not
  rewritten)
- Vitest tests on the pure core; CI and releases like Kinetika
  (tag = version, Windows/macOS/Linux matrix, signed updater) — workflow
  files are committed by napo

## Architecture

```
app/
  src/
    core/        pure, no DOM: camera geometry, rally CSV, numbers,
                 scores, quality, project format, step state machine
    ui/          React screens (below)
    viewer/      Three.js 3D replay (from docs/app.js)
    platform/    adapter: web (File System Access / download) or
                 Tauri (dialogs, fs, processes) — same TS interface
  src-tauri/     Rust: open/save project, run pipeline step with
                 progress events, probe video with ffmpeg, download model
pipeline/        Python, unchanged at first and kept as an alternative
                 engine: the desktop calls it as a child process in the
                 match folder
```

Rule: `core/` does not know whether it runs on web or desktop;
`platform/` is the only place that knows. Screens talk only to `core/`
and `platform/`.

## Project format (compatible with today)

No forced migration: a match stays a folder like `partite/demo`, so the
checklist and the pipeline keep working.

```
partite/<name>/
  config.json    unchanged
  calib.json     unchanged
  rallies.csv    unchanged
  numeri.json    new, from tools/numeri.html
  work/          pipeline intermediates (bgmed.png, *.pkl, candidati.csv)
  out/           data.json + rallies*.mp4 (never ../../docs by default
                 again: the app proposes out/ inside the match folder)
```

The app adds only `app.json` with the step state (done/to redo, times,
versions) so work resumes where it was left.

## Screens

1. **Projects** — match list, new match from a video (probe resolution,
   fps, audio; a non-fixed camera cannot be detected, the user declares
   it), open an existing folder.
2. **Calibration** — from `calibra.html`: click points, court redrawn
   over the image, RMS error, save `calib.json`. Reuse an existing
   calibration when gym and camera are the same.
3. **Processing** (desktop) — steps 1–7 as a state machine: start,
   live progress and log, cancel, resume; each step declares inputs/
   outputs and what invalidates it (change the calibration → redo from
   step 2; change the rallies → only 5–7). Quality checks at the end of
   each step, with the demo numbers as a reference, not a promise.
4. **Rallies** — from `scambi.html`: candidates to review, I/O marking,
   winner and automatic score, overlap/score-jump warnings.
5. **Numbers** — from `numeri.html`: best crops, identities,
   similarity suggestions, human confirmation. The replay shows the
   confirmed numbers.
6. **3D replay** — the current viewer, with real numbers when confirmed
   and a declared label digit when not; deep links `?rally=&t=&cam=`.
7. **Publish** (desktop) — prepare the page folder (index, app, data,
   videos as plain files, never Git LFS), warnings about consent for
   recognisable people and the unchosen licence.

## Pipeline on the desktop: three options

1. **System Python**: the app calls the user's `python3` and checks the
   dependencies (`requirements.txt`, ffmpeg, model). Zero packaging,
   but a fragile install for anyone who is not napo.
2. **Packaged sidecar** (PyInstaller per operating system): one
   executable per step, or one with subcommands, included in the Tauri
   installer. "Install and use" experience; cost: heavier CI builds and
   large binaries (OpenCV).
3. **Rust core** (phase 5): no Python; the same logic compiled native
   and to WebAssembly. It is the destination, not the starting point.
   The Python pipeline remains available as an alternative engine even
   then: same inputs, same outputs, selectable in the app.

Proposal: start with (1) for napo, move to (2) when the app must reach
other coaches, (3) gradually, keeping Python as the alternative.

## Phases and acceptance criteria

- **Phase 0 — skeleton**: empty `app/` React+Tauri opening on web and
  desktop, green CI, pure core with project format and tests.
  Acceptance: web build and desktop window showing the same screen.
- **Phase 1 — unified click steps**: calibration, rallies and numbers
  inside the app, reading/writing the same files as today.
  Acceptance: redo the demo by clicking and get equivalent files.
- **Phase 2 — replay inside the app**: viewer as a module, confirmed
  numbers on the jerseys. Acceptance: visual comparison with the
  current viewer, same rally, same camera.
- **Phase 3 — desktop processing**: step 1–7 state machine with system
  Python, logs, cancel/resume, invalidations.
  Acceptance: new match from video to replay without a terminal.
- **Phase 4 — packaging**: installers and releases like Kinetika,
  Python sidecar if decided. Acceptance: clean install on Linux and
  Windows.
- **Phase 5 — Rust/WASM core**: geometry and physics first (small,
  testable against Python), then ball detection, players (ONNX),
  reconstruction. Acceptance per module: same results as the Python
  pipeline on the demo within declared tolerances; the web gains
  processing only when the numbers justify it. Python stays selectable
  as the alternative engine.

Honest estimate: phases 0–2 are interface work, comparable to a few
intense sessions each; phase 3 is delicate integration; phase 5 is the
long piece and must be done module by module, no big bang.

## Risks and open decisions

- **Licence**: still to choose; it blocks publishing, not development.
- **YOLOX model**: weights and licence to verify before packaging it in
  the installer or downloading it from the app (like Kinetika: click to
  download, never included silently).
- **Video codecs on the web**: user files may not open in the browser;
  on the desktop ffmpeg normalises to 1280×720, on the web warn.
- **Page size**: data and videos stay separate files; never LFS.
- **Decisions for napo**: system Python or sidecar; how much the web
  should do before the Rust core; app name.
