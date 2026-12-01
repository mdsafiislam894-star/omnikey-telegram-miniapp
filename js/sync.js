// Auto-sync orchestration: pull -> merge -> push, encrypted with the vault passphrase.
// Unified bundle (2FA + DropKey Vault + Safi Auto Fill + Mail) is lazy-loaded only during sync for 0 KB startup RAM.
import * as drive from './drive-ext.js';
import { saveBgPassphrase, loadBgPassphrase, clearBgPassphrase, recordDeviceActivity, appendSyncLog } from './drive-core.js';
import { encryptJson, decryptJson } from './crypto.js';
import { mergeVaults, pruneTombstones, saveVault } from './store.js';

export const UNIFIED_BUNDLE_FILE = 'voltkey_pro_bundle_v1.json';
const PASS_KEY = 'authpro.pass.v1';
const META_KEY = 'authpro.syncmeta.v1';

export const getPassphrase = () => localStorage.getItem(PASS_KEY) || '';
export const setPassphrase = (p) => {
  localStorage.setItem(PASS_KEY, p);
  saveBgPassphrase(p).catch(() => {});
  globalThis.__omnikeyTg?.syncSessionMirror?.().catch?.(() => {});
};
export const clearPassphrase = () => {
  localStorage.removeItem(PASS_KEY);
  clearBgPassphrase().catch(() => {});
  globalThis.__omnikeyTg?.syncSessionMirror?.().catch?.(() => {});
};
export async function hydratePassphraseFromStorage() {
  if (localStorage.getItem(PASS_KEY)) return localStorage.getItem(PASS_KEY);
  try {
    const p = await loadBgPassphrase();
    if (p) { localStorage.setItem(PASS_KEY, p); return p; }
  } catch {}
  return '';
}

export function getSyncMeta() {
  try { return JSON.parse(localStorage.getItem(META_KEY)) || {}; } catch { return {}; }
}
function setSyncMeta(m) { localStorage.setItem(META_KEY, JSON.stringify(m)); }

export async function remoteExists() {
  const [authRemote, unifiedFile] = await Promise.all([
    drive.downloadBackup().catch(() => null),
    drive.findNamedFile(UNIFIED_BUNDLE_FILE).catch(() => null),
  ]);
  return Boolean(authRemote || unifiedFile);
}

export async function syncUnifiedNow(ctx = {}, opts = {}) {
  const pass = getPassphrase();
  if (!pass || !drive.getUser()) return { ok: false, skipped: true };
  const { syncUnifiedBundleNow } = await import('./unified-backup.js');
  const syncCtx = {
    vault: ctx.vault,
    commit: ctx.commit,
    driveAdapter: {
      downloadNamedFile: drive.downloadNamedFile,
      uploadNamedFile: drive.uploadNamedFile,
      getPassphrase,
      hasToken: () => Boolean(drive.getUser()),
    },
  };
  const res = await syncUnifiedBundleNow(syncCtx, opts);
  if (syncCtx.vault && typeof ctx.onAuthProRestored === 'function') {
    ctx.onAuthProRestored(syncCtx.vault);
  }
  return res;
}

export async function syncNow(vault) {
  const pass = getPassphrase();
  if (!pass) throw new Error('ব্যাকআপ পাসফ্রেজ সেট করা নেই');
  const remote = await drive.downloadBackup();
  let merged = vault;
  let status = 'uploaded';
  if (remote) {
    const remoteVault = await decryptJson(remote.envelope, pass);
    merged = mergeVaults(vault, remoteVault);
    const same = JSON.stringify(sortKeys(merged)) === JSON.stringify(sortKeys(remoteVault));
    status = same ? 'unchanged' : 'merged';
  }
  pruneTombstones(merged);
  if (status !== 'unchanged') {
    const envelope = await encryptJson(merged, pass);
    await drive.uploadBackup(envelope);
  }
  saveVault(merged);
  const userEmail = drive.getUser()?.email || '';
  setSyncMeta({ lastSync: Date.now(), email: userEmail });
  recordDeviceActivity(userEmail).catch(() => {});
  appendSyncLog({ kind: 'sync', ok: true, note: `2FA sync (${status})` }).catch(() => {});
  return { vault: merged, status };
}

function sortKeys(v) {
  return {
    a: [...v.accounts].sort((x, y) => x.id.localeCompare(y.id)),
    d: Object.entries(v.deleted || {}).sort(([x], [y]) => x.localeCompare(y)),
  };
}

let timer = null;
export function scheduleSync(getVault, onResult, onError, delay = 2500) {
  clearTimeout(timer);
  timer = setTimeout(async () => {
    if (!drive.getUser() || !getPassphrase()) return;
    try {
      const r = await syncNow(getVault());
      onResult(r);
    } catch (e) { onError(e); }
  }, delay);
}
