// GRIBOUILLES : les règles du jeu (public/gribouilles/game.js), sans navigateur.
import { test } from "node:test"; import assert from "node:assert/strict"; import fs from "node:fs";
import { createGame, step, autopilot, addGate, attack, hitBoss, team, foeKind, bossHp, ease, helpFor, MODES, foeFireGap, foeShotSpeed, foeShotCost, attackGap, START, WAVE, TEAMS, FIRE, BOLT, ARMOR } from "../public/gribouilles/game.js";

const DT = 1 / 60, DIR = new URL("../public/gribouilles/", import.meta.url);
const play = (seed, aim, max = 300, level = 1) => { const g = createGame(seed, level); while (!g.over && g.t < max) { step(g, DT, aim(g)); g.events.length = 0; } return g; };
const arena = (level = 1, n = 60) => { const g = createGame(1, level); g.n = n; g.foes = []; g.gates = []; g.gateIn = 99; g.row = 999; g.boss = { x: -.48, z: 40, hp: 1e6, max: 1e6, cd: 99, bite: 9, hit: 0, t: 0, act: 0, armor: team(level).id === "orange" }; return g; };

test("gribouilles: same seed, same game", () => {
  const run = s => { const g = play(s, autopilot, 20); return [g.n, g.kills, g.foes.length].join(); };
  assert.equal(run(4), run(4)); assert.notEqual(run(4), run(5));
});
test("gribouilles: staying on one side loses, switching sides reaches the monsters", () => {
  for (let s = 1; s <= 4; s++) {
    assert.ok(play(s, () => .5, 60).over, "always right: the horde wins");
    assert.equal(play(s, g => -.5 + .4 * Math.sin(g.t * 2), 450).over, true, "always left: too few heroes in the end");
  }
  const runs = [1, 2, 3, 4, 5, 6].map(s => play(s, autopilot));
  assert.ok(runs.filter(g => g.bosses >= 2).length >= 5, "the autopilot beats at least 2 monsters: " + runs.map(g => g.bosses));
});
test("gribouilles: shooting a gate raises it, walking through gives or takes heroes", () => {
  const g = arena(); g.boss = null; g.x = .5; g.gates.push({ x0: .06, x1: .97, z: 50, v: -5, p: 0, hit: 0 }); const n = g.n; let top = -5;
  while (g.gates.length) { step(g, DT, .5); top = g.gates[0]?.v ?? top; }
  assert.ok(top > 0, "turned green: " + top); assert.equal(g.n, n + top);
  g.gates.push({ x0: .06, x1: .97, z: 1.1, v: -8, p: 0, hit: 0 }); const m = g.n; step(g, DT, .5); assert.equal(g.n, m - 8);
});
test("gribouilles: an enemy reaching the troop takes one hero", () => {
  const g = arena(); g.boss = null; g.foes.push({ x: g.x, z: 1.5, hp: 1e6, kind: 0, k: 1 }); step(g, DT, g.x); assert.equal(g.n, 59); assert.equal(g.foes.length, 0);
});
test("gribouilles: each team has its own colour, monster and attack, then teams mix", () => {
  assert.deepEqual([1, 2, 3, 4, 5].map(l => team(l).id), ["vert", "bleu", "orange", "rose", "vert"]);
  assert.deepEqual([1, 2, 3, 4].map(l => foeKind(l, .1)), [0, 1, 2, 3]);
  assert.equal(new Set([.05, .15, .25, .35, .9].map(r => foeKind(5, r))).size, 4);
  for (const t of TEAMS) for (const f of [t.foe, t.boss, "hero"]) assert.ok(fs.existsSync(new URL(f + ".png", DIR)), f);
});
test("gribouilles: every attack hurts whoever stays and misses whoever dodges", () => {
  for (const level of [1, 2, 3, 4]) {
    const run = dodge => { let lost = 0; for (let k = 0; k < 8; k++) { const g = arena(level); g.x = -.4 + k * .1; g.rand = createGame(k, level).rand; const x0 = g.x; attack(g); for (let i = 0; i < 60 * 5 && !g.over; i++) step(g, DT, dodge ? autopilot({ ...g, boss: null }) : x0); lost += 60 - g.n; } return lost; };
    const stay = run(false), move = run(true); assert.ok(stay > 15, `level ${level}: staying costs ${stay}`); assert.ok(move < stay * .35, `level ${level}: dodging costs ${move} against ${stay}`);
  }
  assert.ok(FIRE.fuse > 1 && BOLT.fuse > .7, "time to react");
});
test("gribouilles: the orange monster's shell breaks before it takes full damage", () => {
  const g = arena(3); g.boss.hp = g.boss.max = 1000; hitBoss(g, 100); assert.equal(Math.round(1000 - g.boss.hp), 67);
  while (g.boss.armor) hitBoss(g, 50); assert.equal(g.boss.hp, 1000 * (1 - ARMOR)); hitBoss(g, 100); assert.equal(g.boss.hp, 500);
});
test("gribouilles: levels get harder and one can restart at a level", () => {
  for (let l = 1; l < 12; l++) { assert.ok(bossHp(l + 1, 50) > bossHp(l, 50)); assert.ok(attackGap(l + 1) <= attackGap(l)); }
  const g = createGame(1, 3); assert.equal(g.lv, 3); assert.ok(g.n > START); assert.ok(WAVE > 20); addGate(g, 50); assert.ok(g.gates.length > 2);
});
test("gribouilles: the offline copy lists files that exist", () => {
  const list = fs.readFileSync(new URL("sw.js", DIR), "utf8").match(/FILES = \[(.*)\]/)[1].match(/\.\/[^']+/g); assert.ok(list.length > 12); for (const f of list) assert.ok(fs.existsSync(new URL(f, DIR)), f);
});
test("gribouilles: the monsters bear the names the children chose, in the game and in the menu", () => {
  const html = fs.readFileSync(new URL("index.html", DIR), "utf8");
  assert.deepEqual(TEAMS.map(t => t.name), ["Glue Glue", "Yoyo", "Crabo", "Plein d'pieds"]); for (const t of TEAMS) assert.ok(html.includes(`<figcaption>${t.name}</figcaption>`), t.name);
});
test("gribouilles: a beginner (slow, badly aimed) passes the first level, and each stage gets harder", () => {
  const rate = level => {
    let wins = 0;
    for (let s = 1; s <= 12; s++) {
      const g = createGame(s, level), r = createGame(s + 99).rand; let next = 0, now = 0, then = 0;
      while (!g.over && g.lv === level && g.t < 150) { if (g.t >= next) { next = g.t + .5; now = then; then = autopilot(g, r() < .4) + (r() - .5) * .4; } step(g, 1 / 30, now); g.events.length = 0; }
      if (g.lv > level) wins++;
    }
    return wins;
  };
  const [a, d, h] = [1, 5, 8].map(rate); assert.ok(a >= 10, `level 1: ${a}/12`); assert.ok(d < a && h < d && h <= 3, `levels 1, 5, 8: ${a}, ${d}, ${h}`);
});
test("gribouilles: enemies shoot back, faster and harder with the level, and one can dodge", () => {
  for (let l = 1; l < 12; l++) { assert.ok(foeFireGap(l + 1) < foeFireGap(l)); assert.ok(foeShotSpeed(l + 1) >= foeShotSpeed(l)); assert.ok(foeShotCost(l + 1, 100) >= foeShotCost(l, 100)); }
  const duel = move => { const g = arena(1); g.boss = null; g.x = -.4; g.shots = []; g.foeFire = 99; g.fire = 99; g.foeShots.push({ x: -.4, z: 30, v: 26, vx: 0, kind: 0 }); const n = g.n; for (let i = 0; i < 150; i++) step(g, DT, move); return n - g.n; };
  assert.ok(duel(-.4) >= 1, "staying is hit"); assert.equal(duel(.6), 0, "moving away is safe");
  const g = createGame(3); let seen = 0; for (let i = 0; i < 60 * 8 && !g.over; i++) { step(g, DT, autopilot(g)); seen = Math.max(seen, g.foeShots.length); } assert.ok(seen > 0, "the horde does shoot");
});
test("gribouilles: failing a level gives more heroes at the next try", () => {
  assert.deepEqual([0, 1, 3, 9].map(helpFor), [0, 10, 30, 40]); assert.equal(createGame(1, 2, helpFor(2)).n, createGame(1, 2).n + 20);
  for (let l = 1; l < 12; l++) assert.ok(ease(l + 1) >= ease(l));
});
test("gribouilles: easy mode is much gentler than hard mode, and both can be lost", () => {
  const E = MODES.easy, H = MODES.hard; assert.ok(E.hurt < H.hurt && E.boss < H.boss && E.gap > H.gap && E.speed < H.speed && E.rest > H.rest);
  assert.equal(createGame(1).mode, "hard"); assert.equal(createGame(1, 1, 0, "easy").M, E);
  const wins = mode => { let w = 0; for (let s = 1; s <= 10; s++) { const g = createGame(s, 6, 0, mode), r = createGame(s + 99).rand; let next = 0, now = 0, then = 0;
    while (!g.over && g.lv === 6 && g.t < 150) { if (g.t >= next) { next = g.t + .5; now = then; then = autopilot(g, r() < .4) + (r() - .5) * .4; } step(g, 1 / 30, now); g.events.length = 0; } if (g.lv > 6) w++; } return w; };
  const e = wins("easy"), h = wins("hard"); assert.ok(e >= 7 && e > h + 3, `level 6, beginner: easy ${e}, hard ${h}`);
  const g = createGame(2, 1, 0, "easy"); while (!g.over && g.t < 60) step(g, DT, .5); assert.ok(g.over, "ignoring the horde still loses");
});
