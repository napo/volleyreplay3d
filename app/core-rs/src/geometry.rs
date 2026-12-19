//! Camera geometry, ported from `pipeline/geom.py` (OpenCV convention).
//!
//! The calibration is the one `tools/calibra.html` writes to calib.json:
//! focal length in pixels, radial distortion k1/k2, Rodrigues rotation
//! vector and translation. Scene points sit at negative depth in camera
//! coordinates, as in the Python pipeline.

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Calibration {
    pub width: f64,
    pub height: f64,
    pub f: f64,
    pub k1: f64,
    pub k2: f64,
    pub rvec: [f64; 3],
    pub tvec: [f64; 3],
}

/// Rodrigues rotation vector to a 3x3 rotation matrix (row-major).
pub fn rodrigues(rvec: [f64; 3]) -> [[f64; 3]; 3] {
    let theta = (rvec[0] * rvec[0] + rvec[1] * rvec[1] + rvec[2] * rvec[2]).sqrt();
    if theta < 1e-14 {
        return [[1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, 1.0]];
    }
    let (x, y, z) = (rvec[0] / theta, rvec[1] / theta, rvec[2] / theta);
    let (c, s) = (theta.cos(), theta.sin());
    let t = 1.0 - c;
    [
        [t * x * x + c, t * x * y - s * z, t * x * z + s * y],
        [t * x * y + s * z, t * y * y + c, t * y * z - s * x],
        [t * x * z - s * y, t * y * z + s * x, t * z * z + c],
    ]
}

impl Calibration {
    fn rotation(&self) -> [[f64; 3]; 3] {
        rodrigues(self.rvec)
    }

    /// Camera centre in court coordinates: C = -R^T t.
    pub fn camera_position(&self) -> [f64; 3] {
        let r = self.rotation();
        let t = self.tvec;
        [
            -(r[0][0] * t[0] + r[1][0] * t[1] + r[2][0] * t[2]),
            -(r[0][1] * t[0] + r[1][1] * t[1] + r[2][1] * t[2]),
            -(r[0][2] * t[0] + r[1][2] * t[1] + r[2][2] * t[2]),
        ]
    }

    /// Project a court point to image pixels; None behind the camera.
    pub fn project(&self, p: [f64; 3]) -> Option<(f64, f64)> {
        let r = self.rotation();
        let q = [
            r[0][0] * p[0] + r[0][1] * p[1] + r[0][2] * p[2] + self.tvec[0],
            r[1][0] * p[0] + r[1][1] * p[1] + r[1][2] * p[2] + self.tvec[1],
            r[2][0] * p[0] + r[2][1] * p[1] + r[2][2] * p[2] + self.tvec[2],
        ];
        if q[2] >= -1e-9 {
            return None;
        }
        let xn = q[0] / q[2];
        let yn = q[1] / q[2];
        let r2 = xn * xn + yn * yn;
        let s = 1.0 + self.k1 * r2 + self.k2 * r2 * r2;
        Some((
            self.width / 2.0 + self.f * xn * s,
            self.height / 2.0 + self.f * yn * s,
        ))
    }

    /// Unit ray in court coordinates through an image pixel
    /// (iterative undistortion, as OpenCV's undistortPoints).
    pub fn ray(&self, u: f64, v: f64) -> [f64; 3] {
        let xd = (u - self.width / 2.0) / self.f;
        let yd = (v - self.height / 2.0) / self.f;
        // Fixed-point undistortion: x = xd / (1 + k1 r^2 + k2 r^4).
        let (mut x, mut y) = (xd, yd);
        for _ in 0..20 {
            let r2 = x * x + y * y;
            let s = 1.0 + self.k1 * r2 + self.k2 * r2 * r2;
            x = xd / s;
            y = yd / s;
        }
        let r = self.rotation();
        // Court direction = R^T [x, y, 1], normalised.
        let d = [
            r[0][0] * x + r[1][0] * y + r[2][0],
            r[0][1] * x + r[1][1] * y + r[2][1],
            r[0][2] * x + r[1][2] * y + r[2][2],
        ];
        let n = (d[0] * d[0] + d[1] * d[1] + d[2] * d[2]).sqrt();
        [d[0] / n, d[1] / n, d[2] / n]
    }

    /// Intersection of a pixel ray with the horizontal plane z = height.
    pub fn ground(&self, u: f64, v: f64, height: f64) -> [f64; 3] {
        let c = self.camera_position();
        let d = self.ray(u, v);
        let lambda = (height - c[2]) / d[2];
        [
            c[0] + d[0] * lambda,
            c[1] + d[1] * lambda,
            c[2] + d[2] * lambda,
        ]
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Demo calibration from partite/demo/calib.json.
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

    #[test]
    fn camera_position_matches_demo() {
        // Known from the calibration solver check: (-9.80, 14.17, 2.20).
        let c = demo().camera_position();
        assert!((c[0] + 9.80).abs() < 0.05, "x={}", c[0]);
        assert!((c[1] - 14.17).abs() < 0.05, "y={}", c[1]);
        assert!((c[2] - 2.20).abs() < 0.05, "z={}", c[2]);
    }

    #[test]
    fn project_ground_roundtrip() {
        let calib = demo();
        for p in [[0.0, 0.0, 0.0], [4.5, 9.0, 0.0], [-4.5, -9.0, 0.0], [3.0, -3.0, 0.0]] {
            let (u, v) = calib.project(p).expect("in front of camera");
            let back = calib.ground(u, v, 0.0);
            for i in 0..3 {
                assert!((back[i] - p[i]).abs() < 1e-6, "p={p:?} back={back:?}");
            }
        }
    }

    #[test]
    fn net_top_projects_inside_frame() {
        let (u, v) = demo().project([0.0, 0.0, 2.24]).expect("in front");
        assert!(u > 0.0 && u < 1280.0 && v > 0.0 && v < 720.0);
    }
}
