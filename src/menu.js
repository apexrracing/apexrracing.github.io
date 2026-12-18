// All front-end screens plus the 3D showroom that sits behind them.
import * as THREE from 'three';
import { CARS, TRACKS, THEMES, CUPS, DIFFICULTY, UPGRADES, ACHIEVEMENTS, BOT_COLORS, POINTS, MAX_BOTS, botName, MAX_LEVEL, PAINT_LVL, levelReward, BADGES, MAX_BADGES, badgeHtml, badgesHtml, NAME_FREE, NAME_COST, XL_SCALE, trackDef, trackKey, SKINS, skinById, skinsOf, SKILL_ID } from './config.js';
import { buildTrack } from './track.js';
import { drawTrack, fitTrack, trackStats, legendHtml } from './mapdraw.js';
import { buildCar, repaint, disposeCar } from './carModels.js';
import { getEnvMap } from './world.js';
import { profile, save, saveNow, level, levelXp, upgradesOf, paintOf, skinOf, ownsSkin, grantSkin, resetProfile, owns, cupOpen, trackOpen, isFull, carLevelOk, ownerTier, setMode, redeem, badgeOk, myBadges, toggleBadge, nickCost, renameNick } from './save.js';
import { tryCode, calibAvailable } from './calib.js';
import { missionBoard, missionsOpen, openMissionCount, MISSION_LVL, PER_LEVEL, MISSION_SHARE } from './missions.js';
import { initAudio, sfx, music } from './audio.js';
import { EVENTS, dayKey, eventOn, eventIndex, addDays, eventDate, msToMidnight, goalText, eventCfg, streakBonus, STREAK_MAX } from './events.js';
import { keyPressed, anyPadPressed, KEY_HELP, isTouchDevice } from './input.js';
import { $, clamp, fmtTime, ordinal, fmtNum, rnd } from './utils.js';
import { fsApi, isFullscreen, isStandalone, isIOS, toggleFullscreen } from './fullscreen.js';
import { net, newCode, cleanCode, MAX_PLAYERS, CODE_LEN } from './net.js';
import { mergeBoard } from './fakeboard.js';
import { cloud, validName, NAME_HELP, fetchBoard, lbCached, flushLeaderboard, signInGoogle, signOutCloud } from './cloud.js';

const T = THREE;
const esc = v => String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
const PAL = ['#f2f2f2', '#b9bdc6', '#3a3d46', '#111111', '#d8262f', '#ff6b3d', '#f08c2b', '#ffd23f', '#c9d93a', '#3fb36b', '#17a2b8', '#2fa8ff', '#2f4fd8', '#7a2bd8', '#ff5fa2', '#8a5a32'];
const TROPHY = { rookie: '🥉', pro: '🥈', expert: '🎖️', elite: '🥇', legend: '🏆' };
const WEATHERS = [
  ['auto', 'Auto', 'Track default', 'linear-gradient(160deg,#4a5a9a 0%,#d08a5a 100%)'],
  ['clear', 'Clear', 'Dry, full grip', 'linear-gradient(160deg,#2f8fe8 0%,#9fd4ff 60%,#ffe2a0 100%)'],
  ['rain', 'Rain', 'Wet, −12% grip', 'linear-gradient(160deg,#36404c 0%,#6c7884 100%)'],
  ['night', 'Night', 'Headlights on', 'linear-gradient(160deg,#03061a 0%,#1a1f5a 100%)'],
  ['snow', 'Snow', 'Cold, −6% grip', 'linear-gradient(160deg,#8fb8d8 0%,#eef6ff 100%)'],
];
const WX_ICON = {
  auto: '<svg viewBox="0 0 32 32"><circle cx="13" cy="13" r="6" fill="#ffd23f"/><path d="M11 24h13a5 5 0 0 0 0-10 7 7 0 0 0-13 2 4 4 0 0 0 0 8z" fill="#fff"/></svg>',
  clear: '<svg viewBox="0 0 32 32"><g stroke="#ffd23f" stroke-width="2.4" stroke-linecap="round"><path d="M16 3v4M16 25v4M3 16h4M25 16h4M6.8 6.8l2.8 2.8M22.4 22.4l2.8 2.8M6.8 25.2l2.8-2.8M22.4 9.6l2.8-2.8"/></g><circle cx="16" cy="16" r="6.5" fill="#ffd23f"/></svg>',
  rain: '<svg viewBox="0 0 32 32"><path d="M9 19h15a5 5 0 0 0 0-10 7 7 0 0 0-13 2 4 4 0 0 0-2 8z" fill="#dfe8f0"/><g stroke="#6fc3ff" stroke-width="2.2" stroke-linecap="round"><path d="M11 23l-2 5M17 23l-2 5M23 23l-2 5"/></g></svg>',
  night: '<svg viewBox="0 0 32 32"><path d="M21 4a12 12 0 1 0 7 19A10 10 0 0 1 21 4z" fill="#e8e6ff"/><circle cx="8" cy="7" r="1.2" fill="#fff"/><circle cx="12" cy="3.5" r=".8" fill="#fff"/></svg>',
  snow: '<svg viewBox="0 0 32 32"><g stroke="#fff" stroke-width="2.2" stroke-linecap="round"><path d="M16 4v24M5.6 10l20.8 12M5.6 22L26.4 10"/><path d="M13 6l3 3 3-3M13 26l3-3 3 3"/></g></svg>',
};

// Patch the live DOM to match freshly rendered HTML: no flicker, no replayed animations,
// scroll positions, focus and already-drawn canvases are kept.
function morph(a, b) {
  if (a.nodeType !== b.nodeType || a.nodeName !== b.nodeName) { a.replaceWith(b); return; }
  if (a.nodeType === 3 || a.nodeType === 8) { if (a.nodeValue !== b.nodeValue) a.nodeValue = b.nodeValue; return; }
  if (a.nodeType !== 1) return;
  const keep = a.tagName === 'CANVAS' && a._fit ? ['width', 'height'] : [];
  for (const at of [...a.attributes]) if (!b.hasAttribute(at.name)) a.removeAttribute(at.name);
  for (const at of [...b.attributes]) if (!keep.includes(at.name) && a.getAttribute(at.name) !== at.value) a.setAttribute(at.name, at.value);
  if (a.tagName === 'INPUT' && document.activeElement !== a && a.value !== (b.getAttribute('value') ?? '')) a.value = b.getAttribute('value') ?? '';
  if (a.tagName === 'CANVAS') return;
  const ac = [...a.childNodes], bc = [...b.childNodes];
  for (let k = 0; k < bc.length; k++) { if (k < ac.length) morph(ac[k], bc[k]); else a.appendChild(bc[k]); }
  for (let k = bc.length; k < ac.length; k++) ac[k].remove();
}
const hsv2hex = (h, s, v) => { const f = n => { const k = (n + h / 60) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); }; return '#' + [f(5), f(3), f(1)].map(c => Math.round(c * 255).toString(16).padStart(2, '0')).join(''); };
const hex2hsv = hex => {
  const n = parseInt(hex.slice(1), 16), r = (n >> 16 & 255) / 255, g = (n >> 8 & 255) / 255, b = (n & 255) / 255;
  const mx = Math.max(r, g, b), d = mx - Math.min(r, g, b);
  let h = 0; if (d) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: (h * 60 + 360) % 360, s: mx ? d / mx : 0, v: mx };
};

export class Menu {
  constructor(app) {
    this.app = app; this.P = profile(); this.ui = $('ui');
    this.trackCache = {}; this.thumbCache = {};
    this.screen = null; this.params = {}; this.sel = 0;
    this.buildShowroom();
    this.ui.addEventListener('click', e => this.onClick(e));
    this.ui.addEventListener('input', e => this.onInput(e));
    this.ui.addEventListener('wheel', e => {
      const st = e.target.closest && e.target.closest('.tracks, [data-hscroll]'); if (!st) return;
      const d = Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
      if (d) { e.preventDefault(); st.scrollLeft += d * (e.deltaMode === 1 ? 40 : 1); }
    }, { passive: false });
    this.ui.addEventListener('pointerdown', e => { if (e.target.closest('[data-drag]')) { e.preventDefault(); this.pickerDrag(e); } });
    // the mouse takes over from the keyboard: drop the keyboard highlight on the main menu
    this.ui.addEventListener('pointermove', e => { if (e.pointerType === 'mouse' && this.kbSel && this.screen === 'main') { this.kbSel = false; this.ui.querySelectorAll('.mm-item.sel').forEach(x => x.classList.remove('sel')); } });
    this.ui.addEventListener('change', e => { if (e.target.classList.contains('cp-hex')) this.pickerApply(true); if (e.target.id === 'onick') this.nickChanged(); });
    this.ui.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'ocode') { e.preventDefault(); e.stopPropagation(); this.joinLobby(); } });
    net.on((k, d) => this.onNet(k, d));
    this.pendingJoin = cleanCode(new URLSearchParams(location.search).get('join'));
    this.ui.addEventListener('pointerover', e => { if (e.target.closest && e.target.closest('.mm-item,.btn,.tc,.g-car,.cup')) { if (this._hov !== e.target) { this._hov = e.target; sfx.hover(); } } });
  }

  // ── showroom ──
  buildShowroom() {
    const s = this.scene = new T.Scene();
    const bg = document.createElement('canvas'); bg.width = 2; bg.height = 512; const x = bg.getContext('2d');
    const g = x.createLinearGradient(0, 0, 0, 512); g.addColorStop(0, '#f6f4f0'); g.addColorStop(.6, '#e4e0d9'); g.addColorStop(1, '#cfc9bf'); x.fillStyle = g; x.fillRect(0, 0, 2, 512);
    const bt = new T.CanvasTexture(bg); bt.colorSpace = T.SRGBColorSpace; s.background = bt;
    s.environment = getEnvMap(this.app.renderer); s.environmentIntensity = 1;
    s.add(new T.HemisphereLight(0xffffff, 0xb8b0a4, 1.3));
    const key = new T.DirectionalLight(0xfff6ea, 2.4); key.position.set(5, 10, 6); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.radius = 6;
    Object.assign(key.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6 }); s.add(key);
    const rim = new T.DirectionalLight(0xffffff, 1.2); rim.position.set(-6, 4, -6); s.add(rim);
    const rim2 = new T.DirectionalLight(0xffd9c4, .9); rim2.position.set(6, 2, -5); s.add(rim2);
    const floorTex = document.createElement('canvas'); floorTex.width = floorTex.height = 512; const f = floorTex.getContext('2d');
    const rg = f.createRadialGradient(256, 256, 20, 256, 256, 256); rg.addColorStop(0, '#d6d1c9'); rg.addColorStop(.55, '#e2ded7'); rg.addColorStop(1, '#e4e0d900'); f.fillStyle = rg; f.fillRect(0, 0, 512, 512);
    f.strokeStyle = '#00000010'; for (let i = 0; i < 512; i += 32) { f.beginPath(); f.moveTo(i, 0); f.lineTo(i, 512); f.moveTo(0, i); f.lineTo(512, i); f.stroke(); }
    const ft = new T.CanvasTexture(floorTex); ft.colorSpace = T.SRGBColorSpace;
    const floor = new T.Mesh(new T.PlaneGeometry(40, 40).rotateX(-Math.PI / 2), new T.MeshStandardMaterial({ map: ft, transparent: true, roughness: .7, metalness: 0 }));
    floor.receiveShadow = true; s.add(floor);
    this.turn = new T.Group(); s.add(this.turn);
    const disc = new T.Mesh(new T.CylinderGeometry(4.6, 4.75, .14, 96), new T.MeshStandardMaterial({ color: 0x2a2b2f, metalness: .2, roughness: .55 }));
    disc.position.y = .07; disc.receiveShadow = true; this.turn.add(disc);
    const ring = new T.Mesh(new T.TorusGeometry(4.68, .035, 8, 128), new T.MeshBasicMaterial({ color: 0xff4f1a })); ring.rotation.x = Math.PI / 2; ring.position.y = .15; s.add(ring);
    const ring2 = new T.Mesh(new T.TorusGeometry(5.5, .012, 6, 128), new T.MeshBasicMaterial({ color: 0x1a1a1a })); ring2.rotation.x = Math.PI / 2; ring2.position.y = .01; s.add(ring2);
    this.cam = new T.PerspectiveCamera(34, 1, .1, 200);
    this.camA = .8; this.camTarget = .8; this.drag = 0; this.offset = 0; this.offsetT = 0;
    const cv = this.app.renderer.domElement;
    let down = false, lx = 0;
    cv.addEventListener('pointerdown', e => { if (this.app.state !== 'race') { down = true; lx = e.clientX; } });
    addEventListener('pointerup', () => down = false);
    addEventListener('pointermove', e => { if (down && this.app.state !== 'race') { this.camTarget -= (e.clientX - lx) * .008; lx = e.clientX; this.drag = 2; } });
    this.resize();
  }
  showCar(id, paint, skin = skinOf(id)) {
    const key = id + paint.c + paint.s + skin;
    if (this.carKey === key) return;
    if (this.car && this.carId === id && this.carSkin === skin) { repaint(this.car, paint.c, paint.s); this.carKey = key; return; }
    if (this.car) { this.turn.remove(this.car); disposeCar(this.car); }
    const d = CARS.find(c => c.id === id);
    this.car = buildCar(d, paint.c, paint.s, { number: 7, skin }); this.car.position.y = .14; this.carSkin = skin;
    this.car.traverse(o => { if (o.isMesh) o.castShadow = true; });
    this.turn.add(this.car); this.carId = id; this.carKey = key;
    this.big = d.shape === 'monster';
  }
  update(dt) {
    this.evT = (this.evT || 0) + dt;
    if (this.evT > 1) { this.evT = 0; const el = (this.screen === 'events' || this.screen === 'main') && this.ui.querySelector('[data-evcd]'); if (el) { el.textContent = this.evCountdown(); if (!this.evDay) this.evDay = dayKey(); else if (this.evDay !== dayKey()) { this.evDay = dayKey(); this.show(this.screen); } } }
    if (this.drag > 0) this.drag -= dt; else this.camTarget += dt * .25;
    this.camA += (this.camTarget - this.camA) * Math.min(1, dt * 6);
    this.offset += (this.offsetT - this.offset) * Math.min(1, dt * 5);
    // tall (phone portrait) screens: pull the camera back so the whole car fits the width
    const asp = innerWidth / innerHeight, zoom = asp < 1.2 ? Math.min(2.4, 1.2 / asp) : 1;
    const r = (this.big ? 13.5 : 10.5) * zoom, h = (this.big ? 4.2 : 3) * (zoom > 1 ? 1 + (zoom - 1) * .6 : 1);
    this.cam.position.set(Math.sin(this.camA) * r, h, Math.cos(this.camA) * r);
    this.cam.lookAt(0, this.big ? 1.5 : .8, 0);
    const w = innerWidth, hh = innerHeight;
    this.cam.setViewOffset(w, hh, asp < 1 ? 0 : -this.offset * w, asp < 1 ? -hh * .12 : 0, w, hh);
    if (this.car) { const t = performance.now() / 1000; for (const wl of this.car.userData.wheels) wl.rotation.x += dt * 2; this.car.userData.body.position.y = Math.sin(t * 2) * .01; }
  }
  // keyboard / gamepad navigation for screens and overlays
  keys(inRace) {
    const enter = keyPressed('Enter') || keyPressed('NumpadEnter') || anyPadPressed(0);
    const esc = keyPressed('Escape') || anyPadPressed(1);
    if (this.overlay) {
      if (enter) { const p = this.ui.querySelector('.overlay [data-primary]') || this.ui.querySelector('.overlay [data-back]'); if (p) p.click(); }
      else if (esc && !inRace) { const b = this.ui.querySelector('.overlay [data-back]'); if (b) b.click(); }
      return;
    }
    if (inRace || !this.screen) return;
    if (esc) { const b = this.ui.querySelector('[data-back]'); if (b) b.click(); }
    if (enter) {
      if (this.screen === 'title') this.startFromTitle();
      else if (this.screen === 'main') { const items = this.ui.querySelectorAll('.mm-item'); if (this.kbSel && items[this.sel]) items[this.sel].click(); else if (items.length) { this.kbSel = true; items[this.sel]?.classList.add('sel'); } }
      else if (!(document.activeElement && document.activeElement.tagName === 'INPUT')) { const p = this.ui.querySelector('[data-primary]'); if (p && !p.disabled) p.click(); }
    }
    if (this.screen === 'quick') {
      const mv = (keyPressed('ArrowRight') || anyPadPressed(15) ? 1 : 0) - (keyPressed('ArrowLeft') || anyPadPressed(14) ? 1 : 0);
      if (mv) { const n = (this.P.quick.track + mv + TRACKS.length) % TRACKS.length, b = this.ui.querySelector(`[data-act="track:${n}"]`); if (b) b.click(); }
    }
    if (this.screen === 'main') {
      const items = this.ui.querySelectorAll('.mm-item');
      const mv = (keyPressed('ArrowDown') || keyPressed('KeyS') || anyPadPressed(13) ? 1 : 0) - (keyPressed('ArrowUp') || keyPressed('KeyW') || anyPadPressed(12) ? 1 : 0);
      // the first key press only reveals the selection; later ones move it
      if (mv && items.length) { if (this.kbSel) this.sel = (this.sel + mv + items.length) % items.length; this.kbSel = true; items.forEach((e, i) => e.classList.toggle('sel', i === this.sel)); sfx.hover(); }
      // 1–9 jump straight to the numbered entry
      for (let n = 1; n <= items.length && n <= 9; n++) if (keyPressed('Digit' + n) || keyPressed('Numpad' + n)) { this.sel = n - 1; items[n - 1].click(); break; }
    }
  }
  render() { this.app.renderer.render(this.scene, this.cam); }
  resize() {
    this.cam.aspect = innerWidth / innerHeight; this.cam.updateProjectionMatrix();
    const big = this.ui && this.ui.querySelector('.tp-map'); if (big && this.screen === 'quick') this.drawTrack(big, this.P.quick.track, 'big');
  }

  // ── helpers ──
  trackFor(i, xl = false) { xl = !!(xl && TRACKS[i] && TRACKS[i].gp); return this.trackCache[i + (xl ? 'x' : '')] ||= buildTrack(trackDef(i, xl)); }
  thumb(id, c, s, skin = skinOf(id)) {
    const key = id + c + s + skin; if (this.thumbCache[key]) return this.thumbCache[key];
    if (!this.tr) {
      this.tr = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); this.tr.setPixelRatio(1); this.tr.setSize(240, 132);
      this.tr.toneMapping = T.ACESFilmicToneMapping; this.tr.outputColorSpace = T.SRGBColorSpace;
      this.ts = new T.Scene(); this.ts.environment = getEnvMap(this.tr);
      this.ts.add(new T.HemisphereLight(0xdfe8ff, 0x404058, 1.4)); const d = new T.DirectionalLight(0xfff0d0, 2); d.position.set(4, 8, 5); this.ts.add(d);
      this.tc = new T.PerspectiveCamera(28, 240 / 132, .1, 100);
    }
    const d = CARS.find(x => x.id === id), big = d.shape === 'monster';
    if (big) { this.tc.position.set(8.6, 4.8, 10); this.tc.lookAt(0, 1.3, 0); } else { this.tc.position.set(6.6, 3, 7.4); this.tc.lookAt(0, .55, 0); }
    const m = buildCar(d, c, s, { skin }); this.ts.add(m); this.tr.render(this.ts, this.tc);
    const url = this.tr.domElement.toDataURL('image/png'); this.ts.remove(m); disposeCar(m);
    return this.thumbCache[key] = url;
  }
  // track map on a canvas (card or big preview), drawn once per canvas element
  drawTrack(cv, i, style = 'card') {
    if (style === 'big') {
      // size the canvas to its box so every track fills the same area at full resolution
      const dpr = Math.min(2, devicePixelRatio || 1), W = Math.round(cv.clientWidth * dpr), H = Math.round(cv.clientHeight * dpr);
      if (W > 20 && H > 20 && (cv.width !== W || cv.height !== H)) { cv.width = W; cv.height = H; cv._drawn = null; }
      cv._fit = true;
    }
    const key = i + style + cv.width + 'x' + cv.height;
    if (cv._drawn === key) return; cv._drawn = key;
    const Tk = this.trackFor(i), x = cv.getContext('2d'), w = cv.width, h = cv.height;
    x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, w, h);
    const k = style === 'big' ? w / 720 : 1;
    const px = fitTrack(x, Tk, w, h, style === 'big' ? 22 * k : 10);
    drawTrack(x, Tk, px / k, style);
    x.setTransform(1, 0, 0, 1, 0, 0);
  }
  // keep the chosen track visible in the strip
  revealTrack(smooth) {
    const strip = this.ui.querySelector('.tracks'), on = strip && strip.querySelector('.tc.on'); if (!on) return;
    const l = on.offsetLeft - strip.offsetLeft, r = l + on.offsetWidth;
    if (l < strip.scrollLeft || r > strip.scrollLeft + strip.clientWidth) strip.scrollTo({ left: l - (strip.clientWidth - on.offsetWidth) / 2, behavior: smooth ? 'smooth' : 'auto' });
  }
  playerCfg(slot = 1, cupCar = null) {
    const P = this.P, id = cupCar || (slot === 2 ? P.car2 : P.car), p = cupCar ? { c: CARS.find(c => c.id === cupCar).c, s: CARS.find(c => c.id === cupCar).s } : paintOf(id);
    return { carId: id, color: p.c, stripe: p.s, skin: cupCar ? '' : skinOf(id), upgrades: cupCar ? {} : upgradesOf(id), name: slot === 2 ? 'P2' : (slot === 1 && this.params.kind === 'split' ? 'P1' : P.name) };
  }
  topbar(title, back = 'main') {
    const P = this.P, L = level(), x0 = levelXp(L), x1 = levelXp(L + 1);
    return `<div class="topbar">${back ? `<button class="back" data-act="back" data-back="${back}">←</button>` : ''}<h1>${title}</h1><div class="sp"></div>
      ${myBadges().length ? `<button class="chip bchip" data-act="badges" title="Your badges">${badgesHtml(myBadges())}</button>` : ''}<button class="chip lvl" data-act="levels" title="Levels, unlocks and missions">${(() => { const n = openMissionCount(); return n ? `<em class="mdot" title="${n} open missions">${n}</em>` : ''; })()}LV ${L}<div class="xp"><i style="width:${L >= MAX_LEVEL ? 100 : clamp((P.xp - x0) / (x1 - x0) * 100, 0, 100)}%"></i></div></button>
      <div class="chip cr">₵ <b>${fmtNum(P.credits)}</b></div></div>`;
  }

  // ── screen router ──
  show(name, params = {}) {
    const same = this.screen === name && !this.overlay;
    if (!same) this._shownTrack = null;
    this.screen = name; this.params = params; this.overlay = false;
    this.ui.style.display = '';
    const P = this.P;
    if (name !== 'title' && !this.menuMusic) { music.play({ menu: true, bpm: 100, root: 45, scale: 'dorian', prog: 1, seed: 3 }); this.menuMusic = true; }
    const cupCar = name === 'cup' ? CUPS.find(c => c.id === params.id)?.car : null;
    const carForView = cupCar || (name === 'garage' ? (params.view || (params.slot === 2 ? P.car2 : P.car)) : P.car);
    this.showCar(carForView, cupCar ? { c: CARS.find(c => c.id === cupCar).c, s: CARS.find(c => c.id === cupCar).s } : paintOf(carForView), cupCar ? '' : skinOf(carForView));
    if (this.car) this.car.visible = name !== 'events'; // the event screen shows its own fixed car
    this.offsetT = { levels: 0, main: .18, garage: 0, title: 0, career: .0, cup: 0, quick: .25, online: .25 }[name] ?? 0;
    const html = this['scr_' + name](params);
    const cur = this.ui.firstElementChild;
    if (same && cur) {
      const tpl = document.createElement('div'); tpl.innerHTML = html;
      const next = tpl.firstElementChild;
      if (next && cur.className === next.className) { morph(cur, next); while (this.ui.children.length > 1) this.ui.lastElementChild.remove(); }
      else this.ui.innerHTML = html;
    } else this.ui.innerHTML = html;
    this.after && this.after(); this.after = null;
    if (name === 'main') { const items = this.ui.querySelectorAll('.mm-item'); this.sel = clamp(this.sel, 0, items.length - 1); if (this.kbSel) items[this.sel]?.classList.add('sel'); }
  }
  hide() { this.ui.innerHTML = ''; this.screen = null; this.menuMusic = false; this.overlay = false; }
  startFromTitle() {
    initAudio(); this.app.applySettings(); sfx.click();
    if (this.pendingJoin) { const code = this.pendingJoin; this.pendingJoin = ''; history.replaceState(null, '', location.pathname); this.show('main'); this.show('online', { code }); }
    else this.show('main');
  }

  scr_title() {
    const touch = isTouchDevice();
    return `<div class="screen title" data-act="title">
      <div class="tt-top"><div class="tt-logo"><i>APEX</i><span><b>ARCADE RACING</b><em>ULTIMATE</em></span></div>
        <div class="tt-sub">${TRACKS.length} tracks · ${CARS.length} cars · career · online · split-screen</div></div>
      <div class="tt-bot"><div class="tt-press">${touch ? 'TAP ANYWHERE TO START' : '<kbd>ENTER</kbd> PRESS TO START'}</div>
        ${touch && this.fullscreenLabel() && this.fullscreenLabel() !== 'ACTIVE' ? '<button class="btn ghost sm tt-fs" data-act="fullscreen">⛶ PLAY FULLSCREEN</button>' : ''}
        <div class="credit">${touch ? 'Touch · Gamepad' : 'Keyboard · Gamepad · Touch'}</div></div></div>`;
  }

  scr_main() {
    const P = this.P, d = CARS.find(c => c.id === P.car), key = dayKey(), ev = eventOn(key), evDone = P.events.done[key] != null;
    const won = CUPS.filter(c => P.cups[c.id] && P.cups[c.id] <= 3).length, inCup = P.career && CUPS.find(c => c.id === P.career.cup);
    const evTi = TRACKS.findIndex(t => t.id === ev.track);
    const ic = p => `<svg class="mt-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;
    const I = {
      career: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4"/>',
      quick: '<path d="M5 21V4M5 4h12l-2.5 4.5L17 13H5"/>',
      trial: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l3 2M9 2h6M12 2v3"/>',
      drift: '<path d="M3 19c5 0 7-4 9-7s4-7 9-7"/><path d="M3 13c2.5 0 4-1.5 5-3M13 21c3-1 5-3.5 7-7"/>',
      split: '<rect x="2.5" y="5" width="8.5" height="13" rx="1.5"/><rect x="13" y="5" width="8.5" height="13" rx="1.5"/>',
      online: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3.2 3.2 3.2 14.8 0 18M12 3c-3.2 3.2-3.2 14.8 0 18"/>',
      garage: '<path d="M3 10l9-6 9 6v10H3z"/><path d="M7 20v-6h10v6M7 17h10"/>',
      records: '<path d="M4 20V11M10 20V5M16 20v-8M21 20H3"/>',
      settings: '<path d="M4 7h9M17 7h3M4 12h3M11 12h9M4 17h11M19 17h1"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="17" r="2"/>',
    };
    const tile = (act, name, icon, cls = '', pre = '', post = '') => `<button class="mm-item mt ${cls}" data-act="${act}">${pre}${icon ? ic(I[icon]) : ''}<b>${name}</b>${post}</button>`;
    // pictures: rendered cars from the game itself, in the tile's corner
    const pic = (id, cls = '', paint = null) => { const c = CARS.find(x => x.id === id) || d, pp = paint || (owns(c.id) ? paintOf(c.id) : { c: c.c, s: c.s }); return `<img class="mt-img ${cls}" src="${this.thumb(c.id, pp.c, pp.s, owns(c.id) ? skinOf(c.id) : '')}" alt="">`; };
    const mine = P.car, others = CARS.filter(c => c.id !== mine);
    const cupCar = (inCup || CUPS.find(c => !(P.cups[c.id] <= 3)) || CUPS[CUPS.length - 1]).car;
    const nextBuy = CARS.find(c => !owns(c.id)) || CARS[CARS.length - 1];
    const bestTrack = TRACKS.findIndex(t => P.laps[t.id]); const recTi = bestTrack >= 0 ? bestTrack : 0;
    const tiles = [
      tile('go:career', 'CAREER', 'career', 'mt-career', pic(cupCar, 'big', { c: CARS.find(c => c.id === cupCar).c, s: CARS.find(c => c.id === cupCar).s }), `<div class="mt-prog"><span>${inCup ? inCup.n.toUpperCase() + ' · IN PROGRESS' : `${won} / ${CUPS.length} CUPS`}</span><i><u style="width:${won / CUPS.length * 100}%"></u></i></div>`),
      tile('go:events', 'DAILY EVENT', '', 'mt-event', '', `<canvas class="mt-map" width="400" height="220"></canvas><div class="mt-ev"><small>${evDone ? '✔ DONE TODAY' : 'TODAY'}${ev.gold ? ' · <em>GOLD</em>' : ''}</small><span>${ev.n}</span></div><div class="mt-cd" data-evcd>${this.evCountdown()}</div>`),
      tile('go:quick:quick', 'QUICK RACE', 'quick', 'mt-sq', pic(mine) + (P.winStreak && (P.winStreak.n >= 2 || P.winStreak.save) ? `<small class="mt-tag mt-streak">🔥 ${P.winStreak.save ? P.winStreak.save + ' AT RISK' : P.winStreak.n}</small>` : '')),
      tile('go:quick:trial', 'TIME TRIAL', 'trial', 'mt-sq', `${pic(mine, 'ghost')}`),
      tile('go:quick:drift', 'DRIFT ATTACK', 'drift', 'mt-sq', `${pic('kaze', 'drift')}`),
      tile('go:online', 'ONLINE', 'online', 'mt-sq', `<div class="mt-pack">${pic(others[2].id, 'p1')}${pic(others[6].id, 'p2')}${pic(mine, 'p3')}</div><small class="mt-tag">UP TO ${MAX_PLAYERS}</small>`),
      tile('go:quick:split', 'SPLIT SCREEN', 'split', 'mt-row', `<div class="mt-duo">${pic(mine)}${pic(P.car2 || others[0].id)}</div>`),
      tile('go:garage', 'GARAGE', 'garage', 'mt-row', pic(nextBuy.id, 'tease')),
      tile('go:records', 'RECORDS', 'records', 'mt-row', `<canvas class="mt-rmap" width="120" height="66" data-ti="${recTi}"></canvas>`),
      tile('go:settings', 'SETTINGS', 'settings', 'mt-row', `<svg class="mt-gear" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2"><circle cx="12" cy="12" r="3.2"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/><circle cx="12" cy="12" r="6.5"/></svg>`),
    ];
    this.after = () => { const cv = this.ui.querySelector('.mt-map'); if (cv) this.drawTrack(cv, evTi, 'big'); const rm = this.ui.querySelector('.mt-rmap'); if (rm) this.drawTrack(rm, +rm.dataset.ti, 'card'); };
    return `<div class="screen mainmenu">${this.topbar('APEX <span class="thin">ULTIMATE</span>', null)}
      <div class="mgrid">${tiles.join('')}</div>
      <div class="mm-car"><small>YOUR CAR</small><b>${d.n}</b></div></div>`;
  }

  // ── daily events ──
  startEvent() {
    const P = this.P, key = dayKey(), ev = eventOn(key), cfg = eventCfg(ev);
    cfg.players = [this.playerCfg(1, ev.car)]; cfg.eventKey = key; cfg.eventIdx = eventIndex(key);
    save(); this.app.startRace(cfg);
  }
  // reward as pictures: credits and XP as big numbers, a skin or car as a rendered model, a track as its map
  evRewardCards(r, bonus = 0, small = false) {
    const out = [];
    if (!small) out.push(`<div class="rw num"><b>₵${fmtNum(Math.round(r.cr * (1 + bonus)))}</b><small>CREDITS${bonus ? ` +${Math.round(bonus * 100)}%` : ''}</small></div>`, `<div class="rw num"><b>${fmtNum(r.xp)}</b><small>XP</small></div>`);
    else out.push(`<div class="rw num"><b>₵${fmtNum(r.cr)}</b></div>`);
    if (r.skin) { const k = skinById(r.skin), d = CARS.find(c => c.id === k.car); out.push(`<div class="rw pic" title="${esc(k.n)} skin for the ${d.n}"><img src="${this.thumb(d.id, d.c, d.s, k.id)}"><small>${small ? 'SKIN' : esc(k.n.toUpperCase()) + ' SKIN'}</small></div>`); }
    if (r.car) { const d = CARS.find(c => c.id === r.car); out.push(`<div class="rw pic" title="${d.n}"><img src="${this.thumb(d.id, d.c, d.s, '')}"><small>${small ? 'CAR' : d.n.toUpperCase()}</small></div>`); }
    // upcoming days keep the unlocked track a surprise
    if (small) { if ((r.tracks || []).length) out.push(`<div class="rw pic mystery" title="A new track"><span>?</span><small>TRACK</small></div>`); }
    else for (const t of r.tracks || []) { const ti = TRACKS.findIndex(x => x.id === t); out.push(`<div class="rw pic" title="${TRACKS[ti].n} unlocked for good"><canvas class="rwmap" data-ti="${ti}" width="240" height="132"></canvas><small>${small ? 'TRACK' : TRACKS[ti].n.toUpperCase()}</small></div>`); }
    return out.join('');
  }
  scr_events() {
    const P = this.P, EV = P.events, key = dayKey(), idx = eventIndex(key), ev = EVENTS[idx], done = EV.done[key] != null;
    const streak = EV.last === key ? EV.streak : EV.last === addDays(key, -1) ? EV.streak : 0;
    const bonus = Math.min(STREAK_MAX, .1 * (done ? Math.max(0, streak - 1) : streak));
    const ti = TRACKS.findIndex(t => t.id === ev.track), tr = TRACKS[ti], Tk = this.trackFor(ti, ev.xl), st = trackStats(Tk), car = CARS.find(c => c.id === ev.car);
    const MODE = { race: ['RACE', 'Classic race to the flag'], f1: ['PURE', 'No nitro, no drifting, no power-ups, no jump ramps'], items: ['POWER-UPS', 'Pick up missiles, oil, shields, turbos and more'], drift: ['DRIFT ATTACK', 'Chain drifts for the best lap score'] }[ev.mode];
    const WX = { auto: ['🌤', 'Track weather'], clear: ['☀️', 'Clear'], rain: ['🌧', 'Rain'], snow: ['❄️', 'Snow'], night: ['🌙', 'Night'] }[ev.weather];
    const chip = (ic, txt, tip = '') => `<span class="evchip" ${tip ? `title="${tip}"` : ''}><i>${ic}</i>${txt}</span>`;
    const chips = [
      chip('🏁', MODE[0], MODE[1]),
      chip('↻', `${ev.laps} ${ev.laps === 1 ? 'lap' : 'laps'} · ${(st.km * ev.laps).toFixed(1)} km`),
      chip('◆', DIFFICULTY[ev.diff].n.toUpperCase(), 'AI difficulty'),
      chip(WX[0], WX[1].toUpperCase()),
      ev.mode === 'drift' ? '' : chip('🚗', ev.bots + ' rivals'),
      ev.wear ? chip('⛽', 'PIT STOPS', 'Fuel and tyre wear on') : '',
      trackOpen(tr) ? '' : chip('🔓', 'TRACK TRIAL', 'Not unlocked yet: yours to try today'),
    ].join('');
    const upcoming = Array.from({ length: 5 }, (_, k) => {
      const dk = addDays(key, k + 1), e = eventOn(dk), c = CARS.find(x => x.id === e.car);
      return `<div class="evup ${e.gold ? 'gold' : ''}"><img src="${this.thumb(c.id, c.c, c.s, '')}" title="${c.n}"><div class="evup-t"><small>${eventDate(dk).toUpperCase()}</small><b>${e.n}</b><span>${TRACKS.find(t => t.id === e.track).n}${e.xl ? ' XL' : ''}</span></div><div class="evup-r">${this.evRewardCards(e.reward, 0, true)}</div></div>`;
    }).join('');
    this.after = () => {
      const cv = this.ui.querySelector('.evmap'); if (cv) this.drawTrack(cv, ti, 'big');
      this.ui.querySelectorAll('.rwmap').forEach(m => this.drawTrack(m, +m.dataset.ti, 'card'));
    };
    return `<div class="screen events">${this.topbar('DAILY EVENT')}
      <div class="cols evcols"><div class="panel glass evmain">
        <div class="evhead"><div><small class="evdate">TODAY · ${eventDate(key).toUpperCase()}${ev.gold ? ' <span class="evspecial">GOLD</span>' : ''}</small><div class="evtitle">${ev.n}</div></div>
          <div class="evtimer"><small>NEXT IN</small><b data-evcd>${this.evCountdown()}</b></div></div>
        <div class="evhero"><div class="evmapbox"><canvas class="evmap" width="720" height="360"></canvas><div class="evtrack"><b>${tr.gp ? '★ ' : ''}${tr.n}${ev.xl ? ' XL' : ''}</b><small>${st.km.toFixed(1)} km</small></div>
          <div class="evcarbadge" title="${esc(car.d)}"><img src="${this.thumb(car.id, car.c, car.s, '')}"><div><small>EVERYONE DRIVES</small><b>${car.n}</b></div></div></div></div>
        <div class="evchips">${chips}</div>
        <div class="evbottom">
          <div class="evgoalbox ${done ? 'done' : ''}"><small>${done ? '✔ DONE · ' + ordinal(EV.done[key]).toUpperCase() : 'GOAL'}</small><b>${goalText(ev.goal)}</b></div>
          <div class="evrw">${this.evRewardCards(ev.reward, bonus)}</div>
        </div>
        <div class="startbar"><button class="btn big ${done ? 'ghost' : ''}" data-act="evstart" data-primary>${done ? 'RACE AGAIN' : 'START EVENT'}</button></div></div>
        <div class="panel glass evside"><h2>COMING UP</h2>${upcoming}
          <div class="evstreak ${streak ? 'on' : ''}" title="Finish events on back-to-back days: +10% credits per day, up to +${STREAK_MAX * 100}%"><span>🔥</span><div><b>${streak} DAY STREAK</b><small>${bonus ? `+${Math.round(bonus * 100)}% credits` : 'Race daily for bonus credits'}</small></div></div></div></div></div>`;
  }
  evCountdown() { const t = Math.max(0, Math.floor(msToMidnight() / 1000)); const f = n => String(n).padStart(2, '0'); return `${f(Math.floor(t / 3600))}:${f(Math.floor(t % 3600 / 60))}:${f(t % 60)}`; }

  // quick race / trial / drift / split setup
  scr_quick(p) {
    const P = this.P, q = P.quick, kind = p.kind || 'quick';
    const titles = { quick: 'QUICK RACE', trial: 'TIME TRIAL', drift: 'DRIFT ATTACK', split: 'SPLIT SCREEN' };
    const mode = kind === 'trial' ? 'trial' : kind === 'drift' ? 'drift' : q.mode;
    const seg = (key, opts, cur) => `<div class="seg">${opts.map(([v, n]) => `<button class="${cur === v ? 'on' : ''}" data-act="set:${key}:${v}">${n}</button>`).join('')}</div>`;
    const step = (label, key, v) => `<div class="row"><span>${label}</span><button class="stp" data-act="step:${key}:-1">−</button><b class="v">${v}</b><button class="stp" data-act="step:${key}:1">+</button></div>`;
    if (!TRACKS[q.track]) q.track = 0;
    const tr = TRACKS[q.track];
    const xl = !!(q.xl && tr.gp), tkey = trackKey(tr, xl);
    const best = P.laps[tkey]?.t, bestDrift = P.drift[tkey]?.s;
    let opts = '';
    if (kind === 'quick' || kind === 'split') {
      opts += `<h2>MODE</h2>${seg('mode', [['race', 'RACE'], ['f1', 'PURE'], ['items', 'POWER-UPS']], q.mode)}`;
      opts += step('Laps', 'laps', q.laps);
      opts += step(kind === 'split' ? 'AI rivals' : 'Rivals', 'bots', clamp(q.bots, kind === 'split' ? 0 : 1, MAX_BOTS));
      opts += `<h2 style="margin-top:12px">DIFFICULTY</h2>${seg('diff', DIFFICULTY.map((d, i) => [i, d.n.toUpperCase()]), q.diff)}`;
      opts += `<div class="row"><span>Fuel & tyres</span><button class="toggle ${q.wear ? 'on' : ''}" data-act="toggle:wear"></button><small>Wear + pit stops</small></div>`;
    } else if (kind === 'drift') {
      opts += `<div class="desc" title="Hold DRIFT through corners. Longer, faster, more sideways = more points. Chain drifts within 2.5s to grow the multiplier. Hitting a wall loses the current drift.">Chain drifts for points. Best lap score counts.</div>${step('Laps', 'laps', q.laps)}${this.leaderboard('drift', tkey)}`;
    } else {
      opts += `<div class="desc" title="Your hull is repaired every lap (nitro is not refilled). Best laps from every mode go on the world leaderboard.">Unlimited laps against your ghost.</div>${this.leaderboard('laps', tkey)}`;
    }
    const space = THEMES[tr.theme].space;
    if (tr.gp) opts += `<div class="row"><span>XL size</span><button class="toggle ${xl ? 'on' : ''}" data-act="toggle:xl"></button><small>${xl ? 'x2.5 · ' + (trackStats(this.trackFor(q.track)).km * XL_SCALE).toFixed(0) + ' km laps' : 'Grand Prix circuits only · 2.5x longer'}</small></div>`;
    opts += `<h2 style="margin-top:12px">WEATHER</h2><div class="wx">${WEATHERS.map(([v, n, d, bg]) => {
      const off = space && (v === 'rain' || v === 'snow');
      return `<button class="wxc ${q.weather === v ? 'on' : ''} ${off ? 'off' : ''}" style="--wbg:${bg}" data-act="${off ? 'deny' : 'set:weather:' + v}" title="${off ? 'No weather in space' : d}"><span class="wi">${WX_ICON[v]}</span><b>${n}</b><small>${off ? 'No air up here' : d}</small></button>`;
    }).join('')}</div>`;
    const carCard = slot => {
      const id = slot === 2 ? P.car2 : P.car, d = CARS.find(c => c.id === id), pt = paintOf(id);
      return `<div class="carcard"><img src="${this.thumb(id, pt.c, pt.s)}"><div style="flex:1"><small>${kind === 'split' ? 'PLAYER ' + slot : 'YOUR CAR'}</small><b>${d.n}</b></div><button class="btn ghost sm" data-act="garage:${slot}">CHANGE</button></div>`;
    };
    this.after = () => {
      this.ui.querySelectorAll('.tc canvas').forEach(cv => this.drawTrack(cv, +cv.dataset.i, 'card'));
      const big = this.ui.querySelector('.tp-map'); if (big) this.drawTrack(big, q.track, 'big');
      if (this._shownTrack !== q.track) { this.revealTrack(this._shownTrack != null); this._shownTrack = q.track; }
    };
    const Tk = this.trackFor(q.track, xl), st = trackStats(Tk), open = trackOpen(tr);
    const stat = (v, l) => `<div><b>${v}</b><small>${l}</small></div>`;
    const preview = `<div class="tp ${open ? '' : 'locked'}"><div class="tp-mapbox"><canvas class="tp-map" width="720" height="400"></canvas>
        <div class="tp-badges">${kind === 'drift' ? bestDrift ? `<span>BEST LAP <b>${fmtNum(bestDrift)}</b></span>` : '' : best ? `<span>RECORD <b>${fmtTime(best)}</b></span>` : ''}${open ? '' : `<span class="lk">🔒 Top 3 in the ${CUPS.find(c => c.id === tr.lock).n}</span>`}</div></div>
      <div class="tp-info"><div class="tp-name ${tr.gp ? 'gp' : ''}"><small>${tr.gp ? '★ GRAND PRIX CIRCUIT' : THEMES[tr.theme].space ? 'SPACE' : tr.theme.toUpperCase()}${tr.gravity ? ' · LOW GRAVITY' : ''}</small><b>${tr.n}</b></div>
        <div class="tp-desc">${tr.d}</div>
        <div class="tp-stats">${stat(st.km.toFixed(2), 'KM')}${stat(Math.round(st.rise) + 'm', 'ELEVATION')}${stat(st.splits, 'SPLITS')}${stat(st.jumps, 'JUMPS')}${stat(st.bridges, 'BRIDGES')}</div>
        ${legendHtml(Tk)}
        </div></div>`;
    return `<div class="screen setup">${this.topbar(titles[kind])}
      <div class="cols">
        <div class="panel glass trackpanel"><h2>TRACK</h2>${preview}<div class="tstrip"><button class="tarr" data-act="tscroll:-1" aria-label="Previous tracks">‹</button><div class="tracks">${TRACKS.map((t, i) => { const op = trackOpen(t); return `<button class="tc ${i === q.track ? 'on' : ''} ${op ? '' : 'locked'} ${t.gp ? 'gp' : ''}" data-act="track:${i}"><canvas data-i="${i}" width="200" height="120"></canvas>${op ? '' : '<span class="lockv">🔒</span>'}<b>${t.gp ? '★ ' : ''}${t.n}</b></button>`; }).join('')}</div><button class="tarr" data-act="tscroll:1" aria-label="More tracks">›</button></div></div>
        <div class="panel glass">${opts}<h2 style="margin-top:14px">CAR</h2>${carCard(1)}${kind === 'split' ? carCard(2) + `<div class="keys">${KEY_HELP.p1}<br>${KEY_HELP.p2}<br>${KEY_HELP.pad}</div>` : ''}
          <div class="startbar">${trackOpen(tr) ? `<button class="btn big" data-act="start:${kind}" data-primary>START</button>` : `<button class="btn big" disabled>🔒 LOCKED</button>`}</div></div>
      </div></div>`;
  }

  // world leaderboard for one track (top 10 + your own row): best lap from any mode, or best
  // single-lap Drift Attack score
  leaderboard(kind, track) {
    const P = this.P, drift = kind === 'drift', mine = drift ? P.drift[track]?.s : P.laps[track]?.t;
    const val = v => drift ? fmtNum(v) : fmtTime(v);
    const nameRow = this.nickRow('lbname');
    // real players' rows (when the cloud answers); the local best stands in
    // for the player's row while it isn't posted (offline, not signed in, still loading)
    const b = cloud.enabled ? lbCached(kind, track) : null;
    if (cloud.enabled && (!b || Date.now() - b.at > 30000)) fetchBoard(kind, track);
    const f = drift ? 's' : 't', ok = b && !b.error, real = ok ? [...b.rows] : [];
    let me = ok ? b.me : null;
    if (!me && mine != null) { const rec = (drift ? P.drift : P.laps)[track] || {}; me = { uid: 'local', local: true, name: this.nick(), [f]: mine, car: rec.car, c: rec.c }; real.push(me); }
    const m = mergeBoard(kind, track, { rows: real, me, rank: ok && b.me ? b.rank : null, total: ok ? b.total : 0 }, (i, xl) => this.trackFor(i, xl), mine);
    const isMe = r => r === me || r.local || (r.uid && r.uid === cloud.user?.uid);
    const row = (r, rank) => { const d = CARS.find(c => c.id === r.car), sk = r.car === SKILL_ID; return `<div class="${isMe(r) ? 'me' : ''}"><b>${rank}</b><u style="background:${/^#[0-9a-f]{3,8}$/i.test(r.c) ? r.c : '#888'}"></u><span>${esc(r.name)}${sk ? ' <small class="skilltag">SKILL</small>' : d ? ` <small>${d.n}</small>` : ''}</span><span></span><b>${val(r[f])}</b></div>`; };
    const shown = m.rows.some(isMe);
    let body = `<div class="standings lbrows">${m.rows.map((r, i) => row(r, i + 1)).join('')}${me && !shown && m.rank ? `<div class="gap">⋯</div>${row(me, m.rank)}` : ''}</div>`;
    const note = !cloud.enabled ? 'World times unavailable' : !b ? 'Loading…' : b.error ? `Offline${navigator.onLine === false ? '' : ' right now'} · your records are saved` : `${fmtNum(m.humans)} driver${m.humans === 1 ? '' : 's'}`;
    body += `<div class="lbfoot"><span>${note}${mine != null ? ` · Your best <b>${val(mine)}</b>` : ''}</span>${cloud.enabled ? `<button class="btn ghost sm" data-act="lbrefresh:${kind}:${track}">↻</button>` : ''}</div>`;
    return `<h2 style="margin-top:12px">${drift ? 'WORLD DRIFT LEADERBOARD' : 'WORLD LEADERBOARD'}${/-xl$/.test(track) ? ' · XL' : ''}</h2>${nameRow}${body}${this.accountLine()}`;
  }
  accountLine(full = false) {
    if (!cloud.enabled) return '';
    const u = cloud.user;
    const msg = cloud.error ? `<span class="err">${esc(cloud.error)}</span>` : u && u.google ? `☁ Synced as <b>${esc(u.name || u.email || 'Google user')}</b>` : '💾 Progress is saved on this computer only.';
    const btn = cloud.busy ? '<button class="btn ghost sm" disabled>…</button>' : u && u.google ? `<button class="btn ghost sm" data-act="gsignout">SIGN OUT</button>` : `<button class="btn sm" data-act="gsignin">${full ? 'SIGN IN WITH GOOGLE' : 'SAVE WITH GOOGLE'}</button>`;
    return `<div class="acct"><div>${msg}${full && !(u && u.google) ? '<small>Sign in with Google to keep your cars, credits and records on any computer.</small>' : ''}</div>${btn}</div>`;
  }
  // results screen: fill in the global rank once the lap has been posted
  cloudChanged() {
    const el = this.ui.querySelector('#lbres');
    if (el) {
      const b = lbCached(el.dataset.kind, el.dataset.track);
      if (b && b.rank) { const m = mergeBoard(el.dataset.kind, el.dataset.track, b, (i, xl) => this.trackFor(i, xl)); el.innerHTML = `<small>WORLD RANK</small><b>#${m.rank}<span class="of"> / ${fmtNum(m.total)}</span></b>`; }
    }
    // menus show synced credits, cars and boards as soon as they arrive (never mid-race)
    if (this.app.state !== 'race' && this.screen && this.screen !== 'title' && !this.overlay && !this.coding) this.show(this.screen, this.params);
  }

  // ── 06 · online: private lobbies ──
  nick() {
    const P = this.P;
    if (!validName(P.nick)) {
      const fix = String(P.nick || (P.name !== 'YOU' ? P.name : '') || '').replace(/[^A-Za-z0-9À-ÿ _.\-]/g, '').trim().slice(0, 10).trim();
      P.nick = validName(fix) ? fix : 'Driver' + (10 + Math.floor(rnd() * 90)); save();
    }
    return P.nick;
  }
  // name field + worn badges + what the next rename costs
  nickRow(cls = '') {
    const cost = nickCost(), left = Math.max(0, NAME_FREE - (this.P.nickChanges || 0));
    const note = cost ? `Name changes cost ₵${fmtNum(NAME_COST)}` : `${left} free name change${left === 1 ? '' : 's'} left`;
    const b = myBadges();
    return `<div class="row ${cls}"><span>Your name</span><input id="onick" class="oinput" maxlength="10" spellcheck="false" autocomplete="off" value="${this.nick()}"></div>
      <div class="nicknote">${badgesHtml(b)}<small>${note} · <a href="#" data-act="badges">${b.length ? 'change badges' : 'wear your badges'}</a></small></div>`;
  }
  netInfo() { const c = this.playerCfg(1); return { name: this.nick(), b: myBadges(), car: { carId: c.carId, color: c.color, stripe: c.stripe, skin: c.skin, upgrades: c.upgrades } }; }
  nickChanged() {
    const i = this.ui.querySelector('#onick'); if (!i) return;
    const v = i.value.replace(/\s+/g, ' ').trim();
    if (v !== this.P.nick) {
      const cost = nickCost();
      if (!validName(v)) this.app.globalToast('✎', 'NAME NOT SAVED', NAME_HELP);
      else if (cost && this.P.credits < cost) { sfx.deny(); this.app.globalToast('✎', 'NAME NOT SAVED', `A name change costs ₵${fmtNum(cost)}`); }
      else if (!cost || confirm(`Change your name to "${v}" for ₵${fmtNum(cost)}?`)) {
        const err = renameNick(v);
        if (err) this.app.globalToast('✎', 'NAME NOT SAVED', err);
        else { flushLeaderboard(true); this.app.globalToast('✎', 'NAME CHANGED', cost ? `₵${fmtNum(cost)} paid` : nickCost() ? `Next change costs ₵${fmtNum(NAME_COST)}` : 'One free change left'); }
        if (this.screen) setTimeout(() => this.show(this.screen, this.params), 0);
      }
    }
    i.value = this.P.nick;
    if (net.status === 'lobby') net.setInfo(this.netInfo());
  }
  createLobby() {
    this.nickChanged();
    // every track can be raced online, locked or not
    const q = this.P.quick, track = TRACKS[q.track] ? q.track : 0;
    net.open(newCode(), true, this.netInfo(), { track, laps: clamp(q.laps, 1, 10), bots: 0, diff: q.diff ?? 1, weather: 'auto', wear: false, mode: 'race', xl: false, skill: false });
    this.show('online');
  }
  joinLobby() {
    this.nickChanged();
    const inp = this.ui.querySelector('#ocode'), code = cleanCode(inp ? inp.value : this.params.code);
    if (code.length !== CODE_LEN) { sfx.deny(); this.oMsg = `Enter the ${CODE_LEN}-character code from the host.`; this.show('online', { code }); return; }
    this.oMsg = '';
    net.open(code, false, this.netInfo());
    this.show('online', { code });
  }
  netTrack(d) {
    const n = (((net.settings.track | 0) + d) % TRACKS.length + TRACKS.length) % TRACKS.length;
    const sp = THEMES[TRACKS[n].theme].space, wx = net.settings.weather;
    this.lobbyChange({ track: n, weather: sp && (wx === 'rain' || wx === 'snow') ? 'auto' : wx });
  }
  // lobby settings: the host applies a change; anyone else sends it to the host as a suggestion
  lobbyChange(patch) {
    if (net.isHost) {
      const o = { ...patch };
      net.setSettings(o); return;
    }
    const now = Date.now(); if (now - (this._sugT || 0) < 500) return; this._sugT = now;
    if (net.suggest(patch)) this.app.globalToast('💡', 'SUGGESTION SENT', this.patchText(patch)); else sfx.deny();
  }
  patchText(p) {
    const out = [], W = Object.fromEntries(WEATHERS.map(w => [w[0], w[1]]));
    if ('mode' in p) out.push('mode ' + ({ race: 'Race', f1: 'Pure', items: 'Power-ups' }[p.mode] || p.mode));
    if ('track' in p) out.push('track ' + (TRACKS[p.track] ? TRACKS[p.track].n : p.track));
    if ('laps' in p) out.push('laps ' + p.laps);
    if ('bots' in p) out.push(p.bots + ' AI rivals');
    if ('diff' in p) out.push('difficulty ' + (DIFFICULTY[p.diff] ? DIFFICULTY[p.diff].n : p.diff));
    if ('weather' in p) out.push('weather ' + (W[p.weather] || p.weather));
    if ('wear' in p) out.push('fuel & tyres ' + (p.wear ? 'on' : 'off'));
    if ('xl' in p) out.push('XL size ' + (p.xl ? 'on' : 'off'));
    if ('skill' in p) out.push('SKILL ' + (p.skill ? 'on' : 'off'));
    return out.join(', ');
  }
  // SKILL toggle row (online lobbies only)
  skillRow(on, act) {
    return `<div class="row skillrow ${on ? 'on' : ''}" title="Everyone, AI included, drives on stock Kaze Drift stats. Your car keeps its looks. Records show as SKILL on the leaderboard."><span>Skill</span><button class="toggle ${on ? 'on' : ''}" data-act="${act}"></button><small>All cars equal · Kaze Drift stats</small></div>`;
  }
  copyText(t, msg) {
    const ok = () => this.app.globalToast('📋', msg.toUpperCase(), t);
    if (navigator.clipboard && isSecureContext) navigator.clipboard.writeText(t).then(ok, () => prompt('Copy this:', t)); else prompt('Copy this:', t);
  }
  startOnline() {
    if (!net.isHost || net.status !== 'lobby') return;
    if (net.players.some(p => p.status === 'race' || p.away)) { sfx.deny(); return; }
    const S = net.settings;
    if (!TRACKS[S.track]) { sfx.deny(); return; }
    // humans in a random grid order, then the bots
    const humans = net.players.map(p => ({ id: p.id, name: p.name, ...p.car })).sort(() => rnd() - .5);
    const pool = CARS.filter(c => !humans.some(h => h.carId === c.id)).sort(() => rnd() - .5);
    const lvl = Math.min(3, S.diff);
    const bots = Array.from({ length: clamp(S.bots | 0, 0, Math.min(MAX_BOTS, 12 - humans.length)) }, (_, k) => ({ id: 'bot' + k, bot: true, name: botName(k), carId: (pool[k % pool.length] || CARS[k % CARS.length]).id, color: BOT_COLORS[k % BOT_COLORS.length], stripe: ['#ffffff', '#ffd23f', '#111111', '#e7f4ff'][k % 4], upgrades: { engine: lvl, tires: lvl, nitro: lvl, armor: lvl, aero: lvl } }));
    const raceId = newCode(), mode = ['race', 'f1', 'items'].includes(S.mode) ? S.mode : 'race';
    net.startRace({ online: true, raceId, mode, xl: !!(S.xl && TRACKS[S.track].gp), skill: !!S.skill || S.mode === 'skill', track: S.track, laps: S.laps, bots: bots.length, diff: S.diff, weather: S.weather, wear: !!S.wear, netCars: [...humans, ...bots], goAt: Date.now() + 9000 });
  }
  onNet(kind, d) {
    if (kind === 'start') {
      const cfg = { ...d, players: [this.playerCfg(1)] };
      cfg.players[0].name = this.nick();
      this.closeOverlay();
      net.setStatus('race');
      this.app.startRace(cfg);
      return;
    }
    if (kind === 'suggest') { sfx.overtake(); this.app.globalToast('💡', d.name.toUpperCase() + ' SUGGESTS', this.patchText(d.patch)); }
    if (kind === 'joined') { sfx.overtake(); if (this.app.state !== 'race') this.app.globalToast('🌐', 'PLAYER JOINED', d.name); }
    if (kind === 'left') { if (this.app.state !== 'race') this.app.globalToast('🌐', d.kicked ? 'PLAYER REMOVED' : 'PLAYER LEFT', d.name); }
    if (kind === 'kicked') {
      if (this.app.state === 'race') { this.closeOverlay(); this.app.quitRace(null); }
      this.app.globalToast('🌐', 'REMOVED FROM LOBBY', 'The host removed you from the lobby');
      this.show('online'); return;
    }
    if (kind === 'hostgone') {
      const why = d && d.timedOut ? 'Lost the connection to the host' : 'The host left the lobby';
      if (this.app.state === 'race') { const r = this.app.race; if (r && r.views[0]) r.views[0].hud.toast((d && d.timedOut ? 'HOST CONNECTION LOST' : 'HOST LEFT') + ' · LOBBY CLOSED', 'bad'); }
      else this.app.globalToast('🌐', 'LOBBY CLOSED', why);
    }
    if (kind === 'hostlost' && this.app.state !== 'race') this.app.globalToast('🌐', 'CONNECTION LOST', 'Reconnecting to the host…');
    if (kind === 'hostback') {
      if (this.app.state === 'race') { const r = this.app.race; if (r && r.views[0]) r.views[0].hud.toast('RECONNECTED TO HOST', 'good'); }
      else this.app.globalToast('🌐', 'RECONNECTED', 'Back in the lobby');
    }
    if (this.screen === 'online' && !this.overlay && this.app.state !== 'race') this.show('online', this.params);
  }

  scr_online(p) {
    const P = this.P, st = net.status;
    const myCar = (() => { const d = CARS.find(c => c.id === P.car), pt = paintOf(P.car); return `<div class="carcard"><img src="${this.thumb(P.car, pt.c, pt.s)}"><div style="flex:1"><small>YOUR CAR</small><b>${d.n}</b></div><button class="btn ghost sm" data-act="garage:1">CHANGE</button></div>`; })();
    // keep the lobby in step with a car picked in the garage
    if (st === 'lobby') { const info = this.netInfo(); if (JSON.stringify(info) !== JSON.stringify(net.info)) setTimeout(() => net.setInfo(info), 0); }
    const nickRow = this.nickRow();
    if (st !== 'lobby' && st !== 'connecting') {
      const err = st === 'error' ? net.error : this.oMsg || '';
      return `<div class="screen online">${this.topbar('ONLINE <span class="thin">06</span>')}
        <div class="cols">
          <div class="panel glass"><h2>PRIVATE LOBBY</h2>
            <div class="desc">Create a lobby and share its ${CODE_LEN}-character code with your friends. Up to ${MAX_PLAYERS} players race together, plus optional AI rivals. Players connect directly to each other — no account needed.</div>
            ${nickRow}${myCar}
            <div class="startbar"><button class="btn big" data-act="ocreate" data-primary>CREATE LOBBY</button></div></div>
          <div class="panel glass"><h2>JOIN A LOBBY</h2>
            <div class="desc">Type the code the host gave you.</div>
            <input id="ocode" class="oinput ocode" maxlength="${CODE_LEN}" spellcheck="false" autocomplete="off" autocapitalize="characters" placeholder="ABC234" value="${cleanCode(p.code)}">
            ${err ? `<div class="omsg">${err}</div>${st === 'error' && net.lastDiag ? `<div class="odiag">${net.lastDiag}</div>` : ''}` : ''}
            <div class="startbar"><button class="btn big" data-act="ojoin">JOIN</button></div></div>
        </div></div>`;
    }
    if (st === 'connecting') {
      // refresh once a second so the server count and timer stay live
      clearTimeout(this.oTick); this.oTick = setTimeout(() => { if (this.screen === 'online' && net.status === 'connecting' && !this.overlay) this.show('online', this.params); }, 1000);
      const secs = Math.round((Date.now() - ((net.diag && net.diag.t0) || Date.now())) / 1000), up = net.relaysUp();
      const phase = up === 0 ? 'Reaching the matchmaking servers…' : net.diag && net.diag.p2pFailed ? 'Lobby found — the direct connection is struggling, still trying…' : 'Looking for the lobby and connecting to the host…';
      return `<div class="screen online">${this.topbar('ONLINE <span class="thin">06</span>')}
        <div class="cols"><div class="panel glass"><h2>JOINING ${net.code}</h2><div class="desc">${phase} This can take up to 40 seconds. <b>${secs}s</b></div>
          <div class="ospin"></div><div class="odiag">${net.diagLine()}</div><div class="startbar"><button class="btn ghost" data-act="ocancel">CANCEL</button></div></div></div></div>`;
    }
    // in a lobby
    const S = net.settings || {}, host = net.isHost, tr = TRACKS[S.track] || TRACKS[0];
    const racing = net.players.filter(x => x.status === 'race').length, away = net.players.filter(x => x.away).length;
    const hostLost = !host && net.hostLostAt > 0;
    const players = net.players.map(pl => {
      const d = CARS.find(c => c.id === pl.car?.carId) || CARS[0];
      const tags = (pl.id === net.hostId ? '<em class="otag">HOST</em>' : '') + (pl.id === net.selfId ? '<em class="otag me">YOU</em>' : '') + (pl.status === 'race' ? '<em class="otag race">RACING</em>' : '') + (pl.away ? '<em class="otag away">RECONNECTING…</em>' : '');
      const kick = host && pl.id !== net.selfId ? `<button class="okick" data-act="okick:${esc(pl.id)}" title="Remove ${esc(pl.name)} from the lobby">✕</button>` : '';
      return `<div class="${pl.id === net.selfId ? 'me' : ''}"><u style="background:${pl.car?.color || '#888'}"></u><span>${esc(pl.name)} <i class="bdgs">${badgesHtml(pl.b)}</i>${tags}</span><small>${d.n}</small>${kick}</div>`;
    }).join('') + Array.from({ length: MAX_PLAYERS - net.players.length }, () => `<div class="empty"><u></u><span>Open slot</span><small></small></div>`).join('');
    const seg = (key, opts, cur) => `<div class="seg">${opts.map(([v, n]) => `<button class="${cur === v ? 'on' : ''}" data-act="oset:${key}:${v}">${n}</button>`).join('')}</div>`;
    const step = (label, key, v) => `<div class="row"><span>${label}</span><button class="stp" data-act="ostep:${key}:-1">−</button><b class="v">${v}</b><button class="stp" data-act="ostep:${key}:1">+</button></div>`;
    const space = THEMES[tr.theme].space;
    const wx = WEATHERS.filter(([v]) => !(space && (v === 'rain' || v === 'snow'))).map(([v, n]) => [v, n.toUpperCase()]);
    this.after = () => { const big = this.ui.querySelector('.tp-map'); if (big) this.drawTrack(big, S.track, 'big'); };
    const start = host
      ? `<button class="btn big" data-act="ostart" data-primary ${racing || away ? 'disabled' : ''}>${racing ? `WAITING FOR ${racing} RACING…` : away ? 'WAITING FOR RECONNECT…' : 'START RACE'}</button>`
      : `<div class="desc owait">${hostLost ? '⚠ Connection to the host lost — reconnecting…' : racing ? 'A race is in progress — you will join the next one.' : 'Waiting for the host to start the race…'}</div>`;
    return `<div class="screen online">${this.topbar('ONLINE <span class="thin">06</span>')}
      <div class="cols">
        <div class="panel glass trackpanel"><h2>TRACK</h2>
          <div class="tp"><div class="tp-mapbox"><canvas class="tp-map" width="720" height="400"></canvas></div>
            <div class="tp-info"><div class="tp-name"><small>${tr.gp ? '★ GRAND PRIX CIRCUIT' : space ? 'SPACE' : tr.theme.toUpperCase()}</small><b>${tr.n}</b></div><div class="tp-desc">${tr.d}</div>${legendHtml(this.trackFor(S.track, S.xl))}</div></div>
          <div class="startbar" style="justify-content:space-between"><button class="btn ghost" data-act="otrack:-1">‹ ${host ? '' : 'SUGGEST '}PREV TRACK</button><button class="btn ghost" data-act="otrack:1">${host ? '' : 'SUGGEST '}NEXT TRACK ›</button></div>
          ${tr.gp ? `<div class="row"><span>XL size</span><button class="toggle ${S.xl ? 'on' : ''}" data-act="otog:xl"></button><small>x2.5 · about ${(trackStats(this.trackFor(S.track)).km * XL_SCALE).toFixed(0)} km laps</small></div>` : ''}
          <h2 style="margin-top:10px">MODE</h2>${seg('mode', [['race', 'RACE'], ['f1', 'PURE'], ['items', 'POWER-UPS']], S.mode === 'skill' ? 'race' : S.mode || 'race')}
          ${this.skillRow(!!S.skill, 'otog:skill')}
          ${step('Laps', 'laps', S.laps)}${step('AI rivals', 'bots', clamp(S.bots | 0, 0, MAX_BOTS))}
          <h2 style="margin-top:10px">AI DIFFICULTY</h2>${seg('diff', DIFFICULTY.map((d, i) => [i, d.n.toUpperCase()]), S.diff)}
          <h2 style="margin-top:10px">WEATHER</h2>${seg('weather', wx, S.weather)}
          <div class="row"><span>Fuel & tyres</span><button class="toggle ${S.wear ? 'on' : ''}" data-act="otog:wear"></button><small>Wear + pit stops</small></div>
          ${host ? '' : '<div class="desc">Tap any setting to suggest it to the host. They decide whether to apply it.</div>'}
        </div>
        <div class="panel glass"><h2>LOBBY CODE</h2>
          <div class="ocodebig">${net.code.split('').map(ch => `<i>${ch}</i>`).join('')}</div>
          <div class="startbar" style="justify-content:center;margin-top:6px"><button class="btn ghost sm" data-act="ocopy">COPY CODE</button><button class="btn ghost sm" data-act="olink">COPY INVITE LINK</button></div>
          ${host && net.suggestions.length ? `<h2 style="margin-top:12px">SUGGESTIONS</h2><div class="osug">${net.suggestions.map((sg, i) => `<div><span><b>${esc(sg.name)}</b> suggests ${esc(this.patchText(sg.patch))}</span><button class="btn sm" data-act="osacc:${i}">APPLY</button><button class="btn ghost sm" data-act="osdis:${i}" aria-label="Dismiss">✕</button></div>`).join('')}</div>` : ''}
          <h2 style="margin-top:12px">PLAYERS ${net.players.length} / ${MAX_PLAYERS}</h2><div class="oplayers">${players}</div>
          ${nickRow}${myCar}
          <div class="startbar"><button class="btn ghost" data-act="oleave">LEAVE</button>${start}</div>
          <div class="odiag">${net.diagLine()}</div></div>
      </div></div>`;
  }

  startTutorial() {
    const cfg = { mode: 'tutorial', track: Math.max(0, TRACKS.findIndex(t => t.id === 'sakura')), laps: 1, bots: 0, diff: 0, weather: 'clear', wear: false, players: [this.playerCfg(1)] };
    save(); this.app.startRace(cfg);
  }

  // account codes: username + password, each code works once per account
  codeModal(msg = '') {
    this.coding = true;
    this.overlayHtml(`<div class="modal glass vault"><h1>REDEEM A CODE</h1>
      <div class="desc" style="text-align:center">Enter the username and password you were given. Each code can be used once on this account.</div>
      <input id="vu" class="oinput" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="40" placeholder="Username">
      <input id="vk" class="oinput" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="64" placeholder="Password">
      <div class="vmsg">${msg}</div><div class="btns"><button class="btn ghost" data-act="vclose" data-back>CANCEL</button><button class="btn" data-act="vgo" data-primary>REDEEM</button></div></div>`);
    setTimeout(() => {
      const u = this.ui.querySelector('#vu'), k = this.ui.querySelector('#vk'); if (!u) return;
      u.focus();
      const key = e => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); if (e.target === u) k.focus(); else this.codeSubmit(); } else if (e.key === 'Escape') { this.coding = false; this.closeOverlay(); } };
      u.onkeydown = key; k.onkeydown = key;
    }, 40);
  }
  async codeSubmit() {
    const P = this.P, u = this.ui.querySelector('#vu'), inp = this.ui.querySelector('#vk'), msg = this.ui.querySelector('.vault .vmsg');
    if (!inp || this.vBusy) return;
    if (!calibAvailable()) { msg.textContent = 'Codes need a secure (https) page'; return; }
    const wait = Math.ceil(((P.vt || 0) - Date.now()) / 1000);
    if (wait > 0) { msg.textContent = `Too many tries · wait ${wait}s`; sfx.deny(); return; }
    if (!u.value.trim() || !inp.value) { msg.textContent = 'Enter both the username and the password'; sfx.deny(); return; }
    this.vBusy = true; msg.textContent = 'Checking…';
    const id = await tryCode(u.value, inp.value); inp.value = '';
    this.vBusy = false;
    if (!id) {
      P.vf = (P.vf || 0) + 1;
      if (P.vf >= 3) P.vt = Date.now() + Math.min(3600, 15 * 2 ** (P.vf - 3)) * 1000;
      saveNow(); sfx.deny();
      const m = this.ui.querySelector('.vault'); if (m) { m.classList.remove('shake'); void m.offsetWidth; m.classList.add('shake'); }
      msg.textContent = P.vf >= 3 ? `Wrong username or password · locked for ${Math.min(3600, 15 * 2 ** (P.vf - 3))}s` : 'Wrong username or password';
      return;
    }
    delete P.vf; delete P.vt;
    const r = redeem(id);
    if (!r.ok) { saveNow(); sfx.deny(); msg.textContent = r.msg; return; }
    this.coding = false; this.closeOverlay(); sfx.levelUp(); this.thumbCache = {};
    this.app.globalToast((id.startsWith('car:') ? '🚗' : { premium: '⭐', cash5000: '₵', cash10000: '₵', cash20000: '₵', trackhack: '🗺' }[id] || '👑'), r.title, r.msg);
    this.show(this.screen, this.params);
  }
  // owner accounts can switch between the owner progress and a normal player's progress
  ownerCard() {
    const tier = ownerTier(); if (!tier) return '';
    const own = isFull();
    return `<div class="panel glass own-card ${own ? 'on' : ''}"><div class="tut-ic">${own ? '👑' : '🙂'}</div><div><b>${own ? (tier === 'ownerfull' ? 'OWNER ACCOUNT · EVERYTHING' : 'OWNER ACCOUNT') : 'NORMAL PLAYER'}</b>
      <small>${own ? 'Playing with owner progress: everything is open. Switch to play as a normal player — same account and name, separate progress.' : 'This account has owner access. Switch back any time — your normal progress is kept.'}</small></div>
      <button class="btn ${own ? 'ghost' : ''}" data-act="omode:${own ? 'normal' : 'owner'}">${own ? 'PLAY AS NORMAL PLAYER' : 'SWITCH TO OWNER'}</button></div>`;
  }

  // levels: what every level unlocks and how far away it is
  scr_levels(p) {
    const P = this.P, L = level(), full = isFull(), tab = this.lvTab || 'road';
    const RANKS = [[1, 'ROOKIE'], [5, 'AMATEUR'], [10, 'PRO'], [15, 'ELITE'], [20, 'MASTER'], [25, 'LEGEND'], [30, 'ICON'], [35, 'TITAN'], [40, 'VETERAN'], [45, 'MYTH'], [50, 'IMMORTAL']];
    const rankOf = l => RANKS.filter(r => l >= r[0]).pop()[1];
    const toNext = L >= MAX_LEVEL ? 0 : levelXp(L + 1) - P.xp;
    const x0 = levelXp(L), x1 = levelXp(Math.min(MAX_LEVEL, L + 1)), pct = L >= MAX_LEVEL ? 100 : clamp((P.xp - x0) / (x1 - x0) * 100, 0, 100);
    // what each level gives
    const rewards = l => {
      const r = [];
      for (const c of CARS) if ((c.lvl || 1) === l && l > 1) r.push({ k: 'car', c, t: c.n, s: c.reward ? 'FREE CAR' : 'NEW CAR' });
      for (let k = 0; k < 3; k++) if (UPGRADES[0].lvl[k] === l && l > 1) r.push({ k: 'upg', t: 'UPGRADE ' + ['I', 'II', 'III'][k], s: 'ALL PARTS' });
      for (const u of UPGRADES) if (u.lvl[0] !== UPGRADES[0].lvl[0]) for (let k = 0; k < 3; k++) if (u.lvl[k] === l) r.push({ k: 'upg', t: u.n.toUpperCase() + ' ' + ['I', 'II', 'III'][k], s: 'NEW PART' });
      for (const [id, b] of Object.entries(BADGES)) if (b.lvl === l) r.push({ k: 'badge', id, t: 'BADGE', s: b.t.split(' ·')[0].toUpperCase() });
      if (l === PAINT_LVL) r.push({ k: 'paint', t: 'PAINT MIXER', s: 'ANY COLOUR' });
      return r;
    };
    const carImg = c => { const pt = paintOf(c.id); return `<img src="${this.thumb(c.id, pt.c, pt.s)}">`; };
    const tiles = [];
    for (let l = 2; l <= MAX_LEVEL; l++) {
      const got = l <= L, cur = l === L + 1, rw = rewards(l), main = rw[0], big = !!main;
      const art = !main ? `<div class="rt-coin">₵</div>` : main.k === 'car' ? carImg(main.c) : main.k === 'badge' ? `<div class="rt-ico">${badgeHtml(main.id, 'big')}</div>` : `<div class="rt-ico">${main.k === 'upg' ? '🔧' : '🎨'}</div>`;
      const need = Math.max(0, levelXp(l) - P.xp);
      tiles.push(`<div class="rt ${got ? 'got' : cur ? 'cur' : 'lock'} ${big ? 'big' : ''} ${l % 5 === 0 ? 'mile' : ''}">
        <div class="rt-n">${l}</div>
        <div class="rt-art">${art}</div>
        <div class="rt-t">${main ? main.t : 'CREDITS'}</div>
        <div class="rt-s">${main ? main.s + (rw.length > 1 ? ' +' + (rw.length - 1) : '') : ''}</div>
        <div class="rt-cr">+₵${fmtNum(levelReward(l))}</div>
        <div class="rt-st">${got ? '✔ CLAIMED' : cur ? fmtNum(need) + ' XP' : '🔒 ' + fmtNum(need) + ' XP'}</div>
        ${l % 5 === 0 ? `<div class="rt-rank">${rankOf(l)}</div>` : ''}</div>`);
    }
    // the next level with a real unlock (car, upgrade, paint)
    let nb = null; for (let l = L + 1; l <= MAX_LEVEL && !nb; l++) if (rewards(l).length) nb = { l, r: rewards(l)[0] };
    const R = 54, C = 2 * Math.PI * R;
    this.after = () => {
      const tr = this.ui.querySelector('.rtrack'), c = tr && tr.querySelector('.rt.cur');
      if (tr) tr.querySelector('.rt-rail').style.width = tr.scrollWidth + 'px';
      if (tr && !tr._sc) { tr._sc = 1; tr.style.scrollBehavior = 'auto'; tr.scrollLeft = c ? c.offsetLeft - tr.clientWidth / 2 + c.clientWidth / 2 : tr.scrollWidth; tr.style.scrollBehavior = ''; }
    };
    return `<div class="screen levels">${this.topbar('LEVELS', p.ret || 'main')}
      <div class="lvhero">
        <div class="lvbadge"><svg viewBox="0 0 128 128"><circle cx="64" cy="64" r="${R}" class="rg-bg"/><circle cx="64" cy="64" r="${R}" class="rg" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - pct / 100)}"/></svg>
          <div class="lvb-in"><small>LEVEL</small><b>${L}</b><span>${rankOf(L)}</span></div></div>
        <div class="lvinfo">
          <div class="lvi-t">${L >= MAX_LEVEL ? 'MAX LEVEL' : `${fmtNum(toNext)} <small>XP TO LEVEL ${L + 1}</small>`}</div>
          <div class="lvbar"><i style="width:${pct}%"></i><span>${L >= MAX_LEVEL ? '' : fmtNum(P.xp - x0) + ' / ' + fmtNum(x1 - x0)}</span></div>
          <div class="lvi-d">${fmtNum(P.xp)} XP total · every race gives XP, better finishes give more${full ? ' · <b>Owner mode: everything is open</b>' : ''}</div>
        </div>
        ${nb ? `<div class="lvnext"><small>NEXT UNLOCK · LEVEL ${nb.l}</small>${nb.r.k === 'car' ? carImg(nb.r.c) : nb.r.k === 'badge' ? `<div class="rt-ico">${badgeHtml(nb.r.id, 'big')}</div>` : `<div class="rt-ico">${nb.r.k === 'upg' ? '🔧' : '🎨'}</div>`}<b>${nb.r.t}</b></div>` : ''}
      </div>
      ${(() => { const n = openMissionCount(); return `<div class="seg lvtabs"><button class="${tab === 'road' ? 'on' : ''}" data-act="lvtab:road">REWARDS ROAD</button><button class="${tab === 'miss' ? 'on' : ''}" data-act="lvtab:miss">MISSIONS${missionsOpen() ? ` <em class="mdot">${n}</em>` : ' 🔒'}</button></div>`; })()}
      ${tab === 'miss' ? this.missionsPanel() : `<div class="rtrack" data-hscroll><div class="rt-rail"></div>${tiles.join('')}</div>
      <div class="desc lvfoot">Scroll the road to see every reward · claimed rewards are added automatically</div>`}</div>`;
  }

  // missions: five per level from MISSION_LVL; unfinished ones stay open
  missionsPanel() {
    if (!missionsOpen()) return `<div class="panel glass mpanel"><div class="mlock">🎯<b>MISSIONS UNLOCK AT LEVEL ${MISSION_LVL}</b><small>From level ${MISSION_LVL}, every level gives you ${PER_LEVEL} missions. Finishing all ${PER_LEVEL} of a level pays ${Math.round(MISSION_SHARE * 100)}% of the XP you need for the next level.</small></div></div>`;
    const board = missionBoard(), open = board.filter(g => g.list.some(m => !m.done)), doneN = board.length - open.length;
    const fmtP = m => m.unit === 'km' ? `${(+m.p).toFixed(1)} / ${m.n} km` : `${m.p} / ${m.n}`;
    const groups = open.reverse().map(g => {
      const left = g.list.filter(m => !m.done).length;
      return `<div class="mgroup"><div class="mg-h"><b>LEVEL ${g.L} MISSIONS</b><small>${PER_LEVEL - left} / ${PER_LEVEL} done · +${fmtNum(g.xp)} XP each</small></div>
        ${g.list.map(m => `<div class="mrow ${m.done ? 'done' : ''}"><span class="mchk">${m.done ? '✔' : ''}</span><span class="mtx">${m.text}</span><span class="mbar"><i style="width:${Math.round(m.p / m.n * 100)}%"></i></span><span class="mpr">${m.done ? 'DONE' : fmtP(m)}</span><span class="mxp">+${fmtNum(g.xp)} XP</span></div>`).join('')}</div>`;
    }).join('');
    return `<div class="panel glass mpanel"><div class="desc">Every level gives ${PER_LEVEL} new missions. Missions you haven't finished stay open until you do. Finishing all ${PER_LEVEL} of a level pays ${Math.round(MISSION_SHARE * 100)}% of the XP that level needs. Progress counts in every mode.</div>
      ${groups || '<div class="mlock">✔<b>ALL MISSIONS DONE</b><small>Reach the next level for five new ones.</small></div>'}
      ${doneN ? `<div class="desc" style="margin-top:8px">${doneN} level${doneN > 1 ? 's' : ''} of missions fully completed</div>` : ''}</div>`;
  }

  startQuick(kind) {
    const P = this.P, q = P.quick;
    const mode = kind === 'trial' ? 'trial' : kind === 'drift' ? 'drift' : q.mode;
    const players = [this.playerCfg(1)];
    if (kind === 'split') players.push(this.playerCfg(2));
    if (kind === 'split' && players[1].carId === players[0].carId && players[1].color === players[0].color) { players[1].color = '#2fa8ff'; }
    const cfg = { mode, track: q.track, xl: !!(q.xl && TRACKS[q.track].gp), laps: q.laps, bots: clamp(q.bots, kind === 'split' ? 0 : 1, MAX_BOTS), diff: q.diff, weather: q.weather, wear: q.wear && (mode === 'race' || mode === 'items' || mode === 'f1'), players };
    save(); this.app.startRace(cfg);
  }

  // career
  scr_career() {
    const P = this.P;
    const unlocked = cupOpen;
    return `<div class="screen">${this.topbar('CAREER')}
      <div class="desc" style="margin-top:10px">Finish a cup in the top 3 to unlock the next one. Points: ${POINTS.join(' · ')}</div>
      <div class="cups">${CUPS.map(c => {
        const best = P.cups[c.id], u = unlocked(c), prog = P.career && P.career.cup === c.id;
        return `<div class="cup glass ${u ? '' : 'locked'} ${prog ? 'prog' : ''}" style="--cc:${c.color}" data-act="${u ? 'cup:' + c.id : 'deny'}">
          ${best ? `<div class="medal">${['🥇', '🥈', '🥉'][best - 1] || '✔️'}</div>` : ''}
          <div class="trophy">${TROPHY[c.id]}</div><b>${c.n}</b><small>${c.d}</small>
          <div class="desc">${DIFFICULTY[c.diff].n} AI · ${c.laps} laps · Prize ₵${fmtNum(c.prize)}<br>Team car: <b>${CARS.find(x => x.id === c.car).n}</b>${prog ? `<br><b style="color:${c.color}">IN PROGRESS · Race ${P.career.idx + 1}/${c.races.length}</b>` : ''}</div></div>`;
      }).join('')}</div></div>`;
  }
  scr_cup(p) {
    const P = this.P, cup = CUPS.find(c => c.id === p.id);
    const C = P.career && P.career.cup === cup.id ? P.career : null;
    const nextI = Math.max(0, TRACKS.findIndex(t => t.id === cup.races[C ? Math.min(C.idx, cup.races.length - 1) : 0][0]));
    this.after = () => { const big = this.ui.querySelector('.tp-map'); if (big) this.drawTrack(big, nextI, 'big'); };
    const races = cup.races.map(([tid], k) => {
      const t = TRACKS.find(x => x.id === tid), done = C && k < C.idx, cur = C ? k === C.idx : k === 0;
      let res = ''; if (done) { const r = C.results[k].find(x => x.name === P.name); res = r ? ordinal(r.pos) : ''; }
      return `<div class="${done ? 'done' : ''} ${cur ? 'cur' : ''}"><b style="width:24px">${k + 1}</b><span style="flex:1">${t.n}</span><b>${res}</b></div>`;
    }).join('');
    let table = '';
    if (C) {
      const rows = Object.entries(C.pts).sort((a, b) => b[1] - a[1]);
      const col = n => n === P.name ? CARS.find(c => c.id === cup.car).c : (C.roster.find(r => r.name === n) || {}).color || '#888';
      table = `<h2 style="margin-top:14px">STANDINGS</h2><div class="standings">${rows.map(([n, pts], i) => `<div class="${n === P.name ? 'me' : ''}"><b>${i + 1}</b><u style="background:${col(n)}"></u><span>${n}</span><span></span><b>${pts}</b></div>`).join('')}</div>`;
    }
    return `<div class="screen">${this.topbar(cup.n, 'career')}
      <div class="cols"><div class="panel glass"><h2>RACES</h2><div class="racelist">${races}</div>
        <div class="desc">${DIFFICULTY[cup.diff].n} AI · ${cup.laps} laps per race${cup.laps >= 4 ? ' · fuel & tyre wear on' : ''}. Prize ₵${fmtNum(cup.prize)} for the cup winner (½ for 2nd, ¼ for 3rd).</div>${table}</div>
      <div class="panel glass"><h2>${C ? 'NEXT' : 'FIRST'} TRACK · ${TRACKS[nextI].n.toUpperCase()}</h2><div class="tp"><div class="tp-mapbox"><canvas class="tp-map" width="720" height="400"></canvas></div><div class="tp-info">${legendHtml(this.trackFor(nextI))}</div></div>
        <h2 style="margin-top:12px">TEAM CAR</h2>${(() => { const d = CARS.find(c => c.id === cup.car); return `<div class="carcard"><img src="${this.thumb(d.id, d.c, d.s, '')}"><div style="flex:1"><b>${d.n}</b><small>${d.d}</small><small style="color:var(--acc)">Fixed for the ${cup.n}: stock settings, no upgrades or paint.</small></div></div>`; })()}
        <div class="startbar">${C ? `<button class="btn ghost" data-act="abandon:${cup.id}">ABANDON</button>` : ''}<button class="btn big" data-act="cuprace:${cup.id}" data-primary>${C ? 'START RACE ' + (C.idx + 1) : 'START CUP'}</button></div></div></div></div>`;
  }
  startCupRace(id) {
    const P = this.P, cup = CUPS.find(c => c.id === id);
    if (!P.career || P.career.cup !== id) {
      const names = Array.from({ length: 7 }, (_, k) => botName(k)), pool = CARS.filter(c => c.id !== cup.car).sort(() => rnd() - .5);
      const roster = names.map((n, k) => ({ name: n, carId: pool[k % pool.length].id, color: BOT_COLORS[k % BOT_COLORS.length], stripe: ['#ffffff', '#ffd23f', '#111111', '#e7f4ff'][k % 4] }));
      P.career = { cup: id, idx: 0, pts: Object.fromEntries([[P.name, 0], ...roster.map(r => [r.name, 0])]), results: [], roster };
    }
    const C = P.career, [tid] = cup.races[C.idx];
    // the cup's team car is always the same: nobody else in the field drives it
    if (C.roster.some(r => r.carId === cup.car)) {
      const used = new Set(C.roster.map(r => r.carId)); used.add(cup.car);
      const spare = CARS.map(c => c.id).filter(x => !used.has(x));
      for (const r of C.roster) if (r.carId === cup.car) r.carId = spare.shift() || r.carId;
    }
    const trIdx = TRACKS.findIndex(t => t.id === tid);
    const cfg = { mode: 'race', track: trIdx, laps: TRACKS[trIdx].gp ? Math.min(cup.laps, 3) : cup.laps, bots: 7, diff: cup.diff, weather: 'auto', wear: cup.laps >= 4, players: [this.playerCfg(1, cup.car)], cup: id, roster: C.roster };
    saveNow(); this.app.startRace(cfg);
  }

  // garage
  scr_garage(p) {
    const P = this.P, slot = p.slot || 1, cur = slot === 2 ? P.car2 : P.car, view = p.view || cur;
    const d = CARS.find(c => c.id === view), owned = owns(view), up = upgradesOf(view), pt = paintOf(view);
    const list = CARS.map(c => {
      const o = owns(c.id), pp = paintOf(c.id), lv = carLevelOk(c);
      return `<div class="g-car ${c.id === view ? 'on' : ''} ${o ? '' : 'locked'}" data-act="gview:${c.id}"><img src="${this.thumb(c.id, pp.c, pp.s)}"><div><b>${c.n}</b><small>${o ? (c.id === cur ? '✔ SELECTED' : 'OWNED') : lv ? '₵ ' + fmtNum(c.price) : '🔒 LEVEL ' + c.lvl}</small></div></div>`;
    }).join('');
    const statRow = (n, base, withUp, max) => `<div class="stat"><span>${n}</span><div class="bar"><i class="up" style="width:${clamp(withUp / max * 100, 4, 100)}%"></i><i style="width:${clamp(base / max * 100, 4, 100)}%"></i></div></div>`;
    const stats = statRow('Top speed', d.vt, d.vt * (1 + .03 * up.engine), 87) + statRow('Accel', d.pw, d.pw * (1 + .055 * up.engine), 21) + statRow('Grip', d.gr, d.gr * (1 + .045 * up.tires + .012 * up.aero), 1.9) + statRow('Aero', d.ds, d.ds * (1 + .16 * up.aero), .0115) + statRow('Drift', d.dr, d.dr, 1.4) + statRow('Toughness', d.mass, d.mass * (1 + .12 * up.armor), 2);
    const upg = owned ? UPGRADES.map(u => {
      const l = up[u.id], cost = u.cost[l], need = l < 3 ? u.lvl[l] : 0, lvOk = isFull() || level() >= need;
      return `<div class="upg" title="${esc(u.d)}"><div><b>${u.n}</b> <div class="pips">${[0, 1, 2].map(k => `<i class="${k < l ? 'on' : ''}"></i>`).join('')}</div></div>${l >= 3 ? '<b style="color:var(--g)">MAX</b>' : lvOk ? `<button class="btn sm" data-act="upg:${view}:${u.id}" ${P.credits < cost ? 'disabled' : ''}>₵${fmtNum(cost)}</button>` : `<button class="btn sm ghost" data-act="levels" title="Reach level ${need} to buy this step">🔒 LV ${need}</button>`}</div>`;
    }).join('') : '<div class="desc">Buy this car to upgrade and paint it.</div>';
    const ed = this.paintEd || 'c';
    const paint = owned ? `<div class="seg" style="margin-bottom:8px"><button class="${ed === 'c' ? 'on' : ''}" data-act="ped:c">BODY</button><button class="${ed === 's' ? 'on' : ''}" data-act="ped:s">STRIPE</button></div>
      <div class="sw">${PAL.map(c => `<button style="background:${c}" class="${pt[ed].toLowerCase() === c ? 'on' : ''}" data-act="paint:${view}:${c}"></button>`).join('')}</div>
      ${isFull() || level() >= PAINT_LVL ? this.picker(view, pt[ed]) : `<div class="desc">🔒 The custom colour mixer unlocks at level ${PAINT_LVL}. <button class="btn ghost sm" data-act="levels">LEVELS</button></div>`}` : '';
    const worn = skinOf(view), tierN = ['', 'LIVERY', 'PRO KIT', 'ELITE'];
    const skinCard = (id, name, tier, has, price, tip) => {
      const on = (worn || 'none') === id;
      const act = has ? `skinsel:${view}:${id}` : `skinbuy:${view}:${id}`;
      return `<button class="skc t${tier} ${on ? 'on' : ''} ${has ? '' : 'buy'}" data-act="${act}" title="${esc(tip)}" ${!has && P.credits < price ? 'disabled' : ''}><img src="${this.thumb(view, pt.c, pt.s, id === 'none' ? '' : id)}"><b>${name}</b><small>${on ? '✔ WORN' : has ? (tierN[tier] || 'STOCK') : '₵' + fmtNum(price)}</small></button>`;
    };
    const skinPanel = owned ? `<div class="panel glass"><h2>SKINS</h2><div class="skgrid">${skinCard('none', 'Factory', 0, true, 0, 'The stock design')}${skinsOf(view).map(k => skinCard(k.id, k.n, k.tier, ownsSkin(k.id), k.price, k.d)).join('')}</div></div>` : '';
    let action;
    if (!owned && !carLevelOk(d)) action = `<button class="btn big ghost" data-act="levels">🔒 REACH LEVEL ${d.lvl}</button>`;
    else if (!owned) action = `<button class="btn big" data-act="buy:${view}" data-primary ${P.credits < d.price ? 'disabled' : ''}>BUY ₵${fmtNum(d.price)}</button>`;
    else if (view !== cur) action = `<button class="btn big" data-act="pick:${view}:${slot}" data-primary>SELECT</button>`;
    else action = `<button class="btn big ghost" data-act="back" data-primary data-back="${p.ret || 'main'}">✔ SELECTED</button>`;
    return `<div class="screen garage">${this.topbar('GARAGE' + (slot === 2 ? ' · PLAYER 2' : ''), p.ret || 'main')}
      <div class="g-cols"><div class="g-list">${list}</div>
        <div class="g-center"><div class="nm">${d.n}</div><div class="ds">${d.d}</div><div class="act">${action}</div><small style="margin-top:8px">Drag to rotate</small></div>
        <div class="g-side"><div class="panel glass"><h2>PERFORMANCE</h2>${stats}</div>
          <div class="panel glass"><h2>UPGRADES</h2>${upg}</div>${skinPanel}${owned ? `<div class="panel glass"><h2>PAINT</h2>${paint}</div>` : ''}</div></div></div>`;
  }

  // custom colour: saturation/brightness field + hue strip + hex entry
  picker(id, hex) {
    const cp = this.cp && this.cp.hex === hex.toLowerCase() ? this.cp : (this.cp = { ...hex2hsv(hex), hex: hex.toLowerCase() });
    return `<div class="cpk" data-cp="${id}">
      <div class="cp-sv" data-drag="sv" style="--hue:hsl(${cp.h} 100% 50%)"><i style="left:${cp.s * 100}%;top:${(1 - cp.v) * 100}%"></i></div>
      <div class="cp-hue" data-drag="hue"><i style="left:${cp.h / 3.6}%"></i></div>
      <div class="cp-row"><span class="cp-sw" style="background:${hex}"></span><input class="cp-hex" value="${hex.toUpperCase()}" maxlength="7" spellcheck="false" autocomplete="off"><button class="btn ghost sm" data-act="paintreset:${id}">RESET</button></div></div>`;
  }
  pickerApply(final) {
    const root = this.ui.querySelector('.cpk'); if (!root) return;
    const id = root.dataset.cp, ed = this.paintEd || 'c', cp = this.cp, hex = hsv2hex(cp.h, cp.s, cp.v);
    cp.hex = hex;
    root.querySelector('.cp-sv').style.setProperty('--hue', `hsl(${cp.h} 100% 50%)`);
    Object.assign(root.querySelector('.cp-sv i').style, { left: cp.s * 100 + '%', top: (1 - cp.v) * 100 + '%' });
    root.querySelector('.cp-hue i').style.left = cp.h / 3.6 + '%';
    root.querySelector('.cp-sw').style.background = hex;
    const inp = root.querySelector('.cp-hex'); if (document.activeElement !== inp) inp.value = hex.toUpperCase();
    this.P.paint[id] = { ...paintOf(id), [ed]: hex }; this.showCar(id, paintOf(id));
    if (final) { save(); this.thumbCache = {}; this.show(this.screen, this.params); }
  }
  pickerDrag(e) {
    const el = e.target.closest('[data-drag]'); if (!el) return false;
    const kind = el.dataset.drag, rect = el.getBoundingClientRect();
    const move = ev => {
      const u = clamp((ev.clientX - rect.left) / rect.width, 0, 1), v = clamp((ev.clientY - rect.top) / rect.height, 0, 1);
      if (kind === 'sv') { this.cp.s = u; this.cp.v = 1 - v; } else this.cp.h = u * 359.9;
      this.pickerApply(false);
    };
    const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); this.pickerApply(true); };
    addEventListener('pointermove', move); addEventListener('pointerup', up); move(e);
    return true;
  }

  scr_records() {
    const P = this.P, tab = this.recTab || 'laps';
    let body = '';
    if (tab === 'laps') {
      body = `<div class="standings rec"><div class="hd"><b></b><u style="border:0"></u><span>TRACK</span><span>BEST LAP</span><b>BEST DRIFT LAP</b></div>${TRACKS.map(t => `<div><b></b><u style="background:${THEMES[t.theme].sky[1]}"></u><span>${t.n}</span><span>${fmtTime(P.laps[t.id]?.t)}</span><b>${P.drift[t.id] ? fmtNum(P.drift[t.id].s) : '—'}</b></div>`).join('')}</div>`;
    } else if (tab === 'ach') {
      const n = ACHIEVEMENTS.filter(a => P.ach[a.id]).length;
      const worn = myBadges(), all = [...ACHIEVEMENTS.map(a => ({ id: a.id, n: a.n, d: a.d })), ...Object.entries(BADGES).filter(([, b]) => b.lvl).map(([id, b]) => ({ id, n: b.t.split(' ·')[0], d: 'Reach level ' + b.lvl }))];
      const nb = all.filter(a => badgeOk(a.id)).length;
      body = `<div class="bwear"><b>WEARING</b><span class="bslots">${Array.from({ length: MAX_BADGES }, (_, k) => worn[k] ? `<button class="bslot" data-act="badge:${worn[k]}" title="Take off">${badgeHtml(worn[k], 'big')}</button>` : '<span class="bslot empty"></span>').join('')}</span>
        <small>${n} / ${ACHIEVEMENTS.length} achievements · ${nb} badges unlocked. Every achievement gives a badge; wear up to ${MAX_BADGES} beside your name. Tap a badge to wear it or take it off.</small></div>
        <div class="ach">${all.map(a => { const ok = badgeOk(a.id), on = worn.includes(a.id); return `<div class="${ok ? 'got' : ''} ${on ? 'worn' : ''}" ${ok ? `data-act="badge:${a.id}" role="button"` : ''}>${badgeHtml(a.id, 'big')}<div><b>${a.n}</b><small>${a.d}</small>${on ? '<em>WEARING</em>' : ''}</div></div>`; }).join('')}</div>`;
    } else {
      const s = P.stats;
      body = `<div class="standings">${[['Races', s.races], ['Wins', s.wins], ['Podiums', s.podiums], ['Missile hits', s.missileHits || 0], ['Best drift score', fmtNum(s.driftBest || 0)], ['Distance driven', (s.km || 0).toFixed(1) + ' km'], ['Level', level()], ['Cars owned', CARS.filter(c => owns(c.id)).length + ' / ' + CARS.length]].map(([k, v]) => `<div><b></b><span></span><span>${k}</span><span></span><b>${v}</b></div>`).join('')}</div>`;
    }
    return `<div class="screen">${this.topbar('RECORDS')}<div class="seg" style="max-width:480px;margin-top:12px">${[['laps', 'BEST LAPS'], ['ach', 'ACHIEVEMENTS'], ['stats', 'STATS']].map(([k, n]) => `<button class="${tab === k ? 'on' : ''}" data-act="rtab:${k}">${n}</button>`).join('')}</div>
      <div class="panel glass" style="margin-top:12px;flex:1;max-width:900px">${body}</div></div>`;
  }

  settingsBody() {
    const s = this.P.settings;
    const slider = (k, n) => `<label class="row"><span>${n}</span><input type="range" min="0" max="1" step="0.01" value="${s[k]}" data-set="${k}"><b style="width:44px;text-align:right">${Math.round(s[k] * 100)}%</b></label>`;
    const seg = (k, opts) => `<div class="seg">${opts.map(([v, n]) => `<button class="${s[k] === v ? 'on' : ''}" data-act="sset:${k}:${v}">${n}</button>`).join('')}</div>`;
    return `<div class="settings" style="text-align:left">
      <h2>AUDIO</h2>${slider('master', 'Master')}${slider('music', 'Music')}${slider('sfx', 'Effects')}${slider('engine', 'Engine')}
      <h2 style="margin-top:14px">GRAPHICS</h2><div class="row"><span>Quality</span>${seg('quality', [['low', 'LOW'], ['medium', 'MEDIUM'], ['high', 'HIGH']])}</div>
      <div class="row"><span>Show FPS</span><button class="toggle ${s.fps ? 'on' : ''}" data-act="stog:fps"></button></div>
      <label class="row"><span>Screen shake</span><input type="range" min="0" max="1.5" step="0.05" value="${s.shake}" data-set="shake"><b style="width:44px;text-align:right">${Math.round(s.shake * 100)}%</b></label>
      ${this.fullscreenRows(s)}
      <h2 style="margin-top:14px">GAMEPLAY</h2><div class="row"><span>Speed units</span>${seg('units', [['kmh', 'KM/H'], ['mph', 'MPH']])}</div>
      <div class="row"><span>Default camera</span>${seg('camera', [[0, 'CHASE'], [1, 'FAR'], [2, 'HOOD']])}</div>
      <div class="row"><span>Steering assist</span><button class="toggle ${s.assist ? 'on' : ''}" data-act="stog:assist"></button><small>Extra grip for beginners</small></div>
      <div class="row"><span>Touch controls</span>${seg('touch', [['auto', 'AUTO'], ['on', 'ON'], ['off', 'OFF']])}</div>
      <div class="keys">${KEY_HELP.solo}<br>${KEY_HELP.pad}</div></div>`;
  }
  // fullscreen: the API where the browser has one; on iPhone the way to lose the address bar is the Home Screen app
  fullscreenLabel() { return isStandalone() ? 'ACTIVE' : fsApi() ? (isFullscreen() ? 'EXIT' : 'ENTER') : isIOS() ? 'HOW TO' : ''; }
  fullscreenRows(s) {
    const l = this.fullscreenLabel(); if (!l) return '';
    return `<h2 style="margin-top:14px">DISPLAY</h2><div class="row"><span>Fullscreen</span><button class="btn ghost sm" data-act="fullscreen" ${l === 'ACTIVE' ? 'disabled' : ''}>${l}</button>${!fsApi() && isIOS() && !isStandalone() ? '<small>Hides the address bar on iPhone</small>' : ''}</div>
      ${fsApi() && !isStandalone() ? `<div class="row"><span>Go fullscreen on first tap</span><button class="toggle ${s.autoFull ? 'on' : ''}" data-act="stog:autoFull"></button></div>` : ''}`;
  }
  async fullscreenAction() {
    if (isStandalone()) return;
    if (fsApi()) { await toggleFullscreen(); if (!this.overlay) this.show(this.screen, this.params); return; }
    if (isIOS()) this.overlayHtml(`<div class="modal glass"><h1>PLAY FULLSCREEN</h1>
      <div class="desc" style="text-align:left;line-height:1.6">iPhone Safari cannot hide its address bar on a web page, but a Home Screen app has none:<br><br>
      <b>1.</b> Tap the Share button <b>⎙</b> in Safari.<br><b>2.</b> Choose <b>Add to Home Screen</b>.<br><b>3.</b> Open <b>Apex Racing</b> from your Home Screen. It starts fullscreen, in landscape, and zoom is off.<br><br>Your progress stays the same.</div>
      <div class="btns"><button class="btn" data-act="vclose" data-back data-primary>GOT IT</button></div></div>`);
  }
  scr_settings() {
    return `<div class="screen">${this.topbar('<span class="gear"><svg viewBox="0 0 24 24"><path d="M19.4 13a7.6 7.6 0 0 0 0-2l2.1-1.6-2-3.5-2.5 1a7.4 7.4 0 0 0-1.7-1L15 3.3h-4l-.4 2.6a7.4 7.4 0 0 0-1.7 1l-2.5-1-2 3.5L6.6 11a7.6 7.6 0 0 0 0 2l-2.2 1.6 2 3.5 2.5-1a7.4 7.4 0 0 0 1.7 1l.4 2.6h4l.4-2.6a7.4 7.4 0 0 0 1.7-1l2.5 1 2-3.5zM13 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7z" fill="currentColor"/></svg></span>SETTINGS')}
      <div class="set-grid">
        ${cloud.enabled ? `<div class="panel glass acct-card"><div class="tut-ic">☁</div>${this.accountLine(true)}</div>` : ''}
        ${this.ownerCard()}
        <div class="panel glass tut-card"><div class="tut-ic">🎓</div><div><b>Driving school</b><small>One guided lap of Sakura Park: accelerate, steer, brake, drift, nitro, split routes and resets. Takes about a minute.</small></div><button class="btn" data-act="tutorial">PLAY TUTORIAL</button></div>
        <div class="panel glass" style="overflow:auto">${this.settingsBody()}
        <div class="startbar" style="justify-content:space-between"><span style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn ghost sm" data-act="wipe">RESET PROGRESS</button><button class="btn ghost sm" data-act="code">REDEEM CODE</button><button class="btn ghost sm" data-act="privacy">PRIVACY &amp; CREDITS</button></span><button class="btn" data-act="back" data-back="main" data-primary>DONE</button></div></div></div></div>`;
  }

  // ── overlays ──
  overlayHtml(inner) {
    let o = this.ui.querySelector('.overlay');
    if (!o) { o = document.createElement('div'); o.className = 'overlay'; this.ui.appendChild(o); }
    o.innerHTML = inner; this.overlay = true; this.ui.style.display = '';
    return o;
  }
  closeOverlay() { const o = this.ui.querySelector('.overlay'); if (o) o.remove(); this.overlay = false; }
  overlayBlocking() { return this.overlay && this.ui.querySelector('.overlay .res'); }
  pauseOverlay(settings = false) {
    const r = this.app.race;
    const t = TRACKS[r.cfg.track];
    const extra = r.mode === 'trial' ? '<button class="btn ghost" data-act="endsession">END SESSION</button>' : '';
    const btns = r.online
      ? `<button class="btn" data-act="resume" data-back>RESUME</button><button class="btn ghost" data-act="psettings">SETTINGS</button><button class="btn ghost" data-act="oquit">LEAVE RACE</button>`
      : `<button class="btn" data-act="resume" data-back>RESUME</button><button class="btn ghost" data-act="restart">RESTART</button><button class="btn ghost" data-act="psettings">SETTINGS</button>${extra}<button class="btn ghost" data-act="quit">QUIT</button>`;
    this.overlayHtml(`<div class="modal glass">${settings ? `<h1>SETTINGS</h1>${this.settingsBody()}<div class="btns"><button class="btn" data-act="pausemenu" data-back>BACK</button></div>` :
      `<h1>${r.online ? 'MENU' : 'PAUSED'}</h1><div>${t.n} · ${r.online ? 'Online race · the race keeps running' : { race: 'Race', f1: 'Pure', skill: 'Skill', items: 'Power-ups', trial: 'Time Trial', drift: 'Drift Attack', tutorial: 'Tutorial' }[r.mode]}${r.cfg && r.cfg.skill ? ' · SKILL' : ''}</div>
      <div class="btns">${btns}</div>
      <div class="keys">${r.split ? KEY_HELP.p1 + '<br>' + KEY_HELP.p2 : KEY_HELP.solo}<br>${KEY_HELP.pad}</div>`}</div>`);
  }
  results(out) {
    const { res, cfg } = out, P = this.P;
    this.lastOut = out;
    const me = res.rows.find(r => r.player === 0);
    let title = 'RACE COMPLETE';
    if (res.mode === 'trial') title = 'SESSION COMPLETE';
    else if (res.mode === 'tutorial') title = '🎓 TUTORIAL COMPLETE';
    else if (res.mode === 'drift') title = fmtNum(res.drift[0] || 0) + ' PTS';
    else if (res.split) { const w = res.rows.find(r => r.player >= 0); title = (w.player === 0 ? 'PLAYER 1' : 'PLAYER 2') + ' WINS'; }
    else if (me) title = me.pos === 1 ? '🏆 VICTORY!' : ordinal(me.pos) + ' PLACE';
    const sub = `${TRACKS[res.track].n} · ${res.online ? 'Online · ' : ''}${{ race: 'Race', f1: 'Pure', skill: 'Skill', items: 'Power-ups', trial: 'Time Trial', drift: 'Drift Attack', tutorial: 'Tutorial' }[res.mode]}${res.skill ? ' · SKILL' : ''}${res.newRecord ? ' · <b style="color:var(--y)">NEW RECORD</b>' : ''}`;
    const rows = res.mode === 'trial' || res.mode === 'drift' || res.mode === 'tutorial' ? '' : `<div class="rtab"><div class="hd"><b>POS</b><u style="border:0"></u><span>DRIVER</span><span>TIME</span><span>BEST LAP</span></div>${res.rows.map(r => `<div class="${r.player >= 0 ? 'me' : ''}"><b>${r.pos}</b><u style="background:${r.color}"></u><span>${r.name} <small>${CARS.find(c => c.id === r.car).n}</small></span><span>${r.eliminated ? 'OUT' : r.time == null ? '—' : r.pos === 1 ? fmtTime(r.time) : '+' + (r.gap ?? 0).toFixed(2) + 's'}</span><span>${fmtTime(r.best)}</span></div>`).join('')}</div>`;
    // records: lap time (any mode) or best drift lap, with the world rank once posted
    const tk = res.trackKey, isDrift = res.mode === 'drift', lbKind = isDrift ? 'drift' : 'laps';
    const showRec = me && res.mode !== 'tutorial' && (res.mode === 'trial' || isDrift || res.newRecord);
    const rank = cloud.enabled ? `<div id="lbres" data-kind="${lbKind}" data-track="${tk}"><small>WORLD RANK</small><b>—</b></div>` : '';
    const trial = !showRec ? '' : isDrift
      ? `<div class="rewards"><div><small>BEST LAP SCORE</small><b>${fmtNum((res.driftLap || {})[0] || 0)}</b></div><div><small>RECORD</small><b>${P.drift[tk] ? fmtNum(P.drift[tk].s) : '—'}</b></div>${rank}</div>`
      : `<div class="rewards"><div><small>BEST LAP</small><b>${fmtTime(me.best)}</b></div><div><small>RECORD</small><b>${fmtTime(P.laps[tk]?.t)}</b></div>${rank}</div>`;
    if (showRec && cloud.enabled) { flushLeaderboard().then(() => fetchBoard(lbKind, tk, true)).then(() => this.cloudChanged()); setTimeout(() => this.cloudChanged(), 0); }
    const rew = !res.split ? `<div class="rewards"><div><small>CREDITS</small><b>+₵${fmtNum(out.credits)}</b></div><div><small>XP</small><b>+${out.xp}</b></div><div><small>BANK</small><b>₵${fmtNum(P.credits)}</b></div></div><div class="desc" style="text-align:center">${out.lines.join(' · ')}</div>${out.levelUp ? `<div class="lvup">⭐ LEVEL ${out.levelUp.to} · +₵${fmtNum(out.levelUp.credits)} <small>see unlocks</small></div>` : ''}` : '';
    let cup = '';
    if (out.cupDone) {
      const { cup: c, table, myPos, prize } = out.cupDone;
      cup = `<h2 style="margin-top:14px;text-align:center">${c.n.toUpperCase()} FINAL STANDINGS</h2><div class="podium">${[1, 0, 2].map(i => table[i] ? `<div style="height:${[110, 80, 60][i]}px;background:${['#ffd23f', '#c9ced6', '#d08a4a'][i]};color:#111">${['🥇', '🥈', '🥉'][i]}<br>${table[i][0]}<br><small>${table[i][1]} pts</small></div>` : '').join('')}</div>
        <div class="desc" style="text-align:center">${myPos <= 3 ? `You finished ${ordinal(myPos)}! Prize ₵${fmtNum(prize)}${myPos === 1 ? ' · Next cup unlocked!' : ''}` : `You finished ${ordinal(myPos)}. Top 3 is needed to unlock the next cup.`}</div>`;
    }
    // win streak / near miss: the reason to press PLAY AGAIN right now
    const st = out.streak, cl = out.close;
    let hook = '';
    if (st && st.n >= 2) hook = `<div class="streak on"><b>🔥 ${st.n} WIN STREAK${st.saved ? ' · SAVED!' : ''}</b><span>Win the next race for +${Math.min(50, st.n * 10)}% credits</span></div>`;
    else if (st && st.atRisk) hook = `<div class="streak risk"><b>🔥 YOUR ${st.atRisk} WIN STREAK IS ON THE LINE</b><span>Win your next race to keep it</span></div>`;
    else if (st && st.lost) hook = `<div class="streak lost"><b>STREAK LOST</b><span>${st.lost} wins in a row · win again to start a new one</span></div>`;
    if (cl) hook += `<div class="soclose">SO CLOSE! ${cl.gap.toFixed(2)} s behind ${esc(cl.name)} for ${ordinal(cl.pos)}</div>`;
    const hookBtn = st && st.atRisk ? 'SAVE THE STREAK ›' : st && st.n >= 2 ? 'KEEP IT GOING ›' : cl ? 'REMATCH ›' : '';
    const btns = res.online
      ? (net.status === 'lobby' ? (net.isHost
        ? `<button class="btn big" data-act="oagain" data-primary>PLAY AGAIN</button><button class="btn ghost" data-act="olobby">BACK TO LOBBY</button><button class="btn ghost" data-act="oleave">LEAVE LOBBY</button>`
        : `<div class="desc" style="width:100%;text-align:center">Stay here: when the host presses PLAY AGAIN you join the next race automatically.</div><button class="btn big" data-act="olobby" data-primary>BACK TO LOBBY</button><button class="btn ghost" data-act="oleave">LEAVE LOBBY</button>`) : `<div class="desc">${net.error || 'The lobby has closed.'}</div><button class="btn" data-act="quitmain" data-primary>MAIN MENU</button>`)
      : res.mode === 'tutorial' ? `<button class="btn ghost" data-act="again">REPLAY TUTORIAL</button><button class="btn" data-act="go:quick:quick" data-primary>FIRST RACE →</button><button class="btn ghost" data-act="quitmain">MAIN MENU</button>` : cfg.cup
      ? `<button class="btn big" data-act="${out.cupDone ? 'go:career' : 'cupnext:' + cfg.cup}" data-primary>CONTINUE</button>`
      : cfg.event ? `<button class="btn" data-act="again" data-primary>${out.event && out.event.ok ? 'RACE AGAIN' : 'TRY AGAIN'}</button><button class="btn ghost" data-act="go:events">EVENTS</button><button class="btn ghost" data-act="quitmain">MAIN MENU</button>`
      : `<button class="btn ${hookBtn ? 'pulse' : ''}" data-act="again" data-primary>${hookBtn || 'PLAY AGAIN'}</button><button class="btn ghost" data-act="go:quick:${res.split ? 'split' : res.mode === 'trial' ? 'trial' : res.mode === 'drift' ? 'drift' : 'quick'}">CHANGE SETUP</button><button class="btn ghost" data-act="quitmain">MAIN MENU</button>`;
    const evb = out.event ? `<div class="evres ${out.event.ok ? 'ok' : ''}"><small>DAILY EVENT · ${out.event.ev.n.toUpperCase()}</small><b>${out.event.ok ? '✔ GOAL REACHED' : '✖ GOAL NOT REACHED'}</b><span>${out.event.ok ? out.event.lines.join(' · ') : goalText(out.event.ev.goal) + '. You can try again today.'}</span></div>` : '';
    this.overlayHtml(`<div class="modal glass res"><h1>${title}</h1><div class="sub">${sub}</div>${hook}${evb}${trial}${rows}${rew}${cup}<div class="btns">${btns}</div></div>`);
  }

  // ── events ──
  onInput(e) {
    const t = e.target, P = this.P;
    if (t.dataset.set) {
      P.settings[t.dataset.set] = +t.value; const lab = t.parentElement.querySelector('b'); if (lab) lab.textContent = Math.round(t.value * 100) + '%';
      this.app.applySettings();
    }
    if (t.classList.contains('cp-hex')) {
      let v = t.value.trim(); if (v[0] !== '#') v = '#' + v;
      if (/^#[0-9a-f]{6}$/i.test(v)) { Object.assign(this.cp, hex2hsv(v)); this.pickerApply(false); }
    }
  }
  onClick(e) {
    const el = e.target.closest('[data-act]'); if (!el) return;
    if (el.tagName === 'A') e.preventDefault();
    const [a, b, c] = el.dataset.act.split(':');
    const P = this.P, q = P.quick, app = this.app;
    const re = () => this.show(this.screen, this.params);
    if (a !== 'deny' && a !== 'gear') sfx.click();
    switch (a) {
      case 'title': this.startFromTitle(); break;
      case 'back': sfx.back(); if (this.screen === 'online' && net.status !== 'closed' && net.status !== 'idle') net.close(true); this.show(el.dataset.back || 'main', this.params.retParams || {}); break;
      case 'go':
        if (app.state === 'race') { this.closeOverlay(); app.quitRace(null); }
        if (b === 'quick') this.show('quick', { kind: c }); else this.show(b);
        break;
      case 'deny': sfx.deny(); break;
      case 'track': q.track = +b; if (q.weather !== 'auto' && THEMES[TRACKS[+b].theme].space && (q.weather === 'rain' || q.weather === 'snow')) q.weather = 'auto'; save(); re(); break;
      case 'tutorial': this.startTutorial(); break;
      case 'evstart': this.startEvent(); break;
      case 'tscroll': { const st = this.ui.querySelector('.tracks'); if (st) st.scrollBy({ left: +b * st.clientWidth * .85, behavior: 'smooth' }); break; }
      case 'levels': if (app.state === 'race' || this.screen === 'levels') break; this.closeOverlay(); this.show('levels', { ret: this.screen || 'main', retParams: this.params }); break;
      case 'code': this.codeModal(); break;
      case 'privacy': window.open('./privacy.html', '_blank', 'noopener'); break;
      case 'fullscreen': this.fullscreenAction(); break;
      case 'vgo': this.codeSubmit(); break;
      case 'vclose': this.coding = false; this.closeOverlay(); break;
      case 'omode': if (setMode(b)) { this.thumbCache = {}; app.globalToast(b === 'owner' ? '👑' : '🙂', b === 'owner' ? 'OWNER MODE' : 'NORMAL PLAYER', b === 'owner' ? 'Owner progress loaded' : 'Playing with normal progress · same account and name'); } re(); break;
      case 'set': q[b] = b === 'diff' ? +c : c; save(); re(); break;
      case 'step': {
        const kind = this.params.kind;
        if (b === 'laps') q.laps = clamp(q.laps + +c, 1, 20);
        if (b === 'bots') q.bots = clamp(clamp(q.bots, 0, MAX_BOTS) + +c, kind === 'split' ? 0 : 1, MAX_BOTS);
        save(); re(); break;
      }
      case 'toggle': q[b] = !q[b]; if (b === 'xl' && q.xl) q.laps = Math.min(q.laps, 2); save(); re(); break;
      case 'start': this.startQuick(b); break;
      case 'garage': this.show('garage', { slot: +b, ret: this.screen, retParams: this.params }); break;
      case 'gview': this.params.view = b; re(); break;
      case 'buy': {
        const d = CARS.find(x => x.id === b);
        if (P.credits >= d.price && !owns(b) && carLevelOk(d)) { P.credits -= d.price; P.owned.push(b); sfx.buy(); if (P.owned.length === CARS.length) app.achieve('collector'); saveNow(); re(); } else sfx.deny();
        break;
      }
      case 'skinbuy': { const k = skinById(c); if (k && k.car === b && owns(b) && !ownsSkin(k.id) && P.credits >= k.price) { P.credits -= k.price; grantSkin(k.id); P.skinSel[b] = k.id; sfx.buy(); this.thumbCache = {}; saveNow(); this.carKey = null; re(); } else sfx.deny(); break; }
      case 'skinsel': { if (c === 'none') delete P.skinSel[b]; else { const k = skinById(c); if (!k || k.car !== b || !ownsSkin(k.id)) { sfx.deny(); break; } P.skinSel[b] = k.id; } this.thumbCache = {}; save(); this.carKey = null; if (net.status === 'lobby') net.setInfo(this.netInfo()); re(); break; }
      case 'pick': if (+c === 2) P.car2 = b; else P.car = b; save(); this.params.view = null; this.show(this.params.ret || 'main', this.params.retParams || {}); break;
      case 'upg': {
        const up = upgradesOf(b), u = UPGRADES.find(x => x.id === c), cost = u.cost[up[c]];
        if (up[c] < 3 && P.credits >= cost && (isFull() || level() >= u.lvl[up[c]])) { P.credits -= cost; up[c]++; P.upgrades[b] = up; sfx.buy(); saveNow(); re(); } else sfx.deny();
        break;
      }
      case 'ped': this.paintEd = b; re(); break;
      case 'paint': { const ed = this.paintEd || 'c'; P.paint[b] = { ...paintOf(b), [ed]: c }; save(); this.thumbCache = {}; re(); break; }
      case 'paintreset': delete P.paint[b]; save(); this.thumbCache = {}; re(); break;
      case 'cup': this.show('cup', { id: b }); break;
      case 'cuprace': this.startCupRace(b); break;
      case 'cupnext': this.closeOverlay(); app.quitRace(); this.show('cup', { id: b }); break;
      case 'abandon': P.career = null; saveNow(); re(); break;
      case 'rtab': this.recTab = b; re(); break;
      case 'lvtab': this.lvTab = b; re(); break;
      case 'badges': this.recTab = 'ach'; this.show('records'); break;
      case 'badge': if (toggleBadge(b)) { if (net.status === 'lobby') net.setInfo(this.netInfo()); re(); } else { sfx.deny(); if (badgeOk(b)) app.globalToast('🏅', `UP TO ${MAX_BADGES} BADGES`, 'Take one off to wear this one'); } break;
      case 'sset': P.settings[b] = b === 'camera' ? +c : c; app.applySettings(); if (this.overlay) this.pauseOverlay(true); else re(); break;
      case 'stog': P.settings[b] = !P.settings[b]; app.applySettings(); if (this.overlay) this.pauseOverlay(true); else re(); break;
      case 'wipe': if (confirm('Reset ALL progress (credits, levels, cars, records, achievements and used codes)?' + (cloud.user?.google ? ' Your Google account is reset too.' : '') + ' This cannot be undone.')) { resetProfile(); this.thumbCache = {}; app.globalToast('↺', 'PROGRESS RESET', 'Starting fresh'); this.show('main'); } break;
      // pause / results
      case 'resume': app.pause(false); break;
      case 'psettings': this.pauseOverlay(true); break;
      case 'pausemenu': this.pauseOverlay(false); break;
      case 'restart': this.closeOverlay(); app.startRace(app.lastCfg); break;
      case 'again': this.closeOverlay(); app.startRace(app.lastCfg); break;
      case 'quit': this.closeOverlay(); app.quitRace(app.lastCfg.cup ? 'career' : 'main'); break;
      case 'quitmain': this.closeOverlay(); app.quitRace('main'); break;
      // online lobby
      case 'ocreate': this.createLobby(); break;
      case 'ojoin': this.joinLobby(); break;
      case 'oleave': this.closeOverlay(); if (app.state === 'race') app.quitRace(null); net.close(true); this.show('online'); break;
      case 'ocancel': net.close(true); this.show('online'); break;
      case 'ostart': this.startOnline(); break;
      case 'ocopy': this.copyText(net.code, 'Code copied'); break;
      case 'olink': this.copyText(location.origin + location.pathname + '?join=' + net.code, 'Invite link copied'); break;
      case 'otrack': this.netTrack(+b); break;
      case 'oset': this.lobbyChange({ [b]: b === 'diff' ? +c : c }); break;
      case 'ostep': { const S = net.settings; if (b === 'laps') this.lobbyChange({ laps: clamp(S.laps + +c, 1, 10) }); if (b === 'bots') this.lobbyChange({ bots: clamp(clamp(S.bots | 0, 0, MAX_BOTS) + +c, 0, Math.min(MAX_BOTS, 12 - net.players.length)) }); break; }
      case 'okick': { const pl = net.players.find(x => x.id === b); if (pl && confirm(`Remove ${pl.name} from the lobby?`)) net.kick(b); break; }
      case 'otog': this.lobbyChange({ [b]: !net.settings[b] }); break;
      case 'osacc': { const sg = net.suggestions[+b]; if (sg) { this.lobbyChange(sg.patch); net.dropSuggestion(sg); } break; }
      case 'osdis': { const sg = net.suggestions[+b]; if (sg) net.dropSuggestion(sg); break; }
      case 'olobby': this.closeOverlay(); app.quitRace(null); this.show('online'); break;
      case 'oagain': { // host: rematch with the same lobby and settings once everyone has finished
        const busy = net.players.filter(p => p.status === 'race' && p.id !== net.selfId);
        if (busy.length) { sfx.deny(); app.globalToast('🌐', 'NOT YET', `Waiting for ${busy.map(p => p.name).join(', ')} to finish`); break; }
        const me = net.me(); if (me) me.status = 'lobby';
        this.startOnline(); break;
      }
      case 'oquit': this.closeOverlay(); app.quitRace(null); this.show('online'); break;
      case 'gsignin': signInGoogle(); break;
      case 'gsignout':
        if (confirm('Sign out? Your progress stays saved in your Google account and this computer goes back to a fresh profile.')) signOutCloud().then(() => { resetProfile(true); location.reload(); });
        break;
      case 'lbrefresh': fetchBoard(b, c, true); break;
      case 'endsession': this.closeOverlay(); app.race.paused = false; app.race.resultsShown = true; app.onRaceEnd(app.race.results()); break;
    }
  }
}
