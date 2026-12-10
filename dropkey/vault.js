/**
 * DropKey Pro v10.3.0 — Full Vault Dashboard Controller
 * Light Mode (Default) + Dark Mode, Smart Category Grouping, One-Click Launch & Auto-Login, Deep Health Report.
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
  let leakMap = {};

  const $ = (id) => document.getElementById(id);

  function showToast(msg, isErr = false) {
    const t = $('toast');
    if (!t) return;
    t.hidden = false;
    t.textContent = msg;
    t.className = 'toast show' + (isErr ? ' err' : '');
    clearTimeout(t._tm);
    t._tm = setTimeout(() => { t.className = 'toast'; }, 2600);
  }

  function escapeHtml(s) {
    return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function colorIdx(str) {
    let h = 0;
    const s = String(str || 'a');
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 4;
    return Math.abs(h);
  }

  function applyTheme(theme) {
    const t = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', t);
    const btn = $('v-theme-btn');
    if (btn) btn.textContent = t === 'dark' ? '☀️' : '🌙';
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

  function attachFallbacks(el) {
    el.querySelectorAll('.site-icon img').forEach(img => {
      img.addEventListener('error', () => {
        const p = img.parentElement;
        if (!p) return;
        const ch = img.getAttribute('alt') || '?';
        p.classList.add('fallback-' + colorIdx(ch));
        p.textContent = ch;
      });
    });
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
    chrome.runtime.sendMessage({ t: 'refresh_badge' }).catch(() => {});
    chrome.runtime.sendMessage({ t: 'trigger_cloud_sync' }).catch(() => {});
  }

  async function init() {
    settings = await C.getSettings();
    applyTheme(settings.theme || 'light');
    const mpMeta = await C.getMasterMeta();
    session = await C.getSession();
    if (!session && mpMeta && mpMeta.enabled) {
      $('v-login').hidden = true;
      $('v-app').hidden = true;
      if ($('v-mp-unlock')) {
        $('v-mp-unlock').hidden = false;
        setTimeout(() => $('v-mp-input')?.focus(), 40);
      }
      return;
    }
    if (!session) {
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
    }
    if (!session) {
      if ($('v-mp-unlock')) $('v-mp-unlock').hidden = true;
      $('v-login').hidden = false;
      $('v-app').hidden = true;
      return;
    }
    if ($('v-mp-unlock')) $('v-mp-unlock').hidden = true;
    vault = await C.loadVault(session.key, session.storageKey);
    showApp();
  }

  function showApp() {
    $('v-login').hidden = true;
    if ($('v-mp-unlock')) $('v-mp-unlock').hidden = true;
    $('v-app').hidden = false;
    const acc = session.account || { name: 'DropKey User', email: 'Local Vault' };
    $('v-acc-name').textContent = acc.name || 'DropKey User';
    $('v-acc-email').textContent = acc.email || 'Local Vault';
    if ($('v-lock-btn')) $('v-lock-btn').hidden = !(session.masterLockedMode || session.masterProtected);
    renderVault();
    renderPasskeys();
    renderHealth();
    try { window.dispatchEvent(new CustomEvent('dk-vault-unlocked')); } catch (_) {}
  }

  function renderVault() {
    const q = ($('v-search').value || '').trim().toLowerCase();
    const type = $('v-type').value;

    const normU = (u) => String(u || '').trim().toLowerCase();
    const pkMatch = (pk, lg) => C.domainsMatch(pk.rpId, lg.url || lg.name) && normU(pk.userName) && normU(pk.userName) === normU(lg.user);
    const activeProf = settings?.activeProfileId || 'all';
    const logins = (vault.logins || [])
      .filter(it => activeProf === 'all' || !it.profileId || it.profileId === activeProf)
      .map(it => ({
        kind: 'login', id: it.id, title: it.name || C.extractHost(it.url), sub: it.user || '—', url: it.url || '', favorite: Boolean(it.favorite),
        hasPasskey: (vault.passkeys || []).some(p => pkMatch(p, it)),
        cat: C.detectCategory(it.url || it.androidPackage, it.name), raw: it
      }));
    const pks = (vault.passkeys || []).map(pk => ({
      kind: 'passkey', id: pk.id, title: pk.rpId || pk.rpName, sub: pk.userName || 'Passkey', url: 'https://' + (pk.rpId || ''), favorite: false,
      cat: C.detectCategory(pk.rpId, pk.rpName), raw: pk
    }));

    let items = type === 'login' ? logins : type === 'passkey' ? pks : type === 'favorite' ? logins.filter(x => x.favorite) : [...logins, ...pks];
    if (q) items = items.filter(x => x.title.toLowerCase().includes(q) || x.sub.toLowerCase().includes(q) || x.url.toLowerCase().includes(q) || x.cat.label.toLowerCase().includes(q));
    items.sort((a, b) => (b.favorite ? 1 : 0) - (a.favorite ? 1 : 0) || a.title.localeCompare(b.title));

    const container = $('v-vault-container');
    if (!items.length) {
      container.innerHTML = `<div class="drop-card" style="padding:28px;text-align:center;color:var(--muted);">কোনো আইটেম পাওয়া যায়নি। উপরে Google CSV ড্রপ করুন বা "+ Add Login" চাপুন।</div>`;
      return;
    }

    const groupMap = new Map();
    for (const it of items) {
      if (!groupMap.has(it.cat.id)) groupMap.set(it.cat.id, { cat: it.cat, items: [] });
      groupMap.get(it.cat.id).items.push(it);
    }
    const groups = Array.from(groupMap.values()).sort((a, b) => a.cat.order - b.cat.order);

    container.innerHTML = groups.map(g => `
      <div class="cat-group" style="margin-bottom:16px;">
        <div class="cat-head">
          <div class="cat-head-left"><span>${g.cat.icon}</span><span>${escapeHtml(g.cat.label)}</span><span class="cat-count">${g.items.length}</span></div>
          <span class="cat-chevron">▾</span>
        </div>
        <div class="cat-body grid-cards">
          ${g.items.map(it => `
            <div class="bw-card" data-kind="${it.kind}" data-id="${escapeHtml(it.id)}" style="margin-bottom:0;">
              ${siteIconHtml(it.url || it.title, it.title, it.user, it.id)}
              <div class="item-info">
                <div class="item-title"><span class="item-title-text">${escapeHtml(it.title)}</span>${(it.kind === 'passkey' || it.hasPasskey) ? '<span class="badge-passkey">Passkey</span>' : ''}</div>
                <div class="item-sub">${escapeHtml(it.sub)}</div>
              </div>
              <div class="item-actions">
                ${it.kind === 'login' && it.url && !/^android(app)?:\/\//i.test(it.url) ? '<button class="btn-icon ghost act-go" title="লগইন পেজ খুলুন ও অটো-ফিল">↗</button>' : ''}
                <button class="btn-icon ghost act-copy" title="কপি">📋</button>
                ${it.kind === 'login' ? '<button class="btn-icon ghost act-edit" title="এডিট">✏️</button>' : ''}
                <button class="btn-icon ghost act-del" title="ডিলিট">🗑️</button>
              </div>
            </div>
          `).join('')}
        </div>
      </div>
    `).join('');
    attachFallbacks(container);

    container.querySelectorAll('.cat-head').forEach(h => h.addEventListener('click', () => h.closest('.cat-group').classList.toggle('collapsed')));

    container.querySelectorAll('.bw-card').forEach(card => {
      const kind = card.getAttribute('data-kind');
      const id = card.getAttribute('data-id');
      card.addEventListener('click', (e) => {
        if (e.target.closest('button')) return;
        if (kind === 'login') chrome.runtime.sendMessage({ t: 'launch_and_autologin', id });
      });
      const go = card.querySelector('.act-go');
      if (go) go.addEventListener('click', (e) => { e.stopPropagation(); chrome.runtime.sendMessage({ t: 'launch_and_autologin', id }); });
      card.querySelector('.act-copy').addEventListener('click', (e) => {
        e.stopPropagation();
        if (kind === 'login') {
          const item = vault.logins.find(x => x.id === id);
          if (item) {
            const pw = item.pass || '';
            const sec = (settings && Number(settings.clipboardClearSeconds)) || 30;
            navigator.clipboard.writeText(pw).then(() => {
              showToast(`পাসওয়ার্ড কপি হয়েছে (${sec}s পর ক্লিয়ার)`);
              if (pw && sec > 0) chrome.runtime.sendMessage({ t: 'schedule_clipboard_clear', seconds: sec, expectedText: pw }).catch(() => {});
            });
          }
        } else {
          const pk = vault.passkeys.find(x => x.id === id);
          if (pk) navigator.clipboard.writeText(pk.userName || pk.rpId).then(() => showToast('ইউজারনেম কপি হয়েছে'));
        }
      });
      const ed = card.querySelector('.act-edit');
      if (ed) ed.addEventListener('click', (e) => { e.stopPropagation(); const item = vault.logins.find(x => x.id === id); if (item) openModal(item); });
      card.querySelector('.act-del').addEventListener('click', async (e) => {
        e.stopPropagation();
        if (!(await openConfirmV({ title: 'রিসাইকেল বিনে পাঠাবেন?', sub: 'এই আইটেমটি ৩০ দিনের জন্য রিসাইকেল বিনে থাকবে।', okLabel: 'মুছুন', danger: true }))) return;
        await persistVault((cur) => { C.moveToTrash(cur, kind === 'login' ? 'login' : 'passkey', id); });
        renderVault(); renderPasskeys(); renderHealth();
        showToast('রিসাইকেল বিনে পাঠানো হয়েছে 🗑️');
      });
    });
  }

  function renderPasskeys() {
    const grid = $('v-pk-grid');
    const list = vault.passkeys || [];
    if (!list.length) {
      grid.innerHTML = `<div class="drop-card" style="padding:28px;text-align:center;color:var(--muted);grid-column:1/-1;">এখনো কোনো পাসকি সেভ নেই।</div>`;
      return;
    }
    grid.innerHTML = list.map(pk => {
      const algTag = pk.algorithm === -8 ? 'Ed25519' : pk.algorithm === -257 ? 'RS256' : 'ES256';
      const orphanTag = pk.orphanedAt ? '<span class="pill danger" style="font-size:9.5px;padding:1px 6px;">অকার্যকর</span>' : '';
      return `
      <div class="bw-card" data-pk-id="${escapeHtml(pk.id)}">
        ${siteIconHtml('https://' + pk.rpId, pk.rpId, pk.userName, pk.id)}
        <div class="item-info">
          <div class="item-title"><span class="item-title-text">${escapeHtml(pk.rpId)}</span><span class="badge-passkey">${escapeHtml(algTag)}</span>${orphanTag}</div>
          <div class="item-sub">${escapeHtml(pk.userName || pk.userDisplayName || 'Account')} • ব্যবহার: ${pk.useCount ?? pk.signCount ?? 0}x</div>
        </div>
        <button class="btn-icon ghost pk-del" title="ডিলিট">🗑️</button>
      </div>`;
    }).join('');
    attachFallbacks(grid);
    grid.querySelectorAll('.pk-del').forEach(btn => {
      btn.addEventListener('click', async () => {
        if (!(await openConfirmV({ title: 'পাসকি মুছবেন?', sub: 'এই পাসকিটি ৩০ দিনের জন্য রিসাইকেল বিনে থাকবে।', okLabel: 'মুছুন', danger: true }))) return;
        const id = btn.closest('.bw-card').getAttribute('data-pk-id');
        await persistVault((cur) => { C.moveToTrash(cur, 'passkey', id); });
        renderVault(); renderPasskeys();
        showToast('পাসকি রিসাইকেল বিনে পাঠানো হয়েছে 🗑️');
      });
    });
  }

  function renderHealth() {
    let authAccs = [];
    try { const raw = localStorage.getItem('authpro.vault.v1'); if (raw) authAccs = JSON.parse(raw)?.accounts || []; } catch {}
    const rep = H.analyzeVault(vault, leakMap, authAccs);
    $('vh-score').textContent = String(rep.overallScore);
    $('vh-leaked').textContent = String(rep.leaked.length);
    $('vh-reused').textContent = String(rep.reused.length);
    $('vh-weak').textContent = String(rep.weak.length + rep.personal.length);

    const grid = $('v-health-grid');
    if (!rep.accountReports.length) {
      grid.innerHTML = `<div class="drop-card" style="padding:28px;text-align:center;color:#059669;grid-column:1/-1;">✅ সব পাসওয়ার্ড সুরক্ষিত আছে!</div>`;
      return;
    }

    grid.innerHTML = rep.accountReports.map(r => {
      const it = r.item;
      const sev = r.severity === 3 ? '<span class="pill danger">CRITICAL</span>' : r.severity === 2 ? '<span class="pill amber">HIGH RISK</span>' : '<span class="pill cyan">ADVICE</span>';
      const lines = r.reasons.map(rs => `<div style="font-size:11.5px;margin-top:3px;color:${rs.type === 'leaked' ? '#dc2626' : 'var(--muted)'};">• ${escapeHtml(rs.text)}</div>`).join('');
      return `
        <div class="drop-card" style="padding:13px;" data-fix="${escapeHtml(it.id)}">
          <div style="display:flex;align-items:center;gap:10px;">
            ${siteIconHtml(it.url || it.name, it.name, it.user, it.id)}
            <div class="item-info">
              <div class="item-title"><span class="item-title-text">${escapeHtml(it.name)}</span>${sev}</div>
              <div class="item-sub">${escapeHtml(it.user || '—')}</div>
            </div>
            <button class="btn btn-sm btn-aqua fix-btn">ঠিক করুন</button>
          </div>
          <div style="margin-top:7px;">${lines}</div>
        </div>
      `;
    }).join('');
    attachFallbacks(grid);
    grid.querySelectorAll('.fix-btn').forEach(b => {
      b.addEventListener('click', () => {
        const id = b.closest('[data-fix]').getAttribute('data-fix');
        const it = vault.logins.find(x => x.id === id);
        if (it) openModal(it);
      });
    });
  }

  function openModal(item) {
    $('vm-title').textContent = item ? 'লগইন এডিট করুন' : 'নতুন লগইন যোগ করুন';
    $('vm-id').value = item ? item.id : '';
    $('vm-name').value = item ? item.name : '';
    $('vm-url').value = item ? item.url : '';
    $('vm-user').value = item ? item.user : '';
    $('vm-pass').value = item ? item.pass : '';
    $('vm-pass').type = 'password';
    $('vm-totp').value = item ? (item.totp || '') : '';
    if ($('vm-note')) $('vm-note').value = item ? (item.note || '') : '';
    $('vm-fav').checked = item ? Boolean(item.favorite) : false;
    $('v-edit-modal').hidden = false;
  }

  async function handleFileImport(file) {
    if (!file) return;
    try {
      const parsed = IMP.parseImportFile(file.name, await file.text());
      if (parsed.encrypted) {
        const pw = await openMaskedPromptV({ title: 'ব্যাকআপ ডিক্রিপ্ট', sub: 'এনক্রিপ্টেড ব্যাকআপের পাসওয়ার্ড দিন:', minLength: 1 });
        if (!pw) return;
        const dec = await C.decryptEncryptedBackup(parsed.raw, pw);
        const st = IMP.mergeIntoVault(vault, dec);
        await persistVault();
        renderVault(); renderPasskeys(); renderHealth();
        showToast(`ইমপোর্ট: +${st.addedLogins} লগইন, +${st.addedPasskeys} পাসকি`);
        return;
      }
      const st = IMP.mergeIntoVault(vault, parsed);
      await persistVault();
      renderVault(); renderPasskeys(); renderHealth();
      showToast(`${parsed.format}: +${st.addedLogins} নতুন, ${st.updatedLogins} আপডেট!`);
    } catch (err) { showToast('ইমপোর্ট ত্রুটি: ' + (err.message || err), true); }
  }

  function downloadFile(name, content, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  document.querySelectorAll('.side-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const sec = btn.getAttribute('data-sec');
      document.querySelectorAll('.side-btn').forEach(b => b.classList.toggle('active', b === btn));
      ['vault', 'passkey', 'health'].forEach(s => { $('sec-' + s).hidden = s !== sec; });
    });
  });

  $('v-theme-btn').addEventListener('click', async () => {
    const next = (settings.theme || 'light') === 'dark' ? 'light' : 'dark';
    settings = await C.saveSettings({ theme: next });
    applyTheme(next);
  });

  $('v-btn-google').addEventListener('click', async () => {
    try {
      const res = await A.signInWithGoogle();
      session = await C.getSession(); vault = res.vault; showApp(); showToast('Google লগইন সম্পন্ন!');
    } catch (err) {
      $('v-oauth-err').textContent = `ত্রুটি: ${err.message || err} | Redirect URI: ${A.getRedirectUri()}`;
      $('v-oauth-err').hidden = false;
    }
  });
  $('v-btn-local').addEventListener('click', async () => {
    const res = await A.signInLocal('My Vault');
    session = await C.getSession(); vault = res.vault; showApp(); showToast('ভল্ট তৈরি হয়েছে!');
  });

  $('v-search').addEventListener('input', renderVault);
  $('v-type').addEventListener('change', renderVault);
  $('v-add-btn').addEventListener('click', () => openModal(null));
  $('v-imp-btn').addEventListener('click', () => $('v-file-input').click());
  $('v-dropzone').addEventListener('click', () => $('v-file-input').click());
  $('v-dropzone').addEventListener('dragover', (e) => { e.preventDefault(); $('v-dropzone').classList.add('drag'); });
  $('v-dropzone').addEventListener('dragleave', () => $('v-dropzone').classList.remove('drag'));
  $('v-dropzone').addEventListener('drop', (e) => {
    e.preventDefault(); $('v-dropzone').classList.remove('drag');
    if (e.dataTransfer.files && e.dataTransfer.files[0]) handleFileImport(e.dataTransfer.files[0]);
  });
  $('v-file-input').addEventListener('change', (e) => { const f = e.target.files && e.target.files[0]; e.target.value = ''; handleFileImport(f); });

  $('v-exp-csv').addEventListener('click', () => { downloadFile(`Spectra-Passwords-${Date.now()}.csv`, IMP.exportAsCSV(vault), 'text/csv;charset=utf-8'); showToast('CSV এক্সপোর্ট সম্পন্ন'); });
  if ($('v-exp-bw')) {
    $('v-exp-bw').addEventListener('click', async () => {
      if (!(await openConfirmV({ title: 'Bitwarden JSON সতর্কতা', sub: 'Bitwarden JSON ফাইলে পাসওয়ার্ড plaintext অবস্থায় থাকবে। ডাউনলোড করবেন?', okLabel: 'ডাউনলোড', danger: true }))) return;
      downloadFile(`Spectra-Bitwarden-Export-${Date.now()}.json`, IMP.exportAsBitwardenJSON(vault), 'application/json');
      showToast('Bitwarden JSON ডাউনলোড হয়েছে');
    });
  }
  $('v-exp-enc').addEventListener('click', async () => {
    const pw = await openMaskedPromptV({ title: 'এনক্রিপ্টেড মোবাইল ব্যাকআপ', sub: 'ব্যাকআপ সুরক্ষিত করতে কমপক্ষে ১০ অক্ষরের শক্তিশালী পাসওয়ার্ড দিন:', requireConfirm: true, minLength: 10 });
    if (!pw) return;
    const enc = await C.exportEncryptedBackup(vault, pw);
    downloadFile(`Spectra-MobileBackup-${Date.now()}.dkvault.json`, JSON.stringify(enc, null, 2), 'application/json');
    showToast('এনক্রিপ্টেড মোবাইল ব্যাকআপ ডাউনলোড হয়েছে');
  });

  $('v-scan-btn').addEventListener('click', async () => {
    const btn = $('v-scan-btn'); btn.disabled = true; btn.textContent = 'স্ক্যান হচ্ছে...';
    try {
      const { results, errorCount } = await H.scanAllLeaks(vault.logins || []);
      leakMap = results;
      let cnt = 0;
      for (const it of vault.logins || []) {
        const r = results[it.id];
        if (r && !r.error) it.leakCount = r.pwned ? r.count : 0;
        if (it.leakCount > 0) cnt++;
      }
      await persistVault(); renderHealth();
      if (errorCount > 0) showToast(`⚠️ ${errorCount}টি স্ক্যান ব্যর্থ (অফলাইন/নেটওয়ার্ক ত্রুটি)`, true);
      else showToast(cnt > 0 ? `${cnt}টি পাসওয়ার্ড লিক হয়েছে!` : 'কোনো পাসওয়ার্ড লিক হয়নি!', cnt > 0);
    } finally { btn.disabled = false; btn.textContent = '🔍 ফুল ব্রিচ স্ক্যান করুন (HIBP)'; }
  });

  $('v-sync-btn').addEventListener('click', async () => {
    if (!session || !session.account || session.account.provider !== 'google') return showToast('প্রথমে Google দিয়ে সাইন-ইন করুন', true);
    const res = await new Promise(r => chrome.runtime.sendMessage({ t: 'trigger_cloud_sync', interactive: true }, r));
    if (res && res.synced) { vault = await C.loadVault(session.key, session.storageKey); renderVault(); renderPasskeys(); renderHealth(); showToast('Google Drive সিঙ্ক সম্পন্ন!'); }
    else showToast((res && res.error) || 'সিঙ্ক ব্যর্থ হয়েছে', true);
  });
  $('v-signout-btn').addEventListener('click', async () => { await A.signOut(); location.reload(); });

  $('vm-close').addEventListener('click', () => { $('v-edit-modal').hidden = true; });
  $('vm-cancel').addEventListener('click', () => { $('v-edit-modal').hidden = true; });
  $('vm-eye').addEventListener('click', () => { $('vm-pass').type = $('vm-pass').type === 'password' ? 'text' : 'password'; });
  $('vm-gen').addEventListener('click', () => { $('vm-pass').value = C.generatePassword({ length: 20 }); $('vm-pass').type = 'text'; });
  $('vm-save').addEventListener('click', async () => {
    const id = $('vm-id').value;
    const name = $('vm-name').value.trim();
    const url = $('vm-url').value.trim();
    const user = $('vm-user').value.trim();
    const pass = $('vm-pass').value;
    const totp = $('vm-totp').value.trim();
    const favorite = $('vm-fav').checked;
    if (!name && !url) return showToast('সাইটের নাম বা URL দিন', true);
    const now = Date.now();
    const note = $('vm-note') ? $('vm-note').value.trim() : '';

    if (id) {
      const it = vault.logins.find(x => x.id === id);
      if (it) {
        const ft = { ...(it.fieldTimestamps || {}) };
        const nextName = name || C.extractHost(url);
        if (it.name !== nextName) ft.name = now;
        if (it.url !== url) ft.url = now;
        if (it.user !== user) ft.user = now;
        const passChanged = it.pass !== pass;
        if (passChanged) {
          if (it.pass) {
            it.history = it.history || [];
            it.history.unshift({ pass: it.pass, changedAt: now });
            it.history = it.history.slice(0, 5);
          }
          ft.pass = now;
          it.leakCount = 0;
        }
        if ((it.totp || '') !== totp) ft.totp = now;
        if ((it.note || '') !== note) ft.note = now;
        if (Boolean(it.favorite) !== favorite) ft.favorite = now;

        const oldPrimary = it.url;
        const extraUris = (it.uris || []).filter(u => u && u !== oldPrimary);
        it.name = nextName;
        it.url = url;
        it.uris = Array.from(new Set([url, ...extraUris].filter(Boolean)));
        it.user = user; it.pass = pass; it.totp = totp;
        it.note = $('vm-note') ? note : (it.note || '');
        it.favorite = favorite;
        it.fieldTimestamps = ft;
        it.updatedAt = now;
      }
    } else {
      vault.logins.push({
        id: crypto.randomUUID(), name: name || C.extractHost(url), url, uris: url ? [url] : [],
        androidPackage: '', user, pass, totp, note, favorite,
        createdAt: now, updatedAt: now,
        fieldTimestamps: { name: now, url: now, user: now, pass: now, totp: now, note: now, favorite: now },
        history: []
      });
    }
    await persistVault();
    $('v-edit-modal').hidden = true;
    renderVault(); renderHealth();
    showToast('সেভ হয়েছে!');
  });

  if ($('v-mp-btn')) {
    $('v-mp-btn').addEventListener('click', async () => {
      const pw = ($('v-mp-input')?.value || '');
      if (!pw) return;
      try {
        const res = await C.unlockWithMasterPassword(pw);
        session = await C.getSession();
        vault = res.vault;
        if ($('v-mp-input')) $('v-mp-input').value = '';
        if ($('v-mp-err')) $('v-mp-err').textContent = '';
        showApp();
        showToast('ভল্ট আনলক হয়েছে!');
      } catch (_) {
        if ($('v-mp-err')) $('v-mp-err').textContent = 'ভুল মাস্টার পাসওয়ার্ড!';
      }
    });
    $('v-mp-input')?.addEventListener('keydown', (e) => { if (e.key === 'Enter') $('v-mp-btn').click(); });
  }

  if ($('v-lock-btn')) {
    $('v-lock-btn').addEventListener('click', async () => {
      await C.lockVaultNow();
      session = null; vault = null;
      $('v-app').hidden = true;
      if ($('v-mp-unlock')) $('v-mp-unlock').hidden = false;
      try { window.dispatchEvent(new CustomEvent('dk-vault-locked')); } catch (_) {}
      setTimeout(() => $('v-mp-input')?.focus(), 40);
    });
  }


  function openConfirmV({ title = 'নিশ্চিত করুন', sub = '', okLabel = 'নিশ্চিত করুন', neutralLabel = '', danger = false }) {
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
      const done = (v) => {
        $('pw-prompt-modal').hidden = true;
        $('pwp-input').hidden = false;
        $('pwp-ok').textContent = 'নিশ্চিত করুন';
        $('pwp-ok').classList.remove('btn-danger');
        if (midBtn) { midBtn.hidden = true; midBtn.onclick = null; }
        $('pwp-ok').onclick = null;
        $('pwp-cancel').onclick = null;
        $('pwp-close').onclick = null;
        resolve(v);
      };
      $('pwp-ok').onclick = () => done(true);
      if (midBtn && hasMid) midBtn.onclick = () => done('no_cvv');
      $('pwp-cancel').onclick = () => done(hasMid ? null : false);
      $('pwp-close').onclick = () => done(hasMid ? null : false);
    });
  }
  window.dkConfirm = openConfirmV;

  function openMaskedPromptV({ title, sub, requireConfirm = false, minLength = 1 }) {
    return new Promise((resolve) => {
      $('pwp-title').textContent = title || 'পাসওয়ার্ড দিন';
      $('pwp-sub').textContent = sub || '';
      $('pwp-input').hidden = false;
      $('pwp-input').value = '';
      $('pwp-confirm').value = '';
      $('pwp-confirm').hidden = !requireConfirm;
      $('pwp-err').textContent = '';
      $('pwp-ok').textContent = 'নিশ্চিত করুন';
      $('pwp-ok').classList.remove('btn-danger');
      $('pw-prompt-modal').hidden = false;
      setTimeout(() => $('pwp-input').focus(), 40);
      const done = (v) => { $('pw-prompt-modal').hidden = true; resolve(v); };
      $('pwp-ok').onclick = () => {
        const v = $('pwp-input').value;
        if (v.length < minLength) { $('pwp-err').textContent = `কমপক্ষে ${minLength} অক্ষর দিন`; return; }
        if (requireConfirm && v !== $('pwp-confirm').value) { $('pwp-err').textContent = 'পাসওয়ার্ড মেলেনি'; return; }
        done(v);
      };
      $('pwp-cancel').onclick = () => done(null);
      $('pwp-close').onclick = () => done(null);
    });
  }

  init();
})();
