// NEXUS PRIME Account Management Dialogs:
// Smart Backup/Recovery Code Dispenser (1-by-1 take, taken/remaining stats, wipe & replace when empty),
// Global Recovery Vault Overview, Quick Actions + Edit/Rename, Offline QR/Secret, 2-way Google Auth Export, Recycle Bin, Groups.

import { openModal, esc, toast, confirmDialog, inputDialog, qrSvg, copyText, download } from './ui.js';
import {
  updateAccount, deleteAccount, restoreAccount, permanentlyDeleteFromTrash,
  emptyTrash, normalizeBackupCodes, parseBackupCodesText, replaceAccountSecretInPlace,
} from './store.js';
import { buildOtpauth, generateCode, isValidSecret, isHexSecret, cleanBase32 } from './otp.js';
import { encodeMigration } from './migration.js';
import { autofillOtpInActiveTab } from './autofill.js';
import { ic } from './icons.js';

export function openRecoveryCodes(ctx, id) {
  const getAcc = () => ctx.vault.accounts.find((x) => x.id === id);
  const a0 = getAcc();
  if (!a0) return;

  let lastTakenCode = '';

  const renderHtml = () => {
    const a = getAcc();
    const codes = normalizeBackupCodes(a?.backupCodes);
    const total = codes.length;
    const usedCount = codes.filter((c) => c.used).length;
    const remaining = total - usedCount;
    const pct = total ? Math.round((remaining / total) * 100) : 0;
    const nextIdx = codes.findIndex((c) => !c.used);
    const nextCode = nextIdx >= 0 ? codes[nextIdx].code : '';
    const allDone = total > 0 && remaining === 0;

    return `
      <h3>${ic('key')} রিকভারি / ব্যাকআপ কোড</h3>
      <p class="hint" style="margin-bottom:8px"><b>${esc(a?.issuer || a?.name || 'Account')}</b>${a?.issuer && a?.name ? ` · ${esc(a.name)}` : ''}</p>

      ${total ? `
        <div class="nx-rc-stats">
          <div class="nx-rc-stat ok"><b>${remaining}</b><span>বাকি আছে</span></div>
          <div class="nx-rc-stat warn"><b>${usedCount}</b><span>নেওয়া হয়েছে</span></div>
          <div class="nx-rc-stat"><b>${total}</b><span>মোট কোড</span></div>
        </div>
        <div class="nx-rc-bar"><span style="width:${pct}%" class="${remaining === 0 ? 'bad' : remaining <= 2 ? 'warn' : 'ok'}"></span></div>

        ${allDone ? `
          <div class="nx-rc-empty-alert">
            <b>সব রিকভারি কোড ব্যবহার হয়ে গেছে!</b>
            <small>নিরাপত্তার জন্য আগেরগুলো মুছে নতুন রিকভারি কোড সেভ করুন।</small>
            <button type="button" class="btn sm danger" id="rcWipeBtn" style="margin-top:7px">${ic('trash', 'sm')} আগের সব কোড মুছে ফেলুন</button>
          </div>` : `
          <div class="nx-rc-disp">
            <div class="nx-rc-disp-top">
              <small>পরবর্তী অব্যবহৃত কোড (#${nextIdx + 1})</small>
              <strong id="rcNextPreview">${esc(nextCode)}</strong>
            </div>
            <button type="button" class="btn primary block" id="rcTakeNext" style="margin-top:0">
              ${ic('boltFull', 'sm')} ১টি কোড নিন (কপি + পেজে বসান)
            </button>
            ${lastTakenCode ? `<div class="nx-rc-last">সর্বশেষ নেওয়া: <b>${esc(lastTakenCode)}</b> ✓</div>` : ''}
          </div>`}

        <div class="nx-rc-list">
          ${codes.map((c, idx) => `
            <div class="nx-rc-row ${c.used ? 'used' : (idx === nextIdx ? 'next-up' : '')}">
              <span class="nx-rc-num">${idx + 1}</span>
              <button type="button" class="nx-rc-code" data-rcopy="${idx}" title="ক্লিক করে কপি করুন">${esc(c.code)}</button>
              <button type="button" class="btn sm ${c.used ? '' : 'primary'}" data-rtog="${idx}">${c.used ? 'ফিরিয়ে নিন' : 'নিন'}</button>
              <button type="button" class="mini" data-rdel="${idx}" title="মুছুন">${ic('close', 'sm')}</button>
            </div>`).join('')}
        </div>
        <div class="row" style="margin:9px 0">
          <button class="btn sm" id="rcCopyAll">${ic('copy', 'sm')} সব বাকি কপি (${remaining})</button>
          <button class="btn sm" id="rcDownload">${ic('download', 'sm')} .txt সেভ</button>
        </div>` : `<p class="hint" style="text-align:center;padding:10px 0">কোনো রিকভারি কোড নেই। নিচে যেকোনোভাবে পেস্ট করুন — Spectra নিজেই সুন্দর করে সাজিয়ে নেবে।</p>`}

      <div class="af-card" style="margin-top:8px">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:5px">
          <div class="mini-label" style="margin:0">${allDone ? 'নতুন রিকভারি কোড সেভ করুন (আগেরগুলো অটো-মুছে যাবে)' : 'রিকভারি কোড পেস্ট করুন বা পেজ থেকে ক্যাপচার করুন'}</div>
          ${globalThis.chrome?.scripting?.executeScript ? `<button type="button" class="btn sm" id="rcCapturePageBtn" style="padding:3px 8px;font-size:10.5px">📥 পেজ থেকে ক্যাপচার</button>` : ''}
        </div>
        <textarea id="rcAddTxt" rows="3" placeholder="যেভাবে খুশি পেস্ট করুন — স্পেস, কমা, নম্বর বা নতুন লাইন; Spectra নিজেই সাজিয়ে নেবে…"></textarea>
        <div class="row" style="margin-top:7px">
          ${total ? `<button type="button" class="btn sm primary" id="rcReplaceBtn">${ic('refresh', 'sm')} আগের মুছে নতুন সেভ</button>` : ''}
          <button type="button" class="btn sm ${total ? '' : 'primary'}" id="rcAddBtn">+ ${total ? 'আরো যোগ' : 'সাজিয়ে সেভ করুন'}</button>
        </div>
      </div>`;
  };

  const m = openModal(renderHtml());
  const bind = () => {
    const a = getAcc();
    if (!a) return m.close();
    const codes = normalizeBackupCodes(a.backupCodes);

    const takeNext = m.el.querySelector('#rcTakeNext');
    if (takeNext) takeNext.onclick = async () => {
      const idx = codes.findIndex((c) => !c.used);
      if (idx === -1) return toast('কোনো অব্যবহৃত কোড বাকি নেই');
      const code = codes[idx].code;
      codes[idx].used = true;
      codes[idx].usedAt = Date.now();
      lastTakenCode = code;
      updateAccount(ctx.vault, id, { backupCodes: codes });
      ctx.commit();
      await copyText(code, true);
      let filled = false;
      try { filled = await autofillOtpInActiveTab(code); } catch {}
      const rem = codes.filter((c) => !c.used).length;
      toast(filled
        ? `⚡ কোড ${code} পেজে বসেছে! (বাকি ${rem}টি)`
        : `✓ কোড ${code} কপি হয়েছে! (বাকি ${rem}টি)`);
      refresh();
    };

    const wipeBtn = m.el.querySelector('#rcWipeBtn');
    if (wipeBtn) wipeBtn.onclick = async () => {
      if (!(await confirmDialog('আগের কোড মুছবেন?', 'ব্যবহৃত সব রিকভারি কোড মুছে ফেলা হবে।', 'মুছে ফেলুন', true))) return;
      lastTakenCode = '';
      updateAccount(ctx.vault, id, { backupCodes: [] });
      ctx.commit();
      toast('আগের কোড মুছে ফেলা হয়েছে — এখন নতুন কোড যোগ করুন ✓');
      refresh();
    };

    m.el.querySelectorAll('[data-rcopy]').forEach((btn) => (btn.onclick = async () => {
      const item = codes[+btn.dataset.rcopy];
      if (!item) return;
      await copyText(item.code, true);
      toast(`কোড কপি হয়েছে: ${item.code} ✓`);
    }));

    m.el.querySelectorAll('[data-rtog]').forEach((btn) => (btn.onclick = async () => {
      const idx = +btn.dataset.rtog;
      if (!codes[idx]) return;
      const nowUsed = !codes[idx].used;
      codes[idx].used = nowUsed;
      codes[idx].usedAt = nowUsed ? Date.now() : 0;
      if (nowUsed) {
        lastTakenCode = codes[idx].code;
        await copyText(codes[idx].code, true);
      }
      updateAccount(ctx.vault, id, { backupCodes: codes });
      ctx.commit();
      toast(nowUsed ? `✓ ${codes[idx].code} কপি ও ব্যবহৃত মার্ক হয়েছে` : 'অব্যবহৃত হিসেবে ফিরিয়ে আনা হয়েছে');
      refresh();
    }));

    m.el.querySelectorAll('[data-rdel]').forEach((btn) => (btn.onclick = () => {
      codes.splice(+btn.dataset.rdel, 1);
      updateAccount(ctx.vault, id, { backupCodes: codes });
      ctx.commit();
      refresh();
    }));

    const copyAll = m.el.querySelector('#rcCopyAll');
    if (copyAll) copyAll.onclick = async () => {
      const rem = codes.filter((c) => !c.used).map((c) => c.code);
      if (!rem.length) return toast('কোনো অব্যবহৃত কোড বাকি নেই');
      await copyText(rem.join('\n'), true);
      toast(`${rem.length}টি অব্যবহৃত কোড কপি হয়েছে ✓`);
    };

    const dl = m.el.querySelector('#rcDownload');
    if (dl) dl.onclick = () => {
      const safeName = (a.issuer || a.name || 'account').replace(/[^a-z0-9_-]+/gi, '-').toLowerCase();
      const body = `# Spectra Recovery Codes — ${a.issuer || ''} ${a.name || ''}\n` +
        codes.map((c, i) => `${i + 1}. ${c.code}${c.used ? '  [USED]' : ''}`).join('\n') + '\n';
      download(`spectra-recovery-${safeName}.txt`, body, 'text/plain;charset=utf-8');
      toast('রিকভারি কোড ডাউনলোড হয়েছে ✓');
    };

    const capBtn = m.el.querySelector('#rcCapturePageBtn');
    if (capBtn) capBtn.onclick = async () => {
      try {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (!tab?.id || /^(chrome|edge|about|chrome-extension):/i.test(tab.url || '')) {
          return toast('এই পেজ থেকে কোড ক্যাপচার করা যাবে না');
        }
        const results = await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          func: () => {
            const scopes = Array.from(document.querySelectorAll('[role="dialog"], [aria-modal="true"], pre, code, table, ul, ol, [class*="backup" i], [class*="recovery" i], main'));
            const texts = scopes.map((el) => (el.innerText || '').trim()).filter((t) => t.length >= 12 && t.length <= 6000);
            if (!texts.length) texts.push((document.body?.innerText || '').slice(0, 6000));
            return texts.join('\n');
          },
        });
        const rawText = results?.[0]?.result || '';
        const found = parseBackupCodesText(rawText).filter((c) => /\d/.test(c.code) && c.code.length >= 6 && c.code.length <= 24);
        if (!found.length) return toast('বর্তমান পেজে কোনো রিকভারি কোড পাওয়া যায়নি');
        const box = m.el.querySelector('#rcAddTxt');
        if (box) box.value = found.map((c) => c.code).join('\n');
        toast(`📥 পেজ থেকে ${found.length}টি রিকভারি কোড ক্যাপচার হয়েছে — সেভ চাপুন ✓`);
      } catch {
        toast('পেজ থেকে কোড পড়া যায়নি');
      }
    };

    const replaceBtn = m.el.querySelector('#rcReplaceBtn');
    if (replaceBtn) replaceBtn.onclick = () => {
      const parsed = parseBackupCodesText(m.el.querySelector('#rcAddTxt').value);
      if (!parsed.length) return toast('আগে নতুন রিকভারি কোড পেস্ট করুন');
      lastTakenCode = '';
      updateAccount(ctx.vault, id, { backupCodes: parsed });
      ctx.commit();
      toast(`আগের কোড মুছে ${parsed.length}টি নতুন কোড সাজিয়ে সেভ হয়েছে ✅`);
      refresh();
    };

    m.el.querySelector('#rcAddBtn').onclick = () => {
      const parsed = parseBackupCodesText(m.el.querySelector('#rcAddTxt').value);
      if (!parsed.length) return toast('কমপক্ষে একটি বৈধ কোড পেস্ট করুন');
      const allDone = codes.length > 0 && codes.every((c) => c.used);
      const nextList = allDone ? parsed : normalizeBackupCodes([...codes, ...parsed]);
      updateAccount(ctx.vault, id, { backupCodes: nextList });
      ctx.commit();
      toast(allDone ? `আগের শেষ হওয়া কোড মুছে ${parsed.length}টি নতুন কোড সেভ হয়েছে ✅` : `${parsed.length}টি কোড সুন্দরভাবে সাজিয়ে সেভ হয়েছে ✅`);
      refresh();
    };
  };
  const refresh = () => { m.el.innerHTML = renderHtml(); bind(); };
  bind();
}

// Global Recovery Codes Overview across ALL accounts
export function openAllRecoveryOverview(ctx) {
  const withRc = ctx.vault.accounts
    .map((a) => {
      const list = normalizeBackupCodes(a.backupCodes);
      const rem = list.filter((c) => !c.used).length;
      return { a, list, total: list.length, rem, used: list.length - rem };
    })
    .sort((x, y) => (y.total > 0) - (x.total > 0) || x.rem - y.rem);

  const hasAny = withRc.some((x) => x.total > 0);
  const m = openModal(`
    <h3>${ic('key')} সব রিকভারি কোড ভল্ট <span class="badge-count">${withRc.filter((x) => x.total > 0).length}</span></h3>
    <p class="hint">কোন অ্যাকাউন্টে কয়টি রিকভারি কোড বাকি আছে এক নজরে দেখুন এবং ১ ক্লিকে প্রিন্ট বা এনক্রিপ্টেড ব্যাকআপ নিন।</p>
    ${hasAny ? `<div class="row" style="margin:6px 0 10px;gap:8px">
      <button type="button" class="btn sm" id="rcPrintCard">🖨️ প্রিন্ট / PDF কার্ড</button>
      <button type="button" class="btn primary sm" id="rcEncExport">🔐 এনক্রিপ্টেড ব্যাকআপ</button>
    </div>` : ''}
    <div class="check-list">
      ${withRc.length ? withRc.map(({ a, total, rem }) => `
        <button type="button" class="check-item" data-openrc="${a.id}" style="width:100%;text-align:left;cursor:pointer">
          <div class="ci-info">
            <b>${esc(a.issuer || a.name || 'Unnamed')}</b>
            <small>${esc(a.issuer ? a.name : '')}</small>
          </div>
          <span class="tag ${total === 0 ? '' : rem === 0 ? 'rc-bad' : rem <= 2 ? 'rc-warn' : 'rc-ok'}">${total ? `${rem}/${total} বাকি` : '+ যোগ করুন'}</span>
        </button>`).join('') : '<p class="hint" style="text-align:center;padding:16px 0">কোনো অ্যাকাউন্ট নেই।</p>'}
    </div>`);

  if (hasAny) {
    m.el.querySelector('#rcPrintCard').onclick = () => {
      const blocks = withRc.filter((x) => x.total > 0).map(({ a, list, rem, total }) => `
        <div class="card">
          <div class="h"><b>${esc(a.issuer || a.name || 'Account')}</b><span>${rem}/${total} বাকি</span></div>
          ${a.issuer && a.name ? `<div class="sub">${esc(a.name)}</div>` : ''}
          <div class="codes">${list.map((c) => `<span class="${c.used ? 'used' : ''}">${esc(c.code)}</span>`).join('')}</div>
        </div>`).join('');
      const html = `<!doctype html><html lang="bn"><head><meta charset="utf-8"><title>Spectra Recovery Card</title><style>body{font-family:system-ui,sans-serif;padding:24px;color:#0f172a;background:#fff}h1{font-size:20px;margin:0 0 6px}p{color:#475569;font-size:12px;margin:0 0 18px}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:14px}.card{border:1px solid #cbd5e1;border-radius:12px;padding:12px 14px;break-inside:avoid}.h{display:flex;justify-content:space-between;font-size:14px;margin-bottom:3px}.h span{font-size:11px;color:#059669;font-weight:700}.sub{font-size:11.5px;color:#64748b;margin-bottom:8px}.codes{display:grid;grid-template-columns:1fr 1fr;gap:5px;font-family:ui-monospace,monospace;font-size:12px}.codes span{background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;padding:4px 7px;text-align:center}.codes span.used{text-decoration:line-through;opacity:.45}@media print{.no-print{display:none}}</style></head><body><button class="no-print" onclick="window.print()" style="margin-bottom:14px;padding:8px 14px;border-radius:8px;border:0;background:#10b981;color:#fff;font-weight:700;cursor:pointer">🖨️ Print / Save as PDF</button><h1>Spectra Recovery Codes Card</h1><p>Generated ${esc(new Date().toLocaleString('bn-BD'))} — গোপন স্থানে সংরক্ষণ করুন</p><div class="grid">${blocks}</div></body></html>`;
      const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
      if (globalThis.chrome?.tabs?.create) chrome.tabs.create({ url });
      else window.open(url, '_blank');
      setTimeout(() => URL.revokeObjectURL(url), 120000);
    };

    m.el.querySelector('#rcEncExport').onclick = async () => {
      const pass = await inputDialog('এনক্রিপ্টেড রিকভারি ব্যাকআপ', 'ফাইল লক করার জন্য পাসওয়ার্ড দিন (কমপক্ষে ৪ অক্ষর):', { type: 'password', placeholder: 'ব্যাকআপ পাসওয়ার্ড' });
      if (!pass || pass.length < 4) return toast('কমপক্ষে ৪ অক্ষরের পাসওয়ার্ড দিন');
      try {
        const enc = new TextEncoder();
        const salt = crypto.getRandomValues(new Uint8Array(16));
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const km = await crypto.subtle.importKey('raw', enc.encode(pass), 'PBKDF2', false, ['deriveKey']);
        const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 210000, hash: 'SHA-256' }, km, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
        const plain = JSON.stringify({
          app: 'Spectra',
          type: 'recovery-codes-backup',
          exportedAt: Date.now(),
          accounts: withRc.filter((x) => x.total > 0).map(({ a, list }) => ({ issuer: a.issuer, name: a.name, codes: list })),
        });
        const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(plain)));
        const toB64 = (b) => btoa(String.fromCharCode(...b));
        const pkg = JSON.stringify({ format: 'spectra-recovery-v1', kdf: 'PBKDF2-SHA256', iterations: 210000, salt: toB64(salt), iv: toB64(iv), ciphertext: toB64(ct) }, null, 2);
        download(`Spectra-Recovery-Backup-${new Date().toISOString().slice(0, 10)}.json`, pkg);
        toast('এনক্রিপ্টেড রিকভারি ব্যাকআপ ডাউনলোড হয়েছে ✓');
      } catch {
        toast('ব্যাকআপ তৈরি ব্যর্থ হয়েছে');
      }
    };
  }

  m.el.querySelectorAll('[data-openrc]').forEach((btn) => (btn.onclick = () => {
    const id = btn.dataset.openrc;
    m.close();
    openRecoveryCodes(ctx, id);
  }));
}

export function openEdit(ctx, id) {
  const a = ctx.vault.accounts.find((x) => x.id === id);
  if (!a) return;
  const groups = ctx.vault.groups || [];
  const rcList = normalizeBackupCodes(a.backupCodes);
  const rcRem = rcList.filter((c) => !c.used).length;

  const m = openModal(`
    <h3>${esc(a.issuer || a.name || 'অ্যাকাউন্ট')}</h3>
    <div class="quick-grid quick-grid-5">
      <button class="qbtn" id="qCopy"><span class="qico">${ic('copy')}</span>কপি</button>
      <button class="qbtn ${rcList.length ? 'active' : ''}" id="qRec"><span class="qico">${ic('key')}</span>রিকভারি${rcList.length ? ` (${rcRem})` : ''}</button>
      <button class="qbtn ${a.pinned ? 'active' : ''}" id="qPin"><span class="qico">${ic('star')}</span>${a.pinned ? 'আনপিন' : 'পিন'}</button>
      <button class="qbtn" id="qQr"><span class="qico">${ic('qr')}</span>QR</button>
      <button class="qbtn danger" id="qDel"><span class="qico">${ic('trash')}</span>ডিলিট</button>
    </div>
    <div class="field"><label>সার্ভিসের নাম (Issuer / রিনেম)</label><input id="issuer" value="${esc(a.issuer)}"></div>
    <div class="field"><label>অ্যাকাউন্ট (ইমেইল / ইউজারনেম)</label><input id="name" value="${esc(a.name)}"></div>
    <div class="row">
      <div class="field"><label>2FA ধরন</label>
        <select id="type">
          ${[['totp', 'TOTP'], ['hotp', 'HOTP'], ['steam', 'Steam'], ['motp', 'mOTP'], ['blizzard', 'Blizzard'], ['yandex', 'Yandex']]
            .map(([v, l]) => `<option value="${v}" ${(a.type || 'totp') === v ? 'selected' : ''}>${l}</option>`).join('')}
        </select>
      </div>
      <div class="field"><label>গ্রুপ</label><input id="group" list="gl" value="${esc(a.group)}" placeholder="Work, Personal">
        <datalist id="gl">${groups.map((g) => `<option value="${esc(g)}">`).join('')}</datalist></div>
    </div>
    <div class="row">
      <div class="field"><label>ডিজিট</label><select id="digits">${[5, 6, 7, 8].map((d) => `<option ${d === a.digits ? 'selected' : ''}>${d}</option>`).join('')}</select></div>
      <div class="field"><label>অ্যালগরিদম</label><select id="algorithm">${['SHA1', 'SHA256', 'SHA512'].map((x) => `<option ${x === a.algorithm ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
      <div class="field"><label>পিরিয়ড</label><input id="period" type="number" min="5" max="300" value="${a.period || 30}"></div>
    </div>
    <div class="field"><label>কাস্টম ওয়েবসাইট ডোমেইন (অটো-ফিলের জন্য)</label><input id="domains" value="${esc(a.domains || '')}" placeholder="github.com, google.com"></div>
    <div class="field"><label>নোট</label><textarea id="note" rows="2" placeholder="অ্যাকাউন্ট নোট…">${esc(a.note)}</textarea></div>
    <details class="glass-details">
      <summary>${ic('key')} Secret Key / mOTP PIN দেখুন ও এডিট</summary>
      <div class="field" style="margin-top:8px">
        <label>Secret Key</label>
        <input id="secret" value="${esc(a.secret)}" autocapitalize="characters" autocomplete="off">
      </div>
      <div class="field" style="margin-bottom:0">
        <label>mOTP PIN (শুধু mOTP-এর জন্য)</label>
        <input id="pin" value="${esc(a.pin || '')}" placeholder="ঐচ্ছিক" autocomplete="off">
      </div>
    </details>
    ${Array.isArray(a.secretHistory) && a.secretHistory.length ? `
    <details class="glass-details" style="margin-top:8px">
      <summary>${ic('refresh', 'sm')} পুরোনো 2FA Secret হিস্ট্রি ও রোলব্যাক (${a.secretHistory.length})</summary>
      <div style="margin-top:8px;display:flex;flex-direction:column;gap:6px">
        ${a.secretHistory.map((h, idx) => `
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 8px;border-radius:10px;border:1px solid var(--border);font-size:11.5px">
            <div style="min-width:0">
              <div style="font-family:monospace;font-weight:700">${esc(String(h.secret || '').slice(0, 4))}••••${esc(String(h.secret || '').slice(-4))}</div>
              <small style="opacity:.75">${h.replacedAt ? new Date(h.replacedAt).toLocaleString('bn-BD') : 'আগের ভার্সন'}</small>
            </div>
            <button type="button" class="btn sm" data-rbhist="${idx}">↩️ রোলব্যাক</button>
          </div>`).join('')}
      </div>
    </details>` : ''}
    <div class="row" style="margin-top:12px">
      <button class="btn" id="cancel">বাতিল</button>
      <button class="btn primary" id="save">সেভ</button>
    </div>`);

  const g = (x) => m.el.querySelector('#' + x).value.trim();

  m.el.querySelector('#qCopy').onclick = async () => {
    try {
      const code = await generateCode(a, Date.now());
      if (await copyText(code)) toast('কোড কপি হয়েছে ✅');
    } catch { toast('কোড তৈরি হয়নি'); }
  };

  m.el.querySelector('#qRec').onclick = () => { m.close(); openRecoveryCodes(ctx, id); };

  m.el.querySelector('#qPin').onclick = () => {
    updateAccount(ctx.vault, id, { pinned: !a.pinned });
    ctx.commit();
    m.close();
    toast(a.pinned ? 'পিন করা হয়েছে ⭐' : 'আনপিন করা হয়েছে');
  };

  m.el.querySelectorAll('[data-rbhist]').forEach((rb) => (rb.onclick = async () => {
    const histItem = (a.secretHistory || [])[+rb.dataset.rbhist];
    if (!histItem?.secret) return;
    if (!(await confirmDialog('আগের 2FA Secret-এ ফিরবেন?', 'বর্তমান Secret-টি হিস্ট্রিতে রেখে আগের Secret-টি চালু করা হবে।', 'রোলব্যাক করুন'))) return;
    replaceAccountSecretInPlace(ctx.vault, id, {
      secret: histItem.secret,
      type: histItem.type || a.type,
      digits: histItem.digits || a.digits,
      algorithm: histItem.algorithm || a.algorithm,
      period: histItem.period || a.period,
    });
    ctx.commit();
    m.close();
    toast('↩️ আগের 2FA Secret সফলভাবে ফিরিয়ে আনা হয়েছে!');
  }));

  m.el.querySelector('#qQr').onclick = () => { m.close(); openQr(ctx, id); };

  m.el.querySelector('#qDel').onclick = async () => {
    m.close();
    if (!(await confirmDialog('ট্র্যাশে পাঠাবেন?', `"${a.issuer || a.name}" ৩০ দিনের জন্য রিসাইকেল বিনে থাকবে।`, 'ডিলিট', true))) return;
    const copy = { ...a };
    deleteAccount(ctx.vault, id);
    ctx.commit();
    toast('ট্র্যাশে পাঠানো হয়েছে', 'UNDO', () => { restoreAccount(ctx.vault, copy); ctx.commit(); }, 7000);
  };

  m.el.querySelector('#type').onchange = (e) => {
    const t = e.target.value;
    if (t === 'steam') m.el.querySelector('#digits').value = '5';
    else if (m.el.querySelector('#digits').value === '5') m.el.querySelector('#digits').value = '6';
    if (t === 'motp') m.el.querySelector('#period').value = '10';
  };

  m.el.querySelector('#cancel').onclick = () => m.close();
  m.el.querySelector('#save').onclick = () => {
    const type = g('type');
    const rawSec = g('secret');
    if (!isValidSecret(rawSec, type)) return toast('Secret key সঠিক নয়');
    const newSecret = type === 'motp' ? rawSec : (isHexSecret(rawSec) ? rawSec : cleanBase32(rawSec));
    const group = g('group');
    if (group && !ctx.vault.groups.includes(group)) ctx.vault.groups.push(group);
    updateAccount(ctx.vault, id, {
      issuer: g('issuer'), name: g('name'), type, group, domains: g('domains'),
      note: g('note'), secret: newSecret, pin: g('pin'),
      digits: type === 'steam' ? 5 : (+g('digits') || 6),
      algorithm: g('algorithm') || 'SHA1',
      period: +g('period') || (type === 'motp' ? 10 : 30),
    });
    ctx.commit(); m.close(); toast('আপডেট সেভ হয়েছে ✅');
  };
}

export async function openQr(ctx, id) {
  const a = ctx.vault.accounts.find((x) => x.id === id);
  if (!a) return;
  const uri = buildOtpauth(a);
  let svg = '';
  try { svg = await qrSvg(uri); } catch (e) { svg = `<p class="hint">${esc(e.message)}</p>`; }
  const m = openModal(`
    <h3>${ic('qr')} ${esc(a.issuer || a.name)}</h3>
    <p class="hint">${ic('warn', 'sm')} এই QR/Secret কাউকে দেখাবেন না।</p>
    <div class="qrbox">${svg}</div>
    <div class="secret">${esc(a.secret)}</div>
    <div class="row" style="margin-top:10px">
      <button class="btn" id="c1">Secret কপি</button>
      <button class="btn primary" id="c2">লিংক কপি</button>
    </div>`);
  m.el.querySelector('#c1').onclick = async () => toast((await copyText(a.secret)) ? 'Secret কপি হয়েছে ✅' : 'কপি ব্যর্থ');
  m.el.querySelector('#c2').onclick = async () => toast((await copyText(uri)) ? 'otpauth লিংক কপি হয়েছে ✅' : 'কপি ব্যর্থ');
}

export function openMigrationExport(ctx) {
  if (!ctx.vault.accounts.length) return toast('এক্সপোর্ট করার মতো কোনো অ্যাকাউন্ট নেই');
  const m = openModal(`
    <h3>${ic('upload')} Google Authenticator-এ এক্সপোর্ট</h3>
    <p class="hint">সিলেক্ট করা অ্যাকাউন্টগুলোর Export QR তৈরি হবে — ফোনে স্ক্যান করলেই চলে যাবে।</p>
    <div class="check-list">
      ${ctx.vault.accounts.map((a, idx) => `
        <label class="check-item">
          <input type="checkbox" data-idx="${idx}" checked>
          <div class="ci-info">
            <b>${esc(a.issuer || a.name || 'Unnamed')}</b>
            <small>${esc(a.issuer ? a.name : '')}</small>
          </div>
          <span class="tag">${esc((a.type || 'totp').toUpperCase())}</span>
        </label>`).join('')}
    </div>
    <div class="row">
      <button class="btn" id="cancel">বাতিল</button>
      <button class="btn primary" id="gen">QR তৈরি করুন</button>
    </div>`);
  m.el.querySelector('#cancel').onclick = () => m.close();
  m.el.querySelector('#gen').onclick = () => {
    const selected = [];
    m.el.querySelectorAll('input[type=checkbox]:checked').forEach((cb) => selected.push(ctx.vault.accounts[+cb.dataset.idx]));
    if (!selected.length) return toast('কমপক্ষে একটি সিলেক্ট করুন');
    m.close();
    showMigrationQrBatches(selected);
  };
}

async function showMigrationQrBatches(accounts) {
  let uris = [];
  try {
    uris = encodeMigration(accounts, { batchSize: 5 });
  } catch (e) {
    return toast(e?.message || 'সিলেক্ট করা অ্যাকাউন্টগুলো Google Migration-এর উপযোগী নয় (শুধু Base32 TOTP/HOTP সাপোর্টেড)');
  }
  if (!uris.length) return toast('কোনো বৈধ Base32 অ্যাকাউন্ট সিলেক্ট করা হয়নি');
  let idx = 0;
  const m = openModal(`
    <h3>${ic('upload')} Export QR (<span id="pg">1/${uris.length}</span>)</h3>
    <p class="hint">Google Authenticator → Transfer accounts → Import accounts দিয়ে স্ক্যান করুন।</p>
    <div class="qrbox" id="qrSlot"></div>
    <div class="row" style="margin-top:10px">
      ${uris.length > 1 ? `<button class="btn" id="prev">${ic('arrowLeft', 'sm')} আগের</button><button class="btn" id="next">পরের ${ic('arrowRight', 'sm')}</button>` : ''}
      <button class="btn primary" id="copyUri">লিংক কপি</button>
    </div>`);
  const draw = async () => {
    m.el.querySelector('#pg').textContent = `${idx + 1}/${uris.length}`;
    try { m.el.querySelector('#qrSlot').innerHTML = await qrSvg(uris[idx]); }
    catch (e) { m.el.querySelector('#qrSlot').innerHTML = `<p class="hint">${esc(e.message)}</p>`; }
  };
  if (uris.length > 1) {
    m.el.querySelector('#prev').onclick = () => { idx = (idx - 1 + uris.length) % uris.length; draw(); };
    m.el.querySelector('#next').onclick = () => { idx = (idx + 1) % uris.length; draw(); };
  }
  m.el.querySelector('#copyUri').onclick = async () => toast((await copyText(uris[idx])) ? 'Migration লিংক কপি হয়েছে ✅' : 'কপি ব্যর্থ');
  draw();
}

export function openTrash(ctx) {
  const render = () => {
    const items = ctx.vault.trash || [];
    return `
      <h3>${ic('trash')} রিসাইকেল বিন <span class="badge-count">${items.length}</span></h3>
      <p class="hint">ডিলিট করা কোড ৩০ দিন এখানে নিরাপদ থাকে।</p>
      ${items.length ? `<div class="check-list">
        ${items.map((a) => `
          <div class="check-item">
            <div class="ci-info">
              <b>${esc(a.issuer || a.name || 'Unnamed')}</b>
              <small>${esc(a.issuer ? a.name : '')}</small>
            </div>
            <button class="btn sm primary" data-res="${a.id}">রিস্টোর</button>
            <button class="mini" data-perm="${a.id}" title="স্থায়ীভাবে মুছুন">${ic('close', 'sm')}</button>
          </div>`).join('')}
      </div>
      <button class="btn danger block" id="emptyAll">সব স্থায়ীভাবে মুছুন</button>`
        : `<p class="hint" style="text-align:center;padding:20px 0">রিসাইকেল বিন খালি ${ic('sparkle', 'sm')}</p>`}`;
  };
  const m = openModal(render());
  const bind = () => {
    m.el.querySelectorAll('[data-res]').forEach((b) => (b.onclick = () => {
      const item = (ctx.vault.trash || []).find((x) => x.id === b.dataset.res);
      if (!item) return;
      restoreAccount(ctx.vault, item);
      ctx.commit();
      toast('রিস্টোর হয়েছে ✅');
      refresh();
    }));
    m.el.querySelectorAll('[data-perm]').forEach((b) => (b.onclick = async () => {
      if (!(await confirmDialog('স্থায়ীভাবে মুছবেন?', 'এটি আর ফেরত আনা যাবে না।', 'মুছুন', true))) return;
      permanentlyDeleteFromTrash(ctx.vault, b.dataset.perm);
      ctx.commit();
      refresh();
    }));
    const ea = m.el.querySelector('#emptyAll');
    if (ea) ea.onclick = async () => {
      if (!(await confirmDialog('সব মুছে ফেলবেন?', 'রিসাইকেল বিনের সব অ্যাকাউন্ট স্থায়ীভাবে মুছে যাবে।', 'খালি করুন', true))) return;
      emptyTrash(ctx.vault);
      ctx.commit();
      refresh();
    };
  };
  const refresh = () => { m.el.innerHTML = render(); bind(); };
  bind();
}

export function openGroupManager(ctx) {
  const render = () => {
    const gs = ctx.vault.groups;
    return `<h3>${ic('folder')} গ্রুপ ম্যানেজ</h3>
      ${gs.length ? gs.map((g, i) => `<div class="switch"><span>${esc(g)}</span><span>
        <button class="mini" data-r="${i}" title="রিনেম">${ic('pencil', 'sm')}</button><button class="mini" data-d="${i}" title="ডিলিট">${ic('trash', 'sm')}</button></span></div>`).join('') : '<p class="hint">কোনো গ্রুপ নেই।</p>'}
      <div class="row" style="margin-top:12px"><input id="ng" placeholder="নতুন গ্রুপ (যেমন: Work)"><button class="btn primary" id="add" style="flex:none">যোগ</button></div>`;
  };
  const m = openModal(render());
  const bind = () => {
    m.el.querySelector('#add').onclick = () => {
      const v = m.el.querySelector('#ng').value.trim();
      if (v && !ctx.vault.groups.includes(v)) { ctx.vault.groups.push(v); ctx.commit(); refresh(); }
    };
    m.el.querySelectorAll('[data-d]').forEach((b) => (b.onclick = async () => {
      const g = ctx.vault.groups[+b.dataset.d];
      if (!(await confirmDialog('গ্রুপ মুছবেন?', `"${g}" গ্রুপটি মুছে যাবে।`, 'মুছুন', true))) return;
      ctx.vault.groups.splice(+b.dataset.d, 1);
      ctx.vault.accounts.forEach((a) => { if (a.group === g) updateAccount(ctx.vault, a.id, { group: '' }); });
      ctx.commit(); refresh();
    }));
    m.el.querySelectorAll('[data-r]').forEach((b) => (b.onclick = async () => {
      const old = ctx.vault.groups[+b.dataset.r];
      const nv = (await inputDialog('গ্রুপ রিনেম', { label: 'নতুন নাম', value: old, okLabel: 'রিনেম' }))?.trim();
      if (!nv || nv === old) return;
      ctx.vault.groups[+b.dataset.r] = nv;
      ctx.vault.accounts.forEach((a) => { if (a.group === old) updateAccount(ctx.vault, a.id, { group: nv }); });
      ctx.commit(); refresh();
    }));
  };
  const refresh = () => { m.el.innerHTML = render(); bind(); };
  bind();
}

export { isValidSecret };
