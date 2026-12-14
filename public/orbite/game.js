// ORBITE : logique du jeu, sans dessin ni navigateur (testée dans tests/orbite.test.js).
// Un satellite tourne autour d'une planète sur deux orbites (0 = intérieure, 1 = extérieure).
// Toucher l'écran le fait changer d'orbite. Les éclats (gem) rapportent des points,
// les rochers (rock) terminent la partie. Les angles ne sont jamais ramenés à 2π :
// le satellite avance toujours vers les angles croissants, ce qui simplifie l'apparition des objets.

export const RINGS = [0.27, 0.41];        // rayons des orbites (1 = demi-largeur de l'écran le plus court)
export const PLAYER_R = 0.022;            // rayon du satellite
export const ROCK_R = 0.03, GEM_R = 0.022;
export const SWITCH_TIME = 0.13;          // durée du passage d'une orbite à l'autre (s)
export const SPAWN_AHEAD = 2.6;           // les objets apparaissent à cette distance angulaire devant
export const BASE_SPEED = 1.55, MAX_SPEED = 3.4; // vitesse angulaire (rad/s)

// Générateur pseudo-aléatoire à graine (mulberry32) : même graine, même partie.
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

export function speedFor(score) { return Math.min(MAX_SPEED, BASE_SPEED + 0.04 * score); }

// Écart angulaire minimal entre deux rochers sur des orbites différentes, pour qu'on puisse
// toujours passer de l'un à l'autre : temps de réaction + temps du changement d'orbite + tailles.
export function minCrossGap(speed) {
  const size = (ROCK_R + PLAYER_R) / RINGS[0];
  return speed * (SWITCH_TIME + 0.28) + 2 * size;
}

export function createGame(seed = Date.now()) {
  const g = {
    seed, rand: rng(seed), t: 0, angle: 0, lane: 0, lanePos: 0,
    score: 0, streak: 0, best: 0, alive: true, objects: [], nextAngle: 1.9, events: [], id: 0,
  };
  fill(g);
  return g;
}

export function radiusOf(g) { return RINGS[0] + (RINGS[1] - RINGS[0]) * g.lanePos; }

export function tap(g) {
  if (!g.alive) return false;
  g.lane = 1 - g.lane;
  g.events.push({ type: "switch", lane: g.lane });
  return true;
}

function add(g, type, lane, angle) { g.objects.push({ id: ++g.id, type, lane, angle, hit: false }); }

// Ajoute un motif d'objets à partir de g.nextAngle, puis avance g.nextAngle.
// Chaque motif reste franchissable à la vitesse qu'aura le satellite.
export function spawnPattern(g) {
  const r = g.rand, sp = speedFor(g.score + 10), gap = minCrossGap(sp);
  const a = g.nextAngle, L = r() < 0.5 ? 0 : 1, O = 1 - L;
  const level = Math.min(1, g.score / 40);
  const k = r();
  let end;
  if (k < 0.22) {                         // rocher seul, éclat sur l'autre orbite
    add(g, "rock", L, a); add(g, "gem", O, a);
    end = a;
  } else if (k < 0.44) {                  // zigzag : rocher d'un côté puis de l'autre
    add(g, "rock", L, a); add(g, "gem", O, a);
    const b = a + gap * (1.05 + 0.25 * (1 - level));
    add(g, "rock", O, b); add(g, "gem", L, b);
    end = b;
  } else if (k < 0.62) {                  // traînée d'éclats sur une orbite, rochers sur l'autre
    const n = 3 + (r() * 3 | 0);
    for (let i = 0; i < n; i++) add(g, "gem", L, a + i * 0.22);
    add(g, "rock", O, a + 0.11); if (n > 4) add(g, "rock", O, a + (n - 1) * 0.22 - 0.11);
    end = a + (n - 1) * 0.22;
  } else if (k < 0.8) {                   // mur : plusieurs rochers à la suite sur une orbite
    const n = 2 + (r() * (2 + 2 * level) | 0);
    for (let i = 0; i < n; i++) add(g, "rock", L, a + i * 0.16);
    add(g, "gem", O, a + (n - 1) * 0.08);
    end = a + (n - 1) * 0.16;
  } else {                                // éclat isolé, risqué : entouré de rochers sur la même orbite
    add(g, "rock", L, a); add(g, "gem", L, a + gap * 0.9 + 0.1); add(g, "rock", L, a + 2 * (gap * 0.9 + 0.1));
    end = a + 2 * (gap * 0.9 + 0.1);
  }
  // Après un motif, une pause assez longue pour pouvoir changer d'orbite avant le suivant.
  g.nextAngle = end + gap * (1.15 + 0.6 * (1 - level) + 0.4 * r());
}

function fill(g) { while (g.nextAngle < g.angle + SPAWN_AHEAD) spawnPattern(g); }

// Avance la partie de dt secondes. Renvoie les événements survenus (gem, crash, switch…).
export function step(g, dt) {
  if (!g.alive) return [];
  dt = Math.min(dt, 0.05);
  g.t += dt;
  const sp = speedFor(g.score);
  const prevAngle = g.angle;
  g.angle += sp * dt;
  const dir = g.lane > g.lanePos ? 1 : -1, d = dt / SWITCH_TIME;
  g.lanePos = Math.abs(g.lane - g.lanePos) <= d ? g.lane : g.lanePos + dir * d;
  if (Math.floor(g.angle / (2 * Math.PI)) > Math.floor(prevAngle / (2 * Math.PI))) g.events.push({ type: "lap" });

  const pr = radiusOf(g), px = Math.cos(g.angle) * pr, py = Math.sin(g.angle) * pr;
  for (const o of g.objects) {
    if (o.hit) continue;
    const orr = RINGS[o.lane], ox = Math.cos(o.angle) * orr, oy = Math.sin(o.angle) * orr;
    const lim = PLAYER_R + (o.type === "rock" ? ROCK_R * 0.85 : GEM_R * 1.6);
    if ((px - ox) ** 2 + (py - oy) ** 2 < lim * lim) {
      o.hit = true;
      if (o.type === "gem") {
        g.streak++; g.score += 1 + (g.streak >= 10 ? 1 : 0);
        g.events.push({ type: "gem", x: ox, y: oy, streak: g.streak });
      } else {
        g.alive = false;
        g.events.push({ type: "crash", x: px, y: py });
        break;
      }
    } else if (o.type === "gem" && o.angle < g.angle - 0.15 && !o.missed) {
      o.missed = true; if (g.streak) g.events.push({ type: "streak-lost", streak: g.streak }); g.streak = 0;
    }
  }
  g.objects = g.objects.filter(o => o.angle > g.angle - 1.2 && !(o.hit && o.type === "gem"));
  fill(g);
  const ev = g.events; g.events = [];
  return ev;
}
