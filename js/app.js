import { $, esc, toast, formatCode, copyText, attachPasswordEyes, setSensitiveCopyHook } from './ui.js';
import { generateCode, secondsLeft } from './otp.js';
import { loadVault, saveVault, updateAccount, moveAccountOrder, mergeVaults } from './store.js';
import { APP_VERSION } from './config.js';
import * as drive from './drive-ext.js';
import * as sync from './sync.js';
import { openAddMenu, openManual, parseTextAccounts, openImportPreview } from './dialogs-add.js';
import { captureTabQr, launchScreenQrSnipper } from './scanner-ext.js';
import { openEdit, openRecoveryCodes, openAllRecoveryOverview } from './dialogs-manage.js';
import { openPasswordGenerator } from './passgen.js';
import { openMenu, openSync, openSecurity, openTelegramSyncModal } from './dialogs-settings.js';
import { createTempMailController } from './tempmail.js';
import { createAutoFillController } from './autofill-hub.js';
import { autofillOtpInActiveTab } from './autofill.js';
import { ICONS, ic } from './icons.js';
import { getActiveHost, siteScore, sevenColor } from './site.js';
import { openPalette } from './palette.js';
import { armClipboardClear, startIdleLock, openAudit } from './guard.js';
import { openDocsTool, attachToActiveTab } from './docs-tool.js';
import { openProfiles } from './profiles.js';
import { THEMES, PALETTE_IDS, openAppearance } from './appearance.js';

// ---------- state ----------
let vault = loadVault();
const PALETTE_ORDER = PALETTE_IDS;
const PALETTE_LABELS = Object.fromEntries(THEMES.map((t) => [t.id, t.name]));
const SETTINGS_KEY = 'authpro.settings.v1';
const settings = {
  theme: 'light',
  palette: 'prism',
  fx: true,
  uiVersion: 14,
  hideCodes: false,
  autoCopy: true,
  showNextCode: true,
  pinHash: '',
  sort: 'manual',
  group: '',
  activeTab: 'auth',
  clipClear: true,
  autoLockMin: 5,
  lockOnBlur: false,
  siteAware: true,
  ...(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}');
      if (saved && saved.uiVersion !== 14) {
        return { ...saved, theme: 'light', palette: 'prism', fx: true, uiVersion: 14 };
      }
      return saved;
    } catch { return {}; }
  })(),
};
let query = '';
let reorderMode = false;
let activeHost = '';
const revealed = new Map();

function resolvedTheme() {
  return settings.theme === 'auto'
    ? (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark')
    : settings.theme;
}

function resolvedPalette() {
  return PALETTE_ORDER.includes(settings.palette) ? settings.palette : 'prism';
}

function resolvedFx() {
  return settings.fx !== false;
}

function syncAuthLockStorage({ unlocked = null } = {}) {
  try {
    if (globalThis.chrome?.storage?.local) {
      chrome.storage.local.set({ authproPinEnabled: Boolean(settings.pinHash) });
    }
    if (unlocked !== null && globalThis.chrome?.storage?.session) {
      chrome.storage.session.set({
        authproUnlocked: Boolean(unlocked),
        authproLastActiveAt: unlocked ? Date.now() : 0,
      });
    }
  } catch {}
}

function saveSettings() {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  applyTheme();
  attachPasswordEyes(document);
  try { if (globalThis.chrome?.storage?.local) chrome.storage.local.set({ authproSettings: settings }); } catch {}
  syncAuthLockStorage({ unlocked: settings.pinHash ? undefined : true });
  render();
}

function applyTheme() {
  const t = resolvedTheme();
  const p = resolvedPalette();
  const fx = resolvedFx();
  document.documentElement.dataset.theme = t;
  document.documentElement.dataset.palette = p;
  document.documentElement.dataset.fx = fx ? 'on' : 'off';
  const prefs = { theme: t, palette: p, fx, uiVersion: 14 };
  try { localStorage.setItem('voltkeyThemePrefs', JSON.stringify(prefs)); } catch {}
  try { if (globalThis.chrome?.storage?.local) chrome.storage.local.set({ omnikeyThemePrefs: prefs }); } catch {}
  const tb = $('#themeBtn');
  if (tb) {
    tb.innerHTML = t === 'light' ? ICONS.moon : ICONS.sun;
    tb.title = t === 'light' ? 'ডার্ক মোড' : 'লাইট মোড';
  }
  const fb = $('#fxBtn');
  if (fb) {
    fb.classList.toggle('on', fx);
    fb.title = fx ? 'অ্যানিমেশন চালু আছে (বন্ধ করতে ক্লিক)' : 'অ্যানিমেশন বন্ধ আছে (চালু করতে ক্লিক)';
  }
  const pb = $('#paletteBtn');
  if (pb) pb.title = `Spectra · থিম: ${PALETTE_LABELS[p] || p}`;
  try {
    $('#dropkeyFrame')?.contentWindow?.postMessage({ type: 'VOLTKEY_THEME_SYNC', theme: t, palette: p, fx }, location.origin);
  } catch {}
}

async function hashPin(pin) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(String(pin || '')), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 120000, hash: 'SHA-256' }, key, 256);
  const b64 = (arr) => btoa(String.fromCharCode(...arr));
  return `pbkdf2$120000$${b64(salt)}$${b64(new Uint8Array(bits))}`;
}

async function verifyPin(pin) {
  const stored = String(settings.pinHash || '');
  if (!stored) return true;
  if (stored.startsWith('pbkdf2$')) {
    const [, iterStr, saltB64, hashB64] = stored.split('$');
    const iter = Number(iterStr) || 120000;
    const salt = Uint8Array.from(atob(saltB64), (c) => c.charCodeAt(0));
    const expected = Uint8Array.from(atob(hashB64), (c) => c.charCodeAt(0));
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(String(pin || '')), 'PBKDF2', false, ['deriveBits']);
    const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: iter, hash: 'SHA-256' }, key, 256));
    if (bits.length !== expected.length) return false;
    let diff = 0;
    for (let i = 0; i < bits.length; i++) diff |= bits[i] ^ expected[i];
    return diff === 0;
  }
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('authpro:' + pin));
  const hex = Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, '0')).join('');
  if (hex.length !== stored.length) return false;
  let diff = 0;
  for (let i = 0; i < hex.length; i++) diff |= hex.charCodeAt(i) ^ stored.charCodeAt(i);
  if (diff === 0) {
    try { settings.pinHash = await hashPin(pin); saveSettings(); } catch {}
    return true;
  }
  return false;
}

// ---------- sync ----------
function refreshSyncDot(state) {
  const dot = $('#syncDot');
  const user = drive.getUser();
  const signedIn = !!user && !!sync.getPassphrase();
  dot.className = 'dot ' + (state || (signedIn ? 'on' : 'off'));
  const iconEl = $('#syncIcon');
  if (iconEl) {
    iconEl.innerHTML = user?.picture ? `<img class="user-pic" src="${esc(user.picture)}" alt="">` : ICONS.cloud;
  }
}


async function syncMailClientIdWithVault() {
  if (!globalThis.chrome?.storage?.local) return;
  const st = await new Promise((r) => chrome.storage.local.get(['clientId'], (d) => r(d || {})));
  const inTg = Boolean(globalThis.window?.__omnikeyTg?.isTelegram);
  const localRaw = String(st.clientId || '');
  // Inside Telegram Mini App (or when using a tg_ inbox), never mix Mail clientIds with Chrome Extension vault.meta.mailClientId
  if (inTg || localRaw.startsWith('tg_')) return;
  vault.meta = vault.meta || {};
  const cloudId = String(vault.meta.mailClientId || '').startsWith('tg_') ? '' : String(vault.meta.mailClientId || '');
  if (cloudId && cloudId !== localRaw) {
    // Cloud vault has a canonical Extension Temp Mail Client ID -> adopt it across browsers!
    await new Promise((r) => chrome.storage.local.set({ clientId: cloudId, activeAddr: '', activeAddrId: '' }, r));
    chrome.runtime?.sendMessage?.({ type: 'CLIENT_ID_UPDATED', clientId: cloudId }).catch?.(() => {});
  } else if (localRaw && !cloudId) {
    vault.meta.mailClientId = localRaw;
    saveVault(vault);
  }
}

async function hydrateVaultFromLocalStore() {
  if (!globalThis.chrome?.storage?.local) return;
  try {
    const res = await chrome.storage.local.get(['authproVault']);
    const stored = res?.authproVault;
    if (stored && Array.isArray(stored.accounts)) {
      if (!vault.accounts.length || stored.accounts.length > vault.accounts.length || Number(stored.updatedAt || 0) > Number(vault.updatedAt || 0)) {
        vault = mergeVaults(vault, stored);
        saveVault(vault);
        await syncMailClientIdWithVault();
        render();
      }
    } else if (vault.accounts.length > 0) {
      await chrome.storage.local.set({ authproVault: vault });
    }
  } catch {}
}

async function adoptDropKeyGoogleSession() {
  try { await sync.hydratePassphraseFromStorage?.(); } catch {}
  drive.reloadSessionFromStorage?.();
  let reauthNeeded = false;
  try {
    const r = await chrome.storage?.local?.get?.(['omOauthNeedsReauth_v1']);
    reauthNeeded = Boolean(r?.omOauthNeedsReauth_v1);
  } catch {}
  if (reauthNeeded) {
    drive.clearLocalSessionOnly?.();
    refreshSyncDot('err');
    return false;
  }
  if (drive.getUser()) {
    if (!drive.hasValidToken()) {
      try {
        await drive.signIn(false);
      } catch {
        // Keep user profile visible instead of wiping session on refresh inside WebView
        const r2 = await chrome.storage?.local?.get?.(['omOauthNeedsReauth_v1']).catch(() => ({}));
        if (r2?.omOauthNeedsReauth_v1) drive.clearLocalSessionOnly?.();
        refreshSyncDot('err');
        return false;
      }
    }
    refreshSyncDot();
    return true;
  }
  if (!globalThis.chrome?.storage?.local) return false;
  try {
    const res = await chrome.storage.local.get(['vkBgDriveSession_v1', 'dropkey_google_token_v8', 'omOauthNeedsReauth_v1']);
    if (res?.omOauthNeedsReauth_v1) {
      drive.clearLocalSessionOnly?.();
      refreshSyncDot('err');
      return false;
    }
    const bg = res?.vkBgDriveSession_v1;
    if (bg?.email) {
      drive.adoptExternalSession({ ...bg, token: bg.token || 'pending', expiresAt: bg.expiresAt || 0 });
      if (!drive.hasValidToken()) {
        try {
          await drive.signIn(false);
        } catch {
          refreshSyncDot('err');
          return false;
        }
      }
      refreshSyncDot();
      return true;
    }
    const dkTok = res?.dropkey_google_token_v8;
    if (dkTok?.accessToken && (!dkTok.expiresAt || Date.now() < dkTok.expiresAt - 60000)) {
      const info = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
        headers: { Authorization: `Bearer ${dkTok.accessToken}` },
      }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
      if (info?.email) {
        drive.adoptExternalSession({
          token: dkTok.accessToken,
          expiresAt: dkTok.expiresAt,
          sub: info.sub || info.email,
          email: info.email,
          name: info.name,
          picture: info.picture,
        });
        refreshSyncDot();
        return true;
      }
    }
  } catch {}
  return false;
}

async function ensureAndSyncDropKeyForGoogleUser(user, interactive = false) {
  if (!user || !user.email) return null;
  try {
    if (!globalThis.DropKeyPSL) await import('../dropkey/psl.js');
    if (!globalThis.DropKeyCrypto) await import('../dropkey/crypto.js');
    if (!globalThis.DropKeyAuth) await import('../dropkey/auth.js');
    const C = globalThis.DropKeyCrypto;
    const A = globalThis.DropKeyAuth;
    if (!C || !A) return null;
    const token = (drive.hasValidToken() ? drive.getAccessToken() : '') || await A.getValidAccessToken(false, user.email);
    const dkAcc = {
      provider: 'google',
      sub: user.sub || user.email,
      email: user.email,
      name: user.name || user.email.split('@')[0],
      picture: user.picture || '',
    };
    const prevSess = await C.getSession();
    let localMigrate = null;
    if (prevSess && prevSess.account && prevSess.account.provider === 'local') {
      try { localMigrate = await C.loadVault(prevSess.key, prevSess.storageKey); } catch {}
    }
    const { vault: dkVault, key, salt, storageKey } = await C.initAccountVault(dkAcc, { migrateFromVault: localMigrate });
    if (token) {
      await A.syncWithGoogleDrive(token, dkVault, key, salt, { interactive, email: dkAcc.email, storageKey });
    }
    try { $('#dropkeyFrame')?.contentWindow?.postMessage({ type: 'VOLTKEY_REFRESH_VAULT' }, location.origin); } catch {}
    return true;
  } catch {
    return null;
  }
}

let inflightSyncPromise = null;
async function doSync(manual = false) {
  if (inflightSyncPromise) return inflightSyncPromise;
  inflightSyncPromise = (async () => {
    const user = drive.getUser();
    if (!user || !sync.getPassphrase()) return;
    if (!manual) {
      const lastAuto = Number(localStorage.getItem('vkLastAutoSyncAt') || 0);
      if (Date.now() - lastAuto < 180000) return;
      localStorage.setItem('vkLastAutoSyncAt', String(Date.now()));
    }
    refreshSyncDot('busy');
    try {
      await ensureAndSyncDropKeyForGoogleUser(user, false);
      const restoredPre = !vault.accounts.length;
      if (restoredPre) {
        await sync.syncUnifiedNow(ctx, { restoreTempMailClientId: true });
      }
      const r = await sync.syncNow(vault);
      vault = r.vault;
      let unifiedDirty = false;
      try {
        const stSync = await chrome.storage?.local?.get?.(['vkUnifiedDirtyAt', 'vkUnifiedLastSyncedAt']);
        unifiedDirty = Number(stSync?.vkUnifiedDirtyAt || 0) > Number(stSync?.vkUnifiedLastSyncedAt || 0);
      } catch {}
      if ((manual && !restoredPre) || (!restoredPre && (r.status !== 'unchanged' || unifiedDirty))) {
        await sync.syncUnifiedNow(ctx, { restoreTempMailClientId: true });
      }
      await syncMailClientIdWithVault();
      render();
      refreshSyncDot();
      if (currentTab === 'autofill') autofillController.activate();
      try { $('#dropkeyFrame')?.contentWindow?.postMessage({ type: 'VOLTKEY_REFRESH_VAULT' }, location.origin); } catch {}
      if (manual) toast(r.status === 'unchanged' ? '2FA, Vault ও Auto Fill সব আপ-টু-ডেট ✅' : 'সব তথ্য সিঙ্ক সম্পন্ন ✅');
      else if (r.status === 'merged') toast('অন্য ডিভাইস থেকে পরিবর্তন সিঙ্ক হয়েছে ☁️');
    } catch (e) {
      refreshSyncDot('err');
      if (manual) toast('সিঙ্ক ব্যর্থ: ' + e.message);
    }
  })().finally(() => { inflightSyncPromise = null; });
  return inflightSyncPromise;
}

function commit() {
  saveVault(vault);
  render();
  sync.scheduleSync(() => vault, async (r) => { vault = r.vault; await syncMailClientIdWithVault(); render(); refreshSyncDot(); },
    (e) => { refreshSyncDot('err'); toast('অটো-ব্যাকআপ ব্যর্থ: ' + e.message); });
}

function startReorder() {
  if (vault.accounts.length < 2) return toast('কমপক্ষে ২টি অ্যাকাউন্ট দরকার');
  settings.sort = 'manual';
  settings.group = '';
  query = '';
  $('#search').value = '';
  reorderMode = true;
  switchTab('auth');
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  render();
}

function openSidePanel() {
  if (!globalThis.chrome?.runtime?.sendMessage) return toast('সাইড প্যানেল শুধু Chrome-এ চলে');
  chrome.runtime.sendMessage({ type: 'OPEN_SIDE_PANEL' }, (res) => {
    if (res?.ok) window.close();
    else toast('সাইড প্যানেল খোলা যায়নি');
  });
}

const ctx = {
  get vault() { return vault; },
  set vault(v) { if (v && Array.isArray(v.accounts)) vault = v; },
  getActiveHost: () => activeHost,
  appVersion: APP_VERSION,
  commit,
  render: () => render(),
  settings,
  saveSettings,
  doSync,
  hashPin,
  verifyPin,
  refreshSyncDot,
  startReorder,
  openSidePanel,
  lockNow: () => showLock(true),
  togglePrivacyShield: (forceOn) => togglePrivacyShield(forceOn),
  openTelegramSync: () => openTelegramSyncModal(ctx),
  openAudit: () => openAudit(ctx, { onFix: (w) => (w === 'sync' ? openSync(ctx) : openSecurity(ctx)) }),
  openDocs: () => openDocsTool(),
  openPalette: () => openPaletteNow(),
  openAppearance: () => openAppearanceNow(),
  openPassGen: () => openPasswordGenerator(),
  openAllRecovery: () => openAllRecoveryOverview(ctx),
  syncDropKeyForUser: (interactive) => ensureAndSyncDropKeyForGoogleUser(drive.getUser(), interactive),
  onAuthProRestored: (nextVault) => { vault = nextVault; saveVault(vault); render(); },
};
setSensitiveCopyHook(armClipboardClear);

// ---------- Temp Mail Hub ----------
const mailController = createTempMailController($('#mailView'));
const autofillController = createAutoFillController($('#autofillView'));

const TAB_ORDER = ['vault', 'auth', 'mail', 'autofill'];
const TAB_BTN = { auth: '#tabAuth', mail: '#tabMail', autofill: '#tabAutofill', vault: '#tabVault' };
const TAB_VIEW = { auth: '#authView', mail: '#mailView', autofill: '#autofillView', vault: '#vaultView' };
const isMobileLite = Boolean(window.__omnikeyTg?.isTelegram) || window.innerWidth <= 520;
const reduceMotion = () => isMobileLite || matchMedia('(prefers-reduced-motion: reduce)').matches;
let dropPos = null; // { x, w } of the water drop currently resting under a tab

function tabRect(tab) {
  const b = $(TAB_BTN[tab]);
  return { x: b.offsetLeft, w: b.offsetWidth };
}

function placeDrop(r) {
  const main = $('#dropMain');
  if (!main) return;
  main.style.left = '0px';
  main.style.width = r.w + 'px';
  main.style.transform = `translate3d(${r.x}px, 0, 0)`;
  dropPos = r;
}

// Fast compositor transform glide (zero layout reflow or SVG goo filter lag)
function slideDrop(to) {
  placeDrop(to);
}

function slideViewIn(tab, dir) {
  if (!dir || reduceMotion()) return;
  const v = $(TAB_VIEW[tab]);
  v.classList.remove('slide-from-right', 'slide-from-left');
  void v.offsetWidth; // restart animation
  v.classList.add(dir > 0 ? 'slide-from-right' : 'slide-from-left');
  v.addEventListener('animationend', () => v.classList.remove('slide-from-right', 'slide-from-left'), { once: true });
}

let currentTab = null;
function ensureDropkeyFrameLoaded() {
  const df = $('#dropkeyFrame');
  if (!df) return;
  if (!df.getAttribute('src') && df.dataset.src) {
    df.src = df.dataset.src;
    df.addEventListener('load', () => {
      try {
        df.contentWindow?.postMessage({ type: 'VOLTKEY_THEME_SYNC', theme: resolvedTheme(), palette: resolvedPalette() }, location.origin);
      } catch {}
    }, { once: true });
  }
}

function switchTab(tab) {
  const valid = TAB_ORDER.includes(tab) ? tab : 'auth';
  const dir = currentTab ? Math.sign(TAB_ORDER.indexOf(valid) - TAB_ORDER.indexOf(currentTab)) : 0;
  const changed = currentTab !== valid;
  settings.activeTab = valid;
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  for (const t of TAB_ORDER) {
    $(TAB_BTN[t]).classList.toggle('active', valid === t);
    $(TAB_BTN[t]).setAttribute('aria-current', valid === t ? 'page' : 'false');
    $(TAB_VIEW[t]).classList.toggle('hidden', valid !== t);
  }
  if (changed) {
    if (currentTab === null) placeDrop(tabRect(valid)); else slideDrop(tabRect(valid));
    slideViewIn(valid, dir);
  }
  currentTab = valid;
  if (valid === 'vault') ensureDropkeyFrameLoaded();
  if (valid === 'mail') mailController.activate(); else mailController.deactivate();
  if (valid === 'autofill') autofillController.activate(); else autofillController.deactivate();
  if (valid === 'auth') tick(true);
}

// Keep the drop aligned if the popup / side panel is resized.
if (globalThis.ResizeObserver) {
  new ResizeObserver(() => { if (currentTab) placeDrop(tabRect(currentTab)); }).observe($('#dock'));
}

// ---------- Authenticator rendering ----------
function visibleAccounts() {
  let list = vault.accounts.slice();
  if (settings.group) list = list.filter((a) => a.group === settings.group);
  if (query) {
    const q = query.toLowerCase();
    list = list.filter((a) => `${a.issuer} ${a.name} ${a.group} ${a.note} ${a.domains || ''}`.toLowerCase().includes(q));
  }
  const by = {
    manual: (a, b) => a.order - b.order,
    issuer: (a, b) => (a.issuer || a.name).localeCompare(b.issuer || b.name),
    recent: (a, b) => b.createdAt - a.createdAt,
    frequent: (a, b) => ((b.useCount || 0) - (a.useCount || 0)) || ((b.lastUsedAt || 0) - (a.lastUsedAt || 0)) || (a.order - b.order),
  }[settings.sort] || (() => 0);
  const useSite = settings.siteAware !== false && !reorderMode && !settings.group;
  const scores = new Map();
  if (useSite && activeHost) {
    for (const a of list) scores.set(a.id, siteScore(a, activeHost));
  }
  list.sort((a, b) => ((scores.get(b.id) || 0) - (scores.get(a.id) || 0)) || (b.pinned - a.pinned) || by(a, b));
  return list;
}

function renderChips() {
  const groups = vault.groups || [];
  const grpEl = $('#groups');
  grpEl.innerHTML = groups.length
    ? [''].concat(groups).map((g) =>
      `<button class="chip ${settings.group === g ? 'active' : ''}" data-g="${esc(g)}">${g ? esc(g) : 'সব'}</button>`).join('')
    : '';
  if (!grpEl._delegated) {
    grpEl._delegated = true;
    grpEl.onclick = (e) => {
      const c = e.target.closest('.chip');
      if (!c) return;
      settings.group = c.dataset.g;
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
      render();
    };
  }
}

const R = 10, CIRC = 2 * Math.PI * R;

function spawnCopySparks(x, y) {
  if (!resolvedFx() || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const colors = ['#0ea5e9', '#6366f1', '#ec4899', '#10b981', '#f59e0b', '#38bdf8'];
  for (let i = 0; i < 6; i++) {
    const s = document.createElement('span');
    s.className = 'prism-spark';
    const ang = (Math.PI * 2 * i) / 6 + (Math.random() - 0.5) * 0.4;
    const dist = 20 + Math.random() * 18;
    s.style.left = `${x - 3}px`;
    s.style.top = `${y - 3}px`;
    s.style.background = colors[i % colors.length];
    s.style.setProperty('--dx', `${Math.cos(ang) * dist}px`);
    s.style.setProperty('--dy', `${Math.sin(ang) * dist}px`);
    document.body.appendChild(s);
    setTimeout(() => s.remove(), 480);
  }
}

function hashTint(str) {
  let h = 0;
  const s = String(str || '');
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h) % 7;
}

function cardHtml(a, idx, total) {
  const title = a.issuer || a.name || 'Unnamed';
  const sub = a.issuer ? a.name : '';
  const isHotp = a.type === 'hotp';
  const hit = settings.siteAware !== false && !reorderMode && siteScore(a, activeHost) > 0;
  const tint = hashTint(title);
  const rcLeft = a.backupCodes?.length ? a.backupCodes.filter((c) => !c.used).length : 0;
  if (reorderMode) {
    return `<div class="card b-tile" data-tint="${tint}" data-id="${a.id}">
      <div class="avatar" style="background:${sevenColor(idx)}">${esc(title[0].toUpperCase())}</div>
      <div class="b-mid">
        <div class="issuer">${a.pinned ? `<span class="pin-star" title="পিন করা">${ic('star','xs')}</span>` : ''}${esc(title)}</div>
        ${sub ? `<div class="name">${esc(sub)}</div>` : ''}
      </div>
      <div class="b-bot">
        <div class="code" data-code="${a.id}">······</div>
        <div class="b-acts">
          <button class="mini" data-move="-1" ${idx === 0 ? 'disabled style="opacity:.3"' : ''}>${ICONS.up}</button>
          <button class="mini" data-move="1" ${idx === total - 1 ? 'disabled style="opacity:.3"' : ''}>${ICONS.down}</button>
        </div>
      </div>
    </div>`;
  }
  return `<div class="card b-tile${hit ? ' site-match' : ''}" data-tint="${tint}" data-id="${a.id}">
    ${!isHotp ? `<span class="next-code" data-nextcode="${a.id}"></span>` : ''}
    <div class="b-top">
      <div class="b-top-l">
        <div class="avatar" style="background:${sevenColor(idx)}">${esc(title[0].toUpperCase())}</div>
        ${hit ? `<span class="b-site-dot">সাইট</span>` : ''}
        ${a.backupCodes?.length ? `<button type="button" class="b-rc-dot" data-rec="${a.id}" title="রিকভারি কোড: ${rcLeft}/${a.backupCodes.length}">${ic('key','xs')}${rcLeft}</button>` : ''}
      </div>
      ${isHotp
        ? `<button class="mini" data-next="${a.id}" title="পরবর্তী কোড">${ICONS.next}</button>`
        : `<div class="ring" data-ring="${a.id}"><svg viewBox="0 0 24 24"><circle class="bg" cx="12" cy="12" r="${R}" fill="none" stroke-width="2.2"/><circle class="fg" cx="12" cy="12" r="${R}" fill="none" stroke-width="2.2" stroke-linecap="round" stroke-dasharray="${CIRC}" stroke-dashoffset="0"/></svg><span class="sec"></span></div>`}
    </div>
    <div class="b-mid">
      <div class="issuer">${a.pinned ? `<span class="pin-star" title="পিন করা">${ic('star','xs')}</span>` : ''}<span style="overflow:hidden;text-overflow:ellipsis">${esc(title)}</span></div>
      ${sub ? `<div class="name">${esc(sub)}</div>` : ''}
    </div>
    <div class="b-bot">
      <div class="code" data-code="${a.id}">······</div>
      <div class="b-acts">
        <button class="mini" data-fill="${a.id}" title="বর্তমান ট্যাবে কোড অটো-ফিল">${ICONS.bolt}</button>
        <button class="mini" data-edit="${a.id}" title="এডিট / ডিলিট / QR">${ICONS.edit}</button>
      </div>
    </div>
    <span class="b-copied-pill hidden" data-copied="${a.id}">কপিড ✓</span>
  </div>`;
}

let _useSaveTimer = null;
function bumpAccountUse(id) {
  const acc = vault.accounts.find((x) => x.id === id);
  if (!acc) return;
  acc.useCount = (Number(acc.useCount || 0) || 0) + 1;
  acc.lastUsedAt = Date.now();
  acc.updatedAt = Date.now();
  clearTimeout(_useSaveTimer);
  _useSaveTimer = setTimeout(() => { try { saveVault(vault); } catch {} }, 1200);
}

const LIST_BATCH = isMobileLite ? 25 : 60;
let renderLimit = LIST_BATCH;
let lastVisibleIds = [];
let visibleTickRows = [];

function render(resetLimit = true) {
  if (resetLimit) renderLimit = LIST_BATCH;
  const list = visibleAccounts();
  lastVisibleIds = list.map((a) => a.id);
  const sliced = list.slice(0, renderLimit);
  $('#sort').value = settings.sort;
  $('#reorderBar').classList.toggle('hidden', !reorderMode);
  renderChips();
  renderSiteBar(list);
  $('#empty').classList.toggle('hidden', vault.accounts.length > 0);
  const listEl = $('#list');
  listEl.classList.toggle('reorder-mode', reorderMode);
  const cardsMarkup = sliced.map((a, i) => cardHtml(a, i, sliced.length)).join('');
  const moreMarkup = list.length > sliced.length
    ? `<button type="button" class="btn sm" id="loadMore2faBtn" style="margin:6px auto 12px;display:block">আরও ${list.length - sliced.length}টি দেখুন</button>`
    : '';
  listEl.innerHTML = cardsMarkup + moreMarkup;

  visibleTickRows = [];
  for (const a of sliced) {
    const codeEl = listEl.querySelector(`[data-code="${a.id}"]`);
    if (!codeEl) continue;
    const ring = listEl.querySelector(`[data-ring="${a.id}"]`);
    visibleTickRows.push({
      account: a,
      codeEl,
      nextEl: listEl.querySelector(`[data-nextcode="${a.id}"]`),
      ring,
      secEl: ring?.querySelector('.sec') || null,
      fgEl: ring?.querySelector('.fg') || null,
    });
  }

  const moreBtn = $('#loadMore2faBtn');
  if (moreBtn) {
    moreBtn.onclick = () => {
      renderLimit += LIST_BATCH;
      render(false);
    };
  }

  if (!listEl._delegatedClick) {
    listEl._delegatedClick = true;
    listEl.onclick = async (e) => {
      const card = e.target.closest('.card');
      if (!card) return;
      const id = card.dataset.id;
      const moveBtn = e.target.closest('[data-move]');
      if (moveBtn) {
        if (moveAccountOrder(vault, id, Number(moveBtn.dataset.move), lastVisibleIds)) commit();
        return;
      }
      if (reorderMode) return;
      if (e.target.closest('[data-rec]')) return openRecoveryCodes(ctx, id);
      const nextChip = e.target.closest('[data-nextcode]');
      if (nextChip?.dataset?.raw) { await copyText(nextChip.dataset.raw, true); return toast('পরবর্তী কোড কপি হয়েছে ✓'); }
      if (e.target.closest('[data-edit]')) return openEdit(ctx, id);
      if (e.target.closest('[data-next]')) {
        const a = vault.accounts.find((x) => x.id === id);
        if (a) { updateAccount(vault, id, { counter: (a.counter || 0) + 1 }); commit(); }
        return;
      }
      const codeEl = card.querySelector('.code');
      const raw = codeEl?.dataset?.raw;
      if (e.target.closest('[data-fill]')) {
        if (!raw) return;
        const acc = vault.accounts.find((x) => x.id === id);
        const period = acc?.period || (acc?.type === 'motp' ? 10 : 30);
        const left = acc && acc.type !== 'hotp' ? secondsLeft(period, Date.now()) : 30;
        const nextRaw = card.querySelector(`[data-nextcode="${id}"]`)?.dataset?.raw || '';
        const useRaw = (left <= 4 && nextRaw) ? nextRaw : raw;
        const usedNext = left <= 4 && Boolean(nextRaw);
        await copyText(useRaw, true);
        bumpAccountUse(id);
        try {
          const ok = await autofillOtpInActiveTab(useRaw);
          toast(ok ? (usedNext ? `⏱️ পরের কোড (${useRaw}) ট্যাবে অটো-ফিল হয়েছে ⚡` : 'কোড ট্যাবে অটো-ফিল হয়েছে ⚡') : 'অটো-ফিল ফিল্ড মেলেনি — কোড কপি হয়েছে ✓');
        } catch { toast('কোড কপি হয়েছে ✓'); }
        return;
      }
      if (settings.hideCodes && codeEl?.classList.contains('hide')) reveal(id);
      if (settings.autoCopy && raw && (await copyText(raw, true))) {
        bumpAccountUse(id);
        spawnCopySparks(e.clientX || window.innerWidth / 2, e.clientY || window.innerHeight / 2);
        card.classList.add('copied');
        const tag = card.querySelector(`[data-copied="${id}"]`);
        tag?.classList.remove('hidden');
        setTimeout(() => { card.classList.remove('copied'); tag?.classList.add('hidden'); }, 1100);
        toast('কোড কপি হয়েছে ✓');
      }
    };
  }
  tick(true);
}

function renderSiteBar() {
  const bar = $('#siteBar');
  if (bar) { bar.classList.add('hidden'); bar.innerHTML = ''; }
}

async function refreshHost() {
  const h = await getActiveHost();
  if (h === activeHost) return;
  activeHost = h;
  if (currentTab === 'auth' && !reorderMode && !document.querySelector('.overlay')) render();
}

function reveal(id) {
  clearTimeout(revealed.get(id));
  revealed.set(id, setTimeout(() => { revealed.delete(id); tick(true); }, 10000));
  tick(true);
}

let lastCounters = {};
async function tick(force = false) {
  if (!force && (document.hidden || currentTab !== 'auth' || !$('#lock')?.classList?.contains('hidden'))) return;
  const now = Date.now();
  await Promise.all(visibleTickRows.map(async (row) => {
    const a = row.account;
    const { codeEl, nextEl, ring, secEl, fgEl } = row;
    const period = a.period || (a.type === 'motp' ? 10 : 30);
    const step = a.type === 'hotp' ? a.counter : Math.floor(now / 1000 / period);

    if (force || lastCounters[a.id] !== step || !codeEl.dataset.raw) {
      const wasSet = Boolean(codeEl.dataset.raw && lastCounters[a.id] !== undefined && lastCounters[a.id] !== step);
      lastCounters[a.id] = step;
      try {
        const [code, nextCode] = (nextEl && a.type !== 'hotp')
          ? await Promise.all([generateCode(a, now), generateCode(a, now + period * 1000)])
          : [await generateCode(a, now), null];
        codeEl.dataset.raw = code;
        codeEl.textContent = formatCode(code);
        if (wasSet && resolvedFx()) {
          codeEl.classList.remove('rolled');
          void codeEl.offsetWidth;
          codeEl.classList.add('rolled');
          setTimeout(() => codeEl.classList.remove('rolled'), 280);
        }
        if (nextEl && nextCode !== null) {
          nextEl.textContent = '→ ' + formatCode(nextCode);
          nextEl.dataset.raw = nextCode;
          nextEl.title = 'ক্লিক করলে পরবর্তী কোড কপি হবে';
        }
      } catch { codeEl.textContent = 'ERROR'; }
    }
    const isHidden = settings.hideCodes && !revealed.has(a.id);
    if (row.lastHidden !== isHidden) {
      row.lastHidden = isHidden;
      codeEl.classList.toggle('hide', isHidden);
    }
    if (a.type !== 'hotp') {
      const left = secondsLeft(period, now);
      if (force || row.lastLeft !== left) {
        row.lastLeft = left;
        if (ring) {
          const soon = left <= 5;
          ring.classList.toggle('soon', soon);
          codeEl.classList.toggle('soon', soon);
          if (secEl) secEl.textContent = left;
          if (fgEl) fgEl.style.strokeDashoffset = CIRC * (1 - left / period);
        }
        if (nextEl) nextEl.classList.toggle('show', settings.showNextCode !== false && !isHidden && left <= 8);
      }
    }
  }));
}

// ---------- lock ----------
async function tryBiometricUnlock() {
  if (!window.__omnikeyTg?.authenticateBiometric) return false;
  try {
    const res = await window.__omnikeyTg.authenticateBiometric('Spectra ভল্ট আনলক করুন');
    if (res?.ok) {
      $('#lock').classList.add('hidden');
      syncAuthLockStorage({ unlocked: true });
      window.__omnikeyTg?.haptic?.('success');
      return true;
    }
  } catch {}
  return false;
}

function showLock(resetSession = false) {
  if (resetSession) syncAuthLockStorage({ unlocked: false });
  if (!settings.pinHash) return;
  $('#lock').classList.remove('hidden');
  $('#lockMsg').textContent = 'PIN দিন';
  $('#lockPin').value = '';
  const bioBtn = $('#lockBioBtn');
  const hasBio = Boolean(window.__omnikeyTg?.webApp?.BiometricManager);
  if (bioBtn) {
    bioBtn.classList.toggle('hidden', !hasBio);
    bioBtn.onclick = () => tryBiometricUnlock();
  }
  if (hasBio && localStorage.getItem('om_tg_bio') === '1') {
    tryBiometricUnlock().then((ok) => { if (!ok) $('#lockPin').focus(); });
  } else {
    $('#lockPin').focus();
  }
}
async function tryUnlock() {
  const ok = await verifyPin($('#lockPin').value);
  if (ok) {
    $('#lock').classList.add('hidden');
    syncAuthLockStorage({ unlocked: true });
  } else {
    $('#lockMsg').textContent = 'ভুল PIN';
    $('#lockPin').value = '';
  }
}

// ---------- command palette (Ctrl+K) ----------
const goTab = (t) => switchTab(t);
const afterRender = (sel, fn, tries = 12) => {
  const el = document.querySelector(sel);
  if (el) return fn(el);
  if (tries > 0) setTimeout(() => afterRender(sel, fn, tries - 1), 120);
};
function paletteActions() {
  const A = [
    { label: 'Auth — অ্যাকাউন্ট ও কোড', icon: 'shieldCheck', keys: 'auth 2fa otp code', run: () => goTab('auth') },
    { label: 'সব রিকভারি / ব্যাকআপ কোড ভল্ট', sub: 'কোন অ্যাকাউন্টে কয়টি বাকি এক নজরে', icon: 'key', keys: 'recovery backup code রিকভারি ব্যাকআপ', run: () => openAllRecoveryOverview(ctx) },
    { label: 'স্মার্ট পাসওয়ার্ড জেনারেটর', sub: 'শক্তিশালী পাসওয়ার্ড তৈরি ও অটো-ফিল', icon: 'key', keys: 'password gen পাসওয়ার্ড', run: () => openPasswordGenerator() },
    { label: 'Temp Mail — ইনবক্স', icon: 'mail', keys: 'mail email inbox মেইল', run: () => goTab('mail') },
    { label: 'নতুন মেইল ঠিকানা', sub: 'র‍্যান্ডম Temp Mail তৈরি করে', icon: 'dice', keys: 'new mail generate temp নতুন মেইল', run: () => { goTab('mail'); afterRender('#tmRandBtn', (b) => b.click()); } },
    { label: 'Auto Fill — এই পেজ', sub: 'ফর্মের সব ফিল্ড এক ক্লিকে', icon: 'boltFull', keys: 'autofill fill form অটো ফিল', run: () => { goTab('autofill'); afterRender('#afAutoFill', (b) => b.click()); } },
    { label: 'ছবি ও সই বসান', sub: 'সেভ করা ফাইল এই পেজের আপলোড ফিল্ডে', icon: 'upload', keys: 'photo signature upload ছবি সই স্বাক্ষর', run: async () => { const r = await attachToActiveTab(); toast(r.ok ? `${r.attached.length}টি ফিল্ডে বসানো হয়েছে ✅` : r.error); } },
    { label: 'ছবি ও স্বাক্ষর (ম্যানেজ)', icon: 'image', keys: 'photo signature compress resize ছবি সই', run: () => openDocsTool() },
    { label: 'অটো-ফিল প্রোফাইল বদলান', icon: 'user', keys: 'profile personal job ব্যক্তিগত চাকরি', run: () => openProfiles(() => autofillController.refreshNow?.()) },
    { label: 'নিরাপত্তা অডিট', sub: 'ব্যাকআপ, PIN, ডুপ্লিকেট চেক', icon: 'shieldCheck', keys: 'security audit backup pin duplicate', run: () => ctx.openAudit() },
    { label: 'Google ব্যাকআপ ও সিঙ্ক', icon: 'cloud', keys: 'backup sync google drive ব্যাকআপ', run: () => openSync(ctx) },
    { label: 'Telegram অ্যালার্ট ও এনক্রিপ্টেড ব্যাকআপ', sub: 'বটে রিয়েল-টাইম অ্যালার্ট ও ব্যাকআপ ফাইল পাঠান', icon: 'mail', keys: 'telegram bot alert backup টেলিগ্রাম', run: () => openTelegramSyncModal(ctx) },
    { label: 'প্রাইভেসি শিল্ড (ব্লার মোড)', sub: 'শর্টকাট: Alt+Shift+P — স্ক্রিন আড়াল করুন', icon: 'eyeOff', keys: 'privacy shield blur hide প্রাইভেসি ব্লার', run: () => togglePrivacyShield() },
    { label: 'সিকিউরিটি ও সেটিংস', icon: 'lock', keys: 'settings security pin lock সেটিংস', run: () => openSecurity(ctx) },
    { label: 'নতুন অ্যাকাউন্ট যোগ', icon: 'qr', keys: 'add new account qr scan যোগ', run: () => openAddMenu(ctx) },
    { label: 'ডার্ক / লাইট মোড', icon: 'contrast', keys: 'theme dark light থিম', run: () => $('#themeBtn').click() },
    { label: 'সাইড প্যানেলে খুলুন', icon: 'panel', keys: 'side panel', run: openSidePanel },
  ];
  if (settings.pinHash) A.push({ label: 'এখনই লক করুন', icon: 'lock', keys: 'lock লক', run: () => showLock() });
  return A;
}
function openPaletteNow() {
  if (document.querySelector('.pal-overlay')) return;
  openPalette(ctx, paletteActions(), activeHost);
}
document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    if (!$('#lock').classList.contains('hidden')) return;
    openPaletteNow();
  } else if (e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 'p') {
    e.preventDefault();
    togglePrivacyShield();
  }
}, true);
if ($('#palBtn')) $('#palBtn').onclick = openPaletteNow;

// ---------- boot ----------
$('#fab').onclick = () => openAddMenu(ctx);
if ($('#emptyAddAcc')) $('#emptyAddAcc').onclick = () => openAddMenu(ctx);
if ($('#emptyScanQr')) $('#emptyScanQr').onclick = () => openAddMenu(ctx);
if ($('#qQuickAdd')) $('#qQuickAdd').onclick = () => openManual(ctx);
if ($('#qRecVault')) $('#qRecVault').onclick = () => openAllRecoveryOverview(ctx);
if ($('#qPassGen')) $('#qPassGen').onclick = () => openPasswordGenerator();
if ($('#qTabQr')) $('#qTabQr').onclick = async () => {
  try {
    await launchScreenQrSnipper();
    toast('পেজের QR কোডের উপর মাউস দিয়ে টেনে সিলেক্ট করুন 📷');
    if (window.innerWidth <= 450) setTimeout(() => window.close(), 180);
  } catch {
    try {
      const texts = await captureTabQr();
      const collected = [];
      for (const t of texts) { try { collected.push(...parseTextAccounts(t)); } catch {} }
      if (!collected.length) return toast('এই ট্যাবে বৈধ 2FA QR পাওয়া যায়নি');
      openImportPreview(ctx, collected, 'ট্যাব স্ক্রিন QR');
    } catch (e) { toast(e.message || 'স্ক্রিন QR স্ক্যান ব্যর্থ'); }
  }
};
$('#menuBtn').onclick = () => openMenu(ctx);
$('#syncBtn').onclick = () => openSync(ctx);
if ($('#sideBtn')) $('#sideBtn').onclick = openSidePanel;
function openAppearanceNow() {
  openAppearance({
    mode: () => settings.theme,
    palette: () => resolvedPalette(),
    fx: () => resolvedFx(),
    setMode: (m) => { settings.theme = m; settings.uiVersion = 14; persistAppearance(); },
    setPalette: (p) => { settings.palette = p; settings.uiVersion = 14; persistAppearance(); },
    setFx: (on) => { settings.fx = Boolean(on); settings.uiVersion = 14; persistAppearance(); },
  });
}
if ($('#paletteBtn')) $('#paletteBtn').onclick = openAppearanceNow;
if ($('#fxBtn')) $('#fxBtn').onclick = () => {
  settings.fx = !resolvedFx();
  settings.uiVersion = 14;
  persistAppearance();
  toast(settings.fx ? '✨ অ্যানিমেশন ও ইফেক্ট চালু' : '⚡ লাইটওয়েট মোড (FX বন্ধ)');
};
function persistAppearance() {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  try { chrome.storage?.local?.set?.({ authproSettings: settings }); } catch {}
  applyTheme();
}
$('#themeBtn').onclick = () => {
  settings.theme = resolvedTheme() === 'light' ? 'dark' : 'light';
  settings.uiVersion = 14;
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  try { chrome.storage?.local?.set?.({ authproSettings: settings }); } catch {}
  applyTheme();
};
$('#tabAuth').onclick = () => switchTab('auth');
$('#tabMail').onclick = () => switchTab('mail');
$('#tabAutofill').onclick = () => switchTab('autofill');
$('#tabVault').onclick = () => switchTab('vault');
$('#reorderDoneBtn').onclick = () => { reorderMode = false; render(); toast('সাজানো সেভ হয়েছে ✅'); };
let searchDebTimer = null;
$('#search').oninput = (e) => {
  query = e.target.value.trim();
  clearTimeout(searchDebTimer);
  searchDebTimer = setTimeout(() => render(), 60);
};
// Smart search: Enter copies the top match's code, Esc clears, "/" jumps to search.
$('#search').onkeydown = async (e) => {
  if (e.key === 'Enter') {
    clearTimeout(searchDebTimer); render();
    const first = document.querySelector('#list .card .code');
    if (first?.dataset.raw && (await copyText(first.dataset.raw, true))) toast('কোড কপি হয়েছে');
  } else if (e.key === 'Escape' && e.target.value) {
    clearTimeout(searchDebTimer);
    e.stopPropagation(); e.target.value = ''; query = ''; render();
  }
};
document.addEventListener('keydown', (e) => {
  if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) || document.querySelector('.overlay')) return;
  if ($('#authView').classList.contains('hidden')) return;
  e.preventDefault(); $('#search').focus();
});
$('#sort').onchange = (e) => { settings.sort = e.target.value; saveSettings(); };
$('#lockBtn').onclick = tryUnlock;
$('#lockPin').onkeydown = (e) => { if (e.key === 'Enter') tryUnlock(); };
matchMedia('(prefers-color-scheme: light)').addEventListener?.('change', applyTheme);

applyTheme();
attachPasswordEyes(document);
syncAuthLockStorage({ unlocked: settings.pinHash ? undefined : true });
render();
refreshSyncDot();
switchTab(settings.activeTab);
requestAnimationFrame(() => { if (currentTab) placeDrop(tabRect(currentTab)); });
(async () => {
  if (!settings.pinHash) return;
  try {
    const ram = await chrome.storage?.session?.get?.(['authproUnlocked', 'authproLastActiveAt']);
    const mins = Number(settings.autoLockMin ?? 5);
    const fresh = ram?.authproUnlocked && (mins === 0 || (Date.now() - Number(ram.authproLastActiveAt || 0)) < mins * 60000);
    if (fresh) {
      chrome.storage.session.set({ authproLastActiveAt: Date.now() }).catch(() => {});
      return;
    }
  } catch {}
  showLock(true);
})();
setInterval(tick, 1000);
startIdleLock(ctx);
refreshHost();
if (globalThis.chrome?.runtime?.onMessage) {
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg?.type === 'VK_VAULT_UPDATED_FROM_BG') hydrateVaultFromLocalStore();
    else if (msg?.type === 'VOLTKEY_OPEN_SYNC') openSync(ctx);
  });
}
let dirtyUnifiedTimer = null;
window.addEventListener('message', (e) => {
  if (e.origin !== location.origin) return;
  const frameWin = $('#dropkeyFrame')?.contentWindow;
  if (!frameWin || e.source !== frameWin) return;
  if (e.data?.type === 'VOLTKEY_CLOSE_POPUP') window.close();
  else if (e.data?.type === 'VOLTKEY_SWITCH_TAB' && e.data?.tab) switchTab(e.data.tab);
  else if (e.data?.type === 'VOLTKEY_DIRTY_SYNC') {
    clearTimeout(dirtyUnifiedTimer);
    dirtyUnifiedTimer = setTimeout(async () => {
      if (!drive.getUser() || !sync.getPassphrase()) return;
      try {
        refreshSyncDot('busy');
        await sync.syncUnifiedNow(ctx, { restoreTempMailClientId: true });
        refreshSyncDot();
      } catch {
        refreshSyncDot('err');
      }
    }, 1500);
  }
});
if (globalThis.chrome?.tabs?.onActivated) {
  let ht; const soon = () => { clearTimeout(ht); ht = setTimeout(refreshHost, 150); };
  chrome.tabs.onActivated.addListener(soon);
  chrome.tabs.onUpdated.addListener((_id, info) => { if (info.url || info.status === 'complete') soon(); });
  chrome.windows?.onFocusChanged?.addListener(soon);
}
(async () => {
  await window.__omnikeyTg?.hydrateSession?.().catch?.(() => false);
  drive.reloadSessionFromStorage?.();
  await hydrateVaultFromLocalStore();
  await syncMailClientIdWithVault();
  const ok = await adoptDropKeyGoogleSession();
  refreshSyncDot();
  if (ok) await doSync(false);
})();

// Privacy Blur Screen + Lock-on-Blur + 1-Click Privacy Shield (Alt+Shift+P)
let privacyShieldEl = null;
let privacyManualHold = false;
function togglePrivacyShield(forceOn) {
  if (!privacyShieldEl) return;
  const next = typeof forceOn === 'boolean' ? forceOn : privacyShieldEl.classList.contains('hidden');
  privacyManualHold = next;
  privacyShieldEl.classList.toggle('hidden', !next);
}
(() => {
  const shield = document.createElement('div');
  shield.id = 'omPrivacyShield';
  shield.className = 'om-privacy-shield hidden';
  shield.innerHTML = '<div><b>🔒 Spectra প্রাইভেসি শিল্ড</b><small>দেখতে এখানে ক্লিক করুন</small></div>';
  shield.onclick = () => {
    privacyManualHold = false;
    shield.classList.add('hidden');
  };
  document.body.appendChild(shield);
  privacyShieldEl = shield;
  window.addEventListener('blur', () => {
    if (settings.lockOnBlur) {
      if (settings.pinHash && $('#lock')?.classList?.contains('hidden')) showLock(true);
      try { chrome.runtime?.sendMessage?.({ t: 'lock_vault' }, () => void chrome.runtime?.lastError); } catch {}
      return;
    }
    if (settings.privacyBlurOnBlur && $('#lock')?.classList?.contains('hidden')) {
      shield.classList.remove('hidden');
    }
  });
  window.addEventListener('focus', () => {
    if (!privacyManualHold) shield.classList.add('hidden');
  });
})();

window.addEventListener('spectra-add-otpauth', (ev) => {
  const uri = String(ev?.detail?.uri || '').trim();
  if (!uri) return;
  try {
    const parsed = parseTextAccounts(uri);
    if (parsed && parsed.length) {
      openImportPreview(ctx, parsed);
    } else {
      toast('বৈধ otpauth:// লিংক পাওয়া যায়নি');
    }
  } catch (e) {
    toast(e?.message || '2FA যোগ করা যায়নি');
  }
});
