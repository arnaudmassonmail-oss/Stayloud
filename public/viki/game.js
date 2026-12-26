// VIKI : logique du jeu, sans dessin ni navigateur (testée dans tests/viki.test.js).
// Vue du jardin : Viki se déplace librement (x vers la droite, y vers le bas) et croque les poules.
// Trois sortes de voisins l'attaquent : pantoufles (de loin), batte (de près), taser (en ligne droite).
// Sauter fait passer au-dessus des clôtures et des pantoufles, mais pas de la batte ni du taser.

export const WORLD_W = 1000, WORLD_H = 1300;
export const VIKI_SPEED = 255, LIVES = 3, SAFE_TIME = 1.8;
export const JUMP_TIME = 0.62, JUMP_WAIT = 0.35;
export const POINT_NEED = 8, POINT_TIME = 3.5;      // l'arrêt : toutes les 8 poules, elles se figent
export const HENS = {
  w: { points: 1, speed: 80, name: "blanche" }, r: { points: 2, speed: 110, name: "rousse" },
  k: { points: 5, speed: 145, name: "noire" }, g: { points: 20, speed: 175, name: "dorée" },
};
export const HEN_COUNT = 8, GOLD_TIME = 12, COMBO_TIME = 2.2, MAX_COMBO = 5;
export const HENS_PER_LEVEL = 8, BONE_EVERY = 20;
export const TEAM = ["s", "b", "t", "s", "b", "t", "s"];   // ordre d'arrivée des voisins, un par niveau
export const BAT_REACH = 88, BAT_WINDUP = 0.6, THROW_WINDUP = 0.6;
export const TASER_REACH = 250, TASER_AIM = 0.85, TASER_ON = 0.4;
export const SHOCK_OFF = 1.8, SHOCK_WARN = 0.6, SHOCK_ON = 1.4;

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, k = clamp(((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1), 0, 1);
  return Math.hypot(px - ax - k * dx, py - ay - k * dy);
}

export function createGame(seed = Date.now()) {
  const g = {
    seed, rand: rng(seed), t: 0, alive: true, lives: LIVES, points: 0, eaten: 0, level: 1,
    x: WORLD_W / 2, y: WORLD_H / 2, vx: 0, vy: 0, face: 1, air: 0, jumpWait: 0, safe: 1.5, bite: 0,
    combo: 0, comboT: 0, charge: 0, freeze: 0, id: 0, goldIn: 14,
    fences: [], hens: [], men: [], slippers: [], bones: [], events: [],
  };
  makeFences(g);
  while (g.hens.length < HEN_COUNT) spawnHen(g);
  spawnMan(g);
  return g;
}

// Une clôture par rangée : barbelés et clôtures électriques alternés, toujours de quoi passer des deux côtés.
function makeFences(g) {
  const kinds = g.rand() < 0.5 ? ["barbed", "shock"] : ["shock", "barbed"];
  [230, 440, 650, 860, 1070].forEach((y, i) => {
    const w = 130 + 65 * Math.floor(g.rand() * 3);
    let x = 110 + g.rand() * (WORLD_W - 220 - w);
    if (i === 2) x = g.rand() < 0.5 ? 90 : WORLD_W - 90 - w;     // le milieu reste libre au départ
    g.fences.push({ kind: kinds[i % 2], x, y: y + (i === 2 ? 0 : (g.rand() - 0.5) * 60), w, phase: g.rand() * 3 });
  });
}
// État d'une clôture électrique : "off" (on passe), "warn" (elle grésille), "on" (elle fait mal).
export function shockState(f, t) {
  const p = (t + f.phase) % (SHOCK_OFF + SHOCK_WARN + SHOCK_ON);
  return p < SHOCK_OFF ? "off" : p < SHOCK_OFF + SHOCK_WARN ? "warn" : "on";
}

export function spawnHen(g, kind) {
  const r = g.rand, dark = Math.min(0.3, 0.04 * g.level), red = Math.min(0.45, 0.15 + 0.05 * g.level), k = r();
  const h = { id: ++g.id, kind: kind || (k < dark ? "k" : k < dark + red ? "r" : "w"), x: 0, y: 0, vx: 0, vy: 0, face: 1, turn: 0, scared: false, left: Infinity };
  for (let i = 0; i < 20; i++) { h.x = 60 + r() * (WORLD_W - 120); h.y = 60 + r() * (WORLD_H - 120); if (dist(h, g) > 260) break; }
  if (h.kind === "g") h.left = GOLD_TIME;
  g.hens.push(h);
  return h;
}
export function spawnMan(g, kind) {
  const side = g.x > WORLD_W / 2 ? -1 : 1;                       // il arrive du côté opposé à Viki
  const m = { id: ++g.id, kind: kind || TEAM[g.men.length % TEAM.length], x: side < 0 ? -70 : WORLD_W + 70, y: 120 + g.rand() * (WORLD_H - 240), face: -side, state: "walk", wait: 1.2, st: 0, a: 0, moving: true };
  g.men.push(m);
  g.events.push({ type: "man", kind: m.kind, x: m.x, y: m.y });
  return m;
}

export function jump(g) {
  if (!g.alive || g.air > 0 || g.jumpWait > 0) return false;
  g.air = JUMP_TIME; g.events.push({ type: "jump", x: g.x, y: g.y });
  return true;
}
export function point(g) {
  if (!g.alive || g.charge < POINT_NEED) return false;
  g.charge = 0; g.freeze = POINT_TIME; g.events.push({ type: "point", x: g.x, y: g.y });
  return true;
}
export const airHeight = g => g.air > 0 ? Math.sin(Math.PI * (1 - g.air / JUMP_TIME)) : 0;

function hurt(g, by, fromX, fromY) {
  if (g.safe > 0 || !g.alive) return;
  g.lives--; g.safe = SAFE_TIME; g.combo = 0; g.comboT = 0;
  const d = Math.hypot(g.x - fromX, g.y - fromY) || 1;
  g.vx = (g.x - fromX) / d * 420; g.vy = (g.y - fromY) / d * 420;
  g.events.push({ type: "hurt", by, x: g.x, y: g.y });
  if (g.lives <= 0) { g.alive = false; g.events.push({ type: "over", by, x: g.x, y: g.y }); }
}

// dir : direction voulue {x, y}, longueur entre 0 (arrêt) et 1 (pleine vitesse).
export function step(g, dir, dt) {
  if (!g.alive) return [];
  dt = Math.min(dt, 0.05);
  g.t += dt;
  for (const k of ["safe", "jumpWait", "freeze", "bite"]) g[k] = Math.max(0, g[k] - dt);
  if (g.air > 0) { g.air = Math.max(0, g.air - dt); if (!g.air) g.jumpWait = JUMP_WAIT; }
  if (g.comboT > 0) { g.comboT -= dt; if (g.comboT <= 0) g.combo = 0; }

  const n = Math.hypot(dir.x, dir.y), k = n > 1 ? 1 / n : 1, grip = Math.min(1, dt * 11);
  g.vx += (dir.x * k * VIKI_SPEED - g.vx) * grip; g.vy += (dir.y * k * VIKI_SPEED - g.vy) * grip;
  g.x = clamp(g.x + g.vx * dt, 45, WORLD_W - 45); g.y = clamp(g.y + g.vy * dt, 40, WORLD_H - 25);
  if (Math.abs(dir.x) > 0.12) g.face = Math.sign(dir.x);

  stepHens(g, dt); stepMen(g, dt); stepSlippers(g, dt);
  if (!g.air) for (const f of g.fences) {
    if (f.kind === "shock" && shockState(f, g.t) !== "on") continue;
    if (Math.abs(g.y - f.y) < 15 && g.x > f.x - 22 && g.x < f.x + f.w + 22) hurt(g, f.kind, clamp(g.x, f.x, f.x + f.w), f.y);
  }
  for (const b of g.bones) if (!b.taken && dist(b, g) < 45) {
    b.taken = true;
    if (g.lives < LIVES) g.lives++; else g.points += 10;
    g.events.push({ type: "bone", x: b.x, y: b.y });
  }
  g.bones = g.bones.filter(b => !b.taken);
  const ev = g.events; g.events = [];
  return ev;
}

function stepHens(g, dt) {
  const mouth = { x: g.x + g.face * 32, y: g.y };
  for (const h of g.hens) {
    h.left -= dt;
    if (dist(h, mouth) < 40 || dist(h, g) < 34) { eat(g, h); continue; }
    if (g.freeze > 0) { h.vx = h.vy = 0; continue; }
    const sp = HENS[h.kind].speed, d = dist(h, g);
    h.scared = d < 170;
    let ax, ay;
    if (h.scared) {                                              // elle fuit, et évite de se coincer dans un coin
      ax = (h.x - g.x) / d; ay = (h.y - g.y) / d;
      const m = 110;
      if (h.x < m) ax += (m - h.x) / m * 1.5; if (h.x > WORLD_W - m) ax -= (h.x - WORLD_W + m) / m * 1.5;
      if (h.y < m) ay += (m - h.y) / m * 1.5; if (h.y > WORLD_H - m) ay -= (h.y - WORLD_H + m) / m * 1.5;
      const q = Math.hypot(ax, ay) || 1; ax *= sp / q; ay *= sp / q;
    } else {                                                     // sinon elle picore et se promène
      if ((h.turn -= dt) <= 0) { h.turn = 0.8 + g.rand() * 1.8; h.go = g.rand() < 0.55 ? 0.4 : 0; h.dir = g.rand() * 6.283; }
      ax = Math.cos(h.dir) * sp * h.go; ay = Math.sin(h.dir) * sp * h.go;
    }
    const q = Math.min(1, dt * 7);
    h.vx += (ax - h.vx) * q; h.vy += (ay - h.vy) * q;
    h.x = clamp(h.x + h.vx * dt, 40, WORLD_W - 40); h.y = clamp(h.y + h.vy * dt, 35, WORLD_H - 25);
    if (Math.abs(h.vx) > 8) h.face = Math.sign(h.vx);
  }
  g.hens = g.hens.filter(h => !h.eaten && h.left > 0);
  if ((g.goldIn -= dt) <= 0) { g.goldIn = 20 + g.rand() * 14; const h = spawnHen(g, "g"); g.events.push({ type: "gold", x: h.x, y: h.y }); }
  while (g.hens.filter(h => h.kind !== "g").length < HEN_COUNT) spawnHen(g);
}
function eat(g, h) {
  h.eaten = true; g.eaten++; g.bite = 0.6; g.prey = h.kind;
  g.combo = Math.min(MAX_COMBO, g.combo + 1); g.comboT = COMBO_TIME;
  const pts = HENS[h.kind].points * g.combo; g.points += pts;
  if (g.charge < POINT_NEED && ++g.charge === POINT_NEED) g.events.push({ type: "ready", x: g.x, y: g.y });
  g.events.push({ type: "eat", kind: h.kind, pts, combo: g.combo, x: h.x, y: h.y });
  if (g.eaten % BONE_EVERY === 0) g.bones.push({ id: ++g.id, x: 80 + g.rand() * (WORLD_W - 160), y: 80 + g.rand() * (WORLD_H - 160) });
  const lv = 1 + Math.floor(g.eaten / HENS_PER_LEVEL);
  if (lv > g.level) { g.level = lv; g.events.push({ type: "level", level: lv, x: g.x, y: g.y }); if (g.men.length < TEAM.length) spawnMan(g); }
}

// Marche vers (tx, ty) en contournant les clôtures.
function walk(g, m, tx, ty, sp, dt) {
  let dx = tx - m.x, dy = ty - m.y; const d = Math.hypot(dx, dy);
  if (d < 4) { m.moving = false; return; }
  m.moving = true; dx /= d; dy /= d;
  for (const f of g.fences) {
    if (m.x < f.x - 26 || m.x > f.x + f.w + 26 || Math.abs(m.y - f.y) > 26 || Math.sign(f.y - m.y) !== Math.sign(dy)) continue;
    dx = Math.abs(tx - f.x) + Math.abs(m.x - f.x) < Math.abs(tx - f.x - f.w) + Math.abs(m.x - f.x - f.w) ? -1 : 1; dy = 0; break;
  }
  m.x += dx * sp * dt; m.y = clamp(m.y + dy * sp * dt, 60, WORLD_H - 25);
}
function stepMen(g, dt) {
  const hard = Math.min(1, (g.level - 1) / 12);                  // de 0 à 1 : tout va un peu plus vite
  for (const m of g.men) {
    const d = dist(m, g), inside = m.x > 30 && m.x < WORLD_W - 30;
    m.st += dt; m.wait -= dt;
    const go = s => { m.state = s; m.st = 0; };
    if (m.state === "walk" || m.state === "wind") m.face = g.x < m.x ? -1 : 1;
    if (m.state === "walk") {
      const sp = m.kind === "b" ? 100 + 50 * hard : 65 + 30 * hard;
      const keep = m.kind === "s" ? 230 : m.kind === "t" ? 170 : 40;
      if (!inside || d > keep + 20) walk(g, m, g.x, g.y, sp, dt);
      else m.moving = false;
      if (inside && m.wait <= 0) {
        if (m.kind === "s" && d < 430) go("wind");
        if (m.kind === "b" && d < BAT_REACH * 0.85) go("wind");
        if (m.kind === "t" && d < TASER_REACH * 0.9) { go("aim"); m.a = Math.atan2(g.y - m.y, g.x - m.x); }
      }
    } else if (m.state === "wind" && m.kind === "s" && m.st > THROW_WINDUP) {
      const v = 230 + 90 * hard, lead = d / v * 0.45, a = Math.atan2(g.y + g.vy * lead - m.y, g.x + g.vx * lead - m.x);
      g.slippers.push({ id: ++g.id, x: m.x + Math.cos(a) * 30, y: m.y + Math.sin(a) * 30, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 2, max: 2 });
      g.events.push({ type: "throw", x: m.x, y: m.y });
      go("rest"); m.wait = 2.6 - 1.1 * hard + g.rand() * 0.6;
    } else if (m.state === "wind" && m.kind === "b" && m.st > BAT_WINDUP) {
      go("hit"); g.events.push({ type: "swing", x: m.x, y: m.y });
    } else if (m.state === "hit") {                              // coup de batte : devant et autour du voisin
      if (d < BAT_REACH && (g.x - m.x) * m.face > -25) hurt(g, "bat", m.x, m.y);
      if (m.st > 0.22) { go("rest"); m.wait = 1.5 - 0.5 * hard; }
    } else if (m.state === "aim" && m.st > TASER_AIM) {
      go("zap"); g.events.push({ type: "zap", x: m.x, y: m.y });
    } else if (m.state === "zap") {
      if (segDist(g.x, g.y, m.x, m.y, m.x + Math.cos(m.a) * TASER_REACH, m.y + Math.sin(m.a) * TASER_REACH) < 26) hurt(g, "taser", m.x, m.y);
      if (m.st > TASER_ON) { go("rest"); m.wait = 2.8 - hard; }
    } else if (m.state === "rest" && m.st > (m.kind === "b" ? 0.8 : 0.5)) go("walk");
    if (m.state !== "walk") m.moving = false;
    for (const o of g.men) if (o.id < m.id) {                    // les voisins ne se superposent pas
      const q = dist(m, o); if (q < 60 && q > 0) { m.x += (m.x - o.x) / q * 60 * dt; m.y = clamp(m.y + (m.y - o.y) / q * 60 * dt, 60, WORLD_H - 25); }
    }
  }
}
function stepSlippers(g, dt) {
  for (const s of g.slippers) {
    s.x += s.vx * dt; s.y += s.vy * dt; s.life -= dt;
    if (!g.air && !g.safe && dist(s, g) < 30) { s.life = 0; hurt(g, "slipper", s.x - s.vx * 0.1, s.y - s.vy * 0.1); }
  }
  g.slippers = g.slippers.filter(s => s.life > 0);
}
