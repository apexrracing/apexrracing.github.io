// Lofted car bodies: smooth cross-section stacks instead of extruded silhouettes. Used by the cars that
// need an organic shape (hatch, retro coupe, bug, roadster, prancing-horse supercar, classic 911).
import * as THREE from 'three';
import { toCreasedNormals, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
const T = THREE;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

// ── lofted bodies ──
// A body is a stack of rounded cross-sections along z (rear → front). Each key is
// [z, halfWidth, yBottom, yTop, widestFrac?, topExponent?]; the section is widest at `widestFrac` of its
// height, rounder on top (exponent 2 = ellipse, higher = boxier) and flatter underneath.
export function keyFn(keys, fi, lin = true) { // interpolation of one key field over z: straight lines between keys (crisp, wedge-like bodies) or cubic Hermite (soft)
  const n = keys.length, tan = keys.map((k, i) => {
    const a = keys[Math.max(0, i - 1)], b = keys[Math.min(n - 1, i + 1)];
    return b[0] === a[0] ? 0 : (b[fi] - a[fi]) / (b[0] - a[0]);
  });
  return z => {
    if (z <= keys[0][0]) return keys[0][fi];
    if (z >= keys[n - 1][0]) return keys[n - 1][fi];
    let i = 0; while (keys[i + 1][0] < z) i++;
    const k0 = keys[i], k1 = keys[i + 1], h = k1[0] - k0[0], t = (z - k0[0]) / h, t2 = t * t, t3 = t2 * t;
    if (lin) return k0[fi] + (k1[fi] - k0[fi]) * t;
    return (2 * t3 - 3 * t2 + 1) * k0[fi] + (t3 - 2 * t2 + t) * h * tan[i] + (-2 * t3 + 3 * t2) * k1[fi] + (t3 - t2) * h * tan[i + 1];
  };
}
// how boxy the body cross-sections are: 1 = the old rounded blobs, higher = crisp shoulders and sills
const EDGE = 1.75, CREASE = 24 * Math.PI / 180;
const sgnp = (v, p) => Math.sign(v) * Math.abs(v) ** p;
export function loftGeo(keys, o = {}) {
  const edge = o.edge ?? EDGE, seg = o.seg ?? (edge > 1.3 ? 32 : 36), step = o.step ?? (edge > 1.3 ? .16 : .08), F = [1, 2, 3, 4, 5].map(fi => keyFn(keys.map(k => [k[0], k[1], k[2], k[3], k[4] ?? o.f ?? .4, k[5] ?? o.nt ?? 2.6]), fi, o.lin ?? edge > 1.3));
  const z0 = keys[0][0], z1 = keys[keys.length - 1][0], n = Math.max(3, Math.round((z1 - z0) / step) + 1), nb = (o.nb ?? 5) * (1 + (edge - 1) * .9);
  const zs = Array.from({ length: n }, (_, i) => z0 + (z1 - z0) * i / (n - 1));
  if (o.lin ?? edge > 1.3) for (const k of keys) { let j = 0; for (let q = 1; q < zs.length; q++) if (Math.abs(zs[q] - k[0]) < Math.abs(zs[j] - k[0])) j = q; if (j > 0 && j < zs.length - 1) zs[j] = k[0]; }
  const pos = [], idx = [];
  for (let i = 0; i < n; i++) {
    const z = zs[i], w = Math.max(.001, F[0](z)), a = F[1](z), b = Math.max(a + .005, F[2](z)), f = clamp(F[3](z), .05, .95), nt = Math.min(14, Math.max(1.6, F[4](z)) * (1 + (edge - 1) * clamp((F[4](z) - 2.5) / 1.2, 0, 1)));
    const ym = a + (b - a) * f;
    for (let k = 0; k < seg; k++) {
      const ph = k / seg * Math.PI * 2, c = Math.cos(ph), sn = Math.sin(ph);
      pos.push(sgnp(c, 2 / (sn >= 0 ? nt : nb)) * w, sn >= 0 ? ym + (b - ym) * Math.abs(sn) ** (2 / nt) : ym - (ym - a) * Math.abs(sn) ** (2 / nb), z);
    }
  }
  const idx1 = []; // faces the caller wants in the second material (paint) — o.second(z, sin) → bool
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < seg; k++) {
    const A = i * seg + k, B = i * seg + (k + 1) % seg, C = (i + 1) * seg + k, D = (i + 1) * seg + (k + 1) % seg;
    const two = o.second && o.second((zs[i] + zs[i + 1]) / 2, Math.sin((k + .5) / seg * Math.PI * 2));
    (two ? idx1 : idx).push(A, B, C, B, D, C);
  }
  for (const [ring, flip] of [[0, 1], [n - 1, 0]]) { // end caps
    const base = pos.length / 3; let cy = 0; for (let k = 0; k < seg; k++) cy += pos[(ring * seg + k) * 3 + 1];
    pos.push(0, cy / seg, pos[ring * seg * 3 + 2]);
    for (let k = 0; k < seg; k++) { const A = ring * seg + k, B = ring * seg + (k + 1) % seg; idx.push(...(flip ? [base, B, A] : [base, A, B])); }
  }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setIndex(idx.concat(idx1)); g.addGroup(0, idx.length, 0); if (idx1.length) g.addGroup(idx.length, idx1.length, 1);
  g.computeVertexNormals(); g.userData.loft = true; return g;
}
// hard edges: split the normals wherever neighbouring faces turn by more than the crease angle
export function sharp(g) {
  const n = toCreasedNormals(g, CREASE); n.userData.loft = false;
  return mergeVertices(n, 1e-4);
}
// cut wheel arches into a lofted body: [{ z, y, r }] — body below the arch curve is lifted to it
export function archify(g, arches) {
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const z = p.getZ(i), y = p.getY(i);
    for (const a of arches) { const dz = Math.abs(z - a.z); if (dz < a.r) { const ya = a.y + Math.sqrt(a.r * a.r - dz * dz); if (y < ya) p.setY(i, ya); } }
  }
  g.computeVertexNormals(); return g;
}

export const LOFT = {};
const soft = (k, o = {}) => loftGeo(k, { edge: 1, ...o });

// dark liner tunnels behind the wheel arches
function liners(C, wz, wy, ar, w) {
  for (const z of [-wz, wz]) { const l = C.add(new T.Mesh(new T.CylinderGeometry(ar - .01, ar - .01, w, 20, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateX(Math.PI / 2), C.dark), false); l.position.set(0, wy, z); }
}

// a thin raised ribbon (racing stripe) that follows the top line of a lofted body between z0 and z1
function ribbon(C, topFn, z0, z1, hw, mat, lift = .008, x = 0) {
  const keys = []; const n = Math.max(2, Math.round(Math.abs(z1 - z0) / .12));
  for (let i = 0; i <= n; i++) { const z = Math.min(z0, z1) + Math.abs(z1 - z0) * i / n, y = topFn(z); keys.push([z, hw, y - .035, y + lift, .3, 8]); }
  const m = C.add(new T.Mesh(loftGeo(keys, { seg: 12, step: .12, nb: 8 }), mat), false); m.position.x = x; return m;
}
const mesh = (C, g, m, cast = true) => C.add(new T.Mesh(g.userData.loft ? sharp(g) : g, m), cast);


// door cut lines, handle and mirror on both flanks of a lofted body: zF/zR = front/rear door cut, zH = handle z
function doors(C, bodyK, zF, zR, zH, o = {}) {
  const W = keyFn(bodyK, 1), A = keyFn(bodyK, 2), Tp = keyFn(bodyK, 3), dk = 0x07090c, hd = o.handle ?? 0x1b1e23;
  for (const sx of [-1, 1]) {
    for (const z of [zF, zR]) {
      const a = A(z), t = Tp(z), ym = a + (t - a) * .4, h = (t - a) * (o.span ?? .5);
      C.M(.014, h, .016, sx * (W(z) + .003), ym + (o.dy ?? 0), z, dk);
    }
    const zm = (zF + zR) / 2, a = A(zm), t = Tp(zm), ym = a + (t - a) * .4;
    C.M(.012, .014, Math.abs(zF - zR), sx * (W(zm) + .003), ym - (t - a) * (o.span ?? .5) / 2 + (o.dy ?? 0), zm, dk);
    C.M(.03, .035, .16, sx * (W(zH) + .008), ym + (t - a) * .12, zH, hd);
  }
}
const mirror = (C, x, y, z, col) => { for (const sx of [-1, 1]) { C.M(.045, .028, .08, sx * (x - .07), y - .01, z, C.dark); const m = C.M(.15, .085, .1, sx * x, y, z, col); m.rotation.y = -sx * .2; } };

// ── Hot Hatch: a Golf GTI / Civic Type R style three-door, short and tall with a steep tailgate ──
LOFT.hatch = C => {
  const { Wd, L2 } = C, wr = .31, wz = .66 * L2, ar = wr + .075;
  const bodyK = [
    [-1.95, .56, .44, .76, .5, 2.4], [-1.9, .76, .36, .86, .45, 2.6], [-1.78, .86, .3, .95, .42, 3], [-1.55, .9, .27, 1.0, .4, 3.4],
    [-1.29, .93, .26, 1.01, .38, 3.6], [-.8, .91, .26, .99, .4, 3.6], [0, .89, .26, .98, .4, 3.6], [.6, .88, .26, .96, .4, 3.4],
    [.95, .88, .26, .93, .4, 3.2], [1.29, .915, .26, .87, .4, 3.2], [1.65, .86, .27, .81, .42, 3], [1.86, .74, .32, .73, .5, 2.6], [1.95, .56, .42, .64, .5, 2.3],
  ];
  mesh(C, archify(loftGeo(bodyK, { nb: 6 }), [{ z: wz, y: wr, r: ar }, { z: -wz, y: wr, r: ar }]), C.paint);
  liners(C, wz, wr, ar, Wd * .82);
  doors(C, bodyK, .55, -.4, .3); mirror(C, .86, 1.0, .72, C.paint);
  const cabK = [
    [-1.84, .58, .66, .98, .2, 3], [-1.7, .64, .66, 1.1, .2, 3], [-1.4, .68, .66, 1.32, .2, 3.4], [-1.0, .7, .66, 1.43, .2, 3.8], [-.2, .71, .66, 1.46, .2, 3.8],
    [.15, .71, .66, 1.45, .2, 3.8], [.55, .72, .66, 1.33, .2, 3.6], [.88, .76, .66, 1.02, .2, 3.2], [1.0, .78, .66, .94, .2, 3],
  ];
  const zA = .66, zC = -1.3, zB = -.42;
  mesh(C, loftGeo(cabK, { second: (z, sn) => sn < -.15 || (sn > .78 && z < .1 && z > -1.32) || ((z > zA || z < zC || Math.abs(z - zB) < .05) && sn < .78) }), [C.glass, C.paint]);
  // roof spoiler, lips and skirts in the accent colour
  C.M(.98, .04, .24, 0, 1.38, -1.46, C.stripe, 0, .32);
  for (const sx of [-1, 1]) { C.M(.04, .1, .3, sx * .5, 1.4, -1.5, C.dark); C.M(.06, .09, wz * 2 - ar * 2 - .1, sx * (Wd / 2 - .02), .32, 0, C.stripe); }
  C.M(Wd * .86, .05, .3, 0, .3, 1.8, C.stripe); C.M(Wd * .78, .1, .25, 0, .33, -1.84, C.dark);
  // lights, grille, intakes
  for (const sx of [-1, 1]) {
    C.M(.34, .09, .1, sx * .5, .8, 1.82, C.head).rotation.y = sx * .35; C.M(.24, .11, .1, sx * .6, .5, 1.86, C.dark); C.M(.26, .11, .08, sx * .6, .9, -1.87, C.tail).rotation.y = -sx * .3;
    C.M(.2, .1, .14, sx * (.74 + .13), 1.0, .78, C.paint); C.M(.1, .03, .06, sx * (.74 + .05), .97, .78, C.dark);
    for (let e = 0; e < 1; e++) C.B(new T.CylinderGeometry(.06, .06, .2, 12).rotateX(Math.PI / 2), sx * .6, .36, -1.93, C.chrome);
  }
  C.M(.8, .2, .08, 0, .62, 1.9, 0x0b0d10); C.M(.86, .03, .09, 0, .74, 1.89, C.stripe);
  C.M(Wd * .5, .05, .06, 0, .9, -1.95, C.tail);
  return { wr, ww: .26, wb: .66, spokes: 6, rim: 'dark', roof: [1.47, -.35] };
};

// ── Retro Coupe: a late-sixties fastback — long bonnet, round lamps, chrome bumpers, twin stripes ──
LOFT.retro = C => {
  const { Wd, L2 } = C, wr = .33, wz = .64 * L2, ar = wr + .075;
  const bodyK = [
    [-2.15, .62, .46, .9, .5, 2.4], [-2.1, .8, .36, .96, .45, 2.8], [-1.95, .9, .3, 1.0, .42, 3.2], [-1.6, .925, .27, 1.02, .4, 3.6],
    [-1.376, .945, .27, 1.0, .4, 3.6], [-.9, .925, .27, .99, .4, 3.6], [0, .915, .27, .98, .4, 3.6], [.6, .91, .27, .97, .4, 3.4],
    [1.0, .91, .27, .94, .4, 3.4], [1.376, .945, .27, .93, .4, 3.2], [1.8, .89, .28, .88, .42, 3], [2.05, .78, .32, .83, .5, 2.6], [2.15, .62, .42, .72, .5, 2.3],
  ];
  mesh(C, archify(loftGeo(bodyK, { nb: 6 }), [{ z: wz, y: wr, r: ar }, { z: -wz, y: wr, r: ar }]), C.paint);
  liners(C, wz, wr, ar, Wd * .82);
  doors(C, bodyK, .9, -.5, .55); mirror(C, .92, 1.02, .5, C.chrome);
  const cabK = [
    [-1.66, .5, .68, .98, .2, 3], [-1.4, .6, .68, 1.1, .2, 3], [-.95, .66, .68, 1.26, .2, 3.4], [-.4, .68, .68, 1.34, .2, 3.8], [.1, .68, .68, 1.35, .2, 3.8],
    [.4, .68, .68, 1.25, .2, 3.6], [.7, .72, .68, 1.04, .2, 3.2], [.85, .74, .68, .96, .2, 3],
  ];
  mesh(C, loftGeo(cabK, { second: (z, sn) => sn < -.15 || (sn > .8 && z < .12 && z > -.6) || (sn > .8 && z < -1.3) || ((z > .6 || z < -1.0) && sn < .8) }), [C.glass, C.paint]);
  const bodyTop = keyFn(bodyK, 3), cabTop = keyFn(cabK, 3);
  for (const x of [-.17, .17]) {
    ribbon(C, bodyTop, .75, 2.02, .07, C.stripe, .01, x); ribbon(C, cabTop, -.55, .1, .07, C.stripe, .012, x); ribbon(C, bodyTop, -2.08, -1.75, .07, C.stripe, .01, x);
  }
  for (const sx of [-1, 1]) {
    // chrome trim, round lamps with chrome rings, mirrors, tail lamps
    C.M(.02, .035, 2.7, sx * (Wd / 2 + .004), .6, 0.05, C.chrome);
    C.B(new T.TorusGeometry(.13, .022, 8, 24), sx * .6, .72, 2.1, C.chrome); C.B(new T.CylinderGeometry(.115, .115, .06, 20).rotateX(Math.PI / 2), sx * .6, .72, 2.09, C.head);
    C.S(.07, .06, .05, sx * .84, .7, 1.95, 0xffb347);
    C.S(.07, .06, .08, sx * (.76 + .05), 1.0, .5, C.chrome); C.M(.05, .03, .12, sx * (.76), .98, .48, C.chrome);
    for (const x of [.5, .72]) C.B(new T.CylinderGeometry(.085, .085, .05, 16).rotateX(Math.PI / 2), sx * x, .9, -2.12, C.tail);
    C.B(new T.CylinderGeometry(.045, .045, .22, 12).rotateX(Math.PI / 2), sx * .5, .33, -2.2, C.chrome);
  }
  // chrome bumpers and grille
  C.M(Wd * .94, .09, .14, 0, .43, 2.2, C.chrome); C.M(Wd * .94, .09, .14, 0, .45, -2.22, C.chrome);
  for (const sx of [-1, 1]) { C.M(.1, .16, .1, sx * .5, .52, 2.18, C.chrome); C.M(.1, .16, .1, sx * .5, .5, -2.18, C.chrome); }
  C.M(.78, .2, .06, 0, .62, 2.13, 0x0b0d10); C.M(.84, .035, .07, 0, .735, 2.12, C.chrome); C.M(.84, .035, .07, 0, .5, 2.12, C.chrome);
  for (let k = -3; k <= 3; k++) C.M(.012, .2, .07, k * .11, .62, 2.14, C.chrome);
  C.M(.52, .06, .05, 0, .93, -2.14, C.chrome);
  return { wr, ww: .28, wb: .64, spokes: 8, roof: [1.37, -.2] };
};

// ── Bubble Bug: a 1960s rear-engine beetle — domed cabin, separate fenders, running boards, blade bumpers ──
LOFT.bug = C => {
  const { Wd, L2 } = C, wr = .31, wz = .585 * L2, ar = wr + .08, arches = [{ z: wz, y: wr, r: ar }, { z: -wz, y: wr, r: ar }];
  const bodyK = [
    [-2.05, .3, .5, .74, .5, 2.4], [-2.0, .5, .38, .82, .45, 2.6], [-1.8, .67, .3, .95, .45, 2.5], [-1.4, .76, .27, 1.14, .45, 2.3], [-.9, .79, .27, 1.38, .45, 2.2],
    [-.3, .79, .27, 1.55, .45, 2.2], [.25, .79, .27, 1.56, .45, 2.2], [.75, .76, .27, 1.34, .45, 2.4], [1.08, .66, .27, 1.0, .45, 2.8], [1.4, .57, .27, .92, .45, 3.2],
    [1.8, .5, .3, .84, .45, 3.2], [2.0, .42, .4, .76, .5, 2.6], [2.05, .3, .5, .7, .5, 2.4],
  ];
  const isGlass = (z, sn) => (z > .55 && z < 1.05 && sn > .55) || (z > -.7 && z < .5 && sn > .05 && sn < .72) || (z > -1.35 && z < -.78 && sn > .45);
  mesh(C, soft(bodyK, { second: isGlass, nb: 4 }), [C.paint, C.glass]);
  // fenders: long humps over each wheel with the arch cut out
  const frontK = [[2.0, .1, .42, .76, .45, 2.4], [1.92, .17, .32, .9, .45, 2.4], [1.7, .21, .27, .98, .45, 2.4], [1.3, .22, .27, .97, .45, 2.4], [1.0, .2, .3, .88, .45, 2.4], [.82, .1, .55, .82, .45, 2.4]];
  const rearK = [[-.5, .1, .55, .84, .45, 2.4], [-.68, .19, .3, .96, .45, 2.4], [-1.0, .23, .27, 1.04, .45, 2.4], [-1.4, .24, .27, 1.02, .45, 2.4], [-1.8, .21, .3, .9, .45, 2.4], [-2.0, .12, .42, .76, .45, 2.4]];
  for (const sx of [-1, 1]) for (const K of [frontK, rearK]) { const m = mesh(C, archify(soft(K, { seg: 24, nb: 4 }), arches), C.paint); m.position.x = sx * .7; }
  liners(C, wz, wr, ar, Wd * .5);
  doors(C, bodyK, .6, -.35, .45, { span: .4 });
  // running boards, door lines, bumpers
  for (const sx of [-1, 1]) {
    C.M(.2, .045, 1.5, sx * .86, .4, .1, C.stripe); C.M(.02, .035, 1.5, sx * .76, .44, .1, C.chrome);
    // round headlights on top of the fenders, tail lamps, mirrors
    C.B(new T.TorusGeometry(.125, .02, 8, 22), sx * .64, .93, 1.86, C.chrome); C.B(new T.SphereGeometry(.115, 16, 12), sx * .64, .93, 1.84, C.head).scale.z = .55;
    C.S(.06, .045, .05, sx * .86, .9, 1.76, 0xffb347); C.S(.07, .05, .08, sx * .72, .92, -1.93, C.tail);
    C.S(.045, .05, .05, sx * .8, 1.1, .62, C.chrome);
    C.M(.09, .17, .1, sx * .83, .5, 2.12, C.chrome); C.M(.09, .17, .1, sx * .83, .5, -2.1, C.chrome); // bumper guards
  }
  C.M(Wd * .98, .075, .13, 0, .44, 2.13, C.chrome); C.M(Wd * .98, .075, .13, 0, .44, -2.11, C.chrome);
  C.M(.46, .05, .05, 0, .72, 2.03, C.chrome); // hood handle
  for (let k = 0; k < 5; k++) C.M(.46, .014, .05, 0, .8 - k * .006, -1.98 + k * .06 - .02, 0x2a2e33); // engine-lid slats
  C.B(new T.CylinderGeometry(.04, .04, .2, 10).rotateX(Math.PI / 2), 0, .33, -2.15, C.chrome);
  return { wr, ww: .24, wb: .585, spokes: 6, roof: [1.58, .0] };
};

// ── Volt Roadster: a Tesla-style electric fastback — smooth grille-less nose, full glass roof, flush handles, tail light bar ──
LOFT.volt = C => {
  const { Wd, L2 } = C, wr = .35, wz = .62 * L2, ar = wr + .08;
  const bodyK = [
    [-2.2, .7, .42, .82, .5, 2.4], [-2.14, .88, .34, .9, .45, 2.8], [-1.95, .97, .28, .96, .42, 3.2], [-1.5, 1.0, .26, .99, .4, 3.6], [-1.364, 1.015, .26, .99, .4, 3.8],
    [-.9, .995, .26, .95, .4, 3.8], [-.2, .975, .26, .92, .4, 3.8], [.5, .975, .26, .88, .4, 3.6], [1.0, .985, .26, .8, .4, 3.6], [1.364, 1.01, .26, .74, .4, 3.4],
    [1.75, .95, .26, .64, .42, 3.2], [2.05, .8, .28, .55, .5, 2.8], [2.2, .58, .33, .46, .5, 2.4],
  ];
  mesh(C, archify(soft(bodyK, { nb: 6 }), [{ z: wz, y: wr, r: ar }, { z: -wz, y: wr, r: ar }]), C.paint);
  liners(C, wz, wr, ar, Wd * .82);
  const cabK = [
    [-1.92, .5, .66, .94, .2, 3], [-1.62, .68, .66, 1.08, .2, 3.4], [-1.1, .8, .66, 1.2, .2, 3.8], [-.5, .85, .66, 1.26, .2, 4], [.1, .85, .66, 1.27, .2, 4],
    [.5, .83, .66, 1.22, .2, 3.8], [.85, .8, .66, 1.04, .2, 3.4], [1.12, .81, .66, .88, .2, 3],
  ];
  // glass roof from the windscreen to the tailgate, painted pillars only at the base
  mesh(C, soft(cabK, { second: (z, sn) => sn < -.12 || z < -1.78 || z > .95 }), [C.glass, C.paint]);
  doors(C, bodyK, .62, -.5, .1, { span: .48, handle: 0x9aa0a8 }); mirror(C, .96, 1.0, .74, C.paint);
  // front: smooth fascia — slim LED lamps, lower intake, light-bar lip
  for (const sx of [-1, 1]) {
    C.M(.46, .04, .08, sx * .64, .6, 1.98, C.head).rotation.y = sx * .5; C.M(.16, .05, .06, sx * .85, .6, 1.84, C.head).rotation.y = sx * .9;
    C.M(.34, .07, .08, sx * .56, .36, 2.12, C.dark);
    C.M(.04, .16, .4, sx * 1.0, .5, 1.74, C.dark);                                      // brake-cooling slot
  }
  C.M(.8, .1, .07, 0, .4, 2.18, C.dark); C.M(1.5, .028, .14, 0, .31, 2.12, C.dark);
  // rear: full-width tail light bar, diffuser and a small lip spoiler
  C.M(1.7, .045, .05, 0, .9, -2.18, C.tail); C.M(1.2, .12, .25, 0, .36, -2.12, C.dark);
  for (const sx of [-1, 1]) C.M(.3, .07, .05, sx * .78, .83, -2.14, C.tail).rotation.y = -sx * .2;
  C.M(1.5, .03, .2, 0, .96, -2.14, C.paint, 0, .25);
  return { wr, ww: .3, wb: .62, spokes: 5, rim: 'dark', roof: [1.28, -.3] };
};

// ── Apex One: a mid-engine prancing-horse supercar — pointed nose, glass canopy, side scoops, flying buttresses, round tail lamps ──
LOFT.apex = C => {
  const { Wd, L2 } = C, wr = .37, wz = .6 * L2, ar = wr + .08;
  const bodyK = [
    [-2.35, .7, .38, .78, .5, 2.4], [-2.28, .9, .3, .86, .45, 2.8], [-2.05, 1.0, .27, .93, .42, 3.4], [-1.7, 1.06, .25, .99, .4, 3.8], [-1.41, 1.085, .25, .99, .4, 4],
    [-.9, 1.03, .25, .93, .4, 4], [-.3, .99, .25, .85, .4, 4], [.4, .98, .25, .8, .4, 3.8], [.9, .98, .25, .75, .4, 3.6], [1.41, 1.06, .25, .72, .4, 3.4],
    [1.85, .92, .25, .6, .42, 3.2], [2.15, .64, .27, .48, .5, 2.8], [2.35, .34, .32, .4, .5, 2.4],
  ];
  mesh(C, archify(loftGeo(bodyK, { nb: 6 }), [{ z: wz, y: wr, r: ar }, { z: -wz, y: wr, r: ar }]), C.paint);
  liners(C, wz, wr, ar, Wd * .8);
  doors(C, bodyK, .75, -.2, .42, { span: .42 }); mirror(C, 1.0, .96, .62, C.paint);
  const cabK = [
    [-1.38, .56, .62, .96, .2, 3], [-1.05, .72, .62, 1.1, .2, 3.2], [-.5, .79, .62, 1.19, .2, 3.6], [0, .79, .62, 1.22, .2, 3.8], [.42, .77, .62, 1.12, .2, 3.4],
    [.82, .81, .62, .88, .2, 3], [1.0, .84, .62, .8, .2, 3],
  ];
  const roofZ0 = -.7, roofZ1 = .28;
  mesh(C, loftGeo(cabK, { second: (z, sn) => sn < -.1 || z < -.72 || (sn > .78 && z > roofZ0 && z < roofZ1) || (z > .62 && sn < .78) }), [C.glass, C.paint]);
  const bodyTop = keyFn(bodyK, 3);
  for (const x of [-.18, .18]) { ribbon(C, bodyTop, 1.0, 2.3, .055, C.stripe, .01, x); ribbon(C, bodyTop, -2.25, -1.5, .055, C.stripe, .01, x); }
  // engine cover louvres, side scoops, mirrors
  for (let k = 0; k < 6; k++) C.M(.78, .012, .05, 0, .985 - k * .005, -1.48 - k * .1, 0x1b1e23);
  const shield = (x, y, z) => { C.M(.02, .17, .13, x, y, z, 0xffd400); C.M(.022, .08, .06, x, y, z, 0x15171b); };
  for (const sx of [-1, 1]) {
    C.M(.035, .15, .5, sx * 1.03, .62, -.9, 0x0b0d10); C.M(.02, .025, .62, sx * 1.04, .76, -.9, C.stripe);
    C.M(.03, .12, .36, sx * 1.0, .42, 1.0, 0x0b0d10);                                    // front brake-duct slots
    C.M(.18, .08, .15, sx * 1.02, .86, .46, C.paint);
    shield(sx * 1.06, .69, 1.12);
    // slim swept headlights and round tail lamps
    C.M(.46, .05, .1, sx * .56, .56, 1.98, C.head).rotation.y = sx * .6; C.M(.26, .12, .09, sx * .45, .38, 2.1, 0x0b0d10);
    for (const x of [.3, .68]) C.B(new T.CylinderGeometry(.095, .095, .06, 20).rotateX(Math.PI / 2), sx * x, .84, -2.3, C.tail);
    C.B(new T.CylinderGeometry(.06, .06, .3, 14).rotateX(Math.PI / 2), sx * .26, .4, -2.33, C.chrome);
  }
  C.M(.5, .1, .06, 0, .42, 2.3, 0x0b0d10); C.M(.9, .035, .3, 0, .27, 2.2, C.stripe); // nose intake and splitter
  shield(0, .5, 2.34);
  C.M(1.4, .15, .3, 0, .36, -2.25, 0x0b0d10);
  return { wr, ww: .37, wb: .6, spokes: 5, rim: 'dark', roof: [1.23, -.3], deck: [.99, -2.0] };
};

// ── Dakar Classic: an air-cooled early-seventies rear-engine coupe on rally wheels — fastback, ducktail, round lamps ──
LOFT.baja = C => {
  const { Wd, L2 } = C, wr = .38, wz = .56 * L2, ar = wr + .08, arches = [{ z: wz, y: wr, r: ar }, { z: -wz, y: wr, r: ar }];
  const bodyK = [
    [-2.3, .72, .45, .84, .5, 2.4], [-2.25, .9, .35, .92, .45, 2.8], [-2.1, 1.0, .3, .98, .42, 3], [-1.7, 1.04, .27, 1.02, .4, 3.2], [-1.288, 1.05, .27, 1.02, .4, 3.4],
    [-.8, 1.0, .27, .97, .4, 3.6], [-.1, .94, .27, .92, .4, 3.6], [.5, .9, .27, .88, .4, 3.6], [1.0, .86, .27, .8, .42, 3.2], [1.6, .8, .27, .73, .42, 3], [2.1, .68, .3, .66, .5, 2.6], [2.3, .5, .36, .58, .5, 2.4],
  ];
  mesh(C, archify(soft(bodyK, { nb: 6 }), arches), C.paint);
  const frontK = [[2.2, .14, .42, .76, .45, 2.4], [2.05, .24, .32, .9, .45, 2.4], [1.8, .3, .27, 1.0, .45, 2.4], [1.288, .32, .27, 1.04, .45, 2.4], [.8, .28, .3, .98, .45, 2.4], [.5, .15, .55, .88, .45, 2.4]];
  for (const sx of [-1, 1]) { const m = mesh(C, archify(soft(frontK, { seg: 24, nb: 4 }), arches), C.paint); m.position.x = sx * .74; }
  liners(C, wz, wr, ar, Wd * .5);
  doors(C, bodyK, .75, -.35, .5, { span: .46 }); mirror(C, .96, 1.04, .72, C.paint);
  const cabK = [
    [-2.0, .46, .66, .9, .2, 3], [-1.6, .6, .66, 1.04, .2, 3], [-1.1, .68, .66, 1.2, .2, 3.2], [-.5, .72, .66, 1.31, .2, 3.4], [0, .73, .66, 1.35, .2, 3.4],
    [.35, .72, .66, 1.3, .2, 3.4], [.62, .74, .66, 1.1, .2, 3.2], [.78, .77, .66, .96, .2, 3],
  ];
  mesh(C, soft(cabK, { second: (z, sn) => sn < -.1 || (sn > .8 && z > -.9 && z < .38) || (sn > .8 && z < -1.7) || ((z > .45 || z < -1.2) && sn < .8) || (Math.abs(z + .3) < .04 && sn < .8) }), [C.glass, C.paint]);
  // ducktail, bumpers, lamps
  C.M(1.5, .04, .34, 0, .97, -2.2, C.stripe, 0, .16);
  for (const sx of [-1, 1]) {
    C.M(.05, .1, 3.3, sx * (Wd / 2 - .02), .45, 0, C.stripe);                                    // side stripe
    C.B(new T.TorusGeometry(.15, .024, 8, 24), sx * .74, .87, 2.09, C.chrome); C.B(new T.CylinderGeometry(.13, .13, .08, 20).rotateX(Math.PI / 2), sx * .74, .87, 2.07, C.head);
    C.M(.09, .15, .12, sx * .8, .5, 2.3, C.chrome); C.M(.09, .15, .12, sx * .8, .52, -2.3, C.chrome);
    C.B(new T.CylinderGeometry(.1, .1, .08, 18).rotateX(Math.PI / 2), sx * .38, .56, 2.3, C.head); C.B(new T.TorusGeometry(.105, .018, 8, 20), sx * .38, .56, 2.34, C.chrome);
    C.M(.22, .1, .08, sx * .86, .82, -2.1, C.tail).rotation.y = -sx * .35;
    C.S(.07, .08, .05, sx * .86, .72, 1.96, 0xffb347);
    C.S(.06, .05, .08, sx * .8, 1.08, .62, C.chrome);
    C.B(new T.CylinderGeometry(.05, .05, .3, 12).rotateX(Math.PI / 2), sx * .3, .38, -2.4, C.chrome);
  }
  C.M(Wd * .92, .08, .14, 0, .46, 2.34, C.chrome); C.M(Wd * .92, .08, .14, 0, .48, -2.34, C.chrome);
  C.M(.7, .12, .05, 0, .44, 2.3, 0x0b0d10);
  C.M(.55, .12, .04, 0, .88, -2.2, 0x0b0d10);                                                    // engine-lid grille
  for (let k = 0; k < 4; k++) C.M(.5, .012, .05, 0, .98 - k * .02, -1.9 - k * .1, 0x0b0d10);
  return { wr, ww: .3, wb: .56, spokes: 5, rim: 'white', roof: [1.38, -.3] };
};

// ── Hypercar: an Aston-Martin-style GT supercar — long bonnet, big mesh grille, side strakes, short tail with a ducktail ──
LOFT.hyper = C => {
  const { Wd, L2 } = C, wr = .37, wz = .62 * L2, ar = wr + .08;
  const bodyK = [
    [-2.3, .76, .42, .84, .5, 2.4], [-2.25, .94, .32, .92, .45, 2.8], [-2.05, 1.03, .28, .98, .42, 3.4], [-1.6, 1.06, .26, .99, .4, 3.8], [-1.426, 1.075, .26, .97, .4, 3.8],
    [-.8, 1.03, .26, .93, .4, 3.8], [0, .99, .26, .9, .4, 3.8], [.7, .98, .26, .86, .4, 3.6], [1.2, 1.01, .26, .8, .4, 3.4], [1.426, 1.06, .26, .76, .4, 3.4],
    [1.75, 1.0, .25, .7, .42, 3.2], [2.1, .84, .26, .6, .5, 2.8], [2.3, .62, .3, .5, .5, 2.4],
  ];
  mesh(C, archify(loftGeo(bodyK, { nb: 6 }), [{ z: wz, y: wr, r: ar }, { z: -wz, y: wr, r: ar }]), C.paint);
  liners(C, wz, wr, ar, Wd * .8);
  const cabK = [
    [-1.45, .5, .62, .94, .2, 3], [-1.1, .68, .62, 1.1, .2, 3.4], [-.6, .78, .62, 1.2, .2, 3.8], [-.1, .8, .62, 1.22, .2, 3.8], [.35, .78, .62, 1.14, .2, 3.6],
    [.7, .82, .62, .94, .2, 3.2], [.9, .84, .62, .86, .2, 3],
  ];
  mesh(C, loftGeo(cabK, { second: (z, sn) => sn < -.1 || z < -1.2 || (sn > .78 && z > -.9 && z < .22) || (z > .5 && sn < .78) }), [C.glass, C.paint]);
  doors(C, bodyK, .62, -.55, .38, { span: .42 }); mirror(C, 1.02, .98, .6, C.paint);
  const bodyTop = keyFn(bodyK, 3);
  // long bonnet: centre crease with two vents, painted
  ribbon(C, bodyTop, .95, 2.05, .035, C.dark, .008, 0);
  for (const sx of [-1, 1]) for (let k = 0; k < 4; k++) C.M(.16, .012, .05, sx * .45, bodyTop(1.0 + k * .12) + .004, 1.0 + k * .12, 0x0b0d10);
  // grille mouth with chrome surround, mesh and slim LED lamps
  C.M(1.16, .24, .06, 0, .46, 2.3, 0x0b0d10);
  C.M(1.24, .035, .07, 0, .59, 2.29, C.chrome); C.M(1.24, .035, .07, 0, .33, 2.29, C.chrome);
  for (const sx of [-1, 1]) { C.M(.035, .27, .07, sx * .62, .46, 2.29, C.chrome); C.M(.6, .045, .1, sx * .62, .66, 2.12, C.head).rotation.y = sx * .45; C.M(.12, .2, .08, sx * .86, .52, 2.1, C.dark).rotation.y = sx * .5; }
  for (let k = -4; k <= 4; k++) C.M(.012, .22, .03, k * .12, .46, 2.335, 0x2a2d33);
  C.M(1.3, .035, .36, 0, .27, 2.22, C.stripe);                                           // splitter
  // front-wing strakes and side gills behind the front wheels
  for (const sx of [-1, 1]) {
    for (let k = 0; k < 3; k++) C.M(.02, .05, .3, sx * 1.055, .72 - k * .075, 1.0, 0x0b0d10).rotation.x = -.35;
    C.M(.03, .17, .5, sx * 1.04, .56, -.95, 0x0b0d10); C.M(.03, .02, .5, sx * 1.045, .66, -.95, C.chrome);
    C.M(.04, .035, 2.0, sx * 1.045, .33, 0, C.stripe);                                  // side sill
  }
  // tail: ducktail, full-width light bar, quad exhausts and a diffuser
  C.M(1.7, .045, .34, 0, .99, -2.18, C.paint, 0, .22);
  C.M(1.5, .045, .05, 0, .88, -2.3, C.tail);
  for (const sx of [-1, 1]) for (const x of [.35, .6]) C.B(new T.CylinderGeometry(.07, .07, .3, 14).rotateX(Math.PI / 2), sx * x, .4, -2.36, C.chrome);
  C.M(1.5, .16, .28, 0, .36, -2.25, 0x0b0d10);
  for (let k = -3; k <= 3; k++) C.M(.025, .15, .28, k * .22, .36, -2.27, C.stripe);
  return { wr, ww: .38, wb: .62, spokes: 10, rim: 'dark', roof: [1.23, -.25], deck: [1.0, -2.1] };
};

// ── Kaze Drift: a wide-body drift coupe — flared riveted fenders, hood vents, canards, ducktail and a big GT wing ──
LOFT.kaze = C => {
  const { Wd, L2 } = C, wr = .35, wz = .62 * L2, ar = wr + .09;
  const bodyK = [
    [-2.2, .78, .44, .84, .5, 2.6], [-2.15, .92, .34, .92, .45, 3], [-1.95, .98, .28, .96, .42, 3.6], [-1.55, 1.0, .26, .98, .4, 4], [-1.364, 1.07, .26, .98, .4, 4.2],
    [-1.0, 1.0, .26, .95, .4, 4], [-.4, .95, .26, .9, .4, 4], [.4, .94, .26, .84, .4, 3.8], [1.0, .97, .26, .76, .4, 3.6], [1.364, 1.06, .26, .72, .4, 3.6],
    [1.75, .99, .25, .66, .42, 3.4], [2.05, .84, .26, .58, .5, 3], [2.2, .62, .3, .5, .5, 2.6],
  ];
  mesh(C, archify(loftGeo(bodyK, { nb: 6 }), [{ z: wz, y: wr, r: ar }, { z: -wz, y: wr, r: ar }]), C.paint);
  liners(C, wz, wr, ar, Wd * .82);
  const cabK = [
    [-1.2, .5, .62, .92, .2, 3], [-.95, .66, .62, 1.07, .2, 3.4], [-.5, .74, .62, 1.16, .2, 3.8], [-.1, .75, .62, 1.17, .2, 3.8], [.3, .74, .62, 1.1, .2, 3.6],
    [.62, .78, .62, .9, .2, 3.2], [.8, .8, .62, .8, .2, 3],
  ];
  mesh(C, loftGeo(cabK, { second: (z, sn) => sn < -.1 || z < -1.05 || (sn > .78 && z > -.7 && z < .12) || (z > .45 && sn < .78) }), [C.glass, C.paint]);
  doors(C, bodyK, .5, -.45, .3, { span: .4 }); mirror(C, .98, .96, .5, C.paint);
  // widebody arch lips with rivets over each wheel
  const kW = keyFn(bodyK, 1);
  for (const sx of [-1, 1]) for (const z of [wz, -wz]) {
    const lip = C.B(new T.TorusGeometry(ar + .015, .03, 8, 24, Math.PI).rotateY(Math.PI / 2), sx * (kW(z) * .965), wr, z, C.dark);
    for (let k = 1; k < 7; k++) { const ph = k / 7 * Math.PI; C.B(new T.SphereGeometry(.02, 8, 6), sx * (kW(z) * .965 + .03), wr + Math.sin(ph) * (ar + .015), z + Math.cos(ph) * (ar + .015), C.chrome); }
  }
  // hood vents and louvres, front canards and splitter, lamps
  const bodyTop = keyFn(bodyK, 3);
  for (const sx of [-1, 1]) {
    for (let k = 0; k < 5; k++) C.M(.28, .012, .045, sx * .4, bodyTop(.95 + k * .1) + .005, .95 + k * .1, 0x0b0d10);
    C.M(.5, .045, .1, sx * .62, .58, 2.1, C.head).rotation.y = sx * .4; C.M(.14, .09, .1, sx * .88, .5, 2.02, 0xffb347);
    C.M(.22, .03, .26, sx * 1.0, .3, 2.02, C.stripe).rotation.z = sx * .15;            // canard
    C.B(new T.CylinderGeometry(.065, .065, .35, 14).rotateX(Math.PI / 2), sx * .62, .34, -2.28, C.chrome);   // twin exits
    C.M(.35, .08, .06, sx * .68, .84, -2.2, C.tail);
  }
  C.M(.9, .12, .06, 0, .44, 2.2, 0x0b0d10); C.M(1.6, .035, .34, 0, .26, 2.12, C.stripe);
  C.M(Wd * .8, .15, .28, 0, .36, -2.2, 0x0b0d10);
  // GT wing: tall uprights on a ducktail trunk; the blade itself is the car's active wing
  C.M(1.5, .04, .3, 0, .99, -1.98, C.paint, 0, .1);
  for (const sx of [-1, 1]) { C.rod(sx * .62, .94, -1.9, sx * .62, 1.34, -2.04, .05, C.dark); }
  return { wr, ww: .34, wb: .62, spokes: 6, rim: 'dark', roof: [1.18, -.2], deck: [1.34, -2.04] };
};

// ── Rally Legend: a turbo four-door rally homologation special — roof scoop, bonnet scoop, fog-light bank, big wing, flared arches ──
LOFT.rally = C => {
  const { Wd, L2 } = C, wr = .35, wz = .62 * L2, ar = wr + .09;
  const bodyK = [
    [-2.1, .68, .44, .86, .5, 2.6], [-2.05, .86, .34, .94, .45, 3], [-1.9, .95, .28, .98, .42, 3.6], [-1.5, .98, .27, 1.0, .4, 4], [-1.302, 1.02, .27, 1.0, .4, 4.2],
    [-.7, .97, .27, .98, .4, 4], [0, .95, .27, .97, .4, 4], [.7, .95, .27, .95, .4, 3.8], [1.1, .96, .27, .91, .4, 3.8], [1.302, 1.0, .27, .89, .4, 3.6],
    [1.65, .94, .27, .83, .42, 3.4], [1.95, .8, .3, .75, .5, 3], [2.1, .6, .36, .67, .5, 2.6],
  ];
  mesh(C, archify(loftGeo(bodyK, { nb: 6 }), [{ z: wz, y: wr, r: ar }, { z: -wz, y: wr, r: ar }]), C.paint);
  liners(C, wz, wr, ar, Wd * .82);
  const cabK = [
    [-1.78, .62, .66, 1.0, .2, 3.2], [-1.5, .72, .66, 1.24, .2, 3.6], [-1.0, .78, .66, 1.4, .2, 3.8], [-.2, .8, .66, 1.45, .2, 4], [.3, .8, .66, 1.43, .2, 4],
    [.62, .8, .66, 1.28, .2, 3.8], [.95, .83, .66, 1.02, .2, 3.4], [1.1, .84, .66, .95, .2, 3],
  ];
  mesh(C, loftGeo(cabK, { second: (z, sn) => sn < -.1 || (sn > .8 && z > -1.35 && z < .45) || z < -1.7 || (z > .62 && sn < .8) || (Math.abs(z + .45) < .05 && sn < .8) }), [C.glass, C.paint]);
  doors(C, bodyK, .65, -.45, .25, { span: .5 }); mirror(C, .98, 1.08, .68, C.paint);
  const bodyTop = keyFn(bodyK, 3);
  // roof scoop, bonnet scoop with vents, fog-light bank, mud flaps
  C.M(.5, .12, .5, 0, 1.51, -.2, C.dark); C.M(.4, .05, .4, 0, 1.57, -.2, C.stripe);
  C.M(.7, .14, .55, 0, bodyTop(1.0) + .07, 1.0, 0x0b0d10);
  for (let k = 0; k < 3; k++) C.M(.64, .02, .05, 0, bodyTop(1.0) + .15, .85 + k * .17, C.stripe);
  for (const x of [-.55, -.19, .19, .55]) { C.B(new T.CylinderGeometry(.11, .11, .1, 16).rotateX(Math.PI / 2), x, .72, 2.1, C.chrome); C.B(new T.CylinderGeometry(.095, .095, .12, 16).rotateX(Math.PI / 2), x, .72, 2.11, C.head); }
  for (const sx of [-1, 1]) {
    C.M(.4, .08, .1, sx * .7, .85, 1.98, C.head).rotation.y = sx * .35; C.M(.28, .22, .08, sx * .6, .46, 2.12, 0x0b0d10);
    C.M(.04, .26, .4, sx * (wz > 0 ? 1.0 : 1.0), .42, -wz - ar - .02, 0x0b0d10);          // mud flaps
    C.M(.3, .1, .06, sx * .68, .86, -2.06, C.tail);
    C.M(.14, .03, 1.8, sx * 1.01, .33, 0, C.stripe);                                       // side skirts
  }
  C.M(Wd * .86, .12, .12, 0, .38, 2.12, 0x0b0d10);
  // big wing on tall endplates; the blade is the car's active wing
  for (const sx of [-1, 1]) { C.rod(sx * .46, .96, -1.85, sx * .46, 1.56, -2.0, .06, C.dark); C.M(.04, .24, .5, sx * .86, 1.6, -2.0, C.dark); }
  C.M(1.1, .06, .44, 0, 1.4, -2.0, C.paint, 0, .1);
  C.B(new T.CylinderGeometry(.06, .06, .16, 12).rotateX(Math.PI / 2), .5, .34, -2.14, C.chrome);
  return { wr, ww: .3, wb: .62, spokes: 6, rim: 'white', roof: [1.46, .5], deck: [1.62, -2.0] };
};
