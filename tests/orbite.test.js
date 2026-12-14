// ORBITE : la logique du jeu (public/orbite/game.js), sans navigateur.
import { test } from "node:test"; import assert from "node:assert/strict";
import { createGame, step, tap, speedFor, minCrossGap, spawnPattern, RINGS, MAX_SPEED, SWITCH_TIME } from "../public/orbite/game.js";

const DT = 1 / 60;

test("orbite: same seed gives the same game, another seed another game", () => {
  const sig = g => g.objects.map(o => `${o.type}${o.lane}@${o.angle.toFixed(4)}`).join(",");
  assert.equal(sig(createGame(42)), sig(createGame(42)));
  assert.notEqual(sig(createGame(42)), sig(createGame(43)));
});

test("orbite: the satellite moves forward and changes orbit when tapped", () => {
  const g = createGame(1);
  step(g, DT); assert.ok(g.angle > 0);
  assert.equal(g.lanePos, 0);
  tap(g);
  for (let i = 0; i < Math.ceil(SWITCH_TIME / DT) + 1; i++) step(g, DT);
  assert.equal(g.lanePos, 1);
  tap(g);
  step(g, DT); assert.ok(g.lanePos < 1 && g.lanePos > 0, "the switch takes some time");
});

test("orbite: speed grows with the score but stays capped", () => {
  assert.ok(speedFor(10) > speedFor(0));
  assert.equal(speedFor(10000), MAX_SPEED);
});

test("orbite: rocks on different orbits are always far enough apart to switch", () => {
  for (const seed of [1, 7, 99, 2024, 31337]) {
    const g = createGame(seed);
    for (const score of [0, 5, 15, 30, 60, 120]) { g.score = score; for (let i = 0; i < 40; i++) spawnPattern(g); }
    const rocks = g.objects.filter(o => o.type === "rock").sort((a, b) => a.angle - b.angle);
    const need = minCrossGap(speedFor(0)) * 0.99;
    for (let i = 1; i < rocks.length; i++) {
      if (rocks[i].lane !== rocks[i - 1].lane) assert.ok(rocks[i].angle - rocks[i - 1].angle >= need, `seed ${seed}: gap between rocks ${i - 1} and ${i}`);
    }
    // Pas deux rochers face à face : une des deux orbites est toujours libre.
    for (const a of rocks) for (const b of rocks) if (a.lane !== b.lane) assert.ok(Math.abs(a.angle - b.angle) > 0.2);
  }
});

test("orbite: hitting a rock ends the game, collecting a gem scores", () => {
  const g = createGame(5);
  g.objects = [{ id: 1, type: "gem", lane: 0, angle: 0.1, hit: false }, { id: 2, type: "rock", lane: 0, angle: 0.5, hit: false }];
  g.nextAngle = 1e9;
  const seen = [];
  for (let i = 0; i < 200 && g.alive; i++) seen.push(...step(g, DT).map(e => e.type));
  assert.equal(g.score, 1);
  assert.ok(seen.includes("gem") && seen.includes("crash"));
  assert.equal(g.alive, false);
  assert.equal(tap(g), false, "no tapping after the crash");
  assert.deepEqual(step(g, DT), []);
});

test("orbite: ten gems in a row are worth double", () => {
  const g = createGame(6);
  g.objects = Array.from({ length: 12 }, (_, i) => ({ id: i + 1, type: "gem", lane: 0, angle: 0.2 + i * 0.2, hit: false }));
  g.nextAngle = 1e9;
  for (let i = 0; i < 400; i++) step(g, DT);
  assert.equal(g.streak, 12);
  assert.equal(g.score, 9 + 3 * 2);
});

// Un joueur automatique simple : il change d'orbite quand un rocher arrive sur la sienne
// et que l'autre est libre. S'il tient longtemps, les parties sont jouables.
function bot(g) {
  const sp = speedFor(g.score), look = sp * (SWITCH_TIME + 0.12) + 0.16;
  const danger = lane => g.objects.some(o => o.type === "rock" && !o.hit && o.lane === lane && o.angle > g.angle - 0.12 && o.angle < g.angle + look);
  if (g.lane === g.lanePos && danger(g.lane) && !danger(1 - g.lane)) tap(g);
}

test("orbite: a simple robot player survives long games", () => {
  for (const seed of [3, 11, 123, 4567, 98765]) {
    const g = createGame(seed);
    for (let i = 0; i < 60 * 240 && g.alive; i++) { bot(g); step(g, DT); }
    assert.ok(g.alive, `seed ${seed}: crashed at t=${g.t.toFixed(1)}s, score ${g.score}`);
    assert.ok(g.score > 40, `seed ${seed}: scored ${g.score}`);
    assert.ok(g.objects.length < 80, "old objects are removed");
  }
});

test("orbite: the rings are inside the screen and apart", () => {
  assert.ok(RINGS[0] < RINGS[1] && RINGS[1] < 0.5);
});
