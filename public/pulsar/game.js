// PULSAR : logique du jeu de tir spatial, sans dessin ni navigateur (testée dans tests/pulsar.test.js).
// Le monde fait 100 unités de large et `h` de haut (selon l'écran), y vers le bas.
// Le vaisseau tire tout seul ; on le déplace en glissant le doigt. Les ennemis tirent aussi :
// chaque tir reçu ou chaque collision fait baisser la barre d'énergie, la partie s'arrête à 0.
// On ne regagne jamais d'énergie.
// Un niveau = une vague de 20 secondes, puis un gros monstre. Le battre fait passer au niveau
// suivant : nos tirs se renforcent, les ennemis arrivent plus nombreux et tirent plus souvent.
// Deux types de tir, qu'on choisit avec un bouton :
//  - « concentré » : droit devant, de plus en plus puissant à chaque niveau (idéal contre les monstres) ;
//  - « éventail » : vers les côtés, de plus en plus rapide à chaque niveau (idéal contre les vagues).
// De temps en temps, un objet bouclier arrive au milieu des tirs ennemis : l'attraper entoure le
// vaisseau d'une bulle qui arrête tout pendant quelques secondes, en rétrécissant jusqu'à disparaître.
// Un ennemi qu'on laisse passer explose en touchant le bas de l'écran : ses débris partent vers le haut
// et les côtés, et chaque débris qui touche le vaisseau fait perdre de l'énergie.
// Des bombes tombent du dessus vers l'endroit où l'on se trouve : une zone rouge marque l'impact,
// il faut en sortir avant qu'elle explose.

export const WORLD_W = 100;
export const SHIP_R = 3.2, SHIP_SPEED = 135;
export const HIT_R = 1.5;                 // zone d'impact du vaisseau pour les tirs ennemis (le point lumineux)
export const FIRE_RATE = 6;               // tirs par seconde du tir concentré
export const LEVEL_TIME = 20;             // durée de la vague avant le gros monstre (s)
export const REST_TIME = 2.5;             // répit après la victoire sur le monstre (s)
export const MAX_ENERGY = 100;
// Bulle protectrice : durée, rayon au début et à la fin, et rareté de l'objet qui la donne.
export const BUBBLE_TIME = 6, BUBBLE_R_MAX = 10, BUBBLE_R_MIN = 5, BUBBLE_WARN = 2;
export const PICKUP_GAP = 12;             // au moins 12 s entre deux objets
export const PICKUP_CHANCE = { enemy: 0.05, boss: 0.3 };
export const PICKUP_R = 2.6;
// Nos tirs détruisent aussi les tirs ennemis : il faut toucher 2 fois un tir ennemi pour le détruire.
export const SHOT_HITS = 2;
// Bombes : délai avant l'impact, rayon de l'explosion et fréquence, selon le niveau.
export const bombFuse = level => Math.max(1.35, 2.5 - 0.11 * (level - 1));      // secondes pour se mettre à l'abri
export const bombRadius = level => Math.min(19, 11 + 0.8 * (level - 1));
export const bombGap = level => Math.max(2.8, 9 - 0.7 * (level - 1));        // secondes entre deux bombes
export const bubbleRadius = g => g.bubble > 0 ? BUBBLE_R_MIN + (BUBBLE_R_MAX - BUBBLE_R_MIN) * g.bubble / BUBBLE_TIME : 0;
export const DAMAGE = { shot: 10, debris: 8, bomb: 25, ram: 20, ramTank: 35, ramBoss: 35 };
// Débris d'un ennemi qui touche le bas : nombre de morceaux (une forteresse en lâche bien plus) et vitesse.
export const debrisCount = (type, level) => (type === "tank" ? 14 : type === "armored" ? 10 : 6) + Math.min(4, Math.floor((level - 1) / 2));
export const DEBRIS_SPEED = [28, 48];
export const INVINCIBLE = 0.45;           // après un coup, pour ne pas tout perdre d'un seul paquet de tirs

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

// Tir concentré : rayons serrés droit devant. À chaque niveau il devient plus puissant :
// tirs plus gros, beaucoup plus de dégâts, puis 2 et 3 rayons côte à côte. Cadence fixe.
export function weapon(level) {
  const L = Math.max(1, level);
  const streams = L < 3 ? 1 : L < 6 ? 2 : 3;
  return {
    streams, rate: FIRE_RATE, speed: 175, spread: 0, gap: 4,
    r: Math.min(7, 1.8 + 0.5 * (L - 1)),
    dmg: 1.4 * (1 + 0.45 * (L - 1)),
    name: ["Rayon simple", "Rayon simple", "Rayon double", "Rayon double", "Rayon double", "Rayon triple"][Math.min(5, L - 1)],
  };
}
// Tir en éventail : part vers les côtés. À chaque niveau il tire plus vite (cadence et vitesse
// des tirs) et s'ouvre un peu plus ; ses tirs restent petits et font peu de dégâts chacun.
export function spreadWeapon(level) {
  const L = Math.max(1, level);
  return {
    streams: L < 4 ? 5 : L < 7 ? 7 : 9,
    rate: Math.min(16, 5 + 1.2 * (L - 1)),
    speed: Math.min(250, 150 + 9 * (L - 1)),
    spread: Math.min(1.5, 1.1 + 0.05 * (L - 1)), gap: 1.2,
    r: Math.min(3, 1.4 + 0.16 * (L - 1)), dmg: 1 * (1 + 0.15 * (L - 1)),
  };
}
// Couleur de nos tirs : elle change à chaque niveau (puis le cycle recommence), une palette par tir.
// Jamais de rouge ni de violet : ce sont les couleurs des tirs ennemis (rouge) et des ennemis coriaces (violet).
export const SHOT_COLORS = {
  focus:  ["#4cf2ff", "#5dff8f", "#ffe03f", "#3d8bff", "#ffffff", "#7dffea", "#c6ff3d", "#8fd0ff"],
  spread: ["#ffc46b", "#ffe03f", "#b6ff4a", "#4cf2ff", "#a8c8ff", "#7dffea", "#fff1b0", "#d4ff8a"],
};
export const shotColor = (level, mode = "focus") => { const c = SHOT_COLORS[mode] || SHOT_COLORS.focus; return c[(Math.max(1, level) - 1) % c.length]; };
export const MODES = ["focus", "spread"];
export const currentWeapon = g => g.mode === "spread" ? spreadWeapon(g.level) : weapon(g.level);

// Ennemis par seconde (une escadrille compte pour un), leur résistance et leur cadence de tir.
export const spawnRate = level => Math.min(10, 1.9 + 0.6 * (level - 1));
export const toughness = level => 1 + 0.3 * (level - 1);
export const fireBoost = level => 1 + 0.09 * (level - 1);
export const shotSpeed = level => Math.min(75, 44 + 2 * level);

// cd : secondes entre deux tirs au niveau 1 ; pattern : manière de tirer.
export const TYPES = {
  drone:   { r: 4.2, hp: 1,   pts: 10, from: 1, cd: 2.6, pattern: "down" },
  zigzag:  { r: 4.2, hp: 1.6, pts: 15, from: 2, cd: 2.2, pattern: "aim" },
  swarm:   { r: 3,   hp: 0.8, pts: 8,  from: 3, cd: 4.5, pattern: "down" },
  shooter: { r: 5,   hp: 3,   pts: 30, from: 3, cd: 1.7, pattern: "spread" },
  tank:    { r: 8.5, hp: 11,  pts: 70, from: 4, cd: 2.4, pattern: "ring" },
  ground:  { r: 5.5, hp: 4,   pts: 40, from: 1, cd: 2.4, pattern: "ground", onGround: true },   // unités au sol, dans le ciel seulement
  armored: { r: 6,   hp: 0,   pts: 60, from: 1, cd: 2.1, pattern: "heavy", special: true },    // blindés de l'espace (vie : voir armoredHp)
};

export const AIR_TYPES = Object.keys(TYPES).filter(k => !TYPES[k].onGround && !TYPES[k].special);   // ennemis des vagues

// ---------- Blindés (thème espace) ----------
// Plus durs à battre : il faut les toucher 5 fois avec le tir concentré (davantage avec l'éventail), quel que soit
// le niveau. Ils tirent des paires d'obus violets, plus gros : les ennemis coriaces (blindés et forteresses) ont
// des tirs d'une autre couleur que les autres.
export const ARMOR_HITS = 5;
export const armoredHp = level => weapon(level).dmg * (ARMOR_HITS - 0.5);
export const armorGap = level => Math.max(2.2, 7 - 0.5 * (level - 1));          // secondes entre deux blindés
export const isHeavy = type => type === "tank" || type === "armored";

// ---------- Unités au sol (thème ciel) ----------
// Elles avancent avec le paysage et tirent des obus vers l'avion : bateaux sur la mer, chars dans le désert,
// bases (bunker et canon) dans la campagne et la jungle. On peut les détruire ; elles ne percutent pas l'avion
// (il vole au-dessus) et quittent l'écran par le bas sans exploser.
export const GROUND_UNITS = { sea: "boat", land: "base", jungle: "base", desert: "tank" };
export const groundSpeed = level => 8 * (1 + 0.08 * level);                     // vitesse du sol qui défile
export const groundGap = level => Math.max(1.6, 4.2 - 0.3 * (level - 1));        // secondes entre deux unités
export const GROUND_STATS = {
  boat: { hp: 1, r: 5.5, cd: 1, burst: 1 },        // bateau : un obus visé
  tank: { hp: 1.3, r: 5, cd: 0.85, burst: 1 },     // char : obus plus fréquents, roule de côté
  base: { hp: 1.8, r: 6.5, cd: 1.2, burst: 2 },    // base : immobile, plus solide, deux obus à la fois
};

// ---------- Le gros monstre de fin de niveau ----------
export const BOSS_Y = 46;                 // hauteur où le monstre s'installe
export const BOSS_NAMES = ["La Ruche", "Le Crabe-roi", "L'Œil", "La Citadelle"];
// Deux décors au choix, avec les mêmes règles : l'espace (vaisseau contre monstres) ou le ciel
// (avion de chasse contre avions et hélicoptères, au-dessus de la mer ou de la terre).
export const THEMES = ["space", "sky"];
// Quatre décors par thème, qui changent à chaque niveau (puis le cycle recommence).
// Dans le ciel, chaque décor a sa cible de fin de niveau.
export const SKY_BOSSES = [
  { name: "Le Porte-avions", terrain: "sea" },
  { name: "La Base militaire", terrain: "land" },
  { name: "Le Camp de la jungle", terrain: "jungle" },
  { name: "La Base du désert", terrain: "desert" },
];
export const SPACE_SCENES = ["fire", "planet", "pillars", "blackhole"];
export const terrain = level => SKY_BOSSES[(Math.max(1, level) - 1) % SKY_BOSSES.length].terrain;
export const spaceScene = level => SPACE_SCENES[(Math.max(1, level) - 1) % SPACE_SCENES.length];
// Le décor d'un niveau, quel que soit le thème.
export const scenery = (theme, level) => theme === "sky" ? terrain(level) : spaceScene(level);
// Dégâts par seconde de notre arme si tous les tirs touchent.
export const weaponDps = level => { const w = weapon(level); return w.streams * w.dmg * w.rate; };
// Vie du monstre : environ 12 secondes de tir parfait (dans les faits 18 à 25 s, on ne touche pas toujours).
export const bossHp = level => Math.round(weaponDps(level) * 12 * (1 + 0.04 * (level - 1)));
// Ses attaques, débloquées au fil des niveaux.
export function bossPatterns(level) {
  const p = ["aim", "rain"];
  if (level >= 2) p.push("ring");
  if (level >= 3) p.push("spiral");
  return p;
}

export function createGame(seed = Date.now(), h = 160, theme = "space") {
  return {
    seed, rand: rng(seed), bombRand: rng(seed ^ 0x5bd1e995), armorRand: rng(seed ^ 0x165667b1), groundRand: rng(seed ^ 0x27d4eb2f), h, theme: THEMES.includes(theme) ? theme : "space", t: 0, x: WORLD_W / 2, y: h - 16, tx: WORLD_W / 2, ty: h - 16,
    energy: MAX_ENERGY, inv: 0, score: 0, kills: 0, level: 1, alive: true, bossesBeaten: 0, mode: "focus", parried: 0, shotDowns: 0,
    phase: "wave", phaseT: 0, boss: null, escaped: 0, bubble: 0, pickups: [], pickupCool: 6, bubbles: 0, bombs: [], bombCool: 6, bombHits: 0, groundCool: 3, armorCool: 5,
    bullets: [], enemies: [], shots: [], spawnAcc: 0.6, fireAcc: 0, id: 0, events: [],
  };
}

function startBoss(g) {
  const L = g.level, hp = bossHp(L);
  g.phase = "boss"; g.phaseT = 0;
  const sky = g.theme === "sky", variant = (L - 1) % (sky ? SKY_BOSSES.length : BOSS_NAMES.length);
  g.boss = { variant, name: sky ? SKY_BOSSES[variant].name : BOSS_NAMES[variant], x: WORLD_W / 2, y: -20, r: 13, hp, max: hp,
    age: 0, swing: 0, cool: 2.2, next: 0, spiral: 0, spiralAcc: 0, spiralAng: 0, flash: 0 };
  g.events.push({ type: "boss", level: L, name: g.boss.name });
}

function bossShot(g, x, y, angle, speed, r = 2) { g.shots.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, r }); }

// Parfois, un objet bouclier part avec une salve, un peu plus lent que les tirs qui l'entourent.
export function maybeDropPickup(g, x, y, vx, vy, chance) {
  if (g.bubble > 0 || g.pickups.length || g.pickupCool > 0 || g.rand() >= chance) return false;
  const v = Math.hypot(vx, vy) || 1, speed = Math.min(40, v * 0.75);
  g.pickups.push({ id: ++g.id, x, y, vx: vx / v * speed, vy: Math.max(12, vy / v * speed), r: PICKUP_R });
  g.pickupCool = PICKUP_GAP;
  g.events.push({ type: "pickup-drop", x, y });
  return true;
}

function updateBoss(g, dt) {
  const b = g.boss, L = g.level;
  b.age += dt; b.flash = Math.max(0, b.flash - dt);
  // Entrée par le haut, puis balancement de gauche à droite.
  // Il s'installe sous les barres d'énergie et de vie affichées en haut de l'écran.
  if (b.y < BOSS_Y) b.y = Math.min(BOSS_Y, b.y + 26 * dt);
  else b.x = WORLD_W / 2 + 30 * Math.sin(b.swing += dt * (0.55 + 0.04 * L));
  if (b.y < BOSS_Y - 8) return;                             // ne tire pas avant d'être arrivé
  const angry = b.hp < b.max / 2, late = Math.max(0, b.age - 35) / 25;
  const pace = (1 + 0.07 * (L - 1)) * (angry ? 1.35 : 1) * (1 + Math.min(1.5, late));
  const v = shotSpeed(L), aim = Math.atan2(g.y - b.y, g.x - b.x);
  // Spirale en cours : un tir toutes les 0,07 s qui tourne.
  if (b.spiral > 0) {
    b.spiral -= dt; b.spiralAcc += dt;
    while (b.spiralAcc >= 0.07) { b.spiralAcc -= 0.07; b.spiralAng += 0.55; for (const k of [0, Math.PI]) bossShot(g, b.x, b.y, b.spiralAng + k, v * 0.6, 1.9); }
  }
  b.cool -= dt * pace;
  if (b.cool > 0) return;
  const pats = bossPatterns(L), p = pats[b.next++ % pats.length];
  b.cool = 1.7;
  if (p === "aim") {                                        // rafale visée en éventail
    const n = L >= 4 ? 7 : 5;
    for (let i = 0; i < n; i++) bossShot(g, b.x, b.y + 8, aim + (i - (n - 1) / 2) * 0.13, v * 1.05);
  } else if (p === "rain") {                                // pluie sur toute sa largeur
    for (let i = 0; i < 7; i++) bossShot(g, b.x - 15 + i * 5, b.y + 6, Math.PI / 2 + (g.rand() - 0.5) * 0.25, v * (0.7 + 0.3 * g.rand()), 1.8);
  } else if (p === "ring") {                                // couronne
    const n = 14 + Math.min(10, L), off = g.rand() * Math.PI;
    for (let i = 0; i < n; i++) bossShot(g, b.x, b.y, off + i / n * Math.PI * 2, v * 0.65, 2.1);
  } else if (p === "spiral") { b.spiral = 1.4; b.cool = 2.2; }
  if (p !== "spiral") maybeDropPickup(g, b.x, b.y + 8, Math.cos(aim), Math.sin(aim), PICKUP_CHANCE.boss);
  g.events.push({ type: "enemy-shot", kind: "boss" });
}

function bossDown(g) {
  const b = g.boss, L = g.level;
  g.score += 500 * L; g.kills++; g.bossesBeaten++;
  g.events.push({ type: "boss-down", x: b.x, y: b.y, name: b.name });
  g.boss = null; g.phase = "rest"; g.phaseT = 0;
  g.shots = [];                                             // ses tirs disparaissent avec lui
  const before = weapon(L).name;
  g.level = L + 1;
  const w = weapon(g.level);
  g.events.push({ type: "level", level: g.level, weapon: w.name, newWeapon: w.name !== before });
}

// Glissé du doigt : déplace la cible du vaisseau (le vaisseau la rejoint vite, sans se téléporter).
export function move(g, dx, dy) {
  g.tx = Math.max(4, Math.min(WORLD_W - 4, g.tx + dx));
  g.ty = Math.max(g.h * 0.4, Math.min(g.h - 6, g.ty + dy));
}

function addEnemy(g, type, x, y, extra = {}) {
  const T = TYPES[type], k = toughness(g.level);
  // Premier tir un peu après l'arrivée à l'écran, décalé au hasard pour que tout le monde ne tire pas ensemble.
  g.enemies.push({ id: ++g.id, type, x, y, x0: x, r: T.r, hp: T.hp * k, max: T.hp * k, age: 0, cool: 0.6 + g.rand() * T.cd, flash: 0, ...extra });
}

export function spawn(g) {
  const r = g.rand, L = g.level;
  const pool = AIR_TYPES.filter(k => TYPES[k].from <= L);
  const weights = { drone: 5, zigzag: 3, swarm: 1.4, shooter: 1.8, tank: 0.6 + 0.05 * L };
  const total = pool.reduce((s, k) => s + weights[k], 0);
  let pick = r() * total, type = pool[0];
  for (const k of pool) { pick -= weights[k]; if (pick <= 0) { type = k; break; } }
  const x = 10 + r() * (WORLD_W - 20);
  if (type === "swarm") {                  // escadrille en V
    const cx = 18 + r() * (WORLD_W - 36), n = L >= 7 ? 3 : 2;
    for (let i = -n; i <= n; i++) addEnemy(g, "swarm", cx + i * 6.5, -8 - Math.abs(i) * 6, { vy: 34 + 2 * L });
  } else if (type === "zigzag") addEnemy(g, type, Math.max(22, Math.min(WORLD_W - 22, x)), -8, { vy: 22 + 1.5 * L, phase: r() * 6.28 });
  else if (type === "shooter") addEnemy(g, type, x, -8, { vy: 30, stopAt: 20 + r() * (g.h * 0.28) });
  else if (type === "tank") addEnemy(g, type, Math.max(14, Math.min(WORLD_W - 14, x)), -12, { vy: 9 + 0.5 * L });
  else addEnemy(g, type, x, -8, { vy: 26 + 2.2 * L + r() * 8 });
}

export function spawnArmored(g) {
  const r = g.armorRand, hp = armoredHp(g.level), x = 12 + r() * (WORLD_W - 24);
  const e = { id: ++g.id, type: "armored", x, y: -10, x0: x, r: TYPES.armored.r, hp, max: hp, age: 0, cool: 1 + r(), flash: 0,
    vy: 16 + g.level, stopAt: 18 + r() * g.h * 0.25, phase: r() * 6.28 };
  g.enemies.push(e);
  return e;
}
export function heavyFire(g, e) {                                  // paire d'obus lourds, visés
  const v = shotSpeed(g.level) * 0.9, aim = Math.atan2(g.y - e.y, g.x - e.x);
  for (const d of [-0.12, 0.12]) enemyShot(g, e, aim + d, v, 2.3);
  g.events.push({ type: "enemy-shot", kind: e.type });
}

export function spawnGround(g, unit = GROUND_UNITS[terrain(g.level)]) {
  const r = g.groundRand, st = GROUND_STATS[unit], k = toughness(g.level), hp = TYPES.ground.hp * st.hp * k;
  const x = 10 + r() * (WORLD_W - 20);
  const e = { id: ++g.id, type: "ground", unit, x, y: -8, x0: x, r: st.r, hp, max: hp, age: 0, cool: 0.8 + r() * 1.2, flash: 0,
    vx: unit === "tank" ? (r() < 0.5 ? -1 : 1) * (4 + r() * 4) : 0, phase: r() * 6.28, aim: Math.PI / 2 };
  g.enemies.push(e);
  return e;
}
export function groundFire(g, e) {
  const v = shotSpeed(g.level) * 0.85, n = GROUND_STATS[e.unit].burst;
  for (let i = 0; i < n; i++) enemyShot(g, e, e.aim + (n > 1 ? (i - (n - 1) / 2) * 0.22 : 0), v, 1.9);
  g.events.push({ type: "enemy-shot", kind: "ground", unit: e.unit });
}

export function setMode(g, mode) {
  if (!MODES.includes(mode) || mode === g.mode || !g.alive) return false;
  g.mode = mode; g.events.push({ type: "mode", mode });
  return true;
}
export const toggleMode = g => setMode(g, g.mode === "focus" ? "spread" : "focus");

function fire(g) {
  const w = currentWeapon(g), n = w.streams;
  for (let i = 0; i < n; i++) {
    const k = n === 1 ? 0 : i / (n - 1) - 0.5;          // -0,5 … 0,5
    const ang = k * w.spread;
    g.bullets.push({ kind: g.mode, x: g.x + k * w.gap * (n - 1), y: g.y - 4, vx: Math.sin(ang) * w.speed, vy: -Math.cos(ang) * w.speed, r: w.r, dmg: w.dmg });
  }
}

function enemyShot(g, e, angle, speed, r = 1.7) {
  const s = { x: e.x, y: e.y + e.r * 0.6, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, r };
  if (isHeavy(e.type)) s.heavy = true;                             // tirs des ennemis coriaces : d'une autre couleur
  g.shots.push(s);
}

// Chaque type d'ennemi tire à sa façon.
export function enemyFire(g, e) {
  const v = shotSpeed(g.level), aim = Math.atan2(g.y - e.y, g.x - e.x), down = Math.PI / 2;
  const p = TYPES[e.type].pattern;
  if (p === "down") enemyShot(g, e, down, v * 0.9);
  else if (p === "aim") enemyShot(g, e, aim, v);
  else if (p === "spread") for (const d of [-0.28, 0, 0.28]) enemyShot(g, e, aim + d, v * 0.95);
  else if (p === "ring") { const n = g.level >= 8 ? 12 : 8, off = g.rand() * Math.PI; for (let i = 0; i < n; i++) enemyShot(g, e, off + i / n * Math.PI * 2, v * 0.7, 2.1); }
  maybeDropPickup(g, e.x, e.y + e.r * 0.6, Math.cos(p === "down" ? down : aim), Math.sin(p === "down" ? down : aim), PICKUP_CHANCE.enemy);
  g.events.push({ type: "enemy-shot", kind: e.type });
}

function hurt(g, amount, x, y) {
  if (g.inv > 0) return false;
  g.energy = Math.max(0, g.energy - amount); g.inv = INVINCIBLE;
  g.events.push({ type: "hurt", x, y, energy: g.energy, amount });
  if (g.energy <= 0) { g.alive = false; g.events.push({ type: "dead", x: g.x, y: g.y }); }
  return true;
}

// Un ennemi arrive en bas : il explose et ses débris se répandent en demi-cercle vers le haut.
export function escape(g, e) {
  e.dead = true; e.escaped = true; g.escaped++;
  const n = debrisCount(e.type, g.level), y = Math.min(e.y, g.h - 1);
  for (let i = 0; i < n; i++) {
    const ang = Math.PI + (i + 0.5) / n * Math.PI + (g.rand() - 0.5) * 0.25;    // de la gauche à la droite, par le haut
    const v = DEBRIS_SPEED[0] + g.rand() * (DEBRIS_SPEED[1] - DEBRIS_SPEED[0]);
    g.shots.push({ debris: true, x: e.x, y, vx: Math.cos(ang) * v, vy: Math.sin(ang) * v, r: 1.5, dmg: DAMAGE.debris, life: 2.6, spin: g.rand() * 6 });
  }
  g.events.push({ type: "escape", x: e.x, y, kind: e.type, r: e.r });
}

// Une bombe vise l'endroit où se trouve le vaisseau (à peu près), et tombe du haut de l'écran.
export function dropBomb(g, x, y) {
  const L = g.level, r = bombRadius(L);
  const bx = x ?? Math.max(r * 0.5, Math.min(WORLD_W - r * 0.5, g.x + (g.bombRand() - 0.5) * 14));
  const by = y ?? Math.max(g.h * 0.45, Math.min(g.h - 6, g.y + (g.bombRand() - 0.5) * 12));
  const b = { id: ++g.id, x: bx, y: by, r, fuse: bombFuse(L), t: 0 };
  g.bombs.push(b);
  g.events.push({ type: "bomb-drop", x: bx, y: by, r });
  return b;
}
function bombBlast(g, b) {
  b.done = true;
  const hit = near(b, g, b.r) && g.alive;
  g.events.push({ type: "bomb", x: b.x, y: b.y, r: b.r, hit });
  // les ennemis pris dans l'explosion sont détruits (pas les forteresses)
  for (const e of g.enemies) if (!e.dead && !isHeavy(e.type) && near(e, b, b.r + e.r * 0.5)) {
    e.dead = true; g.kills++; g.score += TYPES[e.type].pts * g.level;
    g.events.push({ type: "kill", x: e.x, y: e.y, kind: e.type, r: e.r });
  }
  if (!hit) return;
  if (g.bubble > 0) { g.events.push({ type: "parry", x: g.x, y: g.y, bubble: true }); return; }
  g.inv = 0;                                                       // l'explosion touche toujours
  if (hurt(g, DAMAGE.bomb, g.x, g.y)) g.bombHits++;
}

// Le tir b et le tir s se sont-ils croisés pendant l'image (à moins de r) ? On suit leur mouvement relatif.
function crossed(b, s, r, dt) {
  const dx = (b.vx - s.vx) * dt, dy = (b.vy - s.vy) * dt;        // déplacement relatif pendant l'image
  const ax = b.x - dx - s.x, ay = b.y - dy - s.y;                 // écart au début de l'image
  const len = dx * dx + dy * dy, k = len ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len)) : 1;
  const px = ax + dx * k, py = ay + dy * k;
  return px * px + py * py < r * r;
}

const near = (a, b, r) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 < r * r;

export function step(g, dt) {
  if (!g.alive) return [];
  dt = Math.min(dt, 0.05);
  if (!(dt > 0)) return [];
  g.t += dt; g.inv = Math.max(0, g.inv - dt);
  g.pickupCool = Math.max(0, g.pickupCool - dt);
  if (g.bubble > 0) {
    const before = g.bubble;
    g.bubble = Math.max(0, g.bubble - dt);
    if (before > BUBBLE_WARN && g.bubble <= BUBBLE_WARN) g.events.push({ type: "bubble-warn" });
    if (g.bubble === 0) g.events.push({ type: "bubble-end" });
  }

  // Vague, puis gros monstre, puis court répit.
  g.phaseT += dt;
  if (g.phase === "wave" && g.phaseT >= LEVEL_TIME) startBoss(g);
  else if (g.phase === "rest" && g.phaseT >= REST_TIME) { g.phase = "wave"; g.phaseT = 0; }

  // Déplacement du vaisseau vers la cible.
  const dx = g.tx - g.x, dy = g.ty - g.y, d = Math.hypot(dx, dy), m = SHIP_SPEED * dt;
  if (d <= m || d === 0) { g.x = g.tx; g.y = g.ty; } else { g.x += dx / d * m; g.y += dy / d * m; }

  // Tir automatique.
  g.fireAcc += dt * currentWeapon(g).rate;
  while (g.fireAcc >= 1) { g.fireAcc--; fire(g); }

  // Apparition des ennemis : seulement pendant la vague.
  if (g.phase === "wave") {
    g.spawnAcc += dt * spawnRate(g.level);
    while (g.spawnAcc >= 1) { g.spawnAcc--; spawn(g); }
  }
  if (g.boss) updateBoss(g, dt);
  // Blindés : dans l'espace, pendant la vague.
  if (g.theme === "space" && g.phase === "wave") { g.armorCool -= dt; if (g.armorCool <= 0) { spawnArmored(g); g.armorCool = armorGap(g.level) * (0.75 + 0.5 * g.armorRand()); } }
  // Unités au sol : dans le ciel, pendant la vague.
  if (g.theme === "sky" && g.phase === "wave") { g.groundCool -= dt; if (g.groundCool <= 0) { spawnGround(g); g.groundCool = groundGap(g.level) * (0.75 + 0.5 * g.groundRand()); } }
  // Bombes : pendant la vague et le combat, pas pendant le répit.
  if (g.phase !== "rest") { g.bombCool -= dt; if (g.bombCool <= 0) { dropBomb(g); g.bombCool = bombGap(g.level) * (0.8 + 0.4 * g.bombRand()); } }
  for (const b of g.bombs) {
    b.t += dt;
    if (b.t >= b.fuse && !b.done) bombBlast(g, b);
  }
  g.bombs = g.bombs.filter(b => !b.done);

  for (const b of g.bullets) { b.x += b.vx * dt; b.y += b.vy * dt; }
  for (const s of g.shots) {
    s.x += s.vx * dt; s.y += s.vy * dt;
    if (s.debris) { s.vy += 14 * dt; s.life -= dt; if (s.life <= 0) s.dead = true; }   // les débris ralentissent puis s'éteignent
  }
  for (const p of g.pickups) { p.x += p.vx * dt; p.y += p.vy * dt; }

  const boost = fireBoost(g.level);
  for (const e of g.enemies) {
    e.age += dt; e.flash = Math.max(0, e.flash - dt);
    if (e.type === "ground") {
      e.y += groundSpeed(g.level) * dt;
      if (e.unit === "tank") { e.x += e.vx * dt; if (e.x < 8 || e.x > WORLD_W - 8) e.vx = -e.vx; }
      else if (e.unit === "boat") e.x += Math.sin(e.age * 0.7 + e.phase) * 3 * dt;
      e.aim = Math.atan2(g.y - e.y, g.x - e.x);                    // le canon suit l'avion
      e.cool -= dt * boost;
      if (e.cool <= 0) { e.cool += GROUND_STATS[e.unit].cd * TYPES.ground.cd * (0.8 + 0.4 * g.groundRand()); if (e.y > 4 && e.y < g.y - 20) groundFire(g, e); }
      continue;
    }
    if (e.type === "armored") {                                    // descend, s'installe en se balançant, puis repart
      if (e.age < 8) e.y = Math.min(e.stopAt, e.y + e.vy * dt); else e.y += e.vy * dt;
      e.x = Math.max(8, Math.min(WORLD_W - 8, e.x0 + 10 * Math.sin(e.age * 0.9 + e.phase)));
      e.cool -= dt * boost;
      if (e.cool <= 0) { e.cool += TYPES.armored.cd * (0.8 + 0.4 * g.armorRand()); if (e.y > 2 && e.y < g.y - 25) heavyFire(g, e); }
      continue;
    }
    if (e.type === "zigzag") { e.y += e.vy * dt; e.x = e.x0 + 17 * Math.sin(e.age * 2.4 + e.phase); }
    else if (e.type === "shooter") {
      if (e.age < 7) e.y = Math.min(e.stopAt, e.y + e.vy * dt); else e.y += e.vy * 1.2 * dt;
      e.x += Math.sin(e.age * 1.3) * 8 * dt;
    } else e.y += e.vy * dt;
    // Les ennemis tirent quand ils sont à l'écran, et pas à bout portant tout en bas.
    e.cool -= dt * boost;
    if (e.cool <= 0) {
      e.cool += TYPES[e.type].cd * (0.8 + 0.4 * g.rand());
      if (e.y > 2 && e.y < g.y - 25) enemyFire(g, e);
    }
  }

  // Nos tirs contre les ennemis et le monstre.
  for (const b of g.bullets) {
    if (b.dead) continue;
    for (const e of g.enemies) {
      if (e.dead || !near(b, e, b.r + e.r)) continue;
      b.dead = true; e.hp -= b.dmg; e.flash = 0.06;
      if (e.hp <= 0) {
        e.dead = true; g.kills++; g.score += TYPES[e.type].pts * g.level;
        g.events.push({ type: "kill", x: e.x, y: e.y, kind: e.type, r: e.r });
      } else g.events.push({ type: "hit", x: b.x, y: b.y });
      break;
    }
    if (!b.dead && g.boss && near(b, g.boss, b.r + g.boss.r)) {
      b.dead = true; g.boss.hp -= b.dmg; g.boss.flash = 0.05;
      if (g.boss.hp <= 0) bossDown(g); else g.events.push({ type: "hit", x: b.x, y: b.y });
    }
    if (b.dead) continue;
    // contre les tirs ennemis : on regarde tout le trajet de l'image, car les deux vont vite l'un vers l'autre
    // Le tir concentré traverse les tirs ennemis (il les abîme au passage, une fois chacun) ; les petits tirs de
    // l'éventail s'arrêtent à la première touche. Sinon la pluie de tirs d'un monstre absorberait tous nos tirs.
    const pierce = b.kind === "focus";
    for (const s of g.shots) {
      if (s.dead || s.hitBy === b || Math.abs(b.y - s.y) > 14 || Math.abs(b.x - s.x) > 14 || !crossed(b, s, b.r + s.r, dt)) continue;   // tri rapide : trop loin
      s.hitBy = b; s.hits = (s.hits || 0) + 1;
      if (s.hits >= SHOT_HITS) { s.dead = true; g.shotDowns++; g.events.push({ type: "shot-down", x: s.x, y: s.y, heavy: !!s.heavy }); }
      else g.events.push({ type: "shot-hit", x: s.x, y: s.y });
      if (!pierce) { b.dead = true; break; }
    }
  }
  // Objet bouclier attrapé : la bulle repart pour toute sa durée.
  for (const p of g.pickups) if (!p.taken && near(p, g, p.r + SHIP_R + 1)) {
    p.taken = true; g.bubble = BUBBLE_TIME; g.bubbles++;
    g.events.push({ type: "bubble", x: p.x, y: p.y });
  }
  // La bulle arrête les tirs ennemis et écrase les petits ennemis qui la touchent.
  if (g.bubble > 0) {
    const R = bubbleRadius(g);
    for (const s of g.shots) if (!s.dead && near(s, g, R + s.r)) { s.dead = true; g.parried++; g.events.push({ type: "parry", x: s.x, y: s.y, bubble: true }); }
    for (const e of g.enemies) if (!e.dead && !isHeavy(e.type) && e.type !== "ground" && near(e, g, R + e.r)) {
      e.dead = true; g.kills++; g.score += TYPES[e.type].pts * g.level;
      g.events.push({ type: "kill", x: e.x, y: e.y, kind: e.type, r: e.r });
    }
  }
  // Collisions avec les ennemis : l'ennemi explose (sauf la forteresse), on perd de l'énergie.
  if (g.bubble <= 0) for (const e of g.enemies) if (!e.dead && e.type !== "ground" && near(e, g, e.r + SHIP_R * 0.8)) {
    const tank = isHeavy(e.type);
    if (hurt(g, tank ? DAMAGE.ramTank : DAMAGE.ram, e.x, e.y) && !tank) { e.dead = true; g.events.push({ type: "kill", x: e.x, y: e.y, kind: e.type, r: e.r, rammed: true }); }
    if (!g.alive) break;
  }
  if (g.alive && g.bubble <= 0 && g.boss && near(g.boss, g, g.boss.r + SHIP_R * 0.8)) hurt(g, DAMAGE.ramBoss, g.x, g.y);
  // Tirs ennemis : seule la petite zone d'impact compte, pour pouvoir se faufiler.
  if (g.alive) for (const s of g.shots) if (!s.dead && near(s, g, s.r + HIT_R)) {
    s.dead = true; hurt(g, s.dmg || DAMAGE.shot, s.x, s.y); if (!g.alive) break;
  }

  // Ennemis manqués qui touchent le bas de l'écran.
  for (const e of g.enemies) if (!e.dead && e.type !== "ground" && e.y >= g.h - 2) escape(g, e);
  const inside = o => o.y > -30 && o.y < g.h + 15 && o.x > -15 && o.x < WORLD_W + 15;
  g.bullets = g.bullets.filter(b => !b.dead && inside(b));
  g.shots = g.shots.filter(s => !s.dead && inside(s));
  g.pickups = g.pickups.filter(p => !p.taken && inside(p));
  g.enemies = g.enemies.filter(e => !e.dead && e.y < g.h + 15);
  const ev = g.events; g.events = [];
  return ev;
}
