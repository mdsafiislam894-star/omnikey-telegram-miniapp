// Security layer (UI side): clipboard auto-clear, idle auto-lock, security audit.
import { openModal, esc } from './ui.js';
import { ic } from './icons.js';
import * as drive from './drive-ext.js';
import * as sync from './sync.js';

const SETTINGS_KEY = 'authpro.settings.v1';
export const CLIP_MS = 30000;
const readSettings = () => { try { return JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}'); } catch { return {}; } };

// ---------- clipboard: wipe a copied 2FA code after 30 s (even if the popup is already closed) ----------
let clipTimer;
let clipBarEl = null;
function showClipCountdownBar(ms) {
  try {
    if (!document?.body) return;
    if (clipBarEl) { clipBarEl.remove(); clipBarEl = null; }
    const bar = document.createElement('div');
    bar.className = 'm-copy-bar';
    const fill = document.createElement('i');
    fill.style.transitionDuration = `${Math.max(1000, Number(ms) || CLIP_MS)}ms`;
    bar.appendChild(fill);
    document.body.appendChild(bar);
    clipBarEl = bar;
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (clipBarEl === bar) bar.classList.add('run');
    }));
  } catch {}
}
function clearClipCountdownBar() {
  try {
    if (clipBarEl) { clipBarEl.remove(); clipBarEl = null; }
  } catch {}
}
export function armClipboardClear() {
  if (readSettings().clipClear === false) return;
  clearTimeout(clipTimer);
  showClipCountdownBar(CLIP_MS);
  clipTimer = setTimeout(() => {
    clearClipCountdownBar();
    try {
      if (navigator.clipboard?.writeText) navigator.clipboard.writeText(' ').catch(() => {});
    } catch {}
  }, CLIP_MS);
  try { chrome.runtime.sendMessage({ type: 'AP_CLIP_ARM', ms: CLIP_MS }, () => void chrome.runtime.lastError); } catch {}
}

// ---------- idle auto-lock ----------
export function startIdleLock(ctx) {
  let last = Date.now();
  let lastSessSync = 0;
  const mins = () => (ctx.settings.autoLockMin ?? 5);
  const $lockHidden = () => document.getElementById('lock')?.classList.contains('hidden');
  const bump = () => {
    last = Date.now();
    if (Date.now() - lastSessSync > 20000 && $lockHidden() && globalThis.chrome?.storage?.session) {
      lastSessSync = Date.now();
      chrome.storage.session.set({ authproUnlocked: true, authproLastActiveAt: lastSessSync }).catch?.(() => {});
    }
  };
  ['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach((e) => addEventListener(e, bump, { passive: true, capture: true }));
  const check = () => {
    if (!ctx.settings.pinHash || !mins()) return;
    if ($lockHidden() && Date.now() - last > mins() * 60000) ctx.lockNow();
  };
  setInterval(check, 5000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { check(); } });
}

// ---------- audit ----------
export function runAudit(ctx) {
  const v = ctx.vault, s = ctx.settings;
  const user = drive.getUser();
  const syncOn = !!user && !!sync.getPassphrase();
  const lastSync = sync.getSyncMeta().lastSync || 0;
  const lastExport = Number(localStorage.getItem('ap.lastExport') || 0);
  const lastBackup = Math.max(lastSync, lastExport);
  const days = lastBackup ? Math.floor((Date.now() - lastBackup) / 864e5) : null;

  const bySecret = new Map();
  for (const a of v.accounts) {
    const k = String(a.secret || '').replace(/[=\s]/g, '').toUpperCase();
    if (!k) continue;
    (bySecret.get(k) || bySecret.set(k, []).get(k)).push(a);
  }
  const dups = [...bySecret.values()].filter((g) => g.length > 1);
  const ungrouped = v.accounts.filter((a) => !a.issuer).length;

  const items = [
    { ok: !!s.pinHash, w: 25, title: 'PIN লক', good: 'PIN চালু আছে', bad: 'PIN নেই — যে কেউ পপআপ খুললেই কোড দেখতে পারবে' },
    { ok: syncOn, w: 20, title: 'এনক্রিপ্টেড সিঙ্ক', good: `Google Drive সিঙ্ক চালু (${user?.email || ''})`, bad: 'সিঙ্ক বন্ধ — ডিভাইস হারালে কোড হারাবেন' },
    {
      ok: days !== null && days <= 30, w: 25, title: 'ব্যাকআপ কতদিন আগের',
      good: days === 0 ? 'আজই ব্যাকআপ হয়েছে' : `${days} দিন আগে`,
      bad: days === null ? 'কোনো ব্যাকআপের রেকর্ড নেই' : `${days} দিন আগে — পুরনো হয়ে গেছে`,
    },
    { ok: !dups.length, w: 10, title: 'ডুপ্লিকেট অ্যাকাউন্ট', good: 'কোনো ডুপ্লিকেট নেই', bad: `${dups.length}টি সিক্রেট একাধিকবার আছে: ${dups.slice(0, 3).map((g) => g.map((a) => a.issuer || a.name).join(' = ')).join('; ')}` },
    { ok: s.clipClear !== false, w: 10, title: 'ক্লিপবোর্ড অটো-ক্লিয়ার', good: 'কপি করা কোড ৩০ সেকেন্ডে মুছে যায়', bad: 'বন্ধ আছে' },
    { ok: !!s.pinHash && (s.autoLockMin ?? 5) > 0, w: 10, title: 'অটো-লক', good: `${s.autoLockMin ?? 5} মিনিট নিষ্ক্রিয় থাকলে লক`, bad: s.pinHash ? 'বন্ধ আছে' : 'PIN ছাড়া অটো-লক চলে না' },
  ];
  const score = items.reduce((n, i) => n + (i.ok ? i.w : 0), 0);
  return { items, score, ungrouped, dups };
}

export function openAudit(ctx, { onFix } = {}) {
  const { items, score } = runAudit(ctx);
  const tone = score >= 85 ? 'ok' : score >= 55 ? 'warn' : 'bad';
  const label = score >= 85 ? 'চমৎকার' : score >= 55 ? 'মোটামুটি' : 'ঝুঁকিপূর্ণ';
  const m = openModal(`
    <h3>${ic('shieldCheck')} নিরাপত্তা অডিট</h3>
    <div class="audit-hero ${tone}">
      <div class="audit-ring" style="--p:${score}"><b>${score}</b><small>/১০০</small></div>
      <div><strong>${label}</strong><p class="hint" style="margin:2px 0 0">${items.filter((i) => !i.ok).length ? `${items.filter((i) => !i.ok).length}টি বিষয় ঠিক করা দরকার` : 'সব ঠিক আছে'}</p></div>
    </div>
    <div class="audit-list">
      ${items.map((i) => `<div class="audit-item ${i.ok ? 'ok' : 'bad'}">
        <span class="audit-ico">${ic(i.ok ? 'checkCircle' : 'warn', 'sm')}</span>
        <span><b>${esc(i.title)}</b><small>${esc(i.ok ? i.good : i.bad)}</small></span></div>`).join('')}
    </div>
    <div class="row">
      <button class="btn" id="auSec">${ic('lock', 'sm')} সেটিংস</button>
      <button class="btn primary" id="auSync">${ic('cloud', 'sm')} ব্যাকআপ/সিঙ্ক</button>
    </div>`);
  m.el.querySelector('#auSec').onclick = () => { m.close(); onFix?.('security'); };
  m.el.querySelector('#auSync').onclick = () => { m.close(); onFix?.('sync'); };
}
