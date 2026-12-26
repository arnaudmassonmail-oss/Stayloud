// PULSAR, décor « ciel » : avion de chasse, avions et hélicoptères ennemis, porte-avions et base
// militaire, mer ou terre qui défilent sous des nuages. Dessin seulement : les règles sont dans game.js.

// Couleurs des explosions par type d'ennemi.
export const SKY_COLORS = { drone: "#ff6a3c", zigzag: "#ffb347", shooter: "#ff8a3c", tank: "#ffd23f", swarm: "#ff5a3c" };

// ---------- Fond : mer ou terre qui défilent, nuages ----------
// Chaque terrain est une grande image calculée une fois, qu'on fait défiler en boucle.
function tile(W, H, paint) {
  const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(W)); c.height = Math.max(1, Math.round(H));
  paint(c.getContext("2d"), c.width, c.height); return c;
}
const rnd = (a, b) => a + Math.random() * (b - a);

function paintSea(g, W, H) {
  const gr = g.createLinearGradient(0, 0, W, H); gr.addColorStop(0, "#0d5a8c"); gr.addColorStop(1, "#0a4572");
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
  for (let i = 0; i < W * H / 9000; i++) {                       // reflets et petites vagues
    const x = rnd(0, W), y = rnd(0, H), w = rnd(8, 26);
    g.strokeStyle = `rgba(255,255,255,${rnd(0.08, 0.22)})`; g.lineWidth = rnd(1, 2);
    g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + w / 2, y - 3, x + w, y); g.stroke();
  }
  for (let k = 0; k < 2; k++) {                                   // un ou deux îlots
    const x = rnd(W * 0.1, W * 0.9), y = rnd(H * 0.1, H * 0.9), r = rnd(18, 34);
    g.fillStyle = "rgba(160,220,230,.35)"; g.beginPath(); g.ellipse(x, y, r * 1.5, r * 1.15, rnd(0, 3), 0, 7); g.fill();
    g.fillStyle = "#e8d7a0"; g.beginPath(); g.ellipse(x, y, r * 1.12, r * 0.85, rnd(0, 3), 0, 7); g.fill();
    g.fillStyle = "#3f8f3a"; g.beginPath(); g.ellipse(x, y, r * 0.85, r * 0.6, rnd(0, 3), 0, 7); g.fill();
    g.fillStyle = "#2e6e2b"; for (let i = 0; i < 6; i++) { g.beginPath(); g.arc(x + rnd(-r * 0.5, r * 0.5), y + rnd(-r * 0.3, r * 0.3), rnd(3, 6), 0, 7); g.fill(); }
  }
}
function paintLand(g, W, H) {
  g.fillStyle = "#5c8f3e"; g.fillRect(0, 0, W, H);
  const fields = ["#6aa047", "#7fae4e", "#9db556", "#c9b45a", "#4f7f35", "#86a84a", "#b8a24e"];
  const cols = Math.ceil(W / 70), rows = Math.ceil(H / 60);
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {  // champs en damier irrégulier
    g.fillStyle = fields[(Math.random() * fields.length) | 0];
    const x = i * 70 + rnd(-6, 6), y = j * 60 + rnd(-6, 6);
    g.fillRect(x + 2, y + 2, rnd(52, 72), rnd(44, 62));
    if (Math.random() < 0.5) { g.strokeStyle = "rgba(0,0,0,.08)"; g.lineWidth = 1; for (let k = 6; k < 50; k += 6) { g.beginPath(); g.moveTo(x + 4, y + k); g.lineTo(x + 54, y + k); g.stroke(); } }
  }
  // une rivière qui serpente du haut en bas (raccord en haut et en bas pour défiler sans couture)
  const rx = rnd(W * 0.2, W * 0.8);
  g.strokeStyle = "#3d7fb0"; g.lineWidth = 14; g.lineCap = "round"; g.beginPath(); g.moveTo(rx, -10);
  g.bezierCurveTo(rx + W * 0.25, H * 0.3, rx - W * 0.25, H * 0.7, rx, H + 10); g.stroke();
  g.strokeStyle = "rgba(255,255,255,.25)"; g.lineWidth = 3; g.stroke();
  // une route droite
  const ry = rnd(H * 0.2, H * 0.8);
  g.fillStyle = "#6b6b6b"; g.fillRect(0, ry, W, 9); g.fillStyle = "#e8e2c0"; for (let x = 0; x < W; x += 22) g.fillRect(x, ry + 4, 11, 1.5);
  // bosquets et petites maisons
  for (let i = 0; i < W * H / 3500; i++) { g.fillStyle = Math.random() < 0.5 ? "#2f5e25" : "#3a6e2c"; g.beginPath(); g.arc(rnd(0, W), rnd(0, H), rnd(3, 7), 0, 7); g.fill(); }
  for (let i = 0; i < 8; i++) { const x = rnd(0, W), y = rnd(0, H); g.fillStyle = "#e9e1d0"; g.fillRect(x, y, 9, 7); g.fillStyle = "#b5523b"; g.fillRect(x, y, 9, 3); }
}

let sea = null, land = null, clouds = [], scroll = 0, landMix = 0, size = "";
export function skyResize(W, H) {
  size = W + "x" + H;
  sea = tile(W, H, paintSea); land = tile(W, H, paintLand);
  clouds = [];
  for (let i = 0; i < 6; i++) clouds.push(newCloud(W, H, rnd(-0.1, 1) * H));
}
function newCloud(W, H, y) {
  const r = rnd(26, 60), puffs = [];
  for (let i = 0; i < 6; i++) puffs.push({ dx: rnd(-1.4, 1.4) * r, dy: rnd(-0.4, 0.4) * r, r: r * rnd(0.55, 1) });
  return { x: rnd(-0.1, 1.1) * W, y: y ?? -r * 2.5, r, puffs, speed: rnd(0.9, 1.6), a: rnd(0.3, 0.55) };
}

// level : le terrain suit le niveau (mer ou terre), avec un fondu quand on change.
export function drawSkyBackground(ctx, W, H, dt, speed, terrainName) {
  if (!sea || size !== W + "x" + H) skyResize(W, H);
  scroll = (scroll + 26 * speed * dt) % H;
  landMix += ((terrainName === "land" ? 1 : 0) - landMix) * Math.min(1, dt * 1.2);
  const y = Math.floor(scroll);
  const layer = (img, a) => { if (a <= 0.01) return; ctx.globalAlpha = a; ctx.drawImage(img, 0, y, W, H); ctx.drawImage(img, 0, y - H, W, H); };
  layer(sea, 1); layer(land, landMix); ctx.globalAlpha = 1;
  // brume légère de l'altitude
  ctx.fillStyle = "rgba(200,230,255,.10)"; ctx.fillRect(0, 0, W, H);
}
// Les nuages passent au-dessus de tout, plus vite que le sol.
export function drawClouds(ctx, W, H, dt, speed, alpha = 1) {
  for (const c of clouds) {
    c.y += c.speed * 60 * speed * dt;
    if (c.y - c.r * 2 > H) Object.assign(c, newCloud(W, H));
    ctx.globalAlpha = c.a * alpha;
    ctx.fillStyle = "rgba(0,30,60,.18)";                         // ombre du nuage
    for (const p of c.puffs) { ctx.beginPath(); ctx.arc(c.x + p.dx + 14, c.y + p.dy + 22, p.r, 0, 7); ctx.fill(); }
    ctx.fillStyle = "#ffffff";
    for (const p of c.puffs) { ctx.beginPath(); ctx.arc(c.x + p.dx, c.y + p.dy, p.r, 0, 7); ctx.fill(); }
  }
  ctx.globalAlpha = 1;
}

// ---------- Notre avion de chasse ----------
export function drawJet(ctx, x, y, s, t, blink) {
  if (blink && Math.floor(t * 14) % 2) return;
  ctx.save(); ctx.translate(x, y);
  // ombre au sol
  ctx.fillStyle = "rgba(0,0,0,.18)"; jetShape(ctx, s, 3 * s, 7 * s, 0.75);
  // postcombustion
  const fl = 3 + Math.sin(t * 45) * 1;
  for (const sd of [-0.75, 0.75]) {
    const g = ctx.createLinearGradient(0, 4 * s, 0, (5 + fl) * s); g.addColorStop(0, "rgba(255,220,120,.95)"); g.addColorStop(1, "rgba(255,90,30,0)");
    ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo((sd - 0.5) * s, 4.2 * s); ctx.lineTo(sd * s, (5 + fl) * s); ctx.lineTo((sd + 0.5) * s, 4.2 * s); ctx.fill();
  }
  ctx.fillStyle = "#c9d3dd"; jetShape(ctx, s, 0, 0, 1);
  ctx.fillStyle = "#9aa8b6";                                       // dérives et entrées d'air
  ctx.fillRect(-1.6 * s, 2.6 * s, 0.6 * s, 1.6 * s); ctx.fillRect(1.0 * s, 2.6 * s, 0.6 * s, 1.6 * s);
  ctx.fillStyle = "#2b6cff"; ctx.fillRect(-3.9 * s, 1.5 * s, 0.9 * s, 0.6 * s); ctx.fillRect(3.0 * s, 1.5 * s, 0.9 * s, 0.6 * s);   // cocardes
  ctx.fillStyle = "#1b2a44"; ctx.beginPath(); ctx.ellipse(0, -2.2 * s, 0.75 * s, 1.6 * s, 0, 0, 7); ctx.fill();
  ctx.fillStyle = "rgba(140,210,255,.9)"; ctx.beginPath(); ctx.ellipse(-0.2 * s, -2.7 * s, 0.3 * s, 0.75 * s, 0, 0, 7); ctx.fill();
  ctx.restore();
}
function jetShape(ctx, s, ox, oy, k) {
  const p = [[0, -6], [0.8, -3.6], [1.0, -0.6], [4.8, 1.8], [4.8, 2.8], [1.1, 2.2], [1.0, 3.4], [2.4, 4.6], [2.4, 5.2], [0, 4.7]];
  ctx.beginPath();
  p.forEach(([a, b], i) => ctx[i ? "lineTo" : "moveTo"](ox + a * s * k, oy + b * s * k));
  for (let i = p.length - 1; i >= 0; i--) ctx.lineTo(ox - p[i][0] * s * k, oy + p[i][1] * s * k);
  ctx.closePath(); ctx.fill();
}

// ---------- Ennemis ----------
export function drawSkyEnemy(ctx, e, x, y, r, t) {
  const hit = e.flash > 0;
  ctx.save(); ctx.translate(x, y);
  // ombre au sol, décalée
  ctx.save(); ctx.translate(r * 0.5, r * 1.1); ctx.scale(0.7, 0.7); ctx.globalAlpha = 0.2; ctx.fillStyle = "#000"; enemyBody(ctx, e, r, t, true); ctx.restore();
  enemyBody(ctx, e, r, t, false, hit);
  if (e.type === "tank") {                                         // barre de vie de l'hélicoptère lourd
    ctx.fillStyle = "rgba(0,0,0,.5)"; ctx.fillRect(-r, -r - 9, 2 * r, 5); ctx.fillStyle = "#5dff8f"; ctx.fillRect(-r, -r - 9, 2 * r * Math.max(0, e.hp / e.max), 5);
  }
  ctx.restore();
}
function enemyBody(ctx, e, r, t, shadow, hit) {
  const col = (c) => shadow ? "#000" : hit ? "#ffffff" : c;
  if (e.type === "drone" || e.type === "swarm") {                  // chasseur ennemi, nez vers le bas
    const small = e.type === "swarm", k = r / 4.2;
    ctx.fillStyle = col(small ? "#8a8f5a" : "#5b6470");
    ctx.beginPath(); ctx.moveTo(0, 4.8 * k); ctx.lineTo(0.8 * k, 2.2 * k); ctx.lineTo(4.2 * k, -0.6 * k); ctx.lineTo(4.2 * k, -1.6 * k); ctx.lineTo(0.9 * k, -1.2 * k);
    ctx.lineTo(1.9 * k, -3.6 * k); ctx.lineTo(-1.9 * k, -3.6 * k); ctx.lineTo(-0.9 * k, -1.2 * k); ctx.lineTo(-4.2 * k, -1.6 * k); ctx.lineTo(-4.2 * k, -0.6 * k); ctx.lineTo(-0.8 * k, 2.2 * k); ctx.closePath(); ctx.fill();
    if (shadow) return;
    ctx.fillStyle = hit ? "#fff" : "#d42a2a"; ctx.beginPath(); ctx.arc(-2.8 * k, -0.9 * k, 0.55 * k, 0, 7); ctx.arc(2.8 * k, -0.9 * k, 0.55 * k, 0, 7); ctx.fill();
    ctx.fillStyle = "#ffcf6a"; ctx.beginPath(); ctx.ellipse(0, 1.6 * k, 0.45 * k, 1 * k, 0, 0, 7); ctx.fill();
    ctx.fillStyle = "rgba(255,170,60,.85)"; ctx.beginPath(); ctx.moveTo(-0.5 * k, -3.6 * k); ctx.lineTo(0, -5 * k - Math.sin(t * 40) * 0.4 * k); ctx.lineTo(0.5 * k, -3.6 * k); ctx.fill();
  } else if (e.type === "zigzag") {                                // hélicoptère d'attaque
    const k = r / 4.2;
    ctx.fillStyle = col("#4f6b3a");
    ctx.beginPath(); ctx.ellipse(0, 0.8 * k, 1.4 * k, 2.6 * k, 0, 0, 7); ctx.fill();
    ctx.fillRect(-0.35 * k, -4.2 * k, 0.7 * k, 3.5 * k); ctx.fillRect(-1.6 * k, -4.4 * k, 3.2 * k, 0.6 * k);
    ctx.fillRect(-2.6 * k, 0.2 * k, 5.2 * k, 0.6 * k);              // petites ailes à roquettes
    if (shadow) return;
    ctx.fillStyle = "rgba(140,210,255,.85)"; ctx.beginPath(); ctx.ellipse(0, 2.2 * k, 0.8 * k, 1.1 * k, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = "rgba(30,30,30,.55)"; ctx.lineWidth = Math.max(1.5, 0.35 * k);   // rotor qui tourne
    const a = t * 30 + e.id; ctx.beginPath();
    for (let i = 0; i < 2; i++) { const b = a + i * Math.PI / 2; ctx.moveTo(Math.cos(b) * 4.6 * k, 0.6 * k + Math.sin(b) * 4.6 * k); ctx.lineTo(-Math.cos(b) * 4.6 * k, 0.6 * k - Math.sin(b) * 4.6 * k); }
    ctx.stroke();
    ctx.fillStyle = "rgba(30,30,30,.12)"; ctx.beginPath(); ctx.arc(0, 0.6 * k, 4.6 * k, 0, 7); ctx.fill();
  } else if (e.type === "shooter") {                               // bombardier aux quatre moteurs
    const k = r / 5;
    ctx.fillStyle = col("#6d6a5c");
    ctx.beginPath(); ctx.ellipse(0, 0, 1.1 * k, 4.6 * k, 0, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.moveTo(-6 * k, -1.4 * k); ctx.lineTo(6 * k, -1.4 * k); ctx.lineTo(5.6 * k, 0.4 * k); ctx.lineTo(-5.6 * k, 0.4 * k); ctx.closePath(); ctx.fill();
    ctx.fillRect(-2.2 * k, -4.4 * k, 4.4 * k, 0.9 * k);
    if (shadow) return;
    ctx.fillStyle = "#3f3d35"; for (const sx of [-4.2, -2.4, 2.4, 4.2]) ctx.fillRect((sx - 0.35) * k, -0.2 * k, 0.7 * k, 1.6 * k);
    ctx.fillStyle = e.cool < 0.5 ? "#ff3b3b" : "#ffd2a8"; ctx.beginPath(); ctx.arc(0, 4.4 * k, 0.6 * k, 0, 7); ctx.fill();
    ctx.fillStyle = hit ? "#fff" : "#d42a2a"; ctx.beginPath(); ctx.arc(-3.6 * k, -0.5 * k, 0.6 * k, 0, 7); ctx.arc(3.6 * k, -0.5 * k, 0.6 * k, 0, 7); ctx.fill();
  } else {                                                         // hélicoptère lourd à deux rotors
    const k = r / 8.5;
    ctx.fillStyle = col("#545e43");
    ctx.beginPath(); ctx.roundRect(-2.2 * k, -7 * k, 4.4 * k, 14 * k, 2 * k); ctx.fill();
    if (shadow) return;
    ctx.fillStyle = "#3d4530"; ctx.fillRect(-1.2 * k, -2 * k, 2.4 * k, 4 * k);
    ctx.fillStyle = "rgba(140,210,255,.85)"; ctx.beginPath(); ctx.ellipse(0, 5.8 * k, 1.4 * k, 0.9 * k, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = "rgba(30,30,30,.5)"; ctx.lineWidth = Math.max(2, 0.6 * k);
    for (const [cy, dir] of [[-5, 1], [5, -1]]) {
      const a = t * 22 * dir; ctx.beginPath();
      for (let i = 0; i < 3; i++) { const b = a + i * Math.PI * 2 / 3; ctx.moveTo(0, cy * k); ctx.lineTo(Math.cos(b) * 7 * k, cy * k + Math.sin(b) * 7 * k); }
      ctx.stroke();
      ctx.fillStyle = "rgba(30,30,30,.10)"; ctx.beginPath(); ctx.arc(0, cy * k, 7 * k, 0, 7); ctx.fill();
    }
  }
}

// ---------- Fins de niveau : le porte-avions et la base militaire ----------
export function drawSkyBoss(ctx, b, x, y, r, t, ship) {
  const hit = b.flash > 0, angry = b.hp < b.max / 2;
  ctx.save(); ctx.translate(x, y);
  if (b.variant === 0) { ctx.scale(0.8, 0.8); ship = { x: x + (ship.x - x) / 0.8, y: y + (ship.y - y) / 0.8 }; }   // le porte-avions, un peu plus petit
  const turret = (tx, ty, s = 1) => {                              // tourelle qui vise le joueur
    const a = Math.atan2(ship.y - (y + ty), ship.x - (x + tx)) - Math.PI / 2;
    ctx.save(); ctx.translate(tx, ty); ctx.rotate(a);
    ctx.fillStyle = hit ? "#fff" : "#4a4f57"; ctx.beginPath(); ctx.arc(0, 0, r * 0.16 * s, 0, 7); ctx.fill();
    ctx.fillStyle = hit ? "#fff" : "#2e3238"; ctx.fillRect(-r * 0.04 * s, 0, r * 0.08 * s, r * 0.3 * s);
    ctx.restore();
  };
  if (b.variant === 0) {                                           // Le Porte-avions
    // sillage d'écume
    ctx.fillStyle = "rgba(255,255,255,.35)";
    ctx.beginPath(); ctx.moveTo(-r * 0.8, -r * 1.7); ctx.lineTo(-r * 1.5, -r * 3.4); ctx.lineTo(r * 1.5, -r * 3.4); ctx.lineTo(r * 0.8, -r * 1.7); ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,.5)"; for (let i = 0; i < 5; i++) { const w = (t * 2 + i / 5) % 1; ctx.beginPath(); ctx.arc((i % 2 ? 1 : -1) * r * (0.8 + w * 0.6), -r * (1.7 + w * 1.6), r * 0.12, 0, 7); ctx.fill(); }
    // coque
    ctx.fillStyle = hit ? "#fff" : "#5d646d";
    ctx.beginPath(); ctx.moveTo(-r * 0.95, -r * 1.75); ctx.lineTo(r * 0.95, -r * 1.75); ctx.lineTo(r * 1.05, r * 1.1); ctx.lineTo(0, r * 1.95); ctx.lineTo(-r * 1.05, r * 1.1); ctx.closePath(); ctx.fill();
    // pont d'envol et piste en biais
    ctx.fillStyle = hit ? "#fff" : "#3d434b"; ctx.fillRect(-r * 0.8, -r * 1.6, r * 1.45, r * 2.9);
    ctx.save(); ctx.rotate(-0.16); ctx.fillStyle = hit ? "#fff" : "#353a41"; ctx.fillRect(-r * 0.55, -r * 1.3, r * 0.5, r * 2.5);
    ctx.fillStyle = "#e8e2c0"; for (let k = -1.2; k < 1.1; k += 0.32) ctx.fillRect(-r * 0.32, r * k, r * 0.05, r * 0.16); ctx.restore();
    ctx.fillStyle = "#ffd23f"; ctx.fillRect(r * 0.1, -r * 1.5, r * 0.04, r * 2.6);
    // îlot (tour de contrôle) avec radar qui tourne
    ctx.fillStyle = hit ? "#fff" : "#6f7781"; ctx.fillRect(r * 0.7, -r * 0.5, r * 0.32, r * 0.9);
    ctx.save(); ctx.translate(r * 0.86, -r * 0.1); ctx.rotate(t * 3); ctx.fillStyle = "#d0d6dd"; ctx.fillRect(-r * 0.2, -r * 0.03, r * 0.4, r * 0.06); ctx.restore();
    // avions garés
    for (const [px, py] of [[-0.55, -1.2], [-0.2, -1.25], [0.15, -1.2], [0.35, 0.9]]) {
      ctx.save(); ctx.translate(px * r, py * r); ctx.scale(0.22 * r / 6, 0.22 * r / 6); ctx.fillStyle = hit ? "#fff" : "#8b939d";
      ctx.beginPath(); ctx.moveTo(0, 6); ctx.lineTo(1, 1); ctx.lineTo(5, -1); ctx.lineTo(5, -2); ctx.lineTo(1, -2); ctx.lineTo(1.5, -5); ctx.lineTo(-1.5, -5); ctx.lineTo(-1, -2); ctx.lineTo(-5, -2); ctx.lineTo(-5, -1); ctx.lineTo(-1, 1); ctx.closePath(); ctx.fill(); ctx.restore();
    }
    turret(-r * 0.85, r * 0.9); turret(r * 0.85, r * 0.9); turret(0, r * 1.5, 1.2);
  } else {                                                         // La Base militaire
    // terrain dégagé autour
    ctx.fillStyle = "rgba(120,100,60,.55)"; ctx.beginPath(); ctx.roundRect(-r * 1.75, -r * 1.45, r * 3.5, r * 2.9, r * 0.25); ctx.fill();
    // enceinte
    ctx.strokeStyle = hit ? "#fff" : "#8a8f7a"; ctx.lineWidth = r * 0.1; ctx.strokeRect(-r * 1.55, -r * 1.25, r * 3.1, r * 2.5);
    // piste et hélipad
    ctx.fillStyle = hit ? "#fff" : "#4b4e52"; ctx.fillRect(-r * 1.35, -r * 1.05, r * 0.5, r * 2.1);
    ctx.fillStyle = "#e8e2c0"; for (let k = -0.95; k < 0.95; k += 0.3) ctx.fillRect(-r * 1.12, r * k, r * 0.05, r * 0.16);
    ctx.fillStyle = hit ? "#fff" : "#4b4e52"; ctx.beginPath(); ctx.arc(r * 0.95, -r * 0.6, r * 0.38, 0, 7); ctx.fill();
    ctx.strokeStyle = "#e8e2c0"; ctx.lineWidth = r * 0.05; ctx.beginPath(); ctx.arc(r * 0.95, -r * 0.6, r * 0.28, 0, 7); ctx.stroke();
    ctx.font = `900 ${Math.round(r * 0.34)}px system-ui,sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillStyle = "#e8e2c0"; ctx.fillText("H", r * 0.95, -r * 0.58);
    // hangars et bunker central
    ctx.fillStyle = hit ? "#fff" : "#6d7463"; ctx.fillRect(-r * 0.65, -r * 1.0, r * 0.7, r * 0.5); ctx.fillRect(-r * 0.65, r * 0.45, r * 0.7, r * 0.5);
    ctx.fillStyle = "rgba(0,0,0,.25)"; for (let k = 0; k < 4; k++) { ctx.fillRect(-r * 0.6 + k * r * 0.17, -r * 1.0, r * 0.03, r * 0.5); ctx.fillRect(-r * 0.6 + k * r * 0.17, r * 0.45, r * 0.03, r * 0.5); }
    ctx.fillStyle = hit ? "#fff" : "#5a5f52"; ctx.beginPath(); ctx.roundRect(r * 0.2, -r * 0.1, r * 1.1, r * 0.95, r * 0.12); ctx.fill();
    ctx.fillStyle = angry ? "#ff3b3b" : "#ffd23f"; ctx.beginPath(); ctx.arc(r * 0.75, r * 0.38, r * 0.12 * (1 + 0.2 * Math.sin(t * 8)), 0, 7); ctx.fill();
    // radar qui tourne
    ctx.save(); ctx.translate(-r * 0.3, -r * 0.05); ctx.fillStyle = "#c8cdd2"; ctx.beginPath(); ctx.arc(0, 0, r * 0.12, 0, 7); ctx.fill();
    ctx.rotate(t * 2.5); ctx.fillRect(-r * 0.3, -r * 0.04, r * 0.6, r * 0.08); ctx.restore();
    turret(-r * 1.55, -r * 1.25); turret(r * 1.55, -r * 1.25); turret(-r * 1.55, r * 1.25, 1.2); turret(r * 1.55, r * 1.25, 1.2);
  }
  if (angry) {                                                     // fumée quand il est bien touché
    for (let i = 0; i < 4; i++) { const w = (t * 0.8 + i / 4) % 1; ctx.globalAlpha = 0.5 * (1 - w); ctx.fillStyle = "#333"; ctx.beginPath(); ctx.arc(r * (i % 2 ? 0.4 : -0.5) + w * r * 0.4, r * (0.2 - w * 1.4), r * (0.15 + w * 0.3), 0, 7); ctx.fill(); }
    ctx.globalAlpha = 1;
  }
  ctx.restore();
}
