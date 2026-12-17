// Builds the full 3D environment for a track: sky, lights, road, curbs, walls,
// pit lane, start gantry, terrain blended into the road, themed scenery and weather.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { THEMES, PHYS } from './config.js';
import { clamp, smoothstep, mulberry, makeNoise, hashStr } from './utils.js';

const T = THREE;
let envTex = null;

function tex(w, h, fn, repeat = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d'), w, h);
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = T.RepeatWrapping; }
  t.anisotropy = 8;
  return t;
}
const hex = n => '#' + n.toString(16).padStart(6, '0');
function speckle(x, w, h, base, amt, n = 9000, size = 2) {
  x.fillStyle = base; x.fillRect(0, 0, w, h);
  for (let i = 0; i < n; i++) {
    const v = (Math.random() - .5) * amt; x.fillStyle = v > 0 ? `rgba(255,255,255,${v})` : `rgba(0,0,0,${-v})`;
    x.fillRect(Math.random() * w, Math.random() * h, size * Math.random() + .5, size * Math.random() + .5);
  }
}

export function getEnvMap(renderer) {
  if (envTex) return envTex;
  const pm = new T.PMREMGenerator(renderer);
  envTex = pm.fromScene(new RoomEnvironment(), .04).texture;
  pm.dispose();
  return envTex;
}

export function buildWorld(track, opts) {
  const { renderer, quality = 'high', weather = 'clear' } = opts;
  const th = THEMES[track.def.theme];
  const night = weather === 'night' || (weather === 'auto' && th.night) || th.night;
  const rain = weather === 'rain' && !th.space;
  const snow = (weather === 'snow' && !th.space) || (weather === 'auto' && track.def.theme === 'arctic');
  const Q = quality === 'high' ? 1 : quality === 'medium' ? .6 : .35;
  const rng = mulberry(hashStr(track.def.id));
  const noise = makeNoise(hashStr(track.def.id) + 7);
  const scene = new T.Scene();
  const group = new T.Group(); scene.add(group);
  const anim = [];
  const W = track.w, N = track.N, S = PHYS.SHOULDER;
  const { xs, ys, zs, rx, rz } = track;

  scene.environment = getEnvMap(renderer);
  scene.environmentIntensity = night ? .25 : .6;

  // ── sky ──
  let [skyTop, skyMid, skyBot] = th.sky.map(c => new T.Color(c));
  if (night && !th.night) { skyTop = new T.Color('#030716'); skyMid = new T.Color('#0f1838'); skyBot = new T.Color('#27325a'); }
  if (rain) { const g = new T.Color('#5d6670'); skyTop.lerp(g, .75); skyMid.lerp(g, .7); skyBot.lerp(new T.Color('#8a9298'), .7); }
  const sunDir = new T.Vector3(.5, night ? .35 : .55, .3).normalize();
  const skyMat = new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: skyTop }, mid: { value: skyMid }, bot: { value: skyBot }, sun: { value: sunDir }, night: { value: night ? 1 : 0 }, clouds: { value: th.space ? 0 : rain ? .4 : 1 }, sunCol: { value: new T.Color(night ? 0xdfe6ff : th.sun) } },
    vertexShader: 'varying vec3 vP;void main(){vP=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_Position.z=gl_Position.w;}',
    fragmentShader: `uniform vec3 top,mid,bot,sun,sunCol;uniform float night,clouds;varying vec3 vP;
      float h(vec3 p){return fract(sin(dot(p,vec3(12.9898,78.233,45.164)))*43758.5453);}
      float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(vec3(i,0.)),h(vec3(i+vec2(1,0),0.)),f.x),mix(h(vec3(i+vec2(0,1),0.)),h(vec3(i+1.,0.)),f.x),f.y);}
      void main(){float y=vP.y;vec3 c=y>0.?mix(mid,top,pow(clamp(y,0.,1.),.6)):mix(mid,bot,clamp(-y*4.,0.,1.));
      c=mix(c,bot,smoothstep(.25,-.02,y)*.6);
      if(night<.5&&y>.0){vec2 p=vP.xz/(y+.15)*1.3;float n=0.,a=.55;for(int i=0;i<5;i++){n+=a*vn(p);p=mat2(1.6,1.2,-1.2,1.6)*p+3.1;a*=.5;}
        float cl=smoothstep(.5,.78,n)*smoothstep(.02,.3,y);c=mix(c,mix(vec3(1.),sunCol,.15),cl*.55*clouds);}
      float d=max(dot(vP,sun),0.);c+=sunCol*(pow(d,800.)*(night>.5?1.2:3.)+pow(d,12.)*(night>.5?.05:.25));
      if(night>.5){vec3 q=floor(vP*260.);float s=h(q);c+=vec3(step(.9965,s)*smoothstep(.0,.3,y)*(.6+.4*sin(s*900.)));}
      gl_FragColor=vec4(c,1.);}`,
  });
  const sky = new T.Mesh(new T.SphereGeometry(4000, 32, 16), skyMat); sky.renderOrder = -10; sky.frustumCulled = false; scene.add(sky);

  const fogCol = night ? new T.Color(th.night ? th.fog : 0x0d1430) : rain ? new T.Color(0x7d858c) : new T.Color(th.fog);
  scene.fog = th.space ? new T.Fog(fogCol, 300, 2600) : new T.Fog(fogCol, night ? 120 : rain ? 90 : 220, night ? 900 : rain ? 700 : 1700);
  scene.background = fogCol;

  // ── lights ──
  const hemi = new T.HemisphereLight(th.hemi[0], th.hemi[1], th.space ? .4 : night ? .35 : rain ? .9 : 1.15); scene.add(hemi);
  const sun = new T.DirectionalLight(th.space ? th.sun : night ? 0x9aa8ff : th.sun, th.space ? 1.7 : night ? .45 : rain ? 1.1 : 2.4);
  sun.position.copy(sunDir).multiplyScalar(150);
  sun.castShadow = quality !== 'low';
  const sm = quality === 'high' ? 2048 : 1024;
  sun.shadow.mapSize.set(sm, sm);
  Object.assign(sun.shadow.camera, { left: -70, right: 70, top: 70, bottom: -70, near: 10, far: 400 });
  sun.shadow.bias = -.0005; sun.shadow.normalBias = .04;
  scene.add(sun, sun.target);

  // ── road textures ──
  const roadTex = tex(256, 512, (x, w, h) => {
    if (th.gravel) {
      speckle(x, w, h, hex(th.road), .35, 14000, 2.5);
      x.fillStyle = 'rgba(40,25,10,.25)'; x.fillRect(w * .22, 0, w * .12, h); x.fillRect(w * .66, 0, w * .12, h);
    } else {
      speckle(x, w, h, hex(th.road), .14, 16000, 1.6);
      x.fillStyle = '#f2f2f2'; x.fillRect(w * .025, 0, w * .022, h); x.fillRect(w * .953, 0, w * .022, h);
      x.fillStyle = th.night ? '#ffd23f' : '#e9e9e9'; x.fillRect(w * .494, 0, w * .012, h * .45);
      // skid marks / wear patina
      for (let i = 0; i < 6; i++) { x.fillStyle = 'rgba(0,0,0,.07)'; x.fillRect(w * (.25 + Math.random() * .5), Math.random() * h, 6, h * .3); }
    }
  });
  const roadMat = new T.MeshStandardMaterial({ map: roadTex, roughness: rain || th.night ? .35 : .88, metalness: rain ? .25 : 0, envMapIntensity: rain ? 1.4 : .5 });
  const shoulderTex = tex(128, 128, (x, w, h) => speckle(x, w, h, hex(th.shoulder), .3, 3000, 2));
  const shoulderMat = new T.MeshStandardMaterial({ map: shoulderTex, roughness: .95 });
  const pitTex = tex(256, 256, (x, w, h) => {
    speckle(x, w, h, '#7a7c82', .12, 5000, 1.5);
    x.fillStyle = '#ffffff'; x.fillRect(0, 0, w * .03, h); x.fillStyle = '#ffd23f'; x.fillRect(w * .97, 0, w * .03, h);
  });
  const pitMat = new T.MeshStandardMaterial({ map: pitTex, roughness: .8 });

  const yAt = (i, lat) => track.roadY(i, 0, lat);
  const env = track.env, offL = track.offL, offR = track.offR;
  const inFork = i => env[i] > 0 || env[(i + 1) % N] > 0 || env[(i - 1 + N) % N] > 0;
  const gapAt = i => offL[i] + offR[i] - W;

  // generic ribbon along the track between two lateral offsets
  function ribbon(latA, latB, yOff, mat, vScale, filter, vertical, uScale) {
    const pos = [], uv = [], idx = [];
    let row = 0, prevOk = false;
    for (let k = 0; k <= N; k++) {
      const i = k % N;
      const ok = !filter || filter(i);
      const a = latA(i), b = latB(i);
      if (vertical) {
        const xA = xs[i] + rx[i] * a, zA = zs[i] + rz[i] * a, y0 = yAt(i, a) + vertical[0], y1 = yAt(i, a) + vertical[1];
        pos.push(xA, y0, zA, xA, y1, zA);
      } else {
        pos.push(xs[i] + rx[i] * a, yAt(i, a) + yOff, zs[i] + rz[i] * a, xs[i] + rx[i] * b, yAt(i, b) + yOff, zs[i] + rz[i] * b);
      }
      const v = k * track.step / vScale;
      if (uScale) uv.push(a / uScale, v, b / uScale, v); else uv.push(0, v, 1, v);
      if (k > 0 && ok && prevOk) { const r0 = (row - 1) * 2, r1 = row * 2; idx.push(r0, r0 + 1, r1, r0 + 1, r1 + 1, r1); }
      prevOk = ok; row++;
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeVertexNormals();
    const m = new T.Mesh(g, mat); m.receiveShadow = true; group.add(m);
    return m;
  }

  // road, shoulders, pit lane
  ribbon(i => -W / 2, i => W / 2, .03, roadMat, 14, i => env[i] <= 0);
  ribbon(i => -offL[i] - W / 2 - S - 1.5, i => -offL[i] - W / 2, .0, shoulderMat, 6);
  ribbon(i => offR[i] + W / 2, i => offR[i] + W / 2 + S + 1.5, .0, shoulderMat, 6, i => track.pitBlend[i] < .02);
  if (track.forks.length) {
    // fork surfaces: one wide apron while the routes overlap, then a road per route around an island
    const plainTex = tex(256, 256, (x, w, h) => {
      if (th.gravel) speckle(x, w, h, hex(th.road), .35, 9000, 2.5); else speckle(x, w, h, hex(th.road), .14, 9000, 1.6);
    });
    const po = (f, u) => ({ polygonOffset: true, polygonOffsetFactor: f, polygonOffsetUnits: u });
    const apron = new T.MeshStandardMaterial({ map: plainTex, roughness: roadMat.roughness, metalness: roadMat.metalness, envMapIntensity: roadMat.envMapIntensity, ...po(-1, -2) });
    const branchM = apron.clone(); Object.assign(branchM, po(-2, -4));
    const lineM = new T.MeshStandardMaterial({ color: th.night ? 0xffd23f : 0xf2f2f2, roughness: .6, ...po(-4, -8) });
    const gapOk = i => inFork(i) && (gapAt(i) <= 0 || gapAt((i + 1) % N) <= 0 || gapAt((i - 1 + N) % N) <= 0);
    const islOk = i => inFork(i) && (gapAt(i) > 0 || gapAt((i + 1) % N) > 0 || gapAt((i - 1 + N) % N) > 0);
    ribbon(i => -offL[i] - W / 2, i => offR[i] + W / 2, .03, apron, 8, gapOk, null, 8);
    const sL = track.surfL, sR = track.surfR, rgh = (arr, i) => (arr[i] | arr[(i + 1) % N]) & 1;
    ribbon(i => -offL[i] - W / 2, i => -offL[i] + W / 2, .03, branchM, 8, i => islOk(i) && !rgh(sL, i), null, 8);
    ribbon(i => offR[i] - W / 2, i => offR[i] + W / 2, .03, branchM, 8, i => islOk(i) && !rgh(sR, i), null, 8);
    // rough routes: loose gravel with ruts
    const gravelM = new T.MeshStandardMaterial({ map: tex(256, 256, (x, w, h) => {
      speckle(x, w, h, th.space ? '#6a6b72' : th.ice ? '#c9d6de' : '#8a6e4c', .45, 14000, 3);
      for (const u of [.3, .7]) for (let k = 0; k < 80; k++) { x.fillStyle = 'rgba(0,0,0,.12)'; x.fillRect(w * u - 8 + Math.random() * 16, Math.random() * h, 4, 14); }
    }), roughness: 1, ...po(-2, -4) });
    ribbon(i => -offL[i] - W / 2, i => -offL[i] + W / 2, .03, gravelM, 8, i => islOk(i) && rgh(sL, i), null, 8);
    ribbon(i => offR[i] - W / 2, i => offR[i] + W / 2, .03, gravelM, 8, i => islOk(i) && rgh(sR, i), null, 8);
    // drift zones: red/white kerbs along both edges of the route
    const kerbT = tex(64, 64, (x, w, h) => { x.fillStyle = '#f2f2f2'; x.fillRect(0, 0, w, h); x.fillStyle = '#e0283a'; x.fillRect(0, 0, w, h / 2); });
    const kerbM = new T.MeshStandardMaterial({ map: kerbT, roughness: .6, ...po(-4, -8) });
    const dz = (arr, i) => (arr[i] | arr[(i + 1) % N]) & 2;
    ribbon(i => -offL[i] - W / 2, i => -offL[i] - W / 2 + 1.2, .06, kerbM, 3, i => dz(sL, i));
    ribbon(i => -offL[i] + W / 2 - 1.2, i => -offL[i] + W / 2, .06, kerbM, 3, i => dz(sL, i));
    ribbon(i => offR[i] - W / 2, i => offR[i] - W / 2 + 1.2, .06, kerbM, 3, i => dz(sR, i));
    ribbon(i => offR[i] + W / 2 - 1.2, i => offR[i] + W / 2, .06, kerbM, 3, i => dz(sR, i));
    // boost pads: glowing scrolling chevrons
    if (track.pads.length) {
      const padT = tex(64, 128, (x, w, h) => {
        x.fillStyle = '#062a4a'; x.fillRect(0, 0, w, h);
        x.fillStyle = '#1fd8ff'; x.fillRect(0, 0, 5, h); x.fillRect(w - 5, 0, 5, h);
        x.strokeStyle = '#7ff4ff'; x.lineWidth = 13; x.lineJoin = 'miter';
        for (const y0 of [20, 84]) { x.beginPath(); x.moveTo(6, y0 + 30); x.lineTo(32, y0); x.lineTo(58, y0 + 30); x.stroke(); }
      });
      padT.repeat.set(1, 2);
      const padM = new T.MeshBasicMaterial({ map: padT, color: night ? 0xffffff : 0xdff8ff, toneMapped: false, ...po(-6, -10) });
      for (const pd of track.pads) {
        const lat = track.sideC(pd.i, pd.side), p = track.pos(pd.i, lat);
        const m = new T.Mesh(new T.PlaneGeometry(W * .62, 9), padM);
        m.rotation.order = 'YXZ'; m.rotation.set(-Math.PI / 2, track.hd[pd.i] + Math.PI, 0);
        m.position.set(p.x, p.y + .07, p.z); group.add(m);
      }
      anim.push(t => { padT.offset.y = -t * 1.6; });
    }
    // painted edge lines + dashed centre lines per route
    ribbon(i => -offL[i] - W / 2 + .35, i => -offL[i] - W / 2 + .65, .04, lineM, 8, inFork);
    ribbon(i => offR[i] + W / 2 - .65, i => offR[i] + W / 2 - .35, .04, lineM, 8, inFork);
    ribbon(i => -offL[i] + W / 2 - .65, i => -offL[i] + W / 2 - .35, .04, lineM, 8, i => inFork(i) && gapAt(i) > -.5);
    ribbon(i => offR[i] - W / 2 + .35, i => offR[i] - W / 2 + .65, .04, lineM, 8, i => inFork(i) && gapAt(i) > -.5);
    const dash = i => inFork(i) && gapAt(i) > 4 && (i >> 2) % 2 === 0;
    ribbon(i => -offL[i] - .12, i => -offL[i] + .12, .04, lineM, 8, dash);
    ribbon(i => offR[i] - .12, i => offR[i] + .12, .04, lineM, 8, dash);
    // the island: grassy embankment between the routes, walls on both sides, chevron nose markers
    const islMat = new T.MeshStandardMaterial({ map: tex(128, 128, (x, w, h) => speckle(x, w, h, hex(th.ground2), .25, 3000, 2.5)), roughness: 1, side: T.DoubleSide });
    ribbon(i => -offL[i] + W / 2, i => offR[i] - W / 2, .02, islMat, 8, i => inFork(i) && gapAt(i) > 0);
  }
  ribbon(i => W / 2, i => track.rightLimit(i) + 1.2, .035, pitMat, 10, i => track.pitBlend[i] >= .02 || track.pitBlend[(i + 1) % N] >= .02);
  // underside skirts (visible on bridges & cliffs)
  const skirtMat = new T.MeshStandardMaterial({ color: 0x3a3c44, roughness: .9, side: T.DoubleSide });
  ribbon(i => track.leftLimit(i) - .6, i => 0, 0, skirtMat, 10, null, [-3, -.05]);
  ribbon(i => track.rightLimit(i) + 1.2, i => 0, 0, skirtMat, 10, null, [-3, -.05]);

  // curbs on corners
  const curbTex = tex(64, 64, (x, w, h) => { x.fillStyle = '#e8e8e8'; x.fillRect(0, 0, w, h); x.fillStyle = '#d4202f'; x.fillRect(0, 0, w, h / 2); });
  curbTex.wrapT = T.RepeatWrapping;
  const curbMat = new T.MeshStandardMaterial({ map: curbTex, roughness: .6 });
  const curvy = i => Math.abs(track.curv[i]) > 1 / 170 && track.pitBlend[i] < .01 && !inFork(i);
  if (!th.gravel) {
    ribbon(i => -W / 2 - 1.1, i => -W / 2 + .2, .07, curbMat, 4, curvy);
    ribbon(i => W / 2 - .2, i => W / 2 + 1.1, .07, curbMat, 4, curvy);
  }
  // checkered start line
  const chk = tex(64, 16, (x, w, h) => { for (let a = 0; a < 16; a++) for (let b = 0; b < 4; b++) { x.fillStyle = (a + b) % 2 ? '#111' : '#fff'; x.fillRect(a * 4, b * 4, 4, 4); } }, false);
  chk.magFilter = T.NearestFilter;
  const sl = new T.Mesh(new T.PlaneGeometry(W, 2.2), new T.MeshStandardMaterial({ map: chk, roughness: .7 }));
  sl.rotation.order = 'YXZ'; sl.rotation.set(-Math.PI / 2, track.hd[0], 0);
  sl.position.set(xs[0], ys[0] + .06, zs[0]); sl.receiveShadow = true; group.add(sl);

  const lam0 = c => new T.MeshStandardMaterial({ color: c, roughness: .8 });
  // ── walls ──
  const wallTex = buildWallTexture(th.wall);
  const wallMat = new T.MeshStandardMaterial({ map: wallTex, roughness: th.wall === 'armco' ? .35 : .8, metalness: th.wall === 'armco' ? .6 : 0, side: T.DoubleSide, emissive: th.wall === 'neon' ? 0xffffff : 0, emissiveMap: th.wall === 'neon' ? wallTex : null, emissiveIntensity: th.wall === 'neon' ? 1.2 : 0 });
  ribbon(i => track.leftLimit(i) - .25, i => 0, 0, wallMat, 8, null, [-.4, 1.2]);
  ribbon(i => track.rightLimit(i) + .25, i => 0, 0, wallMat, 8, null, [-.4, 1.2]);
  // pit divider
  const divMat = new T.MeshStandardMaterial({ map: tex(64, 32, (x, w, h) => { x.fillStyle = '#ddd'; x.fillRect(0, 0, w, h); x.fillStyle = '#d4202f'; x.fillRect(0, 0, w / 2, h); }), side: T.DoubleSide });
  ribbon(i => track.pitDivider, i => 0, 0, divMat, 4, i => i >= track.pit.div0 && i < track.pit.div1, [0, .9]);
  // island walls (lower, striped) + glowing chevrons at each island nose
  if (track.forks.length) {
    const isl = i => track.island(i) || track.island((i + 1) % N) || track.island((i - 1 + N) % N);
    const lo = i => { const r = isl(i); return r ? r[0] : track.median(i); };
    const hi = i => { const r = isl(i); return r ? r[1] : track.median(i); };
    ribbon(i => lo(i) - .1, i => 0, 0, wallMat, 8, i => !!track.island(i), [-.4, 1.0]);
    ribbon(i => hi(i) + .1, i => 0, 0, wallMat, 8, i => !!track.island(i), [-.4, 1.0]);
    const chevT = tex(128, 128, (x, w, h) => { x.fillStyle = '#111'; x.fillRect(0, 0, w, h); x.strokeStyle = '#ffd23f'; x.lineWidth = 16; for (let k = -1; k < 3; k++) { x.beginPath(); x.moveTo(10, k * 44 + 70); x.lineTo(64, k * 44 + 30); x.lineTo(118, k * 44 + 70); x.stroke(); } }, false);
    const chevM = new T.MeshStandardMaterial({ map: chevT, emissive: 0xffffff, emissiveMap: chevT, emissiveIntensity: night ? 1.2 : .35, side: T.DoubleSide });
    for (const f of track.forks) {
      for (const dirn of [1, -1]) {
        // first / last index where the island exists
        let i = dirn > 0 ? f.a : f.b;
        while (i > f.a - 1 && i < f.b + 1 && !track.island(i)) i += dirn;
        if (!track.island(i)) continue;
        const r = track.island(i), m = (r[0] + r[1]) / 2, p = track.pos(i, m);
        const sign = new T.Mesh(new T.PlaneGeometry(2.6, 2.2), chevM);
        sign.position.set(p.x, Math.max(yAt(i, r[0]), yAt(i, r[1])) + 1.9, p.z);
        sign.rotation.y = track.hd[i] + (dirn > 0 ? Math.PI : 0);
        group.add(sign);
        const post = new T.Mesh(new T.BoxGeometry(.2, 1.6, .2), lam0(0x333333)); post.position.set(p.x, sign.position.y - 1.6, p.z); group.add(post);
      }
    }
  }

  // ── start gantry with lights ──
  const gantry = new T.Group(); group.add(gantry);
  const gm = new T.MeshStandardMaterial({ color: 0x2a2f3a, metalness: .6, roughness: .4 });
  const span = W + S * 2 + 2;
  const post = new T.BoxGeometry(.8, 9, .8);
  for (const s of [-1, 1]) { const p = new T.Mesh(post, gm); p.position.set(s * span / 2, 4.5, 0); p.castShadow = true; gantry.add(p); }
  const beam = new T.Mesh(new T.BoxGeometry(span + .8, 1.6, 1.2), gm); beam.position.y = 8.6; beam.castShadow = true; gantry.add(beam);
  const banner = new T.Mesh(new T.PlaneGeometry(span * .7, 1.3), new T.MeshBasicMaterial({
    map: tex(512, 64, (x, w, h) => { x.fillStyle = '#ffd23f'; x.fillRect(0, 0, w, h); x.fillStyle = '#111'; x.font = 'bold 44px "Barlow Condensed", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('APEX ARCADE ULTIMATE', w / 2, h / 2 + 2); }, false),
  }));
  banner.position.set(0, 8.6, -.62); banner.rotation.y = Math.PI; gantry.add(banner);
  // the light rig: a slim black housing under the beam with five lamps
  const lightMats = [];
  const rig = new T.Mesh(new T.BoxGeometry(7, 1.3, .4), new T.MeshStandardMaterial({ color: 0x111318, roughness: .6 }));
  rig.position.set(0, 7.2, -.25); gantry.add(rig);
  const lampG = new T.CircleGeometry(.42, 24);
  for (let k = 0; k < 5; k++) {
    const m = new T.MeshStandardMaterial({ color: 0x2a0a0a, emissive: 0x000000, emissiveIntensity: 3.2, roughness: .3 });
    const l = new T.Mesh(lampG, m); l.position.set((k - 2) * 1.3, 7.2, -.46); l.rotation.y = Math.PI; gantry.add(l); lightMats.push(m);
  }
  gantry.position.set(xs[0], ys[0], zs[0]); gantry.rotation.y = track.hd[0];

  // ── terrain ──
  const b = track.bounds;
  const hash = new Map(), CELL = 24;
  for (let i = 0; i < N; i++) {
    const k = Math.floor(xs[i] / CELL) + ',' + Math.floor(zs[i] / CELL);
    if (!hash.has(k)) hash.set(k, []); hash.get(k).push(i);
  }
  const amp = th.hills;
  const center = { x: b.cx, z: b.cz };
  const craters = [];
  if (th.space) for (let k = 0; k < 70; k++) craters.push({ x: b.cx + (rng() - .5) * (b.size + 900), z: b.cz + (rng() - .5) * (b.size + 900), r: 15 + rng() ** 2 * 90, d: 4 + rng() * 12 });
  const natural = (x, z) => {
    if (th.flat) return -.4;
    let h = noise(x / 420, z / 420, 4) * amp + noise(x / 90, z / 90, 2) * amp * .12;
    const dc = Math.hypot(x - center.x, z - center.z), far = smoothstep(b.size * .55, b.size * .55 + 500, dc);
    h += far * (amp * 2.2 + 40) * (.6 + .4 * noise(x / 300 + 9, z / 300, 3));
    if (th.seaSide) h -= smoothstep(b.x1 + 40, b.x1 + 260, x) * 45;
    if (track.def.theme === 'park') { const d2 = (x - (b.cx + b.size * .12)) ** 2 + (z - b.cz) ** 2; h -= 14 * Math.exp(-d2 / (90 * 90)); }
    if (track.def.theme === 'volcano') { const d = Math.hypot(x, z); h += 170 * Math.exp(-(d * d) / (220 * 220)); }
    if (th.space) for (const c of craters) {
      const d = Math.hypot(x - c.x, z - c.z) / c.r; if (d > 1.6) continue;
      h += d < 1 ? -c.d * (1 - d * d) + c.d * .35 * d ** 6 : c.d * .35 * Math.exp(-(((d - 1) * 4) ** 2));
    }
    if (th.trees === 'cactus' && th.gravel) h += Math.sin(x / 38 + Math.sin(z / 61) * 2) * 4 + Math.sin(z / 27) * 2; // dune ripples
    return h;
  };
  // returns { h, d } — h: terrain height, d: distance outside the drivable corridor
  const tmp = {};
  function terrainAt(x, z) {
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    let bi = -1, bd = 1e18;
    for (let r = 1; r <= 3 && bi < 0; r++) {
      for (let a = -r; a <= r; a++) for (let c = -r; c <= r; c++) {
        const l = hash.get((cx + a) + ',' + (cz + c)); if (!l) continue;
        for (const i of l) { const d = (xs[i] - x) ** 2 + (zs[i] - z) ** 2; if (d < bd) { bd = d; bi = i; } }
      }
    }
    const nat = natural(x, z);
    if (bi < 0) return { h: nat, d: 1e9 };
    // crossing layouts: if another pass of the road runs underneath, the ground follows the lower one
    if (track.def.cross) {
      let li = -1, ld = 1e18;
      for (let a = -2; a <= 2; a++) for (let c = -2; c <= 2; c++) {
        const l = hash.get((cx + a) + ',' + (cz + c)); if (!l) continue;
        for (const i of l) {
          let di = Math.abs(i - bi); di = Math.min(di, N - di);
          if (di < 60 || ys[i] > ys[bi] - 5) continue;
          const d = (xs[i] - x) ** 2 + (zs[i] - z) ** 2; if (d < ld) { ld = d; li = i; }
        }
      }
      if (li >= 0 && Math.sqrt(ld) < W / 2 + 34) bi = li;
    }
    track.locate(x, z, bi, tmp);
    const lat = tmp.lat, i = tmp.i;
    const lo = track.leftLimit(i) - 1.2, hi = track.rightLimit(i) + 1.6;
    const edgeLat = clamp(lat, lo, hi), out = Math.abs(lat - edgeLat);
    let ry = yAt(i, edgeLat) - .35;
    if (env[i] > 0) {
      // between routes: slope linearly from one route's edge to the other
      const eL = -offL[i] + W / 2, eR = offR[i] - W / 2;
      if (eR > eL && lat > eL && lat < eR) ry = yAt(i, eL) + (yAt(i, eR) - yAt(i, eL)) * (lat - eL) / (eR - eL) - .6;
    }
    if (th.flat) return { h: Math.min(-.4, ry), d: out };
    const f = smoothstep(0, 55, out);
    return { h: ry + (nat - ry) * f, d: out };
  }
  const tSize = Math.max(b.x1 - b.x0, b.z1 - b.z0) + 1600, seg = quality === 'low' ? 160 : quality === 'medium' ? 220 : 280;
  const tg = new T.PlaneGeometry(tSize, tSize, seg, seg); tg.rotateX(-Math.PI / 2);
  const tp = tg.attributes.position, tcol = [];
  const g1 = new T.Color(th.ground), g2 = new T.Color(th.ground2), rock = new T.Color(night ? 0x2a2a30 : 0x8a8478), snowC = new T.Color(0xf4f8fb);
  const heights = new Float32Array(tp.count);
  for (let k = 0; k < tp.count; k++) {
    const x = tp.getX(k) + b.cx, z = tp.getZ(k) + b.cz;
    const r = terrainAt(x, z);
    tp.setXYZ(k, x, r.h, z); heights[k] = r.h;
    const n = noise(x / 60, z / 60, 3) * .5 + .5;
    const c = g1.clone().lerp(g2, n);
    if (!th.flat && r.h > 60 + amp) c.lerp(track.def.theme === 'canyon' ? rock : snowC, smoothstep(60 + amp, 110 + amp, r.h));
    if (r.d < 4) c.lerp(new T.Color(th.shoulder), .5);
    tcol.push(c.r, c.g, c.b);
  }
  tg.setAttribute('color', new T.Float32BufferAttribute(tcol, 3));
  tg.computeVertexNormals();
  const grassTex = tex(256, 256, (x, w, h) => speckle(x, w, h, '#ffffff', .22, 6000, 2.5));
  grassTex.repeat.set(tSize / 14, tSize / 14);
  const terrainMat = new T.MeshStandardMaterial({ vertexColors: true, map: grassTex, roughness: th.ice ? .5 : 1, metalness: 0 });
  const terrain = new T.Mesh(tg, terrainMat); terrain.receiveShadow = true; group.add(terrain);

  const heightAt = (x, z) => terrainAt(x, z).h;

  // ── water / lava ──
  if (th.seaSide || track.def.theme === 'park' || th.lava || th.ice) {
    const lvl = th.lava ? -6 : th.seaSide ? -2.5 : track.def.theme === 'park' ? -3 : -4;
    const wm = th.lava
      ? new T.MeshStandardMaterial({ color: 0xff5a10, emissive: 0xff3a00, emissiveIntensity: 1.6, roughness: .6 })
      : new T.MeshPhysicalMaterial({ color: th.water, roughness: th.ice ? .15 : .08, metalness: .1, transparent: true, opacity: th.ice ? .92 : .85, clearcoat: 1 });
    const water = new T.Mesh(new T.PlaneGeometry(tSize, tSize, 1, 1).rotateX(-Math.PI / 2), wm);
    water.position.set(b.cx, lvl, b.cz); group.add(water);
    if (th.lava) anim.push(t => { wm.emissiveIntensity = 1.3 + Math.sin(t * 1.7) * .35; });
    else anim.push(t => { water.position.y = lvl + Math.sin(t * .6) * .12; });
  }

  // ── scenery ──
  // plan-view check that a footprint of radius R stays off every road surface (both routes of
  // a split, shoulders, pit lane, any other pass of the track and decks above or below) with a
  // margin. Samples within skipN of skipI are ignored (the road an object belongs to, e.g. a
  // pier under its own deck or a lamp beside its own kerb).
  let extMax = 0;
  for (let i = 0; i < N; i++) extMax = Math.max(extMax, -track.leftLimit(i), track.rightLimit(i));
  const hdA = track.hd, stp = track.step;
  function roadClear(x, z, R, skipI = -1, skipN = 0, margin = 2) {
    const reach = R + extMax + margin + stp;
    const c0x = Math.floor((x - reach) / CELL), c1x = Math.floor((x + reach) / CELL), c0z = Math.floor((z - reach) / CELL), c1z = Math.floor((z + reach) / CELL);
    for (let cx = c0x; cx <= c1x; cx++) for (let cz = c0z; cz <= c1z; cz++) {
      const l = hash.get(cx + ',' + cz); if (!l) continue;
      for (const i of l) {
        if (skipI >= 0) { let di = Math.abs(i - skipI); di = Math.min(di, N - di); if (di <= skipN) continue; }
        const dx = x - xs[i], dz = z - zs[i];
        if (Math.abs(dx * Math.sin(hdA[i]) + dz * Math.cos(hdA[i])) > stp * .5 + R) continue;
        const lat = dx * rx[i] + dz * rz[i];
        if (lat > track.leftLimit(i) - R - margin && lat < track.rightLimit(i) + R + margin) return false;
      }
    }
    return true;
  }
  const corridor = (x, z, min) => { const r = terrainAt(x, z); return r.d > min ? r : null; };
  const scatter = (count, minD, maxD, fn) => {
    let placed = 0, tries = 0;
    while (placed < count && tries < count * 12) {
      tries++;
      const i = Math.floor(rng() * N), side = rng() < .5 ? -1 : 1;
      const lat = side * (W / 2 + minD + rng() * (maxD - minD)) + (side > 0 ? track.pitBlend[i] * PHYS.PIT_WIDTH : 0);
      const x = xs[i] + rx[i] * lat + (rng() - .5) * 8, z = zs[i] + rz[i] * lat + (rng() - .5) * 8;
      const r = corridor(x, z, minD - 2); if (!r || !roadClear(x, z, 1.5)) continue;
      if (fn(x, r.h, z, i, r) !== false) placed++;
    }
  };
  const inst = (geo, mat, list, cast = true) => {
    if (!list.length) return;
    const im = new T.InstancedMesh(geo, mat, list.length);
    const m4 = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler();
    list.forEach((p, k) => { e.set(p.rx || 0, p.ry || 0, p.rz || 0); q.setFromEuler(e); m4.compose(new T.Vector3(p.x, p.y, p.z), q, new T.Vector3(p.sx ?? p.s, p.sy ?? p.s, p.sz ?? p.s)); im.setMatrixAt(k, m4); if (p.c) im.setColorAt(k, p.c); });
    im.castShadow = cast; im.receiveShadow = true; group.add(im); return im;
  };
  const lam = (c, extra = {}) => new T.MeshStandardMaterial({ color: c, roughness: .9, ...extra });

  const trees = [], trees2 = [], rocks = [];
  const dense = th.extra === 'forest' || th.extra === 'jungle';
  const treeN = Math.round((th.trees === 'none' ? 0 : dense ? 1400 : th.trees === 'cactus' ? 260 : 650) * Q);
  scatter(treeN, dense ? 7 : 12, dense ? 120 : 220, (x, y, z) => {
    if (th.seaSide && y < -1) return false; if ((th.lava || track.def.theme === 'park') && y < -2) return false;
    if (track.def.theme === 'volcano' && Math.hypot(x, z) < 230) return false;
    const s = .8 + rng() * .8, ry = rng() * 6.28;
    (rng() < .5 && (track.def.theme === 'park' || th.extra === 'jungle') ? trees2 : trees).push({ x, y: y - .2, z, s, ry });
  });
  scatter(Math.round(220 * Q), 10, 260, (x, y, z) => { if (th.seaSide && y < -2) return false; const s = 1 + rng() * 3; if (!roadClear(x, z, s * 1.6)) return false; rocks.push({ x, y: y - .3, z, s, sy: (.5 + rng() * .8) * (1 + rng() * 2), ry: rng() * 6, rx: rng() * .4 }); });

  const treeKit = makeTreeKit(th.trees, night);
  for (const part of treeKit) inst(part.geo, part.mat, trees);
  if (trees2.length) for (const part of makeTreeKit(th.extra === 'jungle' ? 'palm' : 'sakura', night)) inst(part.geo, part.mat, trees2);
  // trees inside the wide fork islands
  if (th.trees !== 'none') {
    const isl = [];
    for (let i = 0; i < N; i += 5) {
      const r = track.island(i); if (!r || r[1] - r[0] < 11) continue;
      for (let k = 0; k < 2; k++) {
        const lat = r[0] + 3.5 + rng() * (r[1] - r[0] - 7), p = track.pos(i, lat);
        isl.push({ x: p.x, y: heightAt(p.x, p.z) - .2, z: p.z, s: .6 + rng() * .5, ry: rng() * 6 });
      }
    }
    for (const part of makeTreeKit(th.trees, night)) inst(part.geo, part.mat, isl);
  }
  const rockGeo = new T.DodecahedronGeometry(1, 0);
  inst(rockGeo, lam(th.space ? 0x77777f : track.def.theme === 'arctic' ? 0xb8c8d4 : track.def.theme === 'canyon' ? 0x9a5534 : track.def.theme === 'volcano' ? 0x221a1e : 0x7d7a72, { flatShading: true }), rocks);

  // grandstands with crowd along the start straight (outside left wall)
  {
    const stand = [], crowd = [], roof = [];
    for (let s = -2; s <= 2; s++) {
      const i = (s * 14 + N) % N, lat = track.leftLimit(i) - 9;
      const x = xs[i] + rx[i] * lat, z = zs[i] + rz[i] * lat, y = yAt(i, track.leftLimit(i));
      if (!roadClear(x, z, 14, i, Math.ceil(40 / stp), 1)) continue;
      stand.push({ x, y: y + 2.5, z, sx: 12, sy: 6, sz: 26, ry: track.hd[i] });
      roof.push({ x: x - rx[i] * 2, y: y + 9, z: z - rz[i] * 2, sx: 16, sy: .4, sz: 27, ry: track.hd[i] });
      for (let r = 0; r < 4; r++) for (let c = 0; c < 18; c++) {
        if (rng() < .15) continue;
        const ll = lat + 4 - r * 2.2, along = (c - 8.5) * 1.35;
        const px = xs[i] + rx[i] * ll + Math.sin(track.hd[i]) * along, pz = zs[i] + rz[i] * ll + Math.cos(track.hd[i]) * along;
        crowd.push({ x: px, y: y + 1.2 + r * 1.4 + (5.6 - 2.5) * .5 + 1, z: pz, s: .7, sy: 1.3, ry: 0, c: new T.Color().setHSL(rng(), .7, .55) });
      }
    }
    inst(new T.BoxGeometry(1, 1, 1), lam(0x9aa0aa), stand);
    inst(new T.BoxGeometry(1, 1, 1), lam(0xd4202f), roof);
    const cm = inst(new T.BoxGeometry(.6, 1, .5), new T.MeshStandardMaterial({ roughness: .8 }), crowd, false);
    if (cm) anim.push(t => { cm.position.y = Math.abs(Math.sin(t * 7)) * .12; });
  }
  // pit garages beyond the pit lane
  {
    const gar = [], door = [];
    for (let k = track.pit.full0; k <= track.pit.full1; k += 8) {
      const i = k % N, lat = track.rightLimit(i) + 6;
      if (!roadClear(xs[i] + rx[i] * lat, zs[i] + rz[i] * lat, 9, i, Math.ceil(30 / stp), 1)) continue;
      gar.push({ x: xs[i] + rx[i] * lat, y: yAt(i, track.rightLimit(i)) + 2.5, z: zs[i] + rz[i] * lat, sx: 10, sy: 5.5, sz: 16.4, ry: track.hd[i] });
      const dl = lat - 5.05;
      door.push({ x: xs[i] + rx[i] * dl, y: yAt(i, track.rightLimit(i)) + 2, z: zs[i] + rz[i] * dl, sx: .1, sy: 3.6, sz: 11, ry: track.hd[i], c: new T.Color(0x1a1d24) });
    }
    inst(new T.BoxGeometry(1, 1, 1), lam(0xe8e8ec), gar);
    inst(new T.BoxGeometry(1, 1, 1), lam(0xffffff), door, false);
    // pit boxes painted on the lane
    const boxM = new T.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: .8 });
    for (const bi of track.pit.boxes) {
      const lat = W / 2 + PHYS.SHOULDER + PHYS.PIT_WIDTH * .55;
      const fr = new T.Mesh(new T.RingGeometry(2.4, 2.7, 4, 1), boxM);
      fr.rotation.order = 'YXZ'; fr.rotation.set(-Math.PI / 2, track.hd[bi], Math.PI / 4);
      fr.scale.set(1, 1.8, 1);
      fr.position.set(xs[bi] + rx[bi] * lat, yAt(bi, lat) + .08, zs[bi] + rz[bi] * lat); group.add(fr);
    }
  }

  // theme extras
  const extras = { lamps: [] };
  if (th.extra === 'city' || night) buildLamps();
  if (th.extra === 'city') buildCity();
  if (th.extra === 'canyon') buildMesas();
  if (th.extra === 'mountains' || th.extra === 'arctic') buildPeaks(th.extra === 'arctic');
  if (th.extra === 'volcano') buildVolcanoTop();
  if (th.extra === 'arctic') buildIce();
  if (th.extra === 'coast') buildCoast();
  if (th.extra === 'jungle') buildTemples();
  if (th.extra === 'moon') buildMoon();
  buildBillboards();
  buildBridges();

  function buildLamps() {
    const poles = [], heads = [];
    for (let i = 0; i < N; i += Math.round(36 / track.step)) {
      for (const side of [-1, 1]) {
        if ((i / Math.round(36 / track.step)) % 2 === (side > 0 ? 0 : 1)) continue;
        const lat = side < 0 ? track.leftLimit(i) - 1 : track.rightLimit(i) + 1;
        const x = xs[i] + rx[i] * lat, z = zs[i] + rz[i] * lat, y = yAt(i, lat);
        // not on another road, not under (or over) a bridge deck
        if (!roadClear(x - rx[i] * side * .8, z - rz[i] * side * .8, 1.8, i, Math.ceil(14 / stp), .5)) continue;
        poles.push({ x, y: y + 4, z, sx: .25, sy: 8, sz: .25 });
        const hx = x - rx[i] * side * 1.6, hz = z - rz[i] * side * 1.6;
        heads.push({ x: hx, y: y + 8, z: hz, sx: 1.4, sy: .25, sz: .7, ry: track.hd[i] });
      }
    }
    inst(new T.BoxGeometry(1, 1, 1), lam(0x3a3d46, { metalness: .5 }), poles);
    inst(new T.BoxGeometry(1, 1, 1), new T.MeshStandardMaterial({ color: 0xfff2cc, emissive: th.extra === 'city' ? 0xff7ad8 : 0xffe7a8, emissiveIntensity: 2.2 }), heads, false);
    // light pools on the road
    const poolTex = tex(64, 64, (x) => { const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,230,180,.55)'); g.addColorStop(1, 'rgba(255,230,180,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); }, false);
    const pools = [];
    for (const h of heads) pools.push({ x: h.x, y: 0, z: h.z });
    const pg = new T.PlaneGeometry(16, 16).rotateX(-Math.PI / 2);
    const pm = new T.MeshBasicMaterial({ map: poolTex, transparent: true, depthWrite: false, blending: T.AdditiveBlending, color: th.extra === 'city' ? 0xff9ae0 : 0xffffff });
    const im = new T.InstancedMesh(pg, pm, pools.length); const m4 = new T.Matrix4();
    pools.forEach((p, k) => { track.locate(p.x, p.z, -1, tmp); const yy = track.roadY(tmp.i, tmp.t, clamp(tmp.lat, -W / 2, W / 2)) + .12; m4.makeTranslation(p.x, yy, p.z); im.setMatrixAt(k, m4); });
    im.renderOrder = 2; group.add(im);
  }
  function buildCity() {
    if (th.dayCity) return buildTown();
    const winTex = tex(128, 256, (x, w, h) => {
      x.fillStyle = '#10121c'; x.fillRect(0, 0, w, h);
      for (let r = 0; r < 32; r++) for (let c = 0; c < 8; c++) {
        const on = Math.random() < .45; x.fillStyle = on ? ['#ffd98a', '#9fd8ff', '#ff9ae0', '#fff3c4'][Math.floor(Math.random() * 4)] : '#1c2030';
        x.fillRect(c * 16 + 3, r * 8 + 2, 10, 5);
      }
    });
    const mats = [0, 1, 2].map(k => new T.MeshStandardMaterial({ map: winTex, emissive: 0xffffff, emissiveMap: winTex, emissiveIntensity: .9, roughness: .5, metalness: .3 }));
    const blds = [[], [], []];
    scatter(Math.round(420 * Q), 18, 260, (x, y, z) => {
      const h = 18 + rng() ** 2 * 120, w = 14 + rng() * 22, d = 14 + rng() * 22;
      if (!roadClear(x, z, Math.hypot(w, d) / 2, -1, 0, 3)) return false;
      blds[Math.floor(rng() * 3)].push({ x, y: h / 2 - .5, z, sx: w, sy: h, sz: d, ry: Math.round(rng() * 4) * Math.PI / 2 + (rng() - .5) * .3 });
    });
    blds.forEach((l, k) => inst(new T.BoxGeometry(1, 1, 1), mats[k], l));
    // neon signs
    const neon = [];
    const signCols = [0xff2bd6, 0x2bf3ff, 0xffe12b, 0x7a5cff, 0x2bff88];
    for (const l of blds) for (const p of l) if (rng() < .35) neon.push({ x: p.x, y: p.sy * (.3 + rng() * .5), z: p.z, sx: p.sx * 1.02, sy: 1.2 + rng() * 2, sz: p.sz * 1.02, ry: p.ry, c: new T.Color(signCols[Math.floor(rng() * 5)]) });
    inst(new T.BoxGeometry(1, 1, 1), new T.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 1.4 }), neon, false);
  }
  // a sunny harbour town (Riviera Streets): pastel blocks with shuttered windows, terracotta roofs and a few palms are added by the theme
  function buildTown() {
    const facade = [['#efe3c8', '#d9c6a0'], ['#e8c9a6', '#c9a27a'], ['#f2efe6', '#cfc9bb'], ['#dcb89a', '#b98d6e']];
    const mats = facade.map(([base, sh]) => new T.MeshStandardMaterial({
      roughness: .85, map: tex(64, 128, (x, w, h) => {
        x.fillStyle = base; x.fillRect(0, 0, w, h);
        for (let r = 0; r < 16; r++) for (let c = 0; c < 5; c++) { x.fillStyle = '#3d4a5c'; x.fillRect(c * 12 + 4, r * 8 + 2, 6, 5); x.fillStyle = sh; x.fillRect(c * 12 + 3, r * 8 + 7, 8, 1); }
      }),
    }));
    const blds = [[], [], [], []], roofs = [];
    scatter(Math.round(380 * Q), 14, 230, (x, y, z) => {
      const h = 14 + rng() ** 2 * 70, w = 14 + rng() * 18, d = 14 + rng() * 18;
      if (y < 1.2 || !roadClear(x, z, Math.hypot(w, d) / 2, -1, 0, 3)) return false; // none in the water
      const ry = Math.round(rng() * 4) * Math.PI / 2 + (rng() - .5) * .25;
      blds[Math.floor(rng() * 4)].push({ x, y: y + h / 2 - .5, z, sx: w, sy: h, sz: d, ry });
      roofs.push({ x, y: y + h + .35, z, sx: w * 1.04, sy: .7, sz: d * 1.04, ry });
    });
    blds.forEach((l, k) => inst(new T.BoxGeometry(1, 1, 1), mats[k], l));
    inst(new T.BoxGeometry(1, 1, 1), lam(0xb5553a), roofs);
  }
  function buildMesas() {
    const mesas = [];
    scatter(Math.round(110 * Q), 45, 320, (x, y, z) => {
      const h = 30 + rng() * 90, r = 14 + rng() * 34, rz2 = r * (.6 + rng() * .8);
      if (!roadClear(x, z, Math.max(r, rz2), -1, 0, 4)) return false;
      mesas.push({ x, y: y + h / 2 - 3, z, sx: r, sy: h, sz: rz2, ry: rng() * 6 });
    });
    const strata = tex(64, 256, (x, w, h) => { for (let y = 0; y < h; y += 4) { const v = 140 + Math.random() * 60; x.fillStyle = `rgb(${v + 40},${v * .55},${v * .35})`; x.fillRect(0, y, w, 4); } });
    strata.wrapS = T.RepeatWrapping;
    inst(new T.CylinderGeometry(.85, 1, 1, 7, 1), new T.MeshStandardMaterial({ map: strata, roughness: 1, flatShading: true }), mesas);
  }
  function buildPeaks(snowy) {
    const peaks = [];
    for (let k = 0; k < 26; k++) {
      for (let t = 0; t < 8; t++) {
        const a = k / 26 * Math.PI * 2 + rng() * .2, d = b.size * .7 + 500 + rng() * 500 + t * 120;
        const x = b.cx + Math.cos(a) * d, z = b.cz + Math.sin(a) * d, h = 220 + rng() * 380, sx = h * (.7 + rng() * .5), sz = h * (.7 + rng() * .5);
        if (!roadClear(x, z, Math.max(sx, sz), -1, 0, 30)) continue; // a cone never reaches the road
        peaks.push({ x, y: heightAt(x, z) + h / 2 - 20, z, sx, sy: h, sz, ry: rng() * 6 }); break;
      }
    }
    const g = new T.ConeGeometry(1, 1, 9, 4);
    const pc = [], gp = g.attributes.position;
    for (let k = 0; k < gp.count; k++) { const y = gp.getY(k); const c = y > .05 ? new T.Color(0xf6faff) : new T.Color(snowy ? 0xa9bccb : 0x6e7a72); pc.push(c.r, c.g, c.b); }
    g.setAttribute('color', new T.Float32BufferAttribute(pc, 3));
    inst(g, new T.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: .9 }), peaks, false);
  }
  function buildVolcanoTop() {
    const top = heightAt(0, 0);
    const lava = new T.Mesh(new T.CircleGeometry(38, 32).rotateX(-Math.PI / 2), new T.MeshStandardMaterial({ color: 0xff5010, emissive: 0xff3000, emissiveIntensity: 2.4 }));
    lava.position.set(0, top - 8, 0); group.add(lava);
    const glow = new T.PointLight(0xff5a20, 4, 600, 1.2); glow.position.set(0, top + 10, 0); scene.add(glow);
    const smokeMat = new T.MeshBasicMaterial({ color: 0x3a3036, transparent: true, opacity: .35, depthWrite: false });
    const puffs = [];
    for (let k = 0; k < 14; k++) { const m = new T.Mesh(new T.SphereGeometry(1, 10, 8), smokeMat.clone()); m.userData.p = k / 14; group.add(m); puffs.push(m); }
    anim.push((t, dt) => {
      glow.intensity = 3.5 + Math.sin(t * 2.3) * .8 + Math.sin(t * 7.1) * .3;
      for (const m of puffs) { m.userData.p = (m.userData.p + dt * .025) % 1; const p = m.userData.p; m.position.set(Math.sin(p * 9) * 12 + p * 60, top + p * 220, Math.cos(p * 7) * 12); m.scale.setScalar(12 + p * 70); m.material.opacity = .4 * Math.sin(p * Math.PI); }
    });
  }
  function buildIce() {
    const spikes = [];
    scatter(Math.round(120 * Q), 10, 160, (x, y, z) => { if (!roadClear(x, z, 3.5)) return false; spikes.push({ x, y: y + 2, z, sx: 1 + rng() * 2, sy: 4 + rng() * 9, sz: 1 + rng() * 2, rx: (rng() - .5) * .5, rz: (rng() - .5) * .5 }); });
    inst(new T.ConeGeometry(1, 1, 5), new T.MeshPhysicalMaterial({ color: 0xa8e4ff, roughness: .05, transmission: .4, transparent: true, opacity: .85, emissive: 0x1a4a6a, flatShading: true }), spikes);
  }
  function buildCoast() {
    // lighthouse & sailboats
    const lh = new T.Group(); const stripeT = tex(32, 128, (x, w, h) => { for (let k = 0; k < 8; k++) { x.fillStyle = k % 2 ? '#d4202f' : '#fff'; x.fillRect(0, k * 16, w, 16); } });
    const tower = new T.Mesh(new T.CylinderGeometry(3, 4.5, 34, 16), new T.MeshStandardMaterial({ map: stripeT })); tower.position.y = 17; tower.castShadow = true; lh.add(tower);
    const lamp = new T.Mesh(new T.SphereGeometry(3, 12, 10), new T.MeshStandardMaterial({ color: 0xffffcc, emissive: 0xffee99, emissiveIntensity: 2 })); lamp.position.y = 36; lh.add(lamp);
    const lx = b.x1 + 70, lz = b.cz; lh.position.set(lx, Math.max(heightAt(lx, lz), -2), lz); group.add(lh);
    const boats = [];
    for (let k = 0; k < 10; k++) boats.push({ x: b.x1 + 200 + rng() * 400, y: -2.5, z: b.z0 + rng() * (b.z1 - b.z0), s: 1, ry: rng() * 6 });
    inst(new T.ConeGeometry(4, 11, 3).translate(0, 7, 0), lam(0xffffff), boats);
    inst(new T.BoxGeometry(3, 1.5, 9), lam(0x8a4a2a), boats.map(p => ({ ...p, y: -2 })));
  }
  function buildTemples() {
    // stepped stone pyramids, broken columns and hanging vines
    const stone = lam(0x8a8f78, { flatShading: true }), moss = lam(0x4f7a3a, { flatShading: true });
    const steps = [], tops = [], cols = [];
    scatter(Math.round(26 * Q), 40, 200, (x, y, z) => {
      const base = 24 + rng() * 30, n = 4 + Math.floor(rng() * 3), ry = rng() * 6;
      if (!roadClear(x, z, base * .72, -1, 0, 3)) return false;
      for (let k = 0; k < n; k++) { const s2 = base * (1 - k / (n + 1)); steps.push({ x, y: y + k * 4 + 2, z, sx: s2, sy: 4, sz: s2, ry }); }
      tops.push({ x, y: y + n * 4 + 3, z, sx: base * .22, sy: 6, sz: base * .22, ry });
    });
    scatter(Math.round(90 * Q), 8, 60, (x, y, z) => { cols.push({ x, y: y + 2, z, sx: 1.4, sy: 3 + rng() * 6, sz: 1.4, rz: (rng() - .5) * .3 }); });
    inst(new T.BoxGeometry(1, 1, 1), stone, steps); inst(new T.BoxGeometry(1, 1, 1), moss, tops); inst(new T.CylinderGeometry(.5, .55, 1, 8), stone, cols);
    // stone arch over the start straight
    const i = Math.round(N * .04), l0 = track.leftLimit(i) - 1, l1 = track.rightLimit(i) + 1;
    const p0 = track.pos(i, l0), p1 = track.pos(i, l1), arch = new T.Group();
    for (const p of [p0, p1]) { const c = new T.Mesh(new T.BoxGeometry(2.4, 11, 2.4), stone); c.position.set(p.x, p.y + 5.5, p.z); c.castShadow = true; arch.add(c); }
    const span = Math.hypot(p1.x - p0.x, p1.z - p0.z), top = new T.Mesh(new T.BoxGeometry(span + 3, 2.2, 3), moss);
    top.position.set((p0.x + p1.x) / 2, Math.max(p0.y, p1.y) + 11.5, (p0.z + p1.z) / 2); top.rotation.y = track.hd[i] + Math.PI / 2; arch.add(top); group.add(arch);
  }
  function buildMoon() {
    // Earth hanging in the black sky, habitat domes, antennas and solar panels
    const earthT = tex(256, 128, (x, w, h) => {
      x.fillStyle = '#1f5fbf'; x.fillRect(0, 0, w, h);
      for (let k = 0; k < 40; k++) { x.fillStyle = k % 3 ? '#3f9a4a' : '#c9b37a'; x.beginPath(); x.ellipse(Math.random() * w, h * .2 + Math.random() * h * .6, 6 + Math.random() * 22, 4 + Math.random() * 12, Math.random() * 3, 0, 7); x.fill(); }
      x.fillStyle = 'rgba(255,255,255,.75)'; for (let k = 0; k < 60; k++) { x.beginPath(); x.ellipse(Math.random() * w, Math.random() * h, 4 + Math.random() * 18, 1 + Math.random() * 3, 0, 0, 7); x.fill(); }
      x.fillStyle = '#fff'; x.fillRect(0, 0, w, 7); x.fillRect(0, h - 7, w, 7);
    }, false);
    const earth = new T.Mesh(new T.SphereGeometry(160, 32, 24), new T.MeshBasicMaterial({ map: earthT, fog: false }));
    earth.position.set(b.cx - 1500, 900, b.cz - 2200); earth.rotation.z = .4; scene.add(earth);
    anim.push((t, dt) => { earth.rotation.y += dt * .01; });
    const domeM = new T.MeshPhysicalMaterial({ color: 0xcfe6ff, roughness: .1, metalness: .2, transparent: true, opacity: .55, emissive: 0x2a5a8a, emissiveIntensity: .4 });
    const baseM = lam(0xd8dce4, { metalness: .4, roughness: .5 }), panelM = new T.MeshStandardMaterial({ color: 0x1a2a6a, metalness: .6, roughness: .25, emissive: 0x0a1440 });
    const domes = [], rings = [], panels = [], masts = [], beacons = [];
    scatter(Math.round(40 * Q), 25, 180, (x, y, z) => {
      const r = 6 + rng() * 12; if (!roadClear(x, z, r * 1.1 + 1.5, -1, 0, 2)) return false; domes.push({ x, y, z, s: r }); rings.push({ x, y: y + .4, z, sx: r * 1.08, sy: .8, sz: r * 1.08 });
      if (rng() < .6) { masts.push({ x: x + r, y: y + 7, z, sx: .3, sy: 14, sz: .3 }); beacons.push({ x: x + r, y: y + 14.4, z, s: .6 }); }
    });
    scatter(Math.round(60 * Q), 12, 120, (x, y, z) => { if (!roadClear(x, z, 3.6)) return false; panels.push({ x, y: y + 1.6, z, sx: 6, sy: .15, sz: 3, rx: -.5, ry: rng() * 6 }); });
    inst(new T.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), domeM, domes, false);
    inst(new T.CylinderGeometry(1, 1, 1, 24), baseM, rings);
    inst(new T.BoxGeometry(1, 1, 1), panelM, panels); inst(new T.BoxGeometry(1, 1, 1), baseM, masts);
    const bm = inst(new T.SphereGeometry(1, 10, 8), new T.MeshStandardMaterial({ color: 0xff3030, emissive: 0xff2020, emissiveIntensity: 3 }), beacons, false);
    if (bm) anim.push(t => { bm.material.emissiveIntensity = (Math.sin(t * 4) > 0) ? 4 : .3; });
  }
  function buildBillboards() {
    const ads = ['APEX', 'TURBO COLA', 'HYPER FUEL', 'NITRO+', 'GRIP TYRES', 'VOLT'];
    for (let k = 0; k < 8; k++) {
      const i = Math.floor((k + .5) / 8 * N), side = k % 2 ? 1 : -1;
      const lat = side < 0 ? track.leftLimit(i) - 3 : track.rightLimit(i) + 3;
      const x = xs[i] + rx[i] * lat, z = zs[i] + rz[i] * lat, y = yAt(i, lat);
      if (!roadClear(x, z, 7.5, i, Math.ceil(24 / stp), 1)) continue;
      const t = tex(256, 96, (c, w, h) => {
        const hue = (k * 57) % 360; c.fillStyle = `hsl(${hue},80%,50%)`; c.fillRect(0, 0, w, h); c.fillStyle = '#fff'; c.font = 'bold 40px "Barlow Condensed", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(ads[k % ads.length], w / 2, h / 2 + 2);
      }, false);
      const bb = new T.Mesh(new T.PlaneGeometry(14, 5), new T.MeshStandardMaterial({ map: t, emissive: night ? 0xffffff : 0, emissiveMap: night ? t : null, emissiveIntensity: .7, side: T.DoubleSide }));
      bb.position.set(x, y + 6, z);
      bb.lookAt(xs[i], y + 6, zs[i]);
      group.add(bb);
      for (const s of [-1, 1]) { const p = new T.Mesh(new T.BoxGeometry(.3, 6, .3), lam(0x444444)); p.position.set(x + Math.sin(track.hd[i]) * s * 6, y + 3, z + Math.cos(track.hd[i]) * s * 6); group.add(p); }
    }
  }
  function buildBridges() {
    // decks over another part of the track: concrete girders, parapets and piers beside the road below
    if (!track.def.cross) return;
    const piers = [], girders = [], deck = [];
    const under = i => {
      for (let j = 0; j < N; j += 2) {
        let di = Math.abs(i - j); di = Math.min(di, N - di);
        if (di < 60 || ys[j] > ys[i] - 5) continue;
        if ((xs[j] - xs[i]) ** 2 + (zs[j] - zs[i]) ** 2 < (W + 30) ** 2) return j;
      }
      return -1;
    };
    for (let i = 0; i < N; i += 2) {
      if (under(i) < 0) continue;
      const hd = track.hd[i];
      girders.push({ x: xs[i], y: ys[i] - 1.1, z: zs[i], sx: W + 3, sy: 1.6, sz: track.step * 2 + .05, ry: hd });
      if (i % 8 === 0) for (const lat of [-W / 2 - 1, W / 2 + 1]) {
        const x = xs[i] + rx[i] * lat, z = zs[i] + rz[i] * lat, r = terrainAt(x, z);
        if (!roadClear(x, z, 1.4, i, 30, 1)) continue; // never on the road below
        const top = yAt(i, lat) - 1.6;
        if (top - r.h > 1.5) piers.push({ x, y: (top + r.h) / 2, z, sx: 1.6, sy: top - r.h, sz: 2.2, ry: hd });
      }
      deck.push(i);
    }
    const conc = lam(night ? 0x4a4e5a : 0x9a9a9e);
    inst(new T.BoxGeometry(1, 1, 1), conc, girders);
    inst(new T.BoxGeometry(1, 1, 1), conc, piers);
    // piers along the elevated approach as well
    const more = [];
    for (let i = 0; i < N; i += 10) {
      for (const lat of [-W / 2 + .5, W / 2 - .5]) {
        const x = xs[i] + rx[i] * lat, z = zs[i] + rz[i] * lat, r = terrainAt(x, z);
        if (!roadClear(x, z, .9, i, 30, 1)) continue; // never on another pass of the road
        const top = yAt(i, lat) - 2.8;
        if (top - r.h > 2) more.push({ x, y: (top + r.h) / 2, z, sx: 1.3, sy: top - r.h, sz: 1.3 });
      }
    }
    inst(new T.CylinderGeometry(.5, .6, 1, 10), conc, more);
  }

  // ── weather particles ──
  let weatherFx = null;
  if (rain || snow) {
    const n = Math.round((rain ? 6000 : 4000) * Q);
    const g = new T.BufferGeometry(), p = new Float32Array(n * 3);
    for (let k = 0; k < n; k++) { p[k * 3] = (Math.random() - .5) * 120; p[k * 3 + 1] = Math.random() * 60; p[k * 3 + 2] = (Math.random() - .5) * 120; }
    g.setAttribute('position', new T.BufferAttribute(p, 3));
    const m = new T.PointsMaterial({ color: rain ? 0xaabbd0 : 0xffffff, size: rain ? .18 : .45, transparent: true, opacity: rain ? .6 : .9, depthWrite: false });
    const pts = new T.Points(g, m); pts.frustumCulled = false; scene.add(pts);
    weatherFx = { pts, n, rain };
  }

  // ── public API ──
  const W0 = {
    scene, sun, hemi, heightAt, night, rain, snow, lightMats, gantry,
    gripMul: rain ? .88 : snow ? .94 : 1,
    setStartLights(n, green) {
      lightMats.forEach((m, k) => {
        if (green) { m.color.set(0x063010); m.emissive.set(0x1fff5a); }
        else if (k < n) { m.color.set(0x400808); m.emissive.set(0xff1414); }
        else { m.color.set(0x1a0606); m.emissive.set(0x000000); }
      });
    },
    focus(x, y, z) {
      sun.position.set(x + sunDir.x * 150, y + sunDir.y * 150, z + sunDir.z * 150);
      sun.target.position.set(x, y, z); sun.target.updateMatrixWorld();
    },
    update(t, dt, cam) {
      for (const f of anim) f(t, dt);
      sky.position.copy(cam.position);
      if (weatherFx) {
        const a = weatherFx.pts.geometry.attributes.position, arr = a.array, sp = weatherFx.rain ? 38 : 4;
        for (let k = 0; k < weatherFx.n; k++) {
          arr[k * 3 + 1] -= sp * dt; if (!weatherFx.rain) { arr[k * 3] += Math.sin(t + k) * dt * .8; }
          if (arr[k * 3 + 1] < 0) arr[k * 3 + 1] += 60;
        }
        a.needsUpdate = true;
        const px = weatherFx.pts.position;
        // wrap particle box around camera
        px.set(Math.round(cam.position.x / 120) * 120, cam.position.y - 25, Math.round(cam.position.z / 120) * 120);
      }
    },
    dispose() {
      scene.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) { const ms = Array.isArray(o.material) ? o.material : [o.material]; for (const m of ms) { if (m.map) m.map.dispose(); m.dispose(); } } });
    },
  };
  return W0;
}

function buildWallTexture(kind) {
  return tex(256, 64, (x, w, h) => {
    if (kind === 'tires') {
      x.fillStyle = '#1a1a1a'; x.fillRect(0, 0, w, h);
      for (let r = 0; r < 2; r++) for (let c = 0; c < 8; c++) { x.fillStyle = (c + r) % 2 ? '#d4202f' : '#f0f0f0'; x.beginPath(); x.arc(c * 32 + 16 + (r ? 16 : 0), r * 32 + 16, 13, 0, 7); x.fill(); x.fillStyle = '#111'; x.beginPath(); x.arc(c * 32 + 16 + (r ? 16 : 0), r * 32 + 16, 6, 0, 7); x.fill(); }
    } else if (kind === 'armco') {
      const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#9aa3ad'); g.addColorStop(.3, '#e9eef2'); g.addColorStop(.5, '#8c959f'); g.addColorStop(.7, '#e1e6ea'); g.addColorStop(1, '#6e7781');
      x.fillStyle = g; x.fillRect(0, 0, w, h); x.fillStyle = '#4a4f55'; for (let c = 0; c < 4; c++) x.fillRect(c * 64, 0, 6, h);
    } else if (kind === 'neon') {
      x.fillStyle = '#05060c'; x.fillRect(0, 0, w, h);
      x.fillStyle = '#ff2bd6'; x.fillRect(0, 8, w, 6); x.fillStyle = '#2bf3ff'; x.fillRect(0, h - 16, w, 6);
      for (let c = 0; c < 8; c++) { x.fillStyle = c % 2 ? '#2bf3ff' : '#ff2bd6'; x.fillRect(c * 32 + 10, 22, 12, 20); }
    } else if (kind === 'rock') {
      speckle(x, w, h, '#7a4a32', .3, 2500, 4); x.fillStyle = '#ffd23f'; for (let c = 0; c < 4; c++) { x.fillRect(c * 64, 0, 32, 10); }
    } else if (kind === 'ice') {
      const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#e6f6ff'); g.addColorStop(1, '#8ccbe8'); x.fillStyle = g; x.fillRect(0, 0, w, h);
      x.fillStyle = '#2f7fd8'; for (let c = 0; c < 8; c++) x.fillRect(c * 32, 0, 16, 8);
    } else { // logs
      for (let r = 0; r < 3; r++) { const g = x.createLinearGradient(0, r * 21, 0, r * 21 + 21); g.addColorStop(0, '#8a5a32'); g.addColorStop(.5, '#b07a48'); g.addColorStop(1, '#5a3a20'); x.fillStyle = g; x.fillRect(0, r * 21, w, 21); }
    }
  });
}

function makeTreeKit(kind, night) {
  const L = (c, e = {}) => new T.MeshStandardMaterial({ color: c, roughness: .9, flatShading: true, ...e });
  const trunk = c => ({ geo: new T.CylinderGeometry(.25, .45, 4, 6).translate(0, 2, 0), mat: L(c) });
  switch (kind) {
    case 'jungle': return [{ geo: new T.CylinderGeometry(.35, .6, 9, 6).translate(0, 4.5, 0), mat: L(0x5a4630) }, { geo: mergeGeometries([new T.IcosahedronGeometry(3.6, 0).scale(1.4, .6, 1.4).translate(0, 9.5, 0), new T.IcosahedronGeometry(2.6, 0).scale(1.3, .7, 1.3).translate(1.8, 7.8, 1), new T.IcosahedronGeometry(2.4, 0).scale(1.3, .7, 1.3).translate(-1.7, 8.2, -.8)]), mat: L(0x2f6e2a) }];
    case 'broadleaf': return [trunk(0x6a4a30), { geo: mergeGeometries([new T.IcosahedronGeometry(3, 0).translate(0, 5.5, 0), new T.IcosahedronGeometry(2.2, 0).translate(1.2, 7, .5)]), mat: L(0x3f8a32) }];
    case 'sakura': return [trunk(0x5a3a2a), { geo: mergeGeometries([new T.IcosahedronGeometry(3.2, 0).translate(0, 5.5, 0), new T.IcosahedronGeometry(2.3, 0).translate(-1.3, 6.8, .7)]), mat: L(0xffb3d1, { emissive: night ? 0x331020 : 0x000000 }) }];
    case 'pine': return [trunk(0x5a3e2a), { geo: mergeGeometries([new T.ConeGeometry(3, 6, 7).translate(0, 5, 0), new T.ConeGeometry(2.2, 5, 7).translate(0, 8, 0)]), mat: L(0x2e5a32) }];
    case 'snowpine': return [trunk(0x5a3e2a), { geo: mergeGeometries([new T.ConeGeometry(3, 6, 7).translate(0, 5, 0), new T.ConeGeometry(2.2, 5, 7).translate(0, 8, 0)]), mat: L(0x2a4a3a) }, { geo: new T.ConeGeometry(1.4, 2.6, 7).translate(0, 10, 0), mat: L(0xffffff) }];
    case 'palm': {
      const leaves = []; for (let k = 0; k < 6; k++) { const g = new T.ConeGeometry(.9, 5, 4).rotateZ(Math.PI / 2 + .5).translate(2.4, 8.2, 0).rotateY(k / 6 * Math.PI * 2); leaves.push(g); }
      return [{ geo: new T.CylinderGeometry(.22, .4, 9, 6).translate(0, 4.5, 0).rotateZ(.08), mat: L(0x8a6a42) }, { geo: mergeGeometries(leaves), mat: L(0x3f9a3a) }];
    }
    case 'cactus': return [{ geo: mergeGeometries([new T.CylinderGeometry(.5, .6, 6, 8).translate(0, 3, 0), new T.CylinderGeometry(.35, .35, 2.4, 8).translate(1.2, 3.6, 0), new T.CylinderGeometry(.35, .35, 1, 8).rotateZ(Math.PI / 2).translate(.7, 2.6, 0), new T.CylinderGeometry(.3, .3, 2, 8).translate(-1, 4.2, 0), new T.CylinderGeometry(.3, .3, .8, 8).rotateZ(Math.PI / 2).translate(-.6, 3.4, 0)]), mat: L(0x3f7a3a) }];
    case 'dead': return [{ geo: mergeGeometries([new T.CylinderGeometry(.2, .4, 6, 5).translate(0, 3, 0), new T.CylinderGeometry(.1, .18, 3, 5).rotateZ(.8).translate(.9, 4.5, 0), new T.CylinderGeometry(.1, .18, 2.4, 5).rotateZ(-.9).translate(-.8, 5, 0)]), mat: L(0x1e1618) }];
    default: return [];
  }
}
