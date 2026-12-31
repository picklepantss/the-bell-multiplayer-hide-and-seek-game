// Company for when friends aren't around. A bot presses the same buttons a
// person does and only knows what its own eyes and ears have told it.
import { GARDEN as G, BELL, CAGE, START } from './garden.js';
import { canSee, bushAt, turn } from './world.js';
import { path, straight, nearest, wingAt } from './nav.js';
const D = (a, b) => Math.hypot(a.x - b.x, a.z - b.z), H = (a, b) => D(a, b) + Math.abs((a.y || 0) - (b.y || 0)) * 2;
const SPOTS = G.spots.map(s => ({ ...s, wing: wingAt(s.x, s.y || 0, s.z) }));

const MEMORY = 2.4, NERVE = 1.7; // how long a lost trail stays warm; how readily a friend is fetched

export class Bot {
  constructor(game, p) { this.g = game; this.p = p; this.reset(); }
  get places() { return this.g.dark?.shut === this.g.dyn.shut ? this.g.dark : (this.g.dark = Object.assign(SPOTS.filter(s => !(s.wing & this.g.dyn.shut)), { shut: this.g.dyn.shut })); }
  reset() {
    const r = this.g.rng || Math.random; this.r = r; this.way = null; this.goal = null; this.mode = 'idle'; this.wait = r() * 0.8; this.clock = r() * 0.3; this.seen = {}; this.notice = {}; this.heard = 0; this.look = null;
    this.stuck = 0; this.lx = 0; this.lz = 0; this.tagN = 0; this.callN = 0; this.chat = 4 + r() * 10; this.run = false; this.crouch = false; this.act = false; this.actT = 0; this.checked = {}; this.boldness = 0.35 + r() * 0.65; this.patience = 14 + r() * 26; this.sit = 0; this.want = this.p.yaw; this.threat = null; this.bored = 0;
    this.lastEv = this.g.evId; this.doorT = 0; this.bellWait = 0; this.stare = 0;
  }
  // ---- senses ----
  sense(dt) {
    const g = this.g, p = this.p, seeker = p.id === g.seeker;
    if (seeker && g.phase === 'hide') { this.lastEv = g.evId; return; }
    for (const q of g.players) {
      if (q === p || (seeker ? q.state !== 'free' : q.id !== g.seeker)) { this.notice[q.id] = 0; continue; }
      const d = D(p, q), a = Math.atan2(q.x - p.x, q.z - p.z) - p.yaw, off = Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));
      let rate = 0;
      if (d < 30 && off < 1.25) { const v = canSee(p, q, g.dyn, true); if (v > 0.08) rate = v * (q.crouch ? 0.55 : 1) * (q.still > 0.6 ? 0.6 : 1.2) * (off < 0.6 ? 1.4 : 0.8) * Math.min(5, 16 / (d + 1.5)) * (seeker ? 0.75 + 0.35 * g.botLevel : 1.6); }
      else if (d < 1.3 && Math.abs(p.y - q.y) < 1) rate = 1.5; // breathing down your neck
      this.notice[q.id] = Math.max(0, Math.min(1.2, (this.notice[q.id] || 0) + (rate > 0 ? rate * dt : -dt * 0.7)));
      if (this.notice[q.id] >= 1) this.seen[q.id] = { x: q.x, y: q.y, z: q.z, vx: q.vx, vz: q.vz, t: g.t, sure: rate > 0 };
      else if (this.seen[q.id]) this.seen[q.id].sure = false;
    }
    for (const e of g.events) {
      if (e.id <= this.lastEv) continue; if (e.who === p.id) continue;
      if (e.k === 'bell') { this.onBell(e); continue; } if (e.k === 'home' && seeker) { this.sound = { x: BELL.x, y: 0, z: BELL.z, t: g.t, loud: 20 }; continue; } if (e.k === 'rattle') { if (!seeker) this.itch = (this.itch || 0) + 1.5; continue; } if (!e.at || !g.audible(e, p)) continue;
      const d = Math.hypot(e.at.x - p.x, e.at.z - p.z), blur = d * (seeker ? 0.45 : 0.22); // ears give a direction, not an address
      const n = { x: e.at.x + (this.r() - .5) * blur, y: e.at.y, z: e.at.z + (this.r() - .5) * blur, t: g.t, loud: e.radius - d };
      if (seeker) { if (e.k !== 'cage' && (!this.sound || g.t - this.sound.t > 1.5 || n.loud > this.sound.loud)) this.sound = n; }
      else if (e.who === g.seeker || (e.k === 'step' && e.g === 'r' && this.r() < 0.4)) this.threat = n; // is that them? it might be them
    }
    this.lastEv = g.evId;
    if (!seeker) { const s = this.seen[g.seeker]; if (s && (!this.threat || s.t >= this.threat.t)) this.threat = s; }
  }
  onBell(e) {
    if (this.p.id === this.g.seeker) { this.sound = { x: BELL.x, y: 0, z: BELL.z, t: this.g.t, loud: 20 }; this.mode = 'patrol'; this.goal = null; }
    else if (e.freed.includes(this.p.id)) { this.goal = null; this.mode = 'hide'; this.hurry = this.g.t + 6; this.threat = null; }
  }
  // ---- legs ----
  go(t, cost) { const p = this.p; this.goal = t; this.way = path(p.x, p.y, p.z, t.x, t.y || 0, t.z, cost, this.g.dyn.shut); this.wi = 0; if (!this.way) this.goal = null; return !!this.way; }
  steer(cmd) {
    if (!this.way || !this.goal) return false; const p = this.p, w = this.way;
    while (this.wi < w.length - 1 && Math.hypot(w[this.wi].x - p.x, w[this.wi].z - p.z) < 0.35) this.wi++;
    let k = this.wi; const here = nearest(p.x, p.y, p.z); if (here) for (let j = Math.min(w.length - 1, this.wi + 9); j > this.wi; j -= 2) if (straight(here, w[j])) { k = j; break; }
    this.wi = Math.max(this.wi, k - 1); const n = w[k], end = k >= w.length - 1, d = Math.hypot(n.x - p.x, n.z - p.z);
    if (end && d < 0.3) { this.way = null; return false; }
    cmd.mx = (n.x - p.x) / (d || 1); cmd.mz = (n.z - p.z) / (d || 1); cmd.low = n.low || (here && here.low) || (w[this.wi + 1] && w[this.wi + 1].low); return true;
  }
  doors(cmd, dt) { // a shut door on the way: open it
    this.doorT -= dt; const g = this.g, p = this.p; if (this.doorT > 0 || !this.way) return; const i = g.nearDoor(p); if (i < 0 || (g.dyn.doors & (1 << i))) return;
    const d = G.doors[i], a = d.dir * Math.PI / 180, cx = d.x + Math.cos(a) * d.w / 2, cz = d.z + Math.sin(a) * d.w / 2;
    for (let j = this.wi; j < Math.min(this.way.length, this.wi + 7); j++) if (Math.hypot(this.way[j].x - cx, this.way[j].z - cz) < 0.7) { cmd.act = !p.actPrev; this.doorT = cmd.act ? 0.5 : 0; return; }
  }
  think(dt) {
    const g = this.g, p = this.p, cmd = { mx: 0, mz: 0, run: false, crouch: false, act: false, tag: this.tagN, call: this.callN, lag: 0 };
    this.sense(dt); if (g.phase === 'roundEnd' || g.phase === 'matchEnd' || g.phase === 'lobby') return cmd;
    this.wait -= dt; this.clock -= dt;
    if (p.state === 'jailed') this.captive(cmd, dt); else if (p.state === 'free') (p.id === g.seeker ? this.seek : this.hide).call(this, cmd, dt);
    if (cmd.low) cmd.crouch = true; this.doors(cmd, dt);
    // noticed we're walking into something? sidestep, then think again
    if (cmd.mx || cmd.mz) { this.moved = (this.moved || 0) * 0.94 + Math.hypot(p.x - this.lx, p.z - this.lz) / dt * 0.06; this.stuck = this.moved < 0.35 ? this.stuck + dt : 0; if (this.stuck > 0.9) { this.goal = null; this.way = null; this.stuck = 0; this.moved = 2; this.jink = 0.45; this.ja = this.r() * 6.28; } } else this.moved = 2;
    if (this.jink > 0) { this.jink -= dt; cmd.mx = Math.sin(this.ja); cmd.mz = Math.cos(this.ja); }
    this.lx = p.x; this.lz = p.z;
    if (!cmd.mx && !cmd.mz && this.look != null) p.yaw = turn(p.yaw, this.look, dt * 4);
    return cmd;
  }
  speak(cmd) { cmd.call = ++this.callN; }
  captive(cmd, dt) { if ((this.chat -= dt) < 0) { this.chat = 7 + this.r() * 14; this.speak(cmd); } if (this.wait > 0) { if (this.mv) { cmd.mx = this.mv[0]; cmd.mz = this.mv[1]; } return; } this.wait = 0.4 + this.r() * 2.2; const a = this.r() * 6.28; this.mv = this.r() < 0.35 ? [Math.sin(a) * 0.7, Math.cos(a) * 0.7] : null; this.look = a; }

  // ---- the Seeker ----
  seek(cmd, dt) {
    const g = this.g, p = this.p; if (g.phase === 'hide') { this.look = Math.PI; return; } if ((this.chat -= dt) < 0) { this.chat = 16 + this.r() * 30; if (this.mode === 'patrol') this.speak(cmd); }
    let prey = null, bd = 1e9; for (const q of g.hiders) { const s = this.seen[q.id]; if (!s || q.state !== 'free' || g.t - s.t > MEMORY) continue; const d = H(p, s) + (g.t - s.t) * 3; if (d < bd) { bd = d; prey = { s, id: q.id }; } }
    if (prey) {
      const s = prey.s, age = g.t - s.t; if (this.mode !== 'chase') { this.mode = 'chase'; this.clock = 0; } cmd.run = true;
      const lead = Math.min(0.5, D(p, s) / 7) * (s.sure ? 1 : 1.8), t = { x: s.x + s.vx * lead, y: s.y, z: s.z + s.vz * lead };
      if (this.clock <= 0) { this.clock = 0.22; if (!this.go(t)) this.go(s); }
      if (!this.steer(cmd) || (s.sure && D(p, s) < 2 && Math.abs(p.y - s.y) < .5)) { const d = D(p, s) || 1; if (d > 0.3) { cmd.mx = (s.x - p.x) / d; cmd.mz = (s.z - p.z) / d; } }
      if (s.sure && D(p, s) < g.cfg.tagReach * 0.88 && p.tagCd <= 0) { this.react = (this.react || 0) + dt; if (this.react > 0.12) { cmd.tag = ++this.tagN; this.react = 0; } }
      if (age > 1 && D(p, s) < 1.2) { this.seen[prey.id] = null; this.mode = 'search'; this.nose = { x: s.x, y: s.y, z: s.z }; this.sniff = 2 + Math.floor(this.r() * 2); this.goal = null; }
      return;
    }
    if (this.mode === 'chase') { this.mode = 'search'; this.sniff = 2; this.nose = { ...p }; this.goal = null; }
    if (this.sound && g.t - this.sound.t < 3 && this.sound.loud > 0.5) { this.mode = 'investigate'; this.nose = this.sound; this.sound = null; this.sniff = 1 + Math.floor(this.r() * 2); this.go(this.nose); }
    if (!this.goal || !this.way) {
      if (this.wait > 0) { this.stare -= dt; if (this.stare <= 0) { this.look = p.yaw + (this.r() - .5) * 3; this.stare = 0.5 + this.r() * 0.6; } return; }
      this.wait = this.goal ? 0.7 + this.r() * 1.4 : 0; if (this.goal && this.goal.name) this.checked[this.goal.name] = g.t; const had = this.goal; this.goal = null; if (had) return;
      // choose somewhere a person might be. The list is "good hiding places", the same ones any regular learns.
      const held = g.players.filter(q => q.state === 'jailed').length;
      if ((this.mode === 'investigate' || this.mode === 'search') && this.sniff-- > 0) { const near = this.places.filter(s => H(s, this.nose) < 11 && g.t - (this.checked[s.name] || -99) > 25).sort((a, b) => H(a, this.nose) - H(b, this.nose)); if (near.length) { this.go(near[Math.floor(this.r() * Math.min(2, near.length))]); return; } }
      this.mode = 'patrol';
      if ((held || g.homeOpen) && this.r() < 0.12 + held * 0.13) { const a = this.r() * 6.28, R = 6 + this.r() * 6; this.go({ x: BELL.x + Math.cos(a) * R, y: 0, z: BELL.z + Math.sin(a) * R }); return; }
      let best = null, bs = -1e9; for (const s of this.places) { const sc = Math.min(70, g.t - (this.checked[s.name] || -60)) * 0.5 - H(p, s) * 0.8 + this.r() * 34; if (sc > bs) { bs = sc; best = s; } } this.go(best);
    }
    const far = this.goal && D(p, this.goal) > 9; cmd.run = far || this.mode === 'investigate'; if (!this.steer(cmd)) { this.way = null; this.wait = 0.5 + this.r() * 1.2; }
  }

  // ---- Hiders ----
  fear(m) { const t = this.threat; if (!t) return 0; const d = Math.hypot(m.x - t.x, m.z - t.z) + Math.abs(m.y - t.y) * 2, fade = Math.max(0, 1 - (this.g.t - t.t) / 14); return d < 9 ? (9 - d) * 1.6 * fade : 0; }
  pick(minT) {
    const g = this.g, p = this.p, t = this.threat && g.t - this.threat.t < 14 ? this.threat : g.phase === 'hide' ? START.gate : null; let best = null, bs = -1e9;
    for (const s of this.places) {
      const d = H(p, s); if (g.phase === 'hide' && d > 5.2 * g.left - 2) continue; let sc = this.r() * 26 - d * (minT ? 0.9 : 0.35); if (t) sc += Math.min(22, H(s, t)) * (minT ? 1.6 : 0.9);
      if (this.last === s.name) sc -= 40; for (const q of g.hiders) if (q !== p && q.state === 'free' && D(q, s) < 3 && canSee(p, q, g.dyn)) sc -= 14; if (sc > bs) { bs = sc; best = s; }
    } return best;
  }
  hide(cmd, dt) {
    const g = this.g, p = this.p, sk = this.seen[g.seeker], th = this.threat, close = th ? H(p, th) : 99, fresh = th ? g.t - th.t : 99;
    const spotted = sk && sk.sure && D(p, sk) < 11, cap = g.players.filter(q => q.state === 'jailed').length, inBush = bushAt(p.x, p.z);
    // Is that mask coming at me, or just wandering by? Hold your breath if they haven't turned this way.
    if (spotted) { const q = g.players[g.seeker], a = Math.atan2(p.x - q.x, p.z - q.z) - q.yaw, facing = Math.cos(a) > 0.55, sp = Math.hypot(q.vx, q.vz); this.alarm = (this.alarm || 0) + dt * (facing ? (sp > 3 ? 4 : 1.6) : this.mode === 'sit' ? 0.2 : 0.7) * (this.mode === 'sit' ? (inBush ? 0.14 : 0.3) * (1.6 - this.boldness) : 4) * Math.min(3, 7 / (D(p, sk) + 0.5)); } else this.alarm = Math.max(0, (this.alarm || 0) - dt * 0.6);
    if (this.mode !== 'sit' && this.mode !== 'flee' && g.phase === 'seek' && fresh < 0.5 && close < 7.5 && th.loud > 4) this.alarm = 2; // running feet, just round the corner
    if (this.alarm > 1 && this.mode !== 'flee') { this.mode = 'flee'; this.goal = null; this.clock = 0; this.fleeT = 3.5; }
    if (this.mode === 'flee') {
      this.fleeT -= dt; if (spotted) this.fleeT = Math.max(this.fleeT, 2.2); if (!this.goal || !this.way || this.clock <= 0 && this.fear(this.goal) > 4) { this.clock = 1.4; const s = this.pick(true); if (s) this.go(s, m => this.fear(m) + (m.low ? 2.5 : 0)); } // no crawling with someone at your heels
      if (sk && sk.sure) this.away = 0; else this.away = (this.away || 0) + dt; cmd.run = this.away < 1.6 || close < 4.5; // out of sight? then out of earshot too
      this.steer(cmd); if (this.fleeT <= 0 && close > 7) { this.mode = 'hide'; this.alarm = 0; } return;
    }
    // Home is open. Is it worth a dash?
    if (g.homeOpen && !p.home && p.far && this.mode !== 'rescue' && this.clock <= 0 && !cap) { this.clock = 1; const danger = th && fresh < 7 && D(th, BELL) < 12; if (!danger && this.r() < this.boldness * (D(p, BELL) < 22 ? 0.09 : 0.045) * (g.left < 60 ? 2 : 1)) { this.mode = 'rescue'; this.dash = true; this.goal = null; this.pull = 0; this.via = null; } }
    // A bold one can't resist teasing a Seeker who is near, but not too near
    if (this.mode === 'sit' && g.phase === 'seek' && (this.chat -= dt) < 0) { this.chat = 5 + this.r() * 12; if (fresh < 5 && close > 7 && close < 15 && this.r() < this.boldness * 0.6) this.speak(cmd); }
    // Somebody is in the aviary, and I am not
    if (cap && g.phase === 'seek' && this.mode !== 'rescue' && this.clock <= 0) {
      this.clock = 1; const danger = th && fresh < 6 && D(th, BELL) < 9, urge = this.boldness * NERVE * (cap > 1 ? 0.5 : 0.18) * (g.left < 45 ? 2.5 : 1) + (g.hiders.filter(q => q.state === 'free').length === 1 ? 0.1 : 0); this.itch = (this.itch || 0) + 1;
      if (!danger && this.itch > (cap > 1 ? 2 : 4) + 6 * (1 - this.boldness) && this.r() < urge) { this.mode = 'rescue'; this.goal = null; this.itch = 0; this.pull = 0; this.via = null; }
    }
    if (this.mode === 'rescue') {
      if (!cap && (!this.dash || p.home || !g.homeOpen)) { this.dash = false; this.mode = 'hide'; this.goal = null; this.itch = 0; return; } const d = D(p, BELL);
      if (th && fresh < 1.5 && close < 7 && this.pull < 0.5 && d > 2) { this.mode = 'flee'; this.fleeT = 2; this.goal = null; this.clock = 0; return; }
      if (g.nearBell(p) && d < 1.6) { this.way = null; cmd.act = !!cap; this.look = Math.atan2(BELL.x - p.x, BELL.z - p.z); this.pull += dt; if (this.pull > 4) { this.mode = 'hide'; this.goal = null; } return; }
      if (!this.goal || !this.way) { if (!this.via && d > 9) { const e = G.entries[Math.floor(this.r() * G.entries.length)]; this.via = e; this.go(e, m => this.fear(m)); } else this.go({ x: BELL.x, y: 0.28, z: BELL.z + (p.z > BELL.z ? 1.15 : -1.0) }, m => this.fear(m)); }
      cmd.run = d < 8 || d > 20; cmd.crouch = !cmd.run && d < 13 && fresh < 5; if (!this.steer(cmd)) this.way = null; return;
    }
    if (this.mode !== 'sit' && (!this.goal || !this.way)) { if (this.mode === 'arrived') { this.mode = 'sit'; this.sit = 0; this.patience = 12 + this.r() * 34; } else { const s = this.pick(false); if (s) { this.last = s.name; this.spot = s; this.go(s, m => this.fear(m)); } this.mode = 'hide'; } }
    if (this.mode === 'sit') {
      this.sit += dt; cmd.crouch = !!(this.spot && this.spot.crouch) || (fresh < 4 && close < 14); if (this.wait <= 0) { this.wait = 1.5 + this.r() * 3; this.look = th && fresh < 4 ? Math.atan2(th.x - p.x, th.z - p.z) : this.r() * 6.28; }
      if (this.sit > this.patience && !(fresh < 7 && close < 17)) { this.mode = 'hide'; this.goal = null; } return;
    }
    const quiet = g.phase === 'seek' && fresh < 8 && close < 18; cmd.run = g.phase === 'hide' || (g.t < (this.hurry || 0)) || (!quiet && this.goal && D(p, this.goal) > 14 && this.boldness > 0.6); cmd.crouch = quiet && close < 9 && !cmd.run;
    if (!this.steer(cmd)) { this.way = null; this.mode = 'arrived'; }
  }
}
