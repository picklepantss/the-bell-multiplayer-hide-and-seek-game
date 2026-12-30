// Is the plan sound? Connectivity, loops, spots, and how much of the courtyard one pair of eyes can hold.
import { GARDEN as G } from '../shared/garden.js';
import { CFG } from '../shared/config.js';
import { canSee, defaultDyn, blocked, support } from '../shared/world.js';
import { nodes, nearest, path } from '../shared/nav.js';
import fs from 'node:fs';
let bad = 0; const t0 = performance.now();
const flood = (s, skip) => { const seen = new Set([s.id]), q = [s]; while (q.length) { const n = q.pop(); for (const l of n.links) if (!seen.has(l.to) && !(skip && skip(nodes[l.to]))) { seen.add(l.to); q.push(nodes[l.to]); } } return seen; };
const all = flood(nearest(0, 0, 4)); console.log('nodes', nodes.length, 'reachable from the bell', all.size);
for (const s of G.spots) { const n = nearest(s.x, s.y, s.z); const d = n ? Math.hypot(n.x - s.x, n.z - s.z) : 9, r = n && all.has(n.id); if (!r || d > 0.7) { bad++; console.log('  UNREACHABLE spot', s.name, 'nearest', n && [n.x.toFixed(1), n.y.toFixed(1), n.z.toFixed(1)], r); } }
for (const n of [G.start.seeker, ...G.start.hiders]) if (!all.has(nearest(n.x, 0, n.z).id)) { bad++; console.log('  start sealed', n); }
// how many separate ways into the courtyard
const cut = G.entries; for (const e of cut) { const p = path(-11, 0, 11, e.x, e.y || 0, e.z); console.log('  entry', e.name.padEnd(12), p ? 'route ' + p.len.toFixed(1) + 'm from the south-west corner' : 'NO ROUTE'); if (!p) bad++; }
// camping: from each standing spot within 12 m of the bell, which entries could be watched by turning around?
const dyn = defaultDyn(), hist = {}, fovHist = {}; let worst = { k: 0 }, N = 0; const per = {};
for (const n of nodes) {
  if (n.low || Math.abs(n.x) > 8.6 || Math.abs(n.z) > 8.6 || n.y < -0.1) continue;
  const me = { x: n.x, y: n.y, z: n.z }; if (canSee(me, { x: G.bell.x, y: 0.28, z: G.bell.z }, dyn, true) < 0.25 || Math.hypot(n.x - G.bell.x, n.z - G.bell.z) > 9) continue; N++;
  const seen = cut.filter(e => canSee(me, { x: e.x, y: e.y || 0, z: e.z, crouch: true }, dyn, true) >= 0.3);
  // the most that fit in one 80-degree look that also holds the bell
  const bA = Math.atan2(G.bell.z - n.z, G.bell.x - n.x), ang = e => { let d = Math.atan2(e.z - n.z, e.x - n.x) - bA; return Math.atan2(Math.sin(d), Math.cos(d)); };
  let k = 0; for (let c = -0.7; c <= 0.7; c += 0.1) k = Math.max(k, seen.filter(e => Math.abs(ang(e) - c) < 0.7).length);
  hist[seen.length] = (hist[seen.length] || 0) + 1; fovHist[k] = (fovHist[k] || 0) + 1; seen.forEach(e => per[e.name] = (per[e.name] || 0) + 1);
  if (k > worst.k || (k === worst.k && seen.length > worst.t)) worst = { k, t: seen.length, at: [+n.x.toFixed(1), +n.z.toFixed(1)], seen: seen.map(e => e.name).join(', ') };
}
const pc = h => Object.entries(h).map(([k, v]) => k + ': ' + (100 * v / N).toFixed(0) + '%').join('   ');
console.log('camping, from the ' + N + ' cells with a view of the bell'); console.log('  entries visible if you spin around  ', pc(hist)); console.log('  entries held in one look with bell  ', pc(fovHist)); console.log('  how often each entry is watched     ', pc(per)); console.log('  worst cell', worst);
// average sight distance per zone would be nice; ascii map instead
const rows = []; for (let z = -30.8; z < 30; z += 0.8) { let r = ''; for (let x = -32; x < 32; x += 0.4) { const b = support(x + .2, z, 0, dyn); r += blocked(x + .2, z, 0.5, 1.3, { doors: ~0, cage: true, gate: false }, 0.05) ? (blocked(x + .2, z, 1.2, 1.3, { doors: ~0, cage: true, gate: false }, 0.05) ? (blocked(x + .2, z, 0.45, 0.75, { doors: ~0, cage: true, gate: false }, 0.05) ? '#' : '=') : '+') : b < -0.2 ? 'v' : G.bushes.some(u => (u.x - x) ** 2 + (u.z - z) ** 2 < u.r ** 2) ? '%' : G.spots.some(s => !s.y && Math.abs(s.x - x) < .3 && Math.abs(s.z - z) < .4) ? 'o' : ' '; } rows.push(r); }
if (process.argv.includes('--map')) console.log(rows.join('\n')); if (process.argv.includes('--court')) console.log(rows.slice(25, 51).map(r => r.slice(50, 114)).join('\n'));
console.log(bad ? bad + ' problems' : 'plan is sound', (performance.now() - t0).toFixed(0) + 'ms');
process.exit(bad ? 1 : 0);
