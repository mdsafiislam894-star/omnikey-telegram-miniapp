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
    await navigator.clipboard.writeText(text);
    chrome.runtime.sendMessage({ t: 'schedule_clipboard_clear', expectedText: text }).catch(() => {});
    toast(`${label} (৩০ সেকেন্ড পর অটো-ক্লিয়ার হবে)`);
  }

  async function withVault(mutator) {
    const sess = await C.getSession();
    if (!sess) { toast('আগে ভল্ট আনলক বা সাইন-ইন করুন'); return null; }
    if (!mutator) return { sess, vault: await C.loadVault(sess.key, sess.storageKey) };
    const { vault } = await C.mutateVault(sess, mutator);
    chrome.runtime.sendMessage({ t: 'refresh_badge' }).catch(() => {});
    chrome.runtime.sendMessage({ t: 'trigger_cloud_sync', interactive: false }).catch(() => {});
    return { sess, vault };
  }

  // ==================== SHARED MODAL FACTORY ====================
  function openV10Modal(title, bodyHtml, onBind) {
    let ov = document.getElementById('dk-v10-modal-ov');
    if (ov) ov.remove();
    ov = document.createElement('div');
    ov.id = 'dk-v10-modal-ov';
    ov.style.cssText = 'position:fixed;inset:0;z-index:9999;background:rgba(15,23,42,.55);backdrop-filter:blur(6px);display:flex;align-items:center;justify-content:center;padding:12px;';
    ov.innerHTML = `
      <div style="background:var(--surface,#fff);color:var(--text,#0f172a);border:1px solid var(--border,#e2e8f0);border-radius:18px;width:100%;max-width:460px;max-height:86vh;display:flex;flex-direction:column;box-shadow:0 20px 50px rgba(15,23,42,.28);overflow:hidden;">
        <div style="display:flex;align-items:center;justify-content:space-between;padding:12px 16px;border-bottom:1px solid var(--border,#e2e8f0);">
          <strong style="font-size:14px;">${esc(title)}</strong>
          <button id="dk-v10-mclose" style="background:transparent;border:none;font-size:18px;cursor:pointer;color:inherit;">✕</button>
        </div>
        <div id="dk-v10-mbody" style="padding:14px 16px;overflow-y:auto;font-size:12.5px;display:flex;flex-direction:column;gap:10px;">${bodyHtml}</div>
      </div>`;
    document.body.appendChild(ov);
    const close = () => ov.remove();
    ov.querySelector('#dk-v10-mclose').onclick = close;
    ov.addEventListener('click', (e) => { if (e.target === ov) close(); });
    if (onBind) onBind(ov.querySelector('#dk-v10-mbody'), close);
  }

  // ==================== 1. MULTI-ITEM VAULT MANAGER (CARDS, IDENTITY, NOTES, BD DOCS, DEV SECRETS) ====================
  async function openMultiItemHub(initialTab = 'cards') {
    const data = await withVault();
    if (!data) return;
    const { vault } = data;
    const tabs = [
      { id: 'cards', label: `💳 কার্ড (${vault.cards.length})` },
      { id: 'identities', label: `🏠 ঠিকানা (${vault.identities.length})` },
      { id: 'notes', label: `📝 নোট (${vault.notes.length})` },
      { id: 'documents', label: `🇧🇩 ডকুমেন্ট (${vault.documents.length})` },
      { id: 'developerItems', label: `💻 Dev (${vault.developerItems.length})` }
    ];

    openV10Modal('DropKey v10 — কার্ড, ঠিকানা, BD ডকুমেন্ট ও Dev সিক্রেট', `
      <div style="display:flex;flex-wrap:wrap;gap:6px;" id="dk-mi-tabs">
        ${tabs.map(t => `<button data-tab="${t.id}" class="dk-chip-btn" style="padding:5px 9px;border-radius:999px;border:1px solid var(--border,#cbd5e1);background:${t.id === initialTab ? '#2563eb' : 'transparent'};color:${t.id === initialTab ? '#fff' : 'inherit'};cursor:pointer;font-size:11.5px;font-weight:600;">${t.label}</button>`).join('')}
      </div>
      <div id="dk-mi-list" style="display:flex;flex-direction:column;gap:8px;max-height:240px;overflow-y:auto;"></div>
      <div id="dk-mi-form" style="border-top:1px solid var(--border,#e2e8f0);padding-top:10px;display:flex;flex-direction:column;gap:7px;"></div>
    `, (body, close) => {
      let activeTab = initialTab;
      let curVault = vault;

      function renderTab() {
        body.querySelectorAll('#dk-mi-tabs button').forEach(b => {
          const on = b.dataset.tab === activeTab;
          b.style.background = on ? '#2563eb' : 'transparent';
          b.style.color = on ? '#fff' : 'inherit';
        });
        const listEl = body.querySelector('#dk-mi-list');
        const items = curVault[activeTab] || [];
        if (!items.length) {
          listEl.innerHTML = `<div style="opacity:.65;text-align:center;padding:12px;">এখনো কোনো আইটেম নেই — নিচে থেকে যোগ করুন।</div>`;
        } else {
          listEl.innerHTML = items.map(it => {
            let sub = '', secret = '', fillMsg = null;
            if (activeTab === 'cards') {
              const last4 = String(it.number || '').replace(/\D/g, '').slice(-4);
              sub = `${it.brand || 'Card'} •••• ${last4} | Exp ${it.expMonth || '--'}/${it.expYear || '--'}`;
              secret = it.number || '';
              fillMsg = { t: 'dk_fill_card', id: it.id };
            } else if (activeTab === 'identities') {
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
            return `<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 10px;border:1px solid var(--border,#e2e8f0);border-radius:12px;">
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
        listEl.querySelectorAll('[data-fill]').forEach(btn => btn.onclick = async () => {
          const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
          if (tab && tab.id) {
            chrome.tabs.sendMessage(tab.id, { t: activeTab === 'cards' ? 'dk_fill_card' : 'dk_fill_identity', id: btn.dataset.fill }, { frameId: 0 }).catch(() => {});
            close();
          }
        });
        listEl.querySelectorAll('[data-del]').forEach(btn => btn.onclick = async () => {
          const typeKey = { cards: 'card', identities: 'identity', notes: 'note', documents: 'document', developerItems: 'developer' }[activeTab];
          const r = await withVault(v => C.moveToTrash(v, typeKey, btn.dataset.del));
          if (r) { curVault = r.vault; renderTab(); toast('Trash-এ পাঠানো হয়েছে (৩০ দিন রিস্টোর করা যাবে)'); }
        });

        const formEl = body.querySelector('#dk-mi-form');
        const inpStyle = 'width:100%;padding:7px 10px;border-radius:10px;border:1px solid var(--border,#cbd5e1);background:var(--surface,#fff);color:inherit;font-size:12px;box-sizing:border-box;';
        if (activeTab === 'cards') {
          formEl.innerHTML = `
            <input id="f-name" placeholder="কার্ডের নাম (যেমন: BRAC Visa)" style="${inpStyle}">
            <input id="f-holder" placeholder="কার্ডহোল্ডারের নাম" style="${inpStyle}">
            <input id="f-num" placeholder="কার্ড নম্বর" style="${inpStyle}">
            <div style="display:flex;gap:6px;">
              <input id="f-mm" placeholder="MM" style="${inpStyle}">
              <input id="f-yy" placeholder="YYYY" style="${inpStyle}">
              <input id="f-cvv" type="password" placeholder="CVV" style="${inpStyle}">
            </div>
            <button id="f-save" style="padding:8px;border-radius:10px;border:none;background:#2563eb;color:#fff;font-weight:700;cursor:pointer;">+ কার্ড সেভ করুন</button>`;
        } else if (activeTab === 'identities') {
          formEl.innerHTML = `
            <input id="f-name" placeholder="পূর্ণ নাম" style="${inpStyle}">
            <div style="display:flex;gap:6px;">
              <input id="f-email" placeholder="ইমেইল" style="${inpStyle}">
              <input id="f-phone" placeholder="মোবাইল (01XXXXXXXXX)" style="${inpStyle}">
            </div>
            <input id="f-addr" placeholder="বাসার ঠিকানা" style="${inpStyle}">
            <div style="display:flex;gap:6px;">
              <input id="f-city" placeholder="শহর (যেমন: ঢাকা)" style="${inpStyle}">
              <input id="f-zip" placeholder="পোস্ট কোড" style="${inpStyle}">
            </div>
            <button id="f-save" style="padding:8px;border-radius:10px;border:none;background:#2563eb;color:#fff;font-weight:700;cursor:pointer;">+ ঠিকানা সেভ করুন</button>`;
        } else if (activeTab === 'notes') {
          formEl.innerHTML = `
            <input id="f-name" placeholder="নোটের শিরোনাম" style="${inpStyle}">
            <textarea id="f-content" rows="3" placeholder="সুরক্ষিত নোট / রিকভারি কোড..." style="${inpStyle}"></textarea>
            <input id="f-attach" type="file" style="font-size:11px;">
            <button id="f-save" style="padding:8px;border-radius:10px;border:none;background:#2563eb;color:#fff;font-weight:700;cursor:pointer;">+ সিকিউর নোট সেভ করুন</button>`;
        } else if (activeTab === 'documents') {
          formEl.innerHTML = `
            <select id="f-doctype" style="${inpStyle}">
              <option value="NID">🇧🇩 জাতীয় পরিচয়পত্র (NID)</option>
              <option value="Passport">🛂 পাসপোর্ট (Passport)</option>
              <option value="Driving License">🚗 ড্রাইভিং লাইসেন্স</option>
              <option value="TIN">📄 e-TIN / জন্ম নিবন্ধন</option>
            </select>
            <input id="f-name" placeholder="ডকুমেন্টধারীর নাম" style="${inpStyle}">
            <input id="f-num" placeholder="ডকুমেন্ট নম্বর" style="${inpStyle}">
            <input id="f-exp" type="date" title="মেয়াদ শেষের তারিখ" style="${inpStyle}">
            <button id="f-save" style="padding:8px;border-radius:10px;border:none;background:#2563eb;color:#fff;font-weight:700;cursor:pointer;">+ ডকুমেন্ট সেভ করুন</button>`;
        } else {
          formEl.innerHTML = `
            <select id="f-devtype" style="${inpStyle}">
              <option value="API Key">🔑 API Key</option>
              <option value="SSH Key">🖥️ SSH Key</option>
              <option value=".env Secret">⚙️ .env Secret</option>
            </select>
            <input id="f-name" placeholder="নাম (যেমন: OpenAI Prod Key)" style="${inpStyle}">
            <input id="f-svc" placeholder="সার্ভিস (যেমন: OpenAI / AWS)" style="${inpStyle}">
            <textarea id="f-sec" rows="2" placeholder="সিক্রেট ভ্যালু / কী (মাস্কড থাকবে)" style="${inpStyle}"></textarea>
            <button id="f-save" style="padding:8px;border-radius:10px;border:none;background:#2563eb;color:#fff;font-weight:700;cursor:pointer;">+ ডেভেলপার সিক্রেট সেভ করুন</button>`;
        }

        formEl.querySelector('#f-save').onclick = async () => {
          const val = (id) => (formEl.querySelector('#' + id)?.value || '').trim();
          const now = Date.now();
          let obj = null;
          if (activeTab === 'cards') {
            if (!val('f-num')) return toast('কার্ড নম্বর দিন');
            obj = { id: crypto.randomUUID(), name: val('f-name') || 'My Card', holderName: val('f-holder'), number: val('f-num'), expMonth: val('f-mm'), expYear: val('f-yy'), cvv: val('f-cvv'), brand: /^4/.test(val('f-num')) ? 'Visa' : /^5/.test(val('f-num')) ? 'Mastercard' : 'Card', createdAt: now, updatedAt: now };
          } else if (activeTab === 'identities') {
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
          if (r) { curVault = r.vault; renderTab(); toast('সফলভাবে ভল্টে এনক্রিপ্ট হয়ে সেভ হয়েছে!'); }
        };
      }

      body.querySelectorAll('#dk-mi-tabs button').forEach(b => b.onclick = () => { activeTab = b.dataset.tab; renderTab(); });
      renderTab();
    });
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
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true }).catch(() => [null]);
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

        const candidates = apAccounts.filter(a => {
          const domains = String(a.domains || '').toLowerCase().split(/[\s,;]+/).filter(Boolean);
          const issuer = String(a.issuer || '').toLowerCase();
          const aName = String(a.name || '').toLowerCase();
          const hay = `${issuer} ${aName} ${domains.join(' ')}`;
          const hostHit = base && (domains.some(d => d === host || d === base || d.endsWith('.' + base)) || hay.includes(base.split('.')[0]));
          const nameHit = lgName && issuer && (lgName.includes(issuer) || issuer.includes(lgName));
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
      { label: '⚡ DropKey v10 টুলস, Watchtower ও সাইট নিয়ম', run: () => openToolsAndRulesModal() },
      { label: '🗑️ Trash / রিসাইকেল বিন (৩০ দিন)', run: () => openTrashModal() },
      { label: '📜 অ্যাক্সেস ও অডিট লগ দেখুন', run: () => openAccessLogModal() },
      { label: '☁️ Google Drive ভার্সনড ব্যাকআপ সিঙ্ক', run: () => chrome.runtime.sendMessage({ t: 'trigger_cloud_sync', interactive: true, createBackupSnapshot: true }).then(() => toast('সিঙ্ক ও ভার্সনড ব্যাকআপ সম্পন্ন!')) },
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
        <button id="dk-btn-multi" style="padding:4px 9px;border-radius:999px;border:1px solid var(--border-strong);background:var(--accent-soft);color:var(--accent);font-size:11px;font-weight:700;cursor:pointer;">💳 কার্ড/ডকুমেন্ট/Dev</button>
        <button id="dk-btn-tools" style="padding:4px 9px;border-radius:999px;border:1px solid var(--border-strong);background:var(--surface);color:var(--text);font-size:11px;font-weight:700;cursor:pointer;">⚡ v10 টুলস</button>
        ${isFullVault ? `<button id="dk-btn-cmd" style="padding:4px 9px;border-radius:999px;border:1px solid var(--border-soft);background:transparent;color:var(--text);font-size:11px;font-weight:700;cursor:pointer;">⌘ Ctrl+K</button>` : ''}
      </div>
      <select id="dk-profile-sel" title="প্রোফাইল / ভল্ট" style="padding:3px 7px;border-radius:8px;border:1px solid var(--border-soft);background:var(--surface-solid);color:var(--text);font-size:11px;">
        <option value="all">সব প্রোফাইল</option>
        <option value="personal">🏠 ব্যক্তিগত</option>
        <option value="work">💼 অফিস</option>
      </select>`;

    anchor.parentNode.insertBefore(bar, anchor.nextSibling);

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
