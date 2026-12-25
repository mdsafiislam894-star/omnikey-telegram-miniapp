/**
 * DropKey Pro v10.0.0 — Unified AquaGlass v10 Feature Controller (popup.html & vault.html)
 * Powers:
 * - Multi-Item Vault (Cards, Identities, Secure Notes, BD Documents [NID/Passport/License], Developer Secrets [API/SSH/.env], Attachments)
 * - Multi-Profile Switcher (Personal / Work with independent lock timers)
 * - Bangla Passphrase (4,200+ words), Email Alias (+site / SimpleLogin / Addy.io), TOTP QR Scanner (BarcodeDetector)
 * - 30-Day Trash & Undo, Access/Audit Log, Per-Site Rules (always/ask/never & exact/base/regex/never)
 * - Watchtower Pro (Weekly Digest, Passkey Migration Assistant, JustDeleteMe Inactive Accounts, BD Doc Expiry, Auto-Fix URLs, /.well-known/change-password)
 * - Ctrl+K Command Palette & Bulk Operations (Tag / Move / Trash) in vault.html
 */
(function () {
  'use strict';

  const C = window.DropKeyCrypto;
  const H = window.DropKeyHealth;
  const DIR = window.DropKeyDirectories;
  const isFullVault = location.pathname.endsWith('vault.html');

  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function toast(msg) {
    const t = document.getElementById('toast');
    if (t) {
      t.textContent = msg;
      t.hidden = false;
      t.className = 'toast show';
      clearTimeout(t._tm);
      t._tm = setTimeout(() => { t.className = 'toast'; }, 2800);
    }
  }

  async function copySecret(text, label = 'কপি হয়েছে') {
    if (!text) return;
    let ok = false;
    try {
      await navigator.clipboard.writeText(text);
      ok = true;
    } catch (_) {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;';
        document.body.appendChild(ta);
        ta.select();
        ok = document.execCommand('copy');
        ta.remove();
      } catch (_) {}
    }
    if (!ok) return toast('কপি করা যায়নি');
    chrome.runtime.sendMessage({ t: 'schedule_clipboard_clear', expectedText: text }).catch(() => {});
    toast(`${label} (৩০ সেকেন্ড পর অটো-ক্লিয়ার হবে)`);
  }

  async function findTargetWebTab() {
    if (!chrome.tabs?.query) return null;
    try {
      const [cur] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (cur && cur.id && /^https?:\/\//i.test(cur.url || '')) return cur;
      const [lastAct] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
      if (lastAct && lastAct.id && /^https?:\/\//i.test(lastAct.url || '')) return lastAct;
      const all = await chrome.tabs.query({ windowType: 'normal' });
      const webTabs = (all || [])
        .filter(t => t && t.id && /^https?:\/\//i.test(t.url || ''))
        .sort((a, b) => Number(b.active) - Number(a.active) || Number(b.lastAccessed || 0) - Number(a.lastAccessed || 0));
      return webTabs[0] || null;
    } catch (_) {
      return null;
    }
  }

  async function askConfirmThreeWay(opts) {
    if (typeof window.dkConfirm === 'function') return await window.dkConfirm(opts);
    return await new Promise((resolve) => {
      ensureCardStyles();
      const box = document.createElement('div');
      box.className = 'dk-v10-ov';
      box.style.zIndex = '10060';
      box.innerHTML = `<div class="dk-v10-sheet" style="max-width:340px;padding:16px;gap:10px;">
        <strong style="font-size:14.5px;">${esc(opts.title || 'নিশ্চিত করুন')}</strong>
        <div style="font-size:12px;opacity:.85;line-height:1.45;">${esc(opts.sub || '')}</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button id="dkc-ok" style="flex:1;padding:8px;border-radius:10px;border:none;background:var(--grad-drop,#2563eb);color:#fff;font-weight:700;cursor:pointer;">${esc(opts.okLabel || 'নিশ্চিত করুন')}</button>
          ${opts.neutralLabel ? `<button id="dkc-mid" style="padding:8px 10px;border-radius:10px;border:1px solid var(--border);background:transparent;color:inherit;font-weight:700;cursor:pointer;">${esc(opts.neutralLabel)}</button>` : ''}
          <button id="dkc-no" style="padding:8px 10px;border-radius:10px;border:1px solid var(--border);background:transparent;color:inherit;font-weight:700;cursor:pointer;">বাতিল</button>
        </div>
      </div>`;
      document.body.appendChild(box);
      const end = (v) => { box.remove(); resolve(v); };
      box.querySelector('#dkc-ok').onclick = () => end(true);
      const mBtn = box.querySelector('#dkc-mid');
      if (mBtn) mBtn.onclick = () => end('no_cvv');
      box.querySelector('#dkc-no').onclick = () => end(opts.neutralLabel ? null : false);
    });
  }

  async function triggerExplicitPageFill(kind, id, closeSheet) {
    const tab = await findTargetWebTab();
    if (!tab || !tab.id) return toast('কোনো সক্রিয় ব্রাউজার ওয়েবপেজ ট্যাব পাওয়া যায়নি');

    let includeCvv = false;
    if (kind === 'card') {
      const choice = await askConfirmThreeWay({
        title: 'Spectra নিরাপত্তা নিশ্চিতকরণ',
        sub: 'আপনি কি এই পেজে কার্ডের CVV কোডসহ তথ্য ফিল করতে চান?',
        okLabel: 'CVV সহ ফিল',
        neutralLabel: 'CVV ছাড়া ফিল',
      });
      if (choice === null) return; // বাতিল করলে পেজে কিছুই ফিল হবে না
      includeCvv = choice === true;
    }

    await chrome.runtime.sendMessage({ t: 'authorize_explicit_fill', tabId: tab.id, kind, id }).catch(() => null);
    const payload = kind === 'card'
      ? { t: 'dk_fill_card', id, includeCvv }
      : { t: 'dk_fill_identity', id };

    let sentOk = false;
    try {
      await chrome.tabs.sendMessage(tab.id, payload);
      sentOk = true;
    } catch (_) {
      if (chrome.scripting?.executeScript) {
        try {
          await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, files: ['dropkey/content.js'] });
          await chrome.tabs.sendMessage(tab.id, payload);
          sentOk = true;
        } catch (_) {}
      }
    }

    if (!sentOk) {
      return toast('এই পেজে ফিল করা যায়নি — পেজটি একবার রিফ্রেশ করে আবার চেষ্টা করুন');
    }
    toast('✓ পেজে অটো-ফিল পাঠানো হয়েছে');
    if (closeSheet) closeSheet();
  }

  function ensureCardStyles() {
    if (document.getElementById('dk-v10-card-css')) return;
    const st = document.createElement('style');
    st.id = 'dk-v10-card-css';
    st.textContent = `
      .dk-v10-ov { position:fixed;inset:0;z-index:9999;background:rgba(10,15,32,.62);backdrop-filter:blur(8px);display:flex;align-items:center;justify-content:center;padding:8px; }
      .dk-v10-sheet { background:var(--surface-solid,var(--surface,#fff));color:var(--text,#0f172a);border:1px solid var(--border,rgba(148,163,184,.32));border-radius:18px;width:100%;max-width:430px;max-height:92vh;display:flex;flex-direction:column;box-shadow:0 24px 54px rgba(2,6,23,.38);overflow:hidden; }
      .dk-v10-head { flex:none;flex-shrink:0;display:flex;align-items:center;justify-content:space-between;gap:8px;padding:10px 14px;border-bottom:1px solid var(--border-soft,rgba(148,163,184,.22));background:linear-gradient(135deg,color-mix(in srgb,var(--accent,#2563eb) 8%,transparent),transparent); }
      .dk-v10-tabs-bar { flex:none;flex-shrink:0;padding:8px 13px 7px;border-bottom:1px solid var(--border-soft,rgba(148,163,184,.18));background:var(--surface-solid,var(--surface,#fff)); }
      .dk-v10-sync-pill { font-size:10px;font-weight:700;padding:2px 8px;border-radius:999px;background:var(--accent-soft,rgba(37,99,235,.12));color:var(--accent,#2563eb);display:inline-flex;align-items:center;gap:4px;white-space:nowrap;flex-shrink:0; }
      .dk-v10-sync-pill.syncing { background:rgba(245,158,11,.15);color:#d97706; }
      .dk-v10-sync-pill.ok { background:rgba(16,185,129,.15);color:#059669; }
      .dk-v10-body { flex:1 1 auto;min-height:0;padding:10px 13px 13px;overflow-y:auto;font-size:12px;display:flex;flex-direction:column;gap:9px; }
      .dk-mi-tabs { display:flex;flex-wrap:wrap;gap:5px; }
      .dk-mi-tab { flex:0 0 auto;padding:4px 8.5px;border-radius:999px;border:1px solid var(--border,rgba(148,163,184,.35));background:transparent;color:var(--text,#0f172a);cursor:pointer;font-size:10.5px;line-height:1.25;font-weight:700;transition:all .16s ease;white-space:nowrap; }
      .dk-mi-tab.on { background:var(--grad-drop,linear-gradient(135deg,#2563eb,#1d4ed8));color:#fff;border-color:transparent;box-shadow:0 4px 12px var(--accent-glow,rgba(37,99,235,.32)); }
      .dk-card-topbar { display:flex;align-items:center;justify-content:space-between;gap:8px; }
      .dk-card-add-btn { padding:6px 11px;border-radius:10px;border:none;background:var(--grad-drop,linear-gradient(135deg,#2563eb,#1d4ed8));color:#fff;font-size:11.5px;font-weight:700;cursor:pointer;display:inline-flex;align-items:center;gap:5px;box-shadow:0 4px 12px var(--accent-glow,rgba(37,99,235,.28));transition:transform .14s ease; }
      .dk-card-add-btn:active { transform:scale(.96); }
      .dk-bank-card { position:relative;border-radius:15px;padding:12px 13px 10px;color:#fff;overflow:hidden;box-shadow:0 10px 24px rgba(2,6,23,.24),inset 0 1px 0 rgba(255,255,255,.26);border:1px solid rgba(255,255,255,.16);transition:transform .16s ease; }
      .dk-bank-card::before { content:"";position:absolute;inset:0;background:radial-gradient(circle at 88% 12%,rgba(255,255,255,.24),transparent 48%),radial-gradient(circle at 12% 95%,rgba(255,255,255,.12),transparent 42%);pointer-events:none; }
      .dk-card-th-graphite { background:linear-gradient(135deg,#1e293b 0%,#0f172a 60%,#020617 100%); }
      .dk-card-th-ocean { background:linear-gradient(135deg,#0284c7 0%,#1d4ed8 55%,#1e1b4b 100%); }
      .dk-card-th-royal { background:linear-gradient(135deg,#7c3aed 0%,#4f46e5 55%,#1e1b4b 100%); }
      .dk-card-th-gold { background:linear-gradient(135deg,#d97706 0%,#92400e 58%,#451a03 100%); }
      .dk-card-th-emerald { background:linear-gradient(135deg,#059669 0%,#0f766e 58%,#064e3b 100%); }
      .dk-card-th-rose { background:linear-gradient(135deg,#e11d48 0%,#9f1239 58%,#4c0519 100%); }
      .dk-bc-top { position:relative;display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px; }
      .dk-bc-title-wrap { min-width:0;display:flex;align-items:center;gap:7px; }
      .dk-bc-chip { width:24px;height:18px;border-radius:4px;background:linear-gradient(135deg,#fde68a,#f59e0b 65%,#b45309);border:1px solid rgba(255,255,255,.45);position:relative;flex:none;box-shadow:inset 0 0 0 1px rgba(0,0,0,.18); }
      .dk-bc-chip::after { content:"";position:absolute;inset:4px 3px;border:1px solid rgba(0,0,0,.22);border-radius:2px; }
      .dk-bc-name { font-weight:700;font-size:12.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-shadow:0 1px 2px rgba(0,0,0,.3); }
      .dk-bc-type { font-size:9px;font-weight:800;letter-spacing:.6px;padding:2px 6px;border-radius:999px;background:rgba(255,255,255,.18);border:1px solid rgba(255,255,255,.22);text-transform:uppercase; }
      .dk-bc-num { position:relative;font-family:ui-monospace,"SF Mono",Menlo,monospace;font-size:14.5px;font-weight:700;letter-spacing:1.3px;margin:6px 0 8px;display:flex;align-items:center;justify-content:space-between;gap:6px;cursor:pointer;text-shadow:0 1px 2px rgba(0,0,0,.3); }
      .dk-bc-meta { position:relative;display:flex;align-items:flex-end;justify-content:space-between;gap:8px;font-size:10.5px; }
      .dk-bc-lbl { font-size:8.5px;opacity:.7;text-transform:uppercase;letter-spacing:.5px;display:block; }
      .dk-bc-val { font-weight:700;font-size:11px;white-space:nowrap; }
      .dk-bc-bar { position:relative;display:flex;flex-wrap:wrap;align-items:center;gap:4px;margin-top:9px;padding-top:8px;border-top:1px solid rgba(255,255,255,.16); }
      .dk-bc-pill { padding:4px 7px;border-radius:7px;border:1px solid rgba(255,255,255,.22);background:rgba(255,255,255,.14);color:#fff;font-size:10px;font-weight:700;cursor:pointer;backdrop-filter:blur(4px);transition:background .12s; }
      .dk-bc-pill:hover { background:rgba(255,255,255,.25); }
      .dk-bc-pill.fill { background:#ffffff;color:#0f172a;border-color:transparent; }
      .dk-bc-pill.danger { background:rgba(239,68,68,.28);border-color:rgba(252,165,165,.45); }
      .dk-swatches { display:flex;gap:6px;align-items:center; }
      .dk-swatch { width:22px;height:22px;border-radius:999px;border:2px solid transparent;cursor:pointer;box-shadow:inset 0 1px 2px rgba(255,255,255,.35);transition:transform .12s; }
      .dk-swatch.on { border-color:var(--text,#0f172a);transform:scale(1.12);box-shadow:0 0 0 2px var(--surface,#fff) inset; }
      .dk-inp { width:100%;padding:8px 10px;border-radius:10px;border:1px solid var(--border,#cbd5e1);background:var(--surface,#fff);color:inherit;font-size:12px;box-sizing:border-box;outline:none;transition:border-color .15s; }
      .dk-inp:focus { border-color:var(--accent,#2563eb); }
      .dk-form-grid { display:grid;grid-template-columns:1fr 1fr;gap:6px; }
      .dk-form-grid3 { display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px; }
      .dk-luhn-tag { font-size:10px;font-weight:700;padding:1px 6px;border-radius:999px; }
      .dk-luhn-ok { background:rgba(16,185,129,.15);color:#059669; }
      .dk-luhn-bad { background:rgba(245,158,11,.15);color:#d97706; }
    `;
    document.head.appendChild(st);
  }

  function detectCardBrand(num) {
    const d = String(num || '').replace(/\D/g, '');
    if (/^4/.test(d)) return 'Visa';
    if (/^(5[1-5]|222[1-9]|22[3-9]\d|2[3-6]\d\d|27[01]\d|2720)/.test(d)) return 'Mastercard';
    if (/^3[47]/.test(d)) return 'Amex';
    if (/^6(?:011|5|4[4-9])/.test(d)) return 'Discover';
    if (/^62/.test(d)) return 'UnionPay';
    return 'Card';
  }

  function formatCardNumber(num) {
    const d = String(num || '').replace(/\D/g, '').slice(0, 19);
    if (/^3[47]/.test(d)) {
      return [d.slice(0, 4), d.slice(4, 10), d.slice(10, 15)].filter(Boolean).join(' ');
    }
    return d.replace(/(.{4})/g, '$1 ').trim();
  }

  function luhnCheck(num) {
    const d = String(num || '').replace(/\D/g, '');
    if (d.length < 13) return false;
    let sum = 0, alt = false;
    for (let i = d.length - 1; i >= 0; i--) {
      let n = d.charCodeAt(i) - 48;
      if (alt) { n *= 2; if (n > 9) n -= 9; }
      sum += n;
      alt = !alt;
    }
    return sum % 10 === 0;
  }

  function brandBadgeSvg(brand) {
    if (brand === 'Mastercard') {
      return `<svg width="28" height="18" viewBox="0 0 28 18" style="flex:none"><circle cx="10" cy="9" r="7" fill="#eb001b" opacity=".92"/><circle cx="18" cy="9" r="7" fill="#f79e1b" opacity=".9"/><path d="M14 3.4a7 7 0 0 0 0 11.2 7 7 0 0 0 0-11.2z" fill="#ff5f00"/></svg>`;
    }
    if (brand === 'Visa') {
      return `<span style="font-weight:900;font-style:italic;font-size:13px;letter-spacing:.5px;color:#fff;text-shadow:0 1px 2px rgba(0,0,0,.35);">VISA</span>`;
    }
    if (brand === 'Amex') {
      return `<span style="font-weight:800;font-size:10px;padding:2px 5px;border-radius:4px;background:rgba(255,255,255,.22);letter-spacing:.4px;">AMEX</span>`;
    }
    return `<span style="font-weight:700;font-size:10.5px;opacity:.9;">${esc(brand || 'CARD')}</span>`;
  }

  function setModalSyncBadge(state, label) {
    const el = document.getElementById('dk-v10-sync-pill');
    if (!el) return;
    el.className = 'dk-v10-sync-pill ' + (state || '');
    el.textContent = label || '';
  }

  async function withVault(mutator) {
    const sess = await C.getSession();
    if (!sess) { toast('আগে ভল্ট আনলক বা সাইন-ইন করুন'); return null; }
    if (!mutator) return { sess, vault: await C.loadVault(sess.key, sess.storageKey) };
    const { vault } = await C.mutateVault(sess, mutator);
    try { await chrome.storage.local.set({ vkUnifiedDirtyAt: Date.now() }); } catch (_) {}
    chrome.runtime.sendMessage({ t: 'refresh_badge' }).catch(() => {});
    try { window.dispatchEvent(new CustomEvent('dk-vault-changed', { detail: { vault } })); } catch (_) {}
    try {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({ type: 'VOLTKEY_DIRTY_SYNC' }, location.origin);
      }
    } catch (_) {}

    if (sess.account && sess.account.provider === 'google') {
      setModalSyncBadge('syncing', '☁️ সিঙ্ক হচ্ছে…');
      (async () => {
        let synced = false;
        try {
          const r = await chrome.runtime.sendMessage({ t: 'trigger_cloud_sync', interactive: false });
          synced = Boolean(r && (r.synced || r.ok));
        } catch (_) {}
        if (!synced && window.DropKeyAuth && window.DropKeyAuth.syncWithGoogleDrive) {
          try {
            const dr = await window.DropKeyAuth.syncWithGoogleDrive(null, vault, sess.key, sess.salt, {
              interactive: false, email: sess.account.email || '', storageKey: sess.storageKey
            });
            synced = Boolean(dr && dr.synced);
          } catch (_) {}
        }
        setModalSyncBadge(synced ? 'ok' : '', synced ? '☁️ অটো-সিঙ্কড ✓' : '💾 সেভড (সিঙ্ক অপেক্ষমাণ)');
      })();
    }
    return { sess, vault };
  }

  // ==================== SHARED MODAL FACTORY ====================
  function openV10Modal(title, bodyHtml, onBind, opts = {}) {
    ensureCardStyles();
    let ov = document.getElementById('dk-v10-modal-ov');
    if (ov) ov.remove();
    ov = document.createElement('div');
    ov.id = 'dk-v10-modal-ov';
    ov.className = 'dk-v10-ov';
    ov.innerHTML = `
      <div class="dk-v10-sheet">
        <div class="dk-v10-head">
          <div style="display:flex;align-items:center;gap:7px;min-width:0;">
            <strong style="font-size:12.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(title)}</strong>
            ${opts.showSyncPill ? '<span id="dk-v10-sync-pill" class="dk-v10-sync-pill ok">☁️ অটো-সিঙ্ক চালু</span>' : ''}
          </div>
          <button id="dk-v10-mclose" style="background:transparent;border:none;font-size:18px;cursor:pointer;color:inherit;flex:none;">✕</button>
        </div>
        ${opts.subHeaderHtml ? `<div class="dk-v10-tabs-bar">${opts.subHeaderHtml}</div>` : ''}
        <div id="dk-v10-mbody" class="dk-v10-body">${bodyHtml}</div>
      </div>`;
    document.body.appendChild(ov);
    const onVaultExt = opts.onVaultChanged || null;
    if (onVaultExt) window.addEventListener('dk-vault-changed', onVaultExt);
    const close = () => {
      if (onVaultExt) window.removeEventListener('dk-vault-changed', onVaultExt);
      ov.remove();
    };
    ov.querySelector('#dk-v10-mclose').onclick = close;
    ov.addEventListener('click', (e) => { if (e.target === ov) close(); });
    if (onBind) onBind(ov.querySelector('#dk-v10-mbody'), close);
  }

  // ==================== 1. MULTI-ITEM VAULT MANAGER (CARDS, IDENTITY, NOTES, BD DOCS, DEV SECRETS) ====================
  async function openMultiItemHub(initialTab = 'cards') {
    const data = await withVault();
    if (!data) return;
    const { sess, vault } = data;
    const isGoogle = Boolean(sess && sess.account && sess.account.provider === 'google');

    openV10Modal('Spectra Wallet & ওয়েব সিক্রেট', `
      <div id="dk-mi-main" style="display:flex;flex-direction:column;gap:8px;"></div>
    `, (body, close) => {
      let activeTab = initialTab;
      let curVault = vault;
      let cardFormOpen = false;
      let editingCardId = null;
      let otherFormOpen = false;
      const revealedCards = new Set();

      const onLiveVaultSync = (ev) => {
        if (!document.getElementById('dk-v10-modal-ov')) {
          window.removeEventListener('dk-vault-changed', onLiveVaultSync);
          return;
        }
        const nv = ev?.detail?.vault;
        if (!nv || nv === curVault) return;
        curVault = nv;
        if (!cardFormOpen && !otherFormOpen) renderTab();
      };
      window.addEventListener('dk-vault-changed', onLiveVaultSync);
      const origOv = document.getElementById('dk-v10-modal-ov');
      if (origOv) {
        const cleanup = () => window.removeEventListener('dk-vault-changed', onLiveVaultSync);
        const oldClose = origOv.querySelector('#dk-v10-mclose').onclick;
        origOv.querySelector('#dk-v10-mclose').onclick = () => { cleanup(); oldClose?.(); };
        origOv.addEventListener('click', (e) => { if (e.target === origOv) cleanup(); });
        const escClean = (e) => { if (e.key === 'Escape') { cleanup(); document.removeEventListener('keydown', escClean); } };
        document.addEventListener('keydown', escClean);
      }

      if (!isGoogle) setModalSyncBadge('', '💾 লোকাল ভল্ট');

      function renderTabsBar() {
        const tabs = [
          { id: 'cards', label: `💳 কার্ড (${(curVault.cards || []).length})` },
          { id: 'identities', label: `🏠 ঠিকানা (${(curVault.identities || []).length})` },
          { id: 'notes', label: `📝 নোট (${(curVault.notes || []).length})` },
          { id: 'documents', label: `🇧🇩 ডকুমেন্ট (${(curVault.documents || []).length})` },
          { id: 'developerItems', label: `💻 Dev (${(curVault.developerItems || []).length})` }
        ];
        const bar = document.getElementById('dk-mi-tabs');
        if (!bar) return;
        bar.innerHTML = tabs.map(t => `<button data-tab="${t.id}" class="dk-mi-tab ${t.id === activeTab ? 'on' : ''}">${t.label}</button>`).join('');
        bar.querySelectorAll('button').forEach(b => b.onclick = () => {
          activeTab = b.dataset.tab;
          cardFormOpen = false;
          editingCardId = null;
          otherFormOpen = false;
          renderTab();
        });
      }

      function cardPreviewMarkup({ name, holderName, number, expMonth, expYear, brand, cardType, theme }) {
        const digits = String(number || '').replace(/\D/g, '');
        const last4 = digits.slice(-4) || '••••';
        const formatted = digits ? formatCardNumber(digits) : '•••• •••• •••• ••••';
        const expText = `${expMonth || 'MM'}/${expYear ? String(expYear).slice(-2) : 'YY'}`;
        return `
          <div class="dk-bank-card dk-card-th-${esc(theme || 'graphite')}">
            <div class="dk-bc-top">
              <div class="dk-bc-title-wrap">
                <div class="dk-bc-chip"></div>
                <span class="dk-bc-name">${esc(name || 'My Smart Card')}</span>
                <span class="dk-bc-type">${esc(cardType || 'Virtual')}</span>
              </div>
              ${brandBadgeSvg(brand || detectCardBrand(digits))}
            </div>
            <div class="dk-bc-num"><span>${esc(digits ? formatted : '•••• •••• •••• ' + last4)}</span></div>
            <div class="dk-bc-meta">
              <div><span class="dk-bc-lbl">Card Holder</span><span class="dk-bc-val">${esc((holderName || 'NAME ON CARD').toUpperCase())}</span></div>
              <div style="text-align:right;"><span class="dk-bc-lbl">Expires</span><span class="dk-bc-val">${esc(expText)}</span></div>
            </div>
          </div>`;
      }

      function renderCardsSection(mainEl) {
        const cards = curVault.cards || [];
        if (cardFormOpen) {
          const editing = editingCardId ? cards.find(c => c.id === editingCardId) : null;
          const draft = {
            name: editing?.name || '',
            holderName: editing?.holderName || '',
            number: editing?.number || '',
            expMonth: editing?.expMonth || '',
            expYear: editing?.expYear ? String(editing.expYear).replace(/\D/g, '').slice(-2) : '',
            cvv: editing?.cvv || '',
            billingZip: editing?.billingZip || '',
            note: editing?.note || '',
            brand: editing?.brand || '',
            cardType: editing?.cardType || 'Virtual',
            theme: editing?.theme || 'ocean'
          };
          const themes = [
            { id: 'ocean', bg: 'linear-gradient(135deg,#0284c7,#1d4ed8)' },
            { id: 'graphite', bg: 'linear-gradient(135deg,#334155,#0f172a)' },
            { id: 'royal', bg: 'linear-gradient(135deg,#7c3aed,#4f46e5)' },
            { id: 'gold', bg: 'linear-gradient(135deg,#d97706,#92400e)' },
            { id: 'emerald', bg: 'linear-gradient(135deg,#059669,#0f766e)' },
            { id: 'rose', bg: 'linear-gradient(135deg,#e11d48,#9f1239)' }
          ];
          mainEl.innerHTML = `
            <div class="dk-card-topbar">
              <button id="dk-card-back" style="padding:5px 10px;border-radius:9px;border:1px solid var(--border);background:transparent;color:inherit;font-size:11.5px;font-weight:700;cursor:pointer;">← কার্ড তালিকা</button>
              <strong style="font-size:12px;">${editing ? '✏️ কার্ড আপডেট করুন' : '💳 নতুন কার্ড যোগ করুন'}</strong>
            </div>
            <div id="dk-card-live-preview">${cardPreviewMarkup(draft)}</div>
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:2px 0;">
              <span style="font-size:11px;font-weight:600;opacity:.75;">কার্ড রঙ:</span>
              <div class="dk-swatches" id="dk-theme-swatches">
                ${themes.map(th => `<button type="button" class="dk-swatch ${draft.theme === th.id ? 'on' : ''}" data-th="${th.id}" style="background:${th.bg};"></button>`).join('')}
              </div>
              <select id="fc-type" class="dk-inp" style="width:auto;padding:4px 8px;font-size:11px;font-weight:700;">
                <option value="Virtual" ${draft.cardType === 'Virtual' ? 'selected' : ''}>Virtual</option>
                <option value="Debit" ${draft.cardType === 'Debit' ? 'selected' : ''}>Debit</option>
                <option value="Credit" ${draft.cardType === 'Credit' ? 'selected' : ''}>Credit</option>
              </select>
            </div>
            <input id="fc-name" class="dk-inp" value="${esc(draft.name)}" placeholder="কার্ডের নাম (যেমন: Bybit Virtual / BRAC Visa)">
            <input id="fc-holder" class="dk-inp" value="${esc(draft.holderName)}" placeholder="কার্ডহোল্ডারের নাম (যেমন: MD SAFI)">
            <div style="position:relative;">
              <input id="fc-num" class="dk-inp" inputmode="numeric" value="${esc(formatCardNumber(draft.number))}" placeholder="কার্ড নম্বর (৪৪৪৪ ৪৪৪৪ ৪৪৪৪ ৪৪৪৪)" style="font-family:monospace;padding-right:78px;">
              <span id="fc-luhn" class="dk-luhn-tag" style="position:absolute;right:7px;top:50%;transform:translateY(-50%);display:none;"></span>
            </div>
            <div class="dk-form-grid3">
              <input id="fc-mm" class="dk-inp" inputmode="numeric" maxlength="2" value="${esc(draft.expMonth)}" placeholder="MM">
              <input id="fc-yy" class="dk-inp" inputmode="numeric" maxlength="2" value="${esc(String(draft.expYear || '').replace(/\D/g, '').slice(-2))}" placeholder="YY">
              <input id="fc-cvv" class="dk-inp" type="password" inputmode="numeric" maxlength="4" value="${esc(draft.cvv)}" placeholder="CVV">
            </div>
            <div class="dk-form-grid">
              <input id="fc-zip" class="dk-inp" value="${esc(draft.billingZip)}" placeholder="Billing ZIP (ঐচ্ছিক)">
              <input id="fc-note" class="dk-inp" value="${esc(draft.note)}" placeholder="নোট (যেমন: USD কার্ড)">
            </div>
            <button id="fc-save" style="padding:9px;border-radius:11px;border:none;background:var(--grad-drop,linear-gradient(135deg,#2563eb,#1d4ed8));color:#fff;font-weight:700;cursor:pointer;font-size:12.5px;box-shadow:0 6px 16px var(--accent-glow,rgba(37,99,235,.3));">
              ${editing ? '💾 কার্ড আপডেট ও সিঙ্ক করুন' : '+ ভল্টে কার্ড সেভ করুন'}
            </button>
          `;

          const updatePreview = () => {
            const rawNum = mainEl.querySelector('#fc-num').value;
            const digits = rawNum.replace(/\D/g, '');
            draft.name = mainEl.querySelector('#fc-name').value.trim();
            draft.holderName = mainEl.querySelector('#fc-holder').value.trim();
            draft.number = digits;
            draft.expMonth = mainEl.querySelector('#fc-mm').value.replace(/\D/g, '').slice(0, 2);
            draft.expYear = mainEl.querySelector('#fc-yy').value.replace(/\D/g, '').slice(-2);
            draft.brand = detectCardBrand(digits);
            draft.cardType = mainEl.querySelector('#fc-type').value;
            mainEl.querySelector('#dk-card-live-preview').innerHTML = cardPreviewMarkup(draft);
            const luhnEl = mainEl.querySelector('#fc-luhn');
            if (digits.length >= 13) {
              const valid = luhnCheck(digits);
              luhnEl.style.display = 'inline-block';
              luhnEl.className = 'dk-luhn-tag ' + (valid ? 'dk-luhn-ok' : 'dk-luhn-bad');
              luhnEl.textContent = valid ? `✓ ${draft.brand}` : `${draft.brand} ?`;
            } else {
              luhnEl.style.display = 'none';
            }
          };

          mainEl.querySelector('#fc-num').addEventListener('input', (e) => {
            const formatted = formatCardNumber(e.target.value);
            e.target.value = formatted;
            updatePreview();
          });
          ['#fc-name', '#fc-holder', '#fc-mm', '#fc-yy'].forEach(sel => mainEl.querySelector(sel).addEventListener('input', updatePreview));
          mainEl.querySelector('#fc-yy').addEventListener('paste', (e) => {
            const raw = (e.clipboardData?.getData('text') || '').replace(/\D/g, '');
            if (raw.length >= 2) {
              e.preventDefault();
              mainEl.querySelector('#fc-yy').value = raw.slice(-2);
              updatePreview();
            }
          });
          mainEl.querySelector('#fc-mm').addEventListener('paste', (e) => {
            const raw = (e.clipboardData?.getData('text') || '').trim();
            const m = raw.match(/^(\d{1,2})\s*[\/\-]\s*(\d{2,4})(?:\s*[\/\-]\s*(\d{3,4}))?$/);
            if (!m) return;
            e.preventDefault();
            mainEl.querySelector('#fc-mm').value = m[1].padStart(2, '0').slice(-2);
            mainEl.querySelector('#fc-yy').value = m[2].slice(-2);
            if (m[3]) mainEl.querySelector('#fc-cvv').value = m[3];
            updatePreview();
          });
          mainEl.querySelector('#fc-type').onchange = updatePreview;
          mainEl.querySelectorAll('#dk-theme-swatches .dk-swatch').forEach(sw => {
            sw.onclick = () => {
              draft.theme = sw.dataset.th;
              mainEl.querySelectorAll('#dk-theme-swatches .dk-swatch').forEach(x => x.classList.toggle('on', x === sw));
              updatePreview();
            };
          });
          mainEl.querySelector('#dk-card-back').onclick = () => { cardFormOpen = false; editingCardId = null; renderTab(); };
          mainEl.querySelector('#fc-save').onclick = async () => {
            const digits = mainEl.querySelector('#fc-num').value.replace(/\D/g, '');
            if (digits.length < 12) return toast('সঠিক কার্ড নম্বর দিন (কমপক্ষে ১২ ডিজিট)');
            let mm = mainEl.querySelector('#fc-mm').value.replace(/\D/g, '').slice(0, 2);
            if (mm.length === 1) mm = '0' + mm;
            let yy = mainEl.querySelector('#fc-yy').value.replace(/\D/g, '');
            if (yy.length >= 2) yy = yy.slice(-2);
            else if (yy.length === 1) yy = '0' + yy;
            const now = Date.now();
            const payload = {
              id: editing ? editing.id : crypto.randomUUID(),
              name: mainEl.querySelector('#fc-name').value.trim() || `${detectCardBrand(digits)} ${digits.slice(-4)}`,
              holderName: mainEl.querySelector('#fc-holder').value.trim(),
              number: digits,
              expMonth: mm,
              expYear: yy,
              cvv: mainEl.querySelector('#fc-cvv').value.trim(),
              billingZip: mainEl.querySelector('#fc-zip').value.trim(),
              note: mainEl.querySelector('#fc-note').value.trim(),
              brand: detectCardBrand(digits),
              cardType: mainEl.querySelector('#fc-type').value,
              theme: draft.theme || 'ocean',
              createdAt: editing ? (editing.createdAt || now) : now,
              updatedAt: now
            };
            const r = await withVault(v => {
              v.cards = v.cards || [];
              const idx = editing ? v.cards.findIndex(c => c.id === editing.id) : -1;
              if (idx >= 0) v.cards[idx] = payload;
              else v.cards.unshift(payload);
              C.recordAccess(v, editing ? 'update' : 'create', 'cards', payload.id, payload.name);
            });
            if (r) {
              curVault = r.vault;
              cardFormOpen = false;
              editingCardId = null;
              renderTab();
              toast(editing ? 'কার্ড আপডেট ও এনক্রিপ্ট সেভ হয়েছে ✓' : 'নতুন কার্ড ভল্টে এনক্রিপ্ট সেভ হয়েছে ✓');
            }
          };
          updatePreview();
          return;
        }

        mainEl.innerHTML = `
          <div class="dk-card-topbar">
            <span style="font-size:11px;opacity:.75;">সুরক্ষিত AES-256-GCM কার্ড ওয়ালেট</span>
            <button id="dk-open-new-card" class="dk-card-add-btn">+ নতুন কার্ড যোগ করুন</button>
          </div>
          <div id="dk-cards-stack" style="display:flex;flex-direction:column;gap:9px;"></div>
        `;
        mainEl.querySelector('#dk-open-new-card').onclick = () => { editingCardId = null; cardFormOpen = true; renderTab(); };
        const stack = mainEl.querySelector('#dk-cards-stack');
        if (!cards.length) {
          stack.innerHTML = `
            <div style="text-align:center;padding:24px 14px;border:1.5px dashed var(--border,#cbd5e1);border-radius:16px;opacity:.8;">
              <div style="font-size:26px;margin-bottom:4px;">💳</div>
              <div style="font-weight:700;margin-bottom:4px;">এখনো কোনো কার্ড সেভ নেই</div>
              <div style="font-size:11px;opacity:.75;">উপরের <strong>+ নতুন কার্ড যোগ করুন</strong> বাটনে চাপুন — সব ব্রাউজার ও ফোনে অটো-সিঙ্ক হবে।</div>
            </div>`;
          return;
        }

        stack.innerHTML = cards.map(c => {
          const digits = String(c.number || '').replace(/\D/g, '');
          const last4 = digits.slice(-4) || '0000';
          const isRev = revealedCards.has(c.id);
          const brand = c.brand || detectCardBrand(digits);
          const theme = c.theme || (brand === 'Mastercard' ? 'graphite' : brand === 'Visa' ? 'ocean' : 'royal');
          const numDisplay = isRev ? (formatCardNumber(digits) || digits) : `•••• •••• •••• ${last4}`;
          const expText = `${c.expMonth || '--'}/${c.expYear ? String(c.expYear).slice(-2) : '--'}`;
          const cvvDisplay = c.cvv ? (isRev ? c.cvv : '•••') : '—';
          return `
            <div class="dk-bank-card dk-card-th-${esc(theme)}" data-cid="${esc(c.id)}">
              <div class="dk-bc-top">
                <div class="dk-bc-title-wrap">
                  <div class="dk-bc-chip"></div>
                  <span class="dk-bc-name">${esc(c.name || brand + ' ' + last4)}</span>
                  <span class="dk-bc-type">${esc(c.cardType || 'Virtual')}</span>
                </div>
                ${brandBadgeSvg(brand)}
              </div>
              <div class="dk-bc-num" data-cp-num="${esc(c.id)}" title="নম্বর কপি করতে ক্লিক করুন">
                <span>${esc(numDisplay)}</span>
                <button type="button" class="dk-bc-pill" data-rev="${esc(c.id)}" title="দেখুন / লুকান">${isRev ? '🙈' : '👁'}</button>
              </div>
              <div class="dk-bc-meta">
                <div style="min-width:0;flex:1;">
                  <span class="dk-bc-lbl">Card Holder</span>
                  <span class="dk-bc-val">${esc((c.holderName || '—').toUpperCase())}</span>
                </div>
                <div>
                  <span class="dk-bc-lbl">Expires</span>
                  <span class="dk-bc-val">${esc(expText)}</span>
                </div>
                <div>
                  <span class="dk-bc-lbl">CVV</span>
                  <span class="dk-bc-val">${esc(cvvDisplay)}</span>
                </div>
              </div>
              ${c.note ? `<div style="position:relative;font-size:10px;opacity:.78;margin-top:5px;">📌 ${esc(c.note)}</div>` : ''}
              <div class="dk-bc-bar">
                <button type="button" class="dk-bc-pill fill" data-fill="${esc(c.id)}">⚡ পেজে ফিল</button>
                <button type="button" class="dk-bc-pill" data-cp="${esc(digits)}" data-lbl="কার্ড নম্বর">নম্বর</button>
                <button type="button" class="dk-bc-pill" data-cp="${esc(c.expMonth && c.expYear ? c.expMonth + '/' + String(c.expYear).slice(-2) : '')}" data-lbl="Expiry">MM/YY</button>
                ${c.cvv ? `<button type="button" class="dk-bc-pill" data-cp="${esc(c.cvv)}" data-lbl="CVV">CVV</button>` : ''}
                <button type="button" class="dk-bc-pill" data-edit="${esc(c.id)}" style="margin-left:auto;" title="এডিট">✏️</button>
                <button type="button" class="dk-bc-pill danger" data-del="${esc(c.id)}" title="Trash-এ পাঠান">🗑</button>
              </div>
            </div>`;
        }).join('');

        stack.querySelectorAll('[data-rev]').forEach(btn => btn.onclick = (e) => {
          e.stopPropagation();
          const id = btn.dataset.rev;
          if (revealedCards.has(id)) revealedCards.delete(id);
          else revealedCards.add(id);
          renderCardsSection(mainEl);
        });
        stack.querySelectorAll('[data-cp-num]').forEach(el => el.onclick = (e) => {
          if (e.target.closest('button')) return;
          const card = cards.find(x => x.id === el.dataset.cpNum);
          if (card && card.number) copySecret(String(card.number).replace(/\D/g, ''), 'কার্ড নম্বর কপি');
        });
        stack.querySelectorAll('[data-cp]').forEach(btn => btn.onclick = () => copySecret(btn.dataset.cp, `${btn.dataset.lbl || ''} কপি হয়েছে`));
        stack.querySelectorAll('[data-fill]').forEach(btn => btn.onclick = () => triggerExplicitPageFill('card', btn.dataset.fill, close));
        stack.querySelectorAll('[data-edit]').forEach(btn => btn.onclick = () => {
          editingCardId = btn.dataset.edit;
          cardFormOpen = true;
          renderTab();
        });
        stack.querySelectorAll('[data-del]').forEach(btn => btn.onclick = async () => {
          const r = await withVault(v => C.moveToTrash(v, 'card', btn.dataset.del));
          if (r) { curVault = r.vault; renderTab(); toast('কার্ড Trash-এ পাঠানো হয়েছে (৩০ দিন রিস্টোর করা যাবে)'); }
        });
      }

      function renderTab() {
        renderTabsBar();
        const mainEl = body.querySelector('#dk-mi-main');
        if (activeTab === 'cards') {
          renderCardsSection(mainEl);
          return;
        }

        const items = curVault[activeTab] || [];
        const addLabelMap = { identities: '+ নতুন ঠিকানা', notes: '+ নতুন নোট', documents: '+ নতুন ডকুমেন্ট', developerItems: '+ নতুন সিক্রেট' };
        mainEl.innerHTML = `
          <div class="dk-card-topbar">
            <span style="font-size:11px;opacity:.75;">${items.length}টি সংরক্ষিত আইটেম</span>
            <button id="dk-other-toggle" class="dk-card-add-btn">${otherFormOpen ? '← তালিকা দেখুন' : addLabelMap[activeTab]}</button>
          </div>
          <div id="dk-mi-list" style="display:${otherFormOpen ? 'none' : 'flex'};flex-direction:column;gap:7px;"></div>
          <div id="dk-mi-form" style="display:${otherFormOpen ? 'flex' : 'none'};flex-direction:column;gap:7px;"></div>
        `;
        mainEl.querySelector('#dk-other-toggle').onclick = () => { otherFormOpen = !otherFormOpen; renderTab(); };

        const listEl = mainEl.querySelector('#dk-mi-list');
        if (!items.length) {
          listEl.innerHTML = `<div style="opacity:.65;text-align:center;padding:18px;border:1px dashed var(--border);border-radius:12px;">এখনো কোনো আইটেম নেই — উপরের বাটনে ক্লিক করে যোগ করুন।</div>`;
        } else {
          listEl.innerHTML = items.map(it => {
            let sub = '', secret = '', fillMsg = null;
            if (activeTab === 'identities') {
              sub = `${it.phone || ''} • ${it.city || ''} ${it.address || ''}`;
              secret = `${it.fullName || ''}\n${it.phone || ''}\n${it.address || ''}, ${it.city || ''}`;
              fillMsg = { t: 'dk_fill_identity', id: it.id };
            } else if (activeTab === 'notes') {
              sub = String(it.content || '').slice(0, 60);
              secret = it.content || '';
            } else if (activeTab === 'documents') {
              sub = `${it.docType || 'NID'}: ${it.number || ''}${it.expiryDate ? ' | মেয়াদ: ' + it.expiryDate : ''}`;
              secret = it.number || '';
            } else {
              sub = `${it.devType || 'API Key'} • ${it.service || ''} • ••••••••`;
              secret = it.secretValue || '';
            }
            return `<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 10px;border:1px solid var(--border,#e2e8f0);border-radius:12px;background:var(--surface);">
              <div style="min-width:0;flex:1;">
                <div style="font-weight:700;font-size:12.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(it.name || it.title || it.fullName || 'Item')}</div>
                <div style="font-size:11px;opacity:.72;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(sub)}</div>
              </div>
              <div style="display:flex;gap:4px;">
                ${fillMsg ? `<button data-fill="${esc(it.id)}" title="পেজে ফিল করুন" style="padding:4px 7px;border-radius:8px;border:none;background:#2563eb;color:#fff;cursor:pointer;font-size:11px;">⚡</button>` : ''}
                <button data-copy="${esc(secret)}" title="কপি" style="padding:4px 7px;border-radius:8px;border:1px solid var(--border,#cbd5e1);background:transparent;cursor:pointer;font-size:11px;">📋</button>
                <button data-del="${esc(it.id)}" title="Trash-এ পাঠান" style="padding:4px 7px;border-radius:8px;border:1px solid #fca5a5;background:#fef2f2;color:#dc2626;cursor:pointer;font-size:11px;">🗑</button>
              </div>
            </div>`;
          }).join('');
        }

        listEl.querySelectorAll('[data-copy]').forEach(btn => btn.onclick = () => copySecret(btn.dataset.copy));
        listEl.querySelectorAll('[data-fill]').forEach(btn => btn.onclick = () => triggerExplicitPageFill('identity', btn.dataset.fill, close));
        listEl.querySelectorAll('[data-del]').forEach(btn => btn.onclick = async () => {
          const typeKey = { identities: 'identity', notes: 'note', documents: 'document', developerItems: 'developer' }[activeTab];
          const r = await withVault(v => C.moveToTrash(v, typeKey, btn.dataset.del));
          if (r) { curVault = r.vault; renderTab(); toast('Trash-এ পাঠানো হয়েছে (৩০ দিন রিস্টোর করা যাবে)'); }
        });

        const formEl = mainEl.querySelector('#dk-mi-form');
        if (activeTab === 'identities') {
          formEl.innerHTML = `
            <input id="f-name" class="dk-inp" placeholder="পূর্ণ নাম">
            <div class="dk-form-grid">
              <input id="f-email" class="dk-inp" placeholder="ইমেইল">
              <input id="f-phone" class="dk-inp" placeholder="মোবাইল (01XXXXXXXXX)">
            </div>
            <input id="f-addr" class="dk-inp" placeholder="বাসার ঠিকানা">
            <div class="dk-form-grid">
              <input id="f-city" class="dk-inp" placeholder="শহর (যেমন: ঢাকা)">
              <input id="f-zip" class="dk-inp" placeholder="পোস্ট কোড">
            </div>
            <button id="f-save" style="padding:9px;border-radius:10px;border:none;background:var(--grad-drop,#2563eb);color:#fff;font-weight:700;cursor:pointer;">+ ঠিকানা সেভ করুন</button>`;
        } else if (activeTab === 'notes') {
          formEl.innerHTML = `
            <input id="f-name" class="dk-inp" placeholder="নোটের শিরোনাম">
            <textarea id="f-content" class="dk-inp" rows="3" placeholder="সুরক্ষিত নোট / রিকভারি কোড..."></textarea>
            <input id="f-attach" type="file" style="font-size:11px;">
            <button id="f-save" style="padding:9px;border-radius:10px;border:none;background:var(--grad-drop,#2563eb);color:#fff;font-weight:700;cursor:pointer;">+ সিকিউর নোট সেভ করুন</button>`;
        } else if (activeTab === 'documents') {
          formEl.innerHTML = `
            <select id="f-doctype" class="dk-inp">
              <option value="NID">🇧🇩 জাতীয় পরিচয়পত্র (NID)</option>
              <option value="Passport">🛂 পাসপোর্ট (Passport)</option>
              <option value="Driving License">🚗 ড্রাইভিং লাইসেন্স</option>
              <option value="TIN">📄 e-TIN / জন্ম নিবন্ধন</option>
            </select>
            <input id="f-name" class="dk-inp" placeholder="ডকুমেন্টধারীর নাম">
            <input id="f-num" class="dk-inp" placeholder="ডকুমেন্ট নম্বর">
            <input id="f-exp" class="dk-inp" type="date" title="মেয়াদ শেষের তারিখ">
            <button id="f-save" style="padding:9px;border-radius:10px;border:none;background:var(--grad-drop,#2563eb);color:#fff;font-weight:700;cursor:pointer;">+ ডকুমেন্ট সেভ করুন</button>`;
        } else {
          formEl.innerHTML = `
            <select id="f-devtype" class="dk-inp">
              <option value="API Key">🔑 API Key</option>
              <option value="SSH Key">🖥️ SSH Key</option>
              <option value=".env Secret">⚙️ .env Secret</option>
            </select>
            <input id="f-name" class="dk-inp" placeholder="নাম (যেমন: OpenAI Prod Key)">
            <input id="f-svc" class="dk-inp" placeholder="সার্ভিস (যেমন: OpenAI / AWS)">
            <textarea id="f-sec" class="dk-inp" rows="2" placeholder="সিক্রেট ভ্যালু / কী (মাস্কড থাকবে)"></textarea>
            <button id="f-save" style="padding:9px;border-radius:10px;border:none;background:var(--grad-drop,#2563eb);color:#fff;font-weight:700;cursor:pointer;">+ ডেভেলপার সিক্রেট সেভ করুন</button>`;
        }

        formEl.querySelector('#f-save').onclick = async () => {
          const val = (id) => (formEl.querySelector('#' + id)?.value || '').trim();
          const now = Date.now();
          let obj = null;
          if (activeTab === 'identities') {
            if (!val('f-name')) return toast('নাম দিন');
            obj = { id: crypto.randomUUID(), fullName: val('f-name'), email: val('f-email'), phone: val('f-phone'), address: val('f-addr'), city: val('f-city'), postalCode: val('f-zip'), createdAt: now, updatedAt: now };
          } else if (activeTab === 'notes') {
            if (!val('f-name')) return toast('শিরোনাম দিন');
            let attachment = null;
            const fileIn = formEl.querySelector('#f-attach');
            if (fileIn && fileIn.files && fileIn.files[0]) {
              const f = fileIn.files[0];
              if (f.size <= 250 * 1024) {
                const buf = await f.arrayBuffer();
                attachment = { name: f.name, type: f.type, size: f.size, dataB64: C.toB64(new Uint8Array(buf)) };
              } else toast('অ্যাটাচমেন্ট সর্বোচ্চ ২৫০KB হতে হবে');
            }
            obj = { id: crypto.randomUUID(), title: val('f-name'), content: val('f-content'), attachments: attachment ? [attachment] : [], createdAt: now, updatedAt: now };
          } else if (activeTab === 'documents') {
            if (!val('f-num')) return toast('ডকুমেন্ট নম্বর দিন');
            obj = { id: crypto.randomUUID(), docType: val('f-doctype'), title: val('f-name') || val('f-doctype'), number: val('f-num'), expiryDate: val('f-exp'), createdAt: now, updatedAt: now };
          } else {
            if (!val('f-sec')) return toast('সিক্রেট ভ্যালু দিন');
            obj = { id: crypto.randomUUID(), devType: val('f-devtype'), name: val('f-name') || val('f-devtype'), service: val('f-svc'), secretValue: val('f-sec'), createdAt: now, updatedAt: now };
          }
          const r = await withVault(v => {
            v[activeTab] = v[activeTab] || [];
            v[activeTab].unshift(obj);
            C.recordAccess(v, 'create', activeTab, obj.id, obj.name || obj.title || obj.fullName);
          });
          if (r) { curVault = r.vault; otherFormOpen = false; renderTab(); toast('সফলভাবে ভল্টে এনক্রিপ্ট হয়ে সেভ হয়েছে!'); }
        };
      }

      renderTab();
    }, { showSyncPill: true, subHeaderHtml: '<div class="dk-mi-tabs" id="dk-mi-tabs"></div>' });
  }

  // ==================== 2. TRASH (30-DAY RECYCLE BIN), ACCESS LOG & PER-SITE RULES ====================
  async function openTrashModal() {
    const data = await withVault();
    if (!data) return;
    let curVault = data.vault;
    openV10Modal(`🗑️ Trash / রিসাইকেল বিন (${curVault.trash.length})`, `<div id="dk-trash-list" style="display:flex;flex-direction:column;gap:8px;"></div>`, (body) => {
      function render() {
        const el = body.querySelector('#dk-trash-list');
        if (!curVault.trash.length) { el.innerHTML = '<div style="opacity:.65;text-align:center;padding:16px;">Trash খালি আছে। ডিলিট করা আইটেম এখানে ৩০ দিন সুরক্ষিত থাকে।</div>'; return; }
        el.innerHTML = curVault.trash.map(t => {
          const daysLeft = Math.max(1, 30 - Math.floor((Date.now() - t.deletedAt) / (24 * 3600 * 1000)));
          const label = t.item.name || t.item.title || t.item.fullName || t.item.rpId || 'Item';
          return `<div style="display:flex;align-items:center;justify-content:space-between;padding:8px 10px;border:1px solid var(--border,#e2e8f0);border-radius:12px;">
            <div><strong>${esc(label)}</strong><div style="font-size:11px;opacity:.7;">${esc(t.itemType)} • বাকি ${daysLeft} দিন</div></div>
            <button data-restore="${esc(t.trashId)}" style="padding:5px 10px;border-radius:8px;border:none;background:#10b981;color:#fff;font-weight:600;cursor:pointer;font-size:11.5px;">রিস্টোর</button>
          </div>`;
        }).join('');
        el.querySelectorAll('[data-restore]').forEach(btn => btn.onclick = async () => {
          const r = await withVault(v => C.restoreFromTrash(v, btn.dataset.restore));
          if (r) { curVault = r.vault; render(); toast('আইটেম ভল্টে ফিরিয়ে আনা হয়েছে!'); }
        });
      }
      render();
    });
  }

  async function openAccessLogModal() {
    const data = await withVault();
    if (!data) return;
    const logs = (data.vault.accessLog || []).slice(0, 60);
    openV10Modal('📜 অ্যাক্সেস ও অডিট লগ', logs.length ? logs.map(l => `
      <div style="display:flex;justify-content:space-between;padding:6px 8px;border-bottom:1px solid var(--border,#e2e8f0);font-size:11.5px;">
        <span><strong>${esc(l.action)}</strong> — ${esc(l.itemName || l.itemType)}</span>
        <span style="opacity:.65;">${new Date(l.ts).toLocaleString('bn-BD')}</span>
      </div>`).join('') : '<div style="opacity:.65;text-align:center;padding:16px;">এখনো কোনো অ্যাক্সেস লগ নেই।</div>');
  }

  async function openToolsAndRulesModal() {
    const data = await withVault();
    if (!data) return;
    const { vault } = data;
    const tab = await findTargetWebTab();
    const currentHost = tab && tab.url ? C.extractHost(tab.url) : '';
    const existingRule = (vault.siteRules && vault.siteRules[currentHost]) || { fillMode: 'ask', matchMode: 'base', pattern: '' };
    const report = H.analyzeVault(vault);
    const digest = H.buildWeeklyDigest(vault, report);

    openV10Modal('⚡ DropKey v10 স্মার্ট টুলস, Watchtower ও সাইট নিয়ম', `
      <div style="padding:10px 12px;border-radius:12px;background:rgba(37,99,235,.08);border:1px solid rgba(37,99,235,.2);">
        <div style="font-weight:700;margin-bottom:4px;">📊 সাপ্তাহিক নিরাপত্তা ডাইজেস্ট</div>
        <div style="font-size:11.5px;">স্কোর: <strong>${digest.currentScore}/100</strong> (${digest.scoreDelta >= 0 ? '+' : ''}${digest.scoreDelta}) • লিকড: ${digest.leakedCount} • দুর্বল: ${digest.weakCount} • Passkey সাপোর্ট: ${digest.passkeyReadyCount} • মেয়াদোত্তীর্ণ ডকুমেন্ট: ${digest.expiringDocsCount}</div>
      </div>

      <div style="padding:10px 12px;border-radius:12px;border:1px solid var(--border,#e2e8f0);display:flex;flex-direction:column;gap:6px;">
        <div style="font-weight:700;">🇧🇩 বাংলা Passphrase ও ইমেইল অ্যালিয়াস</div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <button id="v10-gen-bn" style="flex:1;padding:7px;border-radius:9px;border:none;background:#2563eb;color:#fff;cursor:pointer;font-size:11.5px;font-weight:600;">বাংলা Passphrase (৪২০০+ শব্দ)</button>
          <button id="v10-gen-alias" style="flex:1;padding:7px;border-radius:9px;border:1px solid #2563eb;background:transparent;color:#2563eb;cursor:pointer;font-size:11.5px;font-weight:600;">+ ইমেইল অ্যালিয়াস</button>
        </div>
        <div id="v10-gen-out" style="font-family:monospace;font-size:12px;padding:6px 8px;border-radius:8px;background:rgba(15,23,42,.05);display:none;cursor:pointer;" title="কপি করতে ক্লিক করুন"></div>
      </div>

      ${currentHost ? `<div style="padding:10px 12px;border-radius:12px;border:1px solid var(--border,#e2e8f0);display:flex;flex-direction:column;gap:6px;">
        <div style="font-weight:700;">🌐 সাইট নিয়ম: ${esc(currentHost)}</div>
        <div style="display:flex;gap:6px;">
          <select id="v10-rule-fill" style="flex:1;padding:6px;border-radius:8px;border:1px solid var(--border,#cbd5e1);">
            <option value="ask" ${existingRule.fillMode === 'ask' ? 'selected' : ''}>জিজ্ঞেস করো (Ask)</option>
            <option value="always" ${existingRule.fillMode === 'always' ? 'selected' : ''}>সবসময় ফিল (Always)</option>
            <option value="never" ${existingRule.fillMode === 'never' ? 'selected' : ''}>কখনো না (Never)</option>
          </select>
          <select id="v10-rule-match" style="flex:1;padding:6px;border-radius:8px;border:1px solid var(--border,#cbd5e1);">
            <option value="base" ${existingRule.matchMode === 'base' ? 'selected' : ''}>Base Domain</option>
            <option value="exact" ${existingRule.matchMode === 'exact' ? 'selected' : ''}>Exact Host</option>
            <option value="regex" ${existingRule.matchMode === 'regex' ? 'selected' : ''}>Regex</option>
            <option value="never" ${existingRule.matchMode === 'never' ? 'selected' : ''}>Never Match</option>
          </select>
        </div>
        <div id="v10-rule-regex-wrap" style="display:${existingRule.matchMode === 'regex' ? 'flex' : 'none'};flex-direction:column;gap:4px;">
          <input id="v10-rule-pattern" value="${esc(existingRule.pattern || '')}" placeholder="Regex প্যাটার্ন (যেমন: ^https://accounts\\.google\\.com/)" style="width:100%;padding:6px 8px;border-radius:8px;border:1px solid var(--border,#cbd5e1);font-family:monospace;font-size:11.5px;box-sizing:border-box;">
          <div id="v10-rule-regex-msg" style="font-size:10.5px;opacity:.75;"></div>
        </div>
        <button id="v10-save-rule" style="padding:6px;border-radius:8px;border:none;background:#0ea5e9;color:#fff;font-weight:600;cursor:pointer;font-size:11.5px;">সাইট নিয়ম সেভ করুন</button>
      </div>` : ''}

      <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;">
        <button id="v10-qr-btn" style="padding:8px;border-radius:10px;border:1px solid var(--border,#cbd5e1);background:transparent;cursor:pointer;font-size:11.5px;font-weight:600;">📷 TOTP QR স্ক্যান</button>
        <button id="v10-sync-2fa" style="padding:8px;border-radius:10px;border:1px solid rgba(16,185,129,.45);background:rgba(16,185,129,.08);cursor:pointer;font-size:11.5px;font-weight:600;">🔄 2FA ↔ Vault সিঙ্ক</button>
        <button id="v10-fix-urls" style="padding:8px;border-radius:10px;border:1px solid var(--border,#cbd5e1);background:transparent;cursor:pointer;font-size:11.5px;font-weight:600;">🔗 অটো-URL ঠিক করুন</button>
        <button id="v10-pk-migrate" style="padding:8px;border-radius:10px;border:1px solid var(--border,#cbd5e1);background:transparent;cursor:pointer;font-size:11.5px;font-weight:600;">🔑 Passkey মাইগ্রেশন (${report.passkeyCandidates.length})</button>
        <button id="v10-inactive" style="padding:8px;border-radius:10px;border:1px solid var(--border,#cbd5e1);background:transparent;cursor:pointer;font-size:11.5px;font-weight:600;">🧹 অচল অ্যাকাউন্ট (${report.inactiveAccounts.length})</button>
        <button id="v10-drive-snap" style="padding:8px;border-radius:10px;border:1px solid var(--border,#cbd5e1);background:transparent;cursor:pointer;font-size:11.5px;font-weight:600;">☁️ Drive ভার্সন ব্যাকআপ</button>
        <button id="v10-open-trash" style="padding:8px;border-radius:10px;border:1px solid var(--border,#cbd5e1);background:transparent;cursor:pointer;font-size:11.5px;font-weight:600;">🗑️ Trash (${vault.trash.length})</button>
        <button id="v10-open-log" style="padding:8px;border-radius:10px;border:1px solid var(--border,#cbd5e1);background:transparent;cursor:pointer;font-size:11.5px;font-weight:600;">📜 অ্যাক্সেস লগ</button>
      </div>
      <input id="v10-qr-file" type="file" accept="image/*" hidden>
    `, (body) => {
      const outEl = body.querySelector('#v10-gen-out');
      outEl.onclick = () => copySecret(outEl.textContent, 'কপি হয়েছে');

      body.querySelector('#v10-gen-bn').onclick = () => {
        const pw = C.generateBanglaPassphrase(5, '-');
        outEl.textContent = pw; outEl.style.display = 'block';
        copySecret(pw, 'বাংলা Passphrase কপি হয়েছে');
      };
      body.querySelector('#v10-gen-alias').onclick = () => {
        const alias = C.generateEmailAlias(vault.accountEmail || '', currentHost || 'site');
        outEl.textContent = alias; outEl.style.display = 'block';
        copySecret(alias, 'ইমেইল অ্যালিয়াস কপি হয়েছে');
      };

      const matchSel = body.querySelector('#v10-rule-match');
      const regexWrap = body.querySelector('#v10-rule-regex-wrap');
      const regexInp = body.querySelector('#v10-rule-pattern');
      const regexMsg = body.querySelector('#v10-rule-regex-msg');
      const validateRegexInput = () => {
        if (!matchSel || !regexInp || !regexMsg) return true;
        if (matchSel.value !== 'regex') return true;
        const pat = regexInp.value.trim();
        if (!pat) { regexMsg.textContent = '⚠️ Regex প্যাটার্ন দিন (যেমন ডোমেইন বা পাথ)'; regexMsg.style.color = '#d97706'; return false; }
        try { new RegExp(pat, 'i'); regexMsg.textContent = '✅ বৈধ Regex প্যাটার্ন'; regexMsg.style.color = '#059669'; return true; }
        catch (err) { regexMsg.textContent = '❌ অবৈধ Regex: ' + err.message; regexMsg.style.color = '#dc2626'; return false; }
      };
      if (matchSel && regexWrap) {
        matchSel.onchange = () => {
          regexWrap.style.display = matchSel.value === 'regex' ? 'flex' : 'none';
          validateRegexInput();
        };
        if (regexInp) regexInp.oninput = validateRegexInput;
        validateRegexInput();
      }

      const saveRuleBtn = body.querySelector('#v10-save-rule');
      if (saveRuleBtn) {
        saveRuleBtn.onclick = async () => {
          const matchMode = body.querySelector('#v10-rule-match').value;
          const pattern = regexInp ? regexInp.value.trim() : '';
          if (matchMode === 'regex' && !validateRegexInput()) return toast('সঠিক Regex প্যাটার্ন দিন');
          await chrome.runtime.sendMessage({
            t: 'save_site_rule', host: currentHost,
            fillMode: body.querySelector('#v10-rule-fill').value,
            matchMode, pattern
          });
          toast(`${currentHost}-এর নিয়ম সেভ হয়েছে!`);
        };
      }

      // TOTP QR Scanner using BarcodeDetector API
      const qrFile = body.querySelector('#v10-qr-file');
      body.querySelector('#v10-qr-btn').onclick = () => qrFile.click();
      qrFile.onchange = async () => {
        const f = qrFile.files && qrFile.files[0];
        if (!f) return;
        if (!('BarcodeDetector' in window)) return toast('আপনার ব্রাউজারে BarcodeDetector API সাপোর্ট নেই');
        try {
          const det = new window.BarcodeDetector({ formats: ['qr_code'] });
          const bmp = await createImageBitmap(f);
          const codes = await det.detect(bmp);
          const otp = codes.find(c => String(c.rawValue || '').startsWith('otpauth://'));
          if (!otp) return toast('QR ছবিতে কোনো otpauth:// কোড পাওয়া যায়নি');
          outEl.textContent = otp.rawValue; outEl.style.display = 'block';
          copySecret(otp.rawValue, 'TOTP URI স্ক্যান ও কপি হয়েছে');
        } catch (err) { toast('QR স্ক্যান ব্যর্থ: ' + err.message); }
      };

      const sync2faBtn = body.querySelector('#v10-sync-2fa');
      if (sync2faBtn) sync2faBtn.onclick = () => syncAuthProTotpToVault();

      body.querySelector('#v10-fix-urls').onclick = async () => {
        let fixed = 0;
        await withVault(v => {
          for (const lg of v.logins) {
            if (!lg.url && lg.name) {
              const guessed = DIR.guessUrlFromName(lg.name);
              if (guessed) { lg.url = guessed; lg.uris = [guessed]; lg.updatedAt = Date.now(); fixed++; }
            }
          }
        });
        toast(fixed ? `${fixed}টি অ্যাকাউন্টের URL অটো-ঠিক করা হয়েছে!` : 'URL-বিহীন কোনো পরিচিত অ্যাকাউন্ট নেই');
      };

      body.querySelector('#v10-pk-migrate').onclick = () => {
        openV10Modal('🔑 Passkey মাইগ্রেশন সহকারী', report.passkeyCandidates.length ? report.passkeyCandidates.map(c => `
          <div style="display:flex;justify-content:space-between;align-items:center;padding:8px;border:1px solid var(--border,#e2e8f0);border-radius:10px;">
            <div><strong>${esc(c.siteName)}</strong><div style="font-size:11px;opacity:.7;">${esc(c.item.user || '')}</div></div>
            <a href="${esc(c.passkeyUrl)}" target="_blank" style="padding:5px 10px;border-radius:8px;background:#2563eb;color:#fff;text-decoration:none;font-size:11.5px;font-weight:600;">Passkey চালু করুন</a>
          </div>`).join('') : '<div style="opacity:.7;text-align:center;padding:12px;">সব Passkey-সমর্থিত সাইটে আপনার Passkey তৈরি আছে!</div>');
      };

      body.querySelector('#v10-inactive').onclick = () => {
        openV10Modal('🧹 অচল অ্যাকাউন্ট (>১ বছর অব্যবহৃত)', report.inactiveAccounts.length ? report.inactiveAccounts.map(a => `
          <div style="display:flex;justify-content:space-between;align-items:center;padding:8px;border:1px solid var(--border,#e2e8f0);border-radius:10px;">
            <div><strong>${esc(a.item.name)}</strong><div style="font-size:11px;opacity:.7;">${a.inactiveDays} দিন অব্যবহৃত • ${esc(a.item.user || '')}</div></div>
            <a href="${esc(a.deleteUrl)}" target="_blank" style="padding:5px 10px;border-radius:8px;background:#dc2626;color:#fff;text-decoration:none;font-size:11.5px;font-weight:600;">অ্যাকাউন্ট মুছুন</a>
          </div>`).join('') : '<div style="opacity:.7;text-align:center;padding:12px;">১ বছরের বেশি অব্যবহৃত কোনো অ্যাকাউন্ট নেই।</div>');
      };

      body.querySelector('#v10-drive-snap').onclick = async () => {
        const res = await chrome.runtime.sendMessage({ t: 'trigger_cloud_sync', interactive: true, createBackupSnapshot: true });
        toast(res && res.ok ? '☁️ Google Drive-এ ভার্সনড এনক্রিপ্টেড ব্যাকআপ সেভ হয়েছে!' : 'Drive ব্যাকআপ ব্যর্থ: ' + ((res && res.error) || ''));
      };
      body.querySelector('#v10-open-trash').onclick = () => openTrashModal();
      body.querySelector('#v10-open-log').onclick = () => openAccessLogModal();
    });
  }

  // Smart Bridge: Import/link matching 2FA TOTP secrets from AuthPro tab into DropKey logins
  async function syncAuthProTotpToVault() {
    const stored = await chrome.storage.local.get('authproVault');
    const apAccounts = (stored?.authproVault?.accounts || []).filter(a => a && a.secret && a.type !== 'hotp');
    if (!apAccounts.length) return toast('AuthPro 2FA-তে কোনো অ্যাকাউন্ট পাওয়া যায়নি');

    const toUriOrSecret = (a) => {
      if ((a.digits && Number(a.digits) !== 6) || (a.period && Number(a.period) !== 30) || (a.algorithm && a.algorithm.toUpperCase() !== 'SHA1')) {
        const label = encodeURIComponent(a.issuer ? `${a.issuer}:${a.name || ''}` : (a.name || 'Account'));
        const params = new URLSearchParams({ secret: a.secret });
        if (a.issuer) params.set('issuer', a.issuer);
        if (a.digits) params.set('digits', String(a.digits));
        if (a.period) params.set('period', String(a.period));
        if (a.algorithm) params.set('algorithm', a.algorithm.toUpperCase());
        return `otpauth://totp/${label}?${params.toString()}`;
      }
      return a.secret;
    };

    let linked = 0;
    await withVault(v => {
      const now = Date.now();
      for (const lg of (v.logins || [])) {
        if (lg.totp) continue;
        const host = C.extractHost(lg.url || lg.name || '');
        const base = host ? C.getBaseDomain(host) : '';
        const lgUser = String(lg.user || '').trim().toLowerCase();
        const lgName = String(lg.name || '').trim().toLowerCase();

        const baseCore = base ? base.split('.')[0] : '';
        const candidates = apAccounts.filter(a => {
          const domains = String(a.domains || '').toLowerCase().split(/[\s,;]+/).map(d => d.replace(/^www\./, '').trim()).filter(Boolean);
          if (domains.length > 0) {
            return Boolean(base && domains.some(d => d === host || d === base || d.endsWith('.' + base) || host.endsWith('.' + d)));
          }
          const issuer = String(a.issuer || '').trim().toLowerCase();
          const aName = String(a.name || '').trim().toLowerCase();
          const isEmailOnlyIssuer = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(issuer);
          const hasExplicitIssuer = Boolean(issuer && !isEmailOnlyIssuer);
          let hostHit = false;
          if (baseCore && baseCore.length >= 2) {
            const escCore = baseCore.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            const rx = baseCore.length <= 4 ? new RegExp(`(^|[^a-z0-9])${escCore}([^a-z0-9]|$)`) : new RegExp(`(^|[^a-z0-9])${escCore}`);
            if (hasExplicitIssuer) {
              hostHit = rx.test(issuer);
            } else {
              const emailPart = (isEmailOnlyIssuer ? issuer : aName).split('@')[0] || '';
              const emailDom = (isEmailOnlyIssuer ? issuer : aName).split('@')[1] || '';
              hostHit = rx.test(emailPart) || (baseCore === 'google' && (emailDom === 'gmail.com' || emailDom === 'googlemail.com'));
            }
          }
          const nameHit = Boolean(hasExplicitIssuer && lgName && (lgName.includes(issuer) || issuer.includes(lgName)));
          return hostHit || nameHit;
        });

        if (!candidates.length) continue;
        let pick = lgUser ? candidates.find(a => String(a.name || '').trim().toLowerCase() === lgUser || String(a.name || '').toLowerCase().includes(lgUser.split('@')[0] || '__')) : null;
        if (!pick && candidates.length === 1) pick = candidates[0];
        if (!pick) continue;

        lg.totp = toUriOrSecret(pick);
        lg.fieldTimestamps = { ...(lg.fieldTimestamps || {}), totp: now };
        lg.updatedAt = now;
        C.recordAccess(v, 'sync_2fa_totp', 'login', lg.id, lg.name || host);
        linked++;
      }
    });
    toast(linked ? `🔄 ${linked}টি লগইনে AuthPro 2FA TOTP যুক্ত হয়েছে!` : 'সব মিল থাকা লগইনে আগে থেকেই 2FA যুক্ত আছে');
  }

  // ==================== 3. CTRL+K COMMAND PALETTE (vault.html / popup.html) ====================
  async function openCommandPalette() {
    const sess = await C.getSession();
    if (!sess) { toast('আগে ভল্ট আনলক করুন'); return; }
    const actions = [
      { label: '🇧🇩 বাংলা Passphrase জেনারেট ও কপি করুন', run: () => copySecret(C.generateBanglaPassphrase(5, '-'), 'বাংলা Passphrase কপি হয়েছে') },
      { label: '⚡ র‍্যান্ডম শক্তিশালী পাসওয়ার্ড জেনারেট ও কপি', run: () => copySecret(C.generatePassword({ length: 20 }), 'পাসওয়ার্ড কপি হয়েছে') },
      { label: '🔄 AuthPro 2FA থেকে Vault-এ TOTP অটো-সিঙ্ক', run: () => syncAuthProTotpToVault() },
      { label: '💳 কার্ড / ঠিকানা / BD ডকুমেন্ট / Dev সিক্রেট খুলুন', run: () => openMultiItemHub('cards') },
      { label: '⚡ Spectra টুলস, Watchtower ও সাইট নিয়ম', run: () => openToolsAndRulesModal() },
      { label: '🗑️ Trash / রিসাইকেল বিন (৩০ দিন)', run: () => openTrashModal() },
      { label: '📜 অ্যাক্সেস ও অডিট লগ দেখুন', run: () => openAccessLogModal() },
      { label: '☁️ Google Drive ভার্সনড ব্যাকআপ সিঙ্ক', run: () => chrome.runtime.sendMessage({ t: 'trigger_cloud_sync', interactive: true, createBackupSnapshot: true }).then((r) => toast(r?.ok ? 'সিঙ্ক ও ভার্সনড ব্যাকআপ সম্পন্ন!' : (r?.error || 'সিঙ্ক ব্যর্থ হয়েছে'))) },
      { label: '🔒 ভল্ট লক করুন', run: () => C.lockVaultNow().then(() => location.reload()) }
    ];

    openV10Modal('⌘ কমান্ড প্যালেট (Ctrl+K)', `
      <input id="dk-cmd-q" placeholder="কমান্ড খুঁজুন (যেমন: বাংলা, কার্ড, trash, সিঙ্ক, লক)..." style="width:100%;padding:8px 10px;border-radius:10px;border:1px solid var(--border,#cbd5e1);font-size:13px;box-sizing:border-box;">
      <div id="dk-cmd-list" style="display:flex;flex-direction:column;gap:6px;"></div>
    `, (body, close) => {
      const qEl = body.querySelector('#dk-cmd-q');
      const listEl = body.querySelector('#dk-cmd-list');
      function render() {
        const q = qEl.value.trim().toLowerCase();
        const filtered = actions.filter(a => !q || a.label.toLowerCase().includes(q));
        listEl.innerHTML = filtered.map((a, i) => `<button data-i="${i}" style="text-align:left;padding:9px 11px;border-radius:10px;border:1px solid var(--border,#e2e8f0);background:transparent;color:inherit;cursor:pointer;font-size:12.5px;">${esc(a.label)}</button>`).join('');
        listEl.querySelectorAll('button').forEach(b => b.onclick = () => { close(); filtered[Number(b.dataset.i)].run(); });
      }
      qEl.oninput = render;
      render();
      setTimeout(() => qEl.focus(), 30);
    });
  }

  function unmountV10Controls() {
    const bar = document.getElementById('dk-v10-bar');
    if (bar) bar.remove();
  }

  // ==================== 4. INJECT FLOATING TOOLBAR BUTTONS CLEANLY ====================
  async function mountV10Controls() {
    const sess = await C.getSession();
    if (!sess) { unmountV10Controls(); return; }
    const anchor = document.querySelector('#main-view .top-header, #main-view .topbar, #v-app .top-bar');
    if (!anchor || !anchor.parentNode) return;
    if (document.getElementById('dk-v10-bar')) return;

    const bar = document.createElement('div');
    bar.id = 'dk-v10-bar';
    bar.style.cssText = 'display:flex;gap:6px;padding:6px 12px;flex-wrap:wrap;align-items:center;justify-content:space-between;background:var(--surface-subtle,rgba(37,99,235,.06));border-bottom:1px solid var(--border-soft,rgba(148,163,184,.25));';
    bar.innerHTML = `
      <div style="display:flex;gap:5px;flex-wrap:wrap;">
        <button id="dk-btn-multi" style="padding:4px 9px;border-radius:999px;border:1px solid var(--border-strong);background:var(--accent-soft);color:var(--accent);font-size:11px;font-weight:700;cursor:pointer;">💳 কার্ড/ওয়ালেট</button>
        <button id="dk-btn-tools" style="padding:4px 9px;border-radius:999px;border:1px solid var(--border-strong);background:var(--surface);color:var(--text);font-size:11px;font-weight:700;cursor:pointer;">⚡ v10 টুলস</button>
        ${isFullVault ? `<button id="dk-btn-cmd" style="padding:4px 9px;border-radius:999px;border:1px solid var(--border-soft);background:transparent;color:var(--text);font-size:11px;font-weight:700;cursor:pointer;">⌘ Ctrl+K</button>` : ''}
      </div>
      <select id="dk-profile-sel" title="প্রোফাইল / ভল্ট" style="padding:3px 7px;border-radius:8px;border:1px solid var(--border-soft);background:var(--surface-solid);color:var(--text);font-size:11px;">
        <option value="all">সব প্রোফাইল</option>
        <option value="personal">🏠 ব্যক্তিগত</option>
        <option value="work">💼 অফিস</option>
      </select>`;

    anchor.parentNode.insertBefore(bar, anchor.nextSibling);

    const refreshBarBadge = (vObj) => {
      const btn = bar.querySelector('#dk-btn-multi');
      if (!btn || !vObj) return;
      const n = (vObj.cards || []).length;
      btn.textContent = n > 0 ? `💳 কার্ড (${n}) • ওয়ালেট` : '💳 কার্ড / ওয়ালেট';
    };
    C.loadVault(sess.key, sess.storageKey).then(refreshBarBadge).catch(() => {});
    if (window.__dkV10BadgeHandler) window.removeEventListener('dk-vault-changed', window.__dkV10BadgeHandler);
    window.__dkV10BadgeHandler = (ev) => refreshBarBadge(ev?.detail?.vault);
    window.addEventListener('dk-vault-changed', window.__dkV10BadgeHandler);

    bar.querySelector('#dk-btn-multi').onclick = () => openMultiItemHub('cards');
    bar.querySelector('#dk-btn-tools').onclick = () => openToolsAndRulesModal();
    const cmdBtn = bar.querySelector('#dk-btn-cmd');
    if (cmdBtn) cmdBtn.onclick = () => openCommandPalette();

    const profSel = bar.querySelector('#dk-profile-sel');
    C.getSettings().then(s => { if (s.activeProfileId) profSel.value = s.activeProfileId; });
    profSel.onchange = async () => {
      const pid = profSel.value;
      const lockMin = pid === 'work' ? 5 : 15;
      await C.saveSettings({ activeProfileId: pid, autoLockMinutes: lockMin });
      chrome.runtime.sendMessage({ t: 'refresh_badge' }).catch(() => {});
      try { window.dispatchEvent(new CustomEvent('dk-vault-changed', { detail: { profileId: pid } })); } catch {}
      toast(pid === 'work' ? '💼 অফিস প্রোফাইল সক্রিয় (অটো-লক ৫ মিনিট)' : pid === 'personal' ? '🏠 ব্যক্তিগত প্রোফাইল সক্রিয় (অটো-লক ১৫ মিনিট)' : 'সব প্রোফাইল দেখানো হচ্ছে');
    };
  }

  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      openCommandPalette();
    }
  });

  window.addEventListener('dk-vault-unlocked', () => mountV10Controls());
  window.addEventListener('dk-vault-locked', () => unmountV10Controls());

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mountV10Controls);
  else mountV10Controls();

  window.DropKeyV10UI = { openMultiItemHub, openTrashModal, openAccessLogModal, openToolsAndRulesModal, openCommandPalette, syncAuthProTotpToVault };
})();
