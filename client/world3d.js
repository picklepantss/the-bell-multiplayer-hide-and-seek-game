// Draws the garden. Everything lives in gamma space, the way a 2003 console did it:
// painted texture x baked light x 2, then fog. No real-time lights on the scenery.
import * as THREE from 'three';
import { GARDEN as G } from '../shared/garden.js';

export const U = { time: { value: 0 }, fogC: { value: new THREE.Color(0.135, 0.195, 0.345) }, fogD: { value: 0.021 }, cut: { value: new THREE.Vector4(0, 0, 0, 0) }, warm: { value: 1 }, under: { value: 0 } };
const FOG = `uniform vec3 fogC; uniform float fogD; uniform float under; varying float vD;
vec3 fogged(vec3 c){ float f=1.0-exp(-pow(vD*fogD,1.35)); return mix(c, mix(fogC, vec3(.05,.055,.08), under), clamp(f,0.,.94)); }`;
const VERT = `attribute vec4 light; varying vec2 vUv; varying vec4 vL; varying vec3 vW; varying float vD; uniform float time; uniform float uvs; uniform vec2 scroll;
void main(){ vUv=uv/uvs+scroll*time; vL=light; vec4 w=modelMatrix*vec4(position,1.); float s=light.a;
#ifdef SWAY
 float g=.6+.4*sin(time*.37+w.x*.12); w.x+=s*g*(sin(time*1.3+w.x*.8+w.z*.6)*.055+sin(time*3.1+w.x*2.3+w.z*1.7)*.02); w.z+=s*g*sin(time*1.1+w.z*.7+w.x*.9)*.045;
#endif
 vW=w.xyz; vec4 v=viewMatrix*w; vD=-v.z; gl_Position=projectionMatrix*v; }`;
const FRAG = `uniform sampler2D map; uniform sampler2D detail; uniform float time; uniform vec4 cut; varying vec2 vUv; varying vec4 vL; varying vec3 vW; ${FOG}
float dith(vec2 p){ p=floor(mod(p,4.)); float a=mod(p.x+p.y*2.,4.); return (a*4.+mod(p.x*3.+p.y,4.)+.5)/16.; }
void main(){ vec4 t=texture2D(map,vUv); vec3 l=vL.rgb;
#ifdef CARD
 if(t.a<.42) discard;
#endif
#ifdef LEAFY
 if(cut.w>0.){ float d=distance(vW.xz,cut.xy); if(d<cut.z && dith(gl_FragCoord.xy)<cut.w*.86) discard; }
#endif
#ifdef WATER
 vec4 t2=texture2D(map,vUv*.73+vec2(.31,-.02)*time*.12); t.rgb=max(t.rgb,t2.rgb)*1.12+pow(min(t.r,t2.r),2.)*.6; l=max(l,vec3(.36));
#endif
 #ifdef NEAR
 t.rgb*=mix(1.,.5+texture2D(detail,vUv*2.7).r,clamp(1.-vD*.14,0.,1.)*.75);
#endif
 vec3 c=t.rgb*l*2.; float a=1.;
#ifdef GLASS
 a=t.a; c=mix(c,vec3(.30,.40,.55),.18*(1.-t.a));
#endif
#ifdef SPRAY
 a=smoothstep(.45,.9,t.g)*.55; c=vec3(.72,.86,.92)*(.55+l);
#endif
 gl_FragColor=vec4(fogged(c),a); }`;
const GFRAG = `uniform sampler2D map; uniform sampler2D lit; uniform sampler2D detail; varying vec2 vUv; varying vec4 vL; varying vec3 vW; ${FOG}
void main(){ vec3 t=texture2D(map,vUv).rgb, l=texture2D(lit,vUv).rgb; float d=texture2D(detail,vW.xz*.42).r; float n=clamp(1.-vD*.045,0.,1.); t*=mix(1.,.5+d,n*.62); gl_FragColor=vec4(fogged(t*l*2.),1.); }`;

const b64 = s => { const b = atob(s), a = new Uint8Array(b.length); for (let i = 0; i < a.length; i++) a[i] = b.charCodeAt(i); return a.buffer; };
export function loadTexture(url, repeat = true) {
  return new Promise((ok, no) => { const im = new Image(); im.onload = () => { const t = new THREE.Texture(im); t.colorSpace = THREE.NoColorSpace; if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; t.needsUpdate = true; ok(t); }; im.onerror = () => no(new Error('Missing ' + url)); im.src = url; });
}
const LEAFY = new Set(['hedge', 'leaves', 'fern', 'jungle', 'blades', 'canopy', 'appleleaves']), SWAY = new Set([...LEAFY, 'ivy', 'wisteria', 'flowers', 'yew']), CARD = new Set(['leaves', 'appleleaves', 'fern', 'jungle', 'blades', 'ivy', 'wisteria', 'flowers', 'ironwork', 'trellis']);

export async function buildWorld(scene, base, progress = () => {}) {
  const J = await (await fetch(base + 'assets/world.json')).json(); progress(0.35);
  const names = [...new Set(J.chunks.map(c => c.m))].filter(n => !['glow', 'spray', 'ground'].includes(n)), png = new Set(['leaves', 'appleleaves', 'fern', 'jungle', 'blades', 'ivy', 'wisteria', 'flowers', 'ironwork', 'trellis', 'glass']);
  const T = {}; let done = 0; const all = [...names, 'ground', 'groundlight', 'detail', 'sky'];
  await Promise.all(all.map(async n => { T[n] = await loadTexture(`${base}assets/tex/${n}.${png.has(n) || n === 'groundlight' ? 'png' : 'jpg'}`, n !== 'ground' && n !== 'groundlight'); progress(0.35 + 0.5 * ++done / all.length); }));
  const white = new THREE.DataTexture(new Uint8Array([255, 214, 128, 255]), 1, 1); white.needsUpdate = true;
  const mats = {}, uni = (map, sc = [0, 0]) => ({ map: { value: map }, uvs: { value: J.uv }, scroll: { value: new THREE.Vector2(...sc) }, ...U });
  const mat = n => mats[n] || (mats[n] = n === 'ground' ? new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: GFRAG, uniforms: { ...uni(T.ground), lit: { value: T.groundlight }, detail: { value: T.detail } } })
    : new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, uniforms: { ...uni(n === 'glow' ? white : n === 'spray' ? T.water : T[n], n === 'water' ? [0.02, 0.015] : n === 'spray' ? [0, 0.75] : [0, 0]), detail: { value: T.detail } },
      defines: { ...(!CARD.has(n) && !['glass', 'water', 'spray', 'glow', 'windows', 'paint'].includes(n) && { NEAR: 1 }), ...(CARD.has(n) && { CARD: 1 }), ...(LEAFY.has(n) && { LEAFY: 1 }), ...(SWAY.has(n) && { SWAY: 1 }), ...(n === 'water' && { WATER: 1 }), ...(n === 'glass' && { GLASS: 1 }), ...(n === 'spray' && { SPRAY: 1 }) },
      side: CARD.has(n) || ['glass', 'spray', 'planks', 'straw'].includes(n) ? THREE.DoubleSide : THREE.FrontSide, transparent: n === 'glass' || n === 'spray', depthWrite: n !== 'glass' && n !== 'spray',
    }));
  const root = new THREE.Group(), dyn = {}; scene.add(root);
  for (const [k, d] of Object.entries(J.dyn)) { const g = new THREE.Group(); g.position.set(...d.p); g.rotation.y = -d.r; g.userData.r = -d.r; root.add(g); dyn[k] = g; }
  for (const c of J.chunks) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Int16Array(b64(c.p)), 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Int16Array(b64(c.u)), 2)); g.setAttribute('light', new THREE.BufferAttribute(new Uint8Array(b64(c.l)), 4, true)); g.setIndex(new THREE.BufferAttribute(c.b === 4 ? new Uint32Array(b64(c.i)) : new Uint16Array(b64(c.i)), 1)); g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mat(c.m)); m.scale.setScalar(1 / J.scale); if (c.m === 'glass') m.renderOrder = 5; if (c.m === 'spray') m.renderOrder = 6; (c.n ? dyn[c.n] : root).add(m); m.updateMatrix(); m.matrixAutoUpdate = false; c.p = c.u = c.l = c.i = null;
  }
  // Railings across the gardens that are shut tonight, in the same ironwork as the north gate
  const rails = G.rails.map(r => {
    const L = Math.hypot(r.x1 - r.x0, r.z1 - r.z0), n = Math.max(1, Math.round(L / 2.1)), ux = (r.x1 - r.x0) / L, uz = (r.z1 - r.z0) / L, P = [[], []], T2 = [[], []], C = [[], []], I = [[], []];
    const lit = (x, y, z) => { const c = [.27, .30, .40]; for (const l of G.lamps) { const d = Math.hypot(l.x - x, l.y - y, l.z - z); if (d < l.range) { const i = l.i * (1 - d / l.range) ** 1.5 * .8; c[0] += i; c[1] += i * .64; c[2] += i * .3; } } return c.map(v => Math.min(255, v * 255)); };
    const quad = (k, v, uv) => { const b = P[k].length / 3; v.forEach((p, i) => { P[k].push(...p); T2[k].push(...uv[i]); C[k].push(...lit(...p), 0); }); I[k].push(b, b + 1, b + 2, b, b + 2, b + 3); }, at = (s, y, o = 0) => [r.x0 + ux * s - uz * o, y, r.z0 + uz * s + ux * o];
    const boxy = (s, y0, y1, w) => { const c = [[-w, -w], [w, -w], [w, w], [-w, w]]; c.forEach((a, i) => { const b = c[(i + 1) % 4]; quad(1, [at(s + b[0], y0, b[1]), at(s + a[0], y0, a[1]), at(s + a[0], y1, a[1]), at(s + b[0], y1, b[1])], [[0, 0], [100, 0], [100, 600], [0, 600]]); }); quad(1, c.map(a => at(s + a[0], y1, a[1])).reverse(), [[0, 0], [100, 0], [100, 100], [0, 100]]); };
    for (let i = 0; i < n; i++) { const a = L * i / n, b = L * (i + 1) / n; quad(0, [at(a, .04), at(b, .04), at(b, r.h), at(a, r.h)], [[0, 0], [1024, 0], [1024, 1024], [0, 1024]]); } for (let i = 0; i <= n; i++) boxy(L * i / n, 0, r.h + .12, .055); boxy(L / n * .5, .98, 1.16, .07); // and a padlock
    const g = new THREE.Group(); ['ironwork', 'iron'].forEach((m, k) => { const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(P[k], 3)); q.setAttribute('uv', new THREE.Float32BufferAttribute(T2[k].map(v => v * J.uv / 1024), 2)); q.setAttribute('light', new THREE.BufferAttribute(new Uint8Array(C[k]), 4, true)); q.setIndex(I[k]); g.add(new THREE.Mesh(q, mat(m))); }); g.visible = false; root.add(g); return g;
  });
  progress(0.95);
  // sky
  const sky = new THREE.Mesh(new THREE.SphereGeometry(150, 32, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { map: { value: T.sky }, fogC: U.fogC }, vertexShader: 'varying vec3 vP; void main(){ vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'uniform sampler2D map; uniform vec3 fogC; varying vec3 vP; void main(){ vec3 d=normalize(vP); float u=atan(d.z,d.x)/6.2831853+1.0; vec2 q=vec2(u,clamp(d.y*.96+.03,0.002,.998)); vec3 c=texture2D(map,q,-6.).rgb; gl_FragColor=vec4(mix(fogC,c,smoothstep(-.02,.16,d.y)),1.); }' })); sky.renderOrder = -10; sky.frustumCulled = false; scene.add(sky);
  // small honest halos round the lanterns, and what lives near them
  const cv = document.createElement('canvas'); cv.width = cv.height = 64; const x = cv.getContext('2d'), gr = x.createRadialGradient(32, 32, 1, 32, 32, 32); gr.addColorStop(0, 'rgba(255,214,130,.9)'); gr.addColorStop(.18, 'rgba(255,170,70,.36)'); gr.addColorStop(.5, 'rgba(255,130,40,.09)'); gr.addColorStop(1, 'rgba(255,120,40,0)'); x.fillStyle = gr; x.fillRect(0, 0, 64, 64); const halo = new THREE.CanvasTexture(cv); halo.colorSpace = THREE.NoColorSpace;
  const lamps = G.lamps.map((l, i) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: halo, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: .8, fog: false })); s.position.set(l.x, l.y - .02, l.z); s.userData = { b: 1.35 * (.7 + .3 * l.i), k: i * 1.7 }; root.add(s); return s; });
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: halo, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false })); glow.position.set(G.bell.x, G.bell.y + .1, G.bell.z); glow.scale.setScalar(5.2); root.add(glow); // home is open
  const N = 90, fp = new Float32Array(N * 3), fs = new Float32Array(N * 2); const homes = [[-20, 18, 11], [21, -8, 9], [-22, -20, 8], [-22, -4, 8], [5, 24, 7], [28, 16, 6], [0, -16, 8]];
  for (let i = 0; i < N; i++) { const h = homes[i % homes.length], a = Math.random() * 6.28, r = Math.sqrt(Math.random()) * h[2]; fp.set([h[0] + Math.cos(a) * r, .4 + Math.random() * 1.8, h[1] + Math.sin(a) * r], i * 3); fs.set([Math.random() * 6.28, .5 + Math.random()], i * 2); }
  const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.BufferAttribute(fp, 3)); fg.setAttribute('seed', new THREE.BufferAttribute(fs, 2));
  const flies = new THREE.Points(fg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...U, px: { value: 1 } }, vertexShader: 'attribute vec2 seed; uniform float time; uniform float px; varying float a; void main(){ vec3 p=position; float t=time*seed.y*.4+seed.x; p+=vec3(sin(t*1.3),sin(t*2.1)*.35,cos(t)); a=pow(max(0.,sin(time*seed.y+seed.x*3.)),3.); vec4 v=viewMatrix*vec4(p,1.); gl_Position=projectionMatrix*v; gl_PointSize=clamp(px*26./-v.z,1.5,14.); }', fragmentShader: 'varying float a; void main(){ float d=length(gl_PointCoord-.5); gl_FragColor=vec4(vec3(.85,1.,.45)*a*smoothstep(.5,.05,d),1.); }' })); flies.frustumCulled = false; root.add(flies);
  const LN = 46, lp = new Float32Array(LN * 3), ls = new Float32Array(LN * 2), trees = G.props.filter(p => p.p === 'appletree' || p.p === 'oak'); for (let i = 0; i < LN; i++) { const t = trees[i % trees.length]; lp.set([t.x + (Math.random() - .5) * 4, 3, t.z + (Math.random() - .5) * 4], i * 3); ls.set([Math.random() * 9, .5 + Math.random()], i * 2); }
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.BufferAttribute(lp, 3)); lg.setAttribute('seed', new THREE.BufferAttribute(ls, 2));
  const falling = new THREE.Points(lg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { ...U, px: flies.material.uniforms.px }, vertexShader: 'attribute vec2 seed; uniform float time; uniform float px; varying float r; varying float a; void main(){ vec3 p=position; float t=fract((time*.09*seed.y+seed.x)); p.y=3.*(1.-t); p.x+=sin(t*18.+seed.x)*.5+t*1.2; p.z+=cos(t*13.+seed.x)*.4; r=t*30.+seed.x; a=step(p.y,2.9)*smoothstep(0.,.05,1.-t); vec4 v=viewMatrix*vec4(p,1.); gl_Position=projectionMatrix*v; gl_PointSize=clamp(px*34./-v.z,1.,20.); }', fragmentShader: 'varying float r; varying float a; void main(){ vec2 q=gl_PointCoord-.5; q=mat2(cos(r),-sin(r),sin(r),cos(r))*q; if(abs(q.y)>.17*(1.-abs(q.x)*2.)||a<.5) discard; gl_FragColor=vec4(vec3(.42,.30,.14)*(.7+.5*sin(r*2.)),1.); }' })); falling.frustumCulled = false; root.add(falling);
  return {
    root, dyn, T, sky, home: 0,
    shut(m) { G.rails.forEach((r, i) => { rails[i].visible = !!(r.mask & m); }); },
    update(t, cam, px) {
      U.time.value = t; sky.position.copy(cam.position); flies.material.uniforms.px.value = px;
      for (const s of lamps) { const f = 1 + .07 * Math.sin(t * 7 + s.userData.k) + .05 * Math.sin(t * 13.3 + s.userData.k * 2); s.scale.setScalar(s.userData.b * f); }
      glow.material.opacity = this.home * (.62 + .12 * Math.sin(t * 2.2)); glow.visible = this.home > .01;
      if (dyn.swing) dyn.swing.rotation.x = Math.sin(t * 1.15) * .1 + Math.sin(t * .31) * .05;
    },
  };
}
