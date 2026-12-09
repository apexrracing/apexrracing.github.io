// Access verification. Only a salted PBKDF2-SHA256 (250k rounds) digest of the code is
// shipped — the code itself is not recoverable from this file. A successful entry stores
// the derived key (not the code); on load it is re-checked against the digest.
const SALT = '5211797f6ae3167168ee76319c3c1167';
const DIGEST = 'add6758e17158fe9800019b5f11ee42e25ac5779fa52a7ca826cbde2394f91c7';
const TAG = new TextEncoder().encode('apx-v1');

const hexToBytes = h => new Uint8Array(h.match(/../g).map(b => parseInt(b, 16)));
const bytesToHex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');

export const calibAvailable = () => !!(globalThis.crypto && crypto.subtle);

async function digestOf(keyBytes) {
  const buf = new Uint8Array(TAG.length + keyBytes.length); buf.set(TAG); buf.set(keyBytes, TAG.length);
  return bytesToHex(await crypto.subtle.digest('SHA-256', buf));
}
function same(a, b) { // constant-time compare
  if (a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
// returns the derived key (hex) when the code is right, otherwise null
export async function tryCode(code) {
  if (!calibAvailable() || !code) return null;
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(code), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: hexToBytes(SALT), iterations: 250000 }, base, 256));
  return same(await digestOf(bits), DIGEST) ? bytesToHex(bits) : null;
}
export async function checkKey(hex) {
  if (!calibAvailable() || typeof hex !== 'string' || !/^[0-9a-f]{64}$/.test(hex)) return false;
  return same(await digestOf(hexToBytes(hex)), DIGEST);
}
