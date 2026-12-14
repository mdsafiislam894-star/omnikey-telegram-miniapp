// OMNIKEY MAX — In-Process Background Router & @Omnikeypro_bot Native Features
import { safiHandlers } from '../safi/bg-safi.js';
import { generateCode, secondsLeft, parseOtpauth } from './otp.js';
import { decodeMigration } from './migration.js';
import { loadVault, saveVault, addAccounts, emptyVault, mergeVaults } from './store.js';
import { GOOGLE_CLIENT_ID, SCOPES, TEMP_MAIL_CONFIG } from './config.js';
import { refreshWithPermanentToken, launchPkceCodeFlow, loadOAuthClientSecret, resolveActiveClientId } from './drive-core.js';
import { toast, openModal, esc } from './ui.js';
import { ic } from './icons.js';

const DEFAULT_SERVER = 'https://omnikey-tempmail.omnikey-mdsafi.workers.dev';
const tg = () => window.__omnikeyTg;

function generateClientId() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return 'ext_' + Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

async function ensureInitialStorage() {
  const tgInfo = tg();
  const inTg = Boolean(tgInfo?.isTelegram);
  const tgUid = tgInfo?.user?.id || globalThis.window?.Telegram?.WebApp?.initDataUnsafe?.user?.id;
  const tgFallbackId = tgUid ? `tg_${tgUid}` : '';
  const canonicalId = inTg && tgFallbackId
    ? tgFallbackId
    : (TEMP_MAIL_CONFIG.defaultClientId || 'ext_dadcdae2840b34deb858e9dd12f42036');
  const st = await chrome.storage.local.get(['clientId', 'mailClientIdManualAt', 'serverUrl', 'autoCopy', 'notify', 'sound', 'prefDomain', 'activeAddr']);
  const patch = {};
  if (!st.clientId || (inTg && tgFallbackId && st.clientId === 'ext_dadcdae2840b34deb858e9dd12f42036' && !st.mailClientIdManualAt)) {
    patch.clientId = canonicalId;
    if (st.clientId) {
      patch.activeAddr = '';
      patch.activeAddrId = '';
      patch.recentAddrs = [];
    }
  }
  if (!st.serverUrl) patch.serverUrl = DEFAULT_SERVER;
  if (st.autoCopy === undefined) patch.autoCopy = true;
  if (st.notify === undefined) patch.notify = true;
  if (st.sound === undefined) patch.sound = true;
  if (st.prefDomain === undefined) patch.prefDomain = -1;
  if (Object.keys(patch).length) await chrome.storage.local.set(patch);

  // Auto-align Telegram Mini App clientId with linked bot inbox unless manually overridden
  try {
    const botStatus = await tgInfo?.getBotMailAlertStatus?.();
    const curId = patch.clientId || st.clientId;
    if (botStatus?.ok && botStatus.clientId && !st.mailClientIdManualAt && botStatus.clientId !== curId) {
      await chrome.storage.local.set({ clientId: botStatus.clientId, activeAddr: '', activeAddrId: '', recentAddrs: [] });
      window.__omnikeyTgShim?.broadcastRuntimeMessage?.({ type: 'CLIENT_ID_UPDATED', clientId: botStatus.clientId });
    }
  } catch {}
}
ensureInitialStorage();

function getRootDomain(hostname) {
  const h = String(hostname || '').toLowerCase().replace(/^www\./, '').trim();
  const parts = h.split('.').filter(Boolean);
  if (parts.length <= 2) return h;
  const tld2 = parts.slice(-2).join('.');
  if (/^(co|com|org|net|gov|edu|ac)\.[a-z]{2}$/.test(tld2) && parts.length >= 3) return parts.slice(-3).join('.');
  return tld2;
}

// Haptic feedback on button clicks & copies
document.addEventListener('click', (e) => {
  if (e.target.closest('button, .card, .tm-msg-card, .chip')) {
    tg()?.haptic?.('light');
  }
}, { passive: true });

// Telegram Native BackButton Manager for Modals
if (tg()?.webApp?.BackButton && (!tg()?.webApp?.isVersionAtLeast || tg().webApp.isVersionAtLeast('6.1'))) {
  const bb = tg().webApp.BackButton;
  const syncBackButton = () => {
    const hasOverlay = Boolean(document.querySelector('#modalRoot .overlay'));
    if (hasOverlay) bb.show();
    else bb.hide();
  };
  bb.onClick(() => {
    const ov = document.querySelector('#modalRoot .overlay:last-of-type');
    if (ov) {
      ov.querySelector('[data-close], #closeBtn, .close-x')?.click?.() || ov.remove();
      syncBackButton();
    }
  });
  new MutationObserver(syncBackButton).observe(document.getElementById('modalRoot') || document.body, { childList: true });
}

// Native Telegram Camera QR Scanner hooked onto #qTabQr (safe even if module loads after DOMContentLoaded)
function bindTelegramUiHooks() {
  const qrBtn = document.getElementById('qTabQr');
  if (qrBtn && !qrBtn.dataset.tgBound) {
    qrBtn.dataset.tgBound = '1';
    qrBtn.title = 'টেলিগ্রাম ক্যামেরা দিয়ে 2FA QR স্ক্যান করুন';
    qrBtn.onclick = async (e) => {
      e.preventDefault();
      e.stopImmediatePropagation();
      try {
        const text = await tg().scanQrPopup('আপনার 2FA বা Google Authenticator QR ক্যামেরায় ধরুন');
        const parsed = [];
        if (/^otpauth-migration:\/\//i.test(text.trim())) {
          parsed.push(...decodeMigration(text.trim()));
        } else if (/^otpauth:\/\//i.test(text.trim())) {
          parsed.push(parseOtpauth(text.trim()));
        }
        if (!parsed.length) return toast('বৈধ 2FA QR কোড পাওয়া যায়নি');
        const cur = loadVault();
        const res = addAccounts(cur, parsed);
        cur.updatedAt = Date.now();
        saveVault(cur);
        await chrome.storage.local.set({ authproVault: cur });
        window.__omnikeyTgShim?.broadcastRuntimeMessage?.({ type: 'VK_VAULT_UPDATED_FROM_BG' });
        tg()?.haptic?.('success');
        toast(`✅ ${res.added}টি নতুন 2FA অ্যাকাউন্ট যোগ হয়েছে (${res.skipped} ডুপ্লিকেট)`);
        location.reload();
      } catch (err) {
        toast(err?.message || 'QR স্ক্যান সম্পন্ন হয়নি');
      }
    };
  }

  // Repurpose Side Panel button into "Telegram Cloud & Bot Hub"
  const sideBtn = document.getElementById('sideBtn');
  if (sideBtn && !sideBtn.dataset.tgBound) {
    sideBtn.dataset.tgBound = '1';
    sideBtn.title = 'Telegram Cloud, Bot Alerts ও Biometric হাব';
    sideBtn.onclick = (e) => {
      e.preventDefault();
      e.stopImmediatePropagation();
      window.__omnikeyOpenTelegramHub();
    };
  }
}

if (document.readyState === 'loading') {
  window.addEventListener('DOMContentLoaded', () => setTimeout(bindTelegramUiHooks, 60), { once: true });
} else {
  setTimeout(bindTelegramUiHooks, 60);
}

window.__omnikeyOpenTelegramHub = async () => {
  const st = await chrome.storage.local.get(['clientId', 'serverUrl', 'activeAddr']);
  const botStatus = await tg()?.getBotMailAlertStatus?.().catch(() => ({ ok: false, linked: false }));
  const bioOn = localStorage.getItem('om_tg_bio') === '1';
  const botHandle = TEMP_MAIL_CONFIG.telegramBotHandle || '@checkermail420_bot';
  const u = tg()?.user;

  const m = openModal(`
    <h3>${ic('boltFull')} ${esc(botHandle)} হাব</h3>
    <p class="hint">${u ? `সংযুক্ত Telegram: <b>${esc(u.first_name || '')} ${esc(u.username ? '@' + u.username : '')}</b>` : 'Live Temp Mail Bot Alerts ও ক্যামেরা QR স্ক্যান নিয়ন্ত্রণ করুন।'}</p>

    <div class="af-card" style="padding:11px;margin-bottom:9px">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px">
        <div>
          <b style="font-size:13px">📩 ${esc(botHandle)} লাইভ মেইল অ্যালার্ট</b>
          <div class="hint" style="margin:2px 0 0">${botStatus?.linked ? 'সক্রিয় ✅ — নতুন Temp Mail ও OTP সরাসরি Telegram DM-এ যাবে' : 'চালু করলে মিনি-অ্যাপ বন্ধ থাকলেও নতুন OTP সরাসরি চ্যাটে আসবে'}</div>
        </div>
        <input type="checkbox" id="tgBotToggle" ${botStatus?.linked ? 'checked' : ''} style="width:20px;height:20px">
      </div>
      ${st.activeAddr ? `<div class="mini-muted" style="font-size:11px">বর্তমান মেইল: <code>${esc(st.activeAddr)}</code></div>` : ''}
    </div>

    <div class="switch"><span>🛡 মোবাইল Telegram Biometric আনলক</span><input type="checkbox" id="tgBioTog" ${bioOn ? 'checked' : ''}></div>
    <button class="btn block" id="tgCamQrBtn" style="margin-top:8px">${ic('qr','sm')} ক্যামেরা দিয়ে 2FA QR স্ক্যান করুন</button>
  `);

  m.el.querySelector('#tgBotToggle').onchange = async (e) => {
    try {
      await tg().setBotMailAlerts(e.target.checked, st.clientId, st.serverUrl || DEFAULT_SERVER);
      tg()?.haptic?.('success');
      toast(e.target.checked ? '✅ Telegram বটে লাইভ OTP অ্যালার্ট চালু হয়েছে!' : 'বট অ্যালার্ট বন্ধ করা হয়েছে');
    } catch (err) {
      e.target.checked = !e.target.checked;
      toast(err.message || 'বট সেটআপ ব্যর্থ');
    }
  };

  m.el.querySelector('#tgBioTog').onchange = async (e) => {
    localStorage.setItem('om_tg_bio', e.target.checked ? '1' : '0');
    if (e.target.checked) {
      const res = await tg()?.authenticateBiometric?.('Spectra বায়োমেট্রিক চালু করুন');
      if (!res?.ok) {
        e.target.checked = false;
        localStorage.setItem('om_tg_bio', '0');
        return toast('এই ডিভাইসে Telegram Biometric পাওয়া যায়নি');
      }
      toast('বায়োমেট্রিক আনলক চালু হয়েছে ✅');
    }
  };

  m.el.querySelector('#tgCamQrBtn').onclick = () => {
    m.close();
    document.getElementById('qTabQr')?.click();
  };
};

// Unified Background Message Dispatcher
window.__omnikeyTgBgDispatch = async (msg) => {
  if (!msg || (!msg.type && !msg.t)) return { ok: false };
  if (msg.t) {
    if (msg.t === 'launch_and_autologin' && msg.url) { tg()?.openExternal?.(msg.url); return { ok: true }; }
    if (msg.t === 'open_change_password' && msg.url) { tg()?.openExternal?.(msg.url); return { ok: true }; }
    if (msg.t === 'lock_vault') {
      try {
        const frameWin = document.getElementById('dropkeyFrame')?.contentWindow;
        frameWin?.document?.getElementById('btn-lock-vault')?.click?.();
      } catch {}
      return { ok: true };
    }
    return { ok: true };
  }
  if (safiHandlers[msg.type]) {
    return await safiHandlers[msg.type](msg);
  }
  switch (msg.type) {
    case 'GET_PENDING_2FA_ROTATION':
      return { ok: true, pending: null };
    case 'STAGE_PENDING_2FA_ROTATION':
    case 'COMMIT_PENDING_2FA_ROTATION':
      return { ok: false, error: 'Desktop extension only' };
    case 'GET_ALL_2FA_CODES': {
      const st = await chrome.storage.local.get(['authproVault', 'authproPinEnabled']);
      if (st.authproPinEnabled) {
        const ram = await chrome.storage.session.get(['authproUnlocked']);
        if (!ram?.authproUnlocked) return { ok: true, locked: true, codes: [] };
      }
      const accounts = st.authproVault?.accounts || loadVault()?.accounts || [];
      const now = Date.now();
      const codes = [];
      for (const a of accounts) {
        try {
          const isHotp = a.type === 'hotp';
          const period = a.period || (a.type === 'motp' ? 10 : 30);
          const code = await generateCode(a, now);
          const left = isHotp ? 30 : secondsLeft(period, now);
          const nextCode = isHotp ? '' : await generateCode(a, now + period * 1000);
          const bufferedNext = !isHotp && left <= 4;
          codes.push({
            id: a.id,
            type: a.type || 'totp',
            counter: a.counter || 0,
            issuer: a.issuer || '',
            name: a.name || '',
            domains: a.domains || '',
            code,
            nextCode,
            smartCode: bufferedNext ? nextCode : code,
            bufferedNext,
            left,
          });
        } catch {}
      }
      return { ok: true, locked: false, codes };
    }
    case 'GENERATE_NEW_ADDR': {
      const st = await chrome.storage.local.get(['clientId', 'serverUrl', 'recentAddrs']);
      const server = (st.serverUrl || DEFAULT_SERVER).replace(/\/+$/, '');
      const res = await fetch(`${server}/api/addresses`, {
        method: 'POST',
        headers: { 'x-ext-id': st.clientId, 'Content-Type': 'application/json' },
        body: JSON.stringify({ domain: msg.domain || 'random' }),
      });
      if (!res.ok) return { ok: false, error: 'Failed to create email' };
      const d = await res.json();
      const activeAddr = d.address.addr;
      const recent = [activeAddr, ...(st.recentAddrs || []).filter((x) => x !== activeAddr)].slice(0, 8);
      await chrome.storage.local.set({ activeAddr, activeAddrId: d.address.id, recentAddrs: recent });
      return { ok: true, addr: activeAddr };
    }
    case 'SAVE_SITE_TEMP_MAIL': {
      const rootHost = getRootDomain(msg.hostname || '');
      const addr = String(msg.addr || '').trim();
      if (!rootHost || !addr) return { ok: false };
      const st = await chrome.storage.local.get(['vkSiteMailMap']);
      const map = { ...(st.vkSiteMailMap || {}), [rootHost]: { addr, updatedAt: Date.now() } };
      await chrome.storage.local.set({ vkSiteMailMap: map });
      return { ok: true };
    }
    case 'GET_SITE_TEMP_MAIL': {
      const rootHost = getRootDomain(msg.hostname || '');
      const st = await chrome.storage.local.get(['vkSiteMailMap']);
      return { ok: true, addr: (rootHost && st.vkSiteMailMap?.[rootHost]?.addr) || '' };
    }
    case 'OPEN_DASHBOARD': {
      const st = await chrome.storage.local.get(['serverUrl']);
      tg()?.openExternal?.(`${(st.serverUrl || DEFAULT_SERVER).replace(/\/+$/, '')}/app`);
      return { ok: true };
    }
    case 'OPEN_SIDE_PANEL': {
      window.__omnikeyOpenTelegramHub();
      return { ok: false };
    }
    case 'OMNIKEY_REFRESH_GOOGLE_TOKEN': {
      try {
        const cid = await resolveActiveClientId(GOOGLE_CLIENT_ID);
        const r = await refreshWithPermanentToken(cid);
        if (r?.access_token) return { ok: true, token: r.access_token, expiresIn: r.expires_in || 3500 };
      } catch {}
      return { ok: false };
    }
    case 'OMNIKEY_INTERACTIVE_PKCE_LOGIN': {
      try {
        const secret = await loadOAuthClientSecret();
        if (!secret) return { ok: false };
        const cid = await resolveActiveClientId(GOOGLE_CLIENT_ID);
        const r = await launchPkceCodeFlow(cid, secret, SCOPES, '');
        if (r?.access_token) return { ok: true, token: r.access_token, expiresIn: r.expires_in || 3500 };
      } catch {}
      return { ok: false };
    }
    default:
      window.__omnikeyTgShim?.broadcastRuntimeMessage?.(msg);
      return { ok: true };
  }
};
