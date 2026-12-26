/**
 * DropKey Pro v10.3.0 — Ultra-Smart Popup Controller
 * - Light Mode (Default) + Dark Mode instant toggle
 * - Smart Category Grouping (Google, Facebook & Meta, Developer & AI, Social, Work, Finance, Shopping, etc.)
 * - One-Click Launch & Auto-Login (clicking any account opens login page & fills email -> password automatically!)
 * - Bitwarden-style 3-dot menu (Autofill, Launch & Auto-Login, Copy, Favorite, Clone, Edit, Delete)
 * - Default Browser Password Manager control (like Bitwarden in Chrome/Brave Settings)
 * - Ultra-Powerful Health Tab (HIBP breach counts + cross-site reuse map + 2FA audit + 1-click Fix)
 */
(function () {
  'use strict';

  const C = window.DropKeyCrypto;
  const A = window.DropKeyAuth;
  const H = window.DropKeyHealth;
  const IMP = window.DropKeyImporter;

  let session = null;
  let vault = null;
  let settings = null;
  let activeTab = null;
  let activeHost = '';
  let currentNav = 'vault';
  let leakMap = {};
  let healthFilter = 'all';
  let vaultSort = 'default';
  let vaultCatFilter = 'all';
  const VAULT_PAGE_SIZE = 35;
  let vaultRenderLimit = VAULT_PAGE_SIZE;
  const collapsedCats = new Set();
  let authPro2faCache = [];
  let authPro2faTimer = null;

  function fetchAuthPro2faCodes(rerender = false) {
    try {
      chrome.runtime.sendMessage({ type: 'GET_ALL_2FA_CODES' }, (res) => {
        if (chrome.runtime.lastError || !res?.ok || res.locked) return;
        authPro2faCache = Array.isArray(res.codes) ? res.codes : [];
        if (rerender && vault && $('tab-vault') && !$('tab-vault').hidden) {
          document.querySelectorAll('.dk-live-2fa[data-2fa-id]').forEach((el) => {
            const m = authPro2faCache.find((c) => c.id === el.dataset['2faId']);
            if (!m) return;
            el.dataset['2faCode'] = m.code;
            const fmt = m.code.length === 6 ? m.code.slice(0, 3) + ' ' + m.code.slice(3) : m.code;
            el.innerHTML = `🔐 ${escapeHtml(fmt)} <span style="opacity:.75;font-size:10px">${m.left}s</span>`;
          });
        }
      });
    } catch (_) {}
  }

  function findLinkedAuthPro2fa(item) {
    if (!authPro2faCache.length || !item || item.kind === 'passkey') return null;
    const host = C.extractHost(item.url || item.title || '').toLowerCase().replace(/^www\./, '');
    const base = host ? (C.getBaseDomain(host) || host) : '';
    const baseCore = base ? base.split('.')[0] : '';
    const user = String(item.user || item.sub || '').trim().toLowerCase();
    const userLocal = user.includes('@') ? user.split('@')[0] : user;
    let best = null, bestScore = 0;
    for (const c of authPro2faCache) {
      const customDoms = String(c.domains || '').toLowerCase().split(/[\s,;]+/).map(d => d.replace(/^www\./, '').trim()).filter(Boolean);
      const iss = String(c.issuer || '').trim().toLowerCase();
      const cName = String(c.name || '').trim().toLowerCase();
      const isEmailOnlyIss = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(iss);
      const hasExplicitIss = Boolean(iss && !isEmailOnlyIss);
      let siteMatch = false;
      if (customDoms.length > 0) {
        siteMatch = Boolean(host && customDoms.some(d => host === d || base === d || host.endsWith('.' + d)));
      } else if (baseCore && baseCore.length >= 2) {
        const escCore = baseCore.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const rx = baseCore.length <= 4 ? new RegExp(`(^|[^a-z0-9])${escCore}([^a-z0-9]|$)`) : new RegExp(`(^|[^a-z0-9])${escCore}`);
        if (hasExplicitIss) {
          siteMatch = rx.test(iss) || (baseCore === 'google' && /\bgmail\b/.test(iss)) || (baseCore === 'gmail' && /\bgoogle\b/.test(iss));
        } else {
          const em = isEmailOnlyIss ? iss : cName;
          const emDom = em.split('@')[1] || '';
          const emLoc = em.split('@')[0] || '';
          siteMatch = rx.test(emLoc) || ((baseCore === 'google' || baseCore === 'gmail') && (emDom === 'gmail.com' || emDom === 'googlemail.com'));
        }
      }
      if (!siteMatch) continue;
      let sc = 20;
      const userHay = `${iss} ${cName}`.toLowerCase();
      if (user && user.length >= 4 && userHay.includes(user)) sc += 50;
      else if (userLocal && userLocal.length >= 4 && userHay.includes(userLocal)) sc += 25;
      if (sc >= 40 && sc > bestScore) { best = c; bestScore = sc; }
    }
    return best;
  }

  const $ = (id) => document.getElementById(id);
  const isEmbedded = (() => { try { return window.self !== window.top; } catch { return true; } })();
  if (isEmbedded) document.documentElement.classList.add('vk-embed');

  function getParentThemePrefs() {
    try {
      const raw = localStorage.getItem('voltkeyThemePrefs');
      return raw ? JSON.parse(raw) : null;
    } catch { return null; }
  }

  function showToast(msg, isErr = false) {
    const t = $('toast');
    if (!t) return;
    t.hidden = false;
    t.textContent = msg;
    t.className = 'toast show' + (isErr ? ' err' : '');
    clearTimeout(t._tm);
    t._tm = setTimeout(() => { t.className = 'toast'; }, 2400);
  }

  function escapeHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function colorIdx(str) {
    let h = 0;
    const s = String(str || 'a');
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 4;
    return Math.abs(h);
  }

  const VALID_PALETTES = ['prism', 'obsidian', 'emerald', 'sapphire', 'rosegold', 'amethyst', 'titanium', 'crimson', 'pearl', 'arctic'];
  function applyTheme(theme, palette) {
    const prefs = getParentThemePrefs();
    const t = theme === 'dark' || theme === 'light' ? theme : (prefs?.theme === 'dark' ? 'dark' : 'light');
    const raw = palette || prefs?.palette || 'prism';
    const p = VALID_PALETTES.includes(raw) ? raw : 'prism';
    document.documentElement.setAttribute('data-theme', t);
    document.documentElement.setAttribute('data-palette', p);
    const fx = prefs?.fx === false ? 'off' : 'on';
    document.documentElement.setAttribute('data-fx', fx);
    const btn = $('btn-theme');
    if (btn) btn.textContent = t === 'dark' ? '☀️' : '🌙';
    const chk = $('set-dark-mode');
    if (chk) chk.checked = t === 'dark';
  }

  function closePopupGracefully() {
    try {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({ type: 'VOLTKEY_CLOSE_POPUP' }, location.origin);
        return;
      }
    } catch (_) {}
    window.close();
  }

  function legacyCopyText(text) {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch (_) { return false; }
  }

  function copyText(text, label, isSecret = false) {
    if (!text) return showToast('কপি করার কিছু নেই', true);
    const onDone = () => {
      const sec = (settings && Number(settings.clipboardClearSeconds)) || 30;
      showToast(isSecret && sec > 0 ? `${label} কপি হয়েছে (${sec}s পর ক্লিয়ার)` : `${label} কপি হয়েছে`);
      if (isSecret && sec > 0) {
        chrome.runtime.sendMessage({ t: 'schedule_clipboard_clear', seconds: sec, expectedText: text }).catch(() => {});
      }
    };
    navigator.clipboard.writeText(text).then(onDone).catch(() => {
      if (legacyCopyText(text)) onDone();
      else showToast('কপি করা যায়নি', true);
    });
  }

  function updateSyncStatusUI(meta) {
    const chip = $('sync-status-chip');
    const banner = $('sync-detail-banner');
    const txt = $('sync-detail-txt');
    const apiBtn = $('btn-enable-drive-api');
    if (!meta) return;
    if (meta.state === 'syncing') {
      if (chip) chip.textContent = '↻ Syncing...';
      if (banner) banner.className = 'sync-banner';
      if (txt) txt.textContent = '☁️ Google Drive-এ সিঙ্ক হচ্ছে...';
      if (apiBtn) apiBtn.hidden = true;
    } else if (meta.state === 'error' && meta.error) {
      if (chip) chip.textContent = '⚠ Sync Issue';
      if (banner) banner.className = 'sync-banner err';
      if (txt) txt.textContent = '⚠️ ' + meta.error;
      if (apiBtn) apiBtn.hidden = !meta.needsDriveApi;
    } else if (meta.lastSyncAt) {
      const timeStr = new Date(meta.lastSyncAt).toLocaleTimeString('bn-BD', { hour: '2-digit', minute: '2-digit' });
      if (chip) chip.textContent = '● Synced';
      if (banner) banner.className = 'sync-banner';
      if (txt) txt.textContent = `✓ সর্বশেষ সিঙ্ক: ${timeStr}`;
      if (apiBtn) apiBtn.hidden = true;
    } else {
      if (chip) chip.textContent = session && session.account && session.account.provider === 'google' ? '● Ready' : '● Local';
      if (banner) banner.className = 'sync-banner';
      if (txt) txt.textContent = session && session.account && session.account.provider === 'google' ? '☁️ অটো-সিঙ্ক চালু আছে' : 'অফলাইন লোকাল ভল্ট';
      if (apiBtn) apiBtn.hidden = true;
    }
  }

  async function runAutoSync(interactive = false) {
    if (!session || !session.account || session.account.provider !== 'google') return null;
    updateSyncStatusUI({ state: 'syncing' });
    const res = await new Promise(r => chrome.runtime.sendMessage({ t: 'trigger_cloud_sync', interactive }, r));
    const meta = await A.getSyncMeta();
    updateSyncStatusUI(meta);
    if (res && res.synced) {
      vault = await C.loadVault(session.key, session.storageKey);
      renderVaultTab(); renderPasskeyTab(); renderHealthTab();
    }
    return res;
  }

  async function persistVault(mutatorFn = null) {
    if (!session) return;
    if (typeof mutatorFn === 'function') {
      const res = await C.mutateVault(session, mutatorFn);
      vault = res.vault;
    } else {
      const snap = vault;
      const res = await C.mutateVault(session, (cur) => {
        if (!cur) return;
        cur.logins = snap.logins;
        cur.passkeys = snap.passkeys;
        cur.deletedIds = { ...(cur.deletedIds || {}), ...(snap.deletedIds || {}) };
        cur.trash = snap.trash || cur.trash || [];
        cur.accessLog = snap.accessLog || cur.accessLog || [];
        cur.updatedAt = Date.now();
      });
      vault = res.vault;
    }
    try { await chrome.storage.local.set({ vkUnifiedDirtyAt: Date.now() }); } catch (_) {}
    try { window.dispatchEvent(new CustomEvent('dk-vault-changed', { detail: { vault } })); } catch (_) {}
    try { if (window.parent && window.parent !== window) window.parent.postMessage({ type: 'VOLTKEY_DIRTY_SYNC' }, location.origin); } catch (_) {}
    chrome.runtime.sendMessage({ t: 'refresh_badge' }).catch(() => {});
    if (settings && settings.autoCloudSync && session && session.account && session.account.provider === 'google') {
      runAutoSync(false);
    }
  }

  function renderAvatar(el, account) {
    if (account && account.picture) {
      el.innerHTML = `<img src="${escapeHtml(account.picture)}" alt="">`;
    } else {
      el.textContent = A.getInitials(account);
    }
  }

  function accountBadgeText(user, name, urlOrHost) {
    const u = String(user || '').trim();
    if (u) {
      const local = u.split('@')[0];
      const trailingDigits = local.match(/([0-9]{2}|[0-9][a-zA-Z])$/);
      if (trailingDigits) return trailingDigits[1].toUpperCase();
      const parts = local.split(/[._-]+/).filter(Boolean);
      if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
      return local.slice(0, 2).toUpperCase();
    }
    return C.safeInitial(name || urlOrHost);
  }

  function siteIconHtml(urlOrHost, name, user = '', id = '') {
    const fav = C.getFaviconUrl(urlOrHost, Boolean(settings && settings.remoteFavicons));
    const seed = String(user || '') + '|' + String(id || '') + '|' + String(name || urlOrHost || '');
    let h = 0;
    for (let i = 0; i < seed.length; i++) h = ((h * 33) ^ seed.charCodeAt(i)) >>> 0;
    const idx = h % 7;
    const label = escapeHtml(accountBadgeText(user, name, urlOrHost));
    if (fav) return `<div class="site-icon dk-av dk-av-${idx}"><img src="${fav}" alt="${label}"></div>`;
    return `<div class="site-icon dk-av dk-av-${idx}">${label}</div>`;
  }

  function attachFaviconFallbacks(container) {
    container.querySelectorAll('.site-icon img').forEach(img => {
      img.addEventListener('error', () => {
        const parent = img.parentElement;
        if (!parent) return;
        const ch = img.getAttribute('alt') || '?';
        parent.classList.add('fallback-' + colorIdx(ch));
        parent.textContent = ch;
      });
    });
  }

  async function init() {
    settings = await C.getSettings();
    const prefs = getParentThemePrefs();
    applyTheme(prefs?.theme || settings.theme || 'light', prefs?.palette || 'prism');

    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    activeTab = tab || null;
    activeHost = activeTab && activeTab.url && /^https?:\/\//i.test(activeTab.url) ? C.extractHost(activeTab.url) : '';

    const mpMeta = await C.getMasterMeta();
    session = await C.getSession();
    if (!session && mpMeta && mpMeta.enabled) {
      $('login-view').hidden = true;
      $('main-view').hidden = true;
      $('mp-unlock-view').hidden = false;
      setTimeout(() => $('mp-unlock-input').focus(), 40);
      return;
    }
    if (!session) {
      // Seamless OMNIKEY session attach: never show a second login gate inside Vault!
      try {
        const res = await chrome.storage.local.get(['vkBgDriveSession_v1', 'dropkey_google_token_v8']);
        const bg = res?.vkBgDriveSession_v1;
        const tok = (bg?.token && (!bg.expiresAt || Date.now() < bg.expiresAt - 60000))
          ? bg.token
          : (res?.dropkey_google_token_v8?.accessToken || '');
        if (tok) {
          const gAcc = (bg?.email && bg?.sub)
            ? { provider: 'google', sub: bg.sub, email: bg.email, name: bg.name || bg.email.split('@')[0], picture: bg.picture || '' }
            : await A.fetchGoogleProfile(tok).catch(() => null);
          if (gAcc?.email) {
            await C.initAccountVault(gAcc);
            session = await C.getSession();
          }
        }
      } catch (_) {}
      if (!session) {
        await A.signInLocal('My Vault');
        session = await C.getSession();
      }
    }

    try {
      vault = await C.loadVault(session.key, session.storageKey);
      showMainApp();
    } catch (err) {
      showToast('ভল্ট ডিক্রিপ্ট ত্রুটি: ' + (err.message || err), true);
    }
  }

  function showMainApp() {
    $('login-view').hidden = true;
    $('main-view').hidden = false;

    const acc = session.account || { name: 'DropKey User', email: 'local@dropkey.pro' };
    renderAvatar($('btn-avatar'), acc);
    renderAvatar($('acc-avatar-lg'), acc);
    $('acc-name').textContent = acc.name || 'DropKey User';
    $('acc-email').textContent = acc.email || 'Local Vault';
    $('btn-connect-google').hidden = acc.provider === 'google';
    const isMp = Boolean(session.masterLockedMode || session.masterProtected);
    $('btn-lock-vault').hidden = !isMp;
    if (isMp && $('btn-setup-mp')) $('btn-setup-mp').textContent = 'চালু আছে';
    try { window.dispatchEvent(new CustomEvent('dk-vault-unlocked')); } catch (_) {}
    $('sync-status-chip').textContent = acc.provider === 'google' ? '● Ready' : '● Local';

    $('set-default-pm').checked = Boolean(settings.defaultPasswordManager);
    $('set-smart-autofill').checked = Boolean(settings.smartAutoFill);
    $('set-passkey').checked = Boolean(settings.passkeyIntercept);
    $('set-pk-pin-req').checked = settings.passkeyPinRequired !== false;
    $('set-pk-pin').value = ''; $('set-pk-pin').placeholder = '••••';
    if ($('set-pk-trust-min')) $('set-pk-trust-min').value = String(settings.passkeyTrustMinutes ?? 10);
    if ($('set-remote-fav')) $('set-remote-fav').checked = Boolean(settings.remoteFavicons);
    $('set-autosave').checked = Boolean(settings.autoSavePrompt);
    $('set-auto-sync').checked = settings.autoCloudSync !== false;
    A.getSyncMeta().then(updateSyncStatusUI);
    if (settings.autoCloudSync !== false && acc.provider === 'google') {
      runAutoSync(false);
    }
    $('btn-group-toggle').classList.toggle('active', Boolean(settings.groupedView));

    fetchAuthPro2faCodes(false);
    if (!authPro2faTimer) authPro2faTimer = setInterval(() => {
      if (document.hidden) return;
      try { if (window.frameElement?.closest('.hidden')) return; } catch {}
      fetchAuthPro2faCodes(true);
    }, 15000);
    renderVaultTab();
    maybeShowMonthlyHibpNudge();
  }

  async function maybeShowMonthlyHibpNudge() {
    if (!vault || !(vault.logins || []).length) return;
    const host = $('tab-vault');
    if (!host) return;
    try {
      const st = await chrome.storage?.local?.get?.(['spectraHibpCheckDue', 'spectraLastHibpAt']);
      const due = Boolean(st?.spectraHibpCheckDue) || (Date.now() - Number(st?.spectraLastHibpAt || 0) > 30 * 86400_000);
      const old = document.getElementById('sp-hibp-nudge');
      if (!due) { if (old) old.remove(); return; }
      if (old) return;
      const bar = document.createElement('div');
      bar.id = 'sp-hibp-nudge';
      bar.className = 'drop-card';
      bar.style.cssText = 'padding:8px 11px;margin-bottom:9px;display:flex;align-items:center;justify-content:space-between;gap:8px;border:1px solid rgba(245,158,11,.45);background:rgba(245,158,11,.10);';
      bar.innerHTML = `
        <span style="font-size:11.5px;font-weight:700;line-height:1.35">🛡️ মাসিক ব্রিচ চেক বাকি আছে</span>
        <div style="display:flex;gap:5px;flex:none">
          <button type="button" class="btn btn-sm" id="sp-hibp-run" style="padding:4px 9px;font-size:11px">🔍 স্ক্যান</button>
          <button type="button" class="btn btn-sm btn-glass" id="sp-hibp-skip" style="padding:4px 7px;font-size:11px">✕</button>
        </div>`;
      const anchor = $('current-site-block') || $('vault-list');
      host.insertBefore(bar, anchor);
      bar.querySelector('#sp-hibp-skip').onclick = async () => {
        await chrome.storage?.local?.set?.({ spectraHibpCheckDue: false, spectraLastHibpAt: Date.now() });
        bar.remove();
      };
      bar.querySelector('#sp-hibp-run').onclick = async () => {
        const btn = bar.querySelector('#sp-hibp-run');
        btn.disabled = true;
        btn.textContent = '⏳…';
        try {
          const { results } = await H.scanAllLeaks(vault.logins || []);
          let leaked = 0;
          await persistVault((v) => {
            for (const lg of (v.logins || [])) {
              const r = results[lg.id];
              if (r && !r.error) { lg.leakCount = r.count || 0; if (r.pwned) leaked++; }
            }
          });
          await chrome.storage?.local?.set?.({ spectraHibpCheckDue: false, spectraLastHibpAt: Date.now() });
          bar.remove();
          showToast(leaked ? `🚨 ${leaked}টি অ্যাকাউন্টে লিক পাওয়া গেছে — Health ট্যাব দেখুন` : '✅ সব পাসওয়ার্ড নিরাপদ!');
          renderHealthTab();
        } catch {
          btn.disabled = false;
          btn.textContent = '🔍 স্ক্যান';
          showToast('স্ক্যান ব্যর্থ হয়েছে — পরে চেষ্টা করুন', true);
        }
      };
    } catch (_) {}
  }

  function renderVaultFilterPanel(availCats = []) {
    const typeFilter = $('type-filter')?.value || 'all';
    const isActive = typeFilter !== 'all' || vaultSort !== 'default' || vaultCatFilter !== 'all';
    const qBtn = $('btn-quick-settings');
    if (qBtn) qBtn.classList.toggle('filter-active', isActive);

    const panel = $('vault-filter-panel');
    if (!panel || panel.hidden) return;

    const TYPES = [
      ['all', 'সব'],
      ['site', '🌐 এই সাইট'],
      ['login', '🔐 লগইন'],
      ['passkey', '🗝️ Passkey'],
      ['favorite', '⭐ ফেভারিট'],
      ['has2fa', '🛡️ 2FA যুক্ত'],
    ];
    const SORTS = [
      ['default', 'ডিফল্ট (A–Z)'],
      ['recent', 'নতুন / সাম্প্রতিক'],
      ['frequent', 'বেশি ব্যবহৃত'],
    ];

    panel.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
        <span class="vfp-sec" style="margin:0">🎛️ ভল্ট ফিল্টার ও সর্টিং</span>
        ${isActive ? '<button type="button" class="vfp-chip" id="vfp-reset" style="padding:2px 8px;color:var(--accent)">↺ রিসেট</button>' : ''}
      </div>
      <div class="vfp-chips">
        ${TYPES.map(([k, lbl]) => `<button type="button" class="vfp-chip ${typeFilter === k ? 'active' : ''}" data-vftype="${k}">${lbl}</button>`).join('')}
      </div>
      <div class="vfp-sec">সর্টিং (Sort By)</div>
      <div class="vfp-chips">
        ${SORTS.map(([k, lbl]) => `<button type="button" class="vfp-chip ${vaultSort === k ? 'active' : ''}" data-vfsort="${k}">${lbl}</button>`).join('')}
      </div>
      ${availCats.length > 1 ? `
        <div class="vfp-sec">ক্যাটাগরি ফিল্টার</div>
        <div class="vfp-chips">
          <button type="button" class="vfp-chip ${vaultCatFilter === 'all' ? 'active' : ''}" data-vfcat="all">সব (${availCats.length})</button>
          ${availCats.slice(0, 8).map(c => `<button type="button" class="vfp-chip ${vaultCatFilter === c.id ? 'active' : ''}" data-vfcat="${escapeHtml(c.id)}">${c.icon} ${escapeHtml(c.label)}</button>`).join('')}
        </div>` : ''}
    `;

    panel.querySelectorAll('[data-vftype]').forEach(b => b.addEventListener('click', () => {
      $('type-filter').value = b.getAttribute('data-vftype');
      vaultRenderLimit = VAULT_PAGE_SIZE;
      renderVaultTab();
    }));
    panel.querySelectorAll('[data-vfsort]').forEach(b => b.addEventListener('click', () => {
      vaultSort = b.getAttribute('data-vfsort');
      vaultRenderLimit = VAULT_PAGE_SIZE;
      renderVaultTab();
    }));
    panel.querySelectorAll('[data-vfcat]').forEach(b => b.addEventListener('click', () => {
      vaultCatFilter = b.getAttribute('data-vfcat');
      vaultRenderLimit = VAULT_PAGE_SIZE;
      renderVaultTab();
    }));
    const rst = panel.querySelector('#vfp-reset');
    if (rst) rst.addEventListener('click', () => {
      $('type-filter').value = 'all';
      vaultSort = 'default';
      vaultCatFilter = 'all';
      vaultRenderLimit = VAULT_PAGE_SIZE;
      renderVaultTab();
    });
  }

  // ===== TAB 1: VAULT (Smart Categorized + Bitwarden Layout) =====
  function renderVaultTab() {
    const q = ($('vault-search').value || '').trim().toLowerCase();
    const typeFilter = $('type-filter').value;
    const grouped = Boolean(settings.groupedView) && !q;

    const normUser = (u) => String(u || '').trim().toLowerCase();
    const rawPasskeys = vault.passkeys || [];
    const pkByBaseUser = new Set();
    for (const pk of rawPasskeys) {
      const b = C.getBaseDomain(C.extractHost(pk.rpId || ''));
      const pu = normUser(pk.userName);
      if (b && pu) pkByBaseUser.add(`${b}::${pu}`);
    }
    const passkeyMatchesLogin = (pk, login) => {
      if (!pk || !login) return false;
      if (!C.domainsMatch(pk.rpId, login.url || login.name)) return false;
      const pu = normUser(pk.userName);
      const lu = normUser(login.user);
      return Boolean(pu && lu && pu === lu);
    };
    const fastHasPasskey = (it) => {
      const lu = normUser(it.user);
      if (!lu || !rawPasskeys.length) return false;
      const b = C.getBaseDomain(C.extractHost(it.url || it.name || ''));
      if (b && pkByBaseUser.has(`${b}::${lu}`)) return true;
      return rawPasskeys.some(p => passkeyMatchesLogin(p, it));
    };

    const activeProf = settings?.activeProfileId || 'all';
    const logins = (vault.logins || [])
      .filter(it => activeProf === 'all' || !it.profileId || it.profileId === activeProf)
      .map(it => ({
        kind: 'login',
        id: it.id,
        title: it.name || C.extractHost(it.url) || 'Untitled',
        sub: it.user || 'No username',
        url: it.url || '',
        favorite: Boolean(it.favorite),
        hasPasskey: fastHasPasskey(it),
        cat: C.detectCategory(it.url || it.androidPackage, it.name),
        raw: it
      }));

    const passkeys = rawPasskeys.map(pk => ({
      kind: 'passkey',
      id: pk.id,
      title: pk.rpId || pk.rpName || 'Passkey',
      sub: pk.userName || pk.userDisplayName || 'Passkey Account',
      url: 'https://' + (pk.rpId || ''),
      favorite: false,
      hasPasskey: true,
      cat: C.detectCategory(pk.rpId, pk.rpName),
      raw: pk
    }));

    const availCatMap = new Map();
    for (const l of logins) if (!availCatMap.has(l.cat.id)) availCatMap.set(l.cat.id, l.cat);
    for (const p of passkeys) if (!availCatMap.has(p.cat.id)) availCatMap.set(p.cat.id, p.cat);
    renderVaultFilterPanel(Array.from(availCatMap.values()).sort((a, b) => a.order - b.order));

    // Current site suggestions
    const siteBlock = $('current-site-block');
    const siteList = $('current-site-list');
    if (activeHost && !q && (typeFilter === 'all' || typeFilter === 'site')) {
      const siteMatches = logins.filter(x => C.loginMatchesHost(x.raw, activeHost));
      if (siteMatches.length) {
        siteBlock.hidden = false;
        $('current-site-label').textContent = activeHost;
        siteList.innerHTML = siteMatches.map(item => buildVaultRowHtml(item, true)).join('');
        attachFaviconFallbacks(siteList);
        bindRowEvents(siteList);
      } else {
        siteBlock.hidden = true;
      }
    } else {
      siteBlock.hidden = true;
    }

    let combined = [];
    if (typeFilter === 'login') combined = logins;
    else if (typeFilter === 'passkey') combined = passkeys;
    else if (typeFilter === 'favorite') combined = logins.filter(x => x.favorite);
    else if (typeFilter === 'has2fa') combined = logins.filter(x => Boolean(x.raw?.totp || findLinkedAuthPro2fa(x)));
    else if (typeFilter === 'site') {
      combined = [
        ...logins.filter(x => activeHost && C.loginMatchesHost(x.raw, activeHost)),
        ...passkeys.filter(x => activeHost && C.domainsMatch(x.raw.rpId, activeHost))
      ];
    } else {
      const standalonePasskeys = passkeys.filter(pk => !(vault.logins || []).some(lg => passkeyMatchesLogin(pk.raw, lg)));
      combined = [...logins, ...standalonePasskeys];
    }

    if (vaultCatFilter !== 'all') {
      combined = combined.filter(x => x.cat?.id === vaultCatFilter);
    }

    if (q) {
      const aliasMap = { fb: 'facebook', gh: 'github', gm: 'google', ig: 'instagram', yt: 'youtube', ms: 'microsoft', tw: 'twitter', wp: 'whatsapp' };
      const q2 = aliasMap[q] || q;
      combined = combined.filter(x =>
        x.title.toLowerCase().includes(q) ||
        x.title.toLowerCase().includes(q2) ||
        x.sub.toLowerCase().includes(q) ||
        x.url.toLowerCase().includes(q) ||
        x.url.toLowerCase().includes(q2) ||
        x.cat.label.toLowerCase().includes(q)
      );
    }

    if (vaultSort === 'recent') {
      combined.sort((a, b) => Number(b.raw?.updatedAt || b.raw?.createdAt || 0) - Number(a.raw?.updatedAt || a.raw?.createdAt || 0));
    } else if (vaultSort === 'frequent') {
      combined.sort((a, b) => (Number(b.raw?.useCount || 0) - Number(a.raw?.useCount || 0)) || (b.favorite ? 1 : 0) - (a.favorite ? 1 : 0));
    } else {
      combined.sort((a, b) => (b.favorite ? 1 : 0) - (a.favorite ? 1 : 0) || a.title.localeCompare(b.title));
    }

    const listEl = $('vault-list');
    if (!combined.length) {
      listEl.innerHTML = `
        <div class="empty-box">
          <div style="font-size:28px;margin-bottom:6px;">💧</div>
          <div>ভল্টে এখনো কোনো আইটেম নেই।</div>
          <div style="margin-top:10px;display:flex;gap:8px;justify-content:center;">
            <button class="btn btn-sm" id="empty-add-btn">+ নতুন যোগ করুন</button>
            <button class="btn btn-sm btn-mint" id="empty-imp-btn">📥 Google CSV ইমপোর্ট</button>
          </div>
        </div>
      `;
      const ea = listEl.querySelector('#empty-add-btn');
      const ei = listEl.querySelector('#empty-imp-btn');
      if (ea) ea.addEventListener('click', () => openEditModal(null));
      if (ei) ei.addEventListener('click', () => $('hidden-import-input').click());
      return;
    }

    if (grouped) {
      const groupMap = new Map();
      for (const item of combined) {
        const k = item.cat.id;
        if (!groupMap.has(k)) groupMap.set(k, { cat: item.cat, items: [] });
        groupMap.get(k).items.push(item);
      }
      const groups = Array.from(groupMap.values()).sort((a, b) => a.cat.order - b.cat.order);

      listEl.innerHTML = groups.map(g => {
        const isCol = collapsedCats.has(g.cat.id);
        return `
          <div class="cat-group ${isCol ? 'collapsed' : ''}" data-cat="${g.cat.id}">
            <div class="cat-head">
              <div class="cat-head-left">
                <span>${g.cat.icon}</span>
                <span>${escapeHtml(g.cat.label)}</span>
                <span class="cat-count">${g.items.length}</span>
              </div>
              <span class="cat-chevron">▾</span>
            </div>
            <div class="cat-body">
              ${isCol ? '' : g.items.map(it => buildVaultRowHtml(it, false)).join('')}
            </div>
          </div>
        `;
      }).join('');

      listEl.querySelectorAll('.cat-head').forEach(head => {
        head.addEventListener('click', () => {
          const grp = head.closest('.cat-group');
          const id = grp.getAttribute('data-cat');
          const willExpand = grp.classList.contains('collapsed');
          grp.classList.toggle('collapsed');
          if (willExpand) {
            collapsedCats.delete(id);
            const body = grp.querySelector('.cat-body');
            if (body && !body.children.length) {
              const gObj = groups.find(x => x.cat.id === id);
              if (gObj) {
                body.innerHTML = gObj.items.map(it => buildVaultRowHtml(it, false)).join('');
                attachFaviconFallbacks(body);
                bindRowEvents(body);
              }
            }
          } else {
            collapsedCats.add(id);
          }
        });
      });
    } else {
      const limit = q ? combined.length : vaultRenderLimit;
      const sliced = combined.slice(0, limit);
      const moreHtml = combined.length > sliced.length
        ? `<button type="button" class="btn btn-sm btn-glass" id="vault-load-more" style="display:block;margin:8px auto 12px">আরও ${combined.length - sliced.length}টি দেখুন</button>`
        : '';
      listEl.innerHTML = sliced.map(item => buildVaultRowHtml(item, false)).join('') + moreHtml;
      const moreBtn = $('vault-load-more');
      if (moreBtn) {
        moreBtn.addEventListener('click', () => { vaultRenderLimit += VAULT_PAGE_SIZE; renderVaultTab(); });
      }
    }

    attachFaviconFallbacks(listEl);
    bindRowEvents(listEl);
  }

  function buildVaultRowHtml(item, isCurrentSite) {
    const isPk = item.kind === 'passkey';
    const pkBadge = (isPk || item.hasPasskey) ? '<span class="dk-pk-badge">⚡ PK</span>' : '';
    const pwTs = !isPk ? Number(item.raw?.passwordUpdatedAt || item.raw?.updatedAt || item.raw?.createdAt || 0) : 0;
    const isStalePw = pwTs > 0 && (Date.now() - pwTs) > 180 * 86400000;
    const ageBadge = isStalePw ? '<span class="dk-age-badge" title="১৮০+ দিন পুরনো পাসওয়ার্ড — বদলানোর পরামর্শ">⏱</span>' : '';
    const favStar = item.favorite ? '<span style="font-size:11px;">⭐</span>' : '';
    const launchIcon = isCurrentSite
      ? `<button class="btn-icon ghost act-fill" title="অটো-ফিল করুন"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg></button>`
      : (!isPk && item.url && !/^android(app)?:\/\//i.test(item.url) ? `<button class="btn-icon ghost act-launch" title="সাইট খুলুন ও অটো-লগইন"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg></button>` : '');

    return `
      <div class="bw-card" data-kind="${item.kind}" data-id="${escapeHtml(item.id)}" data-current="${isCurrentSite ? '1' : '0'}">
        ${siteIconHtml(item.url || item.title, item.title, item.user, item.id)}
        <div class="item-info">
          <div class="item-title">
            <span class="item-title-text">${escapeHtml(item.title)}</span>
            ${favStar}${pkBadge}${ageBadge}
          </div>
          <div class="item-sub">${escapeHtml(item.sub)}</div>
          ${(() => {
            const c = findLinkedAuthPro2fa(item);
            if (!c) return '';
            const fmt = c.code.length === 6 ? c.code.slice(0, 3) + ' ' + c.code.slice(3) : c.code;
            return `<button type="button" class="dk-live-2fa" data-2fa-id="${escapeHtml(c.id)}" data-2fa-code="${escapeHtml(c.code)}" title="ক্লিক করলে লাইভ 2FA কোড কপি হবে" style="margin-top:3px;display:inline-flex;align-items:center;gap:4px;padding:1.5px 7px;border-radius:7px;border:1px solid rgba(37,99,235,0.28);background:rgba(37,99,235,0.09);color:#1d4ed8;font:700 11px/1.35 ui-monospace,Menlo,monospace;cursor:pointer;">🔐 ${escapeHtml(fmt)} <span style="opacity:.75;font-size:10px">${c.left}s</span></button>`;
          })()}
        </div>
        <div class="item-actions">
          ${launchIcon}
          <button class="btn-icon ghost act-copy" title="${isPk ? 'ইউজারনেম কপি' : 'পাসওয়ার্ড কপি'}">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
          </button>
          <button class="btn-icon ghost act-more" title="আরও অপশন">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="5" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="12" cy="19" r="1.8"/></svg>
          </button>
        </div>
      </div>
    `;
  }

  async function directScriptFill(tabId, user, pass, totpCode) {
    try {
      // Ensure dropkey/content.js is injected on already-open tabs so Step 2 (password page) also auto-fills!
      await chrome.scripting.executeScript({ target: { tabId, allFrames: true }, files: ['dropkey/content.js'] }).catch(() => {});
      const results = await chrome.scripting.executeScript({
        target: { tabId, allFrames: true },
        args: [user || '', pass || '', totpCode || ''],
        func: (u, p, otp) => {
          const setVal = (el, val) => {
            if (!el || !val) return false;
            try { el.focus(); } catch (_) {}
            const desc = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value');
            if (desc && desc.set) desc.set.call(el, val);
            else el.value = val;
            try { el.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, inputType: 'insertText', data: val })); }
            catch (_) { el.dispatchEvent(new Event('input', { bubbles: true, composed: true })); }
            el.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
            return true;
          };
          const visible = Array.from(document.querySelectorAll('input')).filter(i => {
            if (i.disabled || i.readOnly) return false;
            const cs = getComputedStyle(i);
            if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) return false;
            const r = i.getBoundingClientRect();
            return r.width > 10 && r.height > 10 && r.bottom >= 0 && r.right >= 0;
          });
          const passEl = visible.find(i => i.type === 'password');
          let userEl =
            visible.find(i => i.id === 'identifierId' || i.name === 'identifier' || i.type === 'email') ||
            visible.find(i => ['email', 'text', 'tel'].includes((i.type || 'text').toLowerCase()) && !/search|query|postal|zip|promo|coupon/i.test((i.name || '') + ' ' + (i.placeholder || '') + ' ' + (i.getAttribute('aria-label') || '')));
          let ok = false;
          if (userEl && u) {
            ok = setVal(userEl, u) || ok;
            try { sessionStorage.setItem('dk_last_email_hint', u); } catch (_) {}
          }
          const isSignup = (passEl?.autocomplete || '').toLowerCase() === 'new-password' || visible.filter(i => i.type === 'password').length >= 2;
          if (passEl && p && !isSignup) ok = setVal(passEl, p) || ok;
          if (otp) {
            const otpEl = visible.find(i => {
              const t = (i.type || 'text').toLowerCase();
              if (!['text', 'tel', 'number', 'password', ''].includes(t)) return false;
              const nm = ((i.name || '') + ' ' + (i.id || '') + ' ' + (i.placeholder || '') + ' ' + (i.getAttribute('aria-label') || '')).toLowerCase();
              if (/\b(postal|zip|promo|coupon|voucher|cvv|cvc|captcha|card|phone|mobile)\b/.test(nm)) return false;
              return (i.autocomplete || '').toLowerCase() === 'one-time-code' || /\b(otp|totp|2fa|two.?factor|mfa|app_totp|auth.?code|verification.?code)\b/.test(nm);
            });
            const txt = (document.body?.innerText || '').slice(0, 1800).toLowerCase();
            const isEmailSms = /\b(email|e-mail|sms|phone|mobile)\s+verification\b/i.test(txt) || /\bwill\s+be\s+sent\s+to\b/i.test(txt);
            if (otpEl && !isEmailSms) ok = setVal(otpEl, otp) || ok;
          }
          return ok;
        }
      });
      return Array.isArray(results) && results.some(r => r && r.result === true);
    } catch (_) {
      return false;
    }
  }

  async function autofillOrLaunch(loginItem, forceLaunch = false) {
    const onSameSite = !forceLaunch && activeTab && activeTab.id && activeHost && C.loginMatchesHost(loginItem, activeHost);
    if (onSameSite) {
      let totpCode = '';
      if (loginItem.totp) {
        const t = await C.generateTotp(loginItem.totp);
        if (t) totpCode = t.code;
      }
      // Arm this tab in background so Step 2 (Password screen after clicking Next!) auto-fills this exact account!
      const armRes = await new Promise(r => chrome.runtime.sendMessage({ t: 'arm_tab_autologin', id: loginItem.id, tabId: activeTab.id, url: activeTab.url }, r));
      if (armRes && armRes.ok === false && armRes.error) {
        return showToast(armRes.error, true);
      }

      chrome.tabs.sendMessage(activeTab.id, {
        t: 'dk_fill_now',
        user: loginItem.user,
        pass: loginItem.pass,
        totpCode
      }, { frameId: 0 }, async (resp) => {
        if (chrome.runtime.lastError || !resp || !resp.ok) {
          const filled = await directScriptFill(activeTab.id, loginItem.user, loginItem.pass, totpCode);
          if (filled) {
            showToast('অটো-ফিল সম্পন্ন!');
            closePopupGracefully();
          } else {
            copyText(loginItem.user || loginItem.pass, 'অ্যাকাউন্ট');
          }
        } else {
          showToast('অটো-ফিল সম্পন্ন!');
          closePopupGracefully();
        }
      });
    } else if (loginItem.url) {
      chrome.runtime.sendMessage({ t: 'launch_and_autologin', id: loginItem.id }, () => {
        closePopupGracefully();
      });
    } else {
      openEditModal(loginItem);
    }
  }

  function bindRowEvents(container) {
    container.querySelectorAll('.dk-live-2fa').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const code = btn.dataset['2faCode'];
        if (code) copyText(code, '2FA কোড', true);
      });
    });
    container.querySelectorAll('.bw-card').forEach(card => {
      const kind = card.getAttribute('data-kind');
      const id = card.getAttribute('data-id');

      // Clicking any account card -> Smart Autofill (if on site) OR Launch & Auto-Login (if on another tab)!
      card.addEventListener('click', (e) => {
        if (e.target.closest('button')) return;
        if (kind === 'login') {
          const item = vault.logins.find(x => x.id === id);
          if (item) autofillOrLaunch(item, false);
        } else {
          const pk = vault.passkeys.find(x => x.id === id);
          if (pk) openPasskeyInspector(pk);
        }
      });

      const fillBtn = card.querySelector('.act-fill');
      if (fillBtn) {
        fillBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          const item = vault.logins.find(x => x.id === id);
          if (item) autofillOrLaunch(item, false);
        });
      }

      const launchBtn = card.querySelector('.act-launch');
      if (launchBtn) {
        launchBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          const item = vault.logins.find(x => x.id === id);
          if (item) autofillOrLaunch(item, true);
        });
      }

      const copyBtn = card.querySelector('.act-copy');
      if (copyBtn) {
        copyBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          if (kind === 'login') {
            const item = vault.logins.find(x => x.id === id);
            if (item) copyText(item.pass, 'পাসওয়ার্ড', true);
          } else {
            const pk = vault.passkeys.find(x => x.id === id);
            if (pk) copyText(pk.userName || pk.rpId, 'ইউজারনেম');
          }
        });
      }

      const moreBtn = card.querySelector('.act-more');
      if (moreBtn) {
        moreBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          openContextMenu(e.currentTarget, kind, id);
        });
      }
    });
  }

  function closeContextMenu() { $('ctx-menu').hidden = true; }

  // Bitwarden-Exact 3-Dot Menu (Autofill, Launch & Auto-Login, Favorite, Edit, Clone, Copy, Delete)
  function openContextMenu(anchorBtn, kind, id) {
    const menu = $('ctx-menu');
    const rect = anchorBtn.getBoundingClientRect();

    if (kind === 'login') {
      const item = vault.logins.find(x => x.id === id);
      if (!item) return;
      const isTempMailUser = /@(safix\.tech|mdsafiislam\.tech)$/i.test(String(item.user || '').trim());
      menu.innerHTML = `
        <button class="ctx-item" data-act="fill">⚡ Autofill / Auto-Login</button>
        <button class="ctx-item" data-act="copy-user">👤 Copy Email / User</button>
        <button class="ctx-item" data-act="copy-pass">🔑 Copy Password</button>
        ${item.totp ? '<button class="ctx-item" data-act="copy-totp">⏱️ Copy 2FA Code</button>' : ''}
        ${isTempMailUser ? '<button class="ctx-item" data-act="open-tempmail">📩 Temp Mail ইনবক্স</button>' : ''}
        <div class="ctx-sep"></div>
        <button class="ctx-item" data-act="fav">${item.favorite ? '★ Remove Favorite' : '☆ Favorite'}</button>
        <button class="ctx-item" data-act="edit">✏️ Edit</button>
        <button class="ctx-item" data-act="clone">📋 Clone</button>
        <div class="ctx-sep"></div>
        <button class="ctx-item danger" data-act="del">🗑️ Delete</button>
      `;
      menu.querySelectorAll('.ctx-item').forEach(btn => {
        btn.addEventListener('click', async () => {
          const act = btn.getAttribute('data-act');
          closeContextMenu();
          if (act === 'fill') await autofillOrLaunch(item, false);
          else if (act === 'copy-user') copyText(item.user, 'ইউজারনেম');
          else if (act === 'copy-pass') copyText(item.pass, 'পাসওয়ার্ড', true);
          else if (act === 'copy-totp') { const t = await C.generateTotp(item.totp); if (t) copyText(t.code, '2FA কোড', true); }
          else if (act === 'open-tempmail') {
            try { window.parent?.postMessage({ type: 'VOLTKEY_SWITCH_TAB', tab: 'mail', searchAddr: item.user }, location.origin); } catch (_) {}
          }
          else if (act === 'fav') {
            item.favorite = !item.favorite;
            item.updatedAt = Date.now();
            await persistVault();
            renderVaultTab();
            showToast(item.favorite ? 'ফেভারিটে যোগ হয়েছে' : 'ফেভারিট থেকে সরানো হয়েছে');
          } else if (act === 'edit') openEditModal(item);
          else if (act === 'clone') {
            vault.logins.push({ ...item, id: crypto.randomUUID(), name: item.name + ' (Copy)', createdAt: Date.now(), updatedAt: Date.now() });
            await persistVault();
            renderVaultTab();
            showToast('অ্যাকাউন্ট ক্লোন হয়েছে');
          } else if (act === 'del') {
            if (!(await openConfirmModal({ title: 'রিসাইকেল বিনে পাঠাবেন?', sub: 'এই আইটেমটি ৩০ দিনের জন্য রিসাইকেল বিনে থাকবে।', okLabel: 'মুছুন', danger: true }))) return;
            await persistVault((cur) => { C.moveToTrash(cur, 'login', id); });
            renderVaultTab();
            renderHealthTab();
            showToast('রিসাইকেল বিনে পাঠানো হয়েছে 🗑️');
          }
        });
      });
    } else {
      const pk = vault.passkeys.find(x => x.id === id);
      if (!pk) return;
      menu.innerHTML = `
        <button class="ctx-item" data-act="launch">🌐 Open Site</button>
        <button class="ctx-item" data-act="copy-user">👤 Copy Username</button>
        <div class="ctx-sep"></div>
        <button class="ctx-item danger" data-act="del">🗑️ Delete Passkey</button>
      `;
      menu.querySelectorAll('.ctx-item').forEach(btn => {
        btn.addEventListener('click', async () => {
          const act = btn.getAttribute('data-act');
          closeContextMenu();
          if (act === 'launch') chrome.tabs.create({ url: 'https://' + pk.rpId });
          else if (act === 'copy-user') copyText(pk.userName || pk.rpId, 'ইউজারনেম');
          else if (act === 'del') {
            if (!(await openConfirmModal({ title: 'পাসকি মুছবেন?', sub: 'এই পাসকিটি ৩০ দিনের জন্য রিসাইকেল বিনে থাকবে।', okLabel: 'মুছুন', danger: true }))) return;
            await persistVault((cur) => { C.moveToTrash(cur, 'passkey', id); });
            renderVaultTab();
            renderPasskeyTab();
            showToast('পাসকি রিসাইকেল বিনে পাঠানো হয়েছে 🗑️');
          }
        });
      });
    }

    menu.hidden = false;
    menu.style.top = Math.min(window.innerHeight - menu.offsetHeight - 10, rect.bottom + 4) + 'px';
    menu.style.left = Math.max(10, Math.min(window.innerWidth - menu.offsetWidth - 10, rect.right - menu.offsetWidth)) + 'px';
  }

  document.addEventListener('click', (e) => {
    if (!e.target.closest('#ctx-menu') && !e.target.closest('.act-more')) closeContextMenu();
  });

  // ===== TAB 2: PASSKEY =====
  function renderPasskeyTab() {
    const q = ($('pk-search').value || '').trim().toLowerCase();
    const allPks = (vault.passkeys || []).slice().sort((a, b) => (b.lastUsedAt || 0) - (a.lastUsedAt || 0));
    const orphans = allPks.filter(p => Boolean(p.orphanedAt));
    if ($('btn-clean-orphan-pk')) $('btn-clean-orphan-pk').hidden = orphans.length === 0;

    const bypassBar = $('pk-bypass-bar');
    const bypassHosts = Array.isArray(settings?.passkeyNativeBypassHosts) ? settings.passkeyNativeBypassHosts : [];
    if (bypassBar) {
      bypassBar.hidden = bypassHosts.length === 0;
      if (bypassHosts.length) {
        bypassBar.innerHTML = `<div style="font-size:11px;font-weight:700;color:var(--muted);margin-bottom:6px;">🖥️ OS / Hardware Passkey বাইপাস চালু সাইট:</div><div style="display:flex;gap:5px;flex-wrap:wrap;">` +
          bypassHosts.map(h => `<button type="button" class="view-chip" data-unbypass="${escapeHtml(h)}" title="পুনরায় Spectra Passkey চালু করুন">${escapeHtml(h)} ✕</button>`).join('') +
          `</div>`;
        bypassBar.querySelectorAll('[data-unbypass]').forEach(b => {
          b.addEventListener('click', async () => {
            const host = b.getAttribute('data-unbypass');
            const next = (settings.passkeyNativeBypassHosts || []).filter(x => x !== host);
            settings = await C.saveSettings({ passkeyNativeBypassHosts: next });
            renderPasskeyTab();
            showToast(`${host}-এ Spectra Passkey আবার চালু হয়েছে ✓`);
          });
        });
      }
    }

    const candBar = $('pk-candidates-bar');
    if (candBar) {
      const rep = H.analyzeVault(vault, leakMap, authPro2faCache);
      const uniqueCands = [];
      const seenSite = new Set();
      for (const c of (rep.passkeyCandidates || [])) {
        const k = c.siteName || C.extractHost(c.item?.url || '');
        if (!seenSite.has(k)) { seenSite.add(k); uniqueCands.push(c); }
      }
      candBar.hidden = uniqueCands.length === 0;
      if (uniqueCands.length) {
        candBar.innerHTML = `<div style="font-size:11px;font-weight:700;color:var(--accent);margin-bottom:6px;">⚡ Passkey চালু করা যাবে (${uniqueCands.length}টি সাইট):</div><div style="display:flex;gap:5px;flex-wrap:wrap;">` +
          uniqueCands.slice(0, 6).map(c => `<button type="button" class="view-chip" data-pkurl="${escapeHtml(c.passkeyUrl || '')}">${escapeHtml(c.siteName)} +</button>`).join('') +
          `</div>`;
        candBar.querySelectorAll('[data-pkurl]').forEach(b => {
          b.addEventListener('click', () => {
            const u = b.getAttribute('data-pkurl');
            if (u) chrome.tabs.create({ url: u });
          });
        });
      }
    }

    let list = allPks;
    if (q) {
      list = list.filter(p => (p.rpId || '').toLowerCase().includes(q) || (p.userName || '').toLowerCase().includes(q));
    }
    const el = $('passkey-list');
    if (!list.length) {
      el.innerHTML = `<div class="empty-box"><div style="font-size:28px;margin-bottom:6px;">🗝️</div><div>এখনো কোনো পাসকি সেভ নেই।</div><div style="font-size:11.5px;margin-top:4px;">যেকোনো সাইটে Passkey তৈরি করলে Spectra নিজে থেকেই সাজেস্ট করবে।</div></div>`;
      return;
    }
    el.innerHTML = list.map(pk => {
      const dateStr = pk.lastUsedAt ? new Date(pk.lastUsedAt).toLocaleDateString('bn-BD') : 'নতুন';
      const algTag = pk.algorithm === -8 ? 'Ed25519' : pk.algorithm === -257 ? 'RS256' : 'ES256';
      const orphanTag = pk.orphanedAt ? `<span class="pill danger" style="font-size:9.5px;padding:1px 6px;">অকার্যকর</span>` : '';
      return `
        <div class="bw-card" data-kind="passkey" data-id="${escapeHtml(pk.id)}">
          ${siteIconHtml('https://' + pk.rpId, pk.rpId, pk.userName, pk.id)}
          <div class="item-info">
            <div class="item-title"><span class="item-title-text">${escapeHtml(pk.rpId)}</span><span class="badge-passkey">${escapeHtml(algTag)}</span>${orphanTag}</div>
            <div class="item-sub">${escapeHtml(pk.userName || pk.userDisplayName || 'Account')} • ${pk.useCount ?? pk.signCount ?? 0}x (${dateStr})</div>
          </div>
          <button class="btn-icon ghost act-more">⋮</button>
        </div>
      `;
    }).join('');
    attachFaviconFallbacks(el);
    bindRowEvents(el);
  }

  // ===== TAB 3: ULTRA-POWERFUL HEALTH =====
  function renderHealthTab() {
    const rep = H.analyzeVault(vault, leakMap, authPro2faCache);
    const ring = $('health-score-ring');
    ring.textContent = String(rep.overallScore);
    if (rep.overallScore >= 80) {
      ring.style.background = 'var(--grad-mint)';
      $('health-sub').textContent = 'চমৎকার! আপনার অ্যাকাউন্টগুলো সুরক্ষিত';
    } else if (rep.overallScore >= 55) {
      ring.style.background = 'var(--grad-sunset)';
      $('health-sub').textContent = `${rep.accountReports.length}টি অ্যাকাউন্টে মনোযোগ প্রয়োজন`;
    } else {
      ring.style.background = 'var(--grad-danger)';
      $('health-sub').textContent = `জরুরি! ${rep.leaked.length} লিকড, ${rep.reused.length} পুনর্ব্যবহৃত`;
    }

    $('st-leaked').textContent = String(rep.leaked.length);
    $('st-reused').textContent = String(rep.reused.length);
    $('st-weak').textContent = String(rep.weak.length + rep.personal.length);
    $('st-no2fa').textContent = String(rep.unprotected.length + rep.insecureHttp.length);
    const dupCount = (rep.duplicateIds || []).length;
    $('dup-clean-bar').hidden = dupCount === 0;
    if (dupCount > 0) $('dup-clean-txt').textContent = `🧹 ${dupCount}টি ডুপ্লিকেট অ্যাকাউন্ট পাওয়া গেছে`;
    if ($('btn-fix-wizard')) {
      const wizCount = rep.accountReports.length;
      $('btn-fix-wizard').hidden = wizCount === 0;
      if (wizCount > 0) $('btn-fix-wizard').textContent = `🛠️ ফিক্স উইজার্ড (${wizCount})`;
    }

    document.querySelectorAll('.stat-box').forEach(b => b.classList.toggle('active', b.getAttribute('data-hfilter') === healthFilter));
    const filterLabels = { all: 'সব সমস্যা', leaked: '🚨 লিকড পাসওয়ার্ড', reused: '🔁 একাধিক সাইটে ব্যবহৃত', weak: '⚠️ দুর্বল / ব্যক্তিগত তথ্যযুক্ত', no2fa: '🛡️ 2FA নেই / অনিরাপদ HTTP' };
    $('health-filter-bar').hidden = healthFilter === 'all';
    $('health-filter-lbl').textContent = filterLabels[healthFilter] || 'সব সমস্যা';

    let reports = rep.accountReports;
    if (healthFilter === 'leaked') reports = reports.filter(r => r.reasons.some(x => x.type === 'leaked'));
    else if (healthFilter === 'reused') reports = reports.filter(r => r.reasons.some(x => x.type === 'reused'));
    else if (healthFilter === 'weak') reports = reports.filter(r => r.reasons.some(x => x.type === 'weak' || x.type === 'personal'));
    else if (healthFilter === 'no2fa') reports = reports.filter(r => r.reasons.some(x => x.type === 'no2fa' || x.type === 'http'));

    const issuesEl = $('health-issues-list');
    if (!reports.length) {
      issuesEl.innerHTML = `<div class="empty-box" style="padding:18px;">✅ এই ক্যাটাগরিতে কোনো সমস্যা পাওয়া যায়নি।</div>`;
      return;
    }

    const isSafeHttps = (u) => {
      try { return new URL(String(u || '')).protocol === 'https:'; } catch { return false; }
    };
    issuesEl.innerHTML = reports.map(r => {
      const it = r.item;
      const sevPill = r.severity === 3 ? '<span class="pill danger">CRITICAL</span>' : r.severity === 2 ? '<span class="pill amber">HIGH RISK</span>' : '<span class="pill cyan">ADVICE</span>';
      const lines = r.reasons.map(rs => `<div class="risk-line ${rs.type === 'leaked' ? 'crit' : ''}">• ${escapeHtml(rs.text)}</div>`).join('');
      const dir = (window.DropKeyDirectories && window.DropKeyDirectories.lookupSite) ? window.DropKeyDirectories.lookupSite(it.url || it.name) : null;
      const tfaLink = isSafeHttps(r.tfaUrl) ? r.tfaUrl : (dir && isSafeHttps(dir.tfaUrl) ? dir.tfaUrl : '');
      const pkLink = isSafeHttps(r.passkeyUrl) ? r.passkeyUrl : (dir && isSafeHttps(dir.passkeyUrl) ? dir.passkeyUrl : '');
      const needsStrongPw = r.reasons.some(x => x.type === 'weak' || x.type === 'reused' || x.type === 'leaked' || x.type === 'personal');
      const strongBtn = needsStrongPw ? `<button type="button" class="btn btn-sm btn-mint gen-strong-btn" title="১৬-অক্ষরের শক্তিশালী পাসওয়ার্ড তৈরি ও কপি">⚡ শক্তিশালী পাসওয়ার্ড</button>` : '';
      const quick2fa = tfaLink ? `<button type="button" class="btn btn-sm btn-glass open-url-btn" data-url="${escapeHtml(tfaLink)}">🛡️ 2FA সেটআপ</button>` : '';
      const quickPk = pkLink ? `<button type="button" class="btn btn-sm btn-glass open-url-btn" data-url="${escapeHtml(pkLink)}">🔑 Passkey</button>` : '';
      return `
        <div class="risk-card" data-fix-id="${escapeHtml(it.id)}">
          <div style="display:flex;align-items:center;gap:10px;">
            ${siteIconHtml(it.url || it.name, it.name, it.user, it.id)}
            <div class="item-info">
              <div class="item-title"><span class="item-title-text">${escapeHtml(it.name)}</span>${sevPill}</div>
              <div class="item-sub">${escapeHtml(it.user || '—')}</div>
            </div>
            <div style="display:flex;gap:4px;flex-wrap:wrap;justify-content:flex-end;">
              ${strongBtn}${quick2fa}${quickPk}
              <button class="btn btn-sm btn-aqua fix-btn">ঠিক করুন</button>
            </div>
          </div>
          <div class="risk-reasons">${lines}</div>
        </div>
      `;
    }).join('');
    attachFaviconFallbacks(issuesEl);
    issuesEl.querySelectorAll('.open-url-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const u = btn.getAttribute('data-url');
        if (u && isSafeHttps(u)) chrome.tabs.create({ url: u });
      });
    });
    issuesEl.querySelectorAll('[data-fix-id]').forEach(card => {
      const id = card.getAttribute('data-fix-id');
      const strongBtn = card.querySelector('.gen-strong-btn');
      if (strongBtn) {
        strongBtn.addEventListener('click', async () => {
          const it = vault.logins.find(x => x.id === id);
          if (!it) return;
          const pw = C.generatePassword({ length: 16, upper: true, lower: true, digits: true, symbols: true });
          try { await navigator.clipboard.writeText(pw); } catch {}
          openEditModal(it);
          const inp = $('ed-pass');
          if (inp) { inp.value = pw; inp.type = 'text'; updateEditStrength(); }
          toast('⚡ ১৬-অক্ষরের শক্তিশালী পাসওয়ার্ড তৈরি ও কপি হয়েছে — সেভ করুন!');
        });
      }
      card.querySelector('.fix-btn').addEventListener('click', () => {
        const it = vault.logins.find(x => x.id === id);
        if (it) openEditModal(it);
      });
    });
  }

  // ===== ADD / EDIT MODAL =====
  function updateEditStrength() {
    const st = H.analyzePasswordStrength($('ed-pass').value || '', $('ed-user').value, $('ed-name').value);
    const bar = $('ed-strength-bar');
    bar.style.width = st.score + '%';
    bar.style.background = st.level === 'bad' ? 'var(--grad-danger)' : st.level === 'warn' ? 'var(--grad-sunset)' : 'var(--grad-mint)';
  }

  function openEditModal(item) {
    $('edit-modal-title').textContent = item ? 'লগইন এডিট করুন' : 'নতুন লগইন যোগ করুন';
    $('ed-id').value = item ? item.id : '';
    $('ed-name').value = item ? item.name : (activeHost || '');
    $('ed-url').value = item ? item.url : (activeTab && activeTab.url && /^https?:\/\//i.test(activeTab.url) ? activeTab.url : '');
    $('ed-user').value = item ? item.user : '';
    $('ed-pass').value = item ? item.pass : '';
    $('ed-pass').type = 'password';
    $('ed-totp').value = item ? (item.totp || '') : '';
    if ($('ed-note')) $('ed-note').value = item ? (item.note || '') : '';
    $('ed-fav').checked = item ? Boolean(item.favorite) : false;
    updateEditStrength();
    $('edit-modal').hidden = false;
  }

  // ===== EVENT WIRING =====
  const TITLES = { vault: 'Vault', passkey: 'Passkey', health: 'Health' };
  document.querySelectorAll('.nav-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      currentNav = btn.getAttribute('data-tab');
      $('header-title').textContent = TITLES[currentNav] || 'Vault';
      $('btn-add').hidden = currentNav !== 'vault';
      document.querySelectorAll('.nav-btn').forEach(b => b.classList.toggle('active', b === btn));
      document.querySelectorAll('.tab-sec').forEach(s => { s.hidden = s.id !== 'tab-' + currentNav; });
      if (currentNav === 'vault') renderVaultTab();
      else if (currentNav === 'passkey') renderPasskeyTab();
      else if (currentNav === 'health') renderHealthTab();
    });
  });

  // Theme Toggle (Light Default <-> Dark Mode + synced Palette)
  async function toggleTheme() {
    const next = (settings.theme || 'light') === 'dark' ? 'light' : 'dark';
    settings = await C.saveSettings({ theme: next });
    applyTheme(next);
  }
  if ($('btn-theme')) $('btn-theme').addEventListener('click', toggleTheme);
  if ($('set-dark-mode')) {
    $('set-dark-mode').addEventListener('change', async (e) => {
      const next = e.target.checked ? 'dark' : 'light';
      settings = await C.saveSettings({ theme: next });
      applyTheme(next);
    });
  }

  // Listen to OMNIKEY outer popup for theme/palette sync & cloud vault refresh
  window.addEventListener('message', async (e) => {
    const d = e?.data;
    if (!d || typeof d !== 'object') return;
    if (d.type === 'VOLTKEY_THEME_SYNC') {
      applyTheme(d.theme, d.palette);
      if (typeof d.fx === 'boolean') {
        document.documentElement.setAttribute('data-fx', d.fx ? 'on' : 'off');
      }
    } else if (d.type === 'VOLTKEY_REFRESH_VAULT') {
      try {
        session = await C.getSession();
        if (session && session.key) {
          vault = await C.loadVault(session.key, session.storageKey);
          if (currentNav === 'vault') renderVaultTab();
          else if (currentNav === 'passkey') renderPasskeyTab();
          else if (currentNav === 'health') renderHealthTab();
          try { window.dispatchEvent(new CustomEvent('dk-vault-changed', { detail: { vault } })); } catch (_) {}
        }
      } catch (_) {}
    }
  });

  // Category Grouping Toggle
  $('btn-group-toggle').addEventListener('click', async () => {
    settings = await C.saveSettings({ groupedView: !settings.groupedView });
    $('btn-group-toggle').classList.toggle('active', Boolean(settings.groupedView));
    renderVaultTab();
  });

  // Google Sign-In
  async function handleGoogleSignIn(btnEl) {
    btnEl.disabled = true;
    try {
      const res = await A.signInWithGoogle();
      session = await C.getSession();
      vault = res.vault;
      showMainApp();
      if (res.needsDriveApi) {
        showToast('লগইন সম্পন্ন! সিঙ্কের জন্য Google Drive API চালু করুন', true);
        $('account-modal').hidden = false;
      } else {
        showToast(res.synced ? 'Google লগইন ও ক্লাউড সিঙ্ক সম্পন্ন!' : 'Google লগইন সম্পন্ন!');
      }
    } catch (err) {
      $('oauth-err-text').textContent = 'Google লগইন ত্রুটি: ' + (err.message || err);
      $('oauth-uri-box').textContent = err.redirectUri || A.getRedirectUri();
      $('oauth-help').hidden = false;
      showToast('Google লগইন সম্পন্ন হয়নি', true);
    } finally {
      btnEl.disabled = false;
    }
  }
  $('btn-google-login').addEventListener('click', () => handleGoogleSignIn($('btn-google-login')));
  $('btn-connect-google').addEventListener('click', async () => { $('account-modal').hidden = true; await handleGoogleSignIn($('btn-connect-google')); });
  $('oauth-uri-box').addEventListener('click', () => copyText($('oauth-uri-box').textContent, 'Redirect URI'));

  $('btn-local-start').addEventListener('click', async () => {
    const res = await A.signInLocal('My Vault');
    session = await C.getSession();
    vault = res.vault;
    showMainApp();
    showToast('ভল্ট তৈরি হয়েছে — সব সময় আনলক থাকবে!');
  });

  $('btn-add').addEventListener('click', () => openEditModal(null));
  $('btn-popout').addEventListener('click', () => chrome.tabs.create({ url: chrome.runtime.getURL('dropkey/vault.html') }));
  $('btn-avatar').addEventListener('click', () => { $('account-modal').hidden = false; });
  $('btn-quick-settings').addEventListener('click', () => {
    const panel = $('vault-filter-panel');
    if (!panel) return;
    panel.hidden = !panel.hidden;
    if (!panel.hidden) renderVaultTab();
  });

  let vaultSearchTimer = null;
  $('vault-search').addEventListener('input', () => {
    clearTimeout(vaultSearchTimer);
    vaultSearchTimer = setTimeout(() => { vaultRenderLimit = VAULT_PAGE_SIZE; renderVaultTab(); }, 85);
  });
  $('type-filter').addEventListener('change', () => { vaultRenderLimit = VAULT_PAGE_SIZE; renderVaultTab(); });
  let pkSearchTimer = null;
  $('pk-search').addEventListener('input', () => {
    clearTimeout(pkSearchTimer);
    pkSearchTimer = setTimeout(renderPasskeyTab, 85);
  });

  // Health filter boxes
  document.querySelectorAll('.stat-box').forEach(box => {
    box.addEventListener('click', () => {
      const f = box.getAttribute('data-hfilter');
      healthFilter = healthFilter === f ? 'all' : f;
      renderHealthTab();
    });
  });
  $('health-filter-reset').addEventListener('click', () => { healthFilter = 'all'; renderHealthTab(); });

  $('close-edit-modal').addEventListener('click', () => { $('edit-modal').hidden = true; });
  $('ed-cancel-btn').addEventListener('click', () => { $('edit-modal').hidden = true; });
  $('ed-pass').addEventListener('input', updateEditStrength);
  $('ed-toggle-pw').addEventListener('click', () => { const p = $('ed-pass'); p.type = p.type === 'password' ? 'text' : 'password'; });
  $('ed-gen-pw').addEventListener('click', () => {
    const pw = C.generatePassword({ length: settings.defaultGenLength || 20 });
    $('ed-pass').value = pw; $('ed-pass').type = 'text'; updateEditStrength();
    copyText(pw, 'নতুন পাসওয়ার্ড', true);
  });
  $('ed-save-btn').addEventListener('click', async () => {
    const id = $('ed-id').value;
    const name = $('ed-name').value.trim();
    const url = $('ed-url').value.trim();
    const user = $('ed-user').value.trim();
    const pass = $('ed-pass').value;
    const totp = $('ed-totp').value.trim();
    const favorite = $('ed-fav').checked;
    if (!name && !url) return showToast('সাইটের নাম বা URL দিন', true);

    const now = Date.now();
    const note = $('ed-note') ? $('ed-note').value.trim() : '';

    if (id) {
      const ex = vault.logins.find(x => x.id === id);
      if (ex) {
        const ft = { ...(ex.fieldTimestamps || {}) };
        const nextName = name || C.extractHost(url);
        if (ex.name !== nextName) ft.name = now;
        if (ex.url !== url) ft.url = now;
        if (ex.user !== user) ft.user = now;
        const passChanged = ex.pass !== pass;
        if (passChanged) {
          if (ex.pass) {
            ex.history = ex.history || [];
            ex.history.unshift({ pass: ex.pass, changedAt: now });
            ex.history = ex.history.slice(0, 5);
          }
          ft.pass = now;
          ex.leakCount = 0;
        }
        if ((ex.totp || '') !== totp) ft.totp = now;
        if ((ex.note || '') !== note) ft.note = now;
        if (Boolean(ex.favorite) !== favorite) ft.favorite = now;

        const oldPrimary = ex.url;
        const extraUris = (ex.uris || []).filter(u => u && u !== oldPrimary);
        ex.name = nextName;
        ex.url = url;
        ex.uris = Array.from(new Set([url, ...extraUris].filter(Boolean)));
        ex.user = user; ex.pass = pass; ex.totp = totp;
        ex.note = $('ed-note') ? note : (ex.note || '');
        ex.favorite = favorite;
        ex.fieldTimestamps = ft;
        ex.updatedAt = now;
      }
    } else {
      vault.logins.push({
        id: crypto.randomUUID(), name: name || C.extractHost(url) || 'Untitled',
        url, uris: url ? [url] : [], androidPackage: '', user, pass, totp, note,
        favorite, createdAt: now, updatedAt: now,
        fieldTimestamps: { name: now, url: now, user: now, pass: now, totp: now, note: now, favorite: now },
        history: []
      });
    }
    await persistVault();
    $('edit-modal').hidden = true;
    renderVaultTab(); renderHealthTab();
    showToast(id ? 'আপডেট হয়েছে!' : 'নতুন লগইন সেভ হয়েছে!');
  });

  $('btn-scan-leaks').addEventListener('click', async () => {
    const btn = $('btn-scan-leaks');
    btn.disabled = true;
    $('scan-progress-wrap').hidden = false;
    $('scan-progress-bar').style.width = '8%';
    try {
      const { results, errorCount } = await H.scanAllLeaks(vault.logins || [], (done, total) => {
        $('scan-progress-bar').style.width = (total ? Math.round((done / total) * 100) : 100) + '%';
      });
      leakMap = results;
      let leakedCount = 0;
      for (const it of vault.logins || []) {
        const r = results[it.id];
        if (r && !r.error) it.leakCount = r.pwned ? r.count : 0;
        if (it.leakCount > 0) leakedCount++;
      }
      await persistVault();
      renderHealthTab();
      if (errorCount > 0) {
        showToast(`⚠️ ${errorCount}টি চেক ব্যর্থ (অফলাইন/নেটওয়ার্ক ত্রুটি), লিক: ${leakedCount}`, true);
      } else {
        showToast(leakedCount > 0 ? `সতর্কতা: ${leakedCount}টি পাসওয়ার্ড লিক হয়েছে!` : 'স্ক্যান সম্পন্ন — কোনো লিক নেই!', leakedCount > 0);
      }
    } catch (err) {
      showToast('স্ক্যান ত্রুটি: ' + (err.message || err), true);
    } finally {
      btn.disabled = false;
      setTimeout(() => { $('scan-progress-wrap').hidden = true; }, 800);
    }
  });

  // Account & Settings Modal
  $('close-acc-modal').addEventListener('click', () => { $('account-modal').hidden = true; });
  $('btn-sync-now').addEventListener('click', async () => {
    const btn = $('btn-sync-now'); btn.disabled = true;
    try {
      const res = await runAutoSync(true);
      if (res && res.synced) showToast('Google Drive সিঙ্ক সম্পন্ন!');
      else showToast((res && res.error) || 'সিঙ্ক করা যায়নি', true);
    } finally { btn.disabled = false; }
  });
  $('btn-enable-drive-api').addEventListener('click', () => {
    chrome.tabs.create({ url: 'https://console.cloud.google.com/apis/library/drive.googleapis.com' });
  });
  $('btn-open-full-v').addEventListener('click', () => {
    chrome.tabs.create({ url: chrome.runtime.getURL('dropkey/vault.html') });
  });
  $('set-auto-sync').addEventListener('change', async (e) => {
    settings = await C.saveSettings({ autoCloudSync: e.target.checked });
    showToast(e.target.checked ? 'অটো ক্লাউড সিঙ্ক চালু' : 'অটো ক্লাউড সিঙ্ক বন্ধ');
    if (e.target.checked) runAutoSync(false);
  });

  $('btn-import-csv').addEventListener('click', () => $('hidden-import-input').click());
  $('hidden-import-input').addEventListener('change', async (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      const parsed = IMP.parseImportFile(file.name, await file.text());
      if (parsed.encrypted) {
        const pw = await openMaskedPrompt({ title: 'ব্যাকআপ ডিক্রিপ্ট করুন', sub: 'এনক্রিপ্টেড ব্যাকআপের পাসওয়ার্ড দিন:', placeholder: 'পাসওয়ার্ড' });
        if (!pw) return;
        const dec = await C.decryptEncryptedBackup(parsed.raw, pw);
        const st = IMP.mergeIntoVault(vault, dec);
        await persistVault(); renderVaultTab(); renderPasskeyTab(); renderHealthTab();
        $('account-modal').hidden = true;
        showToast(`ইমপোর্ট: +${st.addedLogins} লগইন, +${st.addedPasskeys} পাসকি`);
        return;
      }
      const st = IMP.mergeIntoVault(vault, parsed);
      await persistVault(); renderVaultTab(); renderPasskeyTab(); renderHealthTab();
      $('account-modal').hidden = true;
      showToast(`${parsed.format}: +${st.addedLogins} নতুন, ${st.updatedLogins} আপডেট!`);
    } catch (err) { showToast('ইমপোর্ট ব্যর্থ: ' + (err.message || err), true); }
  });

  function downloadFile(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = filename; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  $('btn-export-csv').addEventListener('click', () => { downloadFile(`Spectra-Passwords-${Date.now()}.csv`, IMP.exportAsCSV(vault), 'text/csv;charset=utf-8'); showToast('CSV ডাউনলোড হয়েছে'); });
  $('btn-export-json').addEventListener('click', async () => {
    if (!(await openConfirmModal({ title: 'Plaintext JSON সতর্কতা', sub: 'এই JSON ফাইলে আপনার সব পাসওয়ার্ড ও পাসকি প্রাইভেট কী অ-এনক্রিপ্টেড অবস্থায় থাকবে। তবুও ডাউনলোড করবেন?', okLabel: 'ডাউনলোড', danger: true }))) return;
    downloadFile(`Spectra-Vault-${Date.now()}.json`, JSON.stringify(vault, null, 2), 'application/json');
    showToast('JSON ডাউনলোড হয়েছে');
  });

  // Default Browser Password Manager Toggle (Bitwarden-style!)
  $('set-default-pm').addEventListener('change', (e) => {
    const enabled = e.target.checked;
    chrome.runtime.sendMessage({ t: 'set_default_pm', enabled }, (res) => {
      if (!res || !res.ok) {
        e.target.checked = !enabled;
        return showToast('ব্রাউজার পলিসির কারণে পরিবর্তন করা যায়নি', true);
      }
      settings.defaultPasswordManager = enabled;
      showToast(enabled ? 'ডিফল্ট পাসওয়ার্ড ম্যানেজার হিসেবে সেট হয়েছে!' : 'ব্রাউজার ডিফল্ট ফিরিয়ে আনা হয়েছে');
    });
  });
  $('set-smart-autofill').addEventListener('change', async (e) => { settings = await C.saveSettings({ smartAutoFill: e.target.checked }); showToast(e.target.checked ? 'স্মার্ট অটো-ফিল চালু' : 'বন্ধ'); });
  $('set-passkey').addEventListener('change', async (e) => { settings = await C.saveSettings({ passkeyIntercept: e.target.checked }); showToast(e.target.checked ? 'পাসকি সিস্টেম চালু' : 'বন্ধ'); });
  $('set-pk-pin-req').addEventListener('change', async (e) => {
    const wantEnable = e.target.checked;
    if (!wantEnable) {
      const oldPin = await openMaskedPrompt({ title: 'বর্তমান PIN দিন', sub: 'পাসকি PIN লক বন্ধ করতে বর্তমান PIN যাচাই করুন:', placeholder: 'বর্তমান PIN' });
      if (!oldPin || !(await C.verifyPasskeyPin(oldPin))) { e.target.checked = true; return showToast('ভুল PIN!', true); }
    }
    settings = await C.saveSettings({ passkeyPinRequired: wantEnable });
    showToast(wantEnable ? 'পাসকি PIN লক চালু' : 'পাসকি PIN লক বন্ধ');
  });
  $('set-pk-pin').addEventListener('change', async (e) => {
    const val = (e.target.value || '').trim();
    e.target.value = '';
    if (!val) return;
    if (val.length < 4 || val.length > 12) return showToast('৪ থেকে ১২ অক্ষরের PIN দিন', true);
    const oldPin = await openMaskedPrompt({ title: 'বর্তমান PIN যাচাই', sub: 'নতুন PIN সেট করতে আগের PIN দিন:', placeholder: 'বর্তমান PIN' });
    if (!oldPin || !(await C.verifyPasskeyPin(oldPin))) return showToast('বর্তমান PIN মেলেনি!', true);
    settings = await C.setPasskeyPin(val);
    showToast('পাসকি PIN নিরাপদে আপডেট হয়েছে!');
  });
  if ($('set-pk-trust-min')) {
    $('set-pk-trust-min').addEventListener('change', async (e) => {
      const m = Number(e.target.value) || 0;
      settings = await C.saveSettings({ passkeyTrustMinutes: m });
      if (m === 0) chrome.runtime.sendMessage({ t: 'pk_lock_trust' }).catch(() => {});
      showToast(m > 0 ? `পাসকি ট্রাস্ট সেশন ${m} মিনিট সেট হয়েছে ✓` : 'প্রতিবার পাসকি PIN চাওয়া হবে');
    });
  }
  if ($('btn-export-passkeys')) {
    $('btn-export-passkeys').addEventListener('click', async () => {
      const pks = vault.passkeys || [];
      if (!pks.length) return showToast('কোনো পাসকি সেভ নেই', true);
      const pw = await openMaskedPrompt({ title: 'এনক্রিপ্টেড Passkey ব্যাকআপ', sub: 'ব্যাকআপ ফাইল লক করতে পাসওয়ার্ড দিন (কমপক্ষে ১০ অক্ষর):', placeholder: 'ব্যাকআপ পাসওয়ার্ড' });
      if (!pw || pw.length < 10) return showToast('কমপক্ষে ১০ অক্ষরের শক্তিশালী পাসওয়ার্ড দিন', true);
      try {
        const encObj = await C.exportEncryptedBackup({ logins: [], passkeys: pks, custom: {}, cards: [], identities: [], notes: [] }, pw);
        const encText = typeof encObj === 'string' ? encObj : JSON.stringify(encObj, null, 2);
        downloadFile(`Spectra-Passkeys-Backup-${new Date().toISOString().slice(0, 10)}.json`, encText, 'application/json');
        showToast(`${pks.length}টি পাসকি এনক্রিপ্টেড ব্যাকআপ ডাউনলোড হয়েছে ✓`);
      } catch (e) {
        showToast(e?.message || 'ব্যাকআপ তৈরি ব্যর্থ হয়েছে', true);
      }
    });
  }
  if ($('btn-clean-orphan-pk')) {
    $('btn-clean-orphan-pk').addEventListener('click', async () => {
      const orphans = (vault.passkeys || []).filter(p => Boolean(p.orphanedAt));
      if (!orphans.length) return;
      if (!(await openConfirmModal({ title: 'অকার্যকর পাসকি পরিষ্কার', sub: `${orphans.length}টি অকার্যকর (সাইট থেকে মুছে ফেলা) পাসকি রিসাইকেল বিনে পাঠাবেন?`, okLabel: 'পরিষ্কার করুন', danger: true }))) return;
      await persistVault((cur) => { for (const p of orphans) C.moveToTrash(cur, 'passkey', p.id); });
      renderVaultTab(); renderPasskeyTab();
      showToast(`${orphans.length}টি অকার্যকর পাসকি পরিষ্কার করা হয়েছে 🗑️`);
    });
  }
  if ($('set-remote-fav')) {
    $('set-remote-fav').addEventListener('change', async (e) => {
      settings = await C.saveSettings({ remoteFavicons: e.target.checked });
      renderVaultTab(); renderPasskeyTab(); renderHealthTab();
      showToast(e.target.checked ? 'রিমোট আইকন চালু' : 'প্রাইভেট লোকাল আইকন চালু');
    });
  }
  $('set-autosave').addEventListener('change', async (e) => { settings = await C.saveSettings({ autoSavePrompt: e.target.checked }); showToast(e.target.checked ? 'অটো-সেভ চালু' : 'বন্ধ'); });

  $('btn-sign-out').addEventListener('click', async () => {
    await A.signOut(); session = null; vault = null;
    $('account-modal').hidden = true; $('main-view').hidden = true; $('login-view').hidden = false;
    showToast('সাইন আউট হয়েছে');
  });


  let inspectedPk = null;
  function openPasskeyInspector(pk) {
    inspectedPk = pk;
    const created = pk.createdAt ? new Date(pk.createdAt).toLocaleString('bn-BD') : '—';
    const lastUsed = pk.lastUsedAt ? new Date(pk.lastUsedAt).toLocaleString('bn-BD') : '—';
    $('pk-detail-body').innerHTML = `
      <div class="drop-card" style="padding:11px 12px;margin-bottom:10px;display:flex;align-items:center;gap:10px;">
        ${siteIconHtml('https://' + pk.rpId, pk.rpId, pk.userName, pk.id)}
        <div class="item-info">
          <div class="item-title">${escapeHtml(pk.rpName || pk.rpId)}</div>
          <div class="item-sub">${escapeHtml(pk.userName || pk.userDisplayName || 'Account')}</div>
        </div>
        <span class="badge-passkey">${escapeHtml(pk.keyType || 'ES256')}</span>
      </div>
      <div class="toggle-row"><span>ডোমেইন (RP ID)</span><strong>${escapeHtml(pk.rpId)}</strong></div>
      <div class="toggle-row"><span>ব্যবহার সংখ্যা (Use Count)</span><strong>${pk.useCount ?? pk.signCount ?? 0}x</strong></div>
      <div class="toggle-row"><span>সিঙ্ক স্ট্যাটাস</span><span class="pill mint">Synced • Mobile Ready</span></div>
      <div class="toggle-row"><span>তৈরি হয়েছে</span><span>${escapeHtml(created)}</span></div>
      <div class="toggle-row"><span>সর্বশেষ ব্যবহার</span><span>${escapeHtml(lastUsed)}</span></div>
    `;
    attachFaviconFallbacks($('pk-detail-body'));
    $('pk-detail-modal').hidden = false;
  }

  $('close-pk-modal').addEventListener('click', () => { $('pk-detail-modal').hidden = true; });
  $('pk-open-site').addEventListener('click', () => {
    if (inspectedPk && inspectedPk.rpId) chrome.tabs.create({ url: 'https://' + inspectedPk.rpId });
  });
  $('pk-export-one').addEventListener('click', async () => {
    if (!inspectedPk) return;
    if (!(await openConfirmModal({ title: 'Passkey JSON সতর্কতা', sub: 'পাসকি JSON ফাইলে প্রাইভেট কী plaintext অবস্থায় থাকবে। ডাউনলোড করতে চান?', okLabel: 'ডাউনলোড', danger: true }))) return;
    if (settings.passkeyPinRequired !== false) {
      const pin = await openMaskedPrompt({ title: 'পাসকি PIN যাচাই', sub: 'প্রাইভেট কী এক্সপোর্ট করতে আপনার Passkey PIN দিন:', placeholder: 'PIN' });
      if (!pin || !(await C.verifyPasskeyPin(pin))) return showToast('ভুল PIN — এক্সপোর্ট বাতিল', true);
    }
    downloadFile(`Spectra-Passkey-${inspectedPk.rpId}.json`, JSON.stringify(inspectedPk, null, 2), 'application/json');
    showToast('পাসকি JSON ডাউনলোড হয়েছে');
  });
  $('pk-del-one').addEventListener('click', async () => {
    if (!inspectedPk) return;
    if (!(await openConfirmModal({ title: 'পাসকি মুছবেন?', sub: 'এই পাসকিটি ৩০ দিনের জন্য রিসাইকেল বিনে থাকবে।', okLabel: 'মুছুন', danger: true }))) return;
    const pkId = inspectedPk.id;
    await persistVault((cur) => { C.moveToTrash(cur, 'passkey', pkId); });
    $('pk-detail-modal').hidden = true;
    renderVaultTab(); renderPasskeyTab();
    showToast('পাসকি রিসাইকেল বিনে পাঠানো হয়েছে 🗑️');
  });

  $('btn-clean-dups').addEventListener('click', async () => {
    const preview = H.findExactDuplicates(vault.logins || []);
    if (!preview.length) return;
    if (!(await openConfirmModal({ title: 'ডুপ্লিকেট মার্জ', sub: `${preview.length}টি ডুপ্লিকেট অ্যাকাউন্ট মার্জ করে ক্লিন করবেন? (সব 2FA/নোট/ফেভারিট অক্ষত থাকবে)`, okLabel: 'মার্জ করুন' }))) return;
    const removed = H.mergeAndCleanDuplicates(vault);
    await persistVault();
    renderVaultTab(); renderHealthTab();
    showToast(`${removed.length}টি ডুপ্লিকেট নিরাপদে মার্জ ও ক্লিন হয়েছে!`);
  });

  // Keyboard shortcuts: '/' focuses search, 'Esc' closes any open modal/menu
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeContextMenu();
      $('edit-modal').hidden = true;
      $('account-modal').hidden = true;
      $('pk-detail-modal').hidden = true;
      if ($('fix-wizard-modal')) $('fix-wizard-modal').hidden = true;
    } else if (e.key === '/' && document.activeElement.tagName !== 'INPUT' && currentNav === 'vault') {
      e.preventDefault();
      $('vault-search').focus();
    }
  });


  // ===== 1-CLICK SECURITY FIX WIZARD =====
  let wizQueue = [];
  let wizIdx = 0;
  let wizFixed = 0;

  function renderFixWizardStep() {
    const modal = $('fix-wizard-modal');
    if (!modal || !wizQueue.length) {
      if (modal) modal.hidden = true;
      return;
    }
    const total = wizQueue.length;
    if (wizIdx >= total) wizIdx = total - 1;
    if (wizIdx < 0) wizIdx = 0;
    const r = wizQueue[wizIdx];
    const it = vault.logins.find(x => x.id === r.item.id) || r.item;
    $('fw-step-lbl').textContent = `ধাপ ${wizIdx + 1} / ${total} • ফিক্সড: ${wizFixed}`;
    $('fw-progress-bar').style.width = `${Math.round(((wizIdx + 1) / total) * 100)}%`;
    $('fw-prev').disabled = wizIdx === 0;
    $('fw-skip').hidden = wizIdx >= total - 1;
    $('fw-done').hidden = wizIdx < total - 1;

    const needsPwFix = r.reasons.some(x => x.type === 'leaked' || x.type === 'reused' || x.type === 'weak' || x.type === 'personal');
    const suggestedPw = needsPwFix ? C.generatePassword({ length: 20, upper: true, lower: true, digits: true, symbols: true }) : '';
    const badges = r.reasons.map(rs => `<div class="risk-line ${rs.type === 'leaked' ? 'crit' : ''}">• ${escapeHtml(rs.text)}</div>`).join('');

    $('fw-body').innerHTML = `
      <div class="drop-card" style="padding:11px 12px;margin-bottom:10px;">
        <div style="display:flex;align-items:center;gap:10px;margin-bottom:8px;">
          ${siteIconHtml(it.url || it.name, it.name, it.user, it.id)}
          <div class="item-info">
            <div class="item-title">${escapeHtml(it.name || C.extractHost(it.url))}</div>
            <div class="item-sub">${escapeHtml(it.user || '—')}</div>
          </div>
        </div>
        <div class="risk-reasons">${badges}</div>
      </div>
      ${needsPwFix ? `
        <div class="drop-card" style="padding:10px 12px;margin-bottom:8px;">
          <div style="font-size:11.5px;font-weight:700;margin-bottom:6px;">🔐 প্রস্তাবিত শক্তিশালী পাসওয়ার্ড (২০ অক্ষর)</div>
          <div style="display:flex;gap:6px;margin-bottom:8px;">
            <input id="fw-new-pw" class="input" type="text" value="${escapeHtml(suggestedPw)}" style="font-family:monospace;font-size:12px;">
            <button id="fw-regen-pw" class="btn btn-sm btn-glass" title="নতুন তৈরি">🎲</button>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button id="fw-apply-pw" class="btn btn-sm btn-aqua" style="flex:1;">📋 কপি + ভল্টে আপডেট</button>
            <button id="fw-open-chg" class="btn btn-sm btn-glass">🌐 পাসওয়ার্ড পেজ</button>
          </div>
        </div>
      ` : ''}
      ${(r.tfaUrl || r.passkeyUrl) ? `
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px;">
          ${r.tfaUrl ? `<button id="fw-open-2fa" class="btn btn-sm btn-glass" style="flex:1;">🛡️ 2FA চালু করুন</button>` : ''}
          ${r.passkeyUrl ? `<button id="fw-open-pk" class="btn btn-sm btn-glass" style="flex:1;">⚡ Passkey যোগ করুন</button>` : ''}
        </div>
      ` : ''}
    `;
    attachFaviconFallbacks($('fw-body'));

    if ($('fw-regen-pw')) {
      $('fw-regen-pw').onclick = () => {
        $('fw-new-pw').value = C.generatePassword({ length: 20, upper: true, lower: true, digits: true, symbols: true });
      };
    }
    if ($('fw-apply-pw')) {
      $('fw-apply-pw').onclick = async () => {
        const nextPw = ($('fw-new-pw')?.value || '').trim();
        if (!nextPw) return;
        await copyWithAutoClear(nextPw, 'নতুন পাসওয়ার্ড কপি হয়েছে');
        await persistVault((cur) => {
          const target = cur.logins.find(x => x.id === it.id);
          if (target) {
            target.history = target.history || [];
            if (target.pass && target.pass !== nextPw) {
              target.history.unshift({ pass: target.pass, changedAt: Date.now() });
              target.history = target.history.slice(0, 5);
            }
            target.pass = nextPw;
            target.leakCount = 0;
            target.updatedAt = Date.now();
            target.fieldTimestamps = { ...(target.fieldTimestamps || {}), pass: Date.now() };
          }
        });
        wizFixed++;
        showToast('নতুন পাসওয়ার্ড কপি ও ভল্টে সেভ হয়েছে ✅');
        if (wizIdx < wizQueue.length - 1) { wizIdx++; renderFixWizardStep(); }
        else { $('fix-wizard-modal').hidden = true; renderHealthTab(); renderVaultTab(); }
      };
    }
    if ($('fw-open-chg')) {
      $('fw-open-chg').onclick = () => {
        chrome.runtime.sendMessage({ t: 'open_change_password', url: it.url || ('https://' + it.name) });
      };
    }
    if ($('fw-open-2fa')) {
      $('fw-open-2fa').onclick = () => { chrome.tabs.create({ url: r.tfaUrl }); };
    }
    if ($('fw-open-pk')) {
      $('fw-open-pk').onclick = () => { chrome.tabs.create({ url: r.passkeyUrl }); };
    }
  }

  if ($('btn-fix-wizard')) {
    $('btn-fix-wizard').addEventListener('click', () => {
      const rep = H.analyzeVault(vault, leakMap, authPro2faCache);
      wizQueue = (rep.accountReports || []).slice();
      if (!wizQueue.length) return showToast('কোনো নিরাপত্তা সমস্যা নেই ✅');
      wizIdx = 0;
      wizFixed = 0;
      $('fix-wizard-modal').hidden = false;
      renderFixWizardStep();
    });
  }
  if ($('fw-close')) $('fw-close').addEventListener('click', () => { $('fix-wizard-modal').hidden = true; renderHealthTab(); renderVaultTab(); });
  if ($('fw-prev')) $('fw-prev').addEventListener('click', () => { if (wizIdx > 0) { wizIdx--; renderFixWizardStep(); } });
  if ($('fw-skip')) $('fw-skip').addEventListener('click', () => { if (wizIdx < wizQueue.length - 1) { wizIdx++; renderFixWizardStep(); } });
  if ($('fw-done')) $('fw-done').addEventListener('click', () => { $('fix-wizard-modal').hidden = true; renderHealthTab(); renderVaultTab(); showToast(`সিকিউরিটি ফিক্স সম্পন্ন (${wizFixed}টি আপডেট) ✅`); });

  function openConfirmModal({ title = 'নিশ্চিত করুন', sub = '', okLabel = 'নিশ্চিত করুন', neutralLabel = '', danger = false }) {
    return new Promise((resolve) => {
      const midBtn = $('pwp-mid');
      const hasMid = Boolean(neutralLabel);
      $('pwp-title').textContent = title;
      $('pwp-sub').textContent = sub;
      $('pwp-input').hidden = true;
      $('pwp-confirm').hidden = true;
      $('pwp-err').textContent = '';
      $('pwp-ok').textContent = okLabel;
      $('pwp-ok').classList.toggle('btn-danger', Boolean(danger));
      if (midBtn) {
        midBtn.textContent = neutralLabel || '';
        midBtn.hidden = !hasMid;
      }
      $('pw-prompt-modal').hidden = false;

      const cleanup = (val) => {
        $('pw-prompt-modal').hidden = true;
        $('pwp-input').hidden = false;
        $('pwp-ok').textContent = 'নিশ্চিত করুন';
        $('pwp-ok').classList.remove('btn-danger');
        if (midBtn) { midBtn.hidden = true; midBtn.onclick = null; }
        $('pwp-ok').onclick = null;
        $('pwp-cancel').onclick = null;
        $('pwp-close').onclick = null;
        resolve(val);
      };
      $('pwp-ok').onclick = () => cleanup(true);
      if (midBtn && hasMid) midBtn.onclick = () => cleanup('no_cvv');
      $('pwp-cancel').onclick = () => cleanup(hasMid ? null : false);
      $('pwp-close').onclick = () => cleanup(hasMid ? null : false);
    });
  }
  window.dkConfirm = openConfirmModal;

  function openMaskedPrompt({ title, sub, placeholder = 'পাসওয়ার্ড', requireConfirm = false, minLength = 1 }) {
    return new Promise((resolve) => {
      $('pwp-title').textContent = title || 'পাসওয়ার্ড দিন';
      $('pwp-sub').textContent = sub || '';
      $('pwp-input').hidden = false;
      $('pwp-input').value = '';
      $('pwp-input').placeholder = placeholder;
      $('pwp-confirm').value = '';
      $('pwp-confirm').hidden = !requireConfirm;
      $('pwp-err').textContent = '';
      $('pwp-ok').textContent = 'নিশ্চিত করুন';
      $('pwp-ok').classList.remove('btn-danger');
      $('pw-prompt-modal').hidden = false;
      setTimeout(() => $('pwp-input').focus(), 40);

      const cleanup = (val) => {
        $('pw-prompt-modal').hidden = true;
        $('pwp-ok').onclick = null;
        $('pwp-cancel').onclick = null;
        $('pwp-close').onclick = null;
        resolve(val);
      };
      $('pwp-ok').onclick = () => {
        const v = $('pwp-input').value;
        if (v.length < minLength) { $('pwp-err').textContent = `কমপক্ষে ${minLength} অক্ষর দিন`; return; }
        if (requireConfirm && v !== $('pwp-confirm').value) { $('pwp-err').textContent = 'দুটি পাসওয়ার্ড মেলেনি'; return; }
        cleanup(v);
      };
      $('pwp-cancel').onclick = () => cleanup(null);
      $('pwp-close').onclick = () => cleanup(null);
    });
  }

  $('btn-mp-unlock').addEventListener('click', async () => {
    const pw = $('mp-unlock-input').value;
    if (!pw) return;
    try {
      const res = await C.unlockWithMasterPassword(pw);
      session = await C.getSession();
      vault = res.vault;
      $('mp-unlock-view').hidden = true;
      $('mp-unlock-input').value = '';
      showMainApp();
      showToast('ভল্ট আনলক হয়েছে!');
    } catch (_) {
      $('mp-unlock-err').textContent = 'ভুল মাস্টার পাসওয়ার্ড!';
    }
  });
  $('mp-unlock-input').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('btn-mp-unlock').click(); });

  $('btn-lock-vault').addEventListener('click', async () => {
    if (authPro2faTimer) { clearInterval(authPro2faTimer); authPro2faTimer = null; }
    await C.lockVaultNow();
    session = null; vault = null;
    $('main-view').hidden = true;
    $('mp-unlock-view').hidden = false;
    try { window.dispatchEvent(new CustomEvent('dk-vault-locked')); } catch (_) {}
    setTimeout(() => $('mp-unlock-input').focus(), 40);
  });

  $('btn-setup-mp').addEventListener('click', async () => {
    const mpMeta = await C.getMasterMeta();
    if (mpMeta && mpMeta.enabled) {
      const curMp = await openMaskedPrompt({
        title: 'বর্তমান মাস্টার পাসওয়ার্ড যাচাই',
        sub: 'পরিবর্তন করার আগে আপনার বর্তমান মাস্টার পাসওয়ার্ড দিন:',
        placeholder: 'বর্তমান মাস্টার পাসওয়ার্ড',
        requireConfirm: false,
        minLength: 1
      });
      if (!curMp) return;
      try {
        await C.unlockWithMasterPassword(curMp);
      } catch (_) {
        return showToast('বর্তমান মাস্টার পাসওয়ার্ড মেলেনি!', true);
      }
    }
    const mp = await openMaskedPrompt({
      title: 'মাস্টার পাসওয়ার্ড সেট করুন',
      sub: 'PBKDF2-310k দিয়ে ভল্ট লক হবে এবং কী শুধু RAM সেশনে থাকবে (কমপক্ষে ৮ অক্ষর):',
      placeholder: 'শক্তিশালী মাস্টার পাসওয়ার্ড',
      requireConfirm: true,
      minLength: 8
    });
    if (!mp) return;
    try {
      await C.enableMasterPassword(mp, session);
      session = await C.getSession();
      $('btn-lock-vault').hidden = false;
      $('btn-setup-mp').textContent = 'চালু আছে';
      showToast('মাস্টার পাসওয়ার্ড লক সক্রিয় হয়েছে!');
    } catch (err) { showToast(err.message || 'ব্যর্থ', true); }
  });

  try {
    chrome.storage?.onChanged?.addListener?.(async (changes, area) => {
      if (area !== 'local' || !session) return;
      if (changes[session.storageKey]) {
        try {
          vault = await C.loadVault(session.key, session.storageKey);
          if (currentNav === 'vault') renderVaultTab();
          else if (currentNav === 'passkey') renderPasskeyTab();
          else if (currentNav === 'health') renderHealthTab();
          try { window.dispatchEvent(new CustomEvent('dk-vault-changed', { detail: { vault } })); } catch (_) {}
        } catch (_) {}
      }
      if (changes.dropkey_settings_v8?.newValue) {
        settings = { ...settings, ...changes.dropkey_settings_v8.newValue };
        renderVaultTab();
      }
    });
    const refreshActiveTabCtx = async () => {
      try {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (tab && tab.url) {
          activeTab = tab;
          activeHost = /^https?:\/\//i.test(tab.url) ? C.extractHost(tab.url) : '';
          if (vault && currentNav === 'vault') renderVaultTab();
          else if (vault && currentNav === 'passkey') renderPasskeyTab();
        }
      } catch (_) {}
    };
    chrome.tabs?.onActivated?.addListener?.(() => refreshActiveTabCtx());
    chrome.tabs?.onUpdated?.addListener?.((_tid, info) => { if (info.url || info.status === 'complete') refreshActiveTabCtx(); });
  } catch (_) {}

  init();
})();
