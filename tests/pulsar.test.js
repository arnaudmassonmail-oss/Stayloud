// PULSAR : la logique du jeu de tir spatial (public/pulsar/game.js), sans navigateur.
import { test } from "node:test"; import assert from "node:assert/strict";
import { createGame, step, move, setMode, terrain, scenery, spaceScene, SPACE_SCENES, SKY_BOSSES, BOSS_NAMES, toggleMode, spreadWeapon, escape, debrisCount, maybeDropPickup, bubbleRadius, BUBBLE_TIME, BUBBLE_R_MAX, BUBBLE_R_MIN, PICKUP_GAP, dropBomb, bombGap, bombFuse, bombRadius, weapon, spawnRate, toughness, fireBoost, spawn, enemyFire, bossHp, bossPatterns, LEVEL_TIME, REST_TIME, MAX_ENERGY, DAMAGE, WORLD_W, TYPES, AIR_TYPES, GROUND_UNITS, GROUND_STATS, spawnGround, groundGap, groundSpeed, spawnArmored, armoredHp, ARMOR_HITS, shotColor, SHOT_COLORS, SHOT_HITS } from "../public/pulsar/game.js";

const DT = 1 / 60;

test("pulsar: same seed gives the same game, another seed another game", () => {
  const run = seed => { const g = createGame(seed); for (let i = 0; i < 600; i++) step(g, DT); return g.enemies.map(e => `${e.type}${e.x.toFixed(2)}`).join(","); };
  assert.equal(run(42), run(42));
  assert.notEqual(run(42), run(43));
});

test("pulsar: the focused shot gets more powerful and the spread shot faster with the level", () => {
  let f = weapon(1), sp = spreadWeapon(1);
  for (let L = 2; L <= 12; L++) {
    const f2 = weapon(L), s2 = spreadWeapon(L);
    assert.ok(f2.dmg > f.dmg && f2.r >= f.r && f2.streams >= f.streams, `focused, level ${L}`);
    assert.equal(f2.rate, f.rate, "the focused shot keeps the same pace");
    assert.ok(s2.rate >= sp.rate && s2.speed >= sp.speed && s2.streams >= sp.streams && s2.spread >= sp.spread, `spread, level ${L}`);
    f = f2; sp = s2;
  }
  assert.equal(weapon(1).streams, 1); assert.equal(weapon(6).streams, 3);
  assert.ok(weapon(10).dmg > weapon(1).dmg * 4, "much more powerful");
  assert.ok(spreadWeapon(10).rate > spreadWeapon(1).rate * 2.5, "much faster");
  assert.ok(spreadWeapon(10).speed > spreadWeapon(1).speed * 1.4);
  assert.equal(spreadWeapon(1).streams, 5); assert.equal(spreadWeapon(10).streams, 9);
  assert.ok(weapon(5).dmg > spreadWeapon(5).dmg * 2, "each focused shot hits harder");
});

test("pulsar: enemies get more numerous, tougher and more varied", () => {
  assert.ok(spawnRate(1) >= 1.5, "plenty of enemies from the start");
  assert.ok(spawnRate(8) > spawnRate(1) * 3);
  assert.ok(fireBoost(8) > fireBoost(1));
  assert.ok(toughness(5) > toughness(1));
  const kinds = level => { const g = createGame(9); g.level = level; for (let i = 0; i < 300; i++) spawn(g); return new Set(g.enemies.map(e => e.type)); };
  assert.deepEqual([...kinds(1)], ["drone"]);
  assert.equal(kinds(6).size, AIR_TYPES.length);
});

test("pulsar: after the 20-second wave comes a big monster, and time alone never changes the level", () => {
  const g = createGame(1); g.energy = 1e9;
  const seen = [];
  for (let i = 0; i < 60 * LEVEL_TIME + 5; i++) seen.push(...step(g, DT).map(e => e.type));
  assert.ok(seen.includes("boss")); assert.ok(g.boss); assert.equal(g.phase, "boss");
  g.boss.hp = g.boss.max = 1e12;                      // indestructible pour ce test
  const before = g.enemies.length + 1;
  for (let i = 0; i < 60 * 60; i++) step(g, DT);
  assert.equal(g.level, 1, "still level 1 while the monster is alive");
  assert.ok(g.enemies.length < before, "no new small enemies during the monster fight");
});

test("pulsar: beating the monster starts the next level, but never gives energy back", () => {
  const g = createGame(2); g.energy = 1e9; g.bombCool = 1e9;      // pas de bombe dans ce test
  for (let i = 0; i < 60 * LEVEL_TIME + 5; i++) step(g, DT);
  for (let i = 0; i < 60 * 3; i++) step(g, DT);       // il entre et commence à tirer
  g.energy = 20; g.inv = 99; g.boss.hp = 0.1;
  g.bullets.push({ x: g.boss.x, y: g.boss.y, vx: 0, vy: 0, r: 2, dmg: 1 });
  const ev = step(g, DT).map(e => e.type);
  assert.ok(ev.includes("boss-down") && ev.includes("level"));
  assert.equal(g.energy, 20, "no energy back"); assert.equal(g.level, 2); assert.equal(g.boss, null);
  assert.equal(g.shots.length, 0, "the monster's shots vanish with it");
  assert.equal(g.bossesBeaten, 1); assert.ok(g.score >= 500);
  for (let i = 0; i < 60 * REST_TIME + 2; i++) step(g, DT);
  assert.equal(g.phase, "wave");
});

test("pulsar: the monster gets tougher and nastier, and it shoots", () => {
  for (let L = 2; L <= 12; L++) assert.ok(bossHp(L) > bossHp(L - 1));
  assert.ok(bossPatterns(3).length > bossPatterns(1).length);
  const g = createGame(3); g.energy = 1e9; g.spawnAcc = -1e9;
  for (let i = 0; i < 60 * LEVEL_TIME + 5; i++) step(g, DT);
  g.boss.hp = g.boss.max = 1e12;
  let shots = 0;
  for (let i = 0; i < 60 * 15; i++) shots += step(g, DT).filter(e => e.type === "enemy-shot").length;
  assert.ok(shots >= 6, `the monster attacked ${shots} times in 15 s`);
  assert.ok(g.boss.x > 15 && g.boss.x < WORLD_W - 15 && g.boss.y > 20, "it stays on screen");
});

test("pulsar: energy never comes back, waves and monsters included", () => {
  const g = createGame(13); g.energy = 60;
  let prev = g.energy;
  for (let i = 0; i < 60 * 200 && g.alive; i++) {
    if (g.boss && g.boss.y > 40) g.boss.hp = Math.min(g.boss.hp, 0.5);   // monstres vite battus
    bot(g); step(g, DT);
    assert.ok(g.energy <= prev, `energy went up at t=${g.t.toFixed(1)}s`); prev = g.energy;
  }
  assert.ok(g.bossesBeaten >= 1, "at least one monster was beaten");
  assert.equal(g.items, undefined, "nothing to pick up");
});

test("pulsar: the button switches between the focused and the spread shot", () => {
  const g = createGame(14); g.spawnAcc = -1e9;
  assert.equal(g.mode, "focus");
  for (let i = 0; i < 30; i++) step(g, DT);
  assert.ok(g.bullets.length > 0 && g.bullets.every(b => b.kind === "focus" && Math.abs(b.vx) < 1e-9), "focused shots go straight ahead");
  assert.ok(toggleMode(g)); assert.equal(g.mode, "spread");
  assert.equal(setMode(g, "spread"), false, "already spread");
  assert.equal(setMode(g, "shield"), false, "no shield shot any more");
  g.bullets = [];
  let modes = 0;
  for (let i = 0; i < 30; i++) modes += step(g, DT).filter(e => e.type === "mode").length;
  assert.equal(modes, 1, "one event for one switch");
  const side = g.bullets.filter(b => Math.abs(b.vx) > Math.abs(b.vy) * 0.4).length;
  assert.ok(g.bullets.every(b => b.kind === "spread") && side >= 2, "spread shots go to the sides");
  // en 1 seconde au niveau 1 : plus de tirs en éventail que de tirs concentrés
  assert.ok(spreadWeapon(1).rate * spreadWeapon(1).streams > weapon(1).rate * weapon(1).streams * 3);
  toggleMode(g); assert.equal(g.mode, "focus");
});

test("pulsar: the focused shot beats monsters faster, the spread shot clears waves better", () => {
  // Une rangée d'ennemis sur toute la largeur, le vaisseau immobile au milieu.
  const wall = mode => {
    const g = createGame(31); g.spawnAcc = -1e9; setMode(g, mode);
    for (let i = 0; i < 10; i++) g.enemies.push({ id: 100 + i, type: "drone", x: 5 + i * 10, y: g.y - 60, x0: 5 + i * 10, r: 4.2, hp: 1, max: 1, age: 0, vy: 0, cool: 99, flash: 0 });
    for (let i = 0; i < 60 * 1.5; i++) step(g, DT);
    return g.kills;
  };
  assert.ok(wall("spread") >= 6 && wall("focus") <= 2, `spread ${wall("spread")} kills, focused ${wall("focus")}`);
  // Le monstre, droit devant : le tir concentré le bat bien plus vite.
  const fight = mode => {
    const g = createGame(32, 170); g.spawnAcc = -1e9; g.energy = 1e9; setMode(g, mode);
    g.level = 4; g.phaseT = LEVEL_TIME;
    for (let i = 0; i < 60 * 120 && g.level === 4; i++) { if (g.boss) move(g, g.boss.x - g.tx, 0); step(g, DT); }
    return g.t;
  };
  const tf = fight("focus"), ts = fight("spread");
  assert.ok(tf < ts * 0.75, `monster beaten in ${tf.toFixed(1)} s focused, ${ts.toFixed(1)} s spread`);
});

test("pulsar: a shield object sometimes comes with enemy shots, never too often", () => {
  const g = createGame(21); g.energy = 1e9;
  const drops = [];
  for (let i = 0; i < 60 * 120; i++) for (const e of step(g, DT)) if (e.type === "pickup-drop") drops.push(g.t);
  assert.ok(drops.length >= 3, `${drops.length} shield objects in 2 minutes`);
  for (let i = 1; i < drops.length; i++) assert.ok(drops[i] - drops[i - 1] >= PICKUP_GAP - 1e-6, "at least 12 s apart");
});

test("pulsar: catching the shield object surrounds the ship with a bubble that blocks everything", () => {
  const g = createGame(22); g.spawnAcc = -1e9; g.pickupCool = 0; g.energy = 70;
  g.rand = () => 0;                                          // l'objet part à coup sûr
  assert.ok(maybeDropPickup(g, g.x, g.y - 3, 0, 1, 0.05));
  assert.equal(maybeDropPickup(g, g.x, g.y - 3, 0, 1, 1), false, "only one object at a time");
  const ev = step(g, DT).map(e => e.type);
  assert.ok(ev.includes("bubble")); assert.equal(g.bubble > BUBBLE_TIME - 0.1, true);
  assert.equal(g.energy, 70, "the bubble gives no energy");
  // tirs, petits ennemis, forteresse : rien ne fait mal pendant la bulle
  for (let i = 0; i < 8; i++) g.shots.push({ x: g.x + Math.cos(i) * 6, y: g.y + Math.sin(i) * 6, vx: 0, vy: 0, r: 1.7 });
  g.enemies.push({ id: 99, type: "drone", x: g.x + 2, y: g.y, x0: g.x, r: 4, hp: 5, max: 5, age: 0, vy: 0, cool: 99, flash: 0 });
  g.enemies.push({ id: 98, type: "tank", x: g.x - 1, y: g.y, x0: g.x, r: 8.5, hp: 50, max: 50, age: 0, vy: 0, cool: 99, flash: 0 });
  for (let i = 0; i < 30; i++) step(g, DT);
  assert.equal(g.energy, 70); assert.equal(g.shots.length, 0);
  assert.ok(!g.enemies.some(e => e.id === 99), "the small enemy is crushed");
  assert.equal(g.bubbles, 1);
});

test("pulsar: the bubble shrinks, warns, then disappears", () => {
  const g = createGame(23); g.spawnAcc = -1e9; g.bombCool = 1e9; g.bubble = BUBBLE_TIME;
  assert.equal(bubbleRadius(g), BUBBLE_R_MAX);
  const seen = []; let prev = bubbleRadius(g);
  for (let i = 0; i < 60 * (BUBBLE_TIME + 0.5); i++) {
    seen.push(...step(g, DT).map(e => e.type));
    assert.ok(bubbleRadius(g) <= prev); prev = bubbleRadius(g);
    if (g.bubble > 0) assert.ok(bubbleRadius(g) >= BUBBLE_R_MIN);
  }
  assert.ok(seen.includes("bubble-warn") && seen.includes("bubble-end"));
  assert.equal(g.bubble, 0); assert.equal(bubbleRadius(g), 0);
  g.inv = 0; g.shots.push({ x: g.x, y: g.y, vx: 0, vy: 0, r: 1.7 }); step(g, DT);
  assert.equal(g.energy, 100 - 10, "after the bubble, shots hurt again");
});

test("pulsar: a missed enemy explodes at the bottom and its debris drain the energy", () => {
  const g = createGame(41); g.spawnAcc = -1e9; g.fireAcc = -1e9;      // ni ennemis nouveaux, ni tirs
  g.enemies.push({ id: 1, type: "drone", x: 20, y: g.h - 5, x0: 20, r: 4.2, hp: 1, max: 1, age: 0, vy: 60, cool: 99, flash: 0 });
  let ev = [];
  for (let i = 0; i < 10; i++) ev.push(...step(g, DT));
  const esc = ev.find(e => e.type === "escape");
  assert.ok(esc, "it explodes"); assert.equal(g.escaped, 1); assert.equal(g.enemies.length, 0);
  const debris = g.shots.filter(s => s.debris);
  assert.equal(debris.length, debrisCount("drone", 1));
  assert.ok(debris.every(d => d.vy < 0), "debris fly up");
  assert.ok(debris.some(d => d.vx < -10) && debris.some(d => d.vx > 10), "and to both sides");
  // un débris qui touche le vaisseau fait perdre de l'énergie
  g.shots = [{ debris: true, x: g.x, y: g.y, vx: 0, vy: 0, r: 1.5, dmg: DAMAGE.debris, life: 1 }];
  ev = step(g, DT);
  assert.ok(ev.some(e => e.type === "hurt")); assert.equal(g.energy, MAX_ENERGY - DAMAGE.debris);
  // les débris finissent par s'éteindre
  escape(g, { type: "drone", x: 50, y: g.h, r: 4 });
  for (let i = 0; i < 60 * 3; i++) step(g, DT);
  assert.equal(g.shots.filter(s => s.debris).length, 0);
});

test("pulsar: a fortress lets out more debris, and the bubble stops them", () => {
  assert.ok(debrisCount("tank", 1) > debrisCount("drone", 1) * 2);
  assert.ok(debrisCount("drone", 9) > debrisCount("drone", 1));
  const g = createGame(42); g.spawnAcc = -1e9; g.fireAcc = -1e9; g.bubble = 6; g.ty = g.y = g.h - 6;
  escape(g, { type: "tank", x: g.x, y: g.h, r: 8.5 });
  for (let i = 0; i < 60; i++) step(g, DT);
  assert.equal(g.energy, MAX_ENERGY, "the bubble protects from debris");
});

test("pulsar: two settings, space or sky, with the same rules apart from armored enemies and ground units", () => {
  assert.equal(createGame(1).theme, "space");
  assert.equal(createGame(1, 160, "sky").theme, "sky");
  assert.equal(createGame(1, 160, "jungle").theme, "space", "unknown setting falls back to space");
  // mêmes ennemis des vagues, mêmes tirs, même partie : seuls le décor, les blindés de l'espace et les unités au sol du ciel changent
  const run = theme => { const g = createGame(77, 170, theme); g.groundCool = 1e9; g.armorCool = 1e9; for (let i = 0; i < 60 * 15; i++) { bot(g); step(g, DT); } return [g.score, g.energy, g.kills, g.enemies.length].join(); };
  assert.equal(run("sky"), run("space"));
  // dans le ciel : porte-avions au-dessus de la mer, puis base militaire au-dessus de la terre
  const names = [];
  for (const theme of ["space", "sky"]) {
    const g = createGame(5, 170, theme); g.energy = 1e9; g.spawnAcc = -1e9;
    for (let L = 1; L <= 3; L++) {
      g.phaseT = LEVEL_TIME; step(g, DT);
      names.push(g.boss.name); g.boss.hp = 0.001; g.boss.y = 46;
      for (let i = 0; i < 120 && g.boss; i++) { move(g, g.boss.x - g.tx, 0); step(g, DT); }
      g.phase = "wave"; g.phaseT = 0;
    }
  }
  assert.deepEqual(names, [BOSS_NAMES[0], BOSS_NAMES[1], BOSS_NAMES[2], "Le Porte-avions", "La Base militaire", "Le Camp de la jungle"]);
});

test("pulsar: at least four sceneries per setting, changing with each level", () => {
  assert.deepEqual([1, 2, 3, 4, 5].map(terrain), ["sea", "land", "jungle", "desert", "sea"]);
  assert.deepEqual([1, 2, 3, 4, 5].map(spaceScene), ["fire", "planet", "pillars", "blackhole", "fire"]);
  assert.ok(SKY_BOSSES.length >= 4 && SPACE_SCENES.length >= 4);
  assert.equal(new Set(SKY_BOSSES.map(b => b.terrain)).size, SKY_BOSSES.length, "one target per sky scenery");
  assert.equal(scenery("sky", 3), "jungle"); assert.equal(scenery("space", 2), "planet");
  assert.equal(SKY_BOSSES.find(b => b.terrain === "desert").name, "La Base du désert");
});

test("pulsar: the ship follows the finger, stays on screen and fires by itself", () => {
  const g = createGame(2);
  move(g, -30, 0); for (let i = 0; i < 30; i++) step(g, DT);
  assert.ok(Math.abs(g.x - 20) < 0.01);
  move(g, -500, -500); for (let i = 0; i < 120; i++) step(g, DT);
  assert.ok(g.x >= 4 && g.y >= g.h * 0.4);
  assert.ok(g.bullets.length > 0);
});

test("pulsar: shooting kills, enemy shots and collisions drain the energy, empty energy ends the game", () => {
  const g = createGame(3); g.spawnAcc = -1e9;
  g.enemies = [{ id: 1, type: "drone", x: g.x, y: 40, x0: g.x, r: 4, hp: 1, max: 1, age: 0, vy: 0, cool: 99, flash: 0 }];
  const seen = [];
  for (let i = 0; i < 60; i++) seen.push(...step(g, DT).map(e => e.type));
  assert.ok(seen.includes("kill")); assert.equal(g.kills, 1); assert.ok(g.score > 0);
  g.inv = 0; g.shots.push({ x: g.x, y: g.y, vx: 0, vy: 0, r: 1.7 }); step(g, DT);
  assert.equal(g.energy, MAX_ENERGY - DAMAGE.shot);
  g.inv = 0; g.enemies.push({ id: 2, type: "drone", x: g.x, y: g.y, x0: g.x, r: 4, hp: 1, max: 1, age: 0, vy: 0, cool: 99, flash: 0 }); step(g, DT);
  assert.equal(g.energy, MAX_ENERGY - DAMAGE.shot - DAMAGE.ram);
  while (g.alive) { g.inv = 0; g.shots.push({ x: g.x, y: g.y, vx: 0, vy: 0, r: 1.7 }); step(g, DT); }
  assert.equal(g.energy, 0);
  assert.deepEqual(step(g, DT), []);
});

test("pulsar: a shot passing just beside the ship misses (small hit zone)", () => {
  const g = createGame(8); g.spawnAcc = -1e9;
  g.shots.push({ x: g.x + 3.6, y: g.y, vx: 0, vy: 0, r: 1.7 });
  step(g, DT);
  assert.equal(g.energy, MAX_ENERGY);
});

test("pulsar: a zero or negative time step changes nothing", () => {
  const g = createGame(6);
  step(g, 0); step(g, -0.004); step(g, NaN);
  assert.equal(g.x, 50); assert.equal(g.t, 0);
  step(g, DT); assert.ok(Number.isFinite(g.x) && g.t > 0);
});

test("pulsar: after a hit the ship is briefly protected, then can be hit again", () => {
  const g = createGame(4); g.spawnAcc = -1e9;
  g.shots.push({ x: g.x, y: g.y, vx: 0, vy: 0, r: 2 }, { x: g.x, y: g.y - 1, vx: 0, vy: 0, r: 2 });
  step(g, DT); step(g, DT);
  assert.equal(g.energy, MAX_ENERGY - DAMAGE.shot);
  for (let i = 0; i < 40; i++) step(g, DT);
  g.shots.push({ x: g.x, y: g.y, vx: 0, vy: 0, r: 2 }); step(g, DT);
  assert.equal(g.energy, MAX_ENERGY - 2 * DAMAGE.shot);
});

test("pulsar: every kind of enemy shoots, each in its own way", () => {
  const counts = {};
  for (const type of AIR_TYPES) {
    const g = createGame(10); g.level = 8;
    const e = { id: 1, type, x: 50, y: 30, r: TYPES[type].r };
    enemyFire(g, e); counts[type] = g.shots.length;
    for (const s of g.shots) assert.ok(Math.hypot(s.vx, s.vy) > 20, "shots move");
  }
  assert.equal(counts.drone, 1); assert.equal(counts.zigzag, 1); assert.equal(counts.shooter, 3); assert.equal(counts.tank, 12);
  // en partie, les ennemis tirent vraiment
  const g = createGame(11); g.energy = 1e9;
  let shots = 0;
  for (let i = 0; i < 60 * 30; i++) shots += step(g, DT).filter(e => e.type === "enemy-shot").length;
  assert.ok(shots > 40, `enemies fired ${shots} times in 30 s`);
});

// Un pilote automatique : il évite ce qui arrive sur lui et se place sous le méchant le plus proche.
function bot(g) {
  let best = g.x, bestScore = -1e9;
  for (let x = 5; x <= WORLD_W - 5; x += 2.5) {
    let s = -Math.abs(x - g.x) * 0.05;
    // sortir des zones rouges des bombes, d'autant plus vite que l'explosion approche
    for (const b of g.bombs) {
      const inZone = Math.hypot(x - b.x, g.y - b.y) < b.r + 2.5;
      const crosses = Math.abs(g.y - b.y) < b.r && Math.min(g.x, x) < b.x && b.x < Math.max(g.x, x);   // le chemin traverse la zone
      if (inZone || crosses) s -= 300 + 300 * b.t / b.fuse;
    }
    for (const e of g.enemies) {
      const dy = g.y - e.y; if (dy < -8 || dy > 70) continue;
      if (Math.abs(e.x - x) < e.r + 6 + dy * 0.08) s -= 100 / (1 + Math.max(0, dy) * 0.1);
    }
    for (const sh of g.shots) {
      const dy = g.y - sh.y; if (dy < -4 || dy > 60) continue;
      const tHit = Math.max(0, dy) / Math.max(1, sh.vy), xAt = sh.x + sh.vx * tHit;
      if (Math.abs(xAt - x) < 8) s -= 120 / (1 + Math.max(0, dy) * 0.1);
    }
    const target = g.boss || g.enemies.filter(e => e.y < g.y - 30).sort((a, b) => b.y - a.y)[0];
    if (target) s -= Math.abs(target.x - x) * 0.15;
    if (s > bestScore) { bestScore = s; best = x; }
  }
  move(g, best - g.tx, 0);
  // Tir concentré contre le monstre, éventail pendant les vagues.
  setMode(g, g.boss ? "focus" : "spread");
}

test("pulsar: a simple robot pilot beats several monsters", () => {
  // Le jeu est difficile, et les bombes le corsent encore : le robot, qui esquive bien, doit battre
  // au moins 1 monstre à chaque partie, et au moins 10 sur les 5 parties (13 sans les bombes).
  let total = 0;
  for (const seed of [3, 17, 123, 4567, 98765]) {
    const g = createGame(seed, 170);
    for (let i = 0; i < 60 * 300 && g.alive; i++) { bot(g); step(g, DT); }
    assert.ok(g.bossesBeaten >= 1, `seed ${seed}: beat ${g.bossesBeaten} monsters`);
    total += g.bossesBeaten;
    assert.ok(g.kills > 80, `seed ${seed}: ${g.kills} kills`);
    assert.ok(g.enemies.length < 120 && g.bullets.length < 250 && g.shots.length < 400 && g.bombs.length < 6, "old objects are removed");
  }
  assert.ok(total >= 10, `the robot beat ${total} monsters in 5 games`);
});

test("pulsar: without moving, the ship does not last forever", () => {
  for (const seed of [5, 6, 7]) {
    const g = createGame(seed);
    for (let i = 0; i < 60 * 90 && g.alive; i++) step(g, DT);
    assert.equal(g.alive, false, `seed ${seed}: survived 90 s without moving`);
  }
});

test("pulsar: a bomb falls where the ship is, and hurts only if the ship stays in the red zone", () => {
  // rester dans la zone : l'explosion fait perdre de l'énergie, même juste après un autre coup
  const g = createGame(5); g.spawnAcc = -1e9; g.bombCool = 1e9;
  const b = dropBomb(g, g.x, g.y);
  assert.ok(b.fuse >= 1.3 && b.r >= 10, "the player has time and a visible zone");
  g.inv = 0.5;
  const e0 = g.energy, evs = [];
  for (let i = 0; i < 60 * (b.fuse + 0.1); i++) evs.push(...step(g, DT));
  assert.equal(g.energy, e0 - DAMAGE.bomb);
  assert.ok(evs.some(e => e.type === "bomb" && e.hit));
  // sortir de la zone : aucun dégât
  const h = createGame(5); h.spawnAcc = -1e9; h.bombCool = 1e9;
  const c = dropBomb(h, h.x, h.y); move(h, c.r + 6, 0);
  const e1 = h.energy;
  for (let i = 0; i < 60 * (c.fuse + 0.1); i++) step(h, DT);
  assert.equal(h.energy, e1);
  assert.equal(h.bombs.length, 0, "the bomb is gone after the blast");
  // la bulle protège
  const k = createGame(5); k.spawnAcc = -1e9; k.bombCool = 1e9; k.bubble = BUBBLE_TIME;
  const d = dropBomb(k, k.x, k.y), e2 = k.energy;
  for (let i = 0; i < 60 * (d.fuse + 0.1); i++) step(k, DT);
  assert.equal(k.energy, e2);
});

test("pulsar: bombs come more often, faster and wider at higher levels", () => {
  assert.ok(bombGap(8) < bombGap(1) && bombFuse(8) < bombFuse(1) && bombRadius(8) > bombRadius(1));
  assert.ok(bombFuse(30) >= 1.3, "there is always time to get out");
  // les ennemis pris dans l'explosion sont détruits
  const g = createGame(9); g.spawnAcc = -1e9; g.bombCool = 1e9;
  g.x = g.tx = 6;                                                  // le vaisseau tire loin de la bombe
  const b = dropBomb(g, 60, g.h * 0.6); spawn(g);
  for (const e of g.enemies) Object.assign(e, { x: 60, y: b.y, vy: 0, vx: 0, stopAt: undefined });
  const k0 = g.kills;
  for (let i = 0; i < 60 * (b.fuse + 0.1); i++) step(g, DT);
  assert.ok(g.kills > k0);
});

test("pulsar: in the sky, boats at sea, tanks in the desert, bases in the fields and the jungle", () => {
  assert.deepEqual([1, 2, 3, 4].map(L => GROUND_UNITS[terrain(L)]), ["boat", "base", "base", "tank"]);
  // elles arrivent pendant la vague, une sorte par paysage, et seulement dans le ciel
  const units = theme => { const g = createGame(4, 170, theme); g.energy = 1e9; const seen = new Set();
    for (let L = 1; L <= 4; L++) { g.level = L; g.phase = "wave"; g.phaseT = 0; g.enemies = [];
      for (let i = 0; i < 60 * 12; i++) { step(g, DT); g.phaseT = 0; for (const e of g.enemies) if (e.type === "ground") seen.add(L + ":" + e.unit); } }
    return [...seen].sort(); };
  assert.deepEqual(units("sky"), ["1:boat", "2:base", "3:base", "4:tank"]);
  assert.deepEqual(units("space"), []);
  assert.ok(groundGap(8) < groundGap(1), "more ground units at higher levels");
});

test("pulsar: ground units roll with the landscape, aim at the plane, and can be destroyed", () => {
  const g = createGame(6, 170, "sky"); g.spawnAcc = -1e9; g.groundCool = 1e9; g.bombCool = 1e9; g.energy = 1e9;
  g.x = g.tx = 10;                                                 // l'avion à gauche : ses tirs ratent l'unité
  const e = spawnGround(g, "base"); e.x = 80; e.y = 20; e.cool = 0.01;
  const y0 = e.y, n0 = g.shots.length;
  step(g, DT);
  assert.ok(Math.abs(e.y - y0 - groundSpeed(g.level) * DT) < 1e-9, "moves exactly with the ground");
  assert.equal(g.shots.length - n0, GROUND_STATS.base.burst, "a base fires two shells");
  const s = g.shots.at(-1); assert.ok(s.vx < 0 && s.vy > 0, "shells fly towards the plane");
  // un tank roule de côté
  const t = spawnGround(g, "tank"); const x0 = t.x; t.y = 30; for (let i = 0; i < 30; i++) step(g, DT);
  assert.notEqual(t.x, x0);
  // pas de percussion avec l'avion, qui vole au-dessus
  const h = createGame(6, 170, "sky"); h.spawnAcc = -1e9; h.groundCool = 1e9; h.bombCool = 1e9;
  const u = spawnGround(h, "boat"); u.x = h.x; u.y = h.y; u.cool = 99; const en = h.energy;
  step(h, DT); assert.equal(h.energy, en);
  // nos tirs la détruisent, et elle quitte l'écran par le bas sans exploser
  const k = createGame(6, 170, "sky"); k.spawnAcc = -1e9; k.groundCool = 1e9; k.bombCool = 1e9; k.energy = 1e9;
  const v = spawnGround(k, "boat"); v.x = k.x; v.y = k.y - 40; v.cool = 99; const kills = k.kills;
  for (let i = 0; i < 60 * 3 && !v.dead; i++) step(k, DT);
  assert.ok(v.dead && k.kills === kills + 1);
  const w = spawnGround(k, "boat"); w.x = 90; w.y = k.h - 3; w.cool = 99; const esc = k.escaped;
  for (let i = 0; i < 60 * 3; i++) step(k, DT);
  assert.equal(k.escaped, esc); assert.ok(!k.enemies.includes(w));
});

test("pulsar: armored enemies in space take 5 hits of the focused shot, at every level, and fire heavy purple shells", () => {
  for (const L of [1, 3, 6, 10]) {
    const hits = Math.ceil(armoredHp(L) / weapon(L).dmg);
    assert.equal(hits, ARMOR_HITS, `level ${L}: ${hits} hits`);
    assert.ok(Math.ceil(armoredHp(L) / spreadWeapon(L).dmg) > ARMOR_HITS, "the spread shot needs more hits");
  }
  // ils arrivent pendant la vague, seulement dans l'espace
  const count = theme => { const g = createGame(8, 170, theme); g.energy = 1e9; let n = 0;
    for (let i = 0; i < 60 * 40; i++) { step(g, DT); g.phaseT = Math.min(g.phaseT, 10); n = Math.max(n, g.enemies.filter(e => e.type === "armored").length); } return n; };
  assert.ok(count("space") >= 1); assert.equal(count("sky"), 0);
  // un vrai combat : exactement 5 tirs concentrés le détruisent
  const g = createGame(12); g.spawnAcc = -1e9; g.armorCool = 1e9; g.bombCool = 1e9; g.energy = 1e9; g.fireAcc = -1e9;
  const e = spawnArmored(g); e.cool = 99; e.phase = 0;
  for (let k = 1; k <= ARMOR_HITS; k++) {
    assert.ok(!e.dead, `still alive before hit ${k}`);
    g.bullets.push({ kind: "focus", x: e.x, y: e.y + 1, vx: 0, vy: 0, r: 2, dmg: weapon(1).dmg }); step(g, DT);
  }
  assert.ok(e.dead || !g.enemies.includes(e), "destroyed by the 5th hit");
  // ses tirs (et ceux de la forteresse) sont lourds, ceux des autres non
  const h = createGame(13); h.spawnAcc = -1e9; h.armorCool = 1e9; h.bombCool = 1e9;
  const a = spawnArmored(h); a.y = 40; a.age = 1; a.stopAt = 40; a.cool = 0.001; step(h, DT);
  assert.ok(h.shots.length === 2 && h.shots.every(s => s.heavy && s.r > 2));
  const k = createGame(14); k.level = 8; enemyFire(k, { id: 1, type: "tank", x: 50, y: 30, r: 8 }); enemyFire(k, { id: 2, type: "drone", x: 50, y: 30, r: 4 });
  assert.equal(k.shots.filter(s => s.heavy).length, 12); assert.equal(k.shots.filter(s => !s.heavy).length, 1);
  // la bulle ne les détruit pas, et les percuter coûte cher
  const m = createGame(15); m.spawnAcc = -1e9; m.armorCool = 1e9; m.bombCool = 1e9;
  const b = spawnArmored(m); Object.assign(b, { x: m.x, x0: m.x, y: m.y, stopAt: m.y, phase: 0, cool: 99 }); const en = m.energy;
  step(m, DT); assert.equal(m.energy, en - DAMAGE.ramTank); assert.ok(!b.dead);
});

test("pulsar: our shots grow and change colour with every level", () => {
  for (let L = 1; L < 8; L++) {
    assert.ok(weapon(L + 1).r > weapon(L).r && spreadWeapon(L + 1).r > spreadWeapon(L).r, `bigger at level ${L + 1}`);
    assert.notEqual(shotColor(L + 1, "focus"), shotColor(L, "focus"));
    assert.notEqual(shotColor(L + 1, "spread"), shotColor(L, "spread"));
  }
  assert.equal(new Set(SHOT_COLORS.focus).size, SHOT_COLORS.focus.length, "all colours differ");
  assert.equal(shotColor(SHOT_COLORS.focus.length + 1), shotColor(1), "then the cycle starts again");
});

test("pulsar: our shots destroy enemy shots, which take 2 hits", () => {
  assert.equal(SHOT_HITS, 2);
  const setup = () => { const g = createGame(16); g.spawnAcc = -1e9; g.armorCool = 1e9; g.bombCool = 1e9; g.fireAcc = -1e9; g.energy = 1e9; return g; };
  // un tir ennemi qui descend, et nos tirs qui montent droit dessus, très vite (on vérifie qu'ils ne passent pas à travers)
  const shell = g => { const s = { x: 50, y: 60, vx: 0, vy: 60, r: 1.7 }; g.shots.push(s); return s; };
  const bullet = (g, kind, y) => { const b = { kind, x: 50, y, vx: 0, vy: -250, r: 1.4, dmg: 1 }; g.bullets.push(b); return b; };
  // éventail : chaque petit tir s'arrête à la touche ; il en faut 2
  let g = setup(), s = shell(g); const b1 = bullet(g, "spread", 66);
  step(g, DT); assert.ok(!s.dead && s.hits === 1 && !g.bullets.includes(b1), "first hit: the enemy shot holds, our shot is spent");
  bullet(g, "spread", s.y + 6); step(g, DT);
  assert.ok(!g.shots.includes(s) && g.shotDowns === 1, "second hit destroys it");
  // concentré : il traverse, mais ne touche qu'une fois le même tir ennemi
  g = setup(); s = shell(g); const f = bullet(g, "focus", 66);
  for (let i = 0; i < 10; i++) step(g, DT);
  assert.ok(!s.dead && s.hits === 1, "one focused shot = one hit, even passing through");
  assert.ok(f.y < s.y, "the focused shot went on");
  bullet(g, "focus", s.y + 6); step(g, DT);
  assert.ok(!g.shots.includes(s));
  // un tir ennemi touché une seule fois fait toujours mal
  g = setup(); s = shell(g); s.hits = 1; s.x = g.x; s.y = g.y - 1; s.vy = 0; g.inv = 0; const e0 = g.energy;
  step(g, DT); assert.ok(g.energy < e0);
});
