// BITUME : la logique du jeu de course (public/bitume/game.js), sans navigateur.
import { test } from "node:test"; import assert from "node:assert/strict";
import { createGame, step, steer, steerTo, score, makeRoad, speedFor, laneX, spawnRow, rowGap, LANES, LANE_W, HALF_ROAD, CAR_L, MAX_SPEED, STEER_SPEED } from "../public/bitume/game.js";

const DT = 1 / 60;

test("bitume: same seed gives the same race, another seed another race", () => {
  const sig = g => g.traffic.map(c => `${c.lane}@${c.y.toFixed(3)}`).join(",") + "|" + g.roadX(900).toFixed(4);
  assert.equal(sig(createGame(42)), sig(createGame(42)));
  assert.notEqual(sig(createGame(42)), sig(createGame(43)));
});

test("bitume: the road starts straight and never turns faster than the car can steer", () => {
  for (const seed of [1, 2, 3, 99, 2024]) {
    const road = makeRoad(seed);
    assert.equal(road(0), 0); assert.ok(Math.abs(road(20)) < 0.2);
    let maxSlope = 0;
    for (let y = 0; y < 20000; y += 0.5) maxSlope = Math.max(maxSlope, Math.abs(road(y + 0.5) - road(y)) / 0.5);
    assert.ok(maxSlope * MAX_SPEED < STEER_SPEED * 0.6, `seed ${seed}: slope ${maxSlope.toFixed(3)}`);
  }
});

test("bitume: a row never blocks the three lanes, rows are far enough apart", () => {
  for (const seed of [5, 6, 7, 8]) {
    const g = createGame(seed);
    for (const y of [0, 800, 3000, 10000]) { g.y = y; g.nextRow = Math.max(g.nextRow, y + 40); for (let i = 0; i < 40; i++) spawnRow(g); }
    const rows = new Map();
    for (const c of g.traffic) { const k = Math.round(c.y / 8); if (!rows.has(k)) rows.set(k, new Set()); rows.get(k).add(c.lane); }
    for (const lanes of rows.values()) assert.ok(lanes.size < LANES);
    const ys = [...new Set(g.traffic.map(c => Math.round(c.y)))].sort((a, b) => a - b);
    for (let i = 1; i < ys.length; i++) assert.ok(ys[i] - ys[i - 1] < 3 || ys[i] - ys[i - 1] >= rowGap(speedFor(0)) * 0.95, "rows apart");
  }
});

test("bitume: the car accelerates, steers and keeps its lane in the bends", () => {
  const g = createGame(11);
  g.traffic = []; g.items = []; g.nextRow = 1e9;
  for (let i = 0; i < 60; i++) step(g, DT);
  assert.ok(g.speed > 16 && g.y > 10);
  steer(g, LANE_W);
  for (let i = 0; i < 30; i++) step(g, DT);
  assert.ok(Math.abs(g.x - g.roadX(g.y) - laneX(2)) < 0.3, "moved one lane to the right");
  for (let i = 0; i < 60 * 20; i++) step(g, DT);
  assert.ok(Math.abs(g.x - g.roadX(g.y) - laneX(2)) < 0.8, "still in its lane after the bends");
  assert.ok(g.speed <= MAX_SPEED + 1e-9);
});

test("bitume: leaving the road slows the car down", () => {
  const g = createGame(12);
  g.traffic = []; g.items = []; g.nextRow = 1e9;
  for (let i = 0; i < 120; i++) step(g, DT);
  const fast = g.speed;
  steer(g, 100);
  for (let i = 0; i < 120; i++) step(g, DT);
  assert.ok(g.offroad); assert.ok(g.speed < fast * 0.75);
  assert.ok(g.x - g.roadX(g.y) < HALF_ROAD + 2.3, "the grass has an edge");
});

test("bitume: hitting a car ends the race, coins and nitro work", () => {
  const g = createGame(13);
  g.nextRow = 1e9; g.traffic = [];
  g.items = [{ id: 1, type: "coin", lane: 1, y: 6 }, { id: 2, type: "nitro", lane: 1, y: 9 }];
  g.traffic = [{ id: 3, lane: 1, y: 26, color: 0, hit: false }];
  const seen = [];
  for (let i = 0; i < 60 * 5; i++) seen.push(...step(g, DT).map(e => e.type));
  assert.equal(g.coins, 1);
  assert.ok(seen.includes("nitro") && seen.includes("smash"), "with nitro the car pushes the traffic away");
  assert.ok(g.alive);
  g.nitro = 0; g.speed = speedFor(g.y);
  g.traffic = [{ id: 4, lane: 1, y: g.y + 15, color: 0, hit: false }];
  for (let i = 0; i < 60 * 6 && g.alive; i++) seen.push(...step(g, DT).map(e => e.type));
  assert.equal(g.alive, false); assert.ok(seen.includes("crash"));
  assert.deepEqual(step(g, DT), []);
  assert.ok(score(g) > 25);
});

// Un pilote automatique simple : il vise la voie dont la prochaine voiture est la plus loin.
function bot(g) {
  const c = g.roadX(g.y);
  const clear = lane => {
    let d = 1e9;
    for (const car of g.traffic) if (!car.hit && car.lane === lane && car.y > g.y - CAR_L) d = Math.min(d, car.y - g.y);
    return d;
  };
  const cur = Math.max(0, Math.min(LANES - 1, Math.round((g.x - c) / LANE_W + (LANES - 1) / 2)));
  let best = cur;
  if (clear(cur) < 70) for (let l = 0; l < LANES; l++) if (clear(l) > clear(best) + 4) best = l;
  // Ne pas traverser une voie occupée juste devant.
  if (Math.abs(best - cur) === 2 && clear(1) < 8) best = cur;
  steerTo(g, c + laneX(best));
}

test("bitume: a simple robot driver survives long races", () => {
  for (const seed of [3, 17, 123, 4567, 98765]) {
    const g = createGame(seed);
    for (let i = 0; i < 60 * 180 && g.alive; i++) { bot(g); step(g, DT); }
    assert.ok(g.alive, `seed ${seed}: crashed at t=${g.t.toFixed(1)}s, y=${g.y.toFixed(0)}`);
    assert.ok(g.speed > MAX_SPEED * 0.9, "reached top speed");
    assert.ok(g.traffic.length < 60 && g.items.length < 100, "old cars and items are removed");
  }
});
