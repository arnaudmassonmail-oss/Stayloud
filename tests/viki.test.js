// VIKI : la logique du jeu (public/viki/game.js) et ses dessins (art.js), sans navigateur.
import { test } from "node:test"; import assert from "node:assert/strict";
import { createGame, step, jump, point, spawnHen, spawnMan, shockState, segDist, WORLD_W, WORLD_H, HEN_COUNT, HENS_PER_LEVEL, LIVES, POINT_NEED, POINT_TIME, SAFE_TIME, TEAM, BAT_REACH, TASER_REACH, HENS } from "../public/viki/game.js";
import * as art from "../public/viki/art.js";

const DT = 1 / 60, STILL = { x: 0, y: 0 };
const empty = seed => { const g = createGame(seed); g.fences = []; g.men = []; g.safe = 0; g.goldIn = 1e9; for (const h of g.hens) { h.x = 60; h.y = 60; } g.events = []; return g; };
const run = (g, sec, dir = STILL) => { const ev = []; for (let i = 0; i < sec * 60; i++) ev.push(...step(g, dir, DT)); return ev; };

test("viki: same seed gives the same garden", () => {
  const sig = g => JSON.stringify([g.fences, g.hens]);
  assert.equal(sig(createGame(5)), sig(createGame(5))); assert.notEqual(sig(createGame(5)), sig(createGame(6)));
});

test("viki: fences leave the start free and room to pass on both sides", () => {
  for (let s = 0; s < 200; s++) for (const f of createGame(s).fences) {
    assert.ok(f.x >= 85 && f.x + f.w <= WORLD_W - 85, "gap on both sides");
    assert.ok(Math.abs(f.y - WORLD_H / 2) > 60 || f.x > WORLD_W / 2 + 60 || f.x + f.w < WORLD_W / 2 - 60, "start is free");
  }
});

test("viki: she runs, stays in the garden, and catches every kind of hen", () => {
  const g = empty(1); run(g, 10, { x: 1, y: 1 });
  assert.ok(g.x <= WORLD_W && g.y <= WORLD_H);
  for (const kind of Object.keys(HENS)) {
    const h = empty(2); h.hens = [h.hens[0]]; Object.assign(h.hens[0], { kind, x: h.x + 45, y: h.y });
    const e = step(h, STILL, DT).find(v => v.type === "eat");
    assert.equal(e.pts, HENS[kind].points); assert.equal(h.points, HENS[kind].points);
  }
  assert.ok(Math.max(...Object.values(HENS).map(h => h.speed)) < 255 * 0.75, "every hen can be caught");
});

test("viki: combo multiplies points, then runs out", () => {
  const g = empty(3);
  const feed = () => { g.hens[0].kind = "w"; g.hens[0].x = g.x + 30; g.hens[0].y = g.y; return step(g, STILL, DT).find(e => e.type === "eat").pts; };
  assert.deepEqual([feed(), feed(), feed()], [1, 2, 3]);
  run(g, 3); assert.equal(g.combo, 0);
});

test("viki: the point freezes the hens once charged", () => {
  const g = empty(4); assert.equal(point(g), false);
  g.charge = POINT_NEED; assert.ok(point(g)); assert.equal(g.charge, 0);
  const h = g.hens[0]; h.x = g.x + 100; h.y = g.y; step(g, STILL, DT); const x = h.x;
  run(g, POINT_TIME - 0.2); assert.equal(h.x, x); run(g, 1); assert.notEqual(h.x, x);
});

test("viki: barbed wire hurts, jumping over it does not, electric fence only when it is on", () => {
  const wire = () => { const g = empty(7); g.fences = [{ kind: "barbed", x: g.x - 80, y: g.y - 60, w: 160, phase: 0 }]; return g; };
  let g = wire(); run(g, 0.5, { x: 0, y: -1 }); assert.equal(g.lives, LIVES - 1);
  g = wire(); jump(g); run(g, 0.55, { x: 0, y: -1 }); assert.equal(g.lives, LIVES); assert.ok(g.y < WORLD_H / 2 - 80);
  g = empty(7); const f = { kind: "shock", x: g.x - 80, y: g.y, w: 160, phase: 0 }; g.fences = [f]; g.t = 0;
  while (shockState(f, g.t + DT) !== "on") { step(g, STILL, DT); assert.equal(g.lives, LIVES); }
  run(g, 0.1); assert.equal(g.lives, LIVES - 1);
});

test("viki: slippers, bat and taser hit a dog that stays put, with a short protection after", () => {
  for (const [kind, d, by] of [["s", 200, "slipper"], ["b", 200, "bat"], ["t", 180, "taser"]]) {
    const g = empty(8), m = spawnMan(g, kind); m.x = g.x + d; m.y = g.y; m.wait = 0;
    let hit = null; for (let i = 0; i < 60 * 8 && !hit; i++) { hit = step(g, STILL, DT).find(e => e.type === "hurt"); }
    assert.equal(hit?.by, by); assert.ok(g.safe > SAFE_TIME - 0.1);
  }
});

test("viki: every attack can be dodged", () => {
  let g = empty(9), m = spawnMan(g, "t"); Object.assign(m, { x: g.x + 180, y: g.y, wait: 0 }); step(g, STILL, DT);
  assert.equal(m.state, "aim"); run(g, 1.5, { x: 0, y: 1 }); assert.equal(g.lives, LIVES, "leaves the taser line in time");
  g = empty(9); m = spawnMan(g, "b"); Object.assign(m, { x: g.x + 60, y: g.y, wait: 0 }); step(g, STILL, DT);
  assert.equal(m.state, "wind"); run(g, 1, { x: -1, y: 0 }); assert.equal(g.lives, LIVES, "runs away from the bat");
  g = empty(9); g.slippers = [{ x: g.x + 90, y: g.y, vx: -300, vy: 0, life: 2, max: 2 }]; jump(g); run(g, 0.6); assert.equal(g.lives, LIVES, "jumps over the slipper");
  assert.ok(TASER_REACH > BAT_REACH); assert.equal(segDist(0, 5, -10, 0, 10, 0), 5);
});

test("viki: neighbours arrive one by one, a bone gives a life back, three hits end the game", () => {
  const g = empty(10); g.men = []; g.safe = 1e9;
  for (let i = 0; i < HENS_PER_LEVEL * 12; i++) { g.hens[0].x = g.x + 30; g.hens[0].y = g.y; step(g, STILL, DT); }
  assert.equal(g.men.length, TEAM.length); assert.ok(g.level > 12); assert.ok(g.bones.length >= 3);
  g.lives = 1; g.bones = [{ x: g.x, y: g.y }]; step(g, STILL, DT); assert.equal(g.lives, 2);
  const d = empty(11); d.fences = [{ kind: "barbed", x: 0, y: d.y, w: WORLD_W, phase: 0 }]; let ev = [];
  for (let i = 0; i < 60 * 20 && d.alive; i++) { d.y = d.fences[0].y; ev = step(d, STILL, DT); }
  assert.equal(d.alive, false); assert.equal(ev.at(-1).type, "over"); assert.deepEqual(step(d, STILL, DT), []);
});

test("viki: the golden hen comes and goes", () => {
  const g = empty(12); g.goldIn = 0.1; g.safe = 1e9; const ev = run(g, 0.3); assert.ok(ev.some(e => e.type === "gold"));
  const h = g.hens.find(v => v.kind === "g"); h.x = 900; h.y = 1200; run(g, 11.5); assert.ok(g.hens.includes(h)); run(g, 1); assert.ok(!g.hens.includes(h));
  assert.equal(g.hens.length, HEN_COUNT);
});

// Un joueur automatique : il court vers la poule la plus proche et s'écarte des dangers.
function bot(g) {
  let best = null, bd = 1e9;
  for (const h of g.hens) { let d = Math.hypot(h.x - g.x, h.y - g.y); for (const m of g.men) if (Math.hypot(h.x - m.x, h.y - m.y) < 130) d += 400; if (d < bd) { bd = d; best = h; } }
  let x = (best.x - g.x) / (bd % 400 || 1), y = (best.y - g.y) / (bd % 400 || 1); const n = Math.hypot(x, y) || 1; x /= n; y /= n;
  for (const m of g.men) {
    const d = Math.hypot(g.x - m.x, g.y - m.y) || 1, r = m.kind === "b" ? 170 : 120;
    if (d < r) { x += (g.x - m.x) / d * 3 * (1 - d / r); y += (g.y - m.y) / d * 3 * (1 - d / r); }
    if ((m.state === "aim" || m.state === "zap") && segDist(g.x, g.y, m.x, m.y, m.x + Math.cos(m.a) * TASER_REACH, m.y + Math.sin(m.a) * TASER_REACH) < 60) {
      const s = Math.sign((g.x - m.x) * -Math.sin(m.a) + (g.y - m.y) * Math.cos(m.a)) || 1; x += -Math.sin(m.a) * s * 2.5; y += Math.cos(m.a) * s * 2.5;
    }
  }
  for (const s of g.slippers) if (Math.hypot(s.x - g.x, s.y - g.y) < 75) jump(g);
  for (const f of g.fences) if (Math.abs(g.y - f.y) < 45 && g.x > f.x - 35 && g.x < f.x + f.w + 35 && Math.sign(f.y - g.y) === Math.sign(y)) { if (!jump(g) && !g.air) y = Math.sign(g.y - f.y) * 0.6; }
  if (g.charge >= POINT_NEED) point(g);
  return { x, y };
}
test("viki: a simple robot player eats many hens, a lazy one loses", () => {
  const eaten = [];
  for (let s = 1; s <= 15; s++) {
    const g = createGame(s); for (let i = 0; i < 60 * 240 && g.alive; i++) step(g, bot(g), DT);
    eaten.push(g.eaten); assert.ok(Number.isFinite(g.x + g.y + g.points));
  }
  eaten.sort((a, b) => a - b);
  if (process.env.VIKI_LOG) console.log("poules croquées par le robot :", eaten.join(" "));
  assert.ok(eaten[7] >= 25, `median ${eaten[7]}`);
  const g = createGame(3); for (let i = 0; i < 60 * 120 && g.alive; i++) step(g, STILL, DT);
  assert.equal(g.alive, false);
});

test("viki: every drawing is valid (no NaN, no undefined, balanced groups)", () => {
  const all = [0, 0.5, 1, "jump", "stand", "point", "hurt"].map(p => art.viki(p)).concat(art.viki(0, { hen: "w" }), "wrkg".split("").flatMap(k => [art.hen(k), art.hen(k, 1)]),
    ["s", "b", "t"].flatMap(k => [art.human(k), art.human(k, 0)]), art.barbed(260), art.efence(260, 0), art.slipper(), art.bone(), art.yard(WORLD_W, WORLD_H, () => 0.5), art.poster());
  for (const s of all) { assert.ok(!/NaN|undefined/.test(s)); assert.equal(s.split("<g").length, s.split("</g>").length); }
});
