//! Ball-flight reconstruction, ported from `pipeline/geom.py` (`fit3d`).
//!
//! Closed-form ballistic fit: given the ball's image positions over a
//! flight, recover the 3D start position and velocity. Each observation
//! says the ball lies on its camera ray; crossing with the ray direction
//! removes the unknown depth and leaves a linear system in (p0, v0),
//! solved by least squares through the normal equations. This is the
//! seed the drag-aware refinement (`phys.fitdrag`) starts from in Python;
//! that refinement is the next module.

use crate::geometry::Calibration;
use crate::physics::G;

#[derive(Debug, Clone, PartialEq)]
pub struct BallisticFit {
    /// Position at the first observation time.
    pub p0: [f64; 3],
    /// Velocity at the first observation time.
    pub v0: [f64; 3],
    /// Reprojection residuals per observation, in pixels.
    pub residuals_px: Vec<f64>,
    /// Fitted 3D positions per observation.
    pub positions: Vec<[f64; 3]>,
}

/// Solve a small dense linear system by Gaussian elimination with
/// partial pivoting. Returns None when singular.
fn solve(a: &mut [[f64; 6]; 6], b: &mut [f64; 6]) -> Option<[f64; 6]> {
    for col in 0..6 {
        let pivot = (col..6).max_by(|&r1, &r2| {
            a[r1][col].abs().partial_cmp(&a[r2][col].abs()).unwrap()
        })?;
        if a[pivot][col].abs() < 1e-12 {
            return None;
        }
        a.swap(col, pivot);
        b.swap(col, pivot);
        for row in (col + 1)..6 {
            let factor = a[row][col] / a[col][col];
            for k in col..6 {
                a[row][k] -= factor * a[col][k];
            }
            b[row] -= factor * b[col];
        }
    }
    let mut x = [0.0; 6];
    for i in (0..6).rev() {
        let mut sum = b[i];
        for k in (i + 1)..6 {
            sum -= a[i][k] * x[k];
        }
        x[i] = sum / a[i][i];
    }
    Some(x)
}

/// Fit a ballistic flight to image observations.
///
/// `frames` are frame numbers, `uv` the matching pixel positions,
/// `fps` the video frame rate. Mirrors `geom.fit3d`.
pub fn fit_ballistic(
    calib: &Calibration,
    frames: &[f64],
    uv: &[(f64, f64)],
    fps: f64,
) -> Option<BallisticFit> {
    if frames.len() != uv.len() || frames.len() < 3 || fps <= 0.0 {
        return None;
    }
    let centre = calib.camera_position();
    // Normal equations for A x = b, x = (p0, v0), built row by row.
    let mut ata = [[0.0; 6]; 6];
    let mut atb = [0.0; 6];
    for (i, &(u, v)) in uv.iter().enumerate() {
        let t = (frames[i] - frames[0]) / fps;
        let d = calib.ray(u, v);
        // Skew matrix of the ray direction: S w = d x w.
        let s = [
            [0.0, -d[2], d[1]],
            [d[2], 0.0, -d[0]],
            [-d[1], d[0], 0.0],
        ];
        // Rows: [S | S t] x = S (C - g t^2 / 2), g = (0, 0, -G).
        let rhs_point = [
            centre[0],
            centre[1],
            centre[2] + 0.5 * G * t * t,
        ];
        for r in 0..3 {
            let mut row = [0.0; 6];
            for c in 0..3 {
                row[c] = s[r][c];
                row[3 + c] = s[r][c] * t;
            }
            let rhs = s[r][0] * rhs_point[0]
                + s[r][1] * rhs_point[1]
                + s[r][2] * rhs_point[2];
            for a in 0..6 {
                for bcol in 0..6 {
                    ata[a][bcol] += row[a] * row[bcol];
                }
                atb[a] += row[a] * rhs;
            }
        }
    }
    let x = solve(&mut ata, &mut atb)?;
    let p0 = [x[0], x[1], x[2]];
    let v0 = [x[3], x[4], x[5]];
    let mut positions = Vec::with_capacity(uv.len());
    let mut residuals_px = Vec::with_capacity(uv.len());
    for (i, &(u, v)) in uv.iter().enumerate() {
        let t = (frames[i] - frames[0]) / fps;
        let p = [
            p0[0] + v0[0] * t,
            p0[1] + v0[1] * t,
            p0[2] + v0[2] * t - 0.5 * G * t * t,
        ];
        positions.push(p);
        match calib.project(p) {
            Some((pu, pv)) => residuals_px.push(((pu - u).powi(2) + (pv - v).powi(2)).sqrt()),
            None => residuals_px.push(f64::INFINITY),
        }
    }
    Some(BallisticFit { p0, v0, residuals_px, positions })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn demo() -> Calibration {
        Calibration {
            width: 1280.0,
            height: 720.0,
            f: 865.0896,
            k1: -0.330887,
            k2: 0.135009,
            rvec: [-0.518218, 1.78447, 1.91722],
            tvec: [-0.01652, -0.73777, -17.35364],
        }
    }

    /// Synthetic exact flight (no drag, as the closed form assumes):
    /// project known 3D points, fit, recover p0/v0.
    #[test]
    fn recovers_known_flight() {
        let calib = demo();
        let (p0, v0) = ([0.5, -8.0, 2.2], [0.3, 11.0, 4.0]);
        let fps = 30.0;
        let frames: Vec<f64> = (0..21).map(|i| 100.0 + i as f64).collect();
        let uv: Vec<(f64, f64)> = frames
            .iter()
            .map(|f| {
                let t = (f - frames[0]) / fps;
                calib
                    .project([
                        p0[0] + v0[0] * t,
                        p0[1] + v0[1] * t,
                        p0[2] + v0[2] * t - 0.5 * G * t * t,
                    ])
                    .expect("in frame")
            })
            .collect();
        let fit = fit_ballistic(&calib, &frames, &uv, fps).expect("fit");
        for i in 0..3 {
            assert!((fit.p0[i] - p0[i]).abs() < 1e-6, "p0[{i}] {} vs {}", fit.p0[i], p0[i]);
            assert!((fit.v0[i] - v0[i]).abs() < 1e-6, "v0[{i}] {} vs {}", fit.v0[i], v0[i]);
        }
        assert!(fit.residuals_px.iter().all(|r| *r < 1e-6));
    }

    /// With pixel noise the fit stays close and residuals report it.
    #[test]
    fn noisy_observations_stay_close() {
        let calib = demo();
        let (p0, v0) = ([-1.0, 6.0, 3.0], [0.0, -9.0, 2.5]);
        let fps = 30.0;
        let frames: Vec<f64> = (0..16).map(|i| i as f64).collect();
        // Deterministic pseudo-noise, up to ~1.5 px.
        let uv: Vec<(f64, f64)> = frames
            .iter()
            .enumerate()
            .map(|(i, f)| {
                let t = f / fps;
                let (u, v) = calib
                    .project([
                        p0[0] + v0[0] * t,
                        p0[1] + v0[1] * t,
                        p0[2] + v0[2] * t - 0.5 * G * t * t,
                    ])
                    .expect("in frame");
                (u + ((i * 37 % 5) as f64 - 2.0) * 0.7,
                 v + ((i * 53 % 5) as f64 - 2.0) * 0.7)
            })
            .collect();
        let fit = fit_ballistic(&calib, &frames, &uv, fps).expect("fit");
        assert!((fit.p0[1] - p0[1]).abs() < 0.35, "p0y {}", fit.p0[1]);
        assert!((fit.v0[1] - v0[1]).abs() < 1.2, "v0y {}", fit.v0[1]);
        let mean: f64 = fit.residuals_px.iter().sum::<f64>() / fit.residuals_px.len() as f64;
        assert!(mean > 0.1 && mean < 3.0, "mean residual {mean}");
    }

    #[test]
    fn rejects_too_few_points() {
        assert!(fit_ballistic(&demo(), &[0.0, 1.0], &[(1.0, 2.0), (3.0, 4.0)], 30.0).is_none());
    }
}
