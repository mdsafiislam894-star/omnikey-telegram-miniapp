// OMNIKEY MAX — Telegram Mini App Runtime Shim & Native Capabilities Bridge
// Zero secrets in client code; delegates Bot Alerts to Cloudflare Worker using signed Telegram initData.
(function () {
  'use strict';

  const BOT_API_URL = 'https://omnikey-tg-bot.omnikey-mdsafi.workers.dev';

  async function sha256Hex(str) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(str || '')));
    return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
  }

  function extractOAuthState(hrefStr) {
    try {
      const u = new URL(hrefStr);
      const qs = u.searchParams.get('state');
      if (qs) return qs;
      const hs = new URLSearchParams(u.hash.replace(/^#/, '')).get('state');
      return hs || '';
    } catch { return ''; }
  }

  // Handle OAuth popup/tab/system-browser redirect callback back to Mini App (auto-returns to Telegram bot!)
  try {
    const isOAuthReturn = /[#&](access_token|error)=/.test(location.hash) || /[?&](code|error)=/.test(location.search);
    const hasOpener = Boolean(window.opener && window.opener !== window);
    const hasPending = Boolean(localStorage.getItem('__om_oauth_pending_v1'));
    const retState = extractOAuthState(location.href);
    if (isOAuthReturn && (hasOpener || hasPending || (window.top === window && retState))) {
      const payload = { __omOAuthReturnUrl: location.href, at: Date.now() };
      try { if (hasOpener) window.opener.postMessage(payload, location.origin); } catch (_) {}
      try {
        const ch = new BroadcastChannel('om_oauth_v1');
        ch.postMessage(payload);
        ch.close();
      } catch (_) {}
      try { localStorage.setItem('__om_oauth_ret_v1', JSON.stringify({ url: location.href, at: Date.now() })); } catch (_) {}

      const finishReturn = async () => {
        let returnMode = (!hasOpener && !hasPending && /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent)) ? 'tg' : 'close';
        if (retState) {
          try {
            const stateHash = await sha256Hex(retState);
            const res = await fetch(`${BOT_API_URL}/api/oauth-relay/push`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ stateHash, url: location.href }),
            });
            const data = await res.json().catch(() => null);
            if (data?.returnMode) returnMode = data.returnMode;
          } catch (_) {}
        }

        const msg = returnMode === 'tg'
          ? 'অটো Telegram বটে ফিরে যাচ্ছে... না গেলে নিচের বাটনে ট্যাপ করুন।'
          : 'লগইন সম্পন্ন হয়েছে! এই ট্যাবটি বন্ধ করে Telegram Web-এ ফিরে যান।';
        const renderDone = () => {
          document.body.innerHTML = `<div style="font-family:system-ui,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;background:#151311;color:#fff;text-align:center;padding:24px"><div style="max-width:340px"><div style="font-size:44px;margin-bottom:10px">✅</div><h2 style="margin:0 0 8px">Google লগইন সম্পন্ন!</h2><p style="opacity:.82;margin:0 0 18px;line-height:1.5">${msg}</p><a href="tg://resolve?domain=Omnikeypro_bot" style="display:inline-block;padding:12px 20px;border-radius:12px;background:#e5855f;color:#fff;text-decoration:none;font-weight:700">Telegram-এ ফিরে যান</a></div></div>`;
        };
        if (document.body) renderDone();
        else document.addEventListener('DOMContentLoaded', renderDone);

        if (returnMode === 'tg') {
          setTimeout(() => { try { location.href = 'tg://resolve?domain=Omnikeypro_bot'; } catch (_) {} }, 120);
          setTimeout(() => { try { window.close(); } catch (_) {} }, 1400);
        } else {
          setTimeout(() => { try { window.close(); } catch (_) {} }, 250);
        }
      };
      finishReturn();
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
  const LS_PREFIX = '__om_tg_st_v1:';
  const SS_PREFIX = '__om_tg_ss_v1:';
  const changeListeners = new Set();
  const msgListeners = new Set();

  const hasTgVer = (minVer) => {
    try { return Boolean(TG && (!TG.isVersionAtLeast || TG.isVersionAtLeast(minVer))); } catch { return false; }
  };

  if (TG) {
    try {
      TG.ready();
      TG.expand();
      if (TG.enableClosingConfirmation && hasTgVer('6.2')) TG.enableClosingConfirmation();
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
    getContexts(_filter, cb) {
      const res = [];
      if (typeof cb === 'function') { setTimeout(() => cb(res), 0); return; }
      return Promise.resolve(res);
    },
    onInstalled: { addListener() {}, removeListener() {} },
    onStartup: { addListener() {}, removeListener() {} },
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
      get(_id, cb) {
        const res = { id: 1, url: location.href, title: document.title, active: true };
        if (typeof cb === 'function') { setTimeout(() => cb(res), 0); return; }
        return Promise.resolve(res);
      },
      create({ url }, cb) {
        if (url) openExternal(url);
        const tab = { id: Date.now(), url: url || '' };
        if (typeof cb === 'function') { setTimeout(() => cb(tab), 0); return; }
        return Promise.resolve(tab);
      },
      remove(_id, cb) {
        if (typeof cb === 'function') { setTimeout(() => cb(), 0); return; }
        return Promise.resolve();
      },
      captureVisibleTab(_wid, _opts, cb) {
        const fn = typeof _opts === 'function' ? _opts : (typeof _wid === 'function' ? _wid : cb);
        if (typeof fn === 'function') { setTimeout(() => fn(''), 0); return; }
        return Promise.reject(new Error('Tab screen capture unsupported outside Chrome extension'));
      },
      sendMessage(_tabId, msg, cb) {
        const res = { ok: false };
        if (typeof cb === 'function') { setTimeout(() => cb(res), 0); return; }
        return Promise.resolve(res);
      },
      onActivated: { addListener() {}, removeListener() {} },
      onUpdated: { addListener() {}, removeListener() {} },
      onRemoved: { addListener() {}, removeListener() {} },
    },
    windows: { onFocusChanged: { addListener() {}, removeListener() {} } },
    action: {
      setBadgeText() { return Promise.resolve(); },
      setBadgeBackgroundColor() { return Promise.resolve(); },
      setBadgeTextColor() { return Promise.resolve(); },
      setTitle() { return Promise.resolve(); },
      openPopup() { return Promise.resolve(); },
    },
    notifications: { create() {}, clear() { return Promise.resolve(true); }, onClicked: { addListener() {}, removeListener() {} } },
    alarms: {
      get(_n, cb) { if (typeof cb === 'function') { setTimeout(() => cb(null), 0); return; } return Promise.resolve(null); },
      create() {},
      clear(_n, cb) { if (typeof cb === 'function') { setTimeout(() => cb(true), 0); return; } return Promise.resolve(true); },
      onAlarm: { addListener() {}, removeListener() {} },
    },
    contextMenus: { create() {}, update() {}, removeAll(cb) { cb?.(); }, onClicked: { addListener() {}, removeListener() {} } },
    permissions: {
      contains(_p, cb) { if (typeof cb === 'function') { setTimeout(() => cb(false), 0); return; } return Promise.resolve(false); },
      request(_p, cb) { if (typeof cb === 'function') { setTimeout(() => cb(false), 0); return; } return Promise.resolve(false); },
    },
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
        let reqState = extractOAuthState(url);
        let authUrl = url;
        if (!reqState) {
          try {
            const uObj = new URL(url);
            const sb = crypto.getRandomValues(new Uint8Array(16));
            reqState = Array.from(sb, (b) => b.toString(16).padStart(2, '0')).join('');
            uObj.searchParams.set('state', reqState);
            authUrl = uObj.toString();
          } catch (_) {}
        }

        try {
          localStorage.removeItem('__om_oauth_ret_v1');
          localStorage.setItem('__om_oauth_pending_v1', String(startedAt));
        } catch (_) {}

        // Mark returnMode ('tg' for native Telegram app external browser, 'close' for desktop browser popup)
        const inNativeTgWebView = Boolean(TG && TG.initData && window.parent === window && TG.openLink);
        const startOpen = () => {
          let opened = false;
          if (!inNativeTgWebView) {
            try {
              const w = window.open(authUrl, 'omnikey_oauth', 'width=520,height=700');
              if (w) opened = true;
            } catch (_) {}
          }
          if (!opened) {
            openExternal(authUrl);
          }
        };

        if (reqState) {
          sha256Hex(reqState).then(async (stateHash) => {
            try {
              await fetch(`${BOT_API_URL}/api/oauth-relay/mark`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ stateHash, returnMode: inNativeTgWebView ? 'tg' : 'close' }),
              });
            } catch (_) {}
            startOpen();
          }).catch(startOpen);
        } else {
          startOpen();
        }

        let done = false;
        let bc = null;
        let poll = null;
        let relayTimer = null;
        let timeoutId = null;

        const finish = (retUrl, errMsg) => {
          if (done) return;
          done = true;
          window.removeEventListener('message', onMsg);
          window.removeEventListener('storage', onStorage);
          try { bc?.close(); } catch (_) {}
          clearInterval(poll);
          clearInterval(relayTimer);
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

        // Worker Relay Pull (handles Brave Storage Partitioning & Telegram Mobile external browser return!)
        if (reqState) {
          sha256Hex(reqState).then((stateHash) => {
            if (done) return;
            const checkRelay = async () => {
              if (done) return;
              try {
                const r = await fetch(`${BOT_API_URL}/api/oauth-relay/pull`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ stateHash, initData: TG?.initData || '' }),
                });
                const d = await r.json().catch(() => null);
                if (d?.ok && d?.found && d?.url) finish(d.url);
              } catch (_) {}
            };
            relayTimer = setInterval(checkRelay, 1200);
          }).catch(() => {});
        }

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

  const hasNativeCloud = () => Boolean(TG?.CloudStorage && hasTgVer('6.9'));
  const hasWorkerCloud = () => Boolean(TG?.initData);
  const hasAnyCloud = () => hasNativeCloud() || hasWorkerCloud();

  // Telegram CloudStorage + authenticated Cloudflare Worker KV fallback (for v6.0 / web.telegram.org)
  async function tgCloudSet(key, valueStr) {
    if (hasNativeCloud()) {
      return await new Promise((resolve, reject) => {
        TG.CloudStorage.setItem(key, valueStr, (err, ok) => (err ? reject(new Error(err)) : resolve(ok)));
      });
    }
    if (hasWorkerCloud()) {
      const r = await fetch(`${BOT_API_URL}/api/tg-kv/set`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ initData: TG.initData, key, value: valueStr }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.ok) throw new Error(d.error || `Cloud KV HTTP ${r.status}`);
      return true;
    }
    localStorage.setItem('__om_local_cloud_v1:' + key, valueStr);
    return true;
  }

  async function tgCloudGet(key) {
    if (hasNativeCloud()) {
      return await new Promise((resolve, reject) => {
        TG.CloudStorage.getItem(key, (err, val) => (err ? reject(new Error(err)) : resolve(val || '')));
      });
    }
    if (hasWorkerCloud()) {
      const r = await fetch(`${BOT_API_URL}/api/tg-kv/get`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ initData: TG.initData, key }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.ok) throw new Error(d.error || `Cloud KV HTTP ${r.status}`);
      return String(d.value || '');
    }
    return localStorage.getItem('__om_local_cloud_v1:' + key) || '';
  }

  async function saveChunkedCloudBackup(jsonStr) {
    if (!hasNativeCloud() && hasWorkerCloud()) {
      await tgCloudSet('om_bk_full_v2', jsonStr);
      await tgCloudSet('om_bk_meta', JSON.stringify({ chunks: -1, at: Date.now(), mode: 'kv' }));
      return 1;
    }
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
    if (meta.mode === 'kv' || meta.chunks === -1) {
      const full = await tgCloudGet('om_bk_full_v2');
      return full ? { at: meta.at || 0, raw: full } : null;
    }
    const parts = [];
    for (let i = 0; i < Number(meta.chunks || 0); i++) {
      parts.push(await tgCloudGet(`om_bk_${i}`));
    }
    return { at: meta.at || 0, raw: parts.join('') };
  }

  async function getCloudBackupMeta() {
    try {
      if (!hasAnyCloud() && !localStorage.getItem('__om_local_cloud_v1:om_bk_meta')) return null;
      const raw = await tgCloudGet('om_bk_meta');
      return raw ? JSON.parse(raw) : null;
    } catch { return null; }
  }

  async function syncSessionMirror() {
    if (!hasAnyCloud()) return false;
    try {
      const st = await localArea.get([
        'vkBgDriveSession_v1',
        'dropkey_google_token_v8',
        'vkBgSyncWrapKey_v1',
        'omOauthSecretEnv_v1',
        'omOauthRefreshEnv_v1',
        'authproPinEnabled',
        'clientId',
      ]);
      const payload = {
        g: localStorage.getItem('authpro.google.v1') || null,
        sm: localStorage.getItem('authpro.syncmeta.v1') || null,
        cid: localStorage.getItem('authpro.clientid.v1') || null,
        pass: st.authproPinEnabled ? null : (localStorage.getItem('authpro.pass.v1') || null),
        bg: st.vkBgDriveSession_v1 || null,
        dk: st.dropkey_google_token_v8 || null,
        wk: st.vkBgSyncWrapKey_v1 || null,
        rs: st.omOauthSecretEnv_v1 || null,
        rr: st.omOauthRefreshEnv_v1 || null,
        mcid: st.clientId || null,
        at: Date.now(),
      };
      const raw = JSON.stringify(payload);
      if (raw.length <= 3950) {
        await tgCloudSet('om_tg_sess_v1', raw);
      }
      return true;
    } catch { return false; }
  }

  async function hydrateSession() {
    if (!hasAnyCloud()) return false;
    try {
      const raw = await tgCloudGet('om_tg_sess_v1');
      if (!raw) return false;
      const p = JSON.parse(raw);
      let restored = false;
      if (p.g && !localStorage.getItem('authpro.google.v1')) {
        localStorage.setItem('authpro.google.v1', p.g);
        restored = true;
      }
      if (p.sm && !localStorage.getItem('authpro.syncmeta.v1')) localStorage.setItem('authpro.syncmeta.v1', p.sm);
      if (p.cid && !localStorage.getItem('authpro.clientid.v1')) localStorage.setItem('authpro.clientid.v1', p.cid);
      if (p.pass && !localStorage.getItem('authpro.pass.v1')) localStorage.setItem('authpro.pass.v1', p.pass);

      const cur = await localArea.get(['vkBgDriveSession_v1', 'dropkey_google_token_v8', 'vkBgSyncWrapKey_v1', 'omOauthSecretEnv_v1', 'omOauthRefreshEnv_v1', 'clientId']);
      const patch = {};
      if (p.bg && !cur.vkBgDriveSession_v1) { patch.vkBgDriveSession_v1 = p.bg; restored = true; }
      if (p.dk && !cur.dropkey_google_token_v8) { patch.dropkey_google_token_v8 = p.dk; restored = true; }
      if (p.wk && !cur.vkBgSyncWrapKey_v1) { patch.vkBgSyncWrapKey_v1 = p.wk; restored = true; }
      if (p.rs && !cur.omOauthSecretEnv_v1) { patch.omOauthSecretEnv_v1 = p.rs; restored = true; }
      if (p.rr && !cur.omOauthRefreshEnv_v1) { patch.omOauthRefreshEnv_v1 = p.rr; restored = true; }
      if (p.mcid && !cur.clientId) patch.clientId = p.mcid;
      if (Object.keys(patch).length) await localArea.set(patch);
      return restored;
    } catch { return false; }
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
    if (!TG || !hasTgVer('6.1')) return;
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
        if (!TG?.HapticFeedback || !hasTgVer('6.1')) return;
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
    syncSessionMirror,
    hydrateSession,
  };
})();
