const LABELS={fullName:'Applicant name',dateOfBirth:'Date of birth (DD/MM/YYYY)',sex:'Gender',religion:'Religion',maritalStatus:'Marital status',bloodGroup:'Blood group',quota:'Quota (select only if applicable)',height:'Height',weight:'Weight (kg)',chest:'Chest measurement',nationality:'Nationality',nid:'National ID',birthRegistration:'Birth registration number',mobile:'Applicant mobile',email:'Email',holding:'Holding / house no.',village:'Village / road',post:'Post office',postalCode:'Post code',district:'District',upazila:'Thana / Upazila',union:'Union',ward:'Ward',presentAddress:'Present address',permanentAddress:'Permanent address',fatherName:"Father's name",fatherMobile:"Father's mobile",fatherOccupation:"Father's occupation",fatherNid:"Father's NID",fatherDob:"Father's date of birth",motherName:"Mother's name",motherMobile:"Mother's mobile",motherOccupation:"Mother's occupation",motherNid:"Mother's NID",motherDob:"Mother's date of birth",jscGpa:'JSC GPA',jscYear:'JSC year',jscRoll:'JSC roll',jscRegistration:'JSC registration',jscInstitution:'JSC institution',jscBoard:'JSC board',sscGpa:'SSC GPA',sscYear:'SSC year',sscRoll:'SSC roll',sscRegistration:'SSC registration',sscInstitution:'SSC institution',sscBoard:'SSC board',sscGroup:'SSC group',hscGpa:'HSC GPA',hscYear:'HSC year',hscRoll:'HSC roll',hscRegistration:'HSC registration',hscInstitution:'HSC institution',hscBoard:'HSC board',hscGroup:'HSC group',college:'College',honoursSubject:'Honours subject',honoursSession:'Honours session',honoursRoll:'Honours roll',honoursRegistration:'Honours registration',honoursStatus:'Honours status',birthRegDate:'Birth registration date',birthIssuanceDate:'Birth certificate issuance date',birthInWords:'Date of birth in words',birthIssuingOffice:'Birth issuing office',passportStatus:'Passport status (Yes/No)',passportNumber:'Passport number',departmentalStatus:'Departmental status',computerSkills:'Computer / Office skills',typingSpeed20BothLanguages:'Typing speed (20 WPM EN/BN)'};
const S = globalThis.SafiShared;
const GROUPS = [
  ['personal', 'Personal', ['fullName', 'dateOfBirth', 'sex', 'religion', 'maritalStatus', 'bloodGroup', 'nationality', 'quota', 'height', 'weight', 'chest']],
  ['identity', 'Identity and contact', ['nid', 'birthRegistration', 'birthRegDate', 'birthIssuanceDate', 'birthInWords', 'birthIssuingOffice', 'mobile', 'email', 'passportStatus', 'passportNumber', 'departmentalStatus']],
  ['address', 'Address', ['holding', 'village', 'post', 'postalCode', 'district', 'upazila', 'union', 'ward', 'presentAddress', 'permanentAddress']],
  ['parents', 'Parents', ['fatherName', 'fatherMobile', 'fatherOccupation', 'fatherNid', 'fatherDob', 'motherName', 'motherMobile', 'motherOccupation', 'motherNid', 'motherDob']],
  ['education', 'Education', ['jscGpa', 'jscYear', 'jscRoll', 'jscRegistration', 'jscInstitution', 'jscBoard', 'sscGpa', 'sscYear', 'sscRoll', 'sscRegistration', 'sscInstitution', 'sscBoard', 'sscGroup', 'hscGpa', 'hscYear', 'hscRoll', 'hscRegistration', 'hscInstitution', 'hscBoard', 'hscGroup', 'college', 'honoursSubject', 'honoursSession', 'honoursRoll', 'honoursRegistration', 'honoursStatus', 'computerSkills', 'typingSpeed20BothLanguages']]
];
const send = message => new Promise(resolve => chrome.runtime.sendMessage(message, response => resolve(chrome.runtime.lastError ? { ok: false, error: chrome.runtime.lastError.message } : response || { ok: false, error: 'No response from extension.' })));
const $ = id => document.getElementById(id);
const esc = value => String(value ?? '').replace(/[&<>"']/g, x => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[x]));
let profile = {}, history = [], dirty = false, issues = [];
const filled = pair => Boolean(String(pair?.en || '').trim() || String(pair?.bn || '').trim());

function computeIssues() { issues = S.validateProfile(profile); }
const issuesFor = key => issues.filter(i => i.key === key);

function updateStats() {
  const pairs = Object.values(profile);
  $('total').textContent = Object.keys(LABELS).length;
  $('complete').textContent = pairs.filter(filled).length;
  $('enCount').textContent = pairs.filter(p => String(p?.en || '').trim()).length;
  $('bnCount').textContent = pairs.filter(p => String(p?.bn || '').trim()).length;
  $('warnCount').textContent = issues.length;
}
function renderNav() {
  $('nav').innerHTML = GROUPS.map(([id, title, keys]) => {
    const done = keys.filter(k => filled(profile[k])).length, pct = Math.round(done / keys.length * 100);
    return `<a href="#sec-${id}" data-nav="${id}"><span>${title}</span><span class="meter"><i style="width:${pct}%"></i></span><small>${done} of ${keys.length} filled</small></a>`;
  }).join('') + '<a href="#sec-history"><span>Saved versions</span><small>' + history.length + ' kept</small></a>';
}
function renderIssues() {
  const list = [...issues].sort((a, b) => (a.level === b.level ? 0 : a.level === 'error' ? -1 : 1));
  $('issues').innerHTML = list.length ? list.slice(0, 12).map(i => `<div class="issue ${i.level}" data-jump="${esc(i.key)}" data-lang="${i.lang}" tabindex="0" role="button"><b>${esc(LABELS[i.key] || i.key)}</b><span>${esc(i.reason)}${i.level === 'error' ? '. Autofill skips this value until it is fixed.' : ''}</span></div>`).join('') + (list.length > 12 ? `<p class="hint">${list.length - 12} more checks not shown.</p>` : '') : '';
}
function flagHtml(key) {
  return issuesFor(key).map(i => `<span class="flag ${i.level}">${i.lang === 'bn' ? 'বাংলা: ' : ''}${esc(i.reason)}</span>`).join('');
}
function matchesView(key, view) {
  const pair = profile[key] || {};
  if (view === 'attention') return issuesFor(key).length > 0;
  if (view === 'missing-en') return !String(pair.en || '').trim();
  if (view === 'missing-bn') return !String(pair.bn || '').trim();
  return true;
}
function render() {
  const query = $('search').value.trim().toLowerCase(), view = $('view').value;
  let html = '';
  for (const [id, title, keys] of GROUPS) {
    const cards = keys.filter(key => `${LABELS[key]} ${key}`.toLowerCase().includes(query) && matchesView(key, view)).map(key => {
      const pair = profile[key] || { en: '', bn: '' }, label = LABELS[key] || key, level = issuesFor(key).some(i => i.level === 'error') ? 'flag-error' : issuesFor(key).length ? 'flag-warn' : '';
      const ageHint = key === 'dateOfBirth' ? `<span class="hint" data-age>${S.ageFromDob(pair.en) ? `Age today: ${S.ageFromDob(pair.en)} (calculated, filled into Age fields)` : ''}</span>` : '';
      return `<section class="field ${level}" data-card="${key}"><b>${esc(label)}</b><div class="values">
        <label><span>English</span><input data-key="${key}" data-lang="en" aria-label="${esc(label)} English" value="${esc(pair.en)}" placeholder="English" autocomplete="off"></label>
        <label><span>বাংলা</span><input data-key="${key}" data-lang="bn" aria-label="${esc(label)} বাংলা" value="${esc(pair.bn)}" placeholder="বাংলা" autocomplete="off"></label></div>
        <div data-flags>${flagHtml(key)}</div>${ageHint}
        <div class="field-actions"><small data-state>${pair.en && pair.bn ? 'Both languages saved' : pair.en ? 'English only' : pair.bn ? 'বাংলা only' : 'Empty'}</small>
        <button type="button" class="btn small" data-copy="${key}" data-lang="en">Copy English</button><button type="button" class="btn small" data-copy="${key}" data-lang="bn">Copy বাংলা</button>
        ${S.NUMERIC_PAIR_KEYS.has(key) ? `<button type="button" class="btn small" data-digits="${key}" title="Write the English number with বাংলা digits">বাংলা digits</button>` : ''}</div></section>`;
    }).join('');
    if (cards) html += `<section class="section" id="sec-${id}"><h2>${title}</h2><div class="fields">${cards}</div></section>`;
  }
  $('fields').innerHTML = html || '<p class="hint">No fields match this search or view.</p>';
  updateAll(false);
}
function refreshCard(key) {
  const card = document.querySelector(`[data-card="${CSS.escape(key)}"]`);
  if (!card) return;
  const pair = profile[key] || {};
  const iss = issuesFor(key);
  card.querySelector('[data-flags]').innerHTML = flagHtml(key);
  card.className = 'field ' + (iss.some(i => i.level === 'error') ? 'flag-error' : iss.length ? 'flag-warn' : '');
  card.querySelector('[data-state]').textContent = pair.en && pair.bn ? 'Both languages saved' : pair.en ? 'English only' : pair.bn ? 'বাংলা only' : 'Empty';
  const age = card.querySelector('[data-age]'); if (age) age.textContent = S.ageFromDob(pair.en) ? `Age today: ${S.ageFromDob(pair.en)} (calculated, filled into Age fields)` : '';
}
// Cheap refresh used while typing: updates only the edited card + throttled sidebar/issues
let navIssueTimer = null;
function updateAll(refreshCards = true, onlyKey = '') {
  if (refreshCards) {
    if (onlyKey) refreshCard(onlyKey);
    else for (const card of document.querySelectorAll('[data-card]')) refreshCard(card.dataset.card);
  }
  if (!onlyKey) { computeIssues(); updateStats(); renderNav(); renderIssues(); return; }
  clearTimeout(navIssueTimer);
  navIssueTimer = setTimeout(() => { computeIssues(); updateStats(); renderNav(); renderIssues(); }, 180);
}
function markDirty() { dirty = true; $('status').textContent = 'Unsaved changes. Select Save changes (Ctrl+S) to keep them.'; }

$('fields').addEventListener('input', event => {
  const input = event.target; if (!input.dataset.key) return;
  const key = input.dataset.key;
  profile[key] ??= { en: '', bn: '' };
  profile[key][input.dataset.lang] = input.value;
  markDirty(); updateAll(true, key);
});
$('fields').addEventListener('click', async event => {
  const copy = event.target.closest('[data-copy]'), digits = event.target.closest('[data-digits]');
  if (copy) {
    const key = copy.dataset.copy, lang = copy.dataset.lang, value = String(profile[key]?.[lang] || '');
    if (!value) { $('status').textContent = `No ${lang === 'en' ? 'English' : 'বাংলা'} value to copy for ${LABELS[key]}.`; return; }
    try { await navigator.clipboard.writeText(value); $('status').textContent = `${LABELS[key]} (${lang === 'en' ? 'English' : 'বাংলা'}) copied.`; } catch { $('status').textContent = 'Clipboard access was blocked. Select and copy manually.'; }
  }
  if (digits) {
    const key = digits.dataset.digits, en = String(profile[key]?.en || '');
    if (!en) { $('status').textContent = 'Enter the English value first.'; return; }
    profile[key].bn = S.toBn(en);
    const bnInp = document.querySelector(`[data-key="${CSS.escape(key)}"][data-lang="bn"]`);
    if (bnInp) bnInp.value = profile[key].bn;
    markDirty(); updateAll(true, key);
  }
});
$('issues').addEventListener('click', event => jump(event.target.closest('[data-jump]')));
$('issues').addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); jump(event.target.closest('[data-jump]')); } });
function jump(node) {
  if (!node) return;
  $('search').value = ''; $('view').value = 'all'; render();
  const input = document.querySelector(`[data-key="${node.dataset.jump}"][data-lang="${node.dataset.lang || 'en'}"]`);
  input?.scrollIntoView({ block: 'center', behavior: 'smooth' }); input?.focus();
}
$('search').oninput = render; $('view').onchange = render;

$('syncDigits').onclick = () => {
  let changed = 0;
  for (const key of S.NUMERIC_PAIR_KEYS) {
    const en = String(profile[key]?.en || '').trim(); if (!en) continue;
    const bn = S.toBn(en); if (profile[key].bn !== bn) { profile[key].bn = bn; changed++; }
  }
  if (!changed) { $('status').textContent = 'বাংলা digits already match the English numbers.'; return; }
  markDirty(); render(); $('status').textContent = `${changed} বাংলা value${changed === 1 ? '' : 's'} updated from the English numbers. Save to keep them.`;
};
async function save() {
  const errors = issues.filter(i => i.level === 'error').length;
  if (errors && !confirm(`${errors} saved value${errors === 1 ? ' looks' : 's look'} wrong. Autofill will skip ${errors === 1 ? 'it' : 'them'} until fixed. Save anyway?`)) return;
  const result = await send({ type: 'SAVE_PROFILE', profile });
  if (!result?.ok) { $('status').textContent = result?.error || 'Could not save.'; return; }
  dirty = false; $('status').textContent = 'Saved on this device. The previous version is in Saved versions.';
  await loadHistory();
}
$('save').onclick = save;
document.addEventListener('keydown', event => { if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') { event.preventDefault(); save(); } });

function downloadBackup() {
  const blob = new Blob([JSON.stringify({ format: 'safi-profile-backup', version: 1, exportedAt: new Date().toISOString(), profile }, null, 2)], { type: 'application/json' }), url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = `safi-profile-backup-${new Date().toISOString().slice(0, 10)}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  $('status').textContent = 'Backup exported. Keep the file private; it contains personal information.';
}
$('export').onclick = () => { if (dirty && !confirm('You have unsaved edits. Export the current on-screen values anyway?')) return; downloadBackup(); };
$('import').onclick = () => $('backupFile').click();
$('backupFile').onchange = async event => {
  const file = event.target.files?.[0]; if (!file) return;
  try {
    const parsed = JSON.parse(await file.text()), candidate = parsed?.profile || parsed;
    if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) throw new Error('This JSON does not contain a profile object.');
    if (!confirm('Import this profile? Your current profile is kept in Saved versions.')) return;
    const result = await send({ type: 'SAVE_PROFILE', profile: candidate });
    if (!result.ok) throw new Error(result.error || 'Could not import profile.');
    await load(); dirty = false;
    $('status').textContent = 'Backup imported and saved.';
    $('warning').textContent = 'Imported data may be old or incorrect. Verify names, phone numbers, identity numbers, addresses and education details before autofilling.';
  } catch (error) { $('status').textContent = `Import failed: ${error.message}`; }
  finally { event.target.value = ''; }
};

function renderHistory() {
  $('history').innerHTML = history.map((entry, index) => {
    const changed = Object.keys(entry.profile || {}).filter(k => JSON.stringify(entry.profile[k]) !== JSON.stringify(profile[k])).length;
    return `<div class="rowline"><span>${esc(new Date(entry.at).toLocaleString())} <small class="hint">${changed} field${changed === 1 ? '' : 's'} differ from what is on screen</small></span><button class="btn small" data-restore="${index}">Restore</button></div>`;
  }).join('') || '<p class="hint">No earlier versions yet.</p>';
  renderNav();
}
$('history').addEventListener('click', async event => {
  const b = event.target.closest('[data-restore]'); if (!b) return;
  if (!confirm('Restore this version? What is saved now is kept in Saved versions.' + (dirty ? ' Unsaved edits on screen will be lost.' : ''))) return;
  const result = await send({ type: 'RESTORE_PROFILE_VERSION', index: Number(b.dataset.restore) });
  if (!result.ok) { $('status').textContent = result.error || 'Could not restore.'; return; }
  await load(); dirty = false; $('status').textContent = 'Version restored.';
});
async function loadHistory() { const s = await send({ type: 'GET_STATE' }); if (s.ok) { history = s.profileHistory || []; renderHistory(); } }
async function load() {
  const result = await send({ type: 'GET_STATE' });
  if (!result.ok) { $('status').textContent = result.error || 'Could not load profile.'; return; }
  profile = result.profile || {}; history = result.profileHistory || [];
  render(); renderHistory();
}
window.addEventListener('beforeunload', event => { if (dirty) { event.preventDefault(); event.returnValue = ''; } });
load();
