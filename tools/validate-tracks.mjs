// Checks every track (both directions) for self-overlap (including fork routes) and reports key stats.
import { TRACKS } from '../src/config.js';
import { buildTrack, speedProfile } from '../src/track.js';
let bad = 0;
const only = process.argv[2];
for (const def of TRACKS) for (const rev of [false, true]) {
  if (only && def.id !== only) continue;
  const T = buildTrack(def, rev);
  // corridor centre & half width per sample
  const cx = [], cz = [], hw = [];
  for (let i = 0; i < T.N; i++) {
    const l = T.leftLimit(i), r = T.rightLimit(i), c = (l + r) / 2;
    cx.push(T.xs[i] + T.rx[i] * c); cz.push(T.zs[i] + T.rz[i] * c); hw.push((r - l) / 2);
  }
  let worst = 1e9, wi = -1, wj = -1;
  const skip = Math.ceil(220 / T.step);
  for (let i = 0; i < T.N; i += 2) for (let j = i + skip; j < T.N; j += 2) {
    if (T.N - (j - i) < skip) continue;
    const dy = Math.abs(T.ys[i] - T.ys[j]);
    if (def.cross && dy > 6) continue;
    const d = Math.hypot(cx[i] - cx[j], cz[i] - cz[j]);
    const need = hw[i] + hw[j] + 6;
    if (d - need < worst) { worst = d - need; wi = i; wj = j; }
  }
  // forks: corner radius must exceed the lateral offsets so the routes stay well-formed
  let forkMsg = '';
  for (const f of T.forks) {
    let minR = 1e9;
    for (let i = f.a; i <= f.b; i++) minR = Math.min(minR, 1 / Math.max(1e-6, Math.abs(T.curv[i])));
    const need = Math.max(f.L, f.R) + T.w / 2 + 12;
    const ok = minR > need * 1.6;
    if (!ok) bad++;
    forkMsg += ` fork[${(f.a / T.N).toFixed(2)}-${(f.b / T.N).toFixed(2)} ${(f.b - f.a) * T.step | 0}m R${minR | 0}${ok ? '' : ' TIGHT'}]`;
  }
  if ((def.forks || []).length !== T.forks.length) forkMsg += ' (fork overlaps start, skipped)';
  const v = speedProfile(T, 1.4, .003, 68);
  let lap = 0; for (let i = 0; i < T.N; i++) lap += T.step / v[i];
  let maxK = 0; for (let i = 0; i < T.N; i++) maxK = Math.max(maxK, Math.abs(T.curv[i]));
  const ok = worst > 0;
  if (!ok) bad++;
  console.log(`${ok ? 'OK ' : 'BAD'} ${def.n.padEnd(13)} ${rev ? 'R' : 'F'} L=${T.L.toFixed(0)}m clear=${worst.toFixed(1)} at ${wi}/${wj} minR=${(1 / maxK).toFixed(0)}m lap=${lap.toFixed(1)}s y=${T.bounds.y0.toFixed(0)}..${T.bounds.y1.toFixed(0)}${forkMsg}`);
}
console.log(bad ? `${bad} problem(s)` : 'all good');
process.exit(bad ? 1 : 0);
