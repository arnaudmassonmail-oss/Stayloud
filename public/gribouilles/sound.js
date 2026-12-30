// GRIBOUILLES : sons légers. Les bruits sont fabriqués une seule fois, et les sons répétés sont espacés
// pour ne pas faire ramer le téléphone.
let ac = null, buf = null; const last = {};
export const sound = { on: true };
export function wake() { if (!sound.on) return; try { ac ||= new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === "suspended") ac.resume(); } catch { } }
function tone(f0, f1, d, type, vol, delay = 0) { const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + delay; o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + d); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0001, t + d); o.connect(g).connect(ac.destination); o.start(t); o.stop(t + d + .02); }
function noise(d, freq, vol) { if (!buf) { buf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const a = buf.getChannelData(0); for (let i = 0; i < a.length; i++) a[i] = Math.random() * 2 - 1; } const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(), t = ac.currentTime; s.buffer = buf; f.type = "lowpass"; f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(80, t + d); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0001, t + d); s.connect(f).connect(g).connect(ac.destination); s.start(t, Math.random() * .3, d); }
const S = {
  zap: [.24, () => tone(1500 + Math.random() * 300, 420, .07, "square", .012)], pop: [.07, () => tone(300 + Math.random() * 180, 90, .09, "triangle", .09)],
  green: [.1, () => tone(520, 1050, .14, "triangle", .12)], gain: [.1, () => [523, 659, 784].forEach((f, i) => tone(f, f * 1.01, .16, "triangle", .14, i * .06))],
  hurt: [.18, () => tone(260, 80, .22, "sawtooth", .08)], boss: [1, () => { tone(110, 55, .8, "sawtooth", .13); noise(.7, 500, .25); }],
  fire: [.3, () => noise(.8, 1400, .16)], burn: [.15, () => noise(.6, 900, .3)], tornado: [.3, () => { noise(1.3, 700, .3); tone(170, 420, 1, "sine", .07); }], bolt: [.3, () => tone(900, 1700, .5, "square", .025)],
  stomp: [.3, () => tone(700, 160, .9, "sine", .07)], thud: [.1, () => { noise(.3, 260, .6); tone(120, 38, .28, "sine", .3); }],
  pew: [.16, () => tone(620 + Math.random() * 120, 190, .12, "triangle", .05)],
  strike: [.1, () => { noise(.35, 5000, .4); tone(1900, 70, .22, "sawtooth", .09); }], crack: [1, () => { noise(.5, 3000, .4); tone(500, 60, .4, "square", .08); }],
  win: [1, () => { noise(1, 900, .45); [523, 659, 784, 1047].forEach((f, i) => tone(f, f, .3, "triangle", .15, .25 + i * .12)); }], over: [1, () => [392, 330, 262, 196].forEach((f, i) => tone(f, f * .97, .32, "triangle", .14, i * .2))],
};
export function play(events) { if (!sound.on || !ac || ac.state !== "running") return; const now = ac.currentTime; for (const e of new Set(events)) { const s = S[e]; if (s && now - (last[e] ?? -9) > s[0]) { last[e] = now; s[1](); } } }
