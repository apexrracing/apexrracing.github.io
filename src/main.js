// Entry point: renderer, main loop, app state machine, rewards & achievements.
import * as THREE from 'three';
import { missionsAfterRace } from './missions.js';
import { CARS, TRACKS, CUPS, POINTS, DIFFICULTY, ACHIEVEMENTS, badgeHtml, levelReward, SKINS } from './config.js';
import { profile, save, saveNow, level, unlock, payLevels, grantSkin } from './save.js';
import { initInput, pollInput, endFrame, pausePressed, isTouchDevice, setupTouch, resetTouch, touchMap } from './input.js';
import { initAudio, setVolumes, suspendAudio, sfx, music } from './audio.js';
import { Race } from './race.js';
import { Menu } from './menu.js';
import { lockZoom, fsApi, isFullscreen, enterFullscreen } from './fullscreen.js';
import { net } from './net.js';
import { EVENTS, dayKey, addDays, goalMet, streakBonus } from './events.js';
import { initCloud, cloud } from './cloud.js';
import { $, ordinal, fmtNum, rnd } from './utils.js';

const renderer = new THREE.WebGLRenderer({ canvas: $('gl'), antialias: true, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const P = profile();
const app = {
  renderer, profile: P, get settings() { return P.settings; }, hudRoot: $('hudRoot'), state: 'title', race: null, net,
  save, saveNow,
  achieve(id) {
    unlock(id, () => {
      const a = ACHIEVEMENTS.find(x => x.id === id); if (!a) return;
      sfx.achievement(); globalToast(badgeHtml(id, 'big'), 'ACHIEVEMENT UNLOCKED', a.n + ' — badge unlocked, wear it from Records');
    });
  },
  applySettings() {
    const s = P.settings;
    const pr = s.quality === 'high' ? Math.min(devicePixelRatio, 2) : s.quality === 'medium' ? Math.min(devicePixelRatio, 1.25) : .85;
    autoQ.base = pr; autoQ.scale = 1; autoQ.apply();
    renderer.shadowMap.enabled = s.quality !== 'low';
    if (app.menu) app.menu.shadowDirty = true;
    renderer.setSize(innerWidth, innerHeight, false);
    setVolumes({ master: s.master, music: s.music, sfx: s.sfx, engine: s.engine });
    $('fps').style.display = s.fps ? 'block' : 'none';
    const touchOn = s.touch === 'on' || (s.touch === 'auto' && isTouchDevice());
    app.touch = touchOn;
    save();
  },
  startRace, onRaceEnd, quitRace, pause, globalToast,
};
if (import.meta.env.DEV) window.__app = app; // console debugging in dev builds only

function globalToast(icon, title, text) {
  const d = document.createElement('div'); d.className = 'gtoast';
  d.innerHTML = `<div class="ic">${icon}</div><div><b>${title}</b><small>${text}</small></div>`;
  $('toastRoot').appendChild(d);
  setTimeout(() => { d.style.transition = 'all .4s'; d.style.opacity = 0; d.style.transform = 'translateY(-20px)'; }, 3600);
  setTimeout(() => d.remove(), 4100);
}

const menu = new Menu(app);
app.menu = menu;

// ── race lifecycle ──
const TIPS = [
  'Hold DRIFT while steering into a corner — keep it going for blue, orange then purple sparks, then release for a turbo.',
  'Tuck in behind a rival to slipstream: you gain speed and nitro.',
  'Press throttle right as the last red light goes out for a PERFECT START.',
  'Airtime refills nitro. Land straight to avoid damage.',
  'The pit lane is on the right, just after the start line. Drive through it to refuel, change tyres and repair.',
  'Rally cars and the Monster Truck keep their grip on gravel and grass.',
  'Press C to cycle cameras and B to look behind you.',
  'Missiles follow the track — a Shield blocks one hit.',
  'In Time Trial your best lap is saved as a ghost. Beat it!',
];

function startRace(cfg) {
  initAudio();
  $('ldTip').textContent = TIPS[Math.floor(rnd() * TIPS.length)];
  $('loading').classList.add('on');
  menu.hide();
  setTimeout(() => {
    try {
      if (app.race) { app.race.dispose(); app.race = null; }
      app.lastCfg = cfg;
      app.race = new Race(cfg, app);
      app.state = 'race';
      resetTouch();
      $('touch').classList.toggle('on', !!app.touch);
      $('touch').classList.toggle('f1', cfg.mode === 'f1'); // F1: gas, brake and steering only
      if (app.touch && !$('touch').firstChild) setupTouch($('touch'));
      ensurePauseButton();
    } catch (e) {
      console.error(e);
      alert('Could not build the race: ' + e.message);
      app.state = 'menu'; menu.show('main');
    }
    $('loading').classList.remove('on');
  }, 60);
}

function ensurePauseButton() {
  let b = document.querySelector('.touch-pause');
  if (!app.touch) { if (b) b.remove(); return; }
  if (!b) { b = document.createElement('button'); b.className = 'touch-pause'; b.textContent = '❚❚'; b.onclick = () => pause(true); document.body.appendChild(b); }
  let m = document.querySelector('.touch-mapbtn');
  if (!m) { m = document.createElement('button'); m.className = 'touch-mapbtn'; m.textContent = '🗺'; m.title = 'Track map'; m.addEventListener('pointerdown', e => { e.preventDefault(); touchMap(); }); document.body.appendChild(m); }
}

function quitRace(to = 'main') {
  const wasOnline = app.race && app.race.online;
  if (app.race) { app.race.dispose(); app.race = null; }
  if (wasOnline && net.status === 'lobby') net.setStatus('lobby');
  $('touch').classList.remove('on');
  for (const s of ['.touch-pause', '.touch-mapbtn']) { const b = document.querySelector(s); if (b) b.remove(); }
  app.state = 'menu';
  suspendAudio(false);
  if (to) menu.show(to);
}

function pause(on) {
  const r = app.race; if (!r || r.resultsShown) return;
  if (r.online) {
    // the world can't stop for everyone else: just open the menu and lift our hands off
    if (on === undefined) on = !r.inputBlocked;
    r.inputBlocked = on;
    if (on) menu.pauseOverlay(); else menu.closeOverlay();
    return;
  }
  if (on === undefined) on = !r.paused;
  r.setPaused(on);
  if (on) { music.setIntensity(0); menu.pauseOverlay(); }
  else { menu.closeOverlay(); music.setIntensity(1); }
}

// ── rewards ──
const BASE = [2500, 1800, 1400, 1100, 900, 750, 600, 500, 420, 360, 300, 260];
function onRaceEnd(res) {
  const cfg = app.lastCfg;
  if (res.online && net.status === 'lobby') net.setStatus('lobby');
  const me = res.rows.find(r => r.player === 0);
  const out = { res, cfg, credits: 0, xp: 0, lines: [] };
  const diffR = DIFFICULTY[cfg.diff ?? 1].reward;
  if (me) {
    let cr = 0;
    if (res.mode === 'tutorial') { cr = P.tutDone ? 100 : 1500; out.lines.push(P.tutDone ? 'Tutorial lap' : 'Tutorial complete · first-time bonus'); P.tutDone = true; }
    else if (res.mode === 'trial') { cr = res.newRecord ? 600 : 150; out.lines.push(res.newRecord ? 'New track record' : 'Practice bonus'); }
    else if (res.mode === 'drift') { cr = Math.round((res.drift[0] || 0) / 30); out.lines.push('Drift score ' + fmtNum(res.drift[0] || 0)); }
    else {
      const lapsF = Math.max(.7, Math.min(2, (cfg.laps || 3) / 3));
      const fieldF = Math.max(.4, (res.rows.length - 1) / 7);
      cr = Math.round((BASE[me.pos - 1] || 200) * diffR * lapsF * fieldF);
      out.lines.push(`${ordinal(me.pos)} place · ${DIFFICULTY[cfg.diff].n}`);
      if (res.newRecord) { cr += 400; out.lines.push('Track record +400'); }
      if (me.dmg < 5 && me.pos === 1) { cr += 300; out.lines.push('Flawless +300'); }
      // win streak: every win in a row adds +10% credits (up to +50%). Losing a streak of 2+ leaves ONE rematch:
      // win the next race and the streak carries on as if nothing happened
      if (!res.online && res.rows.length > 1) {
        const S = P.winStreak ||= { n: 0, save: 0, best: 0 };
        if (me.pos === 1) {
          const saved = S.save > 0; S.n = (saved ? S.save : S.n) + 1; S.save = 0; S.best = Math.max(S.best || 0, S.n);
          const b = Math.round(cr * Math.min(.5, (S.n - 1) * .1));
          if (b > 0) { cr += b; out.lines.push(`🔥 ${S.n} wins in a row +₵${fmtNum(b)}`); }
          out.streak = { n: S.n, saved };
        } else if (S.save > 0) { out.streak = { lost: S.save }; S.save = 0; S.n = 0; }
        else if (S.n >= 2) { S.save = S.n; S.n = 0; out.streak = { atRisk: S.save }; }
        else S.n = 0;
        // near miss: finished just behind someone
        const ahead = me.pos > 1 && res.rows[me.pos - 2];
        if (ahead && me.time != null && ahead.time != null && me.time - ahead.time <= 2) out.close = { name: ahead.name, gap: Math.max(.01, me.time - ahead.time), pos: me.pos - 1 };
      }
    }
    out.credits = cr; out.xp = Math.round(cr / 4 + 60);
    P.credits += cr; P.xp += out.xp;
    // stats
    P.stats.races++;
    if (res.mode !== 'trial' && res.mode !== 'drift' && res.mode !== 'tutorial') {
      if (me.pos === 1) P.stats.wins++;
      if (me.pos <= 3) P.stats.podiums++;
    }
    for (const k in res.statDelta) P.stats[k] = (P.stats[k] || 0) + res.statDelta[k];
    if (res.mode === 'drift') P.stats.driftBest = Math.max(P.stats.driftBest || 0, res.drift[0] || 0);
    P.stats.km += res.distance / 1000;
    // achievements
    const racing = res.mode === 'race' || res.mode === 'f1' || res.mode === 'skill' || res.mode === 'items';
    if (racing && me.pos === 1) {
      app.achieve('first_win');
      if (TRACKS[cfg.track]?.id === 'moon') app.achieve('moonshot');
      if (me.dmg < 5) app.achieve('flawless');
      if (me.lastAfterLap1) app.achieve('comeback');
      if (cfg.diff === 3) app.achieve('insane_win');
    }
    if (P.stats.podiums >= 5) app.achieve('podium5');
    if ((P.stats.missileHits || 0) >= 5) app.achieve('missile5');
  }
  // career
  if (cfg.cup) {
    const C = P.career;
    if (C && C.cup === cfg.cup) {
      for (const r of res.rows) C.pts[r.name] = (C.pts[r.name] || 0) + (POINTS[r.pos - 1] || 0);
      C.results.push(res.rows.map(r => ({ name: r.name, pos: r.pos })));
      C.idx++;
      const cup = CUPS.find(c => c.id === cfg.cup);
      if (C.idx >= cup.races.length) {
        const table = Object.entries(C.pts).sort((a, b) => b[1] - a[1]);
        const myPos = table.findIndex(([n]) => n === P.name) + 1;
        out.cupDone = { cup, table, myPos };
        const prev = P.cups[cup.id];
        if (!prev || myPos < prev) P.cups[cup.id] = myPos;
        if (myPos <= 3) { const prize = Math.round(cup.prize * [1, .5, .25][myPos - 1]); P.credits += prize; out.cupDone.prize = prize; }
        if (myPos === 1) app.achieve('cup_' + cup.id);
        P.career = null;
      }
    }
  }
  // daily event: the goal pays once per day, the streak adds to the credits
  if (cfg.event && !res.online && me && Number.isInteger(cfg.eventIdx) && EVENTS[cfg.eventIdx]) {
    const EV = P.events, key = cfg.eventKey || dayKey(), ev = EVENTS[cfg.eventIdx];
    if (EV.done[key] == null) {
      const ok = goalMet(ev.goal, res, me);
      out.event = { ev, ok, lines: [] };
      if (ok) {
        EV.streak = EV.last === addDays(key, -1) ? EV.streak + 1 : 1; EV.last = key; EV.done[key] = me.pos;
        for (const k of Object.keys(EV.done)) if (k < addDays(key, -60)) delete EV.done[k];
        const bonus = streakBonus(EV.streak - 1), r = ev.reward, cr = Math.round(r.cr * (1 + bonus));
        P.credits += cr; P.xp += r.xp; out.credits += cr; out.xp += r.xp;
        out.event.lines.push('+₵' + fmtNum(cr) + (bonus ? ` (streak +${Math.round(bonus * 100)}%)` : ''), '+' + r.xp + ' XP', '🔥 streak ' + EV.streak);
        if (r.skin && grantSkin(r.skin)) { const k = SKINS.find(x => x.id === r.skin); out.event.lines.push('🎨 skin: ' + k.n); P.skinSel[k.car] = P.skinSel[k.car] || k.id; }
        if (r.car && !P.owned.includes(r.car)) { P.owned.push(r.car); out.event.lines.push('🚗 car: ' + CARS.find(c => c.id === r.car).n); }
        for (const t of r.tracks || []) if (!EV.tracks.includes(t)) { EV.tracks.push(t); out.event.lines.push('🏁 track unlocked: ' + TRACKS.find(x => x.id === t).n); }
        sfx.achievement(); globalToast('📅', 'EVENT COMPLETE', out.event.lines.join(' · '));
      }
    }
  }
  // missions (from level 5): progress from this race, XP for every mission finished
  if (me) {
    const mdone = missionsAfterRace({ mode: res.mode, online: !!res.online, pos: me.pos, dmg: me.dmg ?? 100, track: cfg.track, diff: cfg.diff ?? 1, drift: res.drift?.[0] || 0, km: (res.distance || 0) / 1000, missiles: res.statDelta?.missileHits || 0 });
    if (mdone.length) {
      const xp = mdone.reduce((a, m) => a + m.xp, 0); out.missions = mdone; out.xp += xp;
      sfx.achievement(); globalToast('🎯', mdone.length > 1 ? `${mdone.length} MISSIONS COMPLETE` : 'MISSION COMPLETE', `${mdone.map(m => m.text).join(' · ')} · +${fmtNum(xp)} XP`);
    }
  }
  // level-ups pay credits (once per level, also after a code raised the level)
  const paid = payLevels();
  if (paid.length) {
    const cr = paid.reduce((a, l) => a + levelReward(l), 0);
    out.levelUp = { to: level(), credits: cr };
    sfx.levelUp(); globalToast('⭐', 'LEVEL ' + level() + '!', `+₵${fmtNum(cr)} · check the level screen for new unlocks`);
  }
  saveNow();
  menu.results(out);
}

// ── auto quality ──
// When the frame rate stays under ~45 fps, render at a lower resolution (down to 55% of the
// quality setting); when it holds ~58+ again, step back up. A step down right after a step up
// means the machine sits on the edge: then stay down for a minute instead of flickering.
const autoQ = {
  base: 1, scale: 1, ema: 1 / 60, slow: 0, fast: 0, lastUp: -1e9, holdUntil: 0,
  apply() { renderer.setPixelRatio(this.base * this.scale); renderer.setSize(innerWidth, innerHeight, false); },
  tick(dt, now) {
    if (document.hidden || !dt) return;
    this.ema += (dt - this.ema) * .05;
    if (this.ema > 1 / 45) { this.slow += dt; this.fast = 0; } else if (this.ema < 1 / 58) { this.fast += dt; this.slow = 0; } else this.slow = this.fast = 0;
    if (this.slow > 1.5 && this.scale > .56) {
      if (now - this.lastUp < 10000) this.holdUntil = now + 60000;
      this.scale = Math.max(.55, this.scale * .85); this.apply(); this.slow = 0; this.ema = 1 / 60;
    } else if (this.fast > 6 && this.scale < 1 && now > this.holdUntil) {
      this.scale = Math.min(1, this.scale / .85); this.apply(); this.fast = 0; this.lastUp = now;
    }
  },
};

// ── main loop ──
let last = performance.now(), fpsAcc = 0, fpsN = 0;
function loop(t) {
  requestAnimationFrame(loop);
  const dt = Math.min(.05, (t - last) / 1000 || 0); last = t;
  autoQ.tick(dt, t);
  pollInput();
  if (app.state === 'race' && app.race) {
    if (pausePressed() && !app.race.resultsShown && !menu.overlayBlocking()) pause();
    menu.keys(true);
    app.race.update(dt);
    app.race.render();
  } else {
    menu.update(dt);
    menu.keys(false);
    menu.render();
  }
  endFrame();
  fpsAcc += dt; fpsN++;
  if (fpsAcc > .5) { $('fps').textContent = Math.round(fpsN / fpsAcc) + ' fps'; fpsAcc = 0; fpsN = 0; }
}

addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight, false); if (app.race) app.race.resize(); menu.resize(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && app.state === 'race' && app.race && !app.race.paused && !app.race.online) pause(true); });
addEventListener('beforeunload', () => net.close(true));

initInput();
lockZoom();
// first tap: go fullscreen where the browser allows it (needs a user gesture)
addEventListener('pointerup', () => { if (P.settings.autoFull && fsApi() && !isFullscreen()) enterFullscreen(); }, { passive: true });
app.applySettings();
menu.show('title');
// Firebase (sign-in, leaderboards, cloud save) starts once the title screen is up and the browser is
// idle, or at the first key/tap, so its set-up never competes with the first frames
{
  let started = false;
  const start = () => { if (started) return; started = true; removeEventListener('pointerdown', start); removeEventListener('keydown', start); initCloud(); };
  addEventListener('pointerdown', start, { passive: true }); addEventListener('keydown', start);
  if (window.requestIdleCallback) requestIdleCallback(start, { timeout: 2500 }); else setTimeout(start, 1200);
}
// refresh the screen when leaderboard data or the account changes (menus only, never mid-race)
cloud.on(() => { if (app.state !== 'race') menu.cloudChanged(); });
requestAnimationFrame(loop);
