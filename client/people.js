// The children. Skinned low-poly figures moved entirely by code: gaits follow real
// distance travelled, hats and ears lag behind on springs, faces change by swapping
// a painted decal.
import * as THREE from 'three';
import { U, loadTexture } from './world3d.js';
import { GARDEN as G } from '../shared/garden.js';
import { raycast, support, defaultDyn } from '../shared/world.js';

const b64 = s => { const b = atob(s), a = new Uint8Array(b.length); for (let i = 0; i < a.length; i++) a[i] = b.charCodeAt(i); return a.buffer; };
const VERT = `#include <common>
#include <skinning_pars_vertex>
attribute float ao; attribute vec3 nrm; varying vec2 vUv; varying vec3 vN; varying float vAo; varying float vD; varying vec3 vV; uniform vec2 cell;
void main(){ vUv=uv; vAo=ao;
#ifdef FACE
 vUv=uv*vec2(.25,.5)+vec2(cell.x*.25,cell.y*.5);
#endif
 vec3 objectNormal=nrm; vec3 transformed=position;
 #include <skinbase_vertex>
 #include <skinnormal_vertex>
 #include <skinning_vertex>
 vN=normalize(mat3(modelMatrix)*objectNormal); vec4 w=modelMatrix*vec4(transformed,1.); vV=normalize(cameraPosition-w.xyz); vec4 v=viewMatrix*w; vD=-v.z; gl_Position=projectionMatrix*v;
#ifdef FACE
 vec4 near=projectionMatrix*vec4(v.xy,v.z+.014,1.); gl_Position.z=near.z/near.w*gl_Position.w;
#endif
}`;
const FRAG = `uniform sampler2D map; uniform vec3 amb; uniform vec3 key; uniform vec3 kdir; uniform vec3 fogC; uniform float fogD; uniform float under; uniform float fade; varying vec2 vUv; varying vec3 vN; varying float vAo; varying float vD; varying vec3 vV;
void main(){ vec4 t=texture2D(map,vUv);
#ifdef FACE
 if(t.a<.02) discard;
#endif
 if(fade<1.){ vec2 p=floor(mod(gl_FragCoord.xy,4.)); float a=mod(p.x+p.y*2.,4.); if((a*4.+mod(p.x*3.+p.y,4.)+.5)/16.>fade) discard; }
 vec3 n=normalize(vN); float h=max(0.,dot(n,kdir)*.62+.38); h*=h*1.35; float rim=pow(1.-max(0.,dot(n,vV)),3.)*(.35+.65*max(0.,n.y+.3));
 vec3 l=(amb*(.72+.42*n.y)+key*h)*vAo; vec3 c=t.rgb*l*2.+vec3(.16,.24,.42)*rim*.55*(amb.b*1.6); float f=1.-exp(-pow(vD*fogD,1.35)); gl_FragColor=vec4(mix(c,mix(fogC,vec3(.05,.055,.08),under),clamp(f,0.,.94)),t.a); }`;
let LIB = null, blobTex = null, leafTex = null;
export async function loadPeople(base) {
  const J = await (await fetch(base + 'assets/people.json')).json(), tex = {};
  await Promise.all(Object.keys(J).flatMap(n => n === 'mask' ? [loadTexture(`${base}assets/tex/mask.png`, false).then(t => tex.mask = t)] : [loadTexture(`${base}assets/tex/${n}.jpg`, false).then(t => tex[n] = t), loadTexture(`${base}assets/tex/face_${n}.png`, false).then(t => tex['face_' + n] = t)]));
  for (const [n, d] of Object.entries(J)) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(b64(d.p)), 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(b64(d.u)), 2)); g.setAttribute('nrm', new THREE.BufferAttribute(new Int8Array(b64(d.n)), 3, true)); g.setAttribute('ao', new THREE.BufferAttribute(new Uint8Array(b64(d.a)), 1, true));
    const B = new Uint8Array(b64(d.b)), Wt = new Uint8Array(b64(d.w)), si = new Uint8Array(d.c * 4), sw = new Uint8Array(d.c * 4); for (let i = 0; i < d.c; i++) { si[i * 4] = B[i * 2]; si[i * 4 + 1] = B[i * 2 + 1]; sw[i * 4] = Wt[i * 2]; sw[i * 4 + 1] = 255 - Wt[i * 2]; }
    g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4, true)); g.setIndex(new THREE.BufferAttribute(new Uint16Array(b64(d.i)), 1)); d.geo = g;
    if (d.face) { const f = d.face, q = new THREE.BufferGeometry(), P = new Float32Array(b64(f.p)); q.setAttribute('position', new THREE.BufferAttribute(P, 3)); q.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(b64(f.u)), 2)); q.setIndex(new THREE.BufferAttribute(new Uint16Array(b64(f.i)), 1)); q.computeVertexNormals(); const no = q.getAttribute('normal'); const nn = new Float32Array(P.length); for (let i = 0; i < P.length; i += 3) { const v = new THREE.Vector3(P[i], P[i + 1] - 1.03, P[i + 2]).normalize(); nn.set([v.x, v.y, v.z], i); } q.deleteAttribute('normal'); q.setAttribute('nrm', new THREE.BufferAttribute(nn, 3)); q.setAttribute('ao', new THREE.BufferAttribute(new Float32Array(f.c).fill(.95), 1)); const hi = d.j.findIndex(j => j[0] === 'head'), a = new Uint8Array(f.c * 4), w = new Uint8Array(f.c * 4); for (let i = 0; i < f.c; i++) { a[i * 4] = hi; w[i * 4] = 255; } q.setAttribute('skinIndex', new THREE.BufferAttribute(a, 4)); q.setAttribute('skinWeight', new THREE.BufferAttribute(w, 4, true)); d.faceGeo = q; }
  }
  const cv = document.createElement('canvas'); cv.width = cv.height = 64; const x = cv.getContext('2d'), gr = x.createRadialGradient(32, 32, 2, 32, 32, 31); gr.addColorStop(0, 'rgba(6,8,20,.72)'); gr.addColorStop(.55, 'rgba(6,8,20,.42)'); gr.addColorStop(1, 'rgba(6,8,20,0)'); x.fillStyle = gr; x.fillRect(0, 0, 64, 64); blobTex = new THREE.CanvasTexture(cv);
  LIB = { J, tex }; return LIB;
}
function rig(d, mats) { // mesh(es) + skeleton from joint list
  const bones = d.j.map(j => { const b = new THREE.Bone(); b.name = j[0]; return b; }), by = {}, g = new THREE.Group();
  d.j.forEach((j, i) => { const p = j[1]; bones[i].position.set(j[2] - (p < 0 ? 0 : d.j[p][2]), j[3] - (p < 0 ? 0 : d.j[p][3]), j[4] - (p < 0 ? 0 : d.j[p][4])); (p < 0 ? g : bones[p]).add(bones[i]); by[j[0]] = bones[i]; bones[i].userData.rest = bones[i].position.clone(); });
  g.updateMatrixWorld(true); const sk = new THREE.Skeleton(bones); for (const [geo, m] of mats) { const s = new THREE.SkinnedMesh(geo, m); s.frustumCulled = false; s.bind(sk, new THREE.Matrix4()); g.add(s); } return { g, by };
}
const FACES = { open: [0, 1], half: [1, 1], shut: [2, 1], afraid: [3, 1], sly: [0, 0], left: [1, 0], right: [2, 0], laugh: [3, 0] };
const lerp = (a, b, t) => a + (b - a) * t, damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
const DYN0 = defaultDyn();

export class Person {
  constructor(scene, char) {
    const d = LIB.J[char]; this.char = char; this.root = new THREE.Group(); scene.add(this.root); this.lit = { amb: { value: new THREE.Color(.4, .45, .6) }, key: { value: new THREE.Color(0, 0, 0) }, kdir: { value: new THREE.Vector3(0, 1, 0) }, fade: { value: 1 }, fogC: U.fogC, fogD: U.fogD, under: U.under };
    const M = (map, o = {}) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: { map: { value: map }, cell: { value: new THREE.Vector2(0, 1) }, ...this.lit }, ...o });
    this.face = M(LIB.tex['face_' + char], { transparent: true, side: THREE.DoubleSide, defines: { FACE: 1 }, depthWrite: false }); const body = M(LIB.tex[char]); this.r = rig(d, [[d.geo, body], [d.faceGeo, this.face]]); this.root.add(this.r.g); this.faceMesh = this.r.g.children.find(m => m.material === this.face);
    this.mask = rig(LIB.J.mask, [[LIB.J.mask.geo, M(LIB.tex.mask)]]); this.root.add(this.mask.g); this.mask.g.visible = false;
    this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false })); this.shadow.rotation.x = -Math.PI / 2; this.shadow.renderOrder = 1; scene.add(this.shadow);
    this.x = this.y = this.z = this.yaw = 0; this.phase = Math.random() * 6; this.sp = 0; this.cr = 0; this.air = 0; this.t = Math.random() * 20; this.blink = 2; this.expr = 'open'; this.mood = null; this.moodT = 0; this.lx = 0; this.lz = 0; this.sway = {}; this.swipe = 0; this.ring = 0; this.lightT = 0; this.turnV = 0; this.pyaw = 0; this.look = null; this.lookY = 0; this.lookX = 0; this.vis = 1; this.idle = 0; this.amt = 0; this.sad = 0; this.caught = 0; this.ly = 0; this.tickle = 0; this.tick = 0;
    this.tall = { pip: 1, bramble: .97, odie: .96, fitch: 1.07 }[char]; this.root.scale.setScalar(this.tall);
  }
  dispose() { this.root.removeFromParent(); this.shadow.removeFromParent(); }
  setSeeker(v) { this.mask.g.visible = v; this.faceMesh.visible = !v; this.seeker = v; }
  feel(e, t = 1.2) { this.mood = e; this.moodT = t; }
  spring(k, tx, tz, stiff, dampK, dt) { const s = this.sway[k] || (this.sway[k] = { x: 0, z: 0, vx: 0, vz: 0 }); s.vx += ((tx - s.x) * stiff - s.vx * dampK) * dt; s.vz += ((tz - s.z) * stiff - s.vz * dampK) * dt; s.x = Math.max(-1.1, Math.min(1.1, s.x + s.vx * dt)); s.z = Math.max(-1.1, Math.min(1.1, s.z + s.vz * dt)); return s; }
  // where the light falls on somebody standing here: lanterns they can see, or the dark
  light(dt, dyn) {
    if ((this.lightT -= dt) > 0) { } else {
      this.lightT = .12; const y = this.y + .8; let k = [0, 0, 0], v = [0, 0.15, 0]; const under = this.y < -.6;
      for (const l of G.lamps) { const dx = l.x - this.x, dy = l.y - y, dz = l.z - this.z, d = Math.hypot(dx, dy, dz); if (d > l.range * 1.25) continue; if (raycast(this.x, y, this.z, l.x - dx / d * .2, l.y - .1, l.z - dz / d * .2, dyn || DYN0) < .97) continue; const I = l.i * Math.min(1.25, 3.4 / (1 + d * d * .55)) * Math.max(0, 1 - d / (l.range * 1.25)); k[0] += I; v[0] += dx / d * I; v[1] += dy / d * I; v[2] += dz / d * I; }
      const roof = !under && raycast(this.x, y + .9, this.z, this.x, y + 5, this.z, DYN0, 'solid') < 1, a = under ? .26 : roof ? .62 : 1, I = Math.min(1.15, k[0]); this.tA = [.37 * a, .375 * a, .45 * a]; this.tK = [I * .95, I * .60, I * .27]; this.tV = v; this.bright = I + a * .3;
    }
    const L = this.lit, c = L.amb.value, q = L.key.value, D = L.kdir.value; if (this.tA) { const e = Math.min(1, dt * 7); c.r = lerp(c.r, this.tA[0], e); c.g = lerp(c.g, this.tA[1], e); c.b = lerp(c.b, this.tA[2], e); q.r = lerp(q.r, this.tK[0], e); q.g = lerp(q.g, this.tK[1], e); q.b = lerp(q.b, this.tK[2], e); D.lerp(new THREE.Vector3(...this.tV).normalize(), e).normalize(); }
  }
  // s: {x,y,z,yaw,crouch,air,state(0 free,1 caught,2 jailed),visible}
  update(dt, s, dyn, first) {
    dt = Math.min(dt, .05); this.t += dt; const jump = first || Math.hypot(s.x - this.x, s.z - this.z) > 2.5; const dx = s.x - this.x, dz = s.z - this.z, mv = jump ? 0 : Math.hypot(dx, dz) / Math.max(dt, 1e-3); if (jump) this.pyaw = s.yaw;
    this.x = s.x; this.z = s.z; this.y = s.y; this.ly = jump ? s.y : damp(this.ly, s.y, s.air ? 40 : 16, dt); this.sp = damp(this.sp, mv, 14, dt); const sp = this.sp; this.cr = damp(this.cr, s.crouch ? 1 : 0, 13, dt); this.air = damp(this.air, s.air ? 1 : 0, 12, dt);
    let ty = s.yaw - this.pyaw; ty = Math.atan2(Math.sin(ty), Math.cos(ty)); this.pyaw += ty * Math.min(1, dt * 16); this.turnV = damp(this.turnV, ty * 7, 10, dt);
    this.vis = damp(this.vis, s.visible === false ? 0 : 1, 14, dt); this.lit.fade.value = this.vis > .97 ? 1 : this.vis; const on = this.vis > .04; this.root.visible = on; this.shadow.visible = on; if (!on) return;
    this.light(dt, dyn); const B = this.r.by, c = this.cr, run = Math.min(1, Math.max(0, (sp - 2.7) / 1.4)) * (1 - c), walk = Math.min(1, sp / 1.2), mvA = walk; this.amt = mvA; this.idle = sp < .15 ? this.idle + dt : 0;
    const strideL = lerp(lerp(1.5, 2.45, run), 1.15, c); this.phase += sp * dt / strideL * Math.PI * 2; const p = this.phase, S = Math.sin(p), C = Math.cos(p), t = this.t, ch = this.char;
    for (const k in B) { B[k].rotation.set(0, 0, 0); }
    const A = lerp(lerp(.52, 1.02, run), .42, c) * mvA, bounce = lerp(.022, .062, run) * mvA * (1 - c * .6);
    const breath = Math.sin(t * 2.1) * (1 - mvA), low = c * .205;
    B.hips.position.y = B.hips.userData.rest.y - low + Math.abs(C) * bounce - .012 + (1 - mvA) * breath * .004 - this.air * .02; B.hips.position.x = -S * .014 * mvA; B.hips.rotation.set(lerp(.05, .20, run) * mvA + c * .22, S * lerp(.12, .24, run) * mvA, C * .06 * mvA - this.turnV * .10 * mvA);
    B.chest.rotation.set(lerp(.02, .12, run) * mvA + c * .42 + breath * .015, -S * lerp(.22, .42, run) * mvA, -C * .05 * mvA);
    for (const [L, q] of [['L', 1], ['R', -1]]) {
      const s1 = S * q, c1 = C * q, lift = Math.max(0, c1); // forward swing while lifted
      B['th' + L].rotation.x = -s1 * A - lift * lerp(.18, .52, run) * mvA - c * 1.05 - this.air * .5; B['th' + L].rotation.z = c * q * .24; B['sh' + L].rotation.x = lift * lerp(.7, 1.45, run) * mvA + Math.max(0, -s1) * .22 * mvA + c * 1.62 + .03 + this.air * .8; B['ft' + L].rotation.x = -B['th' + L].rotation.x * .32 - B['sh' + L].rotation.x * .42 - c * .02 + Math.max(0, s1) * -.22 * mvA * (1 - c);
      const el = lerp(lerp(-.32, -.62, mvA), -1.55, run); B['ua' + L].rotation.set(s1 * lerp(.62, 1.12, run) * mvA * (1 - c * .6) + lerp(0, .12, run) - c * .72, 0, q * (.10 + .10 * run + c * .10)); B['la' + L].rotation.set(el - c * .78, 0, 0);
    }
    if (c > .3) { B.uaL.rotation.x -= .16 * S * mvA * c; B.uaR.rotation.x += .16 * S * mvA * c; } // sneaking fingers
    // characters loaf differently
    const id = Math.max(0, 1 - mvA * 3) * (1 - c); if (id > 0 && !s.state) {
      const w = Math.sin(t * .8), g = Math.max(0, Math.sin(t * .43 + 1)); if (ch === 'pip') { B.hips.position.y += Math.max(0, Math.sin(t * 5.2)) * .012 * g * id; B.hips.rotation.z += w * .05 * id; B.uaL.rotation.z += .15 * id; B.uaR.rotation.z -= .15 * id; }
      if (ch === 'bramble') { B.chest.rotation.x -= .08 * id; B.uaL.rotation.set(-.55 * id, 0, -.12 * id); B.laL.rotation.set(-1.25 * id, 0, -.75 * id); B.laL.rotation.x += Math.sin(t * 7) * .10 * g * id; B.hips.rotation.z -= .04 * id; }
      if (ch === 'odie') { for (const [L, q] of [['L', 1], ['R', -1]]) { B['ua' + L].rotation.set(.25 * id, 0, q * .72 * id); B['la' + L].rotation.set(-.35 * id, 0, -q * 1.75 * id); } B.hips.rotation.z += w * .07 * id; B.chest.rotation.z -= w * .05 * id; B.ftR.rotation.x -= Math.max(0, Math.sin(t * 6)) * .25 * g * id; }
      if (ch === 'fitch') { B.chest.rotation.y += w * .16 * id; B.uaR.rotation.set(-.25 * id - 2.0 * g * g * id, 0, -.3 * id); B.laR.rotation.set(-.6 * id - 1.2 * g * g * id, 0, .5 * g * id); B.hips.rotation.y -= w * .08 * id; }
    }
    // the head has its own ideas
    let hy = 0, hxr = 0; if (this.look) { hy = Math.atan2(this.look.x - s.x, this.look.z - s.z) - this.pyaw; hy = Math.atan2(Math.sin(hy), Math.cos(hy)); hy = Math.abs(hy) > 1.9 ? 0 : Math.max(-1.05, Math.min(1.05, hy)); hxr = Math.max(-.4, Math.min(.4, -(this.look.y - s.y) / (Math.hypot(this.look.x - s.x, this.look.z - s.z) + .5) * .5)); } else if (id > .5) hy = Math.sin(t * .5) * .35 * Math.max(0, Math.sin(t * .27)); else hy = this.turnV * .14;
    this.lookY = damp(this.lookY, hy, 7, dt); this.lookX = damp(this.lookX, hxr, 7, dt); B.head.rotation.set(-B.chest.rotation.x * .75 - B.hips.rotation.x * .75 + this.lookX + C * C * .04 * run, this.lookY - B.chest.rotation.y * .8 - B.hips.rotation.y * .8, -S * .035 * mvA + (ch === 'pip' ? .05 : 0) * id - this.turnV * .05);
    if (this.swipe > 0) { this.swipe -= dt * 2.3; const k = Math.sin(Math.min(1, 1 - this.swipe) * Math.PI); B.uaR.rotation.set(-1.75 * k + B.uaR.rotation.x * (1 - k), .3 * k, -.15); B.laR.rotation.x = lerp(B.laR.rotation.x, -.1, k); B.chest.rotation.y += .5 * k; B.chest.rotation.x += .28 * k; }
    if (this.ring > .01) { const k = Math.min(1, this.ring * 5), h = Math.sin(this.ring * 12); for (const [L, q] of [['L', 1], ['R', -1]]) { B['ua' + L].rotation.set(lerp(B['ua' + L].rotation.x, -2.75 + h * .55, k), 0, -q * .28 * k); B['la' + L].rotation.x = lerp(B['la' + L].rotation.x, -.35 - h * .3, k); } B.hips.position.y -= .06 * k * (h * .5 + .5); B.chest.rotation.x += .1 * k * h; }
    if (s.state === 1) this.caught = Math.min(1.5, this.caught + dt); else this.caught = 0; let spin = 0; if (this.caught > 0) { const k = Math.min(1, this.caught * 5), v = Math.max(0, this.caught - .45); spin = v * v * 16; for (const [L, q] of [['L', 1], ['R', -1]]) { B['ua' + L].rotation.set(-.3, 0, q * (2.35 + Math.sin(t * 24 + q) * .22) * k); B['la' + L].rotation.x = -.4; B['th' + L].rotation.z = q * .28 * k; } B.hips.position.y += Math.sin(Math.min(1, this.caught * 3) * Math.PI) * .20 + v * .5; B.head.rotation.x -= .22 * k; this.root.scale.setScalar(this.tall * Math.max(.02, 1 - Math.max(0, this.caught - .95) * 1.9)); } else this.root.scale.setScalar(this.tall);
    this.sad = damp(this.sad, s.state === 2 && id > .4 ? 1 : 0, 4, dt); if (this.sad > .02) { const k = this.sad; for (const [L, q] of [['L', 1], ['R', -1]]) { B['ua' + L].rotation.set(lerp(B['ua' + L].rotation.x, -1.25, k), 0, q * .12 * k); B['la' + L].rotation.x = lerp(B['la' + L].rotation.x, -.75, k); } B.chest.rotation.x += .18 * k; B.head.rotation.z += Math.sin(t * .9) * .1 * k; }
    this.tick = damp(this.tick, s.state ? 0 : this.tickle, 5, dt); if (this.tick > .02 && this.moodT <= 0) { const k = Math.min(1, this.tick * 1.3) * (1 - mvA * .7), h = Math.max(0, Math.sin(t * 21)) * Math.max(0, Math.sin(t * 2.7) + .35); for (const [L, q] of [['L', 1], ['R', -1]]) { B['ua' + L].rotation.set(lerp(B['ua' + L].rotation.x, -1.05, k), 0, lerp(B['ua' + L].rotation.z, -q * .42, k)); B['la' + L].rotation.set(lerp(B['la' + L].rotation.x, -1.75, k), 0, -q * .25 * k); } B.chest.position.y = B.chest.userData.rest.y + h * .022 * k; B.chest.rotation.x += .1 * k + h * .05 * k; B.head.rotation.x += .1 * k; } else B.chest.position.y = B.chest.userData.rest.y;
    // floppy things
    const vf = (dx * Math.sin(this.pyaw) + dz * Math.cos(this.pyaw)) / Math.max(dt, .001) * (jump ? 0 : 1), acc = -Math.min(1, Math.max(-1, vf * .13)), bob = Math.abs(C) * mvA * (.1 + .22 * run), tv = this.turnV * .22, soft = { pip: [70, 5.5], bramble: [160, 12], odie: [150, 9], fitch: [200, 11] }[ch];
    const h1 = this.spring('h1', acc * .55 + bob * .5, tv, ...soft, dt), h2 = this.spring('h2', acc * .9 + bob, tv * 1.6, soft[0] * .6, soft[1] * .8, dt); if (ch === 'odie') { B.a1.rotation.set(h1.x * .4, 0, h1.z * .4 + bob * .2); B.a2.rotation.set(h1.x * .4, 0, h1.z * .4 - bob * .2); } else if (ch === 'fitch') { const w1 = Math.max(0, Math.sin(t * 1.9)) > .97 ? .25 : 0; B.a1.rotation.set(h1.x * .7 - c * .55, 0, h1.z * .4 + w1 - c * .25); B.a2.rotation.set(h1.x * .7 - c * .55, 0, h1.z * .4 + c * .25); } else { B.a1.rotation.set(h1.x * (ch === 'pip' ? 1 : .3), 0, h1.z * (ch === 'pip' ? 1 : .3)); B.a2.rotation.set(h2.x, 0, h2.z); }
    const s3 = this.spring('s3', -acc * 1.15 - bob * .7 - c * .3, tv * 1.4, 60, 6, dt), s4 = this.spring('s4', -acc * .7 - bob, tv * 2.2, 40, 4.5, dt); B.a3.rotation.set(s3.x, 0, s3.z); B.a4.rotation.set(s4.x, 0, s4.z);
    if (this.mask.g.visible) { const M = this.mask.by; for (const k of ['hips', 'chest', 'head']) { M[k].rotation.copy(B[k].rotation); M[k].position.copy(B[k].position); } const e1 = this.spring('e1', acc * .5 + bob * .6, tv, 130, 7, dt); M.a1.rotation.set(e1.x, 0, e1.z * .8); M.a2.rotation.set(e1.x * .8, 0, e1.z * .8); }
    // face
    this.blink -= dt; if (this.blink < -.13) this.blink = 1.6 + Math.random() * 3.5; if (this.moodT > 0) this.moodT -= dt; let e = this.moodT > 0 ? this.mood : s.state === 1 ? 'afraid' : this.tick > .5 ? (Math.sin(t * 1.7) > .2 ? 'shut' : 'laugh') : c > .5 ? (this.lookY > .3 ? 'left' : this.lookY < -.3 ? 'right' : this.sly ? 'sly' : 'open') : this.base || 'open'; if (this.blink < 0 && e !== 'afraid') e = this.blink < -.09 || this.blink > -.04 ? 'half' : 'shut'; const f = FACES[e] || FACES.open; this.face.uniforms.cell.value.set(f[0], f[1]);
    this.root.position.set(s.x, this.ly, s.z); this.root.rotation.y = this.pyaw + spin; const gy = s.air ? support(s.x, s.z, s.y, dyn || DYN0) : this.ly; this.shadow.position.set(s.x, gy + .025, s.z); const q = (.82 + c * .15) * (1 - Math.min(.6, (s.y - gy) * .3)) * (this.caught > .95 ? .4 : 1); this.shadow.scale.set(q, q, q); this.shadow.material.opacity = this.vis * .9;
  }
}
