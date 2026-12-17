// House rivals: every world leaderboard is topped up to 10 rows with AI drivers, so a new
// board never looks empty. They are always shown with an AI tag, so nobody mistakes them for real players. A rival's time is the track's reference lap, scaled by how fast their
// car really is and by how well they drove it, so they are beatable in a good car. They only live
// on the client: real rows push them down, and they are never written to the cloud.
import { CARS, TRACKS } from './config.js';
import { speedProfile } from './track.js';

// nickname-style handles, as real players pick them; the first ones are "regulars" that turn up on
// many boards, like the people who play every track
const NAMES = [
  'Marc_R', 'pau07', 'Lukas.K', 'JaviGT', 'alex_92', 'Nico-F', 'sara.v', 'TomH', 'Iker14', 'mateo_r',
  'Jules', 'Dani_M', 'KevinB', 'emma.r', 'Ollie99', 'Pedro_S', 'Hugo.L', 'Yuki_T', 'Sven88', 'Leo_Z',
  'Martina', 'Joan.P', 'Finn_O', 'carlos7', 'Noah.W', 'Iris_K', 'Rafa22', 'Bea_M', 'Max.T', 'ElenaR',
  'Arnau_9', 'Luca.B',
];
const REGULARS = 10;
const COLORS = ['#2e7bd6', '#e8473c', '#3fb36b', '#8e44ad', '#f08c2b', '#e6e6e6', '#17a2b8', '#ff5fa2', '#c9d93a', '#5b4bd8', '#ff7a3c', '#ffd23f', '#111111'];
// how much slower each car is than the Hypercar over a lap, all fully upgraded (median of 5 tracks,
// measured with the Insane AI)
const CAR_F = { apex: .953, proto: .979, hyper: 1, baja: 1.007, kaze: 1.029, formula: 1.044, volt: 1.05, muscle: 1.095, rally: 1.131, gt: 1.138, hatch: 1.22, retro: 1.258, bug: 1.275, monster: 1.31, SKILL: 1.07 };
// how well each rival drives: 1st on the board is a strong lap, the rest spread out behind
const SKILL_F = [1.05, 1.065, 1.08, 1.095, 1.11, 1.125, 1.14, 1.16, 1.18, 1.2];
// drift: share of the top score
const DRIFT_F = [1, .9, .82, .75, .68, .62, .56, .5, .45, .4];

// deterministic per board
function rng(seed) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
}

// best clean lap of a fully upgraded Hypercar driven by the Insane AI, alone on the track, nitro
// included (measured with the game's own physics; re-measure if a track or the physics change, and
// update minLap() in firestore.rules to match: the server rejects laps under 70% of these)
const REF_LAP = {
  sakura: 29.5, coast: 31.36, alpine: 38.88, forest: 35.69, neon: 39.73, canyon: 35.59, volcano: 37.2, arctic: 37.85,
  jungle: 41.98, moon: 34.64, metro: 59.87, dunes: 41.5, knot: 48.65, monza: 96.85, spa: 100.33, suzuka: 97.36,
  silverstone: 93.06, monaco: 101.53, nurburg: 102.11,
  'monza-xl': 230.32, 'spa-xl': 228.87, 'suzuka-xl': 222.65, 'silverstone-xl': 213.89, 'monaco-xl': 228.56, 'nurburg-xl': 230.97,
};
// a track missing from the table: estimate from its ideal speed profile (about 30% optimistic)
function refLap(key, trackFor) {
  if (REF_LAP[key]) return REF_LAP[key];
  const xl = /-xl$/.test(key), ti = TRACKS.findIndex(t => t.id === key.replace(/-xl$/, ''));
  const T = ti >= 0 && trackFor ? trackFor(ti, xl) : null; if (!T) return 0;
  const ref = CARS.find(c => c.id === 'hyper') || CARS[0], v = speedProfile(T, ref.gr * 1.17, ref.ds * 1.48, ref.vt * 1.09, 21);
  let t = 0; for (let i = 0; i < T.N; i++) t += T.step / Math.max(v[i], 5);
  return t * 1.3;
}

const cache = new Map();
// key: a track key as the leaderboards use it ('sakura', 'monaco-xl'); trackFor(i, xl) builds/caches tracks
export function fakeRows(kind, key, trackFor) {
  const ck = kind + ':' + key; if (cache.has(ck)) return cache.get(ck);
  const base = refLap(key, trackFor); if (!base) return [];
  const R = rng(ck);
  // pick 10 different names, regulars three times as likely
  const pool = NAMES.map((n, i) => ({ n, w: i < REGULARS ? 3 : 1 })), names = [];
  while (names.length < 10) { let x = R() * pool.reduce((a, p) => a + p.w, 0), k = 0; while ((x -= pool[k].w) > 0) k++; names.push(pool.splice(k, 1)[0].n); }
  const cars = Object.keys(CAR_F);
  const rows = names.map((name, k) => {
    const jit = 1 + (R() - .5) * .01;
    const row = { uid: 'house-' + k, house: true, name, c: COLORS[Math.floor(R() * COLORS.length)] };
    if (kind === 'drift') {
      // drifters favour the sliding cars
      row.car = R() < .45 ? 'kaze' : R() < .5 ? 'rally' : cars[Math.floor(R() * cars.length)];
      const d = CARS.find(c => c.id === row.car), dr = d ? d.dr : 1.45;
      row.s = Math.round(base * 760 * DRIFT_F[k] * Math.sqrt(dr / 1.45) * jit / 10) * 10;
    } else {
      // the top of a board is mostly quick cars, further down anything goes
      const fastOnly = k < 4 && R() < .7;
      const list = fastOnly ? cars.filter(c => CAR_F[c] <= 1.05) : cars;
      row.car = list[Math.floor(R() * list.length)];
      row.t = +(base * CAR_F[row.car] * SKILL_F[k] * jit).toFixed(3);
    }
    return row;
  });
  // keep them in order after the jitter
  rows.sort((a, b) => kind === 'drift' ? b.s - a.s : a.t - b.t);
  cache.set(ck, rows);
  return rows;
}

// merge real rows (best first) with the house rows, best first, 10 at most; the player's rank
// counts the house rows that are ahead of them
export function mergeBoard(kind, key, board, trackFor, mine) {
  const f = kind === 'drift' ? 's' : 't', better = (a, b) => kind === 'drift' ? a > b : a < b;
  const real = board && !board.error ? board.rows : [];
  const all = [...real, ...fakeRows(kind, key, trackFor)].sort((a, b) => better(a[f], b[f]) ? -1 : better(b[f], a[f]) ? 1 : 0);
  const rows = all.slice(0, 10);
  let me = board && board.me, rank = null;
  const v = me ? me[f] : mine;
  if (v != null) rank = (board && board.rank != null ? board.rank : 1 + real.filter(r => better(r[f], v)).length) + fakeRows(kind, key, trackFor).filter(r => better(r[f], v)).length;
  const humans = board && !board.error ? board.total || 0 : 0;
  return { rows, me, rank, total: humans + 10, humans };
}
