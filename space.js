/* The whole site is one piece of space. A fixed canvas sits behind every section and
   the page's scroll position is the camera's path: dive into the galaxy, hold on the
   constellation of works, drift past each work, then pull all the way back out. */
import * as THREE from 'three';
import { EffectComposer } from './lib/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from './lib/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from './lib/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from './lib/jsm/postprocessing/OutputPass.js';

const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
const isMobile = () => innerWidth < 760;
const canvas = document.getElementById('space');
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }); }
catch (e) { document.documentElement.classList.add('no-gl'); document.body.classList.add('ready'); throw e; }
renderer.setClearColor(0x020205, 1);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NoToneMapping;

const scene = new THREE.Scene();
const FOV = 50;
const camera = new THREE.PerspectiveCamera(FOV, innerWidth / innerHeight, 0.1, 600);
const MAX_DIST = 230;        // the furthest the camera ever is from the galaxy plane
const GZ = -170;             // the galaxy plane
const CORE = [0.478, 0.679]; // the bright bulge, in image uv (from the top)

/* ---------- the galaxy ---------- */
const loader = new THREE.TextureLoader();
const gTex = loader.load('img/galaxy.jpg', () => { loaded.galaxy = true; });
gTex.colorSpace = THREE.SRGBColorSpace; gTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
const dTex = loader.load('img/depth.jpg');
const loaded = { galaxy: false };
const gUniforms = {
  map: { value: gTex }, depth: { value: dTex }, mouse: { value: new THREE.Vector2() },
  dim: { value: 0 }, warp: { value: 0 }, time: { value: 0 }, intro: { value: 0 },
  mpx: { value: new THREE.Vector2(-9999, -9999) }, shock: { value: new THREE.Vector3(0, 0, 99) }, res: { value: new THREE.Vector2(1, 1) },
};
const galaxy = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 1, 1), new THREE.ShaderMaterial({
  uniforms: gUniforms,
  vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
  fragmentShader: `
    uniform sampler2D map, depth; uniform vec2 mouse, mpx, res; uniform vec3 shock; uniform float dim, warp, time, intro; varying vec2 vUv;
    void main(){
      // brighter nebula reads as nearer: shift it more with the pointer, for depth
      float d = texture2D(depth, vUv).r;
      vec2 uv = vUv + mouse * (d - 0.45) * 0.018;
      // a click sends a ripple through the dust
      vec2 dv = gl_FragCoord.xy - shock.xy; float dl = length(dv) + 1e-3;
      float band = exp(-pow((dl - shock.z * res.y * 1.05) / (res.y * 0.06), 2.0)) * exp(-shock.z * 1.4);
      uv += dv / dl * band * 0.012;
      // a faint breathing of the dust lanes
      uv += vec2(sin(vUv.y*9.0+time*.15), cos(vUv.x*7.0+time*.12)) * 0.0009;
      // chromatic split grows with speed
      vec2 c = uv - 0.5; float ca = warp * 0.006;
      vec3 col = vec3(texture2D(map, uv + c*ca).r, texture2D(map, uv).g, texture2D(map, uv - c*ca).b);
      // compress the highlights so the bulge glows instead of clipping
      col = 1.0 - exp(-col * 1.35);
      // grade: the photo leans magenta and salmon; turn the nebulae cool, thin the colour,
      // cool the shadows and keep only a pale warmth in the brightest dust
      float mag = max(0.0, min(col.r, col.b) - col.g);
      col += vec3(-0.95, 0.12, 0.3) * mag;
      float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(l), col, 0.5);
      col *= mix(vec3(0.62, 0.76, 1.16), vec3(1.03, 1.0, 0.95), smoothstep(0.05, 0.72, l));
      col = pow(max(col, 0.0), vec3(1.28));
      // the pointer carries a faint light
      float md = length(gl_FragCoord.xy - mpx) / res.y;
      col *= 1.0 + 0.42 * exp(-md * md * 22.0);
      col += vec3(0.55, 0.7, 1.0) * band * 0.16;
      float vig = smoothstep(1.15, 0.25, length((vUv-0.5)*vec2(1.0,1.25)));
      col *= mix(1.0, vig, 0.55);
      col *= (1.0 - dim) * intro;
      gl_FragColor = vec4(col, 1.0);
      #include <colorspace_fragment>
    }`,
  depthWrite: false,
}));
galaxy.position.z = GZ;
scene.add(galaxy);
function sizeGalaxy() {
  const halfH = MAX_DIST * Math.tan(FOV * Math.PI / 360) * 1.14, halfW = halfH * camera.aspect;
  let w = halfW * 2, h = w / 0.8;
  if (h < halfH * 2) { h = halfH * 2; w = h * 0.8; }
  galaxy.scale.set(w, h, 1);
  // place the bulge a little below the centre of the first view
  galaxy.position.x = (0.5 - CORE[0]) * w * 0.6;
  galaxy.position.y = (CORE[1] - 0.5) * h * 0.55;
}

/* ---------- stars: instanced quads that stretch into streaks with speed ---------- */
const N = isMobile() ? 1800 : 4200;
const quad = new THREE.PlaneGeometry(2, 2);
const geo = new THREE.InstancedBufferGeometry();
geo.index = quad.index; geo.attributes.position = quad.attributes.position;
const off = new Float32Array(N * 3), size = new Float32Array(N), seed = new Float32Array(N), col = new Float32Array(N * 3);
const palette = [[1, 1, 1], [0.75, 0.85, 1], [1, 0.9, 0.74], [0.86, 0.92, 1], [0.8, 0.9, 1]];
for (let i = 0; i < N; i++) {
  const z = -165 + Math.random() * 215;
  const spread = 26 + Math.abs(z - 40) * 0.62;
  off[i * 3] = (Math.random() * 2 - 1) * spread * 1.9;
  off[i * 3 + 1] = (Math.random() * 2 - 1) * spread;
  off[i * 3 + 2] = z;
  const r = Math.random();
  size[i] = r < 0.012 ? 3.4 + Math.random() * 2.5 : r < 0.12 ? 1.6 + Math.random() : 0.7 + Math.random() * 0.8;
  seed[i] = Math.random() * 100;
  const p = palette[(Math.random() * palette.length) | 0];
  col[i * 3] = p[0]; col[i * 3 + 1] = p[1]; col[i * 3 + 2] = p[2];
}
geo.setAttribute('off', new THREE.InstancedBufferAttribute(off, 3));
geo.setAttribute('size', new THREE.InstancedBufferAttribute(size, 1));
geo.setAttribute('seed', new THREE.InstancedBufferAttribute(seed, 1));
geo.setAttribute('col', new THREE.InstancedBufferAttribute(col, 3));
geo.instanceCount = N;
const sUniforms = { speed: { value: 0 }, time: { value: 0 }, res: { value: new THREE.Vector2(1, 1) }, pr: { value: 1 }, alpha: { value: 0 },
  mpx: { value: new THREE.Vector2(-9999, -9999) }, shock: { value: new THREE.Vector3(0, 0, 99) } };
const stars = new THREE.Mesh(geo, new THREE.ShaderMaterial({
  uniforms: sUniforms,
  vertexShader: `
    attribute vec3 off; attribute float size, seed; attribute vec3 col;
    uniform float speed, time, pr; uniform vec2 res, mpx; uniform vec3 shock;
    varying vec2 vQ; varying vec3 vCol; varying float vA, vLen;
    void main(){
      vec4 mv = modelViewMatrix * vec4(off, 1.0);
      float depth = -mv.z;
      vec4 clip = projectionMatrix * mv;
      vec2 ndc = clip.xy / clip.w;
      vec2 sp = ndc * res * 0.5;                       // screen pixels from centre
      float rlen = length(sp) + 1e-3;
      vec2 dir = sp / rlen, per = vec2(-dir.y, dir.x);
      float px = clamp(size * 90.0 / depth, 0.8, 9.0) * pr;
      float streak = abs(speed) * rlen * 0.09 / max(depth, 4.0) * 60.0 * pr;
      float L = px + streak;
      vec2 o = dir * position.x * L + per * position.y * px;
      // the pointer is a small gravity well that parts the stars; a click is a shock wave
      vec2 dm = sp - mpx; float dd = length(dm) + 1e-3; float R = 150.0 * pr;
      float g = exp(-dd * dd / (R * R));
      vec2 dsv = sp - shock.xy; float ds = length(dsv) + 1e-3;
      float band = exp(-pow((ds - shock.z * res.y * 1.05) / (80.0 * pr), 2.0)) * exp(-shock.z * 1.3);
      vec2 push = dm / dd * g * 52.0 * pr + dsv / ds * band * 150.0 * pr;
      clip.xy += (o + push) / (res * 0.5) * clip.w;
      gl_Position = clip;
      vQ = position.xy; vCol = col; vLen = px / L;
      float tw = 0.75 + 0.25 * sin(time * (1.2 + fract(seed) * 2.5) + seed);
      float near = smoothstep(1.5, 10.0, depth) * smoothstep(240.0, 120.0, depth);
      vA = tw * near * (0.55 + 0.45 * clamp(size / 2.0, 0.0, 1.0)) * mix(1.0, 0.38, clamp(streak / 30.0, 0.0, 1.0)) * mix(1.0, 0.35, smoothstep(140.0, 0.0, rlen) * clamp(streak / 20.0, 0.0, 1.0));
      vA *= 1.0 + g * 1.8 + band * 3.0;
    }`,
  fragmentShader: `
    uniform float alpha; varying vec2 vQ; varying vec3 vCol; varying float vA, vLen;
    void main(){
      float a = exp(-dot(vQ * vec2(1.0, 1.0), vQ * vec2(1.0, 1.0)) * 3.2);
      // streaks fade towards their tail
      a *= mix(1.0, smoothstep(-1.0, 0.6, vQ.x), 1.0 - vLen);
      gl_FragColor = vec4(vCol * a * vA * alpha * 1.4, 1.0);
      #include <colorspace_fragment>
    }`,
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
}));
stars.frustumCulled = false;
scene.add(stars);

/* ---------- the constellation of works ---------- */
const NODES = [
  { id: 'nogada', p: [-26, 10, -118] },
  { id: 'seochon', p: [-14, -2, -114], cp: true },
  { id: 'archijob', p: [-3, 13, -120] },
  { id: 'lumen', p: [8, 3, -116] },
  { id: 'fastline', p: [19, 12, -112], cp: true },
  { id: 'utd', p: [29, -2, -119] },
];
const glowTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.12, 'rgba(255,255,255,.85)'); gr.addColorStop(.35, 'rgba(255,255,255,.18)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
})();
const nodeGroup = new THREE.Group(); scene.add(nodeGroup);
NODES.forEach(n => {
  const m = new THREE.SpriteMaterial({ map: glowTex, color: n.cp ? 0xff6a4a : 0xdfe8ff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 });
  const s = new THREE.Sprite(m); s.position.set(...n.p); s.scale.setScalar(n.cp ? 4.2 : 3.2);
  n.sprite = s; nodeGroup.add(s);
});

/* ---------- post: bloom ---------- */
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.4, 0.45, 0.8);
composer.addPass(bloom);
composer.addPass(new OutputPass());

/* ---------- camera path keyed to the page ---------- */
const $ = s => document.querySelector(s);
const lines = $('#lines'), labels = [...document.querySelectorAll('.star-label')];
let keys = [];
function buildKeys() {
  const top = el => el.getBoundingClientRect().top + scrollY;
  const H = innerHeight;
  const hero = $('#hero'), idx = $('#index'), contact = $('#contact');
  const heroEnd = top(hero) + hero.offsetHeight - H;
  const k = [
    { y: 0, z: 48, x: 0, y0: 0, roll: 0, dim: 0.05, nodes: 0 },
    { y: heroEnd * .92, z: -48, x: 2, y0: -3, roll: -9, dim: .2, nodes: 0 },
    { y: top(idx) + H * .05, z: -62, x: 0, y0: 1, roll: -4, dim: .5, nodes: 1 },
    { y: top(idx) + idx.offsetHeight - H, z: -66, x: 0, y0: 1, roll: -2, dim: .52, nodes: 1 },
  ];
  document.querySelectorAll('[data-cam]').forEach(sec => {
    const n0 = NODES.find(n => n.id === sec.dataset.cam), q = n0.sprite.position, n = { p: [q.x, q.y, q.z], id: n0.id };
    k.push({ y: top(sec) - H * .2, z: -84, x: n.p[0] * .55, y0: n.p[1] * .55, roll: n.p[0] * .12, dim: .62, nodes: .55, focus: n.id });
    k.push({ y: top(sec) + sec.offsetHeight - H * .8, z: -88, x: n.p[0] * .5, y0: n.p[1] * .5, roll: n.p[0] * .1, dim: .66, nodes: .55, focus: n.id });
  });
  k.push({ y: top(contact) - H * .3, z: -40, x: 0, y0: 0, roll: 0, dim: .45, nodes: .2 });
  k.push({ y: top(contact) + contact.offsetHeight - H, z: 58, x: 0, y0: -2, roll: 0, dim: .28, nodes: 0 });
  keys = k.sort((a, b) => a.y - b.y);
}
const sm = t => t * t * (3 - 2 * t);
function camAt(y) {
  if (y <= keys[0].y) return { ...keys[0] };
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i], b = keys[i + 1];
    if (y <= b.y) {
      const t = sm((y - a.y) / Math.max(1, b.y - a.y));
      const L = (p, q) => p + (q - p) * t;
      return { z: L(a.z, b.z), x: L(a.x, b.x), y0: L(a.y0, b.y0), roll: L(a.roll, b.roll), dim: L(a.dim, b.dim), nodes: L(a.nodes, b.nodes), focus: t < .5 ? a.focus : b.focus };
    }
  }
  return { ...keys[keys.length - 1] };
}

/* ---------- loop ---------- */
let introT0 = null;
let rawX = -9999, rawY = -9999, pmx = -9999, pmy = -9999, shockX = 0, shockY = 0, shockT = -1e6;
let cur = null, mx = 0, my = 0, smx = 0, smy = 0, lastZ = 0, speed = 0, t0 = performance.now(), lastT = 0;
const v = new THREE.Vector3();
function resize() {
  const pr = Math.min(devicePixelRatio || 1, isMobile() ? 1.5 : 1.6);
  renderer.setPixelRatio(pr); renderer.setSize(innerWidth, innerHeight, false);
  composer.setPixelRatio(pr); composer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  sUniforms.res.value.set(innerWidth * pr, innerHeight * pr); sUniforms.pr.value = pr; gUniforms.res.value.set(innerWidth * pr, innerHeight * pr);
  bloom.strength = isMobile() ? 0.32 : 0.4;
  // on a tall screen the constellation stands up instead of lying across
  const a = camera.aspect, kx = Math.min(1, a / 1.55), ky = a < 1 ? 1.9 : 1;
  NODES.forEach(n => n.sprite.position.set(n.p[0] * kx, n.p[1] * (a < 1 ? 1.35 : ky), n.p[2]));
  sizeGalaxy(); buildKeys();
}
function frame(now) {
  requestAnimationFrame(frame);
  const time = (now - t0) / 1000;
  const dt = Math.min(0.1, lastT ? (now - lastT) / 1000 : 1 / 60); lastT = now;
  const damp = r => 1 - Math.exp(-r * dt);   // the same feel at any frame rate
  if (introT0 != null && !loaded.galaxy) introT0 = now;   // hold the reveal until the sky has loaded
  const it = introT0 == null ? 0 : (now - introT0) / 1000;
  const intro = RM ? 1 : sm(Math.min(1, Math.max(0, (it - 0.05) / 2.0)));
  const target = camAt(scrollY);
  if (!cur) cur = { ...target };
  const k = RM ? 1 : damp(4.2);
  for (const p of ['z', 'x', 'y0', 'roll', 'dim', 'nodes']) cur[p] += (target[p] - cur[p]) * k;
  smx += (mx - smx) * damp(2.4); smy += (my - smy) * damp(2.4);

  // the intro: we start a little further back and glide in
  const introZ = (1 - intro) * 70;
  camera.position.set(cur.x + smx * 2.2, cur.y0 - smy * 1.4, cur.z + introZ);
  camera.rotation.set(-smy * 0.025, -smx * 0.035, cur.roll * Math.PI / 180);
  const dz = camera.position.z - lastZ; lastZ = camera.position.z;
  speed += (Math.max(-3.2, Math.min(3.2, dz / (dt * 60))) - speed) * damp(12);

  gUniforms.mouse.value.set(smx, -smy);
  gUniforms.dim.value = cur.dim;
  gUniforms.warp.value = Math.min(1, Math.abs(speed) / 2.5);
  gUniforms.time.value = time;
  gUniforms.intro.value = loaded.galaxy ? intro : 0;
  sUniforms.speed.value = speed;
  sUniforms.time.value = time;
  sUniforms.alpha.value = RM ? 1 : sm(Math.min(1, it / 1.2));
  // pointer and shock wave, in the two coordinate systems the shaders use
  const pr = renderer.getPixelRatio();
  pmx += (rawX - pmx) * damp(10); pmy += (rawY - pmy) * damp(10);
  const on = rawX > -1e3;
  sUniforms.mpx.value.set(on ? (pmx - innerWidth / 2) * pr : -9999, on ? (innerHeight / 2 - pmy) * pr : -9999);
  gUniforms.mpx.value.set(on ? pmx * pr : -9999, on ? (innerHeight - pmy) * pr : -9999);
  const st = (now - shockT) / 1000;
  sUniforms.shock.value.set((shockX - innerWidth / 2) * pr, (innerHeight / 2 - shockY) * pr, st);
  gUniforms.shock.value.set(shockX * pr, (innerHeight - shockY) * pr, st);

  // constellation: node glow, and the DOM lines and labels on top
  const vis = cur.nodes;
  const W = innerWidth, H = innerHeight;
  const pts = NODES.map(n => {
    v.copy(n.sprite.position).project(camera);
    return [(v.x * .5 + .5) * W, (-v.y * .5 + .5) * H, v.z < 1];
  });
  NODES.forEach((n, i) => {
    const f = cur.focus === n.id ? 1 : 0;
    n.h = (n.h || 0) + ((window.__hoverNode === i ? 1 : 0) - (n.h || 0)) * damp(9);
    n.sprite.material.opacity = vis * (0.75 + 0.25 * Math.sin(time * 2 + i)) * (1 + f * 0.6 + n.h * 0.9);
    n.sprite.scale.setScalar((n.cp ? 4.2 : 3.2) * (1 + f * 0.5 + n.h * 1.1 + 0.06 * Math.sin(time * 1.3 + i)));
    const L = labels[i];
    if (L) { L.style.transform = `translate(${pts[i][0].toFixed(1)}px,${pts[i][1].toFixed(1)}px)`; L.style.opacity = sm(Math.min(1, Math.max(0, (vis - .82) / .18))).toFixed(2); L.style.pointerEvents = vis > .9 ? 'auto' : 'none'; }
  });
  if (lines) {
    const draw = window.__drawProgress ? window.__drawProgress() : 1;
    const segs = lines.querySelectorAll('line');
    segs.forEach((ln, i) => {
      const a = pts[+ln.dataset.a], b = pts[+ln.dataset.b];
      ln.setAttribute('x1', a[0]); ln.setAttribute('y1', a[1]); ln.setAttribute('x2', b[0]); ln.setAttribute('y2', b[1]);
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const p = Math.max(0, Math.min(1, draw * segs.length - i));
      ln.style.strokeDasharray = len; ln.style.strokeDashoffset = (len * (1 - p)).toFixed(1);
    });
    lines.style.opacity = vis.toFixed(2);
  }
  composer.render();
}
addEventListener('resize', resize);
addEventListener('pointermove', e => {
  mx = e.clientX / innerWidth * 2 - 1; my = e.clientY / innerHeight * 2 - 1;
  if (e.pointerType === 'mouse') { if (rawX < -1e3) { pmx = e.clientX; pmy = e.clientY; } rawX = e.clientX; rawY = e.clientY; }
}, { passive: true });
document.documentElement.addEventListener('pointerleave', () => { rawX = rawY = -9999; });
function shockAt(x, y) {
  if (RM) return; shockX = x; shockY = y; shockT = performance.now();
  // a DOM ring as well, so the click always answers even where the GPU is slow
  const r = document.createElement('i'); r.className = 'shock'; r.style.left = x + 'px'; r.style.top = y + 'px';
  document.body.appendChild(r); setTimeout(() => r.remove(), 1400);
}
addEventListener('pointerdown', e => {
  if (e.button !== 0 || e.target.closest('a,button,input,select,textarea,label,.glass,.card,[data-noshock]')) return;
  shockAt(e.clientX, e.clientY);
}, { passive: true });
addEventListener('load', buildKeys);
resize();
requestAnimationFrame(frame);
function begin() { if (introT0 != null) return; introT0 = performance.now(); document.body.classList.add('ready'); }
window.__space = { buildKeys, shockAt, begin };
if (!window.__introPending) begin();
