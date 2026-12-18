// World leaderboard helpers. Only real players are shown (the AI filler rows are gone).

// best clean lap of a fully upgraded Hypercar driven by the Insane AI, alone on the track, nitro
// included (measured with the game's own physics; re-measure if a track or the physics change, and
// update minLap() in firestore.rules to match: the server rejects laps under 70% of these)
// eslint-disable-next-line no-unused-vars
const REF_LAP = {
  sakura: 29.5, coast: 31.36, alpine: 38.88, forest: 35.69, neon: 39.73, canyon: 35.59, volcano: 37.2, arctic: 37.85,
  jungle: 41.98, moon: 34.64, metro: 59.87, dunes: 41.5, knot: 48.65, monza: 96.85, spa: 100.33, suzuka: 97.36,
  silverstone: 93.06, monaco: 101.53, nurburg: 102.11,
  'monza-xl': 230.32, 'spa-xl': 228.87, 'suzuka-xl': 222.65, 'silverstone-xl': 213.89, 'monaco-xl': 228.56, 'nurburg-xl': 230.97,
};

// the board shown in game: real players only, best first, 10 at most (no AI rows any more)
export function mergeBoard(kind, key, board, _trackFor, mine) {
  const f = kind === 'drift' ? 's' : 't', better = (a, b) => kind === 'drift' ? a > b : a < b;
  const real = board && !board.error ? board.rows : [];
  const rows = [...real].sort((a, b) => better(a[f], b[f]) ? -1 : better(b[f], a[f]) ? 1 : 0).slice(0, 10);
  const me = board && board.me, v = me ? me[f] : mine;
  const rank = board && board.rank != null ? board.rank : v != null ? 1 + real.filter(r => r !== me && better(r[f], v)).length : null;
  const humans = board && !board.error ? board.total || 0 : 0;
  return { rows, me, rank, total: Math.max(humans, rows.length), humans };
}
