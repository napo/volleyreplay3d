// Ball-flight physics: TypeScript mirror of the Rust core
// (core-rs/src/physics.rs), itself a port of pipeline/phys.py.
// Gravity plus quadratic drag, RK4 at 120 Hz, linear interpolation to the
// requested times. Golden tests pin it to the Python integrator's values.

export const KD = 0.03; // quadratic drag coefficient [1/m]
export const G = 9.81;
export const DT = 1 / 120;

export type Vec3 = [number, number, number];
export interface FlightSample {
  position: Vec3;
  velocity: Vec3;
}

function acceleration(v: Vec3): Vec3 {
  const speed = Math.hypot(v[0], v[1], v[2]);
  return [-KD * speed * v[0], -KD * speed * v[1], -G - KD * speed * v[2]];
}

/** Integrate from p0/v0; position/velocity at `times` (sorted, >= 0). */
export function simulateFlight(p0: Vec3, v0: Vec3, times: number[]): FlightSample[] {
  const tMax = Math.max(0, ...times);
  const n = Math.ceil(tMax / DT) + 1;
  const positions: Vec3[] = [[...p0]];
  const velocities: Vec3[] = [[...v0]];
  const p: Vec3 = [...p0];
  const v: Vec3 = [...v0];
  for (let step = 0; step < n; step++) {
    const k1 = acceleration(v);
    const k2 = acceleration([v[0] + 0.5 * DT * k1[0], v[1] + 0.5 * DT * k1[1], v[2] + 0.5 * DT * k1[2]]);
    const k3 = acceleration([v[0] + 0.5 * DT * k2[0], v[1] + 0.5 * DT * k2[1], v[2] + 0.5 * DT * k2[2]]);
    const k4 = acceleration([v[0] + DT * k3[0], v[1] + DT * k3[1], v[2] + DT * k3[2]]);
    for (let i = 0; i < 3; i++) {
      p[i] += DT * v[i] + (DT * DT / 6) * (k1[i] + k2[i] + k3[i]);
      v[i] += (DT / 6) * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]);
    }
    positions.push([...p]);
    velocities.push([...v]);
  }
  return times.map((t) => {
    const x = t / DT;
    const i0 = Math.min(Math.floor(x), n - 1);
    const w = x - i0;
    const mix = (a: Vec3, b: Vec3): Vec3 => [
      a[0] * (1 - w) + b[0] * w,
      a[1] * (1 - w) + b[1] * w,
      a[2] * (1 - w) + b[2] * w,
    ];
    return {
      position: mix(positions[i0], positions[i0 + 1]),
      velocity: mix(velocities[i0], velocities[i0 + 1]),
    };
  });
}
