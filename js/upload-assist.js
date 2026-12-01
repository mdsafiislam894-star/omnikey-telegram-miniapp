// AuthPro — Upload Assist (content script, separate from the Safi engine).
// Puts the saved passport photo / signature into the right <input type=file> on application forms.
// It reads the size hints printed next to the field (e.g. "300x300, max 100KB") and re-fits the saved original on the fly.
(() => {
  if (globalThis.__apUploadAssist || !globalThis.APImg || !globalThis.chrome?.storage?.local) return;
  globalThis.__apUploadAssist = true;
  const A = globalThis.APImg;
  const SIGN = /sign|সই|স্বাক্ষর|সাক্ষর|স্বাক্ষ/i;
  const PHOTO = /photo|picture|passport|portrait|avatar|selfie|headshot|ছবি|ফটো|পাসপোর্ট|image/i;
  const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim();

  // Text that belongs to THIS field only: its label/attributes, plus the nearest wrapper that holds no other file input.
  function directText(el) {
    const parts = [];
    try { el.labels && [...el.labels].forEach((l) => parts.push(l.innerText || l.textContent)); } catch {}
    ['aria-label', 'title', 'name', 'id', 'placeholder', 'data-label'].forEach((a) => parts.push(el.getAttribute(a)));
    const lb = el.getAttribute('aria-labelledby');
    if (lb) lb.split(/\s+/).forEach((id) => parts.push(document.getElementById(id)?.textContent));
    return norm(parts.join(' | '));
  }
  function wrapperText(el) {
    let p = el.parentElement, last = '';
    for (let i = 0; i < 4 && p; i++, p = p.parentElement) {
      if (p.querySelectorAll('input[type="file"]').length > 1) break;
      const t = norm(p.innerText || p.textContent);
      if (t.length > 320) break;
      last = t;
    }
    return last;
  }
  const contextText = (el) => norm(directText(el) + ' | ' + wrapperText(el));
  const acceptsImage = (el) => {
    const a = (el.getAttribute('accept') || '').toLowerCase();
    return !a || /image|jpe?g|png|\.jp|\.png/.test(a);
  };
  function classify(el, single) {
    if (el.disabled || !acceptsImage(el)) return null;
    const direct = directText(el), ctx = contextText(el);
    if (SIGN.test(direct)) return { kind: 'sign', ctx };
    if (PHOTO.test(direct)) return { kind: 'photo', ctx };
    if (SIGN.test(ctx)) return { kind: 'sign', ctx };
    if (PHOTO.test(ctx)) return { kind: 'photo', ctx };
    if (single && /image/i.test(el.getAttribute('accept') || '')) return { kind: 'photo', ctx, guess: true };
    return null;
  }
  const fileInputs = () => [...document.querySelectorAll('input[type="file"]')].filter((i) => !i.disabled);

  async function attach(el, kind, ctx) {
    const docs = await A.store.get();
    const rec = docs[kind];
    if (!rec?.out) return { ok: false, reason: 'no-saved' };
    const hints = A.hintsFromText(ctx || contextText(el));
    const cfg = { ...A.DEFAULTS[kind], ...(rec.cfg || {}) };
    let out = rec.out;
    const want = { w: hints.w ?? cfg.w, h: hints.h ?? cfg.h, kb: hints.kb ?? cfg.kb };
    if (want.w !== cfg.w || want.h !== cfg.h || want.kb !== cfg.kb) {
      if (rec.orig) out = await A.process(rec.orig, kind, want);
    }
    const blob = A.dataUrlToBlob(out.dataUrl);
    const file = new File([blob], kind === 'sign' ? 'signature.jpg' : 'photo.jpg', { type: 'image/jpeg', lastModified: Date.now() });
    const dt = new DataTransfer();
    dt.items.add(file);
    el.files = dt.files;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return { ok: true, kind, w: out.w, h: out.h, kb: Math.round(out.bytes / 1024) };
  }

  globalThis.__apAttachAll = async () => {
    const inputs = fileInputs();
    const docs = await A.store.get();
    if (!docs.photo?.out && !docs.sign?.out) return { ok: false, noDocs: true, attached: [], skipped: inputs.length };
    const attached = []; let skipped = 0;
    for (const el of inputs) {
      const c = classify(el, inputs.length === 1);
      if (!c) { skipped++; continue; }
      try { const r = await attach(el, c.kind, c.ctx); r.ok ? attached.push(r) : skipped++; } catch { skipped++; }
    }
    refreshChips();
    return { ok: true, attached, skipped };
  };

  // ---- small "attach saved photo" chip next to each recognised field (shadow DOM, easy to ignore) ----
  const chips = new WeakMap();
  // Chips stay OFF until the user presses Auto Fill (popup button or Alt+Shift+A) on this page.
  let enabled = true, hasDocs = false, armed = false;
  function makeChip(el, c) {
    const host = document.createElement('span');
    host.setAttribute('data-ap-chip', '1');
    host.style.cssText = 'all:initial;display:inline-block;margin:4px 6px;vertical-align:middle;position:relative;z-index:2147483000';
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>
      button{font:600 12px/1 system-ui,-apple-system,"Segoe UI","Noto Sans Bengali",sans-serif;color:#fff;border:0;cursor:pointer;
      padding:8px 12px;border-radius:999px;background:linear-gradient(135deg,#4f7cff,#22b8cf);box-shadow:0 6px 16px -6px rgba(37,99,235,.65),inset 0 1px 0 rgba(255,255,255,.35);
      display:inline-flex;gap:6px;align-items:center;transition:transform .15s,filter .15s}
      button:hover{transform:translateY(-1px);filter:brightness(1.08)} button.ok{background:linear-gradient(135deg,#10b981,#34d399)}
      svg{width:13px;height:13px;stroke:#fff;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}</style>
      <button type="button" title="AuthPro: সেভ করা ${c.kind === 'sign' ? 'স্বাক্ষর' : 'ছবি'} এই ফিল্ডে বসান"><svg viewBox="0 0 24 24"><path d="M12 16V5M7.5 9.5L12 5l4.5 4.5M5 19h14"/></svg><span>${c.kind === 'sign' ? 'সেভ করা সই বসান' : 'সেভ করা ছবি বসান'}</span></button>`;
    const btn = root.querySelector('button');
    btn.onclick = async (e) => {
      e.preventDefault(); e.stopPropagation();
      try {
        const r = await attach(el, c.kind, c.ctx);
        const sp = btn.querySelector('span');
        if (r.ok) { btn.classList.add('ok'); sp.textContent = `বসানো হয়েছে · ${r.w}×${r.h} · ${r.kb}KB`; }
        else sp.textContent = 'এক্সটেনশনে আগে ছবি/সই সেভ করুন';
      } catch { btn.querySelector('span').textContent = 'বসানো যায়নি'; }
    };
    return host;
  }
  function refreshChips() {
    const inputs = fileInputs();
    for (const el of inputs) {
      const existing = chips.get(el);
      if (!armed || !enabled || !hasDocs) { existing?.remove(); chips.delete(el); continue; }
      if (existing?.isConnected) continue;
      const c = classify(el, inputs.length === 1);
      if (!c || c.guess) continue;
      const host = makeChip(el, c);
      chips.set(el, host);
      const anchor = el.offsetParent ? el : (el.closest('label,div') || el);
      anchor.insertAdjacentElement(el.offsetParent ? 'afterend' : 'beforeend', host);
    }
  }
  const readCfg = () => chrome.storage.local.get(['ap.uploadChip', A.KEY], (d) => {
    enabled = d['ap.uploadChip'] !== false;
    const docs = d[A.KEY] || {};
    hasDocs = !!(docs.photo?.out || docs.sign?.out);
    refreshChips();
  });
  let t;
  const later = () => { clearTimeout(t); t = setTimeout(refreshChips, 400); };
  readCfg();
  chrome.storage.onChanged.addListener((ch) => { if (ch['ap.uploadChip'] || ch[A.KEY]) readCfg(); });
  new MutationObserver(later).observe(document.documentElement, { childList: true, subtree: true });
  // Turn on when Auto Fill is triggered. This listener never replies, so the Safi engine's response is untouched.
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg && msg.type === 'AUTO_FILL' && !armed) { armed = true; readCfg(); }
    return false;
  });
})();
