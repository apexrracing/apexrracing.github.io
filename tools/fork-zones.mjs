// Lists straight-ish sections (candidate fork zones) per track as lap fractions.
import { TRACKS } from '../src/config.js';
import { buildTrack } from '../src/track.js';
for (const def of TRACKS) {
  const T = buildTrack({ ...def, forks: [] }, false);
  const zones = []; let s = -1;
  for (let i = 0; i <= T.N; i++) {
    const ok = i < T.N && Math.abs(T.curv[i]) < 1 / 140 && i > 100 && i < T.N - 45 && !def.jumps?.some(j => Math.abs(j * T.N - i) < 20);
    if (ok && s < 0) s = i;
    if (!ok && s >= 0) { if ((i - s) * T.step > 260) zones.push(`${(s / T.N).toFixed(3)}-${(i / T.N).toFixed(3)} (${((i - s) * T.step) | 0}m)`); s = -1; }
  }
  console.log(def.id.padEnd(8), (T.L | 0) + 'm', zones.join('  '));
}
