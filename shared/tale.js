// "You walked right past me!" Watches a round and remembers the parts worth telling:
// near misses the Seeker never noticed, narrow escapes, cheek, rescues, and where
// everybody went. Nothing here changes the rules, and nobody hears it until the end.
import { canSee } from './world.js';
const D = (a, b) => Math.hypot(a.x - b.x, a.z - b.z) + Math.abs(a.y - b.y) * 2;
const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_', put = v => A[Math.max(0, Math.min(63, Math.floor(v + 32)))];
export const EVERY = 4; // seconds between footprints
// footprints -> [[x, z], ...], to the nearest metre
export const untrail = s => Array.from({ length: s.length >> 1 }, (_, i) => [A.indexOf(s[i * 2]) - 31.5, A.indexOf(s[i * 2 + 1]) - 31.5]);

export class Tale {
  constructor(g) { this.g = g; this.begin(); }
  begin() { this.t = 0; this.n = 0; this.list = []; this.mark = []; this.trail = ['', '', '', '']; this.h = [0, 1, 2, 3].map(() => ({ hush: null, best: null, passes: 0, run: null, tease: 0, moved: 0, x: 0, z: 0 })); }
  tick(dt) {
    this.t += dt; const g = this.g; if (this.t >= this.trail[0].length / 2 * EVERY) g.players.forEach((p, i) => this.trail[i] += put(p.x) + put(p.z));
    if (++this.n % 4) return; dt *= 4; const s = g.players[g.seeker];
    for (const p of g.hiders) {
      const h = this.h[p.id], d = D(p, s); if (p.state !== 'free') { h.hush = h.run = null; continue; }
      const a = Math.atan2(p.x - s.x, p.z - s.z) - s.yaw, ahead = Math.cos(a) > 0.35, seen = ahead && d < 16 && canSee(s, p, g.dyn, true) > 0.08;
      // so close, and never noticed
      if (h.hush) { const c = h.hush; if (seen || d > 5) this.settle(p); else { c.t += dt; if (d < c.d) { c.d = d; c.x = p.x; c.z = p.z; } } } else if (!seen && d < 3.6 && p.immune <= 0) h.hush = { t: 0, d, x: p.x, z: p.z };
      // chased, and got away
      const sp = Math.hypot(p.vx, p.vz); if (h.run) { if (seen && d < 9) h.run.gap = 0; else h.run.gap += dt; h.run.t += dt; if (d < h.run.d) h.run.d = d; if (h.run.gap > 3) { if (h.run.t - 3 > 5 && h.run.d < 4) this.add('fled', p.id, h.run.t - 3, h.run.d, 14 + h.run.t); h.run = null; } } else if (seen && d < 6 && sp > 3) h.run = { t: 0, gap: 0, d };
    }
  }
  settle(p) { const h = this.h[p.id], c = h.hush; h.hush = null; if (!c || c.t < 0.8) return; h.passes++; this.mark.push([p.id, Math.round(c.x), Math.round(c.z), 0]); if (!h.best || c.t / (c.d + 0.5) > h.best.t / (h.best.d + 0.5)) h.best = c; }
  add(k, who, a, b, w) { this.list.push({ k, who, a: Math.round(a * 10) / 10, b: Math.round(b * 10) / 10, w }); }
  teased(p) { const g = this.g, h = this.h[p.id]; if (g.phase === 'seek' && D(p, g.players[g.seeker]) < 13) h.tease++; }
  snorted(p) { this.add('snort', p.id, 0, D(p, this.g.players[this.g.seeker]), 9); }
  homed(p) { const d = D(p, this.g.players[this.g.seeker]); this.add('home', p.id, 0, d, d < 12 ? 26 - d : 8); this.mark.push([p.id, Math.round(p.x), Math.round(p.z), 2]); }
  rang(p, freed) { if (freed.length) { const d = D(p, this.g.players[this.g.seeker]); this.add('rang', p.id, freed.length, d, 12 + freed.length * 4 + Math.max(0, 14 - d)); } }
  caught(p) { const h = this.h[p.id]; h.hush = h.run = null; h.tease = 0; this.mark.push([p.id, Math.round(p.x), Math.round(p.z), 1]); }
  finish() {
    for (const p of this.g.hiders) { const h = this.h[p.id]; this.settle(p); if (h.best) this.add('close', p.id, h.best.t, h.best.d, 16 + Math.min(14, h.best.t * 1.6) + (3.6 - h.best.d) * 4); if (h.passes > 2) this.add('passed', p.id, h.passes, 0, 15 + h.passes * 2); if (h.tease > 1 && p.state === 'free') this.add('cheek', p.id, h.tease, 0, 17 + h.tease * 2); }
    const out = [], n = {}; for (const e of this.list.sort((a, b) => b.w - a.w)) { if (out.length > 2) break; if (out.some(o => o[0] === e.k && (o[1] === e.who || e.k !== 'close')) || (n[e.who] = (n[e.who] || 0) + 1) > 2) continue; out.push([e.k, e.who, e.a, e.b]); }
    return { tale: out, trail: this.trail, mark: this.mark.slice(-14) };
  }
}
