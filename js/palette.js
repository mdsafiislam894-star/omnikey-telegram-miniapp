// Ctrl+K Global Unified Command Palette: 2FA accounts + Vault Logins + Passkeys + Temp Mail + Actions in one search box.
import { openModal, esc, toast, copyText } from './ui.js';
import { generateCode } from './otp.js';
import { autofillOtpInActiveTab } from './autofill.js';
import { siteScore, brandBackground } from './site.js';
import { ic } from './icons.js';

const norm = (s) => String(s || '').toLowerCase();
function matchScore(hay, q) {
  if (!q) return 1;
  const h = norm(hay);
  let total = 0;
  for (const part of norm(q).split(/\s+/).filter(Boolean)) {
    const i = h.indexOf(part);
    if (i < 0) return 0;
    total += i === 0 ? 3 : h[i - 1] === ' ' ? 2 : 1;
  }
  return total;
}

export function openPalette(ctx, actions, host = '') {
  const m = openModal(`
    <div class="pal">
      <div class="pal-input">${ic('scan')}<input id="palQ" placeholder="খুঁজুন (প্রিফিক্স: 2fa: · v: · pk: · m:)…" autocomplete="off" spellcheck="false"><kbd>Esc</kbd></div>
      <div class="pal-list" id="palList" role="listbox"></div>
      <div class="pal-foot"><span><kbd>↑</kbd><kbd>↓</kbd> বাছুন</span><span><kbd>Enter</kbd> কপি / চালান</span><span><kbd>Shift</kbd>+<kbd>Enter</kbd> ফিল / ওপেন</span></div>
    </div>`);
  m.el.closest('.overlay').classList.add('pal-overlay');
  const input = m.el.querySelector('#palQ'), listEl = m.el.querySelector('#palList');
  let items = [], sel = 0;
  let dkLogins = [];
  let dkPasskeys = [];
  let mailMsgs = [];

  // Load Vault logins/passkeys + cached Temp Mail asynchronously (zero open latency)
  (async () => {
    try {
      const st = await chrome.storage?.local?.get?.(['inboxCache']);
      if (Array.isArray(st?.inboxCache)) mailMsgs = st.inboxCache.slice(0, 30);
    } catch {}
    try {
      if (!globalThis.DropKeyCrypto) await import('../dropkey/crypto.js');
      const C = globalThis.DropKeyCrypto;
      const sess = await C?.getSession?.();
      if (sess?.key) {
        const v = await C.loadVault(sess.key, sess.storageKey);
        dkLogins = Array.isArray(v?.logins) ? v.logins : [];
        dkPasskeys = Array.isArray(v?.passkeys) ? v.passkeys.filter((p) => !p.orphanedAt) : [];
      }
    } catch {}
    if (document.contains(input)) refresh();
  })();

  function build(rawQ) {
    let scope = 'all';
    let q = String(rawQ || '').trim();
    const pm = q.match(/^(2fa|v|vault|pk|passkey|m|mail)\s*:\s*(.*)$/i);
    if (pm) {
      const p = pm[1].toLowerCase();
      scope = p === '2fa' ? 'acc' : (p === 'v' || p === 'vault') ? 'login' : (p === 'pk' || p === 'passkey') ? 'passkey' : 'mail';
      q = pm[2].trim();
    }
    const out = [];
    if (scope === 'all' || scope === 'acc') for (const a of ctx.vault.accounts) {
      const sc = matchScore(`${a.issuer} ${a.name} ${a.group} ${a.domains || ''}`, q);
      if (!sc) continue;
      const site = siteScore(a, host);
      out.push({ kind: 'acc', a, score: sc + site * 4 + (a.pinned ? 0.5 : 0), site });
    }
    if (scope === 'all' || scope === 'login') for (const l of dkLogins) {
      const sc = matchScore(`${l.name || ''} ${l.user || ''} ${l.url || ''}`, q);
      if (!sc) continue;
      const siteHit = host && String(l.url || '').toLowerCase().includes(host.replace(/^www\./, '')) ? 1 : 0;
      out.push({ kind: 'login', l, score: (q ? sc + 0.5 : 0.4) + siteHit * 3.5 + (l.favorite ? 0.4 : 0), site: siteHit });
    }
    if (scope === 'all' || scope === 'passkey') for (const pk of dkPasskeys) {
      const sc = matchScore(`${pk.rpId || ''} ${pk.rpName || ''} ${pk.userName || ''}`, q);
      if (!sc) continue;
      out.push({ kind: 'passkey', pk, score: (q ? sc + 0.3 : 0.3) });
    }
    if (scope === 'all' || scope === 'mail') for (const msg of mailMsgs) {
      if (!q && scope === 'all' && !msg.otp) continue;
      const sc = matchScore(`${msg.from || ''} ${msg.to || ''} ${msg.subject || ''} ${msg.otp || ''}`, q);
      if (!sc) continue;
      out.push({ kind: 'mail', msg, score: (q ? sc : 0.25) + (msg.otp ? 0.5 : 0) });
    }
    if (scope === 'all') for (const act of actions) {
      const sc = matchScore(`${act.label} ${act.keys || ''}`, q);
      if (sc) out.push({ kind: 'act', act, score: (q ? sc : 0.2) });
    }
    out.sort((x, y) => y.score - x.score);
    return out.slice(0, 40);
  }

  const SEC_LABELS = { acc: '🔐 2FA কোড', login: '🔑 Vault লগইন', passkey: '🗝️ Passkey', mail: '✉️ Temp Mail', act: '⚡ অ্যাকশন' };

  function paint() {
    if (!items.length) { listEl.innerHTML = '<div class="pal-empty">কিছু পাওয়া যায়নি</div>'; return; }
    let lastKind = '';
    listEl.innerHTML = items.map((it, i) => {
      const head = it.kind !== lastKind ? `<div class="pal-sec">${SEC_LABELS[it.kind] || 'ফলাফল'}</div>` : '';
      lastKind = it.kind;
      if (it.kind === 'acc') {
        const t = it.a.issuer || it.a.name || '?';
        return `${head}<div class="pal-row ${i === sel ? 'on' : ''}" data-i="${i}" role="option">
          <span class="pal-av" style="background:${brandBackground(t)}">${esc(t[0].toUpperCase())}</span>
          <span class="pal-txt"><b>${esc(t)}</b><small>${esc(it.a.issuer ? it.a.name : '')}</small></span>
          ${it.site ? '<span class="tag site-tag">এই সাইট</span>' : ''}<span class="pal-hint">2FA কপি</span></div>`;
      }
      if (it.kind === 'login') {
        const t = it.l.name || it.l.url || 'Login';
        return `${head}<div class="pal-row ${i === sel ? 'on' : ''}" data-i="${i}" role="option">
          <span class="pal-av" style="background:${brandBackground(t)}">${esc(t[0].toUpperCase())}</span>
          <span class="pal-txt"><b>${esc(t)}</b><small>${esc(it.l.user || it.l.url || '')}</small></span>
          ${it.site ? '<span class="tag site-tag">এই সাইট</span>' : ''}<span class="pal-hint">পাস কপি</span></div>`;
      }
      if (it.kind === 'passkey') {
        const t = it.pk.rpName || it.pk.rpId || 'Passkey';
        return `${head}<div class="pal-row ${i === sel ? 'on' : ''}" data-i="${i}" role="option">
          <span class="pal-av" style="background:${brandBackground(t)}">🗝</span>
          <span class="pal-txt"><b>${esc(t)}</b><small>${esc(it.pk.userName || it.pk.rpId || '')}</small></span>
          <span class="pal-hint">খুলুন</span></div>`;
      }
      if (it.kind === 'mail') {
        return `${head}<div class="pal-row ${i === sel ? 'on' : ''}" data-i="${i}" role="option">
          <span class="pal-ico">${ic('mail')}</span>
          <span class="pal-txt"><b>${esc(it.msg.subject || it.msg.from || 'মেইল')}</b><small>${esc(it.msg.to || it.msg.from || '')}</small></span>
          ${it.msg.otp ? `<span class="tag site-tag">${esc(it.msg.otp)}</span>` : '<span class="pal-hint">মেইল</span>'}</div>`;
      }
      return `${head}<div class="pal-row ${i === sel ? 'on' : ''}" data-i="${i}" role="option">
        <span class="pal-ico">${ic(it.act.icon || 'sparkle')}</span><span class="pal-txt"><b>${esc(it.act.label)}</b>${it.act.sub ? `<small>${esc(it.act.sub)}</small>` : ''}</span></div>`;
    }).join('');
    listEl.querySelector('.pal-row.on')?.scrollIntoView({ block: 'nearest' });
  }

  async function run(it, shift) {
    if (!it) return;
    if (it.kind === 'act') { m.close(); setTimeout(() => it.act.run(), 30); return; }
    if (it.kind === 'login') {
      m.close();
      if (shift && it.l.id && chrome.runtime?.sendMessage) {
        chrome.runtime.sendMessage({ t: 'launch_and_autologin', id: it.l.id }).catch(() => {});
        return toast(`🚀 ${it.l.name || 'সাইট'} খোলা হচ্ছে…`);
      }
      if (it.l.pass) {
        await copyText(it.l.pass, true);
        return toast(`🔑 ${it.l.name || 'Vault'}: পাসওয়ার্ড কপি হয়েছে ✓`);
      }
      if (it.l.user) { await copyText(it.l.user); return toast('ইউজারনেম কপি হয়েছে ✓'); }
      return;
    }
    if (it.kind === 'passkey') {
      m.close();
      if (it.pk.rpId && chrome.tabs?.create) chrome.tabs.create({ url: 'https://' + it.pk.rpId });
      else if (it.pk.userName) { await copyText(it.pk.userName); toast('Passkey ইউজারনেম কপি হয়েছে ✓'); }
      return;
    }
    if (it.kind === 'mail') {
      m.close();
      if (it.msg.otp) {
        await copyText(it.msg.otp);
        if (shift) {
          try { toast((await autofillOtpInActiveTab(it.msg.otp)) ? `⚡ OTP ${it.msg.otp} ট্যাবে বসেছে!` : `✓ OTP ${it.msg.otp} কপি হয়েছে!`); }
          catch { toast(`✓ OTP ${it.msg.otp} কপি হয়েছে!`); }
        } else {
          toast(`✓ মেইল OTP ${it.msg.otp} কপি হয়েছে!`);
        }
      } else {
        const mailAct = actions.find((a) => /Temp Mail/i.test(a.label));
        mailAct?.run?.();
      }
      return;
    }
    try {
      const code = await generateCode(it.a, Date.now());
      await copyText(code, true);
      m.close();
      if (shift) {
        try { toast((await autofillOtpInActiveTab(code)) ? 'কোড ট্যাবে বসেছে ⚡' : 'ফিল্ড মেলেনি — কোড কপি হয়েছে ✓'); }
        catch { toast('কোড কপি হয়েছে ✓'); }
      } else toast(`${it.a.issuer || it.a.name}: কোড কপি হয়েছে ✓`);
    } catch { toast('কোড তৈরি করা যায়নি'); }
  }

  const refresh = () => { items = build(input.value.trim()); sel = 0; paint(); };
  input.oninput = refresh;
  input.onkeydown = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); sel = Math.min(items.length - 1, sel + 1); paint(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(0, sel - 1); paint(); }
    else if (e.key === 'Enter') { e.preventDefault(); run(items[sel], e.shiftKey); }
  };
  listEl.onclick = (e) => { const r = e.target.closest('[data-i]'); if (r) run(items[+r.dataset.i], e.shiftKey); };
  refresh();
  setTimeout(() => input.focus(), 30);
}
