// Shared 2D track renderer for menu cards, the big track preview and the in-race minimap.
// Draws in world units: the caller sets a canvas transform mapping world (x, z) → pixels and
// passes `px` (pixels per metre) so line widths can keep a minimum on-screen size.

export const KIND_COL = { plain: '#ffffff', boost: '#36d6ff', jump: '#ff8a3d', drift: '#ff4fd8', rough: '#c9a46a', climb: '#7dff8a', dip: '#8fa8ff', long: '#ffe066' };
export const KIND_ICON = { boost: '»', jump: '▲', drift: '∿', rough: '▒', climb: '⌃', dip: '⌄', long: '↔' };
export const KIND_NAME = { boost: 'Boost pads', jump: 'Jump', drift: 'Drift zone', rough: 'Gravel', climb: 'Hill', dip: 'Cutting', long: 'Detour' };
const routeKind = k => k.find(x => x !== 'plain' && x !== 'long') || k[0] || 'plain';

const cache = new WeakMap();
function geom(T) {
  if (cache.has(T)) return cache.get(T);
  const { N, xs, zs, rx, rz, env, offL, offR } = T;
  const CH = 6, chunks = [];
  const y0 = T.bounds.y0, yr = Math.max(4, T.bounds.y1 - y0);
  // a sample is on a deck if another pass of the road runs beneath it
  const deckAt = new Uint8Array(N);
  if (T.def.cross) {
    for (let i = 0; i < N; i += 2) for (let j = 0; j < N; j += 3) {
      let di = Math.abs(i - j); di = Math.min(di, N - di);
      if (di < 60 || T.ys[j] > T.ys[i] - 5) continue;
      if ((xs[j] - xs[i]) ** 2 + (zs[j] - zs[i]) ** 2 < (T.w + 6) ** 2) { for (let k = -8; k <= 9; k++) deckAt[(i + k + N) % N] = 1; break; }
    }
  }
  const push = (lat, from, to, kind) => {
    for (let a = from; a < to; a += CH) {
      const pts = []; let ys = 0, n = 0, deck = 0;
      for (let k = a; k <= Math.min(to, a + CH); k++) {
        const i = (k + N) % N, l = lat(i);
        pts.push([xs[i] + rx[i] * l, zs[i] + rz[i] * l]); ys += T.roadY(i, 0, l); n++; deck |= deckAt[i];
      }
      chunks.push({ pts, y: ys / n, h: (ys / n - y0) / yr, deck, kind });
    }
  };
  // main road (outside forks)
  let s = -1;
  for (let k = 0; k <= N; k++) {
    const i = k % N, inF = k < N && env[i] > .02;
    if (k < N && !inF && s < 0) s = k;
    if ((inF || k === N) && s >= 0) { push(() => 0, s, Math.min(k, N), 'main'); s = -1; }
  }
  for (const f of T.forks) {
    push(i => -offL[i], f.a - 2, f.b + 2, routeKind(f.kinds[0]));
    push(i => offR[i], f.a - 2, f.b + 2, routeKind(f.kinds[1]));
  }
  chunks.sort((a, b) => a.deck - b.deck || a.y - b.y);
  const g = { chunks };
  cache.set(T, g);
  return g;
}

// style: 'card' (tiny), 'big' (preview), 'hud' (minimap)
export function drawTrack(x, T, px, style = 'card') {
  const { chunks } = geom(T);
  const W = Math.max(T.w, (style === 'card' ? 3.4 : style === 'big' ? 5 : 4.4) / px);
  const CAS = (style === 'card' ? 2.6 : 3.2) / px;
  x.lineJoin = x.lineCap = 'round';
  const stroke = (c, w, col) => { x.beginPath(); c.pts.forEach((p, k) => k ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1])); x.lineWidth = w; x.strokeStyle = col; x.stroke(); };
  const fill = c => {
    if (c.kind !== 'main') return KIND_COL[c.kind] || '#fff';
    const l = 62 + c.h * 38;
    return style === 'hud' ? `hsla(220,30%,${l}%,.92)` : `hsl(220,22%,${l}%)`;
  };
  // shadow + casing, then surfaces; decks get their own casing so they read as bridges
  if (style !== 'hud') { x.save(); x.translate(1.6 / px, 2.4 / px); for (const c of chunks) stroke(c, W + CAS * 2, 'rgba(0,0,0,.35)'); x.restore(); }
  for (const c of chunks) if (!c.deck) stroke(c, W + CAS, 'rgba(6,8,16,.9)');
  for (const c of chunks) if (!c.deck) stroke(c, W, fill(c));
  for (const c of chunks) if (c.deck) stroke(c, W + CAS * 2.2, 'rgba(6,8,16,.95)');
  for (const c of chunks) if (c.deck) stroke(c, W, fill(c));
  // jumps (main road)
  const tri = (cx, cz, h, sz, col) => {
    const fx = Math.sin(h), fz = Math.cos(h), s = sz / px;
    x.beginPath(); x.moveTo(cx + fx * s, cz + fz * s); x.lineTo(cx - fx * s * .7 + fz * s * .8, cz - fz * s * .7 - fx * s * .8); x.lineTo(cx - fx * s * .7 - fz * s * .8, cz - fz * s * .7 + fx * s * .8); x.closePath();
    x.fillStyle = col; x.fill(); x.lineWidth = 1.2 / px; x.strokeStyle = '#000'; x.stroke();
  };
  for (const j of T.jumps) tri(T.xs[j], T.zs[j], T.hd[j], style === 'card' ? 4 : 6, KIND_COL.jump);
  for (const bj of T.branchJumps) { const l = T.sideC(bj.i, bj.side); tri(T.xs[bj.i] + T.rx[bj.i] * l, T.zs[bj.i] + T.rz[bj.i] * l, T.hd[bj.i], style === 'card' ? 3.5 : 5.5, KIND_COL.jump); }
  // route icons (preview only)
  if (style === 'big') for (const f of T.forks) for (const sd of [0, 1]) {
    const k = routeKind(f.kinds[sd]); if (k === 'plain' || k === 'jump') continue;
    const i = Math.round(f.a + (f.b - f.a) * (sd ? .62 : .38)), l = sd ? T.offR[i] : -T.offL[i];
    const cx = T.xs[i] + T.rx[i] * l, cz = T.zs[i] + T.rz[i] * l, r = 8 / px;
    x.beginPath(); x.arc(cx, cz, r, 0, 7); x.fillStyle = '#0b0e18'; x.fill(); x.lineWidth = 2 / px; x.strokeStyle = KIND_COL[k]; x.stroke();
    const sp = x.getTransform().transformPoint(new DOMPoint(cx, cz));
    x.save(); x.setTransform(1, 0, 0, 1, sp.x, sp.y); x.fillStyle = KIND_COL[k]; x.font = '700 11px system-ui'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(KIND_ICON[k], 0, 1); x.restore();
  }
  // start / finish: checkered bar across the road
  const i0 = 0, hw = T.w / 2 + 2 / px, sq = Math.max(1.2, 2.4 / px);
  x.save(); x.translate(T.xs[i0], T.zs[i0]); x.rotate(-T.hd[i0]);
  for (let a = -hw, n = 0; a < hw; a += sq, n++) for (let b = 0; b < 2; b++) { x.fillStyle = (n + b) % 2 ? '#111' : '#fff'; x.fillRect(a, -sq + b * sq, sq, sq); }
  x.restore();
  // direction chevrons on the preview
  if (style === 'big') {
    const every = Math.round(320 / T.step);
    for (let i = every / 2 | 0; i < T.N; i += every) {
      if (T.env[i] > 0) continue;
      const h = T.hd[i], s = 4.5 / px, cx = T.xs[i], cz = T.zs[i], fx = Math.sin(h), fz = Math.cos(h);
      x.beginPath(); x.moveTo(cx - fx * s + fz * s, cz - fz * s - fx * s); x.lineTo(cx + fx * s * .6, cz + fz * s * .6); x.lineTo(cx - fx * s - fz * s, cz - fz * s + fx * s);
      x.lineWidth = 2 / px; x.strokeStyle = 'rgba(10,12,22,.8)'; x.stroke();
    }
  }
}

// fit the whole track into a w×h box, rotated to whichever angle fills it best; returns pixels per metre
const fitCache = new WeakMap();
export function fitTrack(x, T, w, h, pad = 14) {
  let fc = fitCache.get(T); if (!fc) fitCache.set(T, fc = {});
  const key = (w / h).toFixed(2) + ':' + pad / Math.min(w, h);
  if (!fc[key]) {
    const pts = [];
    for (let i = 0; i < T.N; i += 3) {
      pts.push([T.xs[i], T.zs[i]]);
      if (T.env[i] > .02) for (const l of [-T.offL[i], T.offR[i]]) pts.push([T.xs[i] + T.rx[i] * l, T.zs[i] + T.rz[i] * l]);
    }
    let best = null;
    for (let d = 0; d < 180; d += 3) {
      const a = d * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      for (const [px, pz] of pts) { const u = px * c - pz * s, v = px * s + pz * c; if (u < x0) x0 = u; if (u > x1) x1 = u; if (v < y0) y0 = v; if (v > y1) y1 = v; }
      const sc = Math.min((w - 2 * pad) / (x1 - x0 + T.w), (h - 2 * pad) / (y1 - y0 + T.w));
      if (!best || sc > best.raw * 1.01) best = { raw: sc, sc: sc / w, a, cu: (x0 + x1) / 2, cv: (y0 + y1) / 2 };
    }
    fc[key] = best;
  }
  const f = fc[key], sc = f.sc * w, c = Math.cos(f.a) * sc, s = Math.sin(f.a) * sc;
  // world (x,z) → rotate by a → scale → centre
  x.setTransform(c, s, -s, c, w / 2 - f.cu * sc, h / 2 - f.cv * sc);
  return sc;
}

// headline numbers for the preview panel
export function trackStats(T) {
  let climb = 0; for (let i = 0; i < T.N; i++) climb += Math.max(0, T.ys[(i + 1) % T.N] - T.ys[i]);
  let bridges = 0, inDeck = false;
  if (T.def.cross) for (let i = 0; i < T.N; i += 2) {
    let d = false;
    for (let j = 0; j < T.N && !d; j += 3) {
      let di = Math.abs(i - j); di = Math.min(di, T.N - di);
      d = di >= 60 && T.ys[j] < T.ys[i] - 5 && (T.xs[j] - T.xs[i]) ** 2 + (T.zs[j] - T.zs[i]) ** 2 < (T.w + 6) ** 2;
    }
    if (d && !inDeck) bridges++; inDeck = d;
  }
  return { km: T.L / 1000, climb, rise: T.bounds.y1 - T.bounds.y0, bridges, splits: T.forks.length, jumps: T.jumps.length + T.branchJumps.length };
}

// car marker: an arrow pointing along `ang` (screen radians, 0 = right)
export function carArrow(x, sx, sy, ang, sz, fill, line = 'rgba(0,0,0,.85)') {
  const c = Math.cos(ang), s = Math.sin(ang), P = (f, l) => [sx + c * f - s * l, sy + s * f + c * l];
  x.beginPath();
  const pts = [P(sz, 0), P(-sz * .7, sz * .72), P(-sz * .32, 0), P(-sz * .7, -sz * .72)];
  pts.forEach((p, k) => k ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1])); x.closePath();
  x.fillStyle = fill; x.fill(); x.lineWidth = Math.max(1.2, sz * .16); x.lineJoin = 'round'; x.strokeStyle = line; x.stroke();
}

// colour key for any track drawing; lists only what this track actually has
export function legendHtml(T, opt = {}) {
  const st = trackStats(T), kinds = new Set();
  for (const f of T.forks) for (const sd of [0, 1]) { const k = routeKind(f.kinds[sd]); if (k !== 'plain') kinds.add(k); }
  const it = [];
  const sw = (bg, label, cls = '') => it.push(`<span class="lg-i"><i class="lg-sw ${cls}" style="${bg}"></i>${label}</span>`);
  sw('', 'Start / finish', 'lg-start');
  sw('background:linear-gradient(90deg,hsl(220,22%,62%),hsl(220,22%,100%))', 'Road · darker = lower, lighter = higher');
  if (st.bridges) sw('background:hsl(220,22%,85%);box-shadow:0 0 0 3px #060810', 'Bridge (road over road)');
  if (st.jumps) it.push(`<span class="lg-i"><i class="lg-ic" style="color:${KIND_COL.jump}">▲</i>Jump ramp</span>`);
  for (const k of kinds) it.push(`<span class="lg-i"><i class="lg-sw" style="background:${KIND_COL[k]}"></i>${KIND_ICON[k] ? `<b style="color:${KIND_COL[k]}">${KIND_ICON[k]}</b> ` : ''}${KIND_NAME[k] || k} route</span>`);
  if (opt.chevrons !== false && !opt.cars) it.push(`<span class="lg-i"><i class="lg-ic">›</i>Driving direction</span>`);
  if (opt.cars) {
    it.push(`<span class="lg-i"><i class="lg-ic" style="color:#ffcf1f">➤</i>You</span>`);
    it.push(`<span class="lg-i"><i class="lg-ic" style="color:#ff5a5a">➤</i>Other cars (their colour)</span>`);
    it.push(`<span class="lg-i"><i class="lg-ic" style="color:#7fd4ff">➤</i>Ghost</span>`);
  }
  return `<div class="legend">${it.join('')}</div>`;
}
