// PULSAR, décor « espace » : un champ d'étoiles qui défile, et quatre décors qui changent à chaque
// niveau (nébuleuse, planètes, ceinture d'astéroïdes, trou noir), avec un fondu entre deux.
// Dessin seulement : les règles sont dans game.js.

const rnd = (a, b) => a + Math.random() * (b - a);
let stars = [], nebulas = [], planets = [], rocks = [], size = "";
let cur = "nebula", prev = null, fade = 1, hole = { x: 0, y: 0, r: 0 };

export function spaceResize(W, H) {
  size = W + "x" + H;
  stars = [];
  for (let layer = 0; layer < 3; layer++) for (let i = 0; i < W * H / (9000 - layer * 2500); i++)
    stars.push({ x: Math.random() * W, y: Math.random() * H, layer, r: 0.6 + layer * 0.5 + Math.random() * 0.6, a: 0.35 + layer * 0.22 });
  const M = Math.max(W, H);
  nebulas = [
    { x: W * 0.2, y: H * 0.3, r: M * 0.45, c: "rgba(143,123,255,.16)" },
    { x: W * 0.85, y: H * 0.75, r: M * 0.4, c: "rgba(255,79,163,.13)" },
    { x: W * 0.6, y: H * 0.1, r: M * 0.3, c: "rgba(76,242,255,.08)" },
  ];
  planets = [newPlanet(W, H, H * 0.25), newPlanet(W, H, H * 0.85, true)];
  rocks = []; for (let i = 0; i < 26; i++) rocks.push(newRock(W, H, rnd(0, H)));
  hole = { x: W * 0.62, y: H * 0.3, r: Math.min(W, H) * 0.13 };
}

// ---------- Planètes ----------
const PLANET_LOOKS = [
  { a: "#e0a35a", b: "#9c5a2a", band: "rgba(255,230,190,.35)", ring: true },     // géante à anneaux
  { a: "#6fc3ff", b: "#1f5aa8", band: "rgba(255,255,255,.25)", ring: false },    // planète océan
  { a: "#c86a5a", b: "#6b2a2a", band: "rgba(255,190,160,.25)", ring: false },    // planète rouge
  { a: "#b9f0d8", b: "#3f8f8a", band: "rgba(255,255,255,.3)", ring: true },      // planète de glace
];
function newPlanet(W, H, y, small) {
  const look = PLANET_LOOKS[(Math.random() * PLANET_LOOKS.length) | 0];
  const r = small ? rnd(18, 34) : rnd(55, 95);
  return { x: rnd(0.1, 0.9) * W, y: y ?? -r * 2.2, r, look, speed: small ? 9 : 5, tilt: rnd(-0.5, 0.5), moon: Math.random() < 0.6, ma: rnd(0, 6) };
}
function drawPlanet(ctx, p, t) {
  const { a, b, band, ring } = p.look;
  if (ring) {                                                    // arrière de l'anneau
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.tilt); ctx.strokeStyle = "rgba(230,210,170,.45)"; ctx.lineWidth = p.r * 0.14;
    ctx.beginPath(); ctx.ellipse(0, 0, p.r * 1.7, p.r * 0.45, 0, Math.PI, 2 * Math.PI); ctx.stroke(); ctx.restore();
  }
  const g = ctx.createRadialGradient(p.x - p.r * 0.4, p.y - p.r * 0.4, p.r * 0.1, p.x, p.y, p.r);
  g.addColorStop(0, a); g.addColorStop(1, b);
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.fill();
  ctx.save(); ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.clip();
  ctx.fillStyle = band; for (let k = -2; k <= 2; k++) ctx.fillRect(p.x - p.r, p.y + k * p.r * 0.32 - p.r * 0.06, p.r * 2, p.r * 0.1);
  ctx.fillStyle = "rgba(0,0,10,.45)"; ctx.beginPath(); ctx.arc(p.x + p.r * 0.45, p.y + p.r * 0.35, p.r * 1.05, 0, 7); ctx.fill();   // côté nuit
  ctx.restore();
  if (ring) {                                                    // avant de l'anneau
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.tilt); ctx.strokeStyle = "rgba(240,220,180,.6)"; ctx.lineWidth = p.r * 0.14;
    ctx.beginPath(); ctx.ellipse(0, 0, p.r * 1.7, p.r * 0.45, 0, 0, Math.PI); ctx.stroke(); ctx.restore();
  }
  if (p.moon) {                                                  // une lune qui tourne autour
    const ang = p.ma + t * 0.3, mx = p.x + Math.cos(ang) * p.r * 2.1, my = p.y + Math.sin(ang) * p.r * 0.7;
    ctx.fillStyle = "#cfcfd8"; ctx.beginPath(); ctx.arc(mx, my, p.r * 0.17, 0, 7); ctx.fill();
    ctx.fillStyle = "rgba(0,0,10,.4)"; ctx.beginPath(); ctx.arc(mx + p.r * 0.06, my + p.r * 0.05, p.r * 0.15, 0, 7); ctx.fill();
  }
}

// ---------- Astéroïdes ----------
function newRock(W, H, y) {
  const r = rnd(4, 26), n = 7 + ((Math.random() * 4) | 0), pts = [];
  for (let i = 0; i < n; i++) pts.push(rnd(0.7, 1.15));
  const far = r < 12;
  return { x: rnd(-0.05, 1.05) * W, y: y ?? -r * 2, r, pts, a: rnd(0, 6), spin: rnd(-1, 1), speed: far ? rnd(14, 24) : rnd(28, 48), drift: rnd(-6, 6),
    c: far ? "#5a5266" : ["#7d6f62", "#6b625c", "#8a7a68"][(Math.random() * 3) | 0], craters: [[rnd(-0.3, 0.3), rnd(-0.3, 0.3)], [rnd(-0.4, 0.4), rnd(-0.4, 0.4)]] };
}
function drawRock(ctx, k) {
  ctx.save(); ctx.translate(k.x, k.y); ctx.rotate(k.a);
  ctx.fillStyle = k.c; ctx.beginPath();
  k.pts.forEach((m, i) => { const a = i / k.pts.length * Math.PI * 2; ctx[i ? "lineTo" : "moveTo"](Math.cos(a) * k.r * m, Math.sin(a) * k.r * m); });
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = "rgba(0,0,0,.25)"; for (const [cx, cy] of k.craters) { ctx.beginPath(); ctx.arc(cx * k.r, cy * k.r, k.r * 0.18, 0, 7); ctx.fill(); }
  ctx.fillStyle = "rgba(255,255,255,.1)"; ctx.beginPath(); ctx.arc(-k.r * 0.3, -k.r * 0.3, k.r * 0.35, 0, 7); ctx.fill();
  ctx.restore();
}

// ---------- Trou noir ----------
function drawHole(ctx, t) {
  const { x, y, r } = hole;
  const halo = ctx.createRadialGradient(x, y, r * 0.9, x, y, r * 4);
  halo.addColorStop(0, "rgba(255,170,80,.35)"); halo.addColorStop(0.4, "rgba(255,90,60,.12)"); halo.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(x, y, r * 4, 0, 7); ctx.fill();
  // disque d'accrétion qui tourbillonne (arrière puis avant)
  const disk = front => {
    for (let i = 0; i < 26; i++) {
      const rr = r * (1.35 + i * 0.07), a0 = t * (2.2 - i * 0.05) + i * 0.7;
      ctx.strokeStyle = `hsla(${30 + i * 1.5},100%,${70 - i * 1.4}%,${0.55 - i * 0.017})`; ctx.lineWidth = r * 0.06;
      ctx.beginPath(); ctx.ellipse(x, y, rr, rr * 0.3, -0.25, front ? a0 % (2 * Math.PI) : a0 % (2 * Math.PI) + Math.PI, (front ? a0 % (2 * Math.PI) : a0 % (2 * Math.PI) + Math.PI) + 1.6); ctx.stroke();
    }
  };
  disk(false);
  ctx.fillStyle = "#000"; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
  ctx.strokeStyle = "rgba(255,210,140,.85)"; ctx.lineWidth = r * 0.07; ctx.beginPath(); ctx.arc(x, y, r * 1.04, 0, 7); ctx.stroke();   // anneau de lumière
  disk(true);
}

// ---------- Fond complet ----------
function scene(ctx, W, H, dt, speed, name, t, alpha) {
  if (alpha <= 0.01) return;
  ctx.globalAlpha = alpha;
  if (name === "nebula") {
    for (const n of nebulas) { const g = ctx.createRadialGradient(n.x, n.y, 0, n.x, n.y, n.r); g.addColorStop(0, n.c); g.addColorStop(1, "rgba(0,0,0,0)"); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); }
  } else if (name === "planets") {
    for (const p of planets) {
      p.y += p.speed * speed * dt;
      if (p.y - p.r * 2.2 > H) Object.assign(p, newPlanet(W, H, undefined, p.r < 40));
      drawPlanet(ctx, p, t);
    }
  } else if (name === "asteroids") {
    const dust = ctx.createLinearGradient(0, 0, W, 0); dust.addColorStop(0, "rgba(120,100,90,0)"); dust.addColorStop(0.5, "rgba(150,120,100,.12)"); dust.addColorStop(1, "rgba(120,100,90,0)");
    ctx.fillStyle = dust; ctx.fillRect(0, 0, W, H);
    for (const k of rocks) {
      k.y += k.speed * speed * dt; k.x += k.drift * dt; k.a += k.spin * dt;
      if (k.y - k.r * 2 > H) Object.assign(k, newRock(W, H));
      drawRock(ctx, k);
    }
  } else if (name === "blackhole") {
    drawHole(ctx, t);
  }
  ctx.globalAlpha = 1;
}
export function drawSpaceBackground(ctx, W, H, dt, speed, name, t) {
  if (!stars.length || size !== W + "x" + H) spaceResize(W, H);
  if (name !== cur) { prev = cur; cur = name; fade = 0; }
  fade = Math.min(1, fade + dt / 1.5);
  ctx.fillStyle = cur === "blackhole" && fade > 0.5 ? "#040310" : "#07061a"; ctx.fillRect(0, 0, W, H);
  const pull = cur === "blackhole" ? fade : prev === "blackhole" ? 1 - fade : 0;   // les étoiles s'étirent près du trou noir
  for (const s of stars) {
    s.y += (12 + s.layer * 30) * speed * dt; if (s.y > H) { s.y -= H; s.x = Math.random() * W; }
    let x = s.x, y = s.y;
    if (pull > 0) { const dx = x - hole.x, dy = y - hole.y, d = Math.hypot(dx, dy) || 1, k = pull * Math.min(0.6, hole.r * hole.r * 1.6 / (d * d)); x += dx * k; y += dy * k; }
    ctx.globalAlpha = s.a; ctx.fillStyle = "#fff"; ctx.fillRect(x, y, s.r, s.r * (1 + s.layer * speed));
  }
  ctx.globalAlpha = 1;
  if (prev && fade < 1) scene(ctx, W, H, dt, speed, prev, t, 1 - fade);
  scene(ctx, W, H, dt, speed, cur, t, prev ? fade : 1);
}
