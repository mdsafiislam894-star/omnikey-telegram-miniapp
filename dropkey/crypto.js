/**
 * DropKey Pro v10.0.0 — Core Vault, Crypto, Master Password, Anti-Phishing, Multi-Item & BD Intelligence Engine
 * - Optional Master Password Lock (PBKDF2-310k, RAM-only chrome.storage.session) + Multi-Profile Lock Policies
 * - Multi-Item Vault: Logins, Passkeys, Cards, Identities, Secure Notes, BD Documents (NID/Passport/License), Developer Secrets (API/SSH/.env), Custom Fields & Attachments
 * - 30-Day Trash & Undo, Access/Audit Log, Per-Site Rules (always/ask/never & exact/base/regex/never), Learned Field Mappings & Multi-Step Flows
 * - Lookalike/Homoglyph/Cyrillic/Punycode Detector (paypa1.com -> blocks & warns!)
 * - Site-Constraint Password Generator (maxlength/minlength/pattern) + 4,200-word Bangla Passphrase Generator
 * - Frecency Ranking, Banglish/Bengali Fuzzy Search, Gmail +site & SimpleLogin/Addy.io Alias Generator
 */
(function (root) {
  'use strict';

  const LEGACY_VAULT_KEY = 'dropkey_vault_v3';
  const SESSION_STORAGE_KEY = 'dropkey_session_v8';
  const RAM_SESSION_KEY = 'dropkey_session_v9';
  const MASTER_META_KEY = 'dropkey_master_meta_v9';
  const LEGACY_SESSION_KEY = 'dropkey_session_v3';
  const SETTINGS_STORAGE_KEY = 'dropkey_settings_v8';
  const LEGACY_SETTINGS_KEY = 'dropkey_settings_v3';
  const DEVICE_SECRET_KEY = 'dropkey_device_secret_v8';
  const KDF_ITERATIONS = 310000;
  const PIN_KDF_ITERATIONS = 100000;
  const MIN_ITER = 10000;
  const MAX_ITER = 1000000;
  const TOMBSTONE_TTL_MS = 90 * 24 * 60 * 60 * 1000;
  const TRASH_TTL_MS = 30 * 24 * 60 * 60 * 1000;

  const DEFAULT_SETTINGS = {
    theme: 'light',
    groupedView: true,
    defaultPasswordManager: false,
    alwaysUnlocked: true,
    smartAutoFill: true,
    autofillOverlay: true,
    autoSavePrompt: true,
    passkeyIntercept: true,
    passkeyPinRequired: true,
    passkeyPinHash: '',
    passkeyPinSalt: '',
    passkeyPinLength: 4,
    passkeyTrustMinutes: 10,
    passkeyAlwaysPinHosts: ['google.com', 'github.com', 'binance.com', 'paypal.com', 'cloudflare.com'],
    passkeyNativeBypassHosts: [],
    phishingGuard: true,
    blockHttpAutofill: true,
    blockCrossOriginIframe: true,
    banglaKeyboardWarning: true,
    autoCloudSync: true,
    watchtowerAutoScan: true,
    remoteFavicons: false,
    clipboardClearSeconds: 30,
    defaultGenLength: 20,
    autoLockMinutes: 15,
    activeProfileId: 'all',
    aliasProvider: 'gmail_plus',
    aliasBaseEmail: '',
    aliasApiKey: ''
  };

  function toB64(bytes) {
    const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    let bin = '';
    for (let i = 0; i < arr.length; i += 8192) {
      bin += String.fromCharCode(...arr.subarray(i, i + 8192));
    }
    return btoa(bin);
  }

  function fromB64(str) {
    const norm = String(str || '').replace(/-/g, '+').replace(/_/g, '/').replace(/\s+/g, '');
    const pad = '='.repeat((4 - (norm.length % 4)) % 4);
    const bin = atob(norm + pad);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function toB64Url(bytes) {
    return toB64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function fromB64Url(str) { return fromB64(str); }

  function safeInitial(str) {
    const clean = String(str || '').trim();
    if (!clean) return '?';
    return clean.charAt(0).toUpperCase();
  }

  function vaultKeyForSub(sub) {
    const clean = String(sub || 'local').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
    return 'dropkey_vault_v8_' + clean;
  }

  function defaultProfiles() {
    return [
      { id: 'personal', name: 'ব্যক্তিগত (Personal)', icon: '🏠', lockMinutes: 15 },
      { id: 'work', name: 'অফিস (Work)', icon: '💼', lockMinutes: 5 }
    ];
  }

  function emptyVault(account = null) {
    return {
      schema: 'dropkey-vault-v10',
      platformCompat: ['chrome-mv3', 'brave-mv3', 'android-credential-manager-ready', 'ios-passkey-ready'],
      accountEmail: account ? account.email || '' : '',
      accountSub: account ? account.sub || '' : '',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      deletedIds: {},
      profiles: defaultProfiles(),
      folders: ['Personal', 'Work', 'Banking & MFS', 'Social', 'Developer'],
      siteRules: {},       // host -> { fillMode: 'ask'|'always'|'never', matchMode: 'base'|'exact'|'regex'|'never', pattern: '' }
      fieldMappings: {},   // host -> { userSel, passSel, submitSel, steps: [] }
      logins: [],
      passkeys: [],
      cards: [],
      identities: [],
      notes: [],
      documents: [],       // BD Document Vault: NID, Passport, Driving License
      developerItems: [],  // API Key, SSH Key, .env Secret
      trash: [],           // 30-day recycle bin
      accessLog: [],       // Audit/access log
      weeklyStats: []      // Weekly security digest snapshots
    };
  }

  function normalizeVault(v) {
    const out = v && typeof v === 'object' ? v : emptyVault();
    out.schema = 'dropkey-vault-v10';
    out.logins = Array.isArray(out.logins) ? out.logins : (Array.isArray(out.items) ? out.items : []);
    out.passkeys = Array.isArray(out.passkeys) ? out.passkeys : [];
    out.cards = Array.isArray(out.cards) ? out.cards : [];
    out.identities = Array.isArray(out.identities) ? out.identities : [];
    out.notes = Array.isArray(out.notes) ? out.notes : [];
    out.documents = Array.isArray(out.documents) ? out.documents : [];
    out.developerItems = Array.isArray(out.developerItems) ? out.developerItems : [];
    out.trash = Array.isArray(out.trash) ? out.trash : [];
    out.accessLog = Array.isArray(out.accessLog) ? out.accessLog : [];
    out.weeklyStats = Array.isArray(out.weeklyStats) ? out.weeklyStats : [];
    out.profiles = Array.isArray(out.profiles) && out.profiles.length ? out.profiles : defaultProfiles();
    out.folders = Array.isArray(out.folders) && out.folders.length ? out.folders : ['Personal', 'Work', 'Banking & MFS', 'Social', 'Developer'];
    out.siteRules = (out.siteRules && typeof out.siteRules === 'object') ? out.siteRules : {};
    out.fieldMappings = (out.fieldMappings && typeof out.fieldMappings === 'object') ? out.fieldMappings : {};
    out.deletedIds = (out.deletedIds && typeof out.deletedIds === 'object') ? out.deletedIds : {};
    purgeExpiredTrash(out);
    return out;
  }

  // ==================== TRASH (30-DAY RECYCLE BIN) & ACCESS LOG ====================
  const COLLECTION_MAP = {
    login: 'logins', passkey: 'passkeys', card: 'cards',
    identity: 'identities', note: 'notes', document: 'documents', developer: 'developerItems'
  };

  function purgeExpiredTrash(vault) {
    if (!vault || !Array.isArray(vault.trash)) return;
    const cutoff = Date.now() - TRASH_TTL_MS;
    vault.trash = vault.trash.filter(entry => Number(entry.deletedAt || 0) >= cutoff);
  }

  function moveToTrash(vault, itemType, id) {
    const colKey = COLLECTION_MAP[itemType] || 'logins';
    const arr = vault[colKey];
    if (!Array.isArray(arr)) return null;
    const idx = arr.findIndex(x => x.id === id);
    if (idx === -1) return null;
    const [removed] = arr.splice(idx, 1);
    const trashEntry = {
      trashId: crypto.randomUUID ? crypto.randomUUID() : ('tr_' + Date.now() + '_' + Math.random().toString(36).slice(2)),
      itemType,
      deletedAt: Date.now(),
      item: removed
    };
    vault.trash = vault.trash || [];
    vault.trash.unshift(trashEntry);
    vault.deletedIds = vault.deletedIds || {};
    vault.deletedIds[id] = Date.now();
    recordAccess(vault, 'trash', itemType, id, removed.name || removed.title || removed.rpId || 'Item');
    return trashEntry;
  }

  function restoreFromTrash(vault, trashId) {
    vault.trash = vault.trash || [];
    const idx = vault.trash.findIndex(x => x.trashId === trashId);
    if (idx === -1) return null;
    const [entry] = vault.trash.splice(idx, 1);
    const colKey = COLLECTION_MAP[entry.itemType] || 'logins';
    vault[colKey] = vault[colKey] || [];
    entry.item.updatedAt = Date.now();
    vault[colKey].unshift(entry.item);
    vault.deletedIds = vault.deletedIds || {};
    vault.deletedIds['trash:' + trashId] = Date.now();
    if (entry.item.id) delete vault.deletedIds[entry.item.id];
    recordAccess(vault, 'restore', entry.itemType, entry.item.id, entry.item.name || entry.item.title || 'Item');
    return entry.item;
  }

  function recordAccess(vault, action, itemType, itemId, itemName = '') {
    if (!vault) return;
    vault.accessLog = Array.isArray(vault.accessLog) ? vault.accessLog : [];
    vault.accessLog.unshift({
      action: String(action || 'view'),
      itemType: String(itemType || 'login'),
      itemId: String(itemId || ''),
      itemName: String(itemName || '').slice(0, 80),
      ts: Date.now()
    });
    if (vault.accessLog.length > 300) vault.accessLog = vault.accessLog.slice(0, 300);
  }

  // ==================== DEVICE SECRET, PBKDF2 PIN, MASTER PASSWORD ====================
  async function getOrCreateDeviceSecret() {
    const res = await chrome.storage.local.get(DEVICE_SECRET_KEY);
    if (res[DEVICE_SECRET_KEY] && typeof res[DEVICE_SECRET_KEY] === 'string') return res[DEVICE_SECRET_KEY];
    const secret = toB64Url(crypto.getRandomValues(new Uint8Array(32)));
    await chrome.storage.local.set({ [DEVICE_SECRET_KEY]: secret });
    return secret;
  }

  async function hashPin(pin, saltB64) {
    const saltStr = saltB64 || toB64(crypto.getRandomValues(new Uint8Array(16)));
    const saltBytes = fromB64(saltStr);
    const keyMat = await crypto.subtle.importKey('raw', new TextEncoder().encode('dropkey-pin-v9::' + String(pin || '')), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: saltBytes, iterations: PIN_KDF_ITERATIONS, hash: 'SHA-256' }, keyMat, 256);
    return { hash: `pbkdf2:${PIN_KDF_ITERATIONS}:${toB64(new Uint8Array(bits))}`, salt: saltStr };
  }

  async function legacySha256Pin(pin, saltB64) {
    const data = new TextEncoder().encode(saltB64 + '::dropkey-pin-v8::' + String(pin || ''));
    return toB64(new Uint8Array(await crypto.subtle.digest('SHA-256', data)));
  }

  function timingSafeEqual(a, b) {
    const sa = String(a || ''), sb = String(b || '');
    if (sa.length !== sb.length) return false;
    let diff = 0;
    for (let i = 0; i < sa.length; i++) diff |= sa.charCodeAt(i) ^ sb.charCodeAt(i);
    return diff === 0;
  }

  async function verifyPasskeyPin(inputPin) {
    const settings = await getSettings();
    if (!settings.passkeyPinRequired) return true;
    const expectedHash = settings.passkeyPinHash, expectedSalt = settings.passkeyPinSalt;
    if (!expectedHash || !expectedSalt) return timingSafeEqual(String(inputPin || ''), '3596');
    if (expectedHash.startsWith('pbkdf2:')) {
      const { hash } = await hashPin(inputPin, expectedSalt);
      return timingSafeEqual(hash, expectedHash);
    }
    const legacy = await legacySha256Pin(inputPin, expectedSalt);
    if (timingSafeEqual(legacy, expectedHash)) {
      const upgraded = await hashPin(inputPin);
      await saveSettings({ passkeyPinHash: upgraded.hash, passkeyPinSalt: upgraded.salt, passkeyPinLength: String(inputPin || '').length || 4 });
      return true;
    }
    return false;
  }

  async function setPasskeyPin(newPin) {
    const clean = String(newPin || '').trim();
    if (clean.length < 4 || clean.length > 12) throw new Error('PIN ৪ থেকে ১২ অক্ষরের মধ্যে হতে হবে');
    const { hash, salt } = await hashPin(clean);
    return saveSettings({ passkeyPinHash: hash, passkeyPinSalt: salt, passkeyPinLength: clean.length, passkeyPinRequired: true });
  }

  async function deriveKey(secret, salt, iterations = KDF_ITERATIONS) {
    const safeIter = Math.max(MIN_ITER, Math.min(MAX_ITER, Number(iterations) || KDF_ITERATIONS));
    const keyMaterial = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: safeIter, hash: 'SHA-256' }, keyMaterial, { name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
  }

  async function deriveAccountSalt(accountSub) {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('dropkey-pro-v3-account-salt::' + String(accountSub || 'local')));
    return new Uint8Array(digest).slice(0, 16);
  }

  async function deriveAccountKey(accountSub, isLocal = false) {
    if (isLocal) {
      const devSecret = await getOrCreateDeviceSecret();
      const salt = await deriveAccountSalt('local::' + accountSub);
      const key = await deriveKey('DropKeyLocal::v8::' + devSecret + '::' + accountSub, salt, 150000);
      return { key, salt };
    }
    const salt = await deriveAccountSalt(accountSub);
    const key = await deriveKey('DropKeyPro::v3::' + String(accountSub) + '::685192227575', salt, 150000);
    return { key, salt };
  }

  async function deriveLegacyV3Key(accountSub) {
    const salt = await deriveAccountSalt(accountSub || 'local');
    return deriveKey('DropKeyPro::v3::' + String(accountSub || 'local') + '::685192227575', salt, 150000);
  }

  async function encryptJSON(obj, key, salt, iterations = KDF_ITERATIONS) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(obj)));
    return { v: 10, alg: 'AES-256-GCM', kdf: 'PBKDF2-SHA256', iter: iterations, salt: toB64(salt), iv: toB64(iv), data: toB64(ciphertext) };
  }

  async function decryptJSON(envelope, key) {
    const plaintext = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(envelope.iv) }, key, fromB64(envelope.data));
    return JSON.parse(new TextDecoder().decode(plaintext));
  }

  async function getSettingsUnsafe() {
    const res = await chrome.storage.local.get([SETTINGS_STORAGE_KEY, LEGACY_SETTINGS_KEY]);
    const raw = res[SETTINGS_STORAGE_KEY] || res[LEGACY_SETTINGS_KEY] || {};
    const merged = { ...DEFAULT_SETTINGS, ...raw };
    if (!merged.passkeyPinHash) {
      const initialPin = raw.passkeyPin ? String(raw.passkeyPin) : '3596';
      const { hash, salt } = await hashPin(initialPin);
      merged.passkeyPinHash = hash;
      merged.passkeyPinSalt = salt;
      merged.passkeyPinLength = initialPin.length || 4;
      delete merged.passkeyPin;
      await chrome.storage.local.set({ [SETTINGS_STORAGE_KEY]: merged });
    }
    if (!merged.passkeyPinLength) merged.passkeyPinLength = 4;
    if (!merged.smartAutoFillV101Migrated) {
      merged.smartAutoFill = true;
      merged.smartAutoFillV101Migrated = true;
      await chrome.storage.local.set({ [SETTINGS_STORAGE_KEY]: merged });
    }
    return merged;
  }

  async function getSettings() {
    if (typeof navigator !== 'undefined' && navigator.locks && navigator.locks.request) {
      return navigator.locks.request('dropkey-settings-lock', getSettingsUnsafe);
    }
    return getSettingsUnsafe();
  }

  async function saveSettings(partial) {
    const run = async () => {
      const clean = { ...partial };
      delete clean.passkeyPin;
      const next = { ...(await getSettingsUnsafe()), ...clean };
      await chrome.storage.local.set({ [SETTINGS_STORAGE_KEY]: next });
      return next;
    };
    if (typeof navigator !== 'undefined' && navigator.locks && navigator.locks.request) {
      return navigator.locks.request('dropkey-settings-lock', run);
    }
    return run();
  }

  async function getMasterMeta() {
    const res = await chrome.storage.local.get(MASTER_META_KEY);
    return res[MASTER_META_KEY] || { enabled: false };
  }

  async function setRamSession(key, salt, account, storageKeyOverride = null) {
    const raw = await crypto.subtle.exportKey('raw', key);
    const sub = (account && account.sub) || 'local-default';
    if (chrome.storage && chrome.storage.session) {
      await chrome.storage.session.set({
        [RAM_SESSION_KEY]: {
          k: toB64(raw), s: toB64(salt), sub,
          storageKey: storageKeyOverride || vaultKeyForSub(sub),
          account: account || null, signedInAt: Date.now(), masterLockedMode: true
        }
      });
    }
    try { chrome.runtime.sendMessage({ t: 'refresh_badge' }).catch(() => {}); } catch (_) {}
  }

  async function enableMasterPassword(masterPassword, currentSession = null, autoLockMinutes = 15) {
    const pw = String(masterPassword || '');
    if (pw.length < 8) throw new Error('মাস্টার পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে');
    const sess = currentSession || (await getSession());
    if (!sess) throw new Error('সক্রিয় ভল্ট সেশন পাওয়া যায়নি');
    const vault = await loadVault(sess.key, sess.storageKey);
    const mpSalt = crypto.getRandomValues(new Uint8Array(16));
    const mpKey = await deriveKey(pw, mpSalt, KDF_ITERATIONS);
    await saveVault(vault, mpKey, mpSalt, sess.storageKey);
    await chrome.storage.local.set({
      [MASTER_META_KEY]: {
        enabled: true, salt: toB64(mpSalt), iter: KDF_ITERATIONS,
        sub: sess.sub, storageKey: sess.storageKey, account: sess.account || null,
        autoLockMinutes: Math.max(1, Number(autoLockMinutes) || 15), enabledAt: Date.now()
      }
    });
    await chrome.storage.local.remove([SESSION_STORAGE_KEY, LEGACY_SESSION_KEY]);
    await saveSettings({ alwaysUnlocked: false, autoLockMinutes: Math.max(1, Number(autoLockMinutes) || 15) });
    await setRamSession(mpKey, mpSalt, sess.account, sess.storageKey);
    try { if (chrome.alarms && chrome.alarms.create) chrome.alarms.create('dropkey_autolock', { delayInMinutes: Math.max(1, Number(autoLockMinutes) || 15) }); } catch (_) {}
    return { ok: true };
  }

  async function unlockWithMasterPassword(masterPassword) {
    const meta = await getMasterMeta();
    if (!meta || !meta.enabled || !meta.salt) throw new Error('মাস্টার পাসওয়ার্ড চালু নেই');
    const guardKey = 'dk_mp_guard_v1';
    const gObj = await chrome.storage.local.get(guardKey);
    const guard = gObj[guardKey] || { fails: 0, until: 0 };
    if (guard.until && Date.now() < guard.until) {
      const waitSec = Math.ceil((guard.until - Date.now()) / 1000);
      throw new Error(`অনেকবার ভুল মাস্টার পাসওয়ার্ড — ${waitSec} সেকেন্ড পরে চেষ্টা করুন`);
    }
    const mpSalt = fromB64(meta.salt);
    const mpKey = await deriveKey(String(masterPassword || ''), mpSalt, meta.iter || KDF_ITERATIONS);
    let vault;
    try {
      vault = await loadVault(mpKey, meta.storageKey);
    } catch (err) {
      const fails = (guard.fails || 0) + 1;
      const until = fails >= 5 ? Date.now() + 60000 : 0;
      await chrome.storage.local.set({ [guardKey]: { fails: fails >= 5 ? 0 : fails, until } });
      throw err;
    }
    await chrome.storage.local.remove(guardKey);
    await setRamSession(mpKey, mpSalt, meta.account, meta.storageKey);
    try { if (chrome.alarms && chrome.alarms.create) chrome.alarms.create('dropkey_autolock', { delayInMinutes: Math.max(1, Number(meta.autoLockMinutes) || 15) }); } catch (_) {}
    return { vault, key: mpKey, salt: mpSalt, storageKey: meta.storageKey, account: meta.account };
  }

  async function lockVaultNow() {
    if (chrome.storage && chrome.storage.session) await chrome.storage.session.remove([RAM_SESSION_KEY]);
    try { chrome.runtime.sendMessage({ t: 'refresh_badge' }).catch(() => {}); } catch (_) {}
  }

  async function setPersistentSession(key, salt, account) {
    const mpMeta = await getMasterMeta();
    if (mpMeta && mpMeta.enabled) return setRamSession(key, salt, account);
    const raw = await crypto.subtle.exportKey('raw', key);
    const sub = (account && account.sub) || 'local-default';
    await chrome.storage.local.set({
      [SESSION_STORAGE_KEY]: { k: toB64(raw), s: toB64(salt), sub, storageKey: vaultKeyForSub(sub), account: account || null, signedInAt: Date.now() }
    });
    try { chrome.runtime.sendMessage({ t: 'refresh_badge' }).catch(() => {}); } catch (_) {}
  }

  async function getSession() {
    const mpMeta = await getMasterMeta();
    if (mpMeta && mpMeta.enabled) {
      if (!chrome.storage || !chrome.storage.session) return null;
      const ram = await chrome.storage.session.get(RAM_SESSION_KEY);
      const s = ram[RAM_SESSION_KEY];
      if (!s || !s.k || !s.s) return null;
      try {
        const key = await crypto.subtle.importKey('raw', fromB64(s.k), 'AES-GCM', true, ['encrypt', 'decrypt']);
        return { key, salt: fromB64(s.s), sub: s.sub || mpMeta.sub || 'local-default', storageKey: s.storageKey || mpMeta.storageKey, account: s.account || mpMeta.account || null, signedInAt: s.signedInAt || Date.now(), masterLockedMode: true, masterProtected: true };
      } catch (_) { return null; }
    }
    const res = await chrome.storage.local.get([SESSION_STORAGE_KEY, LEGACY_SESSION_KEY]);
    let s = res[SESSION_STORAGE_KEY];
    if (!s && res[LEGACY_SESSION_KEY]) {
      const old = res[LEGACY_SESSION_KEY];
      const sub = (old.account && old.account.sub) || 'local-default';
      s = { ...old, sub, storageKey: vaultKeyForSub(sub) };
      await chrome.storage.local.set({ [SESSION_STORAGE_KEY]: s });
    }
    if (!s || !s.k || !s.s) return null;
    try {
      const key = await crypto.subtle.importKey('raw', fromB64(s.k), 'AES-GCM', true, ['encrypt', 'decrypt']);
      const sub = s.sub || (s.account && s.account.sub) || 'local-default';
      return { key, salt: fromB64(s.s), sub, storageKey: s.storageKey || vaultKeyForSub(sub), account: s.account || null, signedInAt: s.signedInAt || Date.now() };
    } catch (_) { return null; }
  }

  async function clearSession() {
    await chrome.storage.local.remove([SESSION_STORAGE_KEY, LEGACY_SESSION_KEY, MASTER_META_KEY]);
    if (chrome.storage && chrome.storage.session) await chrome.storage.session.remove([RAM_SESSION_KEY]);
  }

  function mergeTwoVaults(baseVault, incomingVault) {
    const out = normalizeVault(baseVault);
    const inc = normalizeVault(incomingVault);
    for (const col of ['logins', 'passkeys', 'cards', 'identities', 'notes', 'documents', 'developerItems']) {
      const ids = new Set(out[col].map(x => x.id));
      for (const it of inc[col]) {
        if (!ids.has(it.id)) { out[col].push(it); ids.add(it.id); }
      }
    }
    return out;
  }

  async function initAccountVault(account, opts = {}) {
    const isLocal = !account || account.provider === 'local';
    const sub = (account && account.sub) || 'local-default';
    const storageKey = vaultKeyForSub(sub);
    const mpMeta = await getMasterMeta();
    if (mpMeta && mpMeta.enabled && mpMeta.storageKey === storageKey) {
      const sess = await getSession();
      if (sess) {
        const vault = await loadVault(sess.key, sess.storageKey);
        return { vault, key: sess.key, salt: sess.salt, storageKey: sess.storageKey };
      }
      throw new Error('MASTER_LOCKED');
    }
    const { key, salt } = await deriveAccountKey(sub, isLocal);
    const res = await chrome.storage.local.get([storageKey, LEGACY_VAULT_KEY]);
    let vault = null;
    if (res[storageKey]) {
      vault = normalizeVault(await decryptJSON(res[storageKey], key));
    } else if (res[LEGACY_VAULT_KEY]) {
      try { vault = normalizeVault(await decryptJSON(res[LEGACY_VAULT_KEY], key)); } catch (_) {
        if (isLocal) {
          try { vault = normalizeVault(await decryptJSON(res[LEGACY_VAULT_KEY], await deriveLegacyV3Key(sub))); }
          catch (__) {
            try { vault = normalizeVault(await decryptJSON(res[LEGACY_VAULT_KEY], await deriveLegacyV3Key('local'))); }
            catch (___) { vault = emptyVault(account); }
          }
        } else vault = emptyVault(account);
      }
    } else vault = emptyVault(account);

    if (opts.migrateFromVault) vault = mergeTwoVaults(vault, opts.migrateFromVault);
    vault.accountEmail = (account && account.email) || vault.accountEmail || '';
    vault.accountSub = sub;
    await saveVault(vault, key, salt, storageKey);
    await setPersistentSession(key, salt, account);
    return { vault, key, salt, storageKey };
  }

  async function loadVault(key, storageKeyOverride = null) {
    let activeKey = key, storageKey = storageKeyOverride;
    if (!activeKey || !storageKey) {
      const mpMeta = await getMasterMeta();
      const sess = await getSession();
      if (!sess && mpMeta && mpMeta.enabled) throw new Error('MASTER_LOCKED');
      if (!activeKey) activeKey = sess ? sess.key : null;
      if (!storageKey) storageKey = sess ? sess.storageKey : LEGACY_VAULT_KEY;
    }
    if (!activeKey) throw new Error('MASTER_LOCKED');
    const res = await chrome.storage.local.get([storageKey, LEGACY_VAULT_KEY]);
    const envelope = res[storageKey] || res[LEGACY_VAULT_KEY];
    if (!envelope) return emptyVault();
    return normalizeVault(await decryptJSON(envelope, activeKey));
  }

  function pruneTombstones(vault) {
    if (!vault || !vault.deletedIds || typeof vault.deletedIds !== 'object') return;
    const cutoff = Date.now() - TOMBSTONE_TTL_MS;
    for (const [id, ts] of Object.entries(vault.deletedIds)) {
      if (Number(ts) < cutoff) delete vault.deletedIds[id];
    }
  }

  async function saveVault(vault, key, salt, storageKeyOverride = null) {
    let storageKey = storageKeyOverride;
    if (!storageKey) {
      const sess = await getSession();
      storageKey = sess ? sess.storageKey : vaultKeyForSub(vault.accountSub || 'local-default');
    }
    pruneTombstones(vault);
    purgeExpiredTrash(vault);
    vault.updatedAt = Date.now();
    const mpMeta = await getMasterMeta();
    const iter = (mpMeta && mpMeta.enabled && mpMeta.storageKey === storageKey) ? (mpMeta.iter || KDF_ITERATIONS) : 150000;
    const envelope = await encryptJSON(vault, key, salt, iter);
    await chrome.storage.local.set({ [storageKey]: envelope });
    return envelope;
  }

  async function mutateVault(session, mutatorFn) {
    const run = async () => {
      const vault = await loadVault(session.key, session.storageKey);
      const result = await mutatorFn(vault);
      await saveVault(vault, session.key, session.salt, session.storageKey);
      return { vault, result };
    };
    if (typeof navigator !== 'undefined' && navigator.locks && navigator.locks.request) {
      return navigator.locks.request('dropkey-vault-write-' + (session.storageKey || 'default'), run);
    }
    return run();
  }

  async function exportEncryptedBackup(vault, exportPassword) {
    if (String(exportPassword || '').length < 10) throw new Error('ব্যাকআপ পাসওয়ার্ড কমপক্ষে ১০ অক্ষরের হতে হবে');
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const key = await deriveKey(exportPassword, salt, KDF_ITERATIONS);
    const env = await encryptJSON(vault, key, salt, KDF_ITERATIONS);
    return {
      format: 'dropkey-encrypted-backup', version: 10, mobileReady: true,
      exportedAt: new Date().toISOString(),
      counts: {
        logins: (vault.logins || []).length, passkeys: (vault.passkeys || []).length,
        cards: (vault.cards || []).length, identities: (vault.identities || []).length,
        notes: (vault.notes || []).length, documents: (vault.documents || []).length,
        developerItems: (vault.developerItems || []).length
      },
      envelope: env
    };
  }

  async function decryptEncryptedBackup(backupObj, password) {
    const env = backupObj.envelope || backupObj;
    if (!env || !env.salt || !env.iv || !env.data) throw new Error('অবৈধ DropKey ব্যাকআপ ফাইল');
    const iter = Number(env.iter) || KDF_ITERATIONS;
    if (iter < MIN_ITER || iter > MAX_ITER) throw new Error('অবৈধ KDF iteration সংখ্যা (নিরাপত্তা সুরক্ষা)');
    const key = await deriveKey(password, fromB64(env.salt), iter);
    return normalizeVault(await decryptJSON(env, key));
  }

  // ==================== TOTP ====================
  function parseTotpInput(input) {
    if (!input) return null;
    const trimmed = String(input).trim();
    if (trimmed.toLowerCase().startsWith('otpauth://')) {
      try {
        const u = new URL(trimmed);
        return {
          secret: (u.searchParams.get('secret') || '').replace(/\s+/g, '').toUpperCase(),
          digits: parseInt(u.searchParams.get('digits') || '6', 10) || 6,
          period: parseInt(u.searchParams.get('period') || '30', 10) || 30,
          algorithm: (u.searchParams.get('algorithm') || 'SHA1').toUpperCase()
        };
      } catch (_) {}
    }
    return { secret: trimmed.replace(/\s+/g, '').toUpperCase(), digits: 6, period: 30, algorithm: 'SHA1' };
  }

  async function generateTotp(secretOrUri, nowMs = Date.now()) {
    const cfg = parseTotpInput(secretOrUri);
    if (!cfg || !cfg.secret) return null;
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
    const clean = cfg.secret.replace(/[^A-Z2-7]/g, '');
    if (!clean) return null;
    let bits = '';
    for (const ch of clean) { const idx = alphabet.indexOf(ch); if (idx >= 0) bits += idx.toString(2).padStart(5, '0'); }
    const keyBytes = new Uint8Array(Math.floor(bits.length / 8));
    for (let i = 0; i < keyBytes.length; i++) keyBytes[i] = parseInt(bits.slice(i * 8, i * 8 + 8), 2);
    const hashName = cfg.algorithm === 'SHA256' ? 'SHA-256' : cfg.algorithm === 'SHA512' ? 'SHA-512' : 'SHA-1';
    const hmacKey = await crypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: hashName }, false, ['sign']);
    const period = cfg.period || 30;
    const counter = Math.floor(nowMs / 1000 / period);
    const buf = new ArrayBuffer(8);
    const dv = new DataView(buf);
    dv.setUint32(0, Math.floor(counter / 0x100000000));
    dv.setUint32(4, counter >>> 0);
    const sig = new Uint8Array(await crypto.subtle.sign('HMAC', hmacKey, buf));
    const offset = sig[sig.length - 1] & 0x0f;
    const binary = ((sig[offset] & 0x7f) << 24) | ((sig[offset + 1] & 0xff) << 16) | ((sig[offset + 2] & 0xff) << 8) | (sig[offset + 3] & 0xff);
    const code = String(binary % Math.pow(10, cfg.digits || 6)).padStart(cfg.digits || 6, '0');
    return { code, remaining: period - (Math.floor(nowMs / 1000) % period), period };
  }

  // ==================== DOMAIN, PSL, PER-SITE RULES & PHISHING HOMOGLYPH GUARD ====================
  function extractHost(urlStr) {
    if (!urlStr) return '';
    const trimmed = String(urlStr).trim();
    if (/^android(app)?:\/\//i.test(trimmed)) {
      const m = trimmed.match(/@([^/]+)/);
      return m ? 'android://' + m[1].toLowerCase() : trimmed.toLowerCase();
    }
    try {
      const u = new URL(/^[a-zA-Z][a-zA-Z\d+\-.]*:\/\//.test(trimmed) ? trimmed : 'https://' + trimmed);
      return u.hostname.toLowerCase().replace(/^www\./, '');
    } catch (_) {
      return trimmed.toLowerCase().replace(/^www\./, '').split('/')[0];
    }
  }

  function isPublicSuffix(host) {
    if (root.DropKeyPSL && root.DropKeyPSL.isPublicSuffix) return root.DropKeyPSL.isPublicSuffix(host);
    const h = String(host || '').toLowerCase().replace(/^\.+|\.+$/g, '');
    return !h || (h.split('.').filter(Boolean).length <= 1 && h !== 'localhost');
  }

  function getBaseDomain(host) {
    if (root.DropKeyPSL && root.DropKeyPSL.getRegistrableDomain) return root.DropKeyPSL.getRegistrableDomain(host);
    const clean = String(host || '').toLowerCase().replace(/^\.+|\.+$/g, '');
    const parts = clean.split('.').filter(Boolean);
    return parts.length <= 2 ? clean : parts.slice(-2).join('.');
  }

  function schemeCompatible(savedUrl, targetUrl) {
    if (!targetUrl) return true;
    const tStr = String(targetUrl).trim();
    if (!/^https?:\/\//i.test(tStr)) return true;
    try {
      const tu = new URL(tStr);
      if (tu.hostname === 'localhost' || tu.hostname === '127.0.0.1' || tu.protocol === 'https:') return true;
      return /^http:\/\//i.test(String(savedUrl || '').trim());
    } catch (_) { return false; }
  }

  function domainsMatch(urlA, urlB) {
    const a = extractHost(urlA), b = extractHost(urlB);
    if (!a || !b) return false;
    if (a === b) return true;
    if (a.startsWith('android') || b.startsWith('android')) return false;
    if (isPublicSuffix(a) || isPublicSuffix(b)) return false;
    const baseA = getBaseDomain(a), baseB = getBaseDomain(b);
    if (!baseA || !baseB || isPublicSuffix(baseA) || isPublicSuffix(baseB)) return false;
    return baseA === baseB;
  }

  function loginMatchesHost(login, targetHost, targetUrl = '', siteRules = null) {
    if (!login || !targetHost) return false;
    const normHost = extractHost(targetHost);
    const rule = (siteRules && (siteRules[normHost] || siteRules[getBaseDomain(normHost)])) || null;
    if (rule && (rule.fillMode === 'never' || rule.matchMode === 'never')) return false;
    const matchMode = login.matchMode || (rule && rule.matchMode) || 'base';
    if (matchMode === 'never') return false;

    const uris = [];
    if (login.url) uris.push(login.url);
    if (Array.isArray(login.uris)) uris.push(...login.uris);

    const rulePattern = (rule && rule.matchMode === 'regex' && rule.pattern) ? String(rule.pattern).trim() : '';
    if (matchMode === 'regex' && rulePattern) {
      try {
        if (!new RegExp(rulePattern, 'i').test(targetUrl || normHost)) return false;
      } catch (_) { return false; }
    }

    return uris.some(u => {
      if (!schemeCompatible(u, targetUrl)) return false;
      if (matchMode === 'exact') return extractHost(u) === normHost;
      if (matchMode === 'regex') {
        if (rulePattern) return domainsMatch(u, normHost);
        try { return new RegExp(login.matchPattern || u, 'i').test(targetUrl || normHost); } catch (_) { return false; }
      }
      return domainsMatch(u, normHost);
    });
  }

  // Skeleton normalizer for confusable / homoglyph detection (paypa1.com -> paypal, g00gle -> google)
  function homoglyphSkeleton(label) {
    return String(label || '').toLowerCase()
      .replace(/rn/g, 'm').replace(/vv/g, 'w').replace(/cl/g, 'd')
      .replace(/[0οо]/g, 'o').replace(/[1ilІ|!]/g, 'l')
      .replace(/[3е]/g, 'e').replace(/[4а@]/g, 'a')
      .replace(/[5ѕ$]/g, 's').replace(/[6]/g, 'g').replace(/[7]/g, 't')
      .replace(/[8]/g, 'b').replace(/[с]/g, 'c').replace(/[р]/g, 'p')
      .replace(/[х]/g, 'x').replace(/[у]/g, 'y').replace(/[к]/g, 'k');
  }

  function levenshtein(a, b) {
    if (a === b) return 0;
    if (!a.length) return b.length;
    if (!b.length) return a.length;
    const dp = Array.from({ length: a.length + 1 }, (_, i) => [i]);
    for (let j = 1; j <= b.length; j++) dp[0][j] = j;
    for (let i = 1; i <= a.length; i++) {
      for (let j = 1; j <= b.length; j++) {
        dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      }
    }
    return dp[a.length][b.length];
  }

  function detectPhishingLookalike(currentUrlOrHost, vaultLogins = []) {
    const host = extractHost(currentUrlOrHost);
    if (!host || host === 'localhost' || /^\d+\.\d+\.\d+\.\d+$/.test(host)) return { suspicious: false };
    const base = getBaseDomain(host);
    // 1. Punycode or non-ASCII Cyrillic/Greek homoglyph characters
    if (host.includes('xn--')) {
      return { suspicious: true, reason: 'Punycode (IDN) সন্দেহজনক ডোমেইন শনাক্ত হয়েছে!', matchedDomain: host };
    }
    if (/[\u0400-\u04FF\u0370-\u03FF]/.test(host)) {
      return { suspicious: true, reason: 'সিরিলিক/গ্রিক নকল অক্ষর (Homoglyph) শনাক্ত হয়েছে!', matchedDomain: host };
    }

    const curLabel = base.split('.')[0];
    const curSkel = homoglyphSkeleton(curLabel);
    if (curLabel.length < 4) return { suspicious: false };

    const savedBases = new Set();
    for (const lg of vaultLogins || []) {
      const h = extractHost(lg.url || '');
      if (h && !h.startsWith('android')) savedBases.add(getBaseDomain(h));
    }
    // Also protect top high-value brands even if not yet saved
    for (const brand of ['google.com', 'paypal.com', 'facebook.com', 'github.com', 'microsoft.com', 'apple.com', 'binance.com', 'bkash.com', 'nagad.com.bd']) {
      savedBases.add(brand);
    }

    if (savedBases.has(base)) return { suspicious: false };

    for (const saved of savedBases) {
      const savedLabel = saved.split('.')[0];
      if (savedLabel.length < 4) continue;
      const savedSkel = homoglyphSkeleton(savedLabel);
      // Only allow legitimate regional/official ccTLDs for same brand label; flag risky TLDs (.xyz, .top, .click, .vip, etc.)
      const curTld = base.slice(curLabel.length + 1);
      const SAFE_REGIONAL_TLDS = /^(?:co\.uk|com\.bd|co\.in|co\.jp|com\.au|co\.nz|co\.za|com\.br|com\.sg|com\.my|com\.ph|com\.pk|com\.tr|de|fr|es|it|nl|be|ch|se|no|dk|fi|pl|ca|us|eu|ie|pt|at|mx|ar|cl|co\.id|co\.th|com\.vn|com\.tw|com\.hk|co\.kr|org|net)$/;
      if (curLabel === savedLabel && SAFE_REGIONAL_TLDS.test(curTld)) continue;
      if (curLabel === savedLabel && base !== saved) {
        return { suspicious: true, reason: `সন্দেহজনক ডোমেইন TLD! এটি "${saved}"-এর নকল হতে পারে`, matchedDomain: saved };
      }
      // Exact skeleton match (e.g. paypa1.com -> paypal, g00gle.com -> google)
      if (curSkel === savedSkel && base !== saved) {
        return { suspicious: true, reason: `নকল (Lookalike) ডোমেইন! এটি "${saved}"-এর মতো দেখতে`, matchedDomain: saved };
      }
      // Strict 1-char edit distance ONLY when length >= 7 and sharing prefix (avoids stream/steam, apply/apple, stack/slack)
      if (savedLabel.length >= 7 && Math.abs(curLabel.length - savedLabel.length) <= 1 && curLabel.slice(0, 2) === savedLabel.slice(0, 2)) {
        if (levenshtein(curLabel, savedLabel) === 1 || levenshtein(curSkel, savedSkel) === 1) {
          return { suspicious: true, reason: `ফিশিং সতর্কতা: "${host}" ডোমেইনটি "${saved}"-এর নকল হতে পারে`, matchedDomain: saved };
        }
      }
    }
    return { suspicious: false };
  }

  // ==================== FRECENCY & FUZZY SEARCH (BANGLA + BANGLISH) ====================
  function computeFrecency(item, pageEmailHint = '') {
    const uses = Number(item.useCount) || 0;
    const last = Number(item.lastUsedAt || item.updatedAt || item.createdAt) || 0;
    const ageDays = Math.max(0, (Date.now() - last) / (24 * 3600 * 1000));
    const recencyWeight = ageDays < 1 ? 4 : ageDays < 7 ? 3 : ageDays < 30 ? 2 : 1;
    let score = uses * 10 * recencyWeight + (item.favorite ? 25 : 0) + Math.max(0, 30 - ageDays) * 0.5;
    if (pageEmailHint && item.user && item.user.toLowerCase() === pageEmailHint.toLowerCase()) score += 100000;
    return Math.round(score * 10) / 10;
  }

  function fuzzyMatchItem(item, query) {
    const q = String(query || '').trim().toLowerCase();
    if (!q) return true;
    const hay = [
      item.name, item.title, item.url, item.user, item.note, item.content,
      item.folder, item.rpId, item.userName, item.holderName, item.docType, item.service,
      ...(Array.isArray(item.tags) ? item.tags : [])
    ].filter(Boolean).join(' ').toLowerCase();

    if (hay.includes(q)) return true;
    const expanded = (root.DropKeyDirectories && root.DropKeyDirectories.expandFuzzyQuery)
      ? root.DropKeyDirectories.expandFuzzyQuery(q)
      : q.split(/\s+/);
    return expanded.some(tok => tok.length >= 2 && hay.includes(tok));
  }

  // ==================== EMAIL ALIAS GENERATOR ====================
  function generateEmailAlias(baseEmail, siteUrlOrName = '', provider = 'gmail_plus') {
    const email = String(baseEmail || '').trim();
    const host = extractHost(siteUrlOrName) || String(siteUrlOrName || 'site').toLowerCase();
    const slug = host.replace(/\.[a-z]{2,}$/i, '').replace(/[^a-z0-9]/g, '').slice(0, 18) || 'site';
    const rand = toB64Url(crypto.getRandomValues(new Uint8Array(3))).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 4);

    if (provider === 'simplelogin') return `${slug}.${rand}@aleeas.com`;
    if (provider === 'addy') return `${slug}.${rand}@anonaddy.me`;
    if (email && email.includes('@')) {
      const [local, domain] = email.split('@');
      const cleanLocal = local.split('+')[0];
      return `${cleanLocal}+${slug}@${domain}`;
    }
    return `dropkey+${slug}.${rand}@gmail.com`;
  }

  function getFaviconUrl(urlOrHost, allowRemote = false) {
    if (!allowRemote) return '';
    const host = extractHost(urlOrHost);
    if (!host || host.startsWith('android') || host === 'localhost') return '';
    return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=64`;
  }

  function detectCategory(urlOrHost, name) {
    const hay = (String(urlOrHost || '') + ' ' + String(name || '')).toLowerCase();
    if (/(google\.com|gmail\.com|youtube\.com|googleusercontent|accounts\.google|android\.gm)/.test(hay)) return { id: 'google', label: 'Google', icon: '🔵', order: 1, domain: 'google.com' };
    if (/(facebook\.com|fb\.com|messenger\.com|instagram\.com|threads\.net|whatsapp\.com|meta\.com)/.test(hay)) return { id: 'meta', label: 'Facebook & Meta', icon: '🔷', order: 2, domain: 'facebook.com' };
    if (/(github\.com|gitlab\.com|bitbucket|vercel|netlify|cloudflare|heroku|render\.com|openai|chatgpt|claude|anthropic|cursor|replit|npmjs|docker|aws\.amazon|azure|digitalocean|firebase|supabase)/.test(hay)) return { id: 'dev', label: 'Developer & AI', icon: '⚡', order: 3, domain: 'github.com' };
    if (/(twitter\.com|x\.com|tiktok\.com|linkedin\.com|reddit\.com|discord\.com|telegram|snapchat|pinterest|quora)/.test(hay)) return { id: 'social', label: 'Social Media', icon: '💬', order: 4, domain: 'x.com' };
    if (/(microsoft\.com|live\.com|outlook\.com|office\.com|apple\.com|icloud\.com|yahoo\.com|proton\.me|zoho|notion\.so|figma\.com|canva\.com|slack\.com|zoom\.us|dropbox)/.test(hay)) return { id: 'work', label: 'Work & Cloud', icon: '☁️', order: 5, domain: 'microsoft.com' };
    if (/(bkash|nagad|rocket|upay|paypal|stripe|payoneer|wise\.com|binance|coinbase|bank|bracbank|citybank|dutchbangla|ebl|sslcommerz|visa|mastercard)/.test(hay)) return { id: 'finance', label: 'Finance & Banking', icon: '💳', order: 6, domain: 'paypal.com' };
    if (/(daraz|amazon|aliexpress|ebay|shopify|flipkart|chaldal|rokomari|evaly|pickaboo|startech|ryans|othoba|walmart)/.test(hay)) return { id: 'shopping', label: 'Shopping', icon: '🛍️', order: 7, domain: 'amazon.com' };
    if (/(netflix|spotify|hoichoi|chorki|bongo|twitch|steam|epicgames|riotgames|roblox|crunchyroll|primevideo)/.test(hay)) return { id: 'entertainment', label: 'Entertainment & Gaming', icon: '🎮', order: 8, domain: 'netflix.com' };
    return { id: 'other', label: 'Other Accounts', icon: '🌐', order: 9, domain: '' };
  }

  function randomInt(max) {
    if (max <= 1) return 0;
    const limit = Math.floor(0x100000000 / max) * max;
    const buf = new Uint32Array(1);
    while (true) {
      crypto.getRandomValues(buf);
      if (buf[0] < limit) return buf[0] % max;
    }
  }

  const WORDS = [
    'acorn','agate','alder','alibi','almond','alpine','amber','amethyst','anchor','anise','anthem','anvil','apricot','aqua','arbor','archer',
    'arctic','argon','armada','aroma','arrow','aspen','aster','atlas','atoll','aurora','autumn','avocado','awning','axis','azalea','azure',
    'badger','bamboo','banjo','banyan','barley','barrel','basalt','basil','beacon','beaver','beech','beetle','belfry','beryl','birch','bison',
    'blazer','blossom','bluejay','bobcat','bonsai','boulder','bramble','breeze','bridge','bronze','brook','buckeye','cactus','cairn','calico','camber',
    'canary','candle','canopy','canyon','caper','caribou','carob','cascade','cashew','cassia','castle','catnip','cavern','cedar','celery','chalet',
    'chalk','chamois','chapel','cherry','chisel','cider','cinder','cipher','citron','citrus','claret','clover','cobalt','cobble','cocoa','comet',
    'compass','condor','conifer','copper','coral','cornet','cosmos','cotton','cougar','cradle','crane','crater','creek','cricket','crimson','crocus',
    'crystal','cumin','curlew','currant','cypress','dahlia','damson','dapper','darter','deluge','denim','desert','diadem','dinghy','diode','dolphin',
    'domino','dorado','drake','drizzle','drumlin','dugong','duster','dynamo','eagle','eclipse','eddy','egret','elder','elmwood','ember','emerald',
    'ermine','estuary','fable','falcon','fennel','ferret','fescue','fiddle','figment','finial','fjord','flannel','flint','floret','flurry','fodder',
    'forage','forest','fossil','foxglove','fresco','frigate','frost','furlong','gadget','galaxy','galleon','gannet','garland','garnet','gasket','gazelle',
    'gecko','geyser','gibbon','ginger','ginkgo','glacier','glider','goblet','gopher','granite','gravel','griddle','griffin','grotto','grouse','guava',
    'gull','halcyon','hamlet','harbor','harrier','harvest','hawthorn','hazel','heather','helium','hemlock','herald','heron','hickory','horizon','hornet',
    'humble','hyacinth','ibex','iceberg','iguana','impala','indigo','ingot','inlet','iris','island','ivory','jackal','jadeite','jaguar','jasmine',
    'jasper','javelin','juniper','kayak','kelp','kestrel','kettle','keystone','kiln','kindred','kinetic','kinglet','kiwi','knoll','koala','krypton',
    'lagoon','lancer','lantern','lapis','larch','larkspur','laurel','lavender','lemur','leopard','lichen','lilac','linden','linnet','lizard','lotus',
    'magnet','magpie','mahogany','mallard','mango','mantis','maple','marble','marigold','marina','marmot','meadow','melody','mercury','merlin','mesa',
    'meteor','mica','mimosa','minnow','mirage','mistle','monarch','monsoon','moraine','mosaic','mulberry','muskox','myrtle','narwhal','nebula','nectar',
    'needle','newt','nickel','nimbus','nomad','noodle','nutmeg','oakwood','oasis','obelisk','obsidian','ocelot','ochre','octave','olive','onyx',
    'opal','orator','orchard','orchid','oriole','orion','osprey','otter','outpost','owl','oxbow','oxygen','oyster','paddle','pagoda','paladin',
    'palmetto','panda','panther','papaya','papyrus','parable','parcel','parlor','parrot','parsley','pasture','patina','peacock','pebble','pecan','pelican',
    'pendulum','penguin','peony','pepper','perch','peridot','petrel','pewter','phantom','pheasant','phoenix','photon','piccolo','pigeon','pillar','pinecone',
    'pinnacle','pintail','pioneer','pipit','pistachio','planet','plover','plume','poplar','porcelain','porpoise','portal','possum','prairie','prism','puffin',
    'pulsar','puma','pumpkin','pyramid','python','quail','quantum','quarry','quartz','quasar','quetzal','quince','quiver','quokka','rabbit','raccoon',
    'radish','rafter','rainbow','raisin','rambler','raptor','raven','redwood','reef','regatta','reindeer','relic','rhino','ribbon','ridge','ripple',
    'river','robin','rocket','rosemary','rowan','ruby','rudder','russet','sable','saffron','sage','sailor','salmon','samurai','sandal','sapphire',
    'sardine','satchel','saturn','savanna','scarab','scarlet','schooner','scoria','seal','sequoia','seraph','serval','sesame','shale','shamrock','shell',
    'sherpa','shingle','shrike','sierra','signal','silver','siskin','skylark','slate','sloth','snipe','snowcap','solstice','sonnet','sorrel','sparrow',
    'spectra','sphinx','spindle','spirea','spruce','squire','starling','steeple','stellar','stoat','stork','stratum','sturgeon','summit','sunbird','sundial',
    'sunfish','surf','swallow','swift','sycamore','talon','tamarin','tanager','tangerine','tapir','tarpon','tarsier','tartan','tassel','teak','teasel',
    'tempest','tern','terrace','thistle','thrush','thunder','thyme','tiger','timber','tinder','topaz','torpedo','torrent','tortoise','toucan','trident',
    'trillium','triton','trolley','tropic','trout','truffle','tulip','tundra','tungsten','turbot','turkey','turmeric','turnip','turquoise','turtle','tussock',
    'twilight','typhoon','umber','umbrella','unicorn','uplift','urchin','utopia','valiant','valley','vanadium','vanilla','vanguard','vapor','varnish','vector',
    'velvet','veneer','venturi','veranda','verbena','verdant','vermilion','vernal','vertex','vesper','vessel','vestige','vetiver','viaduct','vibrant','viceroy',
    'village','vinegar','vintage','viola','violet','viper','vireo','viridian','vista','vortex','voyager','vulcan','vulture','wagtail','wallaby','walnut',
    'walrus','wampum','warbler','warden','waterfall','wattle','weaver','weasel','whippet','whistle','wigeon','willow','windfall','wisteria','wombat','woodcock',
    'woodlark','wren','xenon','yarrow','yew','yucca','zander','zealot','zebra','zenith','zephyr','zinnia','zircon','zodiac','zorilla','zucchini'
  ];

  function generateBanglaPassphrase(wordCount = 5, separator = '-', capitalize = true, includeNumber = true) {
    const list = (root.DropKeyDirectories && Array.isArray(root.DropKeyDirectories.BANGLA_WORDS) && root.DropKeyDirectories.BANGLA_WORDS.length >= 4000)
      ? root.DropKeyDirectories.BANGLA_WORDS
      : WORDS;
    const count = Math.max(4, Math.min(8, Number(wordCount) || 5));
    const picked = [];
    for (let i = 0; i < count; i++) {
      let w = list[randomInt(list.length)];
      if (capitalize) w = w[0].toUpperCase() + w.slice(1);
      picked.push(w);
    }
    if (includeNumber) picked[randomInt(picked.length)] += String(10 + randomInt(90));
    return picked.join(separator);
  }

  function generatePassphrase(wordCount = 6, separator = '-', opts = {}) {
    return generatePassword({ mode: 'passphrase', wordCount, separator, ...opts });
  }

  // Site-constraint-aware password generator (honors maxlength, minlength, pattern)
  function generateForConstraints(constraints = {}) {
    let minLen = Math.max(6, Number(constraints.minLength) || 12);
    let maxLen = Number(constraints.maxLength) > 0 ? Math.min(64, Number(constraints.maxLength)) : 20;
    if (maxLen < minLen) minLen = Math.max(4, maxLen);
    const length = Math.min(maxLen, Math.max(minLen, Math.min(20, maxLen)));
    let symbols = constraints.allowSymbols !== false;
    let upper = true, lower = true, digits = true;

    const pat = String(constraints.pattern || '');
    if (pat) {
      // If pattern explicitly allows only alphanumeric (e.g. ^[A-Za-z0-9]+$)
      if (/^\^?\[A-Za-z0-9\]/.test(pat) || /^\^?\[a-zA-Z0-9\]/.test(pat)) symbols = false;
      if (/^\^?\[0-9\]/.test(pat) || /^\^?\\d/.test(pat)) { upper = false; lower = false; symbols = false; }
    }

    for (let attempt = 0; attempt < 25; attempt++) {
      const candidate = generatePassword({ mode: 'random', length, upper, lower, digits, symbols, avoidAmbiguous: true });
      if (!pat) return candidate;
      try {
        if (new RegExp('^(?:' + pat + ')$').test(candidate)) return candidate;
      } catch (_) {
        return candidate;
      }
    }
    return generatePassword({ mode: 'random', length, upper, lower, digits, symbols: false, avoidAmbiguous: true });
  }

  function generatePassword(opts = {}) {
    const {
      mode = 'random', length = 20, upper = true, lower = true, digits = true, symbols = true,
      avoidAmbiguous = true, wordCount = 6, separator = '-', capitalize = true, includeNumber = true
    } = opts;

    if (mode === 'bangla_passphrase') {
      return generateBanglaPassphrase(wordCount || 5, separator, capitalize, includeNumber);
    }

    if (mode === 'passphrase') {
      const count = Math.max(5, Math.min(10, Number(wordCount) || 6));
      const picked = [];
      for (let i = 0; i < count; i++) {
        let w = WORDS[randomInt(WORDS.length)];
        if (capitalize) w = w[0].toUpperCase() + w.slice(1);
        picked.push(w);
      }
      if (includeNumber) picked[randomInt(picked.length)] += String(100 + randomInt(900));
      return picked.join(separator);
    }

    const sets = [];
    const U = avoidAmbiguous ? 'ABCDEFGHJKLMNPQRSTUVWXYZ' : 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    const L = avoidAmbiguous ? 'abcdefghijkmnopqrstuvwxyz' : 'abcdefghijklmnopqrstuvwxyz';
    const D = avoidAmbiguous ? '23456789' : '0123456789';
    const S = '!@#$%^&*-_=+?';
    if (upper) sets.push(U);
    if (lower) sets.push(L);
    if (digits) sets.push(D);
    if (symbols) sets.push(S);
    if (!sets.length) sets.push(L, D);

    const pool = sets.join('');
    const len = Math.max(4, Math.min(64, Number(length) || 20));
    const chars = [];
    for (let i = 0; i < sets.length && i < len; i++) chars.push(sets[i][randomInt(sets[i].length)]);
    for (let i = chars.length; i < len; i++) chars.push(pool[randomInt(pool.length)]);
    for (let i = chars.length - 1; i > 0; i--) {
      const j = randomInt(i + 1);
      [chars[i], chars[j]] = [chars[j], chars[i]];
    }
    return chars.join('');
  }

  root.DropKeyCrypto = {
    SESSION_STORAGE_KEY, RAM_SESSION_KEY, MASTER_META_KEY, SETTINGS_STORAGE_KEY, DEFAULT_SETTINGS,
    toB64, fromB64, toB64Url, fromB64Url, safeInitial,
    vaultKeyForSub, emptyVault, normalizeVault,
    moveToTrash, restoreFromTrash, purgeExpiredTrash, recordAccess,
    deriveKey, deriveAccountKey, encryptJSON, decryptJSON,
    hashPin, verifyPasskeyPin, setPasskeyPin,
    getSettings, saveSettings,
    getMasterMeta, enableMasterPassword, unlockWithMasterPassword, lockVaultNow,
    setPersistentSession, getSession, clearSession,
    initAccountVault, loadVault, saveVault, mutateVault,
    exportEncryptedBackup, decryptEncryptedBackup,
    parseTotpInput, generateTotp,
    extractHost, isPublicSuffix, getBaseDomain, schemeCompatible, domainsMatch, loginMatchesHost,
    detectPhishingLookalike, homoglyphSkeleton, computeFrecency, fuzzyMatchItem, generateEmailAlias,
    getFaviconUrl, detectCategory,
    randomInt, generatePassword, generatePassphrase, generateBanglaPassphrase, generateForConstraints
  };
})(typeof self !== 'undefined' ? self : globalThis);
