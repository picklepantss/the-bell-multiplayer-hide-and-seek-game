// THE FORGOTTEN GARDEN
// One hand-drawn plan. The simulation collides with it, the bots walk it, and
// Blender builds and lights it, so what you see is always what you bump into.
// Metres. x = east, z = south, y = up. The house stands along the north edge.

const solids = [], floors = [], holes = [], bushes = [], props = [], lamps = [], doors = [], paint = [], spots = [], tunnels = [];

const box = (k, x0, x1, z0, z1, y0, y1, o = {}) => {
  const s = { t: 'b', k, x: (x0 + x1) / 2, z: (z0 + z1) / 2, hx: Math.abs(x1 - x0) / 2, hz: Math.abs(z1 - z0) / 2, y0, y1, r: 0, ...o };
  solids.push(s); return s;
};
const obox = (k, x, z, hx, hz, y0, y1, r, o = {}) => { const s = { t: 'b', k, x, z, hx, hz, y0, y1, r, ...o }; solids.push(s); return s; };
const cyl = (k, x, z, rad, y0, y1, o = {}) => { const s = { t: 'c', k, x, z, rad, y0, y1, ...o }; solids.push(s); return s; };
const floor = (x0, x1, z0, z1, y, mat, o = {}) => floors.push({ x0, x1, z0, z1, y, mat, ...o });
const prop = (p, x, z, o = {}) => { props.push({ p, x, z, y: 0, r: 0, s: 1, ...o }); };
const lamp = (kind, x, y, z, o = {}) => lamps.push({ kind, x, y, z, i: 1, range: 9, ...o });
const bush = (x, z, r = 1.0, h = 1.5, o = {}) => bushes.push({ x, z, r, h, ...o });
const spot = (name, x, z, o = {}) => spots.push({ name, x, z, y: 0, crouch: true, ...o });
const patch = (mat, x0, x1, z0, z1) => paint.push({ mat, x0, x1, z0, z1 });
const disc = (mat, x, z, rad) => paint.push({ mat, x, z, rad });
const D = Math.PI / 180;

// ---- lines of wall or hedge with openings ------------------------------
// gaps: [from, to] or [from, to, lintelBottom] for a crawl-hole / arch
function run(k, axis, at, from, to, thick, h, gaps = [], o = {}) {
  let a = from;
  const put = (p, q, y0 = 0, extra = {}) => { if (q - p < 0.05) return;
    axis === 'x' ? box(k, p, q, at - thick / 2, at + thick / 2, y0, h, { ...o, ...extra }) : box(k, at - thick / 2, at + thick / 2, p, q, y0, h, { ...o, ...extra }); };
  for (const [g0, g1, y] of gaps) { put(a, g0); if (y) put(g0, g1, y, { hole: 1 }); a = g1; }
  put(a, to);
}
const hedgeX = (z, a, b, gaps, h = 2.35, t = 0.9) => run('hedge', 'x', z, a, b, t, h, gaps);
const hedgeZ = (x, a, b, gaps, h = 2.35, t = 0.9) => run('hedge', 'z', x, a, b, t, h, gaps);
const wallX = (z, a, b, gaps, h = 2.8, t = 0.7) => run('wall', 'x', z, a, b, t, h, gaps);
const wallZ = (x, a, b, gaps, h = 2.8, t = 0.7) => run('wall', 'z', x, a, b, t, h, gaps);

// Arc of hedge or wall, angles in degrees, 0 = east, 90 = south
function arc(k, cx, cz, rad, a0, a1, thick, y0, y1, o = {}) {
  const n = Math.max(1, Math.round((a1 - a0) * D * rad / 1.15)), da = (a1 - a0) / n;
  for (let i = 0; i < n; i++) {
    const a = (a0 + da * (i + 0.5)) * D, L = rad * da * D / 2 + thick * 0.09;
    obox(k, cx + Math.cos(a) * rad, cz + Math.sin(a) * rad, L, thick / 2, y0, y1, a + Math.PI / 2, { arc: 1, ...o });
  }
}
// A full ring with openings: [centreAngle, widthMetres, lintel?]
function ring(k, cx, cz, rad, thick, h, gaps) {
  const g = gaps.map(([a, w, y]) => { const d = w / rad / D / 2; return [a - d, a + d, y]; }).sort((p, q) => p[0] - q[0]);
  g.forEach(([, e], i) => arc(k, cx, cz, rad, e, i + 1 < g.length ? g[i + 1][0] : g[0][0] + 360, thick, 0, h));
  g.filter(q => q[2]).forEach(([a, b, y]) => arc(k, cx, cz, rad, a, b, thick, y, h, { hole: 1 }));
}
const radial = (k, cx, cz, r0, r1, a, thick, h) => obox(k, cx + Math.cos(a * D) * (r0 + r1) / 2, cz + Math.sin(a * D) * (r0 + r1) / 2, (r1 - r0) / 2, thick / 2, 0, h, a * D);

// ---- bounds ------------------------------------------------------------
export const BOUNDS = { x0: -32, x1: 32, z0: -31, z1: 30 };
box('bound', -32.8, -32, -31, 30.8, 0, 3.4); box('bound', 32, 32.8, -31, 30.8, 0, 3.4);
box('bound', -32.8, 32.8, 30, 30.8, 0, 3.4);
box('bound', -32, -20, -27.3, -26.5, 0, 3.4); box('bound', 20, 32, -27.3, -26.5, 0, 3.4);

// ---- the house ---------------------------------------------------------
box('house', -20, -2.4, -31, -26.5, 0, 2.9); box('house', 2.4, 20, -31, -26.5, 0, 2.9);
box('house', -2.4, -0.75, -27, -26.5, 0, 2.9); box('house', 0.75, 2.4, -27, -26.5, 0, 2.9);
box('house', -0.75, 0.75, -27, -26.5, 2.05, 2.9);
box('house', -2.4, 2.4, -31.4, -30.4, 0, 2.9);
box('house', -20, 20, -31, -26.5, 2.9, 9.5);
floor(-2.4, 2.4, -30.4, -26.4, 0.0, 'wood');
prop('clock', -1.9, -30.1, { r: 0 }); prop('coats', 1.6, -30.25); lamp('candle', 1.7, 1.15, -28.4, { range: 5, i: 0.7 });
box('crate', 1.35, 2.05, -28.75, -28.05, 0, 0.75);

// balcony over a dark arcade
box('slab', -9, 9, -26.5, -22.3, 2.35, 2.7, { mat: 'stone' });
for (const x of [-8.4, -5.0, -1.7, 1.7, 5.0, 8.4]) box('pillar', x - 0.36, x + 0.36, -23.06, -22.34, 0, 2.35);
box('balustrade', -9, -6.4, -22.6, -22.34, 2.7, 3.6); box('balustrade', -4.8, 9, -22.6, -22.34, 2.7, 3.6); // the gap is a drop
box('balustrade', -9.0, -8.75, -24.4, -22.6, 2.7, 3.6); box('balustrade', 8.75, 9.0, -24.4, -22.6, 2.7, 3.6);
for (const s of [-1, 1]) {
  const x0 = s < 0 ? -14.2 : 9, x1 = s < 0 ? -9 : 14.2;
  floor(x0, x1, -26.5, -24.6, 0, 'stone', { ramp: 'x', ya: s < 0 ? 0 : 2.7, yb: s < 0 ? 2.7 : 0, k: 'stairs' });
  for (let i = 0; i < 8; i++) { // stair mass and its parapet
    const a = x0 + i * 0.65, b = a + 0.65, t = (s < 0 ? i : 7 - i) / 8 * 2.7;
    if (t > 0.1) box('stairmass', a, b, -26.5, -24.6, 0, t, { hidden: 1 });
    box('parapet', a, b, -24.62, -24.36, 0, t + 1.05, { step: i });
  }
}
for (const x of [-6.6, 0, 6.6]) prop('frenchwindow', x, -26.5, { y: 2.7 });
prop('urn', -8.3, -25.9, { y: 2.7 }); prop('urn', 8.2, -23.2, { y: 2.7 }); prop('bench', 3.4, -26.1, { y: 2.7 });
box('crate', -3.4, -2.6, -26.4, -25.6, 2.7, 3.35);
lamp('wall', -3.3, 4.7, -26.2, { range: 8 }); lamp('wall', 3.3, 4.7, -26.2, { range: 8 });
lamp('hang', 6.7, 2.0, -24.4, { range: 6.5, i: 0.8 });
spot('balcony corner', 8.1, -23.0, { y: 2.7 }); spot('behind the balcony crate', -2.0, -26.0, { y: 2.7 });
spot('arcade pillar', -5.0, -23.5, { crouch: false }); spot('arcade end', -8.4, -23.6, { crouch: false }); spot('arcade dark corner', 8.0, -26.0);

// ---- the bell courtyard ------------------------------------------------
patch('stone', -9.4, 9.4, -9.4, 9.4);
wallX(-9, -9.35, 9.35, [[2.6, 5.0]]);                 // north gate
wallX(9, -9.35, 9.35, [[-5.2, -2.8, 2.35]]);          // south arch
wallZ(-9, -8.65, 8.65, [[2.0, 4.2, 2.35]]);           // west arch
wallZ(9, -8.65, 8.65, [[-6.4, -4.0], [5.0, 6.2, 0.98]]); // broken wall, and a crawl-hole under the ivy
floor(8.5, 9.5, -6.4, -4.0, 0.3, 'stone', { k: 'rubble' });
for (const [x, z] of [[9, -9], [9, 9], [-9, 9], [-9, -9]]) cyl('turret', x, z, 0.85, 0, 3.5);
cyl('dais', 0.6, 0.6, 2.5, 0, 0.28, { mat: 'stone' });
export const BELL = { x: 0.6, z: 0.6, y: 2.25 };
box('bellpier', -1.1, -0.3, 0.15, 1.05, 0.28, 3.1); box('bellpier', 1.5, 2.3, 0.15, 1.05, 0.28, 3.1);
box('bellbeam', -1.3, 2.5, 0.05, 1.15, 3.1, 3.6);
export const CAGE = { x: 5.7, z: 1.4, rad: 1.65, door: 90, doorHalf: 26 };
arc('hedge', 0.6, 0.6, 4.6, 188, 262, 0.85, 0, 2.2);  // two curved yews turn the bell into a place you
arc('hedge', 0.6, 0.6, 4.6, 48, 112, 0.85, 0, 2.2);   // must walk around, never survey
box('hedge', 1.4, 6.4, -6.55, -5.75, 0, 2.3);         // screen inside the north gate
box('plinth', -6.6, -4.6, 5.0, 7.0, 0, 1.25); cyl('statue', -5.6, 6.0, 0.62, 1.25, 3.7);
box('trough', 6.2, 8.2, 7.4, 8.4, 0, 0.75);
bush(7.9, 3.9, 0.85, 1.3); bush(-7.9, 0.4, 0.8, 1.2); bush(0.2, -8.0, 0.9, 1.4);
lamp('post', -3.1, 2.7, -3.9, { range: 9 }); lamp('post', 7.6, 2.7, -2.7, { range: 9 });
lamp('wall', -8.5, 2.2, 5.0, { range: 7 }); lamp('hang', 0.6, 2.75, 1.0, { range: 7, i: 0.8 });
lamp('wall', -2.2, 2.2, 8.5, { range: 7 });
spot('courtyard yew', -3.6, -3.4); spot('behind the statue', -7.4, 6.9); spot('trough corner', 5.6, 8.1); spot('north screen', 3.2, -7.2);

// ---- the round maze ----------------------------------------------------
const M = { x: -22, z: -4 };
patch('gravel', -12.4, -9.4, -22.2, 13);
disc('gravel', M.x, M.z, 9.1); disc('stone', M.x, M.z, 2.8);
ring('hedge', M.x, M.z, 3.1, 0.8, 2.35, [[200, 1.5], [35, 1.5]]);
ring('hedge', M.x, M.z, 5.8, 0.8, 2.35, [[62, 1.7], [180, 1.7], [290, 1.7], [135, 1.2, 0.95]]);
ring('hedge', M.x, M.z, 8.6, 0.8, 2.35, [[0, 2.1], [250, 1.9], [118, 1.9], [48, 1.2, 0.95], [310, 1.2, 0.95]]);
radial('hedge', M.x, M.z, 6.1, 8.3, 25, 0.8, 2.35); radial('hedge', M.x, M.z, 6.1, 8.3, 214, 0.8, 2.35);
radial('hedge', M.x, M.z, 3.4, 5.5, 108, 0.8, 2.35); radial('hedge', M.x, M.z, 3.4, 5.5, 318, 0.8, 2.35);
for (const [x, z] of [[-1.95, -1.65], [1.95, -1.65], [-1.95, 1.65], [1.95, 1.65]]) cyl('column', M.x + x, M.z + z, 0.19, 0, 2.6);
prop('folly', M.x, M.z);
box('lowwall', -22.95, -22.75, -6, -3, 0, 0.8); box('lowwall', -21.25, -21.05, -6, -3, 0, 0.8); box('lowwall', -22.95, -21.05, -3, -2.8, 0, 0.8);
lamp('hang', -22, 2.35, -4, { range: 6, i: 0.75 });
hedgeX(-13.8, -32, -12.35, [[-27.2, -25.3], [-15.6, -13.6]]);
hedgeZ(-12.8, -24.4, -8.4, [[-21.6, -19.6]]);
hedgeZ(-12.8, 0.6, 7.45, [[4.3, 6.0]]);
hedgeX(7, -32, -12.35, [[-29.6, -28.4, 0.95], [-19.2, -17.2]]);
lamp('post', -11.9, 2.7, -7.0, { range: 9 }); lamp('stake', -26.2, 1.2, -13.0, { range: 5, i: 0.7 }); lamp('stake', -20.3, 1.2, 6.2, { range: 5, i: 0.7 });
bush(-14.6, -11.8, 1.1, 1.6); bush(-30.6, 4.9, 1.1, 1.5); bush(-14.4, 2.9, 0.9, 1.3); bush(-29.8, -11.6, 0.9, 1.4);
prop('stoneowl', -30.6, -12.6, { r: 45 }); prop('sundial', -10.9, -14.5); cyl('small', -10.9, -14.5, 0.35, 0, 1.0, { hidden: 1 });
spot('maze north-east pocket', -14.6, -11.8); spot('maze south-west pocket', -30.6, 4.9); spot('maze heart', -23.8, -5.4);
spot('maze blocker', -24.7, -10.7); spot('inner ring', -20.6, 0.6); spot('maze west squeeze', -31.5, -4); spot('south-east pocket', -14.4, 2.9);

// ---- the kitchen garden -----------------------------------------------
patch('dirt', -31, -14, -25.5, -15);
box('bed', -30.6, -29.0, -24.6, -18.2, 0, 0.45, { crop: 'cabbage' }); box('bed', -26.8, -25.2, -25, -20.6, 0, 0.45, { crop: 'cabbage' });
box('bed', -23.0, -18.2, -17.2, -15.6, 0, 0.45, { crop: 'pumpkin' });
box('lowwall', -24.0, -23.4, -26.4, -20.8, 0, 0.95); box('lowwall', -23.4, -18.6, -21.4, -20.8, 0, 0.95);
box('coldframe', -20.6, -17.4, -24.9, -23.3, 0, 0.7);
prop('beanpoles', -27.8, -16.6); bush(-27.8, -16.6, 0.95, 2.3, { k: 'beans' }); prop('beanpoles', -15.4, -17.6); bush(-15.4, -17.6, 0.95, 2.3, { k: 'beans' });
cyl('barrel', -15.0, -25.6, 0.45, 0, 1.05);
prop('scarecrow', -20.8, -19.3, { r: 200 }); cyl('small', -20.8, -19.3, 0.12, 0, 1.6, { hidden: 1 });
lamp('stake', -24.4, 1.2, -19.6, { range: 6, i: 0.8 });
spot('bean poles', -27.8, -16.6); spot('kitchen garden wall', -22.8, -21.8); spot('behind the water butt', -16.2, -26.0); spot('east beans', -15.4, -17.6); spot('cabbage row', -31.4, -21.5);

// ---- the parterre ------------------------------------------------------
patch('gravel', -12.4, 12, -22.2, -9.4);
const low = (x0, x1, z0, z1) => box('boxhedge', x0, x1, z0, z1, 0, 0.88);
low(-9.4, -8.7, -20.4, -13.4); low(-8.7, -4.6, -13.9, -13.2); low(-7.0, -3.0, -20.4, -19.7); low(-6.6, -5.9, -18.2, -15.4);
low(8.7, 9.4, -20.4, -13.4); low(4.2, 8.7, -20.4, -19.7); low(3.2, 7.0, -13.9, -13.2); low(5.9, 6.6, -18.2, -15.4);
for (const [x, z] of [[-3.6, -16.6], [3.4, -17.0]]) cyl('yew', x, z, 0.85, 0, 2.9);
cyl('urnbase', 0, -16.2, 0.95, 0, 1.0); prop('greaturn', 0, -16.2, { y: 1.0 });
hedgeX(-11.4, -8.2, -0.8, [], 2.2, 0.8);
lamp('post', 0, 2.7, -12.6, { range: 9 }); lamp('post', -10.4, 2.7, -19.0, { range: 8 });
bush(10.9, -21.0, 0.9, 1.4);
patch('grass', -8.6, -3.2, -19.6, -14.0); patch('grass', 3.2, 8.6, -19.6, -14.0); 
spot('low box hedge', -8.0, -14.5); spot('east box hedge', 7.9, -18.9); spot('parterre long hedge', -5, -10.4, { crouch: false }); spot('great urn', 0, -17.6);

// ---- fountain garden and pergola --------------------------------------
patch('gravel', 9.4, 12.4, -24, 9); disc('stone', 21.5, -8.5, 5.0); patch('gravel', 12.4, 21.5, -6.7, -4.7); patch('gravel', 20.5, 22.5, -20.3, -8.5); patch('gravel', 16, 18, -6, 4); patch('stone', 14.4, 31, -26.5, -21);
hedgeZ(12.4, -24.2, 3.3, [[-14.6, -12.6], [-7.0, -4.6]]);
cyl('basin', 21.5, -8.5, 3.0, 0, 0.55); cyl('fountain', 21.5, -8.5, 0.62, 0.5, 2.7);
arc('hedge', 21.5, -8.5, 6.6, 22, 68, 0.85, 0, 2.2); arc('hedge', 21.5, -8.5, 6.6, 112, 158, 0.85, 0, 2.2);
arc('hedge', 21.5, -8.5, 6.6, 202, 248, 0.85, 0, 2.2); arc('hedge', 21.5, -8.5, 6.6, 292, 338, 0.85, 0, 2.2);
prop('topiaryhare', 29.4, -15.8, { r: 215 }); cyl('topiary', 29.4, -15.8, 0.95, 0, 2.3, { hidden: 1 });
prop('topiarysnail', 14.9, -17.6, { r: 20 }); cyl('topiary', 14.9, -17.6, 0.95, 0, 1.9, { hidden: 1 });
box('rock', 28.6, 32, -5.4, -4.4, 0, 2.7); box('rock', 28.6, 32, -0.8, 0.2, 0, 2.7); box('rock', 28.6, 29.6, -4.4, -3.1, 0, 2.7); box('rock', 28.6, 32, -4.4, -0.8, 2.2, 3.0);
prop('grottoface', 31.7, -2.6); patch('dirt', 28.6, 32, -5, 0);
prop('bench', 26.0, -1.6, { r: 90 }); box('benchbox', 25.7, 26.3, -2.4, -0.8, 0, 0.48, { hidden: 1 });
hedgeX(-20.4, 12.4, 32, [[17.8, 19.8], [26.2, 27.4, 0.95]]);
for (let i = 0; i < 6; i++) for (const z of [-21.6, -25.4]) cyl('column', 16 + i * 2.9, z, 0.2, 0, 2.6);
prop('pergola', 23.25, -23.5);
bush(30.9, -22.0, 1.0, 1.4); bush(31.0, -11.6, 1.0, 1.4); bush(14.0, 1.9, 1.0, 1.5); bush(16.2, -25.9, 0.7, 1.2);
lamp('hang', 20.35, 2.2, -23.5, { range: 7 }); lamp('hang', 28.9, 2.2, -23.5, { range: 7, i: 0.7 });
lamp('post', 26.6, 2.7, -8.2, { range: 9 }); lamp('post', 17.0, 2.7, -12.8, { range: 9 }); lamp('stake', 30.9, 1.0, -3.4, { range: 4, i: 0.5 }); lamp('stake', 24.9, 1.2, -5.6, { range: 8 }); lamp('stake', 18.6, 1.1, -4.4, { range: 7 });
spot('grotto', 31.3, -1.5); spot('topiary hare', 30.9, -17.2); spot('pergola end', 30.9, -22.0); spot('fountain hedge', 27.9, -13.6); spot('snail', 13.5, -18.6); spot('fountain garden corner', 14.0, 1.9); spot('bench', 27.0, -1.6);

// ---- the east lane and the greenhouse ---------------------------------
wallX(3.7, 12.05, 32, [[16, 18, 2.35], [29.2, 30.8]]);
patch('gravel', 9.4, 32, 4.0, 9.9); patch('dirt', 25.2, 32, 4, 30);
box('crate', 12.6, 13.6, 7.7, 8.7, 0, 0.9); box('crate', 13.6, 14.4, 8.0, 8.8, 0, 0.7); cyl('pot', 21.6, 5.0, 0.5, 0, 0.8, { plant: 1 }); cyl('pot', 24.4, 5.0, 0.5, 0, 0.8, { plant: 1 }); cyl('pot', 16.2, 9.2, 0.45, 0, 0.7, { plant: 1 });
hedgeZ(27.6, 5.6, 9.2, [], 2.2, 0.9);
bush(11.0, 7.4, 1.0, 1.4); bush(31.0, 5.2, 0.9, 1.4);
lamp('wall', 15.3, 2.2, 4.2, { range: 7 }); lamp('stake', 26.4, 1.2, 9.2, { range: 6, i: 0.7 });
spot('crates by the greenhouse', 12.2, 9.3); spot('ivy by the crawl-hole', 11.0, 7.4); spot('lane hedge', 28.8, 7.5, { crouch: false });

patch('stone', 13.5, 25, 10, 22.6);
const G = { x0: 13.5, x1: 25, z0: 10, z1: 22.6 };
const pane = (x0, x1, z0, z1) => { box('kerb', x0, x1, z0, z1, 0, 0.6); box('glass', x0, x1, z0, z1, 0.6, 2.7, { see: 1 }); };
pane(13.5, 18.4, 9.92, 10.08); pane(20.0, 25, 9.92, 10.08);
pane(13.42, 13.58, 10.08, 18.4); pane(13.42, 13.58, 20.0, 22.52);
pane(13.5, 21.8, 22.52, 22.68); pane(23.2, 25, 22.52, 22.68);
pane(24.92, 25.08, 10.08, 14.0); pane(24.92, 25.08, 15.3, 22.52); box('glass', 24.92, 25.08, 14.0, 15.3, 0.98, 2.7, { see: 1 });
box('glass', 18.4, 20.0, 9.92, 10.08, 2.15, 2.7, { see: 1 }); box('glass', 13.42, 13.58, 18.4, 20.0, 2.15, 2.7, { see: 1 }); box('glass', 21.8, 23.2, 22.52, 22.68, 2.15, 2.7, { see: 1 });
box('glassroof', 13.5, 25, 10, 22.6, 2.7, 2.8, { see: 1, hidden: 1 });
prop('greenhouseroof', 19.25, 16.3);
const plantbed = (x0, x1, z0, z1, h) => { box('bed', x0, x1, z0, z1, 0, 0.7, { crop: 'jungle' }); box('jungle', x0 + 0.1, x1 - 0.1, z0 + 0.1, z1 - 0.1, 0.7, h, { hidden: 1 }); };
plantbed(15.2, 16.5, 11.6, 14.6, 2.2); plantbed(15.2, 16.5, 16.2, 18.0, 2.0); plantbed(18.5, 20.2, 13.0, 16.0, 2.4); plantbed(18.5, 20.2, 17.6, 20.8, 2.2); plantbed(22.1, 23.4, 11.8, 16.4, 2.2);
box('table', 15.0, 16.6, 19.6, 21.4, 0.82, 0.92); box('table', 22.0, 23.4, 17.8, 20.6, 0.82, 0.92);
cyl('pot', 24.2, 21.6, 0.45, 0, 0.7, { plant: 1 }); cyl('pot', 14.3, 21.8, 0.4, 0, 0.6, { plant: 1 });
bush(24.2, 11.0, 0.75, 1.2, { k: 'fern' }); bush(14.4, 16.0, 0.7, 1.2, { k: 'fern' }); bush(19.4, 21.7, 0.7, 1.1, { k: 'fern' });
lamp('hang', 17.4, 2.35, 15.4, { range: 7.5 }); lamp('hang', 21.2, 2.35, 19.2, { range: 6.5, i: 0.75 });
spot('under the potting table', 15.8, 20.5); spot('greenhouse ferns', 24.2, 11.0); spot('greenhouse west ferns', 14.4, 16.0); spot('under the seedling table', 22.7, 19.2); spot('back of the greenhouse', 19.4, 21.7);

// ---- the back lane and the old oak ------------------------------------
cyl('oak', 17.2, 26.6, 1.05, 0, 4.5); prop('oak', 17.2, 26.6);
hedgeZ(28.4, 12.4, 24.0, [[16.4, 18.0]], 2.2, 0.9);
box('woodpile', 26.0, 27.3, 25.6, 28.6, 0, 1.25); box('crate', 21.4, 22.4, 28.4, 29.4, 0, 0.9);
prop('swing', 14.6, 26.2); bush(30.8, 13.2, 1.0, 1.5); bush(30.9, 27.6, 1.1, 1.6); bush(24.2, 24.8, 0.9, 1.3); bush(12.2, 29.0, 0.9, 1.4);
lamp('stake', 25.6, 1.2, 23.6, { range: 6, i: 0.75 }); lamp('hang', 17.0, 2.5, 25.1, { range: 7, i: 0.8 });
spot('oak roots', 17.4, 28.4); spot('compost corner', 30.9, 27.6); spot('woodpile', 28.0, 27.2); spot('lane bushes', 30.8, 13.2); spot('behind the oak hedge', 24.2, 24.8);

// ---- south walk and the shed ------------------------------------------
patch('gravel', -12.4, 13, 9.4, 12.4); patch('dirt', -8, 8, 12.4, 30); patch('grass', 8, 25, 23, 30); patch('grass', 8.4, 13.4, 12.6, 23);
hedgeX(12.9, -8.9, 13.4, [[-1.4, 0.8], [6.8, 8.8]], 2.2, 0.8);
const wood = (x0, x1, z0, z1, y0 = 0, y1 = 2.5, o = {}) => box('plank', x0, x1, z0, z1, y0, y1, o);
wood(-5.5, -0.9, 18.3, 18.5); wood(0.4, 1.3, 18.3, 18.5); wood(-0.9, 0.4, 18.3, 18.5, 2.1);
wood(1.1, 1.3, 18.5, 22.9); wood(1.1, 1.3, 24.2, 25.3); wood(1.1, 1.3, 22.9, 24.2, 2.1);
wood(-5.5, -2.9, 25.1, 25.3); wood(-1.5, 1.1, 25.1, 25.3); wood(-2.9, -1.5, 25.1, 25.3, 0, 1.0); wood(-2.9, -1.5, 25.1, 25.3, 1.8);
wood(-5.5, -5.3, 18.5, 19.4); wood(-5.5, -5.3, 20.6, 25.1); wood(-5.5, -5.3, 19.4, 20.6, 0, 1.0); wood(-5.5, -5.3, 19.4, 20.6, 1.8);
box('shedroof', -5.9, 1.7, 17.9, 25.7, 2.5, 2.6, { hidden: 1 }); prop('shedroof', -2.1, 21.8);
floor(-5.4, 1.2, 18.4, 25.2, 0.0, 'wood', { k: 'boards' });
box('shelf', -3.05, -2.7, 20.9, 24.0, 0, 1.95); box('lowwall', -4.6, -3.05, 20.95, 21.2, 0, 0.7);
box('table', -0.1, 1.0, 19.3, 22.2, 0.82, 0.92); cyl('barrel', -4.7, 19.2, 0.4, 0, 0.95); prop('tools', -2.0, 18.55);
lamp('hang', -1.2, 2.1, 21.6, { range: 5.5, i: 0.9 }); lamp('wall', 0.95, 2.0, 18.0, { range: 7 });
prop('barrow', 4.2, 16.4, { r: 35 }); box('small', 3.7, 4.7, 15.9, 16.9, 0, 0.7, { hidden: 1 });
box('crate', -7.6, -6.6, 14.2, 15.2, 0, 1.0); box('crate', -6.6, -5.8, 14.0, 14.8, 0, 0.7); box('woodpile', 2.6, 5.0, 24.2, 25.4, 0, 1.2);
hedgeZ(8.4, 13.3, 27.4, [[17.6, 19.4], [22.0, 23.2, 0.95]], 2.2, 0.8);
cyl('henhouse', 5.4, 20.6, 0.95, 0, 1.6); prop('pumpkins', 3.2, 28.4); bush(6.6, 28.6, 1.0, 1.5); bush(-7.4, 23.4, 0.8, 1.4); bush(11.6, 14.4, 1.0, 1.4);
lamp('stake', 7.4, 1.2, 14.0, { range: 6, i: 0.7 });
spot('under the workbench', 0.4, 20.8); spot('shed stairs', -4.6, 24.6); spot('behind the shed', -3.4, 26.2); spot('shed woodpile', 3.8, 26.2); spot('hen house', 6.7, 21.4); spot('hedge corner', 11.6, 14.4); spot('yard bush', 6.6, 28.6);

// ---- the orchard -------------------------------------------------------
hedgeZ(-8.5, 12.5, 30, [[17.0, 19.0], [27.4, 29.0]], 2.2, 0.8);
for (const [x, z, s] of [[-13.2, 11.6, 1], [-18.6, 11.0, 0.9], [-24.4, 11.4, 1.1], [-11.6, 18.4, 0.95], [-16.6, 17.2, 1.1], [-22.6, 16.8, 0.95], [-29.4, 17.6, 1.05], [-13.4, 24.8, 1.1], [-19.4, 23.8, 1], [-26.4, 23.0, 1.1], [-17.0, 28.2, 0.9], [-23.0, 28.0, 1]]) {
  cyl('trunk', x, z, 0.3 * s, 0, 2.2); prop('appletree', x, z, { s, r: (x * 47 + z * 13) % 360 });
  cyl('canopy', x, z, 1.6 * s, 2.3, 4.2 * s, { hidden: 1 }); disc('leaves', x, z, 1.9 * s);
}
prop('scarecrow', -20.2, 20.4, { r: 150 }); cyl('small', -20.2, 20.4, 0.12, 0, 1.6, { hidden: 1 });
prop('haycart', -28.2, 12.6); box('small', -29.7, -26.7, 11.75, 13.45, 0.82, 1.9, { hidden: 1 });
obox('lowwall', -26.8, 20.2, 2.6, 0.28, 0, 0.95, 8 * D); obox('lowwall', -14.2, 21.4, 2.2, 0.28, 0, 0.95, -12 * D);
box('crate', -12.4, -11.4, 13.6, 14.6, 0, 1.0); box('crate', -11.4, -10.6, 13.6, 14.4, 0, 0.65); box('crate', -21.4, -20.4, 25.4, 26.4, 0, 0.95);
for (const z of [24.6, 26.2, 27.8]) { prop('beehive', -30.6, z); cyl('small', -30.6, z, 0.42, 0, 1.0, { hidden: 1 }); }
bush(-25.0, 25.8, 1.2, 0.95, { k: 'longgrass' }); bush(-15.4, 13.6, 1.2, 0.95, { k: 'longgrass' }); bush(-10.4, 26.8, 1.2, 0.95, { k: 'longgrass' }); bush(-31.0, 21.4, 1.0, 1.4); bush(-20.8, 13.8, 1.1, 0.95, { k: 'longgrass' });
lamp('hang', -16.6, 2.0, 16.1, { range: 7 }); lamp('hang', -25.6, 2.0, 22.4, { range: 7 }); lamp('stake', -10.0, 1.2, 10.8, { range: 6, i: 0.8 }); lamp('stake', -29.2, 1.0, 9.4, { range: 5, i: 0.6 }); lamp('stake', -20.6, 1.2, 20.8, { range: 8 }); lamp('stake', -13.2, 1.2, 25.2, { range: 7 });
spot('under the hay cart', -28.2, 12.6); spot('long grass by the wall', -25.0, 25.8); spot('orchard wall', -26.6, 19.4); spot('beehives', -31.5, 26.9); spot('long grass', -15.4, 13.6); spot('orchard gate grass', -10.4, 26.8); spot('crates in the orchard', -12.0, 15.4); spot('north long grass', -20.8, 13.8);

// ---- under the garden --------------------------------------------------
const TY = -2.8, tun = (x0, x1, z0, z1) => tunnels.push({ x0, x1, z0, z1 });
const stair = (x0, x1, zTop, zBot, zHole) => { // descends from zTop to zBot; ground is open from zTop to zHole
  const a = Math.min(zTop, zBot), b = Math.max(zTop, zBot);
  floors.push({ x0, x1, z0: a, z1: b, y: 0, mat: 'stone', ramp: 'z', ya: zTop < zBot ? 0 : TY, yb: zTop < zBot ? TY : 0, k: 'tstairs' });
  holes.push({ x0, x1, z0: Math.min(zTop, zHole), z1: Math.max(zTop, zHole) }); tun(x0, x1, a, b);
};
stair(-22.7, -21.3, -6, -1.5, -3); stair(-8.4, -7.0, -7.6, -3.1, -4.6); stair(-4.6, -3.2, 24.2, 19.7, 21.2);
tun(-22.9, -21.1, -1.5, 11.4); tun(-21.1, -9, 9.6, 11.4); tun(-9, -2.8, 8.4, 13.2); tun(-8.6, -6.8, -3.1, 8.4); tun(-4.8, -3.0, 13.2, 19.7);
for (const t of tunnels.slice(3)) floors.push({ ...t, y: TY, mat: 'stone', k: 'tfloor' });
box('pillar', -7.0, -6.4, 10.4, 11.0, TY, -0.35); box('pillar', -5.0, -4.4, 9.9, 10.5, TY, -0.35);
box('crate', -3.7, -2.9, 12.2, 13.0, TY, TY + 0.8); cyl('barrel', -8.5, 12.7, 0.42, TY, TY + 0.95); 
box('lowwall', -6.95, -6.75, -7.6, -4.4, 0, 1.0); box('trellis', -6.95, -6.75, -7.6, -4.4, 1.0, 2.3); box('lowwall', -8.6, -6.75, -4.6, -4.4, 0, 1.0); box('trellis', -8.6, -6.75, -4.6, -4.4, 1.0, 2.3);
lamp('candle', -8.6, TY + 1.5, 9.0, { range: 7, i: 0.9 }); lamp('candle', -21.3, TY + 1.5, 10.6, { range: 6, i: 0.6 }); lamp('candle', -3.2, TY + 1.4, 15.8, { range: 5, i: 0.5 });
spot('cistern crate', -3.3, 11.6, { y: TY }); spot('tunnel bend', -22, 7, { y: TY }); spot('behind the cistern barrel', -7.9, 12.6, { y: TY }); spot('courtyard stairwell', -7.7, -4.2, { y: -2.1 });

// ---- doors -------------------------------------------------------------
// closed leaf spans hinge -> hinge + w along dir; opens by swing degrees
const door = (id, x, z, dir, w, h, swing, o = {}) => doors.push({ id, x, z, dir, w, h, swing, open: false, ...o });
door('shed-north', -0.9, 18.4, 0, 1.3, 2.1, 100, { k: 'plank' });
door('shed-east', 1.2, 24.2, -90, 1.3, 2.1, -100, { k: 'plank' });
door('greenhouse-north', 18.4, 10, 0, 1.6, 2.1, 100, { k: 'glassdoor', see: 1, open: true });
door('greenhouse-west', 13.5, 20.0, -90, 1.6, 2.1, 100, { k: 'glassdoor', see: 1 });
door('north-gate', 2.6, -9, 0, 2.4, 2.2, 95, { k: 'irongate', see: 1, open: true });
door('house', -0.75, -26.75, 0, 1.5, 2.05, 100, { k: 'house', locked: true });

// ---- the outer gardens ------------------------------------------------
// The whole estate is too much ground for four. Each evening some of these are
// railed off, so people keep crossing paths and the next evening is a new shape.
// The courtyard, parterre, maze, shed yard and tunnels are always open.
export const WINGS = [{ id: 'kitchen', name: 'the kitchen garden', at: [-20, -18.6] }, { id: 'orchard', name: 'the orchard', at: [-20, 18.5] }, { id: 'fountain', name: 'the fountain garden', at: [17, -9] }, { id: 'greenhouse', name: 'the greenhouse', at: [17.5, 15] }];
const K = 1, O = 2, F = 4, GH = 8;
export const RAILS = [ // [x0, z0, x1, z1, shut when any of these is]
  [-27.2, -13.8, -25.3, -13.8, K], [-15.6, -13.8, -13.6, -13.8, K], [-16.9, -26.5, -16.9, -19.2, K], [-16.9, -19.2, -13.2, -19.2, K], // leaves the foot of the balcony stairs open
  [-29.6, 7, -28.4, 7, O], [-19.2, 7, -17.2, 7, O], [-8.5, 17, -8.5, 19, O], [-8.5, 27.4, -8.5, 29, O], [-12.6, 7.3, -12.6, 12.8, O], [-12.6, 12.8, -8.8, 12.8, O],
  [12.4, -14.6, 12.4, -12.6, F], [12.4, -7, 12.4, -4.6, F], [15.2, -26.5, 15.2, -20.85, F], [16, 3.7, 18, 3.7, F | GH], [29.2, 3.7, 30.8, 3.7, F | GH],
  [14.8, 4.05, 14.8, 9.95, GH], [13.3, 18.3, 13.3, 20.1, GH], [13.5, 22.6, 13.5, 30, GH],
].map(([x0, z0, x1, z1, mask]) => ({ x0, z0, x1, z1, mask, h: 2.3 }));

// ---- where rounds begin ------------------------------------------------
export const START = {
  hiders: [{ x: -3.0, z: 3.0, yaw: -0.5 }, { x: -4.6, z: 1.4, yaw: -0.8 }, { x: 3.4, z: -1.9, yaw: 2.2 }],
  seeker: { x: 0, z: -29.2, yaw: Math.PI }, // counting, nose to the wall
  gate: { x: 0, z: -25.6 },
};
export const JAIL = [{ x: CAGE.x - 0.7, z: CAGE.z + 0.3 }, { x: CAGE.x + 0.65, z: CAGE.z + 0.45 }, { x: CAGE.x, z: CAGE.z - 0.75 }];
// Every way into the courtyard, for the camping analysis and the bots
export const ENTRIES = [
  { name: 'north gate', x: 3.8, z: -9 }, { name: 'south arch', x: -4, z: 9 }, { name: 'west arch', x: -9, z: 3.1 },
  { name: 'broken wall', x: 9, z: -5.2, y: 0.3 }, { name: 'crawl-hole', x: 9, z: 5.6 }, { name: 'stairwell', x: -7.7, z: -7.9 },
];
export const LANDMARKS = { bell: BELL, cage: CAGE };

// Tunnel walls follow the outline of the tunnel plan (0.1 m raster, merged runs)
(function outline() {
  const S = 10, key = (i, j) => i * 4096 + j, set = new Set();
  const R = v => Math.round(v * S);
  for (const t of tunnels) for (let i = R(t.x0); i < R(t.x1); i++) for (let j = R(t.z0); j < R(t.z1); j++) set.add(key(i + 2048, j + 2048));
  const has = (i, j) => set.has(key(i + 2048, j + 2048));
  const T = 0.3, put = (x0, x1, z0, z1) => box('tunnelwall', x0, x1, z0, z1, TY - 0.2, 0);
  const openTop = (x, z) => holes.some(h => (Math.abs(z - (h.z0 === -6 || h.z0 === -7.6 ? h.z0 : h.z1)) < 0.01) && x > h.x0 && x < h.x1);
  for (const dir of [-1, 1]) {
    for (let j = -320; j < 320; j++) { let s = null; for (let i = -330; i <= 330; i++) { const e = has(i, j) && !has(i, j + dir) && !openTop((i + .5) / S, (dir > 0 ? j + 1 : j) / S); if (e && s === null) s = i; if (!e && s !== null) { const z = (dir > 0 ? j + 1 : j) / S; put(s / S, i / S, dir > 0 ? z : z - T, dir > 0 ? z + T : z); s = null; } } }
    for (let i = -330; i < 330; i++) { let s = null; for (let j = -320; j <= 320; j++) { const e = has(i, j) && !has(i + dir, j); if (e && s === null) s = j; if (!e && s !== null) { const x = (dir > 0 ? i + 1 : i) / S; put(dir > 0 ? x : x - T, dir > 0 ? x + T : x, s / S - T, j / S + T); s = null; } } }
  }
})();

export const GARDEN = { bounds: BOUNDS, solids, floors, holes, bushes, props, lamps, doors, paint, spots, tunnels, wings: WINGS, rails: RAILS, bell: BELL, cage: CAGE, start: START, jail: JAIL, entries: ENTRIES, tunnelY: TY };
