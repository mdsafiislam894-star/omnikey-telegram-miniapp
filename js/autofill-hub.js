// Safi Application Assistant v38.0 — Unified Premium Auto-Fill Hub Tab (v4.7.0 UI Upgrade)
// Preserves 100% of Safi Auto-Fill engine: 1-click Auto Fill, Scan, Fill Verified, Readiness,
// Final Check, Undo, Track & Auto-run, Photo/Signature attach, Profile switcher, My Information (profile.html),
// Applications/Deadlines, Reminders & Full Backup.

import '../safi/shared.js';
import { esc, toast, confirmDialog, download } from './ui.js';
import { ic } from './icons.js';
import { openDocsTool, attachToActiveTab } from './docs-tool.js';
import { openProfiles, activeProfileName } from './profiles.js';
import { computeExactAge } from './smart-eligibility.js';

const S = globalThis.SafiShared;
const STATUSES = ['Planning', 'Application in progress', 'Submitted', 'Payment pending', 'Payment complete', 'Admit card available', 'Exam completed', 'Result published', 'Closed'];
const SETTING_LIST = [
  ['enabled', 'ইনলাইন ফিল্ড সাজেশন', 'enabled'],
  ['highlight', 'পেজে ফিল্ড আউটলাইন দেখান', 'setting'],
  ['guard', 'ফর্ম সাবমিটের আগে সতর্কতা', 'setting'],
  ['autoRescan', 'ফর্ম বদলালে অটো রিস্ক্যান', 'setting'],
  ['notify', 'ডেডলাইন নোটিফিকেশন', 'setting'],
  ['autoRun', 'ট্র্যাকড সাইটে অটো-ফিল', 'setting'],
  ['followUp', 'মাল্টি-স্টেপ ফর্মে চালিয়ে যান', 'setting'],
  ['learn', 'ম্যানুয়াল ফিল্ড মনে রাখুন', 'setting'],
  ['captureId', 'সাবমিটের পর Application ID সেভ', 'setting'],
];

const bgMsg = (message) => new Promise((resolve) => {
  if (!globalThis.chrome?.runtime?.sendMessage) return resolve({ ok: false, error: 'Chrome Extension API পাওয়া যায়নি' });
  chrome.runtime.sendMessage(message, (res) => {
    resolve(chrome.runtime.lastError ? { ok: false, error: chrome.runtime.lastError.message } : res || { ok: false, error: 'No response' });
  });
});

const getActiveTab = async () => (await chrome.tabs.query({ active: true, currentWindow: true }))[0];
const sendToTab = (id, type) => new Promise((resolve) => chrome.tabs.sendMessage(id, { type }, (res) => resolve(chrome.runtime.lastError ? null : res)));
const injectSafi = (tabId) => chrome.scripting.executeScript({ target: { tabId, allFrames: true }, files: ['safi/shared.js', 'safi/content.js'] });

const fmtDate = (iso) => {
  const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : 'সেট নেই';
};
const LABEL = (key) => (key === '__ignore__' ? 'Never fill' : String(key).replace(/([A-Z])/g, ' $1').replace(/^./, (x) => x.toUpperCase()));

export function createAutoFillController(container) {
  let subTab = 'assistant'; // assistant | apps | tools
  let safiState = null;
  let currentTab = null;
  let diag = null;
  let statusText = 'যেকোনো আবেদন পেজ খুলে এক ক্লিকে Auto Fill চাপুন।';
  let active = false;
  let profileName = 'ব্যক্তিগত';
  let ageCutoffDate = new Date().toISOString().slice(0, 10);

  async function pageCall(type) {
    const tab = await getActiveTab();
    if (!tab?.id) { statusText = 'কোনো অ্যাক্টিভ পেজ নেই।'; render(); return null; }
    let res = await sendToTab(tab.id, type);
    if (!res && /^https?:/i.test(tab.url || '')) {
      try { await injectSafi(tab.id); res = await sendToTab(tab.id, type); } catch {}
    }
    if (!res) {
      statusText = 'এই পেজে স্ক্যান করা যায়নি (পেজ রিলোড করে চেষ্টা করুন; chrome:// পেজে কাজ করে না)।';
      render();
      return null;
    }
    if (res.ok === false) { statusText = res.error || 'পেজ অ্যাসিস্ট করা যায়নি।'; render(); return null; }
    return res;
  }

  async function runPage(type, loadingLabel) {
    statusText = loadingLabel;
    container.classList.add('is-busy');
    render();
    const r = await pageCall(type).finally(() => container.classList.remove('is-busy'));
    if (!r) return null;
    if (r.summary && r.readiness) diag = r;
    const s = r.summary;
    if (type === 'FINAL_CHECK') {
      statusText = r.issues ? `ফাইনাল চেকে ${r.issues}টি বিষয় নজরে এসেছে — পেজের প্যানেল দেখুন।` : 'ফাইনাল চেক পাস। সাবমিটের আগে একবার চোখ বুলিয়ে নিন।';
    } else if (s) {
      statusText = `${s.filled || 0}টি ফিল হয়েছে, ${s.ready}টি রেডি, ${s.review}টি রিভিউ, ${s.missing}টি বাকি।`;
    } else {
      statusText = 'সম্পন্ন। সাবমিটের আগে যাচাই করুন।';
    }
    render();
    toast(statusText);
    return r;
  }

  async function refresh() {
    try { profileName = await activeProfileName(); } catch {}
    const st = await bgMsg({ type: 'GET_STATE' });
    if (st?.ok) safiState = st;
    try {
      currentTab = await getActiveTab();
      if (currentTab?.id && /^https?:/i.test(currentTab.url || '')) {
        const r = await sendToTab(currentTab.id, 'GET_DIAGNOSTICS');
        if (r?.ok) diag = r;
      }
    } catch {}
    if (active) render();
  }

  function renderAssistant() {
    const score = diag?.readiness?.score ?? '–';
    const s = diag?.summary;
    const host = (currentTab?.url && /^https?:/i.test(currentTab.url)) ? new URL(currentTab.url).hostname.replace(/^www\./, '') : '';
    const heroTitle = !s ? 'ফর্ম স্ক্যানের জন্য প্রস্তুত'
      : !s.total ? 'ফিল করার মতো ফিল্ড মেলেনি'
      : diag.readiness.requiredOpen ? `${diag.readiness.requiredOpen}টি আবশ্যক ফিল্ড খালি`
      : s.review ? `${s.review}টি ফিল্ডে আপনার সিদ্ধান্ত দরকার`
      : s.ready ? `${s.ready}টি ফিল্ড ফিলের জন্য রেডি` : 'সব নিরাপদ ফিল্ড ফিল হয়েছে ✓';

    const st = safiState || { enabled: true, settings: {} };

    return `
      <div class="af-top-strip">
        <div class="af-site-pill" title="${esc(host || 'কোনো ওয়েবপেজ খোলা নেই')}">
          <span class="af-dot ${host ? 'live' : ''}"></span>
          <span>${esc(host || 'আবেদন পেজ খুলুন')}</span>
        </div>
        <button class="af-prof-pill" id="afProfilesTop" title="প্রোফাইল বদলান">
          ${ic('swap', 'sm')} <span>${esc(profileName)}</span>
        </button>
      </div>

      <div class="af-hero af-hero-v47">
        <div class="af-ring" style="--p:${typeof score === 'number' ? score : 0}"><span>${score}${typeof score === 'number' ? '%' : ''}</span></div>
        <div class="info">
          <div class="issuer">${esc(heroTitle)}</div>
          ${s ? `
            <div class="af-chips">
              <span class="af-chip ok">${s.ready} রেডি</span>
              ${s.review ? `<span class="af-chip warn">${s.review} রিভিউ</span>` : ''}
              ${s.missing ? `<span class="af-chip bad">${s.missing} বাকি</span>` : ''}
              <span class="af-chip">${s.total} মোট</span>
            </div>` : `<div class="name">এক ক্লিকে ফর্মের সব তথ্য স্মার্টভাবে বসবে</div>`}
          ${diag?.adapter ? `<span class="tag" style="margin-top:5px;display:inline-block">${esc(diag.adapter)}</span>` : ''}
        </div>
      </div>

      <div class="af-cta-stack">
        <button class="btn af-primary af-main-cta block" id="afAutoFill">
          <span class="af-cta-l">${ic('boltFull', 'sm')} <b>Auto Fill</b> <small>এক ক্লিকে সব ফিল</small></span>
          <kbd class="af-kbd">Alt+Shift+A</kbd>
        </button>
        <button class="btn af-combo-btn block" id="afComboFill">
          ${ic('upload', 'sm')} <span>ফুল অটো: ফর্ম + ছবি ও স্বাক্ষর একসাথে</span>
        </button>
      </div>

      <div class="af-tiles">
        <button class="af-tile" id="afScan"><span class="af-tile-ic">${ic('scan', 'sm')}</span><b>Scan</b></button>
        <button class="af-tile" id="afFillReady"><span class="af-tile-ic ok">${ic('checkCircle', 'sm')}</span><b>Verified</b></button>
        <button class="af-tile" id="afDiag"><span class="af-tile-ic">${ic('chart', 'sm')}</span><b>Readiness</b></button>
        <button class="af-tile" id="afFinal"><span class="af-tile-ic ok">${ic('shieldCheck', 'sm')}</span><b>Final check</b></button>
        <button class="af-tile" id="afUndo"><span class="af-tile-ic warn">${ic('undo', 'sm')}</span><b>Undo fill</b></button>
        <button class="af-tile" id="afTrack"><span class="af-tile-ic">${ic('pin', 'sm')}</span><b>Track auto</b></button>
      </div>

      <div class="af-card af-docs">
        <div class="af-docs-head">
          <span class="ico">${ic('image')}</span>
          <div style="flex:1;min-width:0"><b>ছবি ও স্বাক্ষর ভল্ট</b><small>পেজের ফাইল আপলোড ফিল্ডে অটো-বসবে</small></div>
        </div>
        <div class="row" style="margin:8px 0 0">
          <button class="btn sm primary" id="afAttach">${ic('upload', 'sm')} পেজে বসান</button>
          <button class="btn sm" id="afDocs">${ic('pencil', 'sm')} ম্যানেজ</button>
        </div>
      </div>

      <div class="row" style="margin-bottom:8px">
        <button class="btn af-soft-btn" id="afProfile" style="margin-top:0">${ic('user', 'sm')} My Information</button>
        <button class="btn af-soft-btn" id="afProfiles" style="margin-top:0">${ic('swap', 'sm')} প্রোফাইল: ${esc(profileName)}</button>
      </div>

      <details class="glass-details">
        <summary>${ic('calendar', 'sm')} স্মার্ট বয়স ও যোগ্যতা ক্যালকুলেটর</summary>
        <div style="margin-top:8px">
          <div class="row" style="margin-bottom:6px">
            <input id="afAgeDob" placeholder="জন্মতারিখ (DD/MM/YYYY)" value="${esc(safiState?.profile?.dateOfBirth?.en || '')}">
            <input id="afAgeCutoff" type="date" value="${esc(ageCutoffDate)}" title="সার্কুলার তারিখ">
          </div>
          <div id="afAgeOut" class="hint" style="margin:0;line-height:1.5"></div>
        </div>
      </details>

      <div class="af-card">
        <div class="mini-label" style="margin-bottom:6px">অ্যাপ্লিকেশন লিংক খুলে স্ক্যান (ঐচ্ছিক)</div>
        <div class="row">
          <input id="afUrl" type="url" placeholder="https://example.gov.bd/apply">
          <button class="btn sm primary" id="afOpenUrl" style="flex:none">খুলুন</button>
        </div>
      </div>

      <details class="glass-details">
        <summary>${ic('gear')} অটো-ফিল স্মার্ট সেটিংস ও শর্টকাট</summary>
        <div style="margin-top:6px">
          ${SETTING_LIST.map(([key, label, kind]) => {
            const checked = kind === 'enabled' ? st.enabled !== false : st.settings?.[key] !== false;
            return `<div class="switch"><span>${esc(label)}</span><input type="checkbox" data-afset="${esc(key)}" data-afkind="${kind}" ${checked ? 'checked' : ''}></div>`;
          }).join('')}
        </div>
        <p class="hint" style="margin-top:8px;margin-bottom:0">শর্টকাট: <b>Alt+Shift+A</b> Auto Fill · <b>Alt+Shift+S</b> Scan · <b>Alt+Shift+Z</b> Undo</p>
      </details>

      <div class="af-status af-status-v47"><span class="af-st-dot"></span><span>${esc(statusText)}</span></div>`;
  }

  function renderApps() {
    const jobs = [...(safiState?.jobApplications || [])].sort((a, b) => {
      const ao = S.isOpenStatus(a.status), bo = S.isOpenStatus(b.status);
      if (ao !== bo) return ao ? -1 : 1;
      return (S.daysUntil(a.deadline) ?? 1e9) - (S.daysUntil(b.deadline) ?? 1e9);
    });
    const rems = safiState?.reminders || [];

    return `
      <div class="row">
        <button class="btn primary sm" id="afNewJob">+ নতুন অ্যাপ্লিকেশন</button>
        <button class="btn sm" id="afExportCsv">${ic('file', 'sm')} Export CSV</button>
      </div>

      <div id="afJobForm" class="af-card hidden">
        <input id="afJobId" type="hidden">
        <div class="field"><input id="afJobTitle" placeholder="পদের নাম / অ্যাপ্লিকেশন টাইটেল"></div>
        <div class="field"><input id="afJobOrg" placeholder="প্রতিষ্ঠান"></div>
        <div class="row" style="margin-bottom:8px">
          <input id="afJobDate" type="date">
          <select id="afJobStatus">${STATUSES.map((s) => `<option>${s}</option>`).join('')}</select>
        </div>
        <div class="row" style="margin-bottom:8px">
          <input id="afJobAppId" placeholder="App ID">
          <input id="afJobFee" placeholder="ফি">
        </div>
        <div class="field"><input id="afJobUrl" type="url" placeholder="অ্যাপ্লিকেশন URL (ঐচ্ছিক)"></div>
        <div class="row"><button class="btn sm" id="afCancelJob">বাতিল</button><button class="btn sm primary" id="afSaveJob">সেভ</button></div>
      </div>

      <div class="section-head"><span>ডেডলাইন ও অ্যাপ্লিকেশন (${jobs.length})</span></div>
      <div class="alias-list">
        ${jobs.length ? jobs.map((j) => {
          const open = S.isOpenStatus(j.status);
          const days = S.daysUntil(j.deadline);
          const lbl = open ? S.countdown(days) : j.status;
          return `
            <div class="af-card" data-jid="${esc(j.id)}">
              <div class="tm-msg-top">
                <b style="font-size:13px">${esc(j.title)}</b>
                <span class="tag">${esc(lbl)}</span>
              </div>
              <div class="name" style="margin:3px 0 6px">${esc(j.organization || '—')} • ডেডলাইন: ${esc(fmtDate(j.deadline))}${j.applicationId ? ' • ID: ' + esc(j.applicationId) : ''}</div>
              <div class="row">
                ${j.url ? `<button class="btn sm" data-jopen="${esc(j.url)}">খুলুন ${ic('arrowUpRight', 'sm')}</button>` : ''}
                <button class="btn sm danger" data-jdel="${esc(j.id)}">মুছুন</button>
              </div>
            </div>`;
        }).join('') : '<p class="hint" style="text-align:center;padding:12px 0">কোনো অ্যাপ্লিকেশন সেভ নেই।</p>'}
      </div>

      <div class="section-head"><span>রিমাইন্ডার (${rems.length})</span></div>
      <div class="af-card">
        <div class="row" style="margin-bottom:6px">
          <input id="afRemTitle" placeholder="রিমাইন্ডার (যেমন: এডমিট কার্ড)">
          <input id="afRemDate" type="date" style="flex:0.8">
        </div>
        <button class="btn sm primary block" id="afSaveRem" style="margin-top:0">রিমাইন্ডার সেভ</button>
      </div>
      <div class="alias-list">
        ${rems.map((r) => `
          <div class="alias-row">
            <div class="alias-info"><b>${esc(r.title)}</b><small>${esc(fmtDate(r.date))} • ${esc(S.countdown(S.daysUntil(r.date)))}</small></div>
            <button class="mini" data-rdel="${esc(r.id || r.createdAt)}">${ic('close', 'sm')}</button>
          </div>`).join('')}
      </div>`;
  }

  function renderTools() {
    const st = safiState || {};
    const history = st.profileHistory || [];
    const mappings = [];
    for (const [site, map] of Object.entries(st.formMappings || {})) {
      for (const [selector, key] of Object.entries(map || {})) mappings.push({ site, selector, key });
    }
    const tracked = st.trackedApps || [];

    return `
      <div class="section-head"><span>প্রোফাইল ব্যাকআপ ও রিস্টোর</span></div>
      <div class="row">
        <button class="btn sm primary" id="afExportAll">${ic('save', 'sm')} Full Export</button>
        <button class="btn sm" id="afImportAll">${ic('download', 'sm')} Import JSON</button>
      </div>
      <input type="file" id="afBackupFile" accept=".json,application/json" class="hidden">

      <div class="section-head"><span>ট্র্যাকড সাইট (${tracked.length})</span></div>
      <div class="alias-list">
        ${tracked.length ? tracked.map((a, i) => `
          <div class="alias-row">
            <div class="alias-info"><b>${esc(a.origin + a.path)}</b></div>
            <button class="mini" data-untrack="${i}">${ic('close', 'sm')}</button>
          </div>`).join('') : '<p class="hint" style="margin:2px 0">কোনো ট্র্যাকড সাইট নেই।</p>'}
      </div>

      <div class="section-head"><span>শেখা ফিল্ড ম্যাপিং (${mappings.length})</span></div>
      <div class="alias-list">
        ${mappings.length ? mappings.map((m, i) => `
          <div class="alias-row">
            <div class="alias-info"><b>${esc(LABEL(m.key))}</b><small>${esc(m.selector)} • ${esc(m.site)}</small></div>
            <button class="mini" data-forget="${i}">${ic('close', 'sm')}</button>
          </div>`).join('') : '<p class="hint" style="margin:2px 0">এখনো কোনো কাস্টম ম্যাপিং নেই।</p>'}
      </div>

      <div class="section-head"><span>প্রোফাইল হিস্ট্রি (${history.length})</span></div>
      <div class="alias-list">
        ${history.length ? history.map((h, i) => `
          <div class="alias-row">
            <div class="alias-info"><b>${esc(new Date(h.at).toLocaleString('bn-BD'))}</b></div>
            <button class="btn sm" data-hres="${i}">রিস্টোর</button>
          </div>`).join('') : '<p class="hint" style="margin:2px 0">হিস্ট্রি এখনো খালি।</p>'}
      </div>`;
  }

  function render() {
    const urgent = (safiState?.jobApplications || []).filter((j) =>
      S.isOpenStatus(j.status) && ['Planning', 'Application in progress', 'Payment pending'].includes(j.status) && (S.daysUntil(j.deadline) ?? 99) <= 3
    ).length;

    container.innerHTML = `
      <div class="subtabs">
        <button class="subtab ${subTab === 'assistant' ? 'active' : ''}" data-st="assistant">${ic('boltFull', 'sm')} অ্যাসিস্ট্যান্ট</button>
        <button class="subtab ${subTab === 'apps' ? 'active' : ''}" data-st="apps">${ic('calendar', 'sm')} ডেডলাইন${urgent ? ` (${urgent})` : ''}</button>
        <button class="subtab ${subTab === 'tools' ? 'active' : ''}" data-st="tools">${ic('toolbox', 'sm')} টুলস</button>
      </div>
      <div class="mail-body">
        ${subTab === 'assistant' ? renderAssistant() : subTab === 'apps' ? renderApps() : renderTools()}
      </div>`;

    container.querySelectorAll('[data-st]').forEach((b) => (b.onclick = () => { subTab = b.dataset.st; render(); }));

    if (subTab === 'assistant') {
      container.querySelector('#afAutoFill').onclick = () => runPage('AUTO_FILL', 'Auto Fill: ফিল্ড ডিটেক্ট ও ফিল হচ্ছে…');
      container.querySelector('#afComboFill').onclick = async () => {
        const r = await runPage('AUTO_FILL', 'ফুল অটো: ফর্ম + ছবি/সই বসানো হচ্ছে…');
        if (!r) return;
        const att = await attachToActiveTab();
        if (att.ok && att.attached?.length) {
          statusText = `${r.summary?.filled || 0}টি ফিল্ড ও ${att.attached.length}টি ছবি/সই একসাথে বসেছে ✅`;
          render();
          toast(statusText);
        }
      };
      container.querySelector('#afScan').onclick = () => runPage('FULL_SCAN', 'ফর্ম স্ক্যান হচ্ছে…');
      container.querySelector('#afFillReady').onclick = () => runPage('FILL_READY', 'ভেরিফায়েড ফিল্ড ফিল হচ্ছে…');
      container.querySelector('#afFinal').onclick = () => runPage('FINAL_CHECK', 'ফাইনাল চেক চলছে…');
      container.querySelector('#afDiag').onclick = () => runPage('GET_DIAGNOSTICS', 'রেডিনেস চেক হচ্ছে…');
      container.querySelector('#afUndo').onclick = async () => {
        const tab = await getActiveTab();
        if (!tab?.id) return;
        const r = await sendToTab(tab.id, 'UNDO_LAST_FILL');
        statusText = r?.ok ? `Undo সম্পন্ন: ${r.restored}টি ফিল্ড আগের অবস্থায় ফিরেছে।` : (r?.error || 'Undo করার মতো কিছু নেই।');
        render();
        toast(statusText);
      };
      container.querySelector('#afAttach').onclick = async () => {
        const r = await attachToActiveTab();
        statusText = r.ok ? `${r.attached.length}টি ফাইল-ফিল্ডে ছবি/সই বসানো হয়েছে।` : r.error;
        render(); toast(r.ok ? 'ছবি/সই বসানো হয়েছে ✅' : r.error);
      };
      container.querySelector('#afDocs').onclick = () => openDocsTool();
      const openProf = () => openProfiles(async () => { profileName = await activeProfileName(); refresh(); });
      container.querySelector('#afProfiles').onclick = openProf;
      container.querySelector('#afProfilesTop').onclick = openProf;
      container.querySelector('#afProfile').onclick = () => chrome.tabs.create({ url: chrome.runtime.getURL('safi/profile.html') });

      const dobEl = container.querySelector('#afAgeDob');
      const cutEl = container.querySelector('#afAgeCutoff');
      const ageOut = container.querySelector('#afAgeOut');
      const updateAgeCalc = () => {
        if (!dobEl || !cutEl || !ageOut) return;
        ageCutoffDate = cutEl.value || ageCutoffDate;
        const dobVal = dobEl.value.trim();
        if (!dobVal) {
          ageOut.textContent = 'বয়স হিসাব করতে প্রোফাইলে বা এখানে জন্মতারিখ (DD/MM/YYYY) দিন।';
          return;
        }
        const r = computeExactAge(dobVal, ageCutoffDate);
        if (!r.valid) { ageOut.textContent = r.error; return; }
        ageOut.innerHTML = `বয়স: <b>${esc(r.formattedBn)}</b><br>সাধারণ (১৮–৩০): <b>${r.eligible18to30 ? 'যোগ্য ✓' : 'সীমার বাইরে ✕'}</b> · কোটা/৩২ (১৮–৩২): <b>${r.eligible18to32 ? 'যোগ্য ✓' : 'সীমার বাইরে ✕'}</b>`;
      };
      if (dobEl && cutEl) {
        dobEl.oninput = updateAgeCalc;
        cutEl.onchange = updateAgeCalc;
        updateAgeCalc();
      }
      container.querySelector('#afTrack').onclick = () => {
        if (!currentTab?.url || !/^https?:/i.test(currentTab.url)) return toast('আগে আবেদন পেজটি খুলুন');
        const url = new URL(currentTab.url);
        chrome.permissions.request({ origins: [`${url.origin}/*`] }, async (granted) => {
          const res = await bgMsg({ type: 'TRACK_CURRENT', url: currentTab.url });
          toast(res.ok ? (granted && res.autoRun ? `ট্র্যাক চালু ✅ (${url.hostname})` : 'ট্র্যাক সেভ হয়েছে') : res.error);
          refresh();
        });
      };
      container.querySelector('#afOpenUrl').onclick = () => {
        const raw = container.querySelector('#afUrl').value.trim();
        if (!raw) return toast('সঠিক লিংক দিন');
        let parsed; try { parsed = new URL(raw); } catch { return toast('লিংকটি সঠিক নয়'); }
        chrome.permissions.request({ origins: [`${parsed.origin}/*`] }, async (granted) => {
          if (!granted) return toast('সাইট অ্যাক্সেস দেওয়া হয়নি');
          const r = await bgMsg({ type: 'OPEN_AND_SCAN', url: parsed.href });
          toast(r.ok ? 'লিংক খোলা হয়েছে — লোড হলেই স্ক্যান হবে' : r.error);
        });
      };
      container.querySelectorAll('[data-afset]').forEach((cb) => (cb.onchange = async () => {
        const key = cb.dataset.afset;
        if (cb.dataset.afkind === 'enabled') {
          await bgMsg({ type: 'SET_ENABLED', enabled: cb.checked });
          const tab = await getActiveTab(); if (tab?.id) await sendToTab(tab.id, 'SET_ENABLED');
        } else {
          await bgMsg({ type: 'SET_SETTINGS', settings: { [key]: cb.checked } });
          const tab = await getActiveTab(); if (tab?.id) await sendToTab(tab.id, 'SETTINGS_CHANGED');
        }
        toast('সেটিংস সেভ হয়েছে ✓');
        refresh();
      }));
    } else if (subTab === 'apps') {
      const form = container.querySelector('#afJobForm');
      container.querySelector('#afNewJob').onclick = () => form.classList.toggle('hidden');
      container.querySelector('#afCancelJob').onclick = () => form.classList.add('hidden');
      container.querySelector('#afSaveJob').onclick = async () => {
        const item = {
          id: container.querySelector('#afJobId').value || undefined,
          title: container.querySelector('#afJobTitle').value,
          organization: container.querySelector('#afJobOrg').value,
          deadline: container.querySelector('#afJobDate').value,
          status: container.querySelector('#afJobStatus').value,
          applicationId: container.querySelector('#afJobAppId').value,
          fee: container.querySelector('#afJobFee').value,
          url: container.querySelector('#afJobUrl').value,
        };
        const r = await bgMsg({ type: 'SAVE_JOB_APPLICATION', item });
        if (!r.ok) return toast(r.error);
        form.classList.add('hidden');
        toast('অ্যাপ্লিকেশন সেভ হয়েছে');
        refresh();
      };
      container.querySelector('#afExportCsv').onclick = () => {
        const rows = safiState?.jobApplications || [];
        if (!rows.length) return toast('এক্সপোর্ট করার মতো কিছু নেই');
        const cols = ['title', 'organization', 'deadline', 'status', 'applicationId', 'fee', 'payment', 'url', 'notes'];
        const cell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
        const csv = '\ufeff' + [cols.join(','), ...rows.map((r) => cols.map((c) => cell(r[c])).join(','))].join('\r\n');
        download(`safi-applications-${new Date().toISOString().slice(0, 10)}.csv`, csv, 'text/csv;charset=utf-8');
        toast('CSV ডাউনলোড হয়েছে');
      };
      container.querySelectorAll('[data-jopen]').forEach((b) => (b.onclick = () => {
        try {
          const u = new URL(b.dataset.jopen);
          if (u.protocol === 'https:' || u.protocol === 'http:') chrome.tabs.create({ url: u.href });
        } catch { toast('অবৈধ লিংক'); }
      }));
      container.querySelectorAll('[data-jdel]').forEach((b) => (b.onclick = async () => {
        if (!(await confirmDialog('মুছে ফেলবেন?', 'এই অ্যাপ্লিকেশন রেকর্ডটি মুছে যাবে।', 'মুছুন', true))) return;
        await bgMsg({ type: 'DELETE_JOB_APPLICATION', id: b.dataset.jdel });
        refresh();
      }));
      container.querySelector('#afSaveRem').onclick = async () => {
        const r = await bgMsg({ type: 'SAVE_REMINDER', title: container.querySelector('#afRemTitle').value, date: container.querySelector('#afRemDate').value });
        if (!r.ok) return toast(r.error);
        toast('রিমাইন্ডার সেভ হয়েছে');
        refresh();
      };
      container.querySelectorAll('[data-rdel]').forEach((b) => (b.onclick = async () => {
        await bgMsg({ type: 'DELETE_REMINDER', id: b.dataset.rdel });
        refresh();
      }));
    } else if (subTab === 'tools') {
      container.querySelector('#afExportAll').onclick = async () => {
        const s = await bgMsg({ type: 'GET_STATE' });
        if (!s.ok) return toast(s.error);
        const data = { format: 'safi-profile-backup', version: 2, exportedAt: new Date().toISOString(), profile: s.profile, jobApplications: s.jobApplications, reminders: s.reminders, formMappings: s.formMappings, trackedApps: s.trackedApps, settings: s.settings };
        download(`safi-profile-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(data, null, 2));
        toast('ফুল ব্যাকআপ ডাউনলোড হয়েছে');
      };
      const fileInp = container.querySelector('#afBackupFile');
      container.querySelector('#afImportAll').onclick = () => fileInp.click();
      fileInp.onchange = async (e) => {
        const f = e.target.files?.[0]; if (!f) return;
        try {
          const parsed = JSON.parse(await f.text());
          const full = parsed?.format === 'safi-profile-backup' && Number(parsed.version) >= 2;
          const r = await bgMsg(full ? { type: 'IMPORT_ALL', data: parsed } : { type: 'SAVE_PROFILE', profile: parsed?.profile || parsed });
          if (!r.ok) throw new Error(r.error);
          toast('ব্যাকআপ ইমপোর্ট সম্পন্ন');
          refresh();
        } catch (err) { toast('ইমপোর্ট ব্যর্থ: ' + err.message); }
        finally { fileInp.value = ''; }
      };
      container.querySelectorAll('[data-untrack]').forEach((b) => (b.onclick = async () => {
        const a = safiState.trackedApps[+b.dataset.untrack];
        await bgMsg({ type: 'UNTRACK', origin: a.origin, path: a.path });
        refresh();
      }));
      const mappings = [];
      for (const [site, map] of Object.entries(safiState?.formMappings || {})) for (const [selector, key] of Object.entries(map || {})) mappings.push({ site, selector, key });
      container.querySelectorAll('[data-forget]').forEach((b) => (b.onclick = async () => {
        const m = mappings[+b.dataset.forget];
        await bgMsg({ type: 'DELETE_FIELD_MAPPING', key: m.site, selector: m.selector });
        refresh();
      }));
      container.querySelectorAll('[data-hres]').forEach((b) => (b.onclick = async () => {
        if (!(await confirmDialog('প্রোফাইল রিস্টোর?', 'আগের ভার্সনটি ফিরিয়ে আনা হবে।', 'রিস্টোর'))) return;
        const r = await bgMsg({ type: 'RESTORE_PROFILE_VERSION', index: +b.dataset.hres });
        toast(r.ok ? 'প্রোফাইল রিস্টোর হয়েছে' : r.error);
        refresh();
      }));
    }
  }

  return {
    activate() { active = true; render(); refresh(); },
    deactivate() { active = false; },
  };
}
