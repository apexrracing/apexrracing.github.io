// Lofted car bodies: smooth cross-section stacks instead of extruded silhouettes. Used by the cars that
// need an organic shape (hatch, retro coupe, bug, roadster, prancing-horse supercar, classic 911).
import * as THREE from 'three';
const T = THREE;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

// ── lofted bodies ──
// A body is a stack of rounded cross-sections along z (rear → front). Each key is
// [z, halfWidth, yBottom, yTop, widestFrac?, topExponent?]; the section is widest at `widestFrac` of its
// height, rounder on top (exponent 2 = ellipse, higher = boxier) and flatter underneath.
export function keyFn(keys, fi) { // smooth (cubic Hermite) interpolation of one key field over z
  const n = keys.length, tan = keys.map((k, i) => {
    const a = keys[Math.max(0, i - 1)], b = keys[Math.min(n - 1, i + 1)];
    return b[0] === a[0] ? 0 : (b[fi] - a[fi]) / (b[0] - a[0]);
  });
  return z => {
    if (z <= keys[0][0]) return keys[0][fi];
    if (z >= keys[n - 1][0]) return keys[n - 1][fi];
    let i = 0; while (keys[i + 1][0] < z) i++;
    const k0 = keys[i], k1 = keys[i + 1], h = k1[0] - k0[0], t = (z - k0[0]) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * k0[fi] + (t3 - 2 * t2 + t) * h * tan[i] + (-2 * t3 + 3 * t2) * k1[fi] + (t3 - t2) * h * tan[i + 1];
  };
}
const sgnp = (v, p) => Math.sign(v) * Math.abs(v) ** p;
export function loftGeo(keys, o = {}) {
  const seg = o.seg ?? 36, step = o.step ?? .07, F = [1, 2, 3, 4, 5].map(fi => keyFn(keys.map(k => [k[0], k[1], k[2], k[3], k[4] ?? o.f ?? .4, k[5] ?? o.nt ?? 2.6]), fi));
  const z0 = keys[0][0], z1 = keys[keys.length - 1][0], n = Math.max(3, Math.round((z1 - z0) / step) + 1), nb = o.nb ?? 5;
  const pos = [], idx = [];
  for (let i = 0; i < n; i++) {
    const z = z0 + (z1 - z0) * i / (n - 1), w = Math.max(.001, F[0](z)), a = F[1](z), b = Math.max(a + .005, F[2](z)), f = clamp(F[3](z), .05, .95), nt = Math.max(1.6, F[4](z));
    const ym = a + (b - a) * f;
    for (let k = 0; k < seg; k++) {
      const ph = k / seg * Math.PI * 2, c = Math.cos(ph), sn = Math.sin(ph);
      pos.push(sgnp(c, 2 / (sn >= 0 ? nt : nb)) * w, sn >= 0 ? ym + (b - ym) * Math.abs(sn) ** (2 / nt) : ym - (ym - a) * Math.abs(sn) ** (2 / nb), z);
    }
  }
  const idx1 = []; // faces the caller wants in the second material (paint) — o.second(z, sin) → bool
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < seg; k++) {
    const A = i * seg + k, B = i * seg + (k + 1) % seg, C = (i + 1) * seg + k, D = (i + 1) * seg + (k + 1) % seg;
    const two = o.second && o.second(z0 + (z1 - z0) * (i + .5) / (n - 1), Math.sin((k + .5) / seg * Math.PI * 2));
    (two ? idx1 : idx).push(A, B, C, B, D, C);
  }
  for (const [ring, flip] of [[0, 1], [n - 1, 0]]) { // end caps
    const base = pos.length / 3; let cy = 0; for (let k = 0; k < seg; k++) cy += pos[(ring * seg + k) * 3 + 1];
    pos.push(0, cy / seg, pos[ring * seg * 3 + 2]);
    for (let k = 0; k < seg; k++) { const A = ring * seg + k, B = ring * seg + (k + 1) % seg; idx.push(...(flip ? [base, B, A] : [base, A, B])); }
  }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setIndex(idx.concat(idx1)); g.addGroup(0, idx.length, 0); if (idx1.length) g.addGroup(idx.length, idx1.length, 1);
  g.computeVertexNormals(); return g;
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
const mesh = (C, g, m, cast = true) => C.add(new T.Mesh(g, m), cast);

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
  mesh(C, loftGeo(bodyK, { second: isGlass, nb: 4 }), [C.paint, C.glass]);
  // fenders: long humps over each wheel with the arch cut out
  const frontK = [[2.0, .1, .42, .76, .45, 2.4], [1.92, .17, .32, .9, .45, 2.4], [1.7, .21, .27, .98, .45, 2.4], [1.3, .22, .27, .97, .45, 2.4], [1.0, .2, .3, .88, .45, 2.4], [.82, .1, .55, .82, .45, 2.4]];
  const rearK = [[-.5, .1, .55, .84, .45, 2.4], [-.68, .19, .3, .96, .45, 2.4], [-1.0, .23, .27, 1.04, .45, 2.4], [-1.4, .24, .27, 1.02, .45, 2.4], [-1.8, .21, .3, .9, .45, 2.4], [-2.0, .12, .42, .76, .45, 2.4]];
  for (const sx of [-1, 1]) for (const K of [frontK, rearK]) { const m = mesh(C, archify(loftGeo(K, { seg: 24, nb: 4 }), arches), C.paint); m.position.x = sx * .7; }
  liners(C, wz, wr, ar, Wd * .5);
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

// ── Volt Roadster: a low electric two-seater with an open cockpit, raked screen, hoops and light bar ──
LOFT.volt = C => {
  const { Wd, L2 } = C, wr = .35, wz = .62 * L2, ar = wr + .08;
  const bodyK = [
    [-2.2, .66, .4, .74, .5, 2.4], [-2.14, .84, .32, .83, .45, 2.6], [-1.95, .94, .27, .91, .42, 3], [-1.55, .98, .25, .96, .4, 3.2], [-1.364, 1.0, .25, .96, .4, 3.4],
    [-.9, .965, .25, .91, .4, 3.4], [-.2, .93, .25, .85, .4, 3.4], [.5, .93, .25, .83, .4, 3.4], [.95, .94, .25, .81, .4, 3.4], [1.364, .99, .25, .79, .4, 3.2],
    [1.75, .92, .25, .7, .42, 3], [2.05, .76, .28, .6, .5, 2.6], [2.2, .52, .34, .5, .5, 2.4],
  ];
  const cockpit = (z, sn) => sn > .7 && z > -.78 && z < .62;
  mesh(C, archify(loftGeo(bodyK, { second: cockpit, nb: 6 }), [{ z: wz, y: wr, r: ar }, { z: -wz, y: wr, r: ar }]), [C.paint, new T.MeshStandardMaterial({ color: 0x15171b, roughness: .8 })]);
  liners(C, wz, wr, ar, Wd * .82);
  const bodyTop = keyFn(bodyK, 3);
  for (const x of [-.2, .2]) { ribbon(C, bodyTop, .95, 2.1, .06, C.stripe, .01, x); ribbon(C, bodyTop, -2.1, -.85, .06, C.stripe, .01, x); }
  // seats, raked windscreen with frame, hoops behind the seats
  for (const sx of [-1, 1]) {
    C.B(C.RB(.42, .12, .5, .05), sx * .38, .86, -.28, C.dark); C.B(C.RB(.4, .5, .12, .05), sx * .38, 1.08, -.55, C.dark);
    C.S(.14, .14, .12, sx * .38, 1.36, -.58, C.paint);
    C.rod(sx * .38, .9, -.8, sx * .38, 1.36, -.8, .06, C.paint);  // roll hoop upright
    C.rod(sx * .9, .84, .56, sx * .9, 1.17, .3, .045, C.paint);   // screen frame
  }
  C.rod(-.38, 1.36, -.8, .38, 1.36, -.8, .06, C.paint);
  C.rod(-.9, 1.17, .3, .9, 1.17, .3, .045, C.paint);
  C.M(1.76, .4, .02, 0, 1.0, .43, C.glass).rotation.x = -.55;
  // lights, intakes, diffuser
  for (const sx of [-1, 1]) {
    C.M(.5, .05, .1, sx * .62, .6, 2.02, C.head).rotation.y = sx * .45; C.M(.3, .12, .08, sx * .6, .4, 2.12, C.dark);
    C.M(.04, .2, .5, sx * .975, .56, -.88, C.dark); C.M(.16, .09, .12, sx * 1.04, .88, .1, C.paint);
  }
  C.M(1.5, .045, .06, 0, .74, -2.17, C.tail); C.M(1.3, .12, .3, 0, .36, -2.1, C.dark);
  C.M(1.2, .03, .5, 0, .28, 2.0, C.dark);
  return { wr, ww: .3, wb: .62, spokes: 10, rim: 'dark', roof: [.9, -.35] };
};

// ── Apex One: a mid-engine prancing-horse supercar — pointed nose, glass canopy, side scoops, flying buttresses, round tail lamps ──
LOFT.apex = C => {
  const { Wd, L2 } = C, wr = .37, wz = .6 * L2, ar = wr + .08;
  const bodyK = [
    [-2.35, .7, .38, .78, .5, 2.4], [-2.28, .9, .3, .86, .45, 2.6], [-2.05, 1.0, .27, .93, .42, 3], [-1.7, 1.06, .25, .99, .4, 3.2], [-1.41, 1.085, .25, .99, .4, 3.4],
    [-.9, 1.03, .25, .93, .4, 3.4], [-.3, .99, .25, .85, .4, 3.4], [.4, .99, .25, .81, .4, 3.4], [.9, 1.0, .25, .77, .4, 3.4], [1.41, 1.075, .25, .75, .4, 3.2],
    [1.85, .96, .25, .64, .42, 3], [2.15, .76, .27, .52, .5, 2.6], [2.35, .46, .33, .42, .5, 2.3],
  ];
  mesh(C, archify(loftGeo(bodyK, { nb: 6 }), [{ z: wz, y: wr, r: ar }, { z: -wz, y: wr, r: ar }]), C.paint);
  liners(C, wz, wr, ar, Wd * .8);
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
    C.M(.035, .2, .62, sx * 1.03, .64, -.9, 0x0b0d10); C.M(.02, .025, .62, sx * 1.04, .76, -.9, C.stripe);
    C.M(.03, .12, .36, sx * 1.0, .42, 1.0, 0x0b0d10);                                    // front brake-duct slots
    C.M(.18, .08, .15, sx * 1.02, .86, .46, C.paint);
    shield(sx * 1.06, .69, 1.12);
    // slim swept headlights and round tail lamps
    C.M(.56, .05, .1, sx * .66, .58, 2.04, C.head).rotation.y = sx * .5; C.M(.4, .13, .09, sx * .62, .4, 2.18, 0x0b0d10);
    for (const x of [.3, .68]) C.B(new T.CylinderGeometry(.095, .095, .06, 20).rotateX(Math.PI / 2), sx * x, .84, -2.3, C.tail);
    C.B(new T.CylinderGeometry(.06, .06, .3, 14).rotateX(Math.PI / 2), sx * .26, .4, -2.33, C.chrome);
  }
  C.M(.9, .12, .06, 0, .43, 2.33, 0x0b0d10); C.M(1.1, .035, .3, 0, .27, 2.15, C.stripe); // nose intake and splitter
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
  mesh(C, archify(loftGeo(bodyK, { nb: 6 }), arches), C.paint);
  const frontK = [[2.2, .14, .42, .76, .45, 2.4], [2.05, .24, .32, .9, .45, 2.4], [1.8, .3, .27, 1.0, .45, 2.4], [1.288, .32, .27, 1.04, .45, 2.4], [.8, .28, .3, .98, .45, 2.4], [.5, .15, .55, .88, .45, 2.4]];
  for (const sx of [-1, 1]) { const m = mesh(C, archify(loftGeo(frontK, { seg: 24, nb: 4 }), arches), C.paint); m.position.x = sx * .74; }
  liners(C, wz, wr, ar, Wd * .5);
  const cabK = [
    [-1.95, .5, .66, .92, .2, 3], [-1.6, .62, .66, 1.08, .2, 3], [-1.1, .7, .66, 1.26, .2, 3.4], [-.5, .73, .66, 1.38, .2, 3.8], [0, .73, .66, 1.42, .2, 3.8],
    [.35, .72, .66, 1.36, .2, 3.6], [.62, .74, .66, 1.12, .2, 3.2], [.78, .77, .66, .96, .2, 3],
  ];
  mesh(C, loftGeo(cabK, { second: (z, sn) => sn < -.1 || (sn > .8 && z > -.9 && z < .38) || (sn > .8 && z < -1.7) || ((z > .45 || z < -1.2) && sn < .8) || (Math.abs(z + .3) < .04 && sn < .8) }), [C.glass, C.paint]);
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
  return { wr, ww: .3, wb: .56, spokes: 5, rim: 'white', roof: [1.45, -.3] };
};
