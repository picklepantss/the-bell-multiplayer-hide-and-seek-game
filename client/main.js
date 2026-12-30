import * as THREE from 'three';
import { CFG } from '../shared/config.js';
import { GARDEN as G, BELL, CAGE } from '../shared/garden.js';
import { movePlayer, raycast, defaultDyn, surfaceAt, bushAt } from '../shared/world.js';
import { CHARACTERS, NAMES } from '../shared/sim.js';
import { buildWorld, U } from './world3d.js';
import { loadPeople, Person } from './people.js';
import { Sound } from './audio.js';
import { Input } from './input.js';
import { Local, Socket, Room, SERVER } from './net.js';

const $ = i => document.getElementById(i), show = (e, v) => { (typeof e === 'string' ? $(e) : e).hidden = !v; }, BASE = new URL('..', import.meta.url).href;
const store = { get(k, d) { try { return localStorage.getItem('bell.' + k) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('bell.' + k, v); } catch { } } };
const mix = (a, b, t) => a + (b - a) * t, wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), STEP = 1 / 60;
const WORDS = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'];
const CAGE_SVG = '<svg viewBox="0 0 40 40" fill="none" stroke="#c79a4c" stroke-width="2"><path d="M4 38V18C4 8 12 4 20 4s16 4 16 14v20zM12 38V7M20 38V4M28 38V7M4 26h32"/></svg>';

// ---- stage ----
const canvas = $('view'); let renderer; try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' }); } catch { $('loadmsg').textContent = 'This browser can’t draw the garden (WebGL is off).'; throw new Error('no webgl'); }
renderer.outputColorSpace = THREE.LinearSRGBColorSpace; renderer.autoClear = true;
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(56, 1, .07, 220); let tier = 760;
function resize() { const w = innerWidth, h = innerHeight; renderer.setPixelRatio(Math.max(.5, Math.min(devicePixelRatio || 1, tier / Math.min(h, w * 1.2)))); renderer.setSize(w, h, false); cam.aspect = w / h; cam.fov = cam.aspect < 1 ? 74 : cam.aspect > 1.9 ? 52 : 56; cam.updateProjectionMatrix(); } addEventListener('resize', resize); resize();
const bar = p => $('bar').style.setProperty('--p', p); let world, pics = {}; const snd = new Sound();
try { world = await buildWorld(scene, BASE, bar); await loadPeople(BASE); } catch (e) { $('loadmsg').textContent = 'The garden didn’t load. Check your connection and refresh.'; throw e; }
for (const k of ['cagedoor0', 'cagedoor1']) world.dyn[k].userData.a = 0; const bell = { sw: 0, v: 0 };

// little painted portraits, taken from the models themselves
{
  const s = new THREE.Scene(), c = new THREE.PerspectiveCamera(24, 1, .1, 20), far = U.fogD.value; U.fogD.value = 0; renderer.setPixelRatio(1); renderer.setSize(192, 192, false); renderer.setClearColor(0, 0);
  for (const ch of [...CHARACTERS, 'mask']) { const p = new Person(s, ch === 'mask' ? 'bramble' : ch); p.light = () => { p.lit.amb.value.setRGB(.36, .40, .52); p.lit.key.value.setRGB(.62, .44, .24); p.lit.kdir.value.set(.5, .5, .7).normalize(); }; p.setSeeker(ch === 'mask'); for (let i = 0; i < 40; i++) p.update(.016, { x: 0, y: 0, z: 0, yaw: 0, state: 0 }, null, !i); p.shadow.visible = false; const y = ch === 'mask' ? 1.28 : ch === 'pip' ? 1.18 : ch === 'fitch' ? 1.17 : 1.10; c.position.set(.9, y + .12, ch === 'mask' ? 4.0 : 3.1); c.lookAt(0, y, 0); renderer.render(s, c); pics[ch] = canvas.toDataURL('image/png'); p.dispose(); }
  U.fogD.value = far; resize();
}

// ---- state ----
const people = CHARACTERS.map(c => new Person(scene, c)); people.forEach(p => p.vis = 0);
let mode = 'menu', net = null, view = null, samples = [[], [], [], []], off = null, P = null, prev = null, pend = [], outbox = [], q = 0, acc = 0, err = { x: 0, y: 0, z: 0 }, lastEv = 0, dyn = defaultDyn(), T = 0, me = 0, stride = 0, rustle = 0, camD = 3, camY = 1.2, bushT = 0, saidT = 0, hintT = 0, cardKey = '', sendT = 0, shown = {}, lastWord = '', seenHow = false, camSide = 0, fail = 0;
const ui = { stick(s, R) { const e = $('stick'); if (!s) { e.className = ''; e.style.cssText = ''; e.firstChild.style.transform = ''; return; } e.className = 'on'; e.style.left = s.x - 58 + 'px'; e.style.top = s.y - 58 + 'px'; e.style.bottom = 'auto'; e.firstChild.style.transform = `translate(${s.dx * 42}px,${s.dy * 42}px)`; } };
const input = new Input(canvas, ui); input.setTouch(input.touch); input.sens = +store.get('sens', 1); snd.vol = +store.get('vol', .8); $('s-vol').value = snd.vol; $('s-sens').value = input.sens;
const say = (t, s = 3.2) => { $('say').textContent = t; $('say').style.opacity = 1; saidT = s; }, name = i => view?.who?.[i]?.[0] || NAMES[CHARACTERS[i]];

function reset() { view = null; P = prev = null; pend = []; outbox = []; q = 0; off = null; samples = [[], [], [], []]; err = { x: 0, y: 0, z: 0 }; lastEv = 0; dyn = defaultDyn(); cardKey = ''; shown = {}; }
function onview(v) {
  const now = performance.now() / 1000, fresh = !view || net.fresh; if (net.fresh) { net.fresh = false; pend = []; q = 0; } const d = now - v.T; off = off === null || fresh || Math.abs(d - off) > 1 ? d : d < off ? d : off + (d - off) * .02;
  if (fresh) { const r = v.ev.find(e => e.k === 'round'); lastEv = r ? r.id - 1 : v.ev.length ? Math.max(...v.ev.map(e => e.id)) : 0; samples = [[], [], [], []]; } const wasRound = view ? view.rd + ':' + view.ph : '', seat = view?.i; view = v; me = v.i; dyn = { doors: v.dy[0], cage: !!v.dy[1], gate: !!v.dy[2] };
  const here = new Set(); for (const o of v.o) { here.add(o[0]); const s = samples[o[0]]; if (s.length && s[s.length - 1].gone) s.length = 0; s.push({ T: v.T, x: o[1], y: o[2], z: o[3], yaw: o[4], f: o[5], sp: o[6] }); if (s.length > 30) s.shift(); }
  samples.forEach((s, i) => { if (!here.has(i) && s.length && !s[s.length - 1].gone) s.push({ ...s[s.length - 1], T: v.T, gone: true }); });
  // the host is right; replay whatever it hasn't heard yet on top of that
  pend = pend.filter(c => c.q > v.q); const old = P, N = { ...v.me, vy: v.me.vy }; const fz = frozen(v); prev = prev || { ...N }; for (const c of pend) { if (c === pend[pend.length - 1]) prev = { ...N }; movePlayer(N, c, c.d, dyn, me === v.sk, fz); } P = N; if (!pend.length) prev = { ...N };
  if (old && seat === me) { const ex = old.x - N.x, ey = old.y - N.y, ez = old.z - N.z, e = Math.hypot(ex, ey, ez); if (e < 1.6) { err.x += ex; err.y += ey; err.z += ez; const m = Math.hypot(err.x, err.y, err.z); if (m > 1.6) err = { x: 0, y: 0, z: 0 }; } else { err = { x: 0, y: 0, z: 0 }; if (e > 4) input.yaw = N.yaw; } } else input.yaw = N.yaw;
  if (mode === 'lobby' && v.ph !== 'lobby') enterGarden(); if (wasRound !== v.rd + ':' + v.ph && v.ph === 'hide') { input.yaw = v.me.yaw; input.pitch = .2; input.release(); err = { x: 0, y: 0, z: 0 }; }
  for (const e of v.ev) if (e.id > lastEv) { lastEv = e.id; happen(e); } if (mode === 'lobby') lobby(); hud();
}
const frozen = v => v.st[v.i] === 1 || v.me.pause > 0 || v.ph === 'roundEnd' || v.ph === 'matchEnd';
function happen(e) {
  const mine = e.who === me, W = people[e.who];
  if (e.k === 'step') { if (!mine) snd.step(e.s, e.g, e.x, e.y, e.z); } else if (e.k === 'rustle') { if (!mine) snd.at('rustle', e.x, .7, e.z, { gain: .9, ref: 2.4 }); } else if (e.k === 'land') { snd.at('land', e.x, e.y, e.z, { gain: 1, own: mine }); }
  else if (e.k === 'door') snd.at('creak', e.x, 1, e.z, { gain: .9, ref: 3, wet: .1 }), e.open || snd.at('shut', e.x, 1, e.z, { gain: .8, ref: 3, delay: .32 }); else if (e.k === 'rope') snd.at('rope', BELL.x, 1.6, BELL.z, { gain: .9, ref: 3 }); else if (e.k === 'cage') snd.at('cage', e.x, 1, e.z, { gain: .9, ref: 4, wet: .25 });
  else if (e.k === 'swipe') { W.swipe = 1; snd.at('swipe', e.x, e.y + .8, e.z, { gain: .75, own: mine }); }
  else if (e.k === 'caught') { snd.at('oh', e.x, e.y + 1, e.z, { i: e.who, gain: .95, own: mine, ref: 5 }); snd.at('whirl', e.x, e.y + 1, e.z, { gain: .8, own: mine, ref: 5 }); leaves(e.x, e.y, e.z); people[e.by].feel('laugh', 1.8); say(mine ? 'Caught!' : e.by === me ? `You caught ${name(e.who)}.` : `${name(e.who)} was caught.`); }
  else if (e.k === 'bell') { snd.bell(); bell.v += 5.2; for (const i of e.freed) people[i].feel('laugh', 2.2); W.feel('laugh', 1.5); if (e.freed.length) say(e.freed.includes(me) ? 'The bell! Run!' : mine ? 'You rang it. Now run.' : `${name(e.who)} rang the bell.`); }
  else if (e.k === 'round') { snd.tune([0, 4, 7, 5], .22, .4); hintT = seenHow ? 0 : 16; seenHow = true; say(view.sk === me ? 'You wear the mask. Count to twenty.' : `Hide. ${name(view.sk)} is counting.`, 4.5); }
  else if (e.k === 'released') { snd.tune([7, 4], .28, .35); snd.at('creak', 0, 1, -26.7, { gain: 1, ref: 4 }); say('Ready or not…'); } else if (e.k === 'end') snd.tune(e.held >= 2 ? [7, 5, 3, 0] : [0, 3, 5, 8], .24, .4); else if (e.k === 'match') snd.tune([0, 3, 5, 7, 8], .26, .45);
}
// a whirl of leaves carries the captured off
const LN = 60, lp = new Float32Array(LN * 3), lgeo = new THREE.BufferGeometry(); lgeo.setAttribute('position', new THREE.BufferAttribute(lp, 3)); const whirl = { t: 9, x: 0, y: 0, z: 0, r: Array.from({ length: LN }, () => [Math.random() * 6.28, .3 + Math.random() * .7, Math.random()]) }, leafPic = (() => { const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d'); x.translate(16, 16); x.rotate(.7); x.fillStyle = '#b5772c'; x.beginPath(); x.moveTo(0, -15); x.quadraticCurveTo(11, -3, 0, 13); x.quadraticCurveTo(-11, -3, 0, -15); x.fill(); x.strokeStyle = '#6d4318'; x.lineWidth = 2; x.beginPath(); x.moveTo(0, -11); x.lineTo(0, 15); x.stroke(); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; return t; })(), wl = new THREE.Points(lgeo, new THREE.PointsMaterial({ size: .13, map: leafPic, transparent: true, alphaTest: .3, depthWrite: false })); wl.frustumCulled = false; wl.visible = false; scene.add(wl);
function leaves(x, y, z) { Object.assign(whirl, { t: 0, x, y, z }); wl.visible = true; }

// the clock in the hall: one hand, one turn, twenty seconds
const clock = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'); x.fillStyle = '#5b3a1b'; x.beginPath(); x.arc(64, 64, 63, 0, 7); x.fill(); x.fillStyle = '#c79a4c'; x.beginPath(); x.arc(64, 64, 59, 0, 7); x.fill(); const g = x.createRadialGradient(50, 46, 6, 64, 64, 58); g.addColorStop(0, '#f6e8bd'); g.addColorStop(1, '#c9ad72'); x.fillStyle = g; x.beginPath(); x.arc(64, 64, 53, 0, 7); x.fill();
  x.strokeStyle = '#3b2616'; for (let i = 0; i < 20; i++) { const a = i / 20 * Math.PI * 2, r = i % 5 ? 46 : 38; x.lineWidth = i % 5 ? 2 : 5; x.beginPath(); x.moveTo(64 + Math.sin(a) * r, 64 - Math.cos(a) * r); x.lineTo(64 + Math.sin(a) * 50, 64 - Math.cos(a) * 50); x.stroke(); } x.fillStyle = '#b98f4a'; x.beginPath(); x.arc(64, 64, 17, 0, 7); x.fill(); x.fillStyle = '#e9d8a6'; x.beginPath(); x.arc(70, 60, 14, 0, 7); x.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; const f = new THREE.Mesh(new THREE.CircleGeometry(.215, 24), new THREE.MeshBasicMaterial({ map: t, color: 0xd8c8b0 })), h = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape([[-.011, -.045], [.011, -.045], [.013, .11], [0, .175], [-.013, .11]].map(p => new THREE.Vector2(...p)))), new THREE.MeshBasicMaterial({ color: 0x2a1a10 })); h.position.z = .006; f.add(h); f.position.set(-1.9, 1.6, -29.855); scene.add(f); return h;
})();

// ---- each step of the player's own feet, before the host agrees ----
function stepSelf() {
  const i = input.read(STEP), sk = me === view.sk, sy = Math.sin(input.yaw), cy = Math.cos(input.yaw); const mx = sy * i.f - cy * i.s, mz = cy * i.f + sy * i.s; if (!sk && input.keys.has('Space') && input.enabled) i.act = true;
  const c = { q: ++q, d: STEP, x: +mx.toFixed(3), z: +mz.toFixed(3), r: i.run ? 1 : 0, c: i.crouch ? 1 : 0, a: i.act ? 1 : 0, t: input.tagN, v: +Math.max(0, performance.now() / 1000 - off - view.T + net.delay).toFixed(3) }; const cmd = { ...c, mx: c.x, mz: c.z, run: i.run, crouch: i.crouch }; pend.push(cmd); outbox.push(c); if (pend.length > 90) pend.shift();
  prev = { ...P }; const fz = frozen(view), land = movePlayer(P, cmd, STEP, dyn, sk, fz); const sp = Math.hypot(P.vx, P.vz); if (land > 3) people[me].sway.h1 && (people[me].sway.h1.vx += 5);
  if (P.ground && sp > .3) { stride += sp * STEP; const g = P.crouch ? 'c' : sp > 3.2 ? 'r' : 'w', L = g === 'r' ? 1.25 : g === 'w' ? .8 : .62; if (stride >= L) { stride = 0; snd.step(surfaceAt(P.x, P.z, P.y), g, P.x, P.y, P.z, true); } if (P.y < 1 && bushAt(P.x, P.z) && (rustle += sp * STEP) > .9) { rustle = 0; snd.at('rustle', P.x, .5, P.z, { gain: .3, own: true }); } }
}
function sampleAt(s, t) { let a = s[0], b = s[s.length - 1]; if (t >= b.T) return b; for (let i = s.length - 1; i > 0; i--) if (s[i - 1].T <= t) { a = s[i - 1]; b = s[i]; break; } if (t <= a.T) return a; const k = (t - a.T) / (b.T - a.T || 1); return { x: mix(a.x, b.x, k), y: mix(a.y, b.y, k), z: mix(a.z, b.z, k), yaw: a.yaw + wrap(b.yaw - a.yaw) * k, f: k > .5 ? b.f : a.f, gone: a.gone || (b.gone && k > .5), sp: b.sp }; }

// ---- the camera: behind, a little above, never through anything ----
const V = new THREE.Vector3();
function camera(dt, x, y, z, crouch) {
  camY = mix(camY, (crouch ? .88 : 1.3), 1 - Math.exp(-dt * 10)); const py = y + camY, cp = Math.cos(input.pitch), dx = -Math.sin(input.yaw) * cp, dz = -Math.cos(input.yaw) * cp, dy = Math.sin(input.pitch), under = y < -.6; let want = crouch ? 2.5 : 3.15; if (under) want = 2.3;
  const top = y + (under ? 1.9 : 2.02); if (py + dy * want > top) want = Math.max(1.1, (top - py) / dy); const rx = Math.cos(input.yaw), rz = -Math.sin(input.yaw); let free = want; // five feelers stand in for the lens
  for (const [a, b] of [[0, 0], [.2, .1], [-.2, .1], [.2, -.12], [-.2, -.12]]) { const h = raycast(x, py, z, x + dx * (want + .2) + rx * a, Math.max(y + .1, py + dy * (want + .2) + b), z + dz * (want + .2) + rz * a, dyn, 'cam'); free = Math.min(free, h * (want + .2) - .2); }
  free = Math.max(.12, free); camD = free < camD ? mix(camD, free, 1 - Math.exp(-dt * 40)) : mix(camD, free, 1 - Math.exp(-dt * 5)); if (camD > free + .12) camD = free + .02; const cx = x + dx * camD, cyy = Math.max(y + .12, py + dy * camD), cz = z + dz * camD; cam.position.set(cx, cyy, cz); cam.lookAt(V.set(x - dx * 3, py - dy * 3 + .12, z - dz * 3)); return camD;
}

// ---- what's in reach ----
function reach() { if (!view || !P || view.st[me] || frozen(view) || (view.ph !== 'seek' && view.ph !== 'hide')) return null; if (me !== view.sk && P.y < 1 && Math.hypot(P.x - BELL.x, P.z - BELL.z) < CFG.ringReach) return { bell: 1, text: 'pull the rope', short: 'Pull' }; let b = null, bd = CFG.actReach; G.doors.forEach((d, i) => { if (d.locked) return; const a = d.dir * Math.PI / 180, q = Math.hypot(d.x + Math.cos(a) * d.w / 2 - P.x, d.z + Math.sin(a) * d.w / 2 - P.z); if (q < bd && Math.abs(P.y) < 1) { bd = q; const o = dyn.doors & (1 << i); b = { text: o ? 'close the door' : 'open the door', short: o ? 'Close' : 'Open' }; } }); return b; }
function hud() {
  const v = view, sk = v.sk === me, F = $('friends'), key = [0, 1, 2, 3].filter(i => i !== v.sk).join('') + v.who.map(w => w[0]).join(); if (F.dataset.k !== key) { F.dataset.k = key; F.replaceChildren(...[0, 1, 2, 3].filter(i => i !== v.sk).map(i => { const d = document.createElement('div'), s = document.createElement('span'); d.className = 'mate'; d.dataset.i = i; d.innerHTML = `<img alt="" src="${pics[CHARACTERS[i]]}">${CAGE_SVG}`; s.textContent = i === me ? 'You' : name(i); d.append(s); return d; })); } for (const d of F.children) d.classList.toggle('held', v.st[d.dataset.i] > 0);
  const f = v.ph === 'seek' ? v.L / CFG.roundTime : v.ph === 'hide' ? 1 : 0; const melt = (1 - f) * 38; $('wax').setAttribute('y', 24 + melt); $('wax').setAttribute('height', 51 - melt); $('wick').setAttribute('transform', `translate(0 ${melt.toFixed(2)})`); $('candle').classList.toggle('late', v.ph === 'seek' && v.L < 30); $('candle').style.opacity = v.ph === 'seek' ? 1 : .35;
  const n = Math.ceil(v.L), w = v.ph === 'hide' && n <= 20 ? (sk ? WORDS[Math.max(1, 21 - n)] : n <= 5 ? WORDS[n] : '') : ''; if (w !== lastWord) { lastWord = w; $('count').textContent = w; if (w && sk) snd.at('tick', 0, 0, 0, { own: true, gain: .5, i: n }); }
  const r = reach(); show('prompt', !!r); if (r) $('ptext').textContent = r.bell ? 'Hold E to pull the rope' : `E to ${r.text}`; $('pull').style.transform = `scaleX(${r?.bell ? v.b : 0})`; $('t-act').textContent = sk ? (v.ph === 'seek' ? 'Tag' : '') : r ? r.short : ''; $('t-door').textContent = sk && r ? r.short : ''; card();
}
function card() {
  const v = view, on = v.ph === 'roundEnd' || v.ph === 'matchEnd', k = on ? v.ph + v.rd + v.h : ''; if (k === cardKey) return; cardKey = k; show('card', on); if (!on) return; show('prompt', false); saidT = 0; $('say').style.opacity = 0; hintT = 0; $('hint').style.opacity = 0; const C = $('card'), el = (t, x, c) => { const e = document.createElement(t); if (x != null) e.textContent = x; if (c) e.className = c; return e; }, R = v.res; C.replaceChildren(); const rank = el('div', null, 'rank'), best = Math.max(...v.sc);
  for (const i of v.ph === 'matchEnd' ? [0, 1, 2, 3].sort((a, b) => v.sc[b] - v.sc[a]) : [0, 1, 2, 3]) { const d = el('div', null, v.ph === 'matchEnd' && v.sc[i] === best ? 'win' : ''), im = el('img'); im.alt = ''; im.src = v.ph === 'roundEnd' && i === v.sk ? pics.mask : pics[CHARACTERS[i]]; d.append(im, el('span', i === me ? 'You' : name(i)), el('b', v.sc[i])); if (v.ph === 'matchEnd' && v.stt) { const s = v.stt[i]; d.append(el('small', s.rescues ? `freed ${s.rescues}` : s.tags ? `caught ${s.tags}` : 'kept quiet')); } rank.append(d); }
  if (v.ph === 'roundEnd') { C.append(el('h2', R.all ? 'All three caught' : R.held === 0 ? 'Everyone got away' : R.held === 1 ? 'One caught, two away' : 'Two caught, one away'), rank, el('p', v.rd < 3 ? `${(v.sk + 1) % 4 === me ? 'You wear' : name((v.sk + 1) % 4) + ' wears'} the mask next.` : 'That was the last round.')); }
  else { const w = [0, 1, 2, 3].filter(i => v.sc[i] === best); C.append(el('h2', w.length > 1 ? 'An evening shared' : w[0] === me ? 'The evening is yours' : `${name(w[0])}’s evening`), rank); if (v.h) { const b = el('button', 'Stay out a little longer', 'main'); b.onclick = () => net.send({ again: 1 }); C.append(b); document.exitPointerLock?.(); } else C.append(el('p', 'Your host can start another.')); const l = el('button', 'Go home', 'back'); l.onclick = home; C.append(l); }
}

// ---- menus ----
const roomApi = Room.available(); // can take a while to answer, so ask early
let choice = store.get('char', 'pip'), goal = 'solo', panel = null; const panels = ['p-who', 'p-friends', 'p-lobby', 'p-how', 'p-set'];
function open(p) { panel = p; show('home', !p); for (const k of panels) show(k, k === p); $('menu').classList.toggle('sub', !!p); if (p === 'p-how') { $('keys').replaceChildren(...(input.touch ? [['Left thumb', 'move; push to the rim to run'], ['Right thumb', 'look'], ['Buttons', 'crouch, pull, open, tag']] : [['W A S D', 'walk'], ['Shift', 'run'], ['C', 'crouch'], ['Mouse', 'look'], ['E', 'doors; hold at the bell'], ['Click', 'tag, when you wear the mask']]).flatMap(([a, b]) => { const t = document.createElement('dt'), d = document.createElement('dd'); t.textContent = a; d.textContent = b; return [t, d]; })); } }
function castRow(box, pick, seats) { box.replaceChildren(...CHARACTERS.map((c, i) => { const b = document.createElement(pick ? 'button' : 'div'), s = document.createElement('span'), im = document.createElement('img'); im.alt = ''; im.src = pics[c]; const w = seats?.[i]; b.className = 'who' + (seats ? (w[1] ? '' : ' here') + (i === me ? ' on' : '') : c === choice ? ' on' : ''); s.textContent = w && !w[1] ? w[0] : NAMES[c]; b.append(im, s); if (seats) { const m = document.createElement('small'); m.textContent = w[1] ? 'bot' : i === me ? 'you' : 'here'; b.append(m); } if (pick) b.onclick = () => { if (seats) { if (w[1]) { net.send({ char: c }); choice = c; store.set('char', c); } } else { choice = c; store.set('char', c); castRow(box, pick); } }; return b; })); }
let lobbyKey = ''; function lobby() { const k = JSON.stringify([view.who, view.i, view.h]); if (k === lobbyKey) return; lobbyKey = k; castRow($('seats'), true, view.who); show('b-begin', view.h); show('waiting', !view.h); }
function connect(n) { net?.close(); reset(); net = n; n.onview = v => { if (net === n) onview(v); }; n.onfail = w => { if (net !== n) return; home(); open('p-friends'); $('netmsg').textContent = w; }; n.onnote = w => mode === 'play' ? say(w, 2) : ($('netmsg').textContent = w); n.onready = c => { if (mode === 'play') return; mode = 'lobby'; $('code').textContent = c; lobbyKey = ''; open('p-lobby'); }; }
const enterGarden = () => { mode = 'play'; show('menu', false); $('menu').classList.remove('over'); show('hud', true); show('pads', true); show('t-pause', true); input.enabled = true; input.setTouch(input.touch); people.forEach(p => p.vis = 0); hintT = 16; if (!input.touch) { try { canvas.requestPointerLock?.()?.catch?.(() => {}); } catch { } } };
function home() { net?.close(); net = null; reset(); mode = 'menu'; input.enabled = false; input.release(); document.exitPointerLock?.(); for (const k of ['hud', 'pads', 't-pause', 'card', 'pause']) show(k, false); $('friends').dataset.k = ''; show('menu', true); $('menu').classList.remove('over'); open(null); U.cut.value.w = 0; U.under.value = 0; $('shade').style.opacity = 0; people.forEach(p => { p.setSeeker(false); p.caught = 0; }); }
$('b-solo').onclick = () => { castRow($('cast'), true); open('p-who'); }; $('b-how').onclick = () => open('p-how'); $('b-set').onclick = () => open('p-set'); $('b-friends').onclick = () => { $('i-name').value = store.get('name', ''); $('netmsg').textContent = ''; const alone = SERVER === 'none' && !window.claude?.use; show('alone', alone); show('meet', !alone); open('p-friends'); };
$('b-go').onclick = () => { connect(new Local({ name: 'You', char: choice })); net.send({ start: 1 }); enterGarden(); };
const who = () => { const n = $('i-name').value.trim(); store.set('name', n); return { name: n, char: choice }; };
async function friends(code) { if (code !== undefined && code.length !== 4) { $('netmsg').textContent = 'A garden’s name has four letters.'; return; } const id = who(); $('netmsg').textContent = 'Opening the gate…'; if (window.claude?.use) { const api = await roomApi; if (!api) { $('netmsg').textContent = 'Friends can only join when this page is shared with them and they are signed in.'; return; } connect(new Room(api, id, code)); } else connect(new Socket(id, code)); }
$('b-host').onclick = () => friends(); $('b-join').onclick = () => friends($('i-code').value.toUpperCase().replace(/[^A-Z]/g, '')); $('i-code').onkeydown = e => { if (e.key === 'Enter') $('b-join').click(); }; $('b-begin').onclick = () => net.send({ start: 1 });
document.querySelectorAll('.back').forEach(b => b.onclick = () => { if (panel === 'p-lobby') home(); else if (mode === 'play') { show('menu', false); $('menu').classList.remove('over'); show('pause', true); } else open(null); }); $('s-vol').oninput = e => { snd.volume(+e.target.value); store.set('vol', e.target.value); }; $('s-sens').oninput = e => { input.sens = +e.target.value; store.set('sens', e.target.value); };
const pause = v => { show('pause', v); input.enabled = !v && mode === 'play'; if (v) { input.release(); document.exitPointerLock?.(); } }; $('t-pause').onclick = () => pause(true); $('b-resume').onclick = () => { pause(false); if (!input.touch) try { canvas.requestPointerLock?.()?.catch?.(() => {}); } catch { } }; $('b-leave').onclick = home; $('b-pset').onclick = () => { show('pause', false); show('menu', true); $('menu').classList.add('over'); open('p-set'); };
let locked = false; document.addEventListener('pointerlockchange', () => { const l = document.pointerLockElement === canvas; if (locked && !l && mode === 'play' && view?.ph !== 'matchEnd' && $('menu').hidden) pause(true); locked = l; }); addEventListener('keydown', e => { if (e.code === 'Escape' && mode === 'play' && !locked) pause($('pause').hidden); });
addEventListener('pointerdown', () => snd.start(), true); addEventListener('touchend', () => snd.start(), true); addEventListener('keydown', () => snd.start(), true);
const hold = (id, d, u) => { const b = $(id); b.addEventListener('touchstart', e => { e.preventDefault(); e.stopPropagation(); snd.start(); d(); b.classList.add('on'); }, { passive: false }); for (const k of ['touchend', 'touchcancel']) b.addEventListener(k, e => { e.preventDefault(); u?.(); b.classList.remove('on'); }); b.addEventListener('mousedown', d); b.addEventListener('mouseup', () => u?.()); }; hold('t-act', () => { if (view?.sk === me) input.press(); else input.actB = true; }, () => { input.actB = false; }); hold('t-door', () => { input.actB = true; }, () => { input.actB = false; }); hold('t-crouch', () => { input.crouchT = !input.crouchT; });

// ---- every frame ----
let last = performance.now(), slow = 0, frames = 0, ft = 0; const POSE = [[-1.6, 2.55, -1.3], [-2.75, .35, -1.3], [-2.0, 1.45, -1.35], [-1.9, 3.55, -1.8]];
function frame(now) {
  requestAnimationFrame(frame); const dt = Math.min(.1, (now - last) / 1000); last = now; T += dt;
  // slow device? draw a little smaller. Before drawing, because resizing wipes the canvas
  frames++; ft += dt; if (ft > 2) { const fps = frames / ft; slow = fps < 38 ? slow + 1 : 0; if (slow >= 2 && tier > 420) { tier -= 150; slow = 0; resize(); } frames = 0; ft = 0; }
  step(dt); renderer.render(scene, cam);
}
function step(dt) {
  if (net) net.frame(dt); world.update(T, cam, innerHeight * renderer.getPixelRatio() / 560); if (saidT > 0 && (saidT -= dt) <= 0) $('say').style.opacity = 0;
  if (mode === 'play' && view && P) {
    acc = Math.min(acc + dt, .12); while (acc >= STEP) { stepSelf(); acc -= STEP; } sendT += dt; if (outbox.length && (net.kind === 'local' || sendT > .032)) { sendT = 0; net.send({ c: outbox }); outbox = []; }
    const k = acc / STEP, e = Math.exp(-dt * 11); err.x *= e; err.y *= e; err.z *= e; const x = mix(prev.x, P.x, k) + err.x, y = mix(prev.y, P.y, k) + err.y, z = mix(prev.z, P.z, k) + err.z, rt = performance.now() / 1000 - off - net.delay; const st = view.st, mine = people[me]; let foe = null;
    people.forEach((p, i) => {
      p.setSeeker(i === view.sk); if (i === me) return; const s = samples[i]; if (!s.length) { p.vis = 0; p.root.visible = p.shadow.visible = false; return; } const a = sampleAt(s, rt), born = shown[i] !== s[0].T; shown[i] = s[0].T; p.ring = a.f & 8 ? p.ring + dt : 0; p.update(dt, { x: a.x, y: a.y, z: a.z, yaw: a.yaw, crouch: a.f & 1, air: a.f & 4, state: st[i], visible: !a.gone }, dyn, born); if (!a.gone && !st[i] && (i === view.sk || me === view.sk)) { const d = Math.hypot(a.x - x, a.z - z); if (!foe || d < foe.d) foe = { x: a.x, y: a.y, z: a.z, d }; } p.look = !a.gone && Math.hypot(a.x - x, a.z - z) < 7 ? { x, y, z } : null;
    });
    mine.look = foe && foe.d < 16 ? foe : null; mine.base = me === view.sk ? 'sly' : foe && foe.d < 6 ? 'afraid' : foe ? 'sly' : 'open'; mine.ring = view.b > 0 && reach()?.bell && P.vx ** 2 + P.vz ** 2 < .2 ? mine.ring + dt : 0; const cd = camera(dt, x, mine.ly || y, z, P.crouch); mine.update(dt, { x, y, z, yaw: P.yaw, crouch: P.crouch, air: !P.ground, state: st[me], visible: cd > .75 }, dyn, false);
    const b = bushAt(x, z), B = U.cut.value; bushT = mix(bushT, b && y < 1 ? 1 : 0, 1 - Math.exp(-dt * 7)); if (b) B.set(b.x, b.z, b.r + .55, bushT); else B.w = bushT; const un = y < -.9; U.under.value = mix(U.under.value, un ? 1 : 0, 1 - Math.exp(-dt * 3)); U.fogD.value = mix(U.fogD.value, un ? .055 : .021, 1 - Math.exp(-dt * 3)); snd.listen({ x, y: y + 1.1, z }, input.yaw, un, dyn, dt, y > -.5 && z < -26.6);
    if (hintT > 0) { hintT -= dt; $('hint').textContent = input.touch ? 'Left thumb moves, right thumb looks' : `WASD to walk, Shift to run, C to crouch${me === view.sk ? ', click to tag' : ''}`; $('hint').style.opacity = hintT > 1 ? 1 : 0; } $('t-crouch').classList.toggle('on', input.crouchT);
  } else { // nobody's playing: the four of them wait about by the bell
    const a = T * .05; cam.position.set(-6.4 + Math.sin(a) * .35, 1.5 + Math.sin(a * 1.7) * .1, 2.9 + Math.cos(a) * .35); cam.lookAt(-1.15, 1.42, .55); const W = innerWidth / innerHeight; if (W > 1.2) cam.rotateY(.06); U.fogD.value = .021; snd.listen({ x: -4, y: 1.4, z: 2 }, 1.8, false, dyn, dt); people.forEach((p, i) => { const s = POSE[i]; p.look = i === 2 ? null : { x: cam.position.x, y: .8, z: cam.position.z }; p.base = i === 3 ? 'sly' : 'open'; p.update(dt, { x: s[0], y: 0, z: s[1], yaw: s[2], state: 0 }, dyn, false); });
  }
  clock.rotation.z = -(mode === 'play' && view?.ph === 'hide' ? 1 - Math.max(0, view.L) / CFG.hideTime : 0) * Math.PI * 2;
  // the bell, the doors, the aviary
  bell.v += (-bell.sw * 21 - bell.v * .62) * dt; bell.sw += bell.v * dt; const ring = mode === 'play' && view?.b > 0 ? Math.sin(view.b * 5) * .16 : 0; world.dyn.bell.rotation.z = Math.max(-.9, Math.min(.9, bell.sw)) * .75 + ring + Math.sin(T * .7) * .012;
  G.doors.forEach((d, i) => { const o = world.dyn['door' + i]; if (!o) return; const isOpen = d.locked ? mode === 'play' && !dyn.gate : dyn.doors & (1 << i); const t = isOpen ? -d.swing * Math.PI / 180 : 0; o.userData.a = mix(o.userData.a ?? t, t, 1 - Math.exp(-dt * 7)); o.rotation.y = o.userData.r + o.userData.a; });
  for (const j of [0, 1]) { const o = world.dyn['cagedoor' + j]; o.userData.a = mix(o.userData.a, dyn.cage ? 0 : 1.9, 1 - Math.exp(-dt * 8)); o.rotation.y = o.userData.a; }
  if (whirl.t < 1.7) { whirl.t += dt; const t = whirl.t; whirl.r.forEach(([a, r, h], i) => { const A = a + t * (7 - r * 3), R = r * (.5 + .5 * Math.sin(Math.min(1, t / 1.5) * Math.PI)); lp[i * 3] = whirl.x + Math.cos(A) * R; lp[i * 3 + 1] = whirl.y + h * 1.3 * Math.min(1, t * 2.4) + t * t * .7 * h; lp[i * 3 + 2] = whirl.z + Math.sin(A) * R; }); lgeo.attributes.position.needsUpdate = true; wl.material.opacity = Math.min(1, (1.7 - t) * 3); } else wl.visible = false;
}
addEventListener('visibilitychange', () => { if (document.hidden) { input.keys.clear(); input.actB = false; } });
if (new URLSearchParams(location.search).has('debug')) window.DBG = { get view() { return view; }, get P() { return P; }, get net() { return net; }, input, people, cam, step, scene, renderer, snd, world, home };
home(); requestAnimationFrame(frame); bar(1); $('load').style.opacity = 0; setTimeout(() => show('load', false), 850); window.ready = true;
