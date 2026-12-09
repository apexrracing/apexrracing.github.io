// Power-ups mode: item boxes, homing missiles, oil slicks, shields, shockwaves, turbo.
import * as THREE from 'three';
import { ITEMS } from './config.js';
import { rnd, clamp, wrapAngle } from './utils.js';
import { sfx } from './audio.js';

const T = THREE;

function boxTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 128, 128); g.addColorStop(0, '#ff3bd4'); g.addColorStop(.5, '#3bd4ff'); g.addColorStop(1, '#ffd23f');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128); x.fillStyle = 'rgba(255,255,255,.85)'; x.font = 'bold 96px "Barlow Condensed", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('?', 64, 70);
  x.strokeStyle = '#fff'; x.lineWidth = 8; x.strokeRect(4, 4, 120, 120);
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t;
}

export class ItemSystem {
  constructor(race) {
    this.race = race; const { track: Tk, scene } = race;
    this.scene = scene; this.T = Tk;
    this.boxes = []; this.missiles = []; this.oils = []; this.time = 0;
    const tex = boxTexture();
    const mat = new T.MeshStandardMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: .55, transparent: true, opacity: .92 });
    const geo = new T.BoxGeometry(1.6, 1.6, 1.6);
    for (const i of Tk.itemRows) for (const f of [-.33, -.11, .11, .33]) {
      const lat = f * Tk.w, p = Tk.pos(i, lat);
      const m = new T.Mesh(geo, mat); m.position.set(p.x, p.y + 1.3, p.z); m.castShadow = true; scene.add(m);
      this.boxes.push({ m, x: p.x, y: p.y, z: p.z, i, active: true, t: 0, ph: rnd() * 6 });
    }
  }

  roll(car) {
    const order = this.race.order, pos = order.indexOf(car), n = order.length, f = n > 1 ? pos / (n - 1) : 0;
    const w = { boost: .8 + f * 1.4, missile: .4 + f * 1.6, oil: 1.4 - f, shield: 1.2 - f * .6, shock: .2 + f * 1.2 };
    let s = 0; for (const k in w) s += w[k];
    let r = rnd() * s; for (const k in w) { r -= w[k]; if (r <= 0) return k; }
    return 'boost';
  }

  update(dt) {
    this.time += dt;
    const race = this.race;
    for (const b of this.boxes) {
      if (!b.active) { b.t -= dt; if (b.t <= 0) { b.active = true; b.m.visible = true; } continue; }
      b.m.rotation.y += dt * 1.6; b.m.rotation.x = Math.sin(this.time + b.ph) * .4;
      b.m.position.y = b.y + 1.3 + Math.sin(this.time * 2.4 + b.ph) * .25;
      for (const c of race.cars) {
        if (c.dead > 0 || c.ghost || c.eliminated) continue;
        if ((c.x - b.x) ** 2 + (c.z - b.z) ** 2 < 7 && Math.abs(c.y - b.y) < 3) {
          b.active = false; b.m.visible = false; b.t = 3.5;
          race.fx.sparks(b.x, b.y + 1.3, b.z, 14, 6, [1, .6, 1]);
          if (!c.item) {
            c.item = this.roll(c); c.itemAnim = 1; c.itemDelay = .5 + rnd() * 2.5;
            if (c.player >= 0) sfx.pickup();
          }
          break;
        }
      }
    }
    // AI item usage
    for (const c of race.cars) {
      if (!c.isAI || !c.item || c.dead > 0 || c.eliminated) continue;
      c.itemDelay -= dt; if (c.itemDelay > 0) continue;
      const k = c.item, near = this.neighbours(c);
      let use = false;
      if (k === 'boost') use = true;
      else if (k === 'shield') use = this.missiles.some(m => m.target === c) || c.itemDelay < -6;
      else if (k === 'missile') use = near.aheadD < 140;
      else if (k === 'oil') use = near.behindD < 35 || c.itemDelay < -10;
      else if (k === 'shock') use = near.count > 0;
      if (use) this.use(c);
    }
    this.updateMissiles(dt); this.updateOils(dt);
    for (const c of race.cars) {
      if (c.shieldT > 0) {
        if (!c.shieldMesh) {
          c.shieldMesh = new T.Mesh(new T.SphereGeometry(1, 20, 14), new T.MeshBasicMaterial({ color: 0x3fd1ff, transparent: true, opacity: .25, blending: T.AdditiveBlending, depthWrite: false }));
          c.shieldMesh.scale.set(c.def.wd * .9, c.u.height * .8, c.def.len * .65); c.shieldMesh.position.y = c.u.height * .4; c.mesh.add(c.shieldMesh);
        }
        c.shieldMesh.visible = true; c.shieldMesh.material.opacity = .18 + .1 * Math.sin(this.time * 12) + (c.shieldT < 1.2 ? .1 * Math.sin(this.time * 40) : 0);
      } else if (c.shieldMesh) c.shieldMesh.visible = false;
    }
  }

  neighbours(c) {
    let aheadD = 1e9, behindD = 1e9, count = 0, ahead = null;
    for (const o of this.race.cars) {
      if (o === c || o.dead > 0 || o.ghost || o.eliminated) continue;
      const d = o.prog - c.prog;
      if (d > 0 && d < aheadD) { aheadD = d; ahead = o; }
      if (d < 0 && -d < behindD) behindD = -d;
      if (Math.hypot(o.x - c.x, o.z - c.z) < 38) count++;
    }
    return { aheadD, behindD, count, ahead };
  }

  use(c) {
    const k = c.item; if (!k) return;
    c.item = null;
    const race = this.race, fx = race.fx;
    if (k === 'boost') { c.boostT = Math.max(c.boostT, 2.2); c.boostKind = 'turbo'; if (c.player >= 0) sfx.boost(2); }
    else if (k === 'shield') { c.shieldT = 7; if (c.player >= 0 || race.near(c)) sfx.shield(); }
    else if (k === 'shock') {
      fx.shockRing(c.x, c.y, c.z, 45);
      if (c.player >= 0 || race.near(c)) sfx.shock();
      for (const o of race.cars) {
        if (o === c || o.dead > 0 || o.ghost || o.eliminated) continue;
        if (Math.hypot(o.x - c.x, o.z - c.z) < 45) {
          if (o.shieldT > 0) { o.shieldT = 0; continue; }
          o.slowT = 1.8; o.vy = 5; o.air = true; o.vx *= .75; o.vz *= .75; o.damage(6, race.env);
          race.notify(o, 'SHOCKED!', 'bad'); if (o.player >= 0) sfx.hitByItem();
        }
      }
    } else if (k === 'oil') {
      const i = (c.li - Math.round(6 / this.T.step) + this.T.N) % this.T.N, p = this.T.pos(i, c.lat);
      const m = new T.Mesh(new T.CircleGeometry(2.6, 20).rotateX(-Math.PI / 2), new T.MeshStandardMaterial({ color: 0x150f2a, roughness: .05, metalness: .8, transparent: true, opacity: .92, polygonOffset: true, polygonOffsetFactor: -2 }));
      m.position.set(p.x, this.T.roadY(i, 0, c.lat) + .09, p.z); m.scale.set(1, 1, 1.4); m.rotation.y = this.T.hd[i];
      this.scene.add(m);
      this.oils.push({ m, x: p.x, z: p.z, y: m.position.y, owner: c, t: 25, hits: 2, grace: 1 });
      if (c.player >= 0) sfx.oil();
    } else if (k === 'missile') {
      const tgt = this.neighbours(c).ahead;
      const g = new T.Group();
      const body = new T.Mesh(new T.CylinderGeometry(.22, .22, 1.6, 10).rotateX(Math.PI / 2), new T.MeshStandardMaterial({ color: 0xeeeeee, metalness: .5 }));
      const nose = new T.Mesh(new T.ConeGeometry(.22, .6, 10).rotateX(Math.PI / 2), new T.MeshStandardMaterial({ color: 0xff3b4e, emissive: 0x660010 }));
      nose.position.z = 1.1; g.add(body, nose);
      g.position.set(c.x + Math.sin(c.h) * (c.halfLen + 1), c.y + 1, c.z + Math.cos(c.h) * (c.halfLen + 1));
      this.scene.add(g);
      this.missiles.push({ g, owner: c, target: tgt, li: c.li, lat: c.lat, speed: Math.max(c.sp + 25, 75), t: 6, y: c.y + 1 });
      sfx.missile();
      if (tgt && tgt.player >= 0) race.notify(tgt, 'MISSILE INCOMING!', 'bad');
    }
  }

  updateMissiles(dt) {
    const T0 = this.T, race = this.race;
    for (let k = this.missiles.length - 1; k >= 0; k--) {
      const m = this.missiles[k]; m.t -= dt;
      const tg = m.target && !(m.target.dead > 0) && !m.target.eliminated ? m.target : null;
      // advance along the track, steering laterally toward the target
      const adv = m.speed * dt / T0.step;
      m.li = (m.li + adv) % T0.N;
      const i = Math.floor(m.li);
      if (tg) m.lat += clamp(tg.lat - m.lat, -12 * dt, 12 * dt);
      const p = T0.pos(i, m.lat), yy = T0.roadY(i, m.li - i, m.lat) + 1;
      let x = p.x, z = p.z, y = yy;
      if (tg) {
        const d = Math.hypot(tg.x - x, tg.z - z);
        if (d < 18) { const f = clamp(1 - d / 18, 0, 1); x += (tg.x - x) * f; z += (tg.z - z) * f; y += (tg.y + 1 - y) * f; }
      }
      const dx = x - m.g.position.x, dz = z - m.g.position.z;
      m.g.position.set(x, y, z); if (dx || dz) m.g.rotation.y = Math.atan2(dx, dz);
      race.fx.smoke.emit(x, y, z, 0, .5, 0, .8, .5, 2.2, .85, .85, .9, .45);
      race.fx.glow.emit(x, y, z, 0, 0, 0, .12, .9, .2, 1, .6, .2, 1);
      let hit = null;
      for (const c of race.cars) {
        if (c === m.owner && m.t > 5.5) continue;
        if (c.dead > 0 || c.ghost || c.eliminated) continue;
        if ((c.x - x) ** 2 + (c.z - z) ** 2 < 6.5 && Math.abs(c.y + 1 - y) < 2.5) { hit = c; break; }
      }
      if (hit || m.t <= 0) {
        this.scene.remove(m.g);
        race.fx.explosion(x, y - 1, z, 0xff3b4e); race.fx.sparks(x, y, z, 30, 12);
        if (hit) {
          if (hit.shieldT > 0) { hit.shieldT = 0; race.notify(hit, 'SHIELD BLOCKED', 'good'); }
          else {
            hit.spinT = 1.3; hit.spinDir = rnd() < .5 ? -1 : 1; hit.vy = 6; hit.air = true; hit.damage(14, race.env);
            race.notify(hit, 'HIT BY MISSILE!', 'bad');
            if (m.owner.player >= 0) { race.notify(m.owner, 'DIRECT HIT!', 'good'); race.stat('missileHits'); }
            if (hit.player >= 0) sfx.hitByItem();
          }
        }
        if (race.near({ x, z })) sfx.boom(race.distToPlayer({ x, z }));
        this.missiles.splice(k, 1);
      }
    }
  }

  updateOils(dt) {
    const race = this.race;
    for (let k = this.oils.length - 1; k >= 0; k--) {
      const o = this.oils[k]; o.t -= dt; o.grace -= dt;
      if (o.t < 1) o.m.material.opacity = Math.max(0, o.t) * .9;
      for (const c of race.cars) {
        if ((c === o.owner && o.grace > 0) || c.dead > 0 || c.ghost || c.spinT > 0 || c.eliminated || c.air) continue;
        if ((c.x - o.x) ** 2 + (c.z - o.z) ** 2 < 9) {
          if (c.shieldT > 0) continue;
          c.spinT = 1.1; c.spinDir = rnd() < .5 ? -1 : 1; o.hits--;
          race.notify(c, 'OIL SLICK!', 'bad'); if (c.player >= 0) sfx.oil();
        }
      }
      if (o.t <= 0 || o.hits <= 0) { this.scene.remove(o.m); o.m.geometry.dispose(); o.m.material.dispose(); this.oils.splice(k, 1); }
    }
  }
}
export { ITEMS };
