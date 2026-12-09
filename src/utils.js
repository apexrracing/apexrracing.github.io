export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const wrapAngle = a => Math.atan2(Math.sin(a), Math.cos(a));
export const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const rnd = Math.random;
export const rand = (a, b) => a + Math.random() * (b - a);
export const $ = id => document.getElementById(id);
export const damp = (a, b, k, dt) => b + (a - b) * Math.exp(-k * dt);

// deterministic PRNG for scenery so a track always looks the same
export function mulberry(seed) {
  return function () {
    seed |= 0; seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
export const hashStr = s => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };

// smooth value noise for terrain
export function makeNoise(seed) {
  const r = mulberry(seed), P = new Uint8Array(512), G = new Float32Array(256);
  for (let i = 0; i < 256; i++) { P[i] = i; G[i] = r() * 2 - 1; }
  for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [P[i], P[j]] = [P[j], P[i]]; }
  for (let i = 0; i < 256; i++) P[i + 256] = P[i];
  const f = t => t * t * (3 - 2 * t);
  const v = (ix, iz) => G[P[(ix & 255) + P[iz & 255]]];
  const n2 = (x, z) => {
    const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz, u = f(fx), w = f(fz);
    const a = v(ix, iz), b = v(ix + 1, iz), c = v(ix, iz + 1), d = v(ix + 1, iz + 1);
    return a + (b - a) * u + (c - a) * w + (a - b - c + d) * u * w;
  };
  return (x, z, oct = 4) => { let s = 0, a = 1, fr = 1, t = 0; for (let o = 0; o < oct; o++) { s += n2(x * fr, z * fr) * a; t += a; a *= .5; fr *= 2.03; } return s / t; };
}

export const fmtTime = t => {
  if (!isFinite(t) || t > 1e8) return '--:--.---';
  const m = Math.floor(t / 60), s = t % 60;
  return String(m).padStart(2, '0') + ':' + s.toFixed(3).padStart(6, '0');
};
export const ordinal = n => n + (['th', 'st', 'nd', 'rd'][(n % 100 - 20) % 10] || ['th', 'st', 'nd', 'rd'][n % 100] || 'th');
export const fmtNum = n => Math.round(n).toLocaleString('en-US');
