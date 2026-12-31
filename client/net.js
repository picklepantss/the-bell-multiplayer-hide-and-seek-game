// Three ways to reach a Game, all speaking the same few messages:
//   Local  - the simulation runs right here, with bots
//   Socket - the Node server is the authority
//   Room   - on a shared claude.ai page, one friend's browser is the authority
import { Session, TICK } from '../shared/session.js';
// Filled in by tools/build.mjs: empty means the server this page came from, 'none' means bots only
export const SERVER = document.querySelector('meta[name="bell-server"]')?.content || (location.hostname.endsWith('.github.io') ? 'none' : ''); // Pages can't run a server, whichever way it was deployed
const uid = n => Array.from({ length: n }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ'[Math.floor(Math.random() * 24)]).join('');

// Timers that keep going when a host switches tabs
export function ticker(ms, fn) {
  try { const w = new Worker(URL.createObjectURL(new Blob([`setInterval(()=>postMessage(0),${ms})`], { type: 'text/javascript' }))); w.onmessage = fn; w.onerror = () => { w.terminate(); const i = setInterval(fn, ms); w.stop = () => clearInterval(i); }; w.stop = () => w.terminate(); return { stop: () => w.stop() }; } catch { const i = setInterval(fn, ms); return { stop: () => clearInterval(i) }; }
}
export class Local {
  constructor(me, opts) { this.kind = 'local'; this.delay = 0.05; this.s = new Session(opts); this.s.join('me', me); }
  send(m) { this.s.message('me', m); }
  frame(dt) { if (this.s.advance(dt)) this.onview(this.s.view('me')); }
  close() { }
}
export class Socket {
  constructor(me, code) {
    this.kind = 'socket'; this.delay = 0.1; this.tries = 0; this.me = me; this.code = code; this.open();
  }
  open() {
    const ws = this.ws = new WebSocket(SERVER || `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
    ws.onopen = () => ws.send(JSON.stringify({ k: 'join', room: this.code, token: this.token, ...this.me }));
    ws.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch { return; } if (m.k === 's') this.onview(m); else if (m.k === 'hi') { this.code = m.room; this.token = m.token; this.tries = 0; this.fresh = true; this.onready?.(m.room); } else if (m.k === 'no') { this.dead = true; this.onfail?.(m.why); } };
    ws.onclose = () => { if (this.dead) return; if (this.tries++ < 6 && (this.token || this.tries < 2)) { this.onnote?.('Finding the way back in…'); setTimeout(() => !this.dead && this.open(), 500 * this.tries); } else { this.dead = true; this.onfail?.(this.token ? 'The connection was lost.' : 'The garden can’t be reached from here.'); } };
  }
  send(m) { if (this.ws.readyState === 1) this.ws.send(JSON.stringify(m)); }
  frame() { }
  close() { this.dead = true; this.ws.close(); }
}
// Presence carries everything, because anybody here may set their own presence:
// guests publish their recent commands, the host publishes one view per guest.
export class Room {
  static async available() { try { return await window.claude?.use?.('room') || null; } catch { return null; } }
  constructor(api, me, code) { this.kind = 'room'; this.delay = 0.13; this.api = api; this.me = me; this.hosting = !code; this.code = code || uid(4); this.cmds = []; this.full = new Set(); this.last = 0; this.begin(); }
  async begin() {
    try { this.r = await this.api.join('bell-' + this.code.toLowerCase()); } catch { this.onfail?.('The garden can’t be reached from here.'); return; } if (this.dead) { this.r.leave(); return; }
    if (this.hosting) {
      this.s = new Session(); this.s.join('me', this.me); let prev = performance.now(), n = 0; this.t = ticker(16, () => { const now = performance.now(), dt = (now - prev) / 1000; prev = now; const k = this.s.advance(dt); if (!k) return; this.onview(this.s.view('me')); if ((n += k) >= 2) { n = 0; this.publish(); } });
      this.r.onPeers(c => { for (const p of c.peers) { if (p.sameTab || p.presence.h || !p.presence.g) continue; const seat = this.s.join(p.peer, { ...p.presence.g, token: p.peer }); if (seat < 0) this.full.add(p.peer); else this.full.delete(p.peer), this.s.message(p.peer, { c: this.unpack(p.presence.c), char: p.presence.g.char }); } for (const p of c.left) { this.s.leave(p.peer); this.full.delete(p.peer); } });
      this.onready?.(this.code);
    } else {
      this.r.presence({ g: this.me }); this.wait = setTimeout(() => { if (!this.ok) { this.dead = true; this.r.leave(); this.onfail?.('There is no garden by that name.'); } }, 8000);
      this.r.onPeers(c => { if (this.dead) return; const h = c.peers.find(p => p.presence.h); const self = c.peers.find(p => p.sameTab); if (h && self) { if (!this.ok) { this.ok = true; this.heard = performance.now(); clearTimeout(this.wait); this.onready?.(this.code); } const v = h.presence.v?.[self.peer]; if (v === 'full') { this.dead = true; this.onfail?.('That garden already has four.'); this.r.leave(); } else if (v && v.T !== this.last) { this.last = v.T; this.heard = performance.now(); this.onview(v); } }  }, () => this.onfail?.('The connection was lost.'));
    }
  }
  unpack(c) { return Array.isArray(c) ? c.map(a => Array.isArray(a) ? { q: a[0], d: a[1], x: a[2], z: a[3], r: a[4] & 1, c: a[4] & 2, a: a[4] & 4, t: a[5], v: a[6], g: a[7] } : null) : []; }
  publish() {
    const v = {}, ids = [...this.s.clients.keys()].filter(k => k !== 'me'); let ev = 7, txt; const views = ids.map(k => [k, this.s.view(k)]);
    do { for (const [k, w] of views) { w.ev = w.ev.slice(-ev); v[k] = w; } txt = JSON.stringify(v).length; ev--; } while (txt > 3700 && ev >= 0); for (const p of this.full) v[p] = 'full'; this.r.presence({ h: 1, v }).catch(() => {});
  }
  send(m) {
    if (this.hosting) { this.s?.message('me', m); return; } if (m.char) { this.me = { ...this.me, char: m.char }; this.r?.presence({ g: this.me }); }
    if (m.c && this.r) { for (const c of m.c) this.cmds.push([c.q, c.d, +c.x.toFixed(2), +c.z.toFixed(2), (c.r ? 1 : 0) | (c.c ? 2 : 0) | (c.a ? 4 : 0), c.t, c.v, c.g]); if (this.cmds.length > 36) this.cmds.splice(0, this.cmds.length - 36); this.r.presence({ c: this.cmds.slice() }).catch(() => {}); }
  }
  frame() { // a host who has gone quiet: shut laptop, locked phone, or just home for tea
    if (!this.ok || this.dead) return; const q = performance.now() - this.heard; if (q > 10000) { this.close(); this.onfail?.('Your host has gone home.'); } else if (q > 2500) this.onnote?.('Waiting for your host…');
  }
  close() { this.dead = true; this.t?.stop(); clearTimeout(this.wait); this.r?.leave?.(); }
}
