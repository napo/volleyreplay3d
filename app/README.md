# VolleyReplay3D app (web + desktop)

One React interface, two shells: web and Tauri desktop. Design and phases
are in [`../APP.md`](../APP.md). The Python pipeline in `../pipeline/` stays
available as an alternative engine; the desktop shell runs it step by step.

## Develop

```bash
cd app
npm install
npm run dev        # web, http://localhost:1420
npm test           # core unit tests
npm run build      # web build in dist/
npm run tauri dev  # desktop (needs Rust + Tauri prerequisites)
```

## Layout

- `src/core/` — pure logic, no DOM: project format and step state machine,
  camera geometry, rallies CSV, jersey-number identities.
- `src/ui/` — React screens.
- `src/platform/` — the only module that knows web vs desktop.
- `src/viewer/` — 3D replay module (phase 2, extracted from `../docs/app.js`).
- `src-tauri/` — Rust shell: pipeline runner (allowlisted scripts) and
  ffprobe video probing.

Status: phase 4. Calibration, rallies, jersey-numbers, 3D replay and desktop
processing screens are inside the app, reading/writing the same files as
`../tools/*.html` and `../docs/` (which keep working). CI and release
packaging are in `../.github/workflows/`; see `../RELEASING.md`.
