// Cloud features (Firebase): global time-trial leaderboard + cross-device profile sync.
// Everyone gets a silent anonymous account so they can post lap times; signing in with
// Google links that account so the profile can follow the player to any computer.
// Every call fails soft: with no network (or no config) the game simply plays offline.
import { initializeApp } from 'firebase/app';
import { getAuth, onAuthStateChanged, signInAnonymously, GoogleAuthProvider, linkWithPopup, signInWithPopup, signInWithCredential, signOut } from 'firebase/auth';
import { getFirestore, doc, getDoc, setDoc, deleteDoc, collection, query, orderBy, limit, getDocs, where, getCount, serverTimestamp } from 'firebase/firestore/lite';
import { firebaseConfig } from './firebaseConfig.js';
import { profile, onSaved, saveNow } from './save.js';

// 4–10 characters: letters (incl. accented), digits, space, . _ -  (no leading/trailing space)
// must match validName() in firestore.rules
const NAME_RE = /^[A-Za-z0-9À-ÿ_.\-][A-Za-z0-9À-ÿ _.\-]{2,8}[A-Za-z0-9À-ÿ_.\-]$/;
export const validName = n => typeof n === 'string' && NAME_RE.test(n);
export const NAME_HELP = '4–10 characters: letters, numbers, space . _ -';

// profile fields that stay on this device only
const LOCAL_ONLY = ['settings', 'ghosts', 'cal', 'vf', 'vt', 'cloudUid', 'lbSent', 'rev'];

const listeners = new Set();
export const cloud = {
  enabled: !!(firebaseConfig && firebaseConfig.apiKey),
  ready: false,        // auth finished (anonymous or Google)
  user: null,          // { uid, google, name, email }
  busy: false,         // sign-in in progress
  error: '',
  on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
};
const emit = () => { for (const fn of listeners) try { fn(cloud); } catch (e) { console.warn(e); } };

let auth = null, db = null;
const P = () => profile();

export function initCloud() {
  if (!cloud.enabled || auth) return;
  try {
    const fb = initializeApp(firebaseConfig);
    auth = getAuth(fb); db = getFirestore(fb);
  } catch (e) { console.warn('cloud off:', e); cloud.enabled = false; return; }
  onAuthStateChanged(auth, async u => {
    if (!u) { signInAnonymously(auth).catch(e => { cloud.error = 'Offline'; console.warn(e); emit(); }); return; }
    const g = u.providerData.find(p => p.providerId === 'google.com');
    cloud.user = { uid: u.uid, google: !!g, name: g?.displayName || '', email: g?.email || u.email || '' };
    cloud.ready = true; cloud.error = '';
    emit();
    try { await adopt(u.uid); } catch (e) { console.warn('sync failed', e); }
    flushLeaderboard();
    emit();
  });
  onSaved(() => schedulePush());
  addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') pushNow(); });
}

// ── profile sync (Google accounts only; anonymous players keep using localStorage) ──
async function adopt(uid) {
  const p = P();
  if (p.cloudUid !== uid) { p.cloudUid = uid; p.lbSent = {}; }
  if (!cloud.user.google) { saveNow(); return; }
  const snap = await getDoc(doc(db, 'users', uid));
  if (snap.exists()) {
    let remote = null;
    try { remote = JSON.parse(snap.data().p); } catch (e) { }
    if (remote) {
      const before = JSON.stringify(stripLocal(p));
      mergeInto(p, remote);
      await pullGhosts(uid, remote.ttBest || {});
      saveNow();
      if (before !== JSON.stringify(stripLocal(p))) emit();
    }
  }
  lastPushed = '';
  pushNow();
}

const stripLocal = p => { const o = { ...p }; for (const k of LOCAL_ONLY) delete o[k]; return o; };
const fresh = p => !p.xp && !(p.stats && p.stats.races) && !Object.keys(p.best || {}).length;

// combine two profiles without ever losing progress: newest one wins for choices
// (car, paint, name...), the best of both for anything earned
function mergeInto(local, remote) {
  if (fresh(local)) { for (const k of Object.keys(remote)) if (!LOCAL_ONLY.includes(k)) local[k] = remote[k]; return; }
  const newer = (remote.rev || 0) > (local.rev || 0) ? remote : local;
  for (const k of ['name', 'nick', 'car', 'car2', 'quick', 'paint', 'career']) if (newer[k] !== undefined) local[k] = newer[k];
  local.credits = Math.max(local.credits || 0, remote.credits || 0);
  local.xp = Math.max(local.xp || 0, remote.xp || 0);
  local.owned = [...new Set([...(local.owned || []), ...(remote.owned || [])])];
  local.upgrades = { ...(local.upgrades || {}) };
  for (const [car, u] of Object.entries(remote.upgrades || {})) {
    const m = { ...(local.upgrades[car] || {}) };
    for (const [k, v] of Object.entries(u)) m[k] = Math.max(m[k] || 0, v || 0);
    local.upgrades[car] = m;
  }
  const minMap = (a = {}, b = {}) => { const o = { ...a }; for (const [k, v] of Object.entries(b)) o[k] = o[k] == null ? v : Math.min(o[k], v); return o; };
  local.best = minMap(local.best, remote.best);
  local.ttBest = minMap(local.ttBest, remote.ttBest);
  local.cups = minMap(local.cups, remote.cups);
  local.ach = minMap(local.ach, remote.ach);
  local.stats = { ...(local.stats || {}) };
  for (const [k, v] of Object.entries(remote.stats || {})) local.stats[k] = Math.max(local.stats[k] || 0, v || 0);
}

let pushT = 0, lastPushed = '';
function schedulePush() { clearTimeout(pushT); pushT = setTimeout(pushNow, 8000); }
async function pushNow() {
  clearTimeout(pushT);
  if (!db || !cloud.user?.google) return;
  const body = JSON.stringify(stripLocal(P()));
  if (body === lastPushed) return;
  lastPushed = body;
  try { await setDoc(doc(db, 'users', cloud.user.uid), { p: body, at: serverTimestamp() }); }
  catch (e) { lastPushed = ''; console.warn('push failed', e); }
}

// ghosts are big, so each track's best ghost is its own document
async function pushGhost(key) {
  const g = P().ghosts[key];
  if (!db || !cloud.user?.google || !g) return;
  try { await setDoc(doc(db, 'users', cloud.user.uid, 'ghosts', key), { g: JSON.stringify(g), t: g.t, at: serverTimestamp() }); } catch (e) { console.warn(e); }
}
async function pullGhosts(uid, remoteTT) {
  const p = P();
  for (const [key, t] of Object.entries(remoteTT)) {
    const mine = p.ghosts[key];
    if (mine && mine.t <= t) { if (mine.t < t) pushGhost(key); continue; }
    try {
      const s = await getDoc(doc(db, 'users', uid, 'ghosts', key));
      if (s.exists()) p.ghosts[key] = JSON.parse(s.data().g);
    } catch (e) { console.warn(e); }
  }
  for (const key of Object.keys(p.ghosts)) if (remoteTT[key] == null) pushGhost(key);
}

// ── Google sign-in ──
export async function signInGoogle() {
  if (!auth || cloud.busy) return;
  cloud.busy = true; cloud.error = ''; emit();
  const provider = new GoogleAuthProvider();
  try {
    if (auth.currentUser && auth.currentUser.isAnonymous) {
      try { await linkWithPopup(auth.currentUser, provider); }
      catch (e) {
        if (e.code !== 'auth/credential-already-in-use') throw e;
        // this Google account already exists (used on another computer): drop this device's
        // anonymous leaderboard rows, switch to it, and merge progress (adopt runs on change)
        const cred = GoogleAuthProvider.credentialFromError(e);
        await dropRows();
        await signInWithCredential(auth, cred);
      }
      // linking keeps the same uid, so onAuthStateChanged may not fire: adopt by hand
      const u = auth.currentUser;
      if (u && !u.isAnonymous && cloud.user && cloud.user.uid === u.uid && !cloud.user.google) {
        const g = u.providerData.find(p => p.providerId === 'google.com');
        cloud.user = { uid: u.uid, google: true, name: g?.displayName || '', email: g?.email || '' };
        await adopt(u.uid); flushLeaderboard();
      }
    } else await signInWithPopup(auth, provider);
  } catch (e) {
    if (e.code !== 'auth/popup-closed-by-user' && e.code !== 'auth/cancelled-popup-request') {
      cloud.error = e.code === 'auth/popup-blocked' ? 'Allow pop-ups to sign in' : 'Sign-in failed'; console.warn(e);
    }
  }
  cloud.busy = false; emit();
}
export async function signOutCloud() {
  if (!auth) return;
  await pushNow();
  cloud.ready = false; cloud.user = null; emit();
  await signOut(auth); // onAuthStateChanged signs back in anonymously; local progress stays
}
async function dropRows() {
  const p = P();
  await Promise.all(Object.keys(p.lbSent || {}).map(k => deleteDoc(doc(db, 'lb', k, 'times', auth.currentUser.uid)).catch(() => { })));
}

// ── leaderboard ──
// lb/{trackKey}/times/{uid} = { name, t, car, c, at }: one row per player per track, their best lap
const cache = new Map(); // trackKey -> { at, rows, me, rank, total }
export const lbCached = key => cache.get(key) || null;

export async function fetchBoard(key, force = false) {
  const c = cache.get(key);
  if (!db || (!force && c && Date.now() - c.at < 30000)) return c;
  const col = collection(db, 'lb', key, 'times');
  try {
    const [top, total] = await Promise.all([getDocs(query(col, orderBy('t'), limit(10))), getCount(col)]);
    const rows = top.docs.map(d => ({ uid: d.id, ...d.data() }));
    const out = { at: Date.now(), rows, total: total.data().count, me: null, rank: null };
    const uid = cloud.user?.uid;
    if (uid) {
      const i = rows.findIndex(r => r.uid === uid);
      if (i >= 0) { out.me = rows[i]; out.rank = i + 1; }
      else {
        const s = await getDoc(doc(col, uid));
        if (s.exists()) {
          out.me = { uid, ...s.data() };
          out.rank = (await getCount(query(col, where('t', '<', out.me.t)))).data().count + 1;
        }
      }
    }
    cache.set(key, out); emit();
    return out;
  } catch (e) { console.warn('leaderboard', e); return c || null; }
}

// a new personal time-trial best: remember it and post it when possible
export function recordTrialLap(key, t, car) {
  const p = P();
  p.ttBest ||= {};
  if (p.ttBest[key] != null && p.ttBest[key] <= t) return;
  p.ttBest[key] = t;
  p.ttCar ||= {}; p.ttCar[key] = car;
  saveNow();
  flushLeaderboard(); pushGhost(key);
}

let flushing = null;
export function flushLeaderboard(renamed = false) {
  if (!db || !cloud.user) return Promise.resolve();
  if (flushing) return flushing.then(() => flushLeaderboard(renamed));
  flushing = (async () => {
    const p = P(), name = p.nick;
    if (!validName(name)) return;
    p.lbSent ||= {};
    const jobs = [];
    for (const [key, t] of Object.entries(p.ttBest || {})) {
      const sent = p.lbSent[key];
      if (sent && sent.t <= t && !(renamed && sent.name !== name)) continue;
      const car = (p.ttCar || {})[key] || {};
      const row = { name, t: sent && sent.t < t ? sent.t : t, car: String(car.id || p.car).slice(0, 24), c: String(car.c || '#888888').slice(0, 9), at: serverTimestamp() };
      jobs.push(setDoc(doc(db, 'lb', key, 'times', cloud.user.uid), row)
        .then(() => { p.lbSent[key] = { t: row.t, name }; cache.delete(key); })
        .catch(e => console.warn('post failed', key, e.code || e)));
    }
    if (jobs.length) { await Promise.all(jobs); saveNow(); emit(); }
  })().finally(() => { flushing = null; });
  return flushing;
}
