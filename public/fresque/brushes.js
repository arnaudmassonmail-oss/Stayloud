// FRESQUE : les outils de dessin. Chaque style imite un vrai médium :
// grain du papier pour les crayons et le fusain, aplats couvrants pour le Posca,
// encre transparente qui se superpose pour les feutres, lavis pour l'aquarelle…

const TEX = 256;
function thash(x, y, s) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1103515245)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296;
}
// Bruit qui se répète sans couture tous les TEX pixels.
function tnoise(x, y, period, s) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const P = period, a = thash(ix % P, iy % P, s), b = thash((ix + 1) % P, iy % P, s), c = thash(ix % P, (iy + 1) % P, s), d = thash((ix + 1) % P, (iy + 1) % P, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
// Relief du papier (0 = creux, 1 = bosse), répété en mosaïque.
const grainCache = new Map();
export function grain(kind) {
  if (grainCache.has(kind)) return grainCache.get(kind);
  const g = new Float32Array(TEX * TEX), cfg = {
    fin: [[64, .5], [128, .35], [256, .15]],
    moyen: [[32, .45], [64, .35], [128, .2]],
    gros: [[16, .4], [32, .35], [64, .25]],
    torchon: [[8, .25], [16, .35], [32, .25], [128, .15]],
    mur: [[4, .3], [16, .2], [64, .3], [256, .2]],
  }[kind];
  for (let y = 0; y < TEX; y++) for (let x = 0; x < TEX; x++) {
    let v = 0;
    for (const [P, a] of cfg) v += a * tnoise(x * P / TEX, y * P / TEX, P, P * 7 + kind.length);
    g[y * TEX + x] = v;
  }
  grainCache.set(kind, g); return g;
}
function hexRgb(hex) { const n = parseInt(hex.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }

// Motif « couleur posée seulement sur les bosses du papier » : plus on appuie
// (seuil bas), plus la couleur descend dans les creux.
const patCache = new Map();
function grainPattern(ctx, kind, color, contrast) {
  const k = kind + color + contrast;
  if (patCache.has(k)) return patCache.get(k);
  const c = document.createElement('canvas'); c.width = c.height = TEX;
  const x = c.getContext('2d'), im = x.createImageData(TEX, TEX), g = grain(kind), [r, gg, b] = hexRgb(color);
  for (let p = 0; p < TEX * TEX; p++) {
    const a = Math.max(0, Math.min(1, (g[p] - 0.5) * contrast + 0.5));
    im.data[p * 4] = r; im.data[p * 4 + 1] = gg; im.data[p * 4 + 2] = b; im.data[p * 4 + 3] = Math.round(a * 255);
  }
  x.putImageData(im, 0, 0);
  const pat = ctx.createPattern(c, 'repeat'); patCache.set(k, pat); if (patCache.size > 120) patCache.delete(patCache.keys().next().value);
  return pat;
}

const GRAYS = ['#111111', '#2e2e2e', '#4d4d4d', '#777777', '#a3a3a3'];
export const KITS = {
  graphite: { kind: 'grain', grain: 'fin', contrast: 2.2, alpha: .32, sizes: [2, 4, 9], palette: ['#2a2a2a', '#3d3d3d', '#5a5a5a', '#7a7a7a'], labels: ['6B', '2B', 'HB', '2H'], paper: '#fbfaf6', paperGrain: 'fin', tools: ['draw', 'smudge', 'eraser'] },
  couleur: { kind: 'grain', grain: 'moyen', contrast: 2, alpha: .38, sizes: [4, 8, 15], palette: ['#1c1c1c', '#5b3a29', '#8b5a2b', '#c98a4b', '#f2c79b', '#ffe066', '#ffb703', '#fb8500', '#e63946', '#c9184a', '#ff8fab', '#9d4edd', '#5a189a', '#3a86ff', '#023e8a', '#48cae4', '#2a9d8f', '#52b788', '#1b4332', '#a7c957', '#6c757d', '#ffffff'], paper: '#fbfaf6', paperGrain: 'moyen', tools: ['draw', 'eraser'] },
  fusain: { kind: 'grain', grain: 'gros', contrast: 2.6, alpha: .42, sizes: [8, 18, 38], palette: ['#141210', '#2b2825', '#4a4643', '#f8f6f0'], labels: ['', '', '', 'craie'], paper: '#ebe6da', paperGrain: 'gros', tools: ['draw', 'smudge', 'eraser'], jitter: .35 },
  pastel: { kind: 'grain', grain: 'torchon', contrast: 2.4, alpha: .5, sizes: [10, 22, 42], palette: ['#2b2d42', '#6d597a', '#b56576', '#e56b6f', '#eaac8b', '#ffd6a5', '#fdffb6', '#caffbf', '#9bf6ff', '#a0c4ff', '#bdb2ff', '#ffc6ff', '#386641', '#bc6c25', '#fefae0', '#14213d'], paper: '#e6e1d5', paperGrain: 'torchon', tools: ['draw', 'smudge', 'eraser'], jitter: .25 },
  posca: { kind: 'solid', sizes: [5, 12, 26], labels: ['PC-1M', 'PC-5M', 'PC-8K'], palette: ['#111111', '#ffffff', '#e4002b', '#ff6f00', '#ffd400', '#00a650', '#7ed957', '#0057b8', '#00b5e2', '#7a2ec4', '#ff4fa3', '#8b5a2b', '#c0c0c0', '#d4af37', '#ffb3c7', '#b3e5ff'], paper: '#fdfdfb', paperGrain: 'fin', tools: ['draw', 'eraser'] },
  feutre: { kind: 'marker', alpha: .72, sizes: [4, 9, 18], palette: ['#1a1a1a', '#e5383b', '#ff7b00', '#ffd60a', '#70e000', '#008000', '#00b4d8', '#0353a4', '#7b2cbf', '#ff4d6d', '#ff99c8', '#8d5524', '#6c757d', '#3c096c'], paper: '#ffffff', paperGrain: 'fin', tools: ['draw', 'eraser'] },
  aquarelle: { kind: 'water', alpha: .68, sizes: [14, 30, 60], palette: ['#1d3557', '#457b9d', '#a8dadc', '#2a9d8f', '#606c38', '#283618', '#e9c46a', '#f4a261', '#e76f51', '#9d0208', '#b5838d', '#6d6875', '#3d405b', '#7f5539'], paper: '#fbf8f0', paperGrain: 'torchon', tools: ['draw', 'eraser'] },
  stylo: { kind: 'pen', alpha: .9, sizes: [1.4, 2.6, 4.5], palette: ['#1c3faa', '#101010', '#c1121f', '#2b9348'], labels: ['bleu', 'noir', 'rouge', 'vert'], paper: '#fcfbf7', paperGrain: 'fin', tools: ['draw', 'eraser'] },
  gouache: { kind: 'bristle', alpha: .92, sizes: [10, 22, 44], palette: ['#14213d', '#fca311', '#e63946', '#f1faee', '#a8dadc', '#457b9d', '#1d3557', '#2d6a4f', '#95d5b2', '#ffb4a2', '#6d6875', '#3a0ca3', '#f72585', '#ffd166', '#7f4f24', '#000000'], paper: '#f6f1e6', paperGrain: 'moyen', tools: ['draw', 'eraser'] },
  bombe: { kind: 'spray', sizes: [18, 40, 80], palette: ['#111111', '#ffffff', '#ff006e', '#fb5607', '#ffbe0b', '#8338ec', '#3a86ff', '#06d6a0', '#ef233c', '#2b2d42', '#80ed99', '#ff99c8'], paper: '#d8d4cc', paperGrain: 'mur', tools: ['draw', 'eraser'] },
};

// Papier du style, à la taille du morceau.
export function paperCanvas(style, w, h) {
  const kit = KITS[style], c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d'), im = x.createImageData(w, h), g = grain(kit.paperGrain), [r, gg, b] = hexRgb(kit.paper);
  const depth = kit.paperGrain === 'mur' ? 46 : kit.paperGrain === 'torchon' || kit.paperGrain === 'gros' ? 20 : 9;
  for (let y = 0; y < h; y++) for (let X = 0; X < w; X++) {
    const p = y * w + X, d = (g[(y % TEX) * TEX + (X % TEX)] - .5) * depth;
    im.data[p * 4] = r + d; im.data[p * 4 + 1] = gg + d; im.data[p * 4 + 2] = b + d; im.data[p * 4 + 3] = 255;
  }
  x.putImageData(im, 0, 0); return c;
}

const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

// Un peintre par morceau : `paint` garde le dessin, `stroke` le trait en cours
// pour les encres transparentes (qui ne doivent pas foncer sur elles-mêmes).
export class Painter {
  constructor(w, h, style) {
    this.w = w; this.h = h; this.style = style; this.kit = KITS[style];
    this.paint = mk(w, h); this.pctx = this.paint.getContext('2d');
    this.stroke = mk(w, h); this.sctx = this.stroke.getContext('2d');
    this.k = Math.max(.7, Math.sqrt(w * h) / 720); // les tailles suivent la taille du morceau
    this.color = this.kit.palette[0]; this.size = 1; this.tool = 'draw';
    this.undoStack = []; this.redoStack = []; this.active = null; this.changed = 0;
  }
  get radius() { return this.kit.sizes[this.size] * this.k / 2; }
  snapshot() { const c = mk(this.w, this.h); c.getContext('2d').drawImage(this.paint, 0, 0); return c; }
  restore(c) { this.pctx.globalCompositeOperation = 'copy'; this.pctx.globalAlpha = 1; this.pctx.drawImage(c, 0, 0); this.pctx.globalCompositeOperation = 'source-over'; }
  undo() { if (!this.undoStack.length) return false; this.redoStack.push(this.snapshot()); this.restore(this.undoStack.pop()); this.changed++; return true; }
  redo() { if (!this.redoStack.length) return false; this.undoStack.push(this.snapshot()); this.restore(this.redoStack.pop()); this.changed++; return true; }
  load(img) { this.pctx.drawImage(img, 0, 0); }

  pushUndo() { this.undoStack.push(this.snapshot()); if (this.undoStack.length > 15) this.undoStack.shift(); this.redoStack = []; }
  // record = false : pas de point d'annulation pour ce trait (dessin automatique).
  begin(x, y, pressure = .5, record = true) {
    if (record) this.pushUndo();
    const s = this.active = { x, y, p: pressure, dist: 0, last: { x, y }, t: performance.now(), seed: Math.random() * 1e4 };
    if (this.tool === 'draw' && this.kit.kind === 'bristle') {
      const n = 14; s.bristles = Array.from({ length: n }, (_, i) => ({ o: (i / (n - 1) - .5) * 2 + (Math.random() - .5) * .12, a: .45 + Math.random() * .55, w: .5 + Math.random() * .9 }));
    }
    if (!this.batch) this.sctx.clearRect(0, 0, this.w, this.h);
    this.dab(x, y, pressure, 0, 0, true);
  }
  move(x, y, pressure = .5) {
    const s = this.active; if (!s) return;
    const dx = x - s.last.x, dy = y - s.last.y, d = Math.hypot(dx, dy);
    const step = this.tool === 'smudge' ? Math.max(1, this.radius * .25) : this.stepFor();
    if (d < step) return;
    const n = Math.floor(d / step);
    for (let i = 1; i <= n; i++) {
      const t = i / n, px = s.last.x + dx * t, py = s.last.y + dy * t, pp = s.p + (pressure - s.p) * t;
      this.dab(px, py, pp, dx / d, dy / d, false, s.last.x + dx * (i - 1) / n, s.last.y + dy * (i - 1) / n);
    }
    s.dist += d; s.last = { x, y }; s.p = pressure; this.changed++;
  }
  end() {
    if (!this.active) return;
    if (!this.batch) { if (this.usesStroke) this.commitStroke(this.pctx); this.sctx.clearRect(0, 0, this.w, this.h); }
    this.active = null; this.changed++;
  }
  // Plusieurs traits d'encre transparente posés en une seule couche (dessin automatique) :
  // ils ne foncent pas là où ils se chevauchent.
  beginBatch() { this.batch = true; this.sctx.clearRect(0, 0, this.w, this.h); }
  endBatch() { if (!this.batch) return; this.batch = false; if (this.usesStroke) this.commitStroke(this.pctx); this.sctx.clearRect(0, 0, this.w, this.h); this.changed++; }
  cancel() { if (!this.active) return; this.sctx.clearRect(0, 0, this.w, this.h); this.active = null; if (this.undoStack.length) this.restore(this.undoStack.pop()); this.changed++; }
  get usesStroke() { return this.tool === 'draw' && ['marker', 'water', 'bristle'].includes(this.kit.kind); }
  // Pose le trait transparent en cours sur `ctx` (dessin final ou aperçu).
  commitStroke(ctx) {
    ctx.save(); ctx.globalAlpha = this.kit.alpha; ctx.globalCompositeOperation = this.kit.kind === 'bristle' ? 'source-over' : 'multiply'; ctx.drawImage(this.stroke, 0, 0); ctx.restore();
  }
  stepFor() {
    switch (this.tool === 'eraser' ? 'solid' : this.kit.kind) {
      case 'grain': return Math.max(.8, this.radius * .22);
      case 'water': return Math.max(1, this.radius * .1);
      case 'spray': return Math.max(1, this.radius * .3);
      default: return Math.max(.6, this.radius * .3);
    }
  }
  dab(x, y, p, ux, uy, first, px, py) {
    const ctx = this.pctx, r0 = this.radius, kit = this.kit, s = this.active;
    if (this.tool === 'eraser') {
      ctx.save(); ctx.globalCompositeOperation = 'destination-out'; ctx.fillStyle = '#000';
      ctx.beginPath(); ctx.arc(x, y, r0 * 1.2, 0, 7); ctx.fill(); ctx.restore(); return;
    }
    if (this.tool === 'smudge') {
      if (first) return;
      const R = Math.ceil(r0 * 1.3), t = this._tmp || (this._tmp = mk(1, 1));
      if (t.width !== R * 2) { t.width = t.height = R * 2; }
      const tc = t.getContext('2d'); tc.globalCompositeOperation = 'copy';
      tc.drawImage(this.paint, px - R, py - R, R * 2, R * 2, 0, 0, R * 2, R * 2);
      tc.globalCompositeOperation = 'destination-in';
      const g = tc.createRadialGradient(R, R, 0, R, R, R); g.addColorStop(0, 'rgba(0,0,0,.55)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      tc.fillStyle = g; tc.fillRect(0, 0, R * 2, R * 2);
      ctx.drawImage(t, x - R, y - R); return;
    }
    const pr = .55 + p * .9; // la pression (stylet) épaissit et fonce
    switch (kit.kind) {
      case 'grain': {
        const r = r0 * (.75 + p * .5) * (1 + (Math.random() - .5) * (kit.jitter || .1));
        ctx.save(); ctx.globalAlpha = Math.min(1, kit.alpha * pr);
        ctx.fillStyle = grainPattern(ctx, kit.grain, this.color, kit.contrast - (Math.round(p * 4) / 4 - .5) * 1.2);
        ctx.beginPath();
        if (kit.jitter) { // bâton irrégulier
          const n = 9; for (let i = 0; i <= n; i++) { const a = i / n * 6.283, rr = r * (.8 + .4 * Math.random()); i ? ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr * .8) : ctx.moveTo(x + rr, y); }
        } else ctx.arc(x, y, r, 0, 7);
        ctx.fill(); ctx.restore(); return;
      }
      case 'solid': case 'marker': case 'pen': {
        const c = kit.kind === 'marker' ? this.sctx : ctx;
        const w = kit.kind === 'pen' ? r0 * 2 * (.6 + p * .8) : r0 * 2;
        c.save(); c.strokeStyle = c.fillStyle = this.color; c.lineCap = c.lineJoin = 'round'; c.lineWidth = w;
        if (kit.kind === 'pen') c.globalAlpha = kit.alpha;
        if (first) { c.beginPath(); c.arc(x, y, w / 2, 0, 7); c.fill(); }
        else { c.beginPath(); c.moveTo(px, py); c.lineTo(x, y); c.stroke(); }
        c.restore(); return;
      }
      case 'water': {
        // Lavis : bord légèrement ondulé, pigment qui s'accumule sur le bord du trait.
        const c = this.sctx, wob = .82 + .18 * Math.sin(s.dist / (r0 * 1.7) + s.seed) * Math.sin(s.dist / (r0 * .9) + s.seed * 2);
        const r = r0 * wob * (.8 + p * .4), [R, G, B] = hexRgb(this.color);
        const g = c.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, `rgba(${R},${G},${B},.05)`); g.addColorStop(.75, `rgba(${R},${G},${B},.07)`); g.addColorStop(.95, `rgba(${R},${G},${B},.12)`); g.addColorStop(1, `rgba(${R},${G},${B},0)`);
        c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); return;
      }
      case 'bristle': {
        if (first) return;
        const c = this.sctx, load = Math.max(.12, 1 - s.dist / Math.max(r0 * 40, 500 * this.k)); // la peinture s'épuise le long du trait
        const nx = -uy, ny = ux, [R, G, B] = hexRgb(this.color);
        c.save(); c.lineCap = 'round';
        for (const b of s.bristles) {
          const o = b.o * r0 * (.8 + p * .4), dry = thash(Math.floor(s.dist / 3 + b.o * 97), Math.floor(s.seed), 3);
          if (dry > load * 1.3) continue;
          const t = (b.a - .72) * .5; // chaque poil dépose un ton un peu différent
          c.strokeStyle = t > 0 ? `rgb(${R + (255 - R) * t},${G + (255 - G) * t},${B + (255 - B) * t})` : `rgb(${R * (1 + t)},${G * (1 + t)},${B * (1 + t)})`;
          c.lineWidth = r0 * .32 * b.w;
          c.beginPath(); c.moveTo(px + nx * o, py + ny * o); c.lineTo(x + nx * o, y + ny * o); c.stroke();
        }
        c.restore(); return;
      }
      case 'spray': {
        const r = r0 * (.8 + p * .5), n = Math.round(r * r * .09) + 8;
        ctx.save(); ctx.fillStyle = this.color;
        for (let i = 0; i < n; i++) {
          const a = Math.random() * 6.283, d = r * Math.sqrt(-2 * Math.log(Math.random() + 1e-9)) * .42;
          if (d > r * 1.2) continue;
          ctx.globalAlpha = .25 + Math.random() * .6; const sz = Math.max(.6, this.k * (.4 + Math.random() * .9));
          ctx.fillRect(x + Math.cos(a) * d, y + Math.sin(a) * d, sz, sz);
        }
        const g = ctx.createRadialGradient(x, y, 0, x, y, r * .55), [R, G, B] = hexRgb(this.color);
        g.addColorStop(0, `rgba(${R},${G},${B},.12)`); g.addColorStop(1, `rgba(${R},${G},${B},0)`);
        ctx.globalAlpha = 1; ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r * .55, 0, 7); ctx.fill();
        ctx.restore(); return;
      }
    }
  }
}
