/* AuthPro Suite v4.7 — Smart In-Page Assistant:
 * 1. Auto-sizing Email Autofill badge (strictly email fields only, hides immediately after fill)
 * 2. Site + Account-Aware Automatic 2FA Code Auto-Fill (remembers Step-1 login email/username!) + Split-Box OTP support
 * 3. Guaranteed Floating Glassmorphic New-Mail, OTP & Link Popup Card directly on screen (click to copy/fill/open without opening extension!)
 */
(function () {
  'use strict';
  if (window.__AUTHPRO_CONTENT_LOADED__) return;
  window.__AUTHPRO_CONTENT_LOADED__ = true;

  // ---- Live OMNIKEY Luxe Theme Palette Sync (matches appearance.js 6 themes × dark/light) ----
  const OM_PALETTES = {
    claude: {
      dark:  { g1: '#ee9a74', g2: '#cc6240', accent: '#e5855f', bg: 'rgba(28,27,25,.97)', card: '#262421', text: '#f3efe6', muted: '#b5afa4', border: 'rgba(229,133,95,.42)' },
      light: { g1: '#da7a58', g2: '#bb5434', accent: '#c4623f', bg: 'rgba(255,253,249,.98)', card: '#f4f1ea', text: '#2b2822', muted: '#6e685d', border: 'rgba(196,98,63,.34)' },
    },
    noir: {
      dark:  { g1: '#f3d890', g2: '#b9892f', accent: '#e6c06b', bg: 'rgba(9,9,11,.97)', card: '#18181b', text: '#f6f0e0', muted: '#b4a98f', border: 'rgba(230,192,107,.45)' },
      light: { g1: '#b98a2b', g2: '#86600f', accent: '#8e6818', bg: 'rgba(252,250,245,.98)', card: '#f5f2ea', text: '#1d1a14', muted: '#69614f', border: 'rgba(142,104,24,.34)' },
    },
    nebula: {
      dark:  { g1: '#8c7bff', g2: '#c25ef2', accent: '#9d8fff', bg: 'rgba(12,10,30,.97)', card: '#191538', text: '#eeeaff', muted: '#a9a2cc', border: 'rgba(157,143,255,.42)' },
      light: { g1: '#6e59f0', g2: '#a548df', accent: '#5b44dc', bg: 'rgba(252,251,255,.98)', card: '#f3f0ff', text: '#1f1842', muted: '#635c85', border: 'rgba(91,68,220,.30)' },
    },
    rose: {
      dark:  { g1: '#f76a9b', g2: '#ff8d6b', accent: '#f77ea8', bg: 'rgba(24,13,18,.97)', card: '#291720', text: '#ffeff4', muted: '#c7a4b1', border: 'rgba(247,126,168,.42)' },
      light: { g1: '#e0457b', g2: '#ef6a5b', accent: '#c92c62', bg: 'rgba(255,251,252,.98)', card: '#fff4f7', text: '#3b1623', muted: '#7c5362', border: 'rgba(201,44,98,.30)' },
    },
    arctic: {
      dark:  { g1: '#46d2f2', g2: '#4a9bf5', accent: '#3fcbee', bg: 'rgba(7,19,27,.97)', card: '#102432', text: '#e7f7fd', muted: '#95b9c9', border: 'rgba(63,203,238,.42)' },
      light: { g1: '#1597c6', g2: '#2563d8', accent: '#0b78a3', bg: 'rgba(248,253,255,.98)', card: '#eef8fc', text: '#0d2733', muted: '#4d6f80', border: 'rgba(11,120,163,.30)' },
    },
    forest: {
      dark:  { g1: '#4bd18a', g2: '#a6d046', accent: '#52d58f', bg: 'rgba(8,18,13,.97)', card: '#13261c', text: '#e9f4ed', muted: '#99b8a5', border: 'rgba(82,213,143,.42)' },
      light: { g1: '#24985b', g2: '#5f9b1f', accent: '#1b7a47', bg: 'rgba(249,253,250,.98)', card: '#eff6f0', text: '#14291b', muted: '#526f5c', border: 'rgba(27,122,71,.30)' },
    },
  };
  let omTheme = { theme: 'dark', palette: 'claude' };
  function getOmColors() {
    const pal = OM_PALETTES[omTheme.palette] || OM_PALETTES.claude;
    return pal[omTheme.theme === 'light' ? 'light' : 'dark'];
  }
  function refreshLiveThemeIcons() {
    const c = getOmColors();
    const grad = `linear-gradient(135deg, ${c.g1} 0%, ${c.g2} 100%)`;
    document.querySelectorAll('.__ap_2fa_btn__, .__tm_input_icon_btn__').forEach((b) => {
      b.style.background = grad;
      b.style.boxShadow = `0 3px 12px ${c.border}`;
    });
  }
  let omSiteDisabled = false;
  let omMfsData = {};
  function hostMatchesList(list) {
    if (!Array.isArray(list) || !list.length) return false;
    const h = (location.hostname || '').toLowerCase().replace(/^www\./, '');
    return list.some((d) => {
      const clean = String(d || '').toLowerCase().replace(/^www\./, '').trim();
      return clean && (h === clean || h.endsWith('.' + clean));
    });
  }
  function purgeAllAssistUi() {
    closeDropdown();
    document.querySelectorAll('.__tm_input_icon_btn__, .__ap_2fa_btn__, .__tm_mfs_btn__').forEach((b) => (b._cleanup ? b._cleanup() : b.remove()));
  }
  try {
    chrome.storage?.local?.get?.(['omnikeyThemePrefs', 'omDisabledHosts_v1', 'omMfsQuickFill_v1'], (r) => {
      if (r?.omnikeyThemePrefs) { omTheme = { ...omTheme, ...r.omnikeyThemePrefs }; refreshLiveThemeIcons(); }
      if (r?.omDisabledHosts_v1) {
        omSiteDisabled = hostMatchesList(r.omDisabledHosts_v1);
        if (omSiteDisabled) purgeAllAssistUi();
      }
      if (r?.omMfsQuickFill_v1) omMfsData = r.omMfsQuickFill_v1;
    });
    chrome.storage?.onChanged?.addListener?.((changes, area) => {
      if (area !== 'local') return;
      if (changes.omnikeyThemePrefs?.newValue) {
        omTheme = { ...omTheme, ...changes.omnikeyThemePrefs.newValue };
        refreshLiveThemeIcons();
      }
      if (changes.omDisabledHosts_v1) {
        omSiteDisabled = hostMatchesList(changes.omDisabledHosts_v1.newValue || []);
        if (omSiteDisabled) purgeAllAssistUi();
        else scheduleScan();
      }
      if (changes.omMfsQuickFill_v1) {
        omMfsData = changes.omMfsQuickFill_v1.newValue || {};
      }
    });
  } catch {}

  let activeDropdown = null;
  let activeTriggerBtn = null;
  let lastTargetElement = null;
  let pageMailWatchTimer = null;
  let pageMailWatchUntil = 0;

  document.addEventListener('contextmenu', (e) => { lastTargetElement = e.target; }, true);
  document.addEventListener('focusin', (e) => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.isContentEditable)) {
      lastTargetElement = e.target;
    }
  }, true);

  function escapeHtml(str) {
    return String(str || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function copyTextNow(text) {
    const val = String(text || '');
    if (!val) return;
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(val).catch(() => fallbackCopy(val));
    } else {
      fallbackCopy(val);
    }
  }

  function fallbackCopy(val) {
    try {
      const ta = document.createElement('textarea');
      ta.value = val;
      ta.style.cssText = 'position:fixed;top:-9999px;left:-9999px;opacity:0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    } catch {}
  }

  function showFloatingToast(text) {
    const existing = document.getElementById('__tm_ext_toast__');
    if (existing) existing.remove();
    const toast = document.createElement('div');
    toast.id = '__tm_ext_toast__';
    toast.textContent = text;
    const _tc = getOmColors();
    toast.style.cssText = `
      position:fixed;top:20px;right:20px;z-index:2147483647;background:linear-gradient(135deg,${_tc.g1},${_tc.g2});color:#fff;
      font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;font-size:13px;font-weight:700;
      padding:10px 16px;border-radius:99px;border:1px solid rgba(255,255,255,.45);
      box-shadow:0 12px 30px ${_tc.border};backdrop-filter:blur(12px);
      transition:opacity .2s ease,transform .2s ease;opacity:0;transform:translateY(-8px);pointer-events:none;
    `;
    (document.body || document.documentElement).appendChild(toast);
    requestAnimationFrame(() => { toast.style.opacity = '1'; toast.style.transform = 'translateY(0)'; });
    setTimeout(() => {
      toast.style.opacity = '0'; toast.style.transform = 'translateY(-8px)';
      setTimeout(() => toast.remove(), 220);
    }, 2800);
  }

  function setInputVal(input, value) {
    if (!input || value === undefined || value === null) return;
    input.focus();
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    if (input.isContentEditable) input.textContent = value;
    else if (setter) setter.call(input, value);
    else input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function getSingleDigitOtpBoxes() {
    const isVisible = (el) => el && el.offsetParent !== null && !el.disabled && !el.readOnly;
    const inputs = Array.from(document.querySelectorAll('input')).filter(isVisible);
    return inputs.filter((i) => i.maxLength === 1 && /^(tel|text|number|password|)$/i.test(i.type || 'text'));
  }

  function fillOtpSmart(otp, targetInput = null) {
    const clean = String(otp || '').replace(/\s+/g, '');
    if (!clean) return false;
    const singleBoxes = getSingleDigitOtpBoxes();
    if (singleBoxes.length >= clean.length) {
      for (let k = 0; k < clean.length; k++) setInputVal(singleBoxes[k], clean[k]);
      singleBoxes[clean.length - 1].focus();
      return true;
    }
    if (targetInput && document.contains(targetInput) && !targetInput.disabled && !targetInput.readOnly) {
      setInputVal(targetInput, clean);
      return true;
    }
    const isVisible = (el) => el && el.offsetParent !== null && !el.disabled && !el.readOnly;
    const otpInput = Array.from(document.querySelectorAll('input')).filter(isVisible).find(isOtpInput);
    if (otpInput) {
      setInputVal(otpInput, clean);
      return true;
    }
    return false;
  }

  function safeSendMessage(payload, cb) {
    try {
      if (!chrome?.runtime?.id) return false;
      chrome.runtime.sendMessage(payload, (res) => {
        if (chrome.runtime.lastError) return cb?.(null);
        cb?.(res);
      });
      return true;
    } catch {
      cb?.(null);
      return false;
    }
  }

  // ---- Page-Side Heartbeat (keeps MV3 Service Worker awake for 3 min after using Temp Mail) ----
  function startPageMailWatch(ms = 180000) {
    pageMailWatchUntil = Math.max(pageMailWatchUntil, Date.now() + ms);
    safeSendMessage({ type: 'START_TURBO_WATCH' });
    if (pageMailWatchTimer) return;
    pageMailWatchTimer = setInterval(() => {
      if (Date.now() > pageMailWatchUntil || !chrome?.runtime?.id) {
        clearInterval(pageMailWatchTimer);
        pageMailWatchTimer = null;
        return;
      }
      if (document.visibilityState === 'visible') {
        safeSendMessage({ type: 'PING_MAIL_NOW' });
      }
    }, 3000);
  }

  // ---- Step-1 Login Username/Email Memory (for accurate Step-2 Account-Specific 2FA Auto-Fill) ----
  let lastRememberedUser = '';
  function isLoginIdentifierInput(el) {
    if (!el || el.tagName !== 'INPUT') return false;
    const type = (el.type || 'text').toLowerCase();
    if (['password', 'hidden', 'checkbox', 'radio', 'submit', 'button', 'file', 'search'].includes(type)) return false;
    if (isOtpInput(el)) return false;
    if (type === 'email') return true;
    const ac = (el.autocomplete || '').toLowerCase();
    if (ac === 'username' || ac === 'email') return true;
    const meta = [el.name, el.id, el.placeholder, el.getAttribute('aria-label')].filter(Boolean).join(' ').toLowerCase();
    return /(login|user|email|account|identifier|handle|phone)/.test(meta);
  }

  function recordLoginUser(rawVal) {
    const v = String(rawVal || '').trim();
    if (v.length < 3 || v.length > 120 || v === lastRememberedUser) return;
    lastRememberedUser = v;
    try { sessionStorage.setItem('__ap_last_user__', v); } catch {}
    safeSendMessage({ type: 'REMEMBER_LOGIN_USER', hostname: location.hostname, user: v });
  }

  document.addEventListener('change', (e) => {
    if (isLoginIdentifierInput(e.target) && e.target.value) recordLoginUser(e.target.value);
  }, true);
  document.addEventListener('blur', (e) => {
    if (isLoginIdentifierInput(e.target) && e.target.value) recordLoginUser(e.target.value);
  }, true);
  document.addEventListener('submit', (e) => {
    const form = e.target;
    if (!form?.querySelectorAll) return;
    form.querySelectorAll('input').forEach((inp) => {
      if (isLoginIdentifierInput(inp) && inp.value) recordLoginUser(inp.value);
    });
  }, true);

  function getRememberedLoginUser() {
    // 1. Highest priority: exact email visibly displayed on the current 2FA screen (e.g. Google/Microsoft/GitHub account pill)
    const pill = document.querySelector('[data-email], [data-identifier], [aria-label*="@"]');
    if (pill) {
      const raw = pill.getAttribute('data-email') || pill.getAttribute('data-identifier') || pill.getAttribute('aria-label') || '';
      const em = raw.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
      if (em) return em[0].toLowerCase();
      if (raw && raw.length >= 3 && raw.length <= 120) return raw.trim().toLowerCase();
    }
    const visibleEmail = (document.body?.innerText || '').slice(0, 1200).match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
    if (visibleEmail) return visibleEmail[0].toLowerCase();
    // 2. Fallback: Step-1 remembered login user
    if (lastRememberedUser) return lastRememberedUser;
    try {
      const s = sessionStorage.getItem('__ap_last_user__');
      if (s) return s;
    } catch {}
    return '';
  }

  // ---- 1. Floating In-Page New-Mail / OTP / Link Popup Card (Click to Copy Right on Screen!) ----
  function showMailNotificationCard(mail) {
    const existing = document.getElementById('__authpro_mail_notif__');
    if (existing) existing.remove();

    const card = document.createElement('div');
    card.id = '__authpro_mail_notif__';
    card.style.cssText = `
      position:fixed;top:${(() => { try { const h = document.getElementById('dropkey-pro-shadow-host'); return h?.shadowRoot?.querySelector('.dk-savebar') ? '210px' : '18px'; } catch { return '18px'; } })()};right:18px;z-index:2147483647;width:336px;max-width:calc(100vw - 36px);
      background:linear-gradient(155deg,rgba(12,20,42,.97),rgba(8,14,30,.97));color:#f8fafc;
      border-radius:18px;padding:14px 15px;border:1px solid rgba(91,141,255,.45);
      box-shadow:0 20px 48px rgba(0,0,0,.46),inset 0 1px 0 rgba(255,255,255,.14);
      backdrop-filter:blur(18px);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;
      box-sizing:border-box;transition:opacity .22s ease,transform .22s ease;opacity:0;transform:translateY(-12px);
    `;

    const otpBlock = mail.otp ? `
      <div id="__ap_mn_otp_box__" title="ক্লিক করলেই কপি হবে" style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:9px 11px;border-radius:12px;background:rgba(16,185,129,.16);border:1px solid rgba(52,211,153,.48);cursor:pointer;margin-bottom:${mail.link ? '8px' : '0'};transition:background .15s">
        <div style="min-width:0">
          <div style="font-size:10px;color:#6ee7b7;font-weight:700;letter-spacing:.4px;margin-bottom:2px">ক্লিক করলেই কপি হবে</div>
          <strong style="font-family:ui-monospace,Menlo,monospace;font-size:20px;letter-spacing:2.5px;color:#34d399;line-height:1">${escapeHtml(mail.otp)}</strong>
        </div>
        <div style="display:flex;gap:6px;flex:none">
          <button type="button" id="__ap_mn_fill__" style="background:linear-gradient(135deg,#10b981,#059669);color:#fff;border:0;border-radius:9px;padding:7px 11px;font-size:11.5px;font-weight:700;cursor:pointer;box-shadow:0 4px 12px rgba(16,185,129,.35)">⚡ বসান</button>
          <button type="button" id="__ap_mn_copy__" style="background:rgba(255,255,255,.13);color:#fff;border:1px solid rgba(255,255,255,.16);border-radius:9px;padding:7px 10px;font-size:11.5px;font-weight:600;cursor:pointer">📋 কপি</button>
        </div>
      </div>` : '';

    const linkBlock = mail.link ? `
      <div style="display:flex;gap:6px">
        <button type="button" id="__ap_mn_qverify__" style="flex:none;background:linear-gradient(135deg,#10b981,#059669);color:#fff;border:0;border-radius:10px;padding:8px 10px;font-size:11.5px;font-weight:700;cursor:pointer" title="ট্যাব না হারিয়ে ব্যাকগ্রাউন্ডে লিংক ভেরিফাই করুন">⚡ ভেরিফাই</button>
        <button type="button" id="__ap_mn_link__" style="flex:1;background:linear-gradient(135deg,#5b8dff,#1fb9d0);color:#fff;border:0;border-radius:10px;padding:8px 10px;font-size:12px;font-weight:700;cursor:pointer">🔗 ওপেন ↗</button>
        <button type="button" id="__ap_mn_copylink__" style="flex:none;background:rgba(255,255,255,.12);color:#e2e8f0;border:1px solid rgba(255,255,255,.16);border-radius:10px;padding:8px 10px;font-size:11.5px;font-weight:600;cursor:pointer">📋 কপি</button>
      </div>` : '';

    card.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px">
        <div style="display:flex;align-items:center;gap:8px;min-width:0">
          <span style="width:24px;height:24px;border-radius:8px;background:linear-gradient(135deg,#5b8dff,#1fb9d0);display:grid;place-items:center;font-size:12px;flex:none;box-shadow:0 4px 10px rgba(91,141,255,.35)">✉️</span>
          <div style="min-width:0">
            <b style="display:block;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(mail.sender || 'নতুন মেইল')}</b>
            ${mail.to ? `<span style="display:block;font-size:10.5px;color:#94a3b8;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(mail.to)}</span>` : ''}
          </div>
        </div>
        <button type="button" id="__ap_mn_close__" style="background:rgba(255,255,255,.08);border:0;color:#cbd5e1;font-size:13px;width:24px;height:24px;border-radius:8px;cursor:pointer;display:grid;place-items:center;flex:none">✕</button>
      </div>
      <div style="font-size:12.5px;color:#e2e8f0;line-height:1.4;margin-bottom:${(otpBlock || linkBlock) ? '10px' : '0'};word-break:break-word">${escapeHtml(mail.subject)}</div>
      ${otpBlock}
      ${linkBlock}
    `;

    (document.body || document.documentElement).appendChild(card);
    requestAnimationFrame(() => { card.style.opacity = '1'; card.style.transform = 'translateY(0)'; });

    const close = () => {
      card.style.opacity = '0';
      card.style.transform = 'translateY(-12px)';
      setTimeout(() => card.remove(), 220);
    };
    let timer = setTimeout(close, 18000);
    card.addEventListener('mouseenter', () => clearTimeout(timer));
    card.addEventListener('mouseleave', () => { timer = setTimeout(close, 8000); });

    card.querySelector('#__ap_mn_close__').onclick = () => { clearTimeout(timer); close(); };

    const copyOtp = () => {
      copyTextNow(mail.otp);
      showFloatingToast(`✓ OTP ${mail.otp} কপি হয়েছে!`);
      clearTimeout(timer);
      close();
    };
    const otpBox = card.querySelector('#__ap_mn_otp_box__');
    if (otpBox) otpBox.onclick = (e) => {
      if (e.target.closest('button')) return;
      copyOtp();
    };
    const fillBtn = card.querySelector('#__ap_mn_fill__');
    if (fillBtn) fillBtn.onclick = (e) => {
      e.stopPropagation();
      copyTextNow(mail.otp);
      const ok = fillOtpSmart(mail.otp);
      showFloatingToast(ok ? `⚡ OTP ${mail.otp} বসে গেছে!` : `✓ OTP ${mail.otp} কপি হয়েছে!`);
      clearTimeout(timer);
      close();
    };
    const copyBtn = card.querySelector('#__ap_mn_copy__');
    if (copyBtn) copyBtn.onclick = (e) => { e.stopPropagation(); copyOtp(); };

    const qVerifyBtn = card.querySelector('#__ap_mn_qverify__');
    if (qVerifyBtn) qVerifyBtn.onclick = () => {
      showFloatingToast('⚡ ব্যাকগ্রাউন্ডে ভেরিফিকেশন লিংক খোলা হচ্ছে…');
      safeSendMessage({ type: 'QUICK_VERIFY_LINK', link: mail.link }, (r) => {
        showFloatingToast(r?.ok ? '✅ লিংক ব্যাকগ্রাউন্ডে ভেরিফাই সম্পন্ন!' : '⚠ লিংক ভেরিফাই করা যায়নি');
      });
      clearTimeout(timer);
      close();
    };
    const linkBtn = card.querySelector('#__ap_mn_link__');
    if (linkBtn) linkBtn.onclick = () => {
      window.open(mail.link, '_blank', 'noopener');
      clearTimeout(timer);
      close();
    };
    const copyLinkBtn = card.querySelector('#__ap_mn_copylink__');
    if (copyLinkBtn) copyLinkBtn.onclick = () => {
      copyTextNow(mail.link);
      showFloatingToast('✓ ভেরিফিকেশন লিংক কপি হয়েছে!');
      clearTimeout(timer);
      close();
    };
  }

  // ---- 2. Site + Account-Aware Automatic 2FA Input Detector & Auto-Fill ----
  function getLabelText(input) {
    let txt = '';
    if (input.id) {
      try { const lbl = document.querySelector(`label[for="${CSS.escape(input.id)}"]`); if (lbl) txt += ' ' + lbl.textContent; } catch {}
    }
    const parentLabel = input.closest('label');
    if (parentLabel) txt += ' ' + parentLabel.textContent;
    return txt;
  }

  function isOtpInput(input) {
    if (!input || input.tagName !== 'INPUT') return false;
    const type = (input.type || 'text').toLowerCase();
    if (!['text', 'tel', 'number', 'password', ''].includes(type)) return false;
    if (input.readOnly || input.disabled) return false;
    const ac = (input.autocomplete || '').toLowerCase();
    if (ac === 'one-time-code') return true;
    const meta = [
      input.name, input.id, input.placeholder, input.getAttribute('aria-label'), getLabelText(input),
    ].filter(Boolean).join(' ').toLowerCase();
    if (/(search|email|e-mail|username|password|confirm\s*pass)/.test(meta) && !/(otp|totp|2fa|two.?factor|auth.?code|verif)/.test(meta)) return false;
    return /(otp|totp|2fa|two.?factor|mfa|app_totp|auth.?code|verification.?code|authenticator|xxxxxx|6-digit|enter.?code)/.test(meta);
  }

  // Strictly distinguish Authenticator/TOTP 2FA pages from Phone Security Code (/challenge/ootp), SMS OTP, Email OTP, or Backup Codes
  function isAuthenticatorCodeContext(input, pageHint = '') {
    const path = (location.pathname || '').toLowerCase();
    const txt = String(pageHint || document.body?.innerText || '').slice(0, 2200).toLowerCase();

    // 1. Explicit non-authenticator challenge URLs (Google offline phone security code / SMS / backup code / prompt)
    if (/\/challenge\/(ootp|ipp|iam|bc|kpe|dp|pwd|selection|az|sq)\b/i.test(path)) return false;

    // 2. Explicit non-authenticator page text (offline Android security code, SMS/phone code, email OTP, backup/recovery code)
    if (/under\s+["'“”]?signing in to google["'“”]?\s+tap\s+security\s+code/i.test(txt)) return false;
    if (/open\s+the\s+settings\s+app[\s\S]{0,220}security\s+code/i.test(txt)) return false;
    if (/security\s+code\s*\(even\s+if\s+it'?s\s+offline\)/i.test(txt)) return false;
    if (/(8-digit\s+backup\s+code|enter\s+one\s+of\s+your\s+(8-digit\s+)?(backup|recovery)\s+codes)/i.test(txt)) return false;
    if (/(sent\s+(a\s+)?(verification\s+|security\s+|login\s+|6-digit\s+)?code\s+to\s+your\s+(email|inbox|phone|mobile|number)|check\s+your\s+(email|inbox|messages|sms)|via\s+text\s+message|text\s+message\s+\(sms\)|whatsapp\s+code)/i.test(txt)
      && !/(authenticator\s+app|google\s+authenticator|totp|authentication\s+app)/i.test(txt)) {
      return false;
    }

    // 3. Positive Authenticator / TOTP signals required for auto-fill
    if (/\/challenge\/totp\b/i.test(path)) return true;
    const meta = input ? [input.name, input.id, input.placeholder, input.getAttribute('aria-label'), getLabelText(input)].filter(Boolean).join(' ').toLowerCase() : '';
    if (/(totp|app_totp|authenticator|two.?factor|2fa|mfa)/.test(meta)) return true;
    return /(authenticator(\s+app)?|google\s+authenticator|authy|microsoft\s+authenticator|authentication\s+app|two[\s-]factor|two[\s-]step\s+verification|2fa\s+code|totp|time[\s-]based|code\s+generator|verify\s+with\s+app|অথেন্টিকেটর)/i.test(txt);
  }

  function isClearAccountWinner(matches) {
    if (!Array.isArray(matches) || !matches.length) return false;
    if (matches.length === 1) return true;
    const first = matches[0];
    const second = matches[1];
    if (first.exactAccount && !second?.exactAccount) return true;
    if (first.exactAccount && (first.score - (second?.score || 0)) >= 20) return true;
    return false;
  }

  function tryAutoSubmit2fa(targetInput) {
    setTimeout(() => {
      try {
        const form = targetInput?.closest?.('form') || document;
        const candidates = Array.from(form.querySelectorAll('button, input[type="submit"], [role="button"]')).filter((el) => {
          if (!el || el.disabled || el.offsetParent === null) return false;
          if (el.id === 'totpNext' || el.closest?.('#totpNext')) return true;
          if (el.type === 'submit') return true;
          const txt = (el.textContent || el.value || el.getAttribute('aria-label') || '').trim();
          return /^(next|verify|continue|submit|sign in|log in|confirm|done|পরবর্তী|যাচাই)$/i.test(txt);
        });
        const btn = candidates.find((el) => el.id === 'totpNext' || el.closest?.('#totpNext')) || candidates[0];
        if (btn) btn.click();
      } catch {}
    }, 450);
  }

  let split2faAutoTried = false;
  function trySplit2faAutoFill() {
    if (split2faAutoTried) return;
    const boxes = getSingleDigitOtpBoxes();
    if (boxes.length < 6 || boxes.some((b) => b.value)) return;
    const bodyTxt = (document.body?.innerText || '').slice(0, 2200);
    if (!isAuthenticatorCodeContext(boxes[0], bodyTxt)) return;
    split2faAutoTried = true;
    const rememberedUser = getRememberedLoginUser();
    safeSendMessage({ type: 'GET_MATCHING_2FA', hostname: location.hostname, pageHint: bodyTxt, rememberedUser }, (res) => {
      if (res?.locked) {
        showFloatingToast('🔒 OMNIKEY PRO PIN দিয়ে লক করা — পপআপ থেকে আনলক করুন');
        return;
      }
      if (!res?.ok || !res.matches?.length) return;
      const matches = res.matches;
      if (isClearAccountWinner(matches) && !boxes[0].value) {
        boxes[0].dataset.ap2faFilled = 'true';
        fillOtpSmart(matches[0].code);
        const label = matches[0].name ? `${matches[0].issuer} (${matches[0].name})` : matches[0].issuer;
        showFloatingToast(`🔐 OMNIKEY PRO: ${label} কোড (${matches[0].code}) অটো-বসে গেছে!`);
        if (res.autoSubmit2fa) tryAutoSubmit2fa(boxes[0]);
      }
    });
  }

  function attach2faAutoAssist(input) {
    if (!input || input.dataset.ap2faAttached === 'true') return;
    const pageHint = (document.body?.innerText || '').slice(0, 2200);
    // Do NOT hijack non-authenticator pages (Google Phone Security Code /challenge/ootp, SMS, Email OTP, Backup codes)
    if (!isAuthenticatorCodeContext(input, pageHint)) return;
    input.dataset.ap2faAttached = 'true';

    const rememberedUser = getRememberedLoginUser();
    safeSendMessage({ type: 'GET_MATCHING_2FA', hostname: location.hostname, pageHint, rememberedUser }, (res) => {
      if (!res?.ok) return;
      const isLocked = !!res.locked;
      const matches = res.matches || [];
      if (!isLocked && !matches.length) return;

      // Auto-fill ONLY when unlocked AND there is an unambiguous single or exact-account match
      const clearWinner = !isLocked && isClearAccountWinner(matches);
      if (!input.value && clearWinner) {
        input.dataset.ap2faFilled = 'true';
        fillOtpSmart(matches[0].code, input);
        const label = matches[0].name ? `${matches[0].issuer} (${matches[0].name})` : matches[0].issuer;
        showFloatingToast(`🔐 OMNIKEY PRO: ${label} কোড (${matches[0].code}) অটো-বসে গেছে!`);
        if (res.autoSubmit2fa) tryAutoSubmit2fa(input);
      }

      // Attach a crisp 🔐 badge neatly offset to the LEFT of DropKey's badge (zero overlap!)
      const btn = document.createElement('div');
      btn.className = '__ap_2fa_btn__';
      btn.title = isLocked ? 'OMNIKEY PRO লক করা আছে — আনলক করুন' : 'OMNIKEY PRO 2FA Auto-Fill (অ্যাকাউন্ট বদলাতে ক্লিক করুন)';
      const _c2 = getOmColors();
      btn.style.cssText = `
        position:fixed;background:linear-gradient(135deg,${_c2.g1} 0%,${_c2.g2} 100%);
        color:#fff;display:flex;align-items:center;justify-content:center;cursor:pointer;
        z-index:2147483641;box-shadow:0 3px 12px ${_c2.border};user-select:none;box-sizing:border-box;font-size:13px;
        border:1px solid rgba(255,255,255,.35);
      `;
      btn.textContent = isLocked ? '🔒' : '🔐';
      btn._boundInput = input;
      document.body.appendChild(btn);

      let ro = null;
      const cleanup2fa = () => {
        btn.remove();
        delete input.dataset.ap2faAttached;
        ro?.disconnect();
        input.removeEventListener('input', pos2fa);
        input.removeEventListener('change', pos2fa);
        window.removeEventListener('resize', pos2fa);
        window.removeEventListener('scroll', pos2fa, true);
      };
      btn._cleanup = cleanup2fa;

      function pos2fa() {
        if (!document.contains(input) || !isOtpInput(input)) { cleanup2fa(); return; }
        const rect = input.getBoundingClientRect();
        const cs = window.getComputedStyle(input);
        if (rect.width < 80 || rect.height < 22 || cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0 || rect.bottom < 0 || rect.top > window.innerHeight) { btn.style.display = 'none'; return; }
        const size = Math.round(Math.max(22, Math.min(30, rect.height - 10)));
        // Offset 36px from right edge so DropKey's badge (at right - 32px) never covers this button!
        const rightOffset = rect.width >= 150 ? 38 : Math.max(6, Math.round((rect.height - size) / 2));
        btn.style.display = 'flex';
        btn.style.width = `${size}px`;
        btn.style.height = `${size}px`;
        btn.style.borderRadius = `${Math.round(size * 0.26)}px`;
        btn.style.top = `${rect.top + (rect.height - size) / 2}px`;
        btn.style.left = `${rect.right - size - rightOffset}px`;
      }
      btn._reposition = pos2fa;
      pos2fa();
      [120, 350, 750, 1400].forEach((ms) => setTimeout(pos2fa, ms));
      input.addEventListener('input', pos2fa);
      input.addEventListener('change', pos2fa);
      input.addEventListener('focus', pos2fa);
      if (typeof ResizeObserver !== 'undefined') { ro = new ResizeObserver(pos2fa); ro.observe(input); }
      window.addEventListener('resize', pos2fa, { passive: true });
      window.addEventListener('scroll', pos2fa, true);

      const open2faPicker = () => {
        closeDropdown();
        const freshHint = (document.body?.innerText || '').slice(0, 2200);
        safeSendMessage({ type: 'GET_MATCHING_2FA', hostname: location.hostname, pageHint: freshHint, rememberedUser: getRememberedLoginUser() }, (fresh) => {
          if (fresh?.locked) {
            showFloatingToast('🔒 OMNIKEY PRO PIN দিয়ে লক করা — এক্সটেনশন পপআপ খুলে PIN দিয়ে আনলক করুন');
            return;
          }
          const list = fresh?.matches?.length ? fresh.matches : matches;
          if (!list.length) return;
          btn.textContent = '🔐';
          const dd = document.createElement('div');
          dd.className = '__tm_autofill_dropdown__';
          const _dc = getOmColors();
          dd.style.cssText = `
            position:fixed;width:300px;background:${_dc.bg};border-radius:14px;
            box-shadow:0 16px 40px rgba(0,0,0,.28);border:1px solid ${_dc.border};padding:8px;
            z-index:2147483646;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;
            display:flex;flex-direction:column;gap:6px;box-sizing:border-box;max-height:300px;overflow-y:auto;backdrop-filter:blur(16px);
          `;
          dd.innerHTML = `<div style="font-size:11px;font-weight:700;color:${_dc.muted};padding:2px 4px;display:flex;justify-content:space-between;align-items:center"><span>🔐 OMNIKEY 2FA (${escapeHtml(location.hostname)})</span><span style="font-size:10px;color:${_dc.accent}">⏱ ${list[0]?.left || 30}s</span></div>` +
            list.map((m, idx) => `
              <div style="display:flex;flex-direction:column;gap:4px">
                <button type="button" data-pidx="${idx}" style="width:100%;display:flex;align-items:center;justify-content:space-between;gap:8px;padding:9px 10px;border-radius:10px;border:1px solid ${m.exactAccount ? _dc.accent : _dc.border};background:${_dc.card};color:${_dc.text};cursor:pointer;text-align:left">
                  <div style="min-width:0;flex:1">
                    <div style="font-size:12.5px;font-weight:700;word-break:break-word">${m.exactAccount ? '✨ ' : (m.pinned ? '⭐ ' : '')}${escapeHtml(m.issuer)}</div>
                    ${m.name ? `<div style="font-size:11px;color:${_dc.muted};word-break:break-word">${escapeHtml(m.name)}</div>` : ''}
                  </div>
                  <strong style="font-family:ui-monospace,Menlo,monospace;font-size:15px;color:${(m.left || 30) <= 5 ? '#ef4444' : _dc.accent};letter-spacing:1px;flex:none">${escapeHtml(m.code)}</strong>
                </button>
                ${!m.domainLinked ? `<button type="button" data-linkidx="${idx}" style="align-self:flex-end;background:transparent;border:0;color:${_dc.accent};font-size:10.5px;font-weight:700;cursor:pointer;padding:0 4px">🔗 ${escapeHtml(location.hostname)} এর সাথে লিংক করুন</button>` : ''}
              </div>`).join('');
          document.body.appendChild(dd);
          activeDropdown = dd;
          activeTriggerBtn = btn;
          const rect = input.getBoundingClientRect();
          const estH = Math.min(300, 44 + list.length * 64);
          const spaceBelow = window.innerHeight - rect.bottom;
          dd.style.top = (spaceBelow < estH + 10 && rect.top > estH + 10) ? `${rect.top - estH - 6}px` : `${rect.bottom + 6}px`;
          dd.style.left = `${Math.max(10, Math.min(window.innerWidth - 310, rect.right - 300))}px`;
          dd.querySelectorAll('[data-pidx]').forEach((b) => (b.onclick = (ev) => {
            ev.stopPropagation();
            const chosen = list[+b.dataset.pidx];
            fillOtpSmart(chosen.code, input);
            showFloatingToast(`🔐 ${chosen.issuer} কোড (${chosen.code}) বসে গেছে!`);
            closeDropdown();
          }));
          dd.querySelectorAll('[data-linkidx]').forEach((lb) => (lb.onclick = (ev) => {
            ev.stopPropagation();
            const chosen = list[+lb.dataset.linkidx];
            safeSendMessage({ type: 'LINK_2FA_DOMAIN', id: chosen.id, hostname: location.hostname }, (lr) => {
              if (lr?.ok) {
                lb.remove();
                showFloatingToast(`🔗 ${chosen.issuer} এর সাথে ${location.hostname} লিংক হয়েছে ✓`);
              }
            });
          }));
        });
      };

      btn.addEventListener('click', (e) => {
        e.stopPropagation(); e.preventDefault();
        if (activeDropdown && activeTriggerBtn === btn) closeDropdown();
        else open2faPicker();
      });

      // If multiple matches exist and no clear winner, automatically show the 1-click picker on focus!
      if (!isLocked && matches.length > 1 && !clearWinner && !input.value) {
        input.addEventListener('focus', () => { if (!input.value) open2faPicker(); }, { once: true });
        if (document.activeElement === input) open2faPicker();
      }
    });
  }

  // ---- 3. Smart Auto-Sizing Email Input Detector & Autofill ----
  function isEmailInput(input) {
    if (!input || input.tagName !== 'INPUT') return false;
    const type = (input.type || 'text').toLowerCase();
    if (!['email', 'text', ''].includes(type)) return false;
    if (input.readOnly || input.disabled) return false;
    if (input.closest('form[role="search"], [role="search"], header nav')) return false;
    const role = (input.getAttribute('role') || '').toLowerCase();
    if (['searchbox', 'combobox', 'spinbutton'].includes(role)) return false;

    const meta = [
      input.name, input.id, input.placeholder, input.autocomplete,
      input.getAttribute('aria-label'), input.getAttribute('data-testid'), getLabelText(input),
    ].filter(Boolean).join(' ').toLowerCase();

    if (/(pass|pwd|secret|confirm|re-?enter\s*pass|search|ask\s+gmail|find|query|filter|otp|totp|2fa|verif|code|token|pin|captcha)/.test(meta)) {
      return false;
    }
    if (location.hostname === 'mail.google.com' && type !== 'email') return false;
    if (type === 'email' || (input.autocomplete || '').toLowerCase() === 'email') return true;
    return /(\be-?mail\b|ইমেইল|email\s*address|mail\s*address|email_address|user_?email)/.test(meta);
  }

  function makeIconSvg(size, isClose = false) {
    const ic = Math.max(12, Math.round(size * 0.52));
    if (isClose) return `<svg viewBox="0 0 24 24" width="${ic}" height="${ic}" stroke="#fff" stroke-width="2.6" stroke-linecap="round" fill="none" style="pointer-events:none;"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`;
    return `<svg viewBox="0 0 24 24" width="${ic}" height="${ic}" fill="#ffffff" style="pointer-events:none;"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>`;
  }

  function attachEmailIcon(input) {
    if (!input || input.dataset.tmIconAttached === 'true') return;
    input.dataset.tmIconAttached = 'true';

    const btn = document.createElement('div');
    btn.className = '__tm_input_icon_btn__';
    btn.title = 'Temp Mail Autofill';
    const _cm = getOmColors();
    btn.style.cssText = `
      position:fixed;background:linear-gradient(135deg,${_cm.g1} 0%,${_cm.g2} 100%);
      display:flex;align-items:center;justify-content:center;cursor:pointer;
      z-index:2147483640;box-shadow:0 3px 12px ${_cm.border};border:1px solid rgba(255,255,255,.35);
      transition:transform .15s ease;user-select:none;box-sizing:border-box;
    `;
    btn._boundInput = input;
    document.body.appendChild(btn);

    let lastSize = 0;
    let ro = null;
    const cleanupEmail = () => {
      btn.remove();
      delete input.dataset.tmIconAttached;
      ro?.disconnect();
      input.removeEventListener('input', updatePos);
      input.removeEventListener('change', updatePos);
      input.removeEventListener('blur', updatePos);
      window.removeEventListener('resize', updatePos);
      window.removeEventListener('scroll', updatePos, true);
    };
    btn._cleanup = cleanupEmail;

    function updatePos() {
      if (!document.contains(input) || !isEmailInput(input)) { cleanupEmail(); return; }
      const val = (input.value || '').trim();
      const rect = input.getBoundingClientRect();
      const cs = window.getComputedStyle(input);
      if ((val.includes('@') && val.length >= 6) || rect.width < 110 || rect.height < 24 || cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0 || cs.pointerEvents === 'none' || rect.bottom < 0 || rect.top > window.innerHeight || rect.right < 0 || rect.left > window.innerWidth) {
        btn.style.display = 'none';
        if (activeTriggerBtn === btn) closeDropdown();
        return;
      }
      const size = Math.round(Math.max(22, Math.min(30, rect.height - 12)));
      // Offset 38px from right edge on wide inputs so DropKey's badge (at right - 32px) never covers Temp Mail ⚡!
      const padRight = rect.width >= 170 ? 38 : Math.max(6, Math.round((rect.height - size) / 2));
      btn.style.display = 'flex';
      btn.style.width = `${size}px`;
      btn.style.height = `${size}px`;
      btn.style.borderRadius = `${Math.max(6, Math.round(size * 0.24))}px`;
      btn.style.top = `${rect.top + (rect.height - size) / 2}px`;
      btn.style.left = `${rect.right - size - padRight}px`;
      btn.dataset.sz = String(size);
      if (size !== lastSize) { lastSize = size; btn.innerHTML = makeIconSvg(size, activeTriggerBtn === btn); }
    }
    btn._reposition = updatePos;
    updatePos();
    [120, 350, 750, 1400].forEach((ms) => setTimeout(updatePos, ms));
    input.addEventListener('input', updatePos);
    input.addEventListener('change', updatePos);
    input.addEventListener('focus', updatePos);
    input.addEventListener('blur', updatePos);
    if (typeof ResizeObserver !== 'undefined') { ro = new ResizeObserver(updatePos); ro.observe(input); }
    window.addEventListener('resize', updatePos, { passive: true });
    window.addEventListener('scroll', updatePos, true);

    btn.addEventListener('click', (e) => {
      e.stopPropagation(); e.preventDefault();
      if (activeDropdown && activeTriggerBtn === btn) closeDropdown();
      else openEmailDropdown(input, btn);
    });
  }

  async function openEmailDropdown(input, triggerBtn) {
    closeDropdown();
    let storageData = {};
    let siteAddr = '';
    try { storageData = await new Promise((res) => chrome.storage.local.get(['activeAddr'], (d) => res(d || {}))); } catch {}
    try {
      siteAddr = await new Promise((res) => safeSendMessage({ type: 'GET_SITE_TEMP_MAIL', hostname: location.hostname }, (r) => res(r?.addr || '')));
    } catch {}
    const currentEmail = storageData.activeAddr || 'নতুন মেইল তৈরি করুন';
    triggerBtn.innerHTML = makeIconSvg(Number(triggerBtn.dataset.sz) || 28, true);
    activeTriggerBtn = triggerBtn;

    const dropdown = document.createElement('div');
    dropdown.className = '__tm_autofill_dropdown__';
    dropdown.style.cssText = `
      position:fixed;width:284px;background:#ffffff;border-radius:14px;
      box-shadow:0 14px 36px rgba(15,23,42,.22);border:1px solid #e2e8f0;padding:10px;
      z-index:2147483646;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;
      box-sizing:border-box;display:flex;flex-direction:column;gap:8px;
    `;
    const siteBtnHtml = (siteAddr && siteAddr.toLowerCase() !== currentEmail.toLowerCase())
      ? `<button type="button" id="__tm_btn_site__" style="width:100%;background:linear-gradient(135deg,#10b981,#059669);color:#fff;border:0;border-radius:10px;padding:9px 12px;font-size:12.5px;font-weight:700;cursor:pointer;word-break:break-all;">✨ এই সাইটের মেইল: ${escapeHtml(siteAddr)}</button>`
      : '';
    dropdown.innerHTML = `
      ${siteBtnHtml}
      <button type="button" id="__tm_btn_fill__" style="width:100%;background:linear-gradient(135deg,#5b8dff,#1fb9d0);color:#fff;border:0;border-radius:10px;padding:10px 12px;font-size:13px;font-weight:700;cursor:pointer;word-break:break-all;">${escapeHtml(currentEmail)}</button>
      <div style="display:flex;gap:5px">
        <button type="button" data-dom="random" style="flex:1;background:#0a1226;color:#fff;border:0;border-radius:9px;padding:8px 6px;font-size:11.5px;font-weight:700;cursor:pointer">⚡ Random</button>
        <button type="button" data-dom="safix.tech" style="flex:1;background:#1e293b;color:#f8fafc;border:1px solid #334155;border-radius:9px;padding:8px 6px;font-size:11px;font-weight:600;cursor:pointer">@safix.tech</button>
        <button type="button" data-dom="mdsafiislam.tech" style="flex:1;background:#1e293b;color:#f8fafc;border:1px solid #334155;border-radius:9px;padding:8px 6px;font-size:11px;font-weight:600;cursor:pointer">@mdsafi…</button>
      </div>
      <button type="button" id="__tm_btn_dash__" style="width:100%;background:#f1f5f9;color:#334155;border:1px solid #cbd5e1;border-radius:10px;padding:8px 12px;font-size:12px;font-weight:600;cursor:pointer;">Dashboard ↗</button>
    `;
    document.body.appendChild(dropdown);
    activeDropdown = dropdown;
    const rect = input.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    dropdown.style.top = (spaceBelow < 165 && rect.top > 165) ? `${rect.top - 165}px` : `${rect.bottom + 6}px`;
    dropdown.style.left = `${Math.max(10, Math.min(window.innerWidth - 294, rect.right - 284))}px`;

    const siteBtn = dropdown.querySelector('#__tm_btn_site__');
    if (siteBtn) {
      siteBtn.onclick = (ev) => {
        ev.stopPropagation();
        setInputVal(input, siteAddr);
        recordLoginUser(siteAddr);
        startPageMailWatch();
        showFloatingToast(`✨ এই সাইটের মেইল বসেছে: ${siteAddr}`);
        closeDropdown();
      };
    }
    dropdown.querySelector('#__tm_btn_fill__').onclick = (ev) => {
      ev.stopPropagation();
      if (storageData.activeAddr) {
        setInputVal(input, storageData.activeAddr);
        recordLoginUser(storageData.activeAddr);
        safeSendMessage({ type: 'SAVE_SITE_TEMP_MAIL', hostname: location.hostname, addr: storageData.activeAddr });
        startPageMailWatch();
        showFloatingToast(`✓ Temp Mail inserted: ${storageData.activeAddr}`);
      }
      closeDropdown();
    };
    dropdown.querySelectorAll('[data-dom]').forEach((db) => (db.onclick = (ev) => {
      ev.stopPropagation();
      const dom = db.dataset.dom || 'random';
      db.textContent = '…';
      dropdown.querySelectorAll('[data-dom]').forEach((x) => { x.disabled = true; });
      safeSendMessage({ type: 'GENERATE_NEW_ADDR', domain: dom }, (res) => {
        if (res?.ok && res.addr) {
          setInputVal(input, res.addr);
          recordLoginUser(res.addr);
          safeSendMessage({ type: 'SAVE_SITE_TEMP_MAIL', hostname: location.hostname, addr: res.addr });
          startPageMailWatch();
          showFloatingToast(`✨ New Temp Mail inserted: ${res.addr}`);
        } else {
          showFloatingToast('নতুন মেইল তৈরি ব্যর্থ হয়েছে');
        }
        closeDropdown();
      });
    }));
    dropdown.querySelector('#__tm_btn_dash__').onclick = (ev) => {
      ev.stopPropagation(); safeSendMessage({ type: 'OPEN_DASHBOARD' }); closeDropdown();
    };
  }

  function closeDropdown() {
    if (activeDropdown) { activeDropdown.remove(); activeDropdown = null; }
    if (activeTriggerBtn) {
      if (activeTriggerBtn.classList.contains('__tm_input_icon_btn__')) {
        activeTriggerBtn.innerHTML = makeIconSvg(Number(activeTriggerBtn.dataset.sz) || 28, false);
      }
      activeTriggerBtn = null;
    }
  }

  document.addEventListener('click', (e) => {
    if (activeDropdown && !activeDropdown.contains(e.target) && (!activeTriggerBtn || !activeTriggerBtn.contains(e.target))) closeDropdown();
  });

  function isMfsWalletInput(input) {
    if (!input || input.tagName !== 'INPUT' || input.readOnly || input.disabled) return false;
    const type = (input.type || 'text').toLowerCase();
    if (!['tel', 'text', 'number', ''].includes(type)) return false;
    const sig = [input.name, input.id, input.placeholder, input.getAttribute('aria-label'), getLabelText(input)].filter(Boolean).join(' ').toLowerCase();
    if (/(otp|pin|code|verif|cvv|cvc)/.test(sig)) return false;
    return /(bkash|nagad|rocket|upay|wallet|mobile.?bank|mfs|payer|account.?number|বিকাশ|নগদ|রকেট)/.test(sig);
  }

  function attachMfsQuickIcon(input) {
    const nums = [
      omMfsData.bkash ? { label: 'bKash', val: omMfsData.bkash } : null,
      omMfsData.nagad ? { label: 'Nagad', val: omMfsData.nagad } : null,
      omMfsData.rocket ? { label: 'Rocket', val: omMfsData.rocket } : null,
    ].filter(Boolean);
    if (!nums.length || !input || input.dataset.tmMfsAttached === 'true') return;
    input.dataset.tmMfsAttached = 'true';
    const btn = document.createElement('div');
    btn.className = '__tm_mfs_btn__';
    btn.title = 'OMNIKEY MFS কুইক-ফিল (OTP ছাড়া শুধু নম্বর)';
    btn.textContent = '৳';
    const _cm = getOmColors();
    btn.style.cssText = `position:fixed;background:linear-gradient(135deg,${_cm.g1},${_cm.g2});color:#fff;font-weight:800;font-size:13px;display:flex;align-items:center;justify-content:center;cursor:pointer;z-index:2147483640;box-shadow:0 3px 10px ${_cm.border};border:1px solid rgba(255,255,255,.35);user-select:none;`;
    btn._boundInput = input;
    document.body.appendChild(btn);
    const upd = () => {
      if (!document.contains(input) || !isMfsWalletInput(input)) { btn.remove(); delete input.dataset.tmMfsAttached; return; }
      const rect = input.getBoundingClientRect();
      const cs = window.getComputedStyle(input);
      if (rect.width < 90 || rect.height < 22 || cs.display === 'none' || cs.visibility === 'hidden' || rect.bottom < 0 || rect.top > window.innerHeight) { btn.style.display = 'none'; return; }
      const sz = Math.round(Math.max(22, Math.min(28, rect.height - 10)));
      btn.style.display = 'flex';
      btn.style.width = `${sz}px`; btn.style.height = `${sz}px`; btn.style.borderRadius = '7px';
      btn.style.top = `${rect.top + (rect.height - sz) / 2}px`; btn.style.left = `${rect.right - sz - 8}px`;
    };
    btn._reposition = upd;
    btn._cleanup = () => { btn.remove(); delete input.dataset.tmMfsAttached; };
    upd();
    btn.onclick = (e) => {
      e.stopPropagation(); e.preventDefault();
      closeDropdown();
      const dd = document.createElement('div');
      dd.className = '__tm_autofill_dropdown__';
      const _dc = getOmColors();
      dd.style.cssText = `position:fixed;width:230px;background:${_dc.bg};border:1px solid ${_dc.border};border-radius:12px;padding:8px;z-index:2147483646;display:flex;flex-direction:column;gap:6px;box-shadow:0 12px 32px rgba(0,0,0,.3)`;
      dd.innerHTML = `<div style="font-size:11px;font-weight:700;color:${_dc.muted}">৳ MFS / পেমেন্ট নম্বর (নিরাপদ ফিল)</div>` +
        nums.map((n, i) => `<button type="button" data-mfs="${i}" style="width:100%;display:flex;justify-content:space-between;padding:8px 10px;border-radius:9px;border:1px solid ${_dc.border};background:${_dc.card};color:${_dc.text};cursor:pointer;font-size:12px"><b>${escapeHtml(n.label)}</b><span>${escapeHtml(n.val)}</span></button>`).join('');
      document.body.appendChild(dd);
      activeDropdown = dd; activeTriggerBtn = btn;
      const r = input.getBoundingClientRect();
      dd.style.top = `${r.bottom + 6}px`; dd.style.left = `${Math.max(10, Math.min(window.innerWidth - 240, r.right - 230))}px`;
      dd.querySelectorAll('[data-mfs]').forEach((b) => (b.onclick = (ev) => {
        ev.stopPropagation();
        const chosen = nums[+b.dataset.mfs];
        setInputVal(input, chosen.val);
        showFloatingToast(`৳ ${chosen.label} নম্বর বসে গেছে ✓`);
        closeDropdown();
      }));
    };
  }

  function fill2faFromShortcut() {
    if (omSiteDisabled) return;
    const bodyTxt = (document.body?.innerText || '').slice(0, 2200);
    safeSendMessage({ type: 'GET_MATCHING_2FA', hostname: location.hostname, pageHint: bodyTxt, rememberedUser: getRememberedLoginUser() }, (res) => {
      if (res?.locked) return showFloatingToast('🔒 OMNIKEY PIN দিয়ে লক করা — আগে আনলক করুন');
      const top = res?.matches?.[0];
      if (!top) return showFloatingToast('এই সাইটের জন্য কোনো 2FA পাওয়া যায়নি');
      const active = document.activeElement;
      const target = (active?.tagName === 'INPUT' && active.offsetParent !== null) ? active : Array.from(document.querySelectorAll(INPUT_SCAN_SELECTOR)).find((el) => el.offsetParent !== null && isOtpInput(el));
      if (fillOtpSmart(top.code, target || null)) {
        showFloatingToast(`⚡ ${top.issuer} (${top.code}) বসে গেছে!`);
      } else {
        copyTextNow(top.code);
        showFloatingToast(`📋 ${top.issuer} (${top.code}) কপি হয়েছে`);
      }
    });
  }

  document.addEventListener('keydown', (e) => {
    if (e.altKey && e.shiftKey && (e.code === 'Digit2' || e.key === '@' || e.key === '2')) {
      e.preventDefault();
      fill2faFromShortcut();
    }
  });

  const INPUT_SCAN_SELECTOR = 'input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([type="submit"]):not([type="button"]):not([type="reset"]):not([type="file"]):not([type="image"]):not([type="range"]):not([type="color"])';

  function scanInputs() {
    if (omSiteDisabled) { purgeAllAssistUi(); return; }
    document.querySelectorAll('.__tm_input_icon_btn__, .__ap_2fa_btn__, .__tm_mfs_btn__').forEach((b) => {
      if (!b._boundInput || !document.contains(b._boundInput)) {
        if (b._cleanup) b._cleanup();
        else b.remove();
      } else if (b._reposition) {
        b._reposition();
      }
    });
    document.querySelectorAll(INPUT_SCAN_SELECTOR).forEach((inp) => {
      if (isOtpInput(inp)) attach2faAutoAssist(inp);
      else if (isEmailInput(inp)) attachEmailIcon(inp);
      else if (isMfsWalletInput(inp)) attachMfsQuickIcon(inp);
    });
    trySplit2faAutoFill();
  }

  let scanTimer = null;
  function scheduleScan() {
    if (scanTimer || document.hidden) return;
    scanTimer = setTimeout(() => {
      scanTimer = null;
      if (!document.hidden) scanInputs();
    }, 280);
  }

  scanInputs();
  setInterval(() => {
    if (!document.hidden && document.visibilityState === 'visible') scanInputs();
  }, 4500);
  new MutationObserver(scheduleScan).observe(document.body || document.documentElement, { childList: true, subtree: true });
  let repoRaf = 0;
  const repositionAll = () => {
    if (repoRaf) return;
    const btns = document.querySelectorAll('.__tm_input_icon_btn__, .__ap_2fa_btn__, .__tm_mfs_btn__');
    if (!btns.length) return;
    repoRaf = requestAnimationFrame(() => {
      repoRaf = 0;
      document.querySelectorAll('.__tm_input_icon_btn__, .__ap_2fa_btn__, .__tm_mfs_btn__').forEach((b) => b._reposition?.());
    });
  };
  document.addEventListener('transitionend', repositionAll, true);
  document.addEventListener('animationend', repositionAll, true);

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.type === 'NEW_MAIL_POPUP' && msg.mail) {
      if (msg.mail.otp && Date.now() < pageMailWatchUntil) {
        const isVisible = (el) => el && el.offsetParent !== null && !el.disabled && !el.readOnly;
        const otpEl = Array.from(document.querySelectorAll('input')).filter(isVisible).find((el) => isOtpInput(el) && !el.value && !isAuthenticatorCodeContext(el));
        const splitBoxes = getSingleDigitOtpBoxes();
        if (otpEl || (splitBoxes.length >= String(msg.mail.otp).length && !splitBoxes[0].value && !isAuthenticatorCodeContext(splitBoxes[0]))) {
          if (fillOtpSmart(msg.mail.otp, otpEl || null)) {
            showFloatingToast(`⚡ ইমেইল OTP (${msg.mail.otp}) অটো-বসে গেছে!`);
          }
        }
      }
      showMailNotificationCard(msg.mail);
      sendResponse({ ok: true });
      return true;
    }
    if (msg?.type === 'AUTOFILL_TEMP_MAIL' && msg.addr) {
      startPageMailWatch();
      const el = (lastTargetElement && document.contains(lastTargetElement)) ? lastTargetElement : document.activeElement;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) {
        setInputVal(el, msg.addr);
        recordLoginUser(msg.addr);
        showFloatingToast(`✓ Temp Mail inserted: ${msg.addr}`);
        sendResponse({ ok: true });
      } else {
        copyTextNow(msg.addr);
        showFloatingToast(`✓ Copied: ${msg.addr}`);
        sendResponse({ ok: false });
      }
      return true;
    }
    if (msg?.type === 'SHORTCUT_FILL_2FA') {
      fill2faFromShortcut();
      sendResponse({ ok: true });
      return true;
    }
    return false;
  });
})();
