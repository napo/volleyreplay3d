//! Ball-flight physics, ported from `pipeline/phys.py`.
//!
//! Gravity plus quadratic drag, RK4 at 120 Hz, linear interpolation to the
//! requested times: the same integrator, constants and interpolation as
//! Python, so results match within floating-point noise.

/// Quadratic drag coefficient [1/m] (assumed: Cd~0.4, 21 cm ball, 270 g).
pub const KD: f64 = 0.03;
pub const G: f64 = 9.81;
/// Integration step [s].
pub const DT: f64 = 1.0 / 120.0;

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Sample {
    pub position: [f64; 3],
    pub velocity: [f64; 3],
}

fn acceleration(v: [f64; 3]) -> [f64; 3] {
    let speed = (v[0] * v[0] + v[1] * v[1] + v[2] * v[2]).sqrt();
    [
        -KD * speed * v[0],
        -KD * speed * v[1],
        -G - KD * speed * v[2],
    ]
}

/// Integrate from p0/v0 and return position/velocity at `times`
/// (sorted, >= 0), mirroring `phys.sim`.
pub fn simulate(p0: [f64; 3], v0: [f64; 3], times: &[f64]) -> Vec<Sample> {
    let t_max = times.iter().copied().fold(0.0_f64, f64::max);
    let n = ((t_max / DT).ceil() as usize).max(0) + 1;
    let mut positions = Vec::with_capacity(n + 1);
    let mut velocities = Vec::with_capacity(n + 1);
    let (mut p, mut v) = (p0, v0);
    positions.push(p);
    velocities.push(v);
    for _ in 0..n {
        let k1 = acceleration(v);
        let k2 = acceleration([
            v[0] + 0.5 * DT * k1[0],
            v[1] + 0.5 * DT * k1[1],
            v[2] + 0.5 * DT * k1[2],
        ]);
        let k3 = acceleration([
            v[0] + 0.5 * DT * k2[0],
            v[1] + 0.5 * DT * k2[1],
            v[2] + 0.5 * DT * k2[2],
        ]);
        let k4 = acceleration([
            v[0] + DT * k3[0],
            v[1] + DT * k3[1],
            v[2] + DT * k3[2],
        ]);
        for i in 0..3 {
            p[i] += DT * v[i] + DT * DT / 6.0 * (k1[i] + k2[i] + k3[i]);
            v[i] += DT / 6.0 * (k1[i] + 2.0 * k2[i] + 2.0 * k3[i] + k4[i]);
        }
        positions.push(p);
        velocities.push(v);
    }
    times
        .iter()
        .map(|&t| {
            let x = t / DT;
            let i0 = (x.floor() as usize).min(n - 1);
            let w = x - i0 as f64;
            let mix = |a: [f64; 3], b: [f64; 3]| {
                [
                    a[0] * (1.0 - w) + b[0] * w,
                    a[1] * (1.0 - w) + b[1] * w,
                    a[2] * (1.0 - w) + b[2] * w,
                ]
            };
            Sample {
                position: mix(positions[i0], positions[i0 + 1]),
                velocity: mix(velocities[i0], velocities[i0 + 1]),
            }
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Golden values from the Python integrator (phys.sim replica):
    /// serve-like flight p0=(0,-9,2.5), v0=(0.5,12,4.5).
    #[test]
    fn matches_python_golden_values() {
        let out = simulate([0.0, -9.0, 2.5], [0.5, 12.0, 4.5], &[0.0, 0.5, 1.0]);
        let expected_p = [
            [0.0, -9.0, 2.5],
            [0.229283, -3.4972, 3.403177],
            [0.425414, 1.209928, 1.898049],
        ];
        let expected_v = [
            [0.5, 12.0, 4.5],
            [0.422362, 10.136687, -0.727129],
            [0.363624, 8.726983, -5.181366],
        ];
        for (i, s) in out.iter().enumerate() {
            for j in 0..3 {
                assert!((s.position[j] - expected_p[i][j]).abs() < 1e-6,
                    "t index {i} axis {j}: {} vs {}", s.position[j], expected_p[i][j]);
                assert!((s.velocity[j] - expected_v[i][j]).abs() < 1e-6,
                    "v t index {i} axis {j}: {} vs {}", s.velocity[j], expected_v[i][j]);
            }
        }
    }

    #[test]
    fn drag_slows_the_ball() {
        let out = simulate([0.0, 0.0, 10.0], [0.0, 20.0, 0.0], &[1.0]);
        assert!(out[0].velocity[1] < 20.0 && out[0].velocity[1] > 10.0);
        assert!(out[0].position[2] < 10.0);
    }
}
