// GRIBOUILLES : règles du jeu, sans dessin ni navigateur (testées dans tests/gribouilles.test.js).
// Les personnages sont de vrais dessins d'enfants. x va de -1 à 1, z est la distance devant la troupe.
//  - à gauche (x < 0) arrive la horde : chaque ennemi qui touche la troupe emporte un héros ;
//  - à droite (x > 0) arrivent des panneaux : tirer dessus fait monter leur chiffre, passer dedans donne les héros ;
//  - au bout du parcours, un monstre, avec sa propre attaque. Le battre ouvre le niveau suivant.
export const FAR = 105, RANGE = 58, WAVE = 30, START = 20, SHOWN = 45;
export const TEAMS = [
  { id: "vert", foe: "vert", boss: "monstre-vert", name: "Glue Glue", attack: "fire", tip: "Sors des flammes !" },
  { id: "bleu", foe: "bleu", boss: "monstre-bleu", name: "Yoyo", attack: "tornado", tip: "Passe entre les tornades !" },
  { id: "orange", foe: "orange", boss: "monstre-orange", name: "Crabo", attack: "bolt", tip: "Casse sa carapace !" },
  { id: "rose", foe: "rose", boss: "monstre-rose", name: "Plein d'pieds", attack: "stomp", tip: "Gare aux pieds géants !" },
];
// La difficulté monte à chaque niveau : dégâts reçus et solidité des monstres.
export const ease = level => Math.min(1.6, .85 + .03 * (level - 1));
// Deux modes au choix. « Difficile » applique les réglages tels quels ; « facile » les adoucit :
// dégâts reçus, vie des monstres, temps entre deux tirs ennemis, vitesse de ces tirs, temps entre deux attaques.
export const MODES = {
  easy: { name: "Facile", hurt: .6, boss: .75, gap: 1.5, speed: .85, rest: 1.2 },
  hard: { name: "Difficile", hurt: 1, boss: 1, gap: 1, speed: 1, rest: 1 },
};
// Coup de pouce : à chaque essai raté d'un même niveau, on repart avec 10 héros de plus (40 au maximum).
export const helpFor = fails => Math.min(40, 10 * fails);
export const team = level => TEAMS[(level - 1) % TEAMS.length];
// La couleur des ennemis d'une rangée : au deuxième tour, les équipes se mélangent.
export const foeKind = (level, r) => level > TEAMS.length && r < .4 ? Math.floor(r / .4 * TEAMS.length) : (level - 1) % TEAMS.length;
export const foeSpeed = level => Math.min(11, 6 + .5 * level);
export const foeHp = level => 1 + .3 * (level - 1);
// Vie du monstre : selon le niveau, plus une part liée à la troupe, pour que le combat dure assez longtemps.
export const bossHp = (level, n) => Math.round(ease(level) * (700 * Math.pow(1.05, level - 1) + n * 24) / 10) * 10;
export const ARMOR = .4;                                  // part de la vie du monstre orange protégée par sa carapace
export const attackGap = level => Math.max(2.1, 4.6 - .3 * (level - 1));
export const FIRE = { fuse: 1.35, burn: 1.7, r: .27 }, BOLT = { fuse: .85, r: .13 }, STOMP = { fuse: 1.3, gap: .38, r: .2 };
// Tirs des ennemis : la horde riposte, de plus en plus souvent, vite et fort selon le niveau.
export const foeFireGap = level => Math.max(.16, 1.3 * Math.pow(.9, level - 1));                 // secondes entre deux tirs
export const foeShotSpeed = level => Math.min(48, 24 + 2.5 * level);
export const foeShotCost = (level, n) => 1 + n * Math.min(.03, .004 + .001 * (level - 1));        // héros perdus par tir reçu
export const FOE_RANGE = [16, 78];                                                               // distance d'où ils tirent
export const radius = n => .042 * Math.sqrt(Math.min(n, SHOWN));
export const dps = n => n * 3;                            // dégâts par seconde de toute la troupe
export const gateNeed = n => 5.5 + n * .3;                // dégâts pour ajouter 1 au chiffre d'un panneau

export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const between = (g, a, b) => a + g.rand() * (b - a);

export function createGame(seed = Date.now(), level = 1, help = 0, mode = "hard") {
  const g = { mode, M: MODES[mode], rand: rng(seed), t: 0, lv: level, lt: 0, n: START + (level - 1) * 25 + help, x: -.4, foes: [], shots: [], gates: [], fx: [], hazards: [], foeShots: [], foeFire: 2.5, boss: null,
    row: 0, gateIn: 2.6, fire: 0, kills: 0, bosses: 0, best: START, score: 0, over: false, scroll: 0, msg: null, id: 0, events: [], shake: 0 };
  for (let z = 58; z < FAR; z += 2.6) addRow(g, z);
  addGate(g, 48); addGate(g, 86);
  return g;
}
function addRow(g, z) {
  const full = Math.min(1, .38 + g.lt / WAVE * .3 + g.lv * .1);
  for (let i = 0; i < 8; i++) if (g.rand() < full)
    g.foes.push({ x: -.94 + i * .118 + between(g, -.025, .025), z: z + between(g, -.9, .9), hp: foeHp(g.lv), kind: foeKind(g.lv, g.rand()), k: g.id++ });
}
export function addGate(g, z) {
  const bad = -Math.round(between(g, 2, 5) + g.lv * 2);
  if (g.rand() < .4) g.gates.push({ x0: .06, x1: .5, z, v: bad, p: 0, hit: 0 }, { x0: .52, x1: .97, z, v: Math.round(between(g, 2, 6)), p: 0, hit: 0 });
  else g.gates.push({ x0: .06, x1: .97, z, v: bad, p: 0, hit: 0 });
}
function fx(g, x, z, kind, extra = {}) { if (g.fx.length < 140) g.fx.push({ x, z, kind, t: 0, d: { txt: 1, big: .9, away: 1.1, scale: 1 }[kind] || .38, r: g.rand(), ...extra }); }
export function lose(g, k, how = "txt") {
  k = Math.min(g.n, Math.max(0, Math.round(k))); if (!k) return;
  g.n -= k; g.events.push("hurt");
  if (how !== "quiet") fx(g, g.x, 4, "txt", { txt: "-" + k, bad: true });
  if (!g.n) { g.over = true; g.events.push("over"); }
}
const say = (g, s, sub, t = 2.2) => { g.msg = { s, sub, t }; };

// ---------- Les attaques des monstres ----------
export function attack(g) {
  const b = g.boss, how = team(g.lv).attack; g.events.push(how);
  if (how === "fire") {                                   // deux boules de feu : une sur la troupe, une à côté
    const side = g.x > 0 ? -1 : 1;
    for (const [i, x] of [g.x, clamp(g.x + side * between(g, .55, .8), -.9, .9)].entries())
      g.hazards.push({ type: "fire", x, t: 0, m: i, from: b.x, z0: b.z, r: FIRE.r });
  } else if (how === "tornado") {                         // trois tornades en zigzag, avec toujours un passage
    const gap = Math.floor(between(g, 0, 4)), slots = [-.75, -.25, .25, .75];
    slots.forEach((x, i) => { if (i !== gap) g.hazards.push({ type: "tornado", x0: x, x, z: b.z, t: 0, ph: between(g, 0, 6), from: b.x, r: .13 }); });
  } else if (how === "stomp") {                           // trois pieds géants tombent l'un après l'autre, d'un bord à l'autre ; une place reste libre
    const free = Math.floor(between(g, 0, 4)), slots = [-.75, -.25, .25, .75]; if (g.rand() < .5) slots.reverse();
    slots.filter((x, i) => i !== free).forEach((x, i) => g.hazards.push({ type: "stomp", x, t: -i * STOMP.gap, m: i % 2, r: STOMP.r }));
  } else {                                                // une salve d'éclairs, chacun annoncé par un trait
    const c = 2 + Math.min(2, Math.floor((g.lv - 1) / 3)); for (let i = 0; i < c; i++) g.hazards.push({ type: "bolt", x: null, t: -i * .55, m: i % 2, r: BOLT.r });
  }
}
function updateHazards(g, dt) {
  const R = radius(g.n) * .7;
  for (const h of g.hazards) {
    h.t += dt;
    if (h.type === "fire") {
      if (h.t > FIRE.fuse && !h.lit) { h.lit = true; g.events.push("burn"); }
      if (h.lit && Math.abs(g.x - h.x) < h.r + R * .4) { h.acc = (h.acc || 0) + dt * ease(g.lv) * g.M.hurt * (4 + g.n * .15); if (h.acc >= 3) { lose(g, h.acc); h.acc = 0; } }
      if (h.t > FIRE.fuse + FIRE.burn || !g.boss) h.done = true;
    } else if (h.type === "tornado") {
      h.z -= (17 + g.lv * .5) * dt; h.x = clamp(h.from + (h.x0 - h.from) * Math.min(1, h.t * 1.3), -1, 1) + Math.sin(h.t * 3.2 + h.ph) * .1;
      if (!h.hit && h.z < 3 && h.z > -4 && Math.abs(g.x - h.x) < h.r + R * .6) { h.hit = true; const k = ease(g.lv) * g.M.hurt * (3 + g.n * .13); for (let i = 0; i < Math.min(8, k); i++) fx(g, h.x, 2, "away"); lose(g, k); }
      if (h.z < -12) h.done = true;
    } else {
      const S = h.type === "stomp" ? STOMP : BOLT;
      if (h.t >= 0 && h.x === null) h.x = g.x;             // il vise la troupe, puis ne bouge plus
      if (h.t > S.fuse && !h.struck) { h.struck = true; g.events.push(S === STOMP ? "thud" : "strike"); g.shake = .25; if (Math.abs(g.x - h.x) < h.r + R * .6) lose(g, ease(g.lv) * g.M.hurt * (S === BOLT ? 3 + g.n * .11 : 4 + g.n * .2)); }
      if (h.t > S.fuse + (S === STOMP ? .5 : .3) || (!g.boss && !h.struck)) h.done = true;
    }
    if (g.over) return;
  }
  g.hazards = g.hazards.filter(h => !h.done);
}

export function step(g, dt, tx = g.x) {
  if (g.over) return g;
  g.t += dt; g.lt += dt; g.scroll += dt * 9; g.shake = Math.max(0, g.shake - dt);
  g.x += clamp(clamp(tx, -.9, .9) - g.x, -2.8 * dt, 2.8 * dt);
  const v = foeSpeed(g.lv);
  g.row -= dt * v; if (g.row <= 0) { g.row += 2.6; if (g.lt % 10 < (g.boss ? Math.min(5, 1.6 + .4 * g.lv) : g.lt > WAVE ? 0 : 6.4)) addRow(g, FAR); }
  g.gateIn -= dt; if (g.gateIn <= 0) { g.gateIn = 4.2; addGate(g, FAR); }
  if (!g.boss && g.lt > WAVE + 3) {
    const hp = Math.round(bossHp(g.lv, g.n) * g.M.boss), T = team(g.lv);
    g.boss = { x: -.48, z: FAR, hp, max: hp, cd: 1.2, bite: 1, hit: 0, t: 0, act: 0, armor: T.id === "orange" };
    say(g, T.name, T.tip, 2.6); g.events.push("boss");
  }
  shoot(g, dt); foesShoot(g, dt); if (g.over) return g;
  const R = radius(g.n);
  for (const f of g.foes) {
    f.z -= v * dt;
    if (f.z < 13) { f.x += clamp(g.x - f.x, -.75 * dt, .75 * dt); if (f.z < 1) f.z = 1; }
    if (f.z < 2.5 && Math.abs(f.x - g.x) < R + .05 && !g.over) { f.hp = 0; fx(g, f.x, 2, "puff"); lose(g, 1, "quiet"); }
  }
  g.foes = g.foes.filter(f => f.hp > 0);
  for (const q of g.gates) {
    q.z -= (v + 3) * dt; q.hit = Math.max(0, q.hit - dt);
    if (q.z <= 1 && !q.done) {
      q.done = true;
      if (g.x > q.x0 - .02 && g.x < q.x1 + .02) { if (q.v > 0) { g.n += q.v; g.best = Math.max(g.best, g.n); g.events.push("gain"); fx(g, g.x, 4, "txt", { txt: "+" + q.v }); } else lose(g, -q.v); }
    }
  }
  g.gates = g.gates.filter(q => !q.done);
  if (g.boss && !g.over) updateBoss(g, dt);
  if (!g.over) updateHazards(g, dt);
  if (g.msg && (g.msg.t -= dt) <= 0) g.msg = null;
  for (const f of g.fx) f.t += dt; g.fx = g.fx.filter(f => f.t < f.d);
  return g;
}
function shoot(g, dt) {
  g.fire -= dt;
  if (g.fire <= 0) {
    g.fire += .125; const s = Math.min(9, Math.ceil(g.n / 3)), R = radius(g.n) + .02; g.events.push("zap");
    for (let i = 0; i < s; i++) g.shots.push({ x: g.x + between(g, -R, R), z: between(g, 1, 5), d: dps(g.n) * .125 / s, k: g.id++ });
  }
  const b = g.boss;
  for (const s of g.shots) {
    const z0 = s.z; s.z += 105 * dt;
    if (b && Math.abs(s.x - b.x) < .27 && s.z >= b.z && z0 <= b.z + 4) { hitBoss(g, s.d); if (g.rand() < .35) fx(g, s.x, b.z - 1, "hit"); s.d = 0; }
    for (const q of g.gates) if (s.d > 0 && s.x > q.x0 && s.x < q.x1 && s.z >= q.z && z0 <= q.z + 2) {
      q.p += s.d; s.d = 0; q.hit = .1; const need = gateNeed(g.n);
      while (q.p >= need) { q.p -= need; q.v++; if (!q.v) { q.v = 1; g.events.push("green"); } }
      if (g.rand() < .4) fx(g, s.x, q.z - .5, "hit");
    }
    if (s.d > 0 && s.x < .06) for (const f of g.foes) if (f.hp > 0 && f.z < s.z + .5 && f.z > z0 - 2 && Math.abs(f.x - s.x) < .068) {
      const h = Math.min(s.d, f.hp); f.hp -= h; s.d -= h;
      if (f.hp <= .01) { f.hp = 0; g.kills++; g.score += 10 * g.lv; g.events.push("pop"); fx(g, f.x, f.z, "puff", { c: f.kind }); }
      if (s.d <= .01) { s.d = 0; break; }
    }
  }
  g.shots = g.shots.filter(s => s.d > 0 && s.z < RANGE);
}
// Un ennemi du premier rang vise la troupe là où elle est : en bougeant, on évite son tir.
function foesShoot(g, dt) {
  g.foeFire -= dt;
  if (g.foeFire <= 0) {
    g.foeFire += foeFireGap(g.lv) * g.M.gap * between(g, .7, 1.3);
    const able = g.foes.filter(f => f.z > FOE_RANGE[0] && f.z < FOE_RANGE[1]).sort((a, b) => a.z - b.z).slice(0, 14);
    if (able.length) {
      const f = able[Math.floor(g.rand() * able.length)], v = foeShotSpeed(g.lv) * g.M.speed * (TEAMS[f.kind].id === "rose" ? 1.25 : 1), aim = clamp(g.x + between(g, -.12, .12), -.95, .95);
      g.foeShots.push({ x: f.x, z: f.z, v, vx: (aim - f.x) / (f.z / v), kind: f.kind }); f.shot = g.t; g.events.push("pew");
    }
  }
  const R = radius(g.n) * .75 + .03;
  for (const s of g.foeShots) {
    s.z -= s.v * dt; s.x += s.vx * dt;
    if (!s.done && s.z < 1.5 && s.z > -5 && Math.abs(s.x - g.x) < R) { s.done = true; fx(g, s.x, 1, "puff", { c: s.kind }); let k = 1 + (foeShotCost(g.lv, g.n) - 1) * g.M.hurt; k = Math.floor(k) + (g.rand() < k % 1 ? 1 : 0); lose(g, k, k > 2 ? "txt" : "quiet"); if (g.over) return; }
  }
  g.foeShots = g.foeShots.filter(s => !s.done && s.z > -14);
}
export function hitBoss(g, d) {
  const b = g.boss, low = b.max * (1 - ARMOR);
  if (b.armor) {                                          // la carapace absorbe un tiers des dégâts et perd ses écailles
    b.hp -= d * .67; if (g.rand() < .12) fx(g, b.x, b.z, "scale");
    if (b.hp <= low) { b.armor = false; b.hp = low; for (let i = 0; i < 16; i++) fx(g, b.x, b.z, "scale"); say(g, "Carapace cassée !", "", 1.6); g.events.push("crack"); }
  } else b.hp -= d;
  b.hit = .08;
}
function updateBoss(g, dt) {
  const b = g.boss; b.t += dt; b.hit = Math.max(0, b.hit - dt); b.act = Math.max(0, b.act - dt);
  if (b.z > 42) b.z -= 17 * dt;
  else if (b.z > 11) { b.z -= 1.1 * dt; b.x = -.48 + Math.sin(b.t * .7) * .12; b.cd -= dt; if (b.cd <= 0) { b.cd = attackGap(g.lv) * g.M.rest; b.act = .6; attack(g); } }
  else { b.x += clamp(g.x - b.x, -.5 * dt, .5 * dt); b.bite -= dt; if (b.bite <= 0 && Math.abs(b.x - g.x) < .35) { b.bite = 1; b.act = .4; lose(g, ease(g.lv) * g.M.hurt * (4 + g.n * .15)); g.shake = .2; } }
  if (b.hp > 0) return;
  for (let i = 0; i < 9; i++) fx(g, b.x + between(g, -.25, .25), b.z + between(g, -3, 5), "big");
  const gift = 10 + 5 * g.lv; g.boss = null; g.hazards = []; g.bosses++; g.score += 1000 * g.lv; g.n += gift; g.best = Math.max(g.best, g.n);
  g.lv++; g.lt = 0; g.shake = .4; fx(g, g.x, 4, "txt", { txt: "+" + gift }); g.events.push("win"); say(g, "Niveau " + g.lv, "", 2.2);
}

// ---------- Joueur automatique : démonstration du menu et tests ----------
export function autopilot(g, dodge = true) {
  let want, near = null; for (const f of g.foes) if (!near || f.z < near.z) near = f;
  const q = g.gates.filter(q => q.z > 1).sort((a, b) => a.z - b.z || b.v - a.v)[0];
  if (near && near.z < 24) want = near.x;
  else if (q && q.z < 14) want = q.v > 0 ? (q.x0 + q.x1) / 2 : -.35;
  else if (g.boss && g.boss.z < 45) want = g.boss.x;
  else if (near && near.z < 40) want = near.x;
  else want = q ? (q.x0 + q.x1) / 2 : near ? near.x : 0;
  if (!dodge || !(g.hazards.length + g.foeShots.length)) return want;
  const R = radius(g.n), bad = x => g.hazards.some(h => h.type === "tornado" ? h.z < 20 && h.z > -5 && Math.abs(x - h.x) < h.r + R * .6 + .05 : h.x !== null && !h.struck && Math.abs(x - h.x) < h.r + R * .6 + .04)
    || g.foeShots.some(s => s.z < 16 && s.z > -2 && Math.abs(x - s.x - s.vx * Math.max(0, s.z / s.v)) < R * .75 + .04)
    || (q && q.v < 0 && q.z < 9 && x > .03);
  if (!bad(want)) return want;
  for (let d = .05; d < 1.8; d += .05) for (const x of [g.x + d, g.x - d]) if (Math.abs(x) <= .9 && !bad(x)) return x;
  return want;
}
