// BITUME : logique du jeu de course, sans dessin ni navigateur (testée dans tests/bitume.test.js).
// Vue de dessus. La voiture avance seule vers le haut (y = distance parcourue) ; on la déplace
// à gauche ou à droite en glissant le doigt. La route serpente (centre roadX(y)), elle a 3 voies.
// Toucher une voiture de la circulation termine la partie ; rouler hors de la route ralentit.
// Le nitro rend la voiture intouchable quelques secondes : elle écarte la circulation.

export const LANE_W = 2, LANES = 3, HALF_ROAD = LANE_W * LANES / 2; // unités du monde (1 ≈ 2 m)
export const CAR_W = 1.1, CAR_L = 2.0;
export const TRAFFIC_SPEED = 9;
export const BASE_SPEED = 17, MAX_SPEED = 34;
export const STEER_SPEED = 15;            // vitesse latérale maximale de la voiture
export const AHEAD = 150;                 // la circulation apparaît à cette distance devant
export const NITRO_TIME = 3.2;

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

export function speedFor(d) { return Math.min(MAX_SPEED, BASE_SPEED + Math.max(0, d) / 140); }
export const laneX = lane => (lane - (LANES - 1) / 2) * LANE_W;

// Tracé de la route : deux ondulations à phases tirées au sort, droite au départ.
// Pente maximale ≈ 0,2 : à pleine vitesse la route ne se décale jamais plus vite que la voiture ne braque.
export function makeRoad(seed) {
  const r = rng(seed ^ 0x9e3779b9), p1 = r() * 6.28, p2 = r() * 6.28;
  const A1 = 13, F1 = 105, A2 = 4.5, F2 = 62, RAMP = 160;
  const raw = y => A1 * (Math.sin(y / F1 + p1) - Math.sin(p1)) + A2 * (Math.sin(y / F2 + p2) - Math.sin(p2));
  return y => {
    if (y <= 0) return 0;
    const k = y >= RAMP ? 1 : (y / RAMP) ** 2 * (3 - 2 * y / RAMP);
    return raw(y) * k;
  };
}

export function createGame(seed = Date.now()) {
  const g = {
    seed, rand: rng(seed), roadX: makeRoad(seed), t: 0, y: 0, x: 0, target: 0, speed: BASE_SPEED, grip: 1,
    alive: true, coins: 0, nitro: 0, smashed: 0, offroad: false,
    traffic: [], items: [], nextRow: 30, rows: 0, id: 0, events: [],
  };
  fill(g);
  return g;
}

export function score(g) { return Math.floor(g.y / 2) + g.coins * 25 + g.smashed * 40; }

// Déplace la cible latérale (glissé du doigt, en unités du monde), bornée au bord de la route + l'herbe.
export function steer(g, dx) { g.target = clampTarget(g, g.target + dx); }
export function steerTo(g, x) { g.target = clampTarget(g, x); }
function clampTarget(g, x) { const c = g.roadX(g.y), m = HALF_ROAD + 2.2; return Math.max(c - m, Math.min(c + m, x)); }

// Temps qu'il faut, au pire, pour traverser deux voies et laisser passer la voiture.
export function rowGap(speed) {
  const lateral = STEER_SPEED - 0.22 * speed;            // ce qu'il reste de braquage quand la route tourne
  const need = (2 * LANE_W + CAR_W + 0.3) / lateral + 0.45; // traverser + temps de réaction
  return Math.max(16, (speed - TRAFFIC_SPEED) * need + CAR_L * 1.6);
}

// Ajoute une rangée de circulation : jamais les 3 voies prises, et toujours de quoi passer avant la suivante.
export function spawnRow(g) {
  const r = g.rand, y = g.nextRow, level = Math.min(1, g.y / 2500);
  const blocked = r() < 0.25 + 0.45 * level ? 2 : 1;
  const lanes = [0, 1, 2].sort(() => r() - 0.5), cars = lanes.slice(0, blocked), free = lanes.slice(blocked);
  for (const lane of cars) g.traffic.push({ id: ++g.id, lane, y: y + (r() - 0.5) * 1.2, color: (r() * 6) | 0, hit: false });
  // Des pièces dans une voie libre, parfois un nitro.
  const fl = free[(r() * free.length) | 0];
  if (r() < 0.12 && g.rows > 3) g.items.push({ id: ++g.id, type: "nitro", lane: fl, y: y - 4 });
  else if (r() < 0.75) { const n = 2 + ((r() * 3) | 0); for (let i = 0; i < n; i++) g.items.push({ id: ++g.id, type: "coin", lane: fl, y: y - 3 - i * 2.2 }); }
  g.rows++;
  // Les rangées avancent toutes à la même vitesse : leur écart ne change jamais.
  // La voiture les rattrape au plus loin à ~2,8 fois la distance d'apparition : on prend la vitesse qu'elle aura là.
  g.nextRow = y + rowGap(speedFor(g.y + AHEAD * 3)) * (1 + 0.35 * (1 - level) + 0.3 * r());
}

function fill(g) { while (g.nextRow < g.y + AHEAD) spawnRow(g); }

const overlap = (ax, ay, bx, by, w, l) => Math.abs(ax - bx) < w && Math.abs(ay - by) < l;

export function step(g, dt) {
  if (!g.alive) return [];
  dt = Math.min(dt, 0.05);
  g.t += dt;
  g.nitro = Math.max(0, g.nitro - dt);

  const c = g.roadX(g.y);
  g.offroad = Math.abs(g.x - c) > HALF_ROAD - CAR_W * 0.25;
  const want = g.offroad ? 0.55 : 1;
  g.grip += (want - g.grip) * Math.min(1, dt * (g.offroad ? 4 : 1.5));
  const top = speedFor(g.y) * (g.nitro > 0 ? 1.3 : 1);
  g.speed += (top * g.grip - g.speed) * Math.min(1, dt * 2.5);
  g.y += g.speed * dt;

  // Braquage : vers la cible, vitesse latérale limitée, plus doux hors de la route.
  const dx = g.target - g.x, maxd = STEER_SPEED * (g.offroad ? 0.7 : 1) * dt;
  g.x += Math.abs(dx) <= maxd ? dx : Math.sign(dx) * maxd;
  // La cible suit les virages : sans toucher l'écran, la voiture reste dans sa voie.
  const shift = g.roadX(g.y) - c; g.target = clampTarget(g, g.target + shift);
  // Circulation, pièces et prochaine rangée avancent ensemble : leurs écarts ne changent jamais.
  g.nextRow += TRAFFIC_SPEED * dt;
  // Bouclier pendant le nitro, et le temps de revenir à la vitesse normale.
  const shield = g.nitro > 0 || g.speed > speedFor(g.y) * 1.04;

  for (const car of g.traffic) {
    car.y += TRAFFIC_SPEED * dt;
    if (car.hit) { car.y += car.vy * dt; car.dx = (car.dx || 0) + car.vx * dt; continue; }
    const cx = g.roadX(car.y) + laneX(car.lane);
    if (overlap(g.x, g.y, cx, car.y, CAR_W * 0.88, CAR_L * 0.9)) {
      if (shield) {
        car.hit = true; car.vx = Math.sign(cx - g.x || 1) * 18; car.vy = g.speed * 0.4; g.smashed++;
        g.events.push({ type: "smash", x: cx, y: car.y });
      } else {
        g.alive = false; g.events.push({ type: "crash", x: (g.x + cx) / 2, y: (g.y + car.y) / 2 });
        break;
      }
    }
  }
  for (const it of g.items) {
    it.y += TRAFFIC_SPEED * dt;
    if (it.taken) continue;
    const ix = g.roadX(it.y) + laneX(it.lane);
    if (overlap(g.x, g.y, ix, it.y, CAR_W * 0.5 + 0.55, CAR_L * 0.5 + 0.55)) {
      it.taken = true;
      if (it.type === "coin") { g.coins++; g.events.push({ type: "coin", x: ix, y: it.y }); }
      else { g.nitro = NITRO_TIME; g.events.push({ type: "nitro", x: ix, y: it.y }); }
    }
  }
  g.traffic = g.traffic.filter(car => car.y > g.y - 25);
  g.items = g.items.filter(it => !it.taken && it.y > g.y - 25);
  fill(g);
  const ev = g.events; g.events = [];
  return ev;
}
