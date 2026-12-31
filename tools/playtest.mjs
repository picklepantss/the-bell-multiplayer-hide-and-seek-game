// node tools/playtest.mjs [matches] [seed] [setting=value ...]   e.g.  playtest.mjs 10 3 seekerRun=5 tagReach=1.1
// Four bots play many evenings very quickly. Watches balance and catches anything that breaks.
import { Game } from '../shared/sim.js';
import { CFG } from '../shared/config.js';
import { GARDEN as G, BELL } from '../shared/garden.js';
const N = +(process.argv[2] || 40); let seed = +(process.argv[3] || 7); const rng = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
for (const a of process.argv.slice(4)) { const [k, v] = a.split('='); if (!(k in CFG)) throw new Error('no such setting: ' + k); CFG[k] = +v; }
const S = { rounds: 0, all: 0, held: [0, 0, 0, 0], tags: 0, bells: 0, freed: 0, len: 0, near: 0, bellDist: 0, bellN: 0, camp: 0, first: [], stuck: 0, home: 0, snort: 0, giggle: 0, pts: [0, 0] }; const heat = {}; const t0 = performance.now(); let zone = {};
const dt = 1 / 30;
for (let m = 0; m < N; m++) {
  const g = new Game({ rng, botLevel: 1 }); g.start(); let n = 0, lastEv = 0, firstTag = null, pr = -1;
  while (g.phase !== 'matchEnd' && n++ < 60 * 60 * 30) {
    g.tick(dt);
    if (g.round !== pr) { pr = g.round; firstTag = null; }
    for (const p of g.players) if (!Number.isFinite(p.x) || Math.abs(p.x) > 33 || Math.abs(p.z) > 32 || p.y < -3.2) throw new Error('escaped the garden: ' + JSON.stringify([p.id, p.x, p.y, p.z]));
    const s = g.players[g.seeker];
    if (g.phase === 'seek') { S.len += dt; S.bellN++; if (Math.hypot(s.x - BELL.x, s.z - BELL.z) < 9) S.camp++; for (const h of g.hiders) if (h.state === 'free' && Math.hypot(h.x - s.x, h.z - s.z) < 5) { S.near += dt; } if (n % 30 === 0) { const k = Math.round(s.x / 8) + ',' + Math.round(s.z / 8); zone[k] = (zone[k] || 0) + 1; } }
    for (const e of g.events) if (e.id > lastEv) { lastEv = e.id; if (e.k === 'caught') { S.tags++; if (firstTag === null) { firstTag = g.cfg.roundTime - g.left; S.first.push(firstTag); } } if (e.k === 'bell') { S.bells++; S.freed += e.freed.length; } if (e.k === 'home') S.home++; if (e.k === 'snort') S.snort++; if (e.k === 'giggle') S.giggle++; if (e.k === 'end') { S.rounds++; S.held[e.held]++; if (e.all) S.all++; } }
  }
}
const f = v => (v / S.rounds).toFixed(2); S.first.sort((a, b) => a - b);
console.log(`${S.rounds} rounds, ${(performance.now() - t0) / 1000 | 0}s to simulate`);
console.log(`captives at the end   0:${S.held[0]}  1:${S.held[1]}  2:${S.held[2]}  3:${S.held[3]}   (clean sweeps ${(100 * S.all / S.rounds).toFixed(0)}%)`);
console.log(`per round: tags ${f(S.tags)}, bells ${f(S.bells)}, players freed ${f(S.freed)}, length ${f(S.len)}s, seconds with a Hider within 5 m of the Seeker ${f(S.near)}`);
console.log(`first capture: median ${S.first[S.first.length >> 1]?.toFixed(0)}s;  Seeker spends ${(100 * S.camp / S.bellN).toFixed(0)}% of the time within 9 m of the bell`);
const pts = { seeker: S.held[1] + 2 * S.held[2] + 3 * S.held[3], hider: 3 * S.held[0] + 2 * S.held[1] + S.held[2] }; console.log(`average points: Seeker ${f(pts.seeker)}, each Hider ${((pts.hider + S.home * CFG.homePoints / 3) / S.rounds).toFixed(2)};  per round: touched home ${f(S.home)}, giggles ${f(S.giggle)}, laughs that slipped out ${f(S.snort)}`);
if (process.env.BRIEF) console.log(`BRIEF ${process.argv.slice(4).join(' ')} | sweeps ${(100 * S.all / S.rounds).toFixed(0)}% held ${S.held} tags ${f(S.tags)} freed ${f(S.freed)} len ${f(S.len)} home ${f(S.home)} snort ${f(S.snort)}`);
