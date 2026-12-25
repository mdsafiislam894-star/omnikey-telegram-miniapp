/**
 * DropKey Pro v9.0.0 — Hardened Content Script (Isolated World)
 * - Closed Shadow DOM (mode: 'closed') + strict e.isTrusted checks (blocks synthetic page JS extraction!)
 * - Real computed-style visibility check (blocks opacity:0 / hidden honeypot fields!)
 * - Fixed "Email address" & Bengali "খুঁজুন" detection + excludes new-password / signup forms from old password autofill
 * - Server-side Passkey PIN verification (PIN never sent to content script!) + whitelisted message fields
 * - Immediate __dkAck response for 1.2s stale-hook protection + throttled late-injection-safe MutationObserver
 */
(function () {
  'use strict';

  if (window.__dropkeyContentLoaded) return;
  window.__dropkeyContentLoaded = true;

  let activeInput = null;
  let shadowRoot = null;
  let hostEl = null;
  let dropdownEl = null;
  let badgeBtn = null;
  let blurHideTimer = null;
  let activePasskeyModal = null;
  let conditionalPayload = null;
  let lastFilledKey = '';
  let lastScanAt = 0;
  let observerAttached = false;
  let dkSiteDisabled = false;
  try {
    const chkHost = (list) => {
      const h = (location.hostname || '').toLowerCase().replace(/^www\./, '');
      return Array.isArray(list) && list.some((d) => { const c = String(d || '').toLowerCase().replace(/^www\./, '').trim(); return c && (h === c || h.endsWith('.' + c)); });
    };
    chrome.storage?.local?.get?.(['omDisabledHosts_v1'], (r) => {
      dkSiteDisabled = chkHost(r?.omDisabledHosts_v1);
      if (dkSiteDisabled) hideBadge();
    });
    chrome.storage?.onChanged?.addListener?.((ch, area) => {
      if (area === 'local' && ch.omDisabledHosts_v1) {
        dkSiteDisabled = chkHost(ch.omDisabledHosts_v1.newValue);
        if (dkSiteDisabled) hideBadge();
      }
    });
  } catch (_) {}
  let settingsCache = {
    smartAutoFill: false,
    autofillOverlay: true,
    autoSavePrompt: true,
    passkeyIntercept: true,
    passkeyPinRequired: true,
    passkeyPinLength: 4,
    phishingGuard: true,
    remoteFavicons: false,
    clipboardClearSeconds: 30
  };

  const EMAIL_HINT_KEY = 'dk_last_email_hint';

  function sendBg(msg) {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(msg, (res) => {
          if (chrome.runtime.lastError) return resolve({ ok: false });
          resolve(res || { ok: false });
        });
      } catch (_) {
        resolve({ ok: false });
      }
    });
  }

  function escapeHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function avatarHtml(host, label) {
    const _t = String(label || host || '').trim(); const ch = escapeHtml((_t ? _t[0] : '?').toUpperCase());
    if (settingsCache.remoteFavicons && host && host !== 'localhost') {
      const url = `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=64`;
      return `<div class="dk-avatar"><img src="${url}" alt="${ch}"></div>`;
    }
    return `<div class="dk-avatar dk-mono">${ch}</div>`;
  }

  const DK_PALETTES = {
    claude: {
      dark:  { g1: '#ee9a74', g2: '#cc6240', accent: '#e5855f', bg: 'rgba(28,27,25,.97)', card: '#262421', text: '#f3efe6', muted: '#b5afa4', border: 'rgba(229,133,95,.36)', glow: 'rgba(229,133,95,.38)' },
      light: { g1: '#da7a58', g2: '#bb5434', accent: '#c4623f', bg: 'rgba(255,253,249,.98)', card: '#f4f1ea', text: '#2b2822', muted: '#6e685d', border: 'rgba(196,98,63,.30)', glow: 'rgba(196,98,63,.34)' },
    },
    noir: {
      dark:  { g1: '#f3d890', g2: '#b9892f', accent: '#e6c06b', bg: 'rgba(9,9,11,.97)', card: '#18181b', text: '#f6f0e0', muted: '#b4a98f', border: 'rgba(230,192,107,.40)', glow: 'rgba(230,192,107,.38)' },
      light: { g1: '#b98a2b', g2: '#86600f', accent: '#8e6818', bg: 'rgba(252,250,245,.98)', card: '#f5f2ea', text: '#1d1a14', muted: '#69614f', border: 'rgba(142,104,24,.30)', glow: 'rgba(142,104,24,.34)' },
    },
    nebula: {
      dark:  { g1: '#8c7bff', g2: '#c25ef2', accent: '#9d8fff', bg: 'rgba(12,10,30,.97)', card: '#191538', text: '#eeeaff', muted: '#a9a2cc', border: 'rgba(157,143,255,.36)', glow: 'rgba(157,143,255,.38)' },
      light: { g1: '#6e59f0', g2: '#a548df', accent: '#5b44dc', bg: 'rgba(252,251,255,.98)', card: '#f3f0ff', text: '#1f1842', muted: '#635c85', border: 'rgba(91,68,220,.28)', glow: 'rgba(91,68,220,.34)' },
    },
    rose: {
      dark:  { g1: '#f76a9b', g2: '#ff8d6b', accent: '#f77ea8', bg: 'rgba(24,13,18,.97)', card: '#291720', text: '#ffeff4', muted: '#c7a4b1', border: 'rgba(247,126,168,.36)', glow: 'rgba(247,126,168,.38)' },
      light: { g1: '#e0457b', g2: '#ef6a5b', accent: '#c92c62', bg: 'rgba(255,251,252,.98)', card: '#fff4f7', text: '#3b1623', muted: '#7c5362', border: 'rgba(201,44,98,.28)', glow: 'rgba(201,44,98,.34)' },
    },
    arctic: {
      dark:  { g1: '#46d2f2', g2: '#4a9bf5', accent: '#3fcbee', bg: 'rgba(7,19,27,.97)', card: '#102432', text: '#e7f7fd', muted: '#95b9c9', border: 'rgba(63,203,238,.36)', glow: 'rgba(63,203,238,.38)' },
      light: { g1: '#1597c6', g2: '#2563d8', accent: '#0b78a3', bg: 'rgba(248,253,255,.98)', card: '#eef8fc', text: '#0d2733', muted: '#4d6f80', border: 'rgba(11,120,163,.28)', glow: 'rgba(11,120,163,.34)' },
    },
    forest: {
      dark:  { g1: '#4bd18a', g2: '#a6d046', accent: '#52d58f', bg: 'rgba(8,18,13,.97)', card: '#13261c', text: '#e9f4ed', muted: '#99b8a5', border: 'rgba(82,213,143,.36)', glow: 'rgba(82,213,143,.38)' },
      light: { g1: '#24985b', g2: '#5f9b1f', accent: '#1b7a47', bg: 'rgba(249,253,250,.98)', card: '#eff6f0', text: '#14291b', muted: '#526f5c', border: 'rgba(27,122,71,.28)', glow: 'rgba(27,122,71,.34)' },
    },
  };
  let dkTheme = { theme: 'dark', palette: 'claude' };
  function applyDkShadowTheme() {
    if (!hostEl) return;
    const pal = DK_PALETTES[dkTheme.palette] || DK_PALETTES.claude;
    const c = pal[dkTheme.theme === 'light' ? 'light' : 'dark'];
    hostEl.style.setProperty('--dk-g1', c.g1);
    hostEl.style.setProperty('--dk-g2', c.g2);
    hostEl.style.setProperty('--dk-accent', c.accent);
    hostEl.style.setProperty('--dk-bg', c.bg);
    hostEl.style.setProperty('--dk-card', c.card);
    hostEl.style.setProperty('--dk-text', c.text);
    hostEl.style.setProperty('--dk-muted', c.muted);
    hostEl.style.setProperty('--dk-border', c.border);
    hostEl.style.setProperty('--dk-glow', c.glow);
  }
  try {
    chrome.storage?.local?.get?.(['omnikeyThemePrefs'], (r) => {
      if (r?.omnikeyThemePrefs) { dkTheme = { ...dkTheme, ...r.omnikeyThemePrefs }; applyDkShadowTheme(); }
    });
    chrome.storage?.onChanged?.addListener?.((changes, area) => {
      if (area === 'local' && changes.omnikeyThemePrefs?.newValue) {
        dkTheme = { ...dkTheme, ...changes.omnikeyThemePrefs.newValue };
        applyDkShadowTheme();
      }
    });
  } catch (_) {}

  function ensureShadowHost() {
    if (shadowRoot && hostEl && document.documentElement.contains(hostEl)) return shadowRoot;
    hostEl = document.createElement('div');
    hostEl.id = 'dropkey-pro-overlay-host';
    hostEl.style.cssText = 'position:fixed;top:0;left:0;width:0;height:0;z-index:2147483647;pointer-events:none;';
    (document.body || document.documentElement).appendChild(hostEl);
    // Closed Shadow DOM prevents malicious page JS from inspecting or synthesizing clicks inside our UI
    shadowRoot = hostEl.attachShadow({ mode: 'closed' });

    const style = document.createElement('style');
    style.textContent = `
      * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Hind Siliguri", Roboto, sans-serif; }
      .dk-badge {
        position: fixed; width: 24px; height: 24px; border-radius: 50% 50% 50% 10%; transform: rotate(-45deg);
        background: linear-gradient(135deg, var(--dk-g1, #da7a58) 0%, var(--dk-g2, #bb5434) 100%);
        border: 1.5px solid rgba(255,255,255,0.95);
        box-shadow: 0 3px 12px var(--dk-glow, rgba(196, 98, 63, 0.36)), inset 0 2px 4px rgba(255,255,255,0.55);
        cursor: pointer; pointer-events: auto; display: flex; align-items: center; justify-content: center;
        transition: transform 0.14s ease; z-index: 2147483647;
      }
      .dk-badge:hover { transform: rotate(-45deg) scale(1.13); }
      .dk-badge svg { transform: rotate(45deg); width: 12px; height: 12px; fill: #fff; }

      .dk-panel {
        position: fixed; width: 326px; max-height: 390px; overflow-y: auto; border-radius: 20px;
        background: var(--dk-bg, rgba(255, 253, 249, 0.98)); backdrop-filter: blur(22px) saturate(180%);
        border: 1px solid var(--dk-border, rgba(196, 98, 63, 0.3));
        box-shadow: 0 20px 50px rgba(0, 0, 0, 0.26);
        color: var(--dk-text, #2b2822); padding: 12px; pointer-events: auto; animation: dkPop 0.15s cubic-bezier(.22,1,.36,1);
      }
      @keyframes dkPop { from { opacity: 0; transform: translateY(-6px) scale(0.97); } to { opacity: 1; transform: translateY(0) scale(1); } }
      @keyframes dkShake { 0%,100% { transform: translateX(0); } 25% { transform: translateX(-6px); } 75% { transform: translateX(6px); } }
      .dk-shake { animation: dkShake 0.26s ease; }

      .dk-head { display: flex; align-items: center; justify-content: space-between; padding: 4px 6px 9px; border-bottom: 1px solid rgba(15,23,42,0.08); margin-bottom: 8px; }
      .dk-brand { display: flex; align-items: center; gap: 8px; font-weight: 800; font-size: 13px; color: var(--dk-text, #2b2822); }
      .dk-drop-mini { width: 18px; height: 18px; border-radius: 50% 50% 50% 8%; transform: rotate(-45deg); background: linear-gradient(135deg, var(--dk-g1, #da7a58), var(--dk-g2, #bb5434)); box-shadow: inset 0 1px 3px rgba(255,255,255,0.85); }
      .dk-warn { background: #fef2f2; border: 1px solid #fecaca; color: #b91c1c; font-size: 11px; font-weight: 600; padding: 7px 10px; border-radius: 12px; margin-bottom: 8px; line-height: 1.4; }
      .dk-item { display: flex; align-items: center; gap: 10px; padding: 9px 10px; border-radius: 14px; cursor: pointer; background: var(--dk-card, #f4f1ea); border: 1px solid var(--dk-border, rgba(196,98,63,.24)); margin-bottom: 6px; transition: all 0.14s ease; }
      .dk-item.pk-glow { background: linear-gradient(135deg, #ecfdf5, #eff6ff); border-color: #6ee7b7; }
      .dk-item.pk-selected { border: 2px solid #2563eb; background: linear-gradient(135deg, #eff6ff, #f5f3ff); }
      .dk-item:hover { background: linear-gradient(135deg, #eff6ff, #f5f3ff); border-color: #60a5fa; transform: translateY(-1px); }
      .dk-avatar { width: 34px; height: 34px; border-radius: 10px; background: #fff; border: 1px solid #e2e8f0; display: flex; align-items: center; justify-content: center; flex-shrink: 0; overflow: hidden; }
      .dk-avatar.dk-mono { background: linear-gradient(135deg, var(--dk-g1, #da7a58), var(--dk-g2, #bb5434)); border: none; color: #fff; font-weight: 800; font-size: 14px; }
      .dk-avatar img { width: 20px; height: 20px; object-fit: contain; }
      .dk-meta { min-width: 0; flex: 1; }
      .dk-name { font-size: 13px; font-weight: 700; color: var(--dk-text, #2b2822); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .dk-user { font-size: 11.5px; color: var(--dk-muted, #6e685d); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .dk-pill { font-size: 10px; font-weight: 700; padding: 2px 8px; border-radius: 99px; background: #dcfce7; color: #15803d; border: 1px solid #86efac; }
      .dk-actions { display: flex; gap: 7px; margin-top: 10px; }
      .dk-btn { flex: 1; border: none; border-radius: 12px; padding: 10px 12px; font-size: 12.5px; font-weight: 700; cursor: pointer; color: #fff; background: linear-gradient(135deg, var(--dk-g1, #da7a58) 0%, var(--dk-g2, #bb5434) 100%); box-shadow: 0 6px 16px var(--dk-glow, rgba(196, 98, 63, 0.32)); }
      .dk-btn:hover { opacity: 0.95; }
      .dk-btn.ghost { background: #f1f5f9; color: #334155; border: 1px solid #cbd5e1; box-shadow: none; font-weight: 600; }
      .dk-empty { font-size: 12px; color: #475569; text-align: center; padding: 10px 6px; }
      .dk-savebar { position: fixed; top: 16px; right: 16px; width: 356px; border-radius: 22px; padding: 15px 16px; background: var(--dk-bg, rgba(255, 253, 249, 0.98)); backdrop-filter: blur(22px); border: 1px solid var(--dk-border, rgba(196, 98, 63, 0.3)); box-shadow: 0 22px 52px rgba(0,0,0,0.26); color: var(--dk-text, #2b2822); pointer-events: auto; z-index: 2147483647; animation: dkPop 0.2s ease; }
      .dk-toast { position: fixed; bottom: 20px; right: 20px; display: flex; align-items: center; gap: 8px; padding: 10px 16px; border-radius: 99px; background: linear-gradient(135deg, var(--dk-g1, #da7a58), var(--dk-g2, #bb5434)); border: 1px solid rgba(255,255,255,0.5); box-shadow: 0 12px 28px var(--dk-glow, rgba(196,98,63,0.36)); color: #fff; font-size: 12.5px; font-weight: 700; pointer-events: none; z-index: 2147483647; animation: dkPop 0.18s ease; }
      .dk-modal-bg { position: fixed; inset: 0; width: 100vw; height: 100vh; background: rgba(15, 23, 42, 0.48); backdrop-filter: blur(9px); display: flex; align-items: center; justify-content: center; pointer-events: auto; z-index: 2147483647; }
      .dk-modal { width: 424px; max-width: calc(100vw - 24px); border-radius: 26px; padding: 24px; background: linear-gradient(160deg, #ffffff 0%, #f0f9ff 60%, #f5f3ff 100%); border: 1px solid rgba(37, 99, 235, 0.24); box-shadow: 0 28px 70px rgba(15, 23, 42, 0.34), inset 0 1px 0 #fff; color: #0f172a; animation: dkPop 0.2s cubic-bezier(.22,1,.36,1); }
      .dk-sys-bar { display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px; }
      .dk-sys-title { display: flex; align-items: center; gap: 8px; font-size: 12px; font-weight: 800; color: #2563eb; }
      .dk-sys-close { width: 28px; height: 28px; border-radius: 99px; border: 1px solid #cbd5e1; background: #fff; color: #475569; cursor: pointer; font-size: 13px; display: flex; align-items: center; justify-content: center; }
      .dk-modal-title { font-size: 18px; font-weight: 800; margin: 0 0 4px; color: #0f172a; }
      .dk-modal-sub { font-size: 12.5px; color: #475569; margin: 0 0 14px; line-height: 1.48; }
      .dk-pk-card { display: flex; align-items: center; gap: 12px; padding: 12px 14px; border-radius: 16px; background: #fff; border: 1px solid #bfdbfe; margin-bottom: 14px; }
      .dk-pin-box { padding: 13px 14px; border-radius: 16px; margin-bottom: 12px; background: rgba(37, 99, 235, 0.06); border: 1.5px solid rgba(37, 99, 235, 0.22); }
      .dk-pin-lbl { font-size: 12px; font-weight: 700; color: #1e3a8a; margin-bottom: 7px; display: flex; align-items: center; justify-content: space-between; }
      .dk-pin-input { width: 100%; padding: 10px 14px; border-radius: 12px; border: 1.5px solid #93c5fd; background: #fff; color: #0f172a; font-size: 18px; font-weight: 800; letter-spacing: 10px; text-align: center; outline: none; }
      .dk-pin-input:focus { border-color: #2563eb; box-shadow: 0 0 0 3px rgba(37,99,235,0.18); }
      .dk-pin-err { font-size: 11.5px; font-weight: 700; color: #dc2626; margin-top: 5px; min-height: 16px; text-align: center; }
    `;
    shadowRoot.appendChild(style);
    applyDkShadowTheme();
    return shadowRoot;
  }

  function showMiniToast(text) {
    const root = ensureShadowHost();
    const old = root.querySelector('.dk-toast');
    if (old) old.remove();
    const el = document.createElement('div');
    el.className = 'dk-toast';
    el.innerHTML = `<div class="dk-drop-mini"></div><span>${escapeHtml(text)}</span>`;
    root.appendChild(el);
    setTimeout(() => el.remove(), 2600);
  }

  function queryAllInputsDeep(rootNode, out = [], depth = 0) {
    if (!rootNode || depth > 4) return out;
    try {
      const inputs = rootNode.querySelectorAll('input');
      for (const inp of inputs) out.push(inp);
      const all = rootNode.querySelectorAll('*');
      for (let i = 0; i < all.length && i < 600; i++) {
        if (all[i].shadowRoot && all[i].id !== 'dropkey-pro-overlay-host') {
          queryAllInputsDeep(all[i].shadowRoot, out, depth + 1);
        }
      }
    } catch (_) {}
    return out;
  }

  // Real visibility check: rejects display:none, visibility:hidden, opacity:0, offscreen honeypots!
  function isTrulyVisible(el) {
    if (!el || el.disabled || el.readOnly) return false;
    try {
      const r = el.getBoundingClientRect();
      if (r.width < 12 || r.height < 12) return false;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || cs.visibility === 'collapse') return false;
      if (parseFloat(cs.opacity || '1') < 0.1) return false;
      if (r.right < 0 || r.bottom < 0) return false;
      return true;
    } catch (_) {
      return false;
    }
  }

  function isTextLikeInput(el) {
    if (!el || el.tagName !== 'INPUT' || el.disabled || el.readOnly) return false;
    const t = (el.type || 'text').toLowerCase();
    return ['text', 'email', 'password', 'tel'].includes(t);
  }

  function isOtpInput(el) {
    const ac = (el.autocomplete || '').toLowerCase();
    const nm = ((el.name || '') + ' ' + (el.id || '') + ' ' + (el.placeholder || '')).toLowerCase();
    return ac === 'one-time-code' || /\b(otp|totp|2fa|mfa|verification.?code)\b/.test(nm);
  }

  function isNewPasswordOrSignup(passEl) {
    if (!passEl) return false;
    const ac = (passEl.autocomplete || '').toLowerCase();
    if (ac === 'new-password') return true;
    const form = passEl.closest('form') || document;
    const visPass = queryAllInputsDeep(form).filter(i => i.type === 'password' && isTrulyVisible(i));
    // Multiple visible password fields usually means Sign-Up or Change Password (confirm password)
    if (visPass.length >= 2) return true;
    return false;
  }

  /**
   * Fixed Surgical Login Field Detector:
   * - Properly allows "Email address" / "Username or email address" / type="email" / autocomplete="username"
   * - Strictly rejects search bars ("Search Google Account", "খুঁজুন", role="searchbox", shipping address, comments)
   */
  function isLoginField(el) {
    if (!isTextLikeInput(el)) return false;
    const t = (el.type || 'text').toLowerCase();
    if (t === 'password') return true;

    // 1. Hard-reject search boxes & comboboxes
    const role = (el.getAttribute('role') || '').toLowerCase();
    if (role === 'searchbox' || role === 'combobox' || (el.closest && el.closest('[role="search"], form[role="search"], header[role="banner"] form'))) {
      return false;
    }

    const hint = (
      (el.name || '') + ' ' + (el.id || '') + ' ' +
      (el.placeholder || '') + ' ' + (el.getAttribute('aria-label') || '')
    ).toLowerCase();

    if (el.name === 'q' || el.name === 's' || el.name === 'search') return false;
    if (hint.includes('খুঁজুন') || /\b(search|query|filter|find|lookup|comment|chat|street|city|zip|postal|coupon|promo|captcha)\b/.test(hint)) {
      return false;
    }

    // 2. Explicit email type & auth autocomplete (checked BEFORE generic non-login words like "address"!)
    const ac = (el.autocomplete || '').toLowerCase();
    if (['username', 'email', 'current-password', 'new-password', 'one-time-code'].includes(ac) || ac.includes('webauthn')) {
      return true;
    }
    if (t === 'email') return true;

    // 3. Reject mailing/shipping address if NOT an email field
    if (/\b(shipping|billing|mailing|street|home).{0,10}address\b/.test(hint) && !/email/.test(hint)) {
      return false;
    }

    // 4. Explicit login identifier keywords
    if (/\b(username|user_name|userid|login|signin|sign-in|identifier|email|e-mail|passwd|password|otp|totp|2fa)\b/.test(hint)) {
      const hasPassNearby = Boolean(((el.closest && el.closest('form')) || document).querySelector('input[type="password"]'));
      const authUrl = /(login|signin|sign-in|auth|accounts\.|session|oauth|register|signup|sso)/i.test(location.href);
      return hasPassNearby || authUrl || Boolean(conditionalPayload);
    }
    return false;
  }

  function setNativeValue(input, value) {
    if (!input || !isTrulyVisible(input)) return false;
    try { input.focus(); } catch (_) {}
    const proto = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value');
    if (proto && proto.set) proto.set.call(input, value);
    else input.value = value;
    try { input.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, inputType: 'insertText', data: value })); }
    catch (_) { input.dispatchEvent(new Event('input', { bubbles: true, composed: true })); }
    input.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    return true;
  }

  function getVisibleInputs(scope) {
    return queryAllInputsDeep(scope || document).filter(isTrulyVisible);
  }

  function isPasswordField(el) {
    if (!el || el.tagName !== 'INPUT') return false;
    const t = (el.type || 'text').toLowerCase();
    if (t === 'password') return true;
    const ac = (el.autocomplete || '').toLowerCase();
    if (ac === 'current-password' || ac === 'new-password') return true;
    // Handle "Show password" checkbox (e.g. Google's input[name="Passwd"] flipped to type="text")
    const sig = ((el.name || '') + ' ' + (el.id || '') + ' ' + (el.getAttribute('aria-label') || '') + ' ' + (el.placeholder || '')).toLowerCase();
    return /\b(passwd|password|pass_word|enter your password)\b/.test(sig);
  }

  function findLoginPair(anchor) {
    const scope = (anchor && anchor.closest && anchor.closest('form')) || document;
    const inputs = getVisibleInputs(scope);
    const passEl = (anchor && isPasswordField(anchor) ? anchor : null) || inputs.find(isPasswordField);
    let userEl = null;
    if (anchor && !isPasswordField(anchor) && !isOtpInput(anchor) && isLoginField(anchor)) {
      userEl = anchor;
    } else if (passEl) {
      const idx = inputs.indexOf(passEl);
      for (let i = idx - 1; i >= 0; i--) {
        if (!isPasswordField(inputs[i]) && ['text', 'email', 'tel'].includes((inputs[i].type || 'text').toLowerCase()) && isLoginField(inputs[i])) {
          userEl = inputs[i];
          break;
        }
      }
    } else {
      userEl =
        inputs.find(i => !isPasswordField(i) && (i.id === 'identifierId' || i.name === 'identifier' || i.type === 'email')) ||
        inputs.find(i => !isPasswordField(i) && ['email', 'text', 'tel'].includes((i.type || 'text').toLowerCase()) && isLoginField(i));
    }
    return { userEl, passEl };
  }

  function scanPageEmailHints(userEl) {
    const hints = new Set();
    const emailRx = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
    const add = (val) => {
      const s = String(val || '').trim();
      if (!s || s.length < 3) return;
      const found = s.match(emailRx);
      if (found) found.forEach(e => hints.add(e.toLowerCase()));
      else if (s.length <= 120) hints.add(s);
    };
    if (userEl && userEl.value) { add(userEl.value); try { sessionStorage.setItem(EMAIL_HINT_KEY, userEl.value.trim()); } catch (_) {} }
    const selectors = [
      '#profileIdentifier', '[data-profile-identifier]', '[data-identifier]', '[data-email]',
      '#displayName', '[aria-label*="@"]', 'input[name="identifier"]', 'input[name="email"]',
      'input[name="username"]', 'input[name="login"]', 'input[type="email"]'
    ];
    for (const sel of selectors) {
      document.querySelectorAll(sel).forEach(el => {
        const v = el.value || el.getAttribute('data-profile-identifier') || el.getAttribute('data-identifier') || el.getAttribute('data-email') || el.getAttribute('aria-label') || el.textContent;
        if (v) add(v);
      });
    }
    // Deep visible email chip scan (catches Google v3/signin/challenge/pwd email pill cleanly!)
    try {
      const nodes = document.querySelectorAll('div, span, button, p, strong');
      for (let i = 0; i < nodes.length && hints.size < 8; i++) {
        const n = nodes[i];
        if (n.children.length > 2) continue;
        const txt = (n.textContent || '').trim();
        if (txt.length >= 6 && txt.length <= 80 && txt.includes('@')) add(txt);
      }
    } catch (_) {}
    try {
      const sp = new URLSearchParams(location.search);
      for (const k of ['email', 'Email', 'login_hint', 'username', 'user', 'identifier']) if (sp.get(k)) add(sp.get(k));
    } catch (_) {}
    try { const prev = sessionStorage.getItem(EMAIL_HINT_KEY); if (prev) add(prev); } catch (_) {}
    return Array.from(hints);
  }

  let smartFillTimer = null;
  function scheduleSmartAutoFill(delay = 250) {
    const now = Date.now();
    if (now - lastScanAt < 500) return;
    if (smartFillTimer) clearTimeout(smartFillTimer);
    smartFillTimer = setTimeout(() => { lastScanAt = Date.now(); runSmartAutoFill(); }, delay);
  }

  async function runSmartAutoFill() {
    const { userEl, passEl } = findLoginPair(null);
    const otpEl = getVisibleInputs(document).find(isOtpInput);
    if (!passEl && !userEl && !otpEl) return;

    // Never auto-fill an old password into a Sign-Up or Change-Password form!
    const skipPassFill = passEl && isNewPasswordOrSignup(passEl);

    const hintEmails = scanPageEmailHints(userEl);
    const res = await sendBg({ t: 'smart_match', hintEmails });
    if (!res || !res.ok) return;

    const stateKey = `${location.hostname}|${res.id}|${Boolean(userEl && !userEl.value)}|${Boolean(passEl && !passEl.value && !skipPassFill)}|${Boolean(otpEl && !otpEl.value)}`;
    if (stateKey === lastFilledKey) return;

    let filled = false;
    if (userEl && !userEl.value && res.user) {
      if (setNativeValue(userEl, res.user)) {
        try { sessionStorage.setItem(EMAIL_HINT_KEY, res.user); } catch (_) {}
        filled = true;
      }
    }
    if (passEl && !passEl.value && !skipPassFill && res.pass) {
      if (setNativeValue(passEl, res.pass)) {
        filled = true;
        if (res.fromLaunch) sendBg({ t: 'consume_launch_target' });
      }
    }
    const isNonAuthChallenge = /\/challenge\/(ootp|ipp|iam|bc|kpe|dp|pwd|selection)\b/i.test(location.pathname || '');
    if (otpEl && !otpEl.value && !otpEl.dataset.ap2faFilled && !isNonAuthChallenge && res.totpCode) {
      if (setNativeValue(otpEl, res.totpCode)) filled = true;
    }
    if (filled) {
      lastFilledKey = stateKey;
      showMiniToast(`অটো-ফিল: ${res.user || res.name}`);
    }
  }

  function closeDropdown() { if (dropdownEl) { dropdownEl.remove(); dropdownEl = null; } }
  function hideBadge() {
    if (blurHideTimer) { clearTimeout(blurHideTimer); blurHideTimer = null; }
    if (badgeBtn) { badgeBtn.remove(); badgeBtn = null; }
  }

  function positionBadge(input) {
    if (!settingsCache.autofillOverlay || !input || !document.contains(input) || !isLoginField(input) || !isTrulyVisible(input)) return hideBadge();
    const rect = input.getBoundingClientRect();
    if (rect.width < 44 || rect.height < 20 || rect.top < 0 || rect.bottom > window.innerHeight) return hideBadge();
    const root = ensureShadowHost();
    if (!badgeBtn) {
      badgeBtn = document.createElement('button');
      badgeBtn.className = 'dk-badge';
      badgeBtn.title = 'DropKey Pro অটো-ফিল ও পাসকি';
      badgeBtn.innerHTML = '<svg viewBox="0 0 24 24"><path d="M12 2a5 5 0 0 0-5 5c0 2.05 1.24 3.81 3 4.58V18l2 2 2-2v-6.42A5 5 0 0 0 12 2zm0 7a2 2 0 1 1 0-4 2 2 0 0 1 0 4z"/></svg>';
      badgeBtn.addEventListener('mousedown', (e) => {
        if (!e.isTrusted) return;
        e.preventDefault(); e.stopPropagation();
        if (blurHideTimer) clearTimeout(blurHideTimer);
        openAutofillDropdown(activeInput);
      });
      root.appendChild(badgeBtn);
    }
    badgeBtn.style.top = `${Math.round(rect.top + (rect.height - 24) / 2)}px`;
    badgeBtn.style.left = `${Math.round(rect.right - 32)}px`;
  }

  async function openAutofillDropdown(targetInput) {
    closeDropdown();
    const input = targetInput || activeInput || document.activeElement;
    const root = ensureShadowHost();
    const otpMode = input && isOtpInput(input);
    const res = await sendBg({ t: 'get_logins', otpOnly: Boolean(otpMode) });

    dropdownEl = document.createElement('div');
    dropdownEl.className = 'dk-panel';
    const rect = input && input.getBoundingClientRect ? input.getBoundingClientRect() : { bottom: 60, left: window.innerWidth - 340 };
    dropdownEl.style.left = `${Math.min(window.innerWidth - 338, Math.max(12, rect.left))}px`;
    dropdownEl.style.top = `${Math.min(window.innerHeight - 290, Math.max(12, rect.bottom + 8))}px`;

    const isHttp = location.protocol === 'http:' && !['localhost', '127.0.0.1'].includes(location.hostname);
    const isPuny = location.hostname.includes('xn--');
    let warnHtml = '';
    if (settingsCache.phishingGuard && (isHttp || isPuny)) {
      warnHtml = `<div class="dk-warn">⚠️ ${isPuny ? 'সতর্কতা: সন্দেহজনক লুকঅ্যালাইক ডোমেইন!' : 'সতর্কতা: এটি অনিরাপদ HTTP সাইট (HTTPS নয়)।'}</div>`;
    }

    let bodyHtml = '';
    const hasCondPasskeys = Boolean(conditionalPayload && res.passkeys && res.passkeys.length);
    if (res.signedOut) {
      bodyHtml = `<div class="dk-empty">💧 DropKey Pro-তে সাইন-ইন করুন।</div><div class="dk-actions"><button class="dk-btn" id="dk-open-v">ভল্ট খুলুন</button></div>`;
    } else if ((!res.list || !res.list.length) && !hasCondPasskeys) {
      bodyHtml = `<div class="dk-empty">${otpMode ? 'কোনো 2FA কোড নেই।' : 'এই সাইটের জন্য কোনো অ্যাকাউন্ট সেভ নেই।'}</div><div class="dk-actions"><button class="dk-btn" id="dk-gen-fill">✨ শক্তিশালী পাসওয়ার্ড ফিল</button></div>`;
    } else {
      const pkHtml = hasCondPasskeys ? res.passkeys.map(pk => `
        <div class="dk-item pk-glow" data-cond-pk="${escapeHtml(pk.id)}" data-rpid="${escapeHtml(pk.rpId)}" data-user="${escapeHtml(pk.userName || pk.rpId)}">
          ${avatarHtml(pk.rpId, pk.rpId)}
          <div class="dk-meta">
            <div class="dk-name">🗝️ ${escapeHtml(pk.userDisplayName || pk.userName || pk.rpId)}</div>
            <div class="dk-user">Passkey দিয়ে লগইন</div>
          </div>
          <span class="dk-pill">Passkey</span>
        </div>
      `).join('') : '';

      const itemsHtml = (res.list || []).map(it => `
        <div class="dk-item" data-id="${escapeHtml(it.id)}">
          ${avatarHtml(location.hostname, it.name)}
          <div class="dk-meta">
            <div class="dk-name">${escapeHtml(it.name)}</div>
            <div class="dk-user">${escapeHtml(it.user || 'ইউজারনেম নেই')}</div>
          </div>
          ${it.hasTotp ? '<span class="dk-pill">2FA</span>' : ''}
        </div>
      `).join('');

      bodyHtml = `${pkHtml}${itemsHtml}<div class="dk-actions"><button class="dk-btn ghost" id="dk-gen-fill">✨ জেনারেট</button><button class="dk-btn ghost" id="dk-open-v">ভল্ট</button></div>`;
    }

    dropdownEl.innerHTML = `
      <div class="dk-head">
        <div class="dk-brand"><div class="dk-drop-mini"></div><span>DropKey Pro</span></div>
        <span style="font-size:11px;color:#64748b">${escapeHtml(location.hostname)}</span>
      </div>
      ${warnHtml}
      ${bodyHtml}
    `;
    root.appendChild(dropdownEl);

    dropdownEl.querySelectorAll('[data-cond-pk]').forEach(node => {
      node.addEventListener('mousedown', async (e) => {
        if (!e.isTrusted) return;
        e.preventDefault();
        closeDropdown();
        if (!conditionalPayload) return;
        const pkId = node.getAttribute('data-cond-pk');
        const rpId = node.getAttribute('data-rpid');
        const userLabel = node.getAttribute('data-user');

        const pin = await promptPasskeyPinOnly(rpId, userLabel);
        if (pin === null) return;

        const signed = await sendBg({
          t: 'pk_sign',
          rpId,
          credentialId: pkId,
          challenge: conditionalPayload.challenge,
          pin
        });
        if (signed && signed.ok) {
          window.postMessage({ __dkConditionalResolve: true, response: signed.response }, '*');
          conditionalPayload = null;
          showMiniToast('পাসকি লগইন সম্পন্ন!');
        } else if (signed && signed.badPin) {
          showMiniToast('ভুল PIN!');
        }
      });
    });

    dropdownEl.querySelectorAll('.dk-item[data-id]').forEach(node => {
      node.addEventListener('mousedown', async (e) => {
        if (!e.isTrusted) return;
        e.preventDefault();
        const id = node.getAttribute('data-id');
        const cred = await sendBg({ t: 'get_credential', id, otpOnly: Boolean(otpMode) });
        if (cred && cred.ok) {
          if (otpMode && input) {
            setNativeValue(input, cred.code);
          } else {
            const { userEl, passEl } = findLoginPair(input);
            if (userEl && cred.user) {
              setNativeValue(userEl, cred.user);
              try { sessionStorage.setItem(EMAIL_HINT_KEY, cred.user); } catch (_) {}
            }
            if (passEl && cred.pass) setNativeValue(passEl, cred.pass);
            // Only fill OTP into a visible OTP field — never silently overwrite user's clipboard!
            if (cred.totpCode) {
              const otpEl = getVisibleInputs(document).find(isOtpInput);
              if (otpEl) setNativeValue(otpEl, cred.totpCode);
            }
          }
        }
        closeDropdown();
        hideBadge();
      });
    });

    const genBtn = dropdownEl.querySelector('#dk-gen-fill');
    if (genBtn) genBtn.addEventListener('mousedown', async (e) => { if (!e.isTrusted) return; e.preventDefault(); await fillGeneratedPassword(input); closeDropdown(); });
    const openBtn = dropdownEl.querySelector('#dk-open-v');
    if (openBtn) openBtn.addEventListener('mousedown', (e) => { if (!e.isTrusted) return; e.preventDefault(); sendBg({ t: 'open_vault' }); closeDropdown(); });
  }

  async function fillGeneratedPassword(input) {
    const { passEl } = findLoginPair(input);
    const target = passEl || input;
    const constraints = {
      maxLength: target && target.maxLength > 0 && target.maxLength < 128 ? target.maxLength : 0,
      minLength: target && target.minLength > 0 ? target.minLength : 0,
      pattern: target ? (target.getAttribute('pattern') || '') : ''
    };
    const res = await sendBg({ t: 'gen_password', constraints });
    if (!res || !res.password) return;
    if (target) setNativeValue(target, res.password);
    navigator.clipboard.writeText(res.password).catch(() => {});
    const clearSec = Number(settingsCache.clipboardClearSeconds) || 30;
    if (clearSec > 0) {
      sendBg({ t: 'schedule_clipboard_clear', seconds: clearSec, expectedText: res.password });
    }
    showMiniToast('শক্তিশালী পাসওয়ার্ড ফিল ও কপি হয়েছে');
  }

  function captureFormCredentials(formEl) {
    const { userEl, passEl } = findLoginPair(formEl ? formEl.querySelector('input[type="password"]') : null);
    if (userEl && userEl.value && userEl.value.trim()) {
      try { sessionStorage.setItem(EMAIL_HINT_KEY, userEl.value.trim()); } catch (_) {}
    }
    if (!passEl || !passEl.value || passEl.value.length < 3) return;
    const hints = scanPageEmailHints(userEl);
    const user = (userEl && userEl.value.trim()) || hints[0] || '';
    sendBg({ t: 'pending_save', user, pass: passEl.value, title: document.title || location.hostname }).then((res) => {
      if (res && res.ok) setTimeout(() => showPendingSaveBar({ host: location.hostname, user, isUpdate: res.isUpdate }), 450);
    });
  }

  function showPendingSaveBar(pending) {
    const root = ensureShadowHost();
    const old = root.querySelector('.dk-savebar');
    if (old) old.remove();
    const bar = document.createElement('div');
    bar.className = 'dk-savebar';
    bar.innerHTML = `
      <div class="dk-head" style="margin-bottom:6px;padding-bottom:8px;">
        <div class="dk-brand"><div class="dk-drop-mini"></div><span>DropKey Pro</span></div>
        <span style="font-size:11px;font-weight:700;color:#2563eb">${pending.isUpdate ? 'পাসওয়ার্ড আপডেট' : 'নতুন লগইন সেভ'}</span>
      </div>
      <div style="font-size:12.5px;color:#334155;margin-bottom:10px;line-height:1.45">
        <strong>${escapeHtml(pending.host)}</strong> (${escapeHtml(pending.user || 'ইউজারনেম নেই')}) ${pending.isUpdate ? 'আপডেট করবেন?' : 'ভল্টে সেভ করবেন?'}
      </div>
      <div class="dk-actions">
        <button class="dk-btn" id="dk-sv-yes">${pending.isUpdate ? 'আপডেট করুন' : 'সেভ করুন'}</button>
        <button class="dk-btn ghost" id="dk-sv-no">বাতিল</button>
      </div>
    `;
    root.appendChild(bar);
    bar.querySelector('#dk-sv-yes').addEventListener('click', async (e) => { if (!e.isTrusted) return; await sendBg({ t: 'confirm_pending' }); bar.remove(); showMiniToast('ভল্টে সেভ হয়েছে!'); });
    bar.querySelector('#dk-sv-no').addEventListener('click', async (e) => { if (!e.isTrusted) return; await sendBg({ t: 'dismiss_pending' }); bar.remove(); });
  }

  function closeActivePasskeyModal() {
    if (activePasskeyModal) { activePasskeyModal.remove(); activePasskeyModal = null; }
  }

  function shakeModal(wrap, errEl, pinIn, msg) {
    errEl.textContent = msg || 'ভুল PIN! আবার চেষ্টা করুন';
    pinIn.value = '';
    const m = wrap.querySelector('.dk-modal');
    m.classList.remove('dk-shake');
    void m.offsetWidth;
    m.classList.add('dk-shake');
    pinIn.focus();
  }

  // Server-verified PIN prompt (returns verified PIN string or null on cancel)
  function promptPasskeyPinOnly(rpId, userLabel) {
    if (!settingsCache.passkeyPinRequired) return Promise.resolve('');
    return new Promise((resolve) => {
      closeActivePasskeyModal();
      const root = ensureShadowHost();
      const wrap = document.createElement('div');
      wrap.className = 'dk-modal-bg';
      wrap.innerHTML = `
        <div class="dk-modal">
          <div class="dk-sys-bar">
            <div class="dk-sys-title"><div class="dk-drop-mini"></div><span>DropKey Passkey Verification</span></div>
            <button class="dk-sys-close" id="dk-pk-x">✕</button>
          </div>
          <h3 class="dk-modal-title">পাসকি ভেরিফাই করুন</h3>
          <p class="dk-modal-sub"><strong>${escapeHtml(rpId)}</strong> (${escapeHtml(userLabel)}) লগইন করতে আপনার পাসকি PIN দিন:</p>
          <div class="dk-pin-box">
            <div class="dk-pin-lbl"><span>🔒 Passkey PIN</span><span style="color:#64748b">Screen Lock</span></div>
            <input id="dk-pin-in" class="dk-pin-input" type="password" inputmode="numeric" maxlength="8" placeholder="••••" autocomplete="off">
            <div id="dk-pin-err" class="dk-pin-err"></div>
          </div>
          <div class="dk-actions">
            <button class="dk-btn" id="dk-pk-ok">ভেরিফাই ও সাইন-ইন</button>
            <button class="dk-btn ghost" id="dk-pk-no">বাতিল</button>
          </div>
        </div>
      `;
      activePasskeyModal = wrap;
      root.appendChild(wrap);
      const pinIn = wrap.querySelector('#dk-pin-in');
      const errEl = wrap.querySelector('#dk-pin-err');
      const done = (v) => { closeActivePasskeyModal(); resolve(v); };

      const verify = async () => {
        const val = pinIn.value;
        if (!val) return;
        const chk = await sendBg({ t: 'pk_verify_pin', pin: val });
        if (chk && chk.ok) return done(val);
        const msg = chk && chk.lockedOut ? `অনেক ভুল চেষ্টা! ${chk.waitSec} সেকেন্ড অপেক্ষা করুন` : (chk && chk.remainingAttempts ? `ভুল PIN! বাকি চেষ্টা: ${chk.remainingAttempts}` : 'ভুল PIN! আবার চেষ্টা করুন');
        shakeModal(wrap, errEl, pinIn, msg);
      };

      pinIn.addEventListener('input', () => {
        errEl.textContent = '';
        if (pinIn.value.length === (Number(settingsCache.passkeyPinLength) || 4)) verify();
      });
      pinIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') verify(); });
      wrap.querySelector('#dk-pk-ok').addEventListener('click', (e) => { if (e.isTrusted) verify(); });
      wrap.querySelector('#dk-pk-no').addEventListener('click', (e) => { if (e.isTrusted) done(null); });
      wrap.querySelector('#dk-pk-x').addEventListener('click', (e) => { if (e.isTrusted) done(null); });
      setTimeout(() => pinIn.focus(), 40);
    });
  }

  function showPasskeyCreateModal(payload, needPin) {
    return new Promise((resolve) => {
      closeActivePasskeyModal();
      const root = ensureShadowHost();
      const wrap = document.createElement('div');
      wrap.className = 'dk-modal-bg';
      const algLabel = Number(payload.preferredAlg) === -257 ? 'RS256' : 'ES256';

      wrap.innerHTML = `
        <div class="dk-modal">
          <div class="dk-sys-bar">
            <div class="dk-sys-title"><div class="dk-drop-mini"></div><span>DropKey Pro Passkey System</span></div>
            <button class="dk-sys-close" id="dk-pk-x">✕</button>
          </div>
          <h3 class="dk-modal-title">নতুন পাসকি সেভ করুন</h3>
          <p class="dk-modal-sub"><strong>${escapeHtml(payload.rpName || payload.rpId)}</strong> এর জন্য সিঙ্কড পাসকি (${algLabel}) তৈরি করে DropKey Pro ভল্টে সেভ করুন।</p>
          <div class="dk-pk-card">
            ${avatarHtml(payload.rpId, payload.rpId)}
            <div class="dk-meta">
              <div class="dk-name">${escapeHtml(payload.user.displayName || payload.user.name || payload.rpId)}</div>
              <div class="dk-user">${escapeHtml(payload.user.name || payload.rpId)} • ${escapeHtml(payload.rpId)}</div>
            </div>
            <span class="dk-pill">${algLabel}</span>
          </div>
          ${needPin ? `
            <div class="dk-pin-box">
              <div class="dk-pin-lbl"><span>🔒 Passkey PIN দিয়ে নিশ্চিত করুন</span><span style="color:#64748b">Screen Lock</span></div>
              <input id="dk-pin-in" class="dk-pin-input" type="password" inputmode="numeric" maxlength="8" placeholder="••••" autocomplete="off">
              <div id="dk-pin-err" class="dk-pin-err"></div>
            </div>
          ` : ''}
          <div class="dk-actions">
            <button class="dk-btn" id="dk-pk-ok">💧 পাসকি সেভ করুন</button>
            <button class="dk-btn ghost" id="dk-pk-os">Windows / ফোন</button>
          </div>
        </div>
      `;
      activePasskeyModal = wrap;
      root.appendChild(wrap);
      const done = (v) => { closeActivePasskeyModal(); resolve(v); };

      const pinIn = wrap.querySelector('#dk-pin-in');
      const errEl = wrap.querySelector('#dk-pin-err');
      const submitCreate = async () => {
        if (needPin && pinIn) {
          const chk = await sendBg({ t: 'pk_verify_pin', pin: pinIn.value });
          if (!chk || !chk.ok) { const msg = chk && chk.lockedOut ? `লক করা হয়েছে! ${chk.waitSec}s পর চেষ্টা করুন` : 'ভুল PIN! আবার চেষ্টা করুন'; return shakeModal(wrap, errEl, pinIn, msg); }
          return done({ approved: true, pin: pinIn.value });
        }
        done({ approved: true, pin: '' });
      };

      if (pinIn) {
        pinIn.addEventListener('input', () => { errEl.textContent = ''; if (pinIn.value.length === (Number(settingsCache.passkeyPinLength) || 4)) submitCreate(); });
        pinIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') submitCreate(); });
        setTimeout(() => pinIn.focus(), 40);
      }
      wrap.querySelector('#dk-pk-ok').addEventListener('click', (e) => { if (e.isTrusted) submitCreate(); });
      wrap.querySelector('#dk-pk-os').addEventListener('click', (e) => { if (e.isTrusted) done({ approved: false }); });
      wrap.querySelector('#dk-pk-x').addEventListener('click', (e) => { if (e.isTrusted) done({ approved: false }); });
    });
  }

  function showPasskeyPickerModal(rpId, list, needPin) {
    return new Promise((resolve) => {
      closeActivePasskeyModal();
      const root = ensureShadowHost();
      const wrap = document.createElement('div');
      wrap.className = 'dk-modal-bg';
      const hints = scanPageEmailHints(null).map(h => h.toLowerCase());
      const sorted = list.slice().sort((a, b) => {
        const am = hints.includes(String(a.userName || '').toLowerCase()) ? 1 : 0;
        const bm = hints.includes(String(b.userName || '').toLowerCase()) ? 1 : 0;
        return bm - am || (b.lastUsedAt || 0) - (a.lastUsedAt || 0);
      });

      let selectedId = sorted[0] ? sorted[0].id : null;
      const rows = sorted.map((pk, idx) => {
        const isMatched = hints.includes(String(pk.userName || '').toLowerCase());
        return `
          <div class="dk-item pk-glow ${idx === 0 ? 'pk-selected' : ''}" data-pk="${escapeHtml(pk.id)}">
            ${avatarHtml(pk.rpId, pk.rpId)}
            <div class="dk-meta">
              <div class="dk-name">${escapeHtml(pk.userDisplayName || pk.userName || pk.rpId)}</div>
              <div class="dk-user">${escapeHtml(pk.userName || pk.rpId)} • ${escapeHtml(pk.keyType || 'Passkey')}</div>
            </div>
            <span class="dk-pill">${isMatched ? '✓ Matched' : 'Passkey'}</span>
          </div>
        `;
      }).join('');

      wrap.innerHTML = `
        <div class="dk-modal">
          <div class="dk-sys-bar">
            <div class="dk-sys-title"><div class="dk-drop-mini"></div><span>DropKey Pro Passkey System</span></div>
            <button class="dk-sys-close" id="dk-pk-x">✕</button>
          </div>
          <h3 class="dk-modal-title">পাসকি দিয়ে সাইন-ইন করুন</h3>
          <p class="dk-modal-sub"><strong>${escapeHtml(rpId)}</strong> এর জন্য পাসকি বাছাই করে লগইন করুন:</p>
          <div style="max-height:190px;overflow-y:auto;margin-bottom:12px">${rows}</div>
          ${needPin ? `
            <div class="dk-pin-box">
              <div class="dk-pin-lbl"><span>🔒 Passkey PIN</span><span style="color:#64748b">Screen Lock</span></div>
              <input id="dk-pin-in" class="dk-pin-input" type="password" inputmode="numeric" maxlength="8" placeholder="••••" autocomplete="off">
              <div id="dk-pin-err" class="dk-pin-err"></div>
            </div>
          ` : ''}
          <div class="dk-actions">
            <button class="dk-btn" id="dk-pk-go">🔓 ভেরিফাই ও সাইন-ইন</button>
            <button class="dk-btn ghost" id="dk-pk-os">Windows / ফোন</button>
          </div>
        </div>
      `;
      activePasskeyModal = wrap;
      root.appendChild(wrap);
      const done = (v) => { closeActivePasskeyModal(); resolve(v); };

      const pinIn = wrap.querySelector('#dk-pin-in');
      const errEl = wrap.querySelector('#dk-pin-err');

      const submitSignIn = async () => {
        if (!selectedId) return;
        if (needPin && pinIn) {
          const chk = await sendBg({ t: 'pk_verify_pin', pin: pinIn.value });
          if (!chk || !chk.ok) { const msg = chk && chk.lockedOut ? `লক করা হয়েছে! ${chk.waitSec}s পর চেষ্টা করুন` : 'ভুল PIN! আবার চেষ্টা করুন'; return shakeModal(wrap, errEl, pinIn, msg); }
          return done({ id: selectedId, pin: pinIn.value });
        }
        done({ id: selectedId, pin: '' });
      };

      wrap.querySelectorAll('[data-pk]').forEach(el => {
        el.addEventListener('click', (e) => {
          if (!e.isTrusted) return;
          selectedId = el.getAttribute('data-pk');
          wrap.querySelectorAll('[data-pk]').forEach(n => n.classList.toggle('pk-selected', n === el));
          if (!needPin) submitSignIn();
          else if (pinIn) pinIn.focus();
        });
      });

      if (pinIn) {
        pinIn.addEventListener('input', () => { errEl.textContent = ''; if (pinIn.value.length === (Number(settingsCache.passkeyPinLength) || 4)) submitSignIn(); });
        pinIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') submitSignIn(); });
        setTimeout(() => pinIn.focus(), 40);
      }
      wrap.querySelector('#dk-pk-go').addEventListener('click', (e) => { if (e.isTrusted) submitSignIn(); });
      wrap.querySelector('#dk-pk-os').addEventListener('click', (e) => { if (e.isTrusted) done(null); });
      wrap.querySelector('#dk-pk-x').addEventListener('click', (e) => { if (e.isTrusted) done(null); });
    });
  }

  window.addEventListener('message', async (ev) => {
    if (ev.source !== window || !ev.data) return;

    if (ev.data.__dkConditionalReady === true) { conditionalPayload = ev.data.payload; return; }
    if (ev.data.__dkConditionalClear === true) { conditionalPayload = null; return; }
    if (ev.data.__dkReq !== true) return;

    const { reqId, action, payload } = ev.data;
    // Immediately ACK so passkey-main.js knows the bridge is alive!
    window.postMessage({ __dkAck: true, reqId }, '*');
    const reply = (obj) => window.postMessage({ __dkResp: true, reqId, ...obj }, '*');

    if (action === 'pk_abort') { closeActivePasskeyModal(); return; }

    try {
      const check = await sendBg({ t: 'pk_check_enabled' });
      if (action === 'pk_status') {
        return reply({ ok: true, enabled: Boolean(check && !check.signedOut && check.enabled), pinRequired: Boolean(check && check.pinRequired) });
      }
      if (!check || check.signedOut || !check.enabled) return reply({ ok: false, fallback: true });

      const needPin = check.pinRequired !== false;
      settingsCache.passkeyPinRequired = needPin;
      if (check.pinLength) settingsCache.passkeyPinLength = Number(check.pinLength);

      if (action === 'pk_create') {
        const resModal = await showPasskeyCreateModal(payload || {}, needPin);
        if (!resModal || !resModal.approved) return reply({ ok: false, fallback: true });
        // Explicit whitelisted fields + t LAST so payload can NEVER spoof message type!
        const created = await sendBg({
          rpId: payload.rpId,
          rpName: payload.rpName,
          user: payload.user,
          challenge: payload.challenge,
          exclude: payload.exclude,
          preferredAlg: payload.preferredAlg,
          pin: resModal.pin || '',
          t: 'pk_create'
        });
        if (created && created.excluded) return reply({ ok: false, excluded: true });
        if (created && created.ok) { showMiniToast('DropKey Pro-তে পাসকি সেভ হয়েছে!'); return reply({ ok: true, response: created.response }); }
        return reply({ ok: false, fallback: true });
      }

      if (action === 'pk_get') {
        const res = await sendBg({ t: 'pk_list', rpId: payload.rpId, allow: payload.allow });
        if (!res || !res.ok || !res.list || !res.list.length) {
          // Show DropKey Pro guidance modal instead of silently crashing into Windows Security!
          const choice = await new Promise((resolve) => {
            const sr = ensureShadowHost();
            const ov = document.createElement('div');
            ov.className = 'dk-modal-bg';
            ov.innerHTML = `<div class="dk-modal">
              <div class="dk-sys-bar">
                <div class="dk-sys-title"><div class="dk-drop-mini"></div><span>DropKey Pro Passkey System</span></div>
                <button class="dk-sys-close" id="dk-pk-x">✕</button>
              </div>
              <h3 class="dk-modal-title">🔑 এই অ্যাকাউন্টের Passkey নেই</h3>
              <p class="dk-modal-sub"><strong>${escapeHtml(payload.rpId || location.hostname)}</strong>-এর এই অ্যাকাউন্টটির Passkey এখনো DropKey Pro-তে তৈরি করা নেই (আগের Passkey ফোন বা Windows-এ তৈরি করা ছিল)।</p>
              <p class="dk-modal-sub" style="margin-top:-6px;">💡 <strong>সমাধান:</strong> "Try another way" দিয়ে পাসওয়ার্ডে ঢুকে Security → Passkeys → <strong>Create a passkey</strong> চাপুন — DropKey Pro সেটি সেভ করে নেবে!</p>
              <div class="dk-actions">
                <button class="dk-btn ghost" id="dk-pk-native">ফোন / Windows ব্যবহার</button>
                <button class="dk-btn" id="dk-pk-cancel">বাতিল (Try another way)</button>
              </div>
            </div>`;
            sr.appendChild(ov);
            const done = (v) => { ov.remove(); resolve(v); };
            ov.querySelector('#dk-pk-x').onclick = () => done('abort');
            ov.querySelector('#dk-pk-cancel').onclick = () => done('abort');
            ov.querySelector('#dk-pk-native').onclick = () => done('fallback');
          });
          if (choice === 'fallback') return reply({ ok: false, fallback: true });
          return reply({ ok: false, aborted: true });
        }
        const picked = await showPasskeyPickerModal(payload.rpId, res.list, needPin);
        if (!picked || !picked.id) return reply({ ok: false, fallback: true });
        const signed = await sendBg({
          rpId: payload.rpId,
          credentialId: picked.id,
          challenge: payload.challenge,
          pin: picked.pin || '',
          t: 'pk_sign'
        });
        if (signed && signed.ok) { showMiniToast('পাসকি সাইন-ইন সম্পন্ন!'); return reply({ ok: true, response: signed.response }); }
        return reply({ ok: false, fallback: true });
      }
    } catch (_) {
      reply({ ok: false, fallback: true });
    }
  });

  document.addEventListener('focusin', (e) => {
    if (blurHideTimer) { clearTimeout(blurHideTimer); blurHideTimer = null; }
    const target = (e.composedPath && e.composedPath()[0]) || e.target;
    if (isLoginField(target) && isTrulyVisible(target)) {
      activeInput = target;
      positionBadge(activeInput);
      if (isPasswordField(target) && !target.value) scheduleSmartAutoFill(120);
    } else {
      activeInput = null;
      hideBadge();
      closeDropdown();
    }
  }, true);

  document.addEventListener('focusout', () => {
    if (activeInput) {
      blurHideTimer = setTimeout(() => { if (!dropdownEl) hideBadge(); }, 160);
    }
  }, true);

  document.addEventListener('change', (e) => {
    const target = (e.composedPath && e.composedPath()[0]) || e.target;
    if (target && isLoginField(target) && target.type !== 'password' && target.value) {
      try { sessionStorage.setItem(EMAIL_HINT_KEY, target.value.trim()); } catch (_) {}
      scheduleSmartAutoFill(140);
    }
  }, true);

  document.addEventListener('mousedown', (e) => {
    if (hostEl && e.target !== hostEl) {
      closeDropdown();
      const target = (e.composedPath && e.composedPath()[0]) || e.target;
      if (!isLoginField(target)) hideBadge();
    }
  }, true);

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { closeDropdown(); hideBadge(); }
  }, true);

  window.addEventListener('scroll', () => {
    if (activeInput && document.activeElement === activeInput) positionBadge(activeInput);
    else hideBadge();
    closeDropdown();
  }, true);

  window.addEventListener('resize', () => { hideBadge(); closeDropdown(); });
  document.addEventListener('submit', (e) => captureFormCredentials(e.target), true);
  document.addEventListener('click', (e) => {
    if (!e.isTrusted) return;
    const btn = e.target && e.target.closest && e.target.closest('button, input[type="submit"]');
    if (!btn) return;
    const btype = (btn.getAttribute('type') || '').toLowerCase();
    const btxt = ((btn.textContent || '') + ' ' + (btn.getAttribute('aria-label') || '') + ' ' + (btn.value || '')).toLowerCase();
    const isLikelySubmit = btype === 'submit' || /\b(log\s?in|sign\s?in|continue|next|submit|enter|লগইন|পরবর্তী)\b/.test(btxt);
    const isIgnored = /\b(show|hide|toggle|eye|cancel|close|back|forgot|reset|clear)\b/.test(btxt);
    if (isLikelySubmit && !isIgnored) captureFormCredentials(btn.closest('form'));
  }, true);

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || !msg.t) return false;
    if (msg.t === 'dk_trigger_autofill') {
      openAutofillDropdown(activeInput || queryAllInputsDeep(document).find(i => isTrulyVisible(i) && isLoginField(i)));
      sendResponse({ ok: true });
      return true;
    } else if (msg.t === 'dk_trigger_generate') {
      fillGeneratedPassword(activeInput || queryAllInputsDeep(document).find(i => i.type === 'password' && isTrulyVisible(i)));
      sendResponse({ ok: true });
      return true;
    } else if (msg.t === 'dk_fill_now') {
      const { userEl, passEl } = findLoginPair(activeInput);
      let didFill = false;
      if (userEl && msg.user) {
        if (setNativeValue(userEl, msg.user)) {
          try { sessionStorage.setItem(EMAIL_HINT_KEY, msg.user); } catch (_) {}
          didFill = true;
        }
      }
      if (passEl && msg.pass) {
        if (setNativeValue(passEl, msg.pass)) didFill = true;
      }
      if (msg.totpCode) {
        const otpEl = getVisibleInputs(document).find(isOtpInput);
        if (otpEl && setNativeValue(otpEl, msg.totpCode)) didFill = true;
      }
      if (didFill) {
        hideBadge();
        showMiniToast('অটো-ফিল সম্পন্ন!');
      }
      sendResponse({ ok: didFill });
      return true;
    }
    return false;
  });

  function attachDomObserver() {
    if (observerAttached || !document.body || dkSiteDisabled) return;
    observerAttached = true;
    scheduleSmartAutoFill(200);
    sendBg({ t: 'get_pending' }).then((res) => {
      if (res && res.ok && res.pending) showPendingSaveBar(res.pending);
    });
    const obs = new MutationObserver(() => {
      if (dkSiteDisabled || document.hidden || Date.now() - lastScanAt < 650) return;
      if (document.querySelector('input[type="password"], input[name="Passwd"], input[autocomplete="current-password"], input[type="email"], input[name="identifier"]')) {
        scheduleSmartAutoFill(250);
      }
    });
    obs.observe(document.body, { childList: true, subtree: true });
  }

  sendBg({ t: 'get_settings' }).then((res) => {
    if (res && res.settings) settingsCache = res.settings;
    if (document.readyState !== 'loading') attachDomObserver();
  });

  if (document.readyState === 'loading') {
    window.addEventListener('DOMContentLoaded', attachDomObserver, { once: true });
  } else {
    attachDomObserver();
  }

  // ==================== DROPKEY PRO v10.0.0 SMART INTELLIGENCE ADDON ====================
  let lastBanglaWarnAt = 0;
  let lastSubmittedCred = null;

  // 1. Bangla / Non-Latin Keyboard Layout Warning on username/password inputs
  document.addEventListener('input', (e) => {
    if (settingsCache.banglaKeyboardWarning === false) return;
    const target = (e.composedPath && e.composedPath()[0]) || e.target;
    if (!target || target.tagName !== 'INPUT') return;
    if (!isLoginField(target) && target.type !== 'password') return;
    const val = String(target.value || '');
    if (/[\u0980-\u09FF]/.test(val) && Date.now() - lastBanglaWarnAt > 5000) {
      lastBanglaWarnAt = Date.now();
      showMiniToast('⚠️ কীবোর্ড বাংলায় আছে — লগইন ফেল করতে পারে (English চালু করুন)');
    }
  }, true);

  // 2. Form Mode Classifier (login vs signup vs password_change)
  function classifyFormMode(formEl) {
    const scope = formEl || document;
    const pwInputs = queryAllInputsDeep(scope).filter(i => i.type === 'password' && isTrulyVisible(i));
    const txt = ((formEl && formEl.textContent) || document.title || '').toLowerCase();
    if (pwInputs.length >= 3 || (pwInputs.length === 2 && /(change\s*password|current\s*password|old\s*password|নতুন\s*পাসওয়ার্ড|পাসওয়ার্ড\s*পরিবর্তন)/.test(txt))) {
      return { mode: 'password_change', pwInputs };
    }
    if (pwInputs.length === 2 || /(sign\s*up|register|create\s*account|নতুন\s*অ্যাকাউন্ট|রেজিস্টার)/.test(txt)) {
      return { mode: 'signup', pwInputs };
    }
    return { mode: 'login', pwInputs };
  }

  // 3. Success-Aware Login Save Detection (SPA history.pushState + password field disappearance)
  function checkSuccessAwareSave() {
    if (!lastSubmittedCred || Date.now() - lastSubmittedCred.at > 20000) return;
    const urlChanged = location.href !== lastSubmittedCred.url;
    const pwStillVisible = queryAllInputsDeep(document).some(i => i.type === 'password' && isTrulyVisible(i));
    if (urlChanged || !pwStillVisible) {
      const cred = lastSubmittedCred;
      lastSubmittedCred = null;
      sendBg({ t: 'get_pending' }).then((res) => {
        if (res && res.ok && res.pending) showPendingSaveBar(res.pending);
      });
    }
  }

  try {
    const origPush = history.pushState;
    history.pushState = function (...args) {
      const r = origPush.apply(this, args);
      setTimeout(() => { checkSuccessAwareSave(); scheduleSmartAutoFill(300); }, 250);
      return r;
    };
    const origReplace = history.replaceState;
    history.replaceState = function (...args) {
      const r = origReplace.apply(this, args);
      setTimeout(() => { checkSuccessAwareSave(); scheduleSmartAutoFill(300); }, 250);
      return r;
    };
    window.addEventListener('popstate', () => setTimeout(() => { checkSuccessAwareSave(); scheduleSmartAutoFill(300); }, 250));
  } catch (_) {}

  document.addEventListener('submit', (e) => {
    const form = e.target;
    const info = classifyFormMode(form);
    if (info.pwInputs.length) {
      lastSubmittedCred = { url: location.href, at: Date.now(), mode: info.mode };
      setTimeout(checkSuccessAwareSave, 1200);
      setTimeout(checkSuccessAwareSave, 3000);
    }
  }, true);

  // 4. Checkout Card & Address Autofill with Explicit CVV Confirmation
  function isCardOrCheckoutField(el) {
    if (!el || el.tagName !== 'INPUT') return false;
    const ac = (el.getAttribute('autocomplete') || '').toLowerCase();
    const sig = ((el.name || '') + ' ' + (el.id || '') + ' ' + (el.placeholder || '') + ' ' + ac).toLowerCase();
    return /(cc-number|cc-exp|cc-csc|cardnumber|card-number|cvv|cvc|expiry|billing|street-address|postal-code)/.test(sig);
  }

  async function fillCardOnPage(cardId) {
    const includeCvv = window.confirm('DropKey Pro নিরাপত্তা নিশ্চিতকরণ:\nআপনি কি এই পেজে কার্ডের CVV কোডসহ তথ্য ফিল করতে চান? (Cancel দিলে CVV ছাড়া ফিল হবে)');
    const res = await sendBg({ t: 'get_card_secret', id: cardId, includeCvv });
    if (!res || !res.ok || !res.card) return showMiniToast(res && res.error ? res.error : 'কার্ড ফিল ব্যর্থ');
    const c = res.card;
    let filled = 0;
    for (const inp of queryAllInputsDeep(document).filter(isTrulyVisible)) {
      const sig = ((inp.getAttribute('autocomplete') || '') + ' ' + (inp.name || '') + ' ' + (inp.id || '') + ' ' + (inp.placeholder || '')).toLowerCase();
      if (/(cc-number|cardnumber|card[-_]?num)/.test(sig) && c.number) { setNativeValue(inp, c.number); filled++; }
      else if (/(cc-name|cardholder|name[-_]?on[-_]?card)/.test(sig) && c.holderName) { setNativeValue(inp, c.holderName); filled++; }
      else if (/(cc-exp-month|exp[-_]?month)/.test(sig) && c.expMonth) { setNativeValue(inp, c.expMonth); filled++; }
      else if (/(cc-exp-year|exp[-_]?year)/.test(sig) && c.expYear) { setNativeValue(inp, String(c.expYear).replace(/\D/g, '').slice(-2)); filled++; }
      else if (/(cc-exp|expiry|expiration)/.test(sig) && c.expMonth && c.expYear) { setNativeValue(inp, `${c.expMonth}/${String(c.expYear).slice(-2)}`); filled++; }
      else if (/(cc-csc|cvv|cvc|security[-_]?code)/.test(sig) && includeCvv && c.cvv) { setNativeValue(inp, c.cvv); filled++; }
      else if (/(postal|zip)/.test(sig) && c.billingZip) { setNativeValue(inp, c.billingZip); filled++; }
    }
    showMiniToast(filled ? `কার্ডের ${filled}টি ফিল্ড ফিল হয়েছে${includeCvv ? ' (CVV সহ)' : ' (CVV ছাড়া)'}` : 'কার্ড ফিল্ড পাওয়া যায়নি');
  }

  async function fillIdentityOnPage(identityId) {
    const res = await sendBg({ t: 'get_identity_for_fill', id: identityId });
    if (!res || !res.ok || !res.identity) return;
    const idn = res.identity;
    let filled = 0;
    for (const inp of queryAllInputsDeep(document).filter(isTrulyVisible)) {
      const sig = ((inp.getAttribute('autocomplete') || '') + ' ' + (inp.name || '') + ' ' + (inp.id || '') + ' ' + (inp.placeholder || '')).toLowerCase();
      if (/(^name$|full[-_]?name|given-name)/.test(sig) && idn.fullName) { setNativeValue(inp, idn.fullName); filled++; }
      else if (/(email)/.test(sig) && idn.email) { setNativeValue(inp, idn.email); filled++; }
      else if (/(tel|phone|mobile)/.test(sig) && idn.phone) { setNativeValue(inp, idn.phone); filled++; }
      else if (/(street|address)/.test(sig) && idn.address) { setNativeValue(inp, idn.address); filled++; }
      else if (/(city|locality)/.test(sig) && idn.city) { setNativeValue(inp, idn.city); filled++; }
      else if (/(postal|zip)/.test(sig) && idn.postalCode) { setNativeValue(inp, idn.postalCode); filled++; }
    }
    showMiniToast(filled ? `ঠিকানার ${filled}টি ফিল্ড ফিল হয়েছে!` : 'ঠিকানা ফিল্ড পাওয়া যায়নি');
  }

  // 5. Interactive Field-Mapping Learner & Multi-Step Recorder
  function cssSelectorFor(el) {
    if (!el) return '';
    if (el.id) return '#' + CSS.escape(el.id);
    if (el.name) return `${el.tagName.toLowerCase()}[name="${el.name.replace(/"/g, '\\"')}"]`;
    const cls = Array.from(el.classList || []).slice(0, 2).map(c => '.' + CSS.escape(c)).join('');
    return el.tagName.toLowerCase() + cls;
  }

  function startFieldMappingLearner() {
    let step = 0;
    const mapping = { userSel: '', passSel: '', submitSel: '', steps: [] };
    showMiniToast('🎯 ধাপ ১/৩: ইউজারনেম/ইমেইল ঘরে ক্লিক করুন');
    const handler = (e) => {
      e.preventDefault(); e.stopPropagation();
      const sel = cssSelectorFor(e.target);
      if (step === 0) {
        mapping.userSel = sel; mapping.steps.push({ type: 'user', sel }); step = 1;
        showMiniToast('🎯 ধাপ ২/৩: পাসওয়ার্ড ঘরে ক্লিক করুন');
      } else if (step === 1) {
        mapping.passSel = sel; mapping.steps.push({ type: 'pass', sel }); step = 2;
        showMiniToast('🎯 ধাপ ৩/৩: লগইন/Next বাটনে ক্লিক করুন');
      } else {
        mapping.submitSel = sel; mapping.steps.push({ type: 'submit', sel });
        document.removeEventListener('click', handler, true);
        sendBg({ t: 'save_field_mapping', mapping }).then(() => {
          showMiniToast('✅ এই সাইটের ফিল্ড-ম্যাপিং ও মাল্টি-স্টেপ ক্রম সেভ হয়েছে!');
        });
      }
    };
    document.addEventListener('click', handler, true);
  }

  // 6. Security Warning Banner (Phishing Lookalike / Cross-Origin / HTTP) + Passkey Suggestion Check
  async function runV10SecurityCheck() {
    try {
      const res = await sendBg({ t: 'get_logins', url: location.href });
      if (!res || !res.ok) return;
      if (res.phishingWarning && res.phishingWarning.suspicious) {
        const banner = document.createElement('div');
        banner.style.cssText = 'position:fixed;top:12px;right:12px;z-index:2147483647;background:#dc2626;color:#fff;padding:12px 16px;border-radius:12px;font:600 13px/1.4 system-ui,sans-serif;box-shadow:0 10px 30px rgba(220,38,38,.45);max-width:340px;';
        banner.textContent = '🛡️ DropKey ফিশিং সতর্কতা: ' + res.phishingWarning.reason + ' — অটোফিল ব্লক করা হয়েছে!';
        const closeBtn = document.createElement('button');
        closeBtn.textContent = '✕';
        closeBtn.style.cssText = 'margin-left:10px;background:rgba(255,255,255,.2);border:none;color:#fff;border-radius:6px;cursor:pointer;padding:2px 6px;';
        closeBtn.onclick = () => banner.remove();
        banner.appendChild(closeBtn);
        (document.body || document.documentElement).appendChild(banner);
      } else if (res.suggestPasskey && res.dirInfo && res.dirInfo.passkeyUrl) {
        const key = 'dk_pk_hint_' + res.host;
        if (!sessionStorage.getItem(key)) {
          sessionStorage.setItem(key, '1');
          showMiniToast(`🔑 ${res.dirInfo.name} Passkey সাপোর্ট করে — Passkey ট্যাব থেকে তৈরি করুন!`);
        }
      }
    } catch (_) {}
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg.t === 'dk_start_field_learner') { startFieldMappingLearner(); sendResponse({ ok: true }); return true; }
    if (msg.t === 'dk_fill_card') { fillCardOnPage(msg.id); sendResponse({ ok: true }); return true; }
    if (msg.t === 'dk_fill_identity') { fillIdentityOnPage(msg.id); sendResponse({ ok: true }); return true; }
    if (msg.t === 'dk_guided_password_change') {
      const info = classifyFormMode(document);
      sendBg({ t: 'gen_password' }).then((gen) => {
        if (!gen || !gen.ok) return;
        const pws = info.pwInputs;
        if (pws.length >= 3 && msg.oldPass) {
          setNativeValue(pws[0], msg.oldPass);
          setNativeValue(pws[1], gen.password);
          setNativeValue(pws[2], gen.password);
        } else if (pws.length === 2) {
          setNativeValue(pws[0], gen.password);
          setNativeValue(pws[1], gen.password);
        } else if (pws.length === 1) {
          setNativeValue(pws[0], gen.password);
        }
        showMiniToast('🪄 গাইডেড পাসওয়ার্ড উইজার্ড: নতুন পাসওয়ার্ড বসানো হয়েছে — সাবমিট করলে ভল্টে আপডেট হবে!');
      });
      sendResponse({ ok: true });
      return true;
    }
  });

  setTimeout(runV10SecurityCheck, 900);
})();
