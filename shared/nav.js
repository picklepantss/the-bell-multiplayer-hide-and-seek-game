// Walkable graph for the bots, sampled from the same collision the players use.
import { CFG } from './config.js';
import { GARDEN } from './garden.js';
import { support, blocked, floorY, defaultDyn } from './world.js';

const S = 0.4, B = GARDEN.bounds, NX = Math.ceil((B.x1 - B.x0) / S), NZ = Math.ceil((B.z1 - B.z0) / S);
export const nodes = []; const cells = new Map();
const open = { doors: ~0, cage: false, gate: false };
const at = (i, j) => cells.get(j * 1000 + i);
(function build() {
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
    const x = B.x0 + (i + .5) * S, z = B.z0 + (j + .5) * S, hs = [];
    const add = y => { if (y > -50 && !hs.some(h => Math.abs(h - y) < 0.3)) hs.push(y); };
    for (const f of GARDEN.floors) if (f.ramp && x >= f.x0 && x <= f.x1 && z >= f.z0 && z <= f.z1) add(floorY(f, x, z)); add(support(x, z, 0, open)); add(support(x, z, 2.7, open)); add(support(x, z, -2.8, open)); 
    for (const y of hs) {
      if ((Math.hypot(x - GARDEN.cage.x, z - GARDEN.cage.z) < GARDEN.cage.rad + 0.35) && y < 1) continue; // bots leave the aviary alone
      const f = support(x, z, y, open); if (Math.abs(f - y) > 0.05) continue;
      const stand = !blocked(x, z, y + CFG.step, y + CFG.standH, open, 0.3);
      if (!stand && blocked(x, z, y + CFG.step, y + CFG.crouchH, open, 0.3)) continue;
      const n = { id: nodes.length, x, y, z, low: !stand, links: [], g: 0, f: 0, from: -1, mark: 0, near: 0 }; nodes.push(n);
      const k = j * 1000 + i; (cells.get(k) || cells.set(k, []).get(k)).push(n); n.i = i; n.j = j;
    }
  }
  for (const n of nodes) for (const [di, dj] of [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    const c = at(n.i + di, n.j + dj); if (!c) continue;
    for (const m of c) {
      const dy = m.y - n.y; if (dy > 0.4 || dy < -0.45) continue;
      const mx = (n.x + m.x) / 2, mz = (n.z + m.z) / 2, y = Math.max(n.y, m.y);
      if (blocked(mx, mz, y + CFG.step, y + (n.low || m.low ? CFG.crouchH : CFG.standH), open, 0.28)) continue;
      n.links.push({ to: m.id, d: Math.hypot(di, dj) * S * (n.low || m.low ? 1.8 : 1) });
    }
  }
  // which outer garden each step belongs to, so a railed-off one can be left out
  const one = GARDEN.wings.map((_, i) => ({ ...open, shut: 1 << i })); for (const n of nodes) { n.wing = 0; n.rail = 0; if (n.y > -1) for (const o of one) if (blocked(n.x, n.z, n.y + CFG.step, n.y + CFG.crouchH, o, 0.3)) n.rail |= o.shut; }
  GARDEN.wings.forEach((w, i) => { const s = nearest(w.at[0], 0, w.at[1]), q = [s]; s.wing = 1 << i; while (q.length) { const n = q.pop(); for (const l of n.links) { const m = nodes[l.to]; if (!m.wing && !m.rail) { m.wing = 1 << i; q.push(m); } } } });
  for (const n of nodes) if (n.links.length < 8) n.near = 1; // hugging a wall
  // the one-way drop from the broken balustrade
  const a = nearest(-5.6, 2.7, -22.8), b = nearest(-5.6, 0, -21.6); if (a && b) a.links.push({ to: b.id, d: 1.5 });
})();
export function nearest(x, y, z) {
  const i = Math.floor((x - B.x0) / S), j = Math.floor((z - B.z0) / S); let best = null, bd = 1e9;
  for (let r = 0; r < 6; r++) { for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) { if (Math.max(Math.abs(a), Math.abs(b)) !== r) continue; const c = at(i + a, j + b); if (c) for (const n of c) { const d = (n.x - x) ** 2 + (n.z - z) ** 2 + (n.y - y) ** 2 * 6; if (d < bd) { bd = d; best = n; } } } if (best && bd < (r * S) ** 2 + 1) break; }
  return best;
}
export const wingAt = (x, y, z) => nearest(x, y, z)?.wing || 0;
let mark = 0;
// cost(node) lets a frightened bot bend its route around where it thinks the Seeker is
export function path(ax, ay, az, bx, by, bz, cost, shut = 0) {
  const s = nearest(ax, ay, az), e = nearest(bx, by, bz); if (!s || !e) return null; mark++;
  const heap = [s]; s.g = 0; s.f = 0; s.from = -1; s.mark = mark; s.done = 0;
  const up = i => { while (i) { const p = (i - 1) >> 1; if (heap[p].f <= heap[i].f) break;[heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const down = i => { for (; ;) { let l = 2 * i + 1; if (l >= heap.length) return; if (l + 1 < heap.length && heap[l + 1].f < heap[l].f) l++; if (heap[i].f <= heap[l].f) return;[heap[l], heap[i]] = [heap[i], heap[l]]; i = l; } };
  let guard = 0;
  while (heap.length && guard++ < 40000) {
    const n = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; down(0); }
    if (n.done === mark) continue; n.done = mark; if (n === e) break;
    for (const l of n.links) {
      const m = nodes[l.to]; if (shut & (m.wing | m.rail)) continue; const g = n.g + l.d * (1 + m.near * 0.25) + (cost ? cost(m) * l.d : 0);
      if (m.mark === mark && g >= m.g) continue; m.mark = mark; m.g = g; m.from = n.id;
      m.f = g + Math.hypot(m.x - e.x, m.z - e.z) + Math.abs(m.y - e.y) * 0.5; heap.push(m); up(heap.length - 1);
    }
  }
  if (e.done !== mark) return null;
  const out = []; for (let n = e; ; n = nodes[n.from]) { out.push(n); if (n.from < 0 || n === s) break; } out.reverse(); out.len = e.g; return out;
}
// Can a bot walk straight between two nodes?
export function straight(a, b) {
  const L = Math.hypot(b.x - a.x, b.z - a.z), n = Math.ceil(L / 0.25); if (a.low !== b.low) return false; let y = a.y;
  for (let i = 1; i <= n; i++) { const t = i / n, x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t, f = support(x, z, y, open); if (Math.abs(f - y) > 0.35) return false; y = f; if (blocked(x, z, y + CFG.step, y + (a.low ? CFG.crouchH : CFG.standH), open, 0.31)) return false; }
  return Math.abs(y - b.y) < 0.3;
}
