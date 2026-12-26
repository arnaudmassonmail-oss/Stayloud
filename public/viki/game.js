// VIKI : logique de la course, sans dessin ni navigateur (testée dans tests/viki.test.js).
// Viki court toute seule vers la droite (x = distance). y = hauteur des pattes au-dessus du sol.
// On saute (deux fois de suite possible) ou on se baisse. Chaque danger est une boîte :
// de x à x+w, et de lo à hi en hauteur. Il se passe toujours d'une seule façon simple.
export const LIVES = 3, SAFE_TIME = 1.7, GRAV = 1900, JUMP_V = 720, JUMP2_V = 640;
export const V0 = 275, V1 = 490, HALF = 28, TALL = 78, LOW = 46, DUCK_TIME = 0.62;
export const HENS = { w: 1, r: 2, k: 5, g: 20 }, COMBO_TIME = 2, MAX_COMBO = 5, BONE_EVERY = 25;
export const THROW_AT = 340, SLIP_K = 0.45;         // la pantoufle part à cette distance du point de rencontre
export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const topSpeed = t => V0 + (V1 - V0) * (1 - Math.exp(-t / 75));
export function createGame(seed = Date.now()) {
  const g = { rand: rng(seed), t: 0, x: 0, y: 0, vy: 0, jumps: 0, duck: 0, hold: false, speed: V0, alive: true, lives: LIVES, safe: 0, points: 0, eaten: 0, combo: 0, comboT: 0, bite: 0, prey: "w", id: 0, n: 0, nextX: 620, bones: 0, els: [], events: [] };
  fill(g); return g;
}
const add = (g, e) => { e.id = ++g.id; g.els.push(e); return e; };
function hen(g, x, h) {
  const k = g.rand(), hard = Math.min(1, g.t / 60);
  add(g, { type: "hen", x, h, kind: h > 180 && k < 0.22 ? "g" : k < 0.08 + 0.17 * hard ? "k" : k < 0.45 ? "r" : "w" });
}
export const KINDS = ["barbed", "low", "bat", "shock", "high", "taser"];
export function spawn(g) {
  const r = g.rand, x = g.nextX, v = topSpeed(g.t + 2), hard = Math.min(1, g.t / 80);
  const kind = g.n < 2 ? "barbed" : g.n < KINDS.length + 1 ? KINDS[g.n - 1] : KINDS[(r() * KINDS.length) | 0]; g.n++;   // d'abord un par un
  let w = 0;
  if (kind === "barbed" || kind === "shock") { w = v > 350 && r() < 0.45 ? 104 : 52; add(g, { type: kind, danger: 1, x, w, lo: 0, hi: 40, phase: r() * 3 }); }
  if (kind === "taser") { w = 90; add(g, { type: "taser", danger: 1, x, w, lo: 0, hi: 34, man: x + w + 55 }); }
  if (kind === "bat") { w = 60; add(g, { type: "bat", danger: 1, x, w, lo: 56, hi: 100, man: x + w + 12 }); }
  if (kind === "low" || kind === "high") add(g, { type: "slipper", danger: 1, meet: x, x, w: 0, lo: kind === "low" ? 6 : 60, hi: kind === "low" ? 34 : 92, high: kind === "high", man: x + 158 });
  const over = kind !== "bat" && kind !== "high", mid = x + w / 2;
  if (over && r() < 0.75) { const d = v * 0.24; hen(g, mid - d, 62); hen(g, mid, 105); hen(g, mid + d, 62); }   // un arc à croquer en sautant
  const gap = v * (1.75 - 0.5 * hard + r() * 0.55), free = x + w + gap * 0.42, k = r();
  if (g.eaten >= (g.bones + 1) * BONE_EVERY) { g.bones++; add(g, { type: "bone", x: free + 60, h: 95 }); }
  else if (k < 0.5) for (let i = 0; i < 3; i++) hen(g, free + i * 62, 0);
  else if (k < 0.8) { hen(g, free + 40, 200); hen(g, free + 105, 215); }                                         // double saut
  else hen(g, free + 60, 100);
  g.nextX = x + w + gap;
}
function fill(g) { while (g.nextX < g.x + 1000) spawn(g); }

export function press(g) {
  if (!g.alive || g.jumps >= 2) return false;
  g.vy = g.jumps ? JUMP2_V : JUMP_V; g.jumps++; g.duck = 0; g.hold = true; g.jumpT = g.t;
  g.events.push({ type: "jump", n: g.jumps }); return true;
}
export function release(g) { if (g.hold && g.vy > 260) g.vy = 260; g.hold = false; }     // saut court si on relâche vite
export function duck(g) {
  if (!g.alive) return; g.hold = false;
  if (g.y > 0 && g.jumps === 1 && g.t - g.jumpT < 0.16) { g.y = 0; g.vy = 0; g.jumps = 0; }   // on glissait vers le bas, pas un saut
  if (g.y > 0) g.vy = -1100;
  if (g.y === 0) { g.vy = 0; g.jumps = 0; }
  g.duck = DUCK_TIME; g.events.push({ type: "duck" });
}
export const shockOn = (e, t) => (t + e.phase) % 3 > 1.5, shockWarn = (e, t) => { const p = (t + e.phase) % 3; return p > 1 && p <= 1.5; };
export const slipX = (e, x) => e.meet + (e.meet - x) * SLIP_K;

export function step(g, dt, keepDuck = false) {
  if (!g.alive) return [];
  dt = Math.min(dt, 0.034); g.t += dt;
  for (const k of ["safe", "bite"]) g[k] = Math.max(0, g[k] - dt);
  if (g.comboT > 0 && (g.comboT -= dt) <= 0) g.combo = 0;
  g.speed += (topSpeed(g.t) - g.speed) * Math.min(1, dt * 1.6);
  const x0 = g.x; g.x += g.speed * dt;
  if (g.y > 0 || g.vy > 0) { g.y += g.vy * dt; g.vy -= GRAV * dt; if (g.y <= 0) { g.y = g.vy = 0; g.jumps = 0; g.events.push({ type: "land" }); } }
  else if (g.duck > 0) g.duck = keepDuck ? Math.max(g.duck - dt, 0.05) : Math.max(0, g.duck - dt);
  const tall = g.duck > 0 ? LOW : TALL;
  for (const e of g.els) {
    if (e.type === "hen") {
      if (Math.abs(e.x - g.x - 22) < 46 && e.h < g.y + 92 && e.h + 42 > g.y) eat(g, e);
    } else if (e.type === "bone") {
      if (Math.abs(e.x - g.x - 15) < 46 && e.h < g.y + 85 && e.h + 25 > g.y) { e.gone = 1; if (g.lives < LIVES) g.lives++; else g.points += 10; g.events.push({ type: "bone", x: e.x, h: e.h }); }
    } else {
      if (e.type === "slipper") { if (!e.thrown && g.x > e.meet - THROW_AT) { e.thrown = 1; g.events.push({ type: "throw" }); } e.x = slipX(e, g.x); }
      if (e.type === "taser" && !e.zap && g.x > e.x - 110) { e.zap = 1; g.events.push({ type: "zap" }); }
      if (e.type === "bat" && !e.swing && g.x > e.x - 60) { e.swing = 1; g.events.push({ type: "swing" }); }
      if (e.type === "shock" && !shockOn(e, g.t)) continue;
      const from = Math.min(x0, g.x) - HALF, to = g.x + HALF;
      if (!g.safe && to > e.x && from < e.x + e.w && g.y < e.hi && g.y + tall > e.lo) {
        g.lives--; g.safe = SAFE_TIME; g.combo = g.comboT = 0; g.speed *= 0.6; if (e.type === "slipper") e.gone = 1;
        g.events.push({ type: "hurt", by: e.type }); if (g.lives <= 0) { g.alive = false; g.events.push({ type: "over", by: e.type }); }
      }
    }
  }
  g.els = g.els.filter(e => !e.gone && Math.max(e.x + (e.w || 0), e.man || 0) > g.x - 260);
  fill(g); const ev = g.events; g.events = []; return ev;
}
function eat(g, e) {
  e.gone = 1; g.eaten++; g.bite = 0.45; g.prey = e.kind; g.combo = Math.min(MAX_COMBO, g.combo + 1); g.comboT = COMBO_TIME;
  const pts = HENS[e.kind] * g.combo; g.points += pts; g.events.push({ type: "eat", kind: e.kind, pts, combo: g.combo, x: e.x, h: e.h });
}
