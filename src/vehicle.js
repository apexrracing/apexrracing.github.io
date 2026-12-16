// Arcade vehicle physics + per-car race state and mesh syncing.
import { PHYS, COMPOUNDS, HULL_REPAIR_PER_KM, HULL_REPAIR_AFTER } from './config.js';
import { clamp, wrapAngle, rnd } from './utils.js';
import { buildCar } from './carModels.js';

const G = PHYS.G;
export const DRIFT_LEVEL_T = [0, .75, 1.7, 2.9];
export const MINI_TURBO = [0, .55, 1.05, 1.7];
export const DRIFT_NITRO = [0, .05, .1, .18];

export class Car {
  constructor(def, o) {
    this.def = def; this.name = o.name; this.isAI = !!o.ai; this.player = o.player ?? -1;
    this.color = o.color; this.stripe = o.stripe;
    const up = { engine: 0, tires: 0, nitro: 0, armor: 0, aero: 0, ...(o.upgrades || {}) };
    this.up = up;
    this.pw = def.pw * (1 + .055 * up.engine);
    this.vmax = def.vt * (1 + .03 * up.engine);
    this.grip = def.gr * (1 + .045 * up.tires + .012 * up.aero);
    this.ds = def.ds * (1 + .16 * up.aero);
    this.mass = def.mass * (1 + .08 * up.armor);
    this.armor = 1 + .18 * up.armor + (def.shape === 'monster' ? .35 : 0);
    this.nitroPower = 1 + .14 * up.nitro;
    this.nitroDur = 2.6 * (1 + .15 * up.nitro);
    this.wear = 1 - .12 * up.tires;
    this.dr = def.dr; this.sameCar = false;
    this.radius = Math.max(def.wd, 2) * .55;
    this.halfLen = def.len * .5;
    this.mesh = buildCar(def, o.color, o.stripe, { number: o.number, skin: o.skin });
    this.u = this.mesh.userData;
    this.reset();
  }
  // SKILL toggle: every car gets a stock (no upgrades) Kaze Drift's stats; only the looks differ
  applySkill(k) {
    this.pw = k.pw; this.vmax = k.vt; this.grip = k.gr; this.ds = k.ds; this.dr = k.dr; this.mass = k.mass;
    this.armor = 1; this.nitroPower = 1; this.nitroDur = 2.6; this.wear = 1; this.sameCar = true;
  }
  reset() {
    Object.assign(this, {
      x: 0, y: 0, z: 0, vx: 0, vz: 0, vy: 0, h: 0, yawRate: 0, steer: 0, vf: 0, vl: 0, sp: 0, af: 0, al: 0,
      ctl: { steer: 0, throttle: 0, brake: 0, drift: 0, nitro: 0, item: 0 },
      nitro: .35, nitroOn: false, boostT: 0, boostKind: '', drifting: false, driftDir: 0, driftT: 0, driftLevel: 0, driftCharge: 0,
      hp: PHYS.MAX_HP, fuel: 100, tire: 100, dmgTaken: 0, compound: 'M', nextCompound: 'M', cleanD: 0,
      li: 0, lt: 0, lat: 0, lap: 0, lapStart: 0, best: Infinity, last: Infinity, prog: 0, finished: false, finishTime: 0, eliminated: false,
      air: false, airT: 0, airMax: 0, spinT: 0, shieldT: 0, slowT: 0, dead: 0, inv: 0, draftT: 0, drafting: false,
      inPit: false, pitService: 0, wrongT: 0, slip: 0, offroad: false, wallHitT: 0, item: null, itemAnim: 0,
      launch: 0, crossedLine: 0, load: 1, rough: false, driftZone: false, susP: 0, susR: 0, susPV: 0, susRV: 0, bodyBob: 0, lastLand: 0,
    });
  }
  place(track, i, lat) {
    const p = track.pos(i, lat);
    this.x = p.x; this.z = p.z; this.y = track.roadY(i, 0, lat); this.h = track.hd[i];
    this.vx = this.vz = this.vy = this.yawRate = 0;
    this.li = i; this.lat = lat;
  }

  // ── physics step ──
  step(dt, env) {
    const T = env.track, c = this.ctl;
    if (this.dead > 0) return;
    const sh = Math.sin(this.h), ch = Math.cos(this.h);
    const Fx = sh, Fz = ch, Rx = -ch, Rz = sh;
    let vf = this.vx * Fx + this.vz * Fz, vl = this.vx * Rx + this.vz * Rz;
    const sp = Math.hypot(this.vx, this.vz);
    const canDrive = env.started && !this.finishedStop;
    if (env.f1) { c.drift = 0; c.nitro = 0; c.item = 0; } // F1 mode: steering, gas and brake only

    // controls
    let steerIn = c.steer, throttle = canDrive ? c.throttle : 0, brake = canDrive ? c.brake : 0;
    if (this.spinT > 0) { throttle = 0; brake = .3; }
    // out of fuel: the engine dies, the car rolls to a stop, waits 2 s, then runs on the reserve
    if (env.wear && this.fuel <= 0 && canDrive) {
      if (!this.fuelOut) { this.fuelOut = { stopT: 0, t: 0 }; if (this.onFuelOut) this.onFuelOut(this, 'out'); }
      const fo = this.fuelOut; fo.t += dt;
      // engine braking that firms up, never reversing; below walking pace the car settles to a halt
      throttle = 0; brake = vf > 1.5 ? Math.min(1, .2 + fo.t * .35) : 0;
      if (sp < 2.5) { const k = Math.max(0, 1 - dt * 6); this.vx *= k; this.vz *= k; }
      if (sp < 1.2 || fo.t > 8) fo.stopT += dt;
      if (fo.stopT >= 2) { this.fuel = PHYS.FUEL_RESERVE; this.fuelOut = null; if (this.onFuelOut) this.onFuelOut(this, 'reserve'); }
    }
    // worn tyres: slower, vaguer steering on top of the lost grip
    // tyres only lose grip once they are worn below PHYS.TYRE_GRIP_BELOW %
    const tw = this.tire >= PHYS.TYRE_GRIP_BELOW ? 1 : this.tire / PHYS.TYRE_GRIP_BELOW;
    const tireSteer = env.wear ? .55 + .45 * tw : 1;
    const rate = (c.analog ? 16 : (Math.sign(steerIn) !== Math.sign(this.steer) ? 11 : 6.5)) * tireSteer;
    this.steer += (steerIn - this.steer) * Math.min(1, dt * rate);

    // surface
    const edge = T.w / 2 + .6;
    const inPitLane = T.pitBlend[this.li] > .3 && this.lat > T.pitDivider - .2;
    this.offroad = !inPitLane && Math.abs(this.lat - T.branchC(this.li, this.lat)) > edge;
    const gravel = T.grip < .9 && !T.def.theme.includes('arctic');
    const sf = this.offroad ? 0 : T.surf(this.li, this.lat), dirtProof = !this.sameCar && (this.def.rally || this.def.shape === 'monster');
    this.rough = !!(sf & 1); this.driftZone = !!(sf & 2);
    // the run-off beside the road drives like the road itself (only gravel routes are rough)
    const surf = this.rough ? (dirtProof ? 1.02 : .8) : 1;
    const terrainBonus = this.sameCar ? 1 : (this.def.rally && T.grip < 1) ? 1.22 : (this.def.shape === 'monster' && gravel ? 1.12 : 1);
    const tireF = env.wear ? .55 + .45 * Math.pow(tw, .8) : 1;
    const chase = this.chase || 1; // rival catch-up boost (race.chaseOf)
    const gripM = (1 + (chase - 1) * .6) * this.grip * T.grip * env.gripMul * tireF * (env.wear ? COMPOUNDS[this.compound].grip : 1) * surf * terrainBonus * (env.assist && !this.isAI ? 1.08 : 1);

    // engine & boosts
    const nitroWant = c.nitro && this.nitro > 0 && canDrive && !this.spinT;
    this.nitroOn = nitroWant;
    if (nitroWant) this.nitro = Math.max(0, this.nitro - dt / this.nitroDur);
    const boosting = this.nitroOn || this.boostT > 0;
    const hpF = .72 + .28 * this.hp / PHYS.MAX_HP, fuelF = env.wear && this.fuel <= 0 ? 0 : 1, slowF = this.slowT > 0 ? .45 : 1;
    const draftF = this.drafting ? 1.07 : 1;
    let vtop = this.vmax * chase * hpF * (boosting ? 1.2 * (this.nitroOn ? this.nitroPower * .95 : 1) : 1) * draftF * (this.slowT > 0 ? .7 : 1) * (this.rough && !dirtProof ? .93 : 1);
    if (inPitLane) vtop = Math.min(vtop, PHYS.PIT_SPEED);
    // pit boxes: slow right down while the crew works on the car
    this.inBox = inPitLane && this.li >= T.pit.box0 && this.li <= T.pit.box1 && this.lat > T.pitDivider;
    if (this.inBox) vtop = Math.min(vtop, PHYS.PIT_BOX_SPEED);
    let af = 0;
    if (throttle > 0) af += this.pw * chase * hpF * fuelF * slowF * throttle * Math.max(0, 1 - Math.pow(Math.max(vf, 0) / vtop, 2.4));
    if (boosting && vf < vtop) af += this.pw * (this.nitroOn ? .85 * this.nitroPower : 1.05);
    if (this.drafting && throttle > 0 && vf < vtop) af += 1.6;
    if (brake > 0) af -= vf > 1 ? 27 * brake : (vf > -13 ? this.pw * .55 * brake : 0);
    const s = Math.sign(vf);
    af -= s * (.35 + .00018 * vf * vf);
    if (vf > vtop + 1) af -= (vf - vtop) * (this.inBox ? 9 : inPitLane ? 6 : 1.4); // speed limiter / over-speed decay
    if (c.drift && !this.drifting && canDrive) af -= 5 * Math.min(1, sp / 10);
    // slope
    // vertical profile under the car: grade and vertical curvature (crests < 0 < dips)
    const vp = this.vprof(T);
    const tdir = Fx * Math.sin(T.hd[this.li]) + Fz * Math.cos(T.hd[this.li]);
    const vt = this.vx * Math.sin(T.hd[this.li]) + this.vz * Math.cos(T.hd[this.li]); // speed along the track
    const gEff = G * PHYS.GRAV * T.gravity;
    // load factor: crests unload the tyres, compressions press them down
    this.load = this.air ? 0 : clamp(1 + vt * vt * vp.k / gEff, .35, 1.7);
    if (!this.air) af -= gEff * vp.grade * tdir;

    // drifting
    const wantDrift = c.drift && canDrive && !this.air && this.spinT <= 0;
    if (!this.drifting && wantDrift && Math.abs(this.steer) > .3 && sp > 14) {
      this.drifting = true; this.driftDir = Math.sign(this.steer); this.driftT = 0; this.driftCharge = 0; this.driftLevel = 0;
      if (this.onDriftStart) this.onDriftStart(this);
    }
    if (this.drifting) {
      const into = this.steer * this.driftDir;
      this.driftT += dt;
      this.driftCharge += dt * (.65 + .55 * Math.max(0, into)) * this.dr * (this.driftZone ? 1.9 : 1);
      let lvl = 0; for (let k = 1; k <= 3; k++) if (this.driftCharge >= DRIFT_LEVEL_T[k]) lvl = k;
      if (lvl > this.driftLevel) { this.driftLevel = lvl; if (this.onDriftLevel) this.onDriftLevel(this, lvl); }
      // drifting fills the nitro tank (more the deeper the drift), and releasing a charged drift
      // pays a nitro bonus on top of the mini turbo
      this.nitro = Math.min(1, this.nitro + dt * (.11 + .045 * this.driftLevel) * (this.driftZone ? 1.4 : 1));
      if (!wantDrift || sp < 9 || into < -.85 && this.driftT > .3) {
        this.drifting = false;
        if (this.driftLevel > 0) {
          this.nitro = Math.min(1, this.nitro + DRIFT_NITRO[this.driftLevel]);
          this.boostT = Math.max(this.boostT, MINI_TURBO[this.driftLevel]); this.boostKind = 'mini';
          if (this.onMiniTurbo) this.onMiniTurbo(this, this.driftLevel);
        }
        this.driftLevel = 0;
      }
    }

    // lateral grip
    const aero = G * (this.air ? 1 : Math.sqrt(this.load)) + this.ds * sp * sp * 1.1;
    let am = gripM * aero;
    let latGrip = am;
    if (this.drifting) latGrip *= .5 / Math.sqrt(this.dr);
    else if (c.drift && canDrive) latGrip *= .62;
    if (this.spinT > 0) latGrip *= .25;
    // braking and turning together costs only a little grip, and the yaw limit follows the grip that is really
    // left, so the nose never swings round faster than the tyres can follow (no snap oversteer under braking)
    let keep = 1;
    if (!this.isAI && !this.drifting) keep = Math.max(.84, 1 - .07 * brake * (vf > 10) - .03 * Math.abs(this.steer) * (sp > 15));
    latGrip *= keep;
    let al = clamp(-vl * 11, -latGrip, latGrip);
    if (this.air) { al = 0; af = (this.nitroOn ? this.pw * .35 : 0) - .00012 * vf * Math.abs(vf); }
    this.slip = clamp((Math.abs(vl) - 2.5) / 7, 0, 1) + (this.drifting ? .45 : 0) + (brake > .5 && vf > 15 ? .25 : 0);

    // yaw
    const wb = 2.6;
    const steerMax = .62 / (1 + (sp / 17) ** 2);
    let target = -vf * Math.tan(this.steer * steerMax) / wb;
    const lim = (c.drift && canDrive ? am : am * keep) * 1.06 / Math.max(Math.abs(vf), 5);
    target = clamp(target, -lim, lim);
    if (this.drifting) {
      const into = this.steer * this.driftDir;
      target = -this.driftDir * (.42 + .5 * (into + 1) / 2 + .15 * this.dr) * Math.min(1.25, sp / 22) * (sp > 0 ? 1.0 : 0);
      target += -clamp(vl / Math.max(vf, 6), -1, 1) * .6;
    } else if (vf > 0) {
      target += -clamp(vl / Math.max(vf, 6), -1, 1) * (2.9 + 1.6 * brake); // the car straightens itself out of a slide, harder under braking
    }
    if (this.spinT > 0) target = 7 * (this.spinDir || 1);
    if (this.air) target = this.yawRate * Math.max(0, 1 - dt * 3) - this.steer * .35;
    this.yawRate += (target - this.yawRate) * Math.min(1, dt * (this.drifting ? 7 : 11));
    this.h += this.yawRate * dt;

    // integrate
    this.vx += (Fx * af + Rx * al) * dt;
    this.vz += (Fz * af + Rz * al) * dt;
    if (!throttle && !brake && sp < 1) { this.vx *= 1 - dt * 5; this.vz *= 1 - dt * 5; }
    if (this.spinT > 0) { this.vx *= 1 - dt * .9; this.vz *= 1 - dt * .9; }
    this.x += this.vx * dt; this.z += this.vz * dt;
    this.af = af; this.al = al;

    // boost pads on fork routes
    const ps = T.padSide[this.li];
    if (ps && !this.air && T.sideOf(this.li, this.lat) === ps && Math.abs(this.lat - T.sideC(this.li, ps)) < T.w / 2) {
      if (this.boostKind !== 'pad' || this.boostT < .8) { this.boostT = Math.max(this.boostT, 1.25); this.boostKind = 'pad'; if (this.onPad) this.onPad(this); }
    }
    // wear
    if (env.wear && canDrive) {
      // a full tank lasts env.fuelRange metres flat out (3.5 laps at a typical throttle; less throttle burns less)
      this.fuel = Math.max(0, this.fuel - Math.abs(vf) * dt * (100 / env.fuelRange) * (.35 + .65 * throttle));
      // tyre wear is per kilometre, whatever the track: the compound sets the rate, hard cornering and braking raise it
      const inten = clamp((Math.abs(al) * .022 + brake * .12 * (vf > 5) + (this.drifting ? .5 : 0)) / .12, .2, 4);
      this.tire = Math.max(0, this.tire - Math.abs(vf) * dt / 1000 * COMPOUNDS[this.compound].wear * inten * this.wear);
    }
    // hull: a car that keeps clear of walls and rivals slowly repairs itself with distance
    if (canDrive && !env.noDamage) {
      this.cleanD += Math.abs(vf) * dt;
      if (this.cleanD > HULL_REPAIR_AFTER && this.hp < PHYS.MAX_HP) this.hp = Math.min(PHYS.MAX_HP, this.hp + Math.abs(vf) * dt / 1000 * HULL_REPAIR_PER_KM);
    }

    // locate on track & handle walls
    const L = T.locate(this.x, this.z, this.li, _loc);
    const prevLat = this.lat, prevI = this.li;
    this.li = L.i; this.lt = L.t; this.lat = L.lat;
    this.collideWalls(T, prevLat, env);

    // vertical: ride the road, leave it when it falls away faster than gravity (lips, sharp crests)
    const lat = clamp(this.lat, T.leftLimit(this.li), T.rightLimit(this.li));
    const ground = T.roadY(this.li, this.lt, lat);
    const v2 = this.vprof(T), vt2 = this.vx * Math.sin(T.hd[this.li]) + this.vz * Math.cos(T.hd[this.li]);
    if (!this.air) {
      // kickers: take off exactly at the lip, along the ramp's final angle
      let kick = null;
      const fwd = (this.li - prevI + T.N) % T.N;
      if (fwd > 0 && fwd < 8) for (let k = 1; k <= fwd && !kick; k++) {
        const n = T.kickAt[(prevI + k) % T.N];
        if (n >= 0) { const K = T.kickers[n]; if (!K.side || T.sideOf(this.li, this.lat) === K.side) kick = K; }
      }
      // elsewhere a crest only throws the car when it really falls away faster than gravity
      const crest = !T.nearKick[this.li] && vt2 * vt2 * -v2.k > gEff * (env.f1 ? 4 : 1.2) && vt2 > 14; // F1: only brutal crests throw the car
      if (kick && vt2 > 9) {
        this.air = true; this.airT = 0; this.kickAir = true;
        // past ~1.2x the design speed the launch angle flattens, so a nitro run doesn't overshoot the landing
        const vCap = 44 * Math.sqrt(T.gravity || 1) * 1.2;
        this.y = ground; this.vy = kick.slope * Math.min(vt2, vCap) * (vt2 > vCap ? Math.pow(vCap / vt2, .5) : 1);
      } else if (crest && ground < this.y + this.vy * dt + .02) {
        this.air = true; this.airT = 0;
        this.vy = v2.back * vt2; // launch along the slope we were on
        this.vy -= gEff * dt; this.y += this.vy * dt;
      } else {
        const vyG = v2.grade * vt2;
        this.vy = clamp(dt > 0 ? (ground - this.y) / dt : vyG, -30, 30);
        this.y = ground;
      }
    } else {
      this.airT += dt; this.vy -= gEff * dt; this.y += this.vy * dt;
      // flight guidance: the trajectory bends gently with the road below (arcade), so a jump onto a
      // curving landing doesn't fly into the side walls
      if (sp > 5) {
        const vh = Math.atan2(this.vx, this.vz), dh = wrapAngle(T.hd[this.li] - vh), off = this.lat - T.branchC(this.li, this.lat);
        const want = clamp(dh + off * .02, -.6, .6), turn = clamp(want, -1.1 * dt, 1.1 * dt);
        const c2 = Math.cos(turn), s2 = Math.sin(turn), nvx = this.vx * c2 + this.vz * s2, nvz = -this.vx * s2 + this.vz * c2;
        this.vx = nvx; this.vz = nvz; this.h += turn * .8;
      }
      this.nitro = Math.min(1, this.nitro + dt * .14);
      if (this.y <= ground && this.airT < .12 && this.vy > 0) {
        // still on the ramp's last centimetres: ride it up without a "landing"
        this.y = ground;
      } else if (this.y <= ground) {
        // impact = velocity into the road surface; the along-slope part is kept
        const sg = v2.grade, vn = (this.vy - sg * vt2) / Math.sqrt(1 + sg * sg), impact = Math.max(0, -vn);
        this.y = ground; this.air = false; this.airMax = Math.max(this.airMax, this.airT);
        const kicked = this.kickAir; this.kickAir = false;
        if (impact > (kicked ? 16 : 11)) this.damage((impact - (kicked ? 16 : 11)) * 1.2 / this.armor, env);
        const keep = 1 - clamp((impact - 6) * .01, 0, .15);
        this.vx *= keep; this.vz *= keep;
        // landing crooked: the tyres pull the car straight, scrubbing a little speed
        const vh = Math.atan2(this.vx, this.vz), mis = wrapAngle(vh - this.h);
        if (Math.abs(mis) > .3 && sp > 8) { this.yawRate += clamp(-mis * 1.4, -2, 2); this.vx *= .97; this.vz *= .97; }
        else if (sp > 8) this.yawRate *= .5;
        this.vy = sg * vt2;
        this.susPV -= impact * .06; this.lastLand = impact;
        if (this.onLand) this.onLand(this, impact, this.airT);
      }
    }
    // bookkeeping
    this.vf = vf; this.vl = vl; this.sp = Math.hypot(this.vx, this.vz);
    this.inPit = T.pitBlend[this.li] > .9 && this.lat > T.pitDivider;
    if (this.li < prevI - T.N / 2) this.crossedLine = 1; else if (this.li > prevI + T.N / 2) this.crossedLine = -1;
  }

  // road height samples around the car at its lateral offset → grade, backward grade, vertical curvature
  vprof(T) {
    const N = T.N, i = this.li, lat = this.lat, d = T.step * 2;
    const y0 = T.roadY((i - 2 + N) % N, this.lt, lat), y1 = T.roadY(i, this.lt, lat), y2 = T.roadY((i + 2) % N, this.lt, lat);
    const o = this._vp ||= {};
    o.grade = (y2 - y0) / (2 * d); o.back = (y1 - y0) / d; o.k = (y2 - 2 * y1 + y0) / (d * d);
    return o;
  }

  collideWalls(T, prevLat, env) {
    const half = this.def.wd * .5;
    const lo = T.leftLimit(this.li) + half, hi = T.rightLimit(this.li) - half;
    let n = 0, pen = 0;
    if (this.lat < lo) { n = 1; pen = lo - this.lat; } else if (this.lat > hi) { n = -1; pen = this.lat - hi; }
    // pit divider: a low wall between race track and pit lane
    const d = T.pitDivider;
    if (!n && this.li >= T.pit.div0 && this.li < T.pit.div1) {
      if (prevLat < d - half + .05 && this.lat > d - half) { n = -1; pen = this.lat - (d - half); }
      else if (prevLat > d + half - .05 && this.lat < d + half) { n = 1; pen = (d + half) - this.lat; }
    }
    // island between the two routes of a fork
    const isl = !n && T.island(this.li);
    if (isl) {
      const a = isl[0] - half, b = isl[1] + half;
      if (this.lat > a && this.lat < b) {
        const fromLeft = prevLat <= a + .05 ? true : prevLat >= b - .05 ? false : (this.lat - a < b - this.lat);
        if (fromLeft) { n = -1; pen = this.lat - a; } else { n = 1; pen = b - this.lat; }
      }
    }
    if (!n) return;
    const i = this.li, nx = T.rx[i] * n, nz = T.rz[i] * n; // normal pointing back into the drivable area
    this.x += nx * pen; this.z += nz * pen; this.lat += n * pen;
    const vn = this.vx * nx + this.vz * nz;
    if (this.air) {
      // airborne over the barrier: no crash, the sideways part of the speed is turned along the road
      if (vn < 0) {
        const sp0 = Math.hypot(this.vx, this.vz);
        this.vx -= nx * vn; this.vz -= nz * vn;
        const sp1 = Math.hypot(this.vx, this.vz) || 1, k = .97 * sp0 / sp1;
        this.vx *= k; this.vz *= k;
        const dh = wrapAngle(T.hd[i] - this.h); if (Math.abs(dh) < 1.4) this.h += dh * .25;
      }
      return;
    }
    if (vn < 0) {
      const imp = -vn;
      // split into the part into the wall and the part along it: the wall only takes the first. Glancing
      // contacts keep all the speed along the wall; only a real hit (well over 7 m/s into it) scrubs some
      const tx = this.vx - nx * vn, tz = this.vz - nz * vn;
      const tf = 1 - clamp((imp - 7) * .018, 0, .35);
      // a small bounce (at least 1.2 m/s) so the car comes off the wall instead of riding along it
      const out = Math.max(1.2, imp * .3);
      this.vx = tx * tf + nx * out; this.vz = tz * tf + nz * out;
      // turn the nose back along the track so the tyres don't keep steering into the wall
      const dh = wrapAngle(T.hd[i] - this.h);
      if (Math.abs(dh) < 1.4) this.h += dh * clamp(.08 + imp * .035, 0, .6);
      this.yawRate *= imp > 4 ? .5 : .8;
      if (imp > 3.5) this.damage((imp - 3.5) * 1.3 / this.armor, env);
      if (this.onWall) this.onWall(this, imp, n);
      this.wallHitT = .2;
    }
  }

  damage(v, env) {
    if (this.inv > 0 || this.dead > 0 || this.shieldT > 0 || this.finished || !env.started || env.noDamage) return;
    const dmg = v / (env.lifeFactor || 1);
    this.hp = Math.max(0, this.hp - dmg); this.dmgTaken += dmg;
    if (dmg > .05) this.cleanD = 0;
  }

  respawnAt(T, i) {
    const lat = T.env[i] > 0 ? T.safeLat(i, this.lat) : clamp(T.line ? T.line[i] * .3 : 0, -T.w / 4, T.w / 4);
    this.place(T, i, lat);
    this.hp = Math.max(this.hp, 85); this.inv = 2.2; this.air = false; this.spinT = 0; this.drifting = false; this.dead = 0;
    this.mesh.visible = true;
  }

  // ── visuals ──
  syncMesh(dt, t, T) {
    const m = this.mesh, u = this.u;
    if (this.dead > 0) { m.visible = false; return; }
    m.position.set(this.x, this.y, this.z);
    m.rotation.order = 'YXZ';
    m.rotation.y = this.h;
    // slope & bank
    const a = (this.li - 2 + T.N) % T.N, b = (this.li + 2) % T.N;
    const dir = Math.sin(this.h) * Math.sin(T.hd[this.li]) + Math.cos(this.h) * Math.cos(T.hd[this.li]);
    let pitch = Math.atan((T.roadY(b, 0, this.lat) - T.roadY(a, 0, this.lat)) / (4 * T.step)) * dir;
    if (this.air) pitch = Math.atan2(this.vy, Math.max(this.sp, 6)) * .9;
    this.pitchS = (this.pitchS || 0) + (pitch - (this.pitchS || 0)) * Math.min(1, dt * (this.air ? 3 : 10));
    m.rotation.x = -this.pitchS;
    m.rotation.z = -T.bank[this.li] * dir;
    // suspension springs on the body
    const tp = clamp(-this.af * .006, -.07, .07), tr = clamp(this.al * .006, -.08, .08);
    this.susPV += ((tp - this.susP) * 120 - this.susPV * 12) * dt; this.susP += this.susPV * dt;
    this.susRV += ((tr - this.susR) * 120 - this.susRV * 12) * dt; this.susR += this.susRV * dt;
    u.body.rotation.x = this.susP; u.body.rotation.z = this.susR + (this.drifting ? -this.driftDir * .03 : 0);
    u.body.position.y = Math.sin(t * 30) * .006 * Math.min(1, this.sp / 30) + clamp(this.susPV * .02, -.06, .06);
    // wheels
    const spin = this.vf * dt / u.wheelR;
    for (const w of u.wheels) w.rotation.x += (this.drifting && this.ctl.throttle ? spin * 1.4 : spin);
    for (const s of u.steer) s.rotation.y = -this.steer * .42 + (this.drifting ? this.driftDir * .25 : 0);
    // lights
    u.tail.emissiveIntensity = this.ctl.brake > .1 ? 4 : 1;
    // active rear wing: flips up under braking
    if (u.aero) u.aero.rotation.x += ((this.ctl.brake > .3 && this.sp > 20 ? -.55 : 0) - u.aero.rotation.x) * Math.min(1, dt * 10);
    // invulnerability blink / shield
    m.visible = !(this.inv > 0) || Math.floor(this.inv * 12) % 2 === 0;
  }
}
const _loc = {};

// Car-vs-car collisions (two circles per car along its length for a capsule-ish shape)
export function collideCars(cars, env, onHit) {
  const n = cars.length;
  for (let a = 0; a < n; a++) {
    const A = cars[a]; if (A.dead > 0 || A.ghost) continue;
    for (let b = a + 1; b < n; b++) {
      const B = cars[b]; if (B.dead > 0 || B.ghost) continue;
      if (Math.abs(A.y - B.y) > 2.5) continue;
      const dx0 = B.x - A.x, dz0 = B.z - A.z;
      if (dx0 * dx0 + dz0 * dz0 > 64) continue;
      let best = null;
      for (const oa of [-.5, .5]) for (const ob of [-.5, .5]) {
        const ax = A.x + Math.sin(A.h) * A.halfLen * oa, az = A.z + Math.cos(A.h) * A.halfLen * oa;
        const bx = B.x + Math.sin(B.h) * B.halfLen * ob, bz = B.z + Math.cos(B.h) * B.halfLen * ob;
        const dx = bx - ax, dz = bz - az, d = Math.hypot(dx, dz), r = A.radius + B.radius;
        if (d < r && (!best || r - d > best.pen)) best = { pen: r - d, nx: dx / (d || 1), nz: dz / (d || 1), px: (ax + bx) / 2, pz: (az + bz) / 2 };
      }
      if (!best) continue;
      const { pen, nx, nz } = best;
      const ma = A.mass, mb = B.mass, tot = ma + mb;
      A.x -= nx * pen * mb / tot; A.z -= nz * pen * mb / tot;
      B.x += nx * pen * ma / tot; B.z += nz * pen * ma / tot;
      const rv = (B.vx - A.vx) * nx + (B.vz - A.vz) * nz;
      if (rv < 0) {
        const j = -(1.35) * rv / (1 / ma + 1 / mb);
        A.vx -= j * nx / ma; A.vz -= j * nz / ma; B.vx += j * nx / mb; B.vz += j * nz / mb;
        const imp = -rv;
        // spin from off-centre hits
        const ta = (best.px - A.x) * nz - (best.pz - A.z) * nx, tb = (best.px - B.x) * nz - (best.pz - B.z) * nx;
        A.yawRate += clamp(ta * imp * .05 / ma, -2, 2); B.yawRate -= clamp(tb * imp * .05 / mb, -2, 2);
        if (imp > 2.5) {
          A.damage((imp - 2.5) * .9 * mb / ma / A.armor, env);
          B.damage((imp - 2.5) * .9 * ma / mb / B.armor, env);
        }
        onHit && onHit(A, B, imp, best.px, best.pz);
      }
    }
  }
}
