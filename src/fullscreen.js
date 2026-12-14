// Fullscreen helpers. Android, iPad and desktop browsers have the Fullscreen API; iPhone Safari does not,
// so there the way to lose the address bar is to add the game to the Home Screen (it then opens as an app).
const root = () => document.documentElement;
export const fsApi = () => !!(root().requestFullscreen || root().webkitRequestFullscreen);
export const isStandalone = () => matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches || navigator.standalone === true;
export const isFullscreen = () => !!(document.fullscreenElement || document.webkitFullscreenElement) || isStandalone();
export const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export async function enterFullscreen() {
  const el = root();
  try {
    await (el.requestFullscreen ? el.requestFullscreen({ navigationUI: 'hide' }) : el.webkitRequestFullscreen());
    try { await screen.orientation?.lock?.('landscape'); } catch { /* not allowed everywhere */ }
    return true;
  } catch { return false; }
}
export function exitFullscreen() {
  try { (document.exitFullscreen || document.webkitExitFullscreen)?.call(document); } catch { /* ignore */ }
}
export const toggleFullscreen = () => (document.fullscreenElement || document.webkitFullscreenElement) ? (exitFullscreen(), Promise.resolve(false)) : enterFullscreen();

// no pinch zoom, no double-tap zoom, no ctrl+wheel zoom: the game is a fixed-size screen
export function lockZoom() {
  for (const e of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(e, ev => ev.preventDefault(), { passive: false });
  document.addEventListener('touchmove', ev => { if (ev.touches.length > 1 || (ev.scale && ev.scale !== 1)) ev.preventDefault(); }, { passive: false });
  document.addEventListener('wheel', ev => { if (ev.ctrlKey) ev.preventDefault(); }, { passive: false });
  document.addEventListener('keydown', ev => { if ((ev.ctrlKey || ev.metaKey) && ['+', '-', '=', '0'].includes(ev.key)) ev.preventDefault(); });
}
