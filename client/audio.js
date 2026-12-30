// Every sound is made here, from noise and sine waves, when the page opens.
// Position matters more than polish: you should be able to close your eyes and
// know that somebody is on the gravel, behind the hedge, to your left.
import { GARDEN as G, BELL } from '../shared/garden.js';
import { raycast } from '../shared/world.js';

export class Sound {
  constructor() { this.on = false; this.vol = .8; this.buf = {}; this.next = 0; this.k = 0; this.pos = { x: 0, y: 1, z: 0 }; }
  start() {
    if (this.on) { if (this.ac.state !== 'running') this.ac.resume().catch(() => {}); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return; try { this.ac = new AC(); } catch { return; } this.on = true; const a = this.ac; a.resume().catch(() => {});
    this.out = a.createGain(); this.out.gain.value = this.vol; const lim = a.createDynamicsCompressor(); lim.threshold.value = -10; lim.ratio.value = 6; this.out.connect(lim); lim.connect(a.destination);
    this.sr = a.sampleRate; this.rev = a.createConvolver(); this.rev.buffer = this.make(1.9, (i, t) => (Math.random() * 2 - 1) * Math.pow(1 - t / 1.9, 3.2) * (t < .012 ? t / .012 : 1), 2); const rg = a.createGain(); rg.gain.value = .5; this.rev.connect(rg); rg.connect(this.out); this.bake(); this.level(); this.ambience();
  }
  volume(v) { this.vol = v; if (this.on) this.out.gain.setTargetAtTime(v, this.ac.currentTime, .05); }
  make(sec, f, ch = 1) { const n = Math.floor(sec * this.sr), b = this.ac.createBuffer(ch, n, this.sr); for (let c = 0; c < ch; c++) { const d = b.getChannelData(c); for (let i = 0; i < n; i++) d[i] = f(i, i / this.sr, c); } return b; }
  noise(lo, hi) { // crude band-limited noise generator
    let a = 0, b = 0; const kl = 1 - Math.exp(-2 * Math.PI * hi / this.sr), kh = 1 - Math.exp(-2 * Math.PI * lo / this.sr); return () => { const n = Math.random() * 2 - 1; a += (n - a) * kl; b += (a - b) * kh; return a - b; };
  }
  bake() {
    const B = this.buf, S = Math.sin, P2 = Math.PI * 2, E = Math.exp;
    const step = (n, f) => { B[n] = [0, 1, 2, 3].map(v => f(v)); };
    step('grass', v => { const n = this.noise(500, 2600 + v * 250), m = this.noise(60, 260); return this.make(.2, (i, t) => n() * 1.5 * E(-(((t - .05) / .035) ** 2)) + m() * 3.4 * E(-t * 34) + n() * .5 * E(-(((t - .1) / .03) ** 2))); });
    step('stone', v => { const n = this.noise(900, 5200), f = 165 + v * 14; return this.make(.17, (i, t) => S(P2 * f * t * (1 - t)) * .75 * E(-t * 52) + n() * 1.5 * E(-t * 95) + n() * .42 * E(-(((t - .06) / .014) ** 2))); });
    step('gravel', v => { const n = this.noise(1500, 7000), k = Array.from({ length: 9 }, () => [Math.random() * .13, .3 + Math.random()]); return this.make(.23, (i, t) => { let e = 0; for (const [a, g] of k) e += g * E(-(((t - a) / .0055) ** 2)); return n() * e * 1.6 + S(P2 * 95 * t) * .35 * E(-t * 42); }); });
    step('wood', v => { const n = this.noise(300, 2200), f = 118 + v * 9; return this.make(.26, (i, t) => (S(P2 * f * t) + .5 * S(P2 * f * 2.72 * t) + .22 * S(P2 * f * 5.1 * t)) * .72 * E(-t * 27) + n() * 1.1 * E(-t * 80)); });
    step('leaves', v => { const n = this.noise(1800, 9000), k = Array.from({ length: 15 }, () => [Math.random() * .2, .2 + Math.random() * .8]); return this.make(.3, (i, t) => { let e = 0; for (const [a, g] of k) e += g * E(-(((t - a) / .008) ** 2)); return n() * e * 1.15; }); });
    B.dirt = B.grass; step('puddle', v => { const n = this.noise(400, 3000); return this.make(.3, (i, t) => n() * 1.6 * E(-t * 22) + S(P2 * (420 + 900 * t) * t) * .22 * E(-(((t - .08) / .04) ** 2))); });
    step('rustle', v => { const n = this.noise(1300, 7500), w = 7 + v * 2; return this.make(.55, (i, t) => n() * .95 * Math.pow(Math.max(0, S(P2 * w * t + v)), 2) * E(-(((t - .22) / .17) ** 2))); });
    step('land', v => { const n = this.noise(50, 420); return this.make(.32, (i, t) => n() * 5 * E(-t * 21) + S(P2 * 62 * t) * .9 * E(-t * 17)); });
    const creak = (len, f0, f1, g) => { let ph = 0; const n = this.noise(400, 3000); return this.make(len, (i, t) => { const u = t / len, f = f0 + (f1 - f0) * u + 16 * S(P2 * 3.1 * t); ph += f / this.sr; const p = ph % 1; return g * (E(-p * 9) * S(P2 * p * 7) + E(-p * 14) * n() * .7) * S(Math.PI * u) ** .7; }); };
    B.creak = [creak(.85, 34, 62, .55), creak(.75, 58, 30, .5)]; B.rope = [creak(1.0, 24, 44, .45), creak(1.1, 21, 50, .45)]; B.wood2 = [creak(1.6, 13, 24, .3), creak(1.3, 19, 12, .3)];
    B.shut = [this.make(.3, (i, t) => (S(P2 * 92 * t) + .6 * S(P2 * 143 * t)) * E(-t * 24) * .9 + (Math.random() - .5) * E(-t * 90))];
    const n1 = this.noise(500, 3500); B.swipe = [this.make(.28, (i, t) => n1() * 1.5 * E(-(((t - .1) / .06) ** 2)))];
    B.cage = [this.make(1.1, (i, t) => { let s = 0; for (const [f, g] of [[611, 1], [934, .8], [1487, .55], [2210, .4]]) s += S(P2 * f * t) * g * E(-t * (5 + f / 260)); const u = t - .12; if (u > 0) for (const [f, g] of [[583, .8], [887, .6], [1712, .4]]) s += S(P2 * f * u) * g * E(-u * (6 + f / 240)); return s * .3; })];
    const n2 = this.noise(1500, 8000); B.whirl = [this.make(1.5, (i, t) => n2() * .95 * (S(P2 * (3 + t * 5) * t) * .5 + .5) * S(Math.PI * t / 1.5))];
    B.oh = [330, 262, 392, 294].map(f0 => { let ph = 0; return this.make(.36, (i, t) => { const u = t / .36, f = f0 * (1.22 + .45 * S(Math.PI * u * .9) - .3 * u); ph += f / this.sr; const x = P2 * ph; return (S(x) + .5 * S(2 * x) * (1 - u) + .22 * S(3 * x)) * .32 * Math.min(1, t * 60) * Math.pow(1 - u, 1.1); }); });
    // the bell: hum, prime, minor tierce, quint, nominal... each dying at its own pace, slightly split so it beats
    const f0 = 233, part = [[.5, .62, .24], [1, .75, .42], [1.19, .62, .55], [1.5, .3, .8], [2, .72, .75], [2.52, .3, 1.3], [2.98, .24, 1.7], [4.12, .22, 2.4], [5.38, .14, 3.4], [6.7, .1, 5]], st = this.noise(1200, 6000);
    B.bell = [this.make(8.5, (i, t, c) => { let s = 0; for (const [r, g, d] of part) s += g * E(-t * d) * (S(P2 * f0 * r * t) + .55 * S(P2 * f0 * r * 1.0028 * t + c * 1.2)); return (s * .21 + st() * .5 * E(-t * 70)) * Math.min(1, t * 900) * (t > 8 ? (8.5 - t) * 2 : 1); }, 2)];
    const pluck = f => this.make(1.7, (i, t) => (S(P2 * f * t) + .32 * S(P2 * f * 3.01 * t) * E(-t * 7) + .12 * S(P2 * f * 6.2 * t) * E(-t * 13)) * .26 * E(-t * 3.1) * Math.min(1, t * 400)); B.box = [0, 2, 3, 5, 7, 9, 10, 12, 14, 15].map(n => pluck(440 * 2 ** (n / 12)));
    B.chirp = [4300, 4650, 3900].map(f => this.make(.42, (i, t) => { const k = t * 21, u = k % 1; return k < 6 ? S(P2 * f * t) * Math.pow(S(Math.PI * u), 2) * .3 : 0; })); B.hoot = [this.make(1.5, (i, t) => { const e = E(-(((t - .22) / .12) ** 2)) + E(-(((t - .85) / .26) ** 2)) * .9; return (S(P2 * (372 - 24 * t) * t) + .16 * S(P2 * 744 * t)) * e * .3; })];
    B.tick = [1900, 1500].map(f => this.make(.05, (i, t) => S(P2 * f * t) * .4 * E(-t * 190))); let br = 0; B.windL = [this.make(6, (i, t) => { br = br * .985 + (Math.random() * 2 - 1) * .06; const x = t / 6 * P2; return br * (1.1 + .5 * S(x) + .3 * S(3 * x + 1)) * Math.min(1, t * 4, (6 - t) * 4); }, 2)]; const nw = this.noise(500, 4200), nx = this.noise(150, 900); B.waterL = [this.make(4, (i, t) => (nw() * .55 + nx() * .8 * (1 + .5 * S(P2 * 3 * t) * S(P2 * 1.75 * t))) * Math.min(1, t * 10, (4 - t) * 10))]; const nl = this.noise(2000, 7000); B.treeL = [this.make(7, (i, t) => nl() * .42 * Math.pow(.5 + .5 * S(P2 * t / 7 * 2 - 1.2), 2) * (.8 + .2 * S(P2 * 1.3 * t)))]; const nb = this.noise(100, 400); B.beeL = [this.make(3, (i, t) => ((t * 178) % 1 - .5) * .09 * (1 + .3 * S(P2 * 2 * t)) + nb() * .02)];
  }
  // no material should shout: the peaks are brought level, the gait decides loudness
  level() { for (const set of Object.values(this.buf)) for (const b of set) { let pk = 0; for (let c = 0; c < b.numberOfChannels; c++) for (const v of b.getChannelData(c)) pk = Math.max(pk, Math.abs(v)); if (pk > 1.15) for (let c = 0; c < b.numberOfChannels; c++) { const d = b.getChannelData(c); for (let i = 0; i < d.length; i++) d[i] *= 1.15 / pk; } } }
  pan(x, y, z, ref = 2.2, roll = 1.25, max = 60) { const p = this.ac.createPanner(); p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = ref; p.rolloffFactor = roll; p.maxDistance = max; if (p.positionX) { p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z; } else p.setPosition(x, y, z); return p; }
  // walls and hedges take the edge off a sound but never hide it completely
  at(name, x, y, z, o = {}) {
    if (!this.on || this.ac.state !== 'running') return; const set = this.buf[name]; if (!set) return; const a = this.ac, s = a.createBufferSource(); s.buffer = o.i != null ? set[o.i % set.length] : set[Math.floor(Math.random() * set.length)]; s.playbackRate.value = (o.rate || 1) * (1 + (Math.random() - .5) * (o.vary ?? .1)); const g = a.createGain(); g.gain.value = o.gain ?? 1; let n = s;
    if (!o.own) { const L = this.pos, d = Math.hypot(x - L.x, z - L.z), f = a.createBiquadFilter(); f.type = 'lowpass'; const shut = d > .5 && raycast(L.x, L.y, L.z, x, y + .4, z, this.dyn || { doors: 0 }) < .98; f.frequency.value = shut ? 1100 : Math.max(2200, 15000 - d * 420); if (shut) g.gain.value *= .72; n.connect(f); n = f; }
    n.connect(g); if (o.own) g.connect(this.out); else { const p = this.pan(x, y, z, o.ref, o.roll); g.connect(p); p.connect(this.out); if (o.wet) { const w = a.createGain(); w.gain.value = o.wet; p.connect(w); w.connect(this.rev); } } if (o.own && o.wet) { const w = a.createGain(); w.gain.value = o.wet; g.connect(w); w.connect(this.rev); } s.start(a.currentTime + (o.delay || 0)); return s;
  }
  step(surface, gait, x, y, z, own) { const g = { c: .10, w: .34, r: .95 }[gait] || .4, under = y < -.6; this.at(this.buf[surface] ? surface : 'grass', x, y + .1, z, { gain: g * (own ? .42 : 1.25), own, ref: gait === 'r' ? 2.8 : 1.9, wet: under ? .8 : .08, rate: gait === 'c' ? .88 : 1 }); }
  bell() { this.at('bell', BELL.x, 2.7, BELL.z, { gain: 1.5, ref: 14, roll: .7, wet: .45, vary: 0 }); }
  tune(notes, gap = .2, gain = .5) { if (this.on) notes.forEach((n, i) => n != null && this.at('box', 0, 0, 0, { i: n, own: 1, gain, delay: i * gap, wet: .5, vary: 0 })); }
  loop(name, gain, x, y, z, ref, roll) { const a = this.ac, s = a.createBufferSource(), g = a.createGain(); s.buffer = this.buf[name][0]; s.loop = true; s.loopStart = 0; g.gain.value = gain; s.connect(g); if (x == null) g.connect(this.out); else { const p = this.pan(x, y, z, ref, roll); g.connect(p); p.connect(this.out); } s.start(0, Math.random() * 2); return g; }
  ambience() { this.wind = this.loop('windL', .3); this.loop('waterL', .5, 21.5, 1.2, -8.5, 2.2, 1.7); this.loop('waterL', .13, 31.4, .8, -2.6, 1.2, 2.2); this.loop('beeL', .5, -30.6, .7, 26.2, 1, 2.4); this.loop('treeL', .75, -20, 3.5, 19, 7, 1.1); this.loop('treeL', .7, 17.2, 5, 26.6, 6, 1.2); this.loop('treeL', .35, -22, 2.5, -16, 5, 1.2); }
  listen(pos, yaw, under, dyn, dt, inside) { // ears on the character, facing where the camera looks
    this.pos = pos; this.dyn = dyn; if (!this.on) return; const L = this.ac.listener, fx = Math.sin(yaw), fz = Math.cos(yaw), t = this.ac.currentTime; if (L.positionX) { L.positionX.setTargetAtTime(pos.x, t, .02); L.positionY.setTargetAtTime(pos.y, t, .02); L.positionZ.setTargetAtTime(pos.z, t, .02); L.forwardX.setTargetAtTime(fx, t, .02); L.forwardY.value = 0; L.forwardZ.setTargetAtTime(fz, t, .02); L.upX.value = 0; L.upY.value = 1; L.upZ.value = 0; } else { L.setPosition(pos.x, pos.y, pos.z); L.setOrientation(fx, 0, fz, 0, 1, 0); }
    this.wind.gain.setTargetAtTime(under ? .05 : inside ? .09 : .3, t, .5); if ((this.next -= dt) > 0) return; this.next = .35 + Math.random() * 1.1; const r = Math.random(), a = Math.random() * 6.28, d = 7 + Math.random() * 13, x = pos.x + Math.sin(a) * d, z = pos.z + Math.cos(a) * d;
    if (r < .62) this.at('chirp', x, .2, z, { gain: under ? .05 : .22, ref: 3, vary: .06 }); else if (r < .665) this.at('hoot', x * 1.5, 7, z * 1.5, { gain: .55, ref: 9, wet: .5 }); else if (r < .73) this.at('wood2', -5.6, 3.6, 21, { gain: .8, ref: 3 }); else if (r < .79) this.at('wood2', 14.6, 3.5, 26.2, { gain: .8, ref: 3 }); else if (r < .85) { const b = G.bushes[Math.floor(Math.random() * G.bushes.length)]; if (Math.hypot(b.x - pos.x, b.z - pos.z) > 6) this.at('rustle', b.x, .8, b.z, { gain: .16, ref: 2.5 }); }
  }
}
