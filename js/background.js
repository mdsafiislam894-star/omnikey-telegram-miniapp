// Unified Manifest V3 Service Worker (v4.7.0):
// 1. Site + Account-Aware Automatic 2FA Code Provider (GET_MATCHING_2FA + REMEMBER_LOGIN_USER)
// 2. Ariyan Temp Mail live sync, unread badge, OS notifications & GUARANTEED IN-PAGE FLOATING MAIL/OTP/LINK POPUP
// 3. Chrome Side Panel controller + Safi Application Assistant v38.0 handlers

import { safiHandlers } from '../safi/bg-safi.js';
import { generateCode, secondsLeft } from './otp.js';
import { parseOtpauth } from './otp.js';
import { decodeMigration } from './migration.js';
import { addAccounts, emptyVault } from './store.js';
import { decodeQrFromBitmap } from './qr-decode.js';
import './guard-bg.js';
import { createDropKeyContextMenus } from '../dropkey/background.js'; // clipboard auto-clear (alarm + offscreen document)
import { updateGlobalMailBadge, applyGlobalBadge } from './badge-coordinator.js';
import { GOOGLE_CLIENT_ID, SCOPES } from './config.js';
import {
  refreshWithPermanentToken,
  loadBgDriveSession,
  loadOAuthClientSecret,
  loadOAuthRefreshToken,
  hasOAuthRefreshToken,
  resolveActiveClientId,
  clearAllBgAuthState,
  launchPkceCodeFlow,
} from './drive-core.js';

const DEFAULT_SERVER = 'https://omnikey-tempmail.omnikey-mdsafi.workers.dev';

function generateClientId() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return 'ext_' + Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function getStorage() {
  return new Promise((resolve) => {
    chrome.storage.local.get([
      'clientId', 'serverUrl', 'activeAddr', 'activeAddrId', 'recentAddrs',
      'autoCopy', 'notify', 'sound', 'prefDomain', 'lastSeenMsgId',
      'seenMsgIds', 'seenInitialized', 'unreadCount', 'authproVault', 'lastLoginUsers',
      'authproPinEnabled', 'localReadIds', 'readAtMap', 'autoCleanReadMails', 'vkSiteMailMap', 'authproSettings',
    ], (data) => resolve(data || {}));
  });
}

function setStorage(obj) {
  return new Promise((resolve) => chrome.storage.local.set(obj, () => resolve()));
}

function getRootDomain(hostname) {
  const h = String(hostname || '').toLowerCase().replace(/^www\./, '').trim();
  const parts = h.split('.').filter(Boolean);
  if (parts.length <= 2) return h;
  const tld2 = parts.slice(-2).join('.');
  if (/^(co|com|org|net|gov|edu|ac)\.[a-z]{2}$/.test(tld2) && parts.length >= 3) {
    return parts.slice(-3).join('.');
  }
  return tld2;
}

function extractFirstLink(mail) {
  const raw = mail?.links?.[0]?.url || mail?.links?.[0] || mail?.firstLink?.url || mail?.firstLink || '';
  if (typeof raw === 'string' && /^https?:\/\//i.test(raw)) return raw;
  const text = `${mail?.text || ''} ${mail?.preview || ''} ${mail?.html || ''}`;
  const m = text.match(/https?:\/\/[^\s"'<>)]{8,}/i);
  return m ? m[0].replace(/[.,;!?)]+$/, '') : '';
}

function extractOtpFallback(mail) {
  if (mail?.otp) return String(mail.otp).trim();
  const txt = `${mail?.subject || ''} ${mail?.preview || ''} ${mail?.text || ''}`;
  const m = txt.match(/(?:code|otp|pin|verification|verify|passcode|কোড)[^\d]{0,20}(\d{4,8})\b/i)
    || txt.match(/\b(\d{6})\b/);
  return m ? m[1] : '';
}

function parseMsgTimestamp(mail) {
  const v = mail?.receivedAt || mail?.createdAt || mail?.date || mail?.timestamp || mail?.ts;
  if (!v) return 0;
  if (typeof v === 'number') return v > 1e12 ? v : v * 1000;
  const t = Date.parse(String(v));
  return Number.isFinite(t) ? t : 0;
}

let initPromise = null;
function runInit() {
  if (!initPromise) {
    initPromise = initExtension().finally(() => { initPromise = null; });
  }
  return initPromise;
}

async function initExtension() {
  if (chrome.sidePanel?.setPanelBehavior) {
    chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false }).catch(() => {});
  }

  let { clientId, serverUrl, autoCopy, notify, sound, prefDomain } = await getStorage();
  const updates = {};
  if (!clientId) { clientId = generateClientId(); updates.clientId = clientId; }
  if (!serverUrl) updates.serverUrl = DEFAULT_SERVER;
  if (autoCopy === undefined) updates.autoCopy = true;
  if (notify === undefined) updates.notify = true;
  if (sound === undefined) updates.sound = true;
  if (prefDomain === undefined) updates.prefDomain = -1;
  if (Object.keys(updates).length) await setStorage(updates);

  setupContextMenus();
  await applyGlobalBadge().catch(() => {});
  checkMailSync();
  keepGoogleSessionAlive();
}

let contextMenuSetupPromise = null;
function setupContextMenus() {
  if (!chrome.contextMenus) return Promise.resolve();
  if (contextMenuSetupPromise) return contextMenuSetupPromise;
  contextMenuSetupPromise = new Promise((resolve) => {
    chrome.contextMenus.removeAll(() => {
      try {
        chrome.contextMenus.create({ id: 'tm_paste', title: '📧 Paste Temp Mail Address', contexts: ['editable'] }, () => void chrome.runtime.lastError);
        chrome.contextMenus.create({ id: 'tm_copy', title: '📋 Copy Temp Mail Address', contexts: ['all'] }, () => void chrome.runtime.lastError);
        chrome.contextMenus.create({ id: 'tm_new', title: '⚡ Generate New Temp Mail', contexts: ['all'] }, () => void chrome.runtime.lastError);
        createDropKeyContextMenus();
      } catch {}
      resolve();
    });
  }).finally(() => { contextMenuSetupPromise = null; });
  return contextMenuSetupPromise;
}

function updateContextMenuTitle(addr) {
  if (!addr || !chrome.contextMenus) return;
  chrome.contextMenus.update('tm_paste', { title: `📧 Paste Temp Mail (${addr})` }, () => {
    if (chrome.runtime.lastError) {}
  });
}

function notifyUser(title, message, id = '') {
  try {
    chrome.notifications.create(id || `msg_${Date.now()}`, {
      type: 'basic',
      iconUrl: chrome.runtime.getURL('icons/icon-128.png'),
      title,
      message: String(message || '').slice(0, 200),
      priority: 2,
    });
  } catch {}
}

// Guaranteed floating in-page notification card on active browser tab (with auto-inject fallback!)
async function broadcastMailPopupToActiveTab(mail) {
  if (!chrome.tabs?.query || !mail) return;
  try {
    let tabs = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    let tab = tabs?.find((t) => t?.id && /^https?:/i.test(t.url || ''));
    if (!tab) {
      tabs = await chrome.tabs.query({ active: true });
      tab = tabs?.find((t) => t?.id && /^https?:/i.test(t.url || ''));
    }
    if (!tab?.id) return;

    const payload = {
      type: 'NEW_MAIL_POPUP',
      mail: {
        id: mail.id || `m_${Date.now()}`,
        sender: mail.service?.name || mail.from || 'Temp Mail',
        subject: mail.subject || '(কোনো বিষয় নেই)',
        to: mail.to || '',
        otp: extractOtpFallback(mail),
        link: extractFirstLink(mail),
      },
    };

    try {
      await chrome.tabs.sendMessage(tab.id, payload);
    } catch {
      // Tab was already open before extension reload — inject content.js on the fly and retry!
      if (chrome.scripting?.executeScript) {
        try {
          await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['js/content.js'] });
          await new Promise((r) => setTimeout(r, 120));
          await chrome.tabs.sendMessage(tab.id, payload);
        } catch {}
      }
    }
  } catch {}
}

// Turbo 3-second Watch Mode for 3 minutes whenever user generates/fills/copies an email
let turboTimer = null;
let turboUntil = 0;
let lastSyncAt = 0;

function startTurboWatch(ms = 300000) {
  turboUntil = Math.max(turboUntil, Date.now() + ms);
  if (!turboTimer) {
    turboTimer = setInterval(() => {
      if (Date.now() > turboUntil) {
        clearInterval(turboTimer);
        turboTimer = null;
        return;
      }
      checkMailSync();
    }, 2000);
  }
  checkMailSync(true);
}

async function enrichMailIfNeeded(server, clientId, mail) {
  if (!mail?.id) return mail;
  const hasOtp = !!extractOtpFallback(mail);
  const hasLink = !!extractFirstLink(mail);
  if (hasOtp || hasLink) return mail;
  try {
    const r = await fetch(`${server}/api/messages/${encodeURIComponent(mail.id)}?_t=${Date.now()}`, {
      cache: 'no-store',
      headers: { 'x-ext-id': clientId },
    });
    if (!r.ok) return mail;
    const d = await r.json();
    return { ...mail, ...(d.message || d || {}) };
  } catch {
    return mail;
  }
}

async function checkMailSync(force = false) {
  const now = Date.now();
  if (!force && now - lastSyncAt < 1500) return;
  lastSyncAt = now;

  const st = await getStorage();
  const server = (st.serverUrl || DEFAULT_SERVER).replace(/\/+$/, '');
  if (!st.clientId) return;

  try {
    const res = await fetch(`${server}/api/messages?limit=20&_t=${Date.now()}`, { cache: 'no-store', headers: { 'x-ext-id': st.clientId } });
    if (!res.ok) return;
    const data = await res.json();
    const readSet = new Set(Array.isArray(st.localReadIds) ? st.localReadIds : []);
    const messages = (data.messages || []).map((m) => (readSet.has(m.id) ? { ...m, read: true } : m));
    const unread = messages.filter((m) => !m.read).length;

    await updateGlobalMailBadge(unread);
    await setStorage({ unreadCount: unread });

    // 24-hour Auto-Clean for already-read messages when enabled
    if (st.autoCleanReadMails && messages.length > 0) {
      const readAtMap = { ...(st.readAtMap || {}) };
      let mapChanged = false;
      const toDelete = [];
      for (const m of messages) {
        if (m.read) {
          if (!readAtMap[m.id]) { readAtMap[m.id] = now; mapChanged = true; }
          else if (now - readAtMap[m.id] >= 24 * 3600 * 1000 && toDelete.length < 5) toDelete.push(m.id);
        }
      }
      if (toDelete.length) {
        for (const id of toDelete) {
          try {
            await fetch(`${server}/api/messages/${encodeURIComponent(id)}`, { method: 'DELETE', headers: { 'x-ext-id': st.clientId } });
            delete readAtMap[id];
            mapChanged = true;
          } catch {}
        }
      }
      if (mapChanged) await setStorage({ readAtMap });
    }

    if (messages.length > 0) {
      let seenIds = Array.isArray(st.seenMsgIds) ? st.seenMsgIds : [];
      let freshMsgs = [];
      if (!st.seenInitialized) {
        // Still pop up any brand-new unread message arrived in the last 90 seconds!
        freshMsgs = messages.filter((m) => {
          if (m.read) return false;
          const ts = parseMsgTimestamp(m);
          return ts > 0 && (now - ts) <= 90000;
        });
        seenIds = messages.map((m) => m.id);
        await setStorage({ seenMsgIds: seenIds, seenInitialized: true, lastSeenMsgId: messages[0]?.id || '' });
      } else {
        freshMsgs = messages.filter((m) => !seenIds.includes(m.id) && !m.read);
        if (freshMsgs.length > 0) {
          const updatedSeen = Array.from(new Set([...freshMsgs.map((m) => m.id), ...seenIds])).slice(0, 100);
          await setStorage({ seenMsgIds: updatedSeen, lastSeenMsgId: messages[0].id });
        }
      }

      if (freshMsgs.length > 0) {
        for (const rawMsg of freshMsgs.slice(0, 2)) {
          const newest = await enrichMailIfNeeded(server, st.clientId, rawMsg);
          await broadcastMailPopupToActiveTab(newest);
          if (st.notify) {
            const serviceName = newest.service?.name || newest.from || 'Temp Mail';
            const otp = extractOtpFallback(newest);
            if (otp) {
              notifyUser(`🔑 OTP Code: ${otp} (${serviceName})`, `${newest.subject || 'Verification code'} • ${newest.to}`, `msg_${newest.id}`);
            } else {
              notifyUser(`📩 ${serviceName}`, `${newest.subject || '(No subject)'} • ${newest.to}`, `msg_${newest.id}`);
            }
          }
        }
      }
    }
  } catch {}
}

// Smart site + account-aware 2FA matching for automatic OTP filling on webpages
const DOMAIN_ALIASES = {
  google: ['google', 'gmail', 'youtube', 'accounts.google'],
  github: ['github'],
  facebook: ['facebook', 'fb', 'meta'],
  binance: ['binance'],
  aws: ['amazon', 'aws', 'signin.aws'],
  microsoft: ['microsoft', 'live', 'outlook', 'office', 'azure'],
  discord: ['discord'],
  cloudflare: ['cloudflare'],
  instagram: ['instagram'],
  x: ['twitter', 'x.com'],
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
};

async function rememberLoginUser(hostname, user) {
  const cleanUser = String(user || '').trim().toLowerCase();
  if (!hostname || cleanUser.length < 3 || cleanUser.length > 120) return;
  const root = getRootDomain(hostname);
  const st = await getStorage();
  const map = { ...(st.lastLoginUsers || {}) };
  map[root] = { user: cleanUser, ts: Date.now() };
  // Prune entries older than 30 minutes
  const cutoff = Date.now() - 30 * 60 * 1000;
  for (const k of Object.keys(map)) {
    if (!map[k]?.ts || map[k].ts < cutoff) delete map[k];
  }
  await setStorage({ lastLoginUsers: map });
}

function userMatchTier(userHint, account, core) {
  const u = String(userHint || '').toLowerCase().trim();
  if (!u || u.length < 3) return 0;
  const hay = `${account.issuer || ''} ${account.name || ''} ${account.note || ''}`.toLowerCase();
  // Tier 3: Exact full email / handle match
  if (hay.includes(u)) return 3;

  // Tier 2: Exact local-part before '@' match (e.g., mdsafiislam896@gmail.com -> mdsafiislam896)
  const local = u.includes('@') ? u.split('@')[0] : u;
  if (local.length >= 4) {
    const escaped = local.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`).test(hay)) return 2;
  }

  // Tier 1: Weak prefix token match (NEVER counts as exactAccount)
  const baseToken = local.split(/[-_.\s]+/).filter((t) => t.length >= 5 && t !== core)[0];
  if (baseToken && hay.includes(baseToken)) return 1;

  return 0;
}

async function isAuthProLocked(st) {
  if (!st?.authproPinEnabled) return false;
  try {
    const ram = await chrome.storage.session?.get?.(['authproUnlocked']);
    return !ram?.authproUnlocked;
  } catch {
    return true;
  }
}

async function getMatching2FA(hostname, pageHint = '', rememberedUser = '') {
  const st = await getStorage();
  if (await isAuthProLocked(st)) return { locked: true, matches: [] };
  const accounts = st.authproVault?.accounts || [];
  if (!accounts.length || !hostname) return { locked: false, matches: [] };

  const host = String(hostname).toLowerCase().replace(/^www\./, '');
  const root = getRootDomain(host);
  const parts = host.split('.').filter((p) => p.length > 1 && !['com', 'org', 'net', 'io', 'co', 'gov', 'bd', 'app', 'ai', 'tech', 'accounts', 'login', 'auth', 'signin', 'sso', 'id', 'myaccount'].includes(p));
  const core = parts[parts.length - 1] || host.split('.')[0];
  const hintLower = String(pageHint || '').toLowerCase();

  // Merge remembered user from Step 1 (either passed from sessionStorage or saved per root domain in storage)
  const storedEntry = st.lastLoginUsers?.[root];
  const storedUser = (storedEntry && (Date.now() - storedEntry.ts) <= 20 * 60 * 1000) ? storedEntry.user : '';
  const activeUser = String(rememberedUser || storedUser || '').trim().toLowerCase();

  const matches = [];
  for (const a of accounts) {
    if (a.type === 'hotp') continue;
    const hay = `${a.issuer || ''} ${a.name || ''} ${a.group || ''} ${a.note || ''}`.toLowerCase();
    let score = 0;

    const customDomains = String(a.domains || '').toLowerCase().split(/[\s,;]+/).filter(Boolean);
    if (customDomains.some((d) => host === d || host.endsWith('.' + d) || d.includes(root))) score += 25;
    if (core && core.length >= 2 && hay.includes(core)) score += 10;
    for (const [brand, aliases] of Object.entries(DOMAIN_ALIASES)) {
      if (aliases.some((al) => host.includes(al)) && (hay.includes(brand) || aliases.some((al) => hay.includes(al)))) {
        score += 12;
      }
    }
    if (score > 0) {
      let exactAccount = false;
      // Highest priority: exact match with active/visible/remembered login email/username
      if (activeUser) {
        const tier = userMatchTier(activeUser, a, core);
        if (tier === 3) { score += 60; exactAccount = true; }
        else if (tier === 2) { score += 40; exactAccount = true; }
        else if (tier === 1) { score += 10; }
      }
      // Direct full email or unique username visible on the 2FA page
      const accEmails = `${a.issuer || ''} ${a.name || ''} ${a.note || ''}`.toLowerCase().match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/g) || [];
      if (accEmails.some((em) => hintLower.includes(em))) {
        score += 55;
        exactAccount = true;
      } else {
        const accTokens = `${a.name || ''}`.toLowerCase().split(/[\s@._-]+/).filter((t) => t.length >= 5 && t !== core);
        if (accTokens.some((t) => hintLower.includes(t))) {
          score += 18;
        }
      }
      if (a.pinned) score += 4;

      try {
        const now = Date.now();
        const code = await generateCode(a, now);
        const left = secondsLeft(a.period || 30, now);
        matches.push({
          id: a.id,
          issuer: a.issuer || a.name || 'Account',
          name: a.issuer ? (a.name || '') : '',
          pinned: !!a.pinned,
          exactAccount,
          code,
          left,
          score,
        });
      } catch {}
    }
  }

  matches.sort((x, y) => y.score - x.score);
  const annotated = matches.slice(0, 6).map((m) => {
    const acc = accounts.find((x) => x.id === m.id);
    const customDoms = String(acc?.domains || '').toLowerCase().split(/[\s,;]+/).filter(Boolean);
    const domainLinked = customDoms.some((d) => host === d || host.endsWith('.' + d) || d === root);
    return { ...m, domainLinked };
  });
  return { locked: false, autoSubmit2fa: Boolean(st.authproSettings?.autoSubmit2fa), matches: annotated };
}

async function createRandomAddressOnServer(st, domainChoice = 'random') {
  const server = (st.serverUrl || DEFAULT_SERVER).replace(/\/+$/, '');
  const dom = domainChoice && typeof domainChoice === 'string' ? domainChoice.trim() : 'random';
  const res = await fetch(`${server}/api/addresses`, {
    method: 'POST',
    headers: { 'x-ext-id': st.clientId, 'Content-Type': 'application/json' },
    body: JSON.stringify({ domain: dom || 'random' }),
  });
  if (!res.ok) throw new Error('Failed to create email');
  const d = await res.json();
  const activeAddr = d.address.addr;
  const recent = [activeAddr, ...(st.recentAddrs || []).filter((x) => x !== activeAddr)].slice(0, 8);
  await setStorage({ activeAddr, activeAddrId: d.address.id, recentAddrs: recent });
  updateContextMenuTitle(activeAddr);
  return activeAddr;
}

chrome.contextMenus?.onClicked.addListener(async (info, tab) => {
  if (!String(info.menuItemId || '').startsWith('tm_')) return;
  const st = await getStorage();
  let activeAddr = st.activeAddr;

  if (info.menuItemId === 'tm_new' || !activeAddr) {
    try {
      activeAddr = await createRandomAddressOnServer(st);
      if (info.menuItemId === 'tm_new') notifyUser('✨ New Temp Mail Created', activeAddr);
    } catch {}
  }

  if (info.menuItemId === 'tm_paste' || (info.menuItemId === 'tm_new' && info.editable)) {
    startTurboWatch();
    if (tab?.id && activeAddr) {
      chrome.tabs.sendMessage(tab.id, { type: 'AUTOFILL_TEMP_MAIL', addr: activeAddr }).catch(() => {
        chrome.scripting.executeScript({
          target: { tabId: tab.id },
          args: [activeAddr],
          func: (addrToFill) => {
            const el = document.activeElement;
            if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) {
              el.value = addrToFill;
              el.dispatchEvent(new Event('input', { bubbles: true }));
              el.dispatchEvent(new Event('change', { bubbles: true }));
            }
          },
        }).catch(() => {});
      });
    }
  } else if (info.menuItemId === 'tm_copy' && activeAddr) {
    startTurboWatch();
    notifyUser('✓ Temp Mail Address', activeAddr);
  }
});

async function keepGoogleSessionAlive() {
  try {
    if (!(await hasOAuthRefreshToken())) return;
    const sess = await loadBgDriveSession();
    // Refresh proactively whenever permanent refresh_token exists and token is missing or within 15 min of expiry
    if (!sess?.token || !sess.expiresAt || Date.now() >= sess.expiresAt - 15 * 60 * 1000) {
      const cid = await resolveActiveClientId(GOOGLE_CLIENT_ID);
      await refreshWithPermanentToken(cid);
    }
  } catch {}
}

chrome.alarms?.get?.('checkMailAlarm', (existing) => { if (!existing) chrome.alarms.create('checkMailAlarm', { periodInMinutes: 0.5 }); });
chrome.alarms?.get?.('omnikey_token_keepalive', (existing) => { if (!existing) chrome.alarms.create('omnikey_token_keepalive', { delayInMinutes: 1, periodInMinutes: 40 }); });
chrome.alarms?.onAlarm.addListener((alarm) => {
  if (alarm.name === 'checkMailAlarm') checkMailSync();
  else if (alarm.name === 'omnikey_token_keepalive') keepGoogleSessionAlive();
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.type && safiHandlers[msg.type]) {
    safiHandlers[msg.type](msg)
      .then((res) => sendResponse(res))
      .catch((err) => sendResponse({ ok: false, error: err?.message || String(err) }));
    return true;
  }

  if (msg?.type === 'REMEMBER_LOGIN_USER') {
    rememberLoginUser(msg.hostname, msg.user)
      .then(() => sendResponse({ ok: true }))
      .catch(() => sendResponse({ ok: false }));
    return true;
  }

  if (msg?.type === 'GET_MATCHING_2FA') {
    getMatching2FA(msg.hostname, msg.pageHint, msg.rememberedUser)
      .then((res) => sendResponse({ ok: true, locked: !!res.locked, autoSubmit2fa: !!res.autoSubmit2fa, matches: res.matches || [] }))
      .catch(() => sendResponse({ ok: false, locked: false, autoSubmit2fa: false, matches: [] }));
    return true;
  }

  if (msg?.type === 'GET_ALL_2FA_CODES') {
    (async () => {
      try {
        const st = await getStorage();
        if (await isAuthProLocked(st)) return sendResponse({ ok: true, locked: true, codes: [] });
        const accounts = st.authproVault?.accounts || [];
        const now = Date.now();
        const codes = [];
        for (const a of accounts) {
          if (a.type === 'hotp') continue;
          try {
            const code = await generateCode(a, now);
            const left = secondsLeft(a.period || 30, now);
            codes.push({
              id: a.id,
              issuer: a.issuer || '',
              name: a.name || '',
              domains: a.domains || '',
              code,
              left,
            });
          } catch {}
        }
        sendResponse({ ok: true, locked: false, codes });
      } catch {
        sendResponse({ ok: false, locked: false, codes: [] });
      }
    })();
    return true;
  }

  if (msg?.type === 'SAVE_SITE_TEMP_MAIL') {
    (async () => {
      try {
        const rootHost = getRootDomain(msg.hostname || '');
        const addr = String(msg.addr || '').trim();
        if (!rootHost || !addr) return sendResponse({ ok: false });
        const st = await getStorage();
        const map = { ...(st.vkSiteMailMap || {}) };
        map[rootHost] = { addr, updatedAt: Date.now() };
        await setStorage({ vkSiteMailMap: map });
        sendResponse({ ok: true });
      } catch {
        sendResponse({ ok: false });
      }
    })();
    return true;
  }

  if (msg?.type === 'GET_SITE_TEMP_MAIL') {
    (async () => {
      try {
        const rootHost = getRootDomain(msg.hostname || '');
        const st = await getStorage();
        const entry = rootHost ? st.vkSiteMailMap?.[rootHost] : null;
        sendResponse({ ok: true, addr: entry?.addr || '' });
      } catch {
        sendResponse({ ok: false, addr: '' });
      }
    })();
    return true;
  }

  if (msg?.type === 'OMNIKEY_REFRESH_GOOGLE_TOKEN') {
    (async () => {
      try {
        const cid = await resolveActiveClientId(GOOGLE_CLIENT_ID);
        const r = await refreshWithPermanentToken(cid);
        sendResponse(r?.access_token ? { ok: true, token: r.access_token, expiresIn: r.expires_in } : { ok: false, deadGrant: Boolean(r?.deadGrant) });
      } catch {
        sendResponse({ ok: false });
      }
    })();
    return true;
  }

  if (msg?.type === 'OMNIKEY_INTERACTIVE_PKCE_LOGIN') {
    (async () => {
      try {
        const secret = await loadOAuthClientSecret();
        if (!secret) return sendResponse({ ok: false, noSecret: true });
        const cid = await resolveActiveClientId(GOOGLE_CLIENT_ID);
        const r = await launchPkceCodeFlow(cid, secret, SCOPES, msg.loginHint || '');
        sendResponse({ ok: true, token: r.access_token, expiresIn: r.expires_in });
      } catch (e) {
        sendResponse({ ok: false, error: String(e?.message || e) });
      }
    })();
    return true;
  }

  if (msg?.type === 'OMNIKEY_UNIFIED_SIGN_OUT') {
    (async () => {
      try {
        if (!msg.skipRevoke) {
          const rt = await loadOAuthRefreshToken().catch(() => '');
          const sess = await loadBgDriveSession().catch(() => null);
          const tok = rt || (sess?.token && sess.token !== 'pending' ? sess.token : '');
          if (tok) {
            fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(tok)}`, { method: 'POST' }).catch(() => {});
          }
        }
        await clearAllBgAuthState();
        sendResponse({ ok: true });
      } catch {
        sendResponse({ ok: false });
      }
    })();
    return true;
  }

  if (msg?.type === 'PING_MAIL_NOW') {
    checkMailSync().then(() => sendResponse({ ok: true })).catch(() => sendResponse({ ok: false }));
    return true;
  }

  if (msg?.type === 'OPEN_SIDE_PANEL') {
    (async () => {
      try {
        const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
        const tab = tabs?.[0];
        if (tab && chrome.sidePanel?.open) {
          await chrome.sidePanel.open({ windowId: tab.windowId });
          sendResponse({ ok: true });
        } else {
          sendResponse({ ok: false, error: 'Side panel unsupported' });
        }
      } catch (e) {
        sendResponse({ ok: false, error: String(e?.message || e) });
      }
    })();
    return true;
  }
  if (msg?.type === 'SET_MAIL_BADGE') {
    Promise.all([
      updateGlobalMailBadge(msg.unread),
      setStorage({ unreadCount: Math.max(0, Number(msg.unread) || 0) }),
    ]).then(() => sendResponse({ ok: true })).catch(() => sendResponse({ ok: false }));
    return true;
  }
  if (msg?.type === 'REFRESH_BADGE') {
    checkMailSync(true).then(() => sendResponse({ ok: true })).catch(() => sendResponse({ ok: false }));
    return true;
  }
  if (msg?.type === 'ADDRESS_CHANGED') {
    if (msg.addr) updateContextMenuTitle(msg.addr);
    startTurboWatch();
    sendResponse({ ok: true });
    return true;
  }
  if (msg?.type === 'START_TURBO_WATCH') {
    startTurboWatch();
    sendResponse({ ok: true });
    return true;
  }
  if (msg?.type === 'CLIENT_ID_UPDATED') {
    setStorage({ seenMsgIds: [], seenInitialized: false }).then(() => startTurboWatch(60000));
    sendResponse({ ok: true });
    return true;
  }
  if (msg?.type === 'GENERATE_NEW_ADDR') {
    getStorage()
      .then((st) => createRandomAddressOnServer(st, msg.domain || 'random'))
      .then((addr) => {
        startTurboWatch();
        notifyUser('✨ New Temp Mail Created', addr);
        sendResponse({ ok: true, addr });
      })
      .catch((err) => sendResponse({ ok: false, error: err.message }));
    return true;
  }
  if (msg?.type === 'QUICK_VERIFY_LINK' && /^https?:\/\//i.test(msg.link || '')) {
    (async () => {
      try {
        const bgTab = await chrome.tabs.create({ url: msg.link, active: false });
        const tabId = bgTab?.id;
        if (!tabId) return sendResponse({ ok: false });
        let done = false;
        const finish = (ok) => {
          if (done) return;
          done = true;
          chrome.tabs.onUpdated.removeListener(onUpd);
          if (tabId) setTimeout(() => chrome.tabs.remove(tabId).catch(() => {}), 1400);
          sendResponse({ ok });
        };
        const onUpd = (id, info) => {
          if (id === tabId && info.status === 'complete') finish(true);
        };
        chrome.tabs.onUpdated.addListener(onUpd);
        setTimeout(() => finish(true), 12000);
      } catch {
        sendResponse({ ok: false });
      }
    })();
    return true;
  }
  if (msg?.type === 'LINK_2FA_DOMAIN' && msg.id && msg.hostname) {
    (async () => {
      try {
        const st = await getStorage();
        const curVault = st.authproVault && Array.isArray(st.authproVault.accounts) ? st.authproVault : emptyVault();
        const acc = curVault.accounts.find((a) => a.id === msg.id);
        if (!acc) return sendResponse({ ok: false });
        const hostClean = String(msg.hostname || '').toLowerCase().replace(/^www\./, '').trim();
        const existing = String(acc.domains || '').split(/[\s,;]+/).map((s) => s.trim().toLowerCase()).filter(Boolean);
        if (hostClean && !existing.includes(hostClean)) {
          existing.push(hostClean);
          acc.domains = existing.join(', ');
          acc.updatedAt = Date.now();
          curVault.updatedAt = Date.now();
          await setStorage({ authproVault: curVault });
          chrome.runtime.sendMessage({ type: 'VK_VAULT_UPDATED_FROM_BG' }).catch?.(() => {});
        }
        sendResponse({ ok: true, domains: acc.domains });
      } catch {
        sendResponse({ ok: false });
      }
    })();
    return true;
  }
  if (msg?.type === 'OPEN_DASHBOARD') {
    getStorage().then((st) => {
      const server = (st.serverUrl || DEFAULT_SERVER).replace(/\/+$/, '');
      chrome.tabs.create({ url: `${server}/app` });
      sendResponse({ ok: true });
    });
    return true;
  }
  if (msg?.type === 'SHOW_DESKTOP_NOTIFICATION') {
    notifyUser(msg.title || '📩 Temp Mail', msg.message || '', msg.id || '');
    sendResponse({ ok: true });
    return true;
  }
  if (msg?.type === 'BROADCAST_MAIL_POPUP' && msg.mail) {
    broadcastMailPopupToActiveTab(msg.mail).then(() => sendResponse({ ok: true }));
    return true;
  }
  if (msg?.type === 'VK_QR_SNIP_CAPTURE') {
    (async () => {
      try {
        const winId = sender?.tab?.windowId ?? null;
        const dataUrl = await new Promise((resolve, reject) => {
          chrome.tabs.captureVisibleTab(winId, { format: 'png' }, (url) => {
            if (chrome.runtime.lastError || !url) {
              return reject(new Error(chrome.runtime.lastError?.message || 'ট্যাব স্ক্রিন ক্যাপচার ব্যর্থ হয়েছে'));
            }
            resolve(url);
          });
        });
        const blob = await (await fetch(dataUrl)).blob();
        const bmp = await createImageBitmap(blob);
        let texts = [];
        try {
          texts = await decodeQrFromBitmap(bmp, msg.rect || null);
        } finally {
          bmp.close?.();
        }
        if (!texts.length) {
          return sendResponse({ ok: false, error: 'নির্বাচিত জায়গায় কোনো QR কোড পাওয়া যায়নি' });
        }
        const parsed = [];
        for (const txt of texts) {
          const clean = String(txt || '').trim();
          if (!clean) continue;
          if (/^otpauth-migration:\/\//i.test(clean)) {
            try { parsed.push(...decodeMigration(clean)); } catch {}
          } else if (/^otpauth:\/\//i.test(clean)) {
            try { parsed.push(parseOtpauth(clean)); } catch {}
          }
        }
        if (!parsed.length) {
          return sendResponse({ ok: false, error: 'QR পাওয়া গেছে, কিন্তু এটি বৈধ 2FA কোড নয়' });
        }
        const st = await chrome.storage.local.get(['authproVault']);
        const curVault = st.authproVault && Array.isArray(st.authproVault.accounts)
          ? st.authproVault
          : emptyVault();
        const res = addAccounts(curVault, parsed);
        curVault.updatedAt = Date.now();
        await setStorage({ authproVault: curVault });
        const labels = parsed.map((a) => a.issuer || a.name || '2FA');
        if (res.added > 0) {
          chrome.runtime.sendMessage({ type: 'VK_VAULT_UPDATED_FROM_BG', added: res.added }).catch?.(() => {});
        }
        sendResponse({ ok: true, added: res.added, duplicate: res.skipped, labels });
      } catch (err) {
        sendResponse({ ok: false, error: String(err?.message || err || 'QR স্ক্যান ব্যর্থ') });
      }
    })();
    return true;
  }
});

chrome.commands?.onCommand?.addListener?.(async (command) => {
  if (command !== 'fill-2fa') return;
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.id) chrome.tabs.sendMessage(tab.id, { type: 'SHORTCUT_FILL_2FA' }).catch(() => {});
  } catch {}
});

chrome.notifications?.onClicked.addListener((id) => {
  if (!/^job:/.test(id || '')) chrome.action.openPopup?.().catch(() => {});
});

chrome.runtime.onInstalled.addListener(() => runInit());
chrome.runtime.onStartup.addListener(() => runInit());
runInit();
