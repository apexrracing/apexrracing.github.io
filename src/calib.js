// Account codes (username + password). Only a salted PBKDF2-SHA256 (250k rounds) digest of
// each username/password pair is shipped: neither the usernames nor the passwords can be
// read back from this file. Which codes an account has used is stored in its profile.
const SALT = 'd5512e191cd3b18a21f01b7a47bc6fbc';
const TAG = new TextEncoder().encode('apx-v3');
const CODES = [
  { id: 'owner', digest: 'f4a0274343ee07234e361329c3d4f4ac143a5844b4fe92f76161834d5915056a' },
  { id: 'ownerfull', digest: '42f0973c6a6aa99127373bdfac2ede951ac0a3a3f521254ec193bd873eacaca2' },
  { id: 'premium', digest: 'e9aec1c87c62af09fbceb213302fbfb0f95aa42ac04414020ca3fb2a92580583' },
  { id: 'cash5000', digest: 'bc78f57ffbd7041a1175a3b3497d10d980c85549e27c23e5013e137d5c6bcccc' },
  { id: 'trackhack', digest: '4fdc7a4a73ba0f2f2c76655325205f7aaf67a79264607dd956004df992764142' },
];

const hexToBytes = h => new Uint8Array(h.match(/../g).map(b => parseInt(b, 16)));
const bytesToHex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');

export const calibAvailable = () => !!(globalThis.crypto && crypto.subtle);

function same(a, b) { // constant-time compare
  if (a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

// returns the code id ('owner' | 'ownerfull' | 'premium' | 'cash5000' | 'trackhack') when the pair is right, otherwise null
export async function tryCode(user, password) {
  if (!calibAvailable() || !user || !password) return null;
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(String(user).trim().toLowerCase() + '\n' + password), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: hexToBytes(SALT), iterations: 250000 }, base, 256));
  const buf = new Uint8Array(TAG.length + bits.length); buf.set(TAG); buf.set(bits, TAG.length);
  const d = bytesToHex(await crypto.subtle.digest('SHA-256', buf));
  let hit = null;
  for (const c of CODES) if (same(d, c.digest)) hit = c.id;
  return hit;
}
