// PULSAR, décor « espace » : quatre grands décors peints par le programme, qui changent à chaque
// niveau avec un fondu : nébuleuse de feu, planète bleue, piliers violets, trou noir.
// Les nuages de gaz sont calculés une fois (bruit fractal tourbillonnant) puis défilent lentement,
// sous un champ d'étoiles. Dessin seulement : les règles sont dans game.js.

const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;
const mix = (a, b, t) => a + (b - a) * t;
const mixc = (c1, c2, t) => [mix(c1[0], c2[0], t), mix(c1[1], c2[1], t), mix(c1[2], c2[2], t)];
// Dégradé à plusieurs couleurs : stops = [[position, [r, g, b]], ...]
function ramp(stops, t) {
  if (t <= stops[0][0]) return stops[0][1];
  for (let i = 1; i < stops.length; i++) if (t <= stops[i][0]) return mixc(stops[i - 1][1], stops[i][1], (t - stops[i - 1][0]) / (stops[i][0] - stops[i - 1][0]));
  return stops[stops.length - 1][1];
}

// ---------- Bruit fractal qui se raccorde en haut et en bas (le décor défile en boucle) ----------
function makeFbm(bx, by, octaves = 5) {
  const grids = [];
  for (let o = 0; o < octaves; o++) {
    const n = bx << o, m = by << o, g = new Float32Array(n * m);
    for (let i = 0; i < g.length; i++) g[i] = Math.random();
    grids.push({ n, m, g });
  }
  const sample = ({ n, m, g }, x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const x0 = ((xi % n) + n) % n, x1 = (x0 + 1) % n, y0 = ((yi % m) + m) % m, y1 = (y0 + 1) % m;
    const a = g[y0 * n + x0], b = g[y0 * n + x1], c = g[y1 * n + x0], d = g[y1 * n + x1];
    return mix(mix(a, b, sx), mix(c, d, sx), sy);
  };
  // u, v entre 0 et 1 : le résultat est périodique dans les deux sens.
  return (u, v) => {
    let s = 0, amp = 0.5, tot = 0;
    for (const gr of grids) { s += sample(gr, u * gr.n, v * gr.m) * amp; tot += amp; amp *= 0.5; }
    return s / tot;
  };
}

// Peint un nuage de gaz : `color(d, h, p, u, v)` donne la couleur selon la densité d, la teinte h,
// et une valeur p pour les structures en colonnes.
function paintNebula(W, H, color, scale = 3) {
  const w = Math.max(8, Math.round(W / scale)), h = Math.max(8, Math.round(H / scale));
  const bx = 3, by = Math.max(3, Math.round(3 * H / W));
  const f1 = makeFbm(bx, by), f2 = makeFbm(bx, by), f3 = makeFbm(bx, by), f4 = makeFbm(bx * 3, by, 4);
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const g = c.getContext("2d"), img = g.createImageData(w, h), px = img.data;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const u = i / w, v = j / h;
    // déformation du domaine : donne l'aspect tourbillonnant, comme peint au pinceau
    const qx = f2(u, v), qy = f3(u + 0.37, v);
    const d = f1(u + 0.55 * (qx - 0.5), v + 0.55 * (qy - 0.5));
    const hh = f3(u + 0.3 * (d - 0.5), v + 0.71);
    const p = f4(u + 0.15 * (qx - 0.5), v);
    const [r, gg, b] = color(d, hh, p, u, v);
    const k = (j * w + i) * 4; px[k] = r; px[k + 1] = gg; px[k + 2] = b; px[k + 3] = 255;
  }
  g.putImageData(img, 0, 0); return c;
}

// Les palettes des quatre décors.
const NAVY = [6, 5, 22];
const SCENES = {
  // 🔥 Nébuleuse de feu : flammes orange et dorées, voiles violets, fond bleu nuit
  fire: (d, h) => {
    const t = clamp((d - 0.34) * 2.5);
    const warm = ramp([[0, NAVY], [0.35, [70, 25, 90]], [0.6, [200, 70, 60]], [0.82, [255, 150, 50]], [1, [255, 225, 140]]], t);
    const cold = ramp([[0, NAVY], [0.4, [25, 30, 90]], [0.75, [70, 60, 160]], [1, [150, 120, 230]]], t);
    return mixc(cold, warm, clamp((h - 0.36) * 3));
  },
  // 🪐 Planète bleue : nébuleuse bleue et turquoise, filaments clairs
  planet: (d, h) => {
    const t = clamp((d - 0.33) * 2.2);
    const c = ramp([[0, [3, 8, 30]], [0.4, [15, 45, 120]], [0.7, [40, 110, 210]], [0.9, [110, 190, 255]], [1, [210, 240, 255]]], t);
    return mixc(c, [60, 200, 210], clamp((h - 0.6) * 2) * 0.35 * t);
  },
  // 🌌 Piliers violets : nuages mauves et roses, grandes colonnes sombres aux bords éclairés
  pillars: (d, h, p, u, v) => {
    const t = clamp((d - 0.3) * 2.1);
    let c = ramp([[0, [12, 6, 24]], [0.4, [70, 40, 110]], [0.7, [140, 80, 160]], [0.9, [210, 130, 190]], [1, [245, 200, 235]]], t);
    // colonnes : bruit étiré à la verticale (sans dépendre de la hauteur, pour défiler sans raccord)
    const col = clamp((p - 0.48) * 5.5);
    const edge = clamp(1 - Math.abs(col - 0.5) * 4);
    c = mixc(c, [30, 14, 38], col * 0.85);
    c = mixc(c, [255, 170, 220], edge * 0.35 * (1 - col));
    return mixc(c, [150, 50, 90], clamp((h - 0.62) * 2) * 0.4);
  },
  // 🕳️ Trou noir : nébuleuse rouge sombre et sarcelle, discrète
  blackhole: (d, h) => {
    const t = clamp((d - 0.4) * 2);
    const c = ramp([[0, [4, 3, 14]], [0.5, [60, 18, 30]], [0.85, [150, 50, 50]], [1, [230, 120, 80]]], t);
    return mixc(c, ramp([[0, [4, 3, 14]], [0.6, [15, 60, 70]], [1, [40, 140, 150]]], t), clamp((h - 0.5) * 2));
  },
};
const GLOW = { fire: ["#ffd9a0", "#ffffff", "#ffb35a"], planet: ["#d8f0ff", "#ffffff", "#8fd0ff"], pillars: ["#ffd6f2", "#ffffff", "#d9b3ff"], blackhole: ["#ffd0b0", "#ffffff"] };

// ---------- La grosse planète ----------
function paintPlanet(R) {
  const D = Math.max(16, Math.round(R * 2 * 0.6)), c = document.createElement("canvas"); c.width = c.height = D;
  const g = c.getContext("2d"), img = g.createImageData(D, D), px = img.data;
  const f1 = makeFbm(4, 4), f2 = makeFbm(4, 4), f3 = makeFbm(6, 6, 4);
  const L = [0.62, -0.5, 0.6], ln = Math.hypot(...L); L[0] /= ln; L[1] /= ln; L[2] /= ln;
  for (let j = 0; j < D; j++) for (let i = 0; i < D; i++) {
    const nx = (i + 0.5) / D * 2 - 1, ny = (j + 0.5) / D * 2 - 1, rr = nx * nx + ny * ny;
    const k = (j * D + i) * 4;
    if (rr > 1) { px[k + 3] = 0; continue; }
    const nz = Math.sqrt(1 - rr);
    const u = 0.5 + nx / (1.6 + nz) * 0.9, v = 0.5 + ny / (1.6 + nz) * 0.9;     // la texture s'enroule sur la sphère
    const q = f2(u, v), d = f1(u + 0.7 * (q - 0.5), v * 1.4 + 0.5 * (q - 0.5)), spots = f3(u, v);
    let col = ramp([[0, [40, 20, 90]], [0.35, [90, 60, 190]], [0.55, [60, 120, 220]], [0.72, [80, 200, 210]], [0.88, [200, 220, 255]], [1, [255, 255, 255]]], clamp((d - 0.25) * 1.8));
    if (spots > 0.68) col = mixc(col, [255, 140, 60], clamp((spots - 0.68) * 5) * 0.7);   // taches orange et rouges
    const lum = clamp(nx * L[0] + ny * L[1] + nz * L[2]);
    const sh = 0.04 + 1.05 * Math.pow(lum, 0.8);
    px[k] = clamp(col[0] * sh, 0, 255); px[k + 1] = clamp(col[1] * sh, 0, 255); px[k + 2] = clamp(col[2] * sh, 0, 255);
    px[k + 3] = rr > 0.985 ? 255 * (1 - rr) / 0.015 : 255;            // bord adouci
  }
  g.putImageData(img, 0, 0); return c;
}

// ---------- État ----------
let paintScene = () => { }, size = "", tiles = {}, glows = {}, stars = [], planet = null, planetImg = null;
let cur = "fire", prev = null, fade = 1, scroll = 0, hole = { x: 0, y: 0, r: 0 };

export function spaceResize(W, H) {
  size = W + "x" + H;
  tiles = {}; glows = {};
  // Le décor affiché est peint tout de suite, les autres un par un juste après, pour ne pas bloquer le jeu.
  const paint = name => {
    if (tiles[name] || size !== W + "x" + H) return;
    tiles[name] = paintNebula(W, H, SCENES[name]);
    glows[name] = [];
    for (let i = 0; i < 7; i++) glows[name].push({ x: rnd(0, W), y: rnd(0, H), r: rnd(1.5, 3.6), c: GLOW[name][(Math.random() * GLOW[name].length) | 0], tw: rnd(0, 6) });
  };
  paintScene = paint;
  paint(cur);
  Object.keys(SCENES).forEach((name, i) => setTimeout(() => paint(name), 300 + i * 250));
  stars = [];
  for (let layer = 0; layer < 3; layer++) for (let i = 0; i < W * H / (11000 - layer * 3000); i++)
    stars.push({ x: Math.random() * W, y: Math.random() * H, layer, r: 0.5 + layer * 0.45 + Math.random() * 0.5, a: 0.3 + layer * 0.22 });
  const R = Math.min(W, H) * 0.62;
  planetImg = paintPlanet(R);
  planet = { x: -R * 0.28, y: H * 0.42, R };
  hole = { x: W * 0.62, y: H * 0.3, r: Math.min(W, H) * 0.13 };
}

// Étoile brillante avec halo et rayons en croix.
function glowStar(ctx, x, y, r, c, t, tw) {
  const k = 0.85 + 0.15 * Math.sin(t * 2 + tw);
  const g = ctx.createRadialGradient(x, y, 0, x, y, r * 7 * k);
  g.addColorStop(0, "rgba(255,255,255,.95)"); g.addColorStop(0.15, c); g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g; ctx.globalCompositeOperation = "lighter";
  ctx.beginPath(); ctx.arc(x, y, r * 7 * k, 0, 7); ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,.55)"; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(x - r * 9 * k, y); ctx.lineTo(x + r * 9 * k, y); ctx.moveTo(x, y - r * 9 * k); ctx.lineTo(x, y + r * 9 * k); ctx.stroke();
  ctx.globalCompositeOperation = "source-over";
}

function drawPlanet(ctx, W, H, dt, speed) {
  const p = planet;
  p.y += 3 * speed * dt;                                         // la planète dérive très lentement
  if (p.y - p.R > H) p.y = -p.R;
  // halo de l'atmosphère, côté éclairé
  const a = ctx.createRadialGradient(p.x, p.y, p.R * 0.95, p.x, p.y, p.R * 1.18);
  a.addColorStop(0, "rgba(120,200,255,.55)"); a.addColorStop(1, "rgba(120,200,255,0)");
  ctx.fillStyle = a; ctx.beginPath(); ctx.arc(p.x, p.y, p.R * 1.18, 0, 7); ctx.fill();
  ctx.drawImage(planetImg, p.x - p.R, p.y - p.R, p.R * 2, p.R * 2);
  ctx.strokeStyle = "rgba(200,235,255,.6)"; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(p.x, p.y, p.R, -1.5, 0.9); ctx.stroke();
}

function drawHole(ctx, t) {
  const { x, y, r } = hole;
  const halo = ctx.createRadialGradient(x, y, r * 0.9, x, y, r * 4);
  halo.addColorStop(0, "rgba(255,170,80,.35)"); halo.addColorStop(0.4, "rgba(255,90,60,.12)"); halo.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(x, y, r * 4, 0, 7); ctx.fill();
  const disk = front => {
    for (let i = 0; i < 26; i++) {
      const rr = r * (1.35 + i * 0.07), a0 = (t * (2.2 - i * 0.05) + i * 0.7) % (2 * Math.PI) + (front ? 0 : Math.PI);
      ctx.strokeStyle = `hsla(${30 + i * 1.5},100%,${70 - i * 1.4}%,${0.55 - i * 0.017})`; ctx.lineWidth = r * 0.06;
      ctx.beginPath(); ctx.ellipse(x, y, rr, rr * 0.3, -0.25, a0, a0 + 1.6); ctx.stroke();
    }
  };
  disk(false);
  ctx.fillStyle = "#000"; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
  ctx.strokeStyle = "rgba(255,210,140,.85)"; ctx.lineWidth = r * 0.07; ctx.beginPath(); ctx.arc(x, y, r * 1.04, 0, 7); ctx.stroke();
  disk(true);
}

// Un décor : son nuage de gaz qui défile, ses étoiles brillantes, et sa planète ou son trou noir.
function scene(ctx, W, H, dt, speed, name, t, alpha) {
  if (alpha <= 0.01) return;
  if (!tiles[name]) paintScene(name);                             // pas encore prêt : on le peint maintenant
  const y = Math.floor(scroll);
  ctx.globalAlpha = alpha; ctx.imageSmoothingEnabled = true;
  ctx.drawImage(tiles[name], 0, y, W, H); ctx.drawImage(tiles[name], 0, y - H, W, H);
  for (const s of glows[name]) glowStar(ctx, s.x, (s.y + scroll) % H, s.r, s.c, t, s.tw);
  if (name === "planet") drawPlanet(ctx, W, H, dt, speed);
  if (name === "blackhole") drawHole(ctx, t);
  ctx.globalAlpha = 1;
}

export function drawSpaceBackground(ctx, W, H, dt, speed, name, t) {
  if (!stars.length || size !== W + "x" + H) spaceResize(W, H);
  if (!SCENES[name]) name = "fire";
  if (name !== cur) { prev = cur; cur = name; fade = 0; }
  fade = Math.min(1, fade + dt / 1.5);
  scroll = (scroll + 7 * speed * dt) % H;
  ctx.fillStyle = "#05041a"; ctx.fillRect(0, 0, W, H);
  if (prev && fade < 1) scene(ctx, W, H, dt, speed, prev, t, 1);
  scene(ctx, W, H, dt, speed, cur, t, prev ? fade : 1);
  // un voile sombre pour que les ennemis et leurs tirs restent bien visibles
  ctx.fillStyle = "rgba(4,3,16,.28)"; ctx.fillRect(0, 0, W, H);
  // champ d'étoiles qui défile plus vite (impression de vitesse), étiré près du trou noir
  const pull = cur === "blackhole" ? fade : prev === "blackhole" ? 1 - fade : 0;
  for (const s of stars) {
    s.y += (12 + s.layer * 30) * speed * dt; if (s.y > H) { s.y -= H; s.x = Math.random() * W; }
    let x = s.x, y = s.y;
    if (pull > 0) { const dx = x - hole.x, dy = y - hole.y, d = Math.hypot(dx, dy) || 1, k = pull * Math.min(0.6, hole.r * hole.r * 1.6 / (d * d)); x += dx * k; y += dy * k; }
    ctx.globalAlpha = s.a; ctx.fillStyle = "#fff"; ctx.fillRect(x, y, s.r, s.r * (1 + s.layer * speed));
  }
  ctx.globalAlpha = 1;
}
