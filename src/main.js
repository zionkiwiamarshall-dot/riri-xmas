import * as THREE from 'three';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const body = document.body;

let seed = 25122026;
const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const gauss = () => (rnd() + rnd() + rnd() + rnd() - 2) * 0.9;

/* ---------- state ---------- */
const state = { bloom: 0, holding: false, auto: false, phase: 'start', opened: new Set(), swarm: 0, starLit: 0 };

/* ---------- music: Silent Night (1818) on a small synthesised kalimba ---------- */
const music = (() => {
  let ctx, master, wet, timer, next = 0, step = 0, on = true;
  const N = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const hz = n => 261.63 * 2 ** ((N[n[0]] + 12 * ((+n[1]) - 4)) / 12);
  const verse = 'G4 1.5,A4 .5,G4 1,E4 3,G4 1.5,A4 .5,G4 1,E4 3,D5 2,D5 1,B4 3,C5 2,C5 1,G4 3,A4 2,A4 1,C5 1.5,B4 .5,A4 1,G4 1.5,A4 .5,G4 1,E4 3,A4 2,A4 1,C5 1.5,B4 .5,A4 1,G4 1.5,A4 .5,G4 1,E4 3,D5 2,D5 1,F5 1.5,D5 .5,B4 1,C5 3,E5 3,C5 1.5,G4 .5,E4 1,G4 1.5,F4 .5,D4 1,C4 6';
  const chords = 'CCCCGGCCFFCCFFCCGGCCCGCC';
  const tones = { C: ['C3', 'G3', 'E4'], G: ['G2', 'D3', 'B3'], F: ['F2', 'C3', 'A3'] };
  const beat = 0.62, events = [];
  let at = 0;
  verse.split(',').forEach(x => { const [n, d] = x.split(' '); events.push([at, n, .3]); at += +d; });
  [...chords].forEach((c, b) => tones[c].forEach((n, i) => events.push([b * 3 + i, n, .13])));
  events.sort((a, b) => a[0] - b[0]);
  const length = 72 * beat;
  function pluck(f, when, vol) {
    for (const [m, v, d] of [[1, 1, 2.2], [2, .22, .9], [5.4, .09, .16]]) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = f * m;
      g.gain.setValueAtTime(0, when);
      g.gain.linearRampToValueAtTime(vol * v, when + .006);
      g.gain.exponentialRampToValueAtTime(.0001, when + d);
      o.connect(g); g.connect(master); g.connect(wet);
      o.start(when); o.stop(when + d + .05);
    }
  }
  function init() {
    if (ctx) { ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    ctx = new AC(); master = ctx.createGain(); master.gain.value = on ? .7 : 0; master.connect(ctx.destination);
    wet = ctx.createDelay(1); wet.delayTime.value = .31;
    const fb = ctx.createGain(); fb.gain.value = .34; const lp = ctx.createBiquadFilter(); lp.frequency.value = 1900;
    wet.connect(lp); lp.connect(fb); fb.connect(wet); fb.connect(master);
    ctx.resume();
  }
  return {
    init,
    play() {
      if (!ctx || timer) return; next = ctx.currentTime + .4;
      timer = setInterval(() => {
        if (next < ctx.currentTime - 1) { next = ctx.currentTime + .1; step = 0; }
        while (next + events[step][0] * beat < ctx.currentTime + .4) {
          const [b, n, v] = events[step]; pluck(hz(n), Math.max(ctx.currentTime, next + b * beat), v);
          if (++step === events.length) { step = 0; next += length; }
        }
      }, 120);
    },
    note(i, v = .18) { if (ctx) pluck(hz(['C4', 'D4', 'E4', 'G4', 'A4', 'C5', 'D5', 'E5', 'G5', 'A5'][clamp(i, 0, 9)]), ctx.currentTime, v); },
    run() { [0, 2, 3, 5, 7, 8].forEach((n, i) => setTimeout(() => this.note(n, .16), i * 85)); },
    toggle() { on = !on; if (master) master.gain.setTargetAtTime(on ? .7 : 0, ctx.currentTime, .08); return on; },
    hush(h) { if (ctx) h ? ctx.suspend() : ctx.resume(); }
  };
})();
document.addEventListener('visibilitychange', () => music.hush(document.hidden));

/* ---------- 3D scene ---------- */
const R = 2.4;                                   // canopy radius
const domeY = r => 2.95 + 1.75 * Math.sqrt(Math.max(0, 1 - (r / (R + .05)) ** 2));
const hang = [[-1.95, 1.95, .7], [-1.25, 1.2, 1.1], [-.5, 2.0, 1.5], [.5, 1.15, 1.5], [1.2, 2.0, 1.1], [1.95, 1.4, .7]];
let gl = null;

function buildScene() {
  const canvas = $('#scene');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  const scene = new THREE.Scene();
  const FOV = 35, camera = new THREE.PerspectiveCamera(FOV, 1, .1, 200);
  const tree = new THREE.Group(); scene.add(tree);
  const U = { t: { value: 0 }, bloom: { value: 0 }, scale: { value: 1 }, swarm: { value: 0 }, storm: { value: 0 } };

  /* sky */
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(90, 32, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms: U,
    vertexShader: 'varying vec3 d;void main(){d=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec3 d;uniform float bloom;
      void main(){float h=d.y;vec3 top=vec3(.012,.085,.12),mid=vec3(.03,.24,.26),low=vec3(.93,.50,.22);
      vec3 c=mix(mid,top,smoothstep(.0,.38,h));float g=exp(-max(h+.02,0.)*13.);
      c=mix(c,low,g*mix(.78,.5,bloom));c+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.9,78.2)))*43758.5)-.5)/255.;
      gl_FragColor=vec4(c,1.);}`
  })));

  /* shared glowing-dot material */
  const glow = (vertex, extra = {}) => new THREE.ShaderMaterial({
    uniforms: { ...U, ...extra }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute float size;attribute float seed;attribute vec3 tint;uniform float t,scale,bloom,swarm;varying vec3 c;varying float a;${vertex}`,
    fragmentShader: 'varying vec3 c;varying float a;void main(){float r=length(gl_PointCoord-.5)*2.;if(r>1.)discard;float core=smoothstep(.3,.08,r);float halo=pow(1.-r,2.6);gl_FragColor=vec4(mix(c,vec3(1.,.97,.88),core)*(core+halo*.62)*a,1.);}'
  });
  const points = (arr, mat, parent = scene, extra = {}) => {
    const g = new THREE.BufferGeometry(), n = arr.length;
    const p = new Float32Array(n * 3), s = new Float32Array(n), e = new Float32Array(n), c = new Float32Array(n * 3);
    arr.forEach((q, i) => { p.set(q.p, i * 3); s[i] = q.s; e[i] = q.e ?? rnd(); c.set(q.c || [1, 1, 1], i * 3); });
    g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('size', new THREE.BufferAttribute(s, 1));
    g.setAttribute('seed', new THREE.BufferAttribute(e, 1)); g.setAttribute('tint', new THREE.BufferAttribute(c, 3));
    for (const k in extra) g.setAttribute(k, new THREE.BufferAttribute(extra[k], 3));
    const m = new THREE.Points(g, mat); m.frustumCulled = false; parent.add(m); return m;
  };

  /* stars */
  const stars = [];
  for (let i = 0; i < 500; i++) { const a = rnd() * 6.283, y = .1 + rnd() * .85, r = Math.sqrt(1 - y * y); stars.push({ p: [Math.cos(a) * r * 80, y * 80, Math.sin(a) * r * 80], s: .25 + rnd() ** 4 * .9, c: [.75, .92, 1] }); }
  points(stars, glow('void main(){vec4 m=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*m;gl_PointSize=size*scale/-m.z;c=tint;a=.45+.4*sin(t*(.6+seed*1.6)+seed*40.);}'));

  /* hills and ground */
  const hill = (rad, h, col, k) => {
    const v = [], ix = [], n = 160;
    for (let i = 0; i <= n; i++) { const a = i / n * 6.2832, y = h * (.55 + .28 * Math.sin(a * 5 + k) + .17 * Math.sin(a * 13 + k * 2)); v.push(Math.cos(a) * rad, -3, Math.sin(a) * rad, Math.cos(a) * rad, y, Math.sin(a) * rad); if (i < n) { const j = i * 2; ix.push(j, j + 1, j + 2, j + 1, j + 3, j + 2); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setIndex(ix);
    scene.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide })));
  };
  hill(60, 4.2, '#0f4a47', 1); hill(40, 2.0, '#0a3532', 4);
  scene.add(new THREE.Mesh(new THREE.CircleGeometry(45, 48).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    uniforms: U, vertexShader: 'varying vec2 q;void main(){q=position.xz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: 'varying vec2 q;uniform float bloom;void main(){float r=length(q);vec3 c=mix(vec3(.03,.15,.13),vec3(.03,.18,.165),smoothstep(3.,30.,r));c+=vec3(.62,.27,.08)*exp(-r*r*.12)*bloom*.8;gl_FragColor=vec4(c,1.);}'
  })));

  /* branches: trunk, five limbs, sub-limbs to the canopy */
  const V = (x, y, z) => new THREE.Vector3(x, y, z), tips = [], bp = [], bn = [], bi = [];
  function limb(a, b, c, r0, r1, n = 8) {
    const curve = new THREE.QuadraticBezierCurve3(a, b, c), sides = r0 > .07 ? 9 : 5, base = bp.length / 3;
    for (let i = 0; i <= n; i++) {
      const u = i / n, p = curve.getPoint(u), tan = curve.getTangent(u), s = V(1, .01, .2).cross(tan).normalize(), w = tan.clone().cross(s), r = r0 + (r1 - r0) * u;
      for (let j = 0; j < sides; j++) { const q = j / sides * 6.2832, d = s.clone().multiplyScalar(Math.cos(q)).addScaledVector(w, Math.sin(q)); bp.push(p.x + d.x * r, p.y + d.y * r, p.z + d.z * r); bn.push(d.x, d.y, d.z); if (i < n) { const A = base + i * sides + j, B = base + i * sides + (j + 1) % sides; bi.push(A, B, A + sides, B, B + sides, A + sides); } }
    }
    return curve;
  }
  const fork = V(.08, 1.45, 0);
  limb(V(-.1, -.1, 0), V(.16, .7, .05), fork, .3, .19, 10);
  for (let i = 0; i < 5; i++) { const a = i / 5 * 6.28 + .3; limb(V(Math.cos(a) * .52, -.06, Math.sin(a) * .52), V(Math.cos(a) * .2, .08, Math.sin(a) * .2), V(0, .55, 0), .07, .12, 6); }
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * 6.283 + .35, r = i === 5 ? .5 : 1.15 + rnd() * .2, end = V(Math.cos(a) * r, domeY(r) - .75, Math.sin(a) * r);
    const main = limb(fork, V(Math.cos(a) * r * .55, 2.05, Math.sin(a) * r * .55), end, .135, .055, 9);
    for (let k = 0; k < 6; k++) {
      const from = main.getPoint(.5 + k * .1), a2 = a + (k - 2.5) * .24 + gauss() * .1, r2 = Math.min(R * .93, .5 + (k % 3) * .75 + rnd() * .4), to = V(Math.cos(a2) * r2, domeY(r2) - .3, Math.sin(a2) * r2);
      const sub = limb(from, from.clone().lerp(to, .5).add(V(0, -.12, 0)), to, .042, .016, 6);
      for (let m = 0; m < 3; m++) { const f = sub.getPoint(.45 + m * .25), t2 = to.clone().add(V(gauss() * .5, .1 + rnd() * .22, gauss() * .5)); limb(f, f.clone().lerp(t2, .5).add(V(0, .06, 0)), t2, .014, .006, 3); tips.push(t2); }
    }
  }
  const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.Float32BufferAttribute(bp, 3)); bg.setAttribute('normal', new THREE.Float32BufferAttribute(bn, 3)); bg.setIndex(bi);
  tree.add(new THREE.Mesh(bg, new THREE.ShaderMaterial({
    uniforms: U, side: THREE.DoubleSide,
    vertexShader: 'varying vec3 n,p;void main(){n=normalMatrix*normal;p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: 'varying vec3 n,p;uniform float bloom;void main(){vec3 m=normalize(n);float rim=pow(1.-abs(m.z),2.);float side=.5+.5*m.x;vec3 c=vec3(.085,.075,.07)+vec3(.55,.30,.16)*rim*.45+vec3(.20,.12,.08)*side;c+=vec3(.55,.22,.08)*bloom*(.25+.4*side)*smoothstep(3.4,.2,p.y);gl_FragColor=vec4(c,1.);}'
  })));

  /* blossom and leaf */
  const petals = [], pal = [[.93, .13, .07], [.98, .27, .08], [.80, .06, .08], [1, .42, .12]], leaf = [[.10, .42, .29], [.06, .33, .25]];
  const count = innerWidth < 700 ? 11000 : 16000;
  for (let i = 0; i < count; i++) {
    let p;
    if (i % 5 < 3) { const q = tips[(rnd() * tips.length) | 0]; p = [q.x + gauss() * .42, q.y + gauss() * .2, q.z + gauss() * .42]; }
    else { const r = R * Math.sqrt(rnd()) * .99, a = rnd() * 6.283; p = [Math.cos(a) * r, domeY(r) - rnd() ** 2 * .45 + .07 * Math.sin(a * 9 + r * 6), Math.sin(a) * r]; }
    const green = rnd() < .13, c = (green ? leaf[(rnd() * 2) | 0] : pal[Math.min(3, (rnd() ** 1.3 * 4) | 0)]);
    petals.push({ p, s: (green ? .13 : .15) + rnd() * .09, c, e: green ? -rnd() : rnd() });
  }
  points(petals, new THREE.ShaderMaterial({
    uniforms: U,
    vertexShader: `attribute float size,seed;attribute vec3 tint;uniform float t,scale,bloom;varying vec3 c;varying float k;
      void main(){vec3 p=position;float d=length(p-vec3(0.,1.6,0.))/3.6;float s=abs(seed);
      float g=smoothstep(0.,.22,bloom*1.25-d*.85-s*.12);
      p.x+=sin(t*.9+p.y*1.7+s*3.)*.022;p.y+=sin(t*1.3+p.x*2.+s*6.)*.014;
      vec3 n=normalize((p-vec3(0.,2.9,0.))*vec3(1.,1.5,1.));vec3 vn=normalMatrix*n;
      float key=clamp(dot(vn,normalize(vec3(-.45,.75,.5))),0.,1.);float under=clamp(-n.y*.8+.35,0.,1.)*smoothstep(3.9,2.7,p.y);
      c=tint*(.30+.85*key)+tint*vec3(1.,.62,.35)*under*.5;k=seed;
      vec4 m=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*m;gl_PointSize=g*size*scale/-m.z;if(g<.01)gl_Position=vec4(2.,2.,2.,1.);}`,
    fragmentShader: `varying vec3 c;varying float k;void main(){vec2 q=gl_PointCoord-.5;float a=abs(k)*40.,r=length(q)*2.,th=atan(q.y,q.x)+a;
      if(k<0.){float l=length(vec2(q.x*cos(a)-q.y*sin(a),(q.x*sin(a)+q.y*cos(a))*2.3))*2.;if(l>1.)discard;gl_FragColor=vec4(c*(1.1-l*.4),1.);return;}
      float e=.52+.46*abs(cos(th*2.5));if(r>e)discard;vec3 z=c*(.72+.5*r/e);z=mix(vec3(1.,.78,.30)*(.35+c.r*.7),z,smoothstep(.1,.2,r));gl_FragColor=vec4(z,1.);}`
  }), tree);

  /* petals drifting down, and the carpet they leave */
  const fall = [], carpet = [];
  for (let i = 0; i < 260; i++) { const r = Math.sqrt(rnd()) * 3.6, a = rnd() * 6.283; fall.push({ p: [Math.cos(a) * r, 0, Math.sin(a) * r], s: .1 + rnd() * .07, c: pal[(rnd() * 4) | 0] }); }
  for (let i = 0; i < 1300; i++) { const r = Math.abs(gauss()) * 1.9 + .25, a = rnd() * 6.283; carpet.push({ p: [Math.cos(a) * r, .02, Math.sin(a) * r], s: .07 + rnd() * .06, c: pal[(rnd() * 4) | 0] }); }
  const petalFrag = 'varying vec3 c;varying float k;void main(){vec2 q=gl_PointCoord-.5;float s=sin(k),o=cos(k);q=vec2(q.x*o-q.y*s,(q.x*s+q.y*o)*1.8);if(length(q)>.5)discard;gl_FragColor=vec4(c*(.7+q.x*.5),1.);}';
  points(fall, new THREE.ShaderMaterial({ uniforms: U, fragmentShader: petalFrag, vertexShader: `attribute float size,seed;attribute vec3 tint;uniform float t,scale,bloom,storm;varying vec3 c;varying float k;
    void main(){float on=step(seed,bloom*(.32+storm*.68))*smoothstep(.55,1.,bloom);float H=4.2+storm*3.5;float y=H-mod(t*(.32+seed*.3)+seed*97.,H);vec3 p=position;p.y=y;p.x+=sin(t*.8+seed*50.+y)*.35;p.z+=cos(t*.6+seed*30.+y)*.35;c=tint*.95;k=t*(1.+seed)+seed*9.;vec4 m=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*m;gl_PointSize=on*size*scale/-m.z;if(on<.5)gl_Position=vec4(2.,2.,2.,1.);}` }));
  points(carpet, new THREE.ShaderMaterial({ uniforms: U, fragmentShader: petalFrag, vertexShader: `attribute float size,seed;attribute vec3 tint;uniform float scale,bloom;varying vec3 c;varying float k;
    void main(){float g=smoothstep(seed*.5+.45,seed*.5+.5,bloom);c=tint*(.35+.4*exp(-dot(position.xz,position.xz)*.14));k=seed*9.;vec4 m=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*m;gl_PointSize=size*scale/-m.z;if(g<.5)gl_Position=vec4(2.,2.,2.,1.);}` }));

  /* fairy lights */
  const L = [], warm = [[1, .72, .3], [1, .62, .22], [1, .82, .45]];
  for (let g = 0; g < 9; g++) for (let i = 0; i < 26; i++) { const u = i / 25, r = R * 1.02 * Math.sin(u * 1.5), a = g / 9 * 6.283 + u * 1.5; L.push({ p: [Math.cos(a) * r, domeY(Math.min(r, R)) + .1 - .1 * Math.sin(u * 25), Math.sin(a) * r], s: .24, c: warm[i % 3] }); }
  for (let i = 0; i < 46; i++) { const u = i / 45, a = u * 26; const r = .3 - u * .07; L.push({ p: [Math.cos(a) * r + .1 * u - .04, .12 + u * 1.35, Math.sin(a) * r], s: .2, c: warm[i % 3] }); }
  for (let s = 0; s < 22; s++) { const a = s / 22 * 6.283 + .14, n = 3 + ((s * 7) % 4); for (let i = 0; i < n; i++) L.push({ p: [Math.cos(a) * R * .96, 2.86 - i * .17, Math.sin(a) * R * .96], s: .17, c: warm[(i + s) % 3] }); }
  points(L, glow('void main(){float d=length(position-vec3(0.,1.2,0.))/4.;float on=smoothstep(0.,.08,bloom*1.15-d*.9-.12);vec4 m=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*m;gl_PointSize=size*1.5*scale/-m.z;c=tint;a=on*(.62+.38*sin(t*(1.+seed*2.)+seed*60.));}'), tree);

  /* fireflies */
  const F = []; for (let i = 0; i < 36; i++) F.push({ p: [(rnd() - .5) * 8, .3 + rnd() * 2.4, (rnd() - .5) * 5], s: .13, c: [.85, 1, .45] });
  points(F, glow('void main(){vec3 p=position+vec3(sin(t*.4+seed*50.),sin(t*.6+seed*20.)*.4,cos(t*.35+seed*70.))*.6;vec4 m=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*m;gl_PointSize=size*scale/-m.z;c=tint;a=pow(max(0.,sin(t*.9+seed*90.)),3.)*.8;}'));

  /* glow sprites */
  const cv = document.createElement('canvas'); cv.width = cv.height = 128; const x = cv.getContext('2d'), gr = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (let i = 0; i <= 10; i++) gr.addColorStop(i / 10, `rgba(255,${190 - i * 6},${105 - i * 6},${(.85 * (1 - i / 10) ** 2.6).toFixed(3)})`); x.fillStyle = gr; x.fillRect(0, 0, 128, 128);
  const haloTex = new THREE.CanvasTexture(cv); haloTex.colorSpace = THREE.SRGBColorSpace;
  const halo = s => { const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); m.scale.setScalar(s); return m; };

  /* baubles */
  const ball = new THREE.ShaderMaterial({
    uniforms: { lit: { value: 0 }, col: { value: new THREE.Color() } },
    vertexShader: 'varying vec3 n,v;void main(){n=normalMatrix*normal;vec4 m=modelViewMatrix*vec4(position,1.);v=-m.xyz;gl_Position=projectionMatrix*m;}',
    fragmentShader: `varying vec3 n,v;uniform float lit;uniform vec3 col;void main(){vec3 N=normalize(n),I=normalize(v),r=reflect(-I,N);float f=pow(1.-max(dot(N,I),0.),2.5);
      vec3 env=mix(vec3(.95,.5,.2),vec3(.05,.3,.33),smoothstep(-.35,.5,r.y));env=mix(env,vec3(.12,.07,.05),smoothstep(-.1,-.75,r.y));
      float s=pow(max(dot(r,normalize(vec3(-.5,.7,.6))),0.),50.)+.5*pow(max(dot(r,normalize(vec3(.7,.1,.6))),0.),90.);
      vec3 c=col*(.35+.75*max(dot(N,normalize(vec3(-.4,.7,.6))),0.))+env*(.22+.6*f)+vec3(1.,.93,.8)*s;
      c=mix(c,vec3(1.,.80,.42)*(1.12-.45*f)+vec3(1.)*s,lit);gl_FragColor=vec4(c,1.);}`
  });
  const cols = ['#0c8f70', '#e0a021', '#0c8f70', '#e0a021', '#0c8f70', '#e0a021'];
  const baubles = hang.map(([bx, by, bz], i) => {
    const g = new THREE.Group(), topY = domeY(Math.hypot(bx, bz)) - .12, len = topY - by; g.position.set(bx, topY, bz);
    const mat = ball.clone(); mat.uniforms.col.value = new THREE.Color(cols[i]).convertLinearToSRGB();
    const s = new THREE.Mesh(new THREE.SphereGeometry(.27, 32, 24), mat); s.position.y = -len;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(.07, .08, .08, 12), new THREE.MeshBasicMaterial({ color: '#d9a441' })); cap.position.y = -len + .29;
    const thread = new THREE.Mesh(new THREE.CylinderGeometry(.008, .008, len - .3, 4), new THREE.MeshBasicMaterial({ color: '#c99a4a' })); thread.position.y = -(len - .3) / 2;
    const h = halo(1.5); h.position.y = -len; g.add(s, cap, thread, h); g.scale.setScalar(.001); tree.add(g);
    return { g, s, h, mat, lit: 0, in: 0 };
  });

  /* star */
  const sh = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = i / 10 * 6.2832 + Math.PI / 2, r = i % 2 ? .15 : .36; sh[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); }
  const starMat = new THREE.ShaderMaterial({ uniforms: { lit: { value: 0 } }, vertexShader: 'varying vec3 n;void main(){n=normalMatrix*normal;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec3 n;uniform float lit;void main(){float l=.45+.55*max(dot(normalize(n),normalize(vec3(-.4,.6,.7))),0.);gl_FragColor=vec4(mix(vec3(.62,.43,.16)*l,vec3(1.,.86,.5)*(.55+.55*l),lit),1.);}' });
  const star = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: .04, bevelEnabled: true, bevelSize: .03, bevelThickness: .07, bevelSegments: 1 }).center(), starMat);
  star.position.set(0, 5.12, 0); tree.add(star); const starHalo = halo(3.4); starHalo.position.copy(star.position); tree.add(starHalo);

  /* swarm of lights that spells her name */
  function makeSwarm() {
    const c = document.createElement('canvas'); c.width = 640; c.height = 300; const k = c.getContext('2d', { willReadFrequently: true });
    k.font = '230px Caprasimo, Georgia, serif'; k.textAlign = 'center'; k.textBaseline = 'middle'; k.fillText(body.dataset.name || 'Riri', 320, 160, 620);
    const d = k.getImageData(0, 0, 640, 300).data, ok = []; for (let y = 0; y < 300; y += 2) for (let q = 0; q < 640; q += 2) if (d[(y * 640 + q) * 4 + 3] > 128) ok.push([q, y]);
    const n = 1900, arr = [], to = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { const r = R * Math.sqrt(rnd()), a = rnd() * 6.283; arr.push({ p: [Math.cos(a) * r, domeY(r), Math.sin(a) * r], s: .1 + rnd() * .07, c: i % 4 ? warm[i % 3] : [1, .32, .14] }); const q = ok[(rnd() * ok.length) | 0]; to.set([(q[0] - 320) / 640 * 5 + rnd() * .02, 7.15 - (q[1] - 150) / 640 * 5, .6 + rnd() * .15], i * 3); }
    points(arr, glow(`attribute vec3 goal;void main(){float u=clamp(swarm*1.7-seed*.7,0.,1.);float e=u*u*(3.-2.*u);vec3 p=mix(position,goal,e);float s=sin(e*3.1416);float an=seed*40.+e*7.;p+=vec3(cos(an),sin(an*1.3)*.6,sin(an))*s*1.1;p+=vec3(sin(t*1.4+seed*50.),cos(t*1.2+seed*80.),0.)*.012;vec4 m=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*m;gl_PointSize=size*1.5*scale/-m.z;c=tint;a=smoothstep(0.,.06,u)*mix(.8,.34+.24*sin(t*2.+seed*70.),e);}`), scene, { goal: to });
  }
  (document.fonts ? document.fonts.load('230px Caprasimo') : Promise.resolve()).then(makeSwarm, makeSwarm);

  /* wish lanterns */
  const lanterns = [];
  function lantern() {
    const g = new THREE.Group(), m = new THREE.Mesh(new THREE.CylinderGeometry(.2, .14, .42, 14, 1, true), new THREE.ShaderMaterial({ side: THREE.DoubleSide, vertexShader: 'varying float y;void main(){y=position.y;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying float y;void main(){gl_FragColor=vec4(mix(vec3(1.,.86,.5),vec3(.93,.36,.12),smoothstep(-.2,.25,y)),1.);}' }));
    g.add(m, halo(1.8)); g.position.set(1.1, 1.2, 2.4); scene.add(g); lanterns.push({ g, t: 0 });
  }

  /* camera */
  const views = { start: { y: 3.15, h: 3.5, w: 2.62, x: -2.3 }, tree: { y: 2.75, h: 3.05, w: 2.75, x: 0 }, sky: { y: 4.25, h: 4.7, w: 2.85, x: 0 } };
  const cam = { y: 3.15, d: 20, x: 0 }; let W = 1, H = 1, first = true;
  const tan = Math.tan(FOV * Math.PI / 360);
  function resize() {
    W = innerWidth; H = innerHeight; const dpr = Math.min(devicePixelRatio || 1, 2);
    renderer.setPixelRatio(dpr); renderer.setSize(W, H, false); camera.aspect = W / H; camera.updateProjectionMatrix(); U.scale.value = H * dpr / (2 * tan);
  }
  addEventListener('resize', resize); resize();

  /* drag to turn */
  let yaw = 0, vel = 0, drag = null, idle = 0;
  canvas.addEventListener('pointerdown', e => { drag = e.clientX; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', e => { if (drag !== null) { vel = (e.clientX - drag) * .007; yaw += vel; drag = e.clientX; idle = 0; } });
  ['pointerup', 'pointercancel'].forEach(n => canvas.addEventListener(n, () => drag = null));

  const tags = $$('.bauble'), starTag = $('#starBtn'), v = new THREE.Vector3();
  const pin = (el, obj, show) => { obj.getWorldPosition(v); v.project(camera); el.style.transform = `translate(${((v.x + 1) / 2 * W).toFixed(1)}px,${((1 - v.y) / 2 * H).toFixed(1)}px)`; el.hidden = !show; };

  let last = performance.now(), time = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(.05, (now - last) / 1000); last = now; if (document.hidden) return;
    time += calm ? dt * .15 : dt; tick(dt);
    U.t.value = time; U.bloom.value = state.bloom; U.swarm.value = state.swarm;
    U.storm.value += ((state.phase === 'finale' ? 1 : 0) - U.storm.value) * dt;
    const o = views[state.phase === 'start' ? 'start' : state.phase === 'finale' ? 'sky' : 'tree'], asp = W / H;
    const d = Math.max(o.h / tan, o.w / (tan * asp)), wide = asp > 1.15, k = first || calm ? 1 : 1 - Math.exp(-dt * 1.7); first = false;
    /* on tall screens sit the tree a little below centre so the words have the sky */
    const lift = asp < .8 && state.phase !== 'finale' ? .55 : 0;
    cam.y += (o.y + lift - cam.y) * k; cam.d += (d - cam.d) * k; cam.x += ((wide ? o.x : 0) - cam.x) * k;
    camera.position.set(cam.x, cam.y + (state.phase === 'finale' ? -1.6 : -.6), cam.d); camera.lookAt(cam.x, cam.y, 0);
    if (drag === null) { yaw += vel; vel *= .93; idle += dt; if (idle > 3) { yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw)); yaw *= 1 - dt * .9; } }
    tree.rotation.y = yaw + (calm ? 0 : Math.sin(time * .22) * .09);
    const live = state.phase === 'tree';
    baubles.forEach((b, i) => {
      b.in += ((state.bloom > .92 ? 1 : 0) - b.in) * dt * (2.2 + i * .25); b.g.scale.setScalar(Math.max(.001, b.in));
      b.g.rotation.z = calm ? 0 : Math.sin(time * 1.1 + i * 1.7) * .045; b.lit += ((state.opened.has(i) ? 1 : 0) - b.lit) * dt * 3; b.mat.uniforms.lit.value = b.lit;
      b.h.material.opacity = b.in * (b.lit * .85 + (1 - b.lit) * (.22 + .22 * Math.sin(time * 2.4 + i)));
      if (tags[i]) pin(tags[i], b.s, live && b.in > .6);
    });
    const all = state.opened.size >= hang.length ? 1 : 0; state.starLit += (all - state.starLit) * dt * 2; starMat.uniforms.lit.value = state.starLit;
    star.rotation.y = -tree.rotation.y + (calm ? 0 : Math.sin(time * .8) * .35); star.scale.setScalar(clamp(state.bloom * 5 - 4) * (1 + state.starLit * (.25 + .06 * Math.sin(time * 3))) + .001);
    starHalo.material.opacity = state.starLit * .9; pin(starTag, star, live && all);
    lanterns.forEach(l => { l.t += dt; const u = l.t; l.g.position.y = 1.2 + u * .55 + u * u * .012; l.g.position.x = 1.1 + Math.sin(u * .5) * .35 + u * .04; l.g.position.z = 2.4 - u * .35; l.g.visible = u < 60; });
    renderer.render(scene, camera);
  }
  requestAnimationFrame(frame);
  return { lantern };
}

/* ---------- the story ---------- */
const hold = $('#hold'), hint = $('#hint'), line = $('#hintText'); let lastNote = -1;
function tick(dt) {
  if (state.phase === 'start') {
    if (state.holding || state.auto) state.bloom = Math.min(1, state.bloom + dt / (calm ? .6 : 4.6));
    hold.style.setProperty('--p', state.bloom);
    const n = Math.floor(state.bloom * 10); if (n !== lastNote && state.bloom > 0) { lastNote = n; music.note(n); }
    if (state.bloom >= 1) bloomed();
  }
  if (state.phase === 'finale') state.swarm = Math.min(1, state.swarm + dt / (calm ? .5 : 4.5));
}
function setPhase(p) { state.phase = p; body.dataset.phase = p; }
function bloomed() { state.holding = false; setPhase('tree'); music.play(); progress(); }
function progress() {
  const n = state.opened.size, total = hang.length;
  line.textContent = n === 0 ? hint.dataset.first : n < total ? `${n} of ${total} opened. ${total - n === 1 ? 'One more.' : 'Keep going.'}` : hint.dataset.done;
}
const press = e => { if (e.type === 'keydown' && ![' ', 'Enter'].includes(e.key)) return; if (e.cancelable) e.preventDefault(); if (e.repeat) return; music.init(); state.holding = true; hold.classList.add('on'); };
const release = () => { state.holding = false; hold.classList.remove('on'); if (state.phase === 'start' && state.bloom > .03) $('#holdText').textContent = 'Keep holding'; };
hold.addEventListener('pointerdown', press); hold.addEventListener('keydown', press);
['pointerup', 'pointercancel', 'blur'].forEach(n => addEventListener(n, release)); hold.addEventListener('keyup', release);
hold.addEventListener('contextmenu', e => e.preventDefault());
/* screen readers send a bare click with no press */
hold.addEventListener('click', e => { if (e.detail === 0 && !e.pointerType) { music.init(); state.auto = true; } });

const show = d => { d.showModal ? d.showModal() : d.setAttribute('open', ''); d.scrollTop = 0; };
$$('.bauble').forEach((b, i) => b.addEventListener('click', () => { music.run(); show($('#gift' + (i + 1))); state.opened.add(i); b.classList.add('done'); progress(); if (i === 4) requestAnimationFrame(sweepSetup); if (!gl) $('#starBtn').hidden = state.opened.size < hang.length; }));
$$('dialog').forEach(d => {
  $$('.close', d).forEach(b => b.addEventListener('click', () => d.close()));
  d.addEventListener('click', e => { if (e.target === d) d.close(); });
});
$('#starBtn').addEventListener('click', () => { setPhase('finale'); music.run(); if (!gl) show($('#letter')); });
$('#read').addEventListener('click', () => show($('#letter')));
$('#back').addEventListener('click', () => { state.swarm = 0; setPhase('tree'); });
$('#sound').addEventListener('click', e => { const on = music.toggle(); e.currentTarget.setAttribute('aria-pressed', on); e.currentTarget.textContent = on ? 'Sound on' : 'Sound off'; });

/* gift 5: sweep the petals away */
let swept = false;
function sweepSetup() {
  const c = $('#petals'); if (swept || c.dataset.ready) return; c.dataset.ready = 1;
  const b = c.getBoundingClientRect(), w = c.offsetWidth, h = c.offsetHeight, k = Math.min(devicePixelRatio || 1, 2), x = c.getContext('2d', { willReadFrequently: true }); c.width = w * k; c.height = h * k; x.scale(k, k);
  x.fillStyle = '#b3160f'; x.fillRect(0, 0, w, h);
  const cs = ['#ee2a14', '#f9501a', '#c9140f', '#ff7424'];
  for (let i = 0; i < w * h / 90; i++) { const X = Math.random() * w, Y = Math.random() * h, s = 8 + Math.random() * 9, a = Math.random() * 6; x.fillStyle = cs[i % 4]; for (let p = 0; p < 5; p++) { const q = a + p * 1.2566; x.beginPath(); x.ellipse(X + Math.cos(q) * s * .5, Y + Math.sin(q) * s * .5, s * .55, s * .33, q, 0, 7); x.fill(); } x.fillStyle = '#ffc64d'; x.beginPath(); x.arc(X, Y, s * .16, 0, 7); x.fill(); }
  x.globalCompositeOperation = 'destination-out'; x.lineCap = 'round'; x.lineWidth = 54; let prev = null, moves = 0;
  const pos = e => { const r = c.getBoundingClientRect(); return [(e.clientX - r.left) * w / r.width, (e.clientY - r.top) * h / r.height]; };
  const rub = e => { if (!prev) return; const p = pos(e); x.beginPath(); x.moveTo(...prev); x.lineTo(p[0] + .1, p[1]); x.stroke(); prev = p; if (++moves % 12 === 0) { const d = x.getImageData(0, 0, c.width, c.height).data; let n = 0, t = 0; for (let i = 3; i < d.length; i += 160) { t++; if (d[i] < 40) n++; } if (n / t > .5) clear(); } };
  c.addEventListener('pointerdown', e => { c.setPointerCapture(e.pointerId); prev = pos(e); rub(e); }); c.addEventListener('pointermove', rub);
  ['pointerup', 'pointercancel'].forEach(n => c.addEventListener(n, () => prev = null));
}
function clear() { if (swept) return; swept = true; $('#petals').classList.add('gone'); $('#sweepAll').hidden = true; $('#voucher').removeAttribute('aria-hidden'); music.run(); }
$('#sweepAll').addEventListener('click', clear);

/* gift 6: the wish stays on her phone, it is never sent or stored */
$('#wishForm').addEventListener('submit', e => {
  e.preventDefault(); const f = $('#wish'); if (!f.value.trim()) { f.focus(); return; }
  f.value = ''; $('#gift6').close(); music.run(); if (gl) gl.lantern(); line.textContent = 'There it goes. Watch it rise.'; setTimeout(progress, 7000);
});

/* ---------- start ---------- */
setPhase('start');
try { gl = buildScene(); } catch (err) { console.warn('3D unavailable, showing the simple version', err); body.classList.add('flat'); $$('.bauble').forEach(b => b.hidden = false); state.bloom = 1; setPhase('tree'); progress(); }
