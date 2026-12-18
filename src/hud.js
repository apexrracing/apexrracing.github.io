// In-race HUD (one per local player viewport).
import { drawTrack, fitTrack, legendHtml, carArrow } from './mapdraw.js';
import { ITEMS, PHYS, COMPOUNDS } from './config.js';
import { clamp, fmtTime, fmtNum } from './utils.js';

const ARC = 251.3; // length of the speedo arc path

export class HUD {
  constructor(parent, race, car, opts) {
    this.race = race; this.car = car; this.o = opts;
    const el = this.el = document.createElement('div');
    el.className = 'hud';
    el.innerHTML = `
      <div class="h-vignette"></div><div class="h-lines"></div><div class="h-flash"></div><div class="h-dmg"></div>
      <div class="h-tl">
        <div class="h-pos glass"><small>POSITION</small><div><b>-</b><span></span></div></div>
        <div class="h-board glass"></div>
      </div>
      <div class="h-tr">
        <div class="h-lap glass"><small>LAP</small><div><b>-</b><span></span></div></div>
        <div class="h-times glass"></div>
        <div class="h-extra glass"></div>
      </div>
      <div class="h-mid">
        <div class="h-lights"><div class="hl-rig">${'<div class="hl-pod"><i></i></div>'.repeat(5)}</div></div>
        <div class="h-count"></div>
        <div class="h-banner"><b></b><small></small></div>
        <div class="h-warn"></div>
        <div class="h-toasts"></div>
        <div class="h-pit glass"></div>
      </div>
      <div class="h-coach"></div>
      <div class="h-fork"><i>⑂</i><span></span></div>
      <div class="h-bl">
        <div class="h-item glass"><div class="ic"></div><small>ITEM</small></div>
        <div class="h-vcol"><div class="h-cmp glass"><span>TYRES</span>${['S', 'M', 'H'].map(k => `<button data-c="${k}" style="--cc:${COMPOUNDS[k].c}" title="${COMPOUNDS[k].n}: ${COMPOUNDS[k].grip > 1 ? 'most grip, wears fast' : COMPOUNDS[k].grip < 1 ? 'least grip, lasts longest' : 'balanced'}">${k}</button>`).join('')}<small></small></div>
        <div class="h-vitals glass">
          <div class="vb v-hp"><span>HULL</span><div class="t"><i></i></div><b></b></div>
          <div class="vb v-fuel"><span>FUEL</span><div class="t"><i></i></div><b></b></div>
          <div class="vb v-tire"><span>TYRES</span><div class="t"><i></i></div><b></b></div>
        </div></div>
      </div>
      <div class="h-bc">
        <div class="h-drift"><i></i><i></i><i></i><span></span></div>
        <div class="h-speedo glass">
          <svg viewBox="0 0 200 110"><path class="tk" d="M20 100 A80 80 0 0 1 180 100"/><path class="fl" d="M20 100 A80 80 0 0 1 180 100"/><g class="ticks"></g></svg>
          <div class="sp"><b>0</b><small>KM/H</small></div>
          <div class="gear"><b>1</b><small>GEAR</small></div>
          <div class="nitro"><i></i><span>NITRO</span></div>
        </div>
      </div>
      <div class="h-dash glass">
        <div class="d-sp"><b>0</b><small>KM/H</small></div><div class="d-gear"><b>1</b></div>
        <div class="dg d-hp"><b></b><small>HULL</small></div><div class="dg d-fu"><b></b><small>FUEL</small></div><div class="dg d-ti"><b></b><small>TYRES</small></div>
        <div class="d-ni"><i></i></div>
      </div>
      <div class="h-br"><div class="h-mapkm"><small>TO LAP END</small><b>0.00</b><span>km</span></div><canvas class="h-map" width="220" height="220"></canvas></div>
      <div class="h-bigmap"><div class="h-bmtop"><b>TRACK MAP</b><small></small></div><canvas></canvas><div class="h-bmleg"></div></div>`;
    parent.appendChild(el);
    const q = s => el.querySelector(s);
    this.e = {
      pos: q('.h-pos b'), posN: q('.h-pos span'), posBox: q('.h-pos'), board: q('.h-board'), lap: q('.h-lap b'), lapN: q('.h-lap span'), lapBox: q('.h-lap'),
      times: q('.h-times'), extra: q('.h-extra'), count: q('.h-count'), banner: q('.h-banner'), bannerB: q('.h-banner b'), bannerS: q('.h-banner small'),
      warn: q('.h-warn'), toasts: q('.h-toasts'), pit: q('.h-pit'), item: q('.h-item'), itemIc: q('.h-item .ic'), vitals: q('.h-vitals'),
      hp: q('.v-hp'), fuel: q('.v-fuel'), tire: q('.v-tire'), fl: q('.h-speedo .fl'), spd: q('.sp b'), unit: q('.sp small'), gear: q('.gear b'),
      nitro: q('.nitro i'), nitroBox: q('.nitro'), drift: q('.h-drift'), driftPips: [...el.querySelectorAll('.h-drift i')], driftTxt: q('.h-drift span'),
      coach: q('.h-coach'), fork: q('.h-fork'), forkTxt: q('.h-fork span'),
      lines: q('.h-lines'), flash: q('.h-flash'), dmg: q('.h-dmg'), vig: q('.h-vignette'), map: q('.h-map'), mapkm: q('.h-mapkm b'), mapkmBox: q('.h-mapkm'),
      dash: q('.h-dash'), dSp: q('.d-sp b'), dUnit: q('.d-sp small'), dGear: q('.d-gear b'), dNi: q('.d-ni'), dNiI: q('.d-ni i'), dHp: q('.d-hp'), dFu: q('.d-fu'), dTi: q('.d-ti'),
      big: q('.h-bigmap'), bigCv: q('.h-bigmap canvas'), bigHint: q('.h-bmtop small'), bigLeg: q('.h-bmleg'),
    };
    // speedo ticks
    let ticks = '';
    for (let k = 0; k <= 10; k++) { const a = Math.PI - k / 10 * Math.PI, c = Math.cos(a), s = Math.sin(a); ticks += `<line x1="${100 + c * 70}" y1="${100 - s * 70}" x2="${100 + c * 62}" y2="${100 - s * 62}"/>`; }
    q('.ticks').innerHTML = ticks;
    this.e.unit.textContent = opts.units === 'mph' ? 'MPH' : 'KM/H';
    this.e.dUnit.textContent = this.e.unit.textContent;
    if (!opts.wear) { this.e.fuel.style.display = this.e.tire.style.display = this.e.dFu.style.display = this.e.dTi.style.display = 'none'; }
    if (!opts.items) this.e.item.style.display = 'none';
    // tyre compounds: the lit one is fitted; click another to have it fitted at the next pit stop
    this.e.cmp = q('.h-cmp');
    if (!opts.wear) this.e.cmp.style.display = 'none';
    this.e.cmp.addEventListener('pointerdown', ev => { const b = ev.target.closest('button[data-c]'); if (!b) return; ev.preventDefault(); ev.stopPropagation(); this.car.nextCompound = b.dataset.c; });
    if (opts.mode === 'f1') { // no nitro and no drift in F1 mode
      this.e.nitroBox.style.display = this.e.dNi.style.display = this.e.drift.style.display = 'none';
    }
    if (opts.mode === 'trial' || opts.mode === 'drift' || opts.mode === 'tutorial') this.e.board.style.display = 'none';
    this.cache = {}; this.flashV = 0; this.bannerT = 0; this.tick = 0;
    this.buildMap();
  }

  set(k, el, html) { if (this.cache[k] !== html) { this.cache[k] = html; el.innerHTML = html; } }
  // per-frame values: only touch the DOM when the shown value really changes
  txt(k, el, v) { if (this.cache[k] !== v) { this.cache[k] = v; el.textContent = v; } }
  sty(k, el, prop, v) { if (this.cache[k] !== v) { this.cache[k] = v; el.style[prop] = v; } }
  cls(k, el, name, on) { on = !!on; if (this.cache[k] !== on) { this.cache[k] = on; el.classList.toggle(name, on); } }

  // circular heading-up radar: pre-rendered track image, rotated around the player each frame
  buildMap() {
    const T = this.race.track, b = T.bounds, M = 60;
    this.VIEW_R = 300; this.MS = 220; // metres visible to the edge · canvas size
    this.pv = (this.MS / 2) / this.VIEW_R; // px per metre in the radar
    const pxB = Math.min(.9, 2400 / (b.size + 2 * M)), cv = document.createElement('canvas');
    cv.width = Math.ceil((b.x1 - b.x0 + 2 * M) * pxB); cv.height = Math.ceil((b.z1 - b.z0 + 2 * M) * pxB);
    const x = cv.getContext('2d');
    x.setTransform(pxB, 0, 0, pxB, (M - b.x0) * pxB, (M - b.z0) * pxB);
    drawTrack(x, T, this.pv, 'hud');
    this.mapBase = cv; this.pxB = pxB; this.mapO = { x: b.x0 - M, z: b.z0 - M };
  }

  toast(text, kind = '') {
    const d = document.createElement('div'); d.className = 'toast ' + kind; d.textContent = text;
    this.e.toasts.prepend(d);
    while (this.e.toasts.children.length > 4) this.e.toasts.lastChild.remove();
    setTimeout(() => d.classList.add('out'), 1600); setTimeout(() => d.remove(), 2100);
  }
  banner(text, sub = '', t = 2) { this.e.bannerB.textContent = text; this.e.bannerS.textContent = sub; this.bannerT = t; this.e.banner.classList.add('on'); }
  flash(v = .9) { this.flashV = Math.max(this.flashV, v); }
  // start lights: n red lamps lit, or 'go' (all green); hidden when show is false
  startLights(n, show) {
    const el = this.e.lights || (this.e.lights = this.e.count.parentElement.querySelector('.h-lights'));
    const key = show ? n : 'x'; if (this.cache.lights === key) return; this.cache.lights = key;
    el.classList.toggle('on', !!show); el.classList.toggle('go', n === 'go');
    el.querySelectorAll('.hl-pod').forEach((p, k) => p.classList.toggle('lit', n === 'go' || k < n));
  }
  countdown(txt, cls = '') { this.e.count.textContent = txt; this.e.count.className = 'h-count ' + cls + (txt ? ' on' : ''); }

  update(dt) {
    const r = this.race, c = this.car, e = this.e;
    this.tick++;
    // banner timer
    if (this.bannerT > 0) { this.bannerT -= dt; if (this.bannerT <= 0) e.banner.classList.remove('on'); }
    this.flashV = Math.max(0, this.flashV - dt * 2); this.sty('fo', e.flash, 'opacity', this.flashV.toFixed(2));
    this.sty('dmo', e.dmg, 'opacity', (c.hp < 30 ? (1 - c.hp / 30) * .7 * (.7 + .3 * Math.sin(performance.now() / 150)) : 0).toFixed(2));

    // speed
    const kmh = c.sp * 3.6, shown = this.o.units === 'mph' ? kmh * .6214 : kmh;
    const sR = Math.round(shown); this.txt('spd', e.spd, sR);
    const f = clamp(kmh / 320, 0, 1);
    this.sty('fld', e.fl, 'strokeDashoffset', (ARC * (1 - f)).toFixed(1));
    this.sty('fls', e.fl, 'stroke', c.nitroOn || c.boostT > 0 ? '#3fd1ff' : `hsl(${Math.round(130 - 130 * f)},90%,55%)`);
    const eng = r.engineOf(c), gear = String(c.sp < .5 && c.ctl.brake > .2 && c.vf < .1 ? 'R' : (eng ? eng.gear : '-'));
    this.txt('gear', e.gear, gear);
    const niW = (c.nitro * 100).toFixed(1) + '%'; this.sty('niw', e.nitro, 'width', niW);
    this.cls('nion', e.nitroBox, 'on', c.nitroOn); this.cls('nifull', e.nitroBox, 'full', c.nitro > .99);
    // compact touch dashboard (only visible with on-screen controls)
    this.txt('dsp', e.dSp, sR); this.txt('dgear', e.dGear, gear);
    this.sty('dniw', e.dNiI, 'width', niW); this.cls('dnion', e.dNi, 'on', c.nitroOn); this.cls('dnifull', e.dNi, 'full', c.nitro > .99);
    // drift pips
    this.cls('drift', e.drift, 'on', c.drifting);
    const pipL = c.drifting ? c.driftLevel : 0;
    if (this.cache.pips !== pipL) { this.cache.pips = pipL; e.driftPips.forEach((p, k) => p.className = pipL > k ? 'l' + (k + 1) : ''); }
    // drift score (drift mode)
    if (r.mode === 'drift') {
      const ds = r.drift[c.player] || {};
      this.txt('dtx', e.driftTxt, c.drifting ? `+${fmtNum(ds.cur || 0)}  ×${(ds.combo || 1).toFixed(1)}` : '');
    } else this.txt('dtx', e.driftTxt, c.drifting && c.driftLevel ? ['', 'BLUE', 'ORANGE', 'PURPLE'][c.driftLevel] + ' SPARKS' : '');
    // speed lines & vignette
    const boosting = c.nitroOn || c.boostT > 0;
    this.sty('lno', e.lines, 'opacity', clamp((kmh - 180) / 140 + (boosting ? .5 : 0) + (c.drafting ? .25 : 0), 0, 1).toFixed(2));
    this.cls('vig', e.vig, 'boost', boosting);

    {
      const T = r.track, done = ((c.li + c.lt) * T.step) % T.L, left = c.finished || r.mode === 'tutorial' ? null : (T.L - done) / 1000;
      const txt = left == null ? '' : left.toFixed(2);
      if (this.cache.mkm !== txt) { this.cache.mkm = txt; e.mapkm.textContent = txt; e.mapkmBox.style.visibility = left == null ? 'hidden' : ''; }
    }
    if (this.tick % 3 !== 0 && r.started) { this.drawMap(); return; }
    if (this.mapOpen && (c.finished || c.eliminated) && this.e.bigHint.textContent.startsWith('Your')) this.e.bigHint.textContent = this.e.bigHint.textContent.replace('Your car stops while the map is open · ', '');

    // position / laps
    const n = r.activeCount(), sk = r.cfg.skill ? '<em class="h-skill">SKILL</em>' : '';
    if (r.mode === 'trial' || r.mode === 'drift' || r.mode === 'tutorial') {
      this.set('pos', e.posBox, r.mode === 'tutorial' ? `<small>MODE</small><div><b class="sm">TUTORIAL</b></div>` : r.mode === 'drift' ? `<small>DRIFT SCORE${sk}</small><div><b class="sm">${fmtNum((r.drift[c.player] || {}).total || 0)}</b></div>` : `<small>MODE${sk}</small><div><b class="sm">TIME TRIAL</b></div>`);
    } else {
      const p = c.finished ? c.finalPos : r.order.indexOf(c) + 1;
      this.set('pos', e.posBox, `<small>POSITION${sk}</small><div><b>${p}</b><span>/${n}</span></div>`);
    }
    const lapShown = clamp(c.lap, 1, r.laps === Infinity ? 1e9 : r.laps);
    this.set('lap', e.lapBox, `<small>LAP</small><div><b>${Math.max(1, lapShown)}</b>${r.laps === Infinity ? '' : `<span>/${r.laps}</span>`}</div>`);
    const lapT = c.lap > 0 && !c.finished ? r.time - c.lapStart : 0;
    let times = `<div><span>LAP</span><b>${fmtTime(lapT)}</b></div><div><span>LAST</span><b>${fmtTime(c.last)}</b></div><div><span>BEST</span><b>${fmtTime(c.best)}</b></div>`;
    if (r.mode === 'trial' && r.ghostRef) times += `<div><span>RECORD</span><b>${fmtTime(r.ghostRef.t)}</b></div>`;
    this.set('times', e.times, times);
    // extra: ghost delta / race total
    let extra = '';
    if (r.mode === 'trial') { const d = r.ghostDelta(c); if (d != null) extra = `<div class="delta ${d <= 0 ? 'good' : 'bad'}">${d <= 0 ? '−' : '+'}${Math.abs(d).toFixed(2)}</div>`; }
    else if (r.mode !== 'drift') extra = `<div><span>TOTAL</span><b>${fmtTime(r.started ? r.time : 0)}</b></div>`;
    this.set('extra', e.extra, extra); e.extra.style.display = extra ? '' : 'none';

    // leaderboard
    if (e.board.style.display !== 'none') {
      const lead = r.order[0];
      for (const q of r.order) q.gsp = (q.gsp ?? q.sp) + (q.sp - (q.gsp ?? q.sp)) * .08; // smoothed speed: the gap is metres / average speed = seconds
      const rows = r.order.map((o, k) => {
        let gap = '';
        if (k > 0 && lead && !lead.finished) { const d = (lead.prog - o.prog) / Math.max(25, (lead.gsp + o.gsp) / 2); gap = o.lap < lead.lap - 1 ? `+${lead.lap - o.lap}L` : '+' + d.toFixed(1) + 's'; }
        return `<div class="${o === c ? 'me' : ''}${o.eliminated ? ' out' : ''}${o.dead > 0 ? ' dead' : ''}"><i>${k + 1}</i><u style="background:${o.color}"></u><em>${o.name}</em><s>${o.finished ? '🏁' : gap}</s></div>`;
      }).join('');
      this.set('board', e.board, rows);
    }
    // vitals
    const vit = (el, v, key) => {
      const s = Math.round(clamp(v, 0, 100)); if (this.cache[key] === s) return; this.cache[key] = s;
      el.style.setProperty('--v', s + '%'); el.classList.toggle('low', v < 25); el.lastElementChild.textContent = Math.round(v);
    };
    const dg = (el, v, key) => {
      const s = clamp(Math.round(v), 0, 100); if (this.cache['d' + key] === s) return; this.cache['d' + key] = s;
      el.style.setProperty('--v', s + '%'); el.classList.toggle('low', s < 25); el.firstElementChild.textContent = s;
    };
    dg(e.dHp, c.hp / PHYS.MAX_HP * 100, 'hp'); dg(e.dFu, c.fuel, 'fu'); dg(e.dTi, c.tire, 'ti');
    vit(e.hp, c.hp / PHYS.MAX_HP * 100, 'hp'); vit(e.fuel, c.fuel, 'fu'); vit(e.tire, c.tire, 'ti');
    // tyre compounds
    if (this.o.wear) {
      const key = c.compound + c.nextCompound + (c.inBox ? 1 : 0);
      if (this.cache.cmp !== key) {
        this.cache.cmp = key;
        for (const b of e.cmp.querySelectorAll('button')) { b.classList.toggle('on', b.dataset.c === c.compound); b.classList.toggle('sel', b.dataset.c === c.nextCompound && c.nextCompound !== c.compound); }
        e.cmp.lastElementChild.textContent = c.nextCompound !== c.compound ? 'NEXT STOP: ' + COMPOUNDS[c.nextCompound].n : COMPOUNDS[c.compound].n + ' FITTED';
      }
    }
    // item
    if (this.o.items) {
      const ic = c.item ? ITEMS[c.item].icon : '';
      if (this.cache.it !== ic) { this.cache.it = ic; e.itemIc.textContent = ic; e.item.classList.toggle('has', !!ic); if (ic) { e.item.classList.remove('pop'); void e.item.offsetWidth; e.item.classList.add('pop'); } }
    }
    // warnings
    let warn = '';
    if (c.dead > 0) warn = '<b class="big">WRECKED</b><small>Respawning…</small>';
    else if (c.wrongWay) warn = '<b class="big">WRONG WAY</b><small>Turn around · press R to reset</small>';
    this.set('warn', e.warn, warn);
    // pit messages
    let pm = '';
    if (c.inBox && !c.finished && c.dead <= 0) {
      // the pit goal is fixed when the car stops in the box (c.pitGoal / c.pitProg, set by the race)
      const G = c.pitGoal, lo = G ? c.pitProg * 100 : 0, tyres = G && r.wear && G.tire > G.from.tire;
      pm = lo < 99.5 ? `<b>PIT BOX · SERVICE</b><div class="pbar"><i style="width:${lo.toFixed(0)}%"></i></div><small>${r.wear ? `Fuel to full · hull repaired · tyres swap to your chosen compound, or only if under ${PHYS.TYRE_PIT_BELOW}% · +¼ nitro` : 'Hull repaired · +¼ nitro'}</small>`
        : `<b>SERVICE COMPLETE</b><small>${r.wear ? (tyres ? 'New ' + COMPOUNDS[c.compound].n.toLowerCase() + ' tyres · ' : 'Tyres kept · ') + 'full tank · ' : ''}hull repaired${r.mode === 'f1' ? '' : ' · +¼ nitro'}</small>`;
    } else if (r.wear && !c.finished && c.dead <= 0) {
      const w = []; if (c.fuel < 20) w.push('LOW FUEL'); if (c.tire < PHYS.TYRE_GRIP_BELOW) w.push('WORN TYRES'); if (c.hp < 25) w.push('HEAVY DAMAGE');
      if (w.length) pm = `<b>${w.join(' · ')}</b><small>Pit lane is on the right, just after the start line</small>`;
    }
    this.set('pit', e.pit, pm); e.pit.style.display = pm ? '' : 'none';
    // upcoming split: sign 80–260 m before the routes divide
    const T = r.track; let fk = null;
    if (T.forks.length && !c.finished) for (const f of T.forks) { const d = ((f.a - c.li + T.N) % T.N) * T.step; if (d > 0 && d < 260) { fk = f; break; } }
    const ft = fk ? (fk.name ? fk.name.toUpperCase() + ' · ' : '') + 'ROUTE SPLIT' : '';
    if (this.cache.fork !== ft) { this.cache.fork = ft; e.forkTxt.textContent = ft; e.fork.classList.toggle('on', !!ft); }
    // tutorial coach
    const co = r.tut ? r.tut.html : '';
    if (this.cache.coach !== co) { this.cache.coach = co; e.coach.innerHTML = co; e.coach.classList.toggle('on', !!co); }
    this.drawMap();
  }

  drawMap() {
    const r = this.race, x = this.e.map.getContext('2d'), S = this.MS, c = this.car;
    // heading-up: rotate the world so the car's direction of travel points to the top
    const cx = S / 2, cy = S * .58, th = c.h - Math.PI, cs = Math.cos(th), sn = Math.sin(th), pv = this.pv;
    x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, S, S);
    x.save(); x.beginPath(); x.arc(S / 2, S / 2, S / 2 - 2, 0, 7); x.clip();
    x.fillStyle = 'rgba(6,9,18,.72)'; x.fillRect(0, 0, S, S);
    // range rings
    x.strokeStyle = 'rgba(255,255,255,.07)'; x.lineWidth = 1; for (const k of [.33, .66]) { x.beginPath(); x.arc(cx, cy, S * k, 0, 7); x.stroke(); }
    // track image: world → radar = translate(cx,cy)·rotate(th)·scale(pv)·translate(-car)
    x.setTransform(cs * pv, sn * pv, -sn * pv, cs * pv, cx, cy);
    x.translate(-c.x, -c.z);
    x.drawImage(this.mapBase, this.mapO.x, this.mapO.z, this.mapBase.width / this.pxB, this.mapBase.height / this.pxB);
    x.setTransform(1, 0, 0, 1, 0, 0);
    const toS = (wx, wz) => { const dx = wx - c.x, dz = wz - c.z; return [cx + (dx * cs - dz * sn) * pv, cy + (dx * sn + dz * cs) * pv]; };
    // other cars: small arrows pointing where they drive (pinned to the rim when out of range)
    const dot = (wx, wz, h, rad, col) => {
      let [sx, sy] = toS(wx, wz); const dx = sx - S / 2, dy = sy - S / 2, d = Math.hypot(dx, dy), lim = S / 2 - 7;
      const off = d > lim; if (off) { sx = S / 2 + dx / d * lim; sy = S / 2 + dy / d * lim; }
      const ang = Math.atan2(Math.sin(h) * sn + Math.cos(h) * cs, Math.sin(h) * cs - Math.cos(h) * sn);
      carArrow(x, sx, sy, ang, off ? rad * .75 : rad, col);
    };
    if (r.ghostCar && r.ghostCar.mesh.visible) dot(r.ghostCar.mesh.position.x, r.ghostCar.mesh.position.z, r.ghostCar.mesh.rotation.y, 6, 'rgba(127,212,255,.8)');
    for (const o of r.cars) if (o !== c && !(o.dead > 0) && !o.eliminated && !o.netHidden) dot(o.x, o.z, o.h, o.player >= 0 || o.isHuman ? 8 : 7, o.color);
    if (r.items) for (const m of r.items.missiles) { const [sx, sy] = toS(m.g.position.x, m.g.position.z); x.fillStyle = '#ff3b4e'; x.fillRect(sx - 2, sy - 2, 4, 4); }
    x.restore();
    // rim + player arrow (always pointing up)
    x.beginPath(); x.arc(S / 2, S / 2, S / 2 - 2, 0, 7); x.lineWidth = 3; x.strokeStyle = 'rgba(255,255,255,.18)'; x.stroke();
    if (!(c.dead > 0)) carArrow(x, cx, cy, -Math.PI / 2, 11, '#ffcf1f', '#111');
    if (this.mapOpen) this.drawBigMap();
  }

  // ── full track map (M): whole layout, every car as an arrow ──
  setMap(open) {
    this.mapOpen = open;
    this.e.big.classList.toggle('on', open);
    if (open) {
      this.bigKey = null;
      const r = this.race;
      this.e.bigHint.textContent = (this.race.app.touch ? 'tap 🗺' : 'M') + ' to close';
      if (!this.e.bigLeg.innerHTML) this.e.bigLeg.innerHTML = legendHtml(r.track, { cars: true });
      this.drawBigMap();
    }
  }
  drawBigMap() {
    const cv = this.e.bigCv, T = this.race.track, dpr = Math.min(2, devicePixelRatio || 1);
    const W = Math.round(cv.clientWidth * dpr), H = Math.round(cv.clientHeight * dpr);
    if (W < 20 || H < 20) return;
    const key = W + 'x' + H;
    if (this.bigKey !== key) {
      // the track is drawn once per size into an offscreen image
      cv.width = W; cv.height = H; this.bigKey = key;
      const base = this.bigBase = document.createElement('canvas'); base.width = W; base.height = H;
      const bx = base.getContext('2d'), k = dpr * Math.max(.6, Math.min(1.3, Math.min(W, H) / dpr / 520));
      const px = fitTrack(bx, T, W, H, 26 * k);
      this.bigM = bx.getTransform();
      drawTrack(bx, T, px / k, 'big');
      this.bigK = k;
    }
    const x = cv.getContext('2d'), M = this.bigM, r = this.race, k = this.bigK;
    x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, W, H); x.drawImage(this.bigBase, 0, 0);
    const P = (wx, wz) => [M.a * wx + M.c * wz + M.e, M.b * wx + M.d * wz + M.f];
    const A = h => Math.atan2(M.b * Math.sin(h) + M.d * Math.cos(h), M.a * Math.sin(h) + M.c * Math.cos(h));
    if (r.ghostCar && r.ghostCar.mesh.visible) { const m = r.ghostCar.mesh, [sx, sy] = P(m.position.x, m.position.z); carArrow(x, sx, sy, A(m.rotation.y), 8 * k, 'rgba(127,212,255,.85)'); }
    const list = r.cars.filter(o => !(o.dead > 0) && !o.eliminated && !o.netHidden).sort((a, b) => (a === this.car) - (b === this.car));
    x.font = `800 ${Math.round(12 * k)}px "Barlow Condensed", sans-serif`; x.textAlign = 'center'; x.textBaseline = 'bottom';
    for (const o of list) {
      const me = o === this.car, [sx, sy] = P(o.x, o.z), sz = (me ? 13 : o.player >= 0 || o.isHuman ? 10 : 9) * k;
      if (me) { x.beginPath(); x.arc(sx, sy, sz * 1.5, 0, 7); x.fillStyle = 'rgba(255,207,31,.25)'; x.fill(); }
      carArrow(x, sx, sy, A(o.h), sz, me ? '#ffcf1f' : o.color, me ? '#111' : 'rgba(0,0,0,.85)');
      const label = me ? 'YOU' : o.player >= 0 || o.isHuman ? o.name : '';
      if (label) { x.lineWidth = 3 * k; x.strokeStyle = 'rgba(0,0,0,.75)'; x.strokeText(label.toUpperCase(), sx, sy - sz * 1.3); x.fillStyle = '#fff'; x.fillText(label.toUpperCase(), sx, sy - sz * 1.3); }
    }
  }

  layout(rect) { Object.assign(this.el.style, { left: rect.x + 'px', top: rect.y + 'px', width: rect.w + 'px', height: rect.h + 'px' }); }
  dispose() { this.el.remove(); }
}
