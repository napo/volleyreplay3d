/* Camera calibration from known court points.
   World convention (the same used by the whole pipeline):
     x = across the court, grows away from the camera
     y = along the court, grows to the right in the image (net at y = 0)
     z = up
   Model: pinhole with the optical centre at the image centre, radial distortion k1, k2
   (same formulas as cv2.projectPoints). Parameters: f, rvec (Rodrigues), tvec, k1, k2.
   Error messages are in Italian because the tool interface is in Italian. */
(function (root) {
  'use strict';
  function rodrigues(r) {
    const th = Math.hypot(r[0], r[1], r[2]);
    if (th < 1e-12) return [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
    const k = [r[0] / th, r[1] / th, r[2] / th], c = Math.cos(th), s = Math.sin(th), v = 1 - c;
    return [
      [c + k[0] * k[0] * v, k[0] * k[1] * v - k[2] * s, k[0] * k[2] * v + k[1] * s],
      [k[1] * k[0] * v + k[2] * s, c + k[1] * k[1] * v, k[1] * k[2] * v - k[0] * s],
      [k[2] * k[0] * v - k[1] * s, k[2] * k[1] * v + k[0] * s, c + k[2] * k[2] * v]];
  }
  function rvecFromR(R) {
    const tr = R[0][0] + R[1][1] + R[2][2], th = Math.acos(Math.max(-1, Math.min(1, (tr - 1) / 2)));
    if (th < 1e-9) return [0, 0, 0];
    if (Math.PI - th < 1e-4) { // vicino a 180 gradi: asse dalla diagonale
      const a = [Math.sqrt(Math.max(0, (R[0][0] + 1) / 2)), Math.sqrt(Math.max(0, (R[1][1] + 1) / 2)), Math.sqrt(Math.max(0, (R[2][2] + 1) / 2))];
      if (R[0][1] < 0) a[1] = -a[1]; if (R[0][2] < 0) a[2] = -a[2]; return a.map((x) => x * th);
    }
    const s = th / (2 * Math.sin(th));
    return [s * (R[2][1] - R[1][2]), s * (R[0][2] - R[2][0]), s * (R[1][0] - R[0][1])];
  }
  // p = {f, rvec[3], tvec[3], k1, k2, width, height}
  function project(p, X) {
    const R = rodrigues(p.rvec), t = p.tvec;
    const xc = R[0][0] * X[0] + R[0][1] * X[1] + R[0][2] * X[2] + t[0], yc = R[1][0] * X[0] + R[1][1] * X[1] + R[1][2] * X[2] + t[1], zc = R[2][0] * X[0] + R[2][1] * X[1] + R[2][2] * X[2] + t[2];
    const x = xc / zc, y = yc / zc, r2 = x * x + y * y, d = 1 + p.k1 * r2 + p.k2 * r2 * r2;
    return [p.f * x * d + p.width / 2, p.f * y * d + p.height / 2];
  }
  function cameraPosition(p) { const R = rodrigues(p.rvec), t = p.tvec; return [0, 1, 2].map((j) => -(R[0][j] * t[0] + R[1][j] * t[1] + R[2][j] * t[2])); }
  function solveLinear(A, b) { // eliminazione di Gauss con pivot parziale
    const n = b.length, M = A.map((r, i) => r.concat([b[i]]));
    for (let c = 0; c < n; c++) {
      let piv = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
      if (Math.abs(M[piv][c]) < 1e-14) return null; [M[c], M[piv]] = [M[piv], M[c]];
      for (let r = c + 1; r < n; r++) { const f = M[r][c] / M[c][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
    }
    const x = new Array(n).fill(0);
    for (let r = n - 1; r >= 0; r--) { let s = M[r][n]; for (let k = r + 1; k < n; k++) s -= M[r][k] * x[k]; x[r] = s / M[r][r]; }
    return x;
  }
  function homography(pts, W, H) { // punti a terra (z=0): (X,Y) -> pixel centrati
    const A = [], b = [];
    for (const q of pts) { const X = q.world[0] / 9, Y = q.world[1] / 9, u = (q.image[0] - W / 2) / W, v = (q.image[1] - H / 2) / W;
      A.push([X, Y, 1, 0, 0, 0, -u * X, -u * Y]); b.push(u); A.push([0, 0, 0, X, Y, 1, -v * X, -v * Y]); b.push(v); }
    const N = Array.from({ length: 8 }, () => new Array(8).fill(0)), nb = new Array(8).fill(0);
    for (let i = 0; i < A.length; i++) for (let j = 0; j < 8; j++) { nb[j] += A[i][j] * b[i]; for (let k = 0; k < 8; k++) N[j][k] += A[i][j] * A[i][k]; }
    const h = solveLinear(N, nb); if (!h) return null;
    // riporta alle unita' reali: colonne /9 sul mondo, righe 1-2 * W sui pixel
    return [[h[0] * W / 9, h[1] * W / 9, h[2] * W], [h[3] * W / 9, h[4] * W / 9, h[5] * W], [h[6] / 9, h[7] / 9, 1]];
  }
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = (a) => Math.hypot(a[0], a[1], a[2]);
  function poseFromH(Hm, f) {
    const a = [0, 1, 2].map((c) => [Hm[0][c] / f, Hm[1][c] / f, Hm[2][c]]);
    const lam = 2 / (norm(a[0]) + norm(a[1])); let best = null;
    for (const s of [1, -1]) {
      let r1 = a[0].map((x) => x * s * lam), r2 = a[1].map((x) => x * s * lam); const t = a[2].map((x) => x * s * lam);
      const n1 = norm(r1); r1 = r1.map((x) => x / n1); const d = r1[0] * r2[0] + r1[1] * r2[1] + r1[2] * r2[2]; r2 = r2.map((x, i) => x - d * r1[i]); const n2 = norm(r2); r2 = r2.map((x) => x / n2);
      const r3 = cross(r1, r2), R = [[r1[0], r2[0], r3[0]], [r1[1], r2[1], r3[1]], [r1[2], r2[2], r3[2]]];
      const Cz = -(R[0][2] * t[0] + R[1][2] * t[1] + R[2][2] * t[2]);
      if (!best || Cz > best.Cz) best = { rvec: rvecFromR(R), tvec: t, Cz };
    }
    return best; // la soluzione con la camera sopra il pavimento
  }
  const KEYS = ['f', 'r0', 'r1', 'r2', 't0', 't1', 't2', 'k1', 'k2'];
  const toVec = (p) => [p.f, p.rvec[0], p.rvec[1], p.rvec[2], p.tvec[0], p.tvec[1], p.tvec[2], p.k1, p.k2];
  const fromVec = (v, p) => ({ f: v[0], rvec: [v[1], v[2], v[3]], tvec: [v[4], v[5], v[6]], k1: v[7], k2: v[8], width: p.width, height: p.height });
  function residuals(v, base, pts) { const p = fromVec(v, base), r = []; for (const q of pts) { const u = project(p, q.world); r.push(u[0] - q.image[0], u[1] - q.image[1]); } return r; }
  function refine(p0, pts, free, iters) { // Levenberg-Marquardt con jacobiano numerico
    let v = toVec(p0), r = residuals(v, p0, pts), cost = r.reduce((s, x) => s + x * x, 0), mu = 1e-3;
    const idx = free.map((k) => KEYS.indexOf(k)), step = [1e-3, 1e-6, 1e-6, 1e-6, 1e-5, 1e-5, 1e-5, 1e-6, 1e-6];
    for (let it = 0; it < (iters || 80); it++) {
      const J = idx.map((j) => { const w = v.slice(); w[j] += step[j] * Math.max(1, Math.abs(v[j])); const r2 = residuals(w, p0, pts); const h = w[j] - v[j]; return r2.map((x, i) => (x - r[i]) / h); });
      const n = idx.length, JTJ = Array.from({ length: n }, () => new Array(n).fill(0)), g = new Array(n).fill(0);
      for (let a = 0; a < n; a++) { for (let i = 0; i < r.length; i++) g[a] -= J[a][i] * r[i]; for (let b = a; b < n; b++) { let s = 0; for (let i = 0; i < r.length; i++) s += J[a][i] * J[b][i]; JTJ[a][b] = JTJ[b][a] = s; } }
      let improved = false;
      for (let tries = 0; tries < 8; tries++) {
        const A = JTJ.map((row, a) => row.map((x, b) => (a === b ? x * (1 + mu) + 1e-12 : x))), dx = solveLinear(A, g); if (!dx) { mu *= 10; continue; }
        const w = v.slice(); idx.forEach((j, a) => { w[j] += dx[a]; });
        if (!(w[0] > 50)) { mu *= 10; continue; }
        const r2 = residuals(w, p0, pts), c2 = r2.reduce((s, x) => s + x * x, 0);
        if (isFinite(c2) && c2 < cost) { const rel = (cost - c2) / cost; v = w; r = r2; cost = c2; mu = Math.max(mu / 5, 1e-9); improved = true; if (rel < 1e-10) it = 1e9; break; }
        mu *= 10;
      }
      if (!improved) break;
    }
    return { p: fromVec(v, p0), rms: Math.sqrt(cost / (r.length / 2)) };
  }
  /* pts: [{id, world:[x,y,z], image:[u,v]}]. Servono almeno 4 punti a terra (z=0) non allineati. */
  function calibrate(pts, W, H) {
    const ground = pts.filter((q) => Math.abs(q.world[2]) < 1e-9);
    if (ground.length < 4) throw new Error('Servono almeno 4 punti a terra.');
    if (pts.length < 6) throw new Error('Servono almeno 6 punti in tutto.');
    const Hm = homography(ground, W, H); if (!Hm) throw new Error('Punti a terra allineati o duplicati: scegline altri.');
    let best = null;
    for (const fr of [0.4, 0.55, 0.7, 0.9, 1.15, 1.5, 2.0, 2.6]) {
      const pose = poseFromH(Hm, fr * W); if (!pose || !isFinite(pose.rvec[0])) continue;
      const res = refine({ f: fr * W, rvec: pose.rvec, tvec: pose.tvec, k1: 0, k2: 0, width: W, height: H }, pts, ['f', 'r0', 'r1', 'r2', 't0', 't1', 't2'], 60);
      if (cameraPosition(res.p)[2] <= 0) continue;
      if (!best || res.rms < best.rms) best = res;
    }
    if (!best) throw new Error('Nessuna soluzione con la camera sopra il pavimento: controlla i punti.');
    let used = 'senza distorsione';
    if (pts.length >= 8) { const r1 = refine(best.p, pts, ['f', 'r0', 'r1', 'r2', 't0', 't1', 't2', 'k1'], 80); if (r1.rms < best.rms && Math.abs(r1.p.k1) < 1.5 && cameraPosition(r1.p)[2] > 0) { best = r1; used = 'con k1'; } }
    if (pts.length >= 14) { const r2 = refine(best.p, pts, ['f', 'r0', 'r1', 'r2', 't0', 't1', 't2', 'k1', 'k2'], 80); if (r2.rms < best.rms * 0.97 && Math.abs(r2.p.k2) < 3 && cameraPosition(r2.p)[2] > 0) { best = r2; used = 'con k1 e k2'; } }
    const residual = pts.map((q) => { const u = project(best.p, q.world); return Math.hypot(u[0] - q.image[0], u[1] - q.image[1]); });
    return { params: best.p, rms: best.rms, model: used, residual, camera: cameraPosition(best.p) };
  }
  const api = { calibrate, project, cameraPosition, rodrigues };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.CalibSolver = api;
})(typeof self !== 'undefined' ? self : this);
