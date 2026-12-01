// OMNIKEY MAX — Telegram Mini App Runtime Shim & Native Capabilities Bridge
// Zero secrets in client code; delegates Bot Alerts to Cloudflare Worker using signed Telegram initData.
(function () {
  'use strict';

  // Handle OAuth popup/tab redirect callback back to Mini App (works even if COOP severs window.opener)
  try {
    const isOAuthReturn = /[#&](access_token|error)=/.test(location.hash) || /[?&](code|error)=/.test(location.search);
    const hasOpener = Boolean(window.opener && window.opener !== window);
    const hasPending = Boolean(localStorage.getItem('__om_oauth_pending_v1'));
    if (isOAuthReturn && (hasOpener || (window.top === window && hasPending))) {
      const payload = { __omOAuthReturnUrl: location.href, at: Date.now() };
      try { if (hasOpener) window.opener.postMessage(payload, location.origin); } catch (_) {}
      try {
        const ch = new BroadcastChannel('om_oauth_v1');
        ch.postMessage(payload);
        ch.close();
      } catch (_) {}
      try { localStorage.setItem('__om_oauth_ret_v1', JSON.stringify({ url: location.href, at: Date.now() })); } catch (_) {}
      document.addEventListener('DOMContentLoaded', () => {
        document.body.innerHTML = '<div style="font-family:system-ui,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;background:#151311;color:#fff;text-align:center;padding:24px"><div><h2 style="margin:0 0 8px">✅ Google লগইন সম্পন্ন!</h2><p style="opacity:.8;margin:0">এই ট্যাবটি স্বয়ংক্রিয়ভাবে বন্ধ না হলে ম্যানুয়ালি বন্ধ করে OMNIKEY-তে ফিরে যান।</p></div></div>';
      });
      setTimeout(() => { try { window.close(); } catch (_) {} }, 180);
      return;
    }
  } catch (_) {}

  // Inside sub-iframes (DropKey / Safi), inherit parent window's unified chrome shim
  if (window.parent && window.parent !== window) {
    try {
      if (window.parent.chrome && window.parent.__omnikeyTgShim) {
        window.chrome = window.parent.chrome;
        window.__omnikeyTgShim = window.parent.__omnikeyTgShim;
        window.__omnikeyTg = window.parent.__omnikeyTg;
        return;
      }
    } catch (_) {}
  }

  const TG = (typeof window !== 'undefined' && window.Telegram && window.Telegram.WebApp) ? window.Telegram.WebApp : null;
  const BOT_API_URL = 'https://omnikey-tg-bot.omnikey-mdsafi.workers.dev';
  const LS_PREFIX = '__om_tg_st_v1:';
  const SS_PREFIX = '__om_tg_ss_v1:';
  const changeListeners = new Set();
  const msgListeners = new Set();

  if (TG) {
    try {
      TG.ready();
      TG.expand();
      if (TG.enableClosingConfirmation) TG.enableClosingConfirmation();
    } catch (_) {}
  }

  function readStore(prefix, storageObj, keys) {
    const out = {};
    if (keys == null) {
      for (let i = 0; i < storageObj.length; i++) {
        const k = storageObj.key(i);
        if (k && k.startsWith(prefix)) {
          const shortKey = k.slice(prefix.length);
          try { out[shortKey] = JSON.parse(storageObj.getItem(k)); } catch { out[shortKey] = storageObj.getItem(k); }
        }
      }
      return out;
    }
    const arr = Array.isArray(keys) ? keys : (typeof keys === 'string' ? [keys] : Object.keys(keys));
    for (const k of arr) {
      const raw = storageObj.getItem(prefix + k);
      if (raw !== null) {
        try { out[k] = JSON.parse(raw); } catch { out[k] = raw; }
      } else if (keys && !Array.isArray(keys) && typeof keys === 'object' && k in keys) {
        out[k] = keys[k];
      }
    }
    return out;
  }

  function writeStore(prefix, storageObj, areaName, obj) {
    const changes = {};
    for (const [k, v] of Object.entries(obj || {})) {
      const oldRaw = storageObj.getItem(prefix + k);
      let oldVal;
      try { oldVal = oldRaw !== null ? JSON.parse(oldRaw) : undefined; } catch { oldVal = oldRaw; }
      if (v === undefined) {
        storageObj.removeItem(prefix + k);
      } else {
        storageObj.setItem(prefix + k, JSON.stringify(v));
      }
      changes[k] = { oldValue: oldVal, newValue: v };
    }
    if (Object.keys(changes).length) {
      for (const fn of changeListeners) {
        try { fn(changes, areaName); } catch (_) {}
      }
    }
  }

  function removeStore(prefix, storageObj, areaName, keys) {
    const arr = Array.isArray(keys) ? keys : [keys];
    const changes = {};
    for (const k of arr) {
      const oldRaw = storageObj.getItem(prefix + k);
      if (oldRaw !== null) {
        let oldVal;
        try { oldVal = JSON.parse(oldRaw); } catch { oldVal = oldRaw; }
        storageObj.removeItem(prefix + k);
        changes[k] = { oldValue: oldVal, newValue: undefined };
      }
    }
    if (Object.keys(changes).length) {
      for (const fn of changeListeners) {
        try { fn(changes, areaName); } catch (_) {}
      }
    }
  }

  const localArea = {
    get(keys, cb) {
      const res = readStore(LS_PREFIX, localStorage, keys);
      if (typeof cb === 'function') { setTimeout(() => cb(res), 0); return; }
      return Promise.resolve(res);
    },
    set(obj, cb) {
      writeStore(LS_PREFIX, localStorage, 'local', obj);
      if (typeof cb === 'function') { setTimeout(() => cb(), 0); return; }
      return Promise.resolve();
    },
    remove(keys, cb) {
      removeStore(LS_PREFIX, localStorage, 'local', keys);
      if (typeof cb === 'function') { setTimeout(() => cb(), 0); return; }
      return Promise.resolve();
    },
  };

  const sessionArea = {
    get(keys, cb) {
      const res = readStore(SS_PREFIX, sessionStorage, keys);
      if (typeof cb === 'function') { setTimeout(() => cb(res), 0); return; }
      return Promise.resolve(res);
    },
    set(obj, cb) {
      writeStore(SS_PREFIX, sessionStorage, 'session', obj);
      if (typeof cb === 'function') { setTimeout(() => cb(), 0); return; }
      return Promise.resolve();
    },
    remove(keys, cb) {
      removeStore(SS_PREFIX, sessionStorage, 'session', keys);
      if (typeof cb === 'function') { setTimeout(() => cb(), 0); return; }
      return Promise.resolve();
    },
  };

  const baseUrl = (() => {
    try {
      const u = new URL(location.href);
      u.search = '';
      u.hash = '';
      return u.href.replace(/\/[^/]*\.html$/i, '/');
    } catch { return './'; }
  })();

  function openExternal(url) {
    if (!/^https?:\/\//i.test(url || '')) return;
    if (TG && TG.openLink) {
      try { TG.openLink(url); return; } catch (_) {}
    }
    window.open(url, '_blank', 'noopener');
  }

  const runtimeShim = {
    id: 'omnikey-telegram-miniapp',
    lastError: null,
    getURL(p = '') {
      return baseUrl + String(p || '').replace(/^\/+/, '');
    },
    onMessage: {
      addListener(fn) { if (typeof fn === 'function') msgListeners.add(fn); },
      removeListener(fn) { msgListeners.delete(fn); },
    },
    sendMessage(msg, cb) {
      const exec = async () => {
        if (typeof window.__omnikeyTgBgDispatch === 'function') {
          return await window.__omnikeyTgBgDispatch(msg);
        }
        return { ok: false };
      };
      const pr = exec().then((res) => {
        if (typeof cb === 'function') cb(res);
        return res;
      }).catch((err) => {
        const fail = { ok: false, error: String(err?.message || err) };
        if (typeof cb === 'function') cb(fail);
        return fail;
      });
      return typeof cb === 'function' ? undefined : pr;
    },
  };

  const chromeShim = {
    storage: {
      local: localArea,
      session: sessionArea,
      onChanged: {
        addListener(fn) { if (typeof fn === 'function') changeListeners.add(fn); },
        removeListener(fn) { changeListeners.delete(fn); },
      },
    },
    runtime: runtimeShim,
    tabs: {
      query(_q, cb) {
        const res = [{ id: 1, url: location.href, title: document.title, active: true }];
        if (typeof cb === 'function') { setTimeout(() => cb(res), 0); return; }
        return Promise.resolve(res);
      },
      create({ url }, cb) {
        if (url) openExternal(url);
        const tab = { id: Date.now(), url: url || '' };
        if (typeof cb === 'function') { setTimeout(() => cb(tab), 0); return; }
        return Promise.resolve(tab);
      },
      sendMessage(_tabId, msg, cb) {
        const res = { ok: false };
        if (typeof cb === 'function') { setTimeout(() => cb(res), 0); return; }
        return Promise.resolve(res);
      },
      onActivated: { addListener() {} },
      onUpdated: { addListener() {}, removeListener() {} },
    },
    windows: { onFocusChanged: { addListener() {} } },
    action: { setBadgeText() { return Promise.resolve(); }, setBadgeBackgroundColor() { return Promise.resolve(); }, setTitle() { return Promise.resolve(); } },
    notifications: { create() {} },
    alarms: { get(_n, cb) { cb?.(null); }, create() {}, clear() { return Promise.resolve(); }, onAlarm: { addListener() {} } },
    contextMenus: { create() {}, update() {}, removeAll(cb) { cb?.(); }, onClicked: { addListener() {} } },
    sidePanel: null,
    scripting: null,
    identity: {
      getRedirectURL() {
        return baseUrl;
      },
      launchWebAuthFlow({ url, interactive }, cb) {
        if (!interactive) {
          chromeShim.runtime.lastError = { message: 'Silent OAuth unsupported inside webview without refresh_token' };
          cb?.(undefined);
          return;
        }
        chromeShim.runtime.lastError = null;
        const startedAt = Date.now();
        try {
          localStorage.removeItem('__om_oauth_ret_v1');
          localStorage.setItem('__om_oauth_pending_v1', String(startedAt));
        } catch (_) {}

        let opened = false;
        try {
          const w = window.open(url, 'omnikey_oauth', 'width=520,height=700');
          if (w) opened = true;
        } catch (_) {}
        if (!opened) {
          openExternal(url);
        }

        let done = false;
        let bc = null;
        let poll = null;
        let timeoutId = null;

        const finish = (retUrl, errMsg) => {
          if (done) return;
          done = true;
          window.removeEventListener('message', onMsg);
          window.removeEventListener('storage', onStorage);
          try { bc?.close(); } catch (_) {}
          clearInterval(poll);
          clearTimeout(timeoutId);
          try { localStorage.removeItem('__om_oauth_pending_v1'); } catch (_) {}
          if (retUrl) {
            chromeShim.runtime.lastError = null;
            cb?.(retUrl);
          } else {
            chromeShim.runtime.lastError = { message: errMsg || 'সাইন-ইন সম্পন্ন হয়নি — Redirect URI সেটআপ যাচাই করুন' };
            cb?.(undefined);
          }
        };

        const onMsg = (ev) => {
          if (ev.origin !== location.origin || !ev.data?.__omOAuthReturnUrl) return;
          finish(ev.data.__omOAuthReturnUrl);
        };
        const onStorage = (ev) => {
          if (ev.key !== '__om_oauth_ret_v1' || !ev.newValue) return;
          try {
            const p = JSON.parse(ev.newValue);
            if (p?.url && Number(p.at || 0) >= startedAt) finish(p.url);
          } catch (_) {}
        };
        window.addEventListener('message', onMsg);
        window.addEventListener('storage', onStorage);
        try {
          bc = new BroadcastChannel('om_oauth_v1');
          bc.onmessage = (ev) => {
            if (ev.data?.__omOAuthReturnUrl) finish(ev.data.__omOAuthReturnUrl);
          };
        } catch (_) {}

        poll = setInterval(() => {
          try {
            const raw = localStorage.getItem('__om_oauth_ret_v1');
            if (raw) {
              const p = JSON.parse(raw);
              if (p?.url && Number(p.at || 0) >= startedAt) {
                localStorage.removeItem('__om_oauth_ret_v1');
                finish(p.url);
              }
            }
          } catch (_) {}
        }, 450);

        timeoutId = setTimeout(() => {
          finish(undefined, 'লগইন টাইম-আউট — পপআপ/Redirect URI কনফিগারেশন পরীক্ষা করুন');
        }, 120000);
      },
    },
  };

  window.chrome = chromeShim;
  window.__omnikeyTgShim = {
    broadcastRuntimeMessage(msg) {
      for (const fn of msgListeners) {
        try { fn(msg, { id: runtimeShim.id }, () => {}); } catch (_) {}
      }
    },
  };

  // Telegram CloudStorage chunked wrapper (4096 chars per key limit, up to 1024 keys)
  function tgCloudSet(key, valueStr) {
    return new Promise((resolve, reject) => {
      if (!TG?.CloudStorage) return reject(new Error('Telegram CloudStorage পাওয়া যায়নি'));
      TG.CloudStorage.setItem(key, valueStr, (err, ok) => (err ? reject(new Error(err)) : resolve(ok)));
    });
  }
  function tgCloudGet(key) {
    return new Promise((resolve, reject) => {
      if (!TG?.CloudStorage) return reject(new Error('Telegram CloudStorage পাওয়া যায়নি'));
      TG.CloudStorage.getItem(key, (err, val) => (err ? reject(new Error(err)) : resolve(val || '')));
    });
  }

  async function saveChunkedCloudBackup(jsonStr) {
    const CHUNK = 3600;
    const total = Math.ceil(jsonStr.length / CHUNK);
    if (total > 120) throw new Error('ব্যাকআপ সাইজ Telegram Cloud সীমা ছাড়িয়েছে');
    await tgCloudSet('om_bk_meta', JSON.stringify({ chunks: total, at: Date.now() }));
    for (let i = 0; i < total; i++) {
      await tgCloudSet(`om_bk_${i}`, jsonStr.slice(i * CHUNK, (i + 1) * CHUNK));
    }
    return total;
  }

  async function loadChunkedCloudBackup() {
    const metaRaw = await tgCloudGet('om_bk_meta');
    if (!metaRaw) return null;
    const meta = JSON.parse(metaRaw);
    const parts = [];
    for (let i = 0; i < Number(meta.chunks || 0); i++) {
      parts.push(await tgCloudGet(`om_bk_${i}`));
    }
    return { at: meta.at || 0, raw: parts.join('') };
  }

  async function getCloudBackupMeta() {
    try {
      const raw = await tgCloudGet('om_bk_meta');
      return raw ? JSON.parse(raw) : null;
    } catch { return null; }
  }

  // Telegram Theme Chrome color synchronization
  const THEME_COLORS = {
    claude: { dark: '#151311', light: '#fbf7f2' },
    noir:   { dark: '#09090b', light: '#faf8f2' },
    nebula: { dark: '#0c0a1e', light: '#f8f6ff' },
    rose:   { dark: '#180d12', light: '#fff6f8' },
    arctic: { dark: '#07131b', light: '#f2fafe' },
    forest: { dark: '#08120d', light: '#f3faf5' },
  };
  function syncTelegramChromeColors() {
    if (!TG) return;
    try {
      const mode = document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
      const pal = document.documentElement.getAttribute('data-palette') || 'claude';
      const hex = (THEME_COLORS[pal] || THEME_COLORS.claude)[mode];
      TG.setHeaderColor?.(hex);
      TG.setBackgroundColor?.(hex);
    } catch (_) {}
  }

  if (typeof MutationObserver !== 'undefined') {
    new MutationObserver(syncTelegramChromeColors).observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme', 'data-palette'],
    });
  }

  window.__omnikeyTg = {
    isTelegram: Boolean(TG && TG.initData),
    webApp: TG,
    botApiUrl: BOT_API_URL,
    user: TG?.initDataUnsafe?.user || null,
    haptic(kind = 'light') {
      try {
        if (!TG?.HapticFeedback) return;
        if (kind === 'success' || kind === 'error' || kind === 'warning') TG.HapticFeedback.notificationOccurred(kind);
        else TG.HapticFeedback.impactOccurred(kind);
      } catch (_) {}
    },
    scanQrPopup(text = '2FA বা Google Authenticator QR স্ক্যান করুন') {
      return new Promise((resolve, reject) => {
        if (!TG?.showScanQrPopup) return reject(new Error('Telegram ক্যামেরা QR স্ক্যানার এই ডিভাইসে সাপোর্ট করছে না'));
        let settled = false;
        const onText = (ev) => {
          const data = typeof ev === 'string' ? ev : ev?.data;
          if (!data || settled) return;
          settled = true;
          try { TG.closeScanQrPopup?.(); } catch (_) {}
          try { TG.offEvent?.('qrTextReceived', onText); } catch (_) {}
          window.__omnikeyTg.haptic('success');
          resolve(String(data));
          return true;
        };
        TG.showScanQrPopup({ text }, onText);
      });
    },
    authenticateBiometric(reason = 'OMNIKEY ভল্ট আনলক করুন') {
      return new Promise((resolve) => {
        const bm = TG?.BiometricManager;
        if (!bm) return resolve({ ok: false, reason: 'unavailable' });
        const runAuth = () => {
          if (!bm.isInited || !bm.isBiometricAvailable) return resolve({ ok: false, reason: 'unavailable' });
          const doAuth = () => bm.authenticate({ reason }, (ok) => resolve({ ok: Boolean(ok) }));
          if (!bm.isAccessGranted) {
            bm.requestAccess({ reason: 'ভল্ট আনলকের জন্য বায়োমেট্রিক অনুমতি প্রয়োজন' }, (granted) => {
              if (!granted) return resolve({ ok: false, reason: 'denied' });
              doAuth();
            });
          } else {
            doAuth();
          }
        };
        if (!bm.isInited) bm.init(runAuth);
        else runAuth();
      });
    },
    saveCloudBackup: saveChunkedCloudBackup,
    loadCloudBackup: loadChunkedCloudBackup,
    getCloudBackupMeta,
    async setBotMailAlerts(enabled, clientId, serverUrl) {
      if (!TG?.initData) throw new Error('এটি শুধু Telegram Mini App-এর ভেতরে কাজ করে');
      const r = await fetch(`${BOT_API_URL}/api/subscribe`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ initData: TG.initData, enabled: Boolean(enabled), clientId, serverUrl }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.ok) throw new Error(d.error || `HTTP ${r.status}`);
      return d;
    },
    async getBotMailAlertStatus() {
      if (!TG?.initData) return { ok: false, linked: false };
      const r = await fetch(`${BOT_API_URL}/api/status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ initData: TG.initData }),
      });
      return r.json().catch(() => ({ ok: false }));
    },
    openExternal,
    syncChromeColors: syncTelegramChromeColors,
  };
})();
