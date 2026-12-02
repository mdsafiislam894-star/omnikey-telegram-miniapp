// NEXUS All-in-One OTP Core:
// Supports TOTP (SHA1/SHA256/SHA512, 6-8 digits, custom period), HOTP, Steam Guard,
// mOTP (Mobile-OTP), Blizzard (8-digit), Yandex, Hex & Base32 secrets, and otpauth:// URIs.
// Pure ES module. Works in browsers and Node 18+ (with globalThis.crypto).

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function cleanBase32(input) {
  return String(input || '').toUpperCase().replace(/[\s=._-]+/g, '');
}

export function isHexSecret(input) {
  const raw = String(input || '').trim();
  if (/^hex:/i.test(raw)) {
    const h = raw.slice(4).replace(/[\s-]+/g, '');
    return h.length >= 10 && h.length % 2 === 0 && /^[0-9a-f]+$/i.test(h);
  }
  const h = raw.replace(/[\s-]+/g, '');
  return h.length >= 20 && h.length % 2 === 0 && /^[0-9a-f]+$/i.test(h) && (/[0189]/.test(h) || /[a-f]/.test(h));
}

export function hexDecode(input) {
  const h = String(input || '').replace(/^hex:/i, '').replace(/[\s-]+/g, '');
  if (!h || h.length % 2 !== 0 || !/^[0-9a-f]+$/i.test(h)) throw new Error('অবৈধ Hex secret');
  const out = new Uint8Array(h.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(h.slice(i * 2, i * 2 + 2), 16);
  return out;
}

export function base32Decode(input) {
  const clean = cleanBase32(input);
  let bits = 0, value = 0;
  const out = [];
  for (const ch of clean) {
    const idx = B32.indexOf(ch);
    if (idx === -1) throw new Error('অবৈধ Base32 secret');
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return new Uint8Array(out);
}

export function decodeSecretBytes(secret) {
  if (isHexSecret(secret)) return hexDecode(secret);
  return base32Decode(secret);
}

export function base32Encode(bytes) {
  let bits = 0, value = 0, out = '';
  for (const b of bytes) {
    value = (value << 8) | b;
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

export function isValidSecret(s, type = 'totp') {
  const raw = String(s || '').trim();
  if (!raw) return false;
  if (type === 'motp') return raw.replace(/\s+/g, '').length >= 6;
  try {
    return decodeSecretBytes(raw).length >= 5;
  } catch {
    return false;
  }
}

const ALGO = { SHA1: 'SHA-1', SHA256: 'SHA-256', SHA512: 'SHA-512', 'SHA-1': 'SHA-1', 'SHA-256': 'SHA-256', 'SHA-512': 'SHA-512' };

async function hmac(algorithm, keyBytes, msgBytes) {
  const key = await crypto.subtle.importKey(
    'raw', keyBytes, { name: 'HMAC', hash: ALGO[algorithm] || 'SHA-1' }, false, ['sign']
  );
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, msgBytes));
}

function counterBytes(counter) {
  const buf = new Uint8Array(8);
  let c = BigInt(counter);
  for (let i = 7; i >= 0; i--) {
    buf[i] = Number(c & 0xffn);
    c >>= 8n;
  }
  return buf;
}

function truncate(mac) {
  const off = mac[mac.length - 1] & 0x0f;
  return (
    ((mac[off] & 0x7f) << 24) |
    (mac[off + 1] << 16) |
    (mac[off + 2] << 8) |
    (mac[off + 3])
  ) >>> 0;
}

export async function hotp(secret, counter, { digits = 6, algorithm = 'SHA1' } = {}) {
  const mac = await hmac(algorithm, decodeSecretBytes(secret), counterBytes(counter));
  const num = truncate(mac) % 10 ** digits;
  return String(num).padStart(digits, '0');
}

export async function totp(secret, { period = 30, digits = 6, algorithm = 'SHA1', time = Date.now() } = {}) {
  const counter = Math.floor(time / 1000 / period);
  return hotp(secret, counter, { digits, algorithm });
}

const STEAM_ALPHABET = '23456789BCDFGHJKMNPQRTVWXY';

export async function steamCode(secret, { time = Date.now() } = {}) {
  const counter = Math.floor(time / 1000 / 30);
  const mac = await hmac('SHA1', decodeSecretBytes(secret), counterBytes(counter));
  let num = truncate(mac);
  let out = '';
  for (let i = 0; i < 5; i++) {
    out += STEAM_ALPHABET[num % STEAM_ALPHABET.length];
    num = Math.floor(num / STEAM_ALPHABET.length);
  }
  return out;
}

// Compact pure-JS MD5 for mOTP (Mobile-OTP) support
function md5Hex(str) {
  const utf8 = unescape(encodeURIComponent(str));
  const n = utf8.length;
  const words = [];
  for (let i = 0; i < n; i++) words[i >> 2] = (words[i >> 2] || 0) | (utf8.charCodeAt(i) << ((i % 4) * 8));
  words[n >> 2] = (words[n >> 2] || 0) | (0x80 << ((n % 4) * 8));
  const len = (((n + 8) >> 6) + 1) * 16;
  words[len - 2] = n * 8;
  words[len - 1] = 0;
  let a = 0x67452301, b = 0xefcdab89, c = 0x98badcfe, d = 0x10325476;
  const S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
  const K = Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) >>> 0);
  const rotl = (x, s) => ((x << s) | (x >>> (32 - s))) >>> 0;
  for (let i = 0; i < len; i += 16) {
    let aa = a, bb = b, cc = c, dd = d;
    for (let j = 0; j < 64; j++) {
      let f, g;
      if (j < 16) { f = (bb & cc) | (~bb & dd); g = j; }
      else if (j < 32) { f = (dd & bb) | (~dd & cc); g = (5 * j + 1) % 16; }
      else if (j < 48) { f = bb ^ cc ^ dd; g = (3 * j + 5) % 16; }
      else { f = cc ^ (bb | ~dd); g = (7 * j) % 16; }
      const tmp = dd;
      dd = cc; cc = bb;
      const sum = (aa + f + K[j] + (words[i + g] || 0)) >>> 0;
      bb = (bb + rotl(sum, S[(j >> 4) * 4 + (j % 4)])) >>> 0;
      aa = tmp;
    }
    a = (a + aa) >>> 0; b = (b + bb) >>> 0; c = (c + cc) >>> 0; d = (d + dd) >>> 0;
  }
  return [a, b, c, d].map((x) => {
    let h = '';
    for (let k = 0; k < 4; k++) h += ((x >>> (k * 8)) & 0xff).toString(16).padStart(2, '0');
    return h;
  }).join('');
}

export function motpCode(secret, pin = '', { digits = 6, period = 10, time = Date.now() } = {}) {
  const epoch = Math.floor(time / 1000 / (period || 10));
  return md5Hex(`${epoch}${String(secret || '').trim()}${String(pin || '').trim()}`).slice(0, digits || 6);
}

// Generate the current code for any account object.
export async function generateCode(acc, time = Date.now()) {
  const type = (acc.type || 'totp').toLowerCase();
  if (type === 'steam') return steamCode(acc.secret, { time });
  if (type === 'motp') return motpCode(acc.secret, acc.pin || '', { digits: acc.digits || 6, period: acc.period || 10, time });
  if (type === 'hotp') {
    return hotp(acc.secret, acc.counter || 0, { digits: acc.digits || 6, algorithm: acc.algorithm || 'SHA1' });
  }
  if (type === 'blizzard') {
    return totp(acc.secret, { period: acc.period || 30, digits: acc.digits || 8, algorithm: acc.algorithm || 'SHA1', time });
  }
  if (type === 'yandex') {
    return totp(acc.secret, { period: acc.period || 30, digits: acc.digits || 8, algorithm: acc.algorithm || 'SHA256', time });
  }
  return totp(acc.secret, { period: acc.period || 30, digits: acc.digits || 6, algorithm: acc.algorithm || 'SHA1', time });
}

export function secondsLeft(period = 30, time = Date.now()) {
  const p = period || 30;
  return p - (Math.floor(time / 1000) % p);
}

// ---- otpauth:// URIs ----

export function parseOtpauth(uri) {
  const u = new URL(uri.trim());
  if (u.protocol !== 'otpauth:') throw new Error('এটা otpauth লিংক নয়');
  const rawType = u.hostname.toLowerCase();
  if (!['totp', 'hotp', 'motp', 'yaotp', 'steam'].includes(rawType)) throw new Error('অসমর্থিত টাইপ: ' + rawType);
  const label = decodeURIComponent(u.pathname.replace(/^\//, ''));
  const p = u.searchParams;
  let issuer = p.get('issuer') || '';
  let name = label;
  if (label.includes(':')) {
    const i = label.indexOf(':');
    const labIssuer = label.slice(0, i).trim();
    name = label.slice(i + 1).trim();
    if (!issuer) issuer = labIssuer;
  }
  const secret = (p.get('secret') || '').replace(/\s+/g, '').toUpperCase();
  const mappedType = rawType === 'yaotp' ? 'yandex' : rawType;
  const isSteam = mappedType === 'steam' || issuer.toLowerCase() === 'steam' || p.get('encoder') === 'steam';
  const finalType = isSteam ? 'steam' : mappedType;
  if (!isValidSecret(secret, finalType)) throw new Error('Secret অবৈধ বা খুব ছোট');
  const algorithm = (p.get('algorithm') || (finalType === 'yandex' ? 'SHA256' : 'SHA1')).toUpperCase().replace('-', '');
  return {
    type: finalType,
    issuer,
    name,
    secret,
    pin: p.get('pin') || '',
    algorithm: ALGO[algorithm] ? algorithm : 'SHA1',
    digits: isSteam ? 5 : parseInt(p.get('digits') || (finalType === 'yandex' ? '8' : '6'), 10),
    period: parseInt(p.get('period') || (finalType === 'motp' ? '10' : '30'), 10),
    counter: parseInt(p.get('counter') || '0', 10),
  };
}

export function buildOtpauth(acc) {
  const type = (acc.type === 'steam' || acc.type === 'blizzard' || acc.type === 'yandex') ? 'totp' : (acc.type || 'totp');
  const label = acc.issuer
    ? `${encodeURIComponent(acc.issuer)}:${encodeURIComponent(acc.name)}`
    : encodeURIComponent(acc.name);
  const q = new URLSearchParams({ secret: acc.secret });
  if (acc.issuer) q.set('issuer', acc.issuer);
  if (acc.algorithm && acc.algorithm !== 'SHA1') q.set('algorithm', acc.algorithm);
  if (acc.digits && acc.digits !== 6) q.set('digits', String(acc.digits));
  if (type === 'totp' && acc.period && acc.period !== 30) q.set('period', String(acc.period));
  if (type === 'hotp') q.set('counter', String(acc.counter || 0));
  if (acc.type === 'steam') q.set('encoder', 'steam');
  if (acc.type === 'motp' && acc.pin) q.set('pin', acc.pin);
  return `otpauth://${type}/${label}?${q.toString()}`;
}
