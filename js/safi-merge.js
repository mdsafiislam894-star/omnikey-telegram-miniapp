// Non-destructive state & multi-profile merge helpers for Safi Auto-Fill.

export function mergeSafiProfile(currentProfile = {}, incomingProfile = {}, normalizeFn = null) {
  const cur = currentProfile && typeof currentProfile === 'object' ? currentProfile : {};
  const inc = incomingProfile && typeof incomingProfile === 'object' ? incomingProfile : {};
  const keys = new Set([...Object.keys(cur), ...Object.keys(inc)]);
  const out = {};
  for (const key of keys) {
    const c = cur[key] && typeof cur[key] === 'object' ? cur[key] : { en: String(cur[key] || ''), bn: '' };
    const i = inc[key] && typeof inc[key] === 'object' ? inc[key] : { en: String(inc[key] || ''), bn: '' };
    out[key] = {
      en: String(c.en || '').trim() ? String(c.en) : String(i.en || ''),
      bn: String(c.bn || '').trim() ? String(c.bn) : String(i.bn || ''),
    };
  }
  return normalizeFn ? normalizeFn(out) : out;
}

function isoMs(v) {
  const t = Date.parse(String(v || ''));
  return Number.isFinite(t) ? t : 0;
}

export function mergeSafiState(currentState = {}, incomingData = {}, hooks = {}) {
  const cur = currentState && typeof currentState === 'object' ? currentState : {};
  const inc = incomingData && typeof incomingData === 'object' ? incomingData : {};

  const out = {};
  if (inc.profile && typeof inc.profile === 'object' && !Array.isArray(inc.profile)) {
    out.profile = mergeSafiProfile(cur.profile, inc.profile, hooks.normalizeProfile);
  } else {
    out.profile = cur.profile ? (hooks.normalizeProfile ? hooks.normalizeProfile(cur.profile) : { ...cur.profile }) : {};
  }

  // Jobs: merge by id or identical applicationId, preferring newer updatedAt
  const normJob = hooks.normalizeJob || ((x) => (x && x.title ? { ...x } : null));
  const jobMap = new Map();
  for (const raw of [...(cur.jobApplications || []), ...(inc.jobApplications || [])]) {
    const j = normJob(raw);
    if (!j) continue;
    const prev = jobMap.get(j.id);
    if (!prev || isoMs(j.updatedAt) >= isoMs(prev.updatedAt)) {
      jobMap.set(j.id, prev ? { ...prev, ...j } : j);
    }
  }
  out.jobApplications = Array.from(jobMap.values()).slice(0, 100);

  // Reminders: union by id or (title + date)
  const normRem = hooks.normalizeReminder || ((x) => (x && x.title && x.date ? { ...x } : null));
  const remMap = new Map();
  for (const raw of [...(cur.reminders || []), ...(inc.reminders || [])]) {
    const r = normRem(raw);
    if (!r) continue;
    const key = r.id || `${String(r.title).toLowerCase()}::${r.date}`;
    if (!remMap.has(key)) remMap.set(key, r);
  }
  out.reminders = Array.from(remMap.values()).slice(-100);

  // Tracked apps: union by origin + path
  const appMap = new Map();
  const vUrl = hooks.validUrl || ((s) => {
    try { const u = new URL(s); return { origin: u.origin, path: u.pathname || '/' }; } catch { return null; }
  });
  for (const raw of [...(cur.trackedApps || []), ...(inc.trackedApps || [])]) {
    if (!raw || !raw.origin) continue;
    const parsed = vUrl(String(raw.origin) + String(raw.path || '/'));
    if (!parsed) continue;
    const k = `${parsed.origin}${parsed.path}`;
    if (!appMap.has(k)) appMap.set(k, parsed);
  }
  out.trackedApps = Array.from(appMap.values()).slice(0, 100);

  // Form mappings: deep merge per site selector, local wins
  const curMaps = cur.formMappings || {};
  const incMapsRaw = inc.formMappings ? (hooks.normalizeMappings ? hooks.normalizeMappings(inc.formMappings) : inc.formMappings) : {};
  const mergedMaps = {};
  for (const site of new Set([...Object.keys(curMaps), ...Object.keys(incMapsRaw)])) {
    mergedMaps[site] = { ...(incMapsRaw[site] || {}), ...(curMaps[site] || {}) };
  }
  out.formMappings = mergedMaps;

  // Settings: keep current user booleans, fill missing keys from incoming
  const curSet = cur.settings && typeof cur.settings === 'object' ? cur.settings : {};
  const incSet = inc.settings && typeof inc.settings === 'object' ? inc.settings : {};
  out.settings = { ...incSet, ...curSet };

  return out;
}

export function mergeSafiMultiProfiles(localStore, incomingList = [], normalizeProfileFn = null) {
  const base = localStore && Array.isArray(localStore.list) && localStore.list.length
    ? { activeId: localStore.activeId || localStore.list[0].id, list: localStore.list.map((p) => ({ ...p })) }
    : { activeId: 'base', list: [{ id: 'base', name: 'ব্যক্তিগত', profile: {} }] };

  for (const inc of Array.isArray(incomingList) ? incomingList : []) {
    if (!inc || !inc.name) continue;
    const existing = base.list.find((x) => (inc.id && x.id === inc.id) || String(x.name).trim().toLowerCase() === String(inc.name).trim().toLowerCase());
    if (existing) {
      existing.profile = mergeSafiProfile(existing.profile, inc.profile, normalizeProfileFn);
    } else {
      base.list.push({
        id: String(inc.id || Math.random().toString(36).slice(2, 9)),
        name: String(inc.name).slice(0, 60),
        profile: normalizeProfileFn ? normalizeProfileFn(inc.profile) : { ...(inc.profile || {}) },
      });
    }
  }
  return base;
}
