# VolleyReplay3D core (Rust / WebAssembly)

Phase 5 of `../../APP.md`: geometry and ball-flight physics first, ported
from `pipeline/geom.py` and `pipeline/phys.py`, checked against golden
values from the Python pipeline. Detection and reconstruction follow module
by module with the same acceptance rule.

- Native: `cargo test` in this folder.
- WebAssembly: `wasm-pack build --features wasm --target web`, then import
  `project` / `simulate_flight` from the generated package. The TypeScript
  mirror in `../src/core/physics.ts` keeps the web app working until the
  WASM build is wired into Vite.
