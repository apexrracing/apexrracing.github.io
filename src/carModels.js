// Procedural car models. Body parts live in `body` (so suspension can roll/pitch
// it) while wheels stay planted. Ported & upgraded from the original game.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { LOFT } from './carLofts.js';
import { skinById } from './config.js';

const T = THREE;
const texCache = {};
function canvasTex(key, w, h, fn) {
  if (texCache[key]) return texCache[key];
  const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d'));
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; texCache[key] = t; return t;
}
const shadowTex = () => canvasTex('shadow', 64, 64, x => {
  const g = x.createRadialGradient(32, 32, 2, 32, 32, 32); g.addColorStop(0, 'rgba(0,0,0,.55)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64);
});

// rounded box with optional taper toward the top
function RB(w, h, l, r, tp = 0) {
  const g = new T.BoxGeometry(w, h, l, 6, 6, 6), p = g.attributes.position, n = g.attributes.normal, v = new T.Vector3(), c = new T.Vector3();
  const hx = w / 2 - r, hy = h / 2 - r, hz = l / 2 - r;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i); c.set(Math.max(-hx, Math.min(hx, v.x)), Math.max(-hy, Math.min(hy, v.y)), Math.max(-hz, Math.min(hz, v.z)));
    v.sub(c).normalize(); n.setXYZ(i, v.x, v.y, v.z); v.multiplyScalar(r).add(c);
    const k = v.y / h + .5; p.setXYZ(i, v.x * (1 - tp * k), v.y, v.z * (1 - tp * 1.2 * k));
  }
  g.computeVertexNormals();
  return g;
}


const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

// Side silhouettes in (z as a fraction of half-length, y in metres), front bumper → over the top → rear bumper.
// cab: greenhouse polygon · roof: indices of the roof run · bp: B-pillar z · hl/tl: [y, x-fraction (0 = full bar), width-fraction, height]
// grille: [y, width-fraction, height] · wr/ww: wheel radius/width · wb: wheel z as fraction of half-length
export const SPECS = {
  gt: {
    body: [[1, .30], [1, .52], [.97, .64], [.86, .72], [.6, .8], [.36, .88], [.1, .93], [-.4, .95], [-.75, .94], [-.95, .88], [-1, .72], [-1, .34]],
    cab: [[.36, .86], [.1, 1.18], [-.15, 1.26], [-.45, 1.2], [-.85, .94], [-.85, .86]], roof: [1, 3], belt: .9,
    wr: .35, ww: .3, hl: [.64, .62, .2, .07], tl: [.8, .62, .22, .06], grille: [.45, .5, .12], stripe: 1, pipes: 2, spokes: 5,
  },
  hatch: {
    body: [[1, .3], [1, .5], [.96, .62], [.88, .7], [.58, .8], [.38, .86], [-.2, .9], [-.8, .93], [-.97, .95], [-1, .9], [-1, .36]],
    cab: [[.4, .86], [.1, 1.36], [-.64, 1.4], [-.98, 1.0], [-.98, .9]], roof: [1, 2], belt: .9, bp: -.2, tumble: .3,
    wr: .31, ww: .26, hl: [.68, .6, .24, .08], tl: [.88, .8, .14, .16], grille: [.48, .56, .12], spokes: 6, rim: 'dark', nose: .24, wb: .66, skirt: 's',
  },
  retro: {
    body: [[1, .3], [1, .64], [.96, .74], [.4, .84], [-.1, .88], [-.6, .9], [-.97, .86], [-1, .8], [-1, .34]],
    cab: [[.36, .84], [.08, 1.2], [-.3, 1.24], [-.62, .9], [-.62, .86]], roof: [1, 2], belt: .86, bp: -.1, tumble: .3,
    wr: .33, ww: .28, hl: [.62, .74, .15, .12], round: .13, tl: [.72, 0, .86, .08], grille: [.56, .42, .14], stripe: 1, pipes: 2, spokes: 8, nose: .2,
  },
  muscle: {
    body: [[1, .34], [1, .72], [.96, .78], [.35, .86], [-.6, .88], [-.98, .9], [-1, .76], [-1, .36]],
    cab: [[.32, .84], [.04, 1.22], [-.3, 1.25], [-.6, .88], [-.6, .84]], roof: [1, 2], belt: .87, tumble: .2,
    wr: .37, ww: .36, hl: [.68, .74, .13, .1], tl: [.8, 0, .9, .1], grille: [.68, .5, .12], scoop: 's', stripe: 1, pipes: 2, spokes: 5, rim: 'dark', nose: .06,
  },
  rally: {
    body: [[1, .34], [1, .58], [.95, .7], [.68, .82], [.42, .9], [0, .94], [-.92, .96], [-1, .92], [-1, .38]],
    cab: [[.42, .88], [.14, 1.36], [-.2, 1.44], [-.85, 1.42], [-.97, 1.05], [-.97, .9]], roof: [1, 3], belt: .92, bp: -.18, tumble: .3,
    wr: .35, ww: .3, hl: [.72, .62, .2, .08], tl: [.8, .84, .12, .18], grille: [.55, .5, .14], scoop: 'd', spokes: 6, skirt: 's', wb: .62, nose: .22,
  },
  kaze: {
    body: [[1, .3], [1, .46], [.95, .58], [.78, .66], [.4, .74], [-.2, .82], [-.7, .86], [-.96, .86], [-1, .74], [-1, .34]],
    cab: [[.28, .8], [0, 1.12], [-.28, 1.16], [-.6, 1.08], [-.88, .88], [-.88, .82]], roof: [1, 3], belt: .84, bp: -.2, tumble: .34,
    wr: .35, ww: .32, hl: [.58, .68, .22, .05], tl: [.78, .7, .2, .07], grille: [.4, .6, .1], stripe: 1, pipes: 1, spokes: 6, rim: 'dark', nose: .3, skirt: 's',
  },
  proto: {
    body: [[1, .24], [1, .36], [.88, .46], [.6, .56], [.3, .62], [0, .7], [-.3, .82], [-.7, .86], [-.95, .86], [-1, .62], [-1, .28]],
    cab: [[.4, .6], [.15, .96], [-.1, 1.04], [-.4, .96], [-.7, .82], [-.7, .7], [.4, .56]], roof: [1, 3], belt: .7, tumble: .34, cabW: .62,
    wr: .36, ww: .36, hl: [.44, .76, .18, .04], tl: [.78, 0, .92, .04], grille: [.3, .7, .08], stripe: 1, pipes: 1, spokes: 10, rim: 'dark', wb: .62, nose: .22,
  },
  apex: {
    body: [[1, .26], [1, .38], [.94, .46], [.66, .56], [.38, .66], [0, .74], [-.34, .84], [-.72, .88], [-.96, .84], [-1, .64], [-1, .28]],
    cab: [[.4, .64], [.14, .98], [-.12, 1.05], [-.42, .98], [-.78, .84], [-.78, .74], [.4, .6]], roof: [1, 3], belt: .72, tumble: .36, cabW: .68,
    wr: .37, ww: .37, hl: [.48, .74, .22, .045], tl: [.8, 0, .94, .045], grille: [.34, .72, .09], stripe: 1, pipes: 2, spokes: 5, rim: 'dark', wb: .6, nose: .32,
  },
  hyper: {
    body: [[1, .26], [1, .42], [.92, .52], [.64, .62], [.3, .7], [-.2, .8], [-.6, .88], [-.95, .88], [-1, .72], [-1, .3]],
    cab: [[.44, .66], [.18, 1.0], [-.08, 1.08], [-.38, 1.0], [-.8, .86], [-.8, .76], [.44, .6]], roof: [1, 3], belt: .74, tumble: .34, cabW: .7,
    wr: .37, ww: .36, hl: [.5, .72, .2, .05], tl: [.78, 0, .9, .05], grille: [.36, .7, .1], pipes: 2, spokes: 10, rim: 'dark', wb: .62, nose: .26,
  },
};

function extrudeX(shape, width, bs, bt, taper) {
  const depth = Math.max(.01, width - 2 * bt);
  let g = new T.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelSize: bs, bevelThickness: bt, bevelSegments: 3, curveSegments: 16 });
  g.rotateY(-Math.PI / 2); g.translate(depth / 2, 0, 0);
  g.deleteAttribute('normal'); g.deleteAttribute('uv');
  g = mergeVertices(g, 1e-4);
  if (taper) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setX(i, taper(p.getX(i), p.getY(i), p.getZ(i))); }
  g.computeVertexNormals();
  return g;
}
// z (fraction) of the front (dir 1) or rear (dir -1) face at height y
function profZ(bp, y, dir) {
  const n = bp.length;
  for (let k = 0; k < n - 1; k++) {
    const a = dir > 0 ? bp[k] : bp[n - 1 - k], b = dir > 0 ? bp[k + 1] : bp[n - 2 - k];
    if (y >= a[1] && y <= b[1]) return a[0] + (b[0] - a[0]) * ((y - a[1]) / ((b[1] - a[1]) || 1));
  }
  return dir;
}
// top-surface height at z fraction
function profY(bp, zf) {
  let best = .5;
  for (let k = 0; k < bp.length - 1; k++) {
    const a = bp[k], b = bp[k + 1];
    if ((zf <= a[0] && zf >= b[0]) || (zf >= a[0] && zf <= b[0])) { const y = a[1] + (b[1] - a[1]) * ((zf - a[0]) / ((b[0] - a[0]) || 1)); best = Math.max(best, y); }
  }
  return best;
}

// wheel: profiled tyre, multi-spoke rim, brake disc (all spinning) + a fixed brake caliper
const wheelGeo = {};
const TYRE_M = new T.MeshStandardMaterial({ color: 0x141414, roughness: .88 });
const BARREL_M = new T.MeshStandardMaterial({ color: 0x2a2d33, metalness: .6, roughness: .4, side: T.DoubleSide });
const DISC_M = new T.MeshStandardMaterial({ color: 0x8a8d92, metalness: .8, roughness: .35 });
function makeWheel(r, w, sx, rimMat, spokes, calMat, monster) {
  const key = [r, w, sx, spokes, monster].join();
  const G = wheelGeo[key] ||= (() => {
    const o = sx * (w / 2 - .03);
    const pts = [[r * .7, -w / 2], [r * .9, -w / 2], [r * .985, -w / 2 + .05], [r, -w * .28], [r, w * .28], [r * .985, w / 2 - .05], [r * .9, w / 2], [r * .7, w / 2]].map(([a, b]) => new T.Vector2(a, b));
    const tyre = new T.LatheGeometry(pts, 32).rotateZ(Math.PI / 2);
    const parts = [new T.TorusGeometry(r * .69, .028, 6, 32).rotateY(Math.PI / 2).translate(o, 0, 0), new T.CylinderGeometry(r * .17, r * .2, .09, 14).rotateZ(Math.PI / 2).translate(o, 0, 0)];
    for (let k = 0; k < spokes; k++) parts.push(new T.BoxGeometry(.045, r * .54, monster ? .14 : spokes > 7 ? .045 : .08).translate(0, r * .4, 0).rotateX(k / spokes * Math.PI * 2).translate(o - sx * .015, 0, 0));
    const rim = mergeGeometries(parts.map(g => g.toNonIndexed()));
    const barrel = new T.CylinderGeometry(r * .7, r * .7, w * .86, 24, 1, true).rotateZ(Math.PI / 2);
    const disc = new T.CylinderGeometry(r * .56, r * .56, .03, 24).rotateZ(Math.PI / 2).translate(sx * (w / 2 - .13), 0, 0);
    const cal = new T.BoxGeometry(.09, r * .34, r * .22).translate(sx * (w / 2 - .12), r * .36, r * .2);
    const out = { tyre, rim, barrel, disc, cal };
    for (const g of Object.values(out)) g.userData.keep = true;
    return out;
  })();
  const spin = new T.Group();
  const t = new T.Mesh(G.tyre, TYRE_M); t.castShadow = true;
  spin.add(t, new T.Mesh(G.rim, rimMat), new T.Mesh(G.barrel, BARREL_M), new T.Mesh(G.disc, DISC_M));
  const caliper = new T.Mesh(G.cal, calMat);
  return { spin, caliper };
}

const SPHERE = new T.SphereGeometry(1, 18, 14);
const BOX = new T.BoxGeometry(1, 1, 1);


// ── skins: livery patterns are drawn in the body paint shader from the car-space position of each pixel, so they
// follow any body shape and any two colours (body and stripe). Tier 2 and 3 add parts; tier 3 adds flake and underglow.
const SKIN_FN = `
float h21(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
vec2 skinPat(int p, vec3 q) {
  float ax = abs(q.x); vec2 r = vec2(0.0);
  if (p == 1) r.x = step(0.1, ax) * step(ax, 0.34);
  else if (p == 2) r.x = step(ax, 0.24) + step(0.31, ax) * step(ax, 0.35);
  else if (p == 3) { float band = step(0.34, q.y) * step(q.y, 0.62) * step(0.5, ax); r.x = band * mod(floor(q.z * 7.0) + floor(q.y * 18.0), 2.0); }
  else if (p == 4) { float reach = clamp((q.z + 0.6) / 2.4, 0.0, 1.0); float top = 0.36 + 0.42 * reach + 0.07 * sin(q.z * 11.0 + q.y * 7.0); r.x = step(0.45, ax) * step(0.28, q.y) * step(q.y, top) * step(-0.6, q.z); }
  else if (p == 5) { float n = sin(q.x * 5.0 + sin(q.z * 4.0) * 1.3) + sin(q.z * 6.0 + cos(q.x * 7.0)) + sin((q.x + q.z) * 3.3); r.x = step(0.7, n); r.y = step(n, -1.1) * 0.8; }
  else if (p == 6) r.x = smoothstep(0.2, 2.2, -q.z);
  else if (p == 7) r.x = step(0.5, ax) * step(0.55, fract(q.y * 13.0)) * smoothstep(-0.8, 2.0, -q.z);
  else if (p == 8) { float reg = max(max(step(0.5, q.z), step(q.z, -0.9)), step(1.0, q.y)) * step(0.5, q.y); r.y = reg * (0.62 + 0.14 * mod(floor(q.x * 70.0) + floor(q.z * 70.0 + q.y * 20.0), 2.0)); }
  else if (p == 9) r.x = step(0.93, q.y);
  else if (p == 10) { float rr = length(vec2(q.z + 0.1, q.y - 0.56)); r.x = step(0.5, ax) * (1.0 - step(0.24, rr)); }
  return r;
}`;
const SKIN_APPLY = `
{ vec2 mk = clamp(skinPat(uP1, vSkin) + skinPat(uP2, vSkin), 0.0, 1.0);
  diffuseColor.rgb = mix(diffuseColor.rgb, uCol2, mk.x);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.1, mk.y);
  diffuseColor.rgb *= 1.0 + uFlake * 0.12 * (h21(floor(vSkin.xz * 90.0) + floor(vSkin.y * 90.0) * 7.0) - 0.5); }`;
const glowTex = () => canvasTex('glow', 64, 64, x => {
  const g = x.createRadialGradient(32, 32, 4, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,.0)'); g.addColorStop(.62, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64);
});
const rc = new T.Raycaster();
function applySkin(root, body, d, c, skin) {
  const inv = new T.Matrix4(), paint = c.paint;
  const U = { uSkinInv: { value: inv }, uCol2: { value: c.stripe.color }, uP1: { value: skin.pat[0] || 0 }, uP2: { value: skin.pat[1] || 0 }, uFlake: { value: skin.flake ? 1 : 0 } };
  paint.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSkin;\nuniform mat4 uSkinInv;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vSkin = (uSkinInv * modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vSkin;\nuniform vec3 uCol2;\nuniform int uP1;\nuniform int uP2;\nuniform float uFlake;\n' + SKIN_FN).replace('#include <color_fragment>', '#include <color_fragment>\n' + SKIN_APPLY);
  };
  paint.customProgramCacheKey = () => 'skin';
  // the pattern stays fixed on the body: update its inverse matrix before the paint is drawn
  paint.onBeforeRender = () => { inv.copy(body.matrixWorld).invert(); paint.uniformsNeedUpdate = true; };
  paint.needsUpdate = true;
  // parts: placed against the real body surface found by short rays
  root.updateMatrixWorld(true);
  const hit = (ox, oy, oz, dx, dy, dz) => { rc.set(new T.Vector3(ox, oy, oz), new T.Vector3(dx, dy, dz)); const h = rc.intersectObjects(body.children, false)[0]; return h ? h.point : null; };
  const Wd = c.Wd, Ln = c.Ln, out = {};
  const box = (w, h, l, x, y, z, m) => { const o = new T.Mesh(BOX, m); o.scale.set(w, h, l); o.position.set(x, y, z); o.castShadow = true; body.add(o); return o; };
  if (skin.parts.includes('skirts')) {
    const p = hit(4, .3, 0, -1, 0, 0), x0 = p ? p.x : Wd / 2 - .04;
    for (const sx of [-1, 1]) box(.07, .1, Ln * .4, sx * (x0 + .01), .27, -Ln * .02, c.dark);
  }
  if (skin.parts.includes('splitter')) {
    const p = hit(0, .3, Ln, 0, 0, -1), z0 = p ? p.z : Ln / 2;
    box(Wd * .94, .035, .34, 0, .12, z0 - .05, c.dark);
  }
  if (skin.parts.includes('lightbar')) {
    const p = hit(0, 6, -Ln * .06, 0, -1, 0), y0 = p ? p.y : 2;
    box(Wd * .52, .09, .16, 0, y0 + .08, -Ln * .06, c.dark);
    for (let k = -3; k <= 3; k++) box(Wd * .52 / 8, .07, .06, k * Wd * .52 / 7.5, y0 + .09, -Ln * .06 + .1, c.head);
  }
  if (skin.parts.includes('underglow')) {
    const m = new T.MeshBasicMaterial({ map: glowTex(), color: c.stripe.color.clone(), transparent: true, opacity: .9, blending: T.AdditiveBlending, depthWrite: false });
    const g = new T.Mesh(new T.PlaneGeometry(Wd * 1.5, Ln * 1.25).rotateX(-Math.PI / 2), m); g.position.y = .08; g.renderOrder = 1; root.add(g); out.glow = m;
  }
  return out;
}

export function buildCar(d, col, st, opts = {}) {
  const root = new T.Group(), body = new T.Group();
  root.add(body);
  const Wd = d.wd, Ln = d.len, H = d.h || (d.wing ? 1 : 1.25);
  const paint = new T.MeshPhysicalMaterial({ color: col, metalness: .45, roughness: .32, clearcoat: 1, clearcoatRoughness: .12 });
  const stripe = new T.MeshPhysicalMaterial({ color: st, metalness: .3, roughness: .35, clearcoat: .8 });
  const glass = new T.MeshPhysicalMaterial({ color: 0x0e1822, metalness: .2, roughness: .05, clearcoat: 1, emissive: 0x061018 });
  const tail = new T.MeshStandardMaterial({ color: 0xff2030, emissive: 0xaa0010, emissiveIntensity: 1 });
  const head = new T.MeshStandardMaterial({ color: 0xfff6d8, emissive: 0xfff0c0, emissiveIntensity: .8 });
  const dark = new T.MeshStandardMaterial({ color: 0x14171c, roughness: .6 });
  const chrome = new T.MeshStandardMaterial({ color: 0xd6dbe0, metalness: 1, roughness: .18 });
  const matCache = new Map();
  const mat = (c, e) => {
    if (c === col) return paint; if (c === st) return stripe;
    const k = c + ':' + (e || 0); if (!matCache.has(k)) matCache.set(k, new T.MeshStandardMaterial({ color: c, emissive: e || 0, roughness: .4, metalness: .15 })); return matCache.get(k);
  };
  const add = (m, cast = true) => { m.castShadow = cast; body.add(m); return m; };
  const M = (w, h, k, x, y, z, c, e, rx) => { const m = add(new T.Mesh(BOX, typeof c === 'object' ? c : mat(c, e))); m.scale.set(w, h, k); m.position.set(x, y, z); if (rx) m.rotation.x = rx; return m; };
  const B = (ge, x, y, z, m) => { const o = add(new T.Mesh(ge, m)); o.position.set(x, y, z); return o; };
  const S = (sx, sy, sz, x, y, z, c) => { const m = add(new T.Mesh(SPHERE, typeof c === 'object' ? c : mat(c))); m.scale.set(sx, sy, sz); m.position.set(x, y, z); return m; };
  const E = (sh, w, bs, bt, m) => {
    const ge = new T.ExtrudeGeometry(sh, { depth: w - 2 * bt, bevelEnabled: true, bevelSize: bs, bevelThickness: bt, bevelSegments: 3, curveSegments: 10 });
    ge.rotateY(-Math.PI / 2); ge.translate((w - 2 * bt) / 2, 0, 0); return add(new T.Mesh(ge, m));
  };
  const rod = (x0, y0, z0, x1, y1, z1, th, c) => { // thin bar between two points
    const m = add(new T.Mesh(BOX, typeof c === 'object' ? c : mat(c)), false), len = Math.hypot(x1 - x0, y1 - y0, z1 - z0);
    m.scale.set(th, th, len); m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); m.lookAt(x1 + body.position.x, y1, z1); return m;
  };
  const extra = {};
  let lift = 0; // body lift (monster truck)
  let profileY = null;

  if (d.open) {
    // open-wheel single-seater: monocoque, nose cone, sidepods, airbox, halo, exposed suspension and two wings
    const wx = Wd / 2 + .02, wzO = .32 * Ln;
    // floor and tub
    B(RB(Wd * .78, .05, Ln * .72, .02), 0, .2, -Ln * .02, dark);
    B(RB(.56, .34, Ln * .5, .14), 0, .46, Ln * .02, paint);
    // nose cone: tapers to a rounded tip
    const nose = add(new T.Mesh(new T.CylinderGeometry(.075, .24, Ln * .34, 14).rotateX(Math.PI / 2), paint)); nose.scale.y = .72; nose.position.set(0, .36, Ln * .36);
    S(.085, .07, .1, 0, .35, Ln * .52, paint);
    // sidepods with dark intakes and cooling slats
    for (const sx of [-1, 1]) {
      B(RB(.52, .3, Ln * .3, .14), sx * .52, .42, -Ln * .1, paint);
      M(.34, .17, .06, sx * .53, .46, Ln * .045, 0x0b0d10);
      B(RB(.3, .14, Ln * .28, .06), sx * .4, .58, -Ln * .18, paint);
    }
    // cockpit surround, headrest and driver
    B(RB(.38, .12, .62, .05), 0, .66, -Ln * .0, dark);
    S(.16, .165, .17, 0, .72, -Ln * .045, 0xf4f4f4); S(.13, .1, .1, 0, .735, -Ln * .02, 0x10151c);
    M(.32, .2, .08, 0, .78, -Ln * .13, dark);
    // halo
    rod(-.2, .68, Ln * .03, -.05, .98, Ln * .1, .045, dark); rod(.2, .68, Ln * .03, .05, .98, Ln * .1, .045, dark);
    rod(-.2, .68, -Ln * .06, -.2, .94, -Ln * .06, .04, dark); rod(.2, .68, -Ln * .06, .2, .94, -Ln * .06, .04, dark);
    rod(-.2, .94, -Ln * .06, -.05, .98, Ln * .1, .04, dark); rod(.2, .94, -Ln * .06, .05, .98, Ln * .1, .04, dark);
    rod(-.05, .98, Ln * .1, .05, .98, Ln * .1, .05, dark);
    // airbox / engine cover down to the tail
    B(RB(.3, .46, Ln * .28, .12), 0, .8, -Ln * .21, paint); M(.22, .2, .05, 0, .88, -Ln * .075, 0x050607);
    B(RB(.34, .3, Ln * .3, .12, .3), 0, .52, -Ln * .36, paint);
    M(.1, .1, .3, 0, .42, -Ln / 2 - .05, chrome);
    // front wing: main plane, flap and endplates
    M(Wd * 1.04, .035, .5, 0, .17, Ln / 2 - .03, stripe); M(Wd * .98, .03, .22, 0, .26, Ln / 2 - .1, paint);
    for (const sx of [-1, 1]) { M(.04, .22, .6, sx * Wd * .52, .26, Ln / 2 - .05, stripe); rod(sx * .1, .3, Ln * .38, sx * Wd * .42, .2, Ln / 2 - .1, .035, dark); }
    // rear wing (it is the car's animated aero part)
    const foil = new T.Group(); foil.position.set(0, .98, -Ln / 2 + .22); body.add(foil);
    const w1 = new T.Mesh(new T.BoxGeometry(Wd * .94, .04, .34), stripe); w1.castShadow = true; foil.add(w1);
    const w2 = new T.Mesh(new T.BoxGeometry(Wd * .94, .03, .22), paint); w2.position.set(0, .13, .07); foil.add(w2);
    for (const sx of [-1, 1]) { const ep = new T.Mesh(new T.BoxGeometry(.04, .34, .5), dark); ep.position.set(sx * Wd * .47, .05, 0); foil.add(ep); }
    M(.07, .5, .1, 0, .7, -Ln / 2 + .26, dark); M(Wd * .5, .05, .2, 0, .24, -Ln / 2 + .12, dark);
    extra.aero = foil;
    M(Wd * .3, .05, .04, 0, .58, -Ln / 2 + .02, tail);
    // suspension wishbones to every wheel
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const z0 = sz * wzO, yb = .46;
      for (const dz of [-.2, .2]) { rod(sx * .26, yb, z0 + dz, sx * (wx - .12), .36, z0, .035, dark); }
      rod(sx * .3, yb + .16, z0, sx * (wx - .12), .5, z0, .03, chrome);
    }
  } else if (LOFT[d.id] && !SPECS[d.id]) {
    profileY = LOFT[d.id]({ Wd, Ln, L2: Ln / 2, add, M, B, S, rod, RB, paint, stripe, glass, tail, head, dark, chrome, mat, body, num: opts.number });
    profileY.custom = true;
  } else if (d.shape === 'bug' && !SPECS.bug) {
    S(Wd * .55, .43, Ln * .56, 0, .60, 0, paint);
    S(Wd * .48, .34, Ln * .25, 0, .70, Ln * .34, paint);
    S(Wd * .48, .32, Ln * .24, 0, .69, -Ln * .35, paint);
    S(Wd * .45, .49, Ln * .34, 0, .98, -Ln * .02, paint);
    S(Wd * .40, .39, Ln * .30, 0, 1.06, -Ln * .035, glass);
    S(Wd * .37, .30, .075, 0, 1.05, Ln * .255, 0xa8c8d4);
    S(Wd * .36, .29, .075, 0, 1.04, -Ln * .285, 0x7899a9);
    for (const sx of [-1, 1]) {
      S(.045, .25, Ln * .215, sx * Wd * .445, 1.03, -Ln * .035, 0x91b4c2);
      S(Wd * .20, .265, Ln * .18, sx * Wd * .43, .48, Ln * .335, paint);
      S(Wd * .20, .265, Ln * .18, sx * Wd * .43, .48, -Ln * .335, paint);
      const hl = B(new T.CylinderGeometry(.18, .18, .085, 24).rotateX(Math.PI / 2), sx * Wd * .34, .73, Ln * .505, head);
      S(.115, .09, .075, sx * Wd * .35, .69, -Ln * .50, tail);
      M(.045, .06, Ln * .56, sx * Wd * .535, .39, 0, chrome);
    }
    S(Wd * .37, .105, Ln * .25, 0, 1.385, -Ln * .035, paint);
    B(new T.CylinderGeometry(.10, .10, .04, 24).rotateX(Math.PI / 2), 0, .73, Ln * .535, chrome);
    for (let k = 0; k < 6; k++) M(Wd * .36, .018, .035, 0, .66 - k * .043, -Ln * .50, 0x33393d);
    M(Wd * 1.14, .075, .16, 0, .34, Ln * .54, chrome); M(Wd * 1.14, .075, .16, 0, .34, -Ln * .54, chrome);
  } else if (d.shape === 'volt' && !SPECS.volt) {
    const sh = new T.Shape(); sh.moveTo(-Ln * .54, .25); sh.lineTo(-Ln * .54, .39); sh.quadraticCurveTo(-Ln * .49, .48, -Ln * .38, .53); sh.lineTo(-Ln * .27, .72);
    sh.quadraticCurveTo(-Ln * .12, .93, Ln * .10, .92); sh.quadraticCurveTo(Ln * .27, .87, Ln * .37, .63); sh.lineTo(Ln * .53, .34); sh.lineTo(Ln * .52, .24); sh.closePath();
    E(sh, Wd, .045, .065, paint);
    B(RB(Wd * 1.04, .14, Ln * .92, .07), 0, .30, 0, dark);
    const cn = new T.Shape(); cn.moveTo(-Ln * .31, .56); cn.quadraticCurveTo(-Ln * .29, .84, -Ln * .12, .94); cn.quadraticCurveTo(Ln * .05, 1.00, Ln * .28, .68); cn.lineTo(Ln * .34, .59); cn.closePath();
    E(cn, Wd * .74, .022, .04, glass);
    M(Wd * 1.13, .055, .22, 0, .27, Ln * .50, dark); M(Wd * .78, .026, .46, 0, .47, Ln * .30, stripe);
    for (const sx of [-1, 1]) {
      M(Wd * .28, .045, .10, sx * Wd * .30, .43, Ln * .485, head);
      M(.10, .09, Ln * .58, sx * Wd * .49, .43, 0, 0x202a35);
      S(.20, .15, .56, sx * Wd * .39, .49, -Ln * .15, paint);
      M(.075, .13, .32, sx * Wd * .48, .47, -Ln * .11, 0x09131d);
    }
    M(Wd * .91, .05, .045, 0, .57, -Ln * .535, tail);
    M(Wd * 1.06, .08, .22, 0, .29, -Ln * .51, dark);
    M(Wd * .86, .035, .28, 0, .77, -Ln * .49, paint);
    for (const sx of [-1, 1]) M(.055, .29, .07, sx * Wd * .35, .72, -Ln * .47, 0x303b47);
  } else if (d.shape === 'monster') {
    // pickup truck on huge wheels: long hood, cab, open bed with roll hoop, bull bar, stacks and a roof light bar
    lift = 1.05;
    const Y = lift;
    M(Wd * .3, .25, Ln * .9, 0, .9, 0, dark);                                        // chassis rail
    B(RB(Wd * .8, .42, Ln * .94, .12), 0, .62 + Y, 0, paint);                         // lower body
    B(RB(Wd * .76, .3, Ln * .36, .1), 0, 1.0 + Y, Ln * .3, paint);                    // hood
    M(Wd * .5, .08, Ln * .16, 0, 1.17 + Y, Ln * .31, dark);                           // hood scoop
    B(RB(Wd * .74, .62, Ln * .34, .14), 0, 1.22 + Y, -Ln * .04, paint);               // cab
    B(RB(Wd * .72, .4, Ln * .22, .1, .25), 0, 1.3 + Y, Ln * .055, glass);            // windscreen
    B(RB(Wd * .72, .34, Ln * .15, .08), 0, 1.3 + Y, -Ln * .2, glass);                 // rear window
    for (const sx of [-1, 1]) B(RB(.06, .34, Ln * .24, .03), sx * Wd * .375, 1.28 + Y, -Ln * .05, glass); // side windows
    B(RB(Wd * .46, .08, Ln * .2, .03), 0, 1.58 + Y, -Ln * .05, paint);                // roof panel
    M(Wd * .7, .06, Ln * .26, 0, .98 + Y, -Ln * .3, 0x0a0b0d);                        // bed floor
    for (const sx of [-1, 1]) B(RB(.08, .3, Ln * .3, .03), sx * Wd * .39, 1.1 + Y, -Ln * .3, paint);
    B(RB(Wd * .78, .3, .08, .03), 0, 1.1 + Y, -Ln * .46, paint);                      // tailgate
    M(.3, .02, Ln * .8, 0, 1.0 + Y, 0, stripe);                                         // racing stripe
    for (const sx of [-1, 1]) { M(.05, .1, Ln * .8, sx * Wd * .405, .74 + Y, 0, stripe); M(.4, .13, .06, sx * Wd * .27, .98 + Y, Ln * .485, head); M(.05, .14, .06, sx * Wd * .33, .8 + Y, -Ln * .475, tail); }
    // grille, bull bar and bumpers
    M(Wd * .5, .26, .05, 0, .8 + Y, Ln * .475, 0x0b0d10);
    for (const x of [-.4, 0, .4]) B(new T.CylinderGeometry(.045, .045, .5, 10), x, .78 + Y, Ln * .52, chrome);
    M(Wd * .72, .05, .05, 0, 1.0 + Y, Ln * .52, chrome); M(Wd * .72, .05, .05, 0, .6 + Y, Ln * .52, chrome);
    M(Wd * .82, .16, .14, 0, .48 + Y, -Ln * .485, dark);
    // roll hoop over the bed, exhaust stacks, roof light bar
    for (const sx of [-1, 1]) { M(.06, .6, .06, sx * Wd * .34, 1.5 + Y, -Ln * .2, chrome); B(new T.CylinderGeometry(.06, .06, .8, 12), sx * Wd * .43, 1.5 + Y, -Ln * .17, chrome); }
    M(Wd * .72, .06, .06, 0, 1.8 + Y, -Ln * .2, chrome);
    for (let k = 0; k < 5; k++) M(.2, .13, .1, (k - 2) * .27, 1.72 + Y, Ln * .04, 0xfff4b0, 0xffe680);
    // lifted axles, shocks and links
    for (const sx of [-1, 1]) for (const z of [-.32, .32]) { const s = M(.12, 1.1, .12, sx * Wd * .3, .95, z * Ln, chrome); s.rotation.z = sx * .35; }
    for (const z of [-.32, .32]) M(Wd * 1.16, .16, .22, 0, .95, z * Ln, dark);
  } else {
    // realistic body: extruded side silhouette with wheel-arch cut-outs, plan-view taper and tumblehome
    const sp = SPECS[d.id] || SPECS.gt, L2 = Ln / 2, wz = (sp.wb ?? .64) * L2, ar = sp.wr + .07, wyy = sp.wr;
    profileY = sp;
    const sh = new T.Shape(), bp = sp.body;
    sh.moveTo(bp[0][0] * L2, bp[0][1]);
    for (let k = 1; k < bp.length; k++) sh.lineTo(bp[k][0] * L2, bp[k][1]);
    // underside from the rear bumper forward, arching over each wheel
    const clr = .24;
    sh.lineTo(-wz - ar, clr);
    sh.absarc(-wz, Math.max(wyy, clr), ar, Math.PI, 0, true);
    sh.lineTo(-wz + ar, clr); sh.lineTo(wz - ar, clr);
    sh.absarc(wz, Math.max(wyy, clr), ar, Math.PI, 0, true);
    sh.lineTo(wz + ar, clr); sh.lineTo(bp[0][0] * L2, clr);
    sh.closePath();
    const yTop = Math.max(...bp.map(p => p[1]));
    const bodyTaper = (x, y, z) => {
      const zf = Math.abs(z) / L2, ends = Math.max(0, (zf - .72) / .28);
      const top = Math.max(0, (y - .45) / Math.max(.1, yTop - .45));
      return x * (1 - (sp.nose ?? .14) * ends * ends) * (1 - .07 * top * top);
    };
    const bodyGeo = extrudeX(sh, Wd, .05, .05, bodyTaper);
    add(new T.Mesh(bodyGeo, paint));
    // racing stripe: the same silhouette, narrow and a hair proud of the paint
    if (sp.stripe) { const sg = extrudeX(sh, .5, .05, .02, bodyTaper); sg.scale(1, 1.008, 1.004); sg.translate(0, -.003, 0); add(new T.Mesh(sg, stripe), false); }
    // dark arch liners fill the tunnel the arch cut-outs leave
    for (const z of [-wz, wz]) { const l = add(new T.Mesh(new T.CylinderGeometry(ar - .01, ar - .01, Wd * .82, 20, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateX(Math.PI / 2), dark), false); l.position.set(0, wyy, z); }
    // greenhouse: tinted glass, painted roof and pillars
    const cp = sp.cab, belt = sp.belt, roofY = Math.max(...cp.map(p => p[1]));
    const cw = Wd * (sp.cabW ?? .84), tumble = sp.tumble ?? .24;
    const cabTaper = (x, y) => x * (1 - tumble * clamp((y - belt) / (roofY - belt), 0, 1));
    const gsh = new T.Shape(); gsh.moveTo(cp[0][0] * L2, cp[0][1]); for (let k = 1; k < cp.length; k++) gsh.lineTo(cp[k][0] * L2, cp[k][1]); gsh.closePath();
    add(new T.Mesh(extrudeX(gsh, cw, .03, .03, cabTaper), glass));
    const [r0, r1] = sp.roof, rsh = new T.Shape();
    rsh.moveTo(cp[r0][0] * L2, cp[r0][1] + .012);
    for (let k = r0 + 1; k <= r1; k++) rsh.lineTo(cp[k][0] * L2, cp[k][1] + .012);
    for (let k = r1; k >= r0; k--) rsh.lineTo(cp[k][0] * L2 * .985, cp[k][1] - .07);
    rsh.closePath();
    add(new T.Mesh(extrudeX(rsh, cw * 1.012, .02, .02, cabTaper), paint));
    const pillar = (a, b2, th) => {
      const z0 = a[0] * L2, y0 = a[1], z1 = b2[0] * L2, y1 = b2[1], len = Math.hypot(z1 - z0, y1 - y0), ym = (y0 + y1) / 2;
      for (const sx of [-1, 1]) {
        const m = add(new T.Mesh(BOX, paint)); m.scale.set(.07, .06, len + .04);
        m.position.set(sx * cabTaper(cw / 2 + .012, ym), ym, (z0 + z1) / 2); m.rotation.x = -Math.atan2(y1 - y0, z1 - z0);
        m.rotation.z = sx * tumble * .55 * th;
      }
    };
    pillar(cp[0], cp[r0], 1); pillar(cp[r1], cp[r1 + 1], 1);
    if (sp.bp != null) { const z = sp.bp * L2; for (const sx of [-1, 1]) { const ym = (belt + roofY) / 2, m = add(new T.Mesh(BOX, dark)); m.scale.set(.05, roofY - belt - .02, .09); m.position.set(sx * cabTaper(cw / 2 + .015, ym), ym, z); m.rotation.z = sx * tumble * .5; } }
    // lights, grille, trim
    const fz = y => profZ(bp, y, 1) * L2, rz = y => profZ(bp, y, -1) * L2;
    const [hy, hx, hw, hh] = sp.hl;
    for (const sx of [-1, 1]) {
      if (sp.round) { // round headlamps in a chrome ring
        const lx = sx * Wd / 2 * hx * .92, lz = fz(hy) + .02;
        B(new T.CylinderGeometry(sp.round, sp.round, .14, 20).rotateX(Math.PI / 2), lx, hy, lz - .02, head).castShadow = false;
        B(new T.TorusGeometry(sp.round + .012, .02, 8, 24), lx, hy, lz + .04, chrome).castShadow = false;
        continue;
      }
      const l = M(Wd * hw, hh, .1, sx * Wd / 2 * hx * .92, hy, fz(hy) + .015, head); l.castShadow = false;
      const d2 = M(Wd * hw * .9, .025, .08, sx * Wd / 2 * hx * .92, hy - hh * .5 - .02, fz(hy - hh * .5) + .02, 0xbfe8ff, 0x9fd8ff); d2.castShadow = false;
    }
    const [ty, tx, tw, th2] = sp.tl;
    if (tx === 0) M(Wd * tw, th2, .08, 0, ty, rz(ty) - .015, tail);
    else for (const sx of [-1, 1]) M(Wd * tw, th2, .08, sx * Wd / 2 * tx * .92, ty, rz(ty) - .015, tail);
    const [gy, gw, gh] = sp.grille;
    M(Wd * gw, gh, .08, 0, gy, fz(gy) + .01, 0x0b0d10); M(Wd * gw + .05, .03, .09, 0, gy + gh / 2, fz(gy + gh / 2) + .012, chrome);
    // splitter, diffuser, side skirts, exhausts, mirrors
    M(Wd * .92, .05, .3, 0, clr + .02, fz(.36) - .1, dark); M(Wd * .8, .12, .25, 0, clr + .06, rz(.36) + .08, dark);
    for (const sx of [-1, 1]) {
      M(.06, .09, wz * 2 - ar * 2 - .1, sx * (Wd / 2 - .01), clr + .05, 0, sp.skirt === 's' ? stripe : dark);
      const mz = cp[0][0] * L2 - .1, my = belt + .1;
      M(.2, .1, .14, sx * (cabTaper(cw / 2, my) + .13), my, mz, paint); M(.1, .03, .06, sx * (cabTaper(cw / 2, my) + .05), my - .03, mz, dark);
      for (let e = 0; e < (sp.pipes ?? 1); e++) B(new T.CylinderGeometry(.055, .055, .2, 12).rotateX(Math.PI / 2), sx * (Wd * .28 + e * .14), clr + .08, rz(.36) - .02, chrome);
    }
    if (sp.scoop) M(Wd * .26, .09, .7, 0, profY(bp, .55) + .04, .55 * L2, sp.scoop === 's' ? stripe : dark);
    // race number roundel on the roof
    if (opts.number != null) {
      const n = new T.Mesh(new T.PlaneGeometry(.62, .62).rotateX(-Math.PI / 2).rotateY(Math.PI), new T.MeshBasicMaterial({
        map: canvasTex('num' + opts.number, 64, 64, x => { x.fillStyle = '#fff'; x.beginPath(); x.arc(32, 32, 30, 0, 7); x.fill(); x.fillStyle = '#111'; x.font = 'bold 34px sans-serif'; x.textAlign = 'center'; x.fillText(opts.number, 32, 44); }),
      }));
      const rz0 = (cp[r0][0] + cp[r1][0]) / 2 * L2; n.position.set(0, roofY + .025, rz0); body.add(n);
    }
  }
  if (profileY?.custom && profileY.roof && opts.number != null) { // race number roundel on the roof
    const n = new T.Mesh(new T.PlaneGeometry(.5, .5).rotateX(-Math.PI / 2).rotateY(Math.PI), new T.MeshBasicMaterial({
      map: canvasTex('num' + opts.number, 64, 64, x => { x.fillStyle = '#fff'; x.beginPath(); x.arc(32, 32, 30, 0, 7); x.fill(); x.fillStyle = '#111'; x.font = 'bold 34px sans-serif'; x.textAlign = 'center'; x.fillText(opts.number, 32, 44); }),
    }));
    n.position.set(0, profileY.roof[0] + .02, profileY.roof[1]); body.add(n);
  }
  if (d.wing && !d.open && profileY?.deck) { // a small active spoiler blade on the tail of a lofted body
    const foil = new T.Group(); foil.position.set(0, profileY.deck[0] + .05, profileY.deck[1]); body.add(foil);
    const blade = new T.Mesh(new T.BoxGeometry(Wd * .78, .035, .3), stripe); blade.castShadow = true; foil.add(blade);
    for (const sx of [-1, 1]) { const ep = new T.Mesh(new T.BoxGeometry(.03, .11, .3), dark); ep.position.set(sx * Wd * .39, .03, 0); foil.add(ep); }
    extra.aero = foil;
  } else if (d.wing && !d.open) {
    const deck = profileY?.deck ? profileY.deck[0] : profileY ? profY(profileY.body, -.9) : 1, wy = deck + (d.open ? .3 : .2), wz2 = -Ln / 2 + .28;
    const foil = new T.Group(); foil.position.set(0, wy, wz2); body.add(foil);
    const wingM = new T.Mesh(new T.BoxGeometry(Wd * .96, .05, .42), stripe); wingM.castShadow = true; foil.add(wingM);
    for (const sx of [-1, 1]) { const ep = new T.Mesh(new T.BoxGeometry(.04, .22, .5), dark); ep.position.set(sx * Wd * .48, -.04, 0); foil.add(ep); M(.05, wy - deck, .08, sx * Wd * .28, deck + (wy - deck) / 2, wz2 + .05, dark); }
    extra.aero = foil;
  }
  if (d.id === 'rally' && !profileY?.custom) {
    const roofY = profileY ? Math.max(...profileY.cab.map(p => p[1])) : 1.3;
    M(.5, .12, .6, 0, roofY + .06, -Ln * .02, dark);
    for (const x of [-.45, -.15, .15, .45]) B(new T.CylinderGeometry(.12, .12, .1, 14).rotateX(Math.PI / 2), x, profY(profileY.body, .85) + .12, Ln * .44, head);
    for (const s2 of [-1, 1]) M(.4, .34, .03, s2 * Wd * .36, .26, -Ln * .32 - .45, dark);
  }

  // wheels
  const wheels = [], steer = [];
  const monster = d.shape === 'monster';
  const ws = profileY || {};
  const wr = monster ? .95 : ws.wr || .4, ww = monster ? .75 : ws.ww || .38, wy = wr;
  const wzF = profileY ? (profileY.wb ?? .64) * Ln / 2 : .32 * Ln;
  const skin = opts.skin ? (typeof opts.skin === 'string' ? skinById(opts.skin) : opts.skin) : null;
  const rimMat0 = d.rally && !ws.custom ? new T.MeshStandardMaterial({ color: 0xf2f2f2, metalness: .3, roughness: .4 }) : ws.rim === 'dark' ? new T.MeshStandardMaterial({ color: 0x24272c, metalness: .7, roughness: .35 }) : ws.rim === 'white' ? new T.MeshStandardMaterial({ color: 0xf2f2f2, metalness: .3, roughness: .4 }) : chrome;
  const rimMat = skin && skin.car === d.id && skin.wheel ? new T.MeshStandardMaterial(skin.wheel === 'gold' ? { color: 0xd9a82b, metalness: .95, roughness: .25 } : skin.wheel === 'chrome' ? { color: 0xe8edf2, metalness: 1, roughness: .12 } : { color: st, metalness: .6, roughness: .3 }) : rimMat0;
  for (const sx of [-1, 1]) for (const zs of [-1, 1]) {
    const pv = new T.Group();
    pv.position.set(sx * (monster ? Wd * .58 : profileY ? Wd / 2 - ww * .42 : Wd / 2 + .02), wy, zs * wzF);
    const w = makeWheel(wr, ww, sx, rimMat, ws.spokes ?? (monster ? 6 : 5), stripe, monster);
    pv.add(w.caliper); pv.add(w.spin); root.add(pv);
    wheels.push(w.spin); if (zs > 0) steer.push(pv);
  }
  // blob shadow
  const sh = new T.Mesh(new T.PlaneGeometry(Wd * 1.6, Ln * 1.2).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ map: shadowTex(), transparent: true, depthWrite: false }));
  sh.position.y = .06; sh.renderOrder = -1; root.add(sh);

  const sk = skin && skin.car === d.id ? applySkin(root, body, d, { paint, stripe, dark, head, Wd, Ln }, skin) : {};
  if (!opts.noMerge) mergeBody(body); // noMerge: for comparing against the unmerged parts
  root.userData = { glow: sk.glow || null, rimAccent: skin && skin.wheel === 'accent' && skin.car === d.id ? rimMat : null, skinId: skin ? skin.id : null, body, wheels, steer, paint, stripe, tail, head, extra, wheelR: wr, lift, flaps: [], aero: extra.aero || null, len: Ln, wd: Wd, height: monster ? 2.8 : 1.5, exhaustZ: -Ln / 2 - .1, exhaustY: monster ? .9 + lift : .32 };
  return root;
}

// A car is built from 50–70 small parts but only uses a dozen or so materials. The fixed parts on the
// body never move on their own, so glue every group that shares a material (and shadow setting) into a
// single mesh: one draw call each instead of one per part. Wheels, the active wing and anything with
// children are left alone because they move.
const _m = new T.Matrix4();
function mergeBody(body) {
  body.updateMatrix();
  const groups = new Map();
  for (const o of body.children) {
    if (!o.isMesh || o.children.length || o.renderOrder) continue;
    let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
    if (!g.attributes.normal) g.computeVertexNormals();
    g.clearGroups(); g.morphAttributes = {};
    o.updateMatrix(); g.applyMatrix4(o.matrix);
    if (_m.copy(o.matrix).determinant() < 0) { // mirrored part: restore the triangle winding
      for (const a of Object.values(g.attributes)) { const s = a.itemSize, arr = a.array; for (let i = 0; i < a.count; i += 3) for (let k = 0; k < s; k++) { const t = arr[(i + 1) * s + k]; arr[(i + 1) * s + k] = arr[(i + 2) * s + k]; arr[(i + 2) * s + k] = t; } }
    }
    const key = o.material.uuid + (o.castShadow ? 's' : '') + (g.attributes.uv ? 'u' : '');
    if (!groups.has(key)) groups.set(key, { mat: o.material, cast: o.castShadow, parts: [], src: [] });
    const e = groups.get(key); e.parts.push(g); e.src.push(o);
  }
  for (const e of groups.values()) {
    if (e.src.length < 2) { for (const g of e.parts) g.dispose(); continue; } // a lone part gains nothing
    const merged = mergeGeometries(e.parts);
    for (const g of e.parts) g.dispose();
    if (!merged) continue;
    for (const o of e.src) { body.remove(o); if (o.geometry !== SPHERE && o.geometry !== BOX && !o.geometry.userData.keep) o.geometry.dispose(); }
    const m = new T.Mesh(merged, e.mat); m.castShadow = e.cast; body.add(m);
  }
}

export function repaint(car, col, st) {
  const u = car.userData; u.paint.color.set(col); u.stripe.color.set(st);
  if (u.glow) u.glow.color.set(st);
  if (u.rimAccent) u.rimAccent.color.set(st);
}

export function ghostify(car) {
  const m = new T.MeshBasicMaterial({ color: 0x7fd4ff, transparent: true, opacity: .28, depthWrite: false });
  car.traverse(o => { if (o.isMesh) { o.material = m; o.castShadow = false; } });
  return car;
}

export function disposeCar(car) {
  car.traverse(o => {
    if (o.isMesh) {
      if (o.geometry !== SPHERE && o.geometry !== BOX && !o.geometry.userData.keep) o.geometry.dispose();
      for (const m of [].concat(o.material)) if (m && !m.map && m !== TYRE_M && m !== BARREL_M && m !== DISC_M) m.dispose();
    }
  });
}
