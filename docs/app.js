import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

// ---------- data ----------
const D = await (await fetch('./data.json')).json();
// confirmed jersey numbers, when numeri.json sits next to data.json;
// without it the jersey shows the label digit, declared as such in the UI
const NUMBERS = await fetch('./numeri.json').then((r) => (r.ok ? r.json() : null)).catch(() => null);
function confirmedNumber(rallyIndex, label) {
  const id = NUMBERS?.assignments?.[rallyIndex]?.[label];
  const identity = NUMBERS?.identities?.find((x) => x.id === id);
  return identity?.number ?? null;
}
const FPS = D.meta.fps, PHZ = D.meta.phz, NET = D.meta.net;
const $ = (id) => document.getElementById(id);
const TEAM = { R: { name: 'Rosso', css: 'var(--red)', hex: 0xe2536a }, B: { name: 'Blu', css: 'var(--blue)', hex: 0x5b9bff } };
// the analysis frame (x along net, y along court toward the blue end, z up) is left-handed; three.js is right-handed, so y maps to +Z
const W2T = (x, y, z, out) => (out || new THREE.Vector3()).set(x, z, y);

// ---------- state ----------
const S = { ri: 0, t: 0, playing: false, rate: 1, mode: 'three', cam: 'free', who: 0, trail: true, labels: true, hall: true };
let RL = null; // current rally

// ---------- three scene ----------
const canvas = $('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0a0f1a);
scene.fog = new THREE.Fog(0x0a0f1a, 45, 95);
// soft studio reflections: they give the floor, ball and skin a sheen instead of a flat matte look
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
const camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 200);
camera.position.set(-13, 9, 13);
const orbit = new OrbitControls(camera, canvas);
orbit.enableDamping = true; orbit.dampingFactor = 0.1; orbit.maxPolarAngle = Math.PI * 0.495; orbit.minDistance = 1.5; orbit.maxDistance = 45;
orbit.target.set(0, 1, 0);

scene.add(new THREE.HemisphereLight(0xffffff, 0x4a5a78, 0.55));
const sun = new THREE.DirectionalLight(0xfff4e0, 1.55); sun.position.set(-7, 15, 5);
sun.castShadow = true; sun.shadow.mapSize.set(1536, 1536);
sun.shadow.camera.left = -14; sun.shadow.camera.right = 14; sun.shadow.camera.top = 14; sun.shadow.camera.bottom = -14;
sun.shadow.camera.near = 4; sun.shadow.camera.far = 36; sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02;
scene.add(sun); scene.add(sun.target);
// cool fill from the opposite side, like the far row of hall lights; no shadows, keeps faces readable
const fill = new THREE.DirectionalLight(0xdfe9ff, 0.35); fill.position.set(9, 10, -8); scene.add(fill);

function canvasTex(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }

// floor with regulation markings drawn into one texture: 40 x 30 m at 50 px/m
(function buildCourt() {
  const PX = 50, FW = 40, FL = 30;
  const drawFloor = (real) => canvasTex(FW * PX, FL * PX, (g, w, h) => {
    const X = (m) => w / 2 + m * PX, Y = (m) => h / 2 + m * PX; // canvas x = court length (y), canvas y = across (x)
    if (real) { // the hall as filmed: blue sports floor, yellow volleyball lines
      g.fillStyle = '#6f9cc8'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 12; i++) { g.fillStyle = `rgba(255,255,255,${0.012 + 0.01 * (i % 2)})`; g.fillRect(0, i * h / 12, w, h / 12); }
      g.fillStyle = '#77a5cf'; g.fillRect(X(-9), Y(-4.5), 18 * PX, 9 * PX);
      // sheet seams every 2 m and a little wear, so the blue is not one flat colour
      g.strokeStyle = 'rgba(30,60,110,.10)'; g.lineWidth = 1;
      for (let m = -20; m <= 20; m += 2) { g.beginPath(); g.moveTo(X(m), 0); g.lineTo(X(m), h); g.stroke(); }
      for (let m = -14; m <= 14; m += 2) { g.beginPath(); g.moveTo(0, Y(m)); g.lineTo(w, Y(m)); g.stroke(); }
      let seed = 13; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      for (let i = 0; i < 2600; i++) { g.fillStyle = `rgba(${rnd() > 0.5 ? '255,255,255' : '20,40,80'},${0.03 + rnd() * 0.05})`; g.fillRect(rnd() * w, rnd() * h, 2, 2); }
      // the basketball markings that share the centre of this gym, kept faint under the volleyball lines
      g.strokeStyle = 'rgba(245,248,252,.75)'; g.lineWidth = 0.045 * PX;
      g.beginPath(); g.arc(X(0), Y(0), 1.8 * PX, 0, Math.PI * 2); g.stroke();
      g.strokeRect(X(-14), Y(-7.5), 28 * PX, 15 * PX);
      for (const e of [-1, 1]) { g.beginPath(); g.arc(X(e * 12.425), Y(0), 6.75 * PX, e > 0 ? Math.PI * 0.62 : -Math.PI * 0.38, e > 0 ? Math.PI * 1.38 : Math.PI * 0.38); g.stroke(); }
      g.strokeStyle = 'rgba(245,248,252,.9)'; g.beginPath(); g.moveTo(X(-12), Y(-5.15)); g.lineTo(X(12), Y(-5.15)); g.stroke();
      g.strokeStyle = 'rgba(198,48,49,.8)'; g.beginPath(); g.moveTo(X(-14), Y(-5.7)); g.lineTo(X(14), Y(-5.7)); g.stroke();
      g.strokeStyle = 'rgba(31,58,120,.8)'; g.beginPath(); g.moveTo(X(-14), Y(-6.5)); g.lineTo(X(14), Y(-6.5)); g.stroke();
    } else { // presentation look: wooden playing court on a blue free zone, dark surround
      g.fillStyle = '#0c1220'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#2b5cb8'; g.beginPath(); g.roundRect(X(-14.5), Y(-7.5), 29 * PX, 15 * PX, 0.4 * PX); g.fill();
      g.fillStyle = '#3468c6'; g.fillRect(X(-14.1), Y(-7.1), 28.2 * PX, 14.2 * PX);
      // parquet: boards run along the court, 12 cm wide, staggered joints
      let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      const bw = 0.12 * PX;
      for (let y = Y(-4.5), r = 0; y < Y(4.5); y += bw, r++) {
        let x = X(-9) - rnd() * 2.2 * PX;
        while (x < X(9)) { const len = (1.6 + rnd() * 1.4) * PX, l = 62 + rnd() * 9, x0 = Math.max(x, X(-9)), x1 = Math.min(x + len, X(9));
          if (x1 > x0) { g.fillStyle = `hsl(${30 + rnd() * 5},${52 + rnd() * 8}%,${l}%)`; g.fillRect(x0, y, x1 - x0, Math.min(bw, Y(4.5) - y)); g.fillStyle = 'rgba(70,40,15,.28)'; g.fillRect(x1 - 1, y, 1, bw); }
          x += len; }
        g.fillStyle = 'rgba(70,40,15,.16)'; g.fillRect(X(-9), y, 18 * PX, 1);
      }
      const sh = g.createLinearGradient(X(-9), 0, X(9), 0); sh.addColorStop(0, 'rgba(255,255,255,.07)'); sh.addColorStop(.5, 'rgba(255,255,255,0)'); sh.addColorStop(1, 'rgba(0,0,0,.08)'); g.fillStyle = sh; g.fillRect(X(-9), Y(-4.5), 18 * PX, 9 * PX);
    }
    g.strokeStyle = real ? '#f0d24e' : '#ffffff'; g.lineWidth = (real ? 0.065 : 0.05) * PX; g.lineCap = 'butt';
    g.strokeRect(X(-9) + 1.25, Y(-4.5) + 1.25, 18 * PX - 2.5, 9 * PX - 2.5);
    const line = (x1, y1, x2, y2) => { g.beginPath(); g.moveTo(X(x1), Y(y1)); g.lineTo(X(x2), Y(y2)); g.stroke(); };
    line(0, -4.5, 0, 4.5); line(-3, -4.5, -3, 4.5); line(3, -4.5, 3, 4.5);
    g.setLineDash([0.15 * PX, 0.2 * PX]);
    for (const s of [-3, 3]) { line(s, -4.5, s, -6.25); line(s, 4.5, s, 6.25); }
    g.setLineDash([]);
    for (const e of [-9, 9]) for (const s of [-4.5, 4.5]) line(e + Math.sign(e) * 0.2, s, e + Math.sign(e) * 0.35, s);
  });
  const texWood = drawFloor(false); let texReal = null; const tex = texWood;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(FW, FL),
    new THREE.MeshPhysicalMaterial({ map: tex, roughness: 0.34, metalness: 0.0, clearcoat: 0.65, clearcoatRoughness: 0.22, envMapIntensity: 0.5 }));
  // plane local x -> three X (across, 30 m), local y -> three -Z ; texture is 40 (length) x 30 (across): rotate
  floor.rotation.x = -Math.PI / 2; floor.rotation.z = Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
  // hall shell, matched to the filmed gym: cream walls with mint/yellow horizontal stripes,
  // windows on the far end wall, wall bars and banners on the far sideline wall, no court-side
  // advertising. Single-sided walls and ceiling, so overhead/outside cameras still see the court.
  const wallTex = (windows) => canvasTex(1024, 256, (g, w, h) => {
    g.fillStyle = '#eee0b4'; g.fillRect(0, 0, w, h);
    const bands = ['#ccd6ae', '#e8d49c', '#c2d0aa', '#eee0b4', '#d2daB2'];
    bands.forEach((c, i) => { g.fillStyle = c; g.fillRect(0, 18 + i * 30, w, 30); });
    g.fillStyle = '#ecdcb0'; g.fillRect(0, 168, w, 88);
    g.fillStyle = 'rgba(120,95,50,.35)'; g.fillRect(0, 248, w, 8);
    if (windows) for (let i = 0; i < 3; i++) { const x = 90 + i * 300;
      g.fillStyle = '#aebfb2'; g.fillRect(x, 108, 250, 58); g.fillStyle = 'rgba(255,255,240,.75)'; g.beginPath(); g.ellipse(x + 60, 128, 16, 6, 0, 0, Math.PI * 2); g.ellipse(x + 180, 142, 12, 5, 0, 0, Math.PI * 2); g.fill();
      g.strokeStyle = '#7d8478'; g.lineWidth = 4; g.strokeRect(x, 108, 250, 58);
      g.lineWidth = 2; for (let k = 1; k < 5; k++) { g.beginPath(); g.moveTo(x + k * 50, 108); g.lineTo(x + k * 50, 166); g.stroke(); }
      g.beginPath(); g.moveTo(x, 137); g.lineTo(x + 250, 137); g.stroke(); }
  });
  const ceilTex = canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#e8e9e6'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#c9ccc9'; for (let x = 0; x < w; x += 86) g.fillRect(x, 0, 14, h);
    g.fillStyle = 'rgba(0,0,0,.08)'; for (let x = 14; x < w; x += 86) g.fillRect(x, 0, 3, h);
    for (let y = 64; y < h; y += 128) for (let x = 64; x < w; x += 128) {
      const r = g.createRadialGradient(x, y, 2, x, y, 34); r.addColorStop(0, 'rgba(255,252,235,1)'); r.addColorStop(0.4, 'rgba(255,246,205,.65)'); r.addColorStop(1, 'rgba(255,246,205,0)');
      g.fillStyle = r; g.beginPath(); g.arc(x, y, 34, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#fffdf2'; g.beginPath(); g.arc(x, y, 9, 0, Math.PI * 2); g.fill();
    }
  });
  ceilTex.wrapS = ceilTex.wrapT = THREE.RepeatWrapping; ceilTex.repeat.set(3, 5);
  const hall = new THREE.Group();
  const wallMat = (windows, rep) => { const t = wallTex(windows); t.wrapS = THREE.RepeatWrapping; t.repeat.set(rep, 1);
    return new THREE.MeshStandardMaterial({ map: t, roughness: 0.95, envMapIntensity: 0.22 }); };
  const mkWall = (wdt, windows, rep, px, pz, ry) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(wdt, 7.6), wallMat(windows, rep));
    m.position.set(px, 3.8, pz); m.rotation.y = ry; hall.add(m); };
  mkWall(34, false, 3, 11, 1, -Math.PI / 2);   // far sideline wall (+x): wall bars, banners, scoreboard
  mkWall(34, false, 3, -11, 1, Math.PI / 2);   // near sideline wall, behind the camera
  mkWall(22, true, 1, 0, -16, 0);             // far end wall: windows, basketball hoop
  mkWall(22, false, 2, 0, 18, Math.PI);       // near end wall
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(22, 34), new THREE.MeshBasicMaterial({ map: ceilTex, color: 0xbdbdb4 }));
  ceil.rotation.x = Math.PI / 2; ceil.position.set(0, 7.6, 1); hall.add(ceil);
  // wooden wall bars (spalliere) along the far wall, with a teal mat leaning on them
  const woodM = new THREE.MeshStandardMaterial({ color: 0xd2ab72, roughness: 0.8 });
  for (let z = -8; z <= 8.01; z += 1) { const u = new THREE.Mesh(new THREE.BoxGeometry(0.07, 2.7, 0.09), woodM); u.position.set(10.82, 1.35, z); hall.add(u); }
  for (let y = 0.25; y <= 2.65; y += 0.24) { const r = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 16, 6), woodM);
    r.rotation.x = Math.PI / 2; r.position.set(10.74, y, 0); hall.add(r); }
  const mat = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.25, 1.8), new THREE.MeshStandardMaterial({ color: 0x27636a, roughness: 0.9 }));
  mat.position.set(10.6, 0.6, 3.4); mat.rotation.z = -0.1; hall.add(mat);
  // advertising panels on the far wall, as filmed: a long white sponsor banner and the teal
  // Cassa Rurale panel. Sponsor marks on the white banner are not legible in the footage, so
  // they are reproduced as layout (crest, badge, rows of small logos), not invented names.
  const banner = (tex, wdt, hgt, pz, py) => { const edge = new THREE.MeshStandardMaterial({ color: 0xd8d4c8, roughness: 0.9 });
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.045, hgt, wdt),
      [edge, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85, envMapIntensity: 0.25 }), edge, edge, edge, edge]);
    m.position.set(10.93, py, pz); hall.add(m); };
  banner(canvasTex(1400, 280, (g, w, h) => {
    const grad = g.createLinearGradient(0, 0, 0, h); grad.addColorStop(0, '#f6f3ea'); grad.addColorStop(1, '#e7e2d2');
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#b9b2a0'; g.lineWidth = 3; g.strokeRect(4, 4, w - 8, h - 8);
    g.fillStyle = '#3a3f47'; g.fillRect(46, 40, 64, 34);
    g.fillStyle = '#f2efe6'; g.fillRect(56, 50, 44, 7); g.fillRect(56, 62, 32, 7);
    // oval crest, centre-left
    g.strokeStyle = '#4a4238'; g.lineWidth = 7; g.beginPath(); g.ellipse(430, 118, 58, 82, 0, 0, Math.PI * 2); g.stroke();
    g.lineWidth = 3; g.beginPath(); g.ellipse(430, 118, 42, 64, 0, 0, Math.PI * 2); g.stroke();
    g.fillStyle = '#8a6a3a'; g.beginPath(); g.arc(430, 96, 24, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#4a4238'; g.font = '700 30px Georgia, serif'; g.textAlign = 'center'; g.fillText('VOLLEY', 430, 168); g.textAlign = 'left';
    // dark badge, centre-right
    g.fillStyle = '#2e3138'; g.beginPath();
    for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2, r = i % 2 ? 62 : 74;
      const px = 1020 + Math.cos(a) * r, py = 112 + Math.sin(a) * r; i ? g.lineTo(px, py) : g.moveTo(px, py); }
    g.closePath(); g.fill();
    g.fillStyle = '#e8e2d2'; g.beginPath(); g.arc(1020, 100, 26, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#2e3138'; g.lineWidth = 4; g.beginPath(); g.arc(1020, 100, 26, 0, Math.PI * 2); g.stroke();
    g.beginPath(); g.moveTo(994, 100); g.quadraticCurveTo(1020, 82, 1046, 100); g.stroke();
    g.fillRect(978, 142, 84, 10);
    // headline and small print blocks
    g.fillStyle = '#565b63';
    for (const [x, y, len] of [[600, 66, 300], [600, 96, 240], [1160, 66, 190], [1160, 96, 150], [70, 120, 220], [70, 148, 180]])
      g.fillRect(x, y, len, 13);
    // two rows of small sponsor logos along the bottom
    const logoCols = ['#3a3f47', '#8a2f35', '#24507e', '#2e6f5e', '#6a5a8a', '#9a6a2a', '#44484f', '#7a3a5a'];
    for (let row = 0; row < 2; row++) for (let i = 0; i < 11; i++) {
      const x = 56 + i * 122, y = 196 + row * 40;
      g.fillStyle = logoCols[(i + row * 3) % logoCols.length];
      if ((i + row) % 3 === 0) { g.beginPath(); g.arc(x + 16, y + 13, 13, 0, Math.PI * 2); g.fill(); }
      else g.fillRect(x, y, 30, 26);
      g.fillStyle = 'rgba(70,74,82,.75)'; g.fillRect(x + 38, y + 3, 62, 8); g.fillRect(x + 38, y + 16, 46, 8);
    }
    g.fillStyle = '#8f8878'; for (const gx of [24, w / 2, w - 24]) { g.beginPath(); g.arc(gx, 18, 6, 0, Math.PI * 2); g.fill(); }
  }), 6.1, 1.18, -3.4, 3.55);
  banner(canvasTex(1200, 300, (g, w, h) => {
    const grad = g.createLinearGradient(0, 0, w, h); grad.addColorStop(0, '#17545c'); grad.addColorStop(1, '#0f3d44');
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(240,244,240,.35)'; g.lineWidth = 3; g.strokeRect(5, 5, w - 10, h - 10);
    g.fillStyle = '#f2efe6'; g.fillRect(56, 58, 150, 184);
    g.fillStyle = '#c9a86a'; g.fillRect(150, 58, 56, 70);
    g.fillStyle = '#17545c'; g.font = '700 74px Georgia, serif'; g.fillText('CR', 76, 176);
    g.fillStyle = '#f6f3ea'; g.font = 'italic 700 92px Georgia, serif';
    g.fillText('Cassa Rurale', 248, 138);
    g.font = 'italic 700 82px Georgia, serif';
    g.fillText('AltoGarda Rovereto', 248, 232);
    g.fillRect(248, 252, 880, 10);
  }), 4.4, 1.08, 1.9, 3.6);
  // small dark wall plaques either side of the panels, as filmed
  for (const pz of [-7.2, 6.4]) { const plaque = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.32, 0.32),
    new THREE.MeshStandardMaterial({ color: 0x23262c, roughness: 0.8 }));
    plaque.position.set(10.94, 2.85, pz); hall.add(plaque); }
  // scoreboard high on the far wall, showing the score before the rally
  const sbCanvas = document.createElement('canvas'); sbCanvas.width = 256; sbCanvas.height = 192;
  const sbTex = new THREE.CanvasTexture(sbCanvas); sbTex.colorSpace = THREE.SRGBColorSpace;
  const sb = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.66, 0.88),
    [0, 1, 2, 3, 4, 5].map((i) => i === 1 ? new THREE.MeshBasicMaterial({ map: sbTex }) : new THREE.MeshStandardMaterial({ color: 0x1c1e24, roughness: 0.8 })));
  sb.position.set(10.88, 6.45, 10.7); hall.add(sb);
  scene.userData.setScore = (a, b) => { const g = sbCanvas.getContext('2d');
    g.fillStyle = '#101216'; g.fillRect(0, 0, 256, 192);
    g.fillStyle = '#ff3b30'; g.font = '700 84px "Courier New", monospace'; g.textAlign = 'center';
    g.fillText(`${a}:${b}`, 128, 96);
    g.font = '700 30px "Courier New", monospace'; g.fillStyle = '#ffb03a'; g.fillText('SET 1', 128, 152);
    sbTex.needsUpdate = true; };
  scene.userData.setScore(0, 0);
  // climbing frames on the far wall, toward the near end
  const ironM = new THREE.MeshStandardMaterial({ color: 0x2c2f36, roughness: 0.6, metalness: 0.4 });
  for (let i = 0; i < 4; i++) { const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 4.6, 5), ironM);
    rope.position.set(10.7, 3.4, 12.4 + i * 1.1); hall.add(rope); }
  const climbBar = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 4.2, 6), ironM);
  climbBar.rotation.x = Math.PI / 2; climbBar.position.set(10.7, 5.7, 14.05); hall.add(climbBar);
  // basketball hoop on the far end wall
  const board = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.05, 0.05), new THREE.MeshStandardMaterial({ color: 0xf0f0ea, roughness: 0.7 }));
  board.position.set(-1.6, 3.45, -15.9); hall.add(board);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.23, 0.02, 6, 20), new THREE.MeshStandardMaterial({ color: 0xc7512c, roughness: 0.6 }));
  rim.rotation.x = Math.PI / 2; rim.position.set(-1.6, 3.05, -15.55); hall.add(rim);
  const trussM = new THREE.MeshStandardMaterial({ color: 0x2c2f36, roughness: 0.6, metalness: 0.4 });
  for (const ty of [3.85, 3.15]) { const bar = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.07, 0.07), trussM);
    bar.position.set(0.2, ty, -15.85); hall.add(bar); }
  for (let i = 0; i < 6; i++) { const diag = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.78, 0.05), trussM);
    diag.position.set(-0.9 + i * 0.44, 3.5, -15.85); diag.rotation.z = i % 2 ? 0.5 : -0.5; hall.add(diag); }
  const yellowM = new THREE.MeshStandardMaterial({ color: 0xe8b81c, roughness: 0.85 });
  for (const gx of [-1.75, 1.75]) { const ypad = new THREE.Mesh(new THREE.BoxGeometry(0.28, 2.1, 0.28), yellowM);
    ypad.position.set(gx, 1.05, -13.5); hall.add(ypad); }
  // small goal stored against the far end wall, behind the court
  const goalM = new THREE.MeshStandardMaterial({ color: 0xd8d8d2, roughness: 0.6 });
  for (const gx of [-1.5, 1.5]) { const post = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2, 8), goalM); post.position.set(gx, 1, -13.5); hall.add(post); }
  const cross = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 3, 8), goalM);
  cross.rotation.z = Math.PI / 2; cross.position.set(0, 2, -13.5); hall.add(cross);
  hall.visible = false; scene.add(hall); scene.userData.hall = hall;
  scene.userData.setLook = (real) => { if (real && !texReal) texReal = drawFloor(true); floor.material.map = real ? texReal : texWood; floor.material.needsUpdate = true; hall.visible = real; };

  // posts (seen about 0.9 m outside the sidelines in the footage), 2.55 m
  const postM = new THREE.MeshStandardMaterial({ color: 0xb8232f, roughness: 0.6 });
  for (const s of [-1, 1]) {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.55, 16), new THREE.MeshStandardMaterial({ color: 0x9aa3b2, metalness: 0.5, roughness: 0.4 })); p.position.set(s * 5.4, 1.275, 0); p.castShadow = true; scene.add(p);
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 2.05, 16), postM); pad.position.set(s * 5.4, 1.03, 0); pad.castShadow = true; scene.add(pad);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.34, 0.12, 20), new THREE.MeshStandardMaterial({ color: 0x2c333f, roughness: 0.7 })); base.position.set(s * 5.4, 0.06, 0); base.castShadow = true; scene.add(base);
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 1.8, 6), new THREE.MeshBasicMaterial({ map: canvasTex(4, 64, (g) => { for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#fff' : '#e03131'; g.fillRect(0, i * 8, 4, 8); } }) }));
    ant.position.set(s * 4.5, NET - 1 + 0.9, 0); scene.add(ant);
  }
  // referee stand on the far side (+x), as in the hall: padded body, platform and rail
  const stand = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.5, 0.8), new THREE.MeshStandardMaterial({ color: 0x24459c, roughness: 0.8 })); stand.position.set(6.0, 0.75, 0); stand.castShadow = true; scene.add(stand);
  const skirt = new THREE.Mesh(new THREE.BoxGeometry(1.05, 1.52, 1.15), new THREE.MeshStandardMaterial({ color: 0x1b357e, roughness: 0.9 }));
  skirt.position.set(6.05, 0.76, 0); skirt.castShadow = true; scene.add(skirt);
  const plat = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.07, 0.95), new THREE.MeshStandardMaterial({ color: 0x39424f, roughness: 0.6 })); plat.position.set(6.0, 1.54, 0); plat.castShadow = true; scene.add(plat);
  const railM = new THREE.MeshStandardMaterial({ color: 0x9aa3b2, metalness: 0.5, roughness: 0.4 });
  for (const dz of [-0.44, 0.44]) { const r = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.85, 8), railM); r.rotation.z = Math.PI / 2; r.position.set(6.0, 2.15, dz); scene.add(r);
    for (const dx of [-0.4, 0.4]) { const u = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.6, 8), railM); u.position.set(6.0 + dx, 1.87, dz); scene.add(u); } }
  // net: 9.5 x 1 m, top at NET
  const mesh = canvasTex(64, 64, (g) => { g.clearRect(0, 0, 64, 64); g.strokeStyle = 'rgba(232,236,238,.9)'; g.lineWidth = 4; g.strokeRect(0, 0, 64, 64); });
  mesh.wrapS = mesh.wrapT = THREE.RepeatWrapping; mesh.repeat.set(95, 10);
  // a real net sags a couple of cm in the middle; the top band follows the same curve
  const sag = (geo, topY) => { const pos = geo.attributes.position; for (let i = 0; i < pos.count; i++) { const x = pos.getX(i), y = pos.getY(i); pos.setY(i, y - 0.025 * (1 - (x / 4.75) ** 2) * ((y + topY) / (2 * topY))); } geo.computeVertexNormals(); return geo; };
  const net = new THREE.Mesh(sag(new THREE.PlaneGeometry(9.5, 1, 48, 6), 0.5),
    new THREE.MeshStandardMaterial({ map: mesh, transparent: true, alphaTest: 0.3, side: THREE.DoubleSide, roughness: 0.9 }));
  net.position.set(0, NET - 0.5, 0); net.castShadow = true;
  net.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: mesh, alphaTest: 0.3 });
  scene.add(net);
  const band = new THREE.MeshStandardMaterial({ color: 0xf4f4f0, side: THREE.DoubleSide, roughness: 0.85 });
  const top = new THREE.Mesh(sag(new THREE.PlaneGeometry(9.5, 0.07, 48, 1), 0.035), band); top.position.set(0, NET - 0.035, 0); top.castShadow = true; scene.add(top);
  const bot = new THREE.Mesh(new THREE.PlaneGeometry(9.5, 0.05), band); bot.position.set(0, NET - 0.975, 0); scene.add(bot);
  for (const s of [-1, 1]) { const sb = new THREE.Mesh(new THREE.PlaneGeometry(0.05, 1), band); sb.position.set(s * 4.5, NET - 0.5, 0); scene.add(sb);
    const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.9, 5), new THREE.MeshBasicMaterial({ color: 0x333333 })); cable.rotation.z = Math.PI / 2; cable.position.set(s * 4.95, NET - 0.03, 0); scene.add(cable); }
  // marker of the real camera position
  const c = D.meta.cam; const cm = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.4, 4), new THREE.MeshBasicMaterial({ color: 0xffd23f, wireframe: true }));
  W2T(c.pos[0], c.pos[1], c.pos[2], cm.position); cm.lookAt(W2T(c.tgt[0], c.tgt[1], c.tgt[2])); cm.rotateX(-Math.PI / 2); scene.add(cm); scene.userData.camMark = cm;
})();

// ---------- ball ----------
const ballTex = canvasTex(512, 256, (g, w, h) => {
  // curved three-colour panels, in the style of a modern match ball, with seam lines
  g.fillStyle = '#f7f5ee'; g.fillRect(0, 0, w, h);
  const panel = (x0, col, flip) => { g.fillStyle = col; g.beginPath(); g.moveTo(x0, 0);
    g.bezierCurveTo(x0 + flip * w * 0.16, h * 0.3, x0 - flip * w * 0.05, h * 0.62, x0 + flip * w * 0.1, h);
    g.lineTo(x0 + w / 3, h); g.bezierCurveTo(x0 + w / 3 - flip * w * 0.05, h * 0.62, x0 + w / 3 + flip * w * 0.16, h * 0.3, x0 + w / 3, 0); g.closePath(); g.fill(); };
  for (let i = -1; i < 3; i++) { panel(i * w / 3, i % 2 ? '#f6c90e' : '#1f4fb0', i % 2 ? 1 : -1); }
  g.strokeStyle = 'rgba(40,40,50,.35)'; g.lineWidth = 2;
  for (let i = 0; i <= 3; i++) { g.beginPath(); g.moveTo(i * w / 3, 0); g.bezierCurveTo(i * w / 3 + w * 0.1, h * 0.35, i * w / 3 - w * 0.04, h * 0.65, i * w / 3 + w * 0.05, h); g.stroke(); }
  g.fillStyle = 'rgba(20,30,60,.75)'; g.font = '700 17px Arial, sans-serif'; g.textAlign = 'center'; g.fillText('VOLLEY', w / 6, h * 0.52);
});
const ball = new THREE.Mesh(new THREE.SphereGeometry(0.105, 32, 22),
  new THREE.MeshStandardMaterial({ map: ballTex, roughness: 0.42, envMapIntensity: 0.7 }));
ball.castShadow = true; scene.add(ball);
const halo = new THREE.Mesh(new THREE.RingGeometry(0.15, 0.175, 24), new THREE.MeshBasicMaterial({ color: 0xf0a44b, side: THREE.DoubleSide, transparent: true, opacity: 0.9, depthTest: false }));
scene.add(halo);
const shadowTex = canvasTex(64, 64, (g) => { const r = g.createRadialGradient(32, 32, 2, 32, 32, 30); r.addColorStop(0, 'rgba(0,0,0,.55)'); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); });
const mkShadow = (r) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(2 * r, 2 * r), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.position.y = 0.012; return m; };
const ballShadow = mkShadow(0.22); scene.add(ballShadow);
const dropLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.25 }));
scene.add(dropLine);

// trail: one dot per video frame
const TRAIL_MAX = 160, M4 = new THREE.Matrix4();
const trail = new THREE.InstancedMesh(new THREE.SphereGeometry(0.033, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff }), TRAIL_MAX);
trail.frustumCulled = false; scene.add(trail);
const marks = new THREE.Group(); scene.add(marks);
const COL_OBS = new THREE.Color(0x4fd08a), COL_EST = new THREE.Color(0xf0a44b);

// ---------- players ----------
function limb(len, r, mat) { const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, len - 2 * r, 4, 8), mat); m.position.y = -len / 2; return m; }
// stable per-label variation: the same R3 looks the same in every rally, players differ from each other
function hashOf(s) { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967295; }
const SKINS = [0xf0c8a8, 0xe8bc98, 0xe3b48f, 0xd8a888, 0xc68e63];
const HAIRS = [0x241812, 0x2a1c12, 0x3a2a20, 0x4a3220, 0x18181c, 0x6a4a2a];
function makeFigure(team, label, displayNumber) {
  const h1 = hashOf(label), h2 = hashOf(label + 'x'), h3 = hashOf(label + 'y');
  const jerseyTex = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = team === 'R' ? '#7a1622' : '#16265c'; g.fillRect(0, 0, w, h);
    g.fillStyle = team === 'R' ? '#17181d' : '#0e1838';
    g.beginPath(); g.moveTo(0, h * 0.72); g.lineTo(w, h * 0.3); g.lineTo(w, h); g.lineTo(0, h); g.closePath(); g.fill();
    g.strokeStyle = team === 'R' ? '#f2e9e4' : '#cfe0ff'; g.lineWidth = 13;
    g.beginPath(); g.moveTo(0, h * 0.72); g.lineTo(w, h * 0.3); g.stroke();
    g.strokeStyle = team === 'R' ? '#c8323e' : '#5b9bff'; g.lineWidth = 6;
    g.beginPath(); g.moveTo(0, h * 0.8); g.lineTo(w, h * 0.38); g.stroke();
  });
  const jersey = new THREE.MeshStandardMaterial({ map: jerseyTex, roughness: 0.78, transparent: true });
  const trim = new THREE.MeshStandardMaterial({ color: team === 'R' ? 0x18181c : 0xcfe0ff, roughness: 0.8, transparent: true });
  const shorts = new THREE.MeshStandardMaterial({ color: 0x15161c, roughness: 0.9, transparent: true });
  const skin = new THREE.MeshStandardMaterial({ color: SKINS[Math.floor(h1 * SKINS.length)], roughness: 0.72, transparent: true });
  const white = new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.65, transparent: true });
  const hair = new THREE.MeshStandardMaterial({ color: HAIRS[Math.floor(h2 * HAIRS.length)], roughness: 0.88, transparent: true });
  const shoe = new THREE.MeshStandardMaterial({ color: [0xf2f2f2, 0xf2f2f2, 0xe8e4da, 0x2a2d38][Math.floor(h3 * 4)], roughness: 0.55, transparent: true });
  const mats = [jersey, trim, shorts, skin, white, hair, shoe];
  for (const m of mats) m.envMapIntensity = 0.38;
  const root = new THREE.Group(), hips = new THREE.Group(); root.add(hips);
  const pelvis = new THREE.Mesh(new THREE.CapsuleGeometry(0.105, 0.12, 4, 8), shorts); pelvis.rotation.z = Math.PI / 2; pelvis.position.y = 0.02; hips.add(pelvis);
  const torso = new THREE.Group(); torso.position.y = 0.06; hips.add(torso);
  const chest = new THREE.Mesh(new THREE.CapsuleGeometry(0.135, 0.26, 4, 10), jersey); chest.position.y = 0.26; chest.scale.z = 0.72; torso.add(chest);
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.285, 0.07, 0.2), trim); stripe.position.y = 0.36; torso.add(stripe);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.045, 0.08, 8), skin); neck.position.y = 0.52; torso.add(neck);
  const head = new THREE.Group(); head.position.y = 0.64; torso.add(head);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.1, 18, 14), skin); skull.scale.set(0.92, 1.05, 0.98); head.add(skull);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.105, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.62), hair); cap.rotation.x = -0.22; cap.scale.copy(skull.scale); head.add(cap);
  if (h3 < 0.72) { const tail = new THREE.Mesh(new THREE.CapsuleGeometry(0.035, 0.16, 4, 6), hair); tail.position.set(0, -0.04, -0.13); tail.rotation.x = 0.55; head.add(tail); }
  else if (h3 < 0.92) { const bun = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), hair); bun.position.set(0, 0.09, -0.07); head.add(bun); }
  if (h2 > 0.72) { const band = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.016, 6, 20), trim); band.rotation.x = Math.PI / 2 - 0.3; band.position.y = 0.035; head.add(band); }
  // jersey number, front and back: the confirmed number from numeri.json when
  // there is one, otherwise the label digit (real numbers are not read from video)
  const shown = displayNumber ?? label.slice(1);
  const numTex = canvasTex(96, 96, (g) => { g.clearRect(0, 0, 96, 96); g.fillStyle = team === 'R' ? '#f5e9e4' : '#e8f0ff'; g.font = `700 ${String(shown).length > 1 ? 52 : 64}px "Barlow Condensed", Arial Narrow, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(shown), 48, 52); });
  const numMat = new THREE.MeshStandardMaterial({ map: numTex, transparent: true, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -1 });
  numMat.envMapIntensity = 0.38; mats.push(numMat);
  const numBack = new THREE.Mesh(new THREE.PlaneGeometry(0.17, 0.17), numMat); numBack.position.set(0, 0.3, -0.1); numBack.rotation.y = Math.PI; torso.add(numBack);
  const numFront = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.1), numMat); numFront.position.set(0.05, 0.38, 0.1); torso.add(numFront);
  const arm = (s) => { const sh = new THREE.Group(); sh.position.set(s * 0.185, 0.46, 0); torso.add(sh); const sleeve = limb(0.12, 0.05, jersey); sh.add(sleeve); const up = limb(0.28, 0.038, skin); sh.add(up);
    const el = new THREE.Group(); el.position.y = -0.28; sh.add(el); el.add(limb(0.25, 0.033, skin)); const hand = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 6), skin); hand.position.y = -0.27; el.add(hand); return { sh, el }; };
  const leg = (s) => { const hip = new THREE.Group(); hip.position.set(s * 0.09, 0, 0); hips.add(hip); hip.add(limb(0.2, 0.075, shorts)); hip.add(limb(0.43, 0.06, skin));
    const knee = new THREE.Group(); knee.position.y = -0.43; hip.add(knee); knee.add(limb(0.42, 0.047, skin)); const pad = new THREE.Mesh(new THREE.SphereGeometry(0.062, 8, 6), shorts); pad.position.set(0, -0.02, 0.02); knee.add(pad);
    const sock = limb(0.16, 0.05, white); sock.position.y = -0.34; knee.add(sock);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.07, 0.24), shoe); foot.position.set(0, -0.455, 0.06); knee.add(foot);
    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.025, 0.25), white); sole.position.set(0, -0.5, 0.06); knee.add(sole); return { hip, knee }; };
  const fig = { root, hips, torso, head, L: arm(1), Rr: arm(-1), lL: leg(1), lR: leg(-1), mats, team, label, hScale: 0.95 + h1 * 0.09 };
  root.scale.setScalar(fig.hScale);
  fig.meshes = []; root.traverse((o) => { if (o.isMesh && o.material !== numMat) { o.castShadow = true; fig.meshes.push(o); } });
  // label sprite
  const tex = canvasTex(128, 64, (g) => { g.fillStyle = team === 'R' ? '#e2536a' : '#5b9bff'; g.beginPath(); g.roundRect(4, 8, 120, 48, 10); g.fill(); g.fillStyle = '#0d1320'; g.font = '700 34px "Barlow Condensed", Arial Narrow, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(label, 64, 34); });
  fig.tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true, opacity: 0.94 })); fig.tag.scale.set(0.52, 0.26, 1); fig.tag.renderOrder = 5; root.add(fig.tag);
  fig.shadow = mkShadow(0.45); scene.add(fig.shadow);
  root.userData.fig = fig; scene.add(root); return fig;
}
const figs = []; // pool
const ghost = makeFigure('B', '?'); ghost.root.visible = false; ghost.shadow.visible = false;
// first referee on the stand, in black as filmed; part of the hall, hidden in the presentation look
const referee = makeFigure('B', ''); referee.tag.visible = false; referee.shadow.visible = false;
referee.mats[0].color.setHex(0x17181d); referee.mats[1].color.setHex(0x17181d); referee.mats[2].color.setHex(0x17181d);
referee.root.position.set(6.0, 1.58, 0); referee.root.rotation.y = -Math.PI / 2; referee.hips.position.y = 0.95;
scene.userData.hall.add(referee.root);
// people around the court as filmed: coach in black on the near sideline and the orange-shirted official at the far end.
// Static and generic: they are set dressing, not tracked people.
function bystander(label, top, bottom, px, py, pz, ry, seated) {
  const f = makeFigure('B', label); f.tag.visible = false; f.shadow.visible = false;
  f.mats[0].map = null; f.mats[0].color.setHex(top); f.mats[0].needsUpdate = true;
  f.mats[1].color.setHex(top); f.mats[2].color.setHex(bottom);
  f.root.position.set(px, py, pz); f.root.rotation.y = ry;
  if (seated) { f.hips.position.y = 0.15;
    f.lL.hip.rotation.x = f.lR.hip.rotation.x = -Math.PI / 2;
    f.lL.knee.rotation.x = f.lR.knee.rotation.x = Math.PI / 2;
    f.L.sh.rotation.x = f.Rr.sh.rotation.x = -0.35;
  } else f.hips.position.y = 0.95;
  scene.userData.hall.add(f.root); return f;
}
bystander('coach', 0x17181d, 0x17181d, -5.7, 0, 0.6, Math.PI / 2, false);
bystander('official', 0xe85d1f, 0x23252c, -3.6, 0, -11.6, 0.7, false);

const TH = 0.43, SH = 0.42, FOOT = 0.115;
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
const win = (d, a, b, c, e) => sm(-a, -b, d) * (1 - sm(c, e, d)); // d = t - te
function angLerp(a, b, t) { let d = ((b - a + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI; return a + d * t; }
const DEG = Math.PI / 180;

// player tracks arrive at 10 Hz; linear steps make velocity jump at every sample and the run
// cycle stutter. Catmull-Rom through the same points keeps every observed position exact and
// only smooths between them.
function cr(p0, p1, p2, p3, u) { const u2 = u * u, u3 = u2 * u; return 0.5 * ((2 * p1) + (-p0 + p2) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u2 + (-p0 + 3 * p1 - 3 * p2 + p3) * u3); }
function sampleTrack(p, t) { const n = p.x.length, f = Math.max(0, Math.min(n - 1.001, t * PHZ)), i = Math.floor(f), u = f - i;
  const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 2);
  return [cr(p.x[a], p.x[i], p.x[i + 1], p.x[b], u), cr(p.y[a], p.y[i], p.y[i + 1], p.y[b], u), p.o.charCodeAt(Math.round(f)) === 49]; }
function ballAt(t) { const b = RL.ball, n = b.s.length; const f = Math.max(0, Math.min(n - 1.001, t * FPS)); const i = Math.floor(f), u = f - i; const a = b.p[i], c = b.p[i + 1]; const st = +b.s[i];
  if (!a) return null; if (!c) return { x: a[0], y: a[1], z: a[2], st }; return { x: lerp(a[0], c[0], u), y: lerp(a[1], c[1], u), z: lerp(a[2], c[2], u), st }; }
function ballSpeed(t) { const a = ballAt(t - 1 / 60), b = ballAt(t + 1 / 60); if (!a || !b) return null; return Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) * 30; }

const ACT = { ricezione: 'pass', difesa: 'pass', alzata: 'set', attacco: 'spike', 'attacco di seconda': 'spike', 'pallonetto/free ball': 'tip', muro: 'block', battuta: 'serve', tocco: 'pass', 'tocco (stimato)': 'pass', 'ricezione (stimata)': 'pass' };
const tmpV = new THREE.Vector3();
function poseFigure(fig, p, t, evs, inPlay) {
  const [x, y, obs] = sampleTrack(p, t); const [x0, y0] = sampleTrack(p, t - 0.3), [x1, y1] = sampleTrack(p, t + 0.3);
  const vx = (x1 - x0) / 0.6, vy = (y1 - y0) / 0.6, sp = Math.hypot(vx, vy);
  // strongest action for this player
  let act = null, aw = 0, ae = null;
  for (const e of evs) { const d = t - e.t; if (d < -0.6 || d > 0.6) continue; const k = ACT[e.type] || 'pass'; const w = k === 'spike' || k === 'serve' || k === 'block' ? win(d, 0.5, 0.2, 0.15, 0.5) : win(d, 0.45, 0.15, 0.1, 0.4); if (w > aw) { aw = w; act = k; ae = e; } }
  // heading: face the net, lean toward movement when running, face the ball when playing it
  let head = fig.team === 'R' ? 0 : Math.PI;
  if (sp > 1.2) head = angLerp(head, Math.atan2(vx, vy), Math.min(1, (sp - 1.2) / 2.5) * 0.75);
  if (ae && (act === 'pass' || act === 'set')) { const b = ballAt(Math.min(ae.t, t + 0.25)) || { x: ae.x, y: ae.y }; const dx = b.x - x, dy = b.y - y; if (Math.hypot(dx, dy) > 0.25) head = angLerp(head, Math.atan2(dx, dy), aw * 0.8); }
  // base stance + run cycle
  const run = Math.min(1, sp / 3.5);
  const ph = p.ph ? (() => { const f = Math.max(0, Math.min(p.ph.length - 1.001, t * PHZ)), i = Math.floor(f); return lerp(p.ph[i], p.ph[i + 1], f - i); })() : 0;
  let crouch = (inPlay ? 0.28 : 0.1) * (1 - run * 0.5);
  let lean = 0.1 + 0.25 * crouch + 0.15 * run, jump = 0, twist = 0;
  // ready bounce while waiting in play: small, out of phase per player, gone when running or playing the ball
  const bounce = inPlay && sp < 0.7 && !act ? 0.018 * Math.sin(t * Math.PI * 3.1 + fig.hScale * 37) : 0;
  let aL = { f: 20 + 30 * crouch, e: 45, ab: 8 }, aR = { f: 20 + 30 * crouch, e: 45, ab: 8 };
  const sw = Math.sin(ph) * run; aL.f += -45 * sw; aR.f += 45 * sw; aL.e += 35 * run; aR.e += 35 * run; twist = sw * 0.14;
  let tL = sw * 38, tR = -sw * 38, kL = run * 45 * Math.max(0, Math.cos(ph)), kR = run * 45 * Math.max(0, -Math.cos(ph));
  if (act) { const d = t - ae.t, w = aw; const mix = (o, f, e, ab) => { o.f = lerp(o.f, f, w); o.e = lerp(o.e, e, w); o.ab = lerp(o.ab, ab, w); };
    if (act === 'pass') { crouch = lerp(crouch, ae.z < 0.7 ? 0.95 : 0.65, w); lean = lerp(lean, 0.5, w); mix(aL, 62, 4, -14); mix(aR, 62, 4, -14); tL *= 1 - w; tR *= 1 - w; }
    else if (act === 'set') { crouch = lerp(crouch, d < 0 ? 0.35 : 0.05, w); lean = lerp(lean, -0.05, w); const e = d < 0 ? 75 : 20; mix(aL, 160, e, 12); mix(aR, 160, e, 12); jump = ae.z > 2.35 ? Math.max(0, Math.min(0.35, ae.z - 2.3)) * Math.max(0, 1 - (d / 0.28) ** 2) : 0; }
    else if (act === 'block') { const J = Math.max(0.12, Math.min(0.5, ae.z - 2.3)), T = Math.sqrt(2 * J / 9.81); jump = Math.abs(d) < T ? J * (1 - (d / T) ** 2) : 0; crouch = lerp(crouch, Math.abs(d) < T ? 0 : 0.55, w); lean = lerp(lean, 0, w); mix(aL, 176, 4, 6); mix(aR, 176, 4, 6); }
    else { const J = act === 'tip' ? Math.max(0.05, Math.min(0.4, ae.z - 2.3)) : act === 'serve' ? Math.max(0.05, Math.min(0.45, ae.z - 2.35)) : Math.max(0.2, Math.min(0.75, ae.z - 2.4)); const T = Math.sqrt(2 * J / 9.81);
      jump = Math.abs(d) < T ? J * (1 - (d / T) ** 2) : 0; crouch = lerp(crouch, Math.abs(d) < T ? 0.05 : 0.6, w); lean = lerp(lean, d < 0 ? -0.18 : 0.3, w);
      const hit = d < 0 ? lerp(205, 168, sm(-0.14, 0, d)) : lerp(168, 35, sm(0, 0.22, d)); mix(aR, hit, d < -0.05 ? 95 : 8, 10); mix(aL, d < 0 ? 130 : 20, 20, 10); if (Math.abs(d) < T) { kL = lerp(kL, 60, w * (d < 0 ? 1 : 0.3)); kR = lerp(kR, 60, w * (d < 0 ? 1 : 0.3)); }
      twist = lerp(twist, d < 0 ? lerp(-0.55, 0, sm(-0.35, 0, d)) : lerp(0, 0.42, sm(0, 0.25, d)), w); }
  }
  const hipA = crouch * 60, knee = crouch * 105;
  const hipY = FOOT + SH * Math.cos((knee - hipA) * DEG) + TH * Math.cos(hipA * DEG) + jump + bounce;
  W2T(x, y, 0, fig.root.position); fig.root.rotation.y = head;
  fig.hips.position.y = hipY; fig.torso.rotation.x = lean; fig.torso.rotation.y = twist;
  fig.lL.hip.rotation.x = -(hipA + tL) * DEG; fig.lR.hip.rotation.x = -(hipA + tR) * DEG; fig.lL.knee.rotation.x = (knee + kL) * DEG; fig.lR.knee.rotation.x = (knee + kR) * DEG;
  fig.L.sh.rotation.x = -aL.f * DEG - lean; fig.Rr.sh.rotation.x = -aR.f * DEG - lean; fig.L.sh.rotation.z = aL.ab * DEG; fig.Rr.sh.rotation.z = -aR.ab * DEG; fig.L.el.rotation.x = -aL.e * DEG; fig.Rr.el.rotation.x = -aR.e * DEG;
  // eyes on the ball while it is in play, within what a neck can do
  const bp = inPlay ? ballAt(t) : null;
  if (bp && bp.st !== 3) { const dx = bp.x - x, dy = bp.y - y, dist = Math.hypot(dx, dy);
    let yaw = Math.atan2(dx, dy) - head; yaw = ((yaw + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
    fig.head.rotation.y = Math.max(-0.75, Math.min(0.75, yaw)) * 0.8;
    fig.head.rotation.x = -Math.max(-0.45, Math.min(0.6, Math.atan2(bp.z - 1.6, Math.max(dist, 0.4)))) * 0.75 - lean * 0.45;
  } else { fig.head.rotation.y = 0; fig.head.rotation.x = -lean * 0.45; }
  const op = obs ? 1 : 0.42; for (const m of fig.mats) { m.opacity = op; m.depthWrite = obs; }
  for (const m of fig.meshes) m.castShadow = obs; // an estimated player casts no solid shadow
  fig.tag.position.y = hipY + 1.02; fig.shadow.position.set(fig.root.position.x, 0.011, fig.root.position.z);
  fig.shadow.material.opacity = (obs ? Math.max(0.3, 1 - jump) : 0.3) * 0.55;
  fig.eye = (hipY + 0.72) * fig.hScale; fig.heading = head; fig.obs = obs;
}

// ---------- rally loading ----------
function loadRally(i, keepTime) {
  S.ri = i; RL = D.rallies[i]; if (!keepTime) S.t = 0; S.playing = false;
  // figures
  while (figs.length < RL.pl.length) figs.push(null);
  figs.forEach((f) => { if (f) { scene.remove(f.root); scene.remove(f.shadow); } }); figs.length = 0;
  RL.pl.forEach((p) => { if (!p.ph) { // run-cycle phase integrated from distance, with a stride that lengthens with speed: feet stop sliding
      p.ph = [0]; for (let k = 1; k < p.x.length; k++) { const d = Math.hypot(p.x[k] - p.x[k - 1], p.y[k] - p.y[k - 1]);
        const cycle = Math.min(2.25, Math.max(0.95, 0.95 + 0.34 * d * PHZ)); p.ph.push(p.ph[k - 1] + d / cycle * Math.PI * 2); } }
    figs.push(makeFigure(p.team, p.id, confirmedNumber(i, p.id))); });
  RL.evBy = RL.pl.map((_, k) => RL.ev.filter((e) => e.pl === k));
  // contact markers
  marks.clear(); RL.ev.forEach((e) => { if (e.kind === 'lost') return; const r = new THREE.Mesh(new THREE.TorusGeometry(0.2, e.obs ? 0.022 : 0.012, 6, 24), new THREE.MeshBasicMaterial({ color: TEAM[e.team].hex, transparent: true, opacity: e.obs ? 0.95 : 0.6 })); W2T(e.x, e.y, e.z, r.position); r.userData.t = e.t; marks.add(r); });
  // server out of frame -> ghost
  const sv = RL.ev[0]; ghost.root.visible = false; ghost.shadow.visible = false; RL.ghost = sv && sv.kind === 'serve' && sv.pl < 0 ? sv : null;
  if (S.vf !== RL.vf) { S.vf = RL.vf; video.src = './' + D.meta.videos[RL.vf]; }
  buildRallyUI(); syncVideo(true); updateTransport();
}

// ---------- UI ----------
const video = $('vid'); video.addEventListener('loadedmetadata', () => syncVideo(true));
function fmt(x, d = 1) { return x.toFixed(d).replace('.', ','); }
function buildList() {
  const box = $('rallies'); let html = '';
  D.rallies.forEach((r, i) => {
    html += `<button class="rl" data-i="${i}" aria-current="false"><span class="n">${i + 1}</span><span><span class="s">${r.score[0]}-${r.score[1]}</span> <span class="dot ${r.winner}" title="Punto ${TEAM[r.winner].name}"></span><div class="m">${fmt(r.dur)} s · ${r.ev.filter((e) => e.kind !== 'floor' && e.kind !== 'lost').length} tocchi</div>
      <div class="bar" title="Palla: osservata ${r.q.obs}% · stimata ${r.q.est}% · non tracciata ${r.q.lost}%"><span style="width:${r.q.obs}%;background:var(--obs)"></span><span style="width:${r.q.est}%;background:var(--est)"></span></div></span><span class="m">${Math.floor(r.t0 / 60)}:${String(Math.floor(r.t0 % 60)).padStart(2, '0')}</span></button>`;
    for (const g of D.meta.missing) if (g.after === i) html += `<div class="gap">${g.text}</div>`;
  });
  box.innerHTML = html; box.addEventListener('click', (e) => { const b = e.target.closest('.rl'); if (b) loadRally(+b.dataset.i); });
}
function buildRallyUI() {
  document.querySelectorAll('.rl').forEach((b) => b.setAttribute('aria-current', +b.dataset.i === S.ri ? 'true' : 'false'));
  const cur = document.querySelector('.rl[aria-current="true"]'); if (cur && cur.scrollIntoView) cur.scrollIntoView({ block: 'nearest' });
  $('sR').textContent = RL.before[0]; $('sB').textContent = RL.before[1];
  if (scene.userData.setScore) scene.userData.setScore(RL.before[0], RL.before[1]);
  $('rtitle').textContent = `Scambio ${S.ri + 1} di ${D.rallies.length} · video ${Math.floor(RL.t0 / 60)}:${String(Math.floor(RL.t0 % 60)).padStart(2, '0')} · batte ${TEAM[RL.server].name}`;
  $('sum').innerHTML = `<div class="w" style="color:${TEAM[RL.winner].css}">Punto ${TEAM[RL.winner].name} <span style="color:var(--ink)">${RL.score[0]}-${RL.score[1]}</span></div>
    <p>${RL.reason}</p><div class="q"><span>Palla osservata nel video</span><b class="st-1">${RL.q.obs}%</b><span>Palla stimata</span><b class="st-2">${RL.q.est}%</b><span>Palla non tracciata</span><b class="st-0">${RL.q.lost}%</b><span>Giocatrici rilevate (media)</span><b>${RL.q.pl}%</b><span>Giocatrici tracciate</span><b>${RL.pl.filter((p) => p.team === 'R').length} R · ${RL.pl.filter((p) => p.team === 'B').length} B</b></div>`;
  $('events').innerHTML = RL.ev.map((e, k) => { const who = e.pl >= 0 ? RL.pl[e.pl].id : (e.kind === 'serve' ? 'battitrice non rilevata' : e.kind === 'contact' ? 'giocatrice non identificata' : '');
    const det = e.kind === 'lost' ? 'da qui la palla non è più tracciata' : `h ≈ ${fmt(e.z)} m${e.v ? ` · uscita ≈ ${Math.round(e.v * 3.6)} km/h` : ''}`;
    return `<button class="ev ${e.team}" data-k="${k}"><span class="t">${fmt(e.t, 2)} s</span><span><span class="k">${e.type}</span>${e.kind === 'lost' ? '' : `<span class="pill ${e.obs ? 'o' : 'e'}">${e.obs ? 'osservato' : 'stimato'}</span>`}<div class="d">${TEAM[e.team].name}${who ? ' · ' + who : ''} · ${det}</div></span></button>`; }).join('') || '<p style="color:var(--mute)">Nessun tocco tracciato.</p>';
  const sel = $('who'); sel.innerHTML = RL.pl.map((p, k) => `<option value="${k}">${p.id}</option>`).join(''); S.who = Math.min(S.who, RL.pl.length - 1); sel.value = S.who;
  // timeline
  const n = RL.ball.s.length; let segs = '', a = 0; const col = { 0: 'var(--line)', 1: 'var(--obs)', 2: 'var(--est)', 3: 'var(--panel2)' };
  for (let f = 1; f <= n; f++) if (f === n || RL.ball.s[f] !== RL.ball.s[a]) { segs += `<span style="position:absolute;top:0;bottom:0;left:${a / n * 100}%;width:${(f - a) / n * 100}%;background:${col[RL.ball.s[a]]}"></span>`; a = f; }
  $('track').innerHTML = segs;
  $('marks').innerHTML = RL.ev.filter((e) => e.kind !== 'lost').map((e) => `<i class="${e.obs ? '' : 'e'}" style="left:${e.t / RL.dur * 100}%;background:${TEAM[e.team].css};border-color:${e.obs ? 'var(--bg)' : TEAM[e.team].css}" title="${e.type}"></i>`).join('');
}
$('events').addEventListener('click', (e) => { const b = e.target.closest('.ev'); if (b) seek(Math.max(0, RL.ev[+b.dataset.k].t - 0.5)); });
$('notes').innerHTML = D.meta.notes.map((n) => `<li>${n}</li>`).join('');

const CAMS = [['free', 'Libera'], ['tv', 'TV'], ['top', "Dall'alto"], ['side', 'Bordo campo'], ['orig', 'Camera reale'], ['follow', 'Segui'], ['fp', 'Prima persona']];
$('cams').innerHTML = CAMS.map(([k, n]) => `<button class="chip" data-c="${k}" aria-pressed="${k === S.cam}">${n}</button>`).join('');
$('cams').addEventListener('click', (e) => { const b = e.target.closest('[data-c]'); if (b) setCam(b.dataset.c); });
$('rate').innerHTML = [0.1, 0.25, 0.5, 1].map((r) => `<button data-r="${r}" aria-pressed="${r === 1}">${r}×</button>`).join('');
$('rate').addEventListener('click', (e) => { const b = e.target.closest('[data-r]'); if (!b) return; S.rate = +b.dataset.r; video.playbackRate = S.rate; $('rate').querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x === b)); });
$('mode').addEventListener('click', (e) => { const b = e.target.closest('[data-m]'); if (!b) return; S.mode = b.dataset.m; $('views').className = S.mode; $('mode').querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x === b)); if (S.mode === 'split' && !S.splitSeen) { S.splitSeen = true; setCam('orig'); } resize(); syncVideo(true); if (S.playing && S.mode !== 'three') video.play().catch(() => {}); if (S.mode === 'three') video.pause(); });
$('play').addEventListener('click', () => toggle());
$('prevF').addEventListener('click', () => { pause(); seek(S.t - 1 / FPS); }); $('nextF').addEventListener('click', () => { pause(); seek(S.t + 1 / FPS); });
$('prevR').addEventListener('click', () => loadRally(Math.max(0, S.ri - 1))); $('nextR').addEventListener('click', () => loadRally(Math.min(D.rallies.length - 1, S.ri + 1)));
$('seek').addEventListener('input', (e) => seek(+e.target.value / 1000 * RL.dur));
$('oTrail').addEventListener('click', (e) => { S.trail = !S.trail; e.currentTarget.setAttribute('aria-pressed', S.trail); });
$('oLab').addEventListener('click', (e) => { S.labels = !S.labels; e.currentTarget.setAttribute('aria-pressed', S.labels); });
$('oHall').addEventListener('click', (e) => { S.hall = !S.hall; e.currentTarget.setAttribute('aria-pressed', S.hall); scene.userData.setLook(S.hall); });
$('who').addEventListener('change', (e) => { S.who = +e.target.value; if (S.cam !== 'fp' && S.cam !== 'follow') setCam('follow'); });
addEventListener('keydown', (e) => { if (e.target.tagName === 'SELECT') return; if (e.code === 'Space') { e.preventDefault(); toggle(); } else if (e.key === 'ArrowLeft') { pause(); seek(S.t - 1 / FPS); } else if (e.key === 'ArrowRight') { pause(); seek(S.t + 1 / FPS); } else if (e.key === '[') $('prevR').click(); else if (e.key === ']') $('nextR').click(); });

function videoOn() { return S.mode !== 'three'; }
function syncVideo(force) { if (!videoOn() && !force) return; const vt = RL.vt + S.t; if (Math.abs(video.currentTime - vt) > 0.04 || force) { try { video.currentTime = vt; } catch (e) {} } }
function play() { if (S.t >= RL.dur - 0.02) S.t = 0; S.playing = true; if (videoOn()) { syncVideo(true); video.playbackRate = S.rate; video.play().catch(() => {}); } updateTransport(); }
function pause() { S.playing = false; video.pause(); updateTransport(); }
function toggle() { S.playing ? pause() : play(); }
function seek(t) { S.t = Math.max(0, Math.min(RL.dur, t)); syncVideo(videoOn()); updateTransport(); }
function updateTransport() { $('play').textContent = S.playing ? 'Pausa' : 'Play'; $('seek').value = Math.round(S.t / RL.dur * 1000); $('clock').textContent = `${fmt(S.t, 2)} / ${fmt(RL.dur, 2)} s`; }

// pick a player in the 3D view
const ray = new THREE.Raycaster(); let downAt = null;
canvas.addEventListener('pointerdown', (e) => { downAt = [e.clientX, e.clientY]; });
canvas.addEventListener('pointerup', (e) => { if (!downAt || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 5) return; const r = canvas.getBoundingClientRect(); ray.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1), camera);
  const hit = ray.intersectObjects(figs.map((f) => f.root), true)[0]; if (!hit) return; let o = hit.object; while (o && !o.userData.fig) o = o.parent; const k = figs.indexOf(o.userData.fig); if (k >= 0) { S.who = k; $('who').value = k; setCam('follow'); } });

// ---------- cameras ----------
const camLook = new THREE.Vector3(0, 1, 0), fpLook = new THREE.Vector3();
function setCam(k) {
  S.cam = k; document.querySelectorAll('#cams .chip').forEach((b) => b.setAttribute('aria-pressed', b.dataset.c === k));
  orbit.enabled = k === 'free' || k === 'follow'; camera.up.set(0, 1, 0); camera.fov = 50; camera.near = 0.1;
  if (k === 'free') { camera.position.set(-13, 9, 13); orbit.target.set(0, 1, 0); }
  if (k === 'follow') { const f = figs[S.who]; if (f) { orbit.target.copy(f.root.position).setY(1.1); camera.position.copy(orbit.target).add(new THREE.Vector3(-3.5, 3, f.team === 'R' ? -5.5 : 5.5)); } }
  if (k === 'top') { camera.up.set(1, 0, 0); camera.position.set(0, 26, 0); camera.fov = 48; }
  if (k === 'orig') { const c = D.meta.cam; W2T(c.pos[0], c.pos[1], c.pos[2], camera.position); camera.fov = c.fov; camera.lookAt(W2T(c.tgt[0], c.tgt[1], c.tgt[2])); }
  if (k === 'fp') { camera.fov = 78; camera.near = 0.05; fpLook.set(0, 0, 0); }
  camera.updateProjectionMatrix(); resize();
}
function updateCamera(b) {
  const bz = b ? b.y : 0, bx = b ? b.x : 0, by = b ? b.z : 1;
  if (S.cam === 'free') orbit.update();
  else if (S.cam === 'follow') { const f = figs[S.who]; if (f) { tmpV.copy(f.root.position).setY(1.1).sub(orbit.target); orbit.target.add(tmpV); camera.position.add(tmpV); } orbit.update(); }
  else if (S.cam === 'tv') { camera.position.set(-16, 7.5, 0); camLook.lerp(tmpV.set(0, 1.4, bz * 0.45), 0.08); camera.lookAt(camLook); }
  else if (S.cam === 'top') { camera.position.set(0, 26, 0); camera.lookAt(0, 0, 0); }
  else if (S.cam === 'side') { camera.position.set(-7.6, 1.5, 5.5); camLook.lerp(tmpV.set(bx * 0.5 + 1, Math.max(1.2, by * 0.6), bz * 0.7), 0.1); camera.lookAt(camLook); }
  else if (S.cam === 'fp') { const f = figs[S.who]; if (f) { camera.position.set(f.root.position.x, f.eye, f.root.position.z); const dir = tmpV.set(Math.sin(f.heading), 0, Math.cos(f.heading)); const tgt = b && b.st !== 3 ? new THREE.Vector3(bx, by, bz) : camera.position.clone().addScaledVector(dir, 6).setY(1.6);
      if (fpLook.lengthSq() === 0) fpLook.copy(tgt); fpLook.lerp(tgt, 0.18); camera.position.addScaledVector(dir, 0.12); camera.lookAt(fpLook); } }
}

// ---------- frame ----------
function resize() { const el = $('v3d'); const w = el.clientWidth, h = el.clientHeight; if (!w || !h) return; renderer.setSize(w, h, false); camera.aspect = w / h;
  if (S.cam === 'orig') { const c = D.meta.cam, hf = Math.atan(Math.tan(c.fov * DEG / 2) * 16 / 9); camera.fov = camera.aspect >= 16 / 9 ? c.fov : 2 * Math.atan(Math.tan(hf) / camera.aspect) / DEG; } // keep the footage's horizontal framing
  camera.updateProjectionMatrix(); }
new ResizeObserver(resize).observe($('v3d'));
const STN = { 0: 'non tracciata', 1: 'osservata', 2: 'stimata', 3: 'in mano alla battitrice (stimato)' };
let last = performance.now(), lastRead = '';
function render(t) {
  const b = ballAt(t); const firstT = RL.ev.length ? RL.ev[0].t : 1e9, lastT = RL.ev.length ? RL.ev[RL.ev.length - 1].t : 0; const inPlay = t > firstT - 1.5 && t < lastT + 1.2;
  RL.pl.forEach((p, k) => { poseFigure(figs[k], p, t, RL.evBy[k], inPlay); figs[k].tag.visible = S.labels && !(S.cam === 'fp' && k === S.who); figs[k].root.visible = !(S.cam === 'fp' && k === S.who); });
  if (RL.ghost) { const e = RL.ghost, on = t < e.t + 0.6; ghost.root.visible = ghost.shadow.visible = on; if (on) { ghost.team = e.team; poseFigure(ghost, { x: [e.x, e.x], y: [e.y, e.y], o: '00', ph: [0, 0] }, t, [e], true); ghost.tag.visible = S.labels; ghost.mats[0].color.setHex(e.team === 'R' ? 0x8c1f2e : 0x1d2f6b); } }
  const show = !!b; ball.visible = ballShadow.visible = dropLine.visible = show; halo.visible = show && b.st === 2;
  if (show) { W2T(b.x, b.y, b.z, ball.position);
    // spin around the axis across the flight direction, faster when the ball is faster;
    // a float serve barely turns. Stateless in t, so scrubbing shows the same ball.
    const bPrev = ballAt(t - 0.05), bNext = ballAt(t + 0.05);
    if (bPrev && bNext) { tmpV.set(bNext.x - bPrev.x, bNext.z - bPrev.z, bNext.y - bPrev.y);
      const spd = tmpV.length() * 10; if (spd > 0.5) { tmpV.normalize(); const axis = new THREE.Vector3(0, 1, 0).cross(tmpV);
        if (axis.lengthSq() > 0.01) ball.quaternion.setFromAxisAngle(axis.normalize(), t * Math.min(14, 1.5 + spd * 0.55)); } }
    ball.castShadow = b.st === 1;
    ballShadow.position.set(ball.position.x, 0.013, ball.position.z); const s = 1 + b.z * 0.25; ballShadow.scale.set(s, s, s); ballShadow.material.opacity = Math.max(0.15, 1 - b.z / 6) * 0.7;
    dropLine.geometry.setFromPoints([ball.position, new THREE.Vector3(ball.position.x, 0.01, ball.position.z)]); halo.position.copy(ball.position); halo.quaternion.copy(camera.quaternion); }
  trail.visible = S.trail; { const f1 = Math.min(RL.ball.s.length - 1, Math.floor(t * FPS)), f0 = Math.max(0, f1 - 150); let c = 0;
    for (let f = f0; f <= f1; f++) { const p = RL.ball.p[f], st = +RL.ball.s[f]; if (!p || (st !== 1 && st !== 2)) continue; const sc = (st === 1 ? 1 : 0.62) * (0.45 + 0.55 * (f - f0) / 150); M4.makeScale(sc, sc, sc).setPosition(p[0], p[2], p[1]); trail.setMatrixAt(c, M4); trail.setColorAt(c, st === 1 ? COL_OBS : COL_EST); c++; }
    trail.count = c; trail.instanceMatrix.needsUpdate = true; if (trail.instanceColor) trail.instanceColor.needsUpdate = true; }
  scene.userData.camMark.visible = S.cam !== 'orig';
  marks.children.forEach((m) => { m.visible = S.trail && t >= m.userData.t && t < m.userData.t + 5; m.quaternion.copy(camera.quaternion); });
  updateCamera(b); renderer.render(scene, camera);
  // readout
  const sp = b ? ballSpeed(t) : null; let cur = null; for (const e of RL.ev) if (e.t <= t + 0.02) cur = e;
  const html = `<div>Palla <b class="st-${b ? b.st : 0}">${STN[b ? b.st : 0]}</b>${b && b.st !== 3 ? ` · h ≈ <b>${fmt(b.z)}</b> m${sp != null ? ` · ≈ <b>${Math.round(sp * 3.6)}</b> km/h` : ''}` : ''}</div>` + (cur ? `<div>Ultimo tocco <b style="color:${TEAM[cur.team].css}">${cur.type}</b>${cur.pl >= 0 ? ' · ' + RL.pl[cur.pl].id : ''} <span class="st-${cur.obs ? 1 : 2}">${cur.obs ? 'osservato' : 'stimato'}</span></div>` : '');
  if (html !== lastRead) { $('read').innerHTML = html; lastRead = html; }
  document.querySelectorAll('.ev').forEach((el, k) => el.classList.toggle('on', RL.ev[k] === cur));
}
function tick(now) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (S.playing) {
    if (videoOn() && !video.paused && video.readyState >= 2) S.t = video.currentTime - RL.vt; else S.t += dt * S.rate;
    if (S.t >= RL.dur) { S.t = RL.dur; pause(); }
    updateTransport();
  }
  render(S.t); requestAnimationFrame(tick);
}
// test hook: draw one exact time without the loop
window.__draw = (ri, t, cam, who) => { if (ri !== S.ri) loadRally(ri); if (who != null) S.who = who; if (cam) setCam(cam); S.t = t; resize(); for (let i = 0; i < 30; i++) render(t); updateTransport(); };

// deep link to one moment: ?rally=4&t=6.2&cam=tv (rally is 1-based, as in the list)
const q = new URLSearchParams(location.search);
scene.userData.setLook(S.hall); buildList();
loadRally(Math.max(0, Math.min(D.rallies.length - 1, (+q.get('rally') || 1) - 1)));
if (q.get('t')) S.t = Math.max(0, Math.min(RL.dur, +q.get('t') || 0));
setCam(CAMS.some(([k]) => k === q.get('cam')) ? q.get('cam') : 'free'); resize(); updateTransport();
if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (!S.playing && S.t === 0) loadRally(S.ri, true); });
requestAnimationFrame(tick);
