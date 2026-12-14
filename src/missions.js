// Missions: open at MISSION_LVL. Every level from then on adds five missions; finishing all
// five of a level's missions pays 60% of the XP between that level and the next (12% each).
// Missions a player hasn't finished stay open when they level up, next to the new ones.
// The mission list of each level is the same on every device (seeded by the level), so only
// the progress is stored: profile.missions = { from, p: { [level]: [progress × 5] } }.
import { TRACKS, DIFFICULTY } from './config.js';
import { profile, level, levelXp, save } from './save.js';

export const MISSION_LVL = 5, PER_LEVEL = 5, MISSION_SHARE = .6;
const OPEN_TRACKS = TRACKS.map((t, i) => ({ t, i })).filter(x => !x.t.lock);
const RACING = m => m === 'race' || m === 'f1' || m === 'items' || m === 'elim';

// mission templates: n = target, ev(e) = progress this race gives (e = race summary)
const POOL = {
  races: L => ({ n: 2 + Math.floor(L / 12), d: n => `Finish ${n} races`, ev: e => e.mode !== 'tutorial' ? 1 : 0 }),
  podium: L => ({ n: 1 + Math.floor(L / 20), d: n => n > 1 ? `Finish in the top 3 ${n} times` : 'Finish a race in the top 3', ev: e => RACING(e.mode) && e.pos <= 3 ? 1 : 0 }),
  win: L => ({ n: L >= 25 ? 2 : 1, d: n => n > 1 ? `Win ${n} races` : 'Win a race', ev: e => RACING(e.mode) && e.pos === 1 ? 1 : 0 }),
  track: (L, r) => { const { t, i } = OPEN_TRACKS[Math.floor(r() * OPEN_TRACKS.length)]; return { n: 1, d: () => `Finish a race on ${t.n}`, ev: e => RACING(e.mode) && e.track === i ? 1 : 0 }; },
  drift: L => { const x = Math.round((15000 + L * 1200) / 1000) * 1000; return { n: 1, d: () => `Score ${x.toLocaleString('en-US')} in one Drift Attack`, ev: e => e.mode === 'drift' && e.drift >= x ? 1 : 0 }; },
  km: L => ({ n: 5 + Math.floor(L / 5) * 2, d: n => `Drive ${n} km`, unit: 'km', ev: e => e.mode !== 'tutorial' ? e.km : 0 }),
  missiles: L => ({ n: 2 + Math.floor(L / 15), d: n => `Hit ${n} rivals with missiles (Power-ups)`, ev: e => e.missiles }),
  elim: () => ({ n: 1, d: () => 'Finish an Elimination race in the top 3', ev: e => e.mode === 'elim' && e.pos <= 3 ? 1 : 0 }),
  trial: () => ({ n: 1, d: () => 'Set a lap in Time Trial', ev: e => e.mode === 'trial' ? 1 : 0 }),
  clean: () => ({ n: 1, d: () => 'Finish a race in the top 5 with under 10% damage', ev: e => RACING(e.mode) && e.pos <= 5 && e.dmg < 10 ? 1 : 0 }),
  hard: () => ({ n: 1, d: () => `Finish in the top 3 on ${DIFFICULTY[2].n} or ${DIFFICULTY[3].n}`, ev: e => RACING(e.mode) && !e.online && e.diff >= 2 && e.pos <= 3 ? 1 : 0 }),
  online: () => ({ n: 1, d: () => 'Finish an online race (AI rivals count)', ev: e => e.online && RACING(e.mode) ? 1 : 0 }),
};
const KEYS = Object.keys(POOL);
const cache = new Map();
// the five missions of a level (always the same for that level)
export function missionsOf(L) {
  if (cache.has(L)) return cache.get(L);
  let s = (L * 2654435761) >>> 0;
  const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const keys = [...KEYS];
  for (let i = keys.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [keys[i], keys[j]] = [keys[j], keys[i]]; }
  // one "finish races" style mission every level so there is always an easy one
  const pick = ['races', ...keys.filter(k => k !== 'races')].slice(0, PER_LEVEL);
  const list = pick.map((k, idx) => { const m = POOL[k](L, r); return { id: L + ':' + idx, k, n: m.n, unit: m.unit, text: m.d(m.n), ev: m.ev }; });
  cache.set(L, list);
  return list;
}
// XP each mission of level L pays
export const missionXp = L => Math.round((levelXp(L + 1) - levelXp(L)) * MISSION_SHARE / PER_LEVEL);

function state() {
  const P = profile();
  if (!P.missions || typeof P.missions !== 'object') P.missions = {};
  const M = P.missions;
  if (!(M.from >= MISSION_LVL)) M.from = Math.max(MISSION_LVL, level()); // players who were already past level 5 start at their level
  if (!M.p || typeof M.p !== 'object') M.p = {};
  return M;
}
export const missionsOpen = () => level() >= MISSION_LVL;
// every mission level the player has, oldest first: [{ L, list: [{…, p, done}] }]
export function missionBoard() {
  if (!missionsOpen()) return [];
  const M = state(), out = [];
  for (let L = M.from; L <= level(); L++) {
    const p = M.p[L] || [];
    out.push({ L, xp: missionXp(L), list: missionsOf(L).map((m, i) => ({ ...m, p: Math.min(m.n, p[i] || 0), done: (p[i] || 0) >= m.n })) });
  }
  return out;
}
export const openMissionCount = () => missionBoard().reduce((a, b) => a + b.list.filter(m => !m.done).length, 0);

// a race ended: move every open mission along. Returns the missions completed now (XP already added).
export function missionsAfterRace(e) {
  if (!missionsOpen()) return [];
  const P = profile(), M = state(), top = level(), done = [];
  for (let L = M.from; L <= top; L++) {
    const list = missionsOf(L), p = M.p[L] ? [...M.p[L]] : Array(PER_LEVEL).fill(0);
    let changed = false;
    list.forEach((m, i) => {
      if ((p[i] || 0) >= m.n) return;
      const g = +m.ev(e) || 0; if (g <= 0) return;
      p[i] = Math.min(m.n, Math.round(((p[i] || 0) + g) * 100) / 100); changed = true;
      if (p[i] >= m.n) { const xp = missionXp(L); P.xp += xp; done.push({ ...m, L, xp }); }
    });
    if (changed) M.p[L] = p;
  }
  if (done.length) save();
  return done;
}
