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
    backupCodes: [],
    order: now,
    createdAt: now,
    updatedAt: now,
    ...fields,
    backupCodes: normalizeBackupCodes(fields?.backupCodes),
  };
}

export function sameSecret(a, b) {
  return a.secret.replace(/=/g, '') === b.secret.replace(/=/g, '') &&
    (a.issuer || '').toLowerCase() === (b.issuer || '').toLowerCase() &&
    (a.name || '').toLowerCase() === (b.name || '').toLowerCase();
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
    if (!cur || a.updatedAt > cur.updatedAt) map.set(a.id, a);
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
