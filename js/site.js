// Site-aware sorting + issuer brand tiles (all local — no network request is made to fetch icons).

const GENERIC = new Set(['www', 'accounts', 'account', 'login', 'signin', 'auth', 'id', 'my', 'app', 'web', 'm', 'secure', 'sso', 'portal', 'console', 'dashboard', 'mail', 'drive', 'docs', 'co', 'com', 'org', 'net', 'gov', 'edu', 'bd', 'io', 'in', 'uk', 'app']);
// host keyword -> issuer words that mean the same service
const ALIASES = {
  google: ['google', 'gmail', 'youtube', 'gsuite'], gmail: ['google', 'gmail'], youtube: ['google', 'youtube'],
  microsoft: ['microsoft', 'outlook', 'azure', 'office', 'live'], live: ['microsoft', 'outlook'], office: ['microsoft'],
  microsoftonline: ['microsoft', 'azure', 'office'], outlook: ['microsoft', 'outlook'],
  amazon: ['amazon', 'aws'], amazonaws: ['aws', 'amazon'], aws: ['aws', 'amazon'],
  facebook: ['facebook', 'meta'], instagram: ['instagram', 'meta'], fb: ['facebook'],
  github: ['github'], binance: ['binance'], discord: ['discord'], telegram: ['telegram'], x: ['twitter', 'x'], twitter: ['twitter', 'x'],
};

export async function getActiveHost() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.url || !/^https?:/i.test(tab.url)) return '';
    return new URL(tab.url).hostname.toLowerCase();
  } catch { return ''; }
}

const compact = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9\u0980-\u09ff]/g, '');

export function hostTokens(host) {
  return String(host || '').split('.').filter((p) => p && !GENERIC.has(p) && p.length >= 2);
}

// 0 = no match, higher = better match
export function siteScore(account, host) {
  if (!host) return 0;
  const cleanHost = String(host || '').toLowerCase().replace(/^www\./, '').trim();
  let best = 0;
  const customDoms = String(account?.domains || '').toLowerCase().split(/[\s,;]+/).filter(Boolean);
  for (const d of customDoms) {
    const dc = d.replace(/^www\./, '').trim();
    if (!dc) continue;
    if (cleanHost === dc || cleanHost.endsWith('.' + dc)) best = Math.max(best, 5);
  }
  const tokens = hostTokens(host);
  if (!tokens.length) return best;
  const issuer = compact(account.issuer), name = compact(account.name);
  for (const tk of tokens) {
    const words = [tk, ...(ALIASES[tk] || [])];
    for (const w of words) {
      if (w.length < 2) continue;
      if (issuer && (issuer === w || issuer.startsWith(w) || (w.length >= 4 && issuer.includes(w)) || (issuer.length >= 4 && w.includes(issuer)))) best = Math.max(best, issuer === w ? 3 : 2);
      else if (name && w.length >= 4 && name.includes(w)) best = Math.max(best, 1);
    }
  }
  return best;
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
