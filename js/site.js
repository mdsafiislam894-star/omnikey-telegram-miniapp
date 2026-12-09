// Site-aware sorting, strict zero-bleed brand matching & issuer tiles (all local — zero network requests).

const GENERIC = new Set([
  'www', 'accounts', 'account', 'login', 'signin', 'sign-in', 'auth', 'oauth', 'id', 'my', 'myaccount',
  'app', 'web', 'm', 'mobile', 'secure', 'sso', 'portal', 'console', 'dashboard', 'dash', 'mail', 'drive',
  'docs', 'cloud', 'dev', 'api', 'billing', 'manage', 'security', 'verify', 'cdn', 'help', 'support', 'status',
  'co', 'com', 'org', 'net', 'gov', 'edu', 'bd', 'io', 'in', 'uk', 'de', 'jp', 'me', 'tv', 'to', 'cc', 'gg', 'ai', 'tech', 'xyz',
]);
const GENERIC_GROUPS = new Set(['', 'personal', 'default', 'all', 'work', 'other', 'general', 'favourites', 'favorites', 'starred', 'pinned', 'main', '2fa', 'totp', 'otp', 'accounts', 'misc', 'inbox']);

// Canonical brand -> domain/issuer alias tokens
export const DOMAIN_ALIASES = {
  google: ['google', 'gmail', 'youtube', 'gsuite', 'accounts.google'],
  github: ['github', 'gist.github'],
  facebook: ['facebook', 'fb', 'meta'],
  instagram: ['instagram', 'meta'],
  binance: ['binance'],
  aws: ['amazon', 'aws', 'signin.aws', 'amazonaws'],
  microsoft: ['microsoft', 'live', 'outlook', 'office', 'azure', 'microsoftonline'],
  discord: ['discord'],
  cloudflare: ['cloudflare'],
  x: ['twitter', 'x'],
  openai: ['openai', 'chatgpt'],
  anthropic: ['anthropic', 'claude'],
  telegram: ['telegram'],
  paypal: ['paypal'],
  stripe: ['stripe'],
  vercel: ['vercel'],
  render: ['render'],
  gitlab: ['gitlab'],
  digitalocean: ['digitalocean'],
  namecheap: ['namecheap'],
  apple: ['apple', 'icloud'],
  proton: ['proton', 'protonmail'],
  yahoo: ['yahoo', 'ymail'],
  bybit: ['bybit'],
  okx: ['okx'],
  coinbase: ['coinbase'],
  kucoin: ['kucoin'],
  kraken: ['kraken'],
  reddit: ['reddit'],
  linkedin: ['linkedin'],
  notion: ['notion'],
  figma: ['figma'],
  slack: ['slack'],
  zoom: ['zoom'],
  steam: ['steam', 'steampowered'],
  dropbox: ['dropbox'],
  shopify: ['shopify'],
  wordpress: ['wordpress'],
  godaddy: ['godaddy'],
  hostinger: ['hostinger'],
  netlify: ['netlify'],
  supabase: ['supabase'],
  firebase: ['firebase'],
};

const ALIASES = {
  ...DOMAIN_ALIASES,
  gmail: ['google', 'gmail'],
  youtube: ['google', 'youtube'],
  live: ['microsoft', 'outlook', 'live'],
  office: ['microsoft', 'office'],
  microsoftonline: ['microsoft', 'azure', 'office'],
  outlook: ['microsoft', 'outlook'],
  amazon: ['amazon', 'aws'],
  amazonaws: ['aws', 'amazon'],
  fb: ['facebook'],
  twitter: ['twitter', 'x'],
  icloud: ['apple', 'icloud'],
  protonmail: ['proton', 'protonmail'],
};

const EMAIL_PROVIDER_BRANDS = {
  google: ['gmail.com', 'googlemail.com'],
  microsoft: ['outlook.com', 'hotmail.com', 'live.com', 'msn.com'],
  yahoo: ['yahoo.com', 'ymail.com', 'rocketmail.com'],
  apple: ['icloud.com', 'me.com', 'mac.com'],
  proton: ['proton.me', 'protonmail.com', 'pm.me'],
};

const FULL_EMAIL_RX = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/;

export async function getActiveHost() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.url || !/^https?:/i.test(tab.url)) return '';
    return new URL(tab.url).hostname.toLowerCase();
  } catch { return ''; }
}

const compact = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9\u0980-\u09ff]/g, '');

function getRootHost(hostname) {
  const h = String(hostname || '').toLowerCase().replace(/^www\./, '').trim();
  const parts = h.split('.').filter(Boolean);
  if (parts.length <= 2) return h;
  const tld2 = parts.slice(-2).join('.');
  if (/^(co|com|org|net|gov|edu|ac|gen|nom|ne|github)\.[a-z]{2,3}$/.test(tld2) && parts.length >= 3) {
    return parts.slice(-3).join('.');
  }
  return tld2;
}

export function hostTokens(host) {
  return String(host || '').toLowerCase().split('.').filter((p) => p && !GENERIC.has(p) && (p.length >= 2 || ALIASES[p]));
}

function textHasToken(text, word) {
  if (!text || !word) return false;
  const esc = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // Strict full-word boundary for short tokens (<= 4 chars like 'x', 'aws', 'fb', 'okx', 'live', 'meta')
  if (word.length <= 4) {
    return new RegExp(`(^|[^a-z0-9])${esc}([^a-z0-9]|$)`).test(text);
  }
  return new RegExp(`(^|[^a-z0-9])${esc}`).test(text);
}

/**
 * Computes strict site-to-account affinity without cross-site email domain bleeding
 * (e.g. Cloudflare using foo@gmail.com will NEVER match accounts.google.com).
 */
export function scoreAccountHost(account, host) {
  if (!account || !host) return { score: 0, siteScore: 0, customMatched: false, emailProviderFallback: false };
  const cleanHost = String(host || '').toLowerCase().replace(/^www\./, '').trim();
  if (!cleanHost) return { score: 0, siteScore: 0, customMatched: false, emailProviderFallback: false };
  const root = getRootHost(cleanHost);

  const customDoms = String(account.domains || '').toLowerCase().split(/[\s,;]+/).map((d) => d.replace(/^www\./, '').trim()).filter(Boolean);
  if (customDoms.length > 0) {
    const matchedCustom = customDoms.some((dc) => cleanHost === dc || cleanHost.endsWith('.' + dc) || dc === root);
    if (matchedCustom) {
      return { score: 30, siteScore: 5, customMatched: true, emailProviderFallback: false };
    }
    // Account is explicitly pinned to specific domains that don't include this host
    return { score: 0, siteScore: 0, customMatched: false, emailProviderFallback: false };
  }

  const rawIssuer = String(account.issuer || '').trim().toLowerCase();
  const rawName = String(account.name || '').trim().toLowerCase();
  const rawGroup = String(account.group || '').trim().toLowerCase();
  const rawNote = String(account.note || '').trim().toLowerCase();

  const isEmailOnlyIssuer = FULL_EMAIL_RX.test(rawIssuer);
  const hasExplicitIssuer = Boolean(rawIssuer && !isEmailOnlyIssuer);

  const cleanGroup = GENERIC_GROUPS.has(rawGroup) ? '' : rawGroup;
  // Strip email addresses from note so a recovery/contact email doesn't hijack another brand
  const cleanNote = rawNote.replace(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/g, ' ').trim();

  let serviceText = '';
  if (hasExplicitIssuer) {
    // Explicit service issuer exists: NEVER search account.name (username/email) for host/brand words
    serviceText = [rawIssuer, cleanGroup, cleanNote].filter(Boolean).join(' ');
  } else {
    // Empty or email-only issuer: allow non-domain part of name + note + group
    const emailCandidate = isEmailOnlyIssuer ? rawIssuer : rawName;
    const localName = emailCandidate.includes('@') ? emailCandidate.split('@')[0] : emailCandidate;
    serviceText = [cleanGroup, cleanNote, localName].filter(Boolean).join(' ');
  }

  const hostTokenSet = new Set(cleanHost.split('.').filter(Boolean));
  const tokens = hostTokens(cleanHost);
  const matchedBrands = new Set();
  for (const [brand, aliases] of Object.entries(DOMAIN_ALIASES)) {
    const hostHit = aliases.some((al) => (al.includes('.') ? (cleanHost === al || cleanHost.endsWith('.' + al)) : hostTokenSet.has(al)));
    if (hostHit) matchedBrands.add(brand);
  }
  for (const tk of tokens) {
    if (DOMAIN_ALIASES[tk]) matchedBrands.add(tk);
    for (const al of (ALIASES[tk] || [])) {
      if (DOMAIN_ALIASES[al]) matchedBrands.add(al);
    }
  }

  const candidateWords = new Set(tokens);
  for (const brand of matchedBrands) {
    candidateWords.add(brand);
    for (const w of (DOMAIN_ALIASES[brand] || [])) {
      if (!w.includes('.')) candidateWords.add(w);
    }
  }
  for (const tk of tokens) {
    for (const w of (ALIASES[tk] || [])) {
      if (!w.includes('.')) candidateWords.add(w);
    }
  }

  let bestSite = 0;
  let score = 0;
  const compactIssuer = hasExplicitIssuer ? compact(rawIssuer) : '';

  for (const w of candidateWords) {
    if (w.length < 2 && w !== 'x') continue;
    if (hasExplicitIssuer && compactIssuer) {
      if (compactIssuer === w) {
        bestSite = Math.max(bestSite, 3);
        score = Math.max(score, 18);
      } else if (w.length >= 3 && (compactIssuer.startsWith(w) || (w.length >= 5 && compactIssuer.includes(w)))) {
        bestSite = Math.max(bestSite, 2);
        score = Math.max(score, 14);
      }
    }
    if (textHasToken(serviceText, w)) {
      bestSite = Math.max(bestSite, hasExplicitIssuer ? 2 : 1);
      score = Math.max(score, hasExplicitIssuer ? 14 : 10);
    }
  }

  // Fallback ONLY for accounts WITHOUT an explicit issuer (e.g. Google 2FA imported with empty issuer & name="user@gmail.com")
  let emailProviderFallback = false;
  if (score === 0 && !hasExplicitIssuer) {
    const accEmail = isEmailOnlyIssuer ? rawIssuer : (FULL_EMAIL_RX.test(rawName) ? rawName : '');
    const emailDomain = accEmail ? accEmail.split('@')[1] : '';
    if (emailDomain) {
      for (const brand of matchedBrands) {
        const providerDomains = EMAIL_PROVIDER_BRANDS[brand] || [];
        if (providerDomains.some((pd) => emailDomain === pd || emailDomain.endsWith('.' + pd))) {
          bestSite = Math.max(bestSite, 2);
          score = 10;
          emailProviderFallback = true;
          break;
        }
      }
    }
  }

  return { score, siteScore: bestSite, customMatched: false, emailProviderFallback };
}

// 0 = no match, higher = better match (used by popup site-aware sorting & tests)
export function siteScore(account, host) {
  return scoreAccountHost(account, host).siteScore;
}

export function isClear2faWinner(matches) {
  if (!Array.isArray(matches) || !matches.length) return false;
  if (matches.length === 1) return true;
  const first = matches[0];
  const second = matches[1];
  if (first.exactAccount && !second?.exactAccount) return true;
  if (first.exactAccount && (first.score - (second?.score || 0)) >= 15) return true;
  if (first.exactAccount) {
    const exacts = matches.filter((m) => m.exactAccount);
    const firstCode = String(first.smartCode || first.code || '');
    if (firstCode && exacts.every((m) => String(m.smartCode || m.code || '') === firstCode)) return true;
  }
  return false;
}

// ---------- brand tiles ----------
const BRANDS = [
  [/google|gmail|youtube/i, ['#ef4444', '#f59e0b']], [/github/i, ['#374151', '#111827']], [/facebook|meta/i, ['#3b82f6', '#4f46e5']],
  [/binance/i, ['#fbbf24', '#d97706']], [/aws|amazon/i, ['#f59e0b', '#ea580c']], [/discord/i, ['#6366f1', '#4338ca']],
  [/microsoft|outlook|azure|office/i, ['#38bdf8', '#2563eb']], [/apple|icloud/i, ['#9ca3af', '#4b5563']], [/instagram/i, ['#f472b6', '#c026d3']],
  [/telegram/i, ['#38bdf8', '#0284c7']], [/cloudflare/i, ['#fb923c', '#ea580c']], [/steam/i, ['#3b82f6', '#1e3a8a']],
  [/twitter|^x$/i, ['#4b5563', '#0f172a']], [/linkedin/i, ['#0ea5e9', '#1d4ed8']], [/paypal/i, ['#38bdf8', '#1e40af']],
  [/dropbox/i, ['#3b82f6', '#1d4ed8']], [/slack/i, ['#a855f7', '#be185d']], [/reddit/i, ['#fb923c', '#dc2626']],
  [/coinbase|kraken|bybit|okx|kucoin/i, ['#60a5fa', '#2563eb']], [/gov|bd\b|nid|bcs|ministry/i, ['#34d399', '#047857']],
];
const PALETTE = [['#60a5fa', '#7c3aed'], ['#f472b6', '#e11d48'], ['#34d399', '#0891b2'], ['#fbbf24', '#ea580c'], ['#a78bfa', '#4f46e5'], ['#2dd4bf', '#0284c7'], ['#fb7185', '#be185d'], ['#818cf8', '#1d4ed8']];

export function brandGradient(text) {
  const s = String(text || '?');
  for (const [re, g] of BRANDS) if (re.test(s)) return g;
  let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length];
}
export function brandBackground(text) {
  const [a, b] = brandGradient(text);
  return `linear-gradient(145deg, ${a}, ${b})`;
}

export const SEVEN_COLORS = [
  'linear-gradient(135deg,#2563eb,#06b6d4)', // 1. Sapphire Cyan
  'linear-gradient(135deg,#7c3aed,#c084fc)', // 2. Royal Violet
  'linear-gradient(135deg,#059669,#34d399)', // 3. Emerald Mint
  'linear-gradient(135deg,#ea580c,#fb923c)', // 4. Sunset Coral
  'linear-gradient(135deg,#db2777,#f472b6)', // 5. Rose Magenta
  'linear-gradient(135deg,#d97706,#fbbf24)', // 6. Amber Gold
  'linear-gradient(135deg,#0891b2,#2dd4bf)', // 7. Ocean Teal
];

export function sevenColor(index) {
  const i = Math.abs(Number(index) || 0) % SEVEN_COLORS.length;
  return SEVEN_COLORS[i];
}
