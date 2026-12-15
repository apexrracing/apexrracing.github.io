// Online multiplayer: private lobbies over peer-to-peer WebRTC (Trystero, Nostr signalling).
// No game server: the lobby creator is the host. The host owns the lobby state, the race
// settings and the AI bots; every player simulates their own car and streams its state.
import { joinRoom, getRelaySockets } from 'trystero';

const APP_ID = 'rocrubio/apex-arcade-racing/online-v1';
const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no I, O, 0, 1: easy to read out loud
export const MAX_PLAYERS = 6;
export const CODE_LEN = 6;

// 6 random characters, fresh every time (32 symbols → uniform from a random byte)
export function newCode() {
  const b = crypto.getRandomValues(new Uint8Array(CODE_LEN));
  return [...b].map(x => ALPHA[x % ALPHA.length]).join('');
}
export const cleanCode = s => (s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').split('').filter(ch => ALPHA.includes(ch)).join('').slice(0, CODE_LEN);

// Anything from another player is untrusted: keep names to plain text and colours to #rrggbb
export const safeName = n => String(n || 'Driver').replace(/[<>&"'`\\]/g, '').trim().slice(0, 16) || 'Driver';
const safeColor = (c, d) => /^#[0-9a-f]{6}$/i.test(c || '') ? c : d;
const safeUp = u => { const o = {}; for (const k of ['engine', 'tires', 'nitro', 'armor', 'aero']) o[k] = Math.max(0, Math.min(3, Math.round(+(u && u[k]) || 0))); return o; };
const safeBadges = b => (Array.isArray(b) ? b : []).filter(x => typeof x === 'string' && /^[a-z0-9_]{1,16}$/.test(x)).slice(0, 3);
export const safeCar = c => ({ carId: String((c && c.carId) || '').slice(0, 24), color: safeColor(c && c.color, '#d8262f'), stripe: safeColor(c && c.stripe, '#ffffff'), skin: /^[a-z0-9_]{0,16}$/.test(String(c && c.skin || '')) ? String((c && c.skin) || '') : '', upgrades: safeUp(c && c.upgrades) });
const safePlayer = p => ({ id: String(p.id), name: safeName(p.name), b: safeBadges(p.b), car: safeCar(p.car), status: p.status === 'race' ? 'race' : 'lobby', host: !!p.host, away: !!p.away });

// A dropped WebRTC link often comes back by itself (Wi-Fi blip, a busy PC while a track
// loads…). Trystero reconnects automatically, so only give up on a player after this long.
const GRACE_MS = 25000;
// Matchmaking ("signalling") relays: public Nostr relays that pass the short-lived events
// Trystero uses. Trystero's default pick for our app id included two that drop them
// (relay.nostr.net, relay.wavlake.com), so the list is chosen by hand — all checked to
// deliver. Both players must share at least one working relay, so several are used.
const RELAYS = [
  'wss://relay.primal.net', 'wss://nostr.hifish.org', 'wss://relay.snort.social', 'wss://no.str.cr',
  'wss://nostr.data.haus', 'wss://relay.angor.io', 'wss://relay.nostrhub.fr', 'wss://nostr-01.yakihonne.com',
];
// TURN relay for players whose networks block direct connections (strict routers, mobile
// data, carrier-grade NAT, school/work Wi-Fi). ExpressTURN free plan (1000 GB/month).
// These credentials are static and end up in the page anyway; they only allow relaying.
// UDP first, TCP for networks that block UDP. To change provider, edit only this list.
const TURN = [{
  urls: ['turn:free.expressturn.com:3478?transport=udp', 'turn:free.expressturn.com:3478?transport=tcp'],
  username: '000000002112639308',
  credential: 'uEjyEdKe0YsxhWR9it1R45gcNfY=',
}];
// Test switches in the page address: ?netrelay sends everything through the TURN server,
// ?nethostrelay makes a guest ignore other guests' direct links and use the host relay.
const DBG = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams();
const FORCE_TURN = DBG.has('netrelay'), FORCE_HOST_RELAY = DBG.has('nethostrelay');
// How often guests tell the host which other players they can't reach directly
const LINKS_MS = 2000;

export class NetLobby {
  constructor() {
    this.room = null; this.code = ''; this.isHost = false; this.selfId = null; this.hostId = null;
    this.players = []; this.settings = null; this.status = 'idle'; this.error = '';
    this.offset = 0; this.bestRtt = Infinity; // host clock − local clock (ms)
    this.listeners = new Set(); this.raceHandlers = null; this.timers = []; this.lost = new Map(); this.hostLostAt = 0; this.lastErr = '';
    this.banned = new Set(); // peers the host removed from this lobby
    this.needKey = ''; this.needSame = 0;
    this.needs = new Map(); // host: guest → set of players it can only hear through the host
    this.suggestions = []; // host: pending suggestions from guests { id, name, patch, at }
  }

  on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit(kind, data) { for (const fn of [...this.listeners]) { try { fn(kind, data); } catch (e) { console.error(e); } } }

  me() { return this.players.find(p => p.id === this.selfId); }
  hostNow() { return Date.now() + this.offset; }

  async open(code, asHost, info, settings) {
    this.close(true);
    this.code = code; this.isHost = asHost; this.status = 'connecting'; this.banned = new Set(); this.needs = new Map(); this.error = ''; this.lastErr = ''; this.lastDiag = '';
    this.diag = { t0: Date.now(), p2pFailed: 0, relayFailed: 0 };
    this.checkClock();
    this.info = info; // { name, car: { carId, color, stripe, upgrades } }
    const room = this.room = joinRoom({ appId: APP_ID, password: 'apex:' + code, identity: 'none', maxUsers: MAX_PLAYERS, relayConfig: { urls: RELAYS }, ...(TURN.length ? { turnConfig: TURN } : {}), ...(FORCE_TURN ? { rtcConfig: { iceTransportPolicy: 'relay' } } : {}) }, 'lobby-' + code);
    const act = n => room.makeAction(n);
    this.a = { lobby: act('lobby'), hello: act('hello'), full: act('full'), start: act('start'), st: act('st'), ev: act('ev'), ping: act('ping'), pong: act('pong'), bye: act('bye'), kick: act('kick'), need: act('need'), fw: act('fw'), sug: act('sug') };
    const self = await room.getSelf();
    if (this.room !== room) return; // closed while connecting
    this.selfId = self.peerId;

    room.onError(err => {
      console.warn('[net]', err.code, err.message);
      if (err.code !== 'room-full') this.lastErr = err.code;
      if (err.code === 'peer-connect-failed') this.diag.p2pFailed++;
      if (err.code === 'relay-failed') this.diag.relayFailed++;
      if (err.code === 'room-full' && this.status === 'connecting') this.fail('That lobby is full (6/6).');
    });
    room.onPeerJoin(({ peerId }) => { if (this.status !== 'closed' && this.status !== 'error') { this.peerBack(peerId); this.sendHello(peerId); } });
    room.onPeerLeave(({ peerId }) => this.peerLost(peerId));
    this.a.bye.onMessage((_, { peerId }) => this.peerGone(peerId)); // left on purpose: no grace period

    this.a.hello.onMessage((d, { peerId }) => this.gotHello(d, peerId));
    this.a.lobby.onMessage((d, { peerId }) => this.gotLobby(d, peerId));
    this.a.full.onMessage((_, { peerId }) => { if (!this.isHost && this.status === 'connecting') this.fail('That lobby is full (6/6).'); });
    this.a.start.onMessage((d, { peerId }) => { if (peerId === this.hostId) this.emit('start', d); });
    this.a.st.onMessage((d, { peerId }) => { if (this.banned.has(peerId) || (FORCE_HOST_RELAY && !this.isHost && peerId !== this.hostId)) return; this.raceHandlers?.state(d, peerId); this.forward('st', d, peerId); });
    this.a.ev.onMessage((d, { peerId }) => { if (this.banned.has(peerId)) return; this.raceHandlers?.event(d, peerId); this.forward('ev', d, peerId); });
    // host relay: a guest that has no working link to another guest gets that guest's
    // messages through the host instead (the host is trusted anyway: it runs the lobby)
    this.a.need.onMessage((d, { peerId }) => {
      if (!this.isHost || this.banned.has(peerId)) return;
      const ids = Array.isArray(d && d.ids) ? d.ids.map(String).filter(id => id !== peerId && id !== this.selfId).slice(0, MAX_PLAYERS) : [];
      if (ids.length) this.needs.set(peerId, new Set(ids)); else this.needs.delete(peerId);
    });
    this.a.fw.onMessage((d, { peerId }) => {
      if (this.isHost || peerId !== this.hostId || !d || typeof d.f !== 'string' || d.f === this.selfId) return;
      if (d.k === 'st') this.raceHandlers?.state(d.d, d.f);
      else if (d.k === 'ev') this.raceHandlers?.event(d.d, d.f);
    });
    // a guest suggests a change to the race settings: the host sees it and accepts or dismisses it
    this.a.sug.onMessage((d, { peerId }) => this.gotSuggest(d, peerId));
    // the host removed us (only the host can, or whoever answers while we are still joining)
    this.a.kick.onMessage((_, { peerId }) => {
      if (this.isHost || (this.hostId ? peerId !== this.hostId : this.status !== 'connecting')) return;
      this.emit('kicked'); this.fail('You were removed from the lobby by the host.');
    });
    this.a.ping.onMessage((d, { peerId }) => { if (this.isHost) this.a.pong.send({ t0: d.t0, th: Date.now() }, { target: peerId }); });
    this.a.pong.onMessage((d, { peerId }) => {
      if (peerId !== this.hostId) return;
      const now = Date.now(), rtt = now - d.t0;
      if (rtt <= this.bestRtt * 1.5 || rtt < 250) { this.offset = d.th + rtt / 2 - now; this.bestRtt = Math.min(this.bestRtt, rtt); }
    });

    if (asHost) {
      this.hostId = this.selfId; this.offset = 0; this.bestRtt = 0;
      this.settings = settings;
      this.players = [{ id: this.selfId, name: info.name, b: info.b || [], car: info.car, status: 'lobby', host: true }];
      this.status = 'lobby';
      this.emit('update');
    } else {
      this.emit('update');
      // no host answered → the code is wrong or the lobby is gone
      this.timers.push(setTimeout(() => { if (this.status === 'connecting') this.fail(this.joinFailReason()); }, 40000));
      this.timers.push(setInterval(() => this.reportLinks(), LINKS_MS));
    }
  }

  // ── diagnostics: say *why* a connection failed, in words a player can act on ──
  relaysUp() {
    try { const socks = Object.values(getRelaySockets() || {}); return socks.filter(w => w && w.readyState === 1).length; } catch { return -1; }
  }
  async checkClock() {
    // Nostr matchmaking ignores messages more than ~60 s old, so a PC clock that is far off
    // makes players invisible to each other. Compare with the web server's clock.
    try {
      const t0 = Date.now(), r = await fetch(location.href.split('#')[0], { method: 'HEAD', cache: 'no-store' }), t1 = Date.now();
      const srv = Date.parse(r.headers.get('date'));
      if (srv && this.diag) this.diag.skew = Math.round((srv - (t0 + t1) / 2) / 1000);
    } catch {}
  }
  diagLine() {
    const d = this.diag || {}, up = this.relaysUp();
    return [`servers ${up < 0 ? '?' : up}/${RELAYS.length}`, d.skew != null ? `clock ${d.skew > 0 ? '+' : ''}${d.skew}s` : '', d.p2pFailed ? `p2p-fail ${d.p2pFailed}` : '', d.relayFailed ? `relay-fail ${d.relayFailed}` : '', TURN.length ? 'turn' : 'no-turn', this.lastErr && !/peer-connect|relay-failed/.test(this.lastErr) ? this.lastErr : ''].filter(Boolean).join(' · ');
  }
  joinFailReason() {
    const d = this.diag || {}, up = this.relaysUp();
    if (d.skew != null && Math.abs(d.skew) > 45) return `Your computer's clock is ${Math.abs(d.skew)} seconds ${d.skew > 0 ? 'behind' : 'ahead'}, so the matchmaking servers ignore you. Fix it in Windows Settings → Time & language → Date & time → "Sync now", then try again.`;
    if (up === 0) return "Couldn't reach any matchmaking server. Your network, firewall, antivirus or an ad-blocker is blocking them — try another network or disable the blocker for this page.";
    if (d.p2pFailed) return 'The lobby was found, but your computer couldn’t connect to the host, not even through the relay server. Your network (often school/work Wi-Fi or a firewall) blocks it. Try a different network on one side, e.g. a phone hotspot.';
    return `No lobby found with code ${this.code}. Check the code, and that the host still has the lobby open.`;
  }

  fail(msg) { this.error = msg; this.lastDiag = this.diagLine(); this.close(true); this.status = 'error'; this.emit('update'); }

  close(silent) {
    for (const t of this.timers) { clearTimeout(t); clearInterval(t); } this.timers = []; this.needs = new Map();
    for (const t of this.lost.values()) clearTimeout(t); this.lost.clear(); this.hostLostAt = 0;
    if (this.room) {
      const r = this.room, bye = this.a && this.a.bye; this.room = null;
      // tell everyone this is a real goodbye, then leave
      Promise.race([bye ? bye.send({}).catch(() => {}) : null, new Promise(res => setTimeout(res, 300))]).finally(() => r.leave().catch(() => {}));
    }
    this.players = []; this.hostId = null; this.selfId = null; this.status = 'closed'; this.raceHandlers = null; this.suggestions = [];
    this.offset = 0; this.bestRtt = Infinity;
    if (!silent) this.emit('update');
  }

  // ── lobby membership ──
  sendHello(target) {
    if (!this.a) return;
    const m = this.me();
    this.a.hello.send({ name: this.info.name, b: this.info.b, car: this.info.car, status: m ? m.status : 'lobby' }, target ? { target } : undefined).catch(() => {});
  }
  gotHello(d, peerId) {
    if (!this.isHost || this.status === 'closed') return;
    if (this.banned.has(peerId)) { this.a.kick.send({}, { target: peerId }).catch(() => {}); return; }
    const name = safeName(d.name);
    let p = this.players.find(x => x.id === peerId);
    if (!p) {
      if (this.players.length >= MAX_PLAYERS) { this.a.full.send({}, { target: peerId }).catch(() => {}); return; }
      p = safePlayer({ id: peerId, name, b: d.b, car: d.car, status: d.status });
      this.players.push(p);
      this.emit('joined', p);
    } else Object.assign(p, safePlayer({ id: peerId, name, b: d.b, car: d.car, status: d.status }), { away: false });
    this.broadcastLobby();
  }
  gotLobby(d, peerId) {
    if (this.isHost || d.host !== peerId) return;
    if (this.hostId && this.hostId !== peerId) return;
    if (!Array.isArray(d.players)) return;
    d.players = d.players.slice(0, MAX_PLAYERS).map(safePlayer);
    if (!d.players.some(p => p.id === this.selfId)) {
      // the host hasn't registered us yet (or dropped us): say hello again
      if (this.status === 'connecting' || this.status === 'lobby') this.sendHello(peerId);
      return;
    }
    const first = !this.hostId, prev = first ? null : this.players.map(p => p.id).filter(id => id !== peerId && id !== this.selfId);
    this.hostId = peerId; this.players = d.players; this.settings = d.settings;
    if (this.status === 'connecting') this.status = 'lobby';
    if (first) this.syncClock();
    // the host is the judge of who is still here: anyone it dropped has left the race too
    // (our own direct link to them may have died long before, while the host relayed them)
    if (prev) for (const id of prev) if (!d.players.some(p => p.id === id)) { const t = this.lost.get(id); if (t) { clearTimeout(t); this.lost.delete(id); } this.raceHandlers?.left(id, true); }
    this.emit('update');
  }
  broadcastLobby() {
    if (!this.isHost || !this.a) return;
    this.a.lobby.send({ host: this.selfId, players: this.players, settings: this.settings }).catch(() => {});
    this.emit('update');
  }
  // the link to a peer dropped: wait for Trystero to reconnect before giving up on them
  peerLost(peerId) {
    if (this.status === 'closed' || this.status === 'error' || this.lost.has(peerId)) return;
    const isHostLink = !this.isHost && peerId === this.hostId;
    // a guest losing another guest is not a problem: the host relays that player from now on
    // and tells us when they really leave
    if (!this.isHost && !isHostLink) return;
    const p = this.players.find(x => x.id === peerId);
    if (!isHostLink && !p) return;
    console.warn('[net] lost link to', peerId, this.lastErr);
    this.lost.set(peerId, setTimeout(() => { this.lost.delete(peerId); this.peerGone(peerId, true); }, GRACE_MS));
    if (isHostLink) { this.hostLostAt = Date.now(); this.emit('hostlost'); }
    else if (p && this.isHost) { p.away = true; this.broadcastLobby(); }
    this.raceHandlers?.lost?.(peerId);
    this.emit('update');
  }
  peerBack(peerId) {
    const t = this.lost.get(peerId);
    if (!t) return;
    clearTimeout(t); this.lost.delete(peerId);
    console.warn('[net] link back to', peerId);
    if (!this.isHost && peerId === this.hostId) { this.hostLostAt = 0; this.emit('hostback'); }
    const p = this.players.find(x => x.id === peerId);
    if (p && this.isHost) { p.away = false; this.broadcastLobby(); }
    this.emit('update');
  }
  // the peer left for good (said goodbye, or never came back)
  peerGone(peerId, timedOut) {
    if (this.status === 'closed' || this.status === 'error') return;
    const t = this.lost.get(peerId); if (t) { clearTimeout(t); this.lost.delete(peerId); }
    this.raceHandlers?.left(peerId, timedOut);
    if (!this.isHost && peerId === this.hostId) {
      this.error = timedOut ? 'Lost the connection to the host and it did not come back within 25 seconds.' : 'The host closed the lobby.';
      this.lastDiag = timedOut ? this.diagLine() : '';
      this.close(true); this.status = 'error'; this.emit('hostgone', { timedOut }); this.emit('update'); return;
    }
    if (this.isHost) {
      this.needs.delete(peerId);
      const p = this.players.find(x => x.id === peerId);
      this.suggestions = this.suggestions.filter(x => x.id !== peerId);
      if (p) { this.players = this.players.filter(x => x !== p); this.emit('left', p); this.broadcastLobby(); }
    }
  }

  // host only: remove a player from the lobby (they cannot rejoin this lobby code)
  kick(peerId) {
    if (!this.isHost || peerId === this.selfId || !this.a) return;
    this.banned.add(peerId); this.needs.delete(peerId); this.suggestions = this.suggestions.filter(x => x.id !== peerId);
    this.a.kick.send({}, { target: peerId }).catch(() => {});
    const t = this.lost.get(peerId); if (t) { clearTimeout(t); this.lost.delete(peerId); }
    this.raceHandlers?.left(peerId, false);
    const p = this.players.find(x => x.id === peerId);
    if (p) { this.players = this.players.filter(x => x !== p); this.emit('left', { ...p, kicked: true }); }
    this.broadcastLobby();
  }

  // ── changes from this player ──
  setInfo(info) { this.info = info; const m = this.me(); if (m) { m.name = info.name; m.b = info.b || []; m.car = info.car; } this.pushMe(); }
  setStatus(s) { const m = this.me(); if (m) m.status = s; this.pushMe(); }
  pushMe() { if (this.isHost) this.broadcastLobby(); else if (this.hostId) this.sendHello(this.hostId); this.emit('update'); }
  setSettings(s) { if (!this.isHost) return; this.settings = { ...this.settings, ...s }; this.broadcastLobby(); }

  // ── suggestions: a guest asks the host to change a setting ──
  // only plain values of the known settings get through; the host still has to accept each one
  static cleanPatch(d) {
    const o = {}, n = (v, a, b) => Number.isFinite(+v) ? Math.max(a, Math.min(b, Math.round(+v))) : null;
    if (!d || typeof d !== 'object') return o;
    if (['race', 'f1', 'items', 'skill'].includes(d.mode)) o.mode = d.mode;
    if (n(d.track, 0, 99) != null) o.track = n(d.track, 0, 99);
    if (n(d.laps, 1, 10) != null) o.laps = n(d.laps, 1, 10);
    if (n(d.bots, 0, 8) != null) o.bots = n(d.bots, 0, 8);
    if (n(d.diff, 0, 3) != null) o.diff = n(d.diff, 0, 3);
    if (typeof d.weather === 'string' && /^[a-z]{2,8}$/.test(d.weather)) o.weather = d.weather;
    if (typeof d.wear === 'boolean') o.wear = d.wear;
    if (typeof d.xl === 'boolean') o.xl = d.xl;
    if (d.skill && typeof d.skill === 'object') {
      const sk = {};
      for (const k of ['spd', 'acc', 'grip', 'aero', 'drift', 'tough']) if (n(d.skill[k], 50, 100) != null) sk[k] = n(d.skill[k], 50, 100);
      if (Object.keys(sk).length) o.skill = sk;
    }
    return o;
  }
  suggest(patch) {
    if (this.isHost || !this.hostId || !this.a || this.status !== 'lobby') return false;
    const p = NetLobby.cleanPatch(patch); if (!Object.keys(p).length) return false;
    this.a.sug.send(p, { target: this.hostId }).catch(() => {});
    return true;
  }
  gotSuggest(d, peerId) {
    if (!this.isHost || this.banned.has(peerId) || this.status !== 'lobby') return;
    const pl = this.players.find(x => x.id === peerId); if (!pl) return;
    const patch = NetLobby.cleanPatch(d); const keys = Object.keys(patch); if (!keys.length) return;
    // a newer suggestion from the same player for the same setting replaces the older one
    this.suggestions = this.suggestions.filter(s => !(s.id === peerId && keys.some(k => k in s.patch))).slice(-11);
    const s = { id: peerId, name: pl.name, patch, at: Date.now() };
    this.suggestions.push(s);
    this.emit('suggest', s); this.emit('update');
  }
  dropSuggestion(s) { this.suggestions = this.suggestions.filter(x => x !== s); this.emit('update'); }

  // ── host relay ──
  // guest: tell the host which players we can't hear directly (none → the host stops relaying)
  reportLinks() {
    if (this.isHost || !this.room || !this.hostId || this.status !== 'lobby') return;
    let peers = {};
    try { peers = this.room.getPeers() || {}; } catch {}
    const ok = id => { const q = peers[id], pc = q && q.direct && q.connection; return !FORCE_HOST_RELAY && !!pc && !/failed|closed|disconnected/.test(pc.connectionState || ''); };
    const ids = this.players.filter(p => p.id !== this.selfId && p.id !== this.hostId && !ok(p.id)).map(p => p.id);
    const key = ids.join(',');
    // repeat now and then even if unchanged, in case the host missed it
    if (key === this.needKey && ++this.needSame % 5) return;
    this.needKey = key; this.needSame = 0;
    if (ids.length) console.warn('[net] relaying through host:', key);
    this.a.need.send({ ids }, { target: this.hostId }).catch(() => {});
  }
  // host: pass a guest's message on to the guests that can't hear that guest directly
  forward(k, d, from) {
    if (!this.isHost || !this.needs.size) return;
    for (const [to, set] of this.needs) if (to !== from && set.has(from)) this.a.fw.send({ k, f: from, d }, { target: to }).catch(() => {});
  }

  // clock sync with the host (best of several round trips)
  syncClock() {
    let n = 0;
    const tick = () => { if (!this.room || this.isHost || !this.hostId) return; this.a.ping.send({ t0: Date.now() }, { target: this.hostId }).catch(() => {}); if (++n < 8) this.timers.push(setTimeout(tick, 250)); else this.timers.push(setTimeout(() => { n = 4; tick(); }, 8000)); };
    tick();
  }

  // ── race ──
  startRace(cfg) { if (!this.isHost) return; this.a.start.send(cfg).catch(() => {}); this.emit('start', cfg); }
  sendState(d) { this.a?.st.send(d).catch(() => {}); }
  sendEvent(d) { this.a?.ev.send(d).catch(() => {}); }
}

export const net = new NetLobby();
