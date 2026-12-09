// ─────────────────────────────────────────────────────────────────────────────
//  APEX ARCADE RACING · ULTIMATE — game data
// ─────────────────────────────────────────────────────────────────────────────

// Car stats
//  pw  : engine acceleration (m/s²)       vt : top speed (m/s)
//  gr  : tyre grip multiplier              ds : downforce coefficient
//  mass: collision weight                   dr : drift ease (0.6 stiff … 1.4 loose)
//  price: credits to unlock (0 = owned from the start)
export const CARS = [
  { id: 'gt', n: 'GT Silver', d: 'Balanced all-rounder. The reference everything is measured against.', c: '#b9bdc6', s: '#2f4fd8', pw: 12.8, vt: 67, gr: 1.36, ds: .0032, mass: 1.0, dr: 1.0, len: 4.6, wd: 2, wing: 1, price: 0 },
  { id: 'hatch', n: 'Hot Hatch', d: 'Grippy and nimble. Lower top speed, sticks to every apex.', c: '#f2b631', s: '#222222', pw: 12.4, vt: 60, gr: 1.52, ds: .002, mass: .85, dr: .9, len: 3.9, wd: 1.8, wing: 0, price: 0 },
  { id: 'retro', n: 'Retro Coupe', d: 'Classic, forgiving and easy to drive. Great for learning.', c: '#3fb36b', s: '#f2f2f2', pw: 11.2, vt: 59, gr: 1.42, ds: .0015, mass: .95, dr: 1.1, len: 4.3, wd: 1.85, wing: 0, h: 1.05, price: 0 },
  { id: 'bug', n: 'Bubble Bug', d: 'Rounded little classic. Playful, light and loves to slide.', c: '#e6b83f', s: '#fff2c2', pw: 10.8, vt: 58, gr: 1.4, ds: .0018, mass: .8, dr: 1.3, len: 4.1, wd: 1.82, h: 1.18, shape: 'bug', price: 3000 },
  { id: 'muscle', n: 'Muscle V8', d: 'Heavy hitter with a huge engine. Wins every shoving match.', c: '#243b7a', s: '#f2f2f2', pw: 14.0, vt: 69, gr: 1.3, ds: .0026, mass: 1.35, dr: 1.35, len: 5, wd: 2.05, wing: 0, h: 1, price: 6000 },
  { id: 'rally', n: 'Rally Legend', d: 'Built for gravel and ice. Keeps its grip where others slide.', c: '#1f4fa8', s: '#ffd23f', pw: 13.2, vt: 64, gr: 1.6, ds: .0025, mass: 1.0, dr: 1.15, len: 4.2, wd: 1.9, wing: 1, h: 1.15, rally: 1, price: 8000 },
  { id: 'monster', n: 'Monster Truck', d: 'Giant wheels, giant air time. Shrugs off crashes and landings.', c: '#7a2bd8', s: '#8cff3a', pw: 12.8, vt: 62, gr: 1.32, ds: .001, mass: 1.8, dr: 1.2, len: 4.8, wd: 2.5, h: 1.6, shape: 'monster', price: 11000 },
  { id: 'formula', n: 'Formula Z', d: 'Open-wheel missile. Huge aero grip at speed, twitchy when slow.', c: '#d8262f', s: '#ffffff', pw: 15.2, vt: 74, gr: 1.38, ds: .006, mass: .8, dr: .75, len: 4.4, wd: 1.9, wing: 1, open: 1, price: 15000 },
  { id: 'volt', n: 'Volt Roadster', d: 'Electric wedge with instant torque and active aero.', c: '#d52d3b', s: '#f2f2f2', pw: 16.8, vt: 76, gr: 1.5, ds: .0062, mass: 1.05, dr: .9, len: 4.4, wd: 2.02, h: 1.03, wing: 0, shape: 'volt', price: 22000 },
  { id: 'hyper', n: 'Hypercar', d: 'Low, wide, brutal. The fastest thing on four wheels.', c: '#f08c2b', s: '#111111', pw: 16.0, vt: 78, gr: 1.46, ds: .005, mass: 1.1, dr: .85, len: 4.6, wd: 2.1, wing: 1, h: .82, price: 30000 },
];

// Upgrades: 3 levels each, applied multiplicatively in vehicle.js
export const UPGRADES = [
  { id: 'engine', n: 'Engine', d: '+accel & top speed', cost: [1500, 3500, 7000] },
  { id: 'tires', n: 'Tyres', d: '+grip & less wear', cost: [1200, 3000, 6000] },
  { id: 'nitro', n: 'Nitro', d: '+nitro power & capacity', cost: [1000, 2500, 5000] },
  { id: 'armor', n: 'Armour', d: '+durability & ramming', cost: [800, 2000, 4500] },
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
  dunes: { sky: ['#3f74b8', '#f0d6a2', '#ffe9c2'], fog: 0xeed6a6, ground: 0xe2b872, ground2: 0xd09e58, road: 0xb48a52, shoulder: 0xd8b878, wall: 'tires', sun: 0xfff0c8, hemi: [0xfff0d8, 0x8a6a40], trees: 'cactus', extra: 'canyon', water: 0x5aa0c0, hills: 34, gravel: true },
};

// Tracks are closed Catmull-Rom splines through [x, z, y] control points (metres).
// grip: surface grip multiplier · jumps: fractions of the lap where a kicker ramp sits
export const TRACKS = [
  {
    id: 'sakura', n: 'Sakura Park', d: 'Flowing parkland circuit with gentle hills. The perfect place to start.', theme: 'park', w: 14, grip: 1, bank: .5,
    pts: [[0, -200, 0], [0, 0, 0], [0, 150, 2], [40, 240, 4], [140, 270, 7], [230, 220, 7], [250, 120, 4], [190, 60, 2], [170, -20, 0], [240, -90, 2], [250, -200, 4], [180, -280, 3], [60, -300, 1]],
    forks: [{ a: .6, b: .78, L: 9, R: 9, yR: 4, n: 'Bridge or Lake' }]
  },
  {
    id: 'coast', n: 'Sunset Coast', d: 'Wide, fast sweepers along the sea at golden hour.', theme: 'coast', w: 16, grip: 1, bank: .7,
    pts: [[0, -300, 0], [0, 100, 0], [-40, 260, 3], [-160, 330, 6], [-300, 300, 8], [-380, 180, 6], [-340, 40, 4], [-420, -100, 3], [-380, -260, 2], [-250, -340, 1], [-120, -380, 0]],
    forks: [{ a: .1, b: .34, L: 24, R: 5, jump: 'L', n: 'Cliff Jump' }, { a: .56, b: .76, L: 6, R: 26, yR: 5, n: 'Lighthouse Rise' }]
  },
  {
    id: 'alpine', n: 'Alpine Ridge', d: 'Tight, twisty mountain pass. 30 metres of climbing and a hairpin.', theme: 'alpine', w: 13, grip: 1, bank: .9,
    pts: [[0, -150, 0], [0, 60, 6], [30, 150, 12], [110, 175, 18], [160, 115, 22], [115, 50, 24], [135, -15, 26], [225, 0, 30], [285, 80, 32], [265, 180, 30], [335, 255, 26], [425, 205, 22], [425, 60, 18], [365, -60, 14], [300, -160, 10], [200, -230, 6], [80, -240, 2]],
    forks: [{ a: .6, b: .84, L: 8, R: 20, yL: 7, jump: 'R', n: 'Upper Pass' }]
  },
  {
    id: 'forest', n: 'Rally Forest', d: 'Narrow gravel stage through the woods. Two big jumps. Rally cars rule here.', theme: 'forest', w: 11, grip: .8, bank: .4, jumps: [.3, .72],
    pts: [[0, -180, 0], [0, 40, 2], [60, 120, 6], [160, 130, 8], [220, 60, 6], [300, 80, 4], [340, 180, 6], [280, 280, 10], [160, 300, 12], [60, 260, 10], [-60, 300, 8], [-160, 220, 6], [-140, 100, 4], [-200, 0, 3], [-180, -140, 2], [-90, -220, 1]],
  },
  {
    id: 'neon', n: 'Neon City', d: 'Electric night streets — a figure-eight with a flyover bridge.', theme: 'city', w: 15, grip: 1, bank: .3, cross: true,
    pts: [[-120, -120, 0], [0, 0, 0], [120, 120, 1], [200, 250, 3], [120, 380, 6], [-60, 400, 8], [-200, 300, 9], [-160, 150, 9.5], [-80, 80, 10], [0, 0, 10], [80, -80, 9.5], [160, -160, 7], [200, -300, 4], [80, -400, 2], [-100, -380, 1], [-200, -260, 0]],
    forks: [{ a: .19, b: .35, L: 10, R: 10, jump: 'R', n: 'Overpass' }, { a: .66, b: .83, L: 18, R: 6, yL: 5, n: 'Plaza' }]
  },
  {
    id: 'canyon', n: 'Red Canyon', d: 'Flat-out desert sweepers between towering red cliffs.', theme: 'canyon', w: 15, grip: 1, bank: .6, jumps: [.55],
    pts: [[0, -350, 0], [0, 150, 2], [60, 320, 5], [200, 380, 8], [340, 300, 10], [380, 120, 8], [300, -20, 5], [360, -180, 4], [300, -360, 3], [160, -440, 2], [50, -430, 1]],
    forks: [{ a: .1, b: .29, L: 30, R: 4, jump: 'L', n: 'Gorge Leap' }, { a: .33, b: .48, L: 8, R: 9, yR: 6, n: 'Mesa Ridge' }, { a: .67, b: .85, L: 5, R: 22 }]
  },
  {
    id: 'volcano', n: 'Volcano Run', d: 'A ring road around a live volcano. Watch for the lava glow.', theme: 'volcano', w: 13, grip: 1, bank: .7,
    polar: { r: [300, 260, 320, 280, 230, 270, 330, 300, 250, 290, 320, 270, 240, 290], y: [0, 3, 6, 10, 13, 15, 12, 9, 6, 8, 10, 6, 3, 1] },
    forks: [{ a: .68, b: .9, L: 6, R: 24, jump: 'R', n: 'Lava Leap' }, { a: .39, b: .61, L: 14, R: 10, yL: 5 }]
  },
  {
    id: 'arctic', n: 'Arctic Rush', d: 'Frozen mountain roads. Ice means low grip — feather that throttle.', theme: 'arctic', w: 14, grip: .82, bank: .6,
    pts: [[0, -250, 0], [0, 100, 3], [80, 220, 6], [220, 240, 9], [300, 140, 11], [240, 40, 12], [320, -60, 13], [440, -40, 12], [500, 80, 10], [560, 0, 8], [520, -200, 6], [380, -300, 4], [200, -330, 2], [80, -320, 1]],
    forks: [{ a: .6, b: .8, L: 10, R: 18, jump: 'L', n: 'Ice Ramp' }, { a: .08, b: .22, L: 12, R: 12, yR: 4 }]
  },
  {
    id: 'jungle', lock: 'pro', n: 'Jungle Temple', d: 'Twisting ruins under the canopy. Two jumps and a split: take the temple ramp or the riverside.', theme: 'jungle', w: 13, grip: 1, bank: .6, jumps: [.47],
    pts: [[0, -220, 0], [0, 40, 2], [40, 160, 5], [140, 200, 8], [230, 150, 10], [250, 40, 8], [330, -10, 6], [420, 40, 8], [460, 160, 12], [400, 280, 14], [260, 320, 12], [120, 300, 9], [-20, 330, 7], [-140, 260, 5], [-150, 120, 4], [-220, 20, 3], [-200, -140, 2], [-110, -240, 1]],
    forks: [{ a: .31, b: .45, L: 16, R: 8, yL: 4, jump: 'L', n: 'Temple Ramp' }, { a: .79, b: .9, L: 9, R: 9 }],
  },
  {
    id: 'moon', lock: 'pro', n: 'Lunar Base', d: 'Low gravity, huge air. Hang on through the craters and pick your line at the base.', theme: 'moon', w: 15, grip: .95, bank: .5, gravity: .55, jumps: [.3, .62, .86],
    pts: [[0, -250, 0], [0, 50, 0], [60, 170, 4], [180, 200, 6], [260, 120, 3], [340, 160, 6], [420, 80, 8], [400, -60, 5], [300, -120, 3], [340, -240, 6], [240, -330, 4], [100, -330, 2]],
    forks: [{ a: .09, b: .235, L: 14, R: 14, jump: 'R', n: 'Crater Hop' }, { a: .69, b: .84, L: 20, R: 5, yL: 6 }],
  },
  {
    id: 'metro', lock: 'pro', n: 'Sky Highway', d: 'Elevated city freeway at dusk. Flat out, 30 m up, with an off-ramp shortcut.', theme: 'metro', w: 16, grip: 1, bank: .6,
    pts: [[0, -300, 0], [0, 100, 4], [-30, 240, 10], [-140, 320, 16], [-280, 290, 20], [-340, 170, 22], [-260, 60, 20], [-300, -60, 16], [-420, -120, 12], [-440, -260, 8], [-320, -360, 4], [-150, -380, 2]],
    forks: [{ a: .1, b: .32, L: 6, R: 24, yR: 8, n: 'Flyover' }, { a: .67, b: .94, L: 18, R: 18, yL: 6, jump: 'R', n: 'Off-ramp' }],
  },
  {
    id: 'dunes', lock: 'pro', n: 'Dune Rally', d: 'Sand, crests and blind jumps. Two splits: dune over the top or the faster valley.', theme: 'dunes', w: 13, grip: .86, bank: .4, jumps: [.2, .58],
    pts: [[0, -260, 0], [0, 60, 3], [70, 170, 7], [200, 180, 4], [280, 90, 8], [260, -30, 5], [350, -110, 9], [470, -60, 6], [520, 80, 10], [600, 10, 6], [560, -180, 4], [420, -300, 7], [260, -260, 3], [140, -340, 2]],
    forks: [{ a: .07, b: .185, L: 10, R: 14, yR: 7, jump: 'R', n: 'Dune Crest' }, { a: .6, b: .72, L: 16, R: 6, jump: 'L' }, { a: .875, b: .965, L: 8, R: 8 }],
  },
];

export const DIFFICULTY = [
  { id: 'easy', n: 'Easy', pace: .84, aggression: .3, rubber: .10, reward: 1 },
  { id: 'normal', n: 'Normal', pace: .92, aggression: .55, rubber: .06, reward: 1.3 },
  { id: 'hard', n: 'Hard', pace: .985, aggression: .8, rubber: .03, reward: 1.7 },
  { id: 'insane', n: 'Insane', pace: 1.03, aggression: 1, rubber: .015, reward: 2.2 },
];

export const CUPS = [
  { id: 'rookie', n: 'Rookie Cup', d: 'Four friendly races to find your feet.', diff: 0, laps: 3, races: [['sakura', 0], ['coast', 0], ['forest', 0], ['arctic', 0]], prize: 3000, color: '#3fd16a' },
  { id: 'pro', n: 'Pro Cup', d: 'Faster rivals, trickier circuits.', diff: 1, laps: 3, races: [['alpine', 0], ['canyon', 0], ['neon', 0], ['volcano', 0]], prize: 6000, color: '#2fa8ff', req: 'rookie' },
  { id: 'expert', n: 'Expert Cup', d: 'Four wild circuits: split routes, big jumps, low gravity.', diff: 1, laps: 3, races: [['jungle', 0], ['dunes', 0], ['metro', 0], ['moon', 0]], prize: 9000, color: '#ff5fa2', req: 'pro' },
  { id: 'elite', n: 'Elite Cup', d: 'Reversed layouts. Hard AI. No mercy.', diff: 2, laps: 4, races: [['coast', 1], ['volcano', 1], ['alpine', 1], ['neon', 1]], prize: 12000, color: '#ffb02e', req: 'expert' },
  { id: 'legend', n: 'Legend Cup', d: 'Insane AI over five laps. Only legends finish on top.', diff: 3, laps: 5, races: [['canyon', 1], ['jungle', 1], ['moon', 1], ['dunes', 1]], prize: 25000, color: '#c25cff', req: 'elite' },
];

export const POINTS = [10, 8, 6, 5, 4, 3, 2, 1];

export const ITEMS = {
  boost: { n: 'TURBO', color: 0xffb02e, icon: '⚡' },
  missile: { n: 'MISSILE', color: 0xff3b4e, icon: '🚀' },
  oil: { n: 'OIL SLICK', color: 0x6b5cff, icon: '🛢️' },
  shield: { n: 'SHIELD', color: 0x3fd1ff, icon: '🛡️' },
  shock: { n: 'SHOCKWAVE', color: 0xc25cff, icon: '💥' },
};

export const BOT_NAMES = ['Blingwolf', 'Alina Kozlova', 'Gabriele Baruzzi', 'Naoto Hirosaka', 'Mia Torres', 'Jonas Weber', 'Lena Park', 'Kofi Mensah', 'Ines Duarte', 'Sven Olsen', 'Priya Nair'];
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
  { id: 'eliminator', n: 'Last One Standing', d: 'Win an Elimination race' },
  { id: 'ghostbuster', n: 'Ghostbuster', d: 'Beat your own ghost in Time Trial' },
  { id: 'collector', n: 'Collector', d: 'Own every car' },
  { id: 'insane_win', n: 'Certified Insane', d: 'Win a race on Insane difficulty' },
  { id: 'split', n: 'Couch Rivals', d: 'Finish a split-screen race' },
];

export const PHYS = {
  STEP: 2,              // metres between track samples
  SHOULDER: 3.2,        // run-off beyond the painted edge, before the wall
  PIT_WIDTH: 9,
  PIT_SPEED: 80 / 3.6,
  MAX_HP: 100,
  G: 9.8,
};
