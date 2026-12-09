// Persistent profile: credits, unlocks, upgrades, paint, records, ghosts, settings.
import { CARS } from './config.js';

const KEY = 'apexUltimate.v2';

const DEFAULTS = () => ({
  name: 'YOU',
  credits: 2500,
  xp: 0,
  owned: CARS.filter(c => c.price === 0).map(c => c.id),
  upgrades: {},          // carId -> {engine, tires, nitro, armor}
  paint: {},             // carId -> {c, s}
  car: 'gt',
  car2: 'hatch',
  best: {},              // trackKey -> best lap seconds (any mode)
  ttBest: {},            // trackKey -> best time-trial lap (the one posted to the global leaderboard)
  ghosts: {},            // trackKey -> {t, car, c, s, f:[x,y,z,h,...]}
  cups: {},              // cupId -> best finishing position (1..)
  ach: {},               // achievement id -> timestamp
  stats: { races: 0, wins: 0, podiums: 0, missileHits: 0, driftBest: 0, km: 0 },
  quick: { track: 0, mode: 'race', laps: 3, bots: 7, diff: 1, weather: 'auto', wear: true },
  settings: {
    master: .8, music: .45, sfx: .8, engine: .6,
    quality: 'high', units: 'kmh', camera: 0, fps: false, touch: 'auto', shake: 1, assist: false,
  },
});

let data = load();

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return DEFAULTS();
    const d = JSON.parse(raw), def = DEFAULTS();
    // shallow-merge so new fields appear after updates
    for (const k of Object.keys(def)) if (d[k] === undefined) d[k] = def[k];
    d.settings = { ...def.settings, ...d.settings };
    d.quick = { ...def.quick, ...d.quick };
    d.stats = { ...def.stats, ...d.stats };
    // drop cars that no longer exist (e.g. after a car was retired)
    const ids = new Set(CARS.map(c => c.id));
    d.owned = d.owned.filter(id => ids.has(id));
    if (!ids.has(d.car)) d.car = 'gt';
    if (!ids.has(d.car2)) d.car2 = 'hatch';
    // older saves: time-trial bests live in the ghosts
    for (const [k, g] of Object.entries(d.ghosts || {})) if (g && g.t && (d.ttBest[k] == null || g.t < d.ttBest[k])) { d.ttBest[k] = g.t; (d.ttCar ||= {})[k] = { id: g.car, c: g.c }; }
    return d;
  } catch (e) { return DEFAULTS(); }
}

let pending = 0, hook = null;
export const onSaved = fn => { hook = fn; };
export function save() {
  data.rev = Date.now(); hook && hook();
  clearTimeout(pending);
  pending = setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { /* storage full: drop ghosts */ data.ghosts = {}; } }, 50);
}
export function saveNow() { data.rev = Date.now(); hook && hook(); try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { } }
export const profile = () => data;
export function resetProfile() { data = DEFAULTS(); saveNow(); }

export const level = xp => Math.floor(Math.sqrt((xp ?? data.xp) / 250)) + 1;
export const levelXp = l => (l - 1) ** 2 * 250;

export function upgradesOf(id) { return { engine: 0, tires: 0, nitro: 0, armor: 0, ...(data.upgrades[id] || {}) }; }
export function paintOf(id) { const c = CARS.find(c => c.id === id); return { c: c.c, s: c.s, ...(data.paint[id] || {}) }; }

export function unlock(id, onUnlock) {
  if (data.ach[id]) return false;
  data.ach[id] = Date.now();
  save();
  onUnlock && onUnlock(id);
  return true;
}

// ── full access (set only after the stored key verifies) ──
let full = false;
export const isFull = () => full;
export const setFull = v => { full = !!v; };
export const owns = id => full || data.owned.includes(id);
export const cupOpen = c => full || !c.req || (data.cups[c.req] && data.cups[c.req] <= 3);
export const trackOpen = t => full || !t.lock || (data.cups[t.lock] && data.cups[t.lock] <= 3);
