// GRIBOUILLES : tout le dessin. Les personnages sont les dessins des enfants (images détourées),
// le décor est « colorié au feutre » par le programme pour aller avec.
import { TEAMS, SHOWN, team, FIRE, BOLT, STOMP } from "./game.js";

const P2 = Math.PI * 2, INK = "#1b1830", DEPTH = 58, FONT = '"Titan One", "Arial Rounded MT Bold", system-ui, sans-serif';
export const COLORS = ["#4f9e2f", "#2433b4", "#f26a1b", "#e8389a"];
// Gueules des monstres (en fraction de l'image) : les attaques partent de là.
const MOUTHS = { fire: [[.2, .55], [.86, .74]], tornado: [[.62, .1], [.88, .37], [.97, .47]], bolt: [[.05, .1], [.93, .15]], stomp: [] };
const WORLDS = [
  { sky: "#d9f0fb", ground: "#a9d987", dark: "#8cc56a", road: "#efe2bd", prop: "tree" },
  { sky: "#c9d6f2", ground: "#9fcbe8", dark: "#82b5d8", road: "#e9e6dc", prop: "wave" },
  { sky: "#ffe6b0", ground: "#f4c184", dark: "#e6a765", road: "#f3e6c4", prop: "volcano" },
  { sky: "#ffe3f1", ground: "#d6b8ee", dark: "#bd97de", road: "#f6ecd9", prop: "boot" },
];
const img = {}; let ready = false, sp = null;
export function load() {
  const names = ["hero", ...TEAMS.map(t => t.foe), ...TEAMS.map(t => t.boss)];
  return Promise.all(names.map(n => new Promise((ok, no) => { const i = new Image(); i.onload = () => { img[n] = i; ok(); }; i.onerror = no; i.src = n + ".png"; })))
    .then(() => { sp = { hero: walk(img.hero, 112), foes: TEAMS.map(t => walk(img[t.foe], 104)), bosses: TEAMS.map(t => wobble(img[t.boss], 520)), props: WORLDS.map(w => prop(w.prop)), foot: foot() }; ready = true; });
}
const canvas = (w, h) => { const c = document.createElement("canvas"); c.width = Math.ceil(w); c.height = Math.ceil(h); return c; };
// Deux pas de marche : le bas du dessin (les jambes) penche d'un côté puis de l'autre, le corps se balance.
function walk(im, H) {
  return [-1, 1].map(s => {
    const k = H / im.height, w = im.width * k, pad = 12, c = canvas(w + pad * 2, H + 6), x = c.getContext("2d");
    for (let y = 0; y < H; y += 2) { const f = y / H, dx = f > .62 ? s * (f - .62) * 24 : -s * (.62 - f) * 7; x.drawImage(im, 0, y / k, im.width, 2 / k + .5, pad + dx, y + (s > 0 ? 0 : 3), w, 2.4); }
    return c;
  });
}
// Le monstre ondule : six images calculées une fois, puis rejouées.
function wobble(im, H) {
  return Array.from({ length: 6 }, (_, i) => {
    const k = H / im.height, w = im.width * k, pad = 16, c = canvas(w + pad * 2, H + 8), x = c.getContext("2d"), a = i / 6 * P2;
    for (let y = 0; y < H; y += 2) x.drawImage(im, 0, y / k, im.width, 2 / k + .5, pad + Math.sin(a + y / H * 5) * 9 * (.35 + Math.abs(y / H - .55)), y + 4 + Math.sin(a) * 3, w, 2.4);
    return c;
  });
}
function path(c, p, close) { c.beginPath(); for (let i = 0; i < p.length; i += 2) i ? c.lineTo(p[i], p[i + 1]) : c.moveTo(p[i], p[i + 1]); if (close) c.closePath(); }
function poly(c, p, f, s, w) { path(c, p, true); if (f) { c.fillStyle = f; c.fill(); } if (s) { c.strokeStyle = s; c.lineWidth = w; c.stroke(); } }
function line(c, p, s, w) { path(c, p); c.strokeStyle = s; c.lineWidth = w; c.stroke(); }
function ell(c, x, y, rx, ry, f, s, w) { c.beginPath(); c.ellipse(x, y, Math.max(0, rx), Math.max(0, ry), 0, 0, P2); if (f) { c.fillStyle = f; c.fill(); } if (s) { c.strokeStyle = s; c.lineWidth = w; c.stroke(); } }
// Rond tremblé, comme tracé à main levée
function blob(c, x, y, r, k, f, s, w, n = 14) { const p = []; for (let i = 0; i < n; i++) { const a = i / n * P2, q = r * (1 + .09 * Math.sin(i * 2.7 + k)); p.push(x + Math.cos(a) * q, y + Math.sin(a) * q); } poly(c, p, f, s, w); }
// Coloriage : des traits de feutre serrés, en travers
function scribble(c, x, y, w, h, col, lw) { c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); const p = []; for (let i = 0, q = x - h; q < x + w + h; q += lw * .85, i++) p.push(i & 1 ? q + h * .8 : q, i & 1 ? y : y + h); line(c, p, col, lw); c.restore(); }
function prop(kind) {
  const c = canvas(150, 170), x = c.getContext("2d"); x.lineCap = x.lineJoin = "round";
  const deco = (lw, col) => {
    if (kind === "tree") { line(x, [66, 158, 68, 98], col || "#8a5a2b", lw || 13); line(x, [84, 158, 82, 98], col || "#8a5a2b", lw || 13); for (const [a, b, r, k] of [[48, 74, 32, 1], [98, 70, 34, 4], [74, 42, 34, 7]]) blob(x, a, b, r, k, col || "#5fae3c", col || "#2f7a1f", lw || 6); if (!col) line(x, [52, 60, 62, 78, 72, 40, 84, 62, 96, 50, 102, 84], "#2f7a1f", 4); }
    else if (kind === "wave") { const p = [14, 150, 26, 96, 58, 62, 98, 66, 118, 92, 104, 108, 90, 96, 76, 104, 78, 130, 136, 152]; poly(x, p, col || "#4f8fe0", col || "#1c3f9e", lw || 6); if (!col) { line(x, [36, 136, 44, 104, 66, 84], "#fff", 5); line(x, [58, 138, 62, 118], "#fff", 5); } }
    else if (kind === "boot") {                            // une botte de géant, plantée au bord de la route
      poly(x, [40, 22, 92, 18, 94, 92, 134, 112, 140, 148, 38, 150], col || "#8f6be0", col || "#4a2a96", lw || 6);
      if (!col) { poly(x, [36, 14, 96, 10, 98, 36, 38, 40], "#ffd83a", "#a87400", 5); line(x, [38, 138, 138, 136], "#4a2a96", 7); for (const y of [56, 72, 88]) line(x, [66, y, 90, y + 7], "#fff", 5); }
    }
    else { poly(x, [12, 154, 54, 62, 96, 62, 140, 154], col || "#a5613a", col || "#5d3018", lw || 6); if (!col) { poly(x, [54, 62, 62, 92, 72, 76, 80, 104, 88, 74, 96, 62], "#ff4a1c", "#c22806", 4); line(x, [30, 142, 48, 110], "#5d3018", 4); line(x, [118, 144, 106, 118], "#5d3018", 4); } line(x, [64, 52, 58, 26], col || "#ff8a1f", lw || 6); line(x, [75, 48, 77, 14], col || "#ffc21a", lw || 6); line(x, [88, 52, 96, 28], col || "#ff8a1f", lw || 6); }
  };
  deco(18, "#fffdf6"); deco(); return c;
}
// Pied géant, vu de face, avec ses cinq orteils
function foot() {
  const c = canvas(190, 520), x = c.getContext("2d"); x.lineCap = x.lineJoin = "round";
  for (const [lw, line1, fill] of [[26, "#fffdf6", "#fffdf6"], [9, "#c2187a", "#ff8cc6"]]) {
    poly(x, [58, -20, 60, 330, 24, 420, 28, 478, 162, 478, 168, 420, 130, 330, 132, -20], fill, line1, lw);
    [[36, 478, 22], [68, 488, 17], [96, 490, 16], [122, 488, 15], [148, 482, 14]].forEach(([a, b, r], i) => blob(x, a, b, r, i, fill, line1, lw));
  }
  for (const [a, b, r] of [[32, 484, 9], [67, 494, 7], [96, 496, 6], [122, 494, 6], [148, 487, 6]]) ell(x, a, b, r, r * .7, "#fff", "#c2187a", 3);
  line(x, [74, 60, 78, 150], "#e8389a", 6); line(x, [112, 180, 108, 270], "#e8389a", 6); return c;
}
export function text(c, t, x, y, h, fill = "#fff", stroke = INK, w = .2) { c.font = `${Math.round(h)}px ${FONT}`; c.textAlign = "center"; c.textBaseline = "middle"; c.lineJoin = "round"; c.strokeStyle = stroke; c.lineWidth = h * w; c.strokeText(t, x, y); c.fillStyle = fill; c.fillText(t, x, y); }
function bolt(c, x0, y0, x1, y1, k, w, wide = 1, fill = "#e9fbff", edge = "#1769d6") {      // éclair dessiné à la main
  const p = [x0, y0], n = 4, dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy) || 1; for (let i = 1; i < n; i++) { const f = i / n, o = (i & 1 ? 1 : -1) * L * .13 * wide * (k & 1 ? 1 : -1); p.push(x0 + dx * f - dy / L * o, y0 + dy * f + dx / L * o); } p.push(x1, y1);
  line(c, p, edge, w * 2.4); line(c, p, fill, w);
}
function flame(c, x, y, s, t, k) { const h = s * (1 + .18 * Math.sin(t * 13 + k * 2)); poly(c, [x - s * .42, y, x - s * .46, y - h * .55, x - s * .2, y - h * .38, x - s * .05 + Math.sin(t * 9 + k) * s * .1, y - h, x + s * .16, y - h * .42, x + s * .42, y - h * .66, x + s * .42, y], "#ff7a1f", "#d23a08", s * .09); poly(c, [x - s * .2, y, x - s * .16, y - h * .3, x, y - h * .52, x + s * .2, y - h * .28, x + s * .2, y], "#ffd83a"); }
function tornado(c, x, y, s, t) {
  for (let i = 0; i < 7; i++) { const f = i / 6, w = s * (.13 + f * .5), a = Math.sin(t * 7 + i * .9) * s * .09, yy = y - f * s * 1.35; ell(c, x + a, yy, w, w * .34, i % 2 ? "#7fa6ee" : "#d8e5ff", "#2433b4", s * .055); }
  for (let i = 0; i < 3; i++) { const a = t * 6 + i * 2.1; ell(c, x + Math.cos(a) * s * .5, y - s * (.35 + i * .35) + Math.sin(a) * s * .1, s * .045, s * .045, "#2433b4"); }
}
export function layout(W, H) {
  const yh = -H * .02, yb = H * .84, u = W / 400;
  const p = (x, z) => { const s = DEPTH / (DEPTH + z); return { x: W / 2 + x * W * .5 * s, y: yh + (yb - yh) * s, s }; };
  return { W, H, u, p, yf: p(0, 130).y };
}
function background(c, v, g) {
  const { W, H, u, p, yf } = v, k = (g.lv - 1) % WORLDS.length, w = WORLDS[k];
  c.fillStyle = w.sky; c.fillRect(0, 0, W, H); 
  c.strokeStyle = "rgba(90,120,200,.16)"; c.lineWidth = u; for (let y = yf % (15 * u); y < yf; y += 15 * u) { c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); }   // lignes du cahier
  if (k !== 1) { const sx = W * .87, sy = yf * .5, r = W * .06; for (let i = 0; i < 10; i++) { const a = i / 10 * P2 + g.t * .15; line(c, [sx + Math.cos(a) * r * 1.35, sy + Math.sin(a) * r * 1.35, sx + Math.cos(a) * r * 1.85, sy + Math.sin(a) * r * 1.85], "#ffb400", 4 * u); } blob(c, sx, sy, r, 2, "#ffd83a", "#f59a00", 3.5 * u); }
  for (let i = 0; i < 3; i++) { const x = ((i * .41 + .08 + g.t * .006) % 1.3 - .15) * W, y = yf * (.36 + .2 * (i % 2)), r = W * .034; const cl = k === 1 ? "#8ea4d8" : "#fff"; for (const s of [1, 0]) for (const [a, b, q] of [[0, 0, 1], [1.2, -.55, 1.25], [2.5, 0, 1.05]]) s ? blob(c, x + a * r, y + b * r, r * q, i + a, cl, "#7d93bd", 5 * u) : blob(c, x + a * r, y + b * r, r * q * .97, i + a, cl); }
  const hill = [0, yf]; for (let i = 0; i <= 16; i++) hill.push(i / 16 * W, yf - yf * (.13 + .1 * Math.sin(i * 1.3 + k * 2) + .05 * Math.sin(i * 2.9))); hill.push(W, yf); poly(c, hill, w.dark, INK, 2.5 * u);
  c.fillStyle = w.ground; c.fillRect(0, yf, W, H - yf);
  // coloriage du sol, qui défile avec la route
  c.strokeStyle = w.dark; for (let z = 126 - g.scroll % 7; z > -16; z -= 7) { const a = p(0, z), n = Math.round((z + g.scroll) / 7); c.lineWidth = a.s * 5 * u; for (const s of [-1, 1]) { const x0 = W / 2 + s * a.s * W * (.56 + .1 * (n % 3)); path(c, [x0, a.y, x0 + s * a.s * W * .3, a.y - a.s * 9 * u, x0 + s * a.s * W * .34, a.y + a.s * 5 * u, x0 + s * a.s * W * .75, a.y - a.s * 4 * u]); c.stroke(); } }
  const A = p(-1.05, 130), B = p(1.05, 130), C = p(1.05, -20), D = p(-1.05, -20); poly(c, [A.x, A.y, B.x, B.y, C.x, C.y, D.x, D.y], w.road, "#fffdf6", 10 * u); poly(c, [A.x, A.y, B.x, B.y, C.x, C.y, D.x, D.y], null, INK, 3.5 * u);
  for (let z = 126 - g.scroll % 9; z > -16; z -= 9) { const a = p(-.98, z), b = p(-.05, z + 1.5), n = Math.round((z + g.scroll) / 9); line(c, [a.x, a.y, (a.x + b.x) / 2, a.y - 3 * u * a.s, b.x, b.y], "rgba(200,60,60,.13)", 6 * u * a.s); const e = p(.08 + .3 * (n % 3), z), f = p(.22 + .3 * (n % 3), z + 1); line(c, [e.x, e.y, f.x, f.y], "rgba(27,24,48,.18)", 3 * u * a.s); }
}
export function draw(c, g, W, H) {
  if (!ready) return;
  const v = layout(W, H), { u, p } = v, t = g.t, lvk = (g.lv - 1) % WORLDS.length;
  c.save(); c.lineCap = c.lineJoin = "round"; if (g.shake > 0) c.translate(Math.sin(t * 90) * g.shake * 16 * u, Math.cos(t * 70) * g.shake * 10 * u);
  background(c, v, g);
  const put = (im, x, y, h) => { const w = h * im.width / im.height; c.drawImage(im, x - w / 2, y - h * .95, w, h); };
  const items = [], nums = [], after = []; let bar = null;
  for (let z = 126 - g.scroll % 22, i = 0; z > -14; z -= 22, i++) items.push([z, 4, i & 1 ? 1 : -1]);
  for (const f of g.foes) items.push([f.z, 0, f]);
  for (const q of g.gates) items.push([q.z, 1, q]);
  if (g.boss) items.push([g.boss.z, 2, g.boss]);
  const st = Math.floor(g.scroll / 5), o = g.scroll % 5; for (let i = 21; i >= 3; i--) items.push([i * 5 - o, 3, st + i]);
  for (const h of g.hazards) if (h.type === "tornado") items.push([h.z, 5, h]); else zone(h);
  items.sort((a, b) => b[0] - a[0]);
  for (const [z, k, e] of items) {
    if (k === 0) { const a = p(e.x, z); put(sp.foes[e.kind][(Math.floor(t * 6) + e.k) & 1], a.x, a.y, a.s * W * .185); }
    else if (k === 1) {
      const a = p(e.x0, z), b = p(e.x1, z), h = a.s * W * .235, w = b.x - a.x, ok = e.v > 0, m = ok ? ["#7bd66a", "#3ea838", "#1f6b22"] : ["#ff8c7d", "#e24432", "#8e1c12"], lw = 3.2 * u * a.s + .6, y = a.y - h;
      c.fillStyle = "rgba(27,24,48,.2)"; c.fillRect(a.x + w * .03, a.y - h * .03, w, h * .1); poly(c, [a.x, y + h * .03, b.x - w * .01, y, b.x, a.y, a.x + w * .01, a.y - h * .02], m[0], "#fffdf6", lw * 3.4); scribble(c, a.x + lw, y + h * .05, w - lw * 2, h * .9, m[1], Math.max(2, h * .1)); poly(c, [a.x, y + h * .03, b.x - w * .01, y, b.x, a.y, a.x + w * .01, a.y - h * .02], null, m[2], lw);
      nums.push([(ok ? "+" : "") + e.v, a.x + w / 2, a.y - h * .48, Math.min(h * .7, w * .42) * (e.hit ? 1.12 : 1)]);
    } else if (k === 2) { const a = p(e.x, z), T = team(g.lv), im = sp.bosses[TEAMS.indexOf(T)][Math.floor(e.t * 7) % 6], h = a.s * W * .74 * (1 + (e.act > 0 ? .1 * Math.sin(e.act * 9) : 0)), w = h * im.width / im.height, x = Math.max(w * .3, a.x) + (e.hit ? Math.sin(t * 80) * 2 * u : 0); ell(c, x, a.y, w * .4, h * .06, "rgba(27,24,48,.22)"); put(im, x, a.y, h); e.sx = x - w / 2; e.sy = a.y - h * .95; e.sw = w; e.sh = h; bar = e; if (e.act > .1) for (const q of MOUTHS[T.attack]) { const X = e.sx + q[0] * w, Y = e.sy + q[1] * h; after.push(() => blob(c, X, Y, h * .07 * (1 + Math.random() * .4), t * 9, T.attack === "tornado" ? "#d8e5ff" : "#ffd83a", ["#d23a08", "#2433b4", "#f59a00", "#c2187a"][lvk], 2.5 * u)); } }
    else if (k === 3) { const a = p(0, z), h = a.s * W * .07, w = a.s * W * .03; poly(c, [a.x - w / 2, a.y, a.x - w / 2, a.y - h * .75, a.x, a.y - h, a.x + w / 2, a.y - h * .75, a.x + w / 2, a.y], ["#ffd83a", "#e24432", "#4f8fe0"][e % 3], INK, Math.max(.8, 2.2 * u * a.s)); }
    else if (k === 4) { const a = p(e * 1.36, z); put(sp.props[lvk], a.x, a.y, a.s * W * .36); }
    else { const a = p(e.x, z), s = a.s * W * .2; ell(c, a.x, a.y, s * .4, s * .1, "rgba(27,24,48,.25)"); if (z > 2) tornado(c, a.x, a.y, s, t + e.ph); else after.push(() => tornado(c, a.x, a.y, s, t + e.ph)); }
  }
  // les éclairs du héros
  const power = Math.min(1.7, 1 + g.n / 260); for (const s of g.shots) { const a = p(s.x, s.z), b = p(s.x, s.z + 5 + s.z * .04), d = W * .06; bolt(c, a.x, a.y - d * a.s, b.x, b.y - d * b.s, s.k, (.7 + a.s * 1.3) * u * power, 1.05); }
  // les tirs ennemis : des boules à leur couleur, et des traits de laser pour les roses, comme sur le dessin
  for (const s of g.foeShots) {
    const a = p(s.x, s.z), y = a.y - a.s * W * .06, r = a.s * W * .038, col = COLORS[s.kind]; ell(c, a.x, a.y, r, r * .35, "rgba(27,24,48,.25)");
    if (s.kind === 3) { const b = p(s.x - s.vx / s.v * 7, s.z + 7), y2 = b.y - b.s * W * .06; for (const [k, w] of [["#fffdf6", 11], [INK, 7.5], ["#ff4fa8", 4.5]]) line(c, [a.x, y, b.x, y2], k, w * u * a.s); }
    else { blob(c, a.x, y, r * 1.45, t * 9, "#fffdf6"); blob(c, a.x, y, r, t * 9, col, INK, 2 * u * a.s); ell(c, a.x - r * .3, y - r * .3, r * .25, r * .25, "#fff"); }
  }
  const n = Math.min(SHOWN, g.n), sq = []; for (let i = 0; i < n; i++) { const r = .054 * Math.sqrt(i), a = i * 2.4; sq.push([g.x + Math.cos(a) * r, Math.sin(a) * r * 15, i]); } sq.sort((a, b) => b[1] - a[1]);
  for (const [x, z, i] of sq) { const a = p(x, z); put(sp.hero[(Math.floor(t * 7) + i) & 1], a.x, a.y, a.s * W * .17); }
  for (const f of after) f();
  for (const h of g.hazards) if (h.type === "fire") fire(h); else if (h.type === "bolt") strike(h); else if (h.type === "stomp") stomp(h);
  for (const f of g.fx) effect(f);
  for (const q of nums.reverse()) text(c, ...q);
  if (bar) { const w = Math.max(W * .3, bar.sw * .6), h = 9 * u, x = Math.min(W - w - 12 * u, Math.max(12 * u, bar.sx + bar.sw / 2 - w / 2)), y = Math.max(H * .125, bar.sy - 14 * u), f = Math.max(0, bar.hp / bar.max); poly(c, [x, y, x + w, y - u, x + w, y + h, x, y + h], "#fffdf6", "#fffdf6", 7 * u); c.fillStyle = "#e24432"; c.fillRect(x, y, w * f, h); if (bar.armor) { c.fillStyle = "#8c93a8"; c.fillRect(x + w * .6, y, Math.max(0, w * (f - .6)), h); } poly(c, [x, y, x + w, y - u, x + w, y + h, x, y + h], null, INK, 2.4 * u); text(c, String(Math.max(0, Math.ceil(bar.hp))), x + w / 2, y - 9 * u, 16 * u); }
  const b = p(g.x, 0); if (g.n) text(c, String(g.n), Math.min(W * .9, Math.max(W * .1, b.x)), b.y + 27 * u, 30 * u);
  for (const f of g.fx) if (f.kind === "txt") { const a = p(f.x, f.z); text(c, f.txt, Math.min(W * .85, Math.max(W * .15, a.x)), a.y - W * (.18 + .2 * f.t), W * .13, f.bad ? "#ff6a58" : "#8cf07a"); }
  if (g.msg) { let s = W * .125; c.font = `${s}px ${FONT}`; const m = c.measureText(g.msg.s).width; if (m > W * .9) s *= W * .9 / m; text(c, g.msg.s, W / 2, H * .43, s, "#ffd83a"); if (g.msg.sub) text(c, g.msg.sub, W / 2, H * .43 + s * .95, W * .062); }
  c.restore();

  function zone(h) {
    if (h.type === "fire") { const a = p(h.x, 0), r = h.r * W * .5, k = Math.min(1, h.t / FIRE.fuse); ell(c, a.x, a.y, r, r * .42, h.lit ? "#ff9a3c" : "rgba(255,90,30,.28)", "#d23a08", 4 * u); if (!h.lit) ell(c, a.x, a.y, r * k, r * .42 * k, "rgba(255,90,30,.4)"); }
    else if (h.type === "stomp") { if (h.t < 0) return; const a = p(h.x, 0), r = h.r * W * .5, k = Math.min(1, h.t / STOMP.fuse); ell(c, a.x, a.y, r, r * .4, "rgba(194,24,122,.16)", "#c2187a", 4 * u); ell(c, a.x, a.y, r * k, r * .4 * k, "rgba(74,20,70,.42)"); }
    else if (h.x !== null) { const a = p(h.x - h.r, -12), b = p(h.x + h.r, -12), d = p(h.x + h.r, 40), e = p(h.x - h.r, 40); poly(c, [a.x, a.y, b.x, b.y, d.x, d.y, e.x, e.y], Math.floor(h.t * 12) & 1 ? "rgba(255,200,0,.6)" : "rgba(255,216,58,.35)", "#f59a00", 3 * u); }
  }
  function fire(h) {
    const a = p(h.x, 0);
    if (h.lit) { const r = h.r * W * .5; for (let i = 0; i < 5; i++) flame(c, a.x + (i - 2) * r * .38, a.y + (i & 1 ? .22 : -.05) * r, W * .1, t, i); return; }
    if (!g.boss || !g.boss.sw) return; const q = MOUTHS.fire[h.m], b = g.boss, X = b.sx + q[0] * b.sw, Y = b.sy + q[1] * b.sh, k = Math.min(1, h.t / FIRE.fuse); flame(c, X + (a.x - X) * k, Y + (a.y - Y) * k - Math.sin(k * Math.PI) * H * .12, W * (.05 + .06 * k), t, h.m);
  }
  function strike(h) {
    if (!h.struck || h.x === null) return; const a = p(h.x, 0), b = g.boss, q = MOUTHS.bolt[h.m], X = b && b.sw ? b.sx + q[0] * b.sw : a.x, Y = b && b.sw ? b.sy + q[1] * b.sh : 0; c.globalAlpha = Math.max(0, 1 - (h.t - BOLT.fuse) / .3); bolt(c, X, Y, a.x, a.y, h.m, 9 * u, 1.1, "#fff04a", "#f08a00"); blob(c, a.x, a.y, W * .11, t * 20, "#fff7b0", "#f08a00", 4 * u, 9); c.globalAlpha = 1;
  }
  function stomp(h) {                                       // le pied tombe du ciel, s'écrase, puis remonte
    if (h.t < STOMP.fuse - .22) return; const a = p(h.x, 0), k = Math.min(1, (h.t - STOMP.fuse + .22) / .22), up = Math.max(0, (h.t - STOMP.fuse - .25) / .25), w = h.r * W * 1.12, H2 = w * sp.foot.height / sp.foot.width, y = a.y + w * .12 - (1 - k * k + up * up) * H * .9;
    if (k === 1 && !up) for (const s of [-1, 1]) line(c, [a.x + s * w * .6, a.y, a.x + s * w * .85, a.y - w * .18], "#c2187a", 4 * u);
    c.save(); c.translate(a.x, y); if (h.m) c.scale(-1, 1); c.drawImage(sp.foot, 0, 0, sp.foot.width, 30, -w / 2, -H2 - H, w, H + 2); c.drawImage(sp.foot, -w / 2, -H2, w, H2); c.restore();
  }
  function effect(f) {
    const a = p(f.x, f.z), k = f.t / f.d, r = a.s * W * (f.kind === "big" ? .15 : .085), y = a.y - a.s * W * .04;
    if (f.kind === "txt") return;
    if (f.kind === "hit") { bolt(c, a.x - r * .5, y - r * k, a.x + r * .5, y + r * .4, f.r > .5 ? 1 : 0, 2 * u * a.s, 2); return; }
    if (f.kind === "away") { const q = f.r * P2 + f.t * 9, X = a.x + Math.cos(q) * W * .16 * (1 - k * .3); c.globalAlpha = 1 - k * k; c.save(); c.translate(X, y - k * H * .4); c.rotate(q); put(sp.hero[0], 0, W * .07, W * .15); c.restore(); c.globalAlpha = 1; return; }
    if (f.kind === "scale") { const q = f.r * P2, X = a.x + Math.cos(q) * W * .5 * k, Y = a.y - W * .3 * a.s - Math.sin(q) * W * .15 - k * W * .2 + k * k * W * .7; c.save(); c.translate(X, Y); c.rotate(q + k * 9); ell(c, 0, 0, 13 * u, 9 * u, "#fffdf6", "#f26a1b", 4 * u); c.restore(); return; }
    // nuage gribouillé, avec parfois un « PAF ! »
    c.globalAlpha = k > .6 ? (1 - k) / .4 : 1; const s = r * (.6 + k * .6), col = f.c === undefined ? INK : COLORS[f.c], q = []; for (let i = 0; i <= 22; i++) { const z = i * 2.3 + f.r * 6, d = s * (i & 1 ? 1 : .45); q.push(a.x + Math.cos(z) * d, y - r * .4 + Math.sin(z) * d * .85); } blob(c, a.x, y - r * .4, s * .95, f.r * 6, "#fffdf6"); line(c, q, col, Math.max(1, r * .1));
    if (f.kind === "big") text(c, "BOUM !", a.x, y - r * .5, r * .55, "#ff6a58"); else if (f.r > .94) text(c, "PAF !", a.x, y - r * .6, r * .8, "#ffd83a"); c.globalAlpha = 1;
  }
}
