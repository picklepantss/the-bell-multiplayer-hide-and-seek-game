// The real server, four real sockets, a real head start.
import test from 'node:test'; import assert from 'node:assert/strict'; import WebSocket from 'ws'; import http from 'node:http';
process.env.PORT = process.env.TEST_PORT || '8197'; const { server } = await import('../server/server.js'); const U = `localhost:${process.env.PORT}`; if (!server.listening) await new Promise(r => server.once('listening', r));
const wait = ms => new Promise(r => setTimeout(r, ms));
class C { constructor(o) { this.n = 0; this.bytes = 0; this.q = 0; this.o = { k: 'join', ...o }; this.ws = new WebSocket(`ws://${U}/ws`); this.ready = new Promise(r => { this.ws.on('open', () => this.ws.send(JSON.stringify(this.o))); this.ws.on('message', b => { const m = JSON.parse(b); if (m.k === 's') { this.v = m; this.n++; this.bytes += b.length; } else { this.hi = m; r(m); } }); }); } send(m) { this.ws.send(JSON.stringify(m)); } walk(x, z, r = 0) { this.send({ c: [{ q: ++this.q, d: 1 / 30, x, z, r, t: 0 }] }); } }
const raw = p => new Promise((r, j) => http.get({ host: 'localhost', port: process.env.PORT, path: p }, q => { q.resume(); r(q.statusCode); }).on('error', j));
test('four players, one garden', async () => {
  assert.equal(await raw('/'), 200); for (const p of ['/package.json', '/server/server.js', '/client/../package.json', '/client/..%2fpackage.json', '/client/%2e%2e/%2e%2e/etc/passwd', '/tests/rules.test.mjs']) assert.equal(await raw(p), 404, p);
  const a = new C({ name: 'Ann', char: 'pip' }), h = await a.ready; assert.match(h.room, /^[A-Z]{4}$/); const rest = ['Ben', 'Cat', 'Dan'].map(name => new C({ name, room: h.room.toLowerCase(), char: 'pip' })); await Promise.all(rest.map(c => c.ready)); const all = [a, ...rest];
  assert.equal(new Set(all.map(c => c.hi.seat)).size, 4); const e = new C({ room: h.room }); assert.equal((await e.ready).k, 'no'); const z = new C({ room: 'ZZZZ' }); assert.equal((await z.ready).k, 'no'); e.ws.close(); z.ws.close();
  await wait(150); assert.deepEqual(a.v.who.map(w => w[1]), [0, 0, 0, 0]); rest[0].send({ start: 1 }); await wait(120); assert.equal(a.v.ph, 'lobby', 'only the host may begin'); a.send({ start: 1 }); await wait(150); assert.ok(all.every(c => c.v.ph === 'hide')); assert.ok(all.every(c => c.v.sk === a.v.sk));
  const sk = all.find(c => c.v.i === c.v.sk), hid = all.filter(c => c !== sk), b0 = all.map(c => c.bytes), n0 = all.map(c => c.n), x0 = hid.map(c => [c.v.me.x, c.v.me.z]), sz = sk.v.me.z; let told = 0;
  for (let n = 0; n < 60; n++) { hid.forEach((c, i) => c.walk(i - 1, 1, 1)); sk.walk(0, 1, 1); told += sk.v.o.length; await wait(33); }
  assert.equal(told, 0, 'the Seeker sees nobody while counting'); hid.forEach((c, i) => assert.ok(Math.hypot(c.v.me.x - x0[i][0], c.v.me.z - x0[i][1]) > 1, 'moved')); assert.ok(sk.v.me.z < -26.4 && sz < -26.4, 'the Seeker is shut in');
  console.log('snapshots/s', all.map((c, i) => Math.round((c.n - n0[i]) / 2.05)).join(' '), ' kB/s each', all.map((c, i) => ((c.bytes - b0[i]) / 2050).toFixed(1)).join(' '));
  const d = hid[1], seat = d.v.i; d.ws.close(); await wait(200); assert.equal(a.v.who[seat][1], 1, 'garden company takes over'); const back = new C({ name: d.o.name, room: h.room, token: d.hi.token }); assert.equal((await back.ready).seat, seat); await wait(120); assert.equal(a.v.who[seat][1], 0); back.ws.send('{{{'); back.ws.send('null'); back.ws.send('{"c":"x"}'); await wait(100); assert.equal(back.ws.readyState, 1);
  for (const c of [...all, back]) c.ws.close();
});
test.after(() => { server.close(); server.closeAllConnections?.(); setTimeout(() => process.exit(), 200).unref(); });
