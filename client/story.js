// The end of a round: a chalky map of where everybody crept, and the best bits told back.
import { GARDEN as G, BELL, CAGE } from '../shared/garden.js';
import { untrail } from '../shared/tale.js';
import { path } from '../shared/nav.js';
const INK = { pip: '#d2432c', bramble: '#4f8a35', odie: '#c2408c', fitch: '#2f6fc0' }, N = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const num = n => N[n] || String(n), steps = d => { const n = Math.max(1, Math.round(d / .7)); return n === 1 ? 'one step' : num(n) + ' steps'; }, times = n => n === 1 ? 'once' : n === 2 ? 'twice' : num(n) + ' times', secs = t => { const n = Math.max(1, Math.round(t)); return n === 1 ? 'a second' : num(n) + ' seconds'; };

export function tell([k, i, a, b], me, sk, name) {
  const W = i === me ? 'You' : name(i), w = i === me ? 'you' : name(i), S = sk === me ? 'You' : name(sk), s = sk === me ? 'you' : name(sk), was = sk === me ? 'were' : 'was';
  if (k === 'close') return a < 2.2 ? b < 2.2 ? `${S} walked right past ${w}, ${steps(b)} away.` : `${S} passed ${steps(b)} from ${w} and never knew.` : `${S} ${was} ${steps(b)} from ${w} for ${secs(a)}, and never knew.`;
  if (k === 'passed') return `${S} walked past ${w} ${times(a)}.`;
  if (k === 'fled') return `${W} outran ${s} for ${secs(a)}.`;
  if (k === 'snort') return `${W} couldn’t hold the laugh in.`;
  if (k === 'home') return b < 12 ? `${W} touched home with ${s} ${steps(b)} away.` : `${W} touched home, and nobody was near.`;
  if (k === 'rang') return `${W} freed ${a > 1 ? 'two friends' : 'a friend'}${b < 12 ? `, with ${s} ${steps(b)} away` : ''}.`;
  if (k === 'cheek') return `${W} giggled at ${s} ${times(a)}, and got away with it.`;
  return '';
}

// The footprints are four seconds apart, so fill in the walk between them the way feet would have gone
function walk(a, b, shut) {
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]); if (d < 2 || d > 24) return [b]; const w = path(a[0], 0, a[1], b[0], 0, b[1], null, shut); if (!w || w.len > d * 2.6 + 5) return [b]; const o = []; for (let i = 3; i < w.length - 2; i += 3) o.push([w[i].x, w[i].z]); o.push(b); return o;
}
const SHUT = [[[-32, -26.5], [-16.9, -26.5], [-16.9, -19.2], [-12.8, -19.2], [-12.8, -13.8], [-32, -13.8]], [[-32, 7], [-12.6, 7], [-12.6, 12.8], [-8.5, 12.8], [-8.5, 30], [-32, 30]], [[12.4, -24.4], [15.2, -24.4], [15.2, -26.5], [32, -26.5], [32, 3.7], [12.4, 3.7]], [[14.8, 3.7], [32, 3.7], [32, 30], [13.5, 30], [13.5, 10], [14.8, 10]]];
let plan = null;
function paper(size, shut) { // drawn once per evening
  if (plan && plan.shut === shut && plan.width === size) return plan; const c = document.createElement('canvas'); c.width = c.height = size; c.shut = shut; const x = c.getContext('2d'), k = size / 65; x.fillStyle = '#e6d5a4'; x.fillRect(0, 0, size, size); x.scale(k, k); x.translate(32.5, 32);
  x.fillStyle = '#d8c48c'; for (const p of G.paint) { if (p.mat === 'grass') continue; x.beginPath(); p.rad ? x.arc(p.x, p.z, p.rad, 0, 7) : x.rect(p.x0, p.z0, p.x1 - p.x0, p.z1 - p.z0); x.fill(); }
  const C = { hedge: '#7d8a4c', boxhedge: '#98a263', yew: '#6f7c42', wall: '#8b7355', turret: '#8b7355', house: '#a58c68', plank: '#8b6b45', glass: '#9fb3a8', kerb: '#9fb3a8', basin: '#8fabb5', rock: '#8b7355', trunk: '#8b6b45', oak: '#8b6b45', bed: '#b89a63', column: '#8b7355', plinth: '#8b7355', topiary: '#6f7c42', dais: '#c9b27a', bellpier: '#7a5a34' };
  for (const s of G.solids) { if (!C[s.k] || s.y1 < 0) continue; x.fillStyle = C[s.k]; x.save(); x.translate(s.x, s.z); if (s.t === 'b') { x.rotate(s.r); x.fillRect(-s.hx, -s.hz, s.hx * 2, s.hz * 2); } else { x.beginPath(); x.arc(0, 0, s.rad, 0, 7); x.fill(); } x.restore(); }
  x.fillStyle = '#8f9a5a'; for (const b of G.bushes) { x.beginPath(); x.arc(b.x, b.z, b.r * .8, 0, 7); x.fill(); } x.strokeStyle = '#8a6a2e'; x.lineWidth = .35; x.beginPath(); x.arc(CAGE.x, CAGE.z, CAGE.rad, 0, 7); x.stroke();
  SHUT.forEach((p, i) => { if (!(shut >> i & 1)) return; x.fillStyle = 'rgba(88,72,58,.5)'; x.beginPath(); p.forEach(q => x.lineTo(...q)); x.fill(); });
  x.strokeStyle = '#33291d'; x.lineWidth = .5; for (const r of G.rails) if (r.mask & shut) { x.setLineDash([.35, .35]); x.beginPath(); x.moveTo(r.x0, r.z0); x.lineTo(r.x1, r.z1); x.lineWidth = 1.1; x.stroke(); } x.setLineDash([]);
  x.fillStyle = '#c08a2c'; x.beginPath(); x.moveTo(BELL.x - 1.3, BELL.z + 1); x.quadraticCurveTo(BELL.x - 1, BELL.z - 1.8, BELL.x, BELL.z - 1.8); x.quadraticCurveTo(BELL.x + 1, BELL.z - 1.8, BELL.x + 1.3, BELL.z + 1); x.fill(); return plan = c;
}
// returns draw(progress 0..1); the paths creep out from the bell the way they were walked
export function storyMap(canvas, R, chars, pics, shut) {
  const size = canvas.width, x = canvas.getContext('2d'), k = size / 65, T = R.trail.map(untrail), len = Math.max(2, ...T.map(t => t.length)), P = ([a, b]) => [(a + 32.5) * k, (b + 32) * k], face = {};
  chars.forEach((c, i) => { const m = new Image(); m.src = i === R.seeker ? pics.mask : pics[c]; face[i] = m; });
  // where did each Hider stay longest, away from the aviary?
  const den = T.map((t, i) => { if (i === R.seeker) return null; let best = null, n = 0, a = 0; for (let j = 1; j <= t.length; j++) if (j === t.length || Math.hypot(t[j][0] - t[a][0], t[j][1] - t[a][1]) > 1.6) { if (j - a > n && Math.hypot(t[a][0] - CAGE.x, t[a][1] - CAGE.z) > 3) { n = j - a; best = [...t[a], a]; } a = j; } return n > 1 ? best : null; });
  const legs = T.map(() => []);
  return p => {
    x.setTransform(1, 0, 0, 1, 0, 0); x.drawImage(paper(size, shut), 0, 0); const upto = p * (len - 1); x.lineCap = x.lineJoin = 'round';
    for (const i of [R.seeker, ...[0, 1, 2, 3].filter(j => j !== R.seeker)]) { const t = T[i]; if (t.length < 2) continue; const sk = i === R.seeker; x.strokeStyle = sk ? '#1d1712' : INK[chars[i]]; x.lineWidth = (sk ? .55 : .8) * k; x.globalAlpha = sk ? .75 : .9; x.setLineDash(sk ? [.1 * k, 1.1 * k] : []); x.beginPath(); x.moveTo(...P(t[0])); for (let j = 1; j < t.length && j - 1 < upto; j++) { const u = Math.min(1, upto - (j - 1)), a = t[j - 1], b = t[j]; if (Math.hypot(b[0] - a[0], b[1] - a[1]) > 24) { x.moveTo(...P(b)); continue; } const g = legs[i][j] ||= walk(a, b, shut), n = g.length * u; for (let h = 0; h < Math.floor(n); h++) x.lineTo(...P(g[h])); } x.stroke(); }
    x.setLineDash([]); x.globalAlpha = 1; const s = 5.6 * k;
    if (p >= 1) for (const [i, mx, mz, kind] of R.mark) { const [a, b] = P([mx, mz]), r = 1.05 * k; x.strokeStyle = x.fillStyle = INK[chars[i]]; x.lineWidth = .75 * k; if (kind === 1) { x.beginPath(); x.moveTo(a - r, b - r); x.lineTo(a + r, b + r); x.moveTo(a + r, b - r); x.lineTo(a - r, b + r); x.stroke(); } else if (kind === 0) { x.lineWidth = .5 * k; x.beginPath(); x.arc(a, b, r * 1.7, 0, 7); x.stroke(); } }
    den.forEach((d, i) => { if (!d || d[2] > upto || !face[i].complete) return; const [a, b] = P(d); x.beginPath(); x.fillStyle = '#f3e6bf'; x.strokeStyle = INK[chars[i]]; x.lineWidth = .5 * k; x.arc(a, b - s * .5, s * .52, 0, 7); x.fill(); x.stroke(); x.drawImage(face[i], a - s * .5, b - s, s, s); });
    if (face[R.seeker].complete && T[R.seeker].length) { const [a, b] = P(T[R.seeker][Math.min(T[R.seeker].length - 1, Math.floor(upto))]); x.drawImage(face[R.seeker], a - s * .55, b - s * .9, s * 1.1, s * 1.1); }
  };
}
