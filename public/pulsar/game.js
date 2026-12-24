// PULSAR : logique du jeu de tir spatial, sans dessin ni navigateur (testée dans tests/pulsar.test.js).
// Le monde fait 100 unités de large et `h` de haut (selon l'écran), y vers le bas.
// Le vaisseau tire tout seul ; on le déplace en glissant le doigt. Toutes les 20 secondes on
// monte d'un niveau : les tirs grossissent et se multiplient, les méchants arrivent plus nombreux.

export const WORLD_W = 100;
export const SHIP_R = 3.2, SHIP_SPEED = 130;
export const FIRE_RATE = 7;               // tirs par seconde
export const LEVEL_TIME = 20;             // secondes par niveau
export const MAX_LIVES = 3, INVINCIBLE = 1.6;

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

// L'arme selon le niveau : taille et dégâts des tirs, nombre de rayons.
export function weapon(level) {
  const L = Math.max(1, level);
  const streams = L < 3 ? 1 : L < 5 ? 2 : L < 7 ? 3 : L < 10 ? 4 : 5;
  return {
    streams,
    r: Math.min(6, 1.3 + 0.38 * (L - 1)),
    dmg: 1 + 0.32 * (L - 1),
    name: ["Tir simple", "Tir simple", "Tir double", "Tir double", "Tir triple", "Tir triple", "Tir quadruple", "Tir quadruple", "Tir quadruple", "Éventail"][Math.min(9, L - 1)],
  };
}

// Méchants par seconde, et leur résistance.
export const spawnRate = level => Math.min(5, 0.75 + 0.32 * (level - 1));
export const toughness = level => 1 + 0.38 * (level - 1);

export const TYPES = {
  drone:   { r: 4.2, hp: 1,   pts: 10, from: 1 },
  zigzag:  { r: 4.2, hp: 1.6, pts: 15, from: 2 },
  shooter: { r: 5,   hp: 3,   pts: 30, from: 3 },
  tank:    { r: 8.5, hp: 11,  pts: 70, from: 4 },
  swarm:   { r: 3,   hp: 0.8, pts: 8,  from: 5 },
};

export function createGame(seed = Date.now(), h = 160) {
  const g = {
    seed, rand: rng(seed), h, t: 0, x: WORLD_W / 2, y: h - 16, tx: WORLD_W / 2, ty: h - 16,
    lives: MAX_LIVES, inv: 0, score: 0, kills: 0, level: 1, alive: true,
    bullets: [], enemies: [], shots: [], items: [], spawnAcc: 0.4, fireAcc: 0, id: 0, events: [],
  };
  return g;
}

// Glissé du doigt : déplace la cible du vaisseau (le vaisseau la rejoint vite, sans se téléporter).
export function move(g, dx, dy) {
  g.tx = Math.max(4, Math.min(WORLD_W - 4, g.tx + dx));
  g.ty = Math.max(g.h * 0.45, Math.min(g.h - 6, g.ty + dy));
}

function addEnemy(g, type, x, y, extra = {}) {
  const T = TYPES[type], k = toughness(g.level);
  g.enemies.push({ id: ++g.id, type, x, y, x0: x, r: T.r, hp: T.hp * k, max: T.hp * k, age: 0, cool: 1 + g.rand() * 1.5, flash: 0, ...extra });
}

export function spawn(g) {
  const r = g.rand, L = g.level;
  const pool = Object.keys(TYPES).filter(k => TYPES[k].from <= L);
  const weights = { drone: 5, zigzag: 3, shooter: 1.6, tank: 0.7, swarm: 1.2 };
  let total = pool.reduce((s, k) => s + weights[k], 0), pick = r() * total, type = pool[0];
  for (const k of pool) { pick -= weights[k]; if (pick <= 0) { type = k; break; } }
  const x = 10 + r() * (WORLD_W - 20);
  if (type === "swarm") {                  // escadrille en V
    const cx = 18 + r() * (WORLD_W - 36);
    for (let i = -2; i <= 2; i++) addEnemy(g, "swarm", cx + i * 7, -8 - Math.abs(i) * 6, { vy: 34 + 2 * L });
  } else if (type === "zigzag") addEnemy(g, type, Math.max(22, Math.min(WORLD_W - 22, x)), -8, { vy: 22 + 1.5 * L, phase: r() * 6.28 });
  else if (type === "shooter") addEnemy(g, type, x, -8, { vy: 30, stopAt: 22 + r() * (g.h * 0.25) });
  else if (type === "tank") addEnemy(g, type, Math.max(14, Math.min(WORLD_W - 14, x)), -12, { vy: 9 + 0.5 * L });
  else addEnemy(g, type, x, -8, { vy: 26 + 2.2 * L + r() * 8 });
}

function fire(g) {
  const w = weapon(g.level), n = w.streams;
  for (let i = 0; i < n; i++) {
    const k = n === 1 ? 0 : i / (n - 1) - 0.5;          // -0,5 … 0,5
    const ang = k * (n >= 4 ? 0.42 : 0.18);              // l'éventail s'ouvre aux niveaux élevés
    g.bullets.push({ x: g.x + k * (n >= 3 ? 6 : 4.5), y: g.y - 4, vx: Math.sin(ang) * 170, vy: -Math.cos(ang) * 170, r: w.r, dmg: w.dmg });
  }
}

function hurt(g, x, y) {
  if (g.inv > 0) return;
  g.lives--; g.inv = INVINCIBLE;
  g.events.push({ type: "hurt", x, y, lives: g.lives });
  if (g.lives <= 0) { g.alive = false; g.events.push({ type: "dead", x: g.x, y: g.y }); }
}

const near = (a, b, r) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 < r * r;

export function step(g, dt) {
  if (!g.alive) return [];
  dt = Math.min(dt, 0.05);
  if (!(dt > 0)) return [];
  g.t += dt; g.inv = Math.max(0, g.inv - dt);

  // Niveau suivant toutes les LEVEL_TIME secondes.
  const lvl = 1 + Math.floor(g.t / LEVEL_TIME);
  if (lvl > g.level) {
    const before = weapon(g.level).name;
    g.level = lvl;
    const w = weapon(lvl);
    g.events.push({ type: "level", level: lvl, weapon: w.name, newWeapon: w.name !== before });
  }

  // Déplacement du vaisseau vers la cible.
  const dx = g.tx - g.x, dy = g.ty - g.y, d = Math.hypot(dx, dy), m = SHIP_SPEED * dt;
  if (d <= m || d === 0) { g.x = g.tx; g.y = g.ty; } else { g.x += dx / d * m; g.y += dy / d * m; }

  // Tir automatique.
  g.fireAcc += dt * FIRE_RATE;
  while (g.fireAcc >= 1) { g.fireAcc--; fire(g); }

  // Apparition des méchants.
  g.spawnAcc += dt * spawnRate(g.level);
  while (g.spawnAcc >= 1) { g.spawnAcc--; spawn(g); }

  for (const b of g.bullets) { b.x += b.vx * dt; b.y += b.vy * dt; }
  for (const s of g.shots) { s.x += s.vx * dt; s.y += s.vy * dt; }
  for (const it of g.items) it.y += 22 * dt;

  for (const e of g.enemies) {
    e.age += dt; e.flash = Math.max(0, e.flash - dt);
    if (e.type === "zigzag") { e.y += e.vy * dt; e.x = e.x0 + 17 * Math.sin(e.age * 2.4 + e.phase); }
    else if (e.type === "shooter") {
      if (e.age < 7) e.y = Math.min(e.stopAt, e.y + e.vy * dt); else e.y += e.vy * 1.2 * dt;
      e.x += Math.sin(e.age * 1.3) * 8 * dt;
      e.cool -= dt;
      if (e.cool <= 0 && e.y > 0 && e.y < g.h * 0.6) {    // tir visé, lent, bien visible
        e.cool = 2.4 - Math.min(1, g.level * 0.06);
        const ax = g.x - e.x, ay = g.y - e.y, n = Math.hypot(ax, ay) || 1, v = 42 + g.level;
        g.shots.push({ x: e.x, y: e.y + 4, vx: ax / n * v, vy: ay / n * v, r: 1.8 });
        g.events.push({ type: "enemy-shot" });
      }
    } else e.y += e.vy * dt;
  }

  // Tirs contre méchants.
  for (const b of g.bullets) {
    if (b.dead) continue;
    for (const e of g.enemies) {
      if (e.dead || !near(b, e, b.r + e.r)) continue;
      b.dead = true; e.hp -= b.dmg; e.flash = 0.06;
      if (e.hp <= 0) {
        e.dead = true; g.kills++; g.score += TYPES[e.type].pts * g.level;
        g.events.push({ type: "kill", x: e.x, y: e.y, kind: e.type, r: e.r });
        if (g.lives < MAX_LIVES && g.rand() < (e.type === "tank" ? 0.5 : 0.025)) g.items.push({ id: ++g.id, type: "heart", x: e.x, y: e.y });
      } else g.events.push({ type: "hit", x: b.x, y: b.y });
      break;
    }
  }
  // Méchants et tirs ennemis contre le vaisseau.
  for (const e of g.enemies) if (!e.dead && near(e, g, e.r + SHIP_R * 0.85)) {
    if (g.inv <= 0) { e.dead = true; g.events.push({ type: "kill", x: e.x, y: e.y, kind: e.type, r: e.r, rammed: true }); }
    hurt(g, e.x, e.y); if (!g.alive) break;
  }
  if (g.alive) for (const s of g.shots) if (!s.dead && near(s, g, s.r + SHIP_R * 0.7)) { s.dead = true; hurt(g, s.x, s.y); if (!g.alive) break; }
  for (const it of g.items) if (!it.taken && near(it, g, 6)) {
    it.taken = true; g.lives = Math.min(MAX_LIVES, g.lives + 1); g.events.push({ type: "heart", x: it.x, y: it.y });
  }

  const inside = o => o.y > -30 && o.y < g.h + 15 && o.x > -15 && o.x < WORLD_W + 15;
  g.bullets = g.bullets.filter(b => !b.dead && inside(b));
  g.shots = g.shots.filter(s => !s.dead && inside(s));
  g.enemies = g.enemies.filter(e => !e.dead && e.y < g.h + 15);
  g.items = g.items.filter(it => !it.taken && it.y < g.h + 10);
  const ev = g.events; g.events = [];
  return ev;
}
