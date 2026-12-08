// Minimal UI helpers: escaping, toast, modals, brand colors, offline MV3 QR SVG.
import { generateQrSvg } from './qrcode-local.js';
import { ic } from './icons.js';

export const $ = (sel, root = document) => root.querySelector(sel);
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const GOOGLE_G_SVG = `<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
  <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.55-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.56-5.15 3.56-8.65z"/>
  <path fill="#34A853" d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3c-1.07.72-2.45 1.14-4.06 1.14-3.12 0-5.77-2.11-6.72-4.95H1.29v3.1A12 12 0 0 0 12 24z"/>
  <path fill="#FBBC05" d="M5.28 14.28A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.56.38-2.28v-3.1H1.29A12 12 0 0 0 0 12c0 1.94.46 3.77 1.29 5.38l3.99-3.1z"/>
  <path fill="#EA4335" d="M12 4.77c1.76 0 3.34.61 4.59 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.62l3.99 3.1c.95-2.84 3.6-4.95 6.72-4.95z"/>
</svg>`;

// Toasts show a clean SVG status icon instead of text emoji (keeps the whole UI one icon style).
const EMOJI_RE = /\s*[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}]\uFE0F?/gu;
let toastTimer;
export function toast(msg, actionLabel, onAction, ms = 3200) {
  const el = $('#toast');
  const raw = String(msg ?? '');
  const clean = raw.replace(EMOJI_RE, '').trim() || raw;
  const kind = /ব্যর্থ|ভুল|পাওয়া যায়নি|যায়নি|error|fail/i.test(clean) ? 'warn' : /[\u2705\u2713\u2714]|সম্পন্ন|হয়েছে/.test(raw) ? 'checkCircle' : 'info';
  el.dataset.kind = kind === 'warn' ? 'warn' : kind === 'checkCircle' ? 'ok' : 'info';
  el.innerHTML = `<span class="t-ico">${ic(kind, 'sm')}</span><span class="t-msg">${esc(clean)}</span>` + (actionLabel ? `<button>${esc(actionLabel)}</button>` : '');
  el.classList.remove('hidden');
  if (actionLabel) el.querySelector('button').onclick = () => { el.classList.add('hidden'); onAction?.(); };
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), ms);
}

export function openModal(html, { onClose } = {}) {
  const root = $('#modalRoot');
  const overlay = document.createElement('div');
  overlay.className = 'overlay';
  overlay.innerHTML = `<div class="sheet">${html}</div>`;
  root.appendChild(overlay);
  attachPasswordEyes(overlay);
  const onKey = (e) => {
    if (!overlay.isConnected) return document.removeEventListener('keydown', onKey, true);
    if (e.key === 'Escape' && root.lastElementChild === overlay) { e.stopPropagation(); document.removeEventListener('keydown', onKey, true); close(); }
  };
  const close = () => { document.removeEventListener('keydown', onKey, true); overlay.remove(); onClose?.(); };
  document.addEventListener('keydown', onKey, true);
  overlay.addEventListener('mousedown', (e) => { if (e.target === overlay) close(); });
  return { el: overlay.firstElementChild, close };
}

export function confirmDialog(title, text, okLabel = 'নিশ্চিত', danger = false) {
  return new Promise((resolve) => {
    const m = openModal(`
      <h3>${esc(title)}</h3><p class="hint">${esc(text)}</p>
      <div class="row"><button class="btn" id="no">বাতিল</button>
      <button class="btn ${danger ? 'danger' : 'primary'}" id="yes">${esc(okLabel)}</button></div>`,
      { onClose: () => resolve(false) });
    m.el.querySelector('#no').onclick = () => m.close();
    m.el.querySelector('#yes').onclick = () => { resolve(true); m.close(); };
  });
}

export function inputDialog(title, { label = '', value = '', placeholder = '', type = 'text', okLabel = 'সেভ', hint = '' } = {}) {
  return new Promise((resolve) => {
    const m = openModal(`
      <h3>${esc(title)}</h3>
      ${hint ? `<p class="hint">${esc(hint)}</p>` : ''}
      <div class="field">
        ${label ? `<label>${esc(label)}</label>` : ''}
        <input id="inp" type="${esc(type)}" value="${esc(value)}" placeholder="${esc(placeholder)}" autocomplete="off">
      </div>
      <div class="row"><button class="btn" id="no">বাতিল</button>
      <button class="btn primary" id="yes">${esc(okLabel)}</button></div>`,
      { onClose: () => resolve(null) });
    const inp = m.el.querySelector('#inp');
    setTimeout(() => { inp.focus(); inp.select?.(); }, 50);
    const submit = () => { const v = inp.value; resolve(v); m.close(); };
    m.el.querySelector('#no').onclick = () => m.close();
    m.el.querySelector('#yes').onclick = submit;
    inp.onkeydown = (e) => { if (e.key === 'Enter') submit(); };
  });
}

const BRAND_COLORS = [
  [/google|gmail|youtube/i, '#dc2626'],
  [/github/i, '#a21caf'],
  [/facebook|meta/i, '#4f46e5'],
  [/binance/i, '#d97706'],
  [/aws|amazon/i, '#059669'],
  [/discord/i, '#5865f2'],
  [/microsoft|outlook|azure/i, '#2563eb'],
  [/apple|icloud/i, '#4b5563'],
  [/instagram/i, '#db2777'],
  [/telegram/i, '#0284c7'],
  [/cloudflare/i, '#ea580c'],
  [/steam/i, '#1d4ed8'],
];

const COLORS = ['#3b82f6', '#7c3aed', '#e11d48', '#d97706', '#059669', '#0891b2', '#db2777', '#6366f1'];

export function avatarColor(text) {
  const str = String(text || '?');
  for (const [re, col] of BRAND_COLORS) if (re.test(str)) return col;
  let h = 0;
  for (const c of str) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return COLORS[h % COLORS.length];
}

export function formatCode(code) {
  if (code.length === 6) return code.slice(0, 3) + ' ' + code.slice(3);
  if (code.length === 8) return code.slice(0, 4) + ' ' + code.slice(4);
  return code;
}

let sensitiveHook = null;
export const setSensitiveCopyHook = (fn) => { sensitiveHook = fn; };

function execCommandCopy(val) {
  let ta = null;
  const prevActive = document.activeElement;
  try {
    ta = document.createElement('textarea');
    ta.value = val;
    ta.setAttribute('readonly', '');
    ta.setAttribute('aria-hidden', 'true');
    ta.tabIndex = -1;
    ta.style.cssText = 'position:fixed;top:0;left:0;width:2px;height:2px;padding:0;border:0;outline:none;background:transparent;color:transparent;opacity:0.01;font-size:16px;pointer-events:none;z-index:-1;';
    document.body.appendChild(ta);
    ta.focus({ preventScroll: true });
    ta.select();
    try { ta.setSelectionRange(0, val.length); } catch {}
    const copied = Boolean(document.execCommand && document.execCommand('copy'));
    ta.remove();
    ta = null;
    if (prevActive && prevActive !== document.body && prevActive.isConnected) {
      try { prevActive.focus({ preventScroll: true }); } catch {}
    }
    return copied;
  } catch {
    try { ta?.remove(); } catch {}
    return false;
  }
}

// sensitive = true for 2FA codes: the clipboard is wiped again 30 s later (see guard.js).
export async function copyText(text, sensitiveOrOpts = false) {
  const val = String(text ?? '');
  if (!val) return false;
  const sensitive = typeof sensitiveOrOpts === 'boolean' ? sensitiveOrOpts : Boolean(sensitiveOrOpts?.sensitive);
  const autoMode = typeof sensitiveOrOpts === 'object' && sensitiveOrOpts?.auto === true;
  const isExtContext = typeof location !== 'undefined' && location.protocol === 'chrome-extension:';
  const hasFocus = typeof document.hasFocus === 'function' ? document.hasFocus() : true;
  const hasGesture = !navigator.userActivation || navigator.userActivation.isActive;

  let ok = false;
  // On mobile WebView, avoid silent background clipboard calls when unfocused so OS restrictions are never masked.
  if (!autoMode || isExtContext || hasFocus) {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(val);
        ok = true;
      }
    } catch {}
  }

  // Fallback via execCommand('copy'):
  // - Always allowed on user interaction or inside chrome-extension://
  // - In silent autoMode outside extensions, require focus + active user activation
  if (!ok && (!autoMode || isExtContext || (hasFocus && hasGesture))) {
    ok = execCommandCopy(val);
  }

  if (ok && sensitive) { try { sensitiveHook?.(); } catch {} }
  return ok;
}

export function download(filename, text, type = 'application/json') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

export async function qrSvg(text) {
  return generateQrSvg(text);
}

export function attachPasswordEyes(root = document) {
  root.querySelectorAll('input[type="password"]').forEach((inp) => {
    if (inp.dataset.eyeAttached) return;
    inp.dataset.eyeAttached = '1';
    const wrap = document.createElement('div');
    wrap.className = 'pw-wrap';
    inp.parentNode.insertBefore(wrap, inp);
    wrap.appendChild(inp);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'pw-eye';
    btn.title = 'পাসওয়ার্ড দেখুন / লুকান';
    btn.innerHTML = ic('eye');
    btn.onclick = () => {
      const show = inp.type === 'password';
      inp.type = show ? 'text' : 'password';
      btn.innerHTML = ic(show ? 'eyeOff' : 'eye');
      inp.focus();
    };
    wrap.appendChild(btn);
  });
}
