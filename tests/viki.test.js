// VIKI : la logique de la course (public/viki/game.js) et ses dessins (art.js), sans navigateur.
import { test } from "node:test"; import assert from "node:assert/strict";
import { createGame, step, press, release, duck, shockOn, slipX, topSpeed, KINDS, HENS, LIVES, SAFE_TIME, V0, V1, HALF, LOW, TALL, MAX_COMBO } from "../public/viki/game.js";
import * as art from "../public/viki/art.js";

const DT = 1 / 60;
const bare = (els = []) => { const g = createGame(1); g.nextX = 1e9; g.els = els.map((e, id) => ({ id, ...e })); return g; };
const run = (g, sec) => { const ev = []; for (let i = 0; i < sec * 60; i++) ev.push(...step(g, DT)); return ev; };
const box = (type, lo, hi, x = 200, w = 52) => ({ type, danger: 1, x, w, lo, hi });

test("viki: same seed gives the same course, every danger is shown once first", () => {
  const sig = g => JSON.stringify(g.els);
  assert.equal(sig(createGame(5)), sig(createGame(5))); assert.notEqual(sig(createGame(5)), sig(createGame(6)));
  const g = createGame(3), seen = new Map(); g.safe = 1e9;
  for (let i = 0; i < 60 * 25; i++) { step(g, DT); for (const e of g.els) if (e.danger) seen.set(e.id, e.type === "slipper" ? (e.high ? "high" : "low") : e.type); }
  assert.deepEqual([...seen.values()].slice(0, 8), ["barbed", "barbed", ...KINDS.slice(1), seen.size > 7 ? [...seen.values()][7] : 0]);
});

test("viki: she runs faster and faster, up to a limit", () => {
  const g = bare(); run(g, 60); assert.ok(g.speed > V0 * 1.3 && g.speed < V1); assert.ok(topSpeed(1e4) <= V1);
});

test("viki: short jump, long jump, double jump, never a third", () => {
  const top = f => { const g = bare(); press(g); let m = 0; for (let i = 0; i < 90; i++) { f(g, i); step(g, DT); m = Math.max(m, g.y); } assert.equal(g.y, 0); assert.equal(g.jumps, 0); return m; };
  const long = top(() => { }), short = top((g, i) => i === 3 && release(g)), twice = top((g, i) => i === 20 && press(g));
  assert.ok(short < long * 0.6 && twice > long * 1.5, `${short} ${long} ${twice}`);
  const g = bare(); assert.ok(press(g)); assert.ok(press(g)); assert.equal(press(g), false);
});

test("viki: sliding the finger down ducks at once, or dives when high up", () => {
  const g = bare(); press(g); step(g, DT); step(g, DT); duck(g); assert.equal(g.y, 0); assert.ok(g.duck > 0);
  const h = bare(); press(h); run(h, 0.35); assert.ok(h.y > 80); duck(h); run(h, 0.15); assert.equal(h.y, 0); assert.ok(h.duck > 0);
  const k = bare(); duck(k); for (let i = 0; i < 120; i++) step(k, DT, true); assert.ok(k.duck > 0, "held"); run(k, 0.2); assert.equal(k.duck, 0);
});

test("viki: low dangers are jumped, high ones are ducked, running into them hurts", () => {
  for (const [type, lo, hi, act] of [["barbed", 0, 40, press], ["taser", 0, 34, press], ["bat", 56, 100, duck]]) {
    let g = bare([box(type, lo, hi)]); const ev = run(g, 1.5); assert.equal(g.lives, LIVES - 1); assert.equal(ev.find(e => e.type === "hurt").by, type);
    g = bare([box(type, lo, hi)]); while (g.x < 200 - 90) step(g, DT); act(g); run(g, 1); assert.equal(g.lives, LIVES, type + " avoided");
  }
  assert.ok(LOW < 56 && TALL > 60 && HALF > 0);
});

test("viki: the electric fence only hurts when it is on", () => {
  const g = bare([{ ...box("shock", 0, 40, 60, 20), phase: 0 }]); assert.equal(shockOn(g.els[0], 0.5), false); run(g, 0.6); assert.equal(g.lives, LIVES);
  const h = bare([{ ...box("shock", 0, 40, 60, 20), phase: 1.7 }]); run(h, 0.6); assert.equal(h.lives, LIVES - 1);
});

test("viki: a slipper reaches her exactly at its meeting point", () => {
  const s = { type: "slipper", danger: 1, meet: 500, x: 500, w: 0, lo: 6, hi: 34, man: 650 };
  assert.equal(slipX(s, 500), 500); assert.ok(slipX(s, 300) > 500);
  const g = bare([s]), ev = []; while (g.x < 700) ev.push(...step(g, DT)); assert.ok(ev.some(e => e.type === "throw")); assert.equal(g.lives, LIVES - 1);
});

test("viki: hens, combo, bone, protection and end of the game", () => {
  for (const kind in HENS) { const g = bare([{ type: "hen", kind, x: 60, h: 0 }]); run(g, 0.3); assert.equal(g.points, HENS[kind]); }
  let g = bare(Array.from({ length: 7 }, (_, i) => ({ type: "hen", kind: "w", x: 60 + i * 60, h: 0 }))); run(g, 2); assert.equal(g.points, 1 + 2 + 3 + 4 + 5 + 5 + 5); assert.equal(MAX_COMBO, 5); run(g, 2.2); assert.equal(g.combo, 0);
  g = bare([{ type: "hen", kind: "g", x: 200, h: 215 }]); run(g, 1); assert.equal(g.points, 0, "too high without a jump");
  g = bare([{ type: "bone", x: 60, h: 50 }]); g.lives = 1; run(g, 0.4); assert.equal(g.lives, 2);
  g = bare([box("barbed", 0, 40, 100, 3000)]); const ev = run(g, SAFE_TIME * 0.9); assert.equal(g.lives, LIVES - 1); ev.push(...run(g, 6)); assert.equal(g.alive, false); assert.equal(ev.at(-1).type, "over"); assert.deepEqual(step(g, DT), []);
});

test("viki: the course can always be run without a single hit, a lazy player loses", () => {
  for (let s = 1; s <= 30; s++) {
    const g = createGame(s);
    for (let i = 0; i < 60 * 150; i++) {
      const at = e => e.meet ?? e.x, e = g.els.filter(e => e.danger && (e.meet ?? e.x + e.w) > g.x - HALF).sort((a, b) => at(a) - at(b))[0];
      if (e) {
        const d = at(e) - g.x;
        if (e.lo < 50) { if (d > 0 && d < g.speed * (e.w > 80 ? 0.13 : 0.17) + 30 && g.y === 0) press(g); }
        else if (d < g.speed * 0.2 + 30 && d > -90 && g.duck <= 0.05) duck(g);
      }
      const hit = step(g, DT).find(v => v.type === "hurt"); assert.ok(!hit, `seed ${s}: ${hit?.by} at ${g.t.toFixed(1)}s`);
    }
    assert.ok(g.eaten > 80); assert.ok(g.els.length < 80, "old things are removed");
  }
  const g = createGame(3); run(g, 60); assert.equal(g.alive, false);
});

test("viki: every drawing is valid (no NaN, no undefined, balanced groups)", () => {
  const all = [0, 0.5, 1, "jump", "stand", "duck", "hurt"].map(p => art.viki(p)).concat("wrkg".split("").flatMap(k => [art.viki(0, { hen: k }), art.hen(k), art.hen(k, 1)]),
    ["s", "b", "t"].flatMap(k => [art.human(k), art.human(k, 0)]), art.barbed(260), art.efence(260, 0), art.slipper(), art.bone(), art.poster(), Object.values(art.strip).map(f => f()));
  for (const s of all) { assert.ok(!/NaN|undefined/.test(s)); assert.equal(s.split("<g").length, s.split("</g>").length); }
});
