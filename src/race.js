// A race session: builds the world, spawns cars, runs the simulation, drives
// cameras, HUDs, audio and produces results.
import * as THREE from 'three';
import { CARS, TRACKS, THEMES, DIFFICULTY, BOT_COLORS, PHYS, MAX_BOTS, botName, fuelRangeFor, trackDef, trackKey, HULL_REF_L, SKILL_CAR, SKILL_ID } from './config.js';
const SKILL_DEF = CARS.find(c => c.id === SKILL_CAR);
import { buildTrack } from './track.js';
import { buildWorld } from './world.js';
import { Car, collideCars } from './vehicle.js';
import { AIDriver } from './ai.js';
import { FX } from './fx.js';
import { ItemSystem } from './items.js';
import { HUD } from './hud.js';
import { EngineSound, sfx, music } from './audio.js';
import { readControls, keyPressed } from './input.js';
import { safeName, safeCar } from './net.js';
import { ghostify, buildCar } from './carModels.js';
import { recordLap, recordDrift, pushGhost } from './cloud.js';
import { clamp, wrapAngle, rnd, damp, ordinal, fmtTime, hashStr, smoothstep } from './utils.js';

const T = THREE;
const STEP = 1 / 120;

class ChaseCam {
  constructor() {
    this.cam = new T.PerspectiveCamera(68, 1, .3, 6000);
    this.mode = 0; this.pos = new T.Vector3(); this.look = new T.Vector3(); this.init = false; this.shake = 0; this.fov = 68;
  }
  update(dt, c, s) {
    const fx = Math.sin(c.h), fz = Math.cos(c.h);
    const cam = this.cam;
    if (s.orbit != null) {
      const a = s.orbit, R = s.orbitR || 11;
      const tp = new T.Vector3(c.x + Math.sin(a) * R, c.y + 3 + (s.orbitH || 0), c.z + Math.cos(a) * R);
      this.pos.lerp(tp, this.init ? Math.min(1, dt * 3) : 1); this.init = true;
      cam.position.copy(this.pos); cam.lookAt(c.x, c.y + 1, c.z);
      cam.fov = 55 + (this.extraFov || 0); cam.updateProjectionMatrix(); return;
    }
    const sp = c.sp, big = c.def.shape === 'monster' ? 1.35 : 1;
    let back, up, ahead, lookUp;
    if (this.mode === 0) { back = (7.2 + sp * .035) * big; up = 2.7 * big; ahead = 7; lookUp = 1.2 * big; }
    else if (this.mode === 1) { back = (11.5 + sp * .045) * big; up = 4.4 * big; ahead = 9; lookUp = 1.4 * big; }
    else { back = -.2; up = c.u.height * .7; ahead = 20; lookUp = c.u.height * .6; }
    if (s.look) { back = -back * .9 - 2; ahead = -12; }
    // velocity-biased heading so drifts show the car's angle
    let ch = c.h;
    if (this.mode < 2 && sp > 4 && !s.look) { const vh = Math.atan2(c.vx, c.vz); ch = c.h + clamp(wrapAngle(vh - c.h), -.5, .5) * .55; }
    this.camH = this.camH == null ? ch : this.camH + wrapAngle(ch - this.camH) * Math.min(1, dt * (this.mode === 2 ? 30 : 6));
    const hx = Math.sin(this.camH), hz = Math.cos(this.camH);
    const tp = new T.Vector3(c.x - hx * back, c.y + up, c.z - hz * back);
    if (this.mode === 2 || !this.init) this.pos.copy(tp); else {
      this.pos.x = damp(this.pos.x, tp.x, 9, dt); this.pos.z = damp(this.pos.z, tp.z, 9, dt); this.pos.y = damp(this.pos.y, tp.y, 6, dt);
    }
    this.init = true;
    cam.position.copy(this.pos);
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt * 2.2); const k = this.shake * this.shake * (s.shakeScale ?? 1);
      cam.position.x += (rnd() - .5) * k * 1.6; cam.position.y += (rnd() - .5) * k * 1.1; cam.position.z += (rnd() - .5) * k * 1.6;
    }
    const lx = c.x + (this.mode === 2 ? fx : hx) * ahead, lz = c.z + (this.mode === 2 ? fz : hz) * ahead;
    cam.lookAt(lx, c.y + lookUp, lz);
    if (this.mode === 2) cam.rotateZ(-(c.susR || 0) * 1.5);
    const boost = c.nitroOn || c.boostT > 0;
    const tf = 66 + clamp(sp * .26, 0, 26) + (boost ? 9 : 0) + (this.extraFov || 0);
    this.fov = damp(this.fov, tf, 4, dt);
    cam.fov = this.fov; cam.updateProjectionMatrix();
  }
}

export class Race {
  constructor(cfg, app) {
    this.cfg = cfg; this.app = app; this.mode = cfg.mode;
    this.renderer = app.renderer;
    this.diff = DIFFICULTY[cfg.diff ?? 1];
    this.laps = cfg.mode === 'trial' ? Infinity : cfg.mode === 'tutorial' ? 1 : cfg.laps;
    this.wear = !!cfg.wear && cfg.mode !== 'trial' && cfg.mode !== 'drift' && cfg.mode !== 'tutorial';
    this.time = 0; this.cd = 5.4; this.started = false; this.over = false; this.endT = 0; this.paused = false;
    this.elimOrder = []; this.drift = {}; this.events = [];
    this.statDelta = {};
    this.online = !!cfg.online; this.net = this.online ? app.net : null;
    this.build();
    if (this.online) this.setupNet();
  }

  build() {
    const cfg = this.cfg, def = trackDef(cfg.track, cfg.xl);
    // F1 mode: a plain road (no jump ramps, no forks with boost pads or drift zones)
    this.track = buildTrack(cfg.mode === 'f1' ? { ...def, jumps: [], forks: [] } : def);
    const settings = this.app.settings;
    this.world = buildWorld(this.track, { renderer: this.renderer, quality: settings.quality, weather: cfg.weather });
    this.scene = this.world.scene;
    const th = THEMES[def.theme];
    const dust = th.gravel ? [.62, .5, .36] : def.theme === 'arctic' ? [.95, .97, 1] : def.theme === 'canyon' ? [.8, .55, .38] : [.8, .8, .78];
    this.fx = new FX(this.scene, { quality: settings.quality, dust });
    // wearRate 1.4: roughly 15% of the tyres per lap, so they drop under 30% after about 4 laps
    this.env = { track: this.track, started: false, gripMul: this.world.gripMul, wear: this.wear, wearRate: 1, fuelRange: fuelRangeFor(this.track.L), lifeFactor: 1.4 * clamp(this.track.L / HULL_REF_L, .7, 5), f1: this.mode === 'f1', assist: settings.assist };
    if (this.mode === 'tutorial') { this.env.noDamage = true; this.tut = { k: 0, t: 0, steerT: 0, nitroT: 0, turbo: false, html: '' }; }

    // cars
    this.cars = []; this.humans = [];
    const nBots = cfg.mode === 'trial' || cfg.mode === 'drift' || cfg.mode === 'tutorial' ? 0 : clamp(cfg.bots | 0, 0, MAX_BOTS);
    const total = nBots + cfg.players.length;
    const humanSlots = [Math.min(nBots, cfg.cup ? Math.max(0, total - 3) : Math.min(5, nBots))];
    const botPool = CARS.map((_, i) => i).filter(i => !cfg.players.some(p => CARS[i].id === p.carId));
    for (let i = botPool.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [botPool[i], botPool[j]] = [botPool[j], botPool[i]]; }
    let bot = 0;
    if (cfg.online) this.buildNetCars();
    else for (let k = 0; k < total; k++) {
      const hi = humanSlots.indexOf(k);
      let car;
      if (hi >= 0) {
        const p = cfg.players[hi], d = CARS.find(c => c.id === p.carId);
        car = new Car(d, { name: p.name, color: p.color, stripe: p.stripe, skin: p.skin, upgrades: p.upgrades, player: hi, number: 1 + hi });
        if (cfg.skill) car.applySkill(SKILL_DEF);
        this.humans[hi] = car;
      } else {
        const ro = cfg.roster && cfg.roster[bot];
        const d = ro ? CARS.find(x => x.id === ro.carId) : CARS[botPool[bot % botPool.length]];
        const lvl = Math.min(3, (cfg.diff ?? 1));
        const up = { engine: lvl, tires: lvl, nitro: lvl, armor: lvl, aero: lvl };
        car = new Car(d, { name: ro ? ro.name : botName(bot), color: ro ? ro.color : BOT_COLORS[bot % BOT_COLORS.length], stripe: ro ? ro.stripe : ['#ffffff', '#ffd23f', '#111111', '#e7f4ff'][bot % 4], upgrades: up, ai: true, number: 2 + bot + 10 });
        if (cfg.skill) car.applySkill(SKILL_DEF);
        car.ai = new AIDriver(car, this.track, this.diff, .975 + rnd() * .05 + (bot === 0 ? .01 : 0));
        car.compound = car.nextCompound = AIDriver.compoundFor((this.laps === Infinity ? 3 : this.laps) * this.track.L / 1000);
        bot++;
      }
      const g = this.track.grid[k] || this.track.grid[this.track.grid.length - 1];
      car.place(this.track, g.i, nBots ? g.lat : 0);
      car.gridSlot = k;
      this.hookEvents(car);
      this.scene.add(car.mesh);
      this.cars.push(car);
    }
    this.order = [...this.cars];
    if (!cfg.skill) this.scaleBots();
    // items
    this.items = cfg.mode === 'items' ? new ItemSystem(this) : null;
    // ghost
    if (this.mode === 'trial') this.setupGhost();
    // cameras, HUD, audio
    this.views = this.humans.map((car, i) => {
      const cam = new ChaseCam(); cam.mode = settings.camera || 0;
      const hud = new HUD(this.app.hudRoot, this, car, { units: settings.units, wear: this.wear, items: !!this.items, mode: this.mode });
      const sh = car.def.shape, eng = new EngineSound(0, car.def.id === 'volt' ? 'electric' : sh === 'monster' || ['muscle', 'baja'].includes(car.def.id) ? 'big' : ['hatch', 'bug', 'retro', 'rally', 'kaze'].includes(car.def.id) ? 'four' : ['formula', 'hyper', 'proto', 'apex'].includes(car.def.id) ? 'scream' : 'v8');
      return { car, cam, hud, eng, intro: 0, lookBack: false };
    });
    // headlights for night races
    if (this.world.night) for (const v of this.views) {
      const sl = new T.SpotLight(0xfff2d0, 60, 90, .55, .5, 1.4); sl.position.set(0, 1.2, 1.5); sl.target.position.set(0, 0, 25);
      v.car.mesh.add(sl, sl.target);
    }
    this.resize();
    // music
    const seed = hashStr(TRACKS[cfg.track].id);
    music.play({ bpm: 112 + seed % 24, root: 40 + seed % 9, scale: ['minor', 'dorian', 'phrygian', 'minor'][seed % 4], prog: seed % 5, seed });
    this.world.setStartLights(0, false);
  }

  // ── online ──
  // Every peer builds the same grid from the host's list. Our own car is player 0; the host
  // also drives the AI bots; everything else is a remote car moved by network snapshots.
  buildNetCars() {
    const cfg = this.cfg, net = this.net;
    cfg.netCars.slice(0, 12).forEach((raw, k) => {
      const e = { ...safeCar(raw), id: String(raw.id), bot: !!raw.bot, name: safeName(raw.name) };
      const d = CARS.find(c => c.id === e.carId) || CARS[0];
      const mine = e.id === net.selfId;
      const car = new Car(d, { name: e.name, color: e.color, stripe: e.stripe, skin: e.skin, upgrades: e.upgrades, player: mine ? 0 : -1, ai: !!e.bot, number: k + 1 });
      car.netId = e.id; car.isHuman = !e.bot;
      if (cfg.skill) car.applySkill(SKILL_DEF);
      if (mine) this.humans[0] = car;
      else if (e.bot && net.isHost) car.ai = new AIDriver(car, this.track, this.diff, .975 + rnd() * .05);
      else car.remote = true;
      const g = this.track.grid[k] || this.track.grid[this.track.grid.length - 1];
      car.place(this.track, g.i, g.lat);
      car.gridSlot = k;
      this.hookEvents(car);
      this.scene.add(car.mesh);
      this.cars.push(car);
    });
    if (!this.humans[0]) throw new Error('This race does not include you.');
  }

  setupNet() {
    const net = this.net;
    this.goLocal = this.cfg.goAt - net.offset; // host clock → our clock
    this.cd = (this.goLocal - Date.now()) / 1000;
    this.netAcc = 0;
    this.byNet = new Map(this.cars.map(c => [c.netId, c]));
    const drop = (c, why) => {
      if (!c || c.eliminated) return;
      // they may have crossed the line in their last snapshot: keep that result
      const last = c.net && c.net.s;
      if (last && (last[9] & 8) && !c.finished) { c.finished = true; c.finishTime = last[17]; c.best = last[18] < 0 ? Infinity : last[18]; c.prog = 1e7 - c.finishTime; c.lap = last[13]; }
      if (c.finished) { c.netHidden = true; c.mesh.visible = false; return; } // keep their result
      c.eliminated = true; c.mesh.visible = false; c.finalPos = this.cars.length - this.elimOrder.length;
      this.elimOrder.push(c);
      if (why) this.views[0].hud.toast(`${c.name.toUpperCase()} ${why}`, 'bad');
    };
    this.netHandlers = {
      state: (d, peerId) => {
        if (d.r !== this.cfg.raceId) return;
        const now = performance.now(), ts = +d.ts || 0;
        if (!Array.isArray(d.c)) return;
        for (const s of d.c) {
          const c = this.byNet.get(s[0]);
          if (!c || !c.remote) continue;
          if (c.netId !== peerId && !(c.netId.startsWith('bot') && peerId === net.hostId)) continue; // only the owner may move a car
          // the same snapshot can arrive twice (direct and relayed by the host) or late: keep the newest
          let late = 0, w = 0;
          if (ts) {
            if (c.netTs && ts <= c.netTs) continue;
            // turn rate from the previous snapshot, so the guess between updates follows the bend
            const gap = c.netTs ? (ts - c.netTs) / 1000 : 0;
            if (gap > 0 && gap < .5 && c.net) w = clamp(wrapAngle(s[4] - c.net.s[4]) / gap, -4, 4);
            c.netTs = ts;
            // how much later than usual this one arrived (sender clock vs ours, minus the best seen):
            // a Wi-Fi hiccup makes packets late, and we extrapolate them further to make up for it
            const lat = Date.now() - ts;
            c.netMin = c.netMin == null ? lat : Math.min(lat, c.netMin + .02);
            late = Math.min(400, lat - c.netMin);
          }
          c.net = { s, t: now, late, w };
        }
      },
      event: (d, peerId) => {
        if (d.r !== this.cfg.raceId) return;
        if (d.t === 'quit') { drop(this.byNet.get(peerId), 'LEFT THE RACE'); return; }
        // power-ups: only accept events about a car the sender drives (the host drives the bots)
        if (this.items && ['box', 'use', 'oil', 'mhit'].includes(d.t)) {
          const c = d.t === 'box' || d.t === 'oil' || d.t === 'mhit' ? null : this.byNet.get(String(d.id));
          if (d.t === 'use' && (!c || !c.remote || !(c.netId === peerId || (c.netId.startsWith('bot') && peerId === net.hostId)))) return;
          this.items.onNet(d, c);
        }
      },
      // only the host link matters here: other players' cars get relayed by the host, and a
      // car with no fresh data shows its own "weak connection" note (see applyRemote)
      lost: peerId => {
        if (peerId === net.hostId && this.views[0]) this.views[0].hud.toast('CONNECTION TO HOST LOST · RECONNECTING…', 'bad');
      },
      left: (peerId, timedOut) => {
        drop(this.byNet.get(peerId), timedOut ? 'DISCONNECTED' : 'LEFT THE RACE');
        if (peerId === net.hostId) for (const c of this.cars) if (c.remote && c.netId.startsWith('bot')) drop(c);
      },
    };
    net.raceHandlers = this.netHandlers;
  }

  netUpdate(dt) {
    const now = performance.now();
    for (const c of this.cars) if (c.remote && !c.eliminated) this.applyRemote(c, dt, now);
    // stream our car (and, on the host, the bots) 20 times a second
    this.netAcc += dt;
    if (this.netAcc < .05) return;
    this.netAcc = 0;
    const r2 = v => Math.round(v * 100) / 100, r3 = v => Math.round(v * 1000) / 1000;
    const pack = c => [c.netId, r2(c.x), r2(c.y), r2(c.z), r3(c.h), r2(c.vx), r2(c.vy), r2(c.vz), r2(c.steer),
      (c.drifting ? 1 : 0) | (c.nitroOn ? 2 : 0) | (c.air ? 4 : 0) | (c.finished ? 8 : 0) | (c.offroad ? 16 : 0) | (c.ctl.brake > .1 ? 32 : 0),
      c.driftDir, c.driftLevel, r2(c.boostT), c.lap, c.li, r2(c.lt), r2(c.lat), r3(c.finishTime), c.best === Infinity ? -1 : r3(c.best),
      Math.round(c.hp), r2(c.inv), r2(c.dead), r2(c.af), r2(c.al), r2(c.slip), r2(c.ctl.throttle), r2(c.shieldT || 0)];
    const list = [pack(this.humans[0])];
    if (this.net.isHost) for (const c of this.cars) if (c.ai && !c.isHuman && !c.eliminated) list.push(pack(c));
    this.net.sendState({ r: this.cfg.raceId, ts: Date.now(), c: list });
  }

  // a snapshot's position extrapolated to now (perf-clock `now`), following its turn rate
  predictRemote(n, now) {
    const s = n.s, age = Math.min(.4, (now - n.t) / 1000 + (n.late || 0) / 1000), w = s[9] & 4 ? 0 : n.w || 0;
    let x = s[1], z = s[3];
    if (Math.abs(w) > .02) {
      const steps = Math.max(1, Math.ceil(age * 60)), st = age / steps, cs = Math.cos(w * st), sn = Math.sin(w * st);
      let vx = s[5], vz = s[7];
      for (let k = 0; k < steps; k++) { x += vx * st; z += vz * st; const nx = vx * cs + vz * sn; vz = -vx * sn + vz * cs; vx = nx; }
    } else { x += s[5] * age; z += s[7] * age; }
    return { x, y: s[2] + (s[9] & 4 ? s[6] * age : 0), z, h: s[4] + w * age };
  }

  // dead-reckon from the last snapshot, fading out corrections
  applyRemote(c, dt, now) {
    const n = c.net;
    if (!n) return;
    const s = n.s, stale = (now - n.t) / 1000;
    // a few seconds without news: say so once; only hide the car after a long silence
    if (stale > 2.5 && !c.netWarned && c.isHuman && !c.finished) { c.netWarned = true; this.views[0]?.hud.toast(`${c.name.toUpperCase()} · WEAK CONNECTION`, 'bad'); }
    else if (stale < .5) c.netWarned = false;
    const hidden = stale > 6;
    if (hidden !== !!c.netHidden) { c.netHidden = hidden; c.mesh.visible = !hidden; }
    if (hidden) return;
    // where the car is now: a snapshot moved on by the time since it was sent (sender clock), turning at
    // the rate it was turning so corners are followed, not cut. When a new snapshot arrives the jump
    // between the old and new guess is kept as an offset that fades out: the car never trails its
    // target (easing the position itself drew every rival ~3.5 m behind at speed).
    const t = this.predictRemote(n, now);
    if (!c.netInit) { c.netInit = true; c.netPrev = n; c.nox = c.noy = c.noz = c.noh = 0; }
    else if (n !== c.netPrev) {
      const p = this.predictRemote(c.netPrev, now);
      c.nox += p.x - t.x; c.noy += p.y - t.y; c.noz += p.z - t.z; c.noh += wrapAngle(p.h - t.h);
      c.netPrev = n;
      if (Math.hypot(c.nox, c.noz) > 12) c.nox = c.noy = c.noz = c.noh = 0; // too far off (a reset): jump there
    }
    const d = Math.exp(-dt * 10); c.nox *= d; c.noy *= d; c.noz *= d; c.noh *= d;
    c.x = t.x + c.nox; c.y = t.y + c.noy; c.z = t.z + c.noz; c.h = t.h + c.noh;
    c.vx = s[5]; c.vy = s[6]; c.vz = s[7]; c.sp = Math.hypot(c.vx, c.vz);
    c.vf = c.vx * Math.sin(c.h) + c.vz * Math.cos(c.h); c.vl = -c.vx * Math.cos(c.h) + c.vz * Math.sin(c.h);
    c.steer = s[8];
    const f = s[9];
    c.drifting = !!(f & 1); c.nitroOn = !!(f & 2); c.air = !!(f & 4); c.offroad = !!(f & 16);
    c.ctl.brake = f & 32 ? 1 : 0; c.ctl.throttle = s[25];
    c.driftDir = s[10]; c.driftLevel = s[11]; c.boostT = s[12];
    c.lap = s[13]; c.li = s[14]; c.lt = s[15]; c.lat = s[16];
    c.best = s[18] < 0 ? Infinity : s[18];
    c.hp = s[19]; c.inv = s[20];
    if (s[21] > 0 && !(c.dead > 0)) this.fx.explosion(c.x, c.y, c.z, new T.Color(c.color).getHex());
    c.dead = s[21]; c.af = s[22]; c.al = s[23]; c.slip = s[24]; c.shieldT = +s[26] || 0;
    if (f & 8 && !c.finished) {
      c.finished = true; c.finishTime = s[17];
      c.prog = 1e7 - c.finishTime;
      const pos = this.cars.filter(o => o.finished && o.finishTime <= c.finishTime).length;
      c.finalPos = pos;
      if (c.isHuman) this.views[0].hud.toast(`${c.name.toUpperCase()} FINISHED ${ordinal(pos)}`, '');
    }
  }

  hookEvents(car) {
    car.onWall = (c, imp, n) => {
      const px = c.x - c.def.wd * .5 * Math.sign(n) * this.track.rx[c.li], pz = c.z - c.def.wd * .5 * Math.sign(n) * this.track.rz[c.li];
      if (imp > 2) this.fx.sparks(px, c.y + .5, pz, Math.min(30, imp * 2), 6 + imp * .3);
      if (c.player >= 0) { const v = this.views[c.player]; if (imp > 4) { v.cam.shake = Math.max(v.cam.shake, clamp(imp / 22, 0, 1)); sfx.crash(clamp(imp / 25, 0, 1)); } else if (imp > 1.2) sfx.scrape(imp / 6); }
      if (this.mode === 'drift' && imp > 3) this.driftFail(c);
    };
    car.onLand = (c, imp, airT) => {
      if (imp > 6) this.fx.dustBurst(c.x, c.y, c.z, 10 + imp);
      if (c.player >= 0) {
        if (imp > 5) sfx.land(clamp(imp / 25, 0, 1));
        const v = this.views[c.player]; v.cam.shake = Math.max(v.cam.shake, clamp(imp / 30, 0, .8));
        if (airT > .6) this.notify(c, `AIR TIME ${airT.toFixed(1)}s  +NITRO`, 'good');
        if (airT > 1.2) this.app.achieve('air');
        if (airT > .5 && this.track.env[c.li] > 0) this.app.achieve('shortcut');
      }
    };
    car.onFuelOut = (c, what) => {
      if (c.player < 0) return;
      if (what === 'out') { this.notify(c, 'OUT OF FUEL!', 'bad'); sfx.sputter(); }
      else this.notify(c, 'RESERVE TANK · PIT FOR FUEL', 'good');
    };
    car.onPad = c => { if (c.player >= 0) { sfx.boost(1); const v = this.views[c.player]; v.cam.shake = Math.max(v.cam.shake, .15); } };
    car.onDriftLevel = (c, lvl) => { if (c.player >= 0) sfx.driftTick(lvl); };
    car.onMiniTurbo = (c, lvl) => {
      if (c.player >= 0 && this.tut) this.tut.turbo = true;
      if (c.player >= 0) { sfx.boost(lvl); if (lvl >= 3) this.app.achieve('drift3'); this.notify(c, ['', 'MINI TURBO', 'SUPER TURBO', 'ULTRA TURBO'][lvl], 'boost'); }
      if (this.mode === 'drift') this.driftBank(c);
    };
    car.onDriftStart = c => { if (this.mode === 'drift') { const d = this.drift[c.player] ||= { total: 0, cur: 0, combo: 1, lastEnd: -9, lap: 0 }; d.cur = 0; if (this.time - d.lastEnd > 2.5) d.combo = 1; } };
  }

  setupGhost() {
    const key = this.trackKey();
    const g = this.app.profile.ghosts[key];
    this.ghostRef = g || null;
    this.ghostRec = []; this.ghostBest = g ? g.f : null;
    if (g) {
      const d = CARS.find(c => c.id === g.car) || CARS[0];
      const m = ghostify(buildCar(d, g.c || d.c, g.s || d.s));
      this.scene.add(m); this.ghostCar = { mesh: m };
    }
  }
  trackKey() { return trackKey(TRACKS[this.cfg.track], this.cfg.xl); }

  ghostDelta(c) {
    if (!this.ghostBest || c.lap < 1) return null;
    const s = (c.li + c.lt) * this.track.step, f = this.ghostBest, n = f.length / 5;
    let lo = 0, hi = n - 1;
    if (f[hi * 5 + 4] < s) return null;
    while (lo < hi) { const m = (lo + hi) >> 1; if (f[m * 5 + 4] < s) lo = m + 1; else hi = m; }
    return (this.time - c.lapStart) - lo / 20;
  }

  // Rivals are scaled to the best car in the room: every bot gets the engine, top speed, grip and downforce of the strongest
  // human car (upgrades included), so a stock car is never out-driven by a tuned one. Easy / Normal / Hard then differ only in
  // how well the bots drive (their pace); Insane also gives them a 4-9 % stronger car than the best human one.
  scaleBots() {
    const hs = this.cars.filter(c => !c.isAI && !c.ghost);
    if (!hs.length) return;
    const rate = c => c.pw * c.vmax * c.grip * (1 + c.ds * 40), insane = this.diff.id === 'insane';
    const best = hs.reduce((a, b) => rate(b) > rate(a) ? b : a);
    let k = 0;
    for (const c of this.cars) {
      if (!c.ai) continue;
      const m = insane ? 1.04 + .05 * (k++ === 0 ? 1 : rnd()) : 1;
      c.pw = best.pw * m; c.vmax = best.vmax * m; c.grip = best.grip * (1 + (m - 1) * .6); c.ds = best.ds * m;
      c.nitroPower = insane ? Math.max(c.nitroPower, best.nitroPower * 1.1) : best.nitroPower; c.wear = insane ? Math.min(c.wear, .7) : best.wear;
      c.ai.rebuild();
    }
  }
  // Rivals never give up: a bot that is behind a human gets a catch-up boost that grows with the gap (up to diff.chase, on top speed,
  // acceleration and grip), plus a small extra push (diff.press) once it is within ~60 m behind or ~30 m ahead of the human, so it
  // sits on the player's tail and passes when the player slips. Harder modes chase harder.
  chaseOf(c) {
    const d = this.diff; if (!d.chase || c.inPit || c.dead > 0) return 1;
    let g = Infinity, near = 1e9;
    for (const h of this.online ? this.cars.filter(o => o.isHuman) : this.humans) {
      if (h.finished || h.eliminated || h.dead > 0) continue;
      const gp = h.prog - c.prog;
      if (gp > 0 && gp < g) g = gp;
      if (Math.abs(gp) < Math.abs(near)) near = gp;
    }
    let m = 1;
    if (isFinite(g)) m += d.chase * smoothstep(0, 1, g / 260);
    if (near > 0 && near < 60) m += d.press * (1 - near / 60); else if (near <= 0 && near > -30) m += d.press * (1 + near / 30);
    return m;
  }
  rubber(c) {
    c.chase = this.chaseOf(c);
    const r = this.diff.rubber; if (!r || !this.humans.length) return c.chase;
    let lead = null; for (const h of this.online ? this.cars.filter(o => o.isHuman && !o.eliminated) : this.humans) if (!lead || h.prog > lead.prog) lead = h;
    const gap = c.prog - lead.prog;
    // insane rivals never ease off when they lead and chase hard when they are behind
    if (this.diff.id === 'insane') return (gap < 0 ? 1 + clamp(-gap / 220, 0, 1) * .03 : 1) * c.chase;
    return (1 - clamp(gap / 250, -1, 1) * r) * c.chase;
  }
  near(p) { return this.humans.some(h => Math.hypot(h.x - p.x, h.z - p.z) < 70); }
  distToPlayer(p) { return Math.min(...this.humans.map(h => Math.hypot(h.x - p.x, h.z - p.z))); }
  engineOf(c) { const v = this.views[c.player]; return v ? v.eng : null; }
  activeCount() { return this.cars.filter(c => !c.eliminated).length; }
  stat(k) { this.statDelta[k] = (this.statDelta[k] || 0) + 1; }
  notify(c, text, kind) { if (c.player >= 0 && this.views[c.player]) this.views[c.player].hud.toast(text, kind); }

  // ── simulation ──
  update(dt) {
    if (this.paused) return;
    // countdown & intro
    if (!this.started) {
      const prev = this.cd; this.cd = this.online ? (this.goLocal - Date.now()) / 1000 : this.cd - dt;
      const lights = this.cd <= 3.0 ? clamp(Math.floor((3.0 - this.cd) / .6) + 1, 0, 5) : 0;
      const prevLights = prev <= 3.0 ? clamp(Math.floor((3.0 - prev) / .6) + 1, 0, 5) : 0;
      if (lights !== prevLights && lights > 0) { this.world.setStartLights(lights, false); sfx.count(); }
      for (const v of this.views) {
        v.hud.startLights(lights, this.cd <= 3.6);
      }
      // launch control: rev in the last moment for a perfect start
      for (const h of this.humans) {
        const ctl = readControls(h.player);
        h.ctl.throttle = ctl.throttle;
        if (ctl.throttle > .5) { if (h.launchHold == null) h.launchHold = this.cd; } else h.launchHold = null;
      }
      if (this.cd <= 0) this.go();
    } else this.time = this.online ? Math.max(this.time, (Date.now() - this.goLocal) / 1000) : this.time + dt;

    // inputs
    for (const v of this.views) {
      const c = v.car;
      let ctl = this.inputBlocked ? { steer: 0, throttle: 0, brake: 0, drift: 0, nitro: 0, item: 0, camera: 0, reset: 0, look: 0, map: 0 } : readControls(c.player);
      if (ctl.map) this.toggleMap(v);
      if (this.wear && !this.inputBlocked) ['Digit1', 'Digit2', 'Digit3'].forEach((k, n) => { if (keyPressed(k)) c.nextCompound = 'SMH'[n]; });
      v.lookBack = !!ctl.look; v.ctl = ctl;
      if (ctl.camera) v.cam.mode = (v.cam.mode + 1) % 3;
      if (!this.started) { c.ctl.steer = ctl.steer; c.ctl.analog = ctl.analog; continue; }
      if (c.finished || c.eliminated) continue;
      if (c.launchPenalty > 0) { c.launchPenalty -= dt; ctl.throttle = 0; }
      Object.assign(c.ctl, ctl);
      if (ctl.item && c.item && this.items) this.items.use(c);
      if (ctl.reset && c.dead <= 0 && !(c.resetCD > 0)) { c.resetCD = 1.5; c.respawnAt(this.track, c.li); c.inv = 1.2; }
    }
    for (const c of this.cars) if (c.ai && !c.eliminated) c.ai.update(dt, this);

    // physics substeps
    this.acc = Math.min((this.acc || 0) + dt, .1);
    while (this.acc >= STEP) {
      this.acc -= STEP;
      for (const c of this.cars) if (!c.eliminated && !c.remote) { c.ipx = c.x; c.ipy = c.y; c.ipz = c.z; c.iph = c.h; c.step(STEP, this.env); }
      collideCars(this.cars.filter(c => !c.eliminated && !c.netHidden), this.env, (a, b, imp, x, z) => this.onCarHit(a, b, imp, x, z));
    }
    if (this.online) this.netUpdate(dt);

    // timers & per-car race logic
    for (const c of this.cars) {
      if (c.eliminated) continue;
      if (c.remote) { c.prog = c.finished ? 1e7 - c.finishTime : c.lap * this.track.L + (c.li + c.lt) * this.track.step; continue; }
      for (const k of ['boostT', 'spinT', 'shieldT', 'slowT', 'inv', 'resetCD']) if (c[k] > 0) c[k] = Math.max(0, c[k] - dt);
      if (c.dead > 0) { c.dead -= dt; if (c.dead <= 0) { c.respawnAt(this.track, c.li); if (this.mode === 'trial') c.hp = PHYS.MAX_HP; } continue; }
      if (c.hp <= 0) { this.wreck(c); continue; }
      // laps: a lap only counts when the car went through all four quarters of the track
      c.cp = (c.cp || 0) | 1 << Math.min(3, Math.floor(c.li * 4 / this.track.N));
      if (c.crossedLine === 1) this.lapDone(c);
      else if (c.crossedLine === -1) { c.lap--; c.cp = 0; }
      c.crossedLine = 0;
      c.prog = c.finished ? 1e7 - c.finishTime : c.lap * this.track.L + (c.li + c.lt) * this.track.step;
      // wrong way
      const facing = Math.cos(c.h - this.track.hd[c.li]) * (c.vf >= 0 ? 1 : -1);
      if (this.started && facing < -.2 && c.sp > 3) c.wrongT = (c.wrongT || 0) + dt; else c.wrongT = Math.max(0, (c.wrongT || 0) - dt * 2);
      c.wrongWay = c.wrongT > 1.2;
      // pit boxes (every mode): the hull is repaired and the tank filled; tyres are only changed when they are
      // under PHYS.TYRE_PIT_BELOW %; plus a quarter of nitro per stop. The targets are fixed when the car stops in the box.
      if (c.inBox && !c.finished && c.dead <= 0 && c.sp < PHYS.PIT_BOX_SPEED + 2) {
        if (!c.pitGoal) {
          const from = { hp: c.hp, fuel: c.fuel, tire: c.tire };
          // the compound you last clicked goes on: a different one always means fresh tyres, the same one only when worn
          const swap = this.wear && c.nextCompound !== c.compound;
          c.pitGoal = { from, hp: PHYS.MAX_HP, fuel: this.wear ? 100 : c.fuel, tire: this.wear && (swap || c.tire < PHYS.TYRE_PIT_BELOW) ? 100 : c.tire, compound: swap ? c.nextCompound : null, done: false };
          if (swap) c.compound = c.nextCompound;
        }
        const G = c.pitGoal, step = dt * 60;
        c.fuel = Math.min(G.fuel, c.fuel + step); c.tire = Math.min(G.tire, c.tire + step); c.hp = Math.min(G.hp, c.hp + step);
        if (c.fuel > 0) c.fuelOut = null;
        const part = k => G[k] - G.from[k] < .5 ? 1 : (c[k] - G.from[k]) / (G[k] - G.from[k]);
        c.pitProg = Math.min(part('hp'), part('fuel'), part('tire'));
        if (!c.pitNitro) { c.pitNitro = true; c.nitro = Math.min(1, (c.nitro || 0) + .25); }
        if (!G.done && c.pitProg >= 1) { G.done = true; if (c.player >= 0) { this.notify(c, 'SERVICE COMPLETE · GO!', 'good'); sfx.boost?.(1); } }
      } else if (!c.inPit && this.track.pitBlend[c.li] === 0) { c.pitNitro = false; c.pitGoal = null; }
      // slipstream: a car 4-26 m ahead in our wake
      c.drafting = false;
      if (this.started && c.sp > 25) {
        const fx = Math.sin(c.h), fz = Math.cos(c.h);
        for (const o of this.cars) {
          if (o === c || o.dead > 0 || o.eliminated || o.ghost) continue;
          const dx = o.x - c.x, dz = o.z - c.z, along = dx * fx + dz * fz, side = Math.abs(dx * fz - dz * fx);
          if (along > 4 && along < 26 && side < 2.6) { c.drafting = true; break; }
        }
        if (c.drafting) { c.draftT += dt; c.nitro = Math.min(1, c.nitro + dt * .09); if (c.player >= 0 && c.draftT > 1 && !c.draftNotified) { c.draftNotified = true; this.notify(c, 'SLIPSTREAM', 'boost'); } }
        else { c.draftT = 0; c.draftNotified = false; }
      }
      // drift scoring
      if (this.mode === 'drift' && c.player >= 0 && c.drifting) {
        const d = this.drift[c.player] ||= { total: 0, cur: 0, combo: 1, lastEnd: -9, lap: 0 };
        const ang = Math.abs(Math.atan2(c.vl, Math.max(1, c.vf)));
        d.cur += dt * c.sp * (8 + ang * 40) * (1 + c.driftLevel * .25);
      }
      if (this.mode === 'drift' && c.player >= 0 && !c.drifting && (this.drift[c.player] || {}).cur > 0) this.driftBank(c);
    }
    // positions
    const prevOrder = this.order;
    this.order = this.cars.filter(c => !c.eliminated).sort((a, b) => b.prog - a.prog).concat(this.elimOrder.slice().reverse());
    if (this.started) for (const h of this.humans) {
      const a = prevOrder.indexOf(h), b = this.order.indexOf(h);
      if (b < a && !h.finished && this.time > 3) { this.notify(h, b === 0 ? 'TAKE THE LEAD!' : 'OVERTAKE  P' + (b + 1), 'good'); sfx.overtake(); }
      if (h.lap === 1 && h.lastAfterLap1 == null && h.li > 10) h.lastAfterLap1 = b === this.order.length - 1;
    }

    // items, ghost, fx, world
    if (this.items) this.items.update(dt);
    if (this.mode === 'trial') this.updateGhost(dt);
    if (this.tut) this.updateTutorial(dt);
    // draw each car between its last two physics steps (the physics runs at a fixed 120 Hz, the screen
    // at whatever rate it has: without this a 144 Hz screen gets one step on some frames and none on
    // others, a faint stutter). The true state is put back after the cameras and world are updated.
    const ia = this.acc / STEP, lerped = [];
    for (const c of this.cars) {
      if (c.remote || c.eliminated || c.ipx == null || Math.abs(c.x - c.ipx) + Math.abs(c.z - c.ipz) > 5) continue; // a reset: don't slide
      lerped.push(c, c.x, c.y, c.z, c.h);
      c.x = c.ipx + (c.x - c.ipx) * ia; c.y = c.ipy + (c.y - c.ipy) * ia; c.z = c.ipz + (c.z - c.ipz) * ia; c.h = c.iph + wrapAngle(c.h - c.iph) * ia;
    }
    for (const c of this.cars) { if (!c.eliminated && !c.netHidden) { c.syncMesh(dt, this.time + this.cd, this.track); this.fx.carFx(c, dt, this.track); } }
    this.carDetail();
    this.fx.update(dt);

    // cameras / audio / hud
    for (const v of this.views) {
      const c = v.car;
      const s = { look: v.lookBack, shakeScale: this.app.settings.shake };
      if (!this.started && this.cd > 3.1) { const k = clamp((5.4 - this.cd) / 2.3, 0, 1); s.orbit = Math.PI * .9 - k * Math.PI * 1.05 + c.h; s.orbitR = 14 - k * 5; s.orbitH = 3 - k * 2; }
      const watch = this.spectate(v);
      if ((c.finished || c.eliminated) && this.mode !== 'trial' && !watch) { v.orbitA = (v.orbitA ?? c.h + Math.PI) + dt * .35; s.orbit = v.orbitA; s.orbitR = 12; s.orbitH = 1.5; }
      v.cam.update(dt, watch || c, s);
      const boosting = c.nitroOn || c.boostT > 0;
      if (c.dead > 0 || c.eliminated) v.eng.silence();
      else v.eng.update(c.sp, c.vmax, c.fuelOut ? 0 : c.ctl.throttle, c.slip * (c.air ? 0 : 1), boosting, dt, c.air || !this.started);
      v.hud.update(dt);
    }
    this.world.update(this.time + (5.4 - this.cd), dt, this.views[0].cam.cam);
    const p0 = this.views[0].watch || this.humans[0]; this.world.focus(p0.x, p0.y, p0.z, p0.h);
    for (let k = 0; k < lerped.length; k += 5) { const c = lerped[k]; c.x = lerped[k + 1]; c.y = lerped[k + 2]; c.z = lerped[k + 3]; c.h = lerped[k + 4]; }

    // end conditions
    if (!this.over) {
      let humansDone = this.humans.every(h => h.finished || h.eliminated);
      if (this.online && humansDone) {
        // wait for the other players (up to 45 s after we cross the line)
        const me = this.humans[0], othersDone = this.cars.every(c => !c.remote || !c.isHuman || c.finished || c.eliminated);
        humansDone = othersDone || (me.finished && this.time - me.finishTime > 90);
        if (!humansDone && me.finished && !this.waitNote) { this.waitNote = true; this.views[0].hud.toast('WAITING FOR THE OTHER DRIVERS…', ''); }
      }
      if (humansDone) { this.over = true; this.endT = 3.8; }
    } else {
      this.endT -= dt;
      if (this.endT <= 0 && !this.resultsShown) { this.resultsShown = true; this.app.onRaceEnd(this.results()); }
    }
    music.setIntensity(this.humans.some(h => this.laps !== Infinity && h.lap === this.laps) ? 1.5 : 1);
  }

  // distant cars: no real shadow past ~45 m (the soft blob under them stays) and no wheel insides
  // (rim, barrel, brake disc, caliper: about 16 pieces a car) past ~60 m, where they are a few pixels
  carDetail() {
    const cp = this.views[0].cam.cam.position;
    for (const c of this.cars) {
      if (c.eliminated) continue;
      if (!c.lod) {
        const u = c.mesh.userData, casters = [];
        c.mesh.traverse(o => { if (o.isMesh && o.castShadow) casters.push(o); });
        c.lod = { casters, inner: u.wheels.flatMap(w => [...w.children.slice(1), w.parent.children[0]]), shadow: true, near: true };
      }
      const d = c.player >= 0 ? 0 : Math.hypot(c.x - cp.x, c.y - cp.y, c.z - cp.z), L = c.lod;
      const shadow = L.shadow ? d < 50 : d < 40, near = L.near ? d < 65 : d < 55; // a little slack so they don't flicker at the edge
      if (shadow !== L.shadow) { L.shadow = shadow; for (const o of L.casters) o.castShadow = shadow; }
      if (near !== L.near) { L.near = near; for (const o of L.inner) o.visible = near; }
    }
  }

  toggleMap(v, open = !v.mapOpen) { v.mapOpen = open; v.hud.setMap(open); }

  // online: once we're out (finished or eliminated), follow a player who is still racing.
  // ← / → (or the on-screen arrows) switch between them.
  spectate(v) {
    const c = v.car;
    const cand = this.online && (c.finished || c.eliminated) ? this.cars.filter(o => o.remote && o.isHuman && !o.finished && !o.eliminated && !o.netHidden) : [];
    if (!cand.length) { v.watch = null; if (v.specEl) v.specEl.style.display = 'none'; return null; }
    let w = cand.includes(v.watch) ? v.watch : cand[0];
    const st = v.ctl ? Math.sign(Math.round(v.ctl.steer || 0)) : 0;
    let step = v.specStep || 0; v.specStep = 0;
    if (st && st !== v.specDir) step = st;
    v.specDir = st;
    if (step && cand.length > 1) w = cand[(cand.indexOf(w) + step + cand.length) % cand.length];
    if (w !== v.watch) { v.watch = w; v.cam.init = false; }
    if (!v.specEl) {
      const el = v.specEl = document.createElement('div'); el.className = 'h-spec';
      el.innerHTML = '<button data-d="-1">‹</button><div><small>WATCHING</small><b></b></div><button data-d="1">›</button>';
      el.addEventListener('pointerdown', e => { const b = e.target.closest('button'); if (b) { v.specStep = +b.dataset.d; e.preventDefault(); } });
      v.hud.el.appendChild(el);
    }
    v.specEl.style.display = '';
    v.specEl.classList.toggle('one', cand.length < 2);
    const pos = this.order.indexOf(w) + 1, name = w.name.toUpperCase() + (pos ? '  ·  P' + pos : '');
    const b = v.specEl.querySelector('b'); if (b.textContent !== name) b.textContent = name;
    return w;
  }

  // guided first lap: one instruction at a time, each cleared by doing it
  updateTutorial(dt) {
    const s = this.tut, c = this.humans[0], T = this.track;
    if (!this.started || c.finished) return;
    s.t += dt;
    if (Math.abs(c.ctl.steer) > .4 && c.sp > 8) s.steerT += dt;
    if (c.nitroOn) s.nitroT += dt;
    const forkAhead = T.forks.some(f => { const d = ((f.a - c.li + T.N) % T.N) * T.step; return d < 320 || T.env[c.li] > 0; });
    const K = (k, pad) => `<kbd>${k}</kbd>` + (pad ? `<em>pad: ${pad}</em>` : '');
    const STEPS = [
      { t: 'Accelerate', d: `Hold ${K('W')} or ${K('↑', 'RT')}`, ok: () => c.sp > 20 },
      { t: 'Steer', d: `Use ${K('A')}${K('D')} or ${K('←')}${K('→', 'left stick')} and follow the road`, ok: () => s.steerT > 1.4 },
      { t: 'Brake', d: `Tap ${K('S')} or ${K('↓', 'LT')} before tight corners. Lift early, accelerate out`, ok: () => c.ctl.brake > .5 && c.sp > 10 },
      { t: 'Drift for a turbo', d: `Hold ${K('SPACE', 'A')} while turning. Keep sliding until the sparks turn blue, orange or purple, then release`, ok: () => s.turbo },
      { t: 'Nitro', d: `Press ${K('SHIFT', 'X / RB')} on straights. Drifts, jumps and slipstreams refill it`, ok: () => s.nitroT > .5 },
      { t: 'Choose a route', d: 'The road splits ahead. Both routes count: one is shorter or has a jump, the other is safer. Pick one!', ok: () => T.env[c.li] > .6, skip: () => !forkAhead && s.t > 6 },
      { t: 'Reset & camera', d: `Stuck or spun round? Press ${K('R', 'BACK')} to reset. ${K('C', 'Y')} changes camera, ${K('B')} looks back`, ok: () => s.t > 7 },
      { t: 'Finish the lap', d: 'Bring it home across the line. You are ready to race!', ok: () => false },
    ];
    let st = STEPS[s.k];
    if (st && (st.ok() || (st.skip && st.skip()))) {
      if (s.k < STEPS.length - 1) { sfx.lap(); this.notify(c, '✔ ' + st.t.toUpperCase(), 'good'); }
      s.k = Math.min(STEPS.length - 1, s.k + 1); s.t = 0; st = STEPS[s.k];
    }
    s.html = `<div class="cstep">STEP ${s.k + 1} / ${STEPS.length}</div><b>${st.t}</b><p>${st.d}</p><div class="cbar">${STEPS.map((_, i) => `<i class="${i < s.k ? 'done' : i === s.k ? 'cur' : ''}"></i>`).join('')}</div>`;
  }

  go() {
    this.started = true; this.env.started = true; this.cd = 0;
    this.world.setStartLights(5, true); sfx.go();
    for (const v of this.views) { v.hud.startLights('go', true); v.hud.countdown('GO!', 'go'); setTimeout(() => { v.hud.countdown(''); v.hud.startLights(0, false); }, 1100); }
    for (const h of this.humans) {
      if (h.launchHold != null && h.launchHold < .45) { h.boostT = 1.3; h.boostKind = 'launch'; this.notify(h, 'PERFECT START!', 'boost'); sfx.boost(2); }
      else if (h.launchHold != null && h.launchHold > 1.6) { h.launchPenalty = .7; this.notify(h, 'WHEELSPIN!', 'bad'); }
    }
    for (const c of this.cars) if (c.ai && rnd() < this.diff.aggression * .35) c.boostT = .9;
  }

  lapDone(c) {
    const valid = c.cp === 15; c.cp = 1;
    if (c.lap >= 1 && valid) {
      const t = this.time - c.lapStart;
      c.last = t;
      const isBest = t < c.best; c.best = Math.min(c.best, t);
      // records count from every mode (tutorial excepted) for the profile's driver (P1)
      if (c.player === 0 && this.mode !== 'tutorial' && this.mode !== 'drift' && t > this.track.L / 200) {
        const p0 = this.cfg.players[0];
        if (recordLap(this.trackKey(), t, { id: this.cfg.skill ? SKILL_ID : p0.carId, c: p0.color })) { this.newRecord = true; this.app.save(); this.notify(c, 'NEW TRACK RECORD  ' + fmtTime(t), 'gold'); sfx.bestLap(); }
        else if (isBest && c.lap > 1) this.notify(c, 'FASTEST LAP  ' + fmtTime(t), 'good');
      } else if (c.player >= 0 && isBest && c.lap > 1) this.notify(c, 'FASTEST LAP  ' + fmtTime(t), 'good');
      if (c.player >= 0 && this.mode === 'trial') this.ghostLap(c, t);
      // drift attack: the score banked during this lap is the lap score
      if (c.player >= 0 && this.mode === 'drift') {
        const d = this.drift[c.player] ||= { total: 0, cur: 0, combo: 1, lastEnd: -9, lap: 0 };
        const ls = Math.round(d.lap || 0); d.lap = 0;
        d.bestLap = Math.max(d.bestLap || 0, ls);
        if (ls > 0) this.notify(c, 'LAP SCORE  ' + ls.toLocaleString('en-US'), 'good');
        if (c.player === 0 && ls > 0) { const p0 = this.cfg.players[0]; if (recordDrift(this.trackKey(), ls, { id: this.cfg.skill ? SKILL_ID : p0.carId, c: p0.color })) { this.newRecord = true; this.app.save(); this.notify(c, 'NEW DRIFT RECORD', 'gold'); } }
      }
    } else if (c.lap >= 1 && c.player >= 0) {
      this.notify(c, 'LAP NOT COUNTED', 'bad');
      if (this.mode === 'drift' && this.drift[c.player]) this.drift[c.player].lap = 0;
      if (this.mode === 'trial') this.ghostRec = [];
    }
    // time trial: every lap starts with a fresh car (nitro carries over)
    if (this.mode === 'trial' && c.lap >= 1) { c.hp = PHYS.MAX_HP; }
    c.lap++; c.lapStart = this.time;
    if (c.lap > this.laps) { this.finishCar(c); return; }
    if (c.player >= 0 && this.laps !== Infinity) {
      const v = this.views[c.player];
      if (c.lap === this.laps && this.laps > 1) { v.hud.banner('FINAL LAP', '', 2); sfx.finalLap(); }
      else if (c.lap > 1) { v.hud.banner('LAP ' + c.lap, '/ ' + this.laps, 1.4); sfx.lap(); }
    }
  }

  finishCar(c) {
    if (c.finished) return;
    c.finished = true; c.finishTime = this.time;
    c.finalPos = this.order.indexOf(c) + 1;
    if (c.player >= 0) {
      const v = this.views[c.player];
      const pos = this.mode === 'trial' || this.mode === 'tutorial' ? null : c.finalPos;
      if (this.tut) this.tut.html = '';
      v.hud.banner(pos ? (pos === 1 ? 'YOU WIN!' : ordinal(pos) + ' PLACE') : this.mode === 'tutorial' ? 'TUTORIAL COMPLETE' : 'SESSION COMPLETE', this.mode === 'drift' ? 'Score ' + Math.round((this.drift[c.player] || {}).total || 0) : 'Best lap ' + fmtTime(c.best), 5);
      sfx.finish(pos === 1);
      // autopilot for the cool-down lap
      c.ai = new AIDriver(c, this.track, { pace: .75, aggression: 0, rubber: 0 }, 1);
    }
  }

  wreck(c) {
    c.dead = 2.4; c.hp = 0; c.drifting = false; c.mesh.visible = false;
    this.fx.explosion(c.x, c.y, c.z, new T.Color(c.color).getHex());
    const d = this.distToPlayer(c);
    if (d < 160) sfx.boom(d);
    for (const v of this.views) { const dd = Math.hypot(v.car.x - c.x, v.car.z - c.z); v.cam.shake = Math.max(v.cam.shake, v.car === c ? 1 : clamp(1 - dd / 80, 0, .7)); if (v.car === c) v.hud.flash(.9); }
    c.vx = c.vz = 0; c.hp = 0;
    if (c.player >= 0) this.notify(c, 'WRECKED!', 'bad');
  }

  onCarHit(a, b, imp, x, z) {
    if (imp > 3) this.fx.sparks(x, (a.y + b.y) / 2 + .6, z, Math.min(26, imp * 2), 7);
    for (const c of [a, b]) if (c.player >= 0) {
      const v = this.views[c.player]; v.cam.shake = Math.max(v.cam.shake, clamp(imp / 20, 0, .8));
      if (imp > 3) sfx.crash(clamp(imp / 20, 0, 1));
      if (this.mode === 'drift' && imp > 3) this.driftFail(c);
    }
  }

  driftBank(c) {
    const d = this.drift[c.player]; if (!d || d.cur <= 0) return;
    const pts = d.cur * d.combo;
    d.total += pts; d.lap = (d.lap || 0) + pts; d.lastEnd = this.time;
    this.notify(c, `+${Math.round(pts).toLocaleString()}  DRIFT`, 'gold');
    d.combo = Math.min(5, d.combo + .5); d.cur = 0;
    if (d.total >= 50000) this.app.achieve('drift50k');
  }
  driftFail(c) {
    const d = this.drift[c.player]; if (!d) return;
    if (d.cur > 50) this.notify(c, 'DRIFT LOST', 'bad');
    d.cur = 0; d.combo = 1;
  }

  // ghost (time trial)
  updateGhost(dt) {
    const c = this.humans[0];
    if (c.lap >= 1) {
      this.ghostAcc = (this.ghostAcc || 0) + dt;
      while (this.ghostAcc >= .05) { this.ghostAcc -= .05; this.ghostRec.push(+c.x.toFixed(2), +c.y.toFixed(2), +c.z.toFixed(2), +c.h.toFixed(3), +((c.li + c.lt) * this.track.step).toFixed(1)); }
    }
    if (this.ghostCar) {
      const f = this.ghostBest, n = f ? f.length / 5 : 0;
      const t = (this.time - c.lapStart) * 20;
      const i = Math.floor(t);
      if (!f || c.lap < 1 || i >= n - 1) { this.ghostCar.mesh.visible = false; return; }
      const k = t - i, a = i * 5, b = a + 5, m = this.ghostCar.mesh;
      m.visible = true;
      m.position.set(f[a] + (f[b] - f[a]) * k, f[a + 1] + (f[b + 1] - f[a + 1]) * k, f[a + 2] + (f[b + 2] - f[a + 2]) * k);
      m.rotation.y = f[a + 3] + wrapAngle(f[b + 3] - f[a + 3]) * k;
    }
  }
  ghostLap(c, t) {
    const rec = this.ghostRec; this.ghostRec = [];
    const prev = this.ghostRef;
    if (prev && t < prev.t) this.app.achieve('ghostbuster');
    if (!prev || t < prev.t) {
      const p = this.cfg.players[0];
      this.ghostRef = { t, car: p.carId, c: p.color, s: p.stripe, f: rec };
      this.ghostBest = rec;
      this.app.profile.ghosts[this.trackKey()] = this.ghostRef;
      this.app.save(); pushGhost(this.trackKey());
      if (!this.ghostCar) { const d = CARS.find(x => x.id === p.carId); const m = ghostify(buildCar(d, p.color, p.stripe)); this.scene.add(m); this.ghostCar = { mesh: m }; }
      if (prev) this.notify(c, 'GHOST BEATEN!', 'gold');
    }
  }

  results() {
    // estimate finish order for cars still running
    const rows = [];
    const fin = this.cars.filter(c => c.finished).sort((a, b) => a.finishTime - b.finishTime);
    const run = this.cars.filter(c => !c.finished && !c.eliminated).sort((a, b) => b.prog - a.prog);
    const elim = this.elimOrder.slice().reverse();
    const all = [...fin, ...run, ...elim];
    const leaderT = fin.length ? fin[0].finishTime : this.time;
    all.forEach((c, k) => {
      let time = c.finished ? c.finishTime : null;
      if (!c.finished && !c.eliminated && this.laps !== Infinity) {
        const remain = (this.laps + 1) * this.track.L - c.prog; time = this.time + remain / Math.max(20, c.vmax * .72);
      }
      rows.push({ pos: k + 1, name: c.name, car: c.def.id, color: c.color, player: c.player, human: !!c.isHuman, time, best: c.best, gap: time != null ? time - leaderT : null, eliminated: !!c.eliminated, dmg: c.dmgTaken, lastAfterLap1: c.lastAfterLap1, airMax: c.airMax });
    });
    return {
      mode: this.mode, track: this.cfg.track, laps: this.laps, diff: this.cfg.diff, rows, online: this.online,
      drift: this.mode === 'drift' ? Object.fromEntries(Object.entries(this.drift).map(([k, v]) => [k, Math.round(v.total)])) : null,
      driftLap: this.mode === 'drift' ? Object.fromEntries(Object.entries(this.drift).map(([k, v]) => [k, Math.round(v.bestLap || 0)])) : null,
      newRecord: !!this.newRecord, skill: !!this.cfg.skill, trackKey: this.trackKey(), statDelta: this.statDelta, distance: this.humans[0] ? this.humans[0].prog : 0,
    };
  }

  resize() {
    const w = innerWidth, h = innerHeight;
    this.views.forEach(v => { const r = { x: 0, y: 0, w, h }; v.rect = r; v.cam.cam.aspect = r.w / r.h; v.cam.cam.updateProjectionMatrix(); v.hud.layout(r); });
    this.fx.setViewHeight(h);
  }

  render() {
    const R = this.renderer;
    R.shadowMap.autoUpdate = true; // the menu showroom turns it off
    R.render(this.scene, this.views[0].cam.cam);
  }

  setPaused(p) { this.paused = p; for (const v of this.views) if (p) v.eng.silence(); }

  dispose() {
    if (this.online) { this.net.sendEvent({ t: 'quit', r: this.cfg.raceId }); if (this.net.raceHandlers === this.netHandlers) this.net.raceHandlers = null; }
    for (const v of this.views) { v.eng.dispose(); v.hud.dispose(); }
    music.stop();
    this.world.dispose();
  }
}
