//! VolleyReplay3D core: camera geometry and ball-flight physics.
//!
//! Phase 5 of APP.md: the small, testable modules first, ported from
//! `pipeline/geom.py` and `pipeline/phys.py` and checked against golden
//! values produced by the Python pipeline. Detection and reconstruction
//! come later, module by module, with the same acceptance rule: same
//! results as Python on the demo within declared tolerances.
//!
//! Court convention, as everywhere in the project: x grows away from the
//! camera, y grows to the right in the image, z up, net at y = 0.

pub mod ball;
pub mod detect;
pub mod drag;
pub mod fit;
pub mod geometry;
pub mod physics;

#[cfg(feature = "wasm")]
mod wasm {
    use crate::geometry::Calibration;
    use crate::physics::simulate;
    use wasm_bindgen::prelude::*;

    /// Project one court point to image pixels.
    /// Returns [u, v], or an empty array when the point is behind the camera.
    #[wasm_bindgen]
    pub fn project(
        width: f64, height: f64, f: f64, k1: f64, k2: f64,
        rvec: &[f64], tvec: &[f64], point: &[f64],
    ) -> Vec<f64> {
        if rvec.len() != 3 || tvec.len() != 3 || point.len() != 3 {
            return Vec::new();
        }
        let calib = Calibration {
            width, height, f, k1, k2,
            rvec: [rvec[0], rvec[1], rvec[2]],
            tvec: [tvec[0], tvec[1], tvec[2]],
        };
        match calib.project([point[0], point[1], point[2]]) {
            Some((u, v)) => vec![u, v],
            None => Vec::new(),
        }
    }

    /// Closed-form ballistic fit from image observations.
    /// `uv` is flattened [u, v, u, v, ...]; returns
    /// [p0x, p0y, p0z, v0x, v0y, v0z, mean_residual_px] or empty on failure.
    #[wasm_bindgen]
    pub fn fit_ballistic(
        width: f64, height: f64, f: f64, k1: f64, k2: f64,
        rvec: &[f64], tvec: &[f64], frames: &[f64], uv: &[f64], fps: f64,
    ) -> Vec<f64> {
        if rvec.len() != 3 || tvec.len() != 3 || uv.len() != frames.len() * 2 {
            return Vec::new();
        }
        let calib = Calibration {
            width, height, f, k1, k2,
            rvec: [rvec[0], rvec[1], rvec[2]],
            tvec: [tvec[0], tvec[1], tvec[2]],
        };
        let points: Vec<(f64, f64)> = uv.chunks_exact(2).map(|c| (c[0], c[1])).collect();
        match crate::fit::fit_ballistic(&calib, frames, &points, fps) {
            Some(fit) => {
                let mean = fit.residuals_px.iter().sum::<f64>()
                    / fit.residuals_px.len().max(1) as f64;
                vec![fit.p0[0], fit.p0[1], fit.p0[2],
                     fit.v0[0], fit.v0[1], fit.v0[2], mean]
            }
            None => Vec::new(),
        }
    }

    /// Drag-aware refinement from a ballistic seed; same return shape
    /// as fit_ballistic.
    #[wasm_bindgen]
    pub fn fit_drag(
        width: f64, height: f64, f: f64, k1: f64, k2: f64,
        rvec: &[f64], tvec: &[f64], frames: &[f64], uv: &[f64],
        seed: &[f64], fps: f64,
    ) -> Vec<f64> {
        if rvec.len() != 3 || tvec.len() != 3 || seed.len() != 6
            || uv.len() != frames.len() * 2 {
            return Vec::new();
        }
        let calib = Calibration {
            width, height, f, k1, k2,
            rvec: [rvec[0], rvec[1], rvec[2]],
            tvec: [tvec[0], tvec[1], tvec[2]],
        };
        let points: Vec<(f64, f64)> = uv.chunks_exact(2).map(|c| (c[0], c[1])).collect();
        match crate::drag::fit_drag(
            &calib, frames, &points,
            [seed[0], seed[1], seed[2]], [seed[3], seed[4], seed[5]], fps,
        ) {
            Some(fit) => {
                let mean = fit.residuals_px.iter().sum::<f64>()
                    / fit.residuals_px.len().max(1) as f64;
                vec![fit.p0[0], fit.p0[1], fit.p0[2],
                     fit.v0[0], fit.v0[1], fit.v0[2], mean]
            }
            None => Vec::new(),
        }
    }

    /// Decode + NMS one frame of YOLOX tiles; `outputs` is the tiles'
    /// flattened [8400, 85] tensors concatenated, `tiles` flattened
    /// [x, y] origins. Returns flattened [x0, y0, x1, y1, score] boxes.
    #[wasm_bindgen]
    pub fn detect_persons(outputs: &[f32], tiles: &[i32], conf: f64) -> Vec<f64> {
        let tile_origins: Vec<(i32, i32)> =
            tiles.chunks_exact(2).map(|c| (c[0], c[1])).collect();
        let per_tile = 8400 * crate::detect::ROW;
        if tile_origins.is_empty() || outputs.len() != per_tile * tile_origins.len() {
            return Vec::new();
        }
        let slices: Vec<&[f32]> = outputs.chunks_exact(per_tile).collect();
        crate::detect::detect_from_tiles(&slices, &tile_origins, conf)
            .iter()
            .flat_map(|d| [d.x0, d.y0, d.x1, d.y1, d.score])
            .collect()
    }

    /// Ball candidates for one frame (BGR24 slices, prev2 may be empty
    /// for none). Returns flattened candidate records of 9 values:
    /// cx, cy, area, w, h, mean_diff, mean_b, mean_g, mean_r.
    #[wasm_bindgen]
    pub fn ball_candidates(
        frame: &[u8], bg: &[u8], prev2: &[u8], width: usize, height: usize,
    ) -> Vec<f64> {
        let expected = width * height * 3;
        if frame.len() != expected || bg.len() != expected {
            return Vec::new();
        }
        let thr = crate::ball::threshold_map(bg, width, height);
        let prev = if prev2.len() == expected { Some(prev2) } else { None };
        let (balls, _blobs) =
            crate::ball::ball_candidates(frame, bg, &thr, prev, width, height);
        balls
            .iter()
            .flat_map(|b| [
                b.cx, b.cy, b.area, b.w, b.h, b.mean_diff,
                b.mean_bgr[0], b.mean_bgr[1], b.mean_bgr[2],
            ])
            .collect()
    }

    /// Median background from concatenated BGR24 frames.
    #[wasm_bindgen]
    pub fn median_background(frames: &[u8], width: usize, height: usize) -> Vec<u8> {
        let size = width * height * 3;
        if size == 0 || frames.len() % size != 0 {
            return Vec::new();
        }
        let slices: Vec<&[u8]> = frames.chunks_exact(size).collect();
        crate::ball::median_background(&slices, width, height)
    }

    /// Simulate a ball flight; returns flattened [x, y, z, vx, vy, vz]
    /// per requested time.
    #[wasm_bindgen]
    pub fn simulate_flight(p0: &[f64], v0: &[f64], times: &[f64]) -> Vec<f64> {
        if p0.len() != 3 || v0.len() != 3 {
            return Vec::new();
        }
        simulate([p0[0], p0[1], p0[2]], [v0[0], v0[1], v0[2]], times)
            .iter()
            .flat_map(|s| [s.position[0], s.position[1], s.position[2],
                           s.velocity[0], s.velocity[1], s.velocity[2]])
            .collect()
    }
}
