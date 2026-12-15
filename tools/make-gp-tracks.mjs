// Builds src/gpTracks.js: control points for the five Grand Prix circuits.
//   layout  : centre lines from github.com/bacinger/f1-circuits (MIT), which come from OpenStreetMap (© OpenStreetMap contributors, ODbL)
//   heights : Copernicus 90 m terrain model through open-meteo.com
// Run: node tools/make-gp-tracks.mjs   (needs a network connection; the result is committed, so this is only for regenerating)
import { writeFileSync, readFileSync } from 'node:fs';

// s: game metres per real metre (laps are shortened for an arcade race) · rMin: tightest corner radius in game metres
// ys: how much the real height changes are exaggerated · w: road width
const CIRCUITS = [
  { id: 'monza', file: 'it-1922', s: .62, rMin: 40, hs: 1.5 },
  { id: 'spa', file: 'be-1925', s: .55, rMin: 38, hs: 1.5 },
  { id: 'suzuka', file: 'jp-1962', s: .62, rMin: 38, hs: 1.6, bridge: true },
  { id: 'silverstone', file: 'gb-1948', s: .62, rMin: 40, hs: 1.8 },
  { id: 'monaco', file: 'mc-1929', s: 1.1, rMin: 32, hs: 1.2 },
  { id: 'nurburg', file: 'de-1927', s: .84, rMin: 40, hs: 1.6 },
];
// ONLY=nurburg node tools/make-gp-tracks.mjs  regenerates just that circuit and keeps the others as they are
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null;
const SCALE = 1.5; // TRACK_SCALE in track.js: control points are multiplied by it
const SPACING = 44; // game metres between control points

const out = {};
for (const c of CIRCUITS) {
  if (ONLY && !ONLY.includes(c.id)) continue;
  const gj = await (await fetch(`https://raw.githubusercontent.com/bacinger/f1-circuits/master/circuits/${c.file}.geojson`)).json();
  const f = gj.features[0], ll = f.geometry.coordinates;
  const lat0 = ll.reduce((a, p) => a + p[1], 0) / ll.length, lon0 = ll.reduce((a, p) => a + p[0], 0) / ll.length;
  const kx = Math.cos(lat0 * Math.PI / 180) * 111320, kz = 110540;
  // x east, z south: the same handedness as the real map seen from above
  let P = ll.map(([lo, la]) => [(lo - lon0) * kx, -(la - lat0) * kz]);
  if (Math.hypot(P[0][0] - P.at(-1)[0], P[0][1] - P.at(-1)[1]) < 1) P.pop();
  // resample every SPACING/s real metres
  const ds = SPACING / c.s;
  const closed = [...P, P[0]];
  const cum = [0]; for (let i = 1; i < closed.length; i++) cum.push(cum[i - 1] + Math.hypot(closed[i][0] - closed[i - 1][0], closed[i][1] - closed[i - 1][1]));
  const Lreal = cum.at(-1), n = Math.round(Lreal / ds), step = Lreal / n;
  let R = [], j = 0;
  for (let i = 0; i < n; i++) {
    const d = i * step; while (cum[j + 1] < d) j++;
    const t = (d - cum[j]) / (cum[j + 1] - cum[j]);
    R.push([closed[j][0] + (closed[j + 1][0] - closed[j][0]) * t, closed[j][1] + (closed[j + 1][1] - closed[j][1]) * t]);
  }
  // game-metre coordinates
  R = R.map(p => [p[0] * c.s, p[1] * c.s]);
  const radius = (a, b, d) => { // circumradius of three points
    const ab = Math.hypot(b[0] - a[0], b[1] - a[1]), bc = Math.hypot(d[0] - b[0], d[1] - b[1]), ca = Math.hypot(a[0] - d[0], a[1] - d[1]);
    const cr = Math.abs((b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0]));
    return cr < 1e-9 ? 1e9 : ab * bc * ca / (2 * cr);
  };
  // The road is wider than the real corners and parallel legs would let a game car turn or fit, so:
  //  1. corners tighter than rMin are relaxed, 2. parts of the lap that run closer than DMIN to each other are pushed apart
  //     (not at the one deliberate crossover of Suzuka), 3. repeated until both hold.
  const DMIN = 36;
  let cross = null;
  if (c.bridge) {
    for (let i = 0; i < n; i++) for (let j = i + 12; j < n - 12; j++) {
      const d = Math.hypot(R[i][0] - R[j][0], R[i][1] - R[j][1]);
      if (d < 70 && (!cross || d < cross.d)) cross = { i, j, d };
    }
  }
  const nearCross = (i, j) => cross && ((Math.abs(i - cross.i) < 8 && Math.abs(j - cross.j) < 8) || (Math.abs(j - cross.i) < 8 && Math.abs(i - cross.j) < 8));
  for (let it = 0; it < 3000; it++) {
    let bad = 0; const nx = R.map(p => p.slice());
    for (let i = 0; i < n; i++) {
      const a = R[(i - 1 + n) % n], b = R[i], d = R[(i + 1) % n];
      if (radius(a, b, d) < c.rMin) { bad++; for (const k of [0, 1]) nx[i][k] = b[k] + ((a[k] + d[k]) / 2 - b[k]) * .35; }
    }
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      let di = j - i; di = Math.min(di, n - di);
      if (di < 7 || nearCross(i, j)) continue;
      const dx = nx[j][0] - nx[i][0], dz = nx[j][1] - nx[i][1], dd = Math.hypot(dx, dz);
      if (dd < DMIN) { bad++; const f = (DMIN - dd) / (2 * (dd || 1)) * .3; nx[i][0] -= dx * f; nx[i][1] -= dz * f; nx[j][0] += dx * f; nx[j][1] += dz * f; }
    }
    R = nx; if (!bad) break;
  }
  // heights (real metres) → game
  const elev = [];
  for (let i = 0; i < n; i += 100) {
    const sl = R.slice(i, i + 100).map(p => [lat0 - p[1] / c.s / kz, lon0 + p[0] / c.s / kx]);
    const url = `https://api.open-meteo.com/v1/elevation?latitude=${sl.map(p => p[0].toFixed(5)).join(',')}&longitude=${sl.map(p => p[1].toFixed(5)).join(',')}`;
    const r = await (await fetch(url)).json(); elev.push(...r.elevation);
  }
  const lo = Math.min(...elev);
  // light smoothing: the terrain model is coarse
  let E = elev.map(e => e - lo);
  for (let p = 0; p < 3; p++) E = E.map((_, i) => (E[(i - 1 + n) % n] + 2 * E[i] + E[(i + 1) % n]) / 4);
  if (c.bridge) {
    // the figure-eight crossover: find where the lap crosses itself and lift the later pass 14 m (game) above the earlier one
    let best = null;
    for (let i = 0; i < n; i++) for (let j = i + 12; j < n - 12; j++) {
      if (Math.hypot(R[i][0] - R[j][0], R[i][1] - R[j][1]) < 70) { const d = Math.hypot(R[i][0] - R[j][0], R[i][1] - R[j][1]); if (!best || d < best.d) best = { i, j, d }; }
    }
    if (best) {
      const target = Math.max(E[best.i], E[best.j]) / 1 ;
      const lift = 14 / (c.s * c.hs); // in real metres of height
      for (let k = -9; k <= 9; k++) { const q = (best.j + k + n) % n, w = .5 + .5 * Math.cos(Math.PI * k / 10); E[q] = Math.max(E[q], (E[best.i] + lift) * w + E[q] * (1 - w)); }
      console.log('  crossover at points', best.i, best.j, 'distance', best.d.toFixed(0));
    }
  }
  const pts = R.map((p, i) => [Math.round(p[0] / SCALE), Math.round(p[1] / SCALE), +(E[i] * c.s * c.hs / (1.4)).toFixed(1)]);
  out[c.id] = pts;
  console.log(c.id, 'real', Lreal | 0, 'm  game', (Lreal * c.s) | 0, 'm  points', n, 'height range', Math.min(...E).toFixed(0), '-', Math.max(...E).toFixed(0), 'm');
}
const HEAD = `// Generated by tools/make-gp-tracks.mjs: control points [x, z, y] of the Grand Prix circuits.
// Layouts: github.com/bacinger/f1-circuits (MIT), from OpenStreetMap data © OpenStreetMap contributors (ODbL).
// Heights: Copernicus 90 m terrain model via open-meteo.com. Shortened and widened for an arcade race.
`;
const file = new URL('../src/gpTracks.js', import.meta.url);
const lines = {};
if (ONLY) for (const l of readFileSync(file, 'utf8').split('\n')) { const m = l.match(/^export const (GP_\w+) =/); if (m) lines[m[1]] = l; }
for (const [id, pts] of Object.entries(out)) lines['GP_' + id.toUpperCase()] = `export const GP_${id.toUpperCase()} = ${JSON.stringify(pts)};`;
writeFileSync(file, HEAD + Object.values(lines).join('\n') + '\n');
