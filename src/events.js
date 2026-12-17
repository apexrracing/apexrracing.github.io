// Daily events: one race challenge per calendar day (local time), on a 30-day rota that starts on 15 Dec 2026 and then
// repeats. Every event is a fixed set-up (track, mode, laps, weather, sometimes a lent car) with one goal. Reaching the goal pays
// credits and XP, and some days also a skin, a car or a track that stays unlocked for good. Events can be raced on tracks
// the player has not unlocked yet. Missed days are gone, so the streak (consecutive days finished) adds up to +50 % credits.
import { TRACKS, CARS, DIFFICULTY, skinById } from './config.js';

export const EVENT_START = '2026-12-15';
export const STREAK_STEP = .1, STREAK_MAX = .5;

// goal kinds: pos (finish at or above v) · clean (finish at or above v with under 8 % damage) · drift (Drift Attack score ≥ v)
const G = { win: { t: 'pos', v: 1 }, p3: { t: 'pos', v: 3 }, p5: { t: 'pos', v: 5 }, c3: { t: 'clean', v: 3 }, c1: { t: 'clean', v: 1 } };
const dr = v => ({ t: 'drift', v });
// Every event has a fixed car: everybody drives the same stock car. Only the gold days (every fourth day) pay anything besides
// credits and XP: a skin, a car or tracks that stay unlocked for good.
// [title, text, track id, mode, laps, difficulty (0-3), weather, goal, car, gold reward, extras]
const E = (n, d, track, mode, laps, diff, weather, goal, car, gold = null, x = {}) => {
  const base = [1200, 1700, 2400, 3500][gold ? Math.max(diff, 2) : diff] + (goal.t === 'clean' ? 400 : 0);
  const reward = gold ? { cr: Math.round(base * 1.8 / 50) * 50, xp: Math.round(base * 1.8 / 8), ...gold } : { cr: base, xp: Math.round(base / 8) };
  return { n, d, track, mode, laps, diff, weather, goal, car, reward, gold: !!gold, bots: mode === 'drift' ? 3 : 7, wear: false, xl: false, ...x };
};
const W = { wear: true };

export const EVENTS = [
  /*  1 */ E('Sakura Opener', 'A friendly start in the cherry-blossom park.', 'sakura', 'race', 3, 1, 'auto', G.p3, 'gt'),
  /*  2 */ E('Jungle Run', 'Try the Jungle Temple before you unlock it.', 'jungle', 'race', 3, 1, 'auto', G.p5, 'rally'),
  /*  3 */ E('Power-Up Panic', 'Missiles, oil and shockwaves on the coast.', 'coast', 'items', 3, 1, 'clear', G.win, 'hatch'),
  /*  4 */ E('Gold: Temple Trophy', 'Win the Jungle Temple and keep the track for good.', 'jungle', 'race', 3, 2, 'auto', G.p3, 'baja', { tracks: ['jungle'] }),
  /*  5 */ E('Drift Night', 'Neon City after dark. Chain the drifts.', 'neon', 'drift', 2, 1, 'night', dr(25000), 'kaze'),
  /*  6 */ E('Cold Snap', 'Heavy snow on the Alpine Pass. Keep it clean.', 'alpine', 'race', 3, 2, 'snow', G.c3, 'rally'),
  /*  7 */ E('Moonwalk', 'Low gravity on the Moon Base.', 'moon', 'race', 3, 1, 'auto', G.p3, 'proto'),
  /*  8 */ E('Gold: Bubble Rally', 'Win the Sunset Coast in the Bubble Bug and take it home.', 'coast', 'race', 3, 1, 'clear', G.win, 'bug', { skin: 'hatch_1', car: 'bug' }),
  /*  9 */ E('Forest Rain', 'Slippery Redwood Forest. Win it.', 'forest', 'race', 3, 1, 'rain', G.win, 'muscle'),
  /* 10 */ E('Dune Rally', 'Loose sand and big jumps.', 'dunes', 'race', 3, 1, 'auto', G.p5, 'baja'),
  /* 11 */ E('Volcano Drift', 'Slide around the Volcano Rim.', 'volcano', 'drift', 2, 1, 'auto', dr(35000), 'muscle'),
  /* 12 */ E('Gold: Lunar Landing', 'Win on the Moon Base and the track is yours.', 'moon', 'race', 3, 1, 'auto', G.p3, 'volt', { tracks: ['moon'] }),
  /* 13 */ E('Metro Rush', 'The Cyber Metro at night.', 'metro', 'race', 3, 1, 'night', G.p3, 'volt'),
  /* 14 */ E('Arctic Slide', 'Ice and snow on the Arctic Circuit.', 'arctic', 'race', 3, 1, 'snow', G.p5, 'muscle'),
  /* 15 */ E('Canyon Sprint', 'Fast and wide Canyon Run.', 'canyon', 'race', 3, 1, 'clear', G.p3, 'hyper'),
  /* 16 */ E('Gold: Drift King', 'A 60 000 drift score on the Sunset Coast wins the Touge skin.', 'coast', 'drift', 3, 1, 'clear', dr(60000), 'kaze', { skin: 'kaze_1' }),
  /* 17 */ E('Knot Theory', 'The twisting Triple Knot.', 'knot', 'race', 3, 1, 'auto', G.p3, 'hatch'),
  /* 18 */ E('Night Missiles', 'Power-ups in the neon dark. Win it.', 'neon', 'items', 3, 1, 'night', G.win, 'gt'),
  /* 19 */ E('Hill Climb', 'Rain on the Alpine Pass.', 'alpine', 'race', 4, 2, 'rain', G.p3, 'rally'),
  /* 20 */ E('Gold: Metro Night', 'Win the Cyber Metro and unlock it, with a skin.', 'metro', 'race', 3, 1, 'night', G.win, 'volt', { tracks: ['metro'], skin: 'volt_1' }),
  /* 21 */ E('Clean Sheet', 'Win Sakura Gardens with under 8% damage.', 'sakura', 'race', 4, 1, 'auto', G.c1, 'retro'),
  /* 22 */ E('Jungle Drift', 'Slide through the temple ruins.', 'jungle', 'drift', 2, 1, 'auto', dr(40000), 'bug'),
  /* 23 */ E('Parco Sprint', 'A first taste of Grand Prix racing. Pure rules.', 'monza', 'f1', 2, 1, 'clear', G.p3, 'formula', null, W),
  /* 24 */ E('Gold: Rally Day', 'Win the Redwood Forest and the Rally Legend is yours.', 'forest', 'race', 4, 1, 'auto', G.win, 'rally', { car: 'rally' }),
  /* 25 */ E('Coast Cruise', 'Relax on the Sunset Coast.', 'coast', 'race', 3, 1, 'clear', G.p3, 'retro'),
  /* 26 */ E('Volcano Fury', 'The Volcano Rim on Hard.', 'volcano', 'race', 3, 2, 'auto', G.p3, 'hyper'),
  /* 27 */ E('Ardennes in the Rain', 'Fuel and tyres in the Ardennes. Pick your compounds (keys 1-2-3).', 'spa', 'f1', 2, 1, 'rain', G.p5, 'formula', null, W),
  /* 28 */ E('Gold: Dune Duel', 'Win the Desert Dunes: track and skin.', 'dunes', 'race', 4, 1, 'clear', G.win, 'baja', { tracks: ['dunes'], skin: 'baja_1' }),
  /* 29 */ E('Moon Missiles', 'Missiles in low gravity.', 'moon', 'items', 3, 1, 'auto', G.p3, 'proto'),
  /* 30 */ E('Neon Drift', 'A 50 000 drift score on Hard.', 'neon', 'drift', 2, 2, 'night', dr(50000), 'kaze'),
  /* 31 */ E('Ise Eight', 'The figure-of-eight Grand Prix circuit.', 'suzuka', 'f1', 2, 1, 'auto', G.p5, 'formula', null, W),
  /* 32 */ E('Gold: Alpine Master', 'Win the Alpine Pass in the snow.', 'alpine', 'race', 4, 1, 'snow', G.win, 'gt', { skin: 'gt_2' }),
  /* 33 */ E('Arctic Missiles', 'Power-ups on ice.', 'arctic', 'items', 3, 1, 'snow', G.p3, 'muscle'),
  /* 34 */ E('Canyon Clean', 'Podium with a clean car.', 'canyon', 'race', 3, 2, 'auto', G.c3, 'hyper'),
  /* 35 */ E('Knot Drift', 'Drift the Triple Knot.', 'knot', 'drift', 2, 1, 'auto', dr(30000), 'hatch'),
  /* 36 */ E('Gold: Knot Master', 'Win the Triple Knot and unlock it.', 'knot', 'race', 4, 1, 'auto', G.win, 'hatch', { tracks: ['knot'] }),
  /* 37 */ E('Forest Power', 'Missiles in the redwoods.', 'forest', 'items', 3, 1, 'auto', G.win, 'retro'),
  /* 38 */ E('Airfield Rain', 'Wet Grand Prix, tyres wear.', 'silverstone', 'f1', 2, 1, 'rain', G.p3, 'formula', null, W),
  /* 39 */ E('Jungle Gauntlet', 'Hard rivals, same car as you, all in your car.', 'jungle', 'race', 3, 2, 'auto', G.p3, 'hyper'),
  /* 40 */ E('Gold: Parco Grand Prix', 'Win Parco Veloce with fuel and tyres: track and skin.', 'monza', 'f1', 3, 1, 'clear', G.win, 'formula', { tracks: ['monza'], skin: 'gt_1' }, W),
  /* 41 */ E('Dune Drift', 'A 45 000 drift score on the dunes.', 'dunes', 'drift', 2, 1, 'clear', dr(45000), 'baja'),
  /* 42 */ E('Sakura by Night', 'Lantern-lit Sakura Gardens.', 'sakura', 'race', 3, 1, 'night', G.p3, 'volt'),
  /* 43 */ E('Riviera Streets', 'Tight walls, no mistakes.', 'monaco', 'f1', 2, 1, 'clear', G.c3, 'formula', null, W),
  /* 44 */ E('Gold: Ardennes Endurance', 'Win the Ardennes Ring: track and skin.', 'spa', 'f1', 3, 1, 'auto', G.win, 'formula', { tracks: ['spa'], skin: 'formula_1' }, W),
  /* 45 */ E('Volcano Missiles', 'Power-ups on the Volcano Rim. Hard rivals.', 'volcano', 'items', 3, 2, 'auto', G.p3, 'gt'),
  /* 46 */ E('Metro Drift', 'A 40 000 drift score under neon lights.', 'metro', 'drift', 2, 1, 'night', dr(40000), 'kaze'),
  /* 47 */ E('Alpine Gauntlet', 'Hard rivals, in the snow.', 'alpine', 'race', 3, 2, 'snow', G.p3, 'apex'),
  /* 48 */ E('Gold: Monster Mash', 'Win the Canyon Run in the Monster Truck and keep it.', 'canyon', 'race', 3, 1, 'auto', G.win, 'monster', { car: 'monster', skin: 'monster_1' }),
  /* 49 */ E('Coast Gauntlet', 'Hard rivals, on the Sunset Coast.', 'coast', 'race', 3, 2, 'clear', G.p3, 'hyper'),
  /* 50 */ E('Arctic Drift', 'A 50 000 drift score in the snow.', 'arctic', 'drift', 2, 2, 'snow', dr(50000), 'kaze'),
  /* 51 */ E('Eifel Warm-up', 'One lap of the Eifel Forest. Pure rules, tyres wear.', 'nurburg', 'f1', 1, 1, 'auto', G.p5, 'formula', null, W),
  /* 52 */ E('Gold: Ise Challenge', 'Win the Ise Eight: track and skin.', 'suzuka', 'f1', 3, 1, 'auto', G.win, 'formula', { tracks: ['suzuka'], skin: 'proto_1' }, W),
  /* 53 */ E('Forest Gauntlet', 'Hard rivals, in the rain.', 'forest', 'race', 3, 2, 'rain', G.p3, 'rally'),
  /* 54 */ E('Moon Drift', 'A 40 000 drift score in low gravity.', 'moon', 'drift', 2, 1, 'auto', dr(40000), 'proto'),
  /* 55 */ E('Neon Gauntlet', 'Hard rivals, after dark.', 'neon', 'race', 3, 2, 'night', G.p3, 'volt'),
  /* 56 */ E('Gold: Airfield and Riviera', 'Win the Old Airfield in the rain and unlock both circuits, with a skin.', 'silverstone', 'f1', 3, 1, 'rain', G.win, 'formula', { tracks: ['silverstone', 'monaco'], skin: 'hyper_1' }, W),
  /* 57 */ E('Dune Gauntlet', 'Hard rivals, on the sand.', 'dunes', 'race', 3, 2, 'auto', G.p3, 'baja'),
  /* 58 */ E('Marathon Warm-up', 'The Eifel Forest in XL: 2.5 times longer. One lap, plan your stop.', 'nurburg', 'f1', 1, 1, 'auto', G.p5, 'formula', null, { wear: true, xl: true }),
  /* 59 */ E('Canyon Power-ups', 'Hard rivals and missiles on the Canyon.', 'canyon', 'items', 4, 2, 'auto', G.p3, 'apex'),
  /* 60 */ E('Gold: Grand Finale', 'The Eifel Forest in XL on Hard. Podium wins the circuit, the Apex Proto and its Ghost skin.', 'nurburg', 'f1', 1, 2, 'auto', G.p3, 'formula', { cr: 10000, xp: 1200, tracks: ['nurburg'], car: 'proto', skin: 'proto_3' }, { wear: true, xl: true }),
];
export const EVENT_DAYS = EVENTS.length;

// ── calendar ──
const pad = n => String(n).padStart(2, '0');
export const dayKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dayNum = key => { const [y, m, d] = key.split('-').map(Number); return Math.round(Date.UTC(y, m - 1, d) / 864e5); };
export const eventIndex = (key = dayKey()) => { const n = dayNum(key) - dayNum(EVENT_START); return ((n % EVENT_DAYS) + EVENT_DAYS) % EVENT_DAYS; };
export const eventOn = (key = dayKey()) => EVENTS[eventIndex(key)];
export const addDays = (key, n) => { const t = new Date(dayNum(key) * 864e5 + n * 864e5); return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`; };
export const msToMidnight = () => { const n = new Date(), m = new Date(n.getFullYear(), n.getMonth(), n.getDate() + 1); return m - n; };
export const eventDate = key => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' }); };

export const goalText = g => g.t === 'pos' ? (g.v === 1 ? 'Win the race' : 'Finish in the top ' + g.v)
  : g.t === 'clean' ? (g.v === 1 ? 'Win' : 'Finish top ' + g.v) + ' with under 8% damage'
    : 'Score ' + g.v.toLocaleString('en-US') + ' in Drift Attack';

// streak that would apply if today's event is finished now
export function streakNow(E_, key = dayKey()) {
  return E_.last === addDays(key, -1) ? E_.streak : E_.last === key ? E_.streak : 0;
}
export const streakBonus = streak => Math.min(STREAK_MAX, STREAK_STEP * Math.max(0, streak));

// the race config for an event (the menu fills in `players`)
export function eventCfg(ev) {
  const track = TRACKS.findIndex(t => t.id === ev.track);
  return { mode: ev.mode, track, xl: !!ev.xl, laps: ev.laps, bots: ev.bots, diff: ev.diff, weather: ev.weather, wear: !!ev.wear, event: true };
}

// did the finished race reach the goal?
export function goalMet(g, res, me) {
  if (!me) return false;
  if (g.t === 'pos') return me.pos <= g.v;
  if (g.t === 'clean') return me.pos <= g.v && (me.dmg ?? 100) < 8;
  if (g.t === 'drift') return (res.drift?.[0] || 0) >= g.v;
  return false;
}

// sanity helper for tools/tests
export function checkEvents() {
  const bad = [];
  EVENTS.forEach((e, i) => {
    if (!TRACKS.some(t => t.id === e.track)) bad.push(i + ': track ' + e.track);
    if (!CARS.some(c => c.id === e.car)) bad.push(i + ': car ' + e.car);
    if (e.gold !== (i % 4 === 3)) bad.push(i + ': gold day misplaced');
    for (const t of e.reward.tracks || []) if (!TRACKS.some(x => x.id === t)) bad.push(i + ': reward track ' + t);
    if (!e.gold && (e.reward.skin || e.reward.car || e.reward.tracks)) bad.push(i + ': extras on a normal day');
    if (e.reward.skin && !skinById(e.reward.skin)) bad.push(i + ': skin ' + e.reward.skin);
    if (e.reward.car && !CARS.some(c => c.id === e.reward.car)) bad.push(i + ': reward car ' + e.reward.car);
    if (!DIFFICULTY[e.diff]) bad.push(i + ': diff');
  });
  return bad;
}
