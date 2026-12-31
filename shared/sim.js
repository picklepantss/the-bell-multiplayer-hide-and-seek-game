// The rules. Whoever hosts runs one Game; everyone else only sends commands and
// is told what their own character could plausibly know.
import { CFG } from './config.js';
import { GARDEN as G, BELL, CAGE } from './garden.js';
import { movePlayer, canSee, surfaceAt, bushAt, defaultDyn, blocked, support } from './world.js';
import { Bot } from './bots.js';
import { Tale } from './tale.js';

export const CHARACTERS = ['pip', 'bramble', 'odie', 'fitch'];
export const NAMES = { pip: 'Pip', bramble: 'Bramble', odie: 'Odie', fitch: 'Fitch' };
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const r2 = v => Math.round(v * 100) / 100, r3 = v => Math.round(v * 1000) / 1000;

export class Game {
  constructor(o = {}) {
    this.cfg = { ...CFG, ...o.cfg }; this.rng = o.rng || Math.random; this.botLevel = o.botLevel ?? 1;
    this.t = 0; this.phase = 'lobby'; this.left = 0; this.round = 0; this.seeker = 0; this.evId = 0; this.events = [];
    this.dyn = defaultDyn(); this.bell = { ring: 0, by: -1, last: -99 }; this.result = null;
    this.players = CHARACTERS.map((ch, i) => ({
      id: i, char: ch, name: NAMES[ch], bot: true, state: 'free', x: G.start.hiders[i % 3].x, y: 0, z: G.start.hiders[i % 3].z, vx: 0, vy: 0, vz: 0, yaw: 0,
      crouch: false, ground: true, score: 0, stride: 0, stateT: 0, immune: 0, tagCd: 0, pause: 0, act: false, actPrev: false, tagN: 0, cmds: [], seq: 0, budget: 0.2,
      hist: [], stats: { rescues: 0, tags: 0, free: 0 }, last: { mx: 0, mz: 0 }, rustle: 0, still: 0, callN: null, callCd: 0, tickle: 0, far: false, home: false,
    }));
    this.tale = new Tale(this); this.homeOpen = false; this.bots = this.players.map(p => new Bot(this, p));
  }
  role(p) { return p.id === this.seeker ? 'seeker' : 'hider'; }
  get hiders() { return this.players.filter(p => p.id !== this.seeker); }

  // ---- seats ----
  sit(i, name) { const p = this.players[i]; p.bot = false; p.name = (name || NAMES[p.char]).slice(0, 14); p.cmds.length = 0; p.seq = 0; p.budget = 0.3; p.tagN = 0; p.callN = null; }
  leave(i) { const p = this.players[i]; p.bot = true; p.name = NAMES[p.char]; p.act = false; this.bots[i].reset(); }

  // ---- rounds ----
  start() { this.round = 0; this.shut = this.lockUp(); this.first = Math.floor(this.rng() * 4); for (const p of this.players) { p.score = 0; p.stats = { rescues: 0, tags: 0, free: 0 }; } this.beginRound(); }
  lockUp() { if (Number.isInteger(this.cfg.shut)) return this.cfg.shut; const w = G.wings.map((_, i) => i), n = Math.max(0, Math.min(4, this.cfg.wingsShut)); let m = 0; while (w.length > 4 - n) m |= 1 << w.splice(Math.floor(this.rng() * w.length), 1)[0]; return m; }
  startWith(seeker) { this.start(); this.first = seeker; this.beginRound(); }
  beginRound() {
    this.seeker = (this.first + this.round) % 4; this.phase = 'hide'; this.left = this.cfg.hideTime; this.result = null;
    this.dyn = { ...defaultDyn(), shut: this.shut || 0 }; this.bell = { ring: 0, by: -1, last: -99 }; let h = 0;
    for (const p of this.players) {
      const s = p.id === this.seeker ? G.start.seeker : G.start.hiders[h++];
      Object.assign(p, { state: 'free', x: s.x, y: support(s.x, s.z, 0.3, this.dyn), z: s.z, yaw: s.yaw, vx: 0, vy: 0, vz: 0, crouch: false, ground: true, immune: 0, tagCd: 0, pause: 0, stride: 0, stateT: 0, act: false, actPrev: false, callCd: 0, tickle: 0, far: false, home: false }); p.hist.length = 0;
    }
    this.homeOpen = false; this.tale.begin(); this.bots.forEach(b => b.reset()); this.emit('round', { n: this.round });
  }
  endRound(all) {
    const held = this.hiders.filter(p => p.state !== 'free').length, free = 3 - held;
    this.players[this.seeker].score += held; for (const p of this.hiders) { p.score += free; if (p.state === 'free') p.stats.free++; }
    this.result = { held, free, all: !!all, seeker: this.seeker, ...this.tale.finish() }; this.phase = 'roundEnd'; this.left = this.cfg.roundEndTime; this.emit('end', { held, free, all: !!all });
  }

  // ---- things that happen, and how far they carry ----
  emit(k, o = {}, at = null, radius = 0) { this.events.push({ id: ++this.evId, k, t: this.t, at, radius, ...o }); if (this.events.length > 160) this.events.splice(0, 60); }
  noise(k, p, radius, o = {}) { this.emit(k, { who: p.id, ...o }, { x: p.x, y: p.y, z: p.z }, radius); }
  audible(ev, p) { if (!ev.at) return true; const dy = Math.abs(ev.at.y - p.y); return Math.hypot(ev.at.x - p.x, ev.at.z - p.z) + dy * 1.6 < ev.radius; }

  // ---- commands from people ----
  // {q: sequence, d: seconds, x, z: wish direction, r: run, c: crouch, a: act held, t: tag counter, v: seconds behind live}
  command(i, c) {
    const p = this.players[i]; if (p.bot || !c || !Number.isFinite(c.q) || (p.seqIn !== undefined && c.q <= p.seqIn)) return;
    const n = v => Number.isFinite(+v) ? +v : 0; p.seqIn = c.q;
    p.cmds.push({ q: c.q, dt: Math.min(0.1, Math.max(0, n(c.d))), mx: Math.max(-1, Math.min(1, n(c.x))), mz: Math.max(-1, Math.min(1, n(c.z))), run: !!c.r, crouch: !!c.c, act: !!c.a, tag: n(c.t), call: n(c.g), lag: Math.min(this.cfg.rewindMax, Math.max(0, n(c.v))) });
    if (p.cmds.length > 40) p.cmds.splice(0, p.cmds.length - 40);
  }
  frozen(p) { return p.state === 'caught' || p.pause > 0 || this.phase === 'roundEnd' || this.phase === 'matchEnd'; }

  tick(dt) {
    this.t += dt;
    if (this.phase !== 'lobby') { this.left -= dt; if (this.left <= 0) this.advance(); }
    const playing = this.phase === 'hide' || this.phase === 'seek';
    for (const p of this.players) {
      p.immune = Math.max(0, p.immune - dt); p.tagCd = Math.max(0, p.tagCd - dt); p.pause = Math.max(0, p.pause - dt); p.callCd = Math.max(0, p.callCd - dt);
      if (p.bot) { const c = this.bots[p.id].think(dt); this.apply(p, c, dt); }
      else { // a client may spend real time, never more: no speeding, however fast it sends
        p.budget = Math.min(0.35, p.budget + dt * 1.02);
        while (p.cmds.length && p.budget >= p.cmds[0].dt - 1e-6) { const c = p.cmds.shift(); p.budget -= c.dt; p.seq = c.q; this.apply(p, c, c.dt); }
      }
      if (p.state === 'caught') { p.stateT -= dt; if (p.stateT <= 0) this.jail(p); }
      p.hist.push({ t: this.t, x: p.x, y: p.y, z: p.z }); if (p.hist.length > 12) p.hist.shift();
    }
    if (playing) this.ringing(dt);
    if (this.phase === 'seek') { this.tickling(dt); this.homing(); this.tale.tick(dt); }
    if (this.phase === 'seek' && this.hiders.every(p => p.state !== 'free')) this.endRound(true);
  }
  advance() {
    if (this.phase === 'hide') { this.phase = 'seek'; this.left = this.cfg.roundTime; this.dyn.gate = false; this.emit('released'); }
    else if (this.phase === 'seek') this.endRound(false);
    else if (this.phase === 'roundEnd') { if (++this.round >= this.cfg.rounds) { this.phase = 'matchEnd'; this.left = this.cfg.matchEndTime; this.emit('match'); } else this.beginRound(); }
    else if (this.phase === 'matchEnd') { this.phase = 'lobby'; this.left = 0; }
  }

  apply(p, c, dt) {
    const frozen = this.frozen(p), seeker = p.id === this.seeker, land = movePlayer(p, c, dt, this.dyn, seeker, frozen);
    p.last = c; const sp = Math.hypot(p.vx, p.vz); p.still = sp < 0.1 ? p.still + dt : 0;
    // feet
    if (p.ground && sp > 0.3) {
      p.stride += sp * dt; const gait = p.crouch ? 'crouch' : sp > 3.2 ? 'run' : 'walk', len = gait === 'run' ? 1.25 : gait === 'walk' ? 0.8 : 0.62;
      if (p.stride >= len) { p.stride = 0; const s = surfaceAt(p.x, p.z, p.y); this.noise('step', p, this.cfg.hear[gait] * (this.cfg.surface[s] || 1), { s, g: gait[0] }); }
      if (p.y < 1 && bushAt(p.x, p.z) && (p.rustle += sp * dt) > 0.9) { p.rustle = 0; this.noise('rustle', p, this.cfg.hearRustle * (gait === 'run' ? 1.8 : gait === 'walk' ? 1 : 0.4)); }
    }
    if (land > 3) this.noise('land', p, this.cfg.hearLand, { s: surfaceAt(p.x, p.z, p.y) });
    // hands
    p.act = c.act && !frozen; if (p.act && !p.actPrev) this.interact(p); p.actPrev = c.act;
    if (c.tag !== undefined && c.tag !== p.tagN) { p.tagN = c.tag; if (seeker && !frozen && this.phase === 'seek' && p.tagCd <= 0) this.tag(p, c.lag || 0); }
    if (c.call !== undefined && c.call !== p.callN) { const first = p.callN === null && !p.bot; p.callN = c.call; if (!first && !frozen) this.call(p); }
  }

  // Giving yourself away, on purpose. A Hider giggles, a captive rattles the bars, the Seeker hums.
  call(p) {
    const seeker = p.id === this.seeker; if (p.callCd > 0 || !(this.phase === 'seek' || (this.phase === 'hide' && !seeker))) return; p.callCd = this.cfg.callCooldown; p.tickle = 0;
    if (p.state === 'jailed') this.noise('rattle', p, this.cfg.hearRattle); else if (seeker) this.noise('hum', p, this.cfg.hearHum); else { this.noise('giggle', p, this.cfg.hearGiggle); this.tale.teased(p); }
  }
  // And not on purpose. Keep still and you can hold it in for a good while; creep about and you can't.
  tickling(dt) {
    const s = this.players[this.seeker], C = this.cfg;
    for (const p of this.hiders) {
      const d = dist(p, s) + Math.abs(p.y - s.y) * 2, sp = Math.hypot(p.vx, p.vz), near = p.state === 'free' && !p.immune && d < C.tickleReach && sp < 3.2 && s.pause <= 0;
      p.tickle = Math.max(0, p.tickle + dt * (near ? (1.15 - d / C.tickleReach) * (p.still > 0.35 ? C.tickleStill : C.tickleMove) : -C.tickleFade));
      if (p.tickle >= 1) { p.tickle = 0.3; this.noise('snort', p, C.hearSnort); this.tale.snorted(p); }
    }
  }
  // Home: once it opens, reach the bell post uncaught. Everybody hears you shout it.
  homing() {
    if (!this.homeOpen && this.left <= this.cfg.roundTime - this.cfg.homeAfter) { this.homeOpen = true; this.emit('open'); }
    for (const p of this.hiders) {
      if (p.state !== 'free') continue; const d = Math.hypot(p.x - BELL.x, p.z - BELL.z); if (d > this.cfg.homeAway || p.y < -1) p.far = true;
      if (this.homeOpen && p.far && !p.home && this.nearBell(p)) { p.home = true; p.score += this.cfg.homePoints; this.tale.homed(p); this.emit('home', { who: p.id, x: r2(p.x), y: r2(p.y), z: r2(p.z) }); }
    }
  }

  nearBell(p) { return p.state === 'free' && p.id !== this.seeker && p.y < 1 && Math.hypot(p.x - BELL.x, p.z - BELL.z) < this.cfg.ringReach; }
  nearDoor(p) {
    let best = -1, bd = this.cfg.actReach; G.doors.forEach((d, i) => { if (d.locked) return; const a = d.dir * Math.PI / 180, dd = Math.hypot(d.x + Math.cos(a) * d.w / 2 - p.x, d.z + Math.sin(a) * d.w / 2 - p.z); if (dd < bd && Math.abs(p.y - (d.y || 0)) < 1) { bd = dd; best = i; } }); return best;
  }
  interact(p) {
    if (p.state !== 'free' || this.nearBell(p)) return; const i = this.nearDoor(p); if (i < 0) return;
    const bit = 1 << i, d = G.doors[i];
    if (this.dyn.doors & bit) { const next = { ...this.dyn, doors: this.dyn.doors & ~bit }; if (this.players.some(q => blocked(q.x, q.z, q.y + 0.42, q.y + 1.3, next, 0.26) && !blocked(q.x, q.z, q.y + 0.42, q.y + 1.3, this.dyn, 0.26))) return; }
    this.dyn.doors ^= bit; this.emit('door', { d: i, open: !!(this.dyn.doors & bit), who: p.id }, { x: d.x, y: 1, z: d.z }, this.cfg.hearDoor);
  }
  ringing(dt) {
    const B = this.bell, r = this.players.find(p => p.act && this.nearBell(p) && Math.hypot(p.vx, p.vz) < 0.4);
    if (!r || this.t - B.last < this.cfg.ringCooldown) { B.ring = Math.max(0, B.ring - dt * 2); if (!B.ring) B.by = -1; return; }
    if (B.by !== r.id) { B.ring = 0; B.by = r.id; this.noise('rope', r, 9); } B.ring += dt; if (B.ring < this.cfg.ringTime) return;
    B.ring = 0; B.by = -1; B.last = this.t; const freed = this.phase === 'seek' ? this.players.filter(p => p.state === 'jailed') : [];
    for (const p of freed) { p.state = 'free'; p.immune = this.cfg.scatterTime; } r.stats.rescues += freed.length; this.tale.rang(r, freed);
    this.updateCage(); this.emit('bell', { who: r.id, freed: freed.map(p => p.id), x: BELL.x, z: BELL.z });
  }
  // A tag is judged against where the target was on the Seeker's own screen
  tag(p, lag) {
    p.tagCd = this.cfg.tagCooldown; let best = null, bd = this.cfg.tagReach; const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
    for (const q of this.hiders) {
      if (q.state !== 'free' || q.immune > 0) continue; let at = q; if (lag > 0) for (const h of q.hist) if (h.t <= this.t - lag) at = h;
      const d = dist(p, at); if (d > bd || dist(p, q) > this.cfg.tagReach + 1.1 || Math.abs(p.y - at.y) > 0.9) continue;
      if (d > 0.45 && ((at.x - p.x) * fx + (at.z - p.z) * fz) / d < this.cfg.tagArc) continue;
      if (!canSee(p, { ...at, crouch: q.crouch }, this.dyn)) continue; best = q; bd = d;
    }
    this.noise('swipe', p, 6, { hit: best ? best.id : -1 }); if (!best) return;
    best.state = 'caught'; best.stateT = this.cfg.caughtTime; best.vx = best.vz = 0; p.pause = this.cfg.tagPause; p.vx = p.vz = 0; p.stats.tags++; this.tale.caught(best);
    this.emit('caught', { who: best.id, by: p.id, x: r2(best.x), y: r2(best.y), z: r2(best.z) });
  }
  jail(p) {
    p.state = 'jailed'; const taken = this.players.filter(q => q !== p && q.state === 'jailed'), s = G.jail.find(j => !taken.some(q => Math.hypot(q.x - j.x, q.z - j.z) < 0.4)) || G.jail[0];
    Object.assign(p, { x: s.x, y: 0, z: s.z, vx: 0, vz: 0, vy: 0, crouch: false, ground: true, yaw: Math.PI * 1.5 }); p.hist.length = 0; this.updateCage(); this.noise('cage', p, 14);
  }
  updateCage() {
    this.dyn.cage = this.players.some(p => p.state === 'jailed');
    if (this.dyn.cage) for (const p of this.players) if (p.state !== 'jailed' && p.y < 1) { const d = Math.hypot(p.x - CAGE.x, p.z - CAGE.z); if (d < CAGE.rad + 0.36) { p.z = CAGE.z + (p.z < CAGE.z ? -1 : 1) * (CAGE.rad + 0.5); p.x = CAGE.x; } }
  }

  // ---- what one player is allowed to know ----
  view(i) {
    const me = this.players[i], all = this.phase === 'roundEnd' || this.phase === 'matchEnd' || this.phase === 'lobby', o = [];
    for (const p of this.players) {
      if (p === me) continue; const hush = this.phase === 'hide' && me.id === this.seeker;
      // to those in the aviary, fellow captives are always beside you
      if (all || (!hush && (canSee(me, p, this.dyn) || (me.state === 'jailed' && p.state === 'jailed')))) o.push([p.id, r2(p.x), r2(p.y), r2(p.z), r2(p.yaw % (Math.PI * 2)), (p.crouch ? 1 : 0) | (p.immune > 0 ? 2 : 0) | (p.ground ? 0 : 4) | (this.bell.by === p.id ? 8 : 0) | (p.tickle > 0.45 ? 16 : 0), r2(Math.hypot(p.vx, p.vz))]);
    }
    const hush = this.phase === 'hide' && me.id === this.seeker;
    const ev = this.events.filter(e => this.t - e.t < 0.6 && !(hush && e.at) && (this.audible(e, me) || e.who === i)).map(({ radius, t, at, ...e }) => at ? { ...e, x: r2(at.x), y: r2(at.y), z: r2(at.z) } : e).slice(-24);
    return {
      T: r2(this.t), ph: this.phase, L: r2(Math.max(0, this.left)), rd: this.round, sk: this.seeker, q: me.seq, i,
      me: { x: r3(me.x), y: r3(me.y), z: r3(me.z), vx: r3(me.vx), vy: r3(me.vy), vz: r3(me.vz), yaw: r3(me.yaw), crouch: me.crouch, ground: me.ground, pause: r2(me.pause), immune: r2(me.immune), cd: r2(me.tagCd) },
      st: this.players.map(p => p.state === 'free' ? 0 : p.state === 'caught' ? 1 : 2), sc: this.players.map(p => p.score), dy: [this.dyn.doors, this.dyn.cage ? 1 : 0, this.dyn.gate ? 1 : 0, this.dyn.shut], hm: this.players.reduce((m, p) => m | (p.home ? 1 << p.id : 0), 0) | (this.homeOpen ? 16 : 0), tk: r2(me.tickle),
      b: canSee(me, { x: BELL.x, y: 0.3, z: BELL.z }, this.dyn) || this.bell.by === i ? r2(this.bell.ring / this.cfg.ringTime) : 0, o, ev, res: this.phase === 'roundEnd' ? this.result : null, who: this.players.map(p => [p.name, p.bot ? 1 : 0]), stt: this.phase === 'matchEnd' ? this.players.map(p => p.stats) : undefined,
    };
  }
}
