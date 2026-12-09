// Track geometry: closed spline → uniformly spaced samples with heading, banking,
// elevation, jumps, a pit lane, an optimised racing line and grid slots.
import { PHYS } from './config.js';
import { clamp, wrapAngle, smoothstep } from './utils.js';

const SUB = 24;
export const TRACK_SCALE = 1.5;

function catmull(p0, p1, p2, p3, t) {
  // centripetal Catmull-Rom (alpha 0.5) — no cusps or self-loops on tight corners
  const d = (a, b) => Math.pow(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) || 1e-4, 0.5);
  const t0 = 0, t1 = t0 + d(p0, p1), t2 = t1 + d(p1, p2), t3 = t2 + d(p2, p3);
  const tt = t1 + (t2 - t1) * t;
  const out = [0, 0, 0];
  for (let k = 0; k < 3; k++) {
    const A1 = (t1 - tt) / (t1 - t0) * p0[k] + (tt - t0) / (t1 - t0) * p1[k];
    const A2 = (t2 - tt) / (t2 - t1) * p1[k] + (tt - t1) / (t2 - t1) * p2[k];
    const A3 = (t3 - tt) / (t3 - t2) * p2[k] + (tt - t2) / (t3 - t2) * p3[k];
    const B1 = (t2 - tt) / (t2 - t0) * A1 + (tt - t0) / (t2 - t0) * A2;
    const B2 = (t3 - tt) / (t3 - t1) * A2 + (tt - t1) / (t3 - t1) * A3;
    out[k] = (t2 - tt) / (t2 - t1) * B1 + (tt - t1) / (t2 - t1) * B2;
  }
  return out;
}

export function controlPoints(def, reverse) {
  let pts;
  if (def.polar) {
    const n = def.polar.r.length;
    pts = def.polar.r.map((r, k) => { const a = k / n * Math.PI * 2; return [r * Math.cos(a), r * Math.sin(a), def.polar.y[k]]; });
  } else pts = def.pts.map(p => [...p]);
  pts = pts.map(p => [p[0] * TRACK_SCALE, p[1] * TRACK_SCALE, p[2] * 1.4]);
  if (reverse) pts.reverse();
  return pts;
}

export function buildTrack(def, reverse = false) {
  const cp = controlPoints(def, reverse);
  const n = cp.length;
  // dense spline (x, y, z) ← control points are [x, z, y]
  const dense = [];
  for (let i = 0; i < n; i++) {
    const g = k => { const p = cp[(k + n) % n]; return [p[0], p[2], p[1]]; };
    for (let s = 0; s < SUB; s++) dense.push(catmull(g(i - 1), g(i), g(i + 1), g(i + 2), s / SUB));
  }
  // uniform resample by horizontal arc length
  const cum = [0];
  for (let i = 1; i <= dense.length; i++) {
    const a = dense[i - 1], b = dense[i % dense.length];
    cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[2] - a[2]));
  }
  const L = cum[cum.length - 1];
  const N = Math.round(L / PHYS.STEP), step = L / N;
  let xs = new Float32Array(N), ys = new Float32Array(N), zs = new Float32Array(N);
  let j = 0;
  for (let i = 0; i < N; i++) {
    const s = i * step;
    while (cum[j + 1] < s) j++;
    const a = dense[j], b = dense[(j + 1) % dense.length], f = (s - cum[j]) / (cum[j + 1] - cum[j] || 1);
    xs[i] = a[0] + (b[0] - a[0]) * f; ys[i] = a[1] + (b[1] - a[1]) * f; zs[i] = a[2] + (b[2] - a[2]) * f;
  }
  // smooth elevation (avoid tiny bumps)
  for (let pass = 0; pass < 6; pass++) {
    const c = ys.slice();
    for (let i = 0; i < N; i++) ys[i] = (c[(i - 2 + N) % N] + c[(i - 1 + N) % N] * 2 + c[i] * 3 + c[(i + 1) % N] * 2 + c[(i + 2) % N]) / 9;
  }

  // headings & curvature
  const heading = new Float32Array(N), curv = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const a = (i - 1 + N) % N, b = (i + 1) % N;
    heading[i] = Math.atan2(xs[b] - xs[a], zs[b] - zs[a]);
  }
  for (let i = 0; i < N; i++) curv[i] = wrapAngle(heading[(i + 1) % N] - heading[(i - 1 + N) % N]) / (2 * step);
  const curvS = smoothArr(curv, 4, 3);

  // pick the start line: the point with the straightest 60 m behind and 180 m ahead (grid + pit lane)
  let best = 1e9, start = 0;
  const back = Math.round(60 / step), ahead = Math.round(180 / step);
  for (let i = 0; i < N; i++) {
    let m = 0;
    for (let k = -back; k <= ahead; k++) m = Math.max(m, Math.abs(curvS[(i + k + N) % N]) + Math.abs(ys[(i + k + N) % N] - ys[i]) * .0004);
    if (m < best - 1e-6) { best = m; start = i; }
  }
  const rot = a => { const r = new Float32Array(N); for (let i = 0; i < N; i++) r[i] = a[(i + start) % N]; return r; };
  xs = rot(xs); ys = rot(ys); zs = rot(zs);
  const hd = rot(heading), kk = rot(curvS);

  // jumps: kicker ramps baked into the elevation
  const jumps = [];
  for (const f of def.jumps || []) {
    const c = Math.round(f * N);
    jumps.push(c);
    const up = Math.round(16 / step);
    for (let k = -up; k <= 0; k++) { const i = (c + k + N) % N; ys[i] += 2.8 * (1 - (-k) / up) ** 1.4; }
  }

  // right-hand vectors (screen-right when driving along the tangent)
  const rx = new Float32Array(N), rz = new Float32Array(N);
  for (let i = 0; i < N; i++) { rx[i] = -Math.cos(hd[i]); rz[i] = Math.sin(hd[i]); }

  // banking: outer edge raised on corners
  const bank = new Float32Array(N);
  for (let i = 0; i < N; i++) bank[i] = clamp(kk[i] * 14 * (def.bank ?? .5), -.16, .16);

  // ── forks: sections where the road splits into two routes around an island ──
  // def.forks: [{ a, b, L, R, yL, yR, jump: 'L'|'R', n }] — a/b lap fractions, L/R lateral
  // offsets (m) of the left/right branch centres, yL/yR branch height offsets (m).
  const env = new Float32Array(N), offL = new Float32Array(N), offR = new Float32Array(N);
  const byL = new Float32Array(N), byR = new Float32Array(N), forkId = new Int8Array(N).fill(-1);
  const forks = [], branchJumps = [];
  const minA = Math.round(200 / step), maxB = N - Math.round(90 / step);
  // reversed layouts pick their own start line, so map fork ends through world positions
  let fwd = null;
  if (reverse && def.forks && def.forks.length) fwd = buildTrack({ ...def, forks: [], jumps: [] }, false);
  const nearest = (x, z) => { let bi = 0, bd = 1e18; for (let i = 0; i < N; i++) { const d = (xs[i] - x) ** 2 + (zs[i] - z) ** 2; if (d < bd) { bd = d; bi = i; } } return bi; };
  (def.forks || []).forEach((f, fi) => {
    let a, b;
    if (fwd) {
      const ia = Math.round(f.a * fwd.N), ib = Math.round(f.b * fwd.N);
      a = nearest(fwd.xs[ib], fwd.zs[ib]); b = nearest(fwd.xs[ia], fwd.zs[ia]);
    } else { a = Math.round(f.a * N); b = Math.round(f.b * N); }
    a = Math.max(a, minA); b = Math.min(b, maxB);
    const len = b - a; if (len < 60) return;
    const ramp = Math.min(Math.round(150 / step), Math.floor(len * .36));
    const L = reverse ? f.R : f.L, R = reverse ? f.L : f.R;
    const yL = (reverse ? f.yR : f.yL) || 0, yR = (reverse ? f.yL : f.yR) || 0;
    const jumpSide = f.jump ? (reverse ? (f.jump === 'L' ? 'R' : 'L') : f.jump) : null;
    for (let k = 0; k <= len; k++) {
      const i = a + k, e = smoothstep(0, ramp, k) * (1 - smoothstep(len - ramp, len, k));
      env[i] = e; offL[i] = L * e; offR[i] = R * e; forkId[i] = forks.length;
    }
    const fk = { a, b, L, R, jump: jumpSide, name: f.n || '' };
    // branch heights only where the island is wide enough to hide the step
    for (let i = a; i <= b; i++) {
      const gap = offL[i] + offR[i] - def.w;
      const ye = smoothstep(6, 16, gap);
      byL[i] = yL * ye; byR[i] = yR * ye;
    }
    if (jumpSide) {
      const c = a + Math.round(len * .5), up = Math.round(18 / step), arr = jumpSide === 'L' ? byL : byR;
      for (let k = -up; k <= 0; k++) arr[c + k] += 3.4 * (1 - (-k) / up) ** 1.4;
      branchJumps.push({ i: c, side: jumpSide === 'L' ? -1 : 1 });
      fk.jumpI = c;
    }
    forks.push(fk);
  });
  for (let i = 0; i < N; i++) if (env[i] > 0) bank[i] *= 1 - smoothstep(0, .5, env[i]);

  // pit lane on the right of the start straight
  const pit = { in: Math.round(24 / step), full0: Math.round(52 / step), full1: Math.round(140 / step), out: Math.round(168 / step) };
  pit.div0 = pit.full0 + 3; pit.div1 = pit.full1 - 3;
  pit.boxes = [];
  for (let b = 0; b < 5; b++) pit.boxes.push(pit.full0 + Math.round((10 + b * 16) / step));
  const pitBlend = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    if (i < pit.in || i > pit.out) pitBlend[i] = 0;
    else if (i < pit.full0) pitBlend[i] = smoothstep(pit.in, pit.full0, i);
    else if (i <= pit.full1) pitBlend[i] = 1;
    else pitBlend[i] = 1 - smoothstep(pit.full1, pit.out, i);
  }

  const w = def.w;
  const T = {
    def, reverse, N, L, step, xs, ys, zs, hd, curv: kk, rx, rz, bank, w, pit, pitBlend, jumps,
    env, offL, offR, byL, byR, forkId, forks, branchJumps,
    grip: def.grip ?? 1, gravity: def.gravity ?? 1,
  };
  T.pitDivider = w / 2 + PHYS.SHOULDER * .55;
  T.pitCenter = w / 2 + PHYS.SHOULDER + PHYS.PIT_WIDTH * .5;
  T.leftLimit = i => -(offL[i] + w / 2 + PHYS.SHOULDER);
  T.rightLimit = i => offR[i] + w / 2 + PHYS.SHOULDER + pitBlend[i] * PHYS.PIT_WIDTH;
  T.median = i => (offR[i] - offL[i]) / 2;
  // centre of the branch a lateral offset belongs to (0 outside forks)
  T.branchC = (i, lat) => env[i] > 0 ? (lat < (offR[i] - offL[i]) / 2 ? -offL[i] : offR[i]) : 0;
  T.sideC = (i, side) => side < 0 ? -offL[i] : offR[i];
  // island walls between the branches: [lo, hi] or null
  T.island = i => {
    if (env[i] <= 0) return null;
    const eL = -offL[i] + w / 2, eR = offR[i] - w / 2, gap = eR - eL;
    if (gap < 2.4) return null;
    const sh = Math.min(PHYS.SHOULDER, (gap - 1.6) / 2);
    return [eL + sh, eR - sh];
  };
  T.roadY = (i, t, lat) => {
    const i2 = (i + 1) % N;
    let y = ys[i] + (ys[i2] - ys[i]) * t + lat * Math.sin(bank[i] + (bank[i2] - bank[i]) * t);
    if (env[i] > 0 || env[i2] > 0) {
      const by = lat < (offR[i] - offL[i]) / 2 ? byL : byR;
      y += by[i] + (by[i2] - by[i]) * t;
    }
    return y;
  };
  T.pos = (i, lat = 0) => ({ x: xs[i] + rx[i] * lat, y: T.roadY(i, 0, lat), z: zs[i] + rz[i] * lat });
  // nearest drivable lateral offset (respawns): never inside an island
  T.safeLat = (i, lat) => {
    const c = T.branchC(i, lat);
    return c + clamp(lat - c, -w / 4, w / 4);
  };

  // locate: nearest sample near a hint index, with fractional t along the segment
  T.locate = (x, z, hint, out = {}) => {
    let bi = hint, bd = 1e18;
    if (hint == null || hint < 0) {
      for (let i = 0; i < N; i++) { const d = (xs[i] - x) ** 2 + (zs[i] - z) ** 2; if (d < bd) { bd = d; bi = i; } }
    } else {
      for (let k = -14; k <= 14; k++) { const i = (hint + k + N) % N, d = (xs[i] - x) ** 2 + (zs[i] - z) ** 2; if (d < bd) { bd = d; bi = i; } }
    }
    // segment projection on the side the point lies
    const i0 = bi, i1 = (bi + 1) % N, ip = (bi - 1 + N) % N;
    let a = i0, b = i1;
    const fx = xs[i1] - xs[i0], fz = zs[i1] - zs[i0];
    if ((x - xs[i0]) * fx + (z - zs[i0]) * fz < 0) { a = ip; b = i0; }
    const sx = xs[b] - xs[a], sz = zs[b] - zs[a], sl = sx * sx + sz * sz || 1;
    const t = clamp(((x - xs[a]) * sx + (z - zs[a]) * sz) / sl, 0, 1);
    const px = xs[a] + sx * t, pz = zs[a] + sz * t;
    const rxa = rx[a] + (rx[b] - rx[a]) * t, rza = rz[a] + (rz[b] - rz[a]) * t;
    out.i = a; out.t = t; out.near = bi;
    out.lat = (x - px) * rxa + (z - pz) * rza;
    out.s = (a + t) * step;
    return out;
  };

  computeRacingLine(T);
  computeBounds(T);
  computeGrid(T);
  computeItemRows(T);
  return T;
}

function smoothArr(a, r, passes) {
  const N = a.length; let c = a.slice();
  for (let p = 0; p < passes; p++) {
    const o = new Float32Array(N);
    for (let i = 0; i < N; i++) { let s = 0; for (let k = -r; k <= r; k++) s += c[(i + k + N) % N]; o[i] = s / (2 * r + 1); }
    c = o;
  }
  return c;
}

// Minimum-curvature-ish racing line by iterative relaxation inside the road.
function computeRacingLine(T) {
  const { N, xs, zs, rx, rz, w } = T;
  const lim = w / 2 - 1.7;
  const off = new Float32Array(N);
  const qx = new Float32Array(N), qz = new Float32Array(N);
  const sched = [[24, 80], [12, 80], [6, 80], [3, 60]];
  for (const [s, iters] of sched) {
    for (let it = 0; it < iters; it++) {
      for (let i = 0; i < N; i++) { qx[i] = xs[i] + rx[i] * off[i]; qz[i] = zs[i] + rz[i] * off[i]; }
      for (let i = 0; i < N; i++) {
        const a = (i - s + N) % N, b = (i + s) % N;
        const mx = (qx[a] + qx[b]) / 2, mz = (qz[a] + qz[b]) / 2;
        const o = (mx - xs[i]) * rx[i] + (mz - zs[i]) * rz[i];
        off[i] = clamp(off[i] + (o - off[i]) * .55, -lim, lim);
      }
    }
  }
  // stay out of the pit lane side on the start straight & go straight over jumps
  for (let i = 0; i < N; i++) if (T.pitBlend[i] > 0) off[i] = Math.min(off[i], lim * (1 - T.pitBlend[i] * .4));
  const lineOff = smoothArr(off, 2, 2);
  // curvature of the line
  const lk = new Float32Array(N), lh = new Float32Array(N);
  for (let i = 0; i < N; i++) { qx[i] = xs[i] + rx[i] * lineOff[i]; qz[i] = zs[i] + rz[i] * lineOff[i]; }
  for (let i = 0; i < N; i++) { const a = (i - 1 + N) % N, b = (i + 1) % N; lh[i] = Math.atan2(qx[b] - qx[a], qz[b] - qz[a]); }
  for (let i = 0; i < N; i++) {
    const a = (i - 2 + N) % N, b = (i + 2) % N;
    const ds = Math.hypot(qx[b] - qx[a], qz[b] - qz[a]) || 1;
    lk[i] = Math.abs(wrapAngle(lh[b] - lh[a])) / ds;
  }
  T.line = lineOff;
  T.lineCurv = smoothArr(lk, 2, 2);
  // inside forks: the line blends into each branch centre; corner speed uses the tighter branch
  T.lineAt = (i, side) => T.env[i] > 0 ? T.sideC(i, side) + (1 - T.env[i]) * lineOff[i] : lineOff[i];
  if (T.forks.length) {
    for (const side of [-1, 1]) {
      for (let i = 0; i < N; i++) { const o = T.lineAt(i, side); qx[i] = xs[i] + rx[i] * o; qz[i] = zs[i] + rz[i] * o; }
      for (let i = 0; i < N; i++) {
        if (T.env[i] <= 0 && T.env[(i + 3) % N] <= 0 && T.env[(i - 3 + N) % N] <= 0) continue;
        const a = (i - 3 + N) % N, b = (i + 3) % N, m1 = (i - 1 + N) % N, p1 = (i + 1) % N;
        const h1 = Math.atan2(qx[i] - qx[a], qz[i] - qz[a]), h2 = Math.atan2(qx[b] - qx[i], qz[b] - qz[i]);
        const ds = Math.hypot(qx[b] - qx[a], qz[b] - qz[a]) || 1;
        T.lineCurv[i] = Math.max(T.lineCurv[i], Math.abs(wrapAngle(h2 - h1)) / ds * 2 * .9);
      }
    }
  }
}

// per-car corner speed table (m/s) with braking pass
export function speedProfile(T, grip, downforce, vmax, brake = 19) {
  const { N, step, lineCurv } = T;
  const v = new Float32Array(N);
  const aG = PHYS.G * grip * T.grip * .93;
  for (let i = 0; i < N; i++) {
    const k = Math.max(lineCurv[i], lineCurv[(i + 1) % N], lineCurv[(i - 1 + N) % N]);
    const den = k - aG * downforce;
    v[i] = den > 1e-6 ? Math.min(vmax, Math.sqrt(aG / den)) : vmax;
  }
  for (const jc of T.jumps) for (let k = -12; k <= 2; k++) { const i = (jc + k + N) % N; v[i] = Math.min(v[i], 46); }
  for (const bj of T.branchJumps) for (let k = -12; k <= 2; k++) { const i = (bj.i + k + N) % N; v[i] = Math.min(v[i], 48); }
  for (let pass = 0; pass < 2; pass++)
    for (let i = N - 1; i >= 0; i--) {
      const nx = v[(i + 1) % N];
      v[i] = Math.min(v[i], Math.sqrt(nx * nx + 2 * brake * step));
    }
  return v;
}

function computeBounds(T) {
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (let i = 0; i < T.N; i++) {
    for (const o of [-T.offL[i], 0, T.offR[i]]) {
      const x = T.xs[i] + T.rx[i] * o, z = T.zs[i] + T.rz[i] * o;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
    }
    y0 = Math.min(y0, T.ys[i]); y1 = Math.max(y1, T.ys[i]);
  }
  T.bounds = { x0, x1, z0, z1, y0, y1, cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, size: Math.max(x1 - x0, z1 - z0) };
}

function computeGrid(T) {
  T.grid = [];
  for (let k = 0; k < 12; k++) {
    const row = k >> 1;
    const i = (T.N - Math.round((10 + row * 9) / T.step)) % T.N;
    const lat = (k % 2 ? 1 : -1) * T.w * .22;
    T.grid.push({ i, lat });
  }
}

function computeItemRows(T) {
  T.itemRows = [];
  for (const f of [.18, .42, .64, .86]) {
    let i = Math.round(f * T.N);
    // avoid jump ramps & pit lane
    for (let tries = 0; tries < 200; tries++) {
      const bad = T.jumps.some(j => Math.abs(i - j) < 20) || T.pitBlend[i] > 0 || T.env[i] > 0 || T.env[(i + 10) % T.N] > 0 || T.env[(i - 10 + T.N) % T.N] > 0;
      if (!bad) break;
      i = (i + 5) % T.N;
    }
    T.itemRows.push(i);
  }
}

// Builds a 2D path for menu thumbnails / minimap without full geometry
export function previewPath(def, reverse, n = 360) {
  const T = buildTrack(def, reverse);
  const pts = [];
  const stepI = Math.max(1, Math.floor(T.N / n));
  for (let i = 0; i < T.N; i += stepI) pts.push([T.xs[i], T.zs[i], T.ys[i]]);
  return { pts, T };
}

// Polylines for 2D drawing (minimap, menu cards): the main road plus both routes of every fork.
export function trackPolylines(T, stride = 3) {
  const out = [], { N, xs, zs, rx, rz, env, offL, offR } = T;
  let cur = null;
  for (let k = 0; k <= N; k += stride) {
    const i = k % N;
    if (env[i] > .02) { if (cur) { out.push(cur); cur = null; } continue; }
    if (!cur) cur = [];
    cur.push([xs[i], zs[i]]);
  }
  if (cur) out.push(cur);
  if (out.length > 1 && env[0] <= .02) { const last = out.pop(); out[0] = last.concat(out[0]); }
  for (const f of T.forks) for (const o of [i => -offL[i], i => offR[i]]) {
    const pl = [];
    for (let i = f.a - stride; i <= f.b + stride; i += 1) { const q = (i + N) % N, l = o(q); pl.push([xs[q] + rx[q] * l, zs[q] + rz[q] * l]); }
    out.push(pl);
  }
  return out;
}
