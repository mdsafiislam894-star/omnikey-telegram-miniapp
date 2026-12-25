// Ariyan Temp Mail — Full Live Masked Inbox + Full-Screen Faithful Original Email Reader
// Connects natively to https://temp-mail-pks1.onrender.com (x-ext-id + SSE + REST API)

import { TEMP_MAIL_CONFIG } from './config.js';
import { esc, toast, copyText, openModal, confirmDialog, qrSvg } from './ui.js';
import { autofillEmailInActiveTab, autofillOtpInActiveTab, autofillSignupComboInActiveTab } from './autofill.js';
import { genPassword } from './passgen.js';
import { ic } from './icons.js';
import { sevenColor } from './site.js';
import { decodeQrFromImageData } from './qr-decode.js';

const DEFAULT_SERVER = TEMP_MAIL_CONFIG.serverUrl || 'https://omnikey-tempmail.omnikey-mdsafi.workers.dev';

const BRANDS = [
  { match: /daraz/i, name: 'Daraz', bg: '#f97316', initial: 'D' },
  { match: /figma/i, name: 'Figma', bg: '#6366f1', initial: 'F' },
  { match: /cloudflare/i, name: 'Cloudflare', bg: '#f59e0b', initial: 'C' },
  { match: /anthropic|claude/i, name: 'Anthropic', bg: '#7c3aed', initial: 'A' },
  { match: /google|gmail/i, name: 'Google', bg: '#ea4335', initial: 'G' },
  { match: /github/i, name: 'GitHub', bg: '#24292e', initial: 'G' },
  { match: /discord/i, name: 'Discord', bg: '#5865f2', initial: 'D' },
  { match: /telegram/i, name: 'Telegram', bg: '#229ed9', initial: 'T' },
  { match: /openai|chatgpt/i, name: 'OpenAI', bg: '#10a37f', initial: 'AI' },
  { match: /netflix/i, name: 'Netflix', bg: '#e50914', initial: 'N' },
];

function detectBrand(from, subject, service) {
  const raw = `${service?.name || ''} ${from || ''} ${subject || ''}`.toLowerCase();
  for (const b of BRANDS) if (b.match.test(raw)) return b;
  const clean = (from || 'Mail').replace(/^[^a-zA-Z0-9]+/, '');
  const initial = clean.charAt(0).toUpperCase() || 'M';
  let hash = 0;
  for (let i = 0; i < clean.length; i++) hash = (hash * 31 + clean.charCodeAt(i)) & 0xffffff;
  return {
    name: from ? from.split('<')[0].replace(/"/g, '').trim() || from : 'Sender',
    bg: `hsl(${Math.abs(hash) % 360}, 62%, 44%)`,
    initial,
  };
}

function toBn(n) {
  return String(n).replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[d]);
}

function formatBengaliTime(ts) {
  if (!ts) return '';
  const diff = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diff < 30) return 'এইমাত্র';
  if (diff < 60) return `${toBn(diff)} সেকেন্ড আগে`;
  const m = Math.floor(diff / 60);
  if (m < 60) return `${toBn(m)} মিনিট আগে`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${toBn(h)} ঘণ্টা আগে`;
  const d = Math.floor(h / 24);
  if (d === 1) return 'গতকাল';
  if (d < 7) return `${toBn(d)} দিন আগে`;
  const dt = new Date(ts);
  return `${dt.getDate()}/${dt.getMonth() + 1}`;
}

function pickLink(msg) {
  if (msg?.actionLink?.url) return msg.actionLink.url;
  const l = msg?.links?.[0] || msg?.linkList?.[0] || msg?.firstLink || null;
  if (!l) return '';
  return typeof l === 'string' ? l : l.url || '';
}

function formatExpiryShort(msg) {
  const exp = Number(msg?.expiresAt || 0);
  if (exp > 0) {
    const left = Math.ceil((exp - Date.now()) / 60000);
    if (left <= 0) return 'মেয়াদ শেষ';
    if (left <= 180) return `⏱ ${toBn(left)}m`;
  }
  const m = Number(msg?.meta?.expiryMinutes || 0);
  return m > 0 ? `⏱ ${toBn(m)}m` : '';
}

function formatMetaSummary(msg) {
  const meta = msg?.meta;
  if (!meta || typeof meta !== 'object') return '';
  const parts = [];
  if (meta.account) parts.push(`👤 ${meta.account}`);
  if (meta.location) parts.push(`📍 ${meta.location}`);
  if (meta.device) parts.push(`📱 ${meta.device}`);
  if (meta.orderId) parts.push(`#${meta.orderId}`);
  if (meta.amount) parts.push(meta.amount);
  return parts.join(' · ');
}

function authBadgeHtml(status) {
  if (status === 'verified') return ' <span title="Verified Sender (SPF/DKIM/DMARC)" style="color:var(--ok);font-weight:700">✓</span>';
  if (status === 'spoof') return ' <span title="Spoof Warning: Auth Failed!" style="color:var(--danger);font-weight:700">🚨</span>';
  if (status === 'warn') return ' <span title="Sender Auth Warning" style="color:#d97706">⚠️</span>';
  return '';
}

function getExtStorage(keys) {
  if (globalThis.chrome?.storage?.local) {
    return new Promise((res) => chrome.storage.local.get(keys, (d) => res(d || {})));
  }
  const out = {};
  for (const k of keys) {
    try { out[k] = JSON.parse(localStorage.getItem('tm_' + k)); } catch {}
  }
  return Promise.resolve(out);
}

function setExtStorage(obj) {
  if (globalThis.chrome?.storage?.local) {
    return new Promise((res) => chrome.storage.local.set(obj, () => res()));
  }
  try {
    const safe = { ...obj };
    if ('inboxCache' in safe) delete safe.inboxCache;
    for (const [k, v] of Object.entries(safe)) localStorage.setItem('tm_' + k, JSON.stringify(v));
  } catch {}
  return Promise.resolve();
}

function openUrl(url) {
  if (!/^https?:\/\//i.test(url || '')) return;
  if (globalThis.chrome?.tabs?.create) chrome.tabs.create({ url });
  else window.open(url, '_blank');
}

// Faithful original email HTML builder (styles, layout, images preserved; scripts stripped)
function buildEmailDoc(rawHtml) {
  const doc = new DOMParser().parseFromString(String(rawHtml || ''), 'text/html');
  doc.querySelectorAll('script, iframe, object, embed, base, meta, form, noscript, frame, frameset').forEach((n) => n.remove());
  doc.querySelectorAll('link').forEach((n) => { if (!/stylesheet/i.test(n.getAttribute('rel') || '')) n.remove(); });
  doc.querySelectorAll('*').forEach((n) => {
    Array.from(n.attributes).forEach((a) => {
      if (/^on/i.test(a.name) || /^\s*(javascript|vbscript):/i.test(a.value)) n.removeAttribute(a.name);
    });
  });
  doc.querySelectorAll('img').forEach((im) => im.setAttribute('referrerpolicy', 'no-referrer'));
  doc.querySelectorAll('a[href]').forEach((a) => { a.setAttribute('target', '_blank'); a.setAttribute('rel', 'noopener noreferrer'); });
  const heads = Array.from(doc.head ? doc.head.querySelectorAll('style, link') : []).map((n) => n.outerHTML).join('');
  const inBody = Array.from(doc.body.querySelectorAll('style')).map((st) => st.outerHTML).join('');
  doc.body.querySelectorAll('style').forEach((n) => n.remove());
  const bodyStyle = doc.body.getAttribute('style') || '';
  const bg = doc.body.getAttribute('bgcolor');
  const color = doc.body.getAttribute('text');
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="color-scheme" content="light"><style>html,body{margin:0;padding:0;background:#ffffff;color:#111827;height:auto !important;overflow:visible !important}body{padding:12px;font:14px/1.6 -apple-system,BlinkMacSystemFont,'Segoe UI','Noto Sans Bengali',system-ui,sans-serif;word-break:break-word;overflow-wrap:anywhere}img{max-width:100%;height:auto}a{cursor:pointer}</style>${heads}${inBody}</head><body style="${esc(bodyStyle)}${bg ? ';background:' + esc(bg) : ''}${color ? ';color:' + esc(color) : ''}">${doc.body.innerHTML}</body></html>`;
}

// Normalise whatever shape the server returns ({message:{}} or flat; html/body/textBody variants)
function normalizeFull(res, fallback) {
  const raw = (res && (res.message || res.mail || res.data)) || res || {};
  const html = raw.html || raw.htmlBody || raw.html_body || raw.bodyHtml || (/<\w+[^>]*>/.test(raw.body || '') ? raw.body : '') || '';
  const text = raw.text || raw.textBody || raw.text_body || raw.plain || (!/<\w+[^>]*>/.test(raw.body || '') ? raw.body : '') || '';
  return { ...(fallback || {}), ...raw, html, text };
}

function extractOtpFromText(msg) {
  const t = `${msg.subject || ''} ${msg.text || ''} ${msg.preview || ''}`;
  const m = t.match(/(?:code|otp|pin|verification|কোড)[^0-9]{0,24}(\d{4,8})/i) || t.match(/\b(\d{6})\b/);
  return m ? m[1] : '';
}

// Compute crisp responsive font size so the FULL email is big & never cut off
function addrFontSize(addr) {
  const len = (addr || '').length;
  if (len <= 22) return '17.5px';
  if (len <= 27) return '16px';
  if (len <= 32) return '14.5px';
  return '13.5px';
}

export function createTempMailController(container) {
  const state = {
    clientId: '',
    serverUrl: DEFAULT_SERVER,
    activeAddr: '',
    activeAddrId: '',
    addresses: [],
    recentAddrs: [],
    domains: [...(TEMP_MAIL_CONFIG.customDomains || ['safix.tech', 'mdsafiislam.tech'])],
    prefDomain: -1,
    messages: [],
    autoCopy: true,
    notify: true,
    sound: true,
    autoCleanReadMails: false,
    sseToken: '',
    evtSource: null,
    pollTimer: null,
    moreOpen: false,
    searchOpen: false,
    filter: 'all',
    searchQuery: '',
    localReadIds: [],
    liveState: 'connecting',
    lastEventTs: 0,
    initialized: false,
  };

  let active = false;
  let audioCtx = null;

  function playChime() {
    if (!state.sound) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!audioCtx) audioCtx = new AC();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      const now = audioCtx.currentTime;
      const o = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(660, now);
      o.frequency.exponentialRampToValueAtTime(990, now + 0.14);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.16, now + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
      o.connect(g); g.connect(audioCtx.destination);
      o.start(now); o.stop(now + 0.28);
    } catch {}
  }

  async function api(path, options = {}) {
    const base = (state.serverUrl || DEFAULT_SERVER).replace(/\/+$/, '');
    const url = `${base}${path.startsWith('/') ? path : '/' + path}`;
    const headers = { 'Content-Type': 'application/json', 'x-ext-id': state.clientId, ...(options.headers || {}) };
    const res = await fetch(url, { cache: 'no-store', ...options, headers });
    if (!res.ok) {
      let errData = {};
      try { errData = await res.json(); } catch {}
      throw new Error(errData.error || `HTTP ${res.status}`);
    }
    return res.json();
  }

  function updateBadge() {
    const unread = state.messages.filter((m) => !m.read).length;
    chrome.runtime?.sendMessage?.({ type: 'SET_MAIL_BADGE', unread }).catch?.(() => {});
  }

  function markLocalRead(ids) {
    const add = (Array.isArray(ids) ? ids : [ids]).filter(Boolean);
    if (!add.length) return;
    state.localReadIds = Array.from(new Set([...add, ...(state.localReadIds || [])])).slice(0, 200);
    getExtStorage(['readAtMap']).then((d) => {
      const rm = { ...(d.readAtMap || {}) };
      const ts = Date.now();
      for (const id of add) if (!rm[id]) rm[id] = ts;
      setExtStorage({ localReadIds: state.localReadIds, readAtMap: rm });
    }).catch(() => setExtStorage({ localReadIds: state.localReadIds }));
  }

  let knownMsgIds = null;
  let fetching = null;
  let lastSig = '';
  let lastFetchAt = 0;
  const msgSig = (arr) => arr.map((m) => `${m.id}:${m.read ? 1 : 0}`).join('|');
  function fetchMessages(showFeedback = false) {
    if (fetching) return fetching;
    lastFetchAt = Date.now();
    fetching = doFetchMessages(showFeedback).finally(() => { fetching = null; });
    return fetching;
  }
  async function doFetchMessages(showFeedback = false) {
    try {
      const res = await api(`/api/messages?limit=60&_t=${Date.now()}`);
      const readSet = new Set(state.localReadIds || []);
      const incoming = (res.messages || []).map((m) => (readSet.has(m.id) ? { ...m, read: true } : m));
      if (knownMsgIds === null) {
        knownMsgIds = new Set(incoming.map((m) => m.id));
      } else {
        for (const m of [...incoming].reverse()) {
          if (!knownMsgIds.has(m.id)) {
            knownMsgIds.add(m.id);
            if (!m.read) handleIncomingNewMessage(m);
          }
        }
      }
      // keep fullCache fresh & drop entries for deleted mails
      const ids = new Set(incoming.map((m) => m.id));
      for (const k of Array.from(fullCache.keys())) if (!ids.has(k)) fullCache.delete(k);
      for (const m of incoming) {
        const ts = Date.parse(String(m.receivedAt || m.createdAt || m.date || '')) || 0;
        if (ts > (state.lastEventTs || 0)) state.lastEventTs = ts;
      }
      state.messages = incoming;
      const wasOffline = state.liveState !== 'live';
      if (wasOffline) state.liveState = 'live';
      const sig = msgSig(incoming);
      if (active && (wasOffline || sig !== lastSig || showFeedback)) render();
      lastSig = sig;
      updateBadge();
      prefetchTop(2);
      setExtStorage({ inboxCache: incoming.slice(0, 30).map((m) => ({ id: m.id, from: m.from, to: m.to, subject: m.subject, date: m.date, read: m.read, otp: m.otp, service: m.service, links: m.links, actionLink: m.actionLink, category: m.category, expiresAt: m.expiresAt, authStatus: m.authStatus, meta: m.meta })) });
      if (showFeedback) toast('ইনবক্স আপডেট হয়েছে ✅');
    } catch {
      if (showFeedback) toast('ইনবক্স লোড করা যায়নি');
    }
  }

  let pendingOtp = null; // { otp, msgId, sender, ts }
  let copyHooksReady = false;
  let lastAutoOtpKey = '';

  async function attemptOtpCopy(otp, { auto = false, msgId = '', sender = 'Temp Mail', quietIfFail = false } = {}) {
    const code = String(otp || '').trim();
    if (!code) return false;
    const ok = await copyText(code, { auto });
    if (ok) {
      if (pendingOtp && pendingOtp.otp === code) pendingOtp = null;
      window.__omnikeyTg?.haptic?.('success');
      toast(`🔑 OTP কোড ${code} অটো-কপি হয়েছে ✓`, '', null, 4500);
      return true;
    }
    pendingOtp = { otp: code, msgId, sender, ts: Date.now() };
    armPendingOtpHooks();
    if (!quietIfFail) {
      toast(`🔑 নতুন OTP: ${code} — কপি করতে ট্যাপ করুন`, 'কপি', async () => {
        const clickedOk = await copyText(code);
        if (clickedOk) {
          if (pendingOtp?.otp === code) pendingOtp = null;
          window.__omnikeyTg?.haptic?.('success');
          toast(`🔑 OTP কোড ${code} কপি হয়েছে ✓`, '', null, 3500);
        } else {
          toast(`OTP ${code} কপি ব্যর্থ হয়েছে — আবার ট্যাপ করুন`);
        }
      }, 12000);
    }
    return false;
  }

  function armPendingOtpHooks() {
    if (copyHooksReady) return;
    copyHooksReady = true;
    let flushing = false;
    const flush = async (ev, fromGesture) => {
      if (flushing || !pendingOtp) return;
      if (Date.now() - pendingOtp.ts > 5 * 60 * 1000) {
        pendingOtp = null;
        return;
      }
      const target = ev?.target;
      if (fromGesture && target?.closest?.('[data-motp], #frCopyOtp, #frFillOtp, #frCopyLink, #tmCopyBtn, #tmFillBtn, #toast button')) {
        const btnCode = target.closest('[data-motp]')?.dataset?.motp;
        if (btnCode && btnCode === pendingOtp.otp) pendingOtp = null;
        return;
      }
      const item = pendingOtp;
      flushing = true;
      try {
        await attemptOtpCopy(item.otp, { auto: !fromGesture, msgId: item.msgId, sender: item.sender, quietIfFail: true });
      } finally {
        flushing = false;
      }
    };
    ['pointerup', 'touchend', 'click', 'keydown'].forEach((evt) => {
      window.addEventListener(evt, (e) => flush(e, true), { capture: true, passive: true });
    });
    ['focus', 'pageshow'].forEach((evt) => {
      window.addEventListener(evt, (e) => flush(e, false), { passive: true });
    });
    document.addEventListener('visibilitychange', (e) => {
      if (!document.hidden) flush(e, false);
    }, { passive: true });
    try {
      const twa = window.Telegram?.WebApp;
      twa?.onEvent?.('activated', () => flush(null, false));
      twa?.onEvent?.('viewportChanged', () => flush(null, false));
    } catch {}
  }

  async function handleIncomingNewMessage(msg) {
    if (!msg) return;
    const msgKey = String(msg.id || `${msg.subject || ''}:${msg.date || ''}`);
    if (!state.messages.some((m) => m.id === msg.id)) {
      state.messages.unshift(msg);
      lastSig = msgSig(state.messages);
      if (active) render();
      updateBadge();
    }
    if (knownMsgIds && msg.id) knownMsgIds.add(msg.id);
    playChime();
    chrome.runtime?.sendMessage?.({ type: 'BROADCAST_MAIL_POPUP', mail: { id: msg.id, sender: msg.service?.name || msg.from || 'Temp Mail', subject: msg.subject || '(কোনো বিষয় নেই)', otp: msg.otp || '', link: pickLink(msg) } }).catch?.(() => {});

    let resolvedOtp = String(msg.otp || '').trim();
    if (!resolvedOtp && msg.id) {
      try {
        const full = await loadFull(msg.id);
        if (full?.otp) {
          resolvedOtp = String(full.otp).trim();
          const idx = state.messages.findIndex((m) => m.id === msg.id);
          if (idx >= 0 && !state.messages[idx].otp) {
            state.messages[idx] = { ...state.messages[idx], otp: resolvedOtp };
            if (active) render();
          }
        }
      } catch {}
    } else if (msg.id) {
      loadFull(msg.id).catch(() => {});
    }

    if (resolvedOtp && state.autoCopy) {
      const dedup = `${msgKey}:${resolvedOtp}`;
      if (lastAutoOtpKey === dedup) return;
      lastAutoOtpKey = dedup;
      await attemptOtpCopy(resolvedOtp, { auto: true, msgId: msg.id || '', sender: msg.service?.name || msg.from || 'Temp Mail' });
    } else {
      toast(`📩 নতুন মেইল: ${msg.service?.name || msg.from || 'Temp Mail'}`);
    }
  }

  let sseRetry = 0;
  function connectSSE() {
    if (!active || !state.sseToken) return;
    if (state.evtSource) { try { state.evtSource.close(); } catch {} state.evtSource = null; }
    const base = (state.serverUrl || DEFAULT_SERVER).replace(/\/+$/, '');
    try {
      const sinceQ = state.lastEventTs ? `&since=${encodeURIComponent(String(state.lastEventTs))}` : '';
      const es = new EventSource(`${base}/api/events?token=${encodeURIComponent(state.sseToken)}${sinceQ}`);
      state.evtSource = es;
      es.onopen = () => { sseRetry = 0; state.liveState = 'live'; if (active) render(); fetchMessages(false); };
      es.addEventListener('mail:sync', () => { state.lastEventTs = Date.now(); fetchMessages(false); });
      const onNew = (e) => {
        state.lastEventTs = Date.now();
        let d = null;
        try { d = JSON.parse(e.data); } catch {}
        const m = d && (d.message || d.mail || d);
        if (m && m.id) handleIncomingNewMessage(m); else fetchMessages(false);
      };
      ['message_new', 'mail:new', 'new_mail', 'message'].forEach((n) => es.addEventListener(n, onNew));
      es.onerror = () => {
        state.liveState = 'offline';
        if (active) render();
        try { es.close(); } catch {}
        state.evtSource = null;
        fetchMessages(false); // never wait for SSE — poll right away
        sseRetry = Math.min(sseRetry + 1, 5);
        if (active) setTimeout(() => { if (active) connectSSE(); }, Math.min(300 * sseRetry, 1500));
      };
    } catch {
      state.liveState = 'offline';
    }
  }

  async function generateRandomAddress() {
    toast('নতুন ঠিকানা তৈরি হচ্ছে…', '', null, 1200);
    try {
      const domainChoice = state.prefDomain === -1 ? 'random' : state.domains[state.prefDomain] || 'random';
      const res = await api('/api/addresses', { method: 'POST', body: JSON.stringify({ domain: domainChoice }) });
      const newAddr = res.address.addr;
      state.activeAddr = newAddr;
      state.activeAddrId = res.address.id;
      state.addresses = [res.address, ...(state.addresses || []).filter((x) => x.addr !== newAddr)];
      state.recentAddrs = [newAddr, ...(state.recentAddrs || []).filter((x) => x !== newAddr)].slice(0, 8);
      await setExtStorage({ activeAddr: newAddr, activeAddrId: res.address.id, recentAddrs: state.recentAddrs });
      chrome.runtime?.sendMessage?.({ type: 'ADDRESS_CHANGED', addr: newAddr }).catch?.(() => {});
      await copyText(newAddr);
      chrome.runtime?.sendMessage?.({ type: 'START_TURBO_WATCH', ms: 240000 }).catch?.(() => {});
      if (active) render();
      toast(`✓ তৈরি ও কপি হয়েছে: ${newAddr}`);
      await fetchMessages(false);
    } catch (e) {
      toast(e.message || 'নতুন ঠিকানা তৈরি ব্যর্থ হয়েছে');
    }
  }

  async function generateSiteNamedAddress() {
    let host = '';
    try {
      const tabs = await chrome.tabs?.query?.({ active: true, lastFocusedWindow: true });
      const tab = tabs?.[0];
      if (tab?.url && /^https?:/i.test(tab.url)) {
        host = new URL(tab.url).hostname.toLowerCase();
      }
    } catch {}
    if (!host) return generateRandomAddress();
    toast('সাইটের নামে মেইল তৈরি হচ্ছে…', '', null, 1200);
    try {
      const domainChoice = state.prefDomain === -1 ? 'random' : state.domains[state.prefDomain] || 'random';
      const res = await api('/api/addresses', { method: 'POST', body: JSON.stringify({ domain: domainChoice, site: host }) });
      const newAddr = res.address.addr;
      state.activeAddr = newAddr;
      state.activeAddrId = res.address.id;
      state.addresses = [res.address, ...(state.addresses || []).filter((x) => x.addr !== newAddr)];
      state.recentAddrs = [newAddr, ...(state.recentAddrs || []).filter((x) => x !== newAddr)].slice(0, 8);
      await setExtStorage({ activeAddr: newAddr, activeAddrId: res.address.id, recentAddrs: state.recentAddrs });
      chrome.runtime?.sendMessage?.({ type: 'ADDRESS_CHANGED', addr: newAddr }).catch?.(() => {});
      await copyText(newAddr);
      chrome.runtime?.sendMessage?.({ type: 'START_TURBO_WATCH', ms: 240000 }).catch?.(() => {});
      if (active) render();
      toast(`🎯 সাইট মেইল তৈরি ও কপি হয়েছে: ${newAddr}`);
      await fetchMessages(false);
    } catch (e) {
      toast(e.message || 'সাইট মেইল তৈরি ব্যর্থ হয়েছে');
    }
  }

  async function openStatsModal() {
    const m = openModal(`<h3>📊 Temp Mail স্ট্যাটস</h3><p class="hint">লোড হচ্ছে…</p>`);
    try {
      const res = await api('/api/stats');
      const s = res.stats || {};
      m.el.innerHTML = `
        <h3>📊 Extension Temp Mail স্ট্যাটস</h3>
        <div class="check-list" style="margin:10px 0">
          <div class="menu-item"><span><b>📧 সক্রিয় ঠিকানা</b></span><span class="badge-count">${toBn(s.totalAddresses || 0)}</span></div>
          <div class="menu-item"><span><b>📬 মোট মেসেজ</b></span><span class="badge-count">${toBn(s.totalMessages || 0)}</span></div>
          <div class="menu-item"><span><b>🔑 OTP মেসেজ</b></span><span class="badge-count">${toBn(s.otpMessages || 0)}</span></div>
          <div class="menu-item"><span><b>⭐ পিন করা মেইল</b></span><span class="badge-count">${toBn(s.pinnedMessages || 0)}</span></div>
          <div class="menu-item"><span><b>🔒 লকড ঠিকানা</b></span><span class="badge-count">${toBn(s.lockedAddresses || 0)}</span></div>
          <div class="menu-item"><span><b>📭 খালি ঠিকানা</b></span><span class="badge-count">${toBn(s.emptyAddresses || 0)}</span></div>
          <div class="menu-item"><span><b>🚫 ব্লক / মিউট রুল</b></span><span class="badge-count">${toBn(s.blockedRules || 0)}</span></div>
          <div class="menu-item"><span><b>${s.renewalsMuted ? '🔕 Auto-Renewal অ্যালার্ট' : '🔔 Auto-Renewal অ্যালার্ট'}</b></span><span class="badge-count">${s.renewalsMuted ? 'মিউট' : 'চালু'}</span></div>
        </div>
        <button class="btn primary block" id="stClose">ঠিক আছে</button>`;
      m.el.querySelector('#stClose').onclick = () => m.close();
    } catch (e) {
      m.el.innerHTML = `<h3>📊 স্ট্যাটস</h3><p class="hint">লোড ব্যর্থ: ${esc(e.message)}</p>`;
    }
  }

  async function openBlocklistModal() {
    const m = openModal(`<h3>🚫 ব্লক ও মিউট লিস্ট</h3><p class="hint">লোড হচ্ছে…</p>`);
    const loadRules = async () => {
      try {
        const res = await api('/api/blocklist');
        const rules = res.rules || [];
        m.el.innerHTML = `
          <h3>🚫 ব্লক ও মিউট লিস্ট (${toBn(rules.length)})</h3>
          <div class="field" style="margin-top:8px">
            <div class="row">
              <input id="blkInp" placeholder="যেমন: spam.com বা addr@safix.tech">
              <button class="btn primary sm" id="blkAddBtn" style="flex:none">ব্লক</button>
            </div>
          </div>
          <div class="check-list" style="max-height:220px;overflow:auto;margin:8px 0">
            ${rules.length ? rules.map((r) => `
              <div class="menu-item" style="justify-content:space-between">
                <span style="min-width:0;overflow:hidden;text-overflow:ellipsis"><b>${r.kind === 'address' ? '🔕' : '🚫'} ${esc(r.pattern)}</b><small>${r.kind === 'address' ? 'মিউট ঠিকানা' : 'ব্লক সেন্ডার'}</small></span>
                <button type="button" class="mini" data-unblk="${esc(r.id)}" style="width:auto;padding:2px 8px;color:var(--ok)">আনব্লক</button>
              </div>`).join('') : '<p class="hint" style="text-align:center;padding:12px">কোনো ব্লক রুল নেই</p>'}
          </div>
          <button class="btn block" id="blkClose">বন্ধ করুন</button>`;
        m.el.querySelector('#blkClose').onclick = () => m.close();
        m.el.querySelector('#blkAddBtn').onclick = async () => {
          const pat = m.el.querySelector('#blkInp').value.trim().toLowerCase();
          if (pat.length < 3) return toast('সঠিক ডোমেইন বা ইমেইল লিখুন');
          const kind = pat.endsWith('@safix.tech') || pat.endsWith('@mdsafiislam.tech') ? 'address' : 'sender';
          try {
            await api('/api/blocklist', { method: 'POST', body: JSON.stringify({ kind, pattern: pat }) });
            toast(`🚫 ব্লক করা হয়েছে: ${pat}`);
            await loadRules();
          } catch (e) { toast(e.message || 'ব্লক ব্যর্থ'); }
        };
        m.el.querySelectorAll('[data-unblk]').forEach((b) => (b.onclick = async () => {
          try {
            await api(`/api/blocklist/${encodeURIComponent(b.dataset.unblk)}`, { method: 'DELETE' });
            toast('✅ আনব্লক করা হয়েছে');
            await loadRules();
          } catch { toast('আনব্লক ব্যর্থ'); }
        }));
      } catch (e) {
        m.el.innerHTML = `<h3>🚫 ব্লকলিস্ট</h3><p class="hint">লোড ব্যর্থ: ${esc(e.message)}</p>`;
      }
    };
    await loadRules();
  }

  async function openRulesModal() {
    const m = openModal(`<h3>⚙️ স্মার্ট মেইল রুলস</h3><p class="hint">লোড হচ্ছে…</p>`);
    const loadSmartRules = async () => {
      try {
        const [res, stRes] = await Promise.all([api('/api/rules'), api('/api/stats').catch(() => ({ stats: {} }))]);
        const rules = Array.isArray(res.rules) ? res.rules : [];
        const renewalsMuted = Boolean(stRes?.stats?.renewalsMuted);
        const actLbl = { pin: '⭐ অটো-পিন', route_ext: '🖥️ শুধু Extension', route_bot: '🤖 শুধু Telegram Bot', mute: '🔕 মিউট' };
        m.el.innerHTML = `
          <h3>⚙️ স্মার্ট মেইল রুলস (${toBn(rules.length)})</h3>
          <p class="hint">ওয়াইল্ডকার্ড (*) ব্যবহার করে নির্দিষ্ট প্রেরক, ঠিকানা বা বিষয়ের মেইল অটো-পিন, রাউট বা মিউট করুন।</p>
          <div class="field" style="margin-top:8px">
            <div class="row" style="gap:5px;flex-wrap:wrap">
              <select id="rlField" style="width:auto;padding:6px 8px">
                <option value="from">From</option>
                <option value="to">To</option>
                <option value="subject">Subject</option>
              </select>
              <input id="rlPat" placeholder="যেমন: *github* বা *otp*" style="flex:1;min-width:120px">
              <select id="rlAct" style="width:auto;padding:6px 8px">
                <option value="pin">⭐ পিন</option>
                <option value="route_ext">🖥️ Ext</option>
                <option value="route_bot">🤖 Bot</option>
                <option value="mute">🔕 মিউট</option>
              </select>
            </div>
            <button type="button" class="btn primary sm block" id="rlAddBtn" style="margin-top:6px">➕ রুল যোগ করুন</button>
            <button type="button" class="btn sm block" id="rlMuteRenewBtn" style="margin-top:6px">${renewalsMuted ? '🔔 Auto-Renewal অ্যালার্ট চালু করুন' : '🔕 Auto-Renewal স্প্যাম মিউট করুন'}</button>
          </div>
          <div class="check-list" style="max-height:220px;overflow:auto;margin:8px 0">
            ${rules.length ? rules.map((r) => `
              <div class="menu-item" style="justify-content:space-between;gap:6px">
                <span style="min-width:0;overflow:hidden;text-overflow:ellipsis">
                  <b>${esc(actLbl[r.action] || r.action)}</b>
                  <small style="font-family:ui-monospace,Menlo,monospace">${esc(r.match_field || r.matchField || 'from')}: ${esc(r.pattern)}</small>
                </span>
                <button type="button" class="mini" data-delrule="${esc(r.id)}" style="width:auto;padding:2px 8px;color:var(--danger)">মুছুন</button>
              </div>`).join('') : '<p class="hint" style="text-align:center;padding:12px">কোনো স্মার্ট রুল নেই</p>'}
          </div>
          <button class="btn block" id="rlClose">বন্ধ করুন</button>`;
        m.el.querySelector('#rlClose').onclick = () => m.close();
        m.el.querySelector('#rlMuteRenewBtn').onclick = async () => {
          try {
            const enableMute = !renewalsMuted;
            await api('/api/rules/preset', { method: 'POST', body: JSON.stringify({ preset: 'mute_renewals', enabled: enableMute }) });
            toast(enableMute ? '🔕 Auto-Renewal অ্যালার্ট মিউট হয়েছে ✓' : '🔔 Auto-Renewal অ্যালার্ট চালু হয়েছে ✓');
            await loadSmartRules();
          } catch (e) { toast(e.message || 'মিউট আপডেট ব্যর্থ'); }
        };
        m.el.querySelector('#rlAddBtn').onclick = async () => {
          const matchField = m.el.querySelector('#rlField').value;
          const pattern = m.el.querySelector('#rlPat').value.trim().toLowerCase();
          const action = m.el.querySelector('#rlAct').value;
          if (pattern.length < 2) return toast('সঠিক প্যাটার্ন লিখুন (কমপক্ষে ২ অক্ষর)');
          try {
            await api('/api/rules', { method: 'POST', body: JSON.stringify({ matchField, pattern, action }) });
            toast('⚙️ স্মার্ট রুল সেভ হয়েছে ✓');
            await loadSmartRules();
          } catch (e) { toast(e.message || 'রুল যোগ ব্যর্থ'); }
        };
        m.el.querySelectorAll('[data-delrule]').forEach((b) => (b.onclick = async () => {
          try {
            await api(`/api/rules/${encodeURIComponent(b.dataset.delrule)}`, { method: 'DELETE' });
            toast('🗑️ রুল মুছে ফেলা হয়েছে');
            await loadSmartRules();
          } catch { toast('মুছতে ব্যর্থ হয়েছে'); }
        }));
      } catch (e) {
        m.el.innerHTML = `<h3>⚙️ স্মার্ট মেইল রুলস</h3><p class="hint">লোড ব্যর্থ: ${esc(e.message)}</p>`;
      }
    };
    await loadSmartRules();
  }

  async function decodeQrFromDataUrl(dataUrl) {
    return new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        try {
          const maxDim = 900;
          const scale = Math.min(1, maxDim / Math.max(img.width, img.height, 1));
          const w = Math.max(16, Math.round(img.width * scale));
          const h = Math.max(16, Math.round(img.height * scale));
          const c = document.createElement('canvas');
          c.width = w; c.height = h;
          const ctx = c.getContext('2d', { willReadFrequently: true });
          ctx.fillStyle = '#fff';
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          const id = ctx.getImageData(0, 0, w, h);
          resolve(decodeQrFromImageData(id.data, w, h) || '');
        } catch { resolve(''); }
      };
      img.onerror = () => resolve('');
      img.src = dataUrl;
    });
  }

  function triggerAddOtpAuthUri(uri) {
    const clean = String(uri || '').trim();
    if (!clean.startsWith('otpauth://') && !clean.startsWith('otpauth-migration://')) {
      return toast('বৈধ otpauth:// QR/লিংক পাওয়া যায়নি');
    }
    try {
      window.dispatchEvent(new CustomEvent('spectra-add-otpauth', { detail: { uri: clean } }));
    } catch {}
    copyText(clean);
    toast('🛡️ 2FA URI কপি ও AuthPro-তে পাঠানো হয়েছে — Add পেজ থেকে কনফার্ম করুন ✓');
  }

  async function routeAddressToBot(targetAddr) {
    const addr = String(targetAddr || state.activeAddr || '').trim().toLowerCase();
    if (!addr) return;
    try {
      await api('/api/addresses/route', { method: 'POST', body: JSON.stringify({ addr, target: 'bot' }) });
      toast(`🔀 ${addr} এখন Telegram Bot-এ রাউট হয়েছে!`);
    } catch (e) {
      toast(e.message || 'রাউটিং সুইচ ব্যর্থ হয়েছে');
    }
  }

  async function openSafeCleanModal() {
    const m = openModal(`
      <h3>🧹 স্মার্ট ক্লিনআপ</h3>
      <p class="hint">⭐ পিন করা মেইলগুলো কখনো মুছবে না।</p>
      <div class="check-list" style="margin:10px 0">
        <button class="menu-item" id="clRead"><span><b>🧹 শুধু পড়া মেসেজ মুছুন</b><small>অপঠিত ও পিন করা মেইল থাকবে</small></span></button>
        <button class="menu-item" id="clEmpty"><span><b>📭 খালি ঠিকানা মুছুন</b><small>০ মেসেজযুক্ত পুরোনো ঠিকানা (🔒 লক নিরাপদ)</small></span></button>
        <button class="menu-item" id="clAll"><span><b>🗑️ পিন বাদে সব মেসেজ মুছুন</b><small>শুধু ⭐ পিন করা মেইল নিরাপদ থাকবে</small></span></button>
      </div>
      <button class="btn block" id="clCancel">বাতিল</button>`);
    m.el.querySelector('#clCancel').onclick = () => m.close();
    const runClean = async (mode) => {
      try {
        const res = await api(`/api/messages?mode=${mode}&keepPinned=1`, { method: 'DELETE' });
        m.close();
        toast(`🧹 ${toBn(res.deletedMessages || 0)}টি মেসেজ পরিষ্কার হয়েছে (পিন নিরাপদ)`);
        await fetchMessages(true);
      } catch (e) { toast(e.message || 'ক্লিনআপ ব্যর্থ'); }
    };
    m.el.querySelector('#clRead').onclick = () => runClean('read');
    m.el.querySelector('#clEmpty').onclick = async () => {
      try {
        const res = await api('/api/addresses/cleanup-empty', { method: 'POST', body: JSON.stringify({ force: false }) });
        m.close();
        toast(`📭 ${toBn(res.deletedAddresses || 0)}টি খালি ঠিকানা মুছে ফেলা হয়েছে`);
      } catch (e) { toast(e.message || 'ক্লিনআপ ব্যর্থ'); }
    };
    m.el.querySelector('#clAll').onclick = () => runClean('all');
  }

  async function sendTestOtp() {
    toast('টেস্ট OTP পাঠানো হচ্ছে…', '', null, 1200);
    try {
      const res = await api('/api/testmail', { method: 'POST', body: JSON.stringify({ addr: state.activeAddr }) });
      if (res.ok) {
        toast(`✓ টেস্ট OTP ${res.code} পাঠানো হয়েছে!`);
        await fetchMessages(false);
      }
    } catch { toast('টেস্ট মেইল পাঠানো যায়নি'); }
  }

  function openCustomModal() {
    let selectedTtl = 0;
    const m = openModal(`
      <h3>${ic('pencil')} কাস্টম ইমেইল তৈরি</h3>
      <div class="field"><label>পছন্দের নাম (User Name)</label>
        <div class="row"><input id="cName" placeholder="যেমন: ariyan.dev"><button class="btn sm" id="cSite" style="flex:none" title="বর্তমান ওয়েবসাইটের নাম">🎯 সাইট</button><button class="btn sm" id="cRand" style="flex:none">র‍্যান্ডম</button></div>
      </div>
      <div class="field"><label>ডোমেইন বেছে নিন</label>
        <select id="cDom">
          <option value="random">Auto-Random Domain</option>
          ${state.domains.map((d) => `<option value="${esc(d)}">@${esc(d)}</option>`).join('')}
        </select>
      </div>
      <div class="field"><label>ট্যাগ / লেবেল (ঐচ্ছিক)</label><input id="cLbl" placeholder="যেমন: Work, Figma"></div>
      <div class="field"><label>স্থায়িত্ব (TTL)</label>
        <div class="row" id="ttlRow">
          <button type="button" class="btn sm primary" data-ttl="0">স্থায়ী</button>
          <button type="button" class="btn sm" data-ttl="10">10m</button>
          <button type="button" class="btn sm" data-ttl="60">1h</button>
          <button type="button" class="btn sm" data-ttl="1440">24h</button>
        </div>
      </div>
      <button class="btn primary block" id="cSub">ঠিকানা তৈরি ও কপি করুন</button>`);
    m.el.querySelector('#cRand').onclick = () => {
      m.el.querySelector('#cName').value = `user.${Math.random().toString(36).slice(2, 8)}`;
    };
    m.el.querySelector('#cSite').onclick = async () => {
      try {
        const tabs = await chrome.tabs?.query?.({ active: true, lastFocusedWindow: true });
        const tab = tabs?.[0];
        if (!tab?.url || !/^https?:/i.test(tab.url)) return toast('সক্রিয় ওয়েবসাইট পাওয়া যায়নি');
        const host = new URL(tab.url).hostname.toLowerCase().replace(/^(www|app|auth|login|accounts|account|mail|my)\./, '');
        const prefix = (host.split('.')[0] || '').replace(/[^a-z0-9]/g, '').slice(0, 12);
        if (prefix.length >= 2) {
          m.el.querySelector('#cName').value = `${prefix}.${Math.floor(100 + Math.random() * 900)}`;
          const lblEl = m.el.querySelector('#cLbl');
          if (lblEl && !lblEl.value.trim()) lblEl.value = prefix.charAt(0).toUpperCase() + prefix.slice(1);
        }
      } catch { toast('সাইটের নাম পাওয়া যায়নি'); }
    };
    m.el.querySelectorAll('[data-ttl]').forEach((b) => (b.onclick = () => {
      selectedTtl = Number(b.dataset.ttl) || 0;
      m.el.querySelectorAll('[data-ttl]').forEach((x) => x.classList.toggle('primary', x === b));
    }));
    m.el.querySelector('#cSub').onclick = async () => {
      const name = m.el.querySelector('#cName').value.trim().toLowerCase();
      if (name.length < 3) return toast('নাম কমপক্ষে ৩ অক্ষর দিন');
      const domain = m.el.querySelector('#cDom').value;
      const label = m.el.querySelector('#cLbl').value.trim();
      try {
        const res = await api('/api/addresses', { method: 'POST', body: JSON.stringify({ name, domain, label, ttl: selectedTtl }) });
        const newAddr = res.address.addr;
        state.activeAddr = newAddr;
        state.activeAddrId = res.address.id;
        state.recentAddrs = [newAddr, ...(state.recentAddrs || []).filter((x) => x !== newAddr)].slice(0, 8);
        await setExtStorage({ activeAddr: newAddr, activeAddrId: res.address.id, recentAddrs: state.recentAddrs });
        chrome.runtime?.sendMessage?.({ type: 'ADDRESS_CHANGED', addr: newAddr }).catch?.(() => {});
        await copyText(newAddr);
        m.close();
        render();
        toast(`✨ তৈরি ও কপি হয়েছে: ${newAddr}`);
      } catch (e) { toast(e.message || 'কাস্টম ঠিকানা তৈরি ব্যর্থ'); }
    };
  }

  function openDomainModal() {
    const m = openModal(`
      <h3>${ic('globe')} ডোমেইন নির্বাচন</h3>
      <p class="hint">কোন ডোমেইনে নতুন মেইল তৈরি হবে বেছে নিন।</p>
      <div class="check-list">
        <button class="menu-item" data-dom="random"><span class="ico">${ic('dice')}</span><span><b>Auto-Random Domain</b><small>সব ডোমেইন থেকে স্বয়ংক্রিয় নির্বাচন</small></span>${state.prefDomain === -1 ? '<span class="badge-count">সক্রিয়</span>' : ''}</button>
        ${state.domains.map((d, idx) => `
          <button class="menu-item" data-dom="${esc(d)}"><span class="ico">@</span><span><b>@${esc(d)}</b><small>প্রিমিয়াম MX ডোমেইন</small></span>${state.prefDomain === idx ? '<span class="badge-count">সক্রিয়</span>' : ''}</button>`).join('')}
      </div>
      <button class="btn block" id="openAppBtn">${ic('arrowUpRight','sm')} পূর্ণ ওয়েব অ্যাপ খুলুন (/app)</button>`);
    m.el.querySelector('#openAppBtn').onclick = () => {
      m.close();
      openUrl(`${(state.serverUrl || DEFAULT_SERVER).replace(/\/+$/, '')}/app`);
    };
    m.el.querySelectorAll('[data-dom]').forEach((b) => (b.onclick = async () => {
      const domain = b.dataset.dom;
      try {
        const res = await api('/api/domain', { method: 'POST', body: JSON.stringify({ domain }) });
        state.prefDomain = res.prefDomain;
        await setExtStorage({ prefDomain: res.prefDomain });
        m.close();
        toast(`ডোমেইন সেট হয়েছে: ${domain === 'random' ? 'Auto-Random' : '@' + domain}`);
        await generateRandomAddress();
      } catch { toast('ডোমেইন পরিবর্তন ব্যর্থ'); }
    }));
  }

  async function openAddrQrModal() {
    if (!state.activeAddr) return;
    let svg = '';
    try { svg = await qrSvg(state.activeAddr); } catch (e) { svg = `<p class="hint">${esc(e.message)}</p>`; }
    const m = openModal(`
      <h3>${ic('qr')} মাস্কড ইমেইল QR</h3>
      <div class="qrbox">${svg}</div>
      <div class="secret" style="text-align:center">${esc(state.activeAddr)}</div>
      <button class="btn primary block" id="cpQr">${ic('copy','sm')} ঠিকানা কপি করুন</button>`);
    m.el.querySelector('#cpQr').onclick = async () => { await copyText(state.activeAddr); m.close(); toast('ঠিকানা কপি হয়েছে ✓'); };
  }

  async function openSiteMailHistoryModal() {
    let map = {};
    let addrMeta = new Map();
    try {
      const [d, live] = await Promise.all([
        getExtStorage(['vkSiteMailMap']),
        api('/api/addresses').catch(() => ({ addresses: state.addresses || [] })),
      ]);
      map = d.vkSiteMailMap && typeof d.vkSiteMailMap === 'object' ? d.vkSiteMailMap : {};
      const list = Array.isArray(live?.addresses) ? live.addresses : [];
      if (list.length) state.addresses = list;
      for (const a of state.addresses || []) {
        if (a?.addr) addrMeta.set(String(a.addr).toLowerCase(), a);
      }
    } catch {}
    const renderHist = () => {
      const entries = Object.entries(map)
        .filter(([, v]) => v && v.addr)
        .sort((a, b) => Number(b[1].updatedAt || 0) - Number(a[1].updatedAt || 0));
      return `
        <h3>${ic('globe')} সাইট → Temp Mail ডিরেক্টরি <span class="badge-count">${entries.length}</span></h3>
        <p class="hint">কোন সাইটে কোন Temp Mail ব্যবহার করেছিলেন তা এক নজরে দেখুন — ১ ক্লিকে কপি, ফিল্টার বা মুছুন।</p>
        ${entries.length ? `<div class="check-list" style="max-height:300px;overflow-y:auto">
          ${entries.map(([host, info]) => {
            const meta = addrMeta.get(String(info.addr).toLowerCase());
            const badge = meta ? `${meta.locked ? ' 🔒' : ''}${Number(meta.msgCount || 0) > 0 ? ` · 📬 ${toBn(meta.msgCount)}` : ''}` : '';
            return `
            <div class="check-item" style="align-items:center;gap:6px">
              <div class="ci-info" style="min-width:0">
                <b>${esc(host)}${badge}</b>
                <small style="font-family:ui-monospace,Menlo,monospace;word-break:break-all">${esc(info.addr)}</small>
              </div>
              <button type="button" class="mini" data-smcp="${esc(info.addr)}" title="কপি">${ic('copy', 'sm')}</button>
              <button type="button" class="mini" data-smflt="${esc(info.addr)}" title="ইনবক্সে খুঁজুন">${ic('search', 'sm')}</button>
              <button type="button" class="mini" data-smdel="${esc(host)}" title="মুছুন">${ic('close', 'sm')}</button>
            </div>`;
          }).join('')}
        </div>` : '<p class="hint" style="text-align:center;padding:18px 0">এখনো কোনো সাইটের Temp Mail রেকর্ড নেই। কোনো সাইটে মেইল ফিল করলেই এখানে সেভ হবে।</p>'}`;
    };
    const m = openModal(renderHist());
    const bindHist = () => {
      m.el.querySelectorAll('[data-smcp]').forEach((b) => (b.onclick = async () => {
        await copyText(b.dataset.smcp);
        toast(`✓ কপি হয়েছে: ${b.dataset.smcp}`);
      }));
      m.el.querySelectorAll('[data-smflt]').forEach((b) => (b.onclick = () => {
        state.searchOpen = true;
        state.searchQuery = b.dataset.smflt;
        m.close();
        render();
      }));
      m.el.querySelectorAll('[data-smdel]').forEach((b) => (b.onclick = async () => {
        delete map[b.dataset.smdel];
        await setExtStorage({ vkSiteMailMap: map });
        m.el.innerHTML = renderHist();
        bindHist();
      }));
    };
    bindHist();
  }

  function openMailSettingsModal() {
    const m = openModal(`
      <h3>${ic('gear')} মেইল সেটিংস</h3>
      <div class="field"><label>সার্ভার URL (API Backend)</label><input id="srvUrl" value="${esc(state.serverUrl)}"></div>
      <div class="switch"><span>${ic('key','sm')} স্মার্ট অটো-কপি OTP</span><input type="checkbox" id="tCopy" ${state.autoCopy ? 'checked' : ''}></div>
      <div class="switch"><span>${ic('bell','sm')} ডেস্কটপ নোটিফিকেশন</span><input type="checkbox" id="tNotif" ${state.notify ? 'checked' : ''}></div>
      <div class="switch"><span>${ic('volume','sm')} সাউন্ড অ্যালার্ট</span><input type="checkbox" id="tSound" ${state.sound ? 'checked' : ''}></div>
      <div class="switch"><span>${ic('trash','sm')} ২৪ ঘণ্টার পুরোনো পড়া মেইল অটো মুছুন</span><input type="checkbox" id="tCleanRead" ${state.autoCleanReadMails ? 'checked' : ''}></div>
      <div class="field" style="margin-top:10px">
        <label>মাল্টি-ব্রাউজার সিঙ্ক ID (Client ID — অন্য ব্রাউজারে বসালে একই ইনবক্স পাবেন)</label>
        <div class="row">
          <input id="cidInp" value="${esc(state.clientId)}" style="font-family:ui-monospace,Menlo,monospace;font-size:11.5px">
          <button class="btn sm" id="cpCid" style="flex:none">${ic('copy','sm')} কপি</button>
        </div>
      </div>
      <div class="row" style="margin-top:10px">
        <button class="btn danger" id="clrInbox">ইনবক্স ক্লিয়ার</button>
        <button class="btn primary" id="saveSrv">সেভ করুন</button>
      </div>`);
    m.el.querySelector('#tCopy').onchange = (e) => { state.autoCopy = e.target.checked; setExtStorage({ autoCopy: state.autoCopy }); };
    m.el.querySelector('#tNotif').onchange = (e) => { state.notify = e.target.checked; setExtStorage({ notify: state.notify }); };
    m.el.querySelector('#tSound').onchange = (e) => { state.sound = e.target.checked; setExtStorage({ sound: state.sound }); if (state.sound) playChime(); };
    m.el.querySelector('#tCleanRead').onchange = (e) => { state.autoCleanReadMails = e.target.checked; setExtStorage({ autoCleanReadMails: state.autoCleanReadMails }); };
    m.el.querySelector('#cpCid').onclick = async () => {
      await copyText(m.el.querySelector('#cidInp').value.trim());
      toast('Client ID কপি হয়েছে ✓ অন্য ব্রাউজারে পেস্ট করলেই একই ইনবক্স চলবে');
    };
    m.el.querySelector('#saveSrv').onclick = async () => {
      const url = m.el.querySelector('#srvUrl').value.trim().replace(/\/+$/, '');
      const newCid = m.el.querySelector('#cidInp').value.trim();
      const patch = {};
      if (url) { state.serverUrl = url; patch.serverUrl = url; }
      if (newCid && newCid !== state.clientId) {
        state.clientId = newCid;
        state.activeAddr = '';
        state.activeAddrId = '';
        patch.clientId = newCid;
        patch.activeAddr = '';
        patch.activeAddrId = '';
        patch.mailClientIdManualAt = Date.now();
        chrome.runtime?.sendMessage?.({ type: 'CLIENT_ID_UPDATED', clientId: newCid }).catch?.(() => {});
      }
      if (Object.keys(patch).length) await setExtStorage(patch);
      m.close();
      toast('সেটিংস সেভ ও রি-সিঙ্ক হচ্ছে ✅');
      state.initialized = false;
      init();
    };
    m.el.querySelector('#clrInbox').onclick = async () => {
      if (!(await confirmDialog('ইনবক্স খালি করবেন?', 'সব মেসেজ মুছে যাবে।', 'খালি করুন', true))) return;
      try {
        await api('/api/messages', { method: 'DELETE' });
        state.messages = [];
        m.close();
        render();
        updateBadge();
        toast('ইনবক্স খালি করা হয়েছে ✓');
      } catch { toast('মুছতে ব্যর্থ হয়েছে'); }
    };
  }

  // ---- Full message cache + prefetch (makes opening a mail instant) ----
  const fullCache = new Map();
  const inflight = new Map();
  function loadFull(id, force = false) {
    if (!force && fullCache.has(id)) return Promise.resolve(fullCache.get(id));
    if (inflight.has(id)) return inflight.get(id);
    const base = state.messages.find((x) => x.id === id) || {};
    const pr = api(`/api/messages/${encodeURIComponent(id)}`)
      .then((res) => {
        const full = normalizeFull(res, base);
        if (!full.otp) full.otp = extractOtpFromText(full);
        fullCache.set(id, full);
        if (fullCache.size > 40) fullCache.delete(fullCache.keys().next().value);
        return full;
      })
      .finally(() => inflight.delete(id));
    inflight.set(id, pr);
    return pr;
  }
  function prefetchTop(n = 2) {
    if (navigator.connection?.saveData) return;
    (state.messages || []).slice(0, n).forEach((m) => { if (m?.id && !fullCache.has(m.id)) loadFull(m.id).catch(() => {}); });
  }

  // Full-Screen Original Email Reader Overlay (exact email layout, styles, images & clickable links)
  async function openFullReader(summaryMsg) {
    const existing = document.getElementById('tmFullReader');
    if (existing) existing.remove();

    const idx = Math.max(0, state.messages.findIndex((x) => x.id === summaryMsg.id));
    const brand = detectBrand(summaryMsg.from, summaryMsg.subject, summaryMsg.service);
    const dateStr = summaryMsg.date ? new Date(summaryMsg.date).toLocaleString('bn-BD', { dateStyle: 'medium', timeStyle: 'short' }) : '';

    const reader = document.createElement('div');
    reader.id = 'tmFullReader';
    reader.className = 'full-reader';
    reader.innerHTML = `
      <header class="fr-head">
        <button type="button" class="icon-btn" id="frBack" title="ফিরে যান">${ic('arrowLeft')}</button>
        <div class="fr-title">
          <b>আসল মেসেজ</b>
          <small>${esc(formatBengaliTime(summaryMsg.date))} • মূল ইমেইল</small>
        </div>
        <div style="display:flex;align-items:center;gap:4px">
          <button type="button" class="icon-btn" id="frPin" title="${summaryMsg.pinned ? 'আনপিন করুন' : 'চিরস্থায়ী পিন করুন'}" style="font-size:15px">${summaryMsg.pinned ? '⭐' : '☆'}</button>
          <button type="button" class="icon-btn" id="frRouteBot" title="এই ঠিকানা Telegram Bot-এ পাঠান" style="font-size:14px">🔀</button>
          <button type="button" class="icon-btn" id="frBlock" title="সেন্ডার ব্লক / ঠিকানা মিউট" style="font-size:14px">🚫</button>
          <button type="button" class="icon-btn" id="frDel" title="মুছুন" style="color:var(--danger)">${ic('trash')}</button>
        </div>
      </header>
      <div class="fr-body">
        <h3 class="fr-subject">${esc(summaryMsg.subject || '(কোনো বিষয় নেই)')}</h3>
        <div class="fr-sender">
          <div class="avatar" style="background:${sevenColor(idx)}">${esc(brand.initial)}</div>
          <div class="info">
            <div class="issuer">${esc(brand.name)}${authBadgeHtml(summaryMsg.authStatus)}</div>
            <div class="name">${esc(summaryMsg.from || '')}</div>
            <div class="name">প্রতি: ${esc(summaryMsg.to || state.activeAddr)}</div>
            ${formatMetaSummary(summaryMsg) ? `<div class="name" style="opacity:.85;margin-top:2px">${esc(formatMetaSummary(summaryMsg))}</div>` : ''}
          </div>
        </div>
        <div id="frOtpBox" class="hidden"></div>
        <div id="frOtpAuthBox" class="hidden"></div>
        <div id="frLinkBox" class="hidden"></div>
        <div id="frAttachBox" class="hidden"></div>
        <div class="section-head" style="margin:6px 0">
          <span>মূল বার্তা (যেভাবে এসেছে)</span>
          <div style="display:flex;align-items:center;gap:6px">
            <div id="frZoom" class="fr-seg">
              <button type="button" id="frZoomOut" title="Zoom Out">−</button>
              <button type="button" id="frZoomReset" title="Reset Zoom">100%</button>
              <button type="button" id="frZoomIn" title="Zoom In">+</button>
            </div>
            <div id="frSeg" class="fr-seg hidden">
              <button type="button" class="on" data-v="html">অবিকল</button>
              <button type="button" data-v="text">টেক্সট</button>
            </div>
          </div>
        </div>
        <div class="fr-card">
          <div class="fr-meta">${esc(summaryMsg.from || brand.name)} • ${esc(dateStr)}</div>
          <div id="frContent" class="fr-content"><div style="padding:16px;color:#6b7280">মেসেজ লোড হচ্ছে…</div></div>
        </div>
      </div>`;

    document.body.appendChild(reader);

    let activeRo = null;
    const onKey = (ev) => { if (ev.key === 'Escape') closeReader(); };
    const closeReader = () => {
      document.removeEventListener('keydown', onKey);
      if (activeRo) { try { activeRo.disconnect(); } catch {} activeRo = null; }
      reader.remove();
    };
    document.addEventListener('keydown', onKey);
    reader.querySelector('#frBack').onclick = closeReader;
    const pinBtn = reader.querySelector('#frPin');
    if (pinBtn) {
      pinBtn.onclick = async () => {
        try {
          const res = await api(`/api/messages/${encodeURIComponent(summaryMsg.id)}/pin`, { method: 'POST', body: JSON.stringify({}) });
          summaryMsg.pinned = Boolean(res.pinned);
          const inList = state.messages.find((x) => x.id === summaryMsg.id);
          if (inList) inList.pinned = summaryMsg.pinned;
          pinBtn.textContent = summaryMsg.pinned ? '⭐' : '☆';
          pinBtn.title = summaryMsg.pinned ? 'আনপিন করুন' : 'চিরস্থায়ী পিন করুন';
          render();
          toast(summaryMsg.pinned ? '⭐ মেইল পিন হয়েছে (৭ দিনে মুছবে না)' : '✖️ আনপিন করা হয়েছে');
        } catch { toast('পিন আপডেট ব্যর্থ'); }
      };
    }
    const routeBtn = reader.querySelector('#frRouteBot');
    if (routeBtn) {
      routeBtn.onclick = () => routeAddressToBot(summaryMsg.to || summaryMsg.addr || state.activeAddr);
    }
    const blkBtn = reader.querySelector('#frBlock');
    if (blkBtn) {
      blkBtn.onclick = async () => {
        const from = String(summaryMsg.from || '');
        const dm = from.match(/@([a-z0-9.-]+\.[a-z]{2,})/i);
        const senderPat = dm ? dm[1].toLowerCase() : from.trim().toLowerCase();
        const rcpt = String(summaryMsg.to || summaryMsg.addr || '').trim().toLowerCase();
        const bm = openModal(`
          <h3>🚫 ব্লক / মিউট</h3>
          <div class="check-list" style="margin:10px 0">
            ${senderPat ? `<button class="menu-item" id="bSender"><span><b>🚫 সেন্ডার ব্লক করুন</b><small>${esc(senderPat)}</small></span></button>` : ''}
            ${rcpt ? `<button class="menu-item" id="bAddr"><span><b>🔕 এই ঠিকানা মিউট করুন</b><small>${esc(rcpt)}</small></span></button>` : ''}
          </div>
          <button class="btn block" id="bCancel">বাতিল</button>`);
        bm.el.querySelector('#bCancel').onclick = () => bm.close();
        bm.el.querySelector('#bSender')?.addEventListener('click', async () => {
          try {
            await api('/api/blocklist', { method: 'POST', body: JSON.stringify({ kind: 'sender', pattern: senderPat }) });
            bm.close();
            toast(`🚫 সেন্ডার ব্লক করা হয়েছে: ${senderPat}`);
          } catch { toast('ব্লক ব্যর্থ হয়েছে'); }
        });
        bm.el.querySelector('#bAddr')?.addEventListener('click', async () => {
          try {
            await api('/api/blocklist', { method: 'POST', body: JSON.stringify({ kind: 'address', pattern: rcpt }) });
            bm.close();
            toast(`🔕 ঠিকানা মিউট করা হয়েছে: ${rcpt}`);
          } catch { toast('মিউট ব্যর্থ হয়েছে'); }
        });
      };
    }
    reader.querySelector('#frDel').onclick = async () => {
      try {
        await api(`/api/messages/${encodeURIComponent(summaryMsg.id)}`, { method: 'DELETE' });
        state.messages = state.messages.filter((x) => x.id !== summaryMsg.id);
        fullCache.delete(summaryMsg.id);
        closeReader();
        render();
        updateBadge();
        toast('মেসেজ মুছে ফেলা হয়েছে ✓');
      } catch { toast('মুছতে ব্যর্থ হয়েছে'); }
    };

    const contentEl = reader.querySelector('#frContent');
    try {
      let full;
      try { full = await loadFull(summaryMsg.id); }
      catch (e1) { full = await loadFull(summaryMsg.id, true); } // one quick retry
      if (!document.body.contains(reader)) return;

      const allCodes = Array.isArray(full.codes) && full.codes.length ? full.codes : (full.otp ? [full.otp] : []);
      if (allCodes.length) {
        const primaryCode = allCodes[0];
        const extraCodes = allCodes.slice(1, 6);
        const expLbl = formatExpiryShort(full);
        const box = reader.querySelector('#frOtpBox');
        box.className = 'fr-otp-card';
        box.innerHTML = `
          <div style="width:100%">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
              <div><small>ভেরিফিকেশন কোড (OTP)${expLbl ? ` • ${esc(expLbl)}` : ''}</small><strong>${esc(primaryCode)}</strong></div>
              <div style="display:flex;gap:6px">
                <button class="btn primary sm" id="frFillOtp">${ic('boltFull','sm')} অটো-ফিল</button>
                <button class="btn sm" id="frCopyOtp">${ic('copy','sm')} কপি</button>
              </div>
            </div>
            ${extraCodes.length ? `
              <div style="display:flex;flex-wrap:wrap;gap:5px;margin-top:8px;padding-top:8px;border-top:1px solid rgba(148,163,184,.25)">
                ${extraCodes.map((c) => `<button type="button" class="btn sm" data-extracode="${esc(c)}" style="font-family:ui-monospace,Menlo,monospace">🔑 ${esc(c)}</button>`).join('')}
              </div>` : ''}
          </div>`;
        box.querySelector('#frFillOtp').onclick = async () => {
          const copied = await copyText(primaryCode);
          if (copied && pendingOtp?.otp === primaryCode) pendingOtp = null;
          try {
            const ok = await autofillOtpInActiveTab(primaryCode);
            if (ok) toast(`OTP ${primaryCode} অটো-ফিল হয়েছে ⚡`);
            else toast(copied ? `OTP ${primaryCode} কপি হয়েছে ✓` : `OTP ${primaryCode} কপি ব্যর্থ হয়েছে`);
          } catch { toast(copied ? `OTP ${primaryCode} কপি হয়েছে ✓` : `OTP ${primaryCode} কপি ব্যর্থ হয়েছে`); }
        };
        box.querySelector('#frCopyOtp').onclick = async () => {
          const copied = await copyText(primaryCode);
          if (copied && pendingOtp?.otp === primaryCode) pendingOtp = null;
          toast(copied ? `OTP ${primaryCode} কপি হয়েছে (৩০ সেকেন্ডে ক্লিয়ার) ✓` : `OTP ${primaryCode} কপি ব্যর্থ হয়েছে`);
        };
        box.querySelectorAll('[data-extracode]').forEach((cb) => (cb.onclick = async () => {
          const c = cb.dataset.extracode;
          const ok = await copyText(c);
          toast(ok ? `🔑 কোড ${c} কপি হয়েছে (৩০ সেকেন্ডে ক্লিয়ার) ✓` : 'কপি ব্যর্থ হয়েছে');
        }));
      }

      const otpauthList = Array.isArray(full.otpauthUris) ? full.otpauthUris : [];
      if (otpauthList.length) {
        const oaBox = reader.querySelector('#frOtpAuthBox');
        if (oaBox) {
          oaBox.className = 'fr-link-card';
          oaBox.innerHTML = `
            <div style="font-size:11.5px;font-weight:700;margin-bottom:6px;color:var(--ok)">🛡️ এই ইমেইলে ${toBn(otpauthList.length)}টি 2FA সেটআপ লিংক পাওয়া গেছে</div>
            <div style="display:flex;flex-direction:column;gap:5px">
              ${otpauthList.map((u, i) => `<button type="button" class="btn primary sm block" data-oauri="${i}">🛡️ ইমেইলের 2FA কোড যোগ করুন${otpauthList.length > 1 ? ` #${i + 1}` : ''}</button>`).join('')}
            </div>`;
          oaBox.querySelectorAll('[data-oauri]').forEach((b) => (b.onclick = () => {
            const uri = otpauthList[Number(b.dataset.oauri)];
            if (uri) triggerAddOtpAuthUri(uri);
          }));
        }
      }

      const attachments = Array.isArray(full.attachments) ? full.attachments : [];
      if (attachments.length) {
        const atBox = reader.querySelector('#frAttachBox');
        if (atBox) {
          atBox.className = 'fr-link-card';
          atBox.innerHTML = `
            <div style="font-size:11.5px;font-weight:700;margin-bottom:6px">📎 অ্যাটাচমেন্ট (${toBn(attachments.length)})</div>
            <div style="display:flex;flex-direction:column;gap:8px">
              ${attachments.map((att, i) => {
                const isImg = /^image\//i.test(att.mime || '') && att.dataUrl;
                const isTxt = Boolean(att.textPreview);
                const kb = att.size ? ` · ${(att.size / 1024).toFixed(1)} KB` : '';
                return `<div style="border:1px solid var(--border-soft,rgba(148,163,184,.25));border-radius:10px;padding:7px">
                  <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:${(isImg || isTxt) ? '6px' : '0'}">
                    <span style="font-size:11.5px;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${isImg ? '🖼️' : '📄'} ${esc(att.filename || 'file')}<small style="opacity:.7">${kb}</small>${att.dangerous ? ' <span class="tm-att-warn">⚠️ ঝুঁকিপূর্ণ ফাইল</span>' : ''}</span>
                    <div style="display:flex;gap:4px;flex:none">
                      ${isImg ? `<button type="button" class="btn sm" data-qratt="${i}">📷 QR → 2FA</button>` : ''}
                      ${att.dataUrl ? `<a class="btn sm" href="${esc(att.dataUrl)}" download="${esc(att.filename || 'attachment')}" style="text-decoration:none">⬇️</a>` : ''}
                      ${isTxt ? `<button type="button" class="btn sm" data-cpatt="${i}">${ic('copy','sm')}</button>` : ''}
                    </div>
                  </div>
                  ${isImg ? `<img src="${esc(att.dataUrl)}" alt="${esc(att.filename || '')}" style="max-width:100%;max-height:180px;border-radius:8px;display:block;object-fit:contain;background:#fff">` : ''}
                  ${isTxt ? `<pre style="margin:0;padding:6px;font-size:11px;max-height:110px;overflow:auto;background:rgba(15,23,42,.08);border-radius:7px;white-space:pre-wrap;word-break:break-word">${esc(att.textPreview)}</pre>` : ''}
                </div>`;
              }).join('')}
            </div>`;
          atBox.querySelectorAll('[data-cpatt]').forEach((b) => (b.onclick = async () => {
            const att = attachments[Number(b.dataset.cpatt)];
            if (att?.textPreview) { await copyText(att.textPreview); toast('✓ অ্যাটাচমেন্ট টেক্সট কপি হয়েছে'); }
          }));
          atBox.querySelectorAll('[data-qratt]').forEach((b) => (b.onclick = async () => {
            const att = attachments[Number(b.dataset.qratt)];
            if (!att?.dataUrl) return;
            b.textContent = '⏳…';
            const decoded = await decodeQrFromDataUrl(att.dataUrl);
            b.textContent = '📷 QR → 2FA';
            if (!decoded) return toast('এই ছবিতে কোনো QR কোড পাওয়া যায়নি');
            if (decoded.startsWith('otpauth://') || decoded.startsWith('otpauth-migration://')) {
              triggerAddOtpAuthUri(decoded);
            } else {
              await copyText(decoded);
              toast(`QR স্ক্যান হয়েছে (কপিড): ${decoded.slice(0, 42)}`);
            }
          }));
        }
      }

      let foundLink = pickLink(full);
      if (!foundLink) {
        const isBadUrl = (u) => /\.(png|jpe?g|gif|svg|webp|ico|css|js|woff2?)(\?|$)/i.test(u) || /:\/\/([^/]*\.)?(w3\.org|schema\.org)\b/i.test(u) || /unsubscribe|privacy|terms/i.test(u);
        const urls = (`${full.html || ''} ${full.text || ''}`.match(/https?:\/\/[^\s<>"'`)\]}]+/gi) || [])
          .map((u) => u.replace(/[.,;:!?]+$/, ''))
          .filter((u) => !isBadUrl(u));
        foundLink = urls.find((u) => /verify|confirm|activate|token|auth|login|magic|reset|otp/i.test(u)) || urls[0] || '';
      }
      if (foundLink) {
        const lbox = reader.querySelector('#frLinkBox');
        lbox.className = 'fr-link-card';
        const warnHtml = full.linkWarning
          ? `<div style="background:rgba(245,158,11,.15);border:1px solid rgba(245,158,11,.45);color:#b45309;border-radius:8px;padding:5px 8px;font-size:11.5px;font-weight:600;margin-bottom:6px">⚠️ Check URL: ${esc(full.linkWarning)}</div>`
          : '';
        lbox.innerHTML = `
          ${warnHtml}
          <div class="fr-link-url">${esc(foundLink)}</div>
          <div class="row" style="margin-top:6px;flex-wrap:wrap">
            <button class="btn primary sm" id="frBgVerify" title="ব্যাকগ্রাউন্ড ট্যাবে ভেরিফাই করে অটো ক্লোজ হবে">⚡ ব্যাকগ্রাউন্ড ভেরিফাই</button>
            <button class="btn sm" id="frOpenLink">ওপেন ${ic('arrowUpRight','sm')}</button>
            <button class="btn sm" id="frCopyLink">${ic('copy','sm')} কপি</button>
          </div>`;
        lbox.querySelector('#frBgVerify').onclick = () => {
          const btn = lbox.querySelector('#frBgVerify');
          btn.disabled = true;
          btn.textContent = '⏳ ভেরিফাই হচ্ছে…';
          if (chrome.runtime?.sendMessage) {
            chrome.runtime.sendMessage({ type: 'QUICK_VERIFY_LINK', link: foundLink }, (r) => {
              btn.disabled = false;
              btn.textContent = r?.ok ? '✅ ভেরিফাইড' : '⚡ ব্যাকগ্রাউন্ড ভেরিফাই';
              toast(r?.ok ? '✅ ব্যাকগ্রাউন্ডে ভেরিফাই সম্পন্ন হয়েছে!' : 'ব্যাকগ্রাউন্ড ভেরিফাই ব্যর্থ — ওপেন করে দেখুন');
            });
          } else {
            openUrl(foundLink);
          }
        };
        lbox.querySelector('#frOpenLink').onclick = () => openUrl(foundLink);
        lbox.querySelector('#frCopyLink').onclick = async () => { await copyText(foundLink); toast('লিংক কপি হয়েছে ✓'); };
      }

      let zoomPct = 100;
      let activeFrame = null;
      let fitFn = null;
      const applyZoom = () => {
        const lbl = reader.querySelector('#frZoomReset');
        if (lbl) lbl.textContent = zoomPct + '%';
        if (activeFrame && fitFn) fitFn();
        else {
          const tx = contentEl.querySelector('.fr-text');
          if (tx) tx.style.fontSize = Math.round(13 * (zoomPct / 100)) + 'px';
        }
      };
      reader.querySelector('#frZoomOut').onclick = () => { zoomPct = Math.max(55, zoomPct - 15); applyZoom(); };
      reader.querySelector('#frZoomIn').onclick = () => { zoomPct = Math.min(200, zoomPct + 15); applyZoom(); };
      reader.querySelector('#frZoomReset').onclick = () => { zoomPct = 100; applyZoom(); };

      const drawText = () => {
        activeFrame = null; fitFn = null;
        const txt = full.text || (full.html ? new DOMParser().parseFromString(full.html, 'text/html').body.textContent : '') || full.preview || '(খালি মেসেজ)';
        let h = esc(txt.trim()).replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener" style="color:var(--accent)">$1</a>');
        if (full.otp) h = h.split(esc(full.otp)).join(`<mark style="background:rgba(16,185,129,.22);color:var(--ok);padding:1px 4px;border-radius:4px;font-weight:700">${esc(full.otp)}</mark>`);
        contentEl.innerHTML = `<div class="fr-text">${h}</div>`;
        contentEl.querySelectorAll('a[href]').forEach((a) => a.addEventListener('click', (ev) => { ev.preventDefault(); openUrl(a.getAttribute('href')); }));
        applyZoom();
      };

      const drawHtml = () => {
        contentEl.innerHTML = '';
        const f = document.createElement('iframe');
        f.className = 'fr-iframe';
        f.setAttribute('sandbox', 'allow-same-origin');
        f.style.height = '320px';
        f.srcdoc = buildEmailDoc(full.html);
        f.addEventListener('load', () => {
          try {
            const d = f.contentDocument;
            activeFrame = f;
            const fit = () => {
              try {
                // auto-shrink wide newsletters so nothing is cut off, then apply user zoom
                d.documentElement.style.zoom = '1';
                const avail = f.clientWidth || contentEl.clientWidth || 340;
                const wide = Math.max(d.documentElement.scrollWidth, d.body ? d.body.scrollWidth : 0);
                const auto = wide > avail + 2 ? avail / wide : 1;
                const z = auto * (zoomPct / 100);
                d.documentElement.style.zoom = z.toFixed(3);
                const rawH = Math.max(d.body?.scrollHeight || 0, d.documentElement?.scrollHeight || 0, 200);
                f.style.height = Math.max(240, Math.ceil(rawH * z) + 24) + 'px';
              } catch {}
            };
            fitFn = fit;
            fit();
            setTimeout(fit, 250);
            setTimeout(fit, 900);
            if (d.body && typeof ResizeObserver !== 'undefined') {
              if (activeRo) { try { activeRo.disconnect(); } catch {} }
              activeRo = new ResizeObserver(fit);
              activeRo.observe(d.body);
            }
            d.querySelectorAll('img').forEach((img) => { img.addEventListener('load', fit); img.addEventListener('error', fit); });
            d.addEventListener('click', (ev) => {
              const a = ev.target.closest?.('a');
              if (!a) return;
              ev.preventDefault();
              openUrl(a.getAttribute('href') || '');
            });
          } catch { f.style.height = '480px'; }
        });
        contentEl.appendChild(f);
      };

      const drawView = (view) => {
        reader.querySelectorAll('#frSeg button').forEach((b) => b.classList.toggle('on', b.dataset.v === view));
        if (view === 'html' && full.html) drawHtml(); else drawText();
      };

      if (full.html) {
        reader.querySelector('#frSeg').classList.remove('hidden');
        reader.querySelectorAll('#frSeg button').forEach((b) => (b.onclick = () => drawView(b.dataset.v)));
        drawView('html');
      } else {
        drawView('text');
      }

      if (!summaryMsg.read) {
        summaryMsg.read = true;
        markLocalRead(summaryMsg.id);
        render();
        updateBadge();
      }
    } catch (e) {
      contentEl.innerHTML = `<div style="padding:14px;color:var(--danger)">মেসেজ লোড করা যায়নি: ${esc(e.message)}<div style="margin-top:10px"><button class="btn sm" id="frRetry">আবার চেষ্টা করুন</button></div></div>`;
      const rb = contentEl.querySelector('#frRetry');
      if (rb) rb.onclick = () => { closeReader(); openFullReader(summaryMsg); };
    }
  }

  const MAIL_PAGE_SIZE = 25;
  let mailRenderLimit = MAIL_PAGE_SIZE;
  let tmSearchTimer = null;

  function render() {
    const all = state.messages || [];
    const unread = all.filter((m) => !m.read).length;
    const otpCount = all.filter((m) => m.otp).length;
    const linkCount = all.filter((m) => !m.otp && pickLink(m)).length;
    const pinnedCount = all.filter((m) => m.pinned).length;
    const qLower = (state.searchQuery || '').trim().toLowerCase();
    const msgs = all.filter((m) => {
      if (state.filter === 'otp' && !m.otp) return false;
      if (state.filter === 'link' && (m.otp || !pickLink(m))) return false;
      if (state.filter === 'pinned' && !m.pinned) return false;
      if (qLower) {
        const hay = `${m.to || m.addr || ''} ${m.from || ''} ${m.subject || ''} ${m.otp || ''} ${m.service?.name || ''}`.toLowerCase();
        if (!hay.includes(qLower)) return false;
      }
      return true;
    });

    const liveLabel = state.liveState === 'live' ? 'লাইভ' : state.liveState === 'offline' ? 'অফলাইন' : 'সংযুক্ত হচ্ছে…';
    const liveCls = state.liveState === 'live' ? 'ok' : state.liveState === 'offline' ? 'warn' : '';
    const addrText = state.activeAddr || 'লোড হচ্ছে…';

    const prevList = container.querySelector('.inbox-list');
    const prevSearch = container.querySelector('#tmSearchInp');
    const keepSearchFocus = document.activeElement && prevSearch && document.activeElement === prevSearch;
    const selStart = keepSearchFocus ? prevSearch.selectionStart : null;
    const selEnd = keepSearchFocus ? prevSearch.selectionEnd : null;
    const prevScroll = { c: container.scrollTop, l: prevList ? prevList.scrollTop : 0, w: window.scrollY };
    const showSearch = Boolean(state.searchOpen || qLower || state.filter !== 'all');
    const showMore = Boolean(state.moreOpen);

    container.innerHTML = `
      <div class="mail-body">
        <div class="tm-head">
          <div style="display:flex;align-items:center;gap:7px">
            <b style="font-size:15.5px">মেইল</b>
            <button class="pill-btn ${liveCls}" id="tmRefreshBtn" title="রিফ্রেশ"><i class="live-dot"></i>${liveLabel}</button>
          </div>
          <div style="display:flex;align-items:center;gap:5px">
            ${all.length ? `<button class="mini tm-icon-toggle ${showSearch ? 'active' : ''}" id="tmSearchToggle" title="খুঁজুন ও ফিল্টার">${ic('search','sm')}</button>` : ''}
            <button class="mini" id="tmCfgBtn" title="মেইল সেটিংস">${ic('gear','sm')}</button>
          </div>
        </div>

        ${(() => {
          const activeMeta = (state.addresses || []).find((x) => x?.addr && x.addr.toLowerCase() === String(addrText || '').toLowerCase());
          const isLocked = Boolean(activeMeta?.locked);
          return `
        <div class="tm-hero-card tm-hero-compact" id="tmHeroCard" title="ক্লিক করলেই ইমেইল কপি হবে">
          <div class="tm-hero-row">
            <code class="tm-hero-addr" id="tmAddrText" style="font-size:${addrFontSize(addrText)}">${esc(addrText)}</code>
            <button type="button" class="tm-hero-lock" id="tmLockAddrBtn" data-locked="${isLocked ? '1' : '0'}" title="${isLocked ? 'লকড ঠিকানা — আনলক করতে ক্লিক করুন' : 'ঠিকানা লক করুন (ক্লিনআপে মুছবে না)'}">${isLocked ? '🔒' : '🔓'}</button>
            <button class="tm-hero-copy" id="tmCopyBtn" title="কপি করুন">${ic('copy')}</button>
          </div>
          ${isLocked ? '<span class="tm-hero-lock-pill">🔒 সুরক্ষিত ঠিকানা</span>' : ''}
        </div>`;
        })()}

        <div class="tm-actions-min">
          <button class="btn tm-btn-grad sm" id="tmRandBtn">${ic('rotate','sm')} র‍্যান্ডম</button>
          <button class="btn sm" id="tmFillBtn" title="বর্তমান ট্যাবে ইমেইল অটো-ফিল">${ic('boltFull','sm')} ফিল</button>
          <button class="btn sm tm-more-btn ${showMore ? 'active' : ''}" id="tmMoreToggle">আরও ${showMore ? '▴' : '▾'}</button>
        </div>
        <div class="mini-muted" style="font-size:10.5px;margin:-2px 0 8px;display:flex;align-items:center;gap:5px;flex-wrap:wrap">
          <span style="color:var(--ok);font-weight:700">🛡️ আলাদা ইনবক্স:</span>
          <span>Telegram Bot ও Mini App ইনবক্স একসাথে • Extension ইনবক্স আলাদা</span>
        </div>

        ${showMore ? `
          <div class="tm-drawer" id="tmMoreDrawer">
            <button class="btn sm" id="tmSiteMailBtn" title="বর্তমান সাইটের নামে নতুন মেইল">🎯 সাইট মেইল</button>
            <button class="btn sm" id="tmChooseBtn">${ic('pencil','sm')} বাছুন</button>
            <button class="btn sm" id="tmComboBtn" title="ইমেইল + পাসওয়ার্ড একসাথে তৈরি ও পেজে বসান">${ic('key','sm')} +পাস</button>
            <button class="btn sm" id="tmDomBtn" title="ডোমেইন পরিবর্তন">${ic('globe','sm')} ডোমেইন</button>
            <button class="btn sm" id="tmSiteHistBtn" title="কোন সাইটে কোন মেইল দিয়েছেন">${ic('globe','sm')} সাইট হিস্ট্রি</button>
            <button class="btn sm" id="tmStatsBtn" title="মেইল স্ট্যাটাস ও পরিসংখ্যান">📊 স্ট্যাটস</button>
            <button class="btn sm" id="tmRulesBtn" title="স্মার্ট মেইল রুলস (পিন/রাউট/মিউট)">⚙️ রুলস</button>
            <button class="btn sm" id="tmBlockBtn" title="ব্লক সেন্ডার ও মিউট ঠিকানা">🚫 ব্লকলিস্ট</button>
            <button class="btn sm" id="tmRouteBotBtn" title="বর্তমান ঠিকানা Telegram Bot-এ রাউট করুন">🔀 বটে পাঠান</button>
            <button class="btn sm" id="tmCleanBtn" title="পিন করা মেইল রেখে নিরাপদ ক্লিনআপ">🧹 ক্লিন</button>
            <button class="btn sm" id="tmQrBtn" title="QR কোড">${ic('qr','sm')} QR</button>
            <button class="btn sm" id="tmTestOtpBtn" title="টেস্ট OTP পাঠান">${ic('shieldCheck','sm')} টেস্ট OTP</button>
          </div>` : ''}

        <div class="section-head">
          <span>ইনবক্স ${all.length ? `(${toBn(all.length)})` : ''}</span>
          <div style="display:flex;align-items:center;gap:6px">
            ${unread > 0 ? `<button type="button" class="mini" id="tmMarkReadBtn" title="সব পড়া হয়েছে বলে চিহ্নিত করুন" style="font-size:11px;padding:2px 7px;width:auto">✓ সব পড়া</button>` : ''}
            <span class="mini-muted" style="color:var(--ok);font-weight:600">${all.length === 0 ? 'খালি' : unread > 0 ? `${toBn(unread)}টি নতুন` : 'সব পড়া'}</span>
          </div>
        </div>

        ${showSearch && all.length ? `
          <div class="tm-search-drawer" id="tmSearchDrawer">
            <div class="field" style="margin-bottom:6px"><input id="tmSearchInp" type="search" value="${esc(state.searchQuery)}" placeholder="🔍 প্রেরক, বিষয় বা OTP খুঁজুন…" autocomplete="off"></div>
            <div class="chips" style="padding:0">
              <button class="chip ${state.filter === 'all' ? 'active' : ''}" data-f="all">সব ${toBn(all.length)}</button>
              <button class="chip ${state.filter === 'otp' ? 'active' : ''}" data-f="otp">${ic('key','sm')} কোড ${toBn(otpCount)}</button>
              <button class="chip ${state.filter === 'link' ? 'active' : ''}" data-f="link">${ic('link','sm')} লিংক ${toBn(linkCount)}</button>
              <button class="chip ${state.filter === 'pinned' ? 'active' : ''}" data-f="pinned">⭐ পিন ${toBn(pinnedCount)}</button>
            </div>
          </div>` : ''}

        <div class="inbox-list">
          ${msgs.length ? (() => {
            const visibleMsgs = qLower ? msgs : msgs.slice(0, mailRenderLimit);
            const cardsHtml = visibleMsgs.map((msg, idx) => {
            const brand = detectBrand(msg.from, msg.subject, msg.service);
            const link = pickLink(msg);
            const catMap = {
              otp: { cls: 'otp', label: '🔑 OTP' },
              security: { cls: 'security', label: '🛡️ সিকিউরিটি' },
              order: { cls: 'order', label: '📦 অর্ডার' },
              renewal: { cls: 'renewal', label: '🔄 রিনিউয়াল' },
            };
            const catInfo = catMap[String(msg.category || '').toLowerCase()] || (msg.otp ? catMap.otp : null);
            const catPill = catInfo ? `<span class="tm-cat-pill ${catInfo.cls}">${catInfo.label}</span>` : '';
            return `
              <article class="tm-msg-card ${!msg.read ? 'unread' : ''}" data-mid="${esc(msg.id)}">
                <div class="avatar" style="background:${sevenColor(idx)}">${esc(brand.initial)}</div>
                <div class="info">
                  <div class="tm-msg-top">
                    <span class="issuer">${msg.pinned ? '⭐ ' : ''}${esc(brand.name)}${authBadgeHtml(msg.authStatus)}${msg.linkWarning ? ' <span title="সন্দেহজনক লিংক সতর্কতা" style="color:#d97706">⚠️</span>' : ''}</span>
                    <span class="mini-muted">${formatExpiryShort(msg) ? `${esc(formatExpiryShort(msg))} · ` : ''}${esc(formatBengaliTime(msg.date))}</span>
                  </div>
                  <div class="name">${esc(msg.subject || '(কোনো বিষয় নেই)')}</div>
                  ${(catPill || msg.to) ? `<div style="display:flex;align-items:center;gap:5px;margin-top:2px;min-width:0">${catPill}${msg.to ? `<span class="mini-muted" style="font-size:10.5px;font-family:ui-monospace,Menlo,monospace;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">📩 ${esc(msg.to)}</span>` : ''}</div>` : ''}
                </div>
                ${msg.otp ? `
                  <button class="tm-otp-pill" data-motp="${esc(msg.otp)}" title="ক্লিক করলে কপি ও অটো-ফিল হবে">
                    <small>কোড • কপি</small>
                    <strong>${esc(msg.otp)}</strong>
                  </button>` : link ? `
                  <button class="tm-link-pill" data-bgverify="${esc(link)}" title="ব্যাকগ্রাউন্ডে ১-ক্লিক ভেরিফাই">⚡ ভেরিফাই</button>` : ''}
              </article>`;
          }).join('');
            const moreBtnHtml = (!qLower && msgs.length > visibleMsgs.length)
              ? `<button type="button" class="btn sm" id="tmLoadMoreBtn" style="display:block;margin:8px auto 12px">আরও ${toBn(msgs.length - visibleMsgs.length)}টি মেইল দেখুন</button>`
              : '';
            return cardsHtml + moreBtnHtml;
          })() : `
            <div class="empty" style="padding:26px 14px">
              <div class="empty-ico" style="font-size:30px">${ic('antenna')}</div>
              <p style="margin-bottom:4px">${qLower ? 'খোঁজার সাথে কোনো মেসেজ মেলেনি' : 'নতুন মেসেজের অপেক্ষায়…'}</p>
            </div>`}
        </div>
      </div>`;

    container.scrollTop = prevScroll.c;
    const newList = container.querySelector('.inbox-list');
    if (newList) newList.scrollTop = prevScroll.l;
    if (prevScroll.w) window.scrollTo(0, prevScroll.w);
    if (keepSearchFocus) {
      const nextSearch = container.querySelector('#tmSearchInp');
      if (nextSearch) {
        nextSearch.focus();
        if (selStart !== null && selEnd !== null) nextSearch.setSelectionRange(selStart, selEnd);
      }
    }
    container.querySelector('#tmRefreshBtn').onclick = () => fetchMessages(true);
    container.querySelector('#tmCfgBtn').onclick = openMailSettingsModal;
    const searchToggle = container.querySelector('#tmSearchToggle');
    if (searchToggle) {
      searchToggle.onclick = () => {
        state.searchOpen = !state.searchOpen;
        if (!state.searchOpen) { state.searchQuery = ''; state.filter = 'all'; }
        render();
        if (state.searchOpen) container.querySelector('#tmSearchInp')?.focus();
      };
    }
    const moreToggle = container.querySelector('#tmMoreToggle');
    if (moreToggle) {
      moreToggle.onclick = () => { state.moreOpen = !state.moreOpen; render(); };
    }
    const searchInp = container.querySelector('#tmSearchInp');
    if (searchInp) searchInp.oninput = (e) => {
      state.searchQuery = e.target.value;
      clearTimeout(tmSearchTimer);
      tmSearchTimer = setTimeout(() => { mailRenderLimit = MAIL_PAGE_SIZE; render(); }, 120);
    };
    const tmLoadMore = container.querySelector('#tmLoadMoreBtn');
    if (tmLoadMore) tmLoadMore.onclick = () => { mailRenderLimit += MAIL_PAGE_SIZE; render(); };
    const markAllBtn = container.querySelector('#tmMarkReadBtn');
    if (markAllBtn) {
      markAllBtn.onclick = () => {
        const unreadIds = state.messages.filter((m) => !m.read).map((m) => m.id);
        state.messages.forEach((m) => { m.read = true; });
        markLocalRead(unreadIds);
        render();
        updateBadge();
        toast('সব মেসেজ পড়া হয়েছে ✓');
      };
    }
    const copyActiveAddr = async (e) => {
      e?.stopPropagation?.();
      if (!state.activeAddr) return;
      await copyText(state.activeAddr);
      chrome.runtime?.sendMessage?.({ type: 'START_TURBO_WATCH' }).catch?.(() => {});
      toast(`✓ কপি হয়েছে: ${state.activeAddr}`);
    };
    container.querySelector('#tmCopyBtn').onclick = copyActiveAddr;
    container.querySelector('#tmHeroCard').onclick = copyActiveAddr;
    const lockAddrBtn = container.querySelector('#tmLockAddrBtn');
    if (lockAddrBtn) {
      lockAddrBtn.onclick = async (e) => {
        e.stopPropagation();
        if (!state.activeAddr) return;
        const curLocked = lockAddrBtn.dataset.locked === '1';
        try {
          const res = await api(`/api/addresses/${encodeURIComponent(state.activeAddr)}/meta`, {
            method: 'POST',
            body: JSON.stringify({ locked: !curLocked }),
          });
          const nextLocked = Boolean(res?.locked);
          const idx = (state.addresses || []).findIndex((x) => x?.addr && x.addr.toLowerCase() === state.activeAddr.toLowerCase());
          if (idx >= 0) state.addresses[idx] = { ...state.addresses[idx], locked: nextLocked };
          else state.addresses = [...(state.addresses || []), { addr: state.activeAddr, id: state.activeAddrId || state.activeAddr, locked: nextLocked }];
          render();
          toast(nextLocked ? '🔒 ঠিকানা লক করা হয়েছে — ক্লিনআপে মুছবে না' : '🔓 ঠিকানা আনলক করা হয়েছে');
        } catch (err) {
          toast(err?.message || 'লক আপডেট ব্যর্থ');
        }
      };
    }
    const rememberSiteTempMail = async (addr) => {
      try {
        const tabs = await chrome.tabs?.query?.({ active: true, lastFocusedWindow: true });
        const tab = tabs?.[0];
        if (!tab?.url || !/^https?:/i.test(tab.url)) return null;
        const host = new URL(tab.url).hostname.toLowerCase().replace(/^www\./, '');
        chrome.runtime?.sendMessage?.({ type: 'SAVE_SITE_TEMP_MAIL', hostname: host, addr }).catch?.(() => {});
        return { url: tab.url, host };
      } catch { return null; }
    };
    const comboBtn = container.querySelector('#tmComboBtn');
    if (comboBtn) {
      comboBtn.onclick = async () => {
        if (!state.activeAddr) await generateRandomAddress();
        if (!state.activeAddr) return;
        const pw = genPassword({ len: 16, upper: true, lower: true, digits: true, symbols: true, noAmb: true });
        await copyText(pw, true);
        try {
          const r = await autofillSignupComboInActiveTab(state.activeAddr, pw);
          chrome.runtime?.sendMessage?.({ type: 'START_TURBO_WATCH' }).catch?.(() => {});
          const siteInfo = await rememberSiteTempMail(state.activeAddr);
          let savedToVault = false;
          if (siteInfo?.url) {
            const sv = chrome.runtime?.sendMessage
              ? await new Promise((res) => chrome.runtime.sendMessage({ t: 'save_signup_combo', url: siteInfo.url, user: state.activeAddr, pass: pw }, (x) => res(x)))
              : null;
            savedToVault = Boolean(sv?.ok);
          }
          if (r.emailFilled && r.passFilled) {
            toast(savedToVault ? '⚡ ইমেইল + পাসওয়ার্ড বসেছে এবং Vault-এ সেভ হয়েছে ✅' : '⚡ ইমেইল + শক্তিশালী পাসওয়ার্ড পেজে বসেছে (পাসওয়ার্ড কপিড)!');
          } else if (r.emailFilled) {
            toast(savedToVault ? '⚡ ইমেইল বসেছে ও Vault-এ সেভ হয়েছে ✅' : '⚡ ইমেইল বসেছে ও পাসওয়ার্ড কপি হয়েছে ✓');
          } else {
            toast(savedToVault ? '🔐 পাসওয়ার্ড কপি ও Vault-এ সেভ হয়েছে ✅' : '🔐 শক্তিশালী পাসওয়ার্ড কপি হয়েছে ✓');
          }
        } catch {
          toast('🔐 শক্তিশালী পাসওয়ার্ড কপি হয়েছে ✓');
        }
      };
    }
    container.querySelector('#tmFillBtn').onclick = async () => {
      if (!state.activeAddr) return;
      await copyText(state.activeAddr);
      try {
        const ok = await autofillEmailInActiveTab(state.activeAddr);
        chrome.runtime?.sendMessage?.({ type: 'START_TURBO_WATCH' }).catch?.(() => {});
        await rememberSiteTempMail(state.activeAddr);
        toast(ok ? 'ইমেইল ট্যাবে অটো-ফিল হয়েছে ⚡' : 'ইমেইল কপি হয়েছে ✓');
      } catch { toast('ইমেইল কপি হয়েছে ✓'); }
    };
    container.querySelector('#tmRandBtn').onclick = generateRandomAddress;
    const siteMailBtn = container.querySelector('#tmSiteMailBtn');
    if (siteMailBtn) siteMailBtn.onclick = generateSiteNamedAddress;
    const chooseBtn = container.querySelector('#tmChooseBtn');
    if (chooseBtn) chooseBtn.onclick = openCustomModal;
    const domBtn = container.querySelector('#tmDomBtn');
    if (domBtn) domBtn.onclick = openDomainModal;
    const histBtn = container.querySelector('#tmSiteHistBtn');
    if (histBtn) histBtn.onclick = openSiteMailHistoryModal;
    const statsBtn = container.querySelector('#tmStatsBtn');
    if (statsBtn) statsBtn.onclick = openStatsModal;
    const rulesBtn = container.querySelector('#tmRulesBtn');
    if (rulesBtn) rulesBtn.onclick = openRulesModal;
    const blkBtn = container.querySelector('#tmBlockBtn');
    if (blkBtn) blkBtn.onclick = openBlocklistModal;
    const routeBotBtn = container.querySelector('#tmRouteBotBtn');
    if (routeBotBtn) routeBotBtn.onclick = () => routeAddressToBot(state.activeAddr);
    const cleanBtn = container.querySelector('#tmCleanBtn');
    if (cleanBtn) cleanBtn.onclick = openSafeCleanModal;
    const qrBtn = container.querySelector('#tmQrBtn');
    if (qrBtn) qrBtn.onclick = openAddrQrModal;
    const testBtn = container.querySelector('#tmTestOtpBtn');
    if (testBtn) testBtn.onclick = sendTestOtp;

    container.querySelectorAll('[data-f]').forEach((c) => (c.onclick = () => {
      state.filter = c.dataset.f;
      render();
    }));

    const inboxListEl = container.querySelector('.inbox-list');
    if (inboxListEl) inboxListEl.onclick = async (e) => {
      const otpBtn = e.target.closest('[data-motp]');
      if (otpBtn) {
        e.stopPropagation();
        const code = otpBtn.dataset.motp;
        const copied = await copyText(code);
        if (copied && pendingOtp?.otp === code) pendingOtp = null;
        try {
          const ok = await autofillOtpInActiveTab(code);
          if (ok) toast(`🔑 OTP ${code} অটো-ফিল ও কপি হয়েছে ⚡`);
          else toast(copied ? `✓ OTP কোড ${code} কপি হয়েছে!` : `OTP ${code} কপি ব্যর্থ হয়েছে — আবার ট্যাপ করুন`);
        } catch { toast(copied ? `✓ OTP কোড ${code} কপি হয়েছে!` : `OTP ${code} কপি ব্যর্থ হয়েছে — আবার ট্যাপ করুন`); }
        return;
      }
      const bgvBtn = e.target.closest('[data-bgverify]');
      if (bgvBtn) {
        e.stopPropagation();
        const url = bgvBtn.dataset.bgverify;
        bgvBtn.textContent = '⏳…';
        if (chrome.runtime?.sendMessage) {
          chrome.runtime.sendMessage({ type: 'QUICK_VERIFY_LINK', link: url }, (r) => {
            bgvBtn.textContent = r?.ok ? '✅ ডান' : '⚡ ভেরিফাই';
            toast(r?.ok ? '✅ ব্যাকগ্রাউন্ডে ভেরিফাই সম্পন্ন!' : 'ব্যাকগ্রাউন্ড ভেরিফাই ব্যর্থ — মেইল খুলে দেখুন');
          });
        } else {
          openUrl(url);
        }
        return;
      }
      const lnBtn = e.target.closest('[data-mlink]');
      if (lnBtn) {
        e.stopPropagation();
        openUrl(lnBtn.dataset.mlink);
        return;
      }
      const card = e.target.closest('.tm-msg-card');
      if (!card) return;
      const msg = state.messages.find((x) => x.id === card.dataset.mid);
      if (msg) openFullReader(msg);
    };
  }

  let initInflight = null;
  async function init() {
    if (initInflight) return initInflight;
    initInflight = doInit().finally(() => { initInflight = null; });
    return initInflight;
  }

  async function doInit() {
    if (state.initialized) {
      const latest = await getExtStorage(['clientId', 'activeAddr']);
      if (latest.clientId && latest.clientId !== state.clientId) {
        state.initialized = false;
        knownMsgIds = null;
      } else {
        if (latest.activeAddr && latest.activeAddr !== state.activeAddr) {
          state.activeAddr = latest.activeAddr;
          if (active) render();
        }
        fetchMessages(false);
        return;
      }
    }
    state.initialized = true;
    const st = await getExtStorage(['clientId', 'serverUrl', 'activeAddr', 'activeAddrId', 'recentAddrs', 'autoCopy', 'notify', 'sound', 'autoCleanReadMails', 'prefDomain', 'inboxCache', 'localReadIds']);
    if (Array.isArray(st.localReadIds)) state.localReadIds = st.localReadIds;
    state.autoCleanReadMails = Boolean(st.autoCleanReadMails);
    if (Array.isArray(st.inboxCache) && !state.messages.length) {
      const rSet = new Set(state.localReadIds || []);
      state.messages = st.inboxCache.map((m) => (rSet.has(m.id) ? { ...m, read: true } : m));
    }
    const inTg = Boolean(globalThis.window?.__omnikeyTg?.isTelegram);
    const tgUid = globalThis.window?.__omnikeyTg?.user?.id || globalThis.window?.Telegram?.WebApp?.initDataUnsafe?.user?.id;
    const tgCid = inTg && tgUid ? `tg_${tgUid}` : '';
    const isLegacyExtInTg = Boolean(tgCid && st.clientId === 'ext_dadcdae2840b34deb858e9dd12f42036');
    state.clientId = isLegacyExtInTg ? tgCid : (st.clientId || '');
    state.serverUrl = st.serverUrl || DEFAULT_SERVER;
    state.activeAddr = isLegacyExtInTg ? '' : (st.activeAddr || '');
    state.activeAddrId = isLegacyExtInTg ? '' : (st.activeAddrId || '');
    state.recentAddrs = isLegacyExtInTg ? [] : (st.recentAddrs || []);
    state.autoCopy = st.autoCopy !== undefined ? st.autoCopy : true;
    state.notify = st.notify !== undefined ? st.notify : true;
    state.sound = st.sound !== undefined ? st.sound : true;
    state.prefDomain = st.prefDomain !== undefined ? st.prefDomain : -1;

    if (!state.clientId || isLegacyExtInTg) {
      if (!state.clientId) {
        state.clientId = tgCid || TEMP_MAIL_CONFIG.defaultClientId || (() => {
          const bytes = new Uint8Array(16);
          crypto.getRandomValues(bytes);
          return 'ext_' + Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
        })();
      }
      await setExtStorage({ clientId: state.clientId, ...(isLegacyExtInTg ? { activeAddr: '', activeAddrId: '', recentAddrs: [] } : {}) });
    }
    if (active) render();

    try {
      const boot = await api('/api/bootstrap');
      state.domains = boot.domains || state.domains;
      state.prefDomain = boot.prefDomain !== undefined ? boot.prefDomain : state.prefDomain;
      state.sseToken = boot.sseToken || '';

      // Always verify activeAddr against live server so Render restarts / multi-browser switches never show a dead address!
      const addrList = await api('/api/addresses').catch(() => ({ addresses: [] }));
      const serverAddrs = addrList.addresses || [];
      state.addresses = serverAddrs;
      const matched = state.activeAddr && serverAddrs.find((x) => x.addr.toLowerCase() === state.activeAddr.toLowerCase());
      if (matched) {
        state.activeAddr = matched.addr;
        state.activeAddrId = matched.id;
      } else if (serverAddrs.length > 0) {
        state.activeAddr = serverAddrs[0].addr;
        state.activeAddrId = serverAddrs[0].id;
        state.recentAddrs = serverAddrs.slice(0, 8).map((x) => x.addr);
        await setExtStorage({ activeAddr: state.activeAddr, activeAddrId: state.activeAddrId, recentAddrs: state.recentAddrs });
        chrome.runtime?.sendMessage?.({ type: 'ADDRESS_CHANGED', addr: state.activeAddr }).catch?.(() => {});
      } else {
        await generateRandomAddress();
      }
      state.liveState = 'live';
      if (active) render();
      connectSSE();
      await fetchMessages(false);
    } catch {
      state.liveState = 'offline';
      if (active) render();
    }

    clearInterval(state.pollTimer);
    state.pollTimer = setInterval(() => {
      if (!active || document.hidden) return;
      const sseOpen = state.evtSource && state.evtSource.readyState === 1;
      const minGap = sseOpen ? 12000 : 2000;
      if (Date.now() - lastFetchAt >= minGap) fetchMessages(false);
    }, 2000);
    if (!state.visHooked) {
      state.visHooked = true;
      const wake = () => { if (active && !document.hidden) { if (!state.evtSource) connectSSE(); fetchMessages(false); } };
      document.addEventListener('visibilitychange', wake);
      window.addEventListener('focus', wake);
      window.addEventListener('online', wake);
    }
  }

  if (globalThis.chrome?.storage?.onChanged) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local') return;
      if (changes.clientId?.newValue && changes.clientId.newValue !== state.clientId) {
        state.clientId = changes.clientId.newValue;
        state.initialized = false;
        knownMsgIds = null;
        if (active) init();
      } else if (changes.activeAddr?.newValue && changes.activeAddr.newValue !== state.activeAddr) {
        state.activeAddr = changes.activeAddr.newValue;
        if (active) render();
        fetchMessages(false);
      }
    });
  }

  return {
    activate() {
      active = true;
      render();
      init().then(() => {
        if (active && !state.evtSource) connectSSE();
        if (active && !state.pollTimer) {
          state.pollTimer = setInterval(() => {
            if (!active || document.hidden) return;
            const sseOpen = state.evtSource && state.evtSource.readyState === 1;
            const minGap = sseOpen ? 12000 : 2000;
            if (Date.now() - lastFetchAt >= minGap) fetchMessages(false);
          }, 2000);
        }
      }).catch(() => {});
    },
    deactivate() {
      active = false;
      if (state.evtSource) { try { state.evtSource.close(); } catch {} state.evtSource = null; }
      clearInterval(state.pollTimer);
      state.pollTimer = null;
    },
    filterByAddress(addr) {
      state.searchOpen = true;
      state.filter = 'all';
      state.searchQuery = String(addr || '').trim();
      render();
      fetchMessages(true);
    },
    openServerConfig: openMailSettingsModal,
  };
}
