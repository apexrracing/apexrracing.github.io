import { trackPolylines } from './track.js';
// In-race HUD (one per local player viewport).
import { ITEMS, PHYS } from './config.js';
import { clamp, fmtTime, ordinal, fmtNum } from './utils.js';

const ARC = 251.3; // length of the speedo arc path

export class HUD {
  constructor(parent, race, car, opts) {
    this.race = race; this.car = car; this.o = opts;
    const el = this.el = document.createElement('div');
    el.className = 'hud' + (opts.split ? ' split' : '');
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
        <div class="h-vitals glass">
          <div class="vb v-hp"><span>HULL</span><div class="t"><i></i></div><b></b></div>
          <div class="vb v-fuel"><span>FUEL</span><div class="t"><i></i></div><b></b></div>
          <div class="vb v-tire"><span>TYRES</span><div class="t"><i></i></div><b></b></div>
        </div>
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
      <div class="h-br"><canvas class="h-map glass" width="200" height="200"></canvas></div>`;
    parent.appendChild(el);
    const q = s => el.querySelector(s);
    this.e = {
      pos: q('.h-pos b'), posN: q('.h-pos span'), posBox: q('.h-pos'), board: q('.h-board'), lap: q('.h-lap b'), lapN: q('.h-lap span'), lapBox: q('.h-lap'),
      times: q('.h-times'), extra: q('.h-extra'), count: q('.h-count'), banner: q('.h-banner'), bannerB: q('.h-banner b'), bannerS: q('.h-banner small'),
      warn: q('.h-warn'), toasts: q('.h-toasts'), pit: q('.h-pit'), item: q('.h-item'), itemIc: q('.h-item .ic'), vitals: q('.h-vitals'),
      hp: q('.v-hp'), fuel: q('.v-fuel'), tire: q('.v-tire'), fl: q('.h-speedo .fl'), spd: q('.sp b'), unit: q('.sp small'), gear: q('.gear b'),
      nitro: q('.nitro i'), nitroBox: q('.nitro'), drift: q('.h-drift'), driftPips: [...el.querySelectorAll('.h-drift i')], driftTxt: q('.h-drift span'),
      coach: q('.h-coach'), fork: q('.h-fork'), forkTxt: q('.h-fork span'),
      lines: q('.h-lines'), flash: q('.h-flash'), dmg: q('.h-dmg'), vig: q('.h-vignette'), map: q('.h-map'),
    };
    // speedo ticks
    let ticks = '';
    for (let k = 0; k <= 10; k++) { const a = Math.PI - k / 10 * Math.PI, c = Math.cos(a), s = Math.sin(a); ticks += `<line x1="${100 + c * 70}" y1="${100 - s * 70}" x2="${100 + c * 62}" y2="${100 - s * 62}"/>`; }
    q('.ticks').innerHTML = ticks;
    this.e.unit.textContent = opts.units === 'mph' ? 'MPH' : 'KM/H';
    if (!opts.wear) { this.e.fuel.style.display = this.e.tire.style.display = 'none'; }
    if (!opts.items) this.e.item.style.display = 'none';
    if (opts.mode === 'trial' || opts.mode === 'drift' || opts.mode === 'tutorial' || opts.split) this.e.board.style.display = 'none';
    this.cache = {}; this.flashV = 0; this.bannerT = 0; this.tick = 0;
    this.buildMap();
  }

  set(k, el, html) { if (this.cache[k] !== html) { this.cache[k] = html; el.innerHTML = html; } }

  buildMap() {
    const T = this.race.track, b = T.bounds, cv = document.createElement('canvas');
    cv.width = cv.height = 200; const x = cv.getContext('2d');
    const pad = 16, sc = (200 - pad * 2) / b.size;
    this.mx = px => (px - b.cx) * sc + 100; this.mz = pz => (pz - b.cz) * sc + 100;
    x.lineJoin = x.lineCap = 'round';
    const lines = trackPolylines(T, 3);
    const path = (w, col) => { x.beginPath(); for (const pl of lines) pl.forEach((p, k) => k ? x.lineTo(this.mx(p[0]), this.mz(p[1])) : x.moveTo(this.mx(p[0]), this.mz(p[1]))); x.lineWidth = w; x.strokeStyle = col; x.stroke(); };
    path(9, 'rgba(0,0,0,.55)'); path(5, 'rgba(255,255,255,.85)');
    // start line
    const s0 = T.pos(0, -T.w), s1 = T.pos(0, T.w);
    x.beginPath(); x.moveTo(this.mx(s0.x), this.mz(s0.z)); x.lineTo(this.mx(s1.x), this.mz(s1.z)); x.lineWidth = 3; x.strokeStyle = '#ffd23f'; x.stroke();
    this.mapBase = cv;
  }

  toast(text, kind = '') {
    const d = document.createElement('div'); d.className = 'toast ' + kind; d.textContent = text;
    this.e.toasts.prepend(d);
    while (this.e.toasts.children.length > 4) this.e.toasts.lastChild.remove();
    setTimeout(() => d.classList.add('out'), 1600); setTimeout(() => d.remove(), 2100);
  }
  banner(text, sub = '', t = 2) { this.e.bannerB.textContent = text; this.e.bannerS.textContent = sub; this.bannerT = t; this.e.banner.classList.add('on'); }
  flash(v = .9) { this.flashV = Math.max(this.flashV, v); }
  countdown(txt, cls = '') { this.e.count.textContent = txt; this.e.count.className = 'h-count ' + cls + (txt ? ' on' : ''); }

  update(dt) {
    const r = this.race, c = this.car, e = this.e;
    this.tick++;
    // banner timer
    if (this.bannerT > 0) { this.bannerT -= dt; if (this.bannerT <= 0) e.banner.classList.remove('on'); }
    this.flashV = Math.max(0, this.flashV - dt * 2); e.flash.style.opacity = this.flashV.toFixed(2);
    e.dmg.style.opacity = (c.hp < 30 ? (1 - c.hp / 30) * .7 * (.7 + .3 * Math.sin(performance.now() / 150)) : 0).toFixed(2);

    // speed
    const kmh = c.sp * 3.6, shown = this.o.units === 'mph' ? kmh * .6214 : kmh;
    e.spd.textContent = Math.round(shown);
    const f = clamp(kmh / 320, 0, 1);
    e.fl.style.strokeDashoffset = (ARC * (1 - f)).toFixed(1);
    e.fl.style.stroke = c.nitroOn || c.boostT > 0 ? '#3fd1ff' : `hsl(${130 - 130 * f},90%,55%)`;
    const eng = r.engineOf(c); e.gear.textContent = c.sp < .5 && c.ctl.brake > .2 && c.vf < .1 ? 'R' : (eng ? eng.gear : '-');
    e.nitro.style.width = (c.nitro * 100).toFixed(1) + '%';
    e.nitroBox.classList.toggle('on', c.nitroOn); e.nitroBox.classList.toggle('full', c.nitro > .99);
    // drift pips
    e.drift.classList.toggle('on', c.drifting);
    e.driftPips.forEach((p, k) => p.className = c.drifting && c.driftLevel > k ? 'l' + (k + 1) : '');
    // drift score (drift mode)
    if (r.mode === 'drift') {
      const ds = r.drift[c.player] || {};
      e.driftTxt.textContent = c.drifting ? `+${fmtNum(ds.cur || 0)}  ×${(ds.combo || 1).toFixed(1)}` : '';
    } else e.driftTxt.textContent = c.drifting && c.driftLevel ? ['', 'BLUE', 'ORANGE', 'PURPLE'][c.driftLevel] + ' SPARKS' : '';
    // speed lines & vignette
    const boosting = c.nitroOn || c.boostT > 0;
    e.lines.style.opacity = clamp((kmh - 180) / 140 + (boosting ? .5 : 0) + (c.drafting ? .25 : 0), 0, 1).toFixed(2);
    e.vig.classList.toggle('boost', boosting);

    if (this.tick % 3 !== 0 && r.started) { this.drawMap(); return; }

    // position / laps
    const n = r.activeCount();
    if (r.mode === 'trial' || r.mode === 'drift' || r.mode === 'tutorial') {
      this.set('pos', e.posBox, r.mode === 'tutorial' ? `<small>MODE</small><div><b class="sm">TUTORIAL</b></div>` : r.mode === 'drift' ? `<small>DRIFT SCORE</small><div><b class="sm">${fmtNum((r.drift[c.player] || {}).total || 0)}</b></div>` : `<small>MODE</small><div><b class="sm">TIME TRIAL</b></div>`);
    } else {
      const p = c.finished ? c.finalPos : r.order.indexOf(c) + 1;
      this.set('pos', e.posBox, `<small>POSITION</small><div><b>${p}</b><span>/${n}</span></div>`);
    }
    const lapShown = clamp(c.lap, 1, r.laps === Infinity ? 1e9 : r.laps);
    if (r.mode === 'elim') this.set('lap', e.lapBox, `<small>ELIMINATION IN</small><div><b class="${r.elimT < 6 ? 'hot' : ''}">${Math.ceil(r.elimT)}</b><span>s</span></div>`);
    else this.set('lap', e.lapBox, `<small>LAP</small><div><b>${Math.max(1, lapShown)}</b>${r.laps === Infinity ? '' : `<span>/${r.laps}</span>`}</div>`);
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
      const rows = r.order.map((o, k) => {
        let gap = '';
        if (k > 0 && lead) { const d = (lead.prog - o.prog) / Math.max(20, lead.sp || 20); gap = o.lap < lead.lap - 1 ? `+${lead.lap - o.lap}L` : '+' + d.toFixed(1); }
        return `<div class="${o === c ? 'me' : ''}${o.eliminated ? ' out' : ''}${o.dead > 0 ? ' dead' : ''}"><i>${k + 1}</i><u style="background:${o.color}"></u><em>${o.name}</em><s>${o.finished ? '🏁' : gap}</s></div>`;
      }).join('');
      this.set('board', e.board, rows);
    }
    // vitals
    const vit = (el, v, key) => {
      el.style.setProperty('--v', clamp(v, 0, 100).toFixed(0) + '%'); el.classList.toggle('low', v < 25);
      const s = Math.round(v); if (this.cache[key] !== s) { this.cache[key] = s; el.lastElementChild.textContent = s; }
    };
    vit(e.hp, c.hp / PHYS.MAX_HP * 100, 'hp'); vit(e.fuel, c.fuel, 'fu'); vit(e.tire, c.tire, 'ti');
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
    if (r.wear && !c.finished && c.dead <= 0) {
      if (c.inPit && (c.fuel < 99.5 || c.tire < 99.5 || c.hp < 99.5)) pm = `<b>PIT SERVICE</b><div class="pbar"><i style="width:${Math.min(c.fuel, c.tire).toFixed(0)}%"></i></div><small>Refuelling · tyres · repairs</small>`;
      else { const w = []; if (c.fuel < 20) w.push('LOW FUEL'); if (c.tire < 30) w.push('WORN TYRES'); if (c.hp < 25) w.push('HEAVY DAMAGE'); if (w.length) pm = `<b>${w.join(' · ')}</b><small>Pit lane is on the right, just after the start line</small>`; }
    }
    this.set('pit', e.pit, pm); e.pit.style.display = pm ? '' : 'none';
    // upcoming split: sign 80–260 m before the routes divide
    const T = r.track; let fk = null;
    if (T.forks.length && !c.finished) for (const f of T.forks) { const d = ((f.a - c.li + T.N) % T.N) * T.step; if (d > 0 && d < 260) { fk = f; break; } }
    const ft = fk ? (fk.name ? fk.name.toUpperCase() + ' · ' : '') + 'ROUTE SPLIT' + (fk.jump ? ` · JUMP ON THE ${fk.jump === 'L' ? 'LEFT' : 'RIGHT'}` : '') : '';
    if (this.cache.fork !== ft) { this.cache.fork = ft; e.forkTxt.textContent = ft; e.fork.classList.toggle('on', !!ft); }
    // tutorial coach
    const co = r.tut ? r.tut.html : '';
    if (this.cache.coach !== co) { this.cache.coach = co; e.coach.innerHTML = co; e.coach.classList.toggle('on', !!co); }
    this.drawMap();
  }

  drawMap() {
    const r = this.race, x = this.e.map.getContext('2d');
    x.clearRect(0, 0, 200, 200); x.drawImage(this.mapBase, 0, 0);
    const list = r.cars.filter(o => o !== this.car && !(o.dead > 0) && !o.eliminated);
    if (r.ghostCar && r.ghostCar.mesh.visible) { x.fillStyle = 'rgba(127,212,255,.8)'; x.beginPath(); x.arc(this.mx(r.ghostCar.mesh.position.x), this.mz(r.ghostCar.mesh.position.z), 4, 0, 7); x.fill(); }
    for (const o of list) { x.fillStyle = o.color; x.strokeStyle = '#000'; x.lineWidth = 1.5; x.beginPath(); x.arc(this.mx(o.x), this.mz(o.z), o.player >= 0 ? 5.5 : 4.2, 0, 7); x.fill(); x.stroke(); }
    if (r.items) for (const m of r.items.missiles) { x.fillStyle = '#ff3b4e'; x.fillRect(this.mx(m.g.position.x) - 2, this.mz(m.g.position.z) - 2, 4, 4); }
    const c = this.car;
    if (!(c.dead > 0)) {
      const px = this.mx(c.x), pz = this.mz(c.z), h = c.h;
      x.save(); x.translate(px, pz); x.rotate(-h + Math.PI);
      x.beginPath(); x.moveTo(0, -8); x.lineTo(6, 6); x.lineTo(-6, 6); x.closePath(); x.fillStyle = '#ff3b3b'; x.fill(); x.strokeStyle = '#fff'; x.lineWidth = 2; x.stroke(); x.restore();
    }
  }

  layout(rect) { Object.assign(this.el.style, { left: rect.x + 'px', top: rect.y + 'px', width: rect.w + 'px', height: rect.h + 'px' }); }
  dispose() { this.el.remove(); }
}
