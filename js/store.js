// Local vault: accounts (with Smart Backup/Recovery Codes Vault + custom domains) + tombstones + recycle bin + groups.
// Merge is per-account "last write wins" using updatedAt, so edits/deletes
// made on different devices converge after sync.

const KEY = 'authpro.vault.v1';

export function uid() {
  const a = crypto.getRandomValues(new Uint8Array(9));
  return Array.from(a, (b) => b.toString(36).padStart(2, '0')).join('').slice(0, 14);
}

export function emptyVault() {
  return { v: 1, accounts: [], deleted: {}, trash: [], groups: [], meta: {}, updatedAt: 0 };
}

export function normalizeBackupCodes(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const out = [];
  for (const item of raw) {
    const code = typeof item === 'string' ? item.trim() : String(item?.code || '').trim();
    if (!code) continue;
    const key = code.toLowerCase().replace(/\s+/g, '');
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      code,
      used: !!(typeof item === 'object' && item?.used),
      usedAt: (typeof item === 'object' && item?.usedAt) ? item.usedAt : 0,
    });
  }
  return out;
}

// Ultra-smart recovery/backup code parser:
// Handles ANY pasted format cleanly:
// - GitHub: "a1b2c-d3e4f" (newline or space-separated)
// - Google: "1234 5678" (4+4 digit pairs, numbered "1. 1234 5678", or 8-digit)
// - Microsoft/AWS/Discord/Binance: "XXXXX-XXXXX-XXXXX", "xxxx-xxxx", 8-20 char tokens
// - Strips headers, bullets, numbering, timestamps, "[USED]" tags, commas, tabs, semicolons
export function parseBackupCodesText(text) {
  const raw = String(text || '').replace(/\r/g, '\n').trim();
  if (!raw) return [];

  const found = [];
  const pushCode = (code, used = false) => {
    const clean = String(code || '').trim().replace(/^[-•*·\u2022]+\s*/, '').replace(/[.,;]+$/, '');
    if (!clean || clean.length < 4) return;
    if (/^(recovery|backup|codes?|saved|github|google|microsoft|discord|binance|account|date|page|http|https|www|your|keep|these|safe|download|print)$/i.test(clean)) return;
    if (!/[0-9]/.test(clean) && !/-/.test(clean) && clean.length < 8) return;
    found.push({ code: clean, used });
  };

  const lines = raw.split('\n');
  for (let line of lines) {
    const isUsed = /\[?\bused\b\]?|ব্যবহৃত/i.test(line);
    line = line.replace(/\[?\bused\b\]?|ব্যবহৃত/gi, ' ').trim();
    if (!line) continue;
    // Skip obvious descriptive sentences (more than 5 alphabetic words with no digits/hyphens)
    if (/^[a-zA-Z\s:'",.!?()-]+$/.test(line) && line.split(/\s+/).length >= 4 && !/[a-z0-9]{4,}-[a-z0-9]{4,}/i.test(line)) {
      continue;
    }

    // Remove leading numbering like "1.", "01)", "#3", "3 -"
    line = line.replace(/^\s*(?:#?\d{1,2}[.)]\s+|[-•*·\u2022]\s+)/, '');

    // Split by commas, semicolons, pipes, tabs, or 2+ spaces first
    const segments = line.split(/[,;|\t]+|\s{2,}/).map((s) => s.trim()).filter(Boolean);
    for (const seg of segments) {
      // Case 1: Google-style paired 4-digit codes like "1234 5678" or "1234 5678 9012 3456"
      if (/^\d{4}(\s+\d{4})+$/.test(seg)) {
        const nums = seg.split(/\s+/);
        for (let i = 0; i < nums.length; i += 2) {
          if (nums[i + 1]) pushCode(`${nums[i]} ${nums[i + 1]}`, isUsed);
          else pushCode(nums[i], isUsed);
        }
        continue;
      }
      // Case 2: Single-line space-separated hyphenated or alphanumeric codes (e.g. "ab123-cd456 ef789-gh012")
      const tokens = seg.split(/\s+/).filter(Boolean);
      if (tokens.length > 1 && tokens.every((t) => /^[a-z0-9-]{4,32}$/i.test(t))) {
        for (const t of tokens) pushCode(t, isUsed);
        continue;
      }
      // Case 3: Extract code-like tokens inside a mixed line (e.g. "Code 1: ab123-cd456")
      const cleaned = seg.replace(/^(?:code|backup|recovery)\s*#?\d*\s*[:=-]\s*/i, '').trim();
      if (/^[a-z0-9][a-z0-9 -]{3,34}[a-z0-9]$/i.test(cleaned)) {
        pushCode(cleaned, isUsed);
      } else {
        const matches = cleaned.match(/[a-z0-9]{3,8}(?:-[a-z0-9]{3,8})+/gi) || cleaned.match(/\b\d{4}\s\d{4}\b/g) || cleaned.match(/\b[a-z0-9]{6,20}\b/gi) || [];
        for (const m of matches) pushCode(m, isUsed);
      }
    }
  }

  return normalizeBackupCodes(found);
}

export function loadVault(storage = globalThis.localStorage) {
  try {
    const raw = storage.getItem(KEY);
    if (!raw) return emptyVault();
    const parsed = JSON.parse(raw);
    if (parsed && parsed._inChromeLocal) return emptyVault();
    return { ...emptyVault(), ...parsed, trash: Array.isArray(parsed.trash) ? parsed.trash : [] };
  } catch {
    return emptyVault();
  }
}

export function saveVault(vault, storage = globalThis.localStorage) {
  vault.updatedAt = Date.now();
  try { pruneTombstones(vault); } catch {}
  try {
    if (globalThis.chrome?.storage?.local) {
      chrome.storage.local.set({ authproVault: vault });
    }
  } catch {}
  const json = JSON.stringify(vault);
  try {
    storage.setItem(KEY, json);
  } catch (e) {
    // localStorage 5MB quota exceeded — store lightweight marker; full vault is in chrome.storage.local
    try {
      storage.setItem(KEY, JSON.stringify({ _inChromeLocal: true, updatedAt: vault.updatedAt, version: vault.version || 1 }));
    } catch {}
  }
}

export function newAccount(fields) {
  const now = Date.now();
  return {
    id: uid(),
    type: 'totp',
    issuer: '',
    name: '',
    secret: '',
    pin: '',
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
    counter: 0,
    group: '',
    domains: '',
    pinned: false,
    note: '',
    useCount: 0,
    lastUsedAt: 0,
    order: now,
    createdAt: now,
    updatedAt: now,
    ...fields,
    useCount: Math.max(0, Number(fields?.useCount || 0) || 0),
    lastUsedAt: Math.max(0, Number(fields?.lastUsedAt || 0) || 0),
    backupCodes: normalizeBackupCodes(fields?.backupCodes),
  };
}

export function sameSecret(a, b) {
  return String(a?.secret || '').replace(/[=\s]+/g, '').toUpperCase() === String(b?.secret || '').replace(/[=\s]+/g, '').toUpperCase() &&
    (a.issuer || '').toLowerCase() === (b.issuer || '').toLowerCase() &&
    (a.name || '').toLowerCase() === (b.name || '').toLowerCase();
}

function normDomList(domainsStr) {
  return String(domainsStr || '').toLowerCase().split(/[\s,;]+/).map((d) => d.replace(/^www\./, '').trim()).filter(Boolean);
}

function baseDomLite(h) {
  const parts = String(h || '').toLowerCase().replace(/^www\./, '').split('.').filter(Boolean);
  if (parts.length <= 2) return parts.join('.');
  const t2 = parts.slice(-2).join('.');
  return /^(co|com|org|net|gov|edu|ac|gen|nom|ne)\.[a-z]{2,3}$/.test(t2) && parts.length >= 3 ? parts.slice(-3).join('.') : t2;
}

function normServiceKey(acc) {
  const iss = String(acc?.issuer || '').trim().toLowerCase().replace(/[^a-z0-9\u0980-\u09ff]/g, '');
  if (iss === 'gmail' || iss === 'googlemail') return 'google';
  if (iss === 'live' || iss === 'outlook' || iss === 'hotmail') return 'microsoft';
  if (iss) return iss;
  const nm = String(acc?.name || '').trim().toLowerCase();
  const dom = nm.includes('@') ? nm.split('@')[1] : '';
  if (dom === 'gmail.com' || dom === 'googlemail.com') return 'google';
  if (['outlook.com', 'hotmail.com', 'live.com', 'msn.com'].includes(dom)) return 'microsoft';
  const doms = normDomList(acc?.domains);
  if (doms.length) return baseDomLite(doms[0]).split('.')[0] || '';
  return '';
}

export function isSameAccountIdentity(a, b) {
  if (!a || !b) return false;
  const nameA = String(a.name || '').trim().toLowerCase();
  const nameB = String(b.name || '').trim().toLowerCase();
  if (nameA && nameB && nameA !== nameB) return false;
  if ((!nameA && nameB) || (nameA && !nameB)) return false;

  const svcA = normServiceKey(a);
  const svcB = normServiceKey(b);
  const domsA = new Set(normDomList(a.domains).map(baseDomLite));
  const domsB = new Set(normDomList(b.domains).map(baseDomLite));
  let domainOverlap = false;
  for (const d of domsA) if (d && domsB.has(d)) domainOverlap = true;

  if (svcA && svcB && svcA === svcB && (nameA || domainOverlap)) return true;
  if (domainOverlap && nameA && nameA === nameB) return true;
  return false;
}

export function findExistingAccountMatch(vault, candidate) {
  if (!vault?.accounts?.length || !candidate) return null;
  for (const a of vault.accounts) {
    if (sameSecret(a, candidate)) continue;
    if (isSameAccountIdentity(a, candidate)) return a;
  }
  return null;
}

/**
 * Updates ONLY the 2FA secret/parameters on an existing account card in-place,
 * preserving ID, backup/recovery codes, domains, group, pinned state, note, and list order.
 */
export function replaceAccountSecretInPlace(vault, targetId, nextFields = {}) {
  const a = vault?.accounts?.find((x) => x.id === targetId);
  if (!a) return null;
  const now = Date.now();
  const history = Array.isArray(a.secretHistory) ? a.secretHistory.slice() : [];
  if (a.secret && a.secret.replace(/[=\s]+/g, '').toUpperCase() !== String(nextFields.secret || '').replace(/[=\s]+/g, '').toUpperCase()) {
    history.unshift({
      secret: a.secret,
      type: a.type || 'totp',
      digits: a.digits || 6,
      algorithm: a.algorithm || 'SHA1',
      period: a.period || 30,
      replacedAt: now,
    });
  }
  const mergedDoms = Array.from(new Set([...normDomList(a.domains), ...normDomList(nextFields.domains)])).join(', ');
  const incomingBackups = normalizeBackupCodes(nextFields.backupCodes);
  const mergedBackups = incomingBackups.length
    ? normalizeBackupCodes([...normalizeBackupCodes(a.backupCodes), ...incomingBackups])
    : normalizeBackupCodes(a.backupCodes);

  a.secret = String(nextFields.secret || a.secret || '').trim();
  a.type = nextFields.type || a.type || 'totp';
  a.digits = nextFields.digits || a.digits || 6;
  a.algorithm = nextFields.algorithm || a.algorithm || 'SHA1';
  a.period = nextFields.period || a.period || 30;
  if (nextFields.pin !== undefined) a.pin = nextFields.pin;
  a.counter = Number(nextFields.counter ?? 0);
  if (!a.issuer && nextFields.issuer) a.issuer = nextFields.issuer;
  if (!a.name && nextFields.name) a.name = nextFields.name;
  if (!a.group && nextFields.group) a.group = nextFields.group;
  if (mergedDoms) a.domains = mergedDoms;
  if (mergedBackups.length) a.backupCodes = mergedBackups;
  a.secretHistory = history.slice(0, 5);
  a.rotatedAt = now;
  a.updatedAt = now;
  return a;
}

/**
 * Finds both exact-secret duplicates and same-(service, account) rotated duplicates
 * so user can cleanly collapse them into a single card keeping all recovery codes & newer secret.
 */
export function findDuplicateAccountPairs(vault) {
  const accounts = vault?.accounts || [];
  const pairs = [];
  const consumed = new Set();

  for (let i = 0; i < accounts.length; i++) {
    const a = accounts[i];
    if (consumed.has(a.id)) continue;
    for (let j = i + 1; j < accounts.length; j++) {
      const b = accounts[j];
      if (consumed.has(b.id)) continue;
      if (sameSecret(a, b) || isSameAccountIdentity(a, b)) {
        // Keep the entry that already holds recovery codes / older original card as the persistent host card,
        // or the newer updated entry's secret placed onto the primary metadata card!
        const aScore = (a.backupCodes?.length || 0) * 100 + (a.pinned ? 20 : 0) + (a.note ? 5 : 0);
        const bScore = (b.backupCodes?.length || 0) * 100 + (b.pinned ? 20 : 0) + (b.note ? 5 : 0);
        const keep = bScore > aScore ? b : a;
        const drop = keep === a ? b : a;
        pairs.push({ keep, drop });
        consumed.add(drop.id);
      }
    }
  }
  return pairs;
}

export function applyDuplicateAccountMerge(vault, pairs = findDuplicateAccountPairs(vault)) {
  if (!vault || !pairs.length) return 0;
  const nowDel = Date.now();
  const dropIds = new Set(pairs.map((p) => p.drop.id));
  vault.deleted = vault.deleted || {};

  for (const { keep, drop } of pairs) {
    const keepTs = Number(keep.updatedAt || keep.createdAt || 0);
    const dropTs = Number(drop.updatedAt || drop.createdAt || 0);
    // Preserve newer rotated secret while keeping all recovery codes, order & metadata on keep
    if (dropTs > keepTs && drop.secret && !sameSecret(keep, drop)) {
      replaceAccountSecretInPlace(vault, keep.id, drop);
    } else {
      const mergedDoms = Array.from(new Set([...normDomList(keep.domains), ...normDomList(drop.domains)])).join(', ');
      if (mergedDoms) keep.domains = mergedDoms;
      const mergedBackups = normalizeBackupCodes([...normalizeBackupCodes(keep.backupCodes), ...normalizeBackupCodes(drop.backupCodes)]);
      if (mergedBackups.length) keep.backupCodes = mergedBackups;
    }
    if (!keep.note && drop.note) keep.note = drop.note;
    if (!keep.group && drop.group) keep.group = drop.group;
    if (drop.pinned) keep.pinned = true;
    keep.updatedAt = nowDel;
    vault.deleted[drop.id] = nowDel;
  }
  vault.accounts = vault.accounts.filter((a) => !dropIds.has(a.id));
  return pairs.length;
}

export function addAccounts(vault, list) {
  let added = 0, skipped = 0;
  let baseOrder = Date.now();
  for (const f of list) {
    const acc = newAccount({ ...f, order: f.order ?? baseOrder++ });
    if (vault.accounts.some((x) => sameSecret(x, acc))) { skipped++; continue; }
    vault.accounts.push(acc);
    added++;
  }
  return { added, skipped };
}

export function updateAccount(vault, id, patch) {
  const a = vault.accounts.find((x) => x.id === id);
  if (!a) return null;
  const cleanPatch = { ...patch };
  if ('backupCodes' in cleanPatch) cleanPatch.backupCodes = normalizeBackupCodes(cleanPatch.backupCodes);
  Object.assign(a, cleanPatch, { updatedAt: Date.now() });
  return a;
}

export function deleteAccount(vault, id) {
  const i = vault.accounts.findIndex((x) => x.id === id);
  if (i === -1) return null;
  const [removed] = vault.accounts.splice(i, 1);
  const now = Date.now();
  vault.deleted[id] = now;
  vault.trash = (vault.trash || []).filter((x) => x.id !== id);
  vault.trash.unshift({ ...removed, deletedAt: now });
  return removed;
}

export function restoreAccount(vault, acc) {
  delete vault.deleted[acc.id];
  vault.trash = (vault.trash || []).filter((x) => x.id !== acc.id);
  const { deletedAt, ...clean } = acc;
  if (!vault.accounts.some((x) => x.id === clean.id)) {
    vault.accounts.push({ ...clean, updatedAt: Date.now() });
  }
}

export function permanentlyDeleteFromTrash(vault, id) {
  vault.trash = (vault.trash || []).filter((x) => x.id !== id);
  vault.deleted[id] = Math.max(vault.deleted[id] || 0, Date.now());
}

export function emptyTrash(vault) {
  const now = Date.now();
  for (const item of vault.trash || []) {
    vault.deleted[item.id] = Math.max(vault.deleted[item.id] || 0, now);
  }
  vault.trash = [];
}

export function moveAccountOrder(vault, id, direction, orderedIds = null) {
  const ids = orderedIds || [...vault.accounts]
    .sort((a, b) => (b.pinned - a.pinned) || (a.order - b.order))
    .map((a) => a.id);
  const idx = ids.indexOf(id);
  const targetIdx = idx + direction;
  if (idx === -1 || targetIdx < 0 || targetIdx >= ids.length) return false;

  const byId = new Map(vault.accounts.map((a) => [a.id, a]));
  const a = byId.get(ids[idx]);
  const b = byId.get(ids[targetIdx]);
  if (!a || !b || a.pinned !== b.pinned) return false;

  const now = Date.now();
  ids.forEach((cid, i) => {
    const item = byId.get(cid);
    if (item) item.order = (i + 1) * 1000;
  });
  const tmp = a.order;
  a.order = b.order;
  b.order = tmp;
  a.updatedAt = now;
  b.updatedAt = now;
  return true;
}

export function mergeVaults(local, remote) {
  const out = emptyVault();
  const deleted = { ...(remote.deleted || {}) };
  for (const [id, t] of Object.entries(local.deleted || {})) {
    deleted[id] = Math.max(deleted[id] || 0, t);
  }
  const map = new Map();
  for (const a of [...(remote.accounts || []), ...(local.accounts || [])]) {
    const cur = map.get(a.id);
    if (!cur) {
      map.set(a.id, a);
    } else {
      const mergedUse = Math.max(Number(cur.useCount || 0), Number(a.useCount || 0));
      const mergedLast = Math.max(Number(cur.lastUsedAt || 0), Number(a.lastUsedAt || 0));
      const winner = (a.updatedAt || 0) > (cur.updatedAt || 0) ? a : cur;
      map.set(a.id, { ...winner, useCount: mergedUse, lastUsedAt: mergedLast });
    }
  }
  for (const [id, a] of map) {
    if (deleted[id] && deleted[id] >= a.updatedAt) continue;
    out.accounts.push(a);
    delete deleted[id];
  }
  const activeIds = new Set(out.accounts.map((a) => a.id));
  const trashMap = new Map();
  for (const item of [...(remote.trash || []), ...(local.trash || [])]) {
    if (activeIds.has(item.id)) continue;
    if (deleted[item.id] && deleted[item.id] >= (item.deletedAt || 0)) continue;
    const cur = trashMap.get(item.id);
    if (!cur || (item.deletedAt || 0) > (cur.deletedAt || 0)) trashMap.set(item.id, item);
  }
  out.trash = Array.from(trashMap.values()).sort((a, b) => (b.deletedAt || 0) - (a.deletedAt || 0));
  out.deleted = deleted;
  out.groups = Array.from(new Set([...(remote.groups || []), ...(local.groups || [])]));
  out.meta = { ...(local.meta || {}), ...(remote.meta || {}) };
  if (local.meta?.mailClientId && !remote.meta?.mailClientId) out.meta.mailClientId = local.meta.mailClientId;
  out.updatedAt = Math.max(local.updatedAt || 0, remote.updatedAt || 0);
  return out;
}

export function pruneTombstones(vault, maxAgeMs = 90 * 864e5, trashAgeMs = 30 * 864e5) {
  const now = Date.now();
  const cutoff = now - maxAgeMs;
  for (const [id, t] of Object.entries(vault.deleted)) {
    if (t < cutoff) delete vault.deleted[id];
  }
  if (Array.isArray(vault.trash)) {
    const trashCutoff = now - trashAgeMs;
    vault.trash = vault.trash.filter((item) => (item.deletedAt || now) >= trashCutoff);
  }
}
