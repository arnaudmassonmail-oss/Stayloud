// FRESQUE : « l'IA » qui dessine un morceau quand il manque du monde.
// Ce n'est pas un générateur d'images : elle regarde son morceau de photo
// (couleurs, ombres, contours) et le redessine trait après trait avec les
// mêmes outils que les joueurs, dans le style imposé : hachures pour le
// crayon, le fusain et le stylo ; touches de couleur qui suivent les formes
// pour les autres, plus un contour noir pour le Posca et les feutres.

const hexRgb = h => { const n = parseInt(h.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
// Écart de couleur perçu (approximation « redmean »), de 0 à ~765.
export function colorDist(a, b) {
  const rm = (a[0] + b[0]) / 2, dr = a[0] - b[0], dg = a[1] - b[1], db = a[2] - b[2];
  return Math.sqrt((2 + rm / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rm) / 256) * db * db);
}
// Couleur de la palette la plus proche ; -1 si c'est le papier (on laisse blanc).
export function nearest(c, palette, paper) {
  let best = -1, bd = paper ? colorDist(c, paper) : Infinity;
  palette.forEach((p, i) => { const d = colorDist(c, p); if (d < bd) { bd = d; best = i; } });
  return best;
}

// Réduit la photo d'un facteur f et calcule luminosité, couleur moyenne et
// direction des contours (gradient de Sobel sur une image adoucie).
export function analyse(rgba, w, h, mask, f = 2) {
  const dw = Math.ceil(w / f), dh = Math.ceil(h / f), N = dw * dh;
  const R = new Float32Array(N), G = new Float32Array(N), B = new Float32Array(N), M = new Float32Array(N), cnt = new Float32Array(N);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const q = Math.floor(y / f) * dw + Math.floor(x / f), p = (y * w + x) * 4;
    R[q] += rgba[p]; G[q] += rgba[p + 1]; B[q] += rgba[p + 2]; M[q] += mask[y * w + x]; cnt[q]++;
  }
  const L = new Float32Array(N);
  for (let q = 0; q < N; q++) { R[q] /= cnt[q]; G[q] /= cnt[q]; B[q] /= cnt[q]; M[q] /= cnt[q]; L[q] = (0.299 * R[q] + 0.587 * G[q] + 0.114 * B[q]) / 255; }
  let S = L;
  for (let pass = 0; pass < 2; pass++) { // flou 3×3, deux fois
    const T = new Float32Array(N);
    for (let y = 0; y < dh; y++) for (let x = 0; x < dw; x++) {
      let s = 0, n = 0;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const xx = x + i, yy = y + j; if (xx >= 0 && yy >= 0 && xx < dw && yy < dh) { s += S[yy * dw + xx]; n++; } }
      T[y * dw + x] = s / n;
    }
    S = T;
  }
  const gx = new Float32Array(N), gy = new Float32Array(N), mag = new Float32Array(N);
  const at = (x, y) => S[Math.min(dh - 1, Math.max(0, y)) * dw + Math.min(dw - 1, Math.max(0, x))];
  for (let y = 0; y < dh; y++) for (let x = 0; x < dw; x++) {
    const a = at(x - 1, y - 1), b = at(x, y - 1), c = at(x + 1, y - 1), d = at(x - 1, y), e = at(x + 1, y), g = at(x - 1, y + 1), hh = at(x, y + 1), k = at(x + 1, y + 1);
    const X = (c + 2 * e + k) - (a + 2 * d + g), Y = (g + 2 * hh + k) - (a + 2 * b + c), q = y * dw + x;
    gx[q] = X; gy[q] = Y; mag[q] = Math.hypot(X, Y);
  }
  const inside = []; for (let q = 0; q < N; q++) if (M[q] > 0) inside.push(mag[q]);
  inside.sort((a, b) => a - b);
  const edge = Math.max(0.08, inside[Math.floor(inside.length * 0.9)] || 0.08);
  return { f, dw, dh, R, G, B, L, M, gx, gy, mag, edge };
}

const idx = (A, x, y) => Math.min(A.dh - 1, Math.max(0, Math.floor(y / A.f))) * A.dw + Math.min(A.dw - 1, Math.max(0, Math.floor(x / A.f)));
const inPiece = (A, x, y) => x >= 0 && y >= 0 && x < A.dw * A.f && y < A.dh * A.f && A.M[idx(A, x, y)] > 0;
const colorAt = (A, x, y) => { const q = idx(A, x, y); return [A.R[q], A.G[q], A.B[q]]; };
function shuffle(a, r) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

// Contours : on suit les bords nets de la photo.
function* contours(A, { color, size, r, maxSteps = 70, minSteps = 4, pressure = .65 }) {
  const seen = new Uint8Array(A.dw * A.dh), seeds = [];
  for (let q = 0; q < seen.length; q++) if (A.M[q] > 0 && A.mag[q] > A.edge) seeds.push(q);
  seeds.sort((a, b) => A.mag[b] - A.mag[a]);
  const mark = (x, y) => { for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const xx = x + i, yy = y + j; if (xx >= 0 && yy >= 0 && xx < A.dw && yy < A.dh) seen[yy * A.dw + xx] = 1; } };
  for (const q0 of seeds.slice(0, 5000)) {
    if (seen[q0]) continue;
    const cells = [];
    const trace = sign => {
      const out = []; let x = q0 % A.dw, y = Math.floor(q0 / A.dw), px = 0, py = 0;
      for (let s = 0; s < maxSteps; s++) {
        const q = Math.round(y) * A.dw + Math.round(x);
        if (q < 0 || q >= seen.length || A.M[q] <= 0 || A.mag[q] < A.edge * .5 || (s && seen[q])) break;
        let tx = -A.gy[q], ty = A.gx[q]; const n = Math.hypot(tx, ty) || 1; tx /= n; ty /= n;
        if (s ? tx * px + ty * py < 0 : sign < 0) { tx = -tx; ty = -ty; }
        out.push([(x + .5) * A.f, (y + .5) * A.f]); cells.push([Math.round(x), Math.round(y)]);
        px = tx; py = ty; x += tx * 1.5; y += ty * 1.5;
      }
      return out;
    };
    const fwd = trace(1), back = trace(-1); for (const [x, y] of cells) mark(x, y); mark(q0 % A.dw, Math.floor(q0 / A.dw));
    const pts = back.reverse().concat(fwd.slice(1));
    if (pts.length < minSteps) continue;
    yield { color, size, pts: pts.map(([x, y], i) => [x, y, pressure * (.7 + .3 * Math.sin(i / pts.length * Math.PI))]) };
  }
}

// Hachures : des traits parallèles là où la photo est plus sombre que le seuil.
function* hatch(A, w, h, r, { angle, thr, color, size, spacing, pressure = .55, wave = 1.5, maxLen = 180 }) {
  const dx = Math.cos(angle), dy = Math.sin(angle), nx = -dy, ny = dx;
  const proj = [[0, 0], [w, 0], [0, h], [w, h]].map(([x, y]) => x * nx + y * ny), tp = [[0, 0], [w, 0], [0, h], [w, h]].map(([x, y]) => x * dx + y * dy);
  const s0 = Math.min(...proj), s1 = Math.max(...proj), t0 = Math.min(...tp), t1 = Math.max(...tp), st = 3;
  for (let s = s0 + r() * spacing; s < s1; s += spacing * (.85 + r() * .3)) {
    let pts = [], len = 0;
    const flush = () => { if (pts.length > 1) { const out = { color, size, pts }; pts = []; len = 0; return out; } pts = []; len = 0; return null; };
    const ph = r() * 6.28;
    for (let t = t0; t <= t1; t += st) {
      const wv = Math.sin(t / 40 + ph) * wave, x = s * nx + t * dx + nx * wv, y = s * ny + t * dy + ny * wv;
      const ok = inPiece(A, x, y) && A.L[idx(A, x, y)] < thr + (r() - .5) * .04;
      if (ok) { pts.push([x, y, Math.min(1, pressure + (thr - A.L[idx(A, x, y)]) * .8)]); len += st; }
      if (!ok || len > maxLen * (.6 + r() * .8)) { const o = flush(); if (o) yield o; }
    }
    const o = flush(); if (o) yield o;
  }
}

// Touches de couleur qui suivent les formes (peinture « à la main »).
function* dabs(A, r, env, { size, radius, len, thresh, palette, paper, color = null, pressure = .6, minL = 0, look = palette, darkenOnly = false, spacing = 1.5, cap = 7000 }) {
  // look : couleur réellement obtenue sur le papier (encres transparentes plus claires que le pigment).
  const step = radius * spacing, pts = [];
  const lum = c => .299 * c[0] + .587 * c[1] + .114 * c[2];
  let made = 0;
  for (let y = step / 2; y < A.dh * A.f; y += step) for (let x = step / 2; x < A.dw * A.f; x += step) pts.push([x + (r() - .5) * step * .6, y + (r() - .5) * step * .6]);
  shuffle(pts, r);
  let cur = thresh > 0 ? env.current() : null, sinceRefresh = 0;
  for (const [x0, y0] of pts) {
    if (!inPiece(A, x0, y0) || (minL && A.L[idx(A, x0, y0)] < minL)) continue;
    const c = colorAt(A, x0, y0);
    if (cur) { const now = cur(x0, y0); if (colorDist(c, now) / 765 < thresh) continue; if (darkenOnly && lum(now) < lum(c) + 12) continue; }
    const k = color ?? nearest(c, look, paper); if (k < 0) continue;
    if (++made > cap) return;
    const kc = look[k], line = [[x0, y0, pressure]];
    let x = x0, y = y0, px = 0, py = 0;
    for (let s = 0; s < len; s++) {
      const q = idx(A, x, y); let tx = -A.gy[q], ty = A.gx[q]; const n = Math.hypot(tx, ty);
      if (n < 1e-3) { tx = .8; ty = -.6; } else { tx /= n; ty /= n; }
      if (s ? tx * px + ty * py < 0 : r() < .5) { tx = -tx; ty = -ty; }
      x += tx * radius; y += ty * radius; px = tx; py = ty;
      if (!inPiece(A, x, y) || (minL && A.L[idx(A, x, y)] < minL)) break;
      const cc = colorAt(A, x, y);
      if (color == null && colorDist(cc, kc) > colorDist(cc, look[nearest(cc, look, null)]) + 40) break;
      line.push([x, y, pressure]);
    }
    yield { color: k, size, pts: line };
    if (cur && ++sinceRefresh > 250) { cur = env.current(); sinceRefresh = 0; }
  }
}

// Programme du dessin selon le style. `env.current()` rend une fonction
// (x, y) → couleur actuelle du dessin, pour ne retoucher que ce qui manque.
export function* plan(style, kit, A, w, h, k, r, env) {
  const pal = kit.palette.map(hexRgb), paper = hexRgb(kit.paper), rad = s => kit.sizes[s] * k / 2;
  const darkest = pal.reduce((b, c, i) => (c[0] + c[1] + c[2] < pal[b][0] + pal[b][1] + pal[b][2] ? i : b), 0);
  const D = (deg) => deg * Math.PI / 180;
  if (style === 'graphite' || style === 'stylo' || style === 'fusain') {
    const levels = style === 'fusain'
      ? [{ thr: .8, a: 60, c: 2, s: 1, sp: 1.1 }, { thr: .58, a: -30, c: 1, s: 1, sp: 1.1 }, { thr: .36, a: 15, c: 0, s: 1, sp: 1 }, { thr: .2, a: 80, c: 0, s: 2, sp: .9 }]
      : style === 'stylo'
        ? [{ thr: .8, a: 45, c: 0, s: 0, sp: 5 }, { thr: .6, a: -45, c: 0, s: 0, sp: 5 }, { thr: .42, a: 0, c: 0, s: 0, sp: 4.5 }, { thr: .25, a: 90, c: 1, s: 0, sp: 4 }]
        : [{ thr: .84, a: 45, c: 3, s: 1, sp: 2.6 }, { thr: .64, a: -45, c: 2, s: 1, sp: 2.6 }, { thr: .46, a: 10, c: 1, s: 1, sp: 2.4 }, { thr: .28, a: 100, c: 0, s: 1, sp: 2.2 }];
    for (const [n, L] of levels.entries()) {
      yield { label: `ombres ${n + 1}/${levels.length}` };
      yield* hatch(A, w, h, r, { angle: D(L.a + (r() - .5) * 10), thr: L.thr, color: L.c, size: L.s, spacing: Math.max(3, rad(L.s) * 2 * L.sp) });
    }
    if (style === 'fusain') { yield { label: 'lumières' }; yield* dabs(A, r, env, { size: 1, radius: rad(1), len: 3, thresh: 0, palette: pal, paper: null, color: 3, pressure: .4, minL: .82 }); }
    yield { label: 'contours' };
    yield* contours(A, { color: darkest, size: 0, r });
    return;
  }
  // Feutres et aquarelle se superposent en foncant : on vise la couleur obtenue, et on ne repasse que là où c'est trop clair.
  const glaze = style === 'feutre' || style === 'aquarelle', a = style === 'aquarelle' ? kit.alpha * .65 : kit.alpha;
  const look = glaze ? pal.map(c => c.map(v => 255 - a * (255 - v) * (1 - (255 - paper[0]) / 255))) : pal;
  const layers = {
    posca: [[2, 5, 0], [1, 4, .09], [0, 3, .12]],
    couleur: [[2, 4, 0], [1, 4, .1], [0, 3, .13]],
    pastel: [[2, 4, 0], [1, 3, .1]],
    gouache: [[2, 7, 0], [1, 5, .09], [0, 4, .13]],
    aquarelle: [[2, 3, 0], [1, 3, .1]],
    feutre: [[1, 4, 0], [0, 3, .12]],
    bombe: [[2, 2, 0], [1, 2, .1], [0, 1, .14]],
  }[style];
  for (const [n, [s, len, thresh]] of layers.entries()) {
    yield { label: `couleurs ${n + 1}/${layers.length}` };
    if (glaze || style === 'gouache') yield { batch: 'start' };
    yield* dabs(A, r, env, { size: s, radius: rad(s), len, thresh, palette: pal, paper, look, darkenOnly: glaze, spacing: n ? 1.9 : 1.5 });
    if (glaze || style === 'gouache') yield { batch: 'end' };
  }
  if (style === 'posca' || style === 'feutre' || style === 'couleur') { yield { label: 'contours' }; yield* contours(A, { color: darkest, size: 0, r, pressure: style === 'couleur' ? .5 : .65 }); }
}

// Fait dessiner le peintre (brushes.js) en direct, par petites tranches pour
// qu'on voie le dessin se faire. Une seule annulation efface tout.
export async function autoDraw(painter, ref, mask, paper, { onLabel = () => { }, shouldStop = () => false, budget = 14 } = {}) {
  const w = painter.w, h = painter.h, f = 2;
  const rd = ref.getContext('2d').getImageData(0, 0, w, h).data, md = mask.getContext('2d').getImageData(0, 0, w, h).data;
  const m = new Uint8Array(w * h); for (let p = 0; p < m.length; p++) m[p] = md[p * 4 + 3] > 127 ? 1 : 0;
  const A = analyse(rd, w, h, m, f);
  const small = document.createElement('canvas'); small.width = A.dw; small.height = A.dh; const sx = small.getContext('2d', { willReadFrequently: true });
  const env = { current() {
    sx.clearRect(0, 0, A.dw, A.dh); sx.drawImage(paper, 0, 0, A.dw, A.dh); sx.drawImage(painter.paint, 0, 0, A.dw, A.dh);
    const d = sx.getImageData(0, 0, A.dw, A.dh).data;
    return (x, y) => { const q = idx(A, x, y) * 4; return [d[q], d[q + 1], d[q + 2]]; };
  } };
  let seed = (Math.random() * 2 ** 32) >>> 0; const r = () => { seed = (seed + 0x6D2B79F5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  painter.pushUndo();
  const keep = { tool: painter.tool, color: painter.color, size: painter.size };
  painter.tool = 'draw';
  const it = plan(painter.style, painter.kit, A, w, h, painter.k, r, env);
  let t = performance.now(), n = 0;
  for (const st of it) {
    if (shouldStop()) break;
    if (st.label) { onLabel(st.label); continue; }
    if (st.batch) { st.batch === 'start' ? painter.beginBatch() : painter.endBatch(); continue; }
    painter.color = painter.kit.palette[st.color]; painter.size = st.size;
    const [x0, y0, p0] = st.pts[0]; painter.begin(x0, y0, p0, false);
    for (let i = 1; i < st.pts.length; i++) painter.move(st.pts[i][0], st.pts[i][1], st.pts[i][2]);
    painter.end(); n++;
    if (performance.now() - t > budget) { await new Promise(res => requestAnimationFrame(res)); t = performance.now(); }
  }
  painter.endBatch(); small.width = small.height = 0;
  Object.assign(painter, keep); painter.changed++;
  return n;
}
