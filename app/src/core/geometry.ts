// Camera projection, same convention as pipeline/geom.py:
// x grows away from the camera, y grows to the right in the image,
// z is up, the net is at y = 0. Pure module.

export interface Calibration {
  width: number;
  height: number;
  f: number;
  k1: number;
  k2: number;
  rvec: [number, number, number];
  tvec: [number, number, number];
  net_height?: number;
}

type Mat3 = [number[], number[], number[]];

export function rodrigues(rv: [number, number, number]): Mat3 {
  const th = Math.hypot(...rv);
  const [kx, ky, kz] = rv.map((v) => v / th);
  const K = [
    [0, -kz, ky],
    [kz, 0, -kx],
    [-ky, kx, 0],
  ];
  const s = Math.sin(th);
  const c = 1 - Math.cos(th);
  return [0, 1, 2].map((i) =>
    [0, 1, 2].map(
      (j) => (i === j ? 1 : 0) + s * K[i][j] + c * (K[i][0] * K[0][j] + K[i][1] * K[1][j] + K[i][2] * K[2][j]),
    ),
  ) as Mat3;
}

export function makeProjector(cal: Calibration) {
  const R = rodrigues(cal.rvec);
  const t = cal.tvec;
  return (x: number, y: number, z: number): [number, number] => {
    const px = R[0][0] * x + R[0][1] * y + R[0][2] * z + t[0];
    const py = R[1][0] * x + R[1][1] * y + R[1][2] * z + t[1];
    const pz = R[2][0] * x + R[2][1] * y + R[2][2] * z + t[2];
    const xn = px / pz;
    const yn = py / pz;
    const r2 = xn * xn + yn * yn;
    const s = 1 + cal.k1 * r2 + cal.k2 * r2 * r2;
    return [cal.width / 2 + cal.f * xn * s, cal.height / 2 + cal.f * yn * s];
  };
}

/** Camera centre in court coordinates: C = -R^T t (geom.py Cam.C). */
export function cameraCentre(cal: Calibration): [number, number, number] {
  const R = rodrigues(cal.rvec);
  const t = cal.tvec;
  return [0, 1, 2].map(
    (i) => -(R[0][i] * t[0] + R[1][i] * t[1] + R[2][i] * t[2]),
  ) as [number, number, number];
}

/** Unit ray through a pixel (iterative undistortion, as OpenCV). */
export function pixelRay(cal: Calibration, u: number, v: number): [number, number, number] {
  const xd = (u - cal.width / 2) / cal.f;
  const yd = (v - cal.height / 2) / cal.f;
  let x = xd;
  let y = yd;
  for (let i = 0; i < 20; i++) {
    const r2 = x * x + y * y;
    const s = 1 + cal.k1 * r2 + cal.k2 * r2 * r2;
    x = xd / s;
    y = yd / s;
  }
  const R = rodrigues(cal.rvec);
  const d: [number, number, number] = [
    R[0][0] * x + R[1][0] * y + R[2][0],
    R[0][1] * x + R[1][1] * y + R[2][1],
    R[0][2] * x + R[1][2] * y + R[2][2],
  ];
  const n = Math.hypot(...d);
  return [d[0] / n, d[1] / n, d[2] / n];
}

/** Intersection of a pixel ray with plane z = height (geom.py ground). */
export function groundPoint(
  cal: Calibration, u: number, v: number, height = 0,
): [number, number, number] {
  const c = cameraCentre(cal);
  const d = pixelRay(cal, u, v);
  const lam = (height - c[2]) / d[2];
  return [c[0] + d[0] * lam, c[1] + d[1] * lam, c[2] + d[2] * lam];
}
