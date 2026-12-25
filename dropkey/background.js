/**
 * DropKey Pro v10.0.0 — Full-Featured Service Worker (Manifest V3)
 * - Omnibox `dk <query>` with Bangla/Banglish fuzzy search + instant launch & auto-login
 * - Offscreen Document Clipboard Auto-Clear (works even after popup closes!)
 * - Watchtower Background Alarms + Chrome Notifications (periodic HIBP scan + NID/Passport/License expiry alerts + Weekly Digest)
 * - Anti-Phishing Homoglyph/Lookalike detection + HTTP Autofill default block + Cross-Origin iframe guard
 * - Frecency-ranked logins, Per-Site Rules (always/ask/never & exact/base/regex/never), Learned Field Mappings & Multi-Step Recorder
 * - Checkout Card (with explicit CVV confirmation) & Identity/Address autofill + Pre-save HIBP & Reuse check
 * - /.well-known/change-password launcher, Site-Constraint Password Generator, Auto-URL Redirect Updater
 */
import './psl.js';
import './directories.js';
import './crypto.js';
import './auth.js';
import './cbor.js';
import './health.js';
import { applyTabBadge } from '../js/badge-coordinator.js';

const C = self.DropKeyCrypto;
const A = self.DropKeyAuth;
const PK = self.DropKeyPasskey;
const H = self.DropKeyHealth;
const DIR = self.DropKeyDirectories;

const LAUNCH_TARGETS_KEY = 'dk_launch_targets_v9';
const PENDING_MAP_KEY = 'dk_pending_map_v9';
const PIN_GUARD_KEY = 'dk_pin_guard_v9';
const MAX_PIN_ATTEMPTS = 5;
const PIN_LOCKOUT_MS = 60000;

let vaultCache = { storageKey: '', vault: null, at: 0 };
function invalidateVaultCache() { vaultCache = { storageKey: '', vault: null, at: 0 }; }

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local') {
    for (const k of Object.keys(changes)) {
      if (k.startsWith('dropkey_vault_') || k === C.SESSION_STORAGE_KEY || k === C.MASTER_META_KEY) {
        invalidateVaultCache(); break;
      }
    }
  }
});

// ==================== OFFSCREEN CLIPBOARD AUTO-CLEAR ====================
let clipboardTimer = null;
async function ensureOffscreenDocument() {
  if (!chrome.offscreen || !chrome.offscreen.createDocument) return false;
  try {
    const existing = chrome.runtime.getContexts ? await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] }) : [];
    if (existing && existing.length > 0) return true;
  } catch (_) {}
  try {
    await chrome.offscreen.createDocument({
      url: 'js/offscreen.html',
      reasons: ['CLIPBOARD'],
      justification: 'Auto-clear sensitive copied passwords/TOTP codes after timeout'
    });
    return true;
  } catch (_) {
    return true; // May already exist
  }
}

async function clearClipboardNow(expectedText = '') {
  try {
    const ok = await ensureOffscreenDocument();
    if (ok) {
      await chrome.runtime.sendMessage({ target: 'offscreen', t: 'clear_clipboard', expectedText }).catch(() => {});
    }
  } catch (_) {}
}

async function scheduleClipboardClear(seconds = 30, expectedText = '') {
  if (clipboardTimer) clearTimeout(clipboardTimer);
  const sec = Math.max(5, Math.min(300, Number(seconds) || 30));
  const delayMs = sec * 1000;
  try {
    if (chrome.storage?.session) {
      await chrome.storage.session.set({ dkExpectedClipboardText: expectedText || '' });
    }
  } catch (_) {}
  try {
    await chrome.alarms.clear('dk_clip_clear');
    // MV3 minimum alarm delay is 30s; survives service-worker sleep
    chrome.alarms.create('dk_clip_clear', { when: Date.now() + Math.max(30000, delayMs) });
  } catch (_) {}
  if (delayMs < 30000) {
    clipboardTimer = setTimeout(async () => {
      clipboardTimer = null;
      try { await chrome.alarms.clear('dk_clip_clear'); } catch (_) {}
      await clearClipboardNow(expectedText);
    }, delayMs);
  }
}

// ==================== ALARMS: AUTO-LOCK & WATCHTOWER ====================
async function resetAutoLockAlarm() {
  try {
    const mpMeta = await C.getMasterMeta();
    const settings = await C.getSettings();
    await chrome.alarms.clear('dropkey_autolock');
    if (mpMeta && mpMeta.enabled && Number(settings.autoLockMinutes || mpMeta.autoLockMinutes) > 0) {
      chrome.alarms.create('dropkey_autolock', { delayInMinutes: Number(settings.autoLockMinutes || mpMeta.autoLockMinutes) });
    }
  } catch (_) {}
}

async function ensureWatchtowerAlarm() {
  try {
    const existing = await chrome.alarms.get('dropkey_watchtower');
    if (!existing) chrome.alarms.create('dropkey_watchtower', { delayInMinutes: 60, periodInMinutes: 720 });
  } catch (_) {}
}

async function runBackgroundWatchtower() {
  try {
    const settings = await C.getSettings();
    if (!settings.watchtowerAutoScan) return;
    const session = await C.getSession();
    if (!session) return;
    const vault = await C.loadVault(session.key, session.storageKey);

    // 1. Document expiry check (NID, Passport, Driving License)
    const expiring = H.getExpiringDocuments(vault, 60);
    if (expiring.length > 0 && chrome.notifications) {
      const first = expiring[0];
      chrome.notifications.create('dk_doc_expiry', {
        type: 'basic', iconUrl: 'dropkey/icons/icon128.png',
        title: 'DropKey Pro — ডকুমেন্টের মেয়াদ সতর্কতা',
        message: `${first.docType || 'ডকুমেন্ট'} (${first.title || first.number || ''}) ${first.expired ? 'মেয়াদ উত্তীর্ণ হয়েছে!' : `${first.daysLeft} দিনের মধ্যে মেয়াদ শেষ হবে`}`
      });
    }

    // 2. Background HIBP scan (up to 40 logins per background cycle to stay polite)
    const sample = (vault.logins || []).slice(0, 40);
    if (sample.length) {
      const { results } = await H.scanAllLeaks(sample);
      let newLeaks = 0;
      await C.mutateVault(session, (v) => {
        for (const lg of v.logins) {
          const r = results[lg.id];
          if (r && r.pwned && !lg.leakCount) newLeaks++;
          if (r && !r.error) lg.leakCount = r.count || 0;
        }
        const rep = H.analyzeVault(v);
        v.weeklyStats = Array.isArray(v.weeklyStats) ? v.weeklyStats : [];
        const lastSnap = v.weeklyStats[v.weeklyStats.length - 1];
        if (!lastSnap || Date.now() - lastSnap.ts > 6 * 24 * 3600 * 1000) {
          v.weeklyStats.push({ ts: Date.now(), score: rep.overallScore, leakedCount: rep.leaked.length, weakCount: rep.weak.length });
          if (v.weeklyStats.length > 12) v.weeklyStats = v.weeklyStats.slice(-12);
        }
      });
      invalidateVaultCache();
      if (newLeaks > 0 && chrome.notifications) {
        chrome.notifications.create('dk_hibp_leak', {
          type: 'basic', iconUrl: 'dropkey/icons/icon128.png',
          title: 'DropKey Watchtower — পাসওয়ার্ড লিক সতর্কতা!',
          message: `আপনার ${newLeaks}টি নতুন অ্যাকাউন্টের পাসওয়ার্ড ডাটা ব্রিচে পাওয়া গেছে। দ্রুত পরিবর্তন করুন!`
        });
      }
    }
  } catch (_) {}
}

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === 'dropkey_autolock') {
    await C.lockVaultNow();
    invalidateVaultCache();
    const tabs = await chrome.tabs.query({});
    for (const t of tabs) if (t.id) await applyTabBadge(t.id, {});
  } else if (alarm.name === 'dropkey_watchtower') {
    await runBackgroundWatchtower();
  } else if (alarm.name === 'dk_clip_clear') {
    let expectedText = '';
    try {
      const s = await chrome.storage.session?.get?.('dkExpectedClipboardText');
      expectedText = s?.dkExpectedClipboardText || '';
      await chrome.storage.session?.remove?.('dkExpectedClipboardText');
    } catch (_) {}
    await clearClipboardNow(expectedText);
  }
});

// ==================== OMNIBOX (`dk <query>`) ====================
if (chrome.omnibox) {
  chrome.omnibox.setDefaultSuggestion({ description: 'DropKey Pro: ভল্টে খুঁজুন ও অটো-লগইন করুন — <match>%s</match>' });
  chrome.omnibox.onInputChanged.addListener(async (text, suggest) => {
    try {
      const session = await C.getSession();
      if (!session) return suggest([{ content: '__vault__', description: 'DropKey Pro লক বা সাইন-আউট আছে — খুলতে Enter চাপুন' }]);
      const vault = await getCachedVault(session);
      const matches = (vault.logins || [])
        .filter(it => C.fuzzyMatchItem(it, text))
        .sort((a, b) => C.computeFrecency(b) - C.computeFrecency(a))
        .slice(0, 6);
      const esc = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      suggest(matches.map(it => ({
        content: 'launch::' + it.id,
        description: `<match>${esc(it.name || C.extractHost(it.url))}</match> — <dim>${esc(it.user || '')}</dim> (${esc(C.extractHost(it.url))})`
      })));
    } catch (_) {}
  });
  chrome.omnibox.onInputEntered.addListener(async (text) => {
    try {
      const session = await C.getSession();
      if (!session || text === '__vault__') { chrome.tabs.create({ url: chrome.runtime.getURL('dropkey/vault.html') }); return; }
      const vault = await getCachedVault(session);
      let item = null;
      if (text.startsWith('launch::')) item = vault.logins.find(x => x.id === text.slice(8));
      else item = vault.logins.filter(it => C.fuzzyMatchItem(it, text)).sort((a, b) => C.computeFrecency(b) - C.computeFrecency(a))[0];
      if (!item || !item.url) { chrome.tabs.create({ url: chrome.runtime.getURL('dropkey/vault.html') }); return; }
      let targetUrl = item.url.trim();
      if (!/^https?:\/\//i.test(targetUrl)) targetUrl = 'https://' + targetUrl;
      const tab = await chrome.tabs.create({ url: targetUrl, active: true });
      if (tab && tab.id) {
        await setLaunchTarget(tab.id, {
          id: item.id, host: C.extractHost(targetUrl), savedUrl: item.url || targetUrl,
          name: item.name, user: item.user || '', pass: item.pass || '', totp: item.totp || '',
          expiresAt: Date.now() + 180000
        });
      }
    } catch (_) {}
  });
}

// ==================== HELPERS ====================
async function getCachedVault(session) {
  if (vaultCache.vault && vaultCache.storageKey === session.storageKey && Date.now() - vaultCache.at < 5000) return vaultCache.vault;
  const v = await C.loadVault(session.key, session.storageKey);
  vaultCache = { storageKey: session.storageKey, vault: v, at: Date.now() };
  return v;
}

async function verifyPinWithRateLimit(inputPin) {
  const res = await chrome.storage.session.get(PIN_GUARD_KEY);
  const guard = res[PIN_GUARD_KEY] || { fails: 0, lockedUntil: 0 };
  const now = Date.now();
  if (guard.lockedUntil > now) return { ok: false, lockedOut: true, waitSec: Math.ceil((guard.lockedUntil - now) / 1000) };
  const ok = await C.verifyPasskeyPin(inputPin);
  if (ok) { await chrome.storage.session.remove(PIN_GUARD_KEY); return { ok: true }; }
  guard.fails = (guard.fails || 0) + 1;
  if (guard.fails >= MAX_PIN_ATTEMPTS) { guard.lockedUntil = now + PIN_LOCKOUT_MS; guard.fails = 0; }
  await chrome.storage.session.set({ [PIN_GUARD_KEY]: guard });
  if (guard.lockedUntil > now) return { ok: false, lockedOut: true, waitSec: Math.ceil(PIN_LOCKOUT_MS / 1000) };
  return { ok: false, remainingAttempts: MAX_PIN_ATTEMPTS - guard.fails };
}

async function getLaunchTargets() {
  try { return (await chrome.storage.session.get(LAUNCH_TARGETS_KEY))[LAUNCH_TARGETS_KEY] || {}; } catch (_) { return {}; }
}
async function setLaunchTarget(tabId, target) {
  try {
    const all = await getLaunchTargets();
    const now = Date.now();
    for (const [k, v] of Object.entries(all)) if (!v || now >= v.expiresAt) delete all[k];
    all[String(tabId)] = target;
    await chrome.storage.session.set({ [LAUNCH_TARGETS_KEY]: all });
  } catch (_) {}
}
async function deleteLaunchTarget(tabId) {
  try {
    const all = await getLaunchTargets();
    if (all[String(tabId)]) { delete all[String(tabId)]; await chrome.storage.session.set({ [LAUNCH_TARGETS_KEY]: all }); }
  } catch (_) {}
}

async function getPendingMap() {
  try { return (await chrome.storage.session.get(PENDING_MAP_KEY))[PENDING_MAP_KEY] || {}; } catch (_) { return {}; }
}
async function setPendingForTab(tabId, entry) {
  try {
    const map = await getPendingMap();
    const now = Date.now();
    for (const [k, v] of Object.entries(map)) if (!v || now - v.at > 180000) delete map[k];
    map[String(tabId)] = entry;
    await chrome.storage.session.set({ [PENDING_MAP_KEY]: map });
  } catch (_) {}
}
async function deletePendingForTab(tabId) {
  try {
    const map = await getPendingMap();
    if (map[String(tabId)]) { delete map[String(tabId)]; await chrome.storage.session.set({ [PENDING_MAP_KEY]: map }); }
  } catch (_) {}
}

async function applyDefaultPasswordManagerSetting(enabled) {
  try {
    if (!chrome.privacy || !chrome.privacy.services) return { ok: false, reason: 'unavailable' };
    const targets = [
      chrome.privacy.services.passwordSavingEnabled,
      chrome.privacy.services.autofillCreditCardEnabled,
      chrome.privacy.services.autofillAddressEnabled
    ].filter(Boolean);
    if (!targets.length) return { ok: false, reason: 'unavailable' };

    let controlled = 0;
    for (const svc of targets) {
      try {
        const details = await svc.get({});
        if (details && details.levelOfControl === 'not_controllable') continue;
        if (enabled) await svc.set({ value: false });
        else await svc.clear({});
        controlled++;
      } catch (_) {}
    }
    if (!controlled) return { ok: false, reason: 'policy_blocked' };
    return { ok: true, controlled };
  } catch (err) { return { ok: false, reason: String(err.message || err) }; }
}

async function runCloudSyncNow(interactive = false, createBackupSnapshot = false) {
  try {
    const settings = await C.getSettings();
    if (!interactive && !settings.autoCloudSync) return { synced: false, disabled: true };
    const session = await C.getSession();
    if (!session || !session.account || session.account.provider !== 'google') return { synced: false, error: 'Google অ্যাকাউন্ট কানেক্ট করা নেই' };
    const vault = await C.loadVault(session.key, session.storageKey);
    const res = await A.syncWithGoogleDrive(null, vault, session.key, session.salt, {
      interactive, createBackupSnapshot, email: session.account.email || '', storageKey: session.storageKey
    });
    invalidateVaultCache();
    return res;
  } catch (err) { return { synced: false, error: String(err.message || err) }; }
}

async function updateBadgeForTab(tabId, url) {
  try {
    if (!tabId || !url || !/^https?:\/\//i.test(url)) { await applyTabBadge(tabId, {}); return; }
    const session = await C.getSession();
    if (!session) { await applyTabBadge(tabId, {}); return; }
    const vault = await getCachedVault(session);
    const host = C.extractHost(url);
    const phish = C.detectPhishingLookalike(url, vault.logins);
    if (phish.suspicious) {
      await applyTabBadge(tabId, { phishing: true });
      return;
    }
    const loginCount = vault.logins.filter(it => C.loginMatchesHost(it, host, url, vault.siteRules)).length;
    const pkCount = vault.passkeys.filter(p => PK.validRpIdForUrl(url, p.rpId)).length;
    const total = loginCount + pkCount;
    await applyTabBadge(tabId, { matchCount: total });
  } catch (_) {}
}

async function bootstrapSettings() {
  const session = await C.getSession();
  const settings = await C.getSettings();
  if (session && settings.defaultPasswordManager) await applyDefaultPasswordManagerSetting(true);
  if (session) await resetAutoLockAlarm();
  await ensureWatchtowerAlarm();
}

export function createDropKeyContextMenus() {
  if (!chrome.contextMenus) return;
  try {
    chrome.contextMenus.create({ id: 'dk_autofill', title: 'DropKey Pro: অ্যাকাউন্ট অটো-ফিল করুন', contexts: ['editable', 'page'] });
    chrome.contextMenus.create({ id: 'dk_generate', title: 'DropKey Pro: স্মার্ট পাসওয়ার্ড জেনারেট করুন', contexts: ['editable'] });
    chrome.contextMenus.create({ id: 'dk_learn_field', title: 'DropKey Pro: এই সাইটের ফিল্ড শিখুন (Field Mapper)', contexts: ['editable', 'page'] });
    chrome.contextMenus.create({ id: 'dk_open_vault', title: 'DropKey Pro: সম্পূর্ণ ভল্ট খুলুন', contexts: ['page', 'editable'] });
  } catch (_) {}
}
chrome.runtime.onInstalled.addListener(() => {
  bootstrapSettings();
});
chrome.runtime.onStartup.addListener(() => bootstrapSettings());

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === 'dk_open_vault') { chrome.tabs.create({ url: chrome.runtime.getURL('dropkey/vault.html') }); return; }
  if (!tab || !tab.id) return;
  const frameId = typeof info.frameId === 'number' ? info.frameId : 0;
  if (info.menuItemId === 'dk_autofill') chrome.tabs.sendMessage(tab.id, { t: 'dk_trigger_autofill' }, { frameId }).catch(() => {});
  else if (info.menuItemId === 'dk_generate') chrome.tabs.sendMessage(tab.id, { t: 'dk_trigger_generate' }, { frameId }).catch(() => {});
  else if (info.menuItemId === 'dk_learn_field') chrome.tabs.sendMessage(tab.id, { t: 'dk_start_field_learner' }, { frameId }).catch(() => {});
});

chrome.commands.onCommand.addListener(async (command) => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !tab.id) return;
  if (command === 'autofill') chrome.tabs.sendMessage(tab.id, { t: 'dk_trigger_autofill' }, { frameId: 0 }).catch(() => {});
  else if (command === 'generate') chrome.tabs.sendMessage(tab.id, { t: 'dk_trigger_generate' }, { frameId: 0 }).catch(() => {});
});

chrome.tabs.onActivated.addListener(async ({ tabId }) => {
  try { const tab = await chrome.tabs.get(tabId); updateBadgeForTab(tabId, tab.url); } catch (_) {}
});
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status === 'complete' || changeInfo.url) updateBadgeForTab(tabId, changeInfo.url || tab.url);
});
chrome.tabs.onRemoved.addListener((tabId) => { deleteLaunchTarget(tabId); deletePendingForTab(tabId); });

function publicSettingsForContent(settings) {
  return {
    smartAutoFill: Boolean(settings.smartAutoFill),
    autofillOverlay: Boolean(settings.autofillOverlay),
    autoSavePrompt: Boolean(settings.autoSavePrompt),
    passkeyIntercept: Boolean(settings.passkeyIntercept),
    passkeyPinRequired: settings.passkeyPinRequired !== false,
    passkeyPinLength: Number(settings.passkeyPinLength) || 4,
    phishingGuard: Boolean(settings.phishingGuard),
    blockHttpAutofill: settings.blockHttpAutofill !== false,
    blockCrossOriginIframe: settings.blockCrossOriginIframe !== false,
    banglaKeyboardWarning: settings.banglaKeyboardWarning !== false,
    remoteFavicons: Boolean(settings.remoteFavicons),
    clipboardClearSeconds: Number(settings.clipboardClearSeconds) || 30
  };
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || !msg.t || msg.target === 'offscreen') return;
  (async () => {
    const settings = await C.getSettings();

    if (msg.t === 'get_settings') return sendResponse({ ok: true, settings: publicSettingsForContent(settings) });
    if (msg.t === 'schedule_clipboard_clear') {
      scheduleClipboardClear(msg.seconds || settings.clipboardClearSeconds || 30, msg.expectedText || '');
      return sendResponse({ ok: true });
    }
    if (msg.t === 'set_default_pm') {
      const res = await applyDefaultPasswordManagerSetting(Boolean(msg.enabled));
      if (res.ok) await C.saveSettings({ defaultPasswordManager: Boolean(msg.enabled) });
      return sendResponse(res);
    }
    if (msg.t === 'gen_password') {
      const pw = msg.constraints
        ? C.generateForConstraints(msg.constraints)
        : C.generatePassword({ length: settings.defaultGenLength || 20, ...(msg.opts || {}) });
      return sendResponse({ ok: true, password: pw });
    }
    if (msg.t === 'open_vault') { await chrome.tabs.create({ url: chrome.runtime.getURL('dropkey/vault.html') + (msg.hash || '') }); return sendResponse({ ok: true }); }
    if (msg.t === 'open_change_password') {
      const url = msg.url || '';
      const dir = DIR.lookupSite(url);
      let target = (dir && dir.changePasswordUrl) || '';
      if (!target && url) {
        const host = C.extractHost(url);
        if (host && !host.startsWith('android')) target = `https://${host}/.well-known/change-password`;
      }
      if (!target) target = url;
      if (target) await chrome.tabs.create({ url: target, active: true });
      return sendResponse({ ok: Boolean(target), url: target });
    }
    if (msg.t === 'refresh_badge') {
      invalidateVaultCache();
      await resetAutoLockAlarm();
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (tab) await updateBadgeForTab(tab.id, tab.url);
      return sendResponse({ ok: true });
    }
    if (msg.t === 'trigger_cloud_sync') {
      const res = await runCloudSyncNow(Boolean(msg.interactive), Boolean(msg.createBackupSnapshot));
      return sendResponse({ ok: Boolean(res && res.synced), ...res });
    }

    const session = await C.getSession();
    if (!session) return sendResponse({ signedOut: true, settings: publicSettingsForContent(settings) });
    await resetAutoLockAlarm();

    const frameUrl = sender.url || msg.url || '';
    const topUrl = (sender.tab && sender.tab.url) || frameUrl;
    const frameHost = C.extractHost(frameUrl);
    const tabId = sender.tab && sender.tab.id;

    let frameOrigin = '', topOrigin = '';
    try { frameOrigin = new URL(frameUrl).origin; } catch (_) {}
    try { topOrigin = new URL(topUrl).origin; } catch (_) {}
    const isCrossOriginFrame = Boolean(frameOrigin && topOrigin && frameOrigin !== topOrigin);
    const isHttpNonLocal = /^http:\/\//i.test(frameUrl) && frameHost !== 'localhost' && frameHost !== '127.0.0.1';

    const vault = await getCachedVault(session);

    switch (msg.t) {
      case 'arm_tab_autologin': {
        const item = vault.logins.find(it => it.id === msg.id);
        if (!item || !msg.tabId) return sendResponse({ ok: false });
        if (!C.schemeCompatible(item.url, msg.url)) return sendResponse({ ok: false, error: 'HTTPS পাসওয়ার্ড HTTP পেজে ফিল করা যাবে না' });
        await setLaunchTarget(msg.tabId, {
          id: item.id, host: C.extractHost(msg.url || item.url || ''), savedUrl: item.url || '',
          name: item.name, user: item.user || '', pass: item.pass || '', totp: item.totp || '',
          expiresAt: Date.now() + 180000
        });
        return sendResponse({ ok: true });
      }

      case 'launch_and_autologin': {
        const item = vault.logins.find(it => it.id === msg.id);
        if (!item) return sendResponse({ ok: false });
        let targetUrl = (item.url || '').trim();
        if (!targetUrl || /^android(app)?:\/\//i.test(targetUrl)) return sendResponse({ ok: false, error: 'Android অ্যাপ এন্ট্রি ব্রাউজারে খোলা যাবে না' });
        if (!/^https?:\/\//i.test(targetUrl)) targetUrl = 'https://' + targetUrl;
        const tab = await chrome.tabs.create({ url: targetUrl, active: true });
        if (tab && tab.id) {
          await setLaunchTarget(tab.id, {
            id: item.id, host: C.extractHost(targetUrl), savedUrl: item.url || targetUrl,
            name: item.name, user: item.user || '', pass: item.pass || '', totp: item.totp || '',
            expiresAt: Date.now() + 180000
          });
        }
        return sendResponse({ ok: true, tabId: tab ? tab.id : null });
      }

      case 'consume_launch_target': {
        if (tabId) await deleteLaunchTarget(tabId);
        return sendResponse({ ok: true });
      }

      case 'get_logins': {
        if (!frameHost) return sendResponse({ ok: true, host: '', passkeys: [], list: [] });

        // Phishing lookalike / homoglyph guard
        const phishingWarning = settings.phishingGuard ? C.detectPhishingLookalike(frameUrl, vault.logins) : { suspicious: false };
        if (phishingWarning.suspicious) {
          return sendResponse({ ok: true, host: frameHost, phishingWarning, passkeys: [], list: [], cards: [], identities: [] });
        }

        // Cross-origin iframe guard
        if (isCrossOriginFrame && settings.blockCrossOriginIframe) {
          return sendResponse({ ok: true, host: frameHost, crossOriginBlocked: true, topOrigin, frameOrigin, passkeys: [], list: [], cards: [], identities: [] });
        }

        // Default HTTP autofill block
        if (isHttpNonLocal && settings.blockHttpAutofill) {
          return sendResponse({ ok: true, host: frameHost, httpBlocked: true, passkeys: [], list: [], cards: [], identities: [] });
        }

        const siteRule = (vault.siteRules && (vault.siteRules[frameHost] || vault.siteRules[C.getBaseDomain(frameHost)])) || null;
        if (siteRule && siteRule.fillMode === 'never') {
          return sendResponse({ ok: true, host: frameHost, siteRule, passkeys: [], list: [], cards: [], identities: [] });
        }

        const pageEmailHint = String(msg.pageEmailHint || '').trim();
        let list = vault.logins.filter(it => C.loginMatchesHost(it, frameHost, frameUrl, vault.siteRules));
        if (msg.otpOnly) list = list.filter(it => Boolean(it.totp));
        list.sort((a, b) => C.computeFrecency(b, pageEmailHint) - C.computeFrecency(a, pageEmailHint));

        const passkeys = (!msg.otpOnly && settings.passkeyIntercept)
          ? vault.passkeys.filter(p => p.privateKeyPkcs8 && PK.validRpIdForUrl(frameUrl, p.rpId))
              .sort((a, b) => (b.lastUsedAt || 0) - (a.lastUsedAt || 0))
              .map(p => ({ id: p.id, rpId: p.rpId, userName: p.userName, userDisplayName: p.userDisplayName || p.userName }))
          : [];

        const dirInfo = DIR.lookupSite(frameUrl);
        const suggestPasskey = Boolean(dirInfo && dirInfo.passkey && passkeys.length === 0 && list.length > 0);
        const fieldMapping = (vault.fieldMappings && vault.fieldMappings[frameHost]) || null;

        return sendResponse({
          ok: true, host: frameHost, siteRule, fieldMapping, dirInfo, suggestPasskey, passkeys,
          list: list.map(it => ({
            id: it.id, name: it.name, user: it.user, hasTotp: Boolean(it.totp), favorite: Boolean(it.favorite),
            hasPasskey: passkeys.some(p => String(p.userName || '').toLowerCase() === String(it.user || '').toLowerCase())
          })),
          cards: (vault.cards || []).map(c => ({ id: c.id, name: c.name || c.holderName || 'Card', brand: c.brand || 'Card', last4: String(c.number || '').replace(/\D/g, '').slice(-4), expMonth: c.expMonth, expYear: String(c.expYear || '').replace(/\D/g, '').slice(-2) })),
          identities: (vault.identities || []).map(idn => ({ id: idn.id, name: idn.fullName || idn.name || 'Identity', email: idn.email || '', phone: idn.phone || '', city: idn.city || '' }))
        });
      }

      case 'smart_match': {
        if (settings.phishingGuard && C.detectPhishingLookalike(frameUrl, vault.logins).suspicious) return sendResponse({ ok: false, phishingBlocked: true });
        if (isCrossOriginFrame && settings.blockCrossOriginIframe) return sendResponse({ ok: false, crossOriginBlocked: true });
        if (isHttpNonLocal && settings.blockHttpAutofill) return sendResponse({ ok: false, httpBlocked: true });

        if (tabId && !isCrossOriginFrame && frameHost) {
          const allTargets = await getLaunchTargets();
          const lt = allTargets[String(tabId)];
          if (lt && Date.now() < lt.expiresAt && lt.host === frameHost && C.schemeCompatible(lt.savedUrl, frameUrl)) {
            const totp = lt.totp ? await C.generateTotp(lt.totp) : null;
            return sendResponse({ ok: true, fromLaunch: true, count: 1, id: lt.id, name: lt.name, user: lt.user, pass: lt.pass, totpCode: totp ? totp.code : '' });
          } else if (lt && Date.now() >= lt.expiresAt) {
            await deleteLaunchTarget(tabId);
          }
        }

        const siteRule = (vault.siteRules && (vault.siteRules[frameHost] || vault.siteRules[C.getBaseDomain(frameHost)])) || null;
        if (siteRule && siteRule.fillMode === 'never') return sendResponse({ ok: false });
        const allowAuto = (siteRule && siteRule.fillMode === 'always') || settings.smartAutoFill;
        if (!allowAuto || isCrossOriginFrame || !frameHost) return sendResponse({ ok: false });

        const matches = vault.logins.filter(it => C.loginMatchesHost(it, frameHost, frameUrl, vault.siteRules));
        if (!matches.length) return sendResponse({ ok: false, count: 0 });
        const hints = Array.isArray(msg.hintEmails) ? msg.hintEmails.map(h => String(h || '').trim().toLowerCase()).filter(Boolean) : [];
        matches.sort((a, b) => C.computeFrecency(b, hints[0] || '') - C.computeFrecency(a, hints[0] || ''));

        let chosen = null;
        for (const h of hints) { chosen = matches.find(it => (it.user || '').trim().toLowerCase() === h); if (chosen) break; }
        if (!chosen && (matches.length === 1 || (siteRule && siteRule.fillMode === 'always'))) chosen = matches[0];
        if (!chosen) return sendResponse({ ok: false, count: matches.length, needsPick: true });
        const totp = chosen.totp ? await C.generateTotp(chosen.totp) : null;
        return sendResponse({ ok: true, count: matches.length, id: chosen.id, name: chosen.name, user: chosen.user, pass: chosen.pass, totpCode: totp ? totp.code : '' });
      }

      case 'get_credential': {
        if (isHttpNonLocal && settings.blockHttpAutofill) return sendResponse({ ok: false, error: 'HTTP সাইটে অটোফিল বন্ধ আছে' });
        const item = vault.logins.find(it => it.id === msg.id);
        if (!item || !frameHost || !C.loginMatchesHost(item, frameHost, frameUrl, vault.siteRules)) {
          return sendResponse({ ok: false, error: 'নিরাপত্তা যাচাই ব্যর্থ (ডোমেইন বা HTTPS অমিল)' });
        }
        const totp = item.totp ? await C.generateTotp(item.totp) : null;
        // Format BD MFS/Bank mobile numbers cleanly if site expects local11 or intl880
        let userToFill = item.user;
        const dirInfo = DIR.lookupSite(frameUrl);
        if (dirInfo && dirInfo.bdMfs && /^(\+?88)?0?1[3-9]\d{8}$/.test(String(userToFill || '').replace(/[\s-]/g, ''))) {
          userToFill = DIR.normalizeBdPhone(userToFill, dirInfo.phoneFormat || 'local11');
        }
        // Record Frecency usage + Access Log
        C.mutateVault(session, (v) => {
          const target = v.logins.find(x => x.id === item.id);
          if (target) {
            target.useCount = (Number(target.useCount) || 0) + 1;
            target.lastUsedAt = Date.now();
          }
          C.recordAccess(v, msg.otpOnly ? 'fill_totp' : 'autofill', 'login', item.id, item.name || frameHost);
        }).then(() => invalidateVaultCache()).catch(() => {});
        if (msg.otpOnly) return sendResponse({ ok: Boolean(totp), code: totp ? totp.code : '' });
        return sendResponse({ ok: true, user: userToFill, pass: item.pass, totpCode: totp ? totp.code : '', customFields: item.customFields || [] });
      }

      case 'get_card_secret': {
        if (isCrossOriginFrame && settings.blockCrossOriginIframe) return sendResponse({ ok: false, error: 'Cross-origin ফ্রেমে কার্ড ফিল বন্ধ আছে' });
        if (isHttpNonLocal && settings.blockHttpAutofill) return sendResponse({ ok: false, error: 'HTTP পেজে কার্ড ফিল করা যাবে না' });
        const card = (vault.cards || []).find(c => c.id === msg.id);
        if (!card) return sendResponse({ ok: false });
        C.mutateVault(session, (v) => C.recordAccess(v, msg.includeCvv ? 'fill_card_cvv' : 'fill_card', 'card', card.id, card.name || 'Card')).catch(() => {});
        return sendResponse({
          ok: true,
          card: {
            holderName: card.holderName || '', number: card.number || '',
            expMonth: card.expMonth || '', expYear: String(card.expYear || '').replace(/\D/g, '').slice(-2),
            cvv: msg.includeCvv ? (card.cvv || '') : '',
            billingZip: card.billingZip || ''
          }
        });
      }

      case 'get_identity_for_fill': {
        if (isCrossOriginFrame && settings.blockCrossOriginIframe) return sendResponse({ ok: false, error: 'Cross-origin ফ্রেমে ঠিকানা ফিল বন্ধ আছে' });
        if (isHttpNonLocal && settings.blockHttpAutofill) return sendResponse({ ok: false, error: 'HTTP পেজে ঠিকানা ফিল বন্ধ আছে' });
        const idn = (vault.identities || []).find(x => x.id === msg.id);
        if (!idn) return sendResponse({ ok: false });
        C.mutateVault(session, (v) => C.recordAccess(v, 'fill_identity', 'identity', idn.id, idn.fullName || 'Identity')).catch(() => {});
        return sendResponse({ ok: true, identity: idn });
      }

      case 'check_password_before_save': {
        const check = await H.checkPasswordBeforeSave(msg.password || '', vault, msg.excludeId || '');
        return sendResponse({ ok: true, ...check });
      }

      case 'save_field_mapping': {
        if (!frameHost || !msg.mapping) return sendResponse({ ok: false });
        await C.mutateVault(session, (v) => {
          v.fieldMappings = v.fieldMappings || {};
          v.fieldMappings[frameHost] = { ...msg.mapping, updatedAt: Date.now() };
        });
        invalidateVaultCache();
        return sendResponse({ ok: true });
      }

      case 'save_site_rule': {
        const host = C.extractHost(msg.host || frameHost);
        if (!host) return sendResponse({ ok: false });
        await C.mutateVault(session, (v) => {
          v.siteRules = v.siteRules || {};
          v.siteRules[host] = { fillMode: msg.fillMode || 'ask', matchMode: msg.matchMode || 'base', pattern: msg.pattern || '', updatedAt: Date.now() };
        });
        invalidateVaultCache();
        runCloudSyncNow(false);
        return sendResponse({ ok: true });
      }

      case 'update_login_url': {
        if (!msg.id || !msg.newUrl) return sendResponse({ ok: false });
        await C.mutateVault(session, (v) => {
          const it = v.logins.find(x => x.id === msg.id);
          if (it) {
            it.url = msg.newUrl;
            it.uris = Array.from(new Set([msg.newUrl, ...(it.uris || [])]));
            it.updatedAt = Date.now();
          }
        });
        invalidateVaultCache();
        runCloudSyncNow(false);
        return sendResponse({ ok: true });
      }

      // Per-tab RAM-only pending saves (with pre-save HIBP & reuse check!)
      case 'pending_save': {
        if (!settings.autoSavePrompt || !frameHost || !msg.pass || !tabId) return sendResponse({ ok: false });
        const existing = vault.logins.find(it => C.loginMatchesHost(it, frameHost) && (it.user || '').toLowerCase() === (msg.user || '').toLowerCase());
        if (existing && existing.pass === msg.pass) return sendResponse({ ok: false, unchanged: true });
        const preCheck = await H.checkPasswordBeforeSave(msg.pass, vault, existing ? existing.id : '');
        await setPendingForTab(tabId, {
          host: frameHost, url: frameUrl, title: msg.title || frameHost,
          user: msg.user || '', pass: msg.pass, isUpdate: Boolean(existing),
          existingId: existing ? existing.id : null,
          reusedCount: preCheck.reusedCount, hibpCount: preCheck.hibp ? preCheck.hibp.count : 0,
          formMode: msg.formMode || 'login', at: Date.now()
        });
        return sendResponse({ ok: true, isUpdate: Boolean(existing), reusedCount: preCheck.reusedCount, hibpCount: preCheck.hibp ? preCheck.hibp.count : 0 });
      }

      case 'get_pending': {
        if (!tabId) return sendResponse({ ok: false });
        const map = await getPendingMap();
        const p = map[String(tabId)];
        if (!p) return sendResponse({ ok: false });
        if (Date.now() - p.at > 180000) { await deletePendingForTab(tabId); return sendResponse({ ok: false }); }
        if (C.getBaseDomain(p.host) !== C.getBaseDomain(frameHost)) return sendResponse({ ok: false });
        return sendResponse({
          ok: true,
          pending: { host: p.host, user: p.user, isUpdate: p.isUpdate, reusedCount: p.reusedCount || 0, hibpCount: p.hibpCount || 0, formMode: p.formMode || 'login' }
        });
      }

      case 'confirm_pending': {
        if (!tabId) return sendResponse({ ok: false });
        const map = await getPendingMap();
        const p = map[String(tabId)];
        if (!p || C.getBaseDomain(p.host) !== C.getBaseDomain(frameHost)) return sendResponse({ ok: false });
        await C.mutateVault(session, (v) => {
          const now = Date.now();
          const existing = v.logins.find(
            it => (p.existingId && it.id === p.existingId) || (C.loginMatchesHost(it, p.host) && (it.user || '').toLowerCase() === (p.user || '').toLowerCase())
          );
          if (existing) {
            existing.history = existing.history || [];
            if (existing.pass && existing.pass !== p.pass) {
              existing.history.unshift({ pass: existing.pass, changedAt: now });
              existing.history = existing.history.slice(0, 5);
              existing.leakCount = p.hibpCount || 0;
            }
            existing.pass = p.pass;
            existing.fieldTimestamps = { ...(existing.fieldTimestamps || {}), pass: now };
            existing.updatedAt = now;
            C.recordAccess(v, 'update_password', 'login', existing.id, existing.name || p.host);
          } else {
            const newId = crypto.randomUUID();
            v.logins.push({
              id: newId, name: p.title || p.host, url: p.url || ('https://' + p.host),
              uris: [p.url || ('https://' + p.host)], androidPackage: '', user: p.user, pass: p.pass,
              totp: '', note: '', folder: '', tags: [], profileId: 'personal', customFields: [],
              favorite: false, leakCount: p.hibpCount || 0, useCount: 1, lastUsedAt: now,
              createdAt: now, updatedAt: now, fieldTimestamps: { pass: now, user: now }, history: []
            });
            C.recordAccess(v, 'create_login', 'login', newId, p.title || p.host);
          }
        });
        invalidateVaultCache();
        runCloudSyncNow(false);
        await deletePendingForTab(tabId);
        updateBadgeForTab(tabId, sender.tab.url);
        return sendResponse({ ok: true });
      }

      case 'dismiss_pending': {
        if (tabId) await deletePendingForTab(tabId);
        return sendResponse({ ok: true });
      }

      // ===== WEBAUTHN / FIDO2 PASSKEY HANDLERS =====
      case 'pk_check_enabled': {
        return sendResponse({
          ok: true, enabled: Boolean(settings.passkeyIntercept),
          pinRequired: settings.passkeyPinRequired !== false,
          pinLength: Number(settings.passkeyPinLength) || 4
        });
      }
      case 'pk_verify_pin': return sendResponse(await verifyPinWithRateLimit(msg.pin));

      case 'pk_create': {
        if (!settings.passkeyIntercept) return sendResponse({ ok: false, disabled: true });
        if (!PK.validRpIdForUrl(frameUrl, msg.rpId)) return sendResponse({ ok: false, error: 'RP ID / HTTPS mismatch' });
        const userVerified = settings.passkeyPinRequired !== false;
        if (userVerified) {
          const pinRes = await verifyPinWithRateLimit(msg.pin);
          if (!pinRes.ok) return sendResponse({ ok: false, badPin: true, ...pinRes });
        }
        let createdResp = null, excluded = false;
        await C.mutateVault(session, async (v) => {
          const exclude = Array.isArray(msg.exclude) ? msg.exclude : [];
          if (exclude.length && v.passkeys.some(p => p.rpId === msg.rpId && exclude.includes(p.id))) { excluded = true; return; }
          const { record, response } = await PK.createPasskeyCredential({
            rpId: msg.rpId, rpName: msg.rpName, user: msg.user, challenge: msg.challenge,
            origin: frameOrigin, crossOrigin: isCrossOriginFrame, topOrigin: isCrossOriginFrame ? topOrigin : null,
            preferredAlg: msg.preferredAlg || -7, userVerified
          });
          v.passkeys = v.passkeys.filter(p => !(p.rpId === record.rpId && p.userHandle === record.userHandle));
          v.passkeys.push(record);
          C.recordAccess(v, 'create_passkey', 'passkey', record.id, record.rpId);
          createdResp = response;
        });
        if (excluded) return sendResponse({ ok: false, excluded: true });
        invalidateVaultCache();
        runCloudSyncNow(false);
        if (tabId) updateBadgeForTab(tabId, sender.tab.url);
        return sendResponse({ ok: true, response: createdResp });
      }

      case 'pk_list': {
        if (!settings.passkeyIntercept) return sendResponse({ ok: false, disabled: true });
        if (!PK.validRpIdForUrl(frameUrl, msg.rpId)) return sendResponse({ ok: false, list: [] });
        const allow = Array.isArray(msg.allow) ? msg.allow : [];
        const normRp = String(msg.rpId || '').toLowerCase().replace(/\.$/, '');
        const list = vault.passkeys
          .filter(p => p.privateKeyPkcs8 && String(p.rpId || '').toLowerCase().replace(/\.$/, '') === normRp && (!allow.length || allow.includes(p.id)))
          .sort((a, b) => (b.lastUsedAt || 0) - (a.lastUsedAt || 0))
          .map(p => ({ id: p.id, rpId: p.rpId, rpName: p.rpName || p.rpId, userName: p.userName, userDisplayName: p.userDisplayName || p.userName, keyType: p.keyType || 'ECDSA-P256', lastUsedAt: p.lastUsedAt || p.createdAt || 0 }));
        return sendResponse({ ok: true, list });
      }

      case 'pk_sign': {
        if (!settings.passkeyIntercept) return sendResponse({ ok: false, disabled: true });
        if (!PK.validRpIdForUrl(frameUrl, msg.rpId)) return sendResponse({ ok: false });
        const userVerified = settings.passkeyPinRequired !== false;
        if (userVerified) {
          const pinRes = await verifyPinWithRateLimit(msg.pin);
          if (!pinRes.ok) return sendResponse({ ok: false, badPin: true, ...pinRes });
        }
        let signedResp = null, notFound = false;
        await C.mutateVault(session, async (v) => {
          const normRp = String(msg.rpId || '').toLowerCase().replace(/\.$/, '');
          const passkey = v.passkeys.find(p => p.id === msg.credentialId && String(p.rpId || '').toLowerCase().replace(/\.$/, '') === normRp);
          if (!passkey) { notFound = true; return; }
          const { nextUseCount, response } = await PK.signPasskeyAssertion({
            passkey, challenge: msg.challenge, origin: frameOrigin,
            crossOrigin: isCrossOriginFrame, topOrigin: isCrossOriginFrame ? topOrigin : null,
            userVerified
          });
          passkey.signCount = 0;
          passkey.useCount = nextUseCount;
          passkey.lastUsedAt = Date.now();
          C.recordAccess(v, 'sign_passkey', 'passkey', passkey.id, passkey.rpId);
          signedResp = response;
        });
        if (notFound) return sendResponse({ ok: false, error: 'Passkey not found' });
        invalidateVaultCache();
        runCloudSyncNow(false);
        return sendResponse({ ok: true, response: signedResp });
      }

      case 'save_signup_combo': {
        const cleanUrl = String(msg.url || '').trim();
        const cleanUser = String(msg.user || '').trim();
        const cleanPass = String(msg.pass || '');
        if (!cleanUrl || !cleanUser || !cleanPass) return sendResponse({ ok: false, error: 'Missing fields' });
        const host = C.extractHost(cleanUrl) || cleanUrl;
        let savedItem = null;
        await C.mutateVault(session, (v) => {
          const existing = v.logins.find((it) => C.extractHost(it.url) === host && String(it.user || '').toLowerCase() === cleanUser.toLowerCase());
          if (existing) {
            existing.pass = cleanPass;
            existing.updatedAt = Date.now();
            savedItem = existing;
          } else {
            savedItem = {
              id: 'lg_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8),
              name: host.replace(/^www\./, ''),
              url: cleanUrl,
              user: cleanUser,
              pass: cleanPass,
              notes: 'OMNIKEY Smart Signup Combo (Temp Mail)',
              createdAt: Date.now(),
              updatedAt: Date.now(),
              useCount: 1,
              lastUsedAt: Date.now(),
            };
            v.logins.unshift(savedItem);
          }
        });
        invalidateVaultCache();
        runCloudSyncNow(false);
        return sendResponse({ ok: true, id: savedItem?.id || '' });
      }

      default:
        return sendResponse({ ok: false, error: 'Unknown message type' });
    }
  })().catch(err => sendResponse({ ok: false, error: String(err.message || err) }));

  return true;
});
