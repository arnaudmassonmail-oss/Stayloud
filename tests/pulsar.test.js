// PULSAR : la logique du jeu de tir spatial (public/pulsar/game.js), sans navigateur.
import { test } from "node:test"; import assert from "node:assert/strict";
import { createGame, step, move, weapon, spawnRate, toughness, fireBoost, spawn, enemyFire, LEVEL_TIME, MAX_ENERGY, DAMAGE, ENERGY_PICKUP, WORLD_W, TYPES } from "../public/pulsar/game.js";

const DT = 1 / 60;

test("pulsar: same seed gives the same game, another seed another game", () => {
  const run = seed => { const g = createGame(seed); for (let i = 0; i < 600; i++) step(g, DT); return g.enemies.map(e => `${e.type}${e.x.toFixed(2)}`).join(","); };
  assert.equal(run(42), run(42));
  assert.notEqual(run(42), run(43));
});

test("pulsar: shots get bigger and more numerous with the level", () => {
  let prev = weapon(1);
  for (let L = 2; L <= 12; L++) {
    const w = weapon(L);
    assert.ok(w.r >= prev.r && w.dmg > prev.dmg && w.streams >= prev.streams, `level ${L}`);
    prev = w;
  }
  assert.equal(weapon(1).streams, 1); assert.equal(weapon(3).streams, 2); assert.equal(weapon(10).streams, 5);
  assert.ok(weapon(10).r > weapon(1).r * 3);
});

test("pulsar: enemies get more numerous, tougher and more varied", () => {
  assert.ok(spawnRate(1) >= 1.5, "plenty of enemies from the start");
  assert.ok(spawnRate(8) > spawnRate(1) * 3);
  assert.ok(fireBoost(8) > fireBoost(1));
  assert.ok(toughness(5) > toughness(1));
  const kinds = level => { const g = createGame(9); g.level = level; for (let i = 0; i < 300; i++) spawn(g); return new Set(g.enemies.map(e => e.type)); };
  assert.deepEqual([...kinds(1)], ["drone"]);
  assert.equal(kinds(6).size, Object.keys(TYPES).length);
});

test("pulsar: the level goes up every 20 seconds", () => {
  const g = createGame(1); g.energy = 1e9;
  const levels = [];
  for (let i = 0; i < 60 * LEVEL_TIME * 2.5; i++) for (const e of step(g, DT)) if (e.type === "level") levels.push(e.level);
  assert.deepEqual(levels, [2, 3]);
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
  for (const type of Object.keys(TYPES)) {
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

test("pulsar: energy cells give energy back, without going over the maximum", () => {
  const g = createGame(12); g.spawnAcc = -1e9; g.energy = 50;
  g.items.push({ id: 1, type: "energy", x: g.x, y: g.y });
  step(g, DT); assert.equal(g.energy, 50 + ENERGY_PICKUP);
  g.items.push({ id: 2, type: "energy", x: g.x, y: g.y }, { id: 3, type: "energy", x: g.x, y: g.y });
  step(g, DT); assert.equal(g.energy, MAX_ENERGY);
});

// Un pilote automatique : il évite ce qui arrive sur lui et se place sous le méchant le plus proche.
function bot(g) {
  let best = g.x, bestScore = -1e9;
  for (let x = 5; x <= WORLD_W - 5; x += 2.5) {
    let s = -Math.abs(x - g.x) * 0.05;
    for (const e of g.enemies) {
      const dy = g.y - e.y; if (dy < -8 || dy > 70) continue;
      if (Math.abs(e.x - x) < e.r + 6 + dy * 0.08) s -= 100 / (1 + Math.max(0, dy) * 0.1);
    }
    for (const sh of g.shots) {
      const dy = g.y - sh.y; if (dy < -4 || dy > 60) continue;
      const tHit = Math.max(0, dy) / Math.max(1, sh.vy), xAt = sh.x + sh.vx * tHit;
      if (Math.abs(xAt - x) < 8) s -= 120 / (1 + Math.max(0, dy) * 0.1);
    }
    const target = g.enemies.filter(e => e.y < g.y - 30).sort((a, b) => b.y - a.y)[0];
    if (target) s -= Math.abs(target.x - x) * 0.15;
    if (s > bestScore) { bestScore = s; best = x; }
  }
  move(g, best - g.tx, 0);
}

test("pulsar: a simple robot pilot usually survives for minutes and kills a lot", () => {
  // Le jeu est difficile : on demande que le robot tienne 2 minutes dans au moins 4 parties sur 5.
  let survived = 0;
  for (const seed of [3, 17, 123, 4567, 98765]) {
    const g = createGame(seed, 170);
    for (let i = 0; i < 60 * 120 && g.alive; i++) { bot(g); step(g, DT); }
    if (g.alive) {
      survived++;
      assert.ok(g.level >= 6 && g.kills > 300, `seed ${seed}: level ${g.level}, kills ${g.kills}`);
      assert.ok(g.enemies.length < 120 && g.bullets.length < 250 && g.shots.length < 400, "old objects are removed");
    }
  }
  assert.ok(survived >= 4, `the robot survived 2 minutes in ${survived} races of 5`);
});

test("pulsar: without moving, the ship does not last forever", () => {
  for (const seed of [5, 6, 7]) {
    const g = createGame(seed);
    for (let i = 0; i < 60 * 90 && g.alive; i++) step(g, DT);
    assert.equal(g.alive, false, `seed ${seed}: survived 90 s without moving`);
  }
});
