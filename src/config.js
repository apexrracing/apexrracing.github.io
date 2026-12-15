// ─────────────────────────────────────────────────────────────────────────────
//  APEX ARCADE RACING · ULTIMATE — game data
// ─────────────────────────────────────────────────────────────────────────────
import { GP_MONZA, GP_SPA, GP_SUZUKA, GP_SILVERSTONE, GP_MONACO, GP_NURBURG } from './gpTracks.js';

// Car stats
//  pw  : engine acceleration (m/s²)       vt : top speed (m/s)
//  gr  : tyre grip multiplier              ds : downforce coefficient
//  mass: collision weight                   dr : drift ease (0.6 stiff … 1.4 loose)
//  price: credits to unlock (0 = owned from the start) · lvl: driver level needed to buy it
export const CARS = [
  { id: 'gt', n: 'GT Silver', d: 'Balanced all-rounder. The reference everything is measured against.', c: '#b9bdc6', s: '#2f4fd8', pw: 12.8, vt: 67, gr: 1.36, ds: .0032, mass: 1.0, dr: 1.0, len: 4.6, wd: 2, wing: 1, price: 0, lvl: 1 },
  { id: 'hatch', n: 'Hot Hatch', d: 'Grippy and nimble. Lower top speed, sticks to every apex.', c: '#f2b631', s: '#222222', pw: 12.4, vt: 60, gr: 1.52, ds: .002, mass: .85, dr: .9, len: 3.9, wd: 1.8, wing: 0, price: 0, lvl: 1 },
  { id: 'retro', n: 'Retro Coupe', d: 'Classic, forgiving and easy to drive. Great for learning.', c: '#3fb36b', s: '#f2f2f2', pw: 11.2, vt: 59, gr: 1.42, ds: .0015, mass: .95, dr: 1.1, len: 4.3, wd: 1.85, wing: 0, h: 1.05, price: 0, lvl: 1 },
  { id: 'bug', n: 'Bubble Bug', d: 'Rounded little classic. Playful, light and loves to slide.', c: '#e6b83f', s: '#fff2c2', pw: 10.8, vt: 58, gr: 1.4, ds: .0018, mass: .8, dr: 1.3, len: 4.1, wd: 1.82, h: 1.18, shape: 'bug', price: 3000, lvl: 2 },
  { id: 'muscle', n: 'Muscle V8', d: 'Heavy hitter with a huge engine. Wins every shoving match.', c: '#243b7a', s: '#f2f2f2', pw: 14.0, vt: 69, gr: 1.3, ds: .0026, mass: 1.35, dr: 1.35, len: 5, wd: 2.05, wing: 0, h: 1, price: 6000, lvl: 4 },
  { id: 'rally', n: 'Rally Legend', d: 'Built for gravel and ice. Keeps its grip where others slide.', c: '#1f4fa8', s: '#ffd23f', pw: 13.2, vt: 64, gr: 1.6, ds: .0025, mass: 1.0, dr: 1.15, len: 4.2, wd: 1.9, wing: 1, h: 1.15, rally: 1, price: 8000, lvl: 6 },
  { id: 'monster', n: 'Monster Truck', d: 'Giant wheels, giant air time. Shrugs off crashes and landings.', c: '#7a2bd8', s: '#8cff3a', pw: 12.8, vt: 62, gr: 1.32, ds: .001, mass: 1.8, dr: 1.2, len: 4.8, wd: 2.5, h: 1.6, shape: 'monster', price: 11000, lvl: 8 },
  { id: 'formula', n: 'Formula Z', d: 'Open-wheel missile. Huge aero grip at speed, twitchy when slow.', c: '#d8262f', s: '#ffffff', pw: 15.2, vt: 74, gr: 1.38, ds: .006, mass: .8, dr: .75, len: 4.4, wd: 1.9, wing: 1, open: 1, price: 15000, lvl: 10 },
  { id: 'volt', n: 'Volt Roadster', d: 'Glass-roof electric fastback with instant torque and active aero.', c: '#1f7ae0', s: '#f2f2f2', pw: 16.8, vt: 76, gr: 1.5, ds: .0062, mass: 1.05, dr: .9, len: 4.4, wd: 2.02, h: 1.03, wing: 0, shape: 'volt', price: 22000, lvl: 13 },
  { id: 'hyper', n: 'Hypercar', d: 'Low, wide, brutal. The fastest thing on four wheels.', c: '#f08c2b', s: '#111111', pw: 16.0, vt: 78, gr: 1.46, ds: .005, mass: 1.1, dr: .85, len: 4.6, wd: 2.1, wing: 1, h: .82, price: 30000, lvl: 16 },
  { id: 'kaze', n: 'Kaze Drift', d: 'Turbo coupe set up to slide. Holds a drift forever and fires big boosts.', c: '#f4f4f6', s: '#e0283a', pw: 15.8, vt: 75, gr: 1.44, ds: .0042, mass: 1.0, dr: 1.45, len: 4.4, wd: 1.96, wing: 1, h: .95, price: 38000, lvl: 18 },
  { id: 'baja', n: 'Dakar Classic', d: 'Air-cooled seventies coupe with a ducktail and rally-bred suspension. Fast on any surface and built to fly.', c: '#e8792b', s: '#1d1d1f', pw: 16.6, vt: 76, gr: 1.62, ds: .0038, mass: 1.25, dr: 1.15, len: 4.6, wd: 2.1, wing: 0, h: 1.2, rally: 1, price: 46000, lvl: 22 },
  { id: 'proto', n: 'LMP Prototype', d: 'Endurance prototype. Enormous downforce, glued to the road at speed.', c: '#1b2a4a', s: '#35e0c8', pw: 16.8, vt: 80, gr: 1.5, ds: .0072, mass: .95, dr: .8, len: 4.8, wd: 2.06, wing: 1, h: .85, price: 55000, lvl: 26 },
  // reward car: free for every driver who reaches its level
  { id: 'apex', n: 'Apex One', d: 'The level 30 reward. A prancing-horse supercar and the quickest car in the game, given only to the best.', c: '#d40a14', s: '#ffd400', pw: 17.8, vt: 82, gr: 1.56, ds: .0068, mass: 1.05, dr: .92, len: 4.7, wd: 2.12, wing: 1, h: .8, price: 0, lvl: 30, reward: 1 },
];

// ── Skins: three per car, bought with credits (the better, the dearer). Purely visual.
// Every skin follows the car's two paint colours (body and stripe), so they stay fully customisable.
//  tier 1: a livery · tier 2: livery + side skirts, splitter, wheels in the stripe colour · tier 3: livery + metallic flake paint,
//  underglow, gold or chrome wheels, skirts and splitter.
export const PATTERNS = { stripes: 1, wide: 2, checker: 3, flames: 4, camo: 5, fade: 6, speed: 7, carbon: 8, duo: 9, roundel: 10 };
const SKIN_TABLE = {
  gt: [['Club Racer', 'stripes'], ['Endurance', 'duo roundel'], ['Silver Phantom', 'carbon fade']],
  hatch: [['Street Rally', 'wide'], ['Pikes Peak', 'speed roundel'], ['GTI-X', 'checker carbon']],
  retro: [['Tartan Classic', 'stripes'], ['Concours', 'duo roundel'], ['Grand Tourer', 'fade wide']],
  bug: [['Daisy', 'roundel'], ['Surf Wagon', 'stripes speed'], ['Love Bug', 'checker roundel']],
  muscle: [['Pony Stripe', 'wide'], ['Burnout', 'flames'], ['Black Mamba', 'carbon stripes']],
  rally: [['Group B', 'roundel speed'], ['Safari', 'camo'], ['Arctic Works', 'fade checker']],
  monster: [['Mud Runner', 'camo'], ['Inferno', 'flames'], ['Titan', 'carbon checker']],
  formula: [['Pole Position', 'stripes'], ['Grand Prix', 'roundel checker'], ['Prototype Zero', 'carbon fade']],
  volt: [['Eco Drive', 'fade'], ['Neon Pulse', 'speed'], ['Hyper Volt', 'carbon stripes']],
  hyper: [['Track Day', 'stripes'], ['Midnight', 'duo carbon'], ['Solar Flare', 'flames fade']],
  kaze: [['Touge', 'speed'], ['Drift King', 'flames'], ['Shogun', 'checker carbon']],
  baja: [['Dakar Stage', 'roundel stripes'], ['Safari Rally', 'camo'], ['Gulf Classic', 'wide roundel']],
  proto: [['Endurance', 'stripes'], ['Night Owl', 'speed duo'], ['Ghost Prototype', 'carbon fade']],
  apex: [['Scuderia', 'wide'], ['Rosso Corsa', 'duo speed'], ['Hypersport', 'carbon stripes']],
};
const SKIN_BASE = [1500, 4000, 9000];
export const SKINS = Object.entries(SKIN_TABLE).flatMap(([car, list]) => {
  const cd = CARS.find(c => c.id === car); if (!cd) return [];
  const k = 1 + (cd.price || 0) / 30000;
  return list.map(([n, pat], i) => {
    const tier = i + 1, open = !!cd.open, big = cd.shape === 'monster';
    const parts = tier === 1 ? [] : [...(open || big ? [] : ['skirts', 'splitter']), ...(big && tier >= 2 ? ['lightbar'] : []), ...(tier === 3 ? ['underglow'] : [])];
    const kit = parts.includes('skirts') ? 'side skirts, front splitter' : '';
    const wheelTxt = tier === 3 ? ((cd.id.length % 2) ? 'gold' : 'chrome') + ' wheels' : 'wheels in your stripe colour';
    const d = tier === 1 ? 'Race livery on your own colours.'
      : tier === 2 ? 'Pro kit: livery, ' + [kit, big ? 'roof light bar' : ''].filter(Boolean).join(', ') + (kit || big ? ', ' : '') + wheelTxt + '.'
      : 'Elite: metallic flake paint, livery, underglow, ' + (kit ? kit + ', ' : '') + wheelTxt + '.';
    return {
      id: car + '_' + (i + 1), car, tier, n, d,
      pat: pat.split(' ').map(x => PATTERNS[x]), parts, flake: tier === 3, wheel: tier === 1 ? null : tier === 2 ? 'accent' : (cd.id.length % 2 ? 'gold' : 'chrome'),
      price: Math.round(SKIN_BASE[i] * k / 50) * 50,
    };
  });
});
const SKIN_BY_ID = Object.fromEntries(SKINS.map(s => [s.id, s]));
export const skinById = id => SKIN_BY_ID[id] || null;
export const skinsOf = carId => SKINS.filter(s => s.car === carId);

// Upgrades: 3 levels each, applied multiplicatively in vehicle.js (aero: Dec 2026)
// lvl: driver level needed for each upgrade step
export const UPGRADES = [
  { id: 'engine', n: 'Engine', d: '+accel & top speed', cost: [1500, 3500, 7000], lvl: [1, 3, 7] },
  { id: 'tires', n: 'Tyres', d: '+grip & less wear', cost: [1200, 3000, 6000], lvl: [1, 3, 7] },
  { id: 'nitro', n: 'Nitro', d: '+nitro power & capacity', cost: [1000, 2500, 5000], lvl: [1, 3, 7] },
  { id: 'armor', n: 'Armour', d: '+durability & ramming', cost: [800, 2000, 4500], lvl: [1, 3, 7] },
  { id: 'aero', n: 'Aero kit', d: '+high-speed grip & drift boost', cost: [2500, 5500, 10000], lvl: [8, 16, 24] },
];

// Track themes drive scenery, palette, weather and surface grip.
export const THEMES = {
  park: { sky: ['#3a78c9', '#bfe0ff', '#fff1cf'], fog: 0xbfd8ef, ground: 0x5d9a3c, ground2: 0x7fb24a, road: 0x45434f, shoulder: 0x8a8a70, wall: 'tires', sun: 0xfff0d5, hemi: [0xdfefff, 0x4a6a3a], trees: 'broadleaf', extra: 'park', water: 0x2f8fb5, hills: 30 },
  coast: { sky: ['#5d3d9a', '#ff9e6b', '#ffd59a'], fog: 0xe8a57e, ground: 0xd9bf7a, ground2: 0xc9a95a, road: 0x55545a, shoulder: 0xe6d3a0, wall: 'armco', sun: 0xffc48a, hemi: [0xffd0b0, 0x6a5040], trees: 'palm', extra: 'coast', water: 0x2aa3c9, hills: 24, seaSide: true },
  alpine: { sky: ['#3d78b3', '#cfe3f5', '#ffffff'], fog: 0xd5e4f0, ground: 0x6f9a6c, ground2: 0x8fb08a, road: 0x3b3f47, shoulder: 0x7d8077, wall: 'armco', sun: 0xffffff, hemi: [0xe6f2ff, 0x50604a], trees: 'pine', extra: 'mountains', water: 0x6fb7d6, hills: 70 },
  forest: { sky: ['#6e8499', '#c3ced4', '#e3e6e0'], fog: 0xb8c2bd, ground: 0x4f7a3a, ground2: 0x3e6630, road: 0x9a7b52, shoulder: 0x7d6440, wall: 'logs', sun: 0xfff2dd, hemi: [0xd8e2e8, 0x3a4a2a], trees: 'pine', extra: 'forest', water: 0x5a7a6a, hills: 40, gravel: true },
  city: { sky: ['#03061a', '#150b35', '#3a1450'], fog: 0x1a0f35, ground: 0x24263a, ground2: 0x1c1d2e, road: 0x22252f, shoulder: 0x34364a, wall: 'neon', sun: 0x8a7aff, hemi: [0x5a4a9a, 0x101020], trees: 'none', extra: 'city', water: 0x15172d, hills: 0, night: true, flat: true },
  canyon: { sky: ['#5a2c48', '#ff8c5a', '#ffd08a'], fog: 0xe39a6a, ground: 0xb87943, ground2: 0xa0603a, road: 0x6a4a3b, shoulder: 0xa07050, wall: 'rock', sun: 0xffc080, hemi: [0xffd0a0, 0x6a3a20], trees: 'cactus', extra: 'canyon', water: 0x713c2d, hills: 55 },
  volcano: { sky: ['#140e1e', '#5a1e26', '#c4482e'], fog: 0x4a2228, ground: 0x3a3035, ground2: 0x2a2226, road: 0x34303a, shoulder: 0x4a3a3a, wall: 'rock', sun: 0xff8a5a, hemi: [0xff9a7a, 0x2a1010], trees: 'dead', extra: 'volcano', water: 0xff4a10, hills: 45, lava: true },
  arctic: { sky: ['#2f5f8b', '#a8d4ef', '#eef8ff'], fog: 0xd8eef7, ground: 0xe8f2f6, ground2: 0xc7dce5, road: 0x6f7f8c, shoulder: 0xdde9ef, wall: 'ice', sun: 0xf4fbff, hemi: [0xeaf6ff, 0x8aa0b0], trees: 'snowpine', extra: 'arctic', water: 0x76b5d2, hills: 50, ice: true },
  jungle: { sky: ['#2d5a4c', '#9cc9a8', '#eaf2d2'], fog: 0xa3c2a8, ground: 0x2f6a2a, ground2: 0x467f30, road: 0x4b4850, shoulder: 0x7a6a48, wall: 'logs', sun: 0xfff2c8, hemi: [0xe0f2d8, 0x2a4a22], trees: 'jungle', extra: 'jungle', water: 0x2a7a6a, hills: 42 },
  moon: { sky: ['#000004', '#03040b', '#121624'], fog: 0x07080f, ground: 0x5e5f66, ground2: 0x4a4b52, road: 0x2a2c33, shoulder: 0x6e6f77, wall: 'neon', sun: 0xdfe8ff, hemi: [0xb8c4e0, 0x202028], trees: 'none', extra: 'moon', water: 0x000000, hills: 26, night: true, space: true },
  metro: { sky: ['#2a1a4e', '#ff7a6a', '#ffc890'], fog: 0xd48a7c, ground: 0x3a3a48, ground2: 0x2e2e3a, road: 0x2a2c34, shoulder: 0x4a4a58, wall: 'armco', sun: 0xffb27a, hemi: [0xffc8b0, 0x2a2040], trees: 'none', extra: 'city', water: 0x1a1d30, hills: 0, flat: true, dusk: true },
  // Grand Prix circuits
  gpmonza: { sky: ['#2f74c8', '#a9d3f5', '#f4f0dc'], fog: 0xc4dcee, ground: 0x4f9a3a, ground2: 0x6aae45, road: 0x3c3e45, shoulder: 0x8d8d86, wall: 'armco', sun: 0xfff3dc, hemi: [0xdcecff, 0x4a6a3a], trees: 'broadleaf', extra: 'park', water: 0x3a8fb5, hills: 7 },
  gpspa: { sky: ['#56708a', '#b4c3cf', '#dde2e0'], fog: 0xb5c3c6, ground: 0x3f7433, ground2: 0x2f5e2a, road: 0x3a3c42, shoulder: 0x7d806f, wall: 'armco', sun: 0xf5f1e6, hemi: [0xd0dce6, 0x30452a], trees: 'pine', extra: 'forest', water: 0x4a6a62, hills: 52 },
  gpsuzuka: { sky: ['#3b7cc4', '#b7dcf5', '#fff3d6'], fog: 0xc6dcea, ground: 0x4f9440, ground2: 0x66a646, road: 0x3d3f46, shoulder: 0x8a8c80, wall: 'armco', sun: 0xfff1d4, hemi: [0xe0efff, 0x44643a], trees: 'broadleaf', extra: 'park', water: 0x3f8fb0, hills: 24 },
  gpsilverstone: { sky: ['#5f7fa3', '#b9c9d8', '#e6e8e6'], fog: 0xc5d0d8, ground: 0x5a9440, ground2: 0x6ca64a, road: 0x3b3d43, shoulder: 0x8e8e86, wall: 'armco', sun: 0xf6efe0, hemi: [0xdbe6f2, 0x4e6a3e], trees: 'broadleaf', extra: 'park', water: 0x6d8fa3, hills: 4 },
  gpnurburg: { sky: ['#5c7894', '#b2c5d4', '#e2e6e2'], fog: 0xbacbd0, ground: 0x4a8438, ground2: 0x3a6c30, road: 0x3b3d43, shoulder: 0x84867a, wall: 'armco', sun: 0xf3efe2, hemi: [0xd4e2ee, 0x34502e], trees: 'pine', extra: 'forest', water: 0x4a6a62, hills: 40 },
  gpmonaco: { sky: ['#2f78d0', '#9fd0f4', '#fdf3dc'], fog: 0xcfe2ee, ground: 0xc8bb98, ground2: 0xb7aa86, road: 0x3b3c42, shoulder: 0x9a9a92, wall: 'armco', sun: 0xfff0d2, hemi: [0xe6f1ff, 0x7a7058], trees: 'palm', extra: 'city', dayCity: true, water: 0x1f86b8, hills: 22, seaSide: true },
  dunes: { sky: ['#3f74b8', '#f0d6a2', '#ffe9c2'], fog: 0xeed6a6, ground: 0xe2b872, ground2: 0xd09e58, road: 0xb48a52, shoulder: 0xd8b878, wall: 'tires', sun: 0xfff0c8, hemi: [0xfff0d8, 0x8a6a40], trees: 'cactus', extra: 'canyon', water: 0x5aa0c0, hills: 34, gravel: true },
};

// Tracks are closed Catmull-Rom splines through [x, z, y] control points (metres; y × ys).
// grip: surface grip multiplier · jumps: lap fractions with a kicker ramp · cross: the layout passes over itself
// forks: { a, b, L, R, kinds: [left, right], n } — see track.js for the route kinds
export const TRACKS = [
  {
    id: 'sakura', n: 'Sakura Park', d: 'Rolling parkland with a lakeside split. The perfect place to start.', theme: 'park', w: 14, grip: 1, bank: .5, ys: 1.7,
    pts: [[0, -200, 0], [0, 0, 0], [0, 150, 2], [40, 240, 4], [140, 270, 7], [230, 220, 7], [250, 120, 4], [190, 60, 2], [170, -20, 0], [240, -90, 2], [250, -200, 4], [180, -280, 3], [60, -300, 1]],
    forks: [{ a: .6, b: .78, L: 10, R: 10, kinds: ['drift', 'boost'], n: 'Lakeside Esses' }]
  },
  {
    id: 'coast', n: 'Sunset Coast', d: 'Fast sweepers along the sea cliffs, with a jump over the cove.', theme: 'coast', w: 16, grip: 1, bank: .7, ys: 2,
    pts: [[0, -300, 0], [0, 100, 0], [-40, 260, 3], [-160, 330, 6], [-300, 300, 8], [-380, 180, 6], [-340, 40, 4], [-420, -100, 3], [-380, -260, 2], [-250, -340, 1], [-120, -380, 0]],
    forks: [{ a: .1, b: .34, L: 24, R: 8, kinds: ['jump', 'drift'], n: 'Cliff Jump' }, { a: .56, b: .76, L: 7, R: 26, kinds: ['rough', 'climb+boost'], n: 'Lighthouse Rise' }]
  },
  {
    id: 'alpine', n: 'Alpine Ridge', d: 'Mountain pass with 45 m of climbing, a hairpin and a split at the summit.', theme: 'alpine', w: 13, grip: 1, bank: .9, ys: 1.35,
    pts: [[0, -150, 0], [0, 60, 6], [30, 150, 12], [110, 175, 18], [160, 115, 22], [115, 50, 24], [135, -15, 26], [225, 0, 30], [285, 80, 32], [265, 180, 30], [335, 255, 26], [425, 205, 22], [425, 60, 18], [365, -60, 14], [300, -160, 10], [200, -230, 6], [80, -240, 2]],
    forks: [{ a: .6, b: .84, L: 9, R: 20, kinds: ['climb+drift', 'jump'], h: 7, n: 'Summit' }]
  },
  {
    id: 'forest', n: 'Rally Forest', d: 'Narrow gravel stage through the woods with blind crests and two big jumps.', theme: 'forest', w: 11, grip: .8, bank: .4, jumps: [.3, .72], ys: 1.8,
    pts: [[0, -180, 0], [0, 40, 2], [60, 120, 6], [160, 130, 8], [220, 60, 6], [300, 80, 4], [340, 180, 6], [280, 280, 10], [160, 300, 12], [60, 260, 10], [-60, 300, 8], [-160, 220, 6], [-140, 100, 4], [-200, 0, 3], [-180, -140, 2], [-90, -220, 1]],
    forks: [{ a: .79, b: .96, L: 8, R: 14, kinds: ['rough', 'long+boost'], n: 'Logging Road' }]
  },
  {
    id: 'neon', n: 'Neon City', d: 'Electric night streets: a figure-eight with a flyover bridge.', theme: 'city', w: 15, grip: 1, bank: .3, cross: true,
    pts: [[-120, -120, 0], [0, 0, 0], [120, 120, 1], [200, 250, 3], [120, 380, 6], [-60, 400, 8], [-200, 300, 9], [-160, 150, 9.5], [-80, 80, 10], [0, 0, 10], [80, -80, 9.5], [160, -160, 7], [200, -300, 4], [80, -400, 2], [-100, -380, 1], [-200, -260, 0]],
    forks: [{ a: .19, b: .35, L: 12, R: 12, kinds: ['jump', 'boost'], n: 'Overpass' }, { a: .66, b: .83, L: 18, R: 8, kinds: ['climb', 'drift'], n: 'Plaza' }]
  },
  {
    id: 'canyon', n: 'Red Canyon', d: 'Desert sweepers between red cliffs, with a leap across the gorge.', theme: 'canyon', w: 15, grip: 1, bank: .6, jumps: [.55], ys: 2.2,
    pts: [[0, -350, 0], [0, 150, 2], [60, 320, 5], [200, 380, 8], [340, 300, 10], [380, 120, 8], [300, -20, 5], [360, -180, 4], [300, -360, 3], [160, -440, 2], [50, -430, 1]],
    forks: [{ a: .1, b: .29, L: 30, R: 5, kinds: ['jump', 'rough'], n: 'Gorge Leap' }, { a: .33, b: .48, L: 16, R: 16, kinds: ['dip+boost', 'climb+drift'], n: 'Mesa' }, { a: .67, b: .85, L: 5, R: 22, kinds: ['rough', 'long+boost'] }]
  },
  {
    id: 'volcano', n: 'Volcano Run', d: 'A ring road around a live volcano. Jump the lava flow or take the ash road.', theme: 'volcano', w: 13, grip: 1, bank: .7, ys: 1.8,
    polar: { r: [300, 260, 320, 280, 230, 270, 330, 300, 250, 290, 320, 270, 240, 290], y: [0, 3, 6, 10, 13, 15, 12, 9, 6, 8, 10, 6, 3, 1] },
    forks: [{ a: .68, b: .9, L: 7, R: 24, kinds: ['rough', 'jump'], n: 'Lava Leap' }, { a: .39, b: .61, L: 14, R: 10, kinds: ['drift', 'boost'], n: 'Ash Fields' }]
  },
  {
    id: 'arctic', n: 'Arctic Rush', d: 'Frozen mountain roads. Ice means low grip, so feather the throttle.', theme: 'arctic', w: 14, grip: .82, bank: .6, ys: 1.8,
    pts: [[0, -250, 0], [0, 100, 3], [80, 220, 6], [220, 240, 9], [300, 140, 11], [240, 40, 12], [320, -60, 13], [440, -40, 12], [500, 80, 10], [560, 0, 8], [520, -200, 6], [380, -300, 4], [200, -330, 2], [80, -320, 1]],
    forks: [{ a: .6, b: .8, L: 12, R: 18, kinds: ['jump', 'long+boost'], n: 'Ice Ramp' }, { a: .08, b: .22, L: 12, R: 12, kinds: ['drift', 'rough'], n: 'Glacier' }]
  },
  {
    id: 'jungle', lock: 'pro', n: 'Jungle Temple', d: 'Twisting ruins under the canopy: over the temple or down by the river.', theme: 'jungle', w: 13, grip: 1, bank: .6, jumps: [.47], ys: 1.8,
    pts: [[0, -220, 0], [0, 40, 2], [40, 160, 5], [140, 200, 8], [230, 150, 10], [250, 40, 8], [330, -10, 6], [420, 40, 8], [460, 160, 12], [400, 280, 14], [260, 320, 12], [120, 300, 9], [-20, 330, 7], [-140, 260, 5], [-150, 120, 4], [-220, 20, 3], [-200, -140, 2], [-110, -240, 1]],
    forks: [{ a: .31, b: .45, L: 16, R: 14, kinds: ['climb+jump', 'dip+boost'], n: 'Temple Steps' }, { a: .79, b: .9, L: 10, R: 10, kinds: ['boost', 'rough'], n: 'Riverbank' }],
  },
  {
    id: 'moon', lock: 'pro', n: 'Lunar Base', d: 'Low gravity, huge air. Hang on through the craters.', theme: 'moon', w: 15, grip: .95, bank: .5, gravity: .55, jumps: [.3, .62, .86], ys: 1.6,
    pts: [[0, -250, 0], [0, 50, 0], [60, 170, 4], [180, 200, 6], [260, 120, 3], [340, 160, 6], [420, 80, 8], [400, -60, 5], [300, -120, 3], [340, -240, 6], [240, -330, 4], [100, -330, 2]],
    forks: [{ a: .09, b: .235, L: 14, R: 14, kinds: ['dip+boost', 'jump'], n: 'Crater Hop' }, { a: .69, b: .84, L: 22, R: 8, kinds: ['climb+jump', 'boost'], n: 'Dome Ridge' }],
  },
  {
    id: 'metro', lock: 'pro', n: 'Sky Highway', d: 'A stacked freeway interchange at dusk: under the flyover, then back over it, 20 m up.', theme: 'metro', w: 16, grip: 1, bank: .6, cross: true, start: [-200, -200],
    pts: [[-260, -260, 1], [-150, -150, 1], [0, 0, 1], [150, 150, 2], [260, 300, 5], [200, 460, 9], [20, 520, 12], [-160, 470, 14], [-260, 330, 15], [-200, 180, 14.5], [-100, 100, 14], [0, 0, 14], [100, -100, 13], [220, -200, 10], [300, -340, 7], [200, -460, 4], [40, -480, 3], [-120, -440, 2], [-240, -380, 1]],
    forks: [{ a: .2, b: .34, L: 8, R: 26, kinds: ['drift', 'long+boost'], n: 'Exit Ramp' }, { a: .74, b: .88, L: 16, R: 16, kinds: ['dip+boost', 'climb+jump'], n: 'Toll Plaza' }],
  },
  {
    id: 'dunes', lock: 'pro', n: 'Dune Rally', d: 'Sand, crests and blind jumps. Over the dune or through the valley.', theme: 'dunes', w: 13, grip: .86, bank: .4, jumps: [.2, .58], ys: 2.2,
    pts: [[0, -260, 0], [0, 60, 3], [70, 170, 7], [200, 180, 4], [280, 90, 8], [260, -30, 5], [350, -110, 9], [470, -60, 6], [520, 80, 10], [600, 10, 6], [560, -180, 4], [420, -300, 7], [260, -260, 3], [140, -340, 2]],
    forks: [{ a: .07, b: .185, L: 12, R: 16, kinds: ['rough', 'climb+jump'], n: 'Dune Crest' }, { a: .6, b: .72, L: 16, R: 8, kinds: ['jump', 'boost'] }, { a: .875, b: .965, L: 10, R: 10, kinds: ['boost', 'rough'] }],
  },
  {
    id: 'knot', lock: 'pro', n: 'Triple Knot', d: 'A canyon road tied in a knot: three bridges, each lap you go over and under yourself.', theme: 'canyon', w: 14, grip: 1, bank: .8, cross: true,
    pts: [[0, -118, 8.5], [168, -82, 2.6], [286, 11, 1.2], [322, 126, 5.2], [270, 216, 11.8], [153, 242, 15.8], [13, 186, 14.4], [-102, 59, 8.5], [-155, -104, 2.6], [-133, -253, 1.2], [-52, -342, 5.2], [52, -342, 11.8], [133, -253, 15.8], [155, -104, 14.4], [102, 59, 8.5], [-13, 186, 2.6], [-153, 242, 1.2], [-270, 216, 5.2], [-322, 126, 11.8], [-286, 11, 15.8], [-168, -82, 14.4]],
    forks: [{ a: .27, b: .4, L: 14, R: 14, kinds: ['boost', 'drift'], n: 'Knot Bend' }, { a: .6, b: .73, L: 16, R: 16, kinds: ['jump', 'dip+rough'], n: 'Deep Cut' }],
  },
  // ── Grand Prix circuits: real layouts and heights, shortened for an arcade race. Open after the Expert Cup. ──
  { id: 'monza', lock: 'expert', gp: 1, scale: 2.2, n: 'Monza', d: 'The Temple of Speed: flat-out straights, heavy braking into chicanes and the big Parabolica.', theme: 'gpmonza', w: 16, grip: 1, bank: .3, pts: GP_MONZA },
  { id: 'spa', lock: 'expert', gp: 1, scale: 2.2, n: 'Spa-Francorchamps', d: 'The Ardennes classic: the Eau Rouge climb, the Kemmel straight and a lap that never lets go.', theme: 'gpspa', w: 15, grip: 1, bank: .4, pts: GP_SPA },
  { id: 'suzuka', lock: 'expert', gp: 1, scale: 2.2, n: 'Suzuka', d: 'Figure-eight Grand Prix track with the Esses, the Spoon curve and a bridge crossing over the circuit.', theme: 'gpsuzuka', w: 15, grip: 1, bank: .4, cross: true, pts: GP_SUZUKA },
  { id: 'silverstone', lock: 'expert', gp: 1, scale: 2.2, n: 'Silverstone', d: 'Fast, flowing airfield circuit: Copse, Maggotts, Becketts and the Hangar Straight.', theme: 'gpsilverstone', w: 16, grip: 1, bank: .3, pts: GP_SILVERSTONE },
  { id: 'monaco', lock: 'expert', gp: 1, scale: 2.2, n: 'Monaco', d: 'Barriers on both sides through the harbour streets: the hairpin, the tunnel run and the chicane.', theme: 'gpmonaco', w: 14, grip: 1, bank: .1, pts: GP_MONACO },
  { id: 'nurburg', lock: 'expert', gp: 1, scale: 2.2, n: 'Nürburgring', d: 'The Eifel Grand Prix circuit: the Castrol-S chicane, the Veedol chicane and a long run through the forest.', theme: 'gpnurburg', w: 15, grip: 1, bank: .4, pts: GP_NURBURG },
];

// XL: the Grand Prix circuits can be driven at 2.5x their usual size (about 19 km a lap)
export const XL_SCALE = 2.5;
export const trackDef = (i, xl) => { const t = TRACKS[i]; return xl && t && t.gp ? { ...t, scale: (t.scale || 1) * XL_SCALE } : t; };
export const trackKey = (tr, xl) => tr.id + (xl && tr.gp ? '-xl' : '');

// SKILL mode (online): everyone drives the same car; the host sets these six attributes (50-100% of the best value in the game)
export const SKILL_KEYS = [['spd', 'Top speed'], ['acc', 'Acceleration'], ['grip', 'Grip'], ['aero', 'Aero'], ['drift', 'Drift'], ['tough', 'Toughness']];
export const SKILL_DEFAULT = { spd: 75, acc: 75, grip: 75, aero: 75, drift: 75, tough: 75 };
export const SKILL_MAX = { spd: 82, acc: 17.8, grip: 1.6, aero: .0072, drift: 1.45, tough: 2 };

export const DIFFICULTY = [
  { id: 'easy', n: 'Easy', pace: .68, aggression: .3, rubber: .10, chase: .02, press: 0, reward: 1 },
  { id: 'normal', n: 'Normal', pace: .78, aggression: .55, rubber: .06, chase: .045, press: .008, reward: 1.3 },
  { id: 'hard', n: 'Hard', pace: .85, aggression: .8, rubber: .03, chase: .075, press: .02, reward: 1.7 },
  { id: 'insane', n: 'Insane', pace: 1.06, aggression: 1, rubber: .015, chase: .11, press: .04, reward: 2.5 },
];

// Every cup has its own team car: stock and fixed, the player cannot pick or upgrade it for the cup.
export const CUPS = [
  { id: 'rookie', car: 'hatch', n: 'Rookie Cup', d: 'Four friendly races to find your feet.', diff: 0, laps: 3, races: [['sakura', 0], ['coast', 0], ['forest', 0], ['arctic', 0]], prize: 3000, color: '#3fd16a' },
  { id: 'pro', car: 'gt', n: 'Pro Cup', d: 'Faster rivals, trickier circuits.', diff: 1, laps: 3, races: [['alpine', 0], ['canyon', 0], ['neon', 0], ['volcano', 0]], prize: 6000, color: '#2fa8ff', req: 'rookie' },
  { id: 'expert', car: 'rally', n: 'Expert Cup', d: 'Four wild circuits: split routes, big jumps, low gravity.', diff: 1, laps: 3, races: [['jungle', 0], ['dunes', 0], ['metro', 0], ['moon', 0]], prize: 9000, color: '#ff5fa2', req: 'pro' },
  { id: 'elite', car: 'muscle', n: 'Elite Cup', d: 'Hard AI, four laps, bridges and big air. No mercy.', diff: 2, laps: 4, races: [['coast'], ['knot'], ['alpine'], ['neon']], prize: 12000, color: '#ffb02e', req: 'expert' },
  { id: 'legend', car: 'formula', n: 'Legend Cup', d: 'Insane AI over five laps, ending with all five Grand Prix circuits. Only legends finish on top.', diff: 3, laps: 5, races: [['canyon'], ['metro'], ['moon'], ['knot'], ['dunes'], ['monza'], ['spa'], ['suzuka'], ['silverstone'], ['monaco']], prize: 25000, color: '#c25cff', req: 'elite' },
];

export const POINTS = [10, 8, 6, 5, 4, 3, 2, 1];

// Driver levels: XP needed for level L is (L − 1)² × 250. Every level reached pays credits;
// cars and the higher upgrade steps need a minimum level; the custom paint mixer opens at PAINT_LVL.
export const MAX_LEVEL = 50;
export const PAINT_LVL = 3;
// public name: the first NAME_FREE changes are free, then each one costs NAME_COST
export const NAME_FREE = 2, NAME_COST = 2500;
export const levelReward = L => 750 + L * 250;

export const ITEMS = {
  boost: { n: 'TURBO', color: 0xffb02e, icon: '⚡' },
  missile: { n: 'MISSILE', color: 0xff3b4e, icon: '🚀' },
  oil: { n: 'OIL SLICK', color: 0x6b5cff, icon: '🛢️' },
  shield: { n: 'SHIELD', color: 0x3fd1ff, icon: '🛡️' },
  shock: { n: 'SHOCKWAVE', color: 0xc25cff, icon: '💥' },
  // pick-me-ups (fuel and tyres only appear in races with fuel & tyre wear)
  repair: { n: 'REPAIR', color: 0x3ddc84, icon: '🔧' },
  fuel: { n: 'REFUEL', color: 0xff8a1f, icon: '⛽' },
  tyres: { n: 'NEW TYRES', color: 0xd7dbe6, icon: '🛞' },
  jump: { n: 'JUMP', color: 0x9b7bff, icon: '🦘' },
};

// AI rivals are simply numbered: BOT 1 … BOT 8 (never more than 8 in any race)
export const MAX_BOTS = 8;
export const botName = k => 'BOT ' + (k + 1);
export const BOT_COLORS = ['#2e7bd6', '#e8473c', '#3fb36b', '#8e44ad', '#f08c2b', '#e6e6e6', '#17a2b8', '#ff5fa2', '#c9d93a', '#5b4bd8', '#ff7a3c'];

export const ACHIEVEMENTS = [
  { id: 'first_win', n: 'Chequered Flag', d: 'Win any race' },
  { id: 'podium5', n: 'Podium Regular', d: 'Finish on the podium 5 times' },
  { id: 'cup_rookie', n: 'Rookie No More', d: 'Win the Rookie Cup' },
  { id: 'cup_pro', n: 'Going Pro', d: 'Win the Pro Cup' },
  { id: 'cup_elite', n: 'Elite Driver', d: 'Win the Elite Cup' },
  { id: 'cup_legend', n: 'Living Legend', d: 'Win the Legend Cup' },
  { id: 'drift3', n: 'Sideways Master', d: 'Release a level-3 drift boost' },
  { id: 'drift50k', n: 'Drift King', d: 'Score 50,000 in a single drift session' },
  { id: 'air', n: 'Frequent Flyer', d: 'Stay airborne for over 1.2 seconds' },
  { id: 'moonshot', n: 'Moonshot', d: 'Win a race on Lunar Base' },
  { id: 'cup_expert', n: 'Expert Witness', d: 'Win the Expert Cup' },
  { id: 'shortcut', n: 'Road Less Travelled', d: 'Land a jump on a split route' },
  { id: 'flawless', n: 'Untouchable', d: 'Win a race without taking damage over 5%' },
  { id: 'comeback', n: 'Comeback Kid', d: 'Win after being last at the end of lap 1' },
  { id: 'missile5', n: 'Fire Away', d: 'Hit 5 rivals with missiles' },
  { id: 'ghostbuster', n: 'Ghostbuster', d: 'Beat your own ghost in Time Trial' },
  { id: 'collector', n: 'Collector', d: 'Own every car' },
  { id: 'insane_win', n: 'Certified Insane', d: 'Win a race on Insane difficulty' },
  { id: 'split', n: 'Couch Rivals', d: 'Finish a split-screen race' },
];

// round achievement badges: every achievement unlocks one (plus two for high levels).
// Players wear up to MAX_BADGES of them beside their name.
export const MAX_BADGES = 3;
export const BADGES = {
  first_win: { t: 'Chequered Flag', i: '🏁', c: '#2f7bff' }, podium5: { t: 'Podium Regular', i: '🥇', c: '#9aa3b2' },
  cup_rookie: { t: 'Rookie Champion', i: '🥉', c: '#2fae5a' }, cup_pro: { t: 'Pro Champion', i: '🥈', c: '#2f6bdf' },
  cup_elite: { t: 'Elite Champion', i: '🥇', c: '#8a3ff0' }, cup_legend: { t: 'Living Legend', i: '🏆', c: '#e8a400' },
  drift3: { t: 'Sideways Master', i: '🌀', c: '#13a9cc' }, drift50k: { t: 'Drift King', i: '👑', c: '#e02fb8' },
  air: { t: 'Frequent Flyer', i: '🛫', c: '#3e9ef0' }, moonshot: { t: 'Moonshot', i: '🌙', c: '#5a55d8' },
  cup_expert: { t: 'Expert Champion', i: '🎖️', c: '#f06a2a' }, shortcut: { t: 'Pathfinder', i: '🧭', c: '#5aa62e' },
  flawless: { t: 'Untouchable', i: '✨', c: '#7d8796' }, comeback: { t: 'Comeback Kid', i: '🔥', c: '#e8401f' },
  missile5: { t: 'Sharpshooter', i: '🚀', c: '#c8202f' },
  ghostbuster: { t: 'Ghostbuster', i: '👻', c: '#2fb88a' }, collector: { t: 'Collector', i: '🚗', c: '#c09010' },
  insane_win: { t: 'Certified Insane', i: '😈', c: '#e0145a' }, split: { t: 'Couch Rival', i: '🎮', c: '#3da878' },
  lv40: { t: 'Veteran · level 40', i: '⭐', c: '#9a6bf0', lvl: 40 }, lv50: { t: 'Immortal · level 50', i: '💎', c: '#f0b400', lvl: 50 },
};
const badgeCache = {};
const mixW = (hex, k) => '#' + [1, 3, 5].map(o => Math.round(parseInt(hex.substr(o, 2), 16) * (1 - k) + 255 * k).toString(16).padStart(2, '0')).join('');
const mixD = (hex, k) => '#' + [1, 3, 5].map(o => Math.round(parseInt(hex.substr(o, 2), 16) * k).toString(16).padStart(2, '0')).join('');
// the badge as a little round medallion image (SVG)
export function badgeSrc(id) {
  const b = BADGES[id]; if (!b) return '';
  return badgeCache[id] ||= 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
<defs><radialGradient id="g" cx="38%" cy="30%" r="75%"><stop offset="0" stop-color="${mixW(b.c, .55)}"/><stop offset=".55" stop-color="${b.c}"/><stop offset="1" stop-color="${mixD(b.c, .6)}"/></radialGradient>
<linearGradient id="r" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f4f1ea"/><stop offset=".5" stop-color="#a9a49a"/><stop offset="1" stop-color="#6d6961"/></linearGradient></defs>
<circle cx="32" cy="32" r="31" fill="url(#r)"/><circle cx="32" cy="32" r="27.5" fill="#141414"/><circle cx="32" cy="32" r="25.5" fill="url(#g)"/>
<circle cx="32" cy="32" r="21" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="1.2" stroke-dasharray="1.6 2.6"/>
<ellipse cx="26" cy="17" rx="13" ry="6" fill="#fff" fill-opacity=".22"/>
<text x="32" y="33" text-anchor="middle" dominant-baseline="central" font-size="29" font-family="Segoe UI Emoji,Apple Color Emoji,Noto Color Emoji,sans-serif">${b.i}</text></svg>`);
}
export const badgeHtml = (id, cls = '') => BADGES[id] ? `<img class="bdg ${cls}" src="${badgeSrc(id)}" alt="${BADGES[id].t}" title="${BADGES[id].t}">` : '';
export const badgesHtml = (ids, cls = '') => (Array.isArray(ids) ? ids : []).slice(0, MAX_BADGES).map(id => badgeHtml(id, cls)).join('');

// metres a full tank lasts at full throttle on a lap of length L: PHYS.FUEL_LAPS laps at a typical throttle
export const fuelRangeFor = L => L * PHYS.FUEL_LAPS * PHYS.FUEL_AVG_THROTTLE;

// Tyre compounds (like real racing): soft is quickest and wears fastest, hard lasts longest.
// grip: multiplier on the tyre grip · wear: % of the tyre lost per km at a typical driving style (same on every track)
export const COMPOUNDS = {
  S: { n: 'SOFT', c: '#ff4b5c', grip: 1.05, wear: 4.4 },
  M: { n: 'MEDIUM', c: '#ffd23f', grip: 1, wear: 3 },
  H: { n: 'HARD', c: '#e9edf5', grip: .95, wear: 1.9 },
};
// hull: hits do less damage on longer tracks (proportional to the lap length against this reference), and a car that
// stays clear of walls and rivals slowly repairs itself with distance
export const HULL_REF_L = 3400;
export const HULL_REPAIR_PER_KM = 4, HULL_REPAIR_AFTER = 250;

export const PHYS = {
  STEP: 2,              // metres between track samples
  SHOULDER: 3.2,        // run-off beyond the painted edge, before the wall
  PIT_WIDTH: 9,
  PIT_SPEED: 80 / 3.6,
  PIT_BOX_SPEED: 80 / 3.6, // speed limit inside the pit-box zone, where the car is serviced
  MAX_HP: 100,
  FUEL_LAPS: 3.5,       // a full tank lasts this many laps on every track (see fuelRangeFor)
  FUEL_AVG_THROTTLE: .835, // fuel use per metre at a typical lap-average throttle, relative to flat out
  FUEL_RESERVE: 75,     // % of a tank you get back after running dry
  TYRE_GRIP_BELOW: 30,  // tyres keep full grip until they wear below this %
  TYRE_PIT_BELOW: 40,   // the pit boxes only fit new tyres when they are below this %
  G: 9.8,
  GRAV: 1.5,            // arcade gravity multiplier (airborne fall + slope pull)
};
