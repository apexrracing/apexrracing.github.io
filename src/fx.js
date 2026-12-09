// GPU-friendly particles (one draw call per blend mode), skid marks, explosions.
import * as THREE from 'three';
import { rnd, clamp } from './utils.js';

const T = THREE;

class Particles {
  constructor(scene, cap, additive) {
    this.cap = cap; this.n = 0; this.head = 0;
    this.pos = new Float32Array(cap * 3); this.vel = new Float32Array(cap * 3);
    this.col = new Float32Array(cap * 3); this.size = new Float32Array(cap); this.alpha = new Float32Array(cap);
    this.life = new Float32Array(cap); this.max = new Float32Array(cap); this.s0 = new Float32Array(cap); this.s1 = new Float32Array(cap);
    this.grav = new Float32Array(cap); this.drag = new Float32Array(cap); this.a0 = new Float32Array(cap);
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(this.pos, 3).setUsage(T.DynamicDrawUsage));
    g.setAttribute('color', new T.BufferAttribute(this.col, 3).setUsage(T.DynamicDrawUsage));
    g.setAttribute('size', new T.BufferAttribute(this.size, 1).setUsage(T.DynamicDrawUsage));
    g.setAttribute('alpha', new T.BufferAttribute(this.alpha, 1).setUsage(T.DynamicDrawUsage));
    const m = new T.ShaderMaterial({
      transparent: true, depthWrite: false, blending: additive ? T.AdditiveBlending : T.NormalBlending,
      uniforms: { scale: { value: 600 } },
      vertexShader: `attribute float size;attribute float alpha;attribute vec3 color;varying vec3 vC;varying float vA;uniform float scale;
        void main(){vC=color;vA=alpha;vec4 mv=modelViewMatrix*vec4(position,1.);gl_PointSize=size*scale/max(.1,-mv.z);gl_Position=projectionMatrix*mv;}`,
      fragmentShader: `varying vec3 vC;varying float vA;void main(){vec2 d=gl_PointCoord-.5;float r=length(d);if(r>.5)discard;float a=vA*smoothstep(.5,${additive ? '.0' : '.2'},r);gl_FragColor=vec4(vC,a);}`,
    });
    this.points = new T.Points(g, m); this.points.frustumCulled = false; this.points.renderOrder = additive ? 5 : 4;
    scene.add(this.points);
    this.alpha.fill(0);
  }
  emit(x, y, z, vx, vy, vz, life, s0, s1, r, g, b, a = 1, grav = 0, drag = 0) {
    const i = this.head; this.head = (this.head + 1) % this.cap;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.col[i * 3] = r; this.col[i * 3 + 1] = g; this.col[i * 3 + 2] = b;
    this.life[i] = life; this.max[i] = life; this.s0[i] = s0; this.s1[i] = s1; this.a0[i] = a; this.grav[i] = grav; this.drag[i] = drag;
  }
  update(dt) {
    for (let i = 0; i < this.cap; i++) {
      if (this.life[i] <= 0) { this.alpha[i] = 0; continue; }
      this.life[i] -= dt;
      const k = 1 - this.life[i] / this.max[i];
      const d = Math.max(0, 1 - this.drag[i] * dt);
      this.vel[i * 3] *= d; this.vel[i * 3 + 2] *= d; this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * d - this.grav[i] * dt;
      this.pos[i * 3] += this.vel[i * 3] * dt; this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt; this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      this.size[i] = this.s0[i] + (this.s1[i] - this.s0[i]) * k;
      this.alpha[i] = this.a0[i] * (1 - k) * Math.min(1, k * 8 + .3);
    }
    const g = this.points.geometry;
    g.attributes.position.needsUpdate = g.attributes.color.needsUpdate = g.attributes.size.needsUpdate = g.attributes.alpha.needsUpdate = true;
  }
  setScale(h) { this.points.material.uniforms.scale.value = h * .9; }
}

class Skids {
  constructor(scene, cap = 2400) {
    this.cap = cap; this.i = 0;
    const g = new T.BufferGeometry();
    this.pos = new Float32Array(cap * 4 * 3); this.al = new Float32Array(cap * 4);
    const idx = new Uint32Array(cap * 6);
    for (let k = 0; k < cap; k++) { const o = k * 4; idx.set([o, o + 1, o + 2, o + 2, o + 1, o + 3], k * 6); }
    g.setAttribute('position', new T.BufferAttribute(this.pos, 3).setUsage(T.DynamicDrawUsage));
    g.setAttribute('a', new T.BufferAttribute(this.al, 1).setUsage(T.DynamicDrawUsage));
    g.setIndex(new T.BufferAttribute(idx, 1));
    const m = new T.ShaderMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4,
      vertexShader: 'attribute float a;varying float vA;void main(){vA=a;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: 'varying float vA;void main(){gl_FragColor=vec4(.04,.04,.05,vA*.55);}',
    });
    this.mesh = new T.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 1; scene.add(this.mesh);
    this.last = new Map();
  }
  add(key, x, y, z, rxv, rzv, a) {
    const prev = this.last.get(key);
    const w = .16;
    const cur = { x, y: y + .07, z, lx: x - rxv * w, lz: z - rzv * w, rx: x + rxv * w, rz: z + rzv * w };
    if (prev && (x - prev.x) ** 2 + (z - prev.z) ** 2 < 9) {
      const k = this.i; this.i = (this.i + 1) % this.cap; const o = k * 12;
      this.pos.set([prev.lx, prev.y, prev.lz, prev.rx, prev.y, prev.rz, cur.lx, cur.y, cur.lz, cur.rx, cur.y, cur.rz], o);
      this.al.set([a, a, a, a], k * 4);
      const g = this.mesh.geometry; g.attributes.position.needsUpdate = true; g.attributes.a.needsUpdate = true;
    }
    this.last.set(key, cur);
  }
  lift(key) { this.last.delete(key); }
}

export class FX {
  constructor(scene, opts = {}) {
    this.scene = scene;
    const q = opts.quality === 'low' ? .5 : 1;
    this.smoke = new Particles(scene, Math.round(2600 * q), false);
    this.glow = new Particles(scene, Math.round(2600 * q), true);
    this.skids = new Skids(scene);
    this.meshes = [];
    this.dust = opts.dust || [.85, .85, .85];
  }
  setViewHeight(h) { this.smoke.setScale(h); this.glow.setScale(h); }
  update(dt) {
    this.smoke.update(dt); this.glow.update(dt);
    for (let i = this.meshes.length - 1; i >= 0; i--) {
      const f = this.meshes[i]; f.t += dt; const k = f.t / f.life;
      if (k >= 1) { this.scene.remove(f.m); if (f.dispose) { f.m.geometry.dispose(); f.m.material.dispose(); } this.meshes.splice(i, 1); }
      else f.fn(f.m, k, dt);
    }
  }
  addMesh(m, life, fn, dispose = true) { this.scene.add(m); this.meshes.push({ m, life, fn, t: 0, dispose }); return m; }

  // per-car continuous effects
  carFx(c, dt, T) {
    if (c.dead > 0) { this.skids.lift(c.name + 'L'); this.skids.lift(c.name + 'R'); return; }
    const sh = Math.sin(c.h), ch = Math.cos(c.h), rx = -ch, rz = sh;
    const back = c.halfLen * .64, wx = c.def.wd * .5;
    const rl = { x: c.x - sh * back - rx * wx, z: c.z - ch * back - rz * wx }, rr = { x: c.x - sh * back + rx * wx, z: c.z - ch * back + rz * wx };
    const slip = c.air ? 0 : c.slip;
    // skid marks
    if (slip > .35 && !c.offroad) {
      this.skids.add(c.name + 'L', rl.x, c.y, rl.z, rx, rz, clamp(slip, 0, 1));
      this.skids.add(c.name + 'R', rr.x, c.y, rr.z, rx, rz, clamp(slip, 0, 1));
    } else { this.skids.lift(c.name + 'L'); this.skids.lift(c.name + 'R'); }
    // tyre smoke / dust
    const dusty = c.offroad || T.grip < .95;
    if ((slip > .4 || (dusty && c.sp > 12)) && rnd() < (dusty ? .7 : slip * .9)) {
      const [r, g, b] = dusty ? this.dust : [.92, .92, .94];
      for (const p of [rl, rr]) this.smoke.emit(p.x, c.y + .3, p.z, (rnd() - .5) * 2 - c.vx * .1, 1 + rnd(), (rnd() - .5) * 2 - c.vz * .1, 1.1 + rnd() * .8, 1, dusty ? 5 : 4, r, g, b, dusty ? .45 : .5, -.4, 1.2);
    }
    // drift charge sparks
    if (c.drifting && c.driftLevel > 0) {
      const col = [[0, 0, 0], [.3, .65, 1], [1, .6, .15], [.85, .35, 1]][c.driftLevel];
      for (const p of [rl, rr]) for (let k = 0; k < 2; k++)
        this.glow.emit(p.x, c.y + .2, p.z, (rnd() - .5) * 6 - c.vx * .15, 2 + rnd() * 3, (rnd() - .5) * 6 - c.vz * .15, .25 + rnd() * .2, .35, .05, col[0], col[1], col[2], 1, 14, 1);
    }
    // boost flames
    if (c.nitroOn || c.boostT > 0) {
      const ex = c.x - sh * (c.halfLen + .2), ez = c.z - ch * (c.halfLen + .2), ey = c.y + c.u.exhaustY;
      const blue = c.nitroOn;
      for (let k = 0; k < 3; k++) {
        const s = -8 - rnd() * 6;
        this.glow.emit(ex + (rnd() - .5) * .5, ey + (rnd() - .5) * .2, ez + (rnd() - .5) * .5, c.vx + sh * s, rnd(), c.vz + ch * s, .14 + rnd() * .1, .9, .2, blue ? .35 : 1, blue ? .6 : .55, blue ? 1 : .15, 1);
      }
    }
    // damage smoke & fire
    if (c.hp < 40 && rnd() < .5) {
      const fire = c.hp < 18;
      this.smoke.emit(c.x + sh * c.halfLen * .5, c.y + 1.1, c.z + ch * c.halfLen * .5, (rnd() - .5), 2 + rnd() * 2, (rnd() - .5), 1.4, 1, 4.5, .12, .12, .13, .55, -.6, .6);
      if (fire && rnd() < .6) this.glow.emit(c.x + sh * c.halfLen * .5, c.y + 1, c.z + ch * c.halfLen * .5, (rnd() - .5), 3, (rnd() - .5), .35, 1.2, .3, 1, .45, .1, 1);
    }
  }

  sparks(x, y, z, n = 12, sp = 8, col = [1, .8, .35]) {
    for (let k = 0; k < n; k++) this.glow.emit(x, y, z, (rnd() - .5) * sp * 2, rnd() * sp, (rnd() - .5) * sp * 2, .3 + rnd() * .4, .3, .05, col[0], col[1], col[2], 1, 18, .5);
  }
  dustBurst(x, y, z, n = 14) {
    const [r, g, b] = this.dust;
    for (let k = 0; k < n; k++) { const a = rnd() * 6.28, s = 3 + rnd() * 5; this.smoke.emit(x, y + .3, z, Math.cos(a) * s, rnd() * 2, Math.sin(a) * s, 1 + rnd(), 1.5, 6, r, g, b, .45, 0, 2); }
  }
  explosion(x, y, z, color = 0xff4422) {
    for (let k = 0; k < 60; k++) { const a = rnd() * 6.28, e = rnd() * 1.4, s = 6 + rnd() * 16; this.glow.emit(x, y + 1, z, Math.cos(a) * Math.cos(e) * s, Math.sin(e) * s + 4, Math.sin(a) * Math.cos(e) * s, .5 + rnd() * .6, 2.5 + rnd() * 2, .5, 1, .35 + rnd() * .4, .05, 1, 6, 2); }
    for (let k = 0; k < 40; k++) { const a = rnd() * 6.28, s = 2 + rnd() * 7; this.smoke.emit(x + (rnd() - .5) * 3, y + 1 + rnd() * 2, z + (rnd() - .5) * 3, Math.cos(a) * s, 3 + rnd() * 5, Math.sin(a) * s, 2 + rnd() * 1.5, 3, 11, .1, .09, .1, .75, -1, 1.2); }
    this.sparks(x, y + 1, z, 40, 16);
    const ring = new T.Mesh(new T.RingGeometry(.8, 1.2, 40).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: 0xffe0a0, transparent: true, depthWrite: false, blending: T.AdditiveBlending }));
    ring.position.set(x, y + .3, z);
    this.addMesh(ring, .7, (m, k) => { m.scale.setScalar(1 + 22 * k); m.material.opacity = .9 * (1 - k); });
    const ball = new T.Mesh(new T.SphereGeometry(1, 18, 14), new T.MeshBasicMaterial({ color: 0xffb040, transparent: true, depthWrite: false, blending: T.AdditiveBlending }));
    ball.position.set(x, y + 1, z);
    this.addMesh(ball, .55, (m, k) => { m.scale.setScalar(2 + 8 * Math.sqrt(k)); m.material.opacity = 1 - k; m.material.color.setHSL(.1 - .08 * k, 1, .6 - .3 * k); });
    // debris chunks
    const dg = new T.BoxGeometry(1, 1, 1);
    for (let k = 0; k < 16; k++) {
      const v = [(rnd() - .5) * 26, 9 + rnd() * 12, (rnd() - .5) * 26], s = .25 + rnd() * .5;
      const m = new T.Mesh(dg, new T.MeshStandardMaterial({ color: k % 3 ? color : 0x222222, roughness: .6 }));
      m.position.set(x, y + 1, z); m.scale.setScalar(s); m.castShadow = true;
      const gy = y;
      this.addMesh(m, 1.6, (mm, kk, dt) => {
        mm.position.x += v[0] * dt; mm.position.z += v[2] * dt; v[1] -= 28 * dt; mm.position.y += v[1] * dt;
        if (mm.position.y < gy + .2) { mm.position.y = gy + .2; v[1] *= -.35; v[0] *= .6; v[2] *= .6; }
        mm.rotation.x += dt * 9; mm.rotation.z += dt * 7; mm.scale.setScalar(s * (1 - kk ** 3));
      }, true);
    }
  }
  shockRing(x, y, z, radius, color = 0xc25cff) {
    const ring = new T.Mesh(new T.TorusGeometry(1, .15, 8, 48).rotateX(Math.PI / 2), new T.MeshBasicMaterial({ color, transparent: true, blending: T.AdditiveBlending, depthWrite: false }));
    ring.position.set(x, y + 1, z);
    this.addMesh(ring, .6, (m, k) => { m.scale.setScalar(1 + radius * k); m.material.opacity = 1 - k; });
  }
  dispose() { /* scene disposal handles GPU resources */ }
}
