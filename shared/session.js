// A table of four seats around one Game. Used by the online server, by a page
// hosting its friends, and by solo play, so all three obey the same rules.
import { Game, CHARACTERS } from './sim.js';
export const TICK = 1 / 30;
const clean = s => String(s || '').replace(/[^\p{L}\p{N} '\-.]/gu, '').trim().slice(0, 14);

export class Session {
  constructor(o = {}) { this.game = new Game(o); this.clients = new Map(); this.host = null; this.acc = 0; this.wasPhase = 'lobby'; this.lost = new Map(); }
  join(id, { name, char, token } = {}) {
    if (this.clients.has(id)) return this.clients.get(id).seat;
    const g = this.game, used = new Set([...this.clients.values()].map(c => c.seat)); let seat = -1;
    if (token && this.lost.has(token) && !used.has(this.lost.get(token))) seat = this.lost.get(token); // welcome back
    else { const want = CHARACTERS.indexOf(char); if (want >= 0 && !used.has(want)) seat = want; else for (let i = 0; i < 4; i++) if (!used.has(i)) { seat = i; break; } }
    if (seat < 0) return -1;
    this.clients.set(id, { seat, token }); g.sit(seat, clean(name)); g.players[seat].seqIn = undefined; if (this.host === null) this.host = id; return seat;
  }
  leave(id) { const c = this.clients.get(id); if (!c) return; if (c.token) this.lost.set(c.token, c.seat); this.game.leave(c.seat); this.clients.delete(id); if (this.host === id) this.host = this.clients.keys().next().value ?? null; }
  message(id, m) {
    const c = this.clients.get(id); if (!c || !m || typeof m !== 'object') return; const g = this.game;
    if (Array.isArray(m.c)) for (const k of m.c.slice(0, 40)) g.command(c.seat, k);
    if (m.start && id === this.host && g.phase === 'lobby') g.start();
    if (m.again && id === this.host && g.phase === 'matchEnd') g.start();
    if (m.char && g.phase === 'lobby') this.reseat(id, CHARACTERS.indexOf(m.char));
  }
  reseat(id, i) { const c = this.clients.get(id); if (i < 0 || i === c.seat || [...this.clients.values()].some(o => o.seat === i)) return; const old = this.game.players[c.seat], name = old.name; this.game.leave(c.seat); c.seat = i; this.game.sit(i, name); this.game.players[i].seqIn = undefined; }
  advance(dt) { this.acc += Math.min(dt, 0.5); let n = 0; while (this.acc >= TICK) { this.game.tick(TICK); this.acc -= TICK; n++; } return n; }
  view(id) { const c = this.clients.get(id); if (!c) return null; const v = this.game.view(c.seat); v.h = id === this.host ? 1 : 0; return v; }
}
