// FRESQUE : la découpe « déchirée » (public/fresque/tear.js) et l'API des
// parties à plusieurs téléphones (src/fresque.js), sans Internet.
import { test, before, after } from "node:test"; import assert from "node:assert/strict";
import express from "express";
import { makeTear, workSize, tornDistance, assignStyles, STYLES } from "../public/fresque/tear.js";
import { fresqueRouter, memoryStore, decodeImage, newCode, FRESQUE_STYLES } from "../src/fresque.js";

function components(grid, gw, gh, label) {
  const seen = new Uint8Array(grid.length); let n = 0;
  for (let p = 0; p < grid.length; p++) {
    if (seen[p] || grid[p] !== label) continue; n++; const st = [p]; seen[p] = 1;
    while (st.length) { const q = st.pop(), x = q % gw; for (const r of [x > 0 ? q - 1 : -1, x < gw - 1 ? q + 1 : -1, q - gw, q + gw]) if (r >= 0 && r < grid.length && !seen[r] && grid[r] === label) { seen[r] = 1; st.push(r); } }
  }
  return n;
}

test("tear: every piece exists, is in one part and has a fair size", () => {
  for (const [n, seed] of [[2, 1], [6, 12345], [9, 77], [12, 4242]]) {
    const T = makeTear({ w: 1600, h: 1200, n, seed });
    assert.equal(T.counts.length, n);
    const avg = T.grid.length / n;
    for (let i = 0; i < n; i++) {
      assert.equal(components(T.grid, T.gw, T.gh, i), 1, `piece ${i} of ${n} is in one part`);
      assert.ok(T.counts[i] > 0.3 * avg && T.counts[i] < 2.4 * avg, `piece ${i} of ${n} has a fair size`);
    }
  }
});

test("tear: same seed gives the same pieces, another seed other pieces", () => {
  const a = makeTear({ w: 900, h: 600, n: 6, seed: 99 }), b = makeTear({ w: 900, h: 600, n: 6, seed: 99 }), c = makeTear({ w: 900, h: 600, n: 6, seed: 100 });
  assert.deepEqual(a.grid, b.grid);
  assert.notDeepEqual(a.grid, c.grid);
  assert.equal(a.labelAt(123, 456), b.labelAt(123, 456));
});

test("tear: the piece masks cover the image exactly once", () => {
  const w = 420, h = 300, T = makeTear({ w, h, n: 5, seed: 7 }), hits = new Uint8Array(w * h);
  for (let i = 0; i < 5; i++) {
    const m = T.mask(i);
    assert.ok(m.x >= 0 && m.y >= 0 && m.x + m.w <= w && m.y + m.h <= h, "box inside the image");
    for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) if (m.mask[y * m.w + x]) hits[(m.y + y) * w + m.x + x]++;
  }
  assert.ok(hits.every(v => v === 1), "every pixel belongs to exactly one piece");
});

test("tear: edges are torn (not straight) and the photo border is not an edge", () => {
  const T = makeTear({ w: 800, h: 600, n: 4, seed: 3 }), m = T.mask(0), D = tornDistance(m);
  let edge = 0; for (let p = 0; p < D.length; p++) if (m.mask[p] && D[p] <= 1) edge++;
  assert.ok(edge > 0);
  // Ragged: the boundary is much longer than a straight cut through the box.
  assert.ok(edge > (m.w + m.h) * 0.8, `ragged edge (${edge} px)`);
  // A pixel on the photo's own border, far from other pieces, is not "torn".
  const k = m.mask.findIndex((v, p) => v && D[p] > 20);
  assert.ok(k >= 0);
});

test("tear: working size and styles", () => {
  assert.deepEqual(workSize(4000, 3000, 6), { w: 2205, h: 1654 });
  assert.equal(Math.max(...Object.values(workSize(3000, 4000, 12))), 2600);
  assert.deepEqual(assignStyles("same", 3, 1, "fusain"), ["fusain", "fusain", "fusain"]);
  assert.deepEqual(assignStyles("choice", 2, 1), ["", ""]);
  const r = assignStyles("random", 10, 5);
  assert.equal(new Set(r).size, 10, "all different while there are enough styles");
  assert.deepEqual(r, assignStyles("random", 10, 5));
  assert.deepEqual(Object.keys(STYLES).sort(), [...FRESQUE_STYLES].sort(), "client and server know the same styles");
});

test("server helpers: codes and images", () => {
  assert.match(newCode(), /^[A-HJ-NP-Z2-9]{6}$/);
  assert.equal(decodeImage("data:image/jpeg;base64," + Buffer.from([0xff, 0xd8, 1, 2]).toString("base64"), 100).type, "image/jpeg");
  assert.equal(decodeImage("data:image/jpeg;base64," + Buffer.from("<svg>").toString("base64"), 100), null, "content must really be an image");
  assert.equal(decodeImage("data:image/jpeg;base64," + Buffer.alloc(200, 0xff).toString("base64"), 100), null, "size limit");
});

// ---------- API ----------
let srv, B;
const JPEG = "data:image/jpeg;base64," + Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]).toString("base64");
before(async () => {
  const app = express(); app.use(express.json({ limit: "10mb" })); app.use(fresqueRouter({ store: memoryStore() }));
  await new Promise(r => { srv = app.listen(0, "127.0.0.1", r); }); B = `http://127.0.0.1:${srv.address().port}/api/fresque`;
});
after(() => srv?.close());
const post = (p, body) => fetch(B + p, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const create = (extra = {}) => post("", { n: 3, seed: 42, w: 1600, h: 1200, styleMode: "random", styles: ["fusain", "posca", "feutre"], photo: JPEG, title: "Vacances", ...extra });

test("API: a whole game, from the photo to the last piece", async () => {
  const r = await create(); assert.equal(r.status, 201);
  const { code, hostKey, game } = await r.json();
  assert.match(code, /^[A-HJ-NP-Z2-9]{6}$/); assert.ok(hostKey);
  assert.equal(game.n, 3); assert.deepEqual(game.pieces.map(p => p.state), ["free", "free", "free"]);
  assert.equal(JSON.stringify(game).includes(hostKey), false, "the host key is never shown");
  const photo = await fetch(`${B}/${code}/photo`); assert.equal(photo.headers.get("content-type"), "image/jpeg");

  const a = await (await post(`/${code}/join`, { name: "Léa" })).json();
  const again = await (await post(`/${code}/join`, { name: "Léa", token: a.token })).json();
  assert.equal(again.piece, a.piece, "coming back keeps the same piece");
  const b = await (await post(`/${code}/join`, { name: "Tom", piece: [0, 1, 2].find(i => i !== a.piece) })).json();
  assert.notEqual(b.piece, a.piece);
  const c = await (await post(`/${code}/join`, { name: "Zoé" })).json();
  assert.equal(new Set([a.piece, b.piece, c.piece]).size, 3);
  assert.equal((await post(`/${code}/join`, { name: "Max" })).status, 409, "no piece left");

  assert.equal((await fetch(`${B}/${code}/piece/${a.piece}`)).status, 404, "not drawn yet");
  assert.equal((await post(`/${code}/piece/${a.piece}`, { token: b.token, image: JPEG })).status, 403, "only its player sends a piece");
  for (const p of [a, b, c]) assert.equal((await post(`/${code}/piece/${p.piece}`, { token: p.token, image: JPEG })).status, 200);
  const m = await (await fetch(`${B}/${code}`)).json();
  assert.deepEqual(m.pieces.map(p => p.state), ["done", "done", "done"]);
  assert.deepEqual(m.pieces.map(p => p.style), ["fusain", "posca", "feutre"]);
  const img = await fetch(`${B}/${code}/piece/${a.piece}`); assert.equal(img.status, 200); assert.equal(img.headers.get("content-type"), "image/jpeg");
});

test("API: style chosen by each player, host can free a piece and reveal", async () => {
  const { code, hostKey } = await (await create({ styleMode: "choice", styles: [] })).json();
  const a = await (await post(`/${code}/join`, { name: "Léa" })).json();
  assert.equal((await post(`/${code}/piece/${a.piece}`, { token: a.token, image: JPEG })).status, 400, "a style is needed");
  assert.equal((await post(`/${code}/piece/${a.piece}`, { token: a.token, image: JPEG, style: "aquarelle" })).status, 200);
  const t = await (await post(`/${code}/join`, { name: "Tom" })).json();
  assert.equal((await post(`/${code}/host`, { hostKey: "nope", action: "release", piece: t.piece })).status, 403);
  const rel = await (await post(`/${code}/host`, { hostKey, action: "release", piece: t.piece })).json();
  assert.equal(rel.game.pieces[t.piece].state, "free");
  assert.equal((await post(`/${code}/piece/${t.piece}`, { token: t.token, image: JPEG, style: "posca" })).status, 403, "a freed piece is no longer Tom's");
  const rv = await (await post(`/${code}/host`, { hostKey, action: "reveal" })).json();
  assert.equal(rv.game.revealed, true);
  assert.equal(rv.game.pieces[a.piece].style, "aquarelle");
});

test("API: bad requests are refused", async () => {
  assert.equal((await create({ n: 1 })).status, 400);
  assert.equal((await create({ n: 13 })).status, 400);
  assert.equal((await create({ styles: ["fusain", "laser", "feutre"] })).status, 400);
  assert.equal((await create({ photo: "data:text/html;base64,PGI+" })).status, 400);
  assert.equal((await create({ w: 99999 })).status, 400);
  assert.equal((await fetch(`${B}/AAAAAA`)).status, 404);
  assert.equal((await fetch(`${B}/../../etc`)).status, 404);
  assert.equal((await post(`/AAAAAA/join`, { name: "x" })).status, 404);
});

// ---------- L'IA qui dessine (public/fresque/autodraw.js) ----------
import { analyse, plan, nearest } from "../public/fresque/autodraw.js";
// Image test : moitié gauche rouge vif, moitié droite blanche, tout dans le morceau.
function halfImage(w, h) {
  const px = new Uint8ClampedArray(w * h * 4), m = new Uint8Array(w * h).fill(1);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const p = (y * w + x) * 4, red = x < w / 2; px[p] = red ? 228 : 255; px[p + 1] = red ? 0 : 255; px[p + 2] = red ? 43 : 255; px[p + 3] = 255; }
  return { px, m };
}
const kitOf = (palette, paper, sizes = [5, 12, 26]) => ({ palette, paper, sizes, alpha: .7 });
test("AI: nearest palette colour, paper means leave blank", () => {
  assert.equal(nearest([230, 5, 40], [[0, 0, 0], [228, 0, 43]], [255, 255, 255]), 1);
  assert.equal(nearest([250, 250, 250], [[0, 0, 0], [228, 0, 43]], [255, 255, 255]), -1);
});
test("AI: edges are found where the photo changes", () => {
  const w = 120, h = 80, { px, m } = halfImage(w, h), A = analyse(px, w, h, m, 2);
  const strong = []; for (let q = 0; q < A.mag.length; q++) if (A.mag[q] > A.edge) strong.push(q % A.dw);
  assert.ok(strong.length > 0 && strong.every(x => Math.abs(x - A.dw / 2) <= 3), "edge on the middle line");
});
test("AI: colour styles paint the red half only, in red", () => {
  const w = 160, h = 100, { px, m } = halfImage(w, h), A = analyse(px, w, h, m, 2);
  const kit = kitOf(["#111111", "#e4002b", "#0057b8"], "#ffffff");
  const env = { current: () => () => [255, 255, 255] };
  const strokes = [...plan("posca", kit, A, w, h, 1, Math.random, env)].filter(s => s.pts);
  const fills = strokes.filter(s => s.color === 1);
  assert.ok(fills.length > 5);
  assert.ok(fills.every(s => s.pts[0][0] < w / 2 + 4), "no red on the white half");
  assert.ok(strokes.some(s => s.color === 0), "a black outline, as with a real Posca");
});
test("AI: pencil hatches the dark half and leaves the white half", () => {
  const w = 160, h = 100, { px, m } = halfImage(w, h), A = analyse(px, w, h, m, 2);
  const kit = kitOf(["#2a2a2a", "#3d3d3d", "#5a5a5a", "#7a7a7a"], "#fbfaf6", [2, 4, 9]);
  const pts = [...plan("graphite", kit, A, w, h, 1, Math.random, { current: () => () => [255, 255, 255] })].filter(s => s.pts && s.size === 1).flatMap(s => s.pts);
  assert.ok(pts.length > 50);
  assert.ok(pts.filter(p => p[0] > w / 2 + 6).length / pts.length < 0.05, "almost nothing on the white half");
});
