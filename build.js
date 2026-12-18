/* 서촌 시즌하우스 — the concept mass building itself in starlight, one task at a time.
   Scrolling through the section runs the 614-day schedule: each piece of the building
   appears on the day its task in the real schedule starts, flashes red if the task is on
   the critical path (gold if not), then settles into cool white. Drag to turn it.
   The mass is a concept model at the project's scale (B1 + 5F), not the actual drawings. */
import * as THREE from 'three';

const wrap = document.getElementById('build');
const canvas = document.getElementById('bld');
if (wrap && canvas) init();

function init() {
  const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const TASKS = window.__SEO_TASKS || [];
  const T = Object.fromEntries(TASKS.map(t => [t[0], { s: t[3], d: t[2], cp: !!t[4], name: t[1] }]));
  const span = id => T[id] ? [T[id].s, T[id].s + T[id].d] : [0, 1];
  const isCp = id => !!(T[id] && T[id].cp);
  const END = 614;

  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' }); }
  catch (e) { wrap.classList.add('no-gl'); return; }
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1, 0.5, 400);

  /* ---------- geometry: every line carries the day it appears ---------- */
  const L = { p: [], rd: [], kind: [] };   // kind: 0 cool, 1 critical (red flash), 2 gold (non-critical / wood)
  const P = { p: [], rd: [], kind: [], sz: [] };
  const F = [];                            // faces: {geo, rd, kind, glow}
  const seg = (a, b, ra, rb, kind, pts) => {
    L.p.push(...a, ...b); L.rd.push(ra, rb); L.kind.push(kind, kind);
    if (pts) { P.p.push(...a, ...b); P.rd.push(ra, rb); P.kind.push(kind, kind); P.sz.push(pts, pts); }
  };
  // spread n items over a task's duration
  const over = (id, n, k, lag = 0) => { const [a, b] = span(id); return a + (b - a) * (n <= 1 ? 0 : k / (n - 1)) * 0.92 + lag; };
  const kindOf = id => isCp(id) ? 1 : 2;

  const W = 24, D = 15, X0 = -W / 2, Z0 = -D / 2, B = -6, FH = 4.5, NF = 5, ROOF = FH * NF;
  const GX = [0, 8, 16, 24].map(x => X0 + x), GZ = [0, 7.5, 15].map(z => Z0 + z);
  const lvl = f => f * FH;   // f = 0 is the ground slab, 5 is the roof

  // perimeter walk helper: points every `step` around a rectangle at height y
  const ring = (x0, z0, x1, z1, step) => {
    const out = [], edges = [[x0, z0, x1, z0], [x1, z0, x1, z1], [x1, z1, x0, z1], [x0, z1, x0, z0]];
    edges.forEach(([ax, az, bx, bz]) => { const len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(len / step)); for (let i = 0; i < n; i++) out.push([ax + (bx - ax) * i / n, az + (bz - az) * i / n]); });
    return out;
  };
  const rect = (x0, z0, x1, z1, y, id, kind, pts, k0 = 0, n = 1) => {
    const c = [[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]];
    for (let i = 0; i < 4; i++) { const r = over(id, n, k0) + i * 0.6; seg(c[i], c[(i + 1) % 4], r, r + 0.6, kind, pts); }
  };

  // site: lot outline and a faint ground grid (always there)
  const ground = [];
  for (let x = -21; x <= 21; x += 3) ground.push(x, 0, -15, x, 0, 15);
  for (let z = -15; z <= 15; z += 3) ground.push(-21, 0, z, 21, 0, z);

  // C105 noise fence
  { const pts = ring(-15, -10.5, 15, 10.5, 3); pts.forEach(([x, z], i) => { const r = over('C105', pts.length, i); seg([x, 0, z], [x, 2.4, z], r, r + 1, 2, 0); });
    pts.forEach(([x, z], i) => { const [nx, nz] = pts[(i + 1) % pts.length], r = over('C105', pts.length, i) + 1; seg([x, 2.4, z], [nx, 2.4, nz], r, r + .5, 2, 0); }); }
  // C120 CIP piles, growing down around the footprint
  { const pts = ring(X0 - .8, Z0 - .8, X0 + W + .8, Z0 + D + .8, 1.25); pts.forEach(([x, z], i) => { const r = over('C120', pts.length, i); seg([x, 0, z], [x, B - 3, z], r, r + 3, kindOf('C120'), 1.2); }); }
  // C130 excavation: contour rings stepping down
  [-1.5, -3, -4.5, -6].forEach((y, i) => rect(X0 - .3, Z0 - .3, X0 + W + .3, Z0 + D + .3, y, 'C130', kindOf('C130'), 0, i, 4));
  // C170 mat foundation with its rebar grid
  { rect(X0, Z0, X0 + W, Z0 + D, B, 'C170', kindOf('C170'), 1);
    for (let x = X0 + 2; x < X0 + W; x += 2) { const r = over('C170', 12, (x - X0) / 2); seg([x, B, Z0], [x, B, Z0 + D], r, r + .5, 0, 0); }
    for (let z = Z0 + 2.5; z < Z0 + D; z += 2.5) { const r = over('C170', 6, (z - Z0) / 2.5); seg([X0, B, z], [X0 + W, B, z], r, r + .5, 0, 0); }
    F.push({ y: B, rd: span('C170')[1], kind: 0, op: .05 }); }
  // C200 B1 walls and columns, C210 ground slab
  { const pts = ring(X0, Z0, X0 + W, Z0 + D, 1.5); pts.forEach(([x, z], i) => { const r = over('C200', pts.length, i); seg([x, B, z], [x, 0, z], r, r + 2, kindOf('C200'), 0); });
    GX.forEach((x, i) => GZ.forEach((z, j) => { const r = over('C200', 12, i * 3 + j, 2); seg([x, B, z], [x, 0, z], r, r + 2, kindOf('C200'), 1.6); }));
    rect(X0, Z0, X0 + W, Z0 + D, 0, 'C210', kindOf('C210'), 1.4);
    GX.forEach((x, i) => { const r = over('C210', 4, i); seg([x, 0, Z0], [x, 0, Z0 + D], r, r + 1, kindOf('C210'), 0); });
    GZ.forEach((z, i) => { const r = over('C210', 3, i); seg([X0, 0, z], [X0 + W, 0, z], r, r + 1, kindOf('C210'), 0); });
    F.push({ y: 0, rd: span('C210')[1], kind: 0, op: .07 }); }
  // C240 / C250 steel: per floor the columns rise, then the beams close the frame
  for (let f = 1; f <= NF; f++) {
    const id = f <= 3 ? 'C240' : 'C250', [a, b] = span(id), n = f <= 3 ? 3 : 2, k = f <= 3 ? f - 1 : f - 4;
    const fa = a + (b - a) * k / n, fb = a + (b - a) * (k + 1) / n, y0 = lvl(f - 1), y1 = lvl(f);
    GX.forEach((x, i) => GZ.forEach((z, j) => { const r = fa + (fb - fa) * .5 * (i * 3 + j) / 11; seg([x, y0, z], [x, y1, z], r, r + 2, kindOf(id), 1.8); }));
    GX.forEach((x, i) => { const r = fa + (fb - fa) * (.55 + .2 * i / 3); seg([x, y1, Z0], [x, y1, Z0 + D], r, r + 1.2, kindOf(id), 1.2); });
    GZ.forEach((z, i) => { const r = fa + (fb - fa) * (.78 + .2 * i / 2); seg([X0, y1, z], [X0 + W, y1, z], r, r + 1.2, kindOf(id), 1.2); });
  }
  // C260 deck plates: hatching on each level, C270 slab concrete as faint faces
  for (let f = 1; f <= NF; f++) {
    const [a, b] = span('C260'), y = lvl(f), fa = a + (b - a) * (f - 1) / NF, fb = a + (b - a) * f / NF;
    for (let x = X0 + 1; x < X0 + W; x += 1) { const r = fa + (fb - fa) * (x - X0) / W; seg([x, y, Z0], [x, y, Z0 + D], r, r + .4, 0, 0); }
    const [ca, cb] = span('C270'); F.push({ y, rd: ca + (cb - ca) * f / NF, kind: 0, op: .07, floor: f });
  }
  // E150 freight elevator core
  { const ex0 = X0 + 18.5, ex1 = X0 + 22, ez0 = Z0 + 1, ez1 = Z0 + 4.5, [a, b] = span('E150');
    [[ex0, ez0], [ex1, ez0], [ex1, ez1], [ex0, ez1]].forEach(([x, z], i) => seg([x, B, z], [x, ROOF + 2.5, z], a + i * 2, b - 8 + i * 2, kindOf('E150'), 0));
    for (let f = 0; f <= NF; f++) rect(ex0, ez0, ex1, ez1, lvl(f), 'E150', kindOf('E150'), 0, f, NF + 1);
    rect(ex0, ez0, ex1, ez1, ROOF + 2.5, 'E150', kindOf('E150'), .8, NF, NF + 1); }
  // X100 curtain wall on the street side, timber louvres on the long side, floor by floor
  { const [a, b] = span('X100');
    for (let f = 1; f <= NF; f++) {
      const fa = a + (b - a) * (f - 1) / NF, fb = a + (b - a) * f / NF, y0 = lvl(f - 1), y1 = lvl(f);
      for (let x = X0; x <= X0 + W + .01; x += 1.5) { const r = fa + (fb - fa) * (x - X0) / W; seg([x, y0, Z0 + D], [x, y1, Z0 + D], r, r + 1.2, kindOf('X100'), 0); }
      const r0 = fa + (fb - fa) * .9; seg([X0, y1 - .02, Z0 + D], [X0 + W, y1 - .02, Z0 + D], r0, r0 + 1, kindOf('X100'), 0);
      for (let z = Z0; z <= Z0 + D + .01; z += .6) { const r = fa + (fb - fa) * (z - Z0) / D; seg([X0 + W, y0, z], [X0 + W, y1, z], r, r + 1, 2, 0); }
    } }
  // X120 / F160 roof: membrane outline, then the rooftop garden as a scatter of points
  { rect(X0 + .5, Z0 + .5, X0 + W - .5, Z0 + D - .5, ROOF + .15, 'X120', kindOf('X120'), 0);
    const [a, b] = span('F160'); let s = 7;
    const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 70; i++) { const x = X0 + 1.5 + rnd() * (W - 9), z = Z0 + 1.5 + rnd() * (D - 3), r = a + (b - a) * i / 70; P.p.push(x, ROOF + .3 + rnd() * .5, z); P.rd.push(r); P.kind.push(2); P.sz.push(.9 + rnd() * .8); } }
  // F170 street shop window on the ground floor
  F.push({ wall: 'front', y0: 0, y1: FH, rd: span('F170')[0], kind: 2, op: .16 });
  // T130 first season: each floor lights up as the pop-ups move in
  { const [a, b] = span('T130'); for (let f = 1; f <= NF; f++) F.push({ wall: 'floor', y0: lvl(f - 1), y1: lvl(f), rd: a + (b - a) * (f - 1) / NF, kind: 3, op: .12 }); }

  /* ---------- materials ---------- */
  const glowTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.2, 'rgba(255,255,255,.7)'); gr.addColorStop(.5, 'rgba(255,255,255,.12)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
  const U = { day: { value: 0 }, ghost: { value: 0 }, pr: { value: 1 }, tex: { value: glowTex }, time: { value: 0 } };
  const COMMON = `
    uniform float day, ghost, time; attribute float rd, kind; varying vec3 vC; varying float vA;
    vec3 base(float k){ return k > 1.5 ? vec3(1.0, .8, .55) : vec3(.72, .84, 1.0); }
    void light(){
      float on = smoothstep(rd - .8, rd + .8, day);
      float hot = on * (1.0 - smoothstep(0.0, 22.0, day - rd));
      vec3 flash = kind > .5 && kind < 1.5 ? vec3(1.0, .36, .24) : vec3(1.0, .78, .45);
      vC = mix(base(kind), flash, hot);
      vA = max(on * (.5 + .5 * hot), ghost * .5);
      if (on < .01) vC = vec3(.5, .65, 1.0);
    }`;
  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(L.p, 3));
  lineGeo.setAttribute('rd', new THREE.Float32BufferAttribute(L.rd, 1));
  lineGeo.setAttribute('kind', new THREE.Float32BufferAttribute(L.kind, 1));
  const lines = new THREE.LineSegments(lineGeo, new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: COMMON + `void main(){ light(); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `varying vec3 vC; varying float vA; void main(){ gl_FragColor = vec4(vC * vA, vA); }` }));
  scene.add(lines);

  const ptGeo = new THREE.BufferGeometry();
  ptGeo.setAttribute('position', new THREE.Float32BufferAttribute(P.p, 3));
  ptGeo.setAttribute('rd', new THREE.Float32BufferAttribute(P.rd, 1));
  ptGeo.setAttribute('kind', new THREE.Float32BufferAttribute(P.kind, 1));
  ptGeo.setAttribute('sz', new THREE.Float32BufferAttribute(P.sz, 1));
  const points = new THREE.Points(ptGeo, new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: COMMON + `uniform float pr; attribute float sz; void main(){ light(); vec4 mv = modelViewMatrix * vec4(position, 1.0);
      float hot = smoothstep(rd - .8, rd + .8, day) * (1.0 - smoothstep(0.0, 22.0, day - rd));
      gl_PointSize = sz * (130.0 / -mv.z) * pr * (1.0 + hot * 1.6) * (.85 + .15 * sin(time * 2.0 + rd));
      vA *= step(.01, smoothstep(rd - .8, rd + .8, day)); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform sampler2D tex; varying vec3 vC; varying float vA; void main(){ float a = texture2D(tex, gl_PointCoord).r; gl_FragColor = vec4(vC * a * vA, a * vA); }` }));
  scene.add(points);

  const gGeo = new THREE.BufferGeometry(); gGeo.setAttribute('position', new THREE.Float32BufferAttribute(ground, 3));
  const groundM = new THREE.LineBasicMaterial({ color: 0x9fb4ff, transparent: true, opacity: .07, depthWrite: false });
  scene.add(new THREE.LineSegments(gGeo, groundM));

  // faces: slabs and glowing floors
  const faces = F.map(fc => {
    let geo;
    if (fc.wall === 'front') { geo = new THREE.PlaneGeometry(W, fc.y1 - fc.y0); geo.translate(0, (fc.y0 + fc.y1) / 2, Z0 + D + .05); }
    else if (fc.wall === 'floor') { geo = new THREE.BoxGeometry(W - .4, fc.y1 - fc.y0 - .4, D - .4); geo.translate(0, (fc.y0 + fc.y1) / 2, 0); }
    else { geo = new THREE.PlaneGeometry(W, D); geo.rotateX(-Math.PI / 2); geo.translate(0, fc.y, 0); }
    const col = fc.kind === 3 ? 0xffb070 : fc.kind === 2 ? 0xffd9a0 : 0xbcd0ff;
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0, depthWrite: false, side: fc.wall === 'floor' ? THREE.FrontSide : THREE.DoubleSide, blending: THREE.AdditiveBlending }));
    scene.add(m); return { m, ...fc };
  });

  /* ---------- HUD ---------- */
  const $ = s => wrap.querySelector(s);
  const hudDay = $('.b-day b'), hudPh = $('.b-ph'), hudTasks = $('.b-tasks'), strip = $('.b-strip'), stage = $('.b-stage');
  const GN = { P: '기획', D: '설계·인허가', C: '토목·골조', X: '외장', E: '설비', F: '마감', T: '준공·운영' };
  // the mini schedule under the model: every task as a hairline, critical in red
  { const rows = TASKS.length; let s = '';
    TASKS.forEach((t, i) => { s += `<rect x="${t[3] / END * 1000}" y="${i * 40 / rows}" width="${Math.max(1.5, t[2] / END * 1000)}" height="${Math.max(.6, 40 / rows - .25)}" fill="${t[4] ? '#FF5A3C' : 'rgba(220,232,255,.45)'}"/>`; });
    strip.innerHTML = `<svg viewBox="0 0 1000 40" preserveAspectRatio="none">${s}<rect class="done" x="0" y="0" width="0" height="40" fill="rgba(2,2,8,.55)"/><line class="cur" x1="0" x2="0" y1="-2" y2="42" stroke="#fff" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>`; }
  const stripDone = strip.querySelector('.done'), stripCur = strip.querySelector('.cur');
  let lastHud = -1;
  function hud(day) {
    const d = Math.min(END, Math.round(day)); if (d === lastHud) return; lastHud = d;
    hudDay.textContent = d;
    const act = TASKS.filter(t => d >= t[3] && d < t[3] + t[2]);
    const g0 = act.length ? act[0][0][0] : (d >= END ? 'T' : 'P');
    hudPh.textContent = d >= END ? '준공 · 첫 시즌 개장' : d < 40 ? '기획 — 현장은 아직 비어 있습니다' : d < 195 ? '설계·인허가 — 도면 속에만 있는 건물' : GN[g0];
    hudTasks.innerHTML = act.slice(0, 4).map(t => `<li class="${t[4] ? 'cp' : ''}"><i></i>${t[1]}<span>${t[3]}–${t[3] + t[2]}일</span></li>`).join('') + (act.length > 4 ? `<li class="more">외 ${act.length - 4}개 동시 진행</li>` : '');
    const x = Math.min(1000, d / END * 1000); stripDone.setAttribute('x', x); stripDone.setAttribute('width', 1000 - x); stripCur.setAttribute('x1', x); stripCur.setAttribute('x2', x);
    if (window.__seoCursor) window.__seoCursor(d);
  }

  /* ---------- view: scroll runs the schedule, drag turns the model ---------- */
  let az = -0.75, el = 0.42, vaz = 0, drag = null, scrub = null, day = 0, shown = false, last = 0;
  const dayFromScroll = () => {
    const r = wrap.getBoundingClientRect(), vh = innerHeight;
    const p = Math.max(0, Math.min(1, (vh * 0.08 - r.top) / Math.max(1, r.height - vh * 0.86)));
    // pre-construction (195 days) gets a quarter of the scroll; the build gets the rest
    return p < .22 ? p / .22 * 195 : 195 + (p - .22) / .78 * (END - 195 + 6);
  };
  addEventListener('scroll', () => { scrub = null; }, { passive: true });
  stage.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY, az, el }; stage.setPointerCapture(e.pointerId); stage.classList.add('grab'); });
  stage.addEventListener('pointermove', e => { if (!drag) return; const dx = (e.clientX - drag.x) / stage.clientWidth, dy = (e.clientY - drag.y) / stage.clientHeight;
    const naz = drag.az - dx * 4.2; vaz = (naz - az) * 20; az = naz; el = Math.max(.08, Math.min(1.1, drag.el + dy * 1.8)); });
  const up = () => { drag = null; stage.classList.remove('grab'); };
  stage.addEventListener('pointerup', up); stage.addEventListener('pointercancel', up);
  const scrubAt = e => { const r = strip.getBoundingClientRect(); scrub = Math.max(0, Math.min(END, (e.clientX - r.left) / r.width * END)); };
  strip.addEventListener('pointerdown', e => { strip.setPointerCapture(e.pointerId); scrubAt(e); strip.onpointermove = scrubAt; });
  strip.addEventListener('pointerup', () => { strip.onpointermove = null; });

  function size() {
    const w = stage.clientWidth, h = stage.clientHeight, pr = Math.min(devicePixelRatio || 1, 1.5);
    renderer.setPixelRatio(pr); renderer.setSize(w, h, false); U.pr.value = pr;
    camera.aspect = w / h; camera.fov = w / h < 1 ? 46 : 34; camera.updateProjectionMatrix();
  }
  new ResizeObserver(size).observe(stage); size();
  new IntersectionObserver(es => { shown = es[0].isIntersecting; }, { rootMargin: '100px' }).observe(wrap);

  function frame(now) {
    requestAnimationFrame(frame);
    if (!shown) { last = now; return; }
    const dt = Math.min(.1, last ? (now - last) / 1000 : 1 / 60); last = now;
    const target = scrub != null ? scrub : dayFromScroll();
    day += (target - day) * (RM ? 1 : 1 - Math.exp(-dt * 7));
    if (!drag) { vaz *= Math.exp(-dt * 2.5); az += (vaz + (RM ? 0 : -0.06)) * dt; }
    U.day.value = day; U.time.value = now / 1000;
    U.ghost.value = Math.min(1, Math.max(0, (day - 40) / 105));       // the design appears as a ghost before construction
    groundM.opacity = .05 + .05 * Math.min(1, day / 195);
    faces.forEach(f => {
      const on = Math.min(1, Math.max(0, (day - f.rd) / 6));
      f.m.material.opacity = on * f.op * (f.kind === 3 ? .75 + .25 * Math.sin(now / 700 + f.y0) : 1);
    });
    // camera: start wide on the empty site, come in as the building rises
    const k = Math.min(1, day / END), R = 84 - 12 * k, cy = 4 + 5.5 * k;
    camera.position.set(Math.sin(az) * Math.cos(el) * R, cy + Math.sin(el) * R, Math.cos(az) * Math.cos(el) * R);
    camera.lookAt(0, cy - 2, 0);
    hud(day);
    renderer.render(scene, camera);
  }
  requestAnimationFrame(frame);
}
