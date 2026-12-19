// VOLTKEY PRO — Unified .voltkey Local Bundle & Auto-Syncing Drive Snapshot (voltkey_pro_bundle_v1.json)
import { encryptJson, decryptJson } from './crypto.js';
import { mergeVaults as mergeAuthProVaults } from './store.js';
import { mergeSafiState, mergeSafiMultiProfiles } from './safi-merge.js';

export const UNIFIED_BUNDLE_FILE = 'voltkey_pro_bundle_v1.json';
const UNIFIED_FORMAT = 'voltkey-unified-bundle';
const UNIFIED_VERSION = 1;

const STORAGE_KEYS = [
  'clientId',
  'serverUrl',
  'recentAddrs',
  'vkSiteMailMap',
  'vkBlockedMailDomains',
  'profile',
  'ap.profiles.v1',
  'ap.docs.v1',
  'jobApplications',
  'reminders',
  'formMappings',
  'trackedApps',
  'settings',
  'vkUnifiedDirtyAt',
  'vkUnifiedLastSyncedAt',
  'vkDeviceActivity_v1',
  'omDisabledHosts_v1',
  'omMfsQuickFill_v1',
  'omCustomClientId_v1',
  'omLogin2faMap_v1',
  'authproSettings',
  'dropkey_settings_v8',
  'spectraTgAlertCfg_v1',
];

function cloneJson(v, fallback = null) {
  try {
    return v == null ? fallback : JSON.parse(JSON.stringify(v));
  } catch {
    return fallback;
  }
}

async function ensureDropKeyLibs() {
  if (!globalThis.DropKeyPSL) {
    try { await import('../dropkey/psl.js'); } catch (_) {}
  }
  if (!globalThis.DropKeyCrypto) {
    try { await import('../dropkey/crypto.js'); } catch (_) {}
  }
  if (!globalThis.DropKeyAuth) {
    try { await import('../dropkey/auth.js'); } catch (_) {}
  }
  return { C: globalThis.DropKeyCrypto || null, A: globalThis.DropKeyAuth || null };
}

function mergeSiteMailMaps(localMap = {}, remoteMap = {}) {
  const cur = localMap && typeof localMap === 'object' ? localMap : {};
  const rem = remoteMap && typeof remoteMap === 'object' ? remoteMap : {};
  const out = {};
  for (const host of new Set([...Object.keys(cur), ...Object.keys(rem)])) {
    const c = cur[host];
    const r = rem[host];
    if (!c) out[host] = cloneJson(r);
    else if (!r) out[host] = cloneJson(c);
    else out[host] = Number(r.updatedAt || 0) > Number(c.updatedAt || 0) ? cloneJson(r) : cloneJson(c);
  }
  return out;
}

function mergeDocsMap(localDocs = {}, remoteDocs = {}) {
  const cur = localDocs && typeof localDocs === 'object' ? localDocs : {};
  const rem = remoteDocs && typeof remoteDocs === 'object' ? remoteDocs : {};
  const out = {};
  const allSlots = new Set(['photo', 'sign', 'nid', 'cert', 'cv', ...Object.keys(cur), ...Object.keys(rem)]);
  for (const slot of allSlots) {
    const c = cur[slot] || null;
    const r = rem[slot] || null;
    if (!c && !r) continue;
    if (!c) out[slot] = cloneJson(r);
    else if (!r) out[slot] = cloneJson(c);
    else out[slot] = Number(r.updatedAt || 0) > Number(c.updatedAt || 0) ? cloneJson(r) : cloneJson(c);
  }
  return out;
}

export async function buildUnifiedPayload(ctx = {}, opts = {}) {
  const { C } = await ensureDropKeyLibs();
  const st = chrome.storage?.local ? await chrome.storage.local.get(STORAGE_KEYS) : {};

  let dropkeyData = null;
  if (opts.preloadedDropKey !== undefined) {
    dropkeyData = opts.preloadedDropKey;
  } else if (C && C.getSession && C.loadVault) {
    try {
      const sess = await C.getSession();
      if (sess && sess.key) {
        dropkeyData = await C.loadVault(sess.key, sess.storageKey);
      }
    } catch (_) {
      dropkeyData = null;
    }
  }

  const profilesStore = st['ap.profiles.v1'] && typeof st['ap.profiles.v1'] === 'object'
    ? st['ap.profiles.v1']
    : { activeId: 'base', list: [] };

  const rawDocs = st['ap.docs.v1'] && typeof st['ap.docs.v1'] === 'object' ? st['ap.docs.v1'] : {};
  const docs = {
    photo: rawDocs.photo || null,
    sign: rawDocs.sign || null,
    nid: rawDocs.nid || null,
    cert: rawDocs.cert || null,
    cv: rawDocs.cv || null,
  };
  for (const k of Object.keys(rawDocs)) {
    if (!(k in docs)) docs[k] = rawDocs[k];
  }

  const bundle = {
    format: UNIFIED_FORMAT,
    version: UNIFIED_VERSION,
    exportedAt: new Date().toISOString(),
    payload: {
      authpro: cloneJson(ctx.vault || { v: 1, accounts: [], deleted: {}, trash: [], groups: [], meta: {} }),
      dropkey: cloneJson(dropkeyData, null),
      tempmail: {
        clientId: String(st.clientId || '').startsWith('tg_') ? '' : String(st.clientId || ''),
        serverUrl: String(st.serverUrl || ''),
        recentAddrs: Array.isArray(st.recentAddrs) ? [...st.recentAddrs] : [],
        siteEmailMap: cloneJson(st.vkSiteMailMap, {}),
        blockedDomains: Array.isArray(st.vkBlockedMailDomains) ? [...st.vkBlockedMailDomains] : [],
      },
      safi: {
        profile: cloneJson(st.profile, {}),
        profiles: Array.isArray(profilesStore.list) ? cloneJson(profilesStore.list, []) : [],
        profilesActiveId: profilesStore.activeId || 'base',
        jobApplications: Array.isArray(st.jobApplications) ? cloneJson(st.jobApplications, []) : [],
        reminders: Array.isArray(st.reminders) ? cloneJson(st.reminders, []) : [],
        formMappings: cloneJson(st.formMappings, {}),
        trackedApps: Array.isArray(st.trackedApps) ? cloneJson(st.trackedApps, []) : [],
        settings: cloneJson(st.settings, {}),
      },
      docs,
      preferences: {
        disabledHosts: Array.isArray(st.omDisabledHosts_v1) ? [...st.omDisabledHosts_v1] : [],
        mfsQuickFill: cloneJson(st.omMfsQuickFill_v1, {}),
        customClientId: String(st.omCustomClientId_v1 || '').startsWith('tg_') ? '' : String(st.omCustomClientId_v1 || ''),
        login2faMap: cloneJson(st.omLogin2faMap_v1, {}),
        authproPrefs: (() => {
          const s = st.authproSettings || {};
          return {
            autoSubmit2fa: Boolean(s.autoSubmit2fa),
            autoSelect2faChallenge: s.autoSelect2faChallenge !== false,
            hideCodes: Boolean(s.hideCodes),
            privacyBlurOnBlur: Boolean(s.privacyBlurOnBlur),
            lockOnBlur: Boolean(s.lockOnBlur),
            showNextCode: s.showNextCode !== false,
            clipClear: s.clipClear !== false,
            siteAware: s.siteAware !== false,
          };
        })(),
        passkeyPrefs: (() => {
          const d = st.dropkey_settings_v8 || {};
          return {
            passkeyTrustMinutes: Number(d.passkeyTrustMinutes ?? 10),
            passkeyAlwaysPinHosts: Array.isArray(d.passkeyAlwaysPinHosts) ? [...d.passkeyAlwaysPinHosts] : [],
            passkeyNativeBypassHosts: Array.isArray(d.passkeyNativeBypassHosts) ? [...d.passkeyNativeBypassHosts] : [],
          };
        })(),
        tgAlertCfg: (() => {
          const t = st.spectraTgAlertCfg_v1 || {};
          return { enabled: Boolean(t.enabled), chatId: String(t.chatId || ''), botToken: String(t.botToken || '') };
        })(),
      },
      deviceActivity: Array.isArray(st.vkDeviceActivity_v1) ? cloneJson(st.vkDeviceActivity_v1, []) : [],
    },
  };

  return {
    bundle,
    hasLockedDropKey: !dropkeyData,
  };
}

export async function exportUnifiedBundleEnvelope(payloadOrBundle, passphrase, iterations) {
  if (!passphrase || String(passphrase).length < 8) {
    throw new Error('পাসফ্রেজ কমপক্ষে ৮ অক্ষরের হতে হবে');
  }
  const bundle = payloadOrBundle?.format === UNIFIED_FORMAT
    ? payloadOrBundle
    : {
        format: UNIFIED_FORMAT,
        version: UNIFIED_VERSION,
        exportedAt: new Date().toISOString(),
        payload: payloadOrBundle?.payload || payloadOrBundle || {},
      };
  return iterations != null
    ? encryptJson(bundle, passphrase, iterations)
    : encryptJson(bundle, passphrase);
}

export async function decryptUnifiedBundleEnvelope(envelope, passphrase) {
  const bundle = await decryptJson(envelope, passphrase);
  if (!bundle || bundle.format !== UNIFIED_FORMAT || !bundle.payload || typeof bundle.payload !== 'object') {
    throw new Error('অবৈধ Spectra ব্যাকআপ ফাইল');
  }
  return bundle;
}

async function mergeSafiNonDestructive(incomingSafi = {}, opts = {}) {
  if (!incomingSafi || typeof incomingSafi !== 'object') return;
  let mergedViaBg = false;
  if (typeof window !== 'undefined' && chrome.runtime?.id && chrome.runtime?.sendMessage) {
    try {
      const resp = await chrome.runtime.sendMessage({
        type: 'MERGE_ALL',
        data: incomingSafi,
        skipDirty: Boolean(opts.skipDirty),
      });
      mergedViaBg = Boolean(resp && resp.ok);
    } catch (_) {
      mergedViaBg = false;
    }
  }
  if (!mergedViaBg && chrome.storage?.local) {
    const cur = await chrome.storage.local.get([
      'profile',
      'jobApplications',
      'reminders',
      'trackedApps',
      'formMappings',
      'settings',
    ]);
    const next = mergeSafiState({
      profile: cur.profile || {},
      jobApplications: cur.jobApplications || [],
      reminders: cur.reminders || [],
      trackedApps: cur.trackedApps || [],
      formMappings: cur.formMappings || {},
      settings: cur.settings || {},
    }, incomingSafi);
    await chrome.storage.local.set({
      profile: next.profile,
      jobApplications: next.jobApplications,
      reminders: next.reminders,
      trackedApps: next.trackedApps,
      formMappings: next.formMappings,
      settings: next.settings,
    });
  }
  if (Array.isArray(incomingSafi.profiles) && chrome.storage?.local) {
    const res = await chrome.storage.local.get(['ap.profiles.v1']);
    const mergedProfiles = mergeSafiMultiProfiles(res['ap.profiles.v1'], incomingSafi.profiles);
    await chrome.storage.local.set({ 'ap.profiles.v1': mergedProfiles });
  }
}

function mergeDropKeyItemsById(localArr = [], remoteArr = [], deleted = {}) {
  const all = [...(Array.isArray(remoteArr) ? remoteArr : []), ...(Array.isArray(localArr) ? localArr : [])];
  for (const it of all) {
    if (it?.id && it.deletedAt) {
      const dts = Number(it.deletedAt) || 0;
      if (dts > (Number(deleted[it.id]) || 0)) deleted[it.id] = dts;
    }
  }
  const map = new Map();
  for (const it of all) {
    if (!it?.id) continue;
    const delTs = Number(deleted[it.id] || it.deletedAt || 0);
    const ts = Number(it.updatedAt || it.lastUsedAt || it.createdAt || 0);
    if (delTs > 0 && delTs >= ts) continue;
    const prev = map.get(it.id);
    if (!prev || ts >= Number(prev.updatedAt || prev.lastUsedAt || prev.createdAt || 0)) {
      map.set(it.id, cloneJson(it));
    }
  }
  return Array.from(map.values());
}

function mergeDropKeyVaults(localDk, remoteDk, AuthLib) {
  if (AuthLib && typeof AuthLib.mergeVaults === 'function') {
    const merged = AuthLib.mergeVaults(localDk || {}, remoteDk || {});
    if (Array.isArray(localDk?.items) || Array.isArray(remoteDk?.items)) {
      merged.items = mergeDropKeyItemsById(localDk?.items, remoteDk?.items, merged.deletedIds || {});
    }
    return merged;
  }
  const deleted = { ...(remoteDk?.deletedIds || {}), ...(localDk?.deletedIds || {}) };
  return {
    ...(remoteDk || {}),
    ...(localDk || {}),
    deletedIds: deleted,
    items: mergeDropKeyItemsById(localDk?.items, remoteDk?.items, deleted),
    logins: mergeDropKeyItemsById(localDk?.logins, remoteDk?.logins, deleted),
    passkeys: mergeDropKeyItemsById(localDk?.passkeys, remoteDk?.passkeys, deleted),
    cards: mergeDropKeyItemsById(localDk?.cards, remoteDk?.cards, deleted),
    identities: mergeDropKeyItemsById(localDk?.identities, remoteDk?.identities, deleted),
    notes: mergeDropKeyItemsById(localDk?.notes, remoteDk?.notes, deleted),
    updatedAt: Date.now(),
  };
}

export async function restoreUnifiedBundle(ctx = {}, decryptedBundle, opts = {}) {
  if (!decryptedBundle || !decryptedBundle.payload) {
    throw new Error('খালি বা অবৈধ বান্ডেল');
  }
  const p = decryptedBundle.payload;
  const { C, A } = await ensureDropKeyLibs();
  const report = {
    authproMerged: false,
    addedAuthPro: 0,
    dropkeyMerged: false,
    addedDropKey: 0,
    dropkeySkippedLocked: false,
    safiMerged: false,
    tempmailMerged: false,
    docsMerged: false,
    mergedDropKeyVault: undefined,
  };

  // 1. AuthPro
  if (p.authpro && ctx && ctx.vault) {
    const beforeLen = Array.isArray(ctx.vault.accounts) ? ctx.vault.accounts.length : 0;
    ctx.vault = mergeAuthProVaults(ctx.vault, p.authpro);
    const afterLen = Array.isArray(ctx.vault.accounts) ? ctx.vault.accounts.length : 0;
    report.addedAuthPro = Math.max(0, afterLen - beforeLen);
    if (typeof ctx.commit === 'function' && !opts.skipCommit) {
      ctx.commit({ skipUnifiedSchedule: true });
    }
    report.authproMerged = true;
  }

  // 2. DropKey (conflict-free per-item updatedAt + deletedAt tombstone merge when unlocked)
  if (p.dropkey) {
    let mergedDk = false;
    if (C && C.getSession && C.loadVault && C.saveVault) {
      try {
        const sess = await C.getSession();
        if (sess && sess.key) {
          const localDk = opts.localDropKeyVault || await C.loadVault(sess.key, sess.storageKey);
          const beforeDk = Array.isArray(localDk?.logins) ? localDk.logins.length : 0;
          const nextDk = mergeDropKeyVaults(localDk, p.dropkey, A);
          const afterDk = Array.isArray(nextDk?.logins) ? nextDk.logins.length : 0;
          report.addedDropKey = Math.max(0, afterDk - beforeDk);
          await C.saveVault(nextDk, sess.key, sess.salt, sess.storageKey);
          report.mergedDropKeyVault = nextDk;
          mergedDk = true;
        }
      } catch (_) {}
    }
    report.dropkeyMerged = mergedDk;
    report.dropkeySkippedLocked = !mergedDk;
  }

  // 3. Safi & multi-profiles
  if (p.safi) {
    await mergeSafiNonDestructive(p.safi, { skipDirty: Boolean(opts.skipDirty) });
    report.safiMerged = true;
  }

  // 4. TempMail & Docs
  if (chrome.storage?.local) {
    const cur = await chrome.storage.local.get([
      'clientId',
      'serverUrl',
      'recentAddrs',
      'vkSiteMailMap',
      'vkBlockedMailDomains',
      'ap.docs.v1',
      'omDisabledHosts_v1',
      'omMfsQuickFill_v1',
      'vkDeviceActivity_v1',
      'omCustomClientId_v1',
      'omLogin2faMap_v1',
      'authproSettings',
      'dropkey_settings_v8',
      'spectraTgAlertCfg_v1',
    ]);
    const tm = p.tempmail || {};
    const patch = {};

    if (p.tempmail) {
      const inTg = Boolean(globalThis.window?.__omnikeyTg?.isTelegram) || String(cur.clientId || '').startsWith('tg_');
      const incomingCid = String(tm.clientId || '');
      const validBrowserCid = incomingCid && !incomingCid.startsWith('tg_');
      const keepLocalClient = inTg || !(opts.restoreTempMailClientId === true) && Boolean(cur.clientId);
      if (!keepLocalClient && validBrowserCid) {
        patch.clientId = incomingCid;
        if (cur.clientId && String(cur.clientId) !== patch.clientId) {
          patch.activeAddr = '';
          patch.activeAddrId = '';
        }
      }
      if (!keepLocalClient && tm.serverUrl) patch.serverUrl = String(tm.serverUrl);
      else if (!cur.serverUrl && tm.serverUrl) patch.serverUrl = String(tm.serverUrl);

      patch.recentAddrs = Array.from(new Set([
        ...(Array.isArray(cur.recentAddrs) ? cur.recentAddrs : []),
        ...(Array.isArray(tm.recentAddrs) ? tm.recentAddrs : []),
      ].filter(Boolean))).slice(0, 30);

      patch.vkSiteMailMap = mergeSiteMailMaps(cur.vkSiteMailMap, tm.siteEmailMap);
      patch.vkBlockedMailDomains = Array.from(new Set([
        ...(Array.isArray(cur.vkBlockedMailDomains) ? cur.vkBlockedMailDomains : []),
        ...(Array.isArray(tm.blockedDomains) ? tm.blockedDomains : []),
      ].filter(Boolean))).slice(0, 50);
      report.tempmailMerged = true;
    }

    if (p.docs && typeof p.docs === 'object') {
      patch['ap.docs.v1'] = mergeDocsMap(cur['ap.docs.v1'], p.docs);
      report.docsMerged = true;
    }

    if (p.preferences && typeof p.preferences === 'object') {
      if (Array.isArray(p.preferences.disabledHosts)) {
        patch.omDisabledHosts_v1 = Array.from(new Set([
          ...(Array.isArray(cur.omDisabledHosts_v1) ? cur.omDisabledHosts_v1 : []),
          ...p.preferences.disabledHosts,
        ].filter(Boolean)));
      }
      if (p.preferences.mfsQuickFill && typeof p.preferences.mfsQuickFill === 'object') {
        const mergedMfs = { ...(p.preferences.mfsQuickFill || {}) };
        for (const [mk, mv] of Object.entries(cur.omMfsQuickFill_v1 || {})) {
          if (String(mv || '').trim()) mergedMfs[mk] = mv;
        }
        patch.omMfsQuickFill_v1 = mergedMfs;
      }
      if (!cur.omCustomClientId_v1 && p.preferences.customClientId) {
        patch.omCustomClientId_v1 = String(p.preferences.customClientId);
      }
      if (p.preferences.login2faMap && typeof p.preferences.login2faMap === 'object') {
        patch.omLogin2faMap_v1 = { ...(p.preferences.login2faMap || {}), ...(cur.omLogin2faMap_v1 || {}) };
      }
      if (p.preferences.authproPrefs && typeof p.preferences.authproPrefs === 'object') {
        patch.authproSettings = { ...(cur.authproSettings || {}), ...p.preferences.authproPrefs, pinHash: cur.authproSettings?.pinHash || '' };
      }
      if (p.preferences.passkeyPrefs && typeof p.preferences.passkeyPrefs === 'object') {
        const curDk = cur.dropkey_settings_v8 || {};
        const pp = p.preferences.passkeyPrefs;
        patch.dropkey_settings_v8 = {
          ...curDk,
          passkeyTrustMinutes: curDk.passkeyTrustMinutes ?? pp.passkeyTrustMinutes ?? 10,
          passkeyAlwaysPinHosts: Array.from(new Set([...(curDk.passkeyAlwaysPinHosts || []), ...(pp.passkeyAlwaysPinHosts || [])].filter(Boolean))),
          passkeyNativeBypassHosts: Array.from(new Set([...(curDk.passkeyNativeBypassHosts || []), ...(pp.passkeyNativeBypassHosts || [])].filter(Boolean))),
        };
      }
      if (p.preferences.tgAlertCfg && typeof p.preferences.tgAlertCfg === 'object' && !cur.spectraTgAlertCfg_v1?.botToken && p.preferences.tgAlertCfg.botToken) {
        patch.spectraTgAlertCfg_v1 = { ...p.preferences.tgAlertCfg };
      }
    }

    if (Array.isArray(decryptedBundle?.payload?.deviceActivity)) {
      const devMap = new Map();
      for (const d of [...(Array.isArray(cur.vkDeviceActivity_v1) ? cur.vkDeviceActivity_v1 : []), ...decryptedBundle.payload.deviceActivity]) {
        if (!d?.id) continue;
        const prev = devMap.get(d.id);
        if (!prev || Number(d.lastSyncAt || 0) >= Number(prev.lastSyncAt || 0)) devMap.set(d.id, d);
      }
      patch.vkDeviceActivity_v1 = Array.from(devMap.values()).sort((a, b) => Number(b.lastSyncAt || 0) - Number(a.lastSyncAt || 0)).slice(0, 8);
    }

    if (Object.keys(patch).length) {
      await chrome.storage.local.set(patch);
    }
  }

  return report;
}

export async function syncUnifiedBundleNow(ctx = {}, opts = {}) {
  const adapter = ctx.driveAdapter;
  if (!adapter || !adapter.downloadNamedFile || !adapter.uploadNamedFile || !adapter.getPassphrase) {
    throw new Error('Drive adapter পাওয়া যায়নি');
  }
  const hasToken = adapter.hasToken ? adapter.hasToken() : true;
  if (!hasToken) {
    return { ok: false, skipped: true, reason: 'not-signed-in' };
  }
  const pass = adapter.getPassphrase();
  if (!pass || String(pass).length < 8) {
    return { ok: false, skipped: true, reason: 'missing-passphrase' };
  }

  const localFirst = await buildUnifiedPayload(ctx);
  const rawRemote = await adapter.downloadNamedFile(UNIFIED_BUNDLE_FILE);
  const remoteEnv = rawRemote && rawRemote.envelope ? rawRemote.envelope : rawRemote;

  let preservedRemoteDropKey = false;
  let finalBundle = localFirst.bundle;
  let skipUpload = false;
  let rekeyedFromPrev = false;
  let diffSummary = { addedAuthPro: 0, addedDropKey: 0 };

  if (remoteEnv) {
    let remoteDec;
    try {
      remoteDec = await decryptUnifiedBundleEnvelope(remoteEnv, pass);
    } catch (firstErr) {
      if (opts.prevPassphrase && opts.prevPassphrase !== pass) {
        remoteDec = await decryptUnifiedBundleEnvelope(remoteEnv, opts.prevPassphrase);
        rekeyedFromPrev = true;
      } else {
        throw firstErr;
      }
    }
    const restoreRes = await restoreUnifiedBundle(ctx, remoteDec, {
      restoreTempMailClientId: Boolean(opts.restoreTempMailClientId),
      localDropKeyVault: localFirst.bundle.payload.dropkey || undefined,
      skipCommit: true,
      skipDirty: true,
    });
    diffSummary = {
      addedAuthPro: restoreRes.addedAuthPro || 0,
      addedDropKey: restoreRes.addedDropKey || 0,
    };
    const nextDropKey = restoreRes.dropkeyMerged
      ? restoreRes.mergedDropKeyVault
      : localFirst.bundle.payload.dropkey;

    const rebuilt = await buildUnifiedPayload(ctx, { preloadedDropKey: nextDropKey });
    finalBundle = rebuilt.bundle;

    // Locked-DropKey Read-Before-Write Preservation Guard
    if (!finalBundle.payload.dropkey && remoteDec.payload.dropkey) {
      finalBundle.payload.dropkey = cloneJson(remoteDec.payload.dropkey);
      preservedRemoteDropKey = true;
    }
    if (typeof ctx.commit === 'function') {
      ctx.commit({ skipUnifiedSchedule: true });
    }
    if (!opts.forceUpload && !rekeyedFromPrev) {
      try {
        if (JSON.stringify(finalBundle.payload) === JSON.stringify(remoteDec.payload)) {
          skipUpload = true;
        }
      } catch (_) {}
    }
  }

  if (!skipUpload) {
    const outEnv = await exportUnifiedBundleEnvelope(finalBundle, pass, ctx.iterations);
    await adapter.uploadNamedFile(UNIFIED_BUNDLE_FILE, outEnv);
  }

  const syncedAt = Date.now();
  if (chrome.storage?.local) {
    await chrome.storage.local.set({ vkUnifiedLastSyncedAt: syncedAt });
  }
  try { localStorage.setItem('vkUnifiedLastSync', new Date(syncedAt).toISOString()); } catch (_) {}

  return {
    ok: true,
    syncedAt,
    preservedRemoteDropKey,
    hasLockedDropKey: localFirst.hasLockedDropKey,
    unchanged: skipUpload,
    diffSummary,
  };
}
