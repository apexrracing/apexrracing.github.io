// Fully synthesised audio: engines with a virtual gearbox, tyre squeal, wind,
// sound effects, and a procedural synthwave soundtrack.
import { clamp } from './utils.js';

let AC = null, master, busMusic, busSfx, busEngine, noiseBuf, comp;
const vol = { master: .8, music: .45, sfx: .8, engine: .6 };

export function audioReady() { return !!AC; }
export function initAudio() {
  if (AC) { if (AC.state !== 'running') AC.resume(); return; }
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return;
  AC = new Ctx();
  comp = AC.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
  master = AC.createGain(); busMusic = AC.createGain(); busSfx = AC.createGain(); busEngine = AC.createGain();
  busMusic.connect(master); busSfx.connect(master); busEngine.connect(master); master.connect(comp).connect(AC.destination);
  const n = AC.sampleRate * 2; noiseBuf = AC.createBuffer(1, n, AC.sampleRate);
  const d = noiseBuf.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  applyVolumes();
}
export function setVolumes(v) { Object.assign(vol, v); applyVolumes(); }
function applyVolumes() {
  if (!AC) return;
  const t = AC.currentTime;
  master.gain.setTargetAtTime(vol.master, t, .03);
  busMusic.gain.setTargetAtTime(vol.music * .55, t, .03);
  busSfx.gain.setTargetAtTime(vol.sfx, t, .03);
  busEngine.gain.setTargetAtTime(vol.engine * .7, t, .03);
}
export function suspendAudio(on) { if (!AC) return; on ? AC.suspend() : AC.resume(); }

function noiseSrc(loop = true) { const s = AC.createBufferSource(); s.buffer = noiseBuf; s.loop = loop; return s; }
function env(g, t, a, peak, d, end = .0001) { g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(end, t + a + d); }

// ── engine per local player ──
// A layered combustion model instead of raw oscillators:
//   firing tone   periodic wave with an engine-like harmonic series at the firing frequency
//   crank rumble  sine at half the firing frequency, amplitude-wobbled (lumpy idle)
//   combustion    noise pulsed at the firing frequency through a band-pass (the "grit")
//   load          soft-clipping waveshaper driven harder on throttle, then a gentle low-pass
// Voices: 'v8' (default), 'big' (slow lumpy V8), 'four' (rev-happy 4-cyl), 'electric' (whine).
const VOICES = {
  v8: { cyl: 8, idle: 850, red: 7400, rumble: .5, grit: .28, bright: 1, drive: 2.2 },
  big: { cyl: 8, idle: 700, red: 6200, rumble: .8, grit: .34, bright: .8, drive: 2.8 },
  four: { cyl: 4, idle: 950, red: 8600, rumble: .25, grit: .22, bright: 1.25, drive: 1.8 },
  scream: { cyl: 10, idle: 1300, red: 11500, rumble: .15, grit: .2, bright: 1.4, drive: 1.6 },
  electric: { cyl: 0, idle: 0, red: 16000, rumble: 0, grit: 0, bright: 1, drive: 1 },
};
let engineWave = null;
function getEngineWave() {
  if (engineWave) return engineWave;
  // odd/even mix with a soft roll-off and a couple of resonant bumps (exhaust)
  const n = 40, re = new Float32Array(n), im = new Float32Array(n);
  for (let k = 1; k < n; k++) im[k] = (1 / Math.pow(k, 1.15)) * (k % 2 ? 1 : .62) * (1 + .6 * Math.exp(-((k - 6) ** 2) / 4) + .35 * Math.exp(-((k - 13) ** 2) / 6));
  engineWave = AC.createPeriodicWave(re, im);
  return engineWave;
}
function clipCurve(k) { const n = 1024, c = new Float32Array(n); for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1; c[i] = Math.tanh(k * x) / Math.tanh(k); } return c; }

export class EngineSound {
  constructor(pan = 0, voice = 'v8') {
    this.ok = !!AC; if (!this.ok) return;
    const V = this.V = VOICES[voice] || VOICES.v8;
    const out = AC.createGain(); out.gain.value = 0;
    const panner = AC.createStereoPanner ? AC.createStereoPanner() : null;
    if (panner) { panner.pan.value = pan; out.connect(panner).connect(busEngine); } else out.connect(busEngine);
    this.out = out; this.oscs = [];
    // load stage: pre-gain → soft clip → low-pass → intake resonance → out
    this.pre = AC.createGain(); this.pre.gain.value = 1;
    this.shape = AC.createWaveShaper(); this.shape.curve = clipCurve(V.drive); this.shape.oversample = '2x';
    this.lp = AC.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.Q.value = .7; this.lp.frequency.value = 900;
    this.peak = AC.createBiquadFilter(); this.peak.type = 'peaking'; this.peak.Q.value = 1.4; this.peak.gain.value = 5; this.peak.frequency.value = 300;
    this.pre.connect(this.shape).connect(this.lp).connect(this.peak).connect(out);
    const osc = (type, gain) => { const o = AC.createOscillator(); if (type === 'engine') o.setPeriodicWave(getEngineWave()); else o.type = type; const g = AC.createGain(); g.gain.value = gain; o.connect(g); o.start(); this.oscs.push(o); return [o, g]; };
    if (V.cyl) {
      [this.fire, this.fireG] = osc('engine', .5); this.fireG.connect(this.pre);
      [this.fire2, this.fire2G] = osc('engine', .22); this.fire2G.connect(this.pre); // slightly detuned twin (two banks)
      // crank rumble with a slow wobble
      [this.rum, this.rumG] = osc('sine', V.rumble * .55); this.rumG.connect(this.pre);
      [this.wob, this.wobG] = osc('sine', V.rumble * .25); this.wobG.connect(this.rumG.gain);
      // combustion noise pulsed at the firing rate
      this.cn = noiseSrc(); this.oscs.push(this.cn);
      this.cnBp = AC.createBiquadFilter(); this.cnBp.type = 'bandpass'; this.cnBp.Q.value = 1.1; this.cnBp.frequency.value = 600;
      this.cnAm = AC.createGain(); this.cnAm.gain.value = 0;
      [this.pulse, this.pulseG] = osc('square', 0); this.pulseG.connect(this.cnAm.gain);
      this.cnG = AC.createGain(); this.cnG.gain.value = V.grit;
      this.cn.connect(this.cnBp).connect(this.cnAm).connect(this.cnG).connect(this.pre);
    } else {
      // electric: motor whine + inverter harmonics, no combustion
      [this.fire, this.fireG] = osc('sine', .45); this.fireG.connect(this.lp);
      [this.fire2, this.fire2G] = osc('triangle', .12); this.fire2G.connect(this.lp);
      [this.rum, this.rumG] = osc('sine', .25); this.rumG.connect(this.lp);
    }
    // tyre squeal
    this.sq = noiseSrc(); const bp = AC.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1500; bp.Q.value = 5;
    this.sqG = AC.createGain(); this.sqG.gain.value = 0; this.sq.connect(bp).connect(this.sqG).connect(panner || busSfx); this.sq.start();
    this.sqF = bp;
    // wind / road roar
    this.wd = noiseSrc(); const lp2 = AC.createBiquadFilter(); lp2.type = 'lowpass'; lp2.frequency.value = 500;
    this.wdG = AC.createGain(); this.wdG.gain.value = 0; this.wd.connect(lp2).connect(this.wdG).connect(panner || busSfx); this.wd.start();
    // nitro hiss
    this.nz = noiseSrc(); const hp = AC.createBiquadFilter(); hp.type = 'bandpass'; hp.frequency.value = 900; hp.Q.value = .7;
    this.nzG = AC.createGain(); this.nzG.gain.value = 0; this.nz.connect(hp).connect(this.nzG).connect(panner || busSfx); this.nz.start();
    this.oscs.push(this.sq, this.wd, this.nz);
    this.gear = 1; this.shiftT = 0; this.r = 0; this.th = 0;
  }
  // v: speed m/s, vt: top speed, th: throttle 0..1, slip 0..1, boost bool
  update(v, vt, th, slip, boost, dt, air) {
    if (!this.ok) return;
    const t = AC.currentTime, V = this.V;
    this.th += (th - this.th) * Math.min(1, dt * 10);
    let r;
    if (V.cyl) {
      const G = 6, x = clamp(Math.abs(v) / vt, 0, 1.15);
      // gear selection with hysteresis
      const lo = g => g === 1 ? 0 : Math.pow((g - 1) / G, .85), hi = g => Math.pow(g / G, .85);
      let g = this.gear;
      if (x > hi(g) && g < G) { g++; this.shiftT = .16; }
      else if (g > 1 && x < lo(g) - .04) g--;
      this.gear = g; this.shiftT = Math.max(0, this.shiftT - dt);
      let target = clamp((x - lo(g)) / (hi(g) - lo(g)), 0, 1.05);
      if (g === 1) target = Math.max(target, this.th * .35); // revs up a little standing still
      if (air) target = Math.min(1.05, target + this.th * .3);
      if (this.shiftT > 0) target *= .72;
      // the flywheel: revs rise and fall smoothly
      this.r += (target - this.r) * Math.min(1, dt * (target > this.r ? 9 : 6));
      r = this.r;
    } else { this.r += (clamp(Math.abs(v) / vt, 0, 1.1) - this.r) * Math.min(1, dt * 8); r = this.r; }
    const load = clamp(this.th * (.55 + .45 * r) + (boost ? .3 : 0), 0, 1.2);
    if (V.cyl) {
      const rpm = V.idle + r * (V.red - V.idle), fire = rpm / 60 * V.cyl / 2;
      this.rpm = rpm;
      this.fire.frequency.setTargetAtTime(fire, t, .015);
      this.fire2.frequency.setTargetAtTime(fire * 1.006 + .7, t, .015);
      this.rum.frequency.setTargetAtTime(fire / 2, t, .015);
      this.wob.frequency.setTargetAtTime(2.5 + r * 9, t, .05);
      this.pulse.frequency.setTargetAtTime(fire, t, .015);
      this.pulseG.gain.setTargetAtTime(.5 + load * .4, t, .05);
      this.cnBp.frequency.setTargetAtTime(380 + fire * 2.2, t, .05);
      this.cnG.gain.setTargetAtTime(V.grit * (.45 + load * .9), t, .05);
      this.rumG.gain.setTargetAtTime(V.rumble * (.6 - r * .35) * (.7 + load * .5), t, .05);
      this.pre.gain.setTargetAtTime(.55 + load * 1.1, t, .05); // harder into the clipper on load
      this.lp.frequency.setTargetAtTime((420 + r * 2600 * V.bright) * (.55 + load * .65) + (boost ? 900 : 0), t, .05);
      this.peak.frequency.setTargetAtTime(160 + fire * 1.4, t, .05);
      this.out.gain.setTargetAtTime((.11 + load * .17 + r * .05) * (this.shiftT > 0 ? .7 : 1), t, .04);
    } else {
      const f = 90 + r * 1700;
      this.fire.frequency.setTargetAtTime(f, t, .02); this.fire2.frequency.setTargetAtTime(f * 3.02, t, .02); this.rum.frequency.setTargetAtTime(f * .5, t, .02);
      this.lp.frequency.setTargetAtTime(1800 + r * 4000, t, .05);
      this.out.gain.setTargetAtTime(.05 + load * .14 + r * .06, t, .05);
    }
    this.sqG.gain.setTargetAtTime(clamp(slip, 0, 1) * .22, t, .04);
    this.sqF.frequency.setTargetAtTime(1200 + slip * 900, t, .1);
    this.wdG.gain.setTargetAtTime(clamp(v / 90, 0, 1) ** 2 * .35, t, .1);
    this.nzG.gain.setTargetAtTime(boost ? .2 : 0, t, .06);
  }
  silence() { if (!this.ok) return; const t = AC.currentTime; for (const g of [this.out, this.sqG, this.wdG, this.nzG]) g.gain.setTargetAtTime(0, t, .05); }
  dispose() {
    if (!this.ok) return;
    this.silence();
    const stop = () => { for (const o of this.oscs) try { o.stop(); } catch (e) { } };
    setTimeout(stop, 300);
  }
}

// ── one-shot effects ──
function tone(type, f0, f1, dur, peak = .3, delay = 0, bus = busSfx) {
  if (!AC) return;
  const t = AC.currentTime + delay, o = AC.createOscillator(), g = AC.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  env(g, t, .008, peak, dur); o.connect(g).connect(bus); o.start(t); o.stop(t + dur + .05);
}
function noiseHit(dur, f, q, peak, delay = 0, type = 'lowpass', f1) {
  if (!AC) return;
  const t = AC.currentTime + delay, s = noiseSrc(false), fl = AC.createBiquadFilter(), g = AC.createGain();
  fl.type = type; fl.frequency.setValueAtTime(f, t); if (f1) fl.frequency.exponentialRampToValueAtTime(f1, t + dur); fl.Q.value = q;
  env(g, t, .005, peak, dur); s.connect(fl).connect(g).connect(busSfx); s.start(t); s.stop(t + dur + .05);
}

export const sfx = {
  click() { tone('triangle', 900, 1300, .06, .12); },
  hover() { tone('sine', 1400, 1500, .03, .04); },
  back() { tone('triangle', 700, 400, .08, .12); },
  buy() { [0, .07, .14].forEach((d, i) => tone('square', 660 * [1, 1.25, 1.5][i], 660 * [1, 1.25, 1.5][i], .12, .1, d)); },
  deny() { tone('sawtooth', 200, 140, .18, .12); },
  count() { tone('square', 520, 520, .18, .18); },
  go() { tone('square', 1040, 1040, .45, .2); tone('square', 1560, 1560, .45, .08); },
  lap() { tone('triangle', 880, 880, .12, .2); tone('triangle', 1320, 1320, .2, .2, .12); },
  finalLap() { [0, .12, .24].forEach((d, i) => tone('square', [660, 880, 1320][i], [660, 880, 1320][i], .16, .14, d)); },
  bestLap() { [0, .08, .16, .24].forEach((d, i) => tone('triangle', [784, 988, 1175, 1568][i], [784, 988, 1175, 1568][i], .14, .16, d)); },
  finish(win) {
    const notes = win ? [523, 659, 784, 1047, 784, 1047] : [523, 494, 440, 392];
    notes.forEach((n, i) => tone('square', n, n, .22, .12, i * .14));
  },
  crash(k = 1) { noiseHit(.25 + .2 * k, 900, 1, clamp(.15 + .35 * k, 0, .6)); tone('sine', 120, 50, .2, clamp(.3 * k, 0, .4)); },
  scrape(k = 1) { noiseHit(.12, 3000, 2, clamp(.05 + .12 * k, 0, .2), 0, 'bandpass'); },
  boom(dist = 0) {
    const k = 1 / (1 + dist / 40);
    noiseHit(1.4, 1200, .8, .9 * k, 0, 'lowpass', 80); tone('sine', 90, 30, 1, .7 * k); tone('sawtooth', 200, 40, .4, .2 * k);
  },
  land(k) { tone('sine', 90, 45, .18, clamp(.2 + k * .3, 0, .5)); noiseHit(.12, 500, 1, clamp(k * .3, 0, .3)); },
  pickup() { [0, .05, .1, .15].forEach((d, i) => tone('triangle', 600 + i * 220, 700 + i * 220, .08, .14, d)); },
  boost(level = 1) { noiseHit(.7, 400, 1.2, .35, 0, 'bandpass', 3000); tone('sawtooth', 120, 240 + level * 60, .5, .16); },
  driftTick(level) { tone('triangle', [0, 880, 1175, 1568][level], [0, 880, 1175, 1568][level], .12, .15); },
  missile() { noiseHit(.6, 600, 1, .3, 0, 'bandpass', 2500); tone('sawtooth', 300, 900, .3, .1); },
  oil() { noiseHit(.3, 300, 1, .25); tone('sine', 200, 80, .3, .2); },
  shield() { tone('sine', 400, 1200, .4, .2); tone('triangle', 800, 2400, .4, .08); },
  shock() { tone('sawtooth', 60, 30, .8, .5); noiseHit(.8, 2000, .7, .4, 0, 'lowpass', 100); },
  sputter() { for (let k = 0; k < 6; k++) { noiseHit(.07, 260 + k * 30, 2, .32 - k * .04, k * .16 + (k % 2) * .05); tone('square', 70 - k * 5, 40, .08, .12, k * .16 + (k % 2) * .05); } },
  hitByItem() { tone('square', 500, 120, .4, .2); noiseHit(.3, 1500, 1, .3); },
  overtake() { tone('triangle', 1200, 1600, .08, .08); },
  elim() { tone('sawtooth', 300, 100, .6, .2); tone('sawtooth', 310, 105, .6, .15); },
  achievement() { [0, .1, .2, .3].forEach((d, i) => tone('sine', [784, 1047, 1319, 1568][i], [784, 1047, 1319, 1568][i], .3, .12, d)); },
  levelUp() { [0, .1, .2, .3, .4].forEach((d, i) => tone('square', [523, 659, 784, 1047, 1319][i], [523, 659, 784, 1047, 1319][i], .18, .1, d)); },
  near() { noiseHit(.25, 1800, 1.5, .12, 0, 'bandpass', 600); },
};

// ── procedural synthwave music ──
const SCALES = {
  minor: [0, 2, 3, 5, 7, 8, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  major: [0, 2, 4, 5, 7, 9, 11],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
};
const PROGS = [[0, 5, 3, 4], [0, 3, 5, 4], [0, 6, 5, 4], [0, 4, 5, 3], [5, 3, 0, 4]];

class Music {
  constructor() { this.on = false; this.timer = 0; this.intensity = 0; }
  play(style = {}) {
    if (!AC) return;
    this.stop();
    this.on = true;
    this.bpm = style.bpm || 118; this.root = style.root ?? 45; // A2
    this.scale = SCALES[style.scale || 'minor']; this.prog = PROGS[style.prog ?? 0];
    this.menu = !!style.menu; this.seed = style.seed ?? 1;
    this.step = 0; this.next = AC.currentTime + .1; this.intensity = style.menu ? 0 : 1;
    this.out = AC.createGain(); this.out.gain.value = 0; this.out.gain.setTargetAtTime(1, AC.currentTime, .5); this.out.connect(busMusic);
    this.delay = AC.createDelay(1); this.delay.delayTime.value = 60 / this.bpm * .75;
    const fb = AC.createGain(); fb.gain.value = .32; const dlp = AC.createBiquadFilter(); dlp.type = 'lowpass'; dlp.frequency.value = 2400;
    this.delay.connect(dlp).connect(fb).connect(this.delay); this.delay.connect(this.out);
    this.timer = setInterval(() => this.schedule(), 25);
    // arp pattern generated from seed
    let s = this.seed * 9301 + 49297;
    const r = () => (s = (s * 9301 + 49297) % 233280) / 233280;
    this.arp = Array.from({ length: 16 }, () => Math.floor(r() * 5));
    this.lead = Array.from({ length: 32 }, () => (r() < .45 ? Math.floor(r() * 7) : -1));
  }
  setIntensity(v) { this.intensity = v; }
  stop() {
    if (!this.on) return;
    this.on = false; clearInterval(this.timer);
    const o = this.out; if (o) { o.gain.setTargetAtTime(0, AC.currentTime, .3); setTimeout(() => o.disconnect(), 1500); }
  }
  note(deg, oct = 0) {
    const sc = this.scale, n = sc.length, o = Math.floor(deg / n), d = ((deg % n) + n) % n;
    return 440 * Math.pow(2, (this.root + sc[d] + 12 * (o + oct) - 69) / 12);
  }
  schedule() {
    while (this.next < AC.currentTime + .12) { this.play16(this.step, this.next); this.step++; this.next += 60 / this.bpm / 4; }
  }
  voice(type, f, t, dur, g, cut = 2000, dest = this.out, detune = 0) {
    const o = AC.createOscillator(), gg = AC.createGain(), lp = AC.createBiquadFilter();
    o.type = type; o.frequency.value = f; o.detune.value = detune; lp.type = 'lowpass'; lp.frequency.value = cut;
    gg.gain.setValueAtTime(.0001, t); gg.gain.exponentialRampToValueAtTime(g, t + .01); gg.gain.exponentialRampToValueAtTime(.0001, t + dur);
    o.connect(lp).connect(gg).connect(dest); o.start(t); o.stop(t + dur + .02);
  }
  drum(kind, t, g) {
    if (kind === 'k') {
      const o = AC.createOscillator(), gg = AC.createGain(); o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(40, t + .15);
      gg.gain.setValueAtTime(g, t); gg.gain.exponentialRampToValueAtTime(.0001, t + .3); o.connect(gg).connect(this.out); o.start(t); o.stop(t + .32);
    } else {
      const s = noiseSrc(false), f = AC.createBiquadFilter(), gg = AC.createGain();
      f.type = kind === 's' ? 'bandpass' : 'highpass'; f.frequency.value = kind === 's' ? 1800 : 7000; f.Q.value = kind === 's' ? .8 : 1;
      const d = kind === 's' ? .18 : kind === 'o' ? .2 : .04;
      gg.gain.setValueAtTime(g, t); gg.gain.exponentialRampToValueAtTime(.0001, t + d); s.connect(f).connect(gg).connect(this.out); s.start(t); s.stop(t + d + .02);
    }
  }
  play16(step, t) {
    const bar = Math.floor(step / 16), s = step % 16, chord = this.prog[bar % 4], I = this.intensity, beat = 60 / this.bpm;
    // pads: once per bar
    if (s === 0) for (const k of [0, 2, 4]) this.voice('sawtooth', this.note(chord + k, 0), t, beat * 4, .035, 900 + I * 600, this.out, (k - 2) * 7);
    // bass
    if (!this.menu || bar % 2) {
      const pat = [1, 0, 1, 1, 0, 1, 1, 0, 1, 0, 1, 1, 0, 1, 1, 1];
      if (pat[s]) this.voice('sawtooth', this.note(chord, -1), t, beat * .22, .16, 420 + I * 300);
    }
    // arp
    if (s % 2 === 0 || I > 1.2) { const a = this.arp[s]; this.voice('square', this.note(chord + [0, 2, 4, 7, 9][a], 1), t, beat * .2, .035 + I * .01, 2600, this.delay); }
    // lead melody every other 2 bars
    if (!this.menu && Math.floor(bar / 2) % 2 === 1 && s % 2 === 0) {
      const l = this.lead[(bar % 2) * 16 + s];
      if (l >= 0) this.voice('triangle', this.note(chord + l, 2), t, beat * .45, .06, 4000, this.delay);
    }
    // drums
    if (this.menu) { if (s % 8 === 0 && bar % 2) this.drum('k', t, .5); if (s % 4 === 2) this.drum('h', t, .05); return; }
    if (s % 4 === 0) this.drum('k', t, .8);
    if (s === 4 || s === 12) this.drum('s', t, .35);
    if (s % 2 === 1 || I > 1.2) this.drum('h', t, .06 + (I > 1.2 ? .03 : 0));
    if (I > 1.2 && s === 14) this.drum('o', t, .08);
  }
}
export const music = new Music();
