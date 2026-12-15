// AI drivers: follow the optimised racing line using a per-car speed profile,
// overtake around slower cars, pit when worn, use nitro on straights.
import { speedProfile } from './track.js';
import { clamp, wrapAngle, rnd } from './utils.js';
import { PHYS } from './config.js';

export class AIDriver {
  constructor(car, track, diff, skill = 1) {
    this.car = car; this.T = track; this.diff = diff; this.skill = skill;
    this.rebuild();
    this.lane = 0; this.laneT = 0; this.stuckT = 0; this.wantPit = false; this.mistakeT = 0;
    this.personality = rnd(); // 0 = cautious … 1 = aggressive
    this.nitroPlan = rnd() * 3;
    this.side = 1; this.inFork = false;
  }
  rebuild() {
    const c = this.car, T = this.T;
    this.profiles = T.forks.length ? [-1, 1].map(sd => speedProfile(T, c.grip * .97, c.ds, c.vmax * 1.02, 19, sd)) : null;
    this.profile = this.profiles ? this.profiles[1] : speedProfile(T, c.grip * .97, c.ds, c.vmax * 1.02);
  }

  // the tyre a driver picks for the distance still to run (km): soft if it will last, hard for the long haul, with some variety
  static compoundFor(km) {
    const r = rnd();
    if (km * 4.4 < 80) return r < .6 ? 'S' : 'M';
    if (km * 3 < 80) return r < .7 ? 'M' : r < .85 ? 'S' : 'H';
    return r < .65 ? 'H' : 'M';
  }
  update(dt, race) {
    const c = this.car, T = this.T, N = T.N, ctl = c.ctl;
    if (c.dead > 0) return;
    const sp = c.sp;
    // pit decision (taken while on the back half of the lap)
    // fuel is judged at the next line crossing: stop if it won't cover another lap AND won't reach the finish
    if (race.wear && !this.wantPit && c.lap >= 1 && c.lap < race.laps && c.li > N * .6) {
      const lapFuel = T.L * 100 / race.env.fuelRange, atLine = c.fuel - (1 - c.li / N) * lapFuel;
      const toFinish = (race.laps - c.lap - 1) * lapFuel * 1.06 + 4;
      if ((atLine < lapFuel * 1.1 + 6 && atLine < toFinish) || c.tire < PHYS.TYRE_GRIP_BELOW + 2 || c.hp < 38) this.wantPit = true;
      if (this.wantPit) c.nextCompound = AIDriver.compoundFor((race.laps - c.lap) * T.L / 1000);
    }
    // done once fuel and hull are topped up and the tyres are either new or were good enough to keep
    if (this.wantPit && c.inPit && c.fuel > 97 && (c.tire > 97 || (c.tire >= PHYS.TYRE_PIT_BELOW && c.compound === c.nextCompound)) && c.hp > 95 && !(c.pitGoal && !c.pitGoal.done)) this.wantPit = false;
    if (this.wantPit && c.li > T.pit.out && c.li < N * .5) this.wantPit = false;

    // overtaking / avoidance: look for cars just ahead in our lane
    let block = null, bestD = 1e9;
    for (const o of race.cars) {
      if (o === c || o.dead > 0 || o.ghost || o.eliminated) continue;
      let ds = (o.li - c.li) * T.step; if (ds < -T.L / 2) ds += T.L; if (ds > T.L / 2) ds -= T.L;
      if (ds > 1 && ds < 14 + sp * .55 && Math.abs(o.lat - (c.lat)) < 3.2 && o.sp < sp + 4) {
        if (ds < bestD) { bestD = ds; block = o; }
      }
    }
    // fork route choice: made once on approach, aggressive drivers prefer the jump
    const look = 7 + sp * .5;
    const ti = (c.li + Math.ceil(look / T.step)) % N;
    const ahead = (c.li + Math.ceil(60 / T.step)) % N;
    if (!this.inFork && T.env[ahead] > 0) {
      // each route has a character; personality and car type pick a favourite
      const f = T.forks[T.forkId[ahead]], c0 = this.car, P = this.personality;
      const score = K => K.reduce((s, k) => s + ({ jump: P - .45, boost: .25, drift: .4 * (c0.def.dr - 1) + .1, rough: (c0.def.rally || c0.def.shape === 'monster') ? .5 : -.3, climb: -.05, dip: .05, long: -.1 }[k] || 0), 0);
      const pR = f ? clamp(.5 + (score(f.kinds[1]) - score(f.kinds[0])) * .6, .15, .85) : .5;
      this.side = rnd() < pR ? 1 : -1; this.inFork = true;
    } else if (this.inFork && T.env[c.li] <= 0 && T.env[ahead] <= 0) this.inFork = false;
    const side = this.side;
    const cC = T.env[c.li] > 0 ? T.sideC(c.li, side) : 0;

    this.laneT -= dt;
    if (block && this.laneT <= 0) {
      const lim = T.w / 2 - 1.6;
      const left = block.lat - 3.6, right = block.lat + 3.6;
      const room = l => l - cC > -lim && l - cC < lim;
      const raceLat = T.lineAt(c.li, side);
      let choice = Math.abs(left - raceLat) < Math.abs(right - raceLat) ? left : right;
      if (!room(choice)) choice = choice === left ? right : left;
      if (room(choice)) { this.lane = choice - raceLat; this.laneT = .9 + rnd() * .6; }
    } else if (!block && this.laneT <= 0) this.lane *= Math.max(0, 1 - dt * .8);

    // target point
    const tC = T.env[ti] > 0 ? T.sideC(ti, side) : 0;
    let lat = tC + clamp(T.lineAt(ti, side) - tC + this.lane, -T.w / 2 + 1.3, T.w / 2 - 1.3);
    if (this.wantPit) {
      if (ti > N - 40 || ti < T.pit.in) lat = Math.max(lat, T.w / 2 - 1.4); // line up on the right before the entry
      else if (ti <= T.pit.out) lat = lat + (T.pitCenter - lat) * clamp(T.pitBlend[ti] * 1.4, 0, 1);
    }
    const p = T.pos(ti, lat);
    const ang = Math.atan2(p.x - c.x, p.z - c.z);
    const err = wrapAngle(ang - c.h);
    ctl.steer = clamp(-err * 2.4 + c.yawRate * .08, -1, 1);
    ctl.analog = true;

    // speed target
    const pace = this.diff.pace * this.skill * race.rubber(c);
    const prof = this.profiles ? this.profiles[this.side > 0 ? 1 : 0] : this.profile;
    let vT = prof[(c.li + 2) % N] * pace;
    if (c.inPit || (this.wantPit && T.pitBlend[ti] > .2)) vT = Math.min(vT, 21.5);
    if (block && bestD < 8 && Math.abs(block.lat - c.lat) < 2.2) vT = Math.min(vT, block.sp - (this.diff.aggression > .7 ? 0 : 1.5));
    if (this.mistakeT > 0) { this.mistakeT -= dt; vT *= .8; }
    else if (rnd() < dt * .006 * (1 - this.diff.aggression)) this.mistakeT = .5 + rnd(); // small human-like lifts
    ctl.throttle = clamp((vT - sp) / 2.5 + .1, 0, 1);
    ctl.brake = sp > vT + 1.5 ? clamp((sp - vT) / 5, 0, 1) : 0;
    ctl.drift = 0;

    // nitro on long straights
    c.nitro = Math.min(1, c.nitro + dt * .012);
    let straight = true;
    for (let k = 0; k < 50; k += 5) if (this.profile[(c.li + k) % N] < c.vmax * .92) { straight = false; break; }
    this.nitroPlan -= dt;
    const hunt = (c.chase || 1) > 1 + (race.diff.chase || 0) * .35; // chasing a human: use the nitro on every straight
    ctl.nitro = (straight && c.nitro > .25 && (this.nitroPlan < 0 || hunt) && !c.inPit && race.started) ? 1 : 0;
    if (ctl.nitro && c.nitro < .05) this.nitroPlan = 2 + rnd() * 6;

    // stuck / wrong-way recovery
    if (race.started && !c.finished && sp < 2.5) this.stuckT += dt; else this.stuckT = 0;
    const facing = Math.cos(c.h - T.hd[c.li]);
    if (facing < -.3 && race.started) this.stuckT += dt * .7;
    if (this.stuckT > 2.6) { this.stuckT = 0; c.respawnAt(T, c.li); }
  }
}
