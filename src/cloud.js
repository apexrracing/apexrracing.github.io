// Cloud features (Firebase): world leaderboards (best lap per track, best Drift Attack lap per
// track) and cross-device profile sync for Google accounts.
// Everyone gets a silent anonymous account so they can post times; signing in with Google links
// that account so the whole profile (progress, cars, credits, records, used codes) follows the
// player to any device. Every call fails soft: with no network the game simply plays offline.
//
// Sync model: the profile has `rev` (time of the last local change) and `syncRev` (the rev of the
// copy this device last exchanged with the cloud). On sign-in and before every upload the cloud
// copy is read: if only one side changed since the last sync, that side wins as a whole; if both
// changed (two devices played at once) they are merged without losing anything earned.
import { initializeApp } from 'firebase/app';
import { getAuth, onAuthStateChanged, signInAnonymously, GoogleAuthProvider, linkWithPopup, signInWithPopup, signInWithCredential, signOut } from 'firebase/auth';
import { getFirestore, doc, getDoc, setDoc, deleteDoc, collection, query, orderBy, limit, getDocs, where, getCount, serverTimestamp } from 'firebase/firestore/lite';
import { firebaseConfig } from './firebaseConfig.js';
import { profile, onSaved, persist, replaceProfile, SLOT_KEYS } from './save.js';

// 4–10 characters: letters (incl. accented), digits, space, . _ -  (no leading/trailing space)
// must match validName() in firestore.rules; "BOT 3" style names are kept for the AI
const NAME_RE = /^[A-Za-z0-9À-ÿ_.\-][A-Za-z0-9À-ÿ _.\-]{2,8}[A-Za-z0-9À-ÿ_.\-]$/;
export const validName = n => typeof n === 'string' && NAME_RE.test(n) && !/^bot\s*\d/i.test(n);
export const NAME_HELP = '4–10 characters: letters, numbers, space . _ -';

// collections (v3 = public release; older collections were wiped and are closed by the rules)
const C_PLAYERS = 'players', C_LAPS = 'laps', C_DRIFT = 'drift';

// profile fields that stay on this device only
const LOCAL_ONLY = ['settings', 'ghosts', 'cloudUid', 'lbSent', 'rev', 'syncRev', 'vf', 'vt'];

const listeners = new Set();
export const cloud = {
  enabled: !!(firebaseConfig && firebaseConfig.apiKey),
  ready: false,        // auth finished (anonymous or Google)
  user: null,          // { uid, google, name, email }
  busy: false,         // sign-in in progress
  syncing: false,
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
    if (!u) { cloud.user = null; signInAnonymously(auth).catch(e => { cloud.error = 'Offline'; console.warn(e); emit(); }); return; }
    const g = u.providerData.find(p => p.providerId === 'google.com');
    cloud.user = { uid: u.uid, google: !!g, name: g?.displayName || '', email: g?.email || u.email || '' };
    cloud.ready = true; cloud.error = '';
    emit();
    await adopt(u.uid);
    flushLeaderboard();
    emit();
  });
  onSaved(() => schedulePush());
  addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') pushNow(); });
  addEventListener('online', () => { pushNow(); flushLeaderboard(); });
}

// ── profile sync (Google accounts only; anonymous players keep using localStorage) ──
const stripLocal = p => { const o = { ...p }; for (const k of LOCAL_ONLY) delete o[k]; return o; };
const fresh = p => !p.xp && !(p.stats && p.stats.races) && !Object.keys(p.laps || {}).length && !Object.keys(p.codes || {}).length && !p.tutDone;

async function readRemote(uid) {
  const snap = await getDoc(doc(db, C_PLAYERS, uid));
  if (!snap.exists()) return null;
  const d = snap.data();
  try { return { p: JSON.parse(d.p), r: +d.r || 0 }; } catch (e) { console.warn('bad cloud profile', e); return null; }
}

// take the cloud copy as a whole (this device's local-only fields are kept)
function takeRemote(remote) {
  const p = P(), keep = {};
  for (const k of LOCAL_ONLY) if (p[k] !== undefined) keep[k] = p[k];
  replaceProfile({ ...remote.p, ...keep });
  p.rev = p.syncRev = remote.r;
  persist();
}

// bring this device and the cloud copy together. Returns true when the local profile changed.
async function reconcile(uid, remote) {
  const p = P();
  if (!remote) return false;
  if (p.cloudUid !== uid) {
    // this device has never synced with this account: a fresh device takes the account as it
    // is, a device with guest progress adds it to the account
    if (fresh(p)) takeRemote(remote); else { mergeInto(p, remote.p); p.rev = Math.max(Date.now(), (p.rev || 0) + 1); persist(); }
    return true;
  }
  const localChanged = (p.rev || 0) !== (p.syncRev || 0), remoteChanged = remote.r !== (p.syncRev || 0);
  if (!remoteChanged) return false;
  if (!localChanged) { takeRemote(remote); return true; }
  mergeInto(p, remote.p); p.rev = Math.max(Date.now(), (p.rev || 0) + 1); persist();
  return true;
}

async function adopt(uid) {
  const p = P();
  if (!cloud.user || !cloud.user.google) {
    if (p.cloudUid !== uid) { p.cloudUid = uid; p.lbSent = {}; persist(); }
    return;
  }
  cloud.syncing = true; emit();
  try {
    const remote = await readRemote(uid);
    const changed = await reconcile(uid, remote);
    if (p.cloudUid !== uid) { p.cloudUid = uid; p.lbSent = {}; }
    if (!remote) p.syncRev = -1; // nothing in the cloud yet: upload ours
    persist();
    await pullGhosts(uid, remote ? remote.p.ghostT || {} : {});
    if (changed) emit();
    await pushNow(true);
  } catch (e) { console.warn('sync failed', e); cloud.error = 'Cloud sync failed · will retry'; }
  cloud.syncing = false; emit();
}

// combine two profiles without ever losing progress: newest wins for choices (car, paint,
// name…), the best of both for anything earned
const minMap = (a = {}, b = {}) => { const o = { ...a }; for (const [k, v] of Object.entries(b)) o[k] = o[k] == null ? v : Math.min(o[k], v); return o; };
function mergeSlot(a, b, aNewer) {
  const n = aNewer ? a : b, o = {};
  o.credits = Math.max(a.credits || 0, b.credits || 0);
  o.xp = Math.max(a.xp || 0, b.xp || 0);
  o.lvlPaid = Math.max(a.lvlPaid || 1, b.lvlPaid || 1);
  o.owned = [...new Set([...(a.owned || []), ...(b.owned || [])])];
  o.upgrades = { ...(a.upgrades || {}) };
  for (const [car, u] of Object.entries(b.upgrades || {})) {
    const m = { ...(o.upgrades[car] || {}) };
    for (const [k, v] of Object.entries(u || {})) m[k] = Math.max(m[k] || 0, v || 0);
    o.upgrades[car] = m;
  }
  o.skinsOwned = [...new Set([...(a.skinsOwned || []), ...(b.skinsOwned || [])])]; o.skinSel = n.skinSel || {};
  { const ea = a.events || {}, eb = b.events || {}; o.events = { done: { ...(ea.done || {}), ...(eb.done || {}) }, streak: Math.max(ea.streak || 0, eb.streak || 0), last: [ea.last, eb.last].filter(Boolean).sort().pop() || '', tracks: [...new Set([...(ea.tracks || []), ...(eb.tracks || [])])] }; }
  o.paint = n.paint || {}; o.car = n.car; o.car2 = n.car2; o.career = n.career ?? null;
  o.cups = minMap(a.cups, b.cups);
  o.ach = minMap(a.ach, b.ach);
  // missions: the earlier start level and the most progress of both
  const ma = a.missions || {}, mb = b.missions || {}, mp = { ...(ma.p || {}) };
  for (const [L, arr] of Object.entries(mb.p || {})) mp[L] = (Array.isArray(arr) ? arr : []).map((v, i) => Math.max(v || 0, (mp[L] || [])[i] || 0)).concat((mp[L] || []).slice((arr || []).length));
  o.missions = { from: Math.min(ma.from || 99, mb.from || 99) === 99 ? 5 : Math.min(ma.from || 99, mb.from || 99), p: mp };
  o.stats = { ...(a.stats || {}) };
  for (const [k, v] of Object.entries(b.stats || {})) o.stats[k] = Math.max(o.stats[k] || 0, v || 0);
  return o;
}
const slotOf = d => { const o = {}; for (const k of SLOT_KEYS) o[k] = d[k]; return o; };
function mergeInto(local, remote) {
  const localNewer = (local.rev || 0) >= (remote.rev || 0), newer = localNewer ? local : remote;
  for (const k of ['name', 'nick', 'quick', 'badges']) if (newer[k] !== undefined) local[k] = newer[k];
  local.nickChanges = Math.max(local.nickChanges || 0, remote.nickChanges || 0);
  local.codes = minMap(local.codes, remote.codes);
  local.tutDone = !!(local.tutDone || remote.tutDone);
  // records: fastest lap / highest drift lap of both
  const laps = { ...(local.laps || {}) };
  for (const [k, v] of Object.entries(remote.laps || {})) if (v && (!laps[k] || v.t < laps[k].t)) laps[k] = v;
  local.laps = laps;
  const dr = { ...(local.drift || {}) };
  for (const [k, v] of Object.entries(remote.drift || {})) if (v && (!dr[k] || v.s > dr[k].s)) dr[k] = v;
  local.drift = dr;
  local.ghostT = minMap(local.ghostT, remote.ghostT);
  // progress, per account mode
  const lm = local.mode || 'normal', rm = remote.mode || 'normal';
  const lSlots = { [lm]: slotOf(local), ...(local.slot ? { [lm === 'owner' ? 'normal' : 'owner']: local.slot } : {}) };
  const rSlots = { [rm]: slotOf(remote), ...(remote.slot ? { [rm === 'owner' ? 'normal' : 'owner']: remote.slot } : {}) };
  const out = {};
  for (const m of ['normal', 'owner']) {
    const a = lSlots[m], b = rSlots[m];
    out[m] = a && b ? mergeSlot(a, b, localNewer) : a || b || null;
  }
  const mode = (local.codes.owner || local.codes.ownerfull) ? newer.mode || 'normal' : 'normal';
  Object.assign(local, out[mode] || out.normal);
  local.mode = mode;
  local.slot = out[mode === 'owner' ? 'normal' : 'owner'] || null;
}

let pushT = 0, pushing = null, lastPushed = '';
function schedulePush() { clearTimeout(pushT); pushT = setTimeout(pushNow, 6000); }
export function pushNow(force = false) {
  clearTimeout(pushT);
  if (!db || !cloud.user?.google) return Promise.resolve();
  if (pushing) return pushing.then(() => pushNow(force));
  pushing = (async () => {
    const uid = cloud.user.uid, p = P();
    if (p.cloudUid !== uid) return; // not adopted yet
    if (!force && p.rev === p.syncRev) return;
    try {
      // someone else (another device) wrote since our last sync: bring that in first
      const remote = await readRemote(uid);
      if (remote && remote.r !== p.syncRev) { if (await reconcile(uid, remote)) emit(); }
      if (p.rev === p.syncRev && remote) return;
      p.ghostT = Object.fromEntries(Object.entries(p.ghosts || {}).map(([k, g]) => [k, g.t]));
      const body = JSON.stringify(stripLocal(p)), rev = p.rev || Date.now();
      if (body === lastPushed && remote && remote.r === p.syncRev) { p.syncRev = rev; persist(); return; }
      await setDoc(doc(db, C_PLAYERS, uid), { p: body, r: rev, at: serverTimestamp() });
      lastPushed = body; p.syncRev = rev; persist();
      if (cloud.error) { cloud.error = ''; emit(); }
    } catch (e) { console.warn('push failed', e); }
  })().finally(() => { pushing = null; });
  return pushing;
}

// ghosts are big, so each track's best ghost is its own document
export async function pushGhost(key) {
  const g = P().ghosts[key];
  if (!db || !cloud.user?.google || !g) return;
  try { await setDoc(doc(db, C_PLAYERS, cloud.user.uid, 'ghosts', key), { g: JSON.stringify(g), t: g.t, at: serverTimestamp() }); } catch (e) { console.warn(e); }
}
async function pullGhosts(uid, remoteT) {
  const p = P();
  for (const [key, t] of Object.entries(remoteT)) {
    const mine = p.ghosts[key];
    if (mine && mine.t <= t) { if (mine.t < t) pushGhost(key); continue; }
    try {
      const s = await getDoc(doc(db, C_PLAYERS, uid, 'ghosts', key));
      if (s.exists()) p.ghosts[key] = JSON.parse(s.data().g);
    } catch (e) { console.warn(e); }
  }
  for (const key of Object.keys(p.ghosts)) if (remoteT[key] == null) pushGhost(key);
  persist();
}

// ── Google sign-in ──
export async function signInGoogle() {
  if (!auth || cloud.busy) return;
  cloud.busy = true; cloud.error = ''; emit();
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  try {
    if (auth.currentUser && auth.currentUser.isAnonymous) {
      try { await linkWithPopup(auth.currentUser, provider); }
      catch (e) {
        if (e.code !== 'auth/credential-already-in-use') throw e;
        // this Google account already exists (used on another device): drop this device's
        // anonymous leaderboard rows and switch to it; adopt() merges the progress
        const cred = GoogleAuthProvider.credentialFromError(e);
        await dropRows();
        await signInWithCredential(auth, cred);
      }
      // linking keeps the same uid, so onAuthStateChanged may not fire: adopt by hand
      const u = auth.currentUser;
      if (u && !u.isAnonymous && cloud.user && cloud.user.uid === u.uid && !cloud.user.google) {
        const g = u.providerData.find(p => p.providerId === 'google.com');
        cloud.user = { uid: u.uid, google: true, name: g?.displayName || '', email: g?.email || '' };
        P().syncRev = -1; // a just-linked account has no cloud copy yet
        await adopt(u.uid); flushLeaderboard();
      }
    } else await signInWithPopup(auth, provider);
  } catch (e) {
    if (e.code !== 'auth/popup-closed-by-user' && e.code !== 'auth/cancelled-popup-request') {
      cloud.error = e.code === 'auth/popup-blocked' ? 'Allow pop-ups to sign in' : e.code === 'auth/network-request-failed' ? 'No connection' : 'Sign-in failed'; console.warn(e);
    }
  }
  cloud.busy = false; emit();
}
export async function signOutCloud() {
  if (!auth) return;
  await pushNow(true);
  cloud.ready = false; cloud.user = null; emit();
  await signOut(auth); // onAuthStateChanged signs back in anonymously
}
async function dropRows() {
  const p = P(), uid = auth.currentUser.uid;
  await Promise.all(Object.keys(p.lbSent || {}).map(k => { const [kind, track] = k.split(':'); return deleteDoc(doc(db, kind === 'drift' ? C_DRIFT : C_LAPS, track, 'rows', uid)).catch(() => { }); }));
  p.lbSent = {};
}

// ── world leaderboards ──
// laps/{trackId}/rows/{uid}  = { name, t, car, c, at }  best lap, any mode (lower is better)
// drift/{trackId}/rows/{uid} = { name, s, car, c, at }  best single-lap drift score (higher is better)
export const BOARDS = { laps: { col: C_LAPS, f: 't', dir: 'asc' }, drift: { col: C_DRIFT, f: 's', dir: 'desc' } };
const cache = new Map(); // kind:track -> { at, rows, me, rank, total }
export const lbCached = (kind, track) => cache.get(kind + ':' + track) || null;

const inflight = new Map();
export function fetchBoard(kind, track, force = false) {
  const key = kind + ':' + track, c = cache.get(key);
  if (!db || !BOARDS[kind] || (!force && c && Date.now() - c.at < 30000)) return Promise.resolve(c || null);
  if (!inflight.has(key)) inflight.set(key, loadBoard(kind, track, key).finally(() => inflight.delete(key)));
  return inflight.get(key);
}
async function loadBoard(kind, track, key) {
  const c = cache.get(key), B = BOARDS[kind];
  const col = collection(db, B.col, track, 'rows');
  try {
    const [top, total] = await Promise.all([getDocs(query(col, orderBy(B.f, B.dir), limit(10))), getCount(col)]);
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
          out.rank = (await getCount(query(col, where(B.f, B.dir === 'asc' ? '<' : '>', out.me[B.f])))).data().count + 1;
        }
      }
    }
    cache.set(key, out); emit();
    return out;
  } catch (e) {
    console.warn('leaderboard', e);
    if (c && c.rows && !c.error) { c.at = Date.now(); return c; }
    // remember the failure for a while so the menu can say so (and doesn't retry every frame)
    const out = { at: Date.now(), rows: [], total: 0, me: null, rank: null, error: true };
    cache.set(key, out); emit();
    return out;
  }
}

// a lap from any mode: keep it if it is a personal best and post it when possible
export function recordLap(track, t, car) {
  const p = P();
  if (!(t > 5 && t < 1800)) return false;
  const cur = p.laps[track];
  if (cur && cur.t <= t) return false;
  p.laps[track] = { t: +t.toFixed(3), car: String(car.id || p.car).slice(0, 24), c: String(car.c || '#888888').slice(0, 9) };
  flushLeaderboard();
  return true;
}
export function recordDrift(track, s, car) {
  const p = P();
  s = Math.round(s);
  if (!(s > 0 && s < 1e7)) return false;
  const cur = p.drift[track];
  if (cur && cur.s >= s) return false;
  p.drift[track] = { s, car: String(car.id || p.car).slice(0, 24), c: String(car.c || '#888888').slice(0, 9) };
  flushLeaderboard();
  return true;
}

let flushing = null;
export function flushLeaderboard(renamed = false) {
  if (!db || !cloud.user) return Promise.resolve();
  if (flushing) return flushing.then(() => flushLeaderboard(renamed));
  flushing = (async () => {
    const p = P(), name = p.nick, uid = cloud.user.uid;
    if (!validName(name)) return;
    p.lbSent ||= {};
    const jobs = [];
    for (const kind of ['laps', 'drift']) {
      const B = BOARDS[kind], better = (a, b) => kind === 'laps' ? a < b : a > b;
      for (const [track, rec] of Object.entries(p[kind] || {})) {
        if (/-xl$/.test(track)) continue; // XL records stay on this device
        const v = rec && rec[B.f]; if (v == null) continue;
        const key = kind + ':' + track, sent = p.lbSent[key];
        if (sent && !better(v, sent.v) && !(renamed && sent.name !== name)) continue;
        jobs.push((async () => {
          const ref = doc(db, B.col, track, 'rows', uid);
          let best = v;
          if (!sent) { // unknown state (new device or account): never try to post something worse
            const s = await getDoc(ref);
            if (s.exists()) { const rv = s.data()[B.f]; if (!better(v, rv)) { best = rv; if (s.data().name === name) { p.lbSent[key] = { v: rv, name }; return; } } }
          } else if (!better(v, sent.v)) best = sent.v;
          await setDoc(ref, { name, [B.f]: best, car: rec.car, c: rec.c, at: serverTimestamp() });
          p.lbSent[key] = { v: best, name }; cache.delete(key);
        })().catch(e => console.warn('post failed', key, e.code || e)));
      }
    }
    if (jobs.length) { await Promise.all(jobs); persist(); emit(); }
  })().finally(() => { flushing = null; });
  return flushing;
}
