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
  { id: 'cash10000', digest: '8d8d7a1c8736e371fc051a4ce617c7e89c92a545f65e005bafa4d9623ed23724' },
  { id: 'cash20000', digest: 'ba679d5d4c0fc497f7b007d52b113c26a58fd645e47018581778c5a857101622' },
  { id: 'trackhack', digest: '4fdc7a4a73ba0f2f2c76655325205f7aaf67a79264607dd956004df992764142' },
  // one code per car: unlocks that car (car:<carId>)
  { id: 'car:gt', digest: '73d95fb3c11a450f34cf7a01d7ef5ce859690b8d804e5a1889af557477e3c15e' },
  { id: 'car:hatch', digest: 'f447359f8573e82a795990a6226cb0c62c45fca85d54cf72d80a342f56a57cac' },
  { id: 'car:retro', digest: 'ca4054cd49f143e747bb3277b3658772c294e0ee3cd3a3e8ae04827efd4d0033' },
  { id: 'car:bug', digest: '1b3fab2839189b6c073b2e16ec688c2e99a77add7ed414df41138477453adeb4' },
  { id: 'car:muscle', digest: '37cf99451d4081ea759b1e84e92e4e86e05e9053be8cd1d885d1378d02b0b1c9' },
  { id: 'car:rally', digest: 'deeb3026915d6d6a6ac997bd73588487ce7857ccaaef870c6b1f47937aca8272' },
  { id: 'car:monster', digest: 'cf3e9eee22bc73f940dc959229c887593dd004f9a2f5b617899c43728400d8a8' },
  { id: 'car:formula', digest: '147527d5ef58a2f768adfadff7235af1cad83939eb88bef771a48c25c7c30eea' },
  { id: 'car:volt', digest: '0535d75572ca815588c02d9693625401dccf35852e39d594ed8e52ac006924ea' },
  { id: 'car:hyper', digest: '443ff704ede0f6e7313e90e819da311f589a7d97db91ca6e60ac1da351152d48' },
  { id: 'car:kaze', digest: '0aac84aa0cdf8a5e65e5c82607652d3114d7d25309bbf78ffb603c55c6fe8c02' },
  { id: 'car:baja', digest: '881fae88c5c3fc2e9daf98e21b9013d9617e99a604e443ac9f7dad82e9c85e12' },
  { id: 'car:proto', digest: 'c51199f17d3d6028e500983f920d540151640cffe58174395713854eadf3d9ad' },
  { id: 'car:apex', digest: 'bec6e73dbada9968ce42ddd70ea0f412a512da89f010799b9b90d93edd06fb06' },
];

const hexToBytes = h => new Uint8Array(h.match(/../g).map(b => parseInt(b, 16)));
const bytesToHex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');

export const calibAvailable = () => !!(globalThis.crypto && crypto.subtle);

function same(a, b) { // constant-time compare
  if (a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

// returns the code id ('owner' | 'ownerfull' | 'premium' | 'cash5000' | 'cash10000' | 'cash20000' | 'trackhack' | 'car:<id>') when the pair is right, otherwise null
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
