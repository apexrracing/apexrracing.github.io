// Persistent profile: credits, levels, unlocks, upgrades, paint, records, ghosts, settings,
// account codes. Stored in localStorage and (for Google accounts) mirrored to the cloud.
import { CARS, CUPS, ACHIEVEMENTS, UPGRADES, MAX_LEVEL, levelReward, BADGES, MAX_BADGES, NAME_FREE, NAME_COST, SKINS, skinById } from './config.js';

// Bumping the key starts every device from a clean profile. v3 = the public release (Dec 2026):
// all earlier progress was wiped once on purpose; never change this key again.
const KEY = 'apexRacing.v3';
const OLD_KEYS = ['apexUltimate.v2', 'apexUltimate.v1', 'apexUltimate', 'apexArcade'];

// progress that belongs to the active account mode (normal player / owner); everything else
// (name, records, settings, used codes) is shared by both modes
export const SLOT_KEYS = ['credits', 'xp', 'lvlPaid', 'owned', 'upgrades', 'paint', 'skinsOwned', 'skinSel', 'events', 'car', 'car2', 'cups', 'career', 'ach', 'stats', 'missions'];

const freshSlot = () => ({
  credits: 2500, xp: 0, lvlPaid: 1,
  owned: CARS.filter(c => c.price === 0 && !c.reward).map(c => c.id),
  upgrades: {},          // carId -> {engine, tires, nitro, armor, aero}
  paint: {},             // carId -> {c, s}
  skinsOwned: [],        // skin ids bought or won (config.js SKINS)
  skinSel: {},           // carId -> skin id worn
  events: { done: {}, streak: 0, last: '', tracks: [] }, // events.js: day key -> result, streak, tracks unlocked for good
  car: 'gt', car2: 'hatch',
  cups: {},              // cupId -> best finishing position (1..)
  career: null,
  ach: {},               // achievement id -> timestamp
  stats: { races: 0, wins: 0, podiums: 0, missileHits: 0, driftBest: 0, km: 0 },
  missions: { from: 5, p: {} }, // missions.js: first mission level + progress per level
});

const DEFAULTS = () => ({
  v: 3,
  name: 'YOU',           // career standings label
  nick: '',              // public name (leaderboards, online)
  nickChanges: 0,        // name changes made (the first NAME_FREE are free)
  badges: [],            // achievement badges worn beside the name (up to MAX_BADGES)
  ...freshSlot(),
  laps: {},              // trackId -> { t, car, c }  best lap in any mode (posted to the world leaderboard)
  drift: {},             // trackId -> { s, car, c }  best single-lap Drift Attack score (posted too)
  ghosts: {},            // trackId -> {t, car, c, s, f:[x,y,z,h,d,...]}  time-trial ghost
  tutDone: false,
  codes: {},             // code id -> timestamp it was used on this account
  mode: 'normal',        // 'normal' | 'owner' (only once an owner code was used)
  slot: null,            // the inactive mode's progress, kept while the other one is played
  quick: { track: 0, mode: 'race', laps: 3, bots: 7, diff: 1, weather: 'auto', wear: true, skill: false },
  settings: {
    master: .8, music: .45, sfx: .8, engine: .6,
    quality: 'high', units: 'kmh', camera: 0, fps: false, touch: 'auto', shake: 1, assist: false,
    autoFull: typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches, // phones and tablets: go fullscreen on the first tap
  },
  rev: 0,                // time of the last local change
});

let data = load();

// missions arrived in Dec 2026: players already past level 5 start at their current level
function fixMissions(s) {
  if (!s || typeof s !== 'object') return;
  const m = s.missions;
  if (!m || typeof m !== 'object' || !(m.from >= 5)) s.missions = { from: Math.max(5, level(isFinite(s.xp) ? s.xp : 0)), p: {} };
  else if (!m.p || typeof m.p !== 'object') m.p = {};
}
function clean(d) {
  fixMissions(d); if (d.slot && typeof d.slot === 'object') fixMissions(d.slot);
  const def = DEFAULTS();
  for (const k of Object.keys(def)) if (d[k] === undefined || d[k] === null && def[k] !== null) d[k] = def[k];
  d.settings = { ...def.settings, ...d.settings };
  d.quick = { ...def.quick, ...d.quick };
  d.stats = { ...def.stats, ...d.stats };
  if (d.quick.mode === 'elim') d.quick.mode = 'race';
  for (const k of ['upgrades', 'paint', 'skinSel', 'cups', 'ach', 'laps', 'drift', 'ghosts', 'codes']) if (typeof d[k] !== 'object' || Array.isArray(d[k])) d[k] = {};
  { const e = d.events && typeof d.events === 'object' ? d.events : {}; d.events = { done: e.done && typeof e.done === 'object' ? e.done : {}, streak: e.streak > 0 ? +e.streak : 0, last: typeof e.last === 'string' ? e.last : '', tracks: Array.isArray(e.tracks) ? e.tracks.filter(x => typeof x === 'string') : [] }; }
  d.skinsOwned = [...new Set((Array.isArray(d.skinsOwned) ? d.skinsOwned : []).filter(id => skinById(id)))];
  for (const k of Object.keys(d.skinSel)) if (!skinById(d.skinSel[k]) || skinById(d.skinSel[k]).car !== k || !d.skinsOwned.includes(d.skinSel[k])) delete d.skinSel[k];
  // drop cars that no longer exist
  const ids = new Set(CARS.map(c => c.id));
  d.owned = [...new Set((Array.isArray(d.owned) ? d.owned : []).filter(id => ids.has(id)))];
  for (const c of CARS) if (c.price === 0 && !c.reward && !d.owned.includes(c.id)) d.owned.push(c.id);
  if (!ids.has(d.car)) d.car = 'gt';
  if (!ids.has(d.car2)) d.car2 = 'hatch';
  if (!isFinite(d.credits)) d.credits = 0;
  if (!isFinite(d.xp)) d.xp = 0;
  if (!(d.lvlPaid >= 1)) d.lvlPaid = level(d.xp);
  if (d.mode !== 'owner' || !(d.codes.owner || d.codes.ownerfull)) d.mode = 'normal';
  if (d.slot && typeof d.slot !== 'object') d.slot = null;
  if (!(d.nickChanges >= 0)) d.nickChanges = 0;
  if (typeof d.banner === 'string' && d.banner && !d.badges?.length) d.badges = [d.banner]; // the Dec 2026 single banner
  delete d.banner;
  d.badges = [...new Set((Array.isArray(d.badges) ? d.badges : []).filter(id => BADGES[id]))].slice(0, MAX_BADGES);
  // level-reward cars for anyone already past their level; ownerfull keeps the whole game
  // (cars, upgrades and levels added later included)
  const full = d.codes.ownerfull, ownerSlotD = d.mode === 'owner' ? d : d.slot;
  if (full && ownerSlotD && Array.isArray(ownerSlotD.owned)) fullUp(ownerSlotD);
  grantRewards(d);
  if (d.slot && Array.isArray(d.slot.owned)) grantRewards(d.slot);
  return d;
}
function grantRewards(s) {
  const L = level(s.xp || 0);
  for (const c of CARS) if (c.reward && L >= c.lvl && !s.owned.includes(c.id)) s.owned.push(c.id);
}
function fullUp(s) {
  s.owned = CARS.map(c => c.id); s.skinsOwned = SKINS.map(k => k.id);
  s.upgrades = Object.fromEntries(CARS.map(c => [c.id, Object.fromEntries(UPGRADES.map(u => [u.id, u.cost.length]))]));
  s.ach = { ...Object.fromEntries(ACHIEVEMENTS.map(a => [a.id, Date.now()])), ...(s.ach || {}) };
  s.xp = Math.max(s.xp || 0, levelXp(MAX_LEVEL)); s.lvlPaid = Math.max(s.lvlPaid || 1, MAX_LEVEL);
}

function load() {
  try { for (const k of OLD_KEYS) localStorage.removeItem(k); } catch (e) { }
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return DEFAULTS();
    return clean(JSON.parse(raw));
  } catch (e) { return DEFAULTS(); }
}

let pending = 0;
const hooks = new Set();
export const onSaved = fn => { hooks.add(fn); };
function write() {
  try { localStorage.setItem(KEY, JSON.stringify(data)); }
  catch (e) { data.ghosts = {}; try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e2) { } } // storage full: drop ghosts
}
export function save() {
  data.rev = Math.max(Date.now(), (data.rev || 0) + 1);
  for (const h of hooks) h();
  clearTimeout(pending);
  pending = setTimeout(write, 50);
}
export function saveNow() { data.rev = Math.max(Date.now(), (data.rev || 0) + 1); for (const h of hooks) h(); clearTimeout(pending); write(); }
// write without marking a local change (used after taking the cloud copy)
export function persist() { clearTimeout(pending); write(); }
addEventListener('pagehide', () => { clearTimeout(pending); write(); });

export const profile = () => data;
// replace the profile in place so every module holding a reference keeps seeing the live one
export function replaceProfile(next) {
  const d = clean(next);
  for (const k of Object.keys(data)) delete data[k];
  Object.assign(data, d);
}
// wipe progress, records and used codes; keeps the public name, settings and this device's
// cloud link (so the reset itself is what syncs to the account, instead of being merged away)
// full = true (signing out): only the settings stay
export function resetProfile(full = false) {
  const d = DEFAULTS();
  for (const k of full ? ['settings'] : ['nick', 'nickChanges', 'settings', 'cloudUid', 'syncRev', 'lbSent', 'vf', 'vt']) if (data[k] !== undefined) d[k] = data[k];
  replaceProfile(d); saveNow();
}

// ── levels ──
// (function declarations: load() needs them before the rest of the module has run)
export function level(xp) { return Math.min(MAX_LEVEL, Math.floor(Math.sqrt(Math.max(0, xp ?? data.xp) / 250)) + 1); }
export function levelXp(l) { return (l - 1) ** 2 * 250; }
// pay the credit reward of every level reached since the last payout; returns the levels paid
export function payLevels() {
  const out = [], L = level();
  while ((data.lvlPaid || 1) < L) { data.lvlPaid = (data.lvlPaid || 1) + 1; data.credits += levelReward(data.lvlPaid); out.push(data.lvlPaid); }
  grantRewards(data);
  return out;
}

export function upgradesOf(id) { return { engine: 0, tires: 0, nitro: 0, armor: 0, aero: 0, ...(data.upgrades[id] || {}) }; }

// ── achievement badges and name changes ──
export const badgeOk = id => { const b = BADGES[id]; return !!b && (isFull() || (b.lvl ? level() >= b.lvl : !!data.ach[id])); };
export const myBadges = () => (data.badges || []).filter(badgeOk).slice(0, MAX_BADGES);
// wear or take off a badge; returns false when it can't be worn (locked, or already wearing the maximum)
export function toggleBadge(id) {
  const cur = myBadges();
  if (cur.includes(id)) data.badges = cur.filter(x => x !== id);
  else if (!badgeOk(id) || cur.length >= MAX_BADGES) return false;
  else data.badges = [...cur, id];
  save(); return true;
}
export const nickCost = () => (data.nickChanges || 0) < NAME_FREE ? 0 : NAME_COST;
// rename: free the first NAME_FREE times, then NAME_COST credits each. Returns '' or an error.
export function renameNick(v) {
  const cost = nickCost();
  if (data.credits < cost) return `A name change costs ₵${cost.toLocaleString('en-US')}`;
  data.credits -= cost; data.nickChanges = (data.nickChanges || 0) + 1; data.nick = v; save();
  return '';
}
export function paintOf(id) { const c = CARS.find(c => c.id === id); return { c: c.c, s: c.s, ...(data.paint[id] || {}) }; }

export function unlock(id, onUnlock) {
  if (data.ach[id]) return false;
  data.ach[id] = Date.now();
  save();
  onUnlock && onUnlock(id);
  return true;
}

// ── account modes and codes ──
export const isFull = () => data.mode === 'owner';
export const ownerTier = () => data.codes.ownerfull ? 'ownerfull' : data.codes.owner ? 'owner' : null;
export const ownsSkin = id => isFull() || data.skinsOwned.includes(id);
export const skinOf = carId => { const id = data.skinSel[carId]; return id && ownsSkin(id) ? id : ''; };
export function grantSkin(id) { if (!skinById(id) || data.skinsOwned.includes(id)) return false; data.skinsOwned.push(id); return true; }
export const owns = id => isFull() || data.owned.includes(id);
export const carLevelOk = c => isFull() || level() >= (c.lvl || 1);
export const cupOpen = c => isFull() || !c.req || (data.cups[c.req] && data.cups[c.req] <= 3);
export const trackOpen = t => isFull() || !t.lock || !!data.codes.trackhack || data.events.tracks.includes(t.id) || (data.cups[t.lock] && data.cups[t.lock] <= 3);

const pickSlot = d => { const o = {}; for (const k of SLOT_KEYS) o[k] = structuredClone(d[k] ?? freshSlot()[k]); return o; };
// switch between the normal player's progress and the owner's progress (name, records and
// settings stay the same)
export function setMode(mode) {
  if (mode === data.mode) return false;
  if (mode === 'owner' && !ownerTier()) return false;
  const active = pickSlot(data), other = data.slot || (mode === 'owner' ? ownerSlot(active, ownerTier()) : freshSlot());
  Object.assign(data, pickSlot(other));
  data.slot = active; data.mode = mode;
  grantRewards(data);
  if (!data.owned.includes(data.car)) data.car = 'gt';
  saveNow();
  return true;
}
function ownerSlot(base, tier) {
  const s = structuredClone(base);
  s.credits = (s.credits || 0) + 1000000;
  if (tier === 'ownerfull') {
    fullUp(s);
    s.cups = Object.fromEntries(CUPS.map(c => [c.id, 1]));
    s.career = null;
  }
  return s;
}
// apply a verified code. Each code works once per account (a progress reset frees it again).
export function redeem(id) {
  // unlimited: ₵5,000 every time, into the progress being played
  const cash = { cash5000: 5000, cash10000: 10000, cash20000: 20000 }[id];
  if (cash) { data.credits = (data.credits || 0) + cash; saveNow(); return { ok: true, title: '₵' + cash.toLocaleString('en-US') + ' ADDED', msg: 'Credits added to your account' }; }
  if (data.codes[id]) return { ok: false, msg: 'This code was already used on this account.' };
  if (id === 'premium') {
    const s = data.mode === 'owner' && data.slot ? data.slot : data; // the normal player's progress
    s.xp = Math.max(s.xp || 0, levelXp(10)); s.lvlPaid = Math.max(s.lvlPaid || 1, 10); s.credits = (s.credits || 0) + 10000;
    data.codes.premium = Date.now(); saveNow();
    return { ok: true, title: 'PREMIUM UNLOCKED', msg: 'Level 10 reached · ₵10,000 added' };
  }
  if (id.startsWith('car:')) {
    const car = CARS.find(c => 'car:' + c.id === id); if (!car) return { ok: false, msg: 'Unknown code.' };
    const s = data.mode === 'owner' && data.slot ? data.slot : data; // the normal player's progress
    data.codes[id] = Date.now();
    if (!s.owned.includes(car.id)) s.owned.push(car.id);
    saveNow();
    return { ok: true, title: car.n.toUpperCase() + ' UNLOCKED', msg: 'The car is in your garage' + (s === data ? '' : ' (normal player progress)') };
  }
  if (id === 'trackhack') { data.codes.trackhack = Date.now(); saveNow(); return { ok: true, title: 'ALL TRACKS UNLOCKED', msg: 'Every track is open in Quick Race, Time Trial, Drift and Online' }; }
  if (id === 'owner' && data.codes.ownerfull) return { ok: false, msg: 'This account already has full owner access. Use the switch in Settings to change between owner and normal player.' };
  if (id === 'owner' || id === 'ownerfull') {
    const hadFull = !!data.codes.ownerfull;
    data.codes[id] = Date.now();
    const normal = data.mode === 'owner' ? data.slot || freshSlot() : pickSlot(data);
    if (id === 'ownerfull' || !hadFull) {
      // build (or rebuild) the owner progress from the normal player's progress
      const own = ownerSlot(id === 'ownerfull' && data.mode === 'owner' ? pickSlot(data) : normal, id);
      Object.assign(data, pickSlot(own)); data.slot = normal;
    } else if (data.mode !== 'owner') { const own = data.slot; data.slot = normal; Object.assign(data, pickSlot(own || ownerSlot(normal, 'ownerfull'))); }
    data.mode = 'owner';
    saveNow();
    return { ok: true, title: id === 'ownerfull' ? 'OWNER · EVERYTHING UNLOCKED' : 'OWNER ACCOUNT', msg: id === 'ownerfull' ? 'Every car, upgrade, cup and level · ₵1,000,000 added' : 'Every car, track and cup is open · ₵1,000,000 added' };
  }
  return { ok: false, msg: 'Unknown code.' };
}
