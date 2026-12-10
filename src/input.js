// Unified input: keyboard (solo or 2-player split), gamepads and touch controls.
import { clamp } from './utils.js';

const keys = Object.create(null);
const pressed = Object.create(null); // edge-triggered this frame
let touch = { steer: 0, gas: 0, brake: 0, drift: 0, nitro: 0, item: 0 };
const touchEdge = { item: 0, map: 0 };
let listenersOn = false;

const MAP_SOLO = {
  up: ['KeyW', 'ArrowUp'], down: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'],
  drift: ['Space', 'KeyK'], nitro: ['ShiftLeft', 'ShiftRight', 'KeyN', 'KeyL'], item: ['KeyE', 'ControlLeft', 'KeyJ'],
  camera: ['KeyC'], reset: ['KeyR'], look: ['KeyB'], map: ['KeyM'],
};
const MAP_P1 = {
  up: ['KeyW'], down: ['KeyS'], left: ['KeyA'], right: ['KeyD'],
  drift: ['Space'], nitro: ['ShiftLeft'], item: ['KeyE', 'KeyQ'], camera: ['KeyC'], reset: ['KeyR'], look: ['KeyX'], map: ['KeyF'],
};
const MAP_P2 = {
  up: ['ArrowUp'], down: ['ArrowDown'], left: ['ArrowLeft'], right: ['ArrowRight'],
  drift: ['ShiftRight', 'Numpad0'], nitro: ['ControlRight', 'Slash', 'Numpad1'], item: ['Enter', 'Period', 'NumpadEnter', 'Numpad2'],
  camera: ['Comma', 'Numpad5'], reset: ['Backspace', 'Numpad3'], look: ['Numpad4', 'Semicolon'], map: ['KeyM', 'Numpad6'],
};

export const KEY_HELP = {
  solo: 'W/↑ gas · S/↓ brake · A D/← → steer · SPACE drift · SHIFT nitro · E item · M map · C camera · B look back · R reset · ESC pause',
  p1: 'P1: WASD drive · SPACE drift · L-SHIFT nitro · E item · F map · C camera · R reset',
  p2: 'P2: ARROWS drive · R-SHIFT drift · R-CTRL nitro · ENTER item · M map · , camera · BACKSPACE reset',
  pad: 'Gamepad: RT gas · LT brake · stick steer · A drift · X/RB nitro · B/LB item · L3 map · Y camera · BACK reset',
};

export function initInput() {
  if (listenersOn) return;
  listenersOn = true;
  addEventListener('keydown', e => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    if (!keys[e.code]) pressed[e.code] = 1;
    keys[e.code] = 1;
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Backspace', 'Slash', 'Quote'].includes(e.code)) e.preventDefault();
  });
  addEventListener('keyup', e => { keys[e.code] = 0; });
  addEventListener('blur', () => { for (const k in keys) keys[k] = 0; });
}

export const keyDown = code => !!keys[code];
export const keyPressed = code => !!pressed[code];
export function endFrame() { for (const k in pressed) delete pressed[k]; touchEdge.item = 0; touchEdge.map = 0; padEdgesCommit(); }
export const touchMap = () => { touchEdge.map = 1; };

const any = (list, set) => list.some(k => set[k]);

// ── gamepads ──
const padPrev = [];
let padNow = [];
function pollPads() {
  const pads = navigator.getGamepads ? [...navigator.getGamepads()].filter(Boolean) : [];
  padNow = pads.map(p => ({
    ax: Math.abs(p.axes[0]) > .12 ? p.axes[0] : 0,
    b: p.buttons.map(b => b.value ?? (b.pressed ? 1 : 0)),
  }));
  return padNow;
}
function padEdgesCommit() { padPrev.length = 0; for (const p of padNow) padPrev.push(p.b.slice()); }
const padEdge = (pi, bi) => padNow[pi] && padNow[pi].b[bi] > .5 && !(padPrev[pi] && padPrev[pi].b[bi] > .5);
export function pollInput() { pollPads(); }
export function anyPadPressed(bi) { return padNow.some((_, i) => padEdge(i, bi)); }
export function padCount() { return padNow.length; }

// Returns controls for player index p (0/1) given whether we're in split-screen.
export function readControls(p, split) {
  const map = split ? (p === 0 ? MAP_P1 : MAP_P2) : MAP_SOLO;
  const c = { steer: 0, throttle: 0, brake: 0, drift: 0, nitro: 0, item: 0, camera: 0, reset: 0, look: 0, map: 0 };
  c.throttle = any(map.up, keys) ? 1 : 0;
  c.brake = any(map.down, keys) ? 1 : 0;
  c.steer = (any(map.right, keys) ? 1 : 0) - (any(map.left, keys) ? 1 : 0);
  c.drift = any(map.drift, keys) ? 1 : 0;
  c.nitro = any(map.nitro, keys) ? 1 : 0;
  c.look = any(map.look, keys) ? 1 : 0;
  c.item = any(map.item, pressed) ? 1 : 0;
  c.camera = any(map.camera, pressed) ? 1 : 0;
  c.reset = any(map.reset, pressed) ? 1 : 0;
  c.map = any(map.map, pressed) ? 1 : 0;
  c.analog = false;
  // gamepads: solo → every pad drives P1; split → pad k drives player k (single pad → P2)
  const pads = padNow;
  let idx = [];
  if (!split) idx = pads.map((_, i) => i);
  else if (pads.length >= 2) idx = [p];
  else if (pads.length === 1 && p === 1) idx = [0];
  for (const i of idx) {
    const g = pads[i]; if (!g) continue;
    const b = g.b;
    if (Math.abs(g.ax) > 0) { c.steer = clamp(g.ax * Math.abs(g.ax) * .35 + g.ax * .65, -1, 1); c.analog = true; }
    if (b[14] > .5) c.steer = -1; if (b[15] > .5) c.steer = 1;
    c.throttle = Math.max(c.throttle, b[7] || 0, b[12] > .5 ? 1 : 0);
    c.brake = Math.max(c.brake, b[6] || 0, b[13] > .5 ? 1 : 0);
    if (b[0] > .5) c.drift = 1;
    if (b[2] > .5 || b[5] > .5) c.nitro = 1;
    if (padEdge(i, 1) || padEdge(i, 4)) c.item = 1;
    if (padEdge(i, 3)) c.camera = 1;
    if (padEdge(i, 8)) c.reset = 1;
    if (padEdge(i, 10)) c.map = 1;
    if (b[11] > .5) c.look = 1;
  }
  if (p === 0 && !split) {
    if (touch.steer) { c.steer = touch.steer; c.analog = true; }
    c.throttle = Math.max(c.throttle, touch.gas); c.brake = Math.max(c.brake, touch.brake);
    c.drift = Math.max(c.drift, touch.drift); c.nitro = Math.max(c.nitro, touch.nitro);
    if (touchEdge.item) c.item = 1;
    if (touchEdge.map) c.map = 1;
  }
  return c;
}

export const pausePressed = () => pressed.Escape || pressed.KeyP || anyPadPressed(9);

// ── touch controls ──
export function isTouchDevice() { return matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window; }

export function setupTouch(root) {
  root.innerHTML = `
    <div class="tz steerZone" data-k="steer"><div class="tknob"></div><span>STEER</span></div>
    <div class="tbtns">
      <button class="tb tb-item" data-k="item">ITEM</button>
      <button class="tb tb-nitro" data-k="nitro">NITRO</button>
      <button class="tb tb-drift" data-k="drift">DRIFT</button>
      <button class="tb tb-brake" data-k="brake">BRAKE</button>
      <button class="tb tb-gas" data-k="gas">GAS</button>
    </div>`;
  const zone = root.querySelector('.steerZone'), knob = root.querySelector('.tknob');
  let sid = null, sx = 0;
  zone.addEventListener('pointerdown', e => { sid = e.pointerId; sx = e.clientX; zone.setPointerCapture(sid); });
  zone.addEventListener('pointermove', e => {
    if (e.pointerId !== sid) return;
    const d = clamp((e.clientX - sx) / 70, -1, 1); touch.steer = d; knob.style.transform = `translateX(${d * 50}px)`;
  });
  const endS = e => { if (e.pointerId !== sid) return; sid = null; touch.steer = 0; knob.style.transform = ''; };
  zone.addEventListener('pointerup', endS); zone.addEventListener('pointercancel', endS);
  for (const b of root.querySelectorAll('.tb')) {
    const k = b.dataset.k;
    const on = e => { e.preventDefault(); b.classList.add('on'); if (k === 'item') touchEdge.item = 1; else touch[k] = 1; };
    const off = e => { e.preventDefault(); b.classList.remove('on'); if (k !== 'item') touch[k] = 0; };
    b.addEventListener('pointerdown', on); b.addEventListener('pointerup', off); b.addEventListener('pointerleave', off); b.addEventListener('pointercancel', off);
  }
}
export function resetTouch() { touch = { steer: 0, gas: 0, brake: 0, drift: 0, nitro: 0, item: 0 }; }
