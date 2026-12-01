// Photo & Signature vault: resize/compress to exact size, save once, reuse on every application form.
import { openModal, esc, toast, download } from './ui.js';
import { ic } from './icons.js';

const A = () => globalThis.APImg;
const KINDS = {
  photo: { title: 'পাসপোর্ট সাইজ ছবি', icon: 'camera', file: 'photo.jpg', presets: [[300, 300, 100, 'BD চাকরি ৩০০×৩০০ (≤100KB)'], [300, 300, 50, 'কঠোর ≤50KB']] },
  sign: { title: 'স্বাক্ষর', icon: 'pencil', file: 'signature.jpg', presets: [[300, 80, 60, 'BD চাকরি ৩০০×৮০ (≤60KB)'], [300, 80, 30, '≤30KB']] },
};
const kbOf = (b) => Math.max(1, Math.round(b / 1024));

// First-run helper kept as no-op so personal photos/signatures are never auto-seeded into another user's vault.
export async function seedDefaults() {
  return;
}

// Put the saved photo/signature into the file fields of the current tab.
export async function attachToActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || !/^https?:/i.test(tab.url || '')) return { ok: false, error: 'এই পেজে বসানো যাবে না' };
  try {
    await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, files: ['js/imgtool-core.js', 'js/upload-assist.js'] });
    const res = await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, func: () => (globalThis.__apAttachAll ? globalThis.__apAttachAll() : null) });
    const all = res.map((r) => r.result).filter(Boolean);
    if (all.some((r) => r.noDocs)) return { ok: false, error: 'আগে ছবি/সই সেভ করুন' };
    const attached = all.flatMap((r) => r.attached || []);
    return attached.length ? { ok: true, attached } : { ok: false, error: 'এই পেজে ছবি/সইয়ের ফাইল-ফিল্ড মেলেনি' };
  } catch (e) {
    return { ok: false, error: 'পেজে অ্যাক্সেস পাওয়া যায়নি — পেজ রিলোড করে আবার চাপুন' };
  }
}

export async function openDocsTool() {
  if (!A()) return toast('ইমেজ টুল লোড হয়নি');
  let docs = await A().store.get();
  const chip = (await new Promise((r) => chrome.storage.local.get('ap.uploadChip', (d) => r(d['ap.uploadChip'] !== false))));
  const m = openModal('<div id="dt"></div>');
  const root = m.el.querySelector('#dt');

  const card = (kind) => {
    const k = KINDS[kind], r = docs[kind], cfg = { ...A().DEFAULTS[kind], ...(r?.cfg || {}) };
    return `<section class="doc-card" data-kind="${kind}">
      <div class="doc-head"><span class="ico">${ic(k.icon)}</span><b>${k.title}</b>
        ${r?.out ? `<span class="status-pill">${r.out.w}×${r.out.h} · ${kbOf(r.out.bytes)} KB</span>` : '<span class="tag">সেভ নেই</span>'}</div>
      <div class="doc-body">
        <div class="doc-prev ${kind}">${r?.out ? `<img src="${r.out.dataUrl}" alt="">` : `<span>${ic('image')}</span>`}</div>
        <div class="doc-ctl">
          <div class="doc-size">
            <label>প্রস্থ<input type="number" min="20" max="4000" data-f="w" value="${cfg.w}"></label>
            <label>উচ্চতা<input type="number" min="20" max="4000" data-f="h" value="${cfg.h}"></label>
            <label>সর্বোচ্চ KB<input type="number" min="5" max="2048" data-f="kb" value="${cfg.kb}"></label>
          </div>
          <div style="display:flex;gap:4px;flex-wrap:wrap;margin-bottom:6px">
            ${(k.presets || []).map(([pw, ph, pkb, plbl]) => `<button type="button" class="chip" style="padding:3px 7px;font-size:10.5px" data-preset="${pw}x${ph}x${pkb}">${esc(plbl)}</button>`).join('')}
          </div>
          <div class="row" style="margin:0">
            <button class="btn sm primary" data-act="pick">${ic('upload', 'sm')} ${r?.out ? 'বদলান' : 'আপলোড'}</button>
            <button class="btn sm" data-act="refit" ${r?.orig ? '' : 'disabled'}>${ic('refresh', 'sm')} সাইজ প্রয়োগ</button>
            ${r?.out ? `<button class="btn sm" data-act="dl" title="কম্প্রেসড ফাইল নামান">${ic('download', 'sm')}</button>` : ''}
          </div>
        </div>
      </div>
      <input type="file" accept="image/*" class="hidden" data-file="${kind}">
    </section>`;
  };

  function paint() {
    root.innerHTML = `
      <h3>${ic('image')} ছবি ও স্বাক্ষর</h3>
      <p class="hint">একবার সেভ করুন। এরপর যেকোনো আবেদন ফর্মে ফাইল-ফিল্ডের পাশে <b>“সেভ করা ছবি বসান”</b> বাটন আসবে, বা অটো-ফিল ট্যাব থেকে এক ক্লিকে বসবে। ফর্মে সাইজ লেখা থাকলে (যেমন ৩০০×৩০০, ১০০KB) সেটা পড়ে নিজেই ঠিক সাইজ করে দেয়।</p>
      ${card('photo')}${card('sign')}
      <div class="switch"><span>${ic('boltFull', 'sm')} ফর্মে ছবি/সইয়ের বাটন দেখান</span><input type="checkbox" id="dtChip" ${chip ? 'checked' : ''}></div>
      <button class="btn block" id="dtApply">${ic('boltFull', 'sm')} বর্তমান পেজে এখনই বসান</button>`;
    root.querySelector('#dtChip').onchange = (e) => chrome.storage.local.set({ 'ap.uploadChip': e.target.checked });
    root.querySelector('#dtApply').onclick = async () => {
      const r = await attachToActiveTab();
      toast(r.ok ? `${r.attached.length}টি ফিল্ডে বসানো হয়েছে ✅` : r.error);
    };
    root.querySelectorAll('.doc-card').forEach((el) => {
      const kind = el.dataset.kind, file = el.querySelector('[data-file]');
      const cfgNow = () => Object.fromEntries([...el.querySelectorAll('[data-f]')].map((i) => [i.dataset.f, Number(i.value) || A().DEFAULTS[kind][i.dataset.f]]));
      el.querySelectorAll('[data-preset]').forEach((pb) => (pb.onclick = () => {
        const [pw, ph, pkb] = pb.dataset.preset.split('x').map(Number);
        el.querySelector('[data-f="w"]').value = pw;
        el.querySelector('[data-f="h"]').value = ph;
        el.querySelector('[data-f="kb"]').value = pkb;
        if (docs[kind]?.orig) el.querySelector('[data-act="refit"]').click();
        else toast(`প্রিসেট সেট: ${pw}×${ph}, ≤${pkb}KB`);
      }));
      el.querySelector('[data-act="pick"]').onclick = () => file.click();
      file.onchange = async () => {
        const f = file.files[0]; if (!f) return;
        try {
          const orig = await A().normalizeOriginal(f);
          const cfg = cfgNow();
          docs[kind] = { orig, cfg, out: await A().process(orig, kind, cfg), updatedAt: Date.now() };
          await A().store.set(docs); paint(); toast(`${KINDS[kind].title} সেভ হয়েছে ✅`);
        } catch (e) { toast(e.message || 'ছবি প্রসেস করা যায়নি'); }
      };
      el.querySelector('[data-act="refit"]').onclick = async () => {
        const r = docs[kind]; if (!r?.orig) return;
        try {
          const cfg = cfgNow();
          docs[kind] = { ...r, cfg, out: await A().process(r.orig, kind, cfg), updatedAt: Date.now() };
          await A().store.set(docs); paint(); toast(`${cfg.w}×${cfg.h}, ≤${cfg.kb}KB প্রয়োগ হয়েছে ✅`);
        } catch (e) { toast(e.message || 'প্রসেস করা যায়নি'); }
      };
      el.querySelector('[data-act="dl"]')?.addEventListener('click', () => {
        const b = A().dataUrlToBlob(docs[kind].out.dataUrl);
        const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = KINDS[kind].file;
        document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      });
    });
  }
  paint();
}
