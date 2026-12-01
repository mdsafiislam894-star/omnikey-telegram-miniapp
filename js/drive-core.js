// Shared Google Drive REST + Background Sync Credential Mirror (Popup + Service Worker).
// Zero duplicate Drive API logic across popup UI and MV3 Service Worker.

export const BG_DRIVE_SESSION_KEY = 'vkBgDriveSession_v1';
export const BG_SYNC_PASS_ENV_KEY = 'vkBgSyncPass_v1';
export const BG_SYNC_WRAP_KEY = 'vkBgSyncWrapKey_v1';
export const VK_SYNC_LOG_KEY = 'vkSyncLog_v1';
export const VK_DEVICE_ACTIVITY_KEY = 'vkDeviceActivity_v1';
export const VK_DEVICE_ID_KEY = 'vkDeviceId_v1';
export const CUSTOM_CLIENT_ID_KEY = 'omCustomClientId_v1';
export const OAUTH_NEEDS_REAUTH_KEY = 'omOauthNeedsReauth_v1';

const SESSION_PASSPHRASE_KEY = 'vkBgSyncPass';
const PASS_AAD = new TextEncoder().encode('voltkey-bg-pass-v1');

const hasLocalStorage = () => typeof localStorage !== 'undefined';

async function getOrCreateWrapKey() {
  if (!globalThis.chrome?.storage?.local || !globalThis.crypto?.subtle) return null;
  const res = await chrome.storage.local.get(BG_SYNC_WRAP_KEY);
  if (res[BG_SYNC_WRAP_KEY]) {
    try {
      return await crypto.subtle.importKey('jwk', res[BG_SYNC_WRAP_KEY], { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    } catch {}
  }
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
  const jwk = await crypto.subtle.exportKey('jwk', key);
  await chrome.storage.local.set({ [BG_SYNC_WRAP_KEY]: jwk });
  return key;
}

const b64 = (buf) => {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s);
};
const unb64 = (str) => Uint8Array.from(atob(str), (c) => c.charCodeAt(0));

export async function saveBgPassphrase(pass) {
  const clean = String(pass || '');
  if (!clean) return clearBgPassphrase();
  try {
    if (globalThis.chrome?.storage?.session) {
      await chrome.storage.session.set({ [SESSION_PASSPHRASE_KEY]: clean });
    }
  } catch {}
  try {
    if (!globalThis.chrome?.storage?.local) return;
    const st = await chrome.storage.local.get('authproPinEnabled');
    if (st?.authproPinEnabled) {
      // When Vault PIN lock is enabled, keep passphrase in RAM session only (preserve BG_SYNC_WRAP_KEY for OAuth secrets)
      await chrome.storage.local.remove([BG_SYNC_PASS_ENV_KEY]);
      return;
    }
    const key = await getOrCreateWrapKey();
    if (!key) return;
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv, additionalData: PASS_AAD },
      key,
      new TextEncoder().encode(clean)
    );
    await chrome.storage.local.set({
      [BG_SYNC_PASS_ENV_KEY]: { v: 1, iv: b64(iv), ct: b64(ct), updatedAt: Date.now() },
    });
  } catch {}
}

export async function loadBgPassphrase() {
  try {
    if (globalThis.chrome?.storage?.session) {
      const ram = await chrome.storage.session.get(SESSION_PASSPHRASE_KEY);
      if (ram?.[SESSION_PASSPHRASE_KEY]) return String(ram[SESSION_PASSPHRASE_KEY]);
    }
  } catch {}
  if (hasLocalStorage()) {
    const lsPass = localStorage.getItem('authpro.pass.v1');
    if (lsPass) return lsPass;
  }
  try {
    if (!globalThis.chrome?.storage?.local) return '';
    const res = await chrome.storage.local.get([BG_SYNC_PASS_ENV_KEY, BG_SYNC_WRAP_KEY]);
    const env = res[BG_SYNC_PASS_ENV_KEY];
    const jwk = res[BG_SYNC_WRAP_KEY];
    if (!env?.iv || !env?.ct || !jwk) return '';
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
    const pt = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: unb64(env.iv), additionalData: PASS_AAD },
      key,
      unb64(env.ct)
    );
    const pass = new TextDecoder().decode(pt);
    if (pass && globalThis.chrome?.storage?.session) {
      chrome.storage.session.set({ [SESSION_PASSPHRASE_KEY]: pass }).catch(() => {});
    }
    return pass;
  } catch {
    return '';
  }
}

export async function clearBgPassphrase() {
  try {
    if (globalThis.chrome?.storage?.session) {
      await chrome.storage.session.remove(SESSION_PASSPHRASE_KEY);
    }
  } catch {}
  try {
    if (globalThis.chrome?.storage?.local) {
      await chrome.storage.local.remove([BG_SYNC_PASS_ENV_KEY, BG_SYNC_WRAP_KEY]);
    }
  } catch {}
}

export async function saveBgDriveSession(session) {
  try {
    if (!globalThis.chrome?.storage?.local) return;
    if (session && session.token) {
      await chrome.storage.local.set({ [BG_DRIVE_SESSION_KEY]: { ...session } });
    } else {
      await chrome.storage.local.remove(BG_DRIVE_SESSION_KEY);
    }
  } catch {}
}

export async function loadBgDriveSession() {
  try {
    if (!globalThis.chrome?.storage?.local) return null;
    const res = await chrome.storage.local.get(BG_DRIVE_SESSION_KEY);
    return res[BG_DRIVE_SESSION_KEY] || null;
  } catch {
    return null;
  }
}

export function launchOAuthFlow(clientId, scopes, interactive, loginHint = '') {
  return new Promise((resolve, reject) => {
    if (!globalThis.chrome?.identity?.launchWebAuthFlow) {
      return reject(new Error('Chrome Identity API পাওয়া যায়নি (এক্সটেনশন হিসেবে লোড করুন)'));
    }
    const redirectUri = chrome.identity.getRedirectURL();
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: 'token',
      scope: scopes,
      prompt: interactive ? 'select_account' : 'none',
    });
    if (loginHint) params.set('login_hint', loginHint);
    const url = `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;

    chrome.identity.launchWebAuthFlow({ url, interactive }, (responseUrl) => {
      if (chrome.runtime.lastError || !responseUrl) {
        const msg = chrome.runtime.lastError?.message || 'সাইন-ইন বাতিল হয়েছে';
        return reject(new Error(msg));
      }
      const hash = new URL(responseUrl).hash.replace(/^#/, '');
      const sp = new URLSearchParams(hash);
      const token = sp.get('access_token');
      const err = sp.get('error');
      if (err || !token) return reject(new Error(sp.get('error_description') || err || 'টোকেন পাওয়া যায়নি'));
      resolve({ access_token: token, expires_in: Number(sp.get('expires_in')) || 3600 });
    });
  });
}

export async function findNamedFile(fileName, authHeaderFn) {
  const safeName = String(fileName || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  const q = encodeURIComponent(`name='${safeName}' and trashed=false`);
  const url = `https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=${q}&fields=files(id,modifiedTime)&orderBy=modifiedTime desc`;
  const r = await fetch(url, { headers: await authHeaderFn() });
  if (!r.ok) throw new Error('Drive অ্যাক্সেস ব্যর্থ (' + r.status + ')');
  const { files } = await r.json();
  return files?.[0] || null;
}

export async function downloadNamedFile(fileName, authHeaderFn) {
  const f = await findNamedFile(fileName, authHeaderFn);
  if (!f) return null;
  const r = await fetch(`https://www.googleapis.com/drive/v3/files/${f.id}?alt=media`, { headers: await authHeaderFn() });
  if (!r.ok) throw new Error('ব্যাকআপ ডাউনলোড ব্যর্থ (' + r.status + ')');
  return { envelope: await r.json(), modifiedTime: f.modifiedTime };
}

export async function uploadNamedFile(fileName, envelope, authHeaderFn) {
  const existing = await findNamedFile(fileName, authHeaderFn);
  const boundary = 'authpro' + Math.random().toString(36).slice(2);
  const meta = existing ? {} : { name: fileName, parents: ['appDataFolder'] };
  const body =
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n` +
    `--${boundary}\r\nContent-Type: application/json\r\n\r\n${JSON.stringify(envelope)}\r\n--${boundary}--`;
  const url = existing
    ? `https://www.googleapis.com/upload/drive/v3/files/${existing.id}?uploadType=multipart`
    : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart';
  const r = await fetch(url, {
    method: existing ? 'PATCH' : 'POST',
    headers: { ...(await authHeaderFn()), 'Content-Type': `multipart/related; boundary=${boundary}` },
    body,
  });
  if (!r.ok) throw new Error('ব্যাকআপ আপলোড ব্যর্থ (' + r.status + ')');
  return r.json();
}

export async function appendSyncLog(entry) {
  try {
    if (!globalThis.chrome?.storage?.local) return;
    const res = await chrome.storage.local.get(VK_SYNC_LOG_KEY);
    const prev = Array.isArray(res[VK_SYNC_LOG_KEY]) ? res[VK_SYNC_LOG_KEY] : [];
    const next = [{ at: Date.now(), ...entry }, ...prev].slice(0, 15);
    await chrome.storage.local.set({ [VK_SYNC_LOG_KEY]: next });
  } catch {}
}

export async function loadSyncLog() {
  try {
    if (!globalThis.chrome?.storage?.local) return [];
    const res = await chrome.storage.local.get(VK_SYNC_LOG_KEY);
    return Array.isArray(res[VK_SYNC_LOG_KEY]) ? res[VK_SYNC_LOG_KEY] : [];
  } catch {
    return [];
  }
}

export async function getOrCreateDeviceInfo() {
  let id = 'dev_pc';
  try {
    if (globalThis.chrome?.storage?.local) {
      const r = await chrome.storage.local.get(VK_DEVICE_ID_KEY);
      if (r?.[VK_DEVICE_ID_KEY]) {
        id = String(r[VK_DEVICE_ID_KEY]);
      } else {
        id = 'dev_' + Math.random().toString(36).slice(2, 10);
        await chrome.storage.local.set({ [VK_DEVICE_ID_KEY]: id });
      }
    }
  } catch {}
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const browser = ua.includes('Brave') ? 'Brave' : ua.includes('Edg/') ? 'Edge' : ua.includes('Android') ? 'Android' : 'Chrome';
  const os = ua.includes('Windows') ? 'Windows' : ua.includes('Android') ? 'Android' : ua.includes('Mac') ? 'macOS' : 'PC';
  return { id, label: `${browser} (${os})`, lastSyncAt: Date.now() };
}

export async function recordDeviceActivity(email = '', extraDevices = []) {
  try {
    if (!globalThis.chrome?.storage?.local) return [];
    const selfDev = await getOrCreateDeviceInfo();
    const res = await chrome.storage.local.get(VK_DEVICE_ACTIVITY_KEY);
    const map = new Map();
    for (const d of [...(Array.isArray(res[VK_DEVICE_ACTIVITY_KEY]) ? res[VK_DEVICE_ACTIVITY_KEY] : []), ...(Array.isArray(extraDevices) ? extraDevices : [])]) {
      if (!d?.id) continue;
      const prev = map.get(d.id);
      if (!prev || Number(d.lastSyncAt || 0) >= Number(prev.lastSyncAt || 0)) map.set(d.id, d);
    }
    map.set(selfDev.id, { ...selfDev, email: email || map.get(selfDev.id)?.email || '', lastSyncAt: Date.now() });
    const list = Array.from(map.values()).sort((a, b) => Number(b.lastSyncAt || 0) - Number(a.lastSyncAt || 0)).slice(0, 8);
    await chrome.storage.local.set({ [VK_DEVICE_ACTIVITY_KEY]: list });
    return list;
  } catch {
    return [];
  }
}

export async function loadDeviceActivity() {
  try {
    if (!globalThis.chrome?.storage?.local) return [];
    const res = await chrome.storage.local.get(VK_DEVICE_ACTIVITY_KEY);
    return Array.isArray(res[VK_DEVICE_ACTIVITY_KEY]) ? res[VK_DEVICE_ACTIVITY_KEY] : [];
  } catch {
    return [];
  }
}


// ==================== PERMANENT COOKIE-INDEPENDENT OAUTH 2.0 (PKCE + ENCRYPTED REFRESH TOKEN) ====================
const OAUTH_SECRET_ENV_KEY = 'omOauthSecretEnv_v1';
const OAUTH_REFRESH_ENV_KEY = 'omOauthRefreshEnv_v1';
const OAUTH_AAD = new TextEncoder().encode('omnikey-oauth-perm-v1');

async function encryptSecretString(plain) {
  const key = await getOrCreateWrapKey();
  if (!key) return null;
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: OAUTH_AAD },
    key,
    new TextEncoder().encode(String(plain))
  );
  return { v: 1, iv: b64(iv), ct: b64(ct), updatedAt: Date.now() };
}

async function decryptSecretString(env) {
  if (!env?.iv || !env?.ct || !globalThis.chrome?.storage?.local) return '';
  try {
    const res = await chrome.storage.local.get(BG_SYNC_WRAP_KEY);
    const jwk = res[BG_SYNC_WRAP_KEY];
    if (!jwk) return '';
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
    const pt = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: unb64(env.iv), additionalData: OAUTH_AAD },
      key,
      unb64(env.ct)
    );
    return new TextDecoder().decode(pt);
  } catch {
    return '';
  }
}

export async function saveCustomClientId(clientId) {
  try {
    if (!globalThis.chrome?.storage?.local) return;
    const clean = String(clientId || '').trim();
    if (clean) await chrome.storage.local.set({ [CUSTOM_CLIENT_ID_KEY]: clean });
    else await chrome.storage.local.remove(CUSTOM_CLIENT_ID_KEY);
  } catch {}
}

export async function resolveActiveClientId(fallbackClientId) {
  try {
    if (hasLocalStorage()) {
      const ov = (localStorage.getItem('authpro.clientid.v1') || '').trim();
      if (ov) return ov;
    }
    if (globalThis.chrome?.storage?.local) {
      const res = await chrome.storage.local.get(CUSTOM_CLIENT_ID_KEY);
      const saved = String(res?.[CUSTOM_CLIENT_ID_KEY] || '').trim();
      if (saved) return saved;
    }
  } catch {}
  return fallbackClientId;
}

export async function clearAllBgAuthState() {
  try { await clearOAuthRefreshToken(); } catch {}
  try {
    if (globalThis.chrome?.storage?.local) {
      await chrome.storage.local.remove([
        BG_DRIVE_SESSION_KEY,
        OAUTH_NEEDS_REAUTH_KEY,
        'dropkey_google_token_v8',
        'dropkey_google_token_v3',
      ]);
    }
  } catch {}
}

export async function saveOAuthClientSecret(secret) {
  const clean = String(secret || '').trim();
  if (!globalThis.chrome?.storage?.local) return;
  if (!clean) {
    await chrome.storage.local.remove(OAUTH_SECRET_ENV_KEY);
    return;
  }
  const env = await encryptSecretString(clean);
  if (env) await chrome.storage.local.set({ [OAUTH_SECRET_ENV_KEY]: env });
  try { await globalThis.__omnikeyTg?.syncSessionMirror?.(); } catch {}
}

export async function loadOAuthClientSecret() {
  if (!globalThis.chrome?.storage?.local) return '';
  const res = await chrome.storage.local.get(OAUTH_SECRET_ENV_KEY);
  return decryptSecretString(res[OAUTH_SECRET_ENV_KEY]);
}

export async function saveOAuthRefreshToken(rt) {
  const clean = String(rt || '').trim();
  if (!globalThis.chrome?.storage?.local) return;
  if (!clean) {
    await chrome.storage.local.remove(OAUTH_REFRESH_ENV_KEY);
    try { await globalThis.__omnikeyTg?.syncSessionMirror?.(); } catch {}
    return;
  }
  const env = await encryptSecretString(clean);
  if (env) await chrome.storage.local.set({ [OAUTH_REFRESH_ENV_KEY]: env });
  try { await globalThis.__omnikeyTg?.syncSessionMirror?.(); } catch {}
}

export async function loadOAuthRefreshToken() {
  if (!globalThis.chrome?.storage?.local) return '';
  const res = await chrome.storage.local.get(OAUTH_REFRESH_ENV_KEY);
  return decryptSecretString(res[OAUTH_REFRESH_ENV_KEY]);
}

export async function clearOAuthRefreshToken() {
  if (!globalThis.chrome?.storage?.local) return;
  await chrome.storage.local.remove(OAUTH_REFRESH_ENV_KEY);
}

export async function hasOAuthRefreshToken() {
  if (!globalThis.chrome?.storage?.local) return false;
  const res = await chrome.storage.local.get(OAUTH_REFRESH_ENV_KEY);
  return Boolean(res[OAUTH_REFRESH_ENV_KEY]?.ct);
}

function base64Url(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function launchPkceCodeFlow(clientId, clientSecret, scopes, loginHint = '') {
  if (!globalThis.chrome?.identity?.launchWebAuthFlow) {
    throw new Error('Chrome Identity API পাওয়া যায়নি');
  }
  const redirectUri = chrome.identity.getRedirectURL();
  const verifierBytes = crypto.getRandomValues(new Uint8Array(48));
  const codeVerifier = base64Url(verifierBytes);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(codeVerifier));
  const codeChallenge = base64Url(new Uint8Array(digest));
  const state = base64Url(crypto.getRandomValues(new Uint8Array(18)));

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: scopes,
    access_type: 'offline',
    prompt: loginHint ? 'consent' : 'select_account consent',
    include_granted_scopes: 'true',
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
    state,
  });
  if (loginHint) params.set('login_hint', loginHint);
  const authUrl = `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;

  const responseUrl = await new Promise((resolve, reject) => {
    chrome.identity.launchWebAuthFlow({ url: authUrl, interactive: true }, (url) => {
      if (chrome.runtime.lastError || !url) {
        return reject(new Error(chrome.runtime.lastError?.message || 'সাইন-ইন বাতিল হয়েছে'));
      }
      resolve(url);
    });
  });

  const parsed = new URL(responseUrl);
  const sp = parsed.searchParams;
  if (sp.get('state') !== state) throw new Error('OAuth state মেলেনি');
  const err = sp.get('error');
  if (err) throw new Error(sp.get('error_description') || err);
  const code = sp.get('code');
  if (!code) throw new Error('Authorization code পাওয়া যায়নি');

  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    code,
    code_verifier: codeVerifier,
    redirect_uri: redirectUri,
    grant_type: 'authorization_code',
  });
  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  const tokenData = await tokenRes.json().catch(() => ({}));
  if (!tokenRes.ok || !tokenData.access_token) {
    throw new Error(tokenData.error_description || tokenData.error || `Token exchange ব্যর্থ (${tokenRes.status})`);
  }
  if (tokenData.refresh_token) {
    await saveOAuthRefreshToken(tokenData.refresh_token);
  }
  try {
    if (globalThis.chrome?.storage?.local) {
      await chrome.storage.local.remove(OAUTH_NEEDS_REAUTH_KEY);
    }
  } catch {}
  return {
    access_token: tokenData.access_token,
    expires_in: Number(tokenData.expires_in) || 3500,
    refresh_token: tokenData.refresh_token || '',
  };
}

let inflightRefresh = null;
export async function refreshWithPermanentToken(clientId) {
  if (inflightRefresh) return inflightRefresh;
  inflightRefresh = (async () => {
    const activeClientId = clientId || await resolveActiveClientId('');
    const refreshToken = await loadOAuthRefreshToken();
    const clientSecret = await loadOAuthClientSecret();
    if (!activeClientId || !refreshToken || !clientSecret) return null;

    const body = new URLSearchParams({
      client_id: activeClientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: 'refresh_token',
    });
    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.access_token) {
      await appendSyncLog({ kind: 'token', ok: false, note: data.error || `HTTP ${res.status}` });
      if (data.error === 'invalid_grant' || data.error === 'invalid_client') {
        await clearOAuthRefreshToken();
        try {
          if (globalThis.chrome?.storage?.local) {
            await chrome.storage.local.remove([BG_DRIVE_SESSION_KEY, 'dropkey_google_token_v8']);
            await chrome.storage.local.set({ [OAUTH_NEEDS_REAUTH_KEY]: true });
          }
        } catch {}
      }
      return { error: data.error || `http_${res.status}`, deadGrant: data.error === 'invalid_grant' || data.error === 'invalid_client' };
    }
    const expiresIn = Number(data.expires_in) || 3500;
    const expiresAt = Date.now() + expiresIn * 1000;
    const prev = (await loadBgDriveSession()) || {};
    const nextSession = { ...prev, token: data.access_token, expiresAt };
    await saveBgDriveSession(nextSession);
    if (globalThis.chrome?.storage?.local) {
      await chrome.storage.local.remove(OAUTH_NEEDS_REAUTH_KEY).catch(() => {});
      await chrome.storage.local.set({
        dropkey_google_token_v8: { accessToken: data.access_token, expiresAt },
      });
    }
    await appendSyncLog({ kind: 'token', ok: true, note: 'Access token refreshed' });
    return { access_token: data.access_token, expires_in: expiresIn, expiresAt, session: nextSession };
  })().finally(() => { inflightRefresh = null; });
  return inflightRefresh;
}
