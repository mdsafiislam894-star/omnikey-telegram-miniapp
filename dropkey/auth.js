/**
 * DropKey Pro v10.0.0 — Google OAuth2, Field-Level Sync Merge & Versioned Drive Backup Engine
 * - OAuth CSRF state generation & verification
 * - Field-level sync merge (if Device A edits note and Device B edits password, BOTH survive!)
 * - Merges all v10 collections (logins, passkeys, cards, identities, notes, documents, developerItems, trash, siteRules, fieldMappings, profiles)
 * - Versioned encrypted Drive backups (keeps last 5 timestamped snapshots in appDataFolder)
 * - Strict cloud envelope validation & synced passkey signCount = 0
 */
(function (root) {
  'use strict';

  const GOOGLE_CLIENT_ID = '685192227575-g6vens1ihouer90l2sbtpe24oav14e8a.apps.googleusercontent.com';
  const SCOPES = ['openid', 'email', 'profile', 'https://www.googleapis.com/auth/drive.appdata'];
  const TOKEN_KEY = 'dropkey_google_token_v8';
  const LEGACY_TOKEN_KEY = 'dropkey_google_token_v3';
  const SYNC_META_KEY = 'dropkey_sync_meta_v8';
  const DRIVE_FILENAME = 'dropkey_pro_vault_v3.json';
  const BACKUP_PREFIX = 'dropkey_backup_v10_';

  let activeSyncPromise = null;

  async function resolveClientId() {
    try {
      const res = await chrome.storage.local.get('omCustomClientId_v1');
      const custom = String(res?.omCustomClientId_v1 || '').trim();
      if (custom) return custom;
    } catch (_) {}
    return GOOGLE_CLIENT_ID;
  }

  function getRedirectUri() {
    try {
      const uri = chrome.identity && chrome.identity.getRedirectURL ? chrome.identity.getRedirectURL() : '';
      if (uri && uri.startsWith('https://')) return uri;
    } catch (_) {}
    const id = (chrome.runtime && chrome.runtime.id) || '';
    return id ? `https://${id}.chromiumapp.org/` : '';
  }

  function generateOAuthState() {
    return Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
  }

  async function getSyncMeta() {
    const res = await chrome.storage.local.get(SYNC_META_KEY);
    return res[SYNC_META_KEY] || { state: 'idle', lastSyncAt: 0, error: '', needsDriveApi: false, needsReauth: false };
  }

  async function saveSyncMeta(partial) {
    const next = { ...(await getSyncMeta()), ...partial };
    await chrome.storage.local.set({ [SYNC_META_KEY]: next });
    return next;
  }

  async function getStoredToken() {
    const res = await chrome.storage.local.get([TOKEN_KEY, LEGACY_TOKEN_KEY, 'vkBgDriveSession_v1']);
    const t = res[TOKEN_KEY] || res[LEGACY_TOKEN_KEY];
    if (t && t.accessToken && (!t.expiresAt || Date.now() < t.expiresAt - 60000)) {
      return t.accessToken;
    }
    const bg = res.vkBgDriveSession_v1;
    if (bg && bg.token && (!bg.expiresAt || Date.now() < bg.expiresAt - 60000)) {
      return bg.token;
    }
    return null;
  }

  async function saveToken(accessToken, expiresInSec = 3500) {
    await chrome.storage.local.set({ [TOKEN_KEY]: { accessToken, expiresAt: Date.now() + Number(expiresInSec) * 1000 } });
  }

  async function clearLocalToken() {
    await chrome.storage.local.remove([TOKEN_KEY, LEGACY_TOKEN_KEY, 'vkBgDriveSession_v1']);
  }

  async function revokeAndClearToken() {
    const token = await getStoredToken();
    await clearLocalToken();
    if (token) {
      try {
        await fetch('https://oauth2.googleapis.com/revoke?token=' + encodeURIComponent(token), {
          method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
        });
      } catch (_) {}
    }
  }

  async function runWebAuthFlow(interactive, loginHint = '') {
    const activeClientId = await resolveClientId();
    return new Promise((resolve) => {
      if (!chrome.identity || !chrome.identity.launchWebAuthFlow) {
        return resolve({ ok: false, error: 'launchWebAuthFlow unavailable', redirectUri: getRedirectUri() });
      }
      const redirectUri = getRedirectUri();
      const expectedState = generateOAuthState();
      const params = new URLSearchParams({
        client_id: activeClientId, response_type: 'token', redirect_uri: redirectUri,
        scope: SCOPES.join(' '), state: expectedState, include_granted_scopes: 'true',
        prompt: interactive ? (loginHint ? 'consent' : 'select_account') : 'none'
      });
      if (loginHint) params.set('login_hint', loginHint);

      chrome.identity.launchWebAuthFlow({ url: 'https://accounts.google.com/o/oauth2/v2/auth?' + params.toString(), interactive }, (responseUrl) => {
        if (chrome.runtime.lastError || !responseUrl) {
          return resolve({ ok: false, error: chrome.runtime.lastError ? chrome.runtime.lastError.message : 'লগইন বাতিল করা হয়েছে', redirectUri });
        }
        try {
          const hp = new URLSearchParams(responseUrl.split('#')[1] || '');
          if (!hp.get('state') || hp.get('state') !== expectedState) {
            return resolve({ ok: false, error: 'OAuth নিরাপত্তা যাচাই (state) মেলেনি', redirectUri });
          }
          const token = hp.get('access_token');
          const expiresIn = parseInt(hp.get('expires_in') || '3500', 10);
          if (!token) return resolve({ ok: false, error: 'Access token পাওয়া যায়নি', redirectUri });
          resolve({ ok: true, token, expiresIn });
        } catch (err) {
          resolve({ ok: false, error: String(err.message || err), redirectUri });
        }
      });
    });
  }

  async function fetchGoogleProfile(accessToken) {
    const res = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', { headers: { Authorization: 'Bearer ' + accessToken } });
    if (!res.ok) throw new Error('Google profile fetch failed (' + res.status + ')');
    const data = await res.json();
    return {
      provider: 'google', sub: data.sub || data.email, email: data.email || '',
      name: data.name || (data.email ? data.email.split('@')[0] : 'DropKey User'), picture: data.picture || ''
    };
  }

  async function signInWithGoogle(opts = {}) {
    const C = root.DropKeyCrypto;
    let localToMigrate = opts.migrateFromVault || null;
    if (!localToMigrate) {
      const prevSession = await C.getSession();
      if (prevSession && prevSession.account && prevSession.account.provider === 'local') {
        try { localToMigrate = await C.loadVault(prevSession.key, prevSession.storageKey); } catch (_) {}
      }
    }
    let authRes = null;
    try {
      const pkce = await new Promise((r) => chrome.runtime.sendMessage({ type: 'OMNIKEY_INTERACTIVE_PKCE_LOGIN' }, (x) => r(x)));
      if (pkce && pkce.ok && pkce.token) authRes = { ok: true, token: pkce.token, expiresIn: pkce.expiresIn || 3500 };
    } catch (_) {}
    if (!authRes) authRes = await runWebAuthFlow(true);
    if (!authRes.ok || !authRes.token) {
      const err = new Error(authRes.error || 'Google Sign-In ব্যর্থ হয়েছে');
      err.redirectUri = authRes.redirectUri || getRedirectUri();
      throw err;
    }
    const expiresInSec = Number(authRes.expiresIn) || 3500;
    await saveToken(authRes.token, expiresInSec);
    const account = await fetchGoogleProfile(authRes.token);
    // Mirror session metadata so OMNIKEY AuthPro Sync & background keepalive share this Google account immediately
    try {
      await chrome.storage.local.set({
        vkBgDriveSession_v1: {
          token: authRes.token,
          expiresAt: Date.now() + expiresInSec * 1000,
          sub: account.sub || account.email,
          email: account.email,
          name: account.name || '',
          picture: account.picture || '',
        },
      });
      await chrome.storage.local.remove('omOauthNeedsReauth_v1').catch(() => {});
    } catch (_) {}
    const { vault, key, salt, storageKey } = await C.initAccountVault(account, { migrateFromVault: localToMigrate });
    const syncInfo = await syncWithGoogleDrive(authRes.token, vault, key, salt, { interactive: false, email: account.email, storageKey });
    return { account, vault: syncInfo.vault || vault, synced: Boolean(syncInfo.synced), syncError: syncInfo.error || '', needsDriveApi: Boolean(syncInfo.needsDriveApi) };
  }

  async function signInLocal(emailOrName) {
    const C = root.DropKeyCrypto;
    const label = (emailOrName || 'My Vault').trim();
    const account = { provider: 'local', sub: 'local-' + label.toLowerCase().replace(/[^a-z0-9]/g, ''), email: label.includes('@') ? label : 'local@dropkey.pro', name: label, picture: '' };
    const { vault } = await C.initAccountVault(account);
    return { account, vault };
  }

  async function getValidAccessToken(interactive = false, loginHint = '') {
    const cached = await getStoredToken();
    if (cached) return cached;
    // 1. Cookie-independent permanent refresh_token via background service worker (survives PC reboot & Gmail removal!)
    try {
      const bgRef = (typeof self !== 'undefined' && typeof self.__dkDirectRefreshToken === 'function')
        ? await self.__dkDirectRefreshToken()
        : await new Promise((r) => chrome.runtime.sendMessage({ type: 'OMNIKEY_REFRESH_GOOGLE_TOKEN' }, (x) => r(x)));
      if (bgRef && bgRef.ok && bgRef.token) {
        await saveToken(bgRef.token, bgRef.expiresIn || 3500);
        return bgRef.token;
      }
    } catch (_) {}
    // 2. Fallback: silent web auth flow (if browser still has Google cookie)
    let res = await runWebAuthFlow(false, loginHint);
    if (!res.ok && interactive) res = await runWebAuthFlow(true, loginHint);
    if (res.ok && res.token) { await saveToken(res.token, res.expiresIn || 3500); return res.token; }
    return null;
  }

  async function parseDriveError(res) {
    let txt = '';
    try { txt = await res.text(); } catch (_) {}
    const low = txt.toLowerCase();
    const needsDriveApi = res.status === 403 && (low.includes('drive api') || low.includes('accessnotconfigured') || low.includes('has not been used'));
    const needsReauth = res.status === 401 || (res.status === 403 && low.includes('insufficient'));
    let msg = `Drive HTTP ${res.status}`;
    if (needsDriveApi) msg = 'Google Cloud Console-এ Google Drive API চালু (Enable) করতে হবে';
    else if (needsReauth) msg = 'সেশন মেয়াদ শেষ — সিঙ্ক করতে আবার Google কানেক্ট করুন';
    return { msg, needsDriveApi, needsReauth };
  }

  async function findDriveVaultFile(accessToken) {
    const q = encodeURIComponent(`name='${DRIVE_FILENAME}' and trashed=false`);
    const res = await fetch(`https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=${q}&fields=files(id,name,modifiedTime)&orderBy=modifiedTime desc`, {
      headers: { Authorization: 'Bearer ' + accessToken }
    });
    if (!res.ok) return { ok: false, ...(await parseDriveError(res)) };
    const data = await res.json();
    return { ok: true, file: data.files && data.files.length ? data.files[0] : null };
  }

  async function downloadDriveVault(accessToken, fileId) {
    const res = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`, {
      headers: { Authorization: 'Bearer ' + accessToken }
    });
    if (!res.ok) return { ok: false, ...(await parseDriveError(res)) };
    try { return { ok: true, envelope: await res.json() }; }
    catch (_) { return { ok: false, msg: 'ক্লাউড ফাইলটি পড়া যায়নি (অবৈধ JSON)' }; }
  }

  async function uploadDriveFile(accessToken, filename, contentObj, existingFileId = null) {
    const metadata = existingFileId ? { name: filename } : { name: filename, parents: ['appDataFolder'] };
    const boundary = '-------dropkeypro10boundary';
    const body =
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n` +
      `--${boundary}\r\nContent-Type: application/json\r\n\r\n${JSON.stringify(contentObj)}\r\n--${boundary}--`;
    const url = existingFileId
      ? `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(existingFileId)}?uploadType=multipart`
      : `https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart`;
    const res = await fetch(url, {
      method: existingFileId ? 'PATCH' : 'POST',
      headers: { Authorization: 'Bearer ' + accessToken, 'Content-Type': `multipart/related; boundary=${boundary}` },
      body
    });
    if (!res.ok) return { ok: false, ...(await parseDriveError(res)) };
    return { ok: true };
  }

  // Versioned encrypted snapshots on Google Drive (keeps last 5 backups)
  async function createVersionedDriveBackup(accessToken, envelope) {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const fname = `${BACKUP_PREFIX}${stamp}.json`;
    const up = await uploadDriveFile(accessToken, fname, envelope, null);
    if (!up.ok) return up;
    try {
      const q = encodeURIComponent(`name contains '${BACKUP_PREFIX}' and trashed=false`);
      const res = await fetch(`https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=${q}&fields=files(id,name,modifiedTime)&orderBy=modifiedTime desc`, {
        headers: { Authorization: 'Bearer ' + accessToken }
      });
      if (res.ok) {
        const data = await res.json();
        const oldFiles = (data.files || []).slice(5);
        for (const f of oldFiles) {
          await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(f.id)}`, {
            method: 'DELETE', headers: { Authorization: 'Bearer ' + accessToken }
          }).catch(() => {});
        }
      }
    } catch (_) {}
    return { ok: true, filename: fname };
  }

  // Field-level merge for logins: if Device A edits note and Device B edits password, BOTH changes survive!
  function mergeLoginRecord(a, b) {
    const tsA = Number(a.updatedAt || a.createdAt) || 0;
    const tsB = Number(b.updatedAt || b.createdAt) || 0;
    const base = tsB >= tsA ? { ...b } : { ...a };
    const other = tsB >= tsA ? a : b;
    const ftBase = { ...(base.fieldTimestamps || {}) };
    const ftOther = { ...(other.fieldTimestamps || {}) };

    const fields = ['name', 'url', 'user', 'pass', 'note', 'totp', 'favorite', 'folder', 'tags', 'customFields', 'profileId', 'matchMode'];
    for (const f of fields) {
      const tb = Number(ftBase[f] || 0);
      const to = Number(ftOther[f] || 0);
      if (to > tb && other[f] !== undefined) {
        base[f] = other[f];
        ftBase[f] = to;
      } else if (!tb && !to) {
        // Fallback: never drop non-empty note/totp when other side is empty
        if ((f === 'note' || f === 'totp') && !base[f] && other[f]) base[f] = other[f];
      }
    }
    base.fieldTimestamps = ftBase;
    base.useCount = Math.max(Number(a.useCount) || 0, Number(b.useCount) || 0);
    base.lastUsedAt = Math.max(Number(a.lastUsedAt) || 0, Number(b.lastUsedAt) || 0);
    base.updatedAt = Math.max(tsA, tsB);
    return base;
  }

  function mergeById(localArr, remoteArr, deleted, customMerger = null) {
    const map = new Map();
    const allItems = [...(remoteArr || []), ...(localArr || [])];
    // Collect per-item deletedAt tombstones so deletions survive even without global deletedIds map
    for (const item of allItems) {
      if (!item || !item.id || !item.deletedAt) continue;
      const dts = Number(item.deletedAt) || 0;
      if (dts > (Number(deleted[item.id]) || 0)) deleted[item.id] = dts;
    }
    for (const item of allItems) {
      if (!item || !item.id) continue;
      const delTs = Number(deleted[item.id] || item.deletedAt || 0);
      const itemTs = Number(item.updatedAt || item.lastUsedAt || item.createdAt) || 0;
      if (delTs > 0 && delTs >= itemTs) continue;
      const prev = map.get(item.id);
      if (!prev) map.set(item.id, { ...item });
      else if (customMerger) map.set(item.id, customMerger(prev, item));
      else map.set(item.id, itemTs >= (Number(prev.updatedAt || prev.createdAt) || 0) ? { ...item } : prev);
    }
    return Array.from(map.values());
  }

  function mergeVaults(localVault, remoteVault) {
    const deleted = { ...(remoteVault.deletedIds || {}), ...(localVault.deletedIds || {}) };
    for (const [id, ts] of Object.entries(remoteVault.deletedIds || {})) {
      if (!deleted[id] || ts > deleted[id]) deleted[id] = ts;
    }

    const logins = mergeById(localVault.logins, remoteVault.logins, deleted, mergeLoginRecord);
    const passkeys = mergeById(localVault.passkeys, remoteVault.passkeys, deleted, (prev, cur) => {
      const winner = (Number(cur.lastUsedAt || cur.createdAt) || 0) >= (Number(prev.lastUsedAt || prev.createdAt) || 0) ? { ...cur } : { ...prev };
      winner.signCount = 0;
      winner.useCount = Math.max(Number(prev.useCount || prev.signCount) || 0, Number(cur.useCount || cur.signCount) || 0);
      return winner;
    });

    const mergeMapByUpdatedAt = (localObj, remoteObj) => {
      const out = { ...(remoteObj || {}) };
      for (const [k, lv] of Object.entries(localObj || {})) {
        const rv = out[k];
        const lt = Number(lv && lv.updatedAt) || 0;
        const rt = Number(rv && rv.updatedAt) || 0;
        if (!rv || lt >= rt) out[k] = lv;
      }
      return out;
    };

    const trashMap = new Map();
    for (const t of [...(remoteVault.trash || []), ...(localVault.trash || [])]) {
      if (!t || !t.trashId) continue;
      if (deleted['trash:' + t.trashId] || deleted[t.trashId]) continue;
      if (t.item && t.item.id && Number(deleted[t.item.id] || 0) > Number(t.deletedAt || 0)) continue;
      const prevT = trashMap.get(t.trashId);
      if (!prevT || Number(t.deletedAt || 0) > Number(prevT.deletedAt || 0)) {
        trashMap.set(t.trashId, t);
      }
    }

    return {
      ...localVault,
      deletedIds: deleted,
      logins,
      passkeys,
      cards: mergeById(localVault.cards, remoteVault.cards, deleted),
      identities: mergeById(localVault.identities, remoteVault.identities, deleted),
      notes: mergeById(localVault.notes, remoteVault.notes, deleted),
      documents: mergeById(localVault.documents, remoteVault.documents, deleted),
      developerItems: mergeById(localVault.developerItems, remoteVault.developerItems, deleted),
      trash: Array.from(trashMap.values()),
      siteRules: mergeMapByUpdatedAt(localVault.siteRules, remoteVault.siteRules),
      fieldMappings: mergeMapByUpdatedAt(localVault.fieldMappings, remoteVault.fieldMappings),
      folders: Array.from(new Set([...(remoteVault.folders || []), ...(localVault.folders || [])])),
      updatedAt: Date.now()
    };
  }

  async function syncWithGoogleDrive(accessToken, _localSnapshot, key, salt, opts = {}) {
    if (activeSyncPromise) return activeSyncPromise;
    const storageKey = opts.storageKey || null;
    const runSync = async () => {
      const C = root.DropKeyCrypto;
      const interactive = Boolean(opts.interactive);
      const loginHint = opts.email || (_localSnapshot && _localSnapshot.accountEmail) || '';

      await saveSyncMeta({ state: 'syncing', error: '', needsDriveApi: false, needsReauth: false });
      let token = accessToken || (await getValidAccessToken(interactive, loginHint));
      if (!token) {
        await saveSyncMeta({ state: 'error', error: 'সেশন রিফ্রেশ প্রয়োজন — সিঙ্ক বাটনে ক্লিক করুন', needsReauth: true });
        return { synced: false, vault: _localSnapshot, needsReauth: true, error: 'সেশন রিফ্রেশ প্রয়োজন' };
      }

      let findRes = await findDriveVaultFile(token);
      if (!findRes.ok && findRes.needsReauth) {
        await clearLocalToken();
        token = await getValidAccessToken(interactive, loginHint);
        if (token) findRes = await findDriveVaultFile(token);
      }
      if (!findRes.ok) {
        await saveSyncMeta({ state: 'error', error: findRes.msg, needsDriveApi: findRes.needsDriveApi, needsReauth: findRes.needsReauth });
        return { synced: false, vault: _localSnapshot, error: findRes.msg, needsDriveApi: findRes.needsDriveApi, needsReauth: findRes.needsReauth };
      }

      const file = findRes.file;
      let remoteVault = null;
      if (file) {
        const dl = await downloadDriveVault(token, file.id);
        if (!dl.ok || !dl.envelope || !dl.envelope.iv || !dl.envelope.data) {
          const msg = dl.msg || 'ক্লাউড ফাইলটি অসম্পূর্ণ বা ক্ষতিগ্রস্ত — ওভাররাইট বন্ধ রাখা হয়েছে';
          await saveSyncMeta({ state: 'error', error: msg, needsDriveApi: dl.needsDriveApi, needsReauth: dl.needsReauth });
          return { synced: false, vault: _localSnapshot, error: msg };
        }
        try {
          remoteVault = C.normalizeVault(await C.decryptJSON(dl.envelope, key));
        } catch (_) {
          const msg = 'ক্লাউড ভল্ট ডিক্রিপ্ট করা যায়নি — ডেটা সুরক্ষার জন্য ওভাররাইট বন্ধ রাখা হয়েছে';
          await saveSyncMeta({ state: 'error', error: msg });
          return { synced: false, vault: _localSnapshot, error: msg };
        }
      }

      let merged = null;
      let envelope = null;
      if (typeof C.mutateVault === 'function') {
        const resMut = await C.mutateVault({ key, salt, storageKey }, (freshLocal) => {
          merged = remoteVault ? mergeVaults(freshLocal, remoteVault) : freshLocal;
          for (const k of Object.keys(freshLocal)) delete freshLocal[k];
          Object.assign(freshLocal, merged);
        });
        merged = resMut.vault;
        const targetKey = storageKey || C.vaultKeyForSub(merged.accountSub || 'local-default');
        const encRes = await chrome.storage.local.get(targetKey);
        envelope = encRes[targetKey];
      } else {
        const freshLocal = await C.loadVault(key, storageKey);
        merged = remoteVault ? mergeVaults(freshLocal, remoteVault) : freshLocal;
        envelope = await C.saveVault(merged, key, salt, storageKey);
      }

      const upRes = await uploadDriveFile(token, DRIVE_FILENAME, envelope, file ? file.id : null);
      if (!upRes.ok) {
        await saveSyncMeta({ state: 'error', error: upRes.msg, needsDriveApi: upRes.needsDriveApi, needsReauth: upRes.needsReauth });
        return { synced: false, vault: merged, error: upRes.msg, needsDriveApi: upRes.needsDriveApi, needsReauth: upRes.needsReauth };
      }

      if (opts.createBackupSnapshot) {
        await createVersionedDriveBackup(token, envelope).catch(() => {});
      }

      const now = Date.now();
      await saveSyncMeta({ state: 'synced', lastSyncAt: now, error: '', needsDriveApi: false, needsReauth: false });
      return { synced: true, vault: merged, lastSyncAt: now };
    };
    activeSyncPromise = (typeof navigator !== 'undefined' && navigator.locks && navigator.locks.request
      ? navigator.locks.request('dropkey-drive-sync-' + (storageKey || 'default'), runSync)
      : runSync()
    ).finally(() => { activeSyncPromise = null; });
    return activeSyncPromise;
  }

  async function signOut() {
    await revokeAndClearToken();
    try {
      await new Promise((r) => chrome.runtime.sendMessage({ type: 'OMNIKEY_UNIFIED_SIGN_OUT' }, () => r()));
    } catch (_) {}
    await chrome.storage.local.remove([SYNC_META_KEY, 'dk_pending_v3', 'dk_pending_map_v9', 'vkBgDriveSession_v1', 'omOauthRefreshEnv_v1', 'omOauthNeedsReauth_v1']);
    try { if (typeof localStorage !== 'undefined') localStorage.removeItem('authpro.google.v1'); } catch (_) {}
    try { await chrome.storage.session.remove(['dropkey_session_v9', 'dropkey_ram_session_v10', 'dk_launch_targets_v9', 'dk_pending_map_v9', 'dk_pin_guard_v9', 'dkExpectedClipboardText']); } catch (_) {}
    try {
      if (chrome.privacy && chrome.privacy.services) {
        for (const svc of [
          chrome.privacy.services.passwordSavingEnabled,
          chrome.privacy.services.autofillCreditCardEnabled,
          chrome.privacy.services.autofillAddressEnabled
        ]) {
          if (svc && svc.clear) await svc.clear({}).catch(() => {});
        }
      }
    } catch (_) {}
    await root.DropKeyCrypto.clearSession();
  }

  function getInitials(account) {
    if (!account) return 'DK';
    const src = (account.name || account.email || 'DK').trim();
    const parts = src.split(/[\s@._-]+/).filter(Boolean);
    return parts.length >= 2 ? (parts[0][0] + parts[1][0]).toUpperCase() : src.slice(0, 2).toUpperCase();
  }

  root.DropKeyAuth = {
    GOOGLE_CLIENT_ID, SCOPES, getRedirectUri, getSyncMeta, saveSyncMeta,
    signInWithGoogle, signInLocal, signOut, getValidAccessToken, fetchGoogleProfile,
    mergeVaults, mergeLoginRecord, syncWithGoogleDrive, createVersionedDriveBackup, getInitials
  };
})(typeof self !== 'undefined' ? self : globalThis);
