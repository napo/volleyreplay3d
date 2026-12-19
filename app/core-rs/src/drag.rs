//! Drag-aware flight refinement, ported from `pipeline/phys.py` (`fitdrag`).
//!
//! Python uses scipy least_squares with a soft_l1 robust loss
//! (f_scale = 2 px), x_scale [1,1,1,3,3,3] and at most 40 function
//! evaluations. Here: Levenberg-Marquardt with a numeric Jacobian and
//! iteratively reweighted residuals implementing the same soft_l1 loss,
//! starting from the closed-form ballistic fit, as in the pipeline.
//! No external dependencies.

use crate::geometry::Calibration;
use crate::physics::simulate;

#[derive(Debug, Clone, PartialEq)]
pub struct DragFit {
    pub p0: [f64; 3],
    pub v0: [f64; 3],
    /// Reprojection residuals per observation, in pixels.
    pub residuals_px: Vec<f64>,
    pub positions: Vec<[f64; 3]>,
    pub velocities: Vec<[f64; 3]>,
    /// Residual evaluations used (Python caps this at 40).
    pub evaluations: usize,
}

const F_SCALE: f64 = 2.0;
const X_SCALE: [f64; 6] = [1.0, 1.0, 1.0, 3.0, 3.0, 3.0];
const MAX_EVALS: usize = 40;

fn residuals(
    calib: &Calibration,
    times: &[f64],
    uv: &[(f64, f64)],
    x: &[f64; 6],
) -> Vec<f64> {
    let samples = simulate([x[0], x[1], x[2]], [x[3], x[4], x[5]], times);
    let mut out = Vec::with_capacity(uv.len() * 2);
    for (sample, &(u, v)) in samples.iter().zip(uv.iter()) {
        match calib.project(sample.position) {
            Some((pu, pv)) => {
                out.push(pu - u);
                out.push(pv - v);
            }
            // Behind the camera: large constant residual pushes back.
            None => {
                out.push(1000.0);
                out.push(1000.0);
            }
        }
    }
    out
}

/// soft_l1 robust cost, as scipy: rho(s) = 2 f^2 (sqrt(1 + s/f^2) - 1),
/// summed over squared residuals, halved.
fn cost(res: &[f64]) -> f64 {
    res.iter()
        .map(|r| {
            let s = r * r;
            F_SCALE * F_SCALE * ((1.0 + s / (F_SCALE * F_SCALE)).sqrt() - 1.0)
        })
        .sum()
}

/// IRLS weight for soft_l1: w = 1 / sqrt(1 + (r/f)^2).
fn weight(r: f64) -> f64 {
    1.0 / (1.0 + (r / F_SCALE).powi(2)).sqrt()
}

fn solve6(a: &mut [[f64; 6]; 6], b: &mut [f64; 6]) -> Option<[f64; 6]> {
    for col in 0..6 {
        let pivot = (col..6).max_by(|&r1, &r2| {
            a[r1][col].abs().partial_cmp(&a[r2][col].abs()).unwrap()
        })?;
        if a[pivot][col].abs() < 1e-14 {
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

/// Refine (p0, v0) against image observations with drag physics.
/// Mirrors `phys.fitdrag`; `frames`/`uv`/`fps` as in the ballistic fit.
pub fn fit_drag(
    calib: &Calibration,
    frames: &[f64],
    uv: &[(f64, f64)],
    p0: [f64; 3],
    v0: [f64; 3],
    fps: f64,
) -> Option<DragFit> {
    if frames.len() != uv.len() || frames.len() < 3 || fps <= 0.0 {
        return None;
    }
    let times: Vec<f64> = frames.iter().map(|f| (f - frames[0]) / fps).collect();
    let mut x = [p0[0], p0[1], p0[2], v0[0], v0[1], v0[2]];
    let mut res = residuals(calib, &times, uv, &x);
    let mut evaluations = 1usize;
    let mut current_cost = cost(&res);
    let mut lambda = 1e-3_f64;

    while evaluations < MAX_EVALS {
        // Numeric Jacobian (forward differences, scaled steps).
        let m = res.len();
        let mut jac = vec![[0.0; 6]; m];
        for j in 0..6 {
            if evaluations >= MAX_EVALS {
                break;
            }
            let step = 1e-6 * X_SCALE[j];
            let mut xp = x;
            xp[j] += step;
            let rp = residuals(calib, &times, uv, &xp);
            evaluations += 1;
            for i in 0..m {
                jac[i][j] = (rp[i] - res[i]) / step;
            }
        }
        // Weighted normal equations with LM damping in scaled coordinates.
        let mut ata = [[0.0; 6]; 6];
        let mut atb = [0.0; 6];
        for i in 0..m {
            let w = weight(res[i]);
            for a in 0..6 {
                for b in 0..6 {
                    ata[a][b] += w * jac[i][a] * jac[i][b];
                }
                atb[a] -= w * jac[i][a] * res[i];
            }
        }
        let mut improved = false;
        for _ in 0..8 {
            if evaluations >= MAX_EVALS {
                break;
            }
            let mut damped = ata;
            for d in 0..6 {
                damped[d][d] += lambda * (ata[d][d] + 1e-9) / (X_SCALE[d] * X_SCALE[d])
                    * X_SCALE[d] * X_SCALE[d];
            }
            let Some(delta) = solve6(&mut damped, &mut atb.clone()) else {
                break;
            };
            let mut candidate = x;
            for j in 0..6 {
                candidate[j] += delta[j];
            }
            let candidate_res = residuals(calib, &times, uv, &candidate);
            evaluations += 1;
            let candidate_cost = cost(&candidate_res);
            if candidate_cost < current_cost {
                let gain = current_cost - candidate_cost;
                x = candidate;
                res = candidate_res;
                current_cost = candidate_cost;
                lambda = (lambda * 0.3).max(1e-9);
                improved = true;
                if gain < 1e-10 {
                    evaluations = MAX_EVALS; // converged
                }
                break;
            } else {
                lambda *= 10.0;
                if lambda > 1e9 {
                    break;
                }
            }
        }
        if !improved {
            break;
        }
    }

    let samples = simulate([x[0], x[1], x[2]], [x[3], x[4], x[5]], &times);
    let residuals_px = uv
        .iter()
        .zip(samples.iter())
        .map(|(&(u, v), s)| match calib.project(s.position) {
            Some((pu, pv)) => ((pu - u).powi(2) + (pv - v).powi(2)).sqrt(),
            None => f64::INFINITY,
        })
        .collect();
    Some(DragFit {
        p0: [x[0], x[1], x[2]],
        v0: [x[3], x[4], x[5]],
        residuals_px,
        positions: samples.iter().map(|s| s.position).collect(),
        velocities: samples.iter().map(|s| s.velocity).collect(),
        evaluations,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::fit::fit_ballistic;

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

    fn observe(calib: &Calibration, p0: [f64; 3], v0: [f64; 3], n: usize, fps: f64)
        -> (Vec<f64>, Vec<(f64, f64)>)
    {
        let frames: Vec<f64> = (0..n).map(|i| i as f64).collect();
        let times: Vec<f64> = frames.iter().map(|f| f / fps).collect();
        let uv = simulate(p0, v0, &times)
            .iter()
            .map(|s| calib.project(s.position).expect("in frame"))
            .collect();
        (frames, uv)
    }

    /// Exact drag flight: ballistic seed is biased, drag refinement
    /// recovers the truth and near-zero residuals.
    #[test]
    fn recovers_drag_flight_better_than_ballistic() {
        let calib = demo();
        let (p0, v0) = ([0.0, -9.0, 2.5], [0.5, 12.0, 4.5]);
        let (frames, uv) = observe(&calib, p0, v0, 25, 30.0);
        let seed = fit_ballistic(&calib, &frames, &uv, 30.0).expect("seed");
        let seed_mean: f64 = seed.residuals_px.iter().sum::<f64>() / seed.residuals_px.len() as f64;
        let fit = fit_drag(&calib, &frames, &uv, seed.p0, seed.v0, 30.0).expect("fit");
        let mean: f64 = fit.residuals_px.iter().sum::<f64>() / fit.residuals_px.len() as f64;
        assert!(mean < seed_mean, "drag {mean} vs ballistic {seed_mean}");
        assert!(mean < 0.05, "mean residual {mean} px");
        for i in 0..3 {
            assert!((fit.p0[i] - p0[i]).abs() < 0.02, "p0[{i}] {}", fit.p0[i]);
            assert!((fit.v0[i] - v0[i]).abs() < 0.05, "v0[{i}] {}", fit.v0[i]);
        }
        assert!(fit.evaluations <= 40);
    }

    /// One gross outlier must not wreck the fit (soft_l1 robustness).
    #[test]
    fn robust_to_outlier() {
        let calib = demo();
        let (p0, v0) = ([-1.0, 6.0, 3.0], [0.0, -9.0, 2.5]);
        let (frames, mut uv) = observe(&calib, p0, v0, 20, 30.0);
        uv[10] = (uv[10].0 + 60.0, uv[10].1 - 45.0); // wrong detection
        let seed = fit_ballistic(&calib, &frames, &uv, 30.0).expect("seed");
        let fit = fit_drag(&calib, &frames, &uv, seed.p0, seed.v0, 30.0).expect("fit");
        assert!((fit.p0[1] - p0[1]).abs() < 0.4, "p0y {}", fit.p0[1]);
        assert!((fit.v0[1] - v0[1]).abs() < 0.6, "v0y {}", fit.v0[1]);
        // The outlier keeps a large residual: reported, not hidden.
        assert!(fit.residuals_px[10] > 20.0);
    }
}
