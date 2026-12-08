// FRESQUE : découpe une image en N morceaux « déchirés à la main ».
// Tout est calculé à partir d'une graine : chaque téléphone retrouve exactement
// les mêmes morceaux sans les télécharger. Seules des opérations exactes
// (+, −, ×, ÷, Math.floor, Math.imul) sont utilisées, pour que le résultat soit
// identique sur tous les navigateurs.

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash(ix, iy, seed) {
  let h = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1103515245)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

// Bruit de valeur lissé, dans [0, 1).
export function vnoise(x, y, seed) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const a = hash(ix, iy, seed), b = hash(ix + 1, iy, seed), c = hash(ix, iy + 1, seed), d = hash(ix + 1, iy + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

// Somme d'octaves, à peu près dans [−1, 1].
export function fbm(x, y, seed, oct = 3) {
  let s = 0, amp = 0.5, f = 1, norm = 0;
  for (let o = 0; o < oct; o++) { s += amp * (vnoise(x * f, y * f, seed + o * 131) * 2 - 1); norm += amp; amp *= 0.5; f *= 2.03; }
  return s / norm;
}

export const GRID = 480; // côté long de la grille grossière

// Dimensions de travail conseillées pour une photo w×h découpée en n morceaux.
export function workSize(w, h, n) {
  const long = Math.round(Math.min(2600, Math.max(1600, 900 * Math.sqrt(n))));
  const k = long / Math.max(w, h);
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}

function sitesFor(gw, gh, n, r) {
  const sites = [], m = 0.07;
  for (let k = 0; k < n; k++) {
    let best = null, bestD = -1;
    const tries = k ? 40 : 1;
    for (let t = 0; t < tries; t++) {
      const x = (m + r() * (1 - 2 * m)) * gw, y = (m + r() * (1 - 2 * m)) * gh;
      let d = Infinity;
      for (const s of sites) d = Math.min(d, (s.x - x) ** 2 + (s.y - y) ** 2);
      if (d > bestD) { bestD = d; best = { x, y }; }
    }
    best.wt = 0.85 + r() * 0.35;
    sites.push(best);
  }
  return sites;
}

// Garde, pour chaque morceau, sa plus grande zone d'un seul tenant ; les
// îlots détachés rejoignent un morceau voisin.
function connect(grid, gw, gh, n) {
  const N = gw * gh, comp = new Int32Array(N).fill(-1), stack = new Int32Array(N);
  const sizes = [], owner = [];
  for (let p = 0; p < N; p++) {
    if (comp[p] >= 0) continue;
    const id = sizes.length, lab = grid[p];
    let sp = 0, size = 0; stack[sp++] = p; comp[p] = id;
    while (sp) {
      const q = stack[--sp]; size++;
      const x = q % gw, y = (q - x) / gw;
      if (x > 0 && comp[q - 1] < 0 && grid[q - 1] === lab) { comp[q - 1] = id; stack[sp++] = q - 1; }
      if (x < gw - 1 && comp[q + 1] < 0 && grid[q + 1] === lab) { comp[q + 1] = id; stack[sp++] = q + 1; }
      if (y > 0 && comp[q - gw] < 0 && grid[q - gw] === lab) { comp[q - gw] = id; stack[sp++] = q - gw; }
      if (y < gh - 1 && comp[q + gw] < 0 && grid[q + gw] === lab) { comp[q + gw] = id; stack[sp++] = q + gw; }
    }
    sizes.push(size); owner.push(lab);
  }
  const main = new Int32Array(n).fill(-1);
  for (let id = 0; id < sizes.length; id++) { const l = owner[id]; if (main[l] < 0 || sizes[id] > sizes[main[l]]) main[l] = id; }
  const loose = new Uint8Array(N); let left = 0;
  for (let p = 0; p < N; p++) if (main[grid[p]] !== comp[p]) { loose[p] = 1; left++; }
  while (left) {
    let changed = 0;
    for (let p = 0; p < N; p++) {
      if (!loose[p]) continue;
      const x = p % gw;
      const q = x > 0 && !loose[p - 1] ? p - 1 : x < gw - 1 && !loose[p + 1] ? p + 1 : p >= gw && !loose[p - gw] ? p - gw : p + gw < N && !loose[p + gw] ? p + gw : -1;
      if (q >= 0) { grid[p] = grid[q]; loose[p] = 0; left--; changed++; }
    }
    if (!changed) break;
  }
}

function buildGrid(gw, gh, n, seed) {
  const r = rng(seed), sites = sitesFor(gw, gh, n, r);
  const cell = Math.sqrt((gw * gh) / n), A = 0.42 * cell, f = 1 / (1.1 * cell), fj = 6 / cell, J = 0.07 * cell;
  const grid = new Uint8Array(gw * gh);
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
    const px = x + 0.5, py = y + 0.5;
    const wx = px + A * fbm(px * f, py * f, seed + 11, 3) + J * fbm(px * fj, py * fj, seed + 17, 2);
    const wy = py + A * fbm(px * f, py * f, seed + 23, 3) + J * fbm(px * fj, py * fj, seed + 29, 2);
    let best = 0, bd = Infinity;
    for (let i = 0; i < n; i++) { const s = sites[i], d = ((s.x - wx) ** 2 + (s.y - wy) ** 2) / s.wt; if (d < bd) { bd = d; best = i; } }
    grid[y * gw + x] = best;
  }
  connect(grid, gw, gh, n);
  return grid;
}

// w, h : taille de l'image de travail ; n : nombre de morceaux (2 à 12).
export function makeTear({ w, h, n, seed }) {
  n = Math.max(2, Math.min(12, n | 0)); seed = seed >>> 0;
  const c = Math.max(w, h) / GRID, gw = Math.max(8, Math.round(w / c)), gh = Math.max(8, Math.round(h / c));
  let grid, counts;
  for (let attempt = 0; attempt < 12; attempt++) {
    grid = buildGrid(gw, gh, n, (seed + attempt * 7919) >>> 0);
    counts = new Array(n).fill(0);
    for (let p = 0; p < grid.length; p++) counts[grid[p]]++;
    const avg = grid.length / n;
    if (Math.min(...counts) > 0.3 * avg && Math.max(...counts) < 2.4 * avg) break;
  }
  const gbox = Array.from({ length: n }, () => ({ x0: Infinity, y0: Infinity, x1: -1, y1: -1 }));
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
    const b = gbox[grid[y * gw + x]];
    if (x < b.x0) b.x0 = x; if (y < b.y0) b.y0 = y; if (x > b.x1) b.x1 = x; if (y > b.y1) b.y1 = y;
  }
  const sx = gw / w, sy = gh / h, J1 = 0.9, J2 = 0.8;
  const labelAt = (X, Y) => {
    let gx = (X + 0.5) * sx + J1 * fbm(X / 5, Y / 5, seed + 37, 2) + J2 * fbm(X / 19, Y / 19, seed + 41, 2);
    let gy = (Y + 0.5) * sy + J1 * fbm(X / 5, Y / 5, seed + 43, 2) + J2 * fbm(X / 19, Y / 19, seed + 47, 2);
    let ix = Math.floor(gx), iy = Math.floor(gy);
    if (ix < 0) ix = 0; else if (ix >= gw) ix = gw - 1;
    if (iy < 0) iy = 0; else if (iy >= gh) iy = gh - 1;
    return grid[iy * gw + ix];
  };
  const pad = 3;
  const box = i => {
    const b = gbox[i];
    const x = Math.max(0, Math.floor((b.x0 - pad) / sx)), y = Math.max(0, Math.floor((b.y0 - pad) / sy));
    const x1 = Math.min(w, Math.ceil((b.x1 + 1 + pad) / sx)), y1 = Math.min(h, Math.ceil((b.y1 + 1 + pad) / sy));
    return { x, y, w: x1 - x, h: y1 - y };
  };
  // Masque du morceau i dans son cadre : 1 = dans le morceau.
  const mask = i => {
    const b = box(i), m = new Uint8Array(b.w * b.h);
    for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) m[y * b.w + x] = labelAt(b.x + x, b.y + y) === i ? 1 : 0;
    return { ...b, mask: m };
  };
  return { w, h, n, seed, gw, gh, grid, counts, labelAt, box, mask };
}

// Distance (en pixels, plafonnée à 255) de chaque pixel du morceau jusqu'au
// bord déchiré le plus proche. Le bord de la photo ne compte pas comme déchiré.
export function tornDistance(m) {
  const { w, h, mask } = m, D = new Float32Array(w * h), INF = 1e6, a = 1, b = 1.4142;
  for (let p = 0; p < w * h; p++) D[p] = mask[p] ? INF : 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = y * w + x; if (!D[p]) continue; let d = D[p];
    if (x > 0) d = Math.min(d, D[p - 1] + a);
    if (y > 0) { d = Math.min(d, D[p - w] + a); if (x > 0) d = Math.min(d, D[p - w - 1] + b); if (x < w - 1) d = Math.min(d, D[p - w + 1] + b); }
    D[p] = d;
  }
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) {
    const p = y * w + x; if (!D[p]) continue; let d = D[p];
    if (x < w - 1) d = Math.min(d, D[p + 1] + a);
    if (y < h - 1) { d = Math.min(d, D[p + w] + a); if (x < w - 1) d = Math.min(d, D[p + w + 1] + b); if (x > 0) d = Math.min(d, D[p + w - 1] + b); }
    D[p] = d;
  }
  const out = new Uint8Array(w * h);
  for (let p = 0; p < w * h; p++) out[p] = Math.min(255, Math.round(D[p]));
  return out;
}

export const STYLES = {
  graphite: { name: 'Crayon à papier', emoji: '✏️' },
  couleur: { name: 'Crayons de couleur', emoji: '🖍️' },
  fusain: { name: 'Fusain', emoji: '⚫' },
  posca: { name: 'Posca', emoji: '🖊️' },
  feutre: { name: 'Feutres', emoji: '🖍' },
  aquarelle: { name: 'Aquarelle', emoji: '💧' },
  pastel: { name: 'Pastels', emoji: '🟠' },
  stylo: { name: 'Stylo bille', emoji: '🖋️' },
  gouache: { name: 'Gouache', emoji: '🎨' },
  bombe: { name: 'Bombe', emoji: '💨' },
};

// Répartit les styles entre les morceaux : « same » (un seul), « random »
// (tirés au sort, tous différents tant que possible) ou « choice » (vide :
// chacun choisit).
export function assignStyles(mode, n, seed, one = 'posca', pool = Object.keys(STYLES)) {
  if (mode === 'same') return Array(n).fill(one);
  if (mode === 'choice') return Array(n).fill('');
  const r = rng(seed ^ 0x5bd1e995), out = [];
  let bag = [];
  for (let i = 0; i < n; i++) {
    if (!bag.length) { bag = pool.slice(); for (let k = bag.length - 1; k > 0; k--) { const j = Math.floor(r() * (k + 1)); [bag[k], bag[j]] = [bag[j], bag[k]]; } }
    out.push(bag.pop());
  }
  return out;
}
