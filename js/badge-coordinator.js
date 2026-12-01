// Unified Action Badge & Tooltip Coordinator for VOLTKEY PRO
// Coordinates global alerts (Temp Mail unread + Safi deadlines) and per-tab overrides (DropKey phishing / site matches).

export function computeGlobalBadge({ mailUnread = 0, safiUrgent = 0, safiOverdue = false } = {}) {
  const m = Math.max(0, Number(mailUnread) || 0);
  const s = Math.max(0, Number(safiUrgent) || 0);
  const parts = ['OMNIKEY PRO'];
  if (m > 0) parts.push(`${m}টি নতুন মেইল`);
  if (s > 0) parts.push(`${s}টি ডেডলাইন${safiOverdue ? ' (জরুরি!)' : ''}`);

  let text = '';
  let color = '#10b981';
  if (m > 0) {
    text = m > 99 ? '99+' : String(m);
    color = safiOverdue ? '#dc2626' : '#10b981';
  } else if (s > 0) {
    text = s > 99 ? '99+' : String(s);
    color = safiOverdue ? '#c8394a' : '#c99a2e';
  }

  return { text, color, title: parts.join(' — ') };
}

const BADGE_STATE_KEY = 'vkBadgeState';

async function readBadgeState() {
  try {
    const res = await chrome.storage.local.get(BADGE_STATE_KEY);
    return res?.[BADGE_STATE_KEY] || { mailUnread: 0, safiUrgent: 0, safiOverdue: false };
  } catch {
    return { mailUnread: 0, safiUrgent: 0, safiOverdue: false };
  }
}

async function writeBadgeState(patch) {
  const next = { ...(await readBadgeState()), ...patch };
  try { await chrome.storage.local.set({ [BADGE_STATE_KEY]: next }); } catch {}
  return next;
}

export async function applyGlobalBadge(stateOverride = null) {
  const st = stateOverride || (await readBadgeState());
  const badge = computeGlobalBadge(st);
  try {
    if (chrome.action?.setBadgeText) {
      await chrome.action.setBadgeText({ text: badge.text });
      if (badge.text && chrome.action.setBadgeBackgroundColor) {
        await chrome.action.setBadgeBackgroundColor({ color: badge.color });
      }
      if (chrome.action.setTitle) {
        await chrome.action.setTitle({ title: badge.title });
      }
    }
  } catch {}
  return badge;
}

export async function updateGlobalMailBadge(unread) {
  const next = await writeBadgeState({ mailUnread: Math.max(0, Number(unread) || 0) });
  return applyGlobalBadge(next);
}

export async function updateGlobalSafiBadge(urgentCount, overdue = false) {
  const next = await writeBadgeState({ safiUrgent: Math.max(0, Number(urgentCount) || 0), safiOverdue: Boolean(overdue) });
  return applyGlobalBadge(next);
}

export async function applyTabBadge(tabId, { phishing = false, matchCount = 0 } = {}) {
  if (!tabId || !chrome.action?.setBadgeText) return;
  try {
    if (phishing) {
      await chrome.action.setBadgeText({ tabId, text: '!' });
      await chrome.action.setBadgeBackgroundColor({ tabId, color: '#dc2626' });
      if (chrome.action.setTitle) {
        await chrome.action.setTitle({ tabId, title: '⚠️ DropKey ফিশিং সতর্কতা — অটোফিল ব্লক করা হয়েছে!' });
      }
      return;
    }
    const n = Math.max(0, Number(matchCount) || 0);
    if (n > 0) {
      await chrome.action.setBadgeText({ tabId, text: n > 99 ? '99+' : String(n) });
      await chrome.action.setBadgeBackgroundColor({ tabId, color: '#2563eb' });
      if (chrome.action.setBadgeTextColor) await chrome.action.setBadgeTextColor({ tabId, color: '#ffffff' });
      if (chrome.action.setTitle) {
        const globalBadge = computeGlobalBadge(await readBadgeState());
        await chrome.action.setTitle({ tabId, title: `${globalBadge.title} · ${n}টি ভল্ট ম্যাচ` });
      }
      return;
    }
    // Pass null text for tabId so Chrome reverts this tab to the global Temp Mail / Safi badge
    await chrome.action.setBadgeText({ tabId, text: null }).catch(() => chrome.action.setBadgeText({ tabId, text: '' }));
    if (chrome.action.setTitle) {
      const globalBadge = computeGlobalBadge(await readBadgeState());
      await chrome.action.setTitle({ tabId, title: globalBadge.title });
    }
  } catch {}
}
