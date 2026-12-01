// Ctrl+K command palette: accounts (copy / fill code), actions and tabs in one search box.
import { openModal, esc, toast, copyText } from './ui.js';
import { generateCode } from './otp.js';
import { autofillOtpInActiveTab } from './autofill.js';
import { siteScore } from './site.js';
import { brandBackground } from './site.js';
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
      <div class="pal-input">${ic('scan')}<input id="palQ" placeholder="অ্যাকাউন্ট, মেইল বা অ্যাকশন খুঁজুন…" autocomplete="off" spellcheck="false"><kbd>Esc</kbd></div>
      <div class="pal-list" id="palList" role="listbox"></div>
      <div class="pal-foot"><span><kbd>↑</kbd><kbd>↓</kbd> বাছুন</span><span><kbd>Enter</kbd> কপি / চালান</span><span><kbd>Shift</kbd>+<kbd>Enter</kbd> ট্যাবে ফিল</span></div>
    </div>`);
  m.el.closest('.overlay').classList.add('pal-overlay');
  const input = m.el.querySelector('#palQ'), listEl = m.el.querySelector('#palList');
  let items = [], sel = 0;

  function build(q) {
    const out = [];
    for (const a of ctx.vault.accounts) {
      const sc = matchScore(`${a.issuer} ${a.name} ${a.group}`, q);
      if (!sc) continue;
      const site = siteScore(a, host);
      out.push({ kind: 'acc', a, score: sc + site * 4 + (a.pinned ? 0.5 : 0), site });
    }
    for (const act of actions) {
      const sc = matchScore(`${act.label} ${act.keys || ''}`, q);
      if (sc) out.push({ kind: 'act', act, score: (q ? sc : 0.2) });
    }
    out.sort((x, y) => y.score - x.score);
    return out.slice(0, 40);
  }

  function paint() {
    if (!items.length) { listEl.innerHTML = '<div class="pal-empty">কিছু পাওয়া যায়নি</div>'; return; }
    let lastKind = '';
    listEl.innerHTML = items.map((it, i) => {
      const head = it.kind !== lastKind ? `<div class="pal-sec">${it.kind === 'acc' ? 'অ্যাকাউন্ট' : 'অ্যাকশন'}</div>` : '';
      lastKind = it.kind;
      if (it.kind === 'acc') {
        const t = it.a.issuer || it.a.name || '?';
        return `${head}<div class="pal-row ${i === sel ? 'on' : ''}" data-i="${i}" role="option">
          <span class="pal-av" style="background:${brandBackground(t)}">${esc(t[0].toUpperCase())}</span>
          <span class="pal-txt"><b>${esc(t)}</b><small>${esc(it.a.issuer ? it.a.name : '')}</small></span>
          ${it.site ? '<span class="tag site-tag">এই সাইট</span>' : ''}<span class="pal-hint">কোড কপি</span></div>`;
      }
      return `${head}<div class="pal-row ${i === sel ? 'on' : ''}" data-i="${i}" role="option">
        <span class="pal-ico">${ic(it.act.icon || 'sparkle')}</span><span class="pal-txt"><b>${esc(it.act.label)}</b>${it.act.sub ? `<small>${esc(it.act.sub)}</small>` : ''}</span></div>`;
    }).join('');
    listEl.querySelector('.pal-row.on')?.scrollIntoView({ block: 'nearest' });
  }

  async function run(it, fill) {
    if (!it) return;
    if (it.kind === 'act') { m.close(); setTimeout(() => it.act.run(), 30); return; }
    try {
      const code = await generateCode(it.a, Date.now());
      await copyText(code, true);
      m.close();
      if (fill) {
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
