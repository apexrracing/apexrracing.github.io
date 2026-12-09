// Checks every track (both directions) for self-overlap (including fork routes) and reports key stats.
import { TRACKS } from '../src/config.js';
import { buildTrack, speedProfile } from '../src/track.js';
let bad = 0;
const only = process.argv[2];
for (const def of TRACKS) {
  if (only && def.id !== only) continue;
  const T = buildTrack(def);
  // corridor centre & half width per sample
  const cx = [], cz = [], hw = [];
  for (let i = 0; i < T.N; i++) {
    const l = T.leftLimit(i), r = T.rightLimit(i), c = (l + r) / 2;
    cx.push(T.xs[i] + T.rx[i] * c); cz.push(T.zs[i] + T.rz[i] * c); hw.push((r - l) / 2);
  }
  let worst = 1e9, wi = -1, wj = -1; const crossings = new Set();
  const skip = Math.ceil(220 / T.step);
  for (let i = 0; i < T.N; i += 2) for (let j = i + skip; j < T.N; j += 2) {
    if (T.N - (j - i) < skip) continue;
    const dy = Math.abs(T.ys[i] - T.ys[j]);
    const d = Math.hypot(cx[i] - cx[j], cz[i] - cz[j]);
    const need = hw[i] + hw[j] + 6;
    if (def.cross && dy > 7.5) { if (d < need) crossings.add(Math.round(i / 40) + ':' + dy.toFixed(0)); continue; }
    if (d - need < worst) { worst = d - need; wi = i; wj = j; }
  }
  // forks: corner radius must exceed the lateral offsets so the routes stay well-formed
  let forkMsg = '';
  for (const f of T.forks) {
    // tightest corner along each route (centre path of the route)
    let minR = 1e9;
    for (const side of [-1, 1]) for (let i = f.a + 3; i <= f.b - 3; i++) {
      const P = k => [T.xs[k] + T.rx[k] * T.sideC(k, side), T.zs[k] + T.rz[k] * T.sideC(k, side)];
      const a = P(i - 3), b = P(i), c = P(i + 3);
      const h1 = Math.atan2(b[0] - a[0], b[1] - a[1]), h2 = Math.atan2(c[0] - b[0], c[1] - b[1]);
      let dh = Math.abs(h2 - h1); if (dh > Math.PI) dh = 2 * Math.PI - dh;
      const ds = Math.hypot(c[0] - a[0], c[1] - a[1]) / 2;
      minR = Math.min(minR, ds / Math.max(1e-6, dh));
    }
    const lenL = routeLen(T, f, -1), lenR = routeLen(T, f, 1);
    const ok = minR > 32;
    if (!ok) bad++;
    forkMsg += ` fork[${(f.a / T.N).toFixed(2)}-${(f.b / T.N).toFixed(2)} ${f.kinds.map(k => k.join('+')).join('|')} L${lenL | 0}/R${lenR | 0}m R${minR | 0}${ok ? '' : ' TIGHT'}]`;
  }
  if ((def.forks || []).length !== T.forks.length) { forkMsg += ' (fork overlaps start, skipped)'; bad++; }
  if (crossings.size) forkMsg += ` bridges≈${[...new Set([...crossings].map(c => c.split(':')[0]))].length}`;
  const v = speedProfile(T, 1.4, .003, 68);
  let lap = 0; for (let i = 0; i < T.N; i++) lap += T.step / v[i];
  let maxK = 0; for (let i = 0; i < T.N; i++) maxK = Math.max(maxK, Math.abs(T.curv[i]));
  const ok = worst > 0;
  if (!ok) bad++;
  console.log(`${ok ? 'OK ' : 'BAD'} ${def.n.padEnd(13)} L=${T.L.toFixed(0)}m clear=${worst.toFixed(1)} at ${wi}/${wj} minR=${(1 / maxK).toFixed(0)}m lap=${lap.toFixed(1)}s y=${T.bounds.y0.toFixed(0)}..${T.bounds.y1.toFixed(0)}${forkMsg}`);
}
console.log(bad ? `${bad} problem(s)` : 'all good');
process.exit(bad ? 1 : 0);

function routeLen(T, f, side) {
  let L = 0;
  for (let i = f.a; i < f.b; i++) {
    const o0 = T.sideC(i, side), o1 = T.sideC(i + 1, side);
    L += Math.hypot(T.xs[i + 1] + T.rx[i + 1] * o1 - T.xs[i] - T.rx[i] * o0, T.zs[i + 1] + T.rz[i + 1] * o1 - T.zs[i] - T.rz[i] * o0);
  }
  return L;
}
