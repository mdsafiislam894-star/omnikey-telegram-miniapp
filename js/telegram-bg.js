// OMNIKEY MAX — In-Process Background Router & Telegram-Native Features (QR Scanner, CloudStorage Sync, Biometric, Bot DM Alerts)
import { safiHandlers } from '../safi/bg-safi.js';
import { generateCode, secondsLeft, parseOtpauth } from './otp.js';
import { decodeMigration } from './migration.js';
import { loadVault, saveVault, addAccounts, emptyVault, mergeVaults } from './store.js';
import { buildUnifiedPayload, exportUnifiedBundleEnvelope, decryptUnifiedBundleEnvelope, restoreUnifiedBundle } from './unified-backup.js';
import { GOOGLE_CLIENT_ID, SCOPES } from './config.js';
import { refreshWithPermanentToken, launchPkceCodeFlow, loadOAuthClientSecret, resolveActiveClientId } from './drive-core.js';
import { toast, openModal, esc, copyText } from './ui.js';
import { ic } from './icons.js';

const DEFAULT_SERVER = 'https://omnikey-tempmail.omnikey-mdsafi.workers.dev';
const tg = () => window.__omnikeyTg;

function generateClientId() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return 'ext_' + Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

async function ensureInitialStorage() {
  const st = await chrome.storage.local.get(['clientId', 'serverUrl', 'autoCopy', 'notify', 'sound', 'prefDomain', 'activeAddr']);
  const patch = {};
  if (!st.clientId) patch.clientId = generateClientId();
  if (!st.serverUrl) patch.serverUrl = DEFAULT_SERVER;
  if (st.autoCopy === undefined) patch.autoCopy = true;
  if (st.notify === undefined) patch.notify = true;
  if (st.sound === undefined) patch.sound = true;
  if (st.prefDomain === undefined) patch.prefDomain = -1;
  if (Object.keys(patch).length) await chrome.storage.local.set(patch);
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

// Native Telegram Camera QR Scanner hooked onto #qTabQr
window.addEventListener('DOMContentLoaded', () => {
  setTimeout(() => {
    const qrBtn = document.getElementById('qTabQr');
    if (qrBtn) {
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
    if (sideBtn) {
      sideBtn.title = 'Telegram Cloud, Bot Alerts ও Biometric হাব';
      sideBtn.onclick = (e) => {
        e.preventDefault();
        e.stopImmediatePropagation();
        window.__omnikeyOpenTelegramHub();
      };
    }

    // Telegram Biometric Unlock option when lock overlay is active
    const lockEl = document.getElementById('lock');
    if (lockEl && localStorage.getItem('om_tg_bio') === '1') {
      setTimeout(async () => {
        if (lockEl.classList.contains('hidden')) return;
        const bio = await tg()?.authenticateBiometric?.('OMNIKEY আনলক করুন');
        if (bio?.ok) {
          lockEl.classList.add('hidden');
          await chrome.storage.session.set({ authproUnlocked: true, authproLastActiveAt: Date.now() });
          tg()?.haptic?.('success');
        }
      }, 350);
    }
  }, 350);
});

const TG_AUTOSYNC_KEY = 'om_tg_autosync';
const TG_PASS_KEY = 'authpro.pass.v1';

async function getCloudPass(explicitPass) {
  if (explicitPass) return String(explicitPass);
  return localStorage.getItem(TG_PASS_KEY) || '';
}

async function persistCloudPassIfAllowed(pass) {
  if (!pass) return;
  try {
    const st = await chrome.storage.local.get('authproPinEnabled');
    if (!st?.authproPinEnabled) {
      localStorage.setItem(TG_PASS_KEY, pass);
    }
  } catch {}
}

let tgAutoSyncTimer = null;
window.__omnikeyTgSync = {
  isAutoSync() {
    return localStorage.getItem(TG_AUTOSYNC_KEY) === '1';
  },
  setAutoSync(on) {
    localStorage.setItem(TG_AUTOSYNC_KEY, on ? '1' : '0');
    window.__omnikeyRefreshSyncDot?.();
  },
  async backupNow(pass, vaultSnapshot) {
    const cleanPass = await getCloudPass(pass);
    if (cleanPass.length < 8) throw new Error('কমপক্ষে ৮ অক্ষরের পাসফ্রেজ দিন');
    await persistCloudPassIfAllowed(cleanPass);
    const { bundle } = await buildUnifiedPayload({ vault: vaultSnapshot || loadVault() });
    const env = await exportUnifiedBundleEnvelope(bundle, cleanPass);
    await tg().saveCloudBackup(JSON.stringify(env));
    window.__omnikeyRefreshSyncDot?.();
    return { ok: true, at: Date.now() };
  },
  async restoreNow(pass, vaultObj, onCommit) {
    const cleanPass = await getCloudPass(pass);
    if (cleanPass.length < 8) throw new Error('পাসফ্রেজ দিন');
    await persistCloudPassIfAllowed(cleanPass);
    const loaded = await tg().loadCloudBackup();
    if (!loaded?.raw) throw new Error('Telegram Cloud-এ কোনো ব্যাকআপ পাওয়া যায়নি');
    const dec = await decryptUnifiedBundleEnvelope(JSON.parse(loaded.raw), cleanPass);
    const curVault = vaultObj || loadVault();
    const ctxShim = {
      vault: curVault,
      commit() {
        saveVault(ctxShim.vault);
        chrome.storage.local.set({ authproVault: ctxShim.vault });
        onCommit?.(ctxShim.vault);
      },
    };
    const rep = await restoreUnifiedBundle(ctxShim, dec, { restoreTempMailClientId: true });
    window.__omnikeyRefreshSyncDot?.();
    return { ok: true, rep, vault: ctxShim.vault };
  },
  scheduleAutoBackup(getVaultFn, delay = 3000) {
    if (!this.isAutoSync() || !tg()?.webApp?.CloudStorage) return;
    clearTimeout(tgAutoSyncTimer);
    tgAutoSyncTimer = setTimeout(async () => {
      const p = await getCloudPass('');
      if (p.length < 8) return;
      try {
        await this.backupNow(p, getVaultFn ? getVaultFn() : loadVault());
      } catch (_) {}
    }, delay);
  },
};

chrome.storage?.onChanged?.addListener?.((changes, area) => {
  if (area !== 'local') return;
  if (changes.dropkey_vault_v8 || changes.safiProfile_v1 || changes.authproVault || changes.clientId) {
    window.__omnikeyTgSync?.scheduleAutoBackup?.();
  }
});

window.__omnikeyOpenTelegramHub = async () => {
  const st = await chrome.storage.local.get(['clientId', 'serverUrl', 'activeAddr']);
  const meta = await tg()?.getCloudBackupMeta?.().catch(() => null);
  const botStatus = await tg()?.getBotMailAlertStatus?.().catch(() => ({ ok: false, linked: false }));
  const bioOn = localStorage.getItem('om_tg_bio') === '1';
  const autoOn = window.__omnikeyTgSync.isAutoSync();
  const savedPass = await getCloudPass('');
  const u = tg()?.user;

  const m = openModal(`
    <h3>${ic('boltFull')} Telegram MAX হাব</h3>
    <p class="hint">${u ? `সংযুক্ত Telegram: <b>${esc(u.first_name || '')} ${esc(u.username ? '@' + u.username : '')}</b>` : 'Telegram CloudStorage, Live Bot Alerts ও ক্যামেরা QR নিয়ন্ত্রণ করুন।'}</p>

    <div class="af-card" style="padding:11px;margin-bottom:9px">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px">
        <div>
          <b style="font-size:13px">📩 @Omnikeypro_bot লাইভ মেইল অ্যালার্ট</b>
          <div class="hint" style="margin:2px 0 0">${botStatus?.linked ? 'সক্রিয় ✅ — নতুন Temp Mail ও OTP সরাসরি Telegram DM-এ যাবে' : 'চালু করলে মিনি-অ্যাপ বন্ধ থাকলেও নতুন OTP সরাসরি চ্যাটে আসবে'}</div>
        </div>
        <input type="checkbox" id="tgBotToggle" ${botStatus?.linked ? 'checked' : ''} style="width:20px;height:20px">
      </div>
      ${st.activeAddr ? `<div class="mini-muted" style="font-size:11px">বর্তমান মেইল: <code>${esc(st.activeAddr)}</code></div>` : ''}
    </div>

    <div class="af-card" style="padding:11px;margin-bottom:9px">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:4px">
        <b style="font-size:13px">☁️ Telegram CloudStorage সিঙ্ক</b>
        <label style="display:flex;align-items:center;gap:5px;font-size:11px;cursor:pointer">অটো-সিঙ্ক <input type="checkbox" id="tgAutoSyncHub" ${autoOn ? 'checked' : ''}></label>
      </div>
      <div class="hint" style="margin-bottom:8px">সবশেষ Telegram Cloud ব্যাকআপ: <b>${meta?.at ? new Date(meta.at).toLocaleString('bn-BD') : 'এখনো নেই'}</b></div>
      <div class="field" style="margin-bottom:7px"><input id="tgCloudPass" type="password" value="${esc(savedPass)}" placeholder="এনক্রিপশন পাসফ্রেজ (৮+ অক্ষর)"></div>
      <div class="row" style="margin:0">
        <button class="btn sm primary" id="tgCloudSave">☁️ Cloud-এ সেভ</button>
        <button class="btn sm" id="tgCloudLoad">📥 Cloud থেকে রিস্টোর</button>
      </div>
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

  m.el.querySelector('#tgAutoSyncHub').onchange = (e) => {
    window.__omnikeyTgSync.setAutoSync(e.target.checked);
    toast(e.target.checked ? 'Telegram Cloud অটো-সিঙ্ক চালু ✅' : 'অটো-সিঙ্ক বন্ধ');
  };

  m.el.querySelector('#tgCloudSave').onclick = async () => {
    const p = m.el.querySelector('#tgCloudPass').value;
    try {
      await window.__omnikeyTgSync.backupNow(p);
      tg()?.haptic?.('success');
      m.close();
      toast('☁️ Telegram Cloud-এ পূর্ণ ব্যাকআপ সেভ হয়েছে ✅');
    } catch (err) { toast(err.message || 'Cloud সেভ ব্যর্থ'); }
  };

  m.el.querySelector('#tgCloudLoad').onclick = async () => {
    const p = m.el.querySelector('#tgCloudPass').value;
    try {
      const { rep } = await window.__omnikeyTgSync.restoreNow(p);
      tg()?.haptic?.('success');
      m.close();
      toast(`✅ Cloud থেকে রিস্টোর সম্পন্ন (+${rep.addedAuthPro} 2FA) — রিলোড হচ্ছে`);
      setTimeout(() => location.reload(), 700);
    } catch (err) { toast(err.message || 'ভুল পাসফ্রেজ বা ডেটা ত্রুটি'); }
  };

  m.el.querySelector('#tgBioTog').onchange = async (e) => {
    localStorage.setItem('om_tg_bio', e.target.checked ? '1' : '0');
    if (e.target.checked) {
      const res = await tg()?.authenticateBiometric?.('OMNIKEY বায়োমেট্রিক চালু করুন');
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
    return { ok: true };
  }
  if (safiHandlers[msg.type]) {
    return await safiHandlers[msg.type](msg);
  }
  switch (msg.type) {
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
        if (a.type === 'hotp') continue;
        try {
          codes.push({ id: a.id, issuer: a.issuer || '', name: a.name || '', domains: a.domains || '', code: await generateCode(a, now), left: secondsLeft(a.period || 30, now) });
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
