// Collision, line of sight and movement. Pure functions over the garden plan:
// the server, the client's prediction and the bots all run exactly this code.
import { CFG } from './config.js';
import { GARDEN } from './garden.js';

const CELL = 2, OFF = 40, W = 40;
const grid = Array.from({ length: W * W }, () => []);
const cellOf = (x, z) => { const i = Math.floor((x + OFF) / CELL), j = Math.floor((z + OFF) / CELL); return i < 0 || j < 0 || i >= W || j >= W ? null : grid[j * W + i]; };

function prep(s) {
  if (s.t === 'b') { s.c = Math.cos(s.r); s.s = Math.sin(s.r); const e = Math.abs(s.c), f = Math.abs(s.s); s.ex = s.hx * e + s.hz * f; s.ez = s.hx * f + s.hz * e; }
  else { s.ex = s.ez = s.rad; }
  s.stamp = 0; return s;
}
function insert(s) {
  const m = 0.8;
  for (let i = Math.floor((s.x - s.ex - m + OFF) / CELL); i <= Math.floor((s.x + s.ex + m + OFF) / CELL); i++)
    for (let j = Math.floor((s.z - s.ez - m + OFF) / CELL); j <= Math.floor((s.z + s.ez + m + OFF) / CELL); j++)
      if (i >= 0 && j >= 0 && i < W && j < W) grid[j * W + i].push(s);
}
for (const s of GARDEN.solids) insert(prep(s));

// Things that open and close. `dyn` = { doors: bitmask of open doors, cage: locked?, gate: house door shut?, shut: bitmask of wings railed off }
GARDEN.doors.forEach((d, i) => {
  const a = d.dir * Math.PI / 180;
  insert(prep({ t: 'b', k: 'door', x: d.x + Math.cos(a) * d.w / 2, z: d.z + Math.sin(a) * d.w / 2, hx: d.w / 2, hz: 0.07, y0: d.y || 0, y1: (d.y || 0) + d.h, r: a, see: d.see, dyn: d.locked ? 'gate' : 'door', bit: 1 << i }));
});
for (const r of GARDEN.rails) insert(prep({ t: 'b', k: 'rail', x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2, hx: Math.hypot(r.x1 - r.x0, r.z1 - r.z0) / 2, hz: 0.06, y0: 0, y1: r.h, r: Math.atan2(r.z1 - r.z0, r.x1 - r.x0), see: 1, dyn: 'rail', bit: r.mask }));
{ // aviary bars: a ring of slim panels, two of which swing open when it is empty
  const C = GARDEN.cage, n = 14;
  for (let i = 0; i < n; i++) {
    const deg = 360 / n * i, a = deg * Math.PI / 180;
    const inDoor = [C.door, C.door + 180].some(d => Math.abs(((deg - d + 540) % 360) - 180) < C.doorHalf);
    insert(prep({ t: 'b', k: 'bars', x: C.x + Math.cos(a) * C.rad, z: C.z + Math.sin(a) * C.rad, hx: Math.PI * C.rad / n + 0.02, hz: 0.06, y0: 0, y1: 2.6, r: a + Math.PI / 2, see: 1, dyn: inDoor ? 'cage' : 0 }));
  }
}
const active = (s, dyn) => !s.dyn || (s.dyn === 'door' ? !(dyn.doors & s.bit) : s.dyn === 'gate' ? dyn.gate : s.dyn === 'rail' ? dyn.shut & s.bit : dyn.cage);
export const defaultDyn = () => ({ doors: GARDEN.doors.reduce((m, d, i) => m | (d.open ? 1 << i : 0), 0), cage: false, gate: true, shut: 0 });

// ---- floors ------------------------------------------------------------
const inHole = (x, z) => { for (const h of GARDEN.holes) if (x > h.x0 && x < h.x1 && z > h.z0 && z < h.z1) return true; return false; };
export const floorY = (f, x, z) => !f.ramp ? f.y : f.ya + (f.yb - f.ya) * (f.ramp === 'x' ? (x - f.x0) / (f.x1 - f.x0) : (z - f.z0) / (f.z1 - f.z0));

// Highest thing to stand on at or below y + step. Returns -99 over nothing.
export function support(x, z, y, dyn) {
  const lim = y + CFG.step; let best = -99;
  if (lim >= 0 && !inHole(x, z)) best = 0;
  for (const f of GARDEN.floors) if (x >= f.x0 && x <= f.x1 && z >= f.z0 && z <= f.z1) { const h = floorY(f, x, z); if (h <= lim && h > best) best = h; }
  const c = cellOf(x, z);
  if (c) for (const s of c) {
    if (s.y1 > lim || s.y1 <= best || s.see || s.k === 'tunnelwall') continue;
    if (s.t === 'c') { if ((x - s.x) ** 2 + (z - s.z) ** 2 < s.rad ** 2) best = s.y1; }
    else { const dx = x - s.x, dz = z - s.z; if (Math.abs(dx * s.c + dz * s.s) < s.hx && Math.abs(-dx * s.s + dz * s.c) < s.hz) best = s.y1; }
  }
  return best;
}

export function surfaceAt(x, z, y) {
  if (y < -0.5) return 'stone';
  for (const f of GARDEN.floors) if (x >= f.x0 && x <= f.x1 && z >= f.z0 && z <= f.z1 && Math.abs(floorY(f, x, z) - y) < 0.3) return f.mat;
  if (y > 0.2) return 'stone';
  let m = 'grass';
  for (const p of GARDEN.paint) if (p.rad ? (x - p.x) ** 2 + (z - p.z) ** 2 < p.rad ** 2 : x > p.x0 && x < p.x1 && z > p.z0 && z < p.z1) m = p.mat;
  return m;
}
export const bushAt = (x, z) => { for (const b of GARDEN.bushes) if ((x - b.x) ** 2 + (z - b.z) ** 2 < b.r * b.r) return b; return null; };

// ---- body against solids ----------------------------------------------
// Pushes a standing circle out of everything between y0 and y1. Writes to `o`.
function pushOut(o, y0, y1, rad, dyn) {
  let hit = false;
  for (let it = 0; it < 4; it++) {
    let moved = false; const c = cellOf(o.x, o.z); if (!c) break;
    for (const s of c) {
      if (s.y1 <= y0 || s.y0 >= y1 || !active(s, dyn)) continue;
      const dx = o.x - s.x, dz = o.z - s.z;
      if (s.t === 'c') {
        const d2 = dx * dx + dz * dz, R = s.rad + rad; if (d2 >= R * R) continue;
        const d = Math.sqrt(d2) || 1e-4; o.x = s.x + dx / d * R; o.z = s.z + dz / d * R; moved = true;
      } else {
        const lx = dx * s.c + dz * s.s, lz = -dx * s.s + dz * s.c;
        const qx = Math.max(-s.hx, Math.min(s.hx, lx)), qz = Math.max(-s.hz, Math.min(s.hz, lz));
        let ex = lx - qx, ez = lz - qz; const d2 = ex * ex + ez * ez;
        if (d2 >= rad * rad) continue;
        let nx, nz;
        if (d2 > 1e-8) { const d = Math.sqrt(d2); nx = qx + ex / d * rad; nz = qz + ez / d * rad; }
        else { const px = s.hx - Math.abs(lx), pz = s.hz - Math.abs(lz); if (px < pz) { nx = Math.sign(lx || 1) * (s.hx + rad); nz = lz; } else { nx = lx; nz = Math.sign(lz || 1) * (s.hz + rad); } }
        o.x = s.x + nx * s.c - nz * s.s; o.z = s.z + nx * s.s + nz * s.c; moved = true;
      }
      hit = true;
    }
    if (!moved) break;
  }
  return hit;
}
export function blocked(x, z, y0, y1, dyn, rad = CFG.radius) {
  const c = cellOf(x, z); if (!c) return true;
  for (const s of c) {
    if (s.y1 <= y0 || s.y0 >= y1 || !active(s, dyn)) continue;
    const dx = x - s.x, dz = z - s.z;
    if (s.t === 'c') { if (dx * dx + dz * dz < (s.rad + rad) ** 2) return true; continue; }
    const lx = dx * s.c + dz * s.s, lz = -dx * s.s + dz * s.c;
    const ex = Math.max(0, Math.abs(lx) - s.hx), ez = Math.max(0, Math.abs(lz) - s.hz);
    if (ex * ex + ez * ez < rad * rad) return true;
  }
  return false;
}

// ---- movement ----------------------------------------------------------
// p: {x,y,z,vx,vy,vz,yaw,crouch,ground}; cmd: {mx,mz,run,crouch}; returns landing speed
const tmp = { x: 0, z: 0 };
export function movePlayer(p, cmd, dt, dyn, seeker, frozen) {
  let mx = frozen ? 0 : cmd.mx, mz = frozen ? 0 : cmd.mz; const m = Math.hypot(mx, mz); if (m > 1) { mx /= m; mz /= m; }
  if (cmd.crouch && !frozen) p.crouch = true;
  else if (p.crouch && !blocked(p.x, p.z, p.y + CFG.step, p.y + CFG.standH, dyn, CFG.radius - 0.03)) p.crouch = false;
  const top = p.crouch ? (seeker ? CFG.seekerCrouch : CFG.crouch) : cmd.run ? (seeker ? CFG.seekerRun : CFG.run) : (seeker ? CFG.seekerWalk : CFG.walk);
  const tx = mx * top, tz = mz * top, k = (m > 0.01 ? CFG.accel : CFG.friction) * dt;
  const dvx = tx - p.vx, dvz = tz - p.vz, dv = Math.hypot(dvx, dvz);
  if (dv <= k) { p.vx = tx; p.vz = tz; } else { p.vx += dvx / dv * k; p.vz += dvz / dv * k; }
  const h = p.crouch ? CFG.crouchH : CFG.standH;
  const dist = Math.hypot(p.vx, p.vz) * dt, n = Math.max(1, Math.ceil(dist / 0.12));
  const ox = p.x, oz = p.z;
  for (let i = 0; i < n; i++) {
    tmp.x = p.x + p.vx * dt / n; tmp.z = p.z + p.vz * dt / n;
    pushOut(tmp, p.y + CFG.step, p.y + h, CFG.radius, dyn);
    if (blocked(tmp.x, tmp.z, p.y + CFG.step, p.y + h, dyn, CFG.radius - 0.02)) break; // wedged: stay put
    p.x = tmp.x; p.z = tmp.z;
    if (p.ground) { const f = support(p.x, p.z, p.y, dyn); if (f > p.y - 0.5) p.y = f; }
  }
  if (dt > 0 && dist > 1e-4) { // lose the speed the wall took
    const ax = (p.x - ox) / dt, az = (p.z - oz) / dt; if (Math.hypot(ax, az) < Math.hypot(p.vx, p.vz)) { p.vx = ax; p.vz = az; }
  }
  let land = 0; const f = support(p.x, p.z, p.y, dyn);
  if (p.y > f + 0.001) {
    if (p.ground && p.y - f < 0.45) p.y = f;
    else { p.ground = false; p.vy -= CFG.gravity * dt; p.y += p.vy * dt; if (p.y <= f) { land = -p.vy; p.y = f; p.vy = 0; p.ground = true; } }
  } else { p.y = f; p.vy = 0; p.ground = true; }
  if (p.y < -20) { p.y = 0; p.x = 0; p.z = -11; p.vy = 0; }
  if (m > 0.05 && !frozen) p.yaw = turn(p.yaw, Math.atan2(mx, mz), dt * (p.crouch ? 9 : 14));
  return land;
}
export function turn(a, b, k) { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return a + (Math.abs(d) <= k ? d : Math.sign(d) * Math.min(Math.abs(d), Math.max(k, Math.abs(d) * k))); }

// ---- rays --------------------------------------------------------------
let stamp = 0;
// mode 'see': glass and bars don't stop it. mode 'solid': everything does.
export function raycast(ox, oy, oz, tx, ty, tz, dyn, mode = 'see') {
  const dx = tx - ox, dy = ty - oy, dz = tz - oz, L = Math.hypot(dx, dz), see = mode === 'see', cam = mode === 'cam'; let best = 1; stamp++;
  // the lawn itself is a lid over the tunnels
  for (const lid of [-0.01, -0.35]) if ((oy - lid) * (ty - lid) < 0) { const t = (lid - oy) / dy, x = ox + dx * t, z = oz + dz * t; if (t < best && !inHole(x, z)) best = t; }
  const n = Math.max(1, Math.ceil(L / 0.7));
  for (let i = 0; i <= n; i++) {
    const t = i / n; if (t - 1.2 / (L || 1) > best) break;
    const c = cellOf(ox + dx * t, oz + dz * t); if (!c) continue;
    for (const s of c) {
      if (s.stamp === stamp) continue; s.stamp = stamp;
      if ((see && s.see) || (cam && (s.k === 'bars' || s.k === 'rail' || s.k === 'column' || s.k === 'small' || s.k === 'trunk')) || !active(s, dyn)) continue;
      const h = s.t === 'c' ? rayCyl(s, ox, oy, oz, dx, dy, dz) : rayBox(s, ox, oy, oz, dx, dy, dz);
      if (h < best) best = h;
    }
  }
  return best;
}
function rayBox(s, ox, oy, oz, dx, dy, dz) {
  const rx = ox - s.x, rz = oz - s.z, lx = rx * s.c + rz * s.s, lz = -rx * s.s + rz * s.c, ex = dx * s.c + dz * s.s, ez = -dx * s.s + dz * s.c;
  let a = 0, b = 1;
  for (const [o, d, lo, hi] of [[lx, ex, -s.hx, s.hx], [lz, ez, -s.hz, s.hz], [oy, dy, s.y0, s.y1]]) {
    if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) return 2; continue; }
    let p = (lo - o) / d, q = (hi - o) / d; if (p > q) [p, q] = [q, p]; if (p > a) a = p; if (q < b) b = q; if (a > b) return 2;
  }
  return a;
}
function rayCyl(s, ox, oy, oz, dx, dy, dz) {
  const x = ox - s.x, z = oz - s.z, A = dx * dx + dz * dz, B = x * dx + z * dz, C = x * x + z * z - s.rad * s.rad; let a = 0, b = 1;
  if (A < 1e-9) { if (C > 0) return 2; } else { const q = B * B - A * C; if (q < 0) return 2; const r = Math.sqrt(q); a = Math.max(0, (-B - r) / A); b = Math.min(1, (-B + r) / A); if (a > b) return 2; }
  if (Math.abs(dy) < 1e-9) return oy < s.y0 || oy > s.y1 ? 2 : a;
  let p = (s.y0 - oy) / dy, q = (s.y1 - oy) / dy; if (p > q) [p, q] = [q, p]; a = Math.max(a, p); b = Math.min(b, q); return a > b ? 2 : a;
}
const clear = (a, b, c, d, e, f, dyn) => raycast(a, b, c, d, e, f, dyn) >= 1;

// Could the person at `a` see any of `b` with their own eyes? Eyes lean a little
// to each side; the target counts if the head, middle or either shoulder shows.
// `foliage` also lets bushes hide somebody who is standing in one (bots only -
// for people, the leaves themselves do the hiding).
export function canSee(a, b, dyn, foliage = false) {
  const ey = a.y + (a.crouch ? 0.62 : 1.18), dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz) || 1e-3, px = -dz / d, pz = dx / d, h = b.crouch ? 0.72 : 1.3;
  if (d > 60) return 0;
  if (foliage && d > 1.7) { const u = bushAt(b.x, b.z); if (u && u.h > h - 0.35 && b.y < 0.5 && !(a.y > 2 && d < 8)) return 0; }
  let n = 0;
  for (const lean of [0, 0.32, -0.32]) {
    const ax = a.x + px * lean, az = a.z + pz * lean;
    if (lean && !clear(a.x, ey, a.z, ax, ey, az, dyn)) continue;
    if (clear(ax, ey, az, b.x, b.y + h - 0.1, b.z, dyn)) n++;
    if (clear(ax, ey, az, b.x, b.y + h * 0.45, b.z, dyn)) n++;
    if (clear(ax, ey, az, b.x + px * 0.24, b.y + h * 0.6, b.z + pz * 0.24, dyn)) n++;
    if (clear(ax, ey, az, b.x - px * 0.24, b.y + h * 0.6, b.z - pz * 0.24, dyn)) n++;
    if (n && !foliage) return 1;
  }
  return n / 12;
}
