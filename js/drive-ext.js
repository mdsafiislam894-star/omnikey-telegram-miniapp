// Chrome Extension MV3 Google Sign-In (chrome.identity.launchWebAuthFlow) + Drive appDataFolder helpers.
// Shares Google account + access token seamlessly with DropKey Vault and OMNIKEY Unified Sync.
import { GOOGLE_CLIENT_ID, SCOPES, BACKUP_FILE_NAME } from './config.js';
import {
  findNamedFile as coreFindNamedFile,
  downloadNamedFile as coreDownloadNamedFile,
  uploadNamedFile as coreUploadNamedFile,
  saveBgDriveSession,
  saveOAuthClientSecret,
  loadOAuthClientSecret,
  clearOAuthRefreshToken,
  clearAllBgAuthState,
  saveCustomClientId,
  BG_DRIVE_SESSION_KEY,
  OAUTH_NEEDS_REAUTH_KEY,
  hasOAuthRefreshToken,
  loadSyncLog,
  loadDeviceActivity,
  recordDeviceActivity,
  appendSyncLog,
  launchPkceCodeFlow,
  refreshWithPermanentToken,
} from './drive-core.js';

export { saveOAuthClientSecret, loadOAuthClientSecret, hasOAuthRefreshToken, loadSyncLog, loadDeviceActivity, recordDeviceActivity, appendSyncLog };

const SESSION_KEY = 'authpro.google.v1';
const CLIENT_OVERRIDE_KEY = 'authpro.clientid.v1';
const DROPKEY_TOKEN_KEY = 'dropkey_google_token_v8';
let session = loadSession(); // { token, expiresAt, sub, email, name, picture }

function loadSession() {
  try { return JSON.parse(localStorage.getItem(SESSION_KEY)) || null; } catch { return null; }
}

function mirrorDriveCredentials(s) {
  try {
    saveBgDriveSession(s ? {
      token: s.token,
      expiresAt: s.expiresAt,
      sub: s.sub || s.email || '',
      email: s.email || '',
      name: s.name || '',
      picture: s.picture || '',
    } : null);
  } catch {}
  try {
    if (globalThis.chrome?.storage?.local) {
      if (s && s.token) {
        chrome.storage.local.set({
          [DROPKEY_TOKEN_KEY]: { accessToken: s.token, expiresAt: s.expiresAt || (Date.now() + 3500 * 1000) },
        });
      } else {
        chrome.storage.local.remove([DROPKEY_TOKEN_KEY]);
      }
    }
  } catch {}
}

function saveSession(s) {
  session = s;
  if (s) localStorage.setItem(SESSION_KEY, JSON.stringify(s));
  else localStorage.removeItem(SESSION_KEY);
  mirrorDriveCredentials(s);
  globalThis.__omnikeyTg?.syncSessionMirror?.().catch?.(() => {});
}

export function reloadSessionFromStorage() {
  session = loadSession();
  return getUser();
}

export function clearLocalSessionOnly() {
  session = null;
  localStorage.removeItem(SESSION_KEY);
  mirrorDriveCredentials(null);
}

try {
  globalThis.chrome?.storage?.onChanged?.addListener?.((changes, area) => {
    if (area !== 'local') return;
    if ((changes[BG_DRIVE_SESSION_KEY] && !changes[BG_DRIVE_SESSION_KEY].newValue) || changes[OAUTH_NEEDS_REAUTH_KEY]?.newValue) {
      session = null;
      localStorage.removeItem(SESSION_KEY);
    }
  });
} catch {}

export function getClientId() {
  const override = (localStorage.getItem(CLIENT_OVERRIDE_KEY) || '').trim();
  if (override) return override;
  return GOOGLE_CLIENT_ID;
}

export function setClientIdOverride(id) {
  const clean = String(id || '').trim();
  if (clean) localStorage.setItem(CLIENT_OVERRIDE_KEY, clean);
  else localStorage.removeItem(CLIENT_OVERRIDE_KEY);
  saveCustomClientId(clean).catch(() => {});
}

// Mirror any pre-existing custom Client ID so the background Service Worker & DropKey use it too
try {
  const initOverride = (localStorage.getItem(CLIENT_OVERRIDE_KEY) || '').trim();
  if (initOverride) saveCustomClientId(initOverride).catch(() => {});
} catch {}

export function getRedirectUri() {
  if (globalThis.chrome?.identity?.getRedirectURL) {
    return chrome.identity.getRedirectURL();
  }
  return location.origin + '/';
}

export const isConfigured = () => {
  const cid = getClientId();
  return !!cid && !cid.startsWith('YOUR_CLIENT_ID');
};

export const getUser = () => {
  if (!session) session = loadSession();
  return session ? { sub: session.sub || session.email, email: session.email, name: session.name, picture: session.picture } : null;
};
export const hasValidToken = () => {
  if (!session) session = loadSession();
  return !!session && !!session.token && session.token !== 'pending' && session.expiresAt > Date.now() + 30000;
};
export const getAccessToken = () => (session?.token || '');
export async function getTokenHealth() {
  const perm = await hasOAuthRefreshToken().catch(() => false);
  const exp = Number(session?.expiresAt || 0);
  const remainingMin = exp > Date.now() ? Math.max(0, Math.round((exp - Date.now()) / 60000)) : 0;
  return { hasRefreshToken: perm, hasValidToken: hasValidToken(), expiresAt: exp, remainingMin };
}

export function adoptExternalSession(ext) {
  if (!ext || !ext.token) return getUser();
  saveSession({
    token: ext.token,
    expiresAt: ext.expiresAt || (Date.now() + 3500 * 1000),
    sub: ext.sub || ext.email || '',
    email: ext.email || '',
    name: ext.name || '',
    picture: ext.picture || '',
  });
  return getUser();
}

function launchOAuth(interactive) {
  return new Promise((resolve, reject) => {
    if (!globalThis.chrome?.identity?.launchWebAuthFlow) {
      return reject(new Error('Chrome Identity API পাওয়া যায়নি (এক্সটেনশন হিসেবে লোড করুন)'));
    }
    const redirectUri = getRedirectUri();
    const stateBytes = crypto.getRandomValues(new Uint8Array(18));
    const expectedState = Array.from(stateBytes, (b) => b.toString(16).padStart(2, '0')).join('');
    const params = new URLSearchParams({
      client_id: getClientId(),
      redirect_uri: redirectUri,
      response_type: 'token',
      scope: SCOPES,
      state: expectedState,
      include_granted_scopes: 'true',
      prompt: interactive ? 'select_account' : 'none',
    });
    if (session?.email) params.set('login_hint', session.email);
    const url = `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;

    chrome.identity.launchWebAuthFlow({ url, interactive }, (responseUrl) => {
      if (chrome.runtime.lastError || !responseUrl) {
        const msg = chrome.runtime.lastError?.message || 'সাইন-ইন বাতিল হয়েছে';
        return reject(new Error(msg));
      }
      const hash = new URL(responseUrl).hash.replace(/^#/, '');
      const sp = new URLSearchParams(hash);
      if (sp.get('state') && sp.get('state') !== expectedState) {
        return reject(new Error('OAuth state যাচাই ব্যর্থ'));
      }
      const token = sp.get('access_token');
      const err = sp.get('error');
      if (err || !token) return reject(new Error(sp.get('error_description') || err || 'টোকেন পাওয়া যায়নি'));
      resolve({ access_token: token, expires_in: Number(sp.get('expires_in')) || 3600 });
    });
  });
}

export async function signIn(interactive = true) {
  if (!isConfigured()) throw new Error('Google Client ID সেট করা নেই');
  let resp = null;
  if (!interactive) {
    // 1. Cookie-independent permanent refresh_token first (works even after PC restart or removing Gmail from browser!)
    resp = await refreshWithPermanentToken(getClientId());
    if (resp?.access_token && session) {
      saveSession({ ...session, token: resp.access_token, expiresAt: resp.expiresAt || (Date.now() + resp.expires_in * 1000) });
      return getUser();
    }
    if (resp?.deadGrant) {
      clearLocalSessionOnly();
      throw new Error('সেশন মেয়াদোত্তীর্ণ — আবার Google দিয়ে সাইন-ইন করুন');
    }
    // 2. Fallback to silent prompt=none web auth flow
    resp = await launchOAuth(false);
  } else {
    // Interactive sign-in: use PKCE Authorization Code Flow when Client Secret is saved -> gets PERMANENT refresh_token!
    const secret = await loadOAuthClientSecret();
    if (secret) {
      resp = await launchPkceCodeFlow(getClientId(), secret, SCOPES, session?.email || '');
    } else {
      resp = await launchOAuth(true);
    }
  }
  const info = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
    headers: { Authorization: `Bearer ${resp.access_token}` },
  }).then((r) => r.json());
  saveSession({
    token: resp.access_token,
    expiresAt: Date.now() + resp.expires_in * 1000,
    sub: info.sub || info.email || session?.sub || '',
    email: info.email || session?.email || '',
    name: info.name || session?.name || '',
    picture: info.picture || session?.picture || '',
  });
  return getUser();
}

export function signOut() {
  const tok = session?.token && session.token !== 'pending' ? session.token : '';
  if (tok) {
    fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(tok)}`, { method: 'POST' }).catch(() => {});
  }
  clearAllBgAuthState().catch(() => {});
  saveSession(null);
  try {
    globalThis.chrome?.runtime?.sendMessage?.({ type: 'OMNIKEY_UNIFIED_SIGN_OUT', skipRevoke: Boolean(tok) })?.catch?.(() => {});
  } catch {}
}

async function authHeader() {
  if (!session) session = loadSession();
  if (!session) throw new Error('Google সাইন-ইন করা নেই');
  if (!hasValidToken()) {
    try {
      await signIn(false);
    } catch (e) {
      throw new Error(e?.message || 'সেশন শেষ — Sync মেনু থেকে পুনরায় Google কানেক্ট করুন');
    }
  }
  return { Authorization: `Bearer ${session.token}` };
}

export const findNamedFile = (fileName) => coreFindNamedFile(fileName, authHeader);
export const downloadNamedFile = (fileName) => coreDownloadNamedFile(fileName, authHeader);
export const uploadNamedFile = (fileName, envelope) => coreUploadNamedFile(fileName, envelope, authHeader);
export const downloadBackup = () => coreDownloadNamedFile(BACKUP_FILE_NAME, authHeader);
export const uploadBackup = (envelope) => coreUploadNamedFile(BACKUP_FILE_NAME, envelope, authHeader);
