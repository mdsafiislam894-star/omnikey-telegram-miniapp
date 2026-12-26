// Extension Menu, Google Drive Sync (with Redirect URI helper), Backup/Restore, Security Settings.
import { openModal, esc, toast, confirmDialog, download, copyText, GOOGLE_G_SVG } from './ui.js';
import * as drive from './drive-ext.js';
import * as sync from './sync.js';
import { encryptJson, decryptJson } from './crypto.js';
import { mergeVaults, findDuplicateAccountPairs, applyDuplicateAccountMerge } from './store.js';
import { buildOtpauth } from './otp.js';
import { openGroupManager, openTrash, openMigrationExport } from './dialogs-manage.js';
import { buildUnifiedPayload, exportUnifiedBundleEnvelope, decryptUnifiedBundleEnvelope, restoreUnifiedBundle } from './unified-backup.js';
import { TEMP_MAIL_CONFIG } from './config.js';
import { ic } from './icons.js';

export async function openMenu(ctx) {
  const user = drive.getUser();
  const trashCount = (ctx.vault.trash || []).length;
  const pinnedCount = ctx.vault.accounts.filter((a) => a.pinned).length;
  const curHost = (ctx.getActiveHost?.() || '').toLowerCase().replace(/^www\./, '');
  let disabledHosts = [];
  try {
    const r = await chrome.storage?.local?.get?.('omDisabledHosts_v1');
    disabledHosts = Array.isArray(r?.omDisabledHosts_v1) ? r.omDisabledHosts_v1 : [];
  } catch {}
  const isHostOff = Boolean(curHost && disabledHosts.some((d) => curHost === d || curHost.endsWith('.' + d)));

  const m = openModal(`
    <h3>মেনু <span class="badge-count">v${esc(ctx.appVersion)} MAX</span></h3>
    <div class="stat-grid">
      <div class="stat-card"><b>${ctx.vault.accounts.length}</b><span>অ্যাকাউন্ট</span></div>
      <div class="stat-card"><b>${pinnedCount}</b><span>পিন করা</span></div>
      <div class="stat-card"><b>${user ? 'চালু' : 'বন্ধ'}</b><span>অটো-সিঙ্ক</span></div>
    </div>
    ${curHost ? `<button class="menu-item" data-a="toggleSite"><span class="ico">${ic('shieldCheck')}</span><span>${isHostOff ? `✅ এই সাইটে চালু করুন` : `🚫 এই সাইটে অটো-ফিল বন্ধ`}<small>${esc(curHost)}${isHostOff ? ' — বর্তমানে বন্ধ আছে' : ' — গেম/ভারী সাইটে স্পিড বাড়াতে বন্ধ করুন'}</small></span></button>` : ''}
    <button class="menu-item" data-a="appearance"><span class="ico">${ic('sparkle')}</span><span>অ্যাপিয়ারেন্স — থিম ও FX<small>১০টি কালার থিম, লাইট/ডার্ক ও অ্যানিমেশন টগল</small></span></button>
    <button class="menu-item" data-a="palette"><span class="ico">${ic('search')}</span><span>কমান্ড প্যালেট (Ctrl+K)<small>যেকোনো ফিচার বা অ্যাকাউন্ট দ্রুত খুঁজুন</small></span></button>
    <button class="menu-item" data-a="sidepanel"><span class="ico">${ic('panel')}</span><span>সাইড প্যানেলে খুলুন<small>যেকোনো ওয়েবসাইটের পাশে পিন করে রাখুন</small></span></button>
    <button class="menu-item" data-a="sync"><span class="ico">${ic('cloud')}</span><span>Google ব্যাকআপ ও সিঙ্ক<small>${user ? esc(user.email) : 'Continue with Google দিয়ে কানেক্ট করুন'}</small></span></button>
    <button class="menu-item" data-a="exportOmni"><span class="ico">${ic('save')}</span><span>এক ক্লিকে .omnikey পূর্ণ ব্যাকআপ<small>2FA + ভল্ট + Safi + মেইল + ডকস — সব ১ ফাইলে</small></span></button>
    <button class="menu-item" data-a="restore"><span class="ico">${ic('download')}</span><span>ব্যাকআপ ফাইল রিস্টোর (.omnikey / .json)<small>পিসি ও মোবাইল ডেটা ১ ক্লিকে রিস্টোর করুন</small></span></button>
    <button class="menu-item" data-a="dedup"><span class="ico">${ic('swap')}</span><span>ডুপ্লিকেট লগইন ও 2FA মার্জ<small>একই অ্যাকাউন্টের অতিরিক্ত কপি ১ ক্লিকে পরিষ্কার</small></span></button>
    <button class="menu-item" data-a="mfs"><span class="ico">${ic('key')}</span><span>MFS / পেমেন্ট কুইক-ফিল<small>bKash, Nagad, Rocket নম্বর দ্রুত বসান</small></span></button>
    <button class="menu-item" data-a="gaExport"><span class="ico">${ic('upload')}</span><span>Google Authenticator-এ এক্সপোর্ট<small>অন্য ফোনে নিতে Export QR তৈরি করুন</small></span></button>
    <button class="menu-item" data-a="reorder"><span class="ico">${ic('swap')}</span><span>অ্যাকাউন্ট সাজান (রিঅর্ডার)</span></button>
    <button class="menu-item" data-a="groups"><span class="ico">${ic('folder')}</span><span>গ্রুপ ম্যানেজ</span></button>
    <button class="menu-item" data-a="trash"><span class="ico">${ic('trash')}</span><span>রিসাইকেল বিন</span>${trashCount ? `<span class="badge-count">${trashCount}</span>` : ''}</button>
    <button class="menu-item" data-a="export"><span class="ico">${ic('save')}</span><span>শুধু 2FA ব্যাকআপ নামান (.json)</span></button>
    <button class="menu-item" data-a="plain"><span class="ico">${ic('file')}</span><span>otpauth লিংক এক্সপোর্ট</span></button>
    <button class="menu-item" data-a="allRec"><span class="ico">${ic('key')}</span><span>সব রিকভারি কোড ভল্ট<small>কোন অ্যাকাউন্টে কয়টি কোড বাকি এক নজরে</small></span></button>
    <button class="menu-item" data-a="passgen"><span class="ico">${ic('key')}</span><span>স্মার্ট পাসওয়ার্ড জেনারেটর<small>শক্তিশালী পাসওয়ার্ড তৈরি ও ১-ক্লিকে ফর্মে বসান</small></span></button>
    <button class="menu-item" data-a="audit"><span class="ico">${ic('shieldCheck')}</span><span>নিরাপত্তা অডিট<small>PIN, ব্যাকআপ, ডুপ্লিকেট — এক নজরে</small></span></button>
    <button class="menu-item" data-a="diag"><span class="ico">${ic('refresh')}</span><span>🩺 সিস্টেম ডায়াগনস্টিক ও অটো-রিপেয়ার<small>সার্ভার, বট, অ্যালার্ম ও সিঙ্ক হেলথ পরীক্ষা করুন</small></span></button>
    <button class="menu-item" data-a="docs"><span class="ico">${ic('image')}</span><span>ছবি ও স্বাক্ষর<small>একবার সেভ, সব ফর্মে ঠিক সাইজে</small></span></button>
    <button class="menu-item" data-a="tgSync"><span class="ico">${ic('cloud')}</span><span>Telegram অ্যালার্ট ও এনক্রিপ্টেড ব্যাকআপ<small>নতুন 2FA/Passkey অ্যালার্ট ও ১-ক্লিকে টেলিগ্রামে ব্যাকআপ</small></span></button>
    <button class="menu-item" data-a="security"><span class="ico">${ic('lock')}</span><span>সিকিউরিটি ও সেটিংস</span></button>
    ${ctx.settings.pinHash ? `<button class="menu-item" data-a="lockNow"><span class="ico">${ic('shieldCheck')}</span><span>এখনই লক করুন</span></button>` : ''}
    <input type="file" id="file" accept=".json,.omnikey,application/json" class="hidden">`);

  m.el.querySelector('#file').onchange = (e) => { const f = e.target.files[0]; m.close(); if (f) restoreFile(ctx, f); };
  m.el.querySelectorAll('[data-a]').forEach((b) => (b.onclick = async () => {
    const a = b.dataset.a;
    if (a === 'restore') return m.el.querySelector('#file').click();
    if (a === 'toggleSite' && curHost) {
      const next = isHostOff
        ? disabledHosts.filter((d) => curHost !== d && !curHost.endsWith('.' + d))
        : Array.from(new Set([...disabledHosts, curHost]));
      await chrome.storage?.local?.set?.({ omDisabledHosts_v1: next });
      m.close();
      toast(isHostOff ? `${curHost}-এ অটো-ফিল চালু হয়েছে ✅` : `${curHost}-এ অটো-ফিল বন্ধ করা হয়েছে 🚫`);
      return;
    }
    m.close();
    ({
      appearance: () => ctx.openAppearance?.(),
      palette: () => ctx.openPalette?.(),
      sidepanel: () => ctx.openSidePanel(),
      sync: () => openSync(ctx),
      exportOmni: () => exportUnifiedFile(ctx),
      dedup: () => openDuplicateMerger(ctx),
      mfs: () => openMfsQuickSettings(),
      gaExport: () => openMigrationExport(ctx),
      reorder: () => ctx.startReorder(),
      groups: () => openGroupManager(ctx),
      trash: () => openTrash(ctx),
      export: () => exportFile(ctx),
      plain: () => exportPlain(ctx),
      allRec: () => ctx.openAllRecovery(),
      passgen: () => ctx.openPassGen(),
      audit: () => ctx.openAudit(),
      diag: () => openDiagnosticsModal(ctx),
      docs: () => ctx.openDocs(),
      tgSync: () => openTelegramSyncModal(ctx),
      security: () => openSecurity(ctx),
      lockNow: () => ctx.lockNow(),
    })[a]?.();
  }));
}

export async function openSync(ctx) {
  const user = drive.getUser();
  const hasPass = !!sync.getPassphrase();
  const meta = sync.getSyncMeta();
  const redirectUri = drive.getRedirectUri();
  const permActive = await drive.hasOAuthRefreshToken().catch(() => false);
  const savedSecret = await drive.loadOAuthClientSecret().catch(() => '');
  const health = await drive.getTokenHealth().catch(() => ({ hasRefreshToken: permActive, hasValidToken: false, remainingMin: 0 }));
  const syncLogs = await drive.loadSyncLog().catch(() => []);
  const devices = await drive.loadDeviceActivity().catch(() => []);

  const healthHtml = `
    <div style="display:flex;gap:6px;flex-wrap:wrap;margin:6px 0 8px;font-size:11px">
      <span class="tag">${health.hasRefreshToken ? '🔒 Refresh Token সক্রিয়' : '⏱ সেশন ভিত্তিক'}</span>
      <span class="tag">${health.hasValidToken ? `✅ টোকেন: ~${health.remainingMin} মি. বাকি` : '🔄 রিফ্রেশ প্রস্তুত'}</span>
    </div>`;

  const activityHtml = (devices.length || syncLogs.length) ? `
    <details class="glass-details" style="margin-top:8px">
      <summary>${ic('refresh','sm')} ডিভাইস ও সিঙ্ক লগ (${devices.length} ডিভাইস · ${syncLogs.length} ইভেন্ট)</summary>
      ${devices.length ? `<div style="margin-top:6px;font-size:11.5px"><b>সক্রিয় ডিভাইসসমূহ:</b>${devices.map((d) => `<div style="display:flex;justify-content:space-between;padding:3px 0;opacity:.9"><span>💻 ${esc(d.label || d.id)}</span><span>${d.lastSyncAt ? new Date(d.lastSyncAt).toLocaleString('bn-BD') : '—'}</span></div>`).join('')}</div>` : ''}
      ${syncLogs.length ? `<div style="margin-top:6px;font-size:11px;max-height:110px;overflow:auto"><b>সর্বশেষ লগ:</b>${syncLogs.slice(0, 8).map((l) => `<div style="display:flex;justify-content:space-between;padding:2px 0"><span>${l.ok ? '✅' : '⚠️'} ${esc(l.note || l.kind || 'sync')}</span><span>${l.at ? new Date(l.at).toLocaleTimeString('bn-BD') : ''}</span></div>`).join('')}</div>` : ''}
    </details>` : '';

  const permBox = `
    <details class="glass-details" ${!permActive ? 'open' : ''} style="margin-top:8px">
      <summary>${ic('lock')} ${permActive ? 'পার্মানেন্ট লগইন সক্রিয় ✅' : 'পার্মানেন্ট লগইন সেটআপ (PC রিস্টার্ট / Gmail রিমুভেও থাকবে)'}</summary>
      <p class="hint" style="margin-top:6px">Google Cloud Console → Credentials → আপনার Web Client ID থেকে <b>Client secret</b> একবার এখানে সেভ করে Google দিয়ে লগইন করলেই আজীবন অফলাইন রিফ্রেশ টোকেন চালু থাকবে।</p>
      <div class="row" style="margin-top:6px">
        <input id="oauthSec" type="password" value="${esc(savedSecret)}" placeholder="GOCSPX-...">
        <button class="btn sm primary" id="saveSec" style="flex:none">সেভ</button>
      </div>
      <div class="secret" id="rUri" style="font-size:11px;margin:8px 0 6px">${esc(redirectUri)}</div>
      <button class="btn sm" id="copyUri">${ic('copy','sm')} Redirect URI কপি</button>
    </details>`;

  const m = openModal(user && hasPass ? `
    <h3>${ic('cloud')} Google ব্যাকআপ ও সিঙ্ক</h3>
    <div class="user-card">
      ${user.picture ? `<img class="user-pic lg" src="${esc(user.picture)}" alt="">` : ''}
      <div class="info"><div class="issuer">${esc(user.name || user.email)}</div><div class="name">${esc(user.email)}</div></div>
      <span class="status-pill">${permActive ? 'পার্মানেন্ট ✅' : 'সিঙ্ক চালু'}</span>
    </div>
    <p class="hint">সর্বশেষ সিঙ্ক: <b>${meta.lastSync ? new Date(meta.lastSync).toLocaleString('bn-BD') : '—'}</b><br>
    ${permActive ? 'অফলাইন রিফ্রেশ টোকেন চালু আছে — ব্রাউজার বন্ধ, PC রিস্টার্ট বা Gmail রিমুভ করলেও লগইন ও অটো-সিঙ্ক চলতে থাকবে।' : 'পার্মানেন্ট লগইন চালু করতে নিচে Client secret সেভ করে একবার পুনরায় কানেক্ট করুন।'}</p>
    ${healthHtml}
    <button class="btn primary block" id="now">${ic('refresh','sm')} এখনই সব সিঙ্ক করুন</button>
    ${!permActive ? `<button class="btn block" id="reconn">${ic('key','sm')} পার্মানেন্ট টোকেন অ্যাক্টিভেট করুন</button>` : ''}
    <button class="btn block" id="pass">${ic('key','sm')} পাসফ্রেজ পরিবর্তন</button>
    ${activityHtml}
    ${permBox}
    <button class="btn danger block" id="out" style="margin-top:8px">সাইন-আউট</button>` : `
    <h3>${ic('cloud')} Google দিয়ে সবকিছু সিঙ্ক</h3>
    <p class="hint">একবার <b>Continue with Google</b> চাপলে আপনার <b>2FA কোড, Vault পাসওয়ার্ড, Auto Fill ও Mail</b> সবকিছু অটো-ব্যাকআপ এবং রিস্টোর হয়ে যাবে।</p>
    <button class="btn google-btn block" id="in">${GOOGLE_G_SVG}<span>Continue with Google</span></button>
    ${permBox}`);

  const q = (s) => m.el.querySelector(s);
  if (q('#copyUri')) q('#copyUri').onclick = async () => { await copyText(redirectUri); toast('Redirect URI কপি হয়েছে ✓'); };
  if (q('#saveSec')) q('#saveSec').onclick = async () => {
    const val = q('#oauthSec').value.trim();
    await drive.saveOAuthClientSecret(val);
    toast(val ? 'Client Secret এনক্রিপ্ট করে সেভ হয়েছে ✓ এখন Google দিয়ে লগইন করুন' : 'Client Secret মুছে ফেলা হয়েছে');
  };
  if (q('#reconn')) q('#reconn').onclick = async () => {
    const val = q('#oauthSec')?.value?.trim();
    if (val) await drive.saveOAuthClientSecret(val);
    if (!(await drive.loadOAuthClientSecret())) return toast('আগে নিচের বক্সে Client secret সেভ করুন');
    try {
      await drive.signIn(true);
      const permNow = await drive.hasOAuthRefreshToken().catch(() => false);
      m.close();
      await ctx.doSync(true);
      if (permNow) {
        toast('পার্মানেন্ট লগইন চালু হয়ে গেছে 🔒✅');
        await openSync(ctx);
      } else {
        toast('⚠️ Google নতুন Refresh Token দেয়নি — Google Account Permissions থেকে অ্যাপ রিমুভ করে আবার চেষ্টা করুন');
      }
    } catch (e) { toast(e.message); }
  };
  if (q('#in')) q('#in').onclick = async () => {
    const val = q('#oauthSec')?.value?.trim();
    if (val) await drive.saveOAuthClientSecret(val);
    try { await drive.signIn(true); m.close(); await afterSignIn(ctx); } catch (e) { toast(e.message); }
  };
  if (q('#now')) q('#now').onclick = async () => { m.close(); await ctx.doSync(true); };
  if (q('#pass')) q('#pass').onclick = () => { m.close(); askPassphrase(ctx, 'change'); };
  if (q('#out')) q('#out').onclick = async () => {
    m.close();
    if (await confirmDialog('সাইন-আউট?', 'এই এক্সটেনশনের কোডগুলো থাকবে, শুধু অটো-ব্যাকআপ বন্ধ হবে।', 'সাইন-আউট')) {
      drive.signOut(); sync.clearPassphrase(); ctx.refreshSyncDot(); toast('সাইন-আউট হয়েছে');
    }
  };
}

async function afterSignIn(ctx) {
  try { await ctx.syncDropKeyForUser?.(true); } catch {}
  let exists = false;
  try { exists = await sync.remoteExists(); } catch (e) { toast(e.message); }
  askPassphrase(ctx, exists ? 'restore' : 'create');
}

export function askPassphrase(ctx, mode) {
  const title = { create: 'পাসফ্রেজ সেট করুন', restore: 'ব্যাকআপ পাওয়া গেছে — পাসফ্রেজ দিন', change: 'নতুন পাসফ্রেজ' }[mode];
  const hint = mode === 'restore'
    ? 'আগে যে ব্যাকআপ পাসফ্রেজ দিয়েছিলেন সেটি দিন — আপনার 2FA, Vault ও Auto Fill সব তথ্য সিঙ্ক হয়ে ফিরে আসবে।'
    : 'এই পাসফ্রেজ দিয়ে 2FA, Vault ও Auto Fill ব্যাকআপ এনক্রিপ্ট হবে (কমপক্ষে ৮ অক্ষর)।';
  const m = openModal(`
    <h3>${ic('key')} ${title}</h3><p class="hint">${hint}</p>
    <div class="field"><input id="p1" type="password" placeholder="পাসফ্রেজ (৮+ অক্ষর)"></div>
    ${mode === 'restore' ? '' : '<div class="field"><input id="p2" type="password" placeholder="আবার লিখুন"></div>'}
    <button class="btn primary block" id="ok">${mode === 'restore' ? 'রিস্টোর ও সিঙ্ক' : 'সেভ ও ব্যাকআপ শুরু'}</button>`);
  m.el.querySelector('#ok').onclick = async () => {
    const p1 = m.el.querySelector('#p1').value;
    if (mode !== 'restore') {
      if (p1.length < 8) return toast('কমপক্ষে ৮ অক্ষর দিন');
      if (p1 !== m.el.querySelector('#p2').value) return toast('দুটো পাসফ্রেজ মেলেনি');
    }
    const prev = sync.getPassphrase();
    sync.setPassphrase(p1);
    try {
      if (mode === 'change') {
        const { encryptJson: enc } = await import('./crypto.js');
        await drive.uploadBackup(await enc(ctx.vault, p1));
        await sync.syncUnifiedNow(ctx, { prevPassphrase: prev, forceUpload: true, skipPull: true });
        toast('পাসফ্রেজ বদলেছে ✅');
      } else {
        await ctx.doSync(true);
      }
      m.close();
    } catch (e) {
      if (prev) sync.setPassphrase(prev); else sync.clearPassphrase();
      toast(e.message);
    }
  };
}

async function exportFile(ctx) {
  const m = openModal(`
    <h3>এনক্রিপ্টেড ব্যাকআপ ফাইল</h3>
    <div class="field"><input id="p" type="password" placeholder="পাসফ্রেজ (৮+ অক্ষর)"></div>
    <button class="btn primary block" id="ok">ডাউনলোড</button>`);
  m.el.querySelector('#ok').onclick = async () => {
    const p = m.el.querySelector('#p').value;
    if (p.length < 8) return toast('কমপক্ষে ৮ অক্ষর দিন');
    download(`authenticator-pro-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(await encryptJson(ctx.vault, p)));
    localStorage.setItem('ap.lastExport', String(Date.now()));
    m.close(); toast('ব্যাকআপ ফাইল নামানো হয়েছে ✅');
  };
}

async function exportUnifiedFile(ctx) {
  const m = openModal(`
    <h3>${ic('save')} পূর্ণ .omnikey এনক্রিপ্টেড ব্যাকআপ</h3>
    <p class="hint">এক ফাইলেই আপনার <b>2FA কোড, DropKey ভল্ট, Safi প্রোফাইল, ডকস ও মেইল Client ID</b> নিরাপদে AES-256 এনক্রিপ্ট হয়ে নামবে।</p>
    <div class="field"><input id="p" type="password" placeholder="পাসফ্রেজ (৮+ অক্ষর)"></div>
    <button class="btn primary block" id="ok">.omnikey ফাইল ডাউনলোড</button>`);
  m.el.querySelector('#ok').onclick = async () => {
    const p = m.el.querySelector('#p').value;
    if (p.length < 8) return toast('কমপক্ষে ৮ অক্ষর দিন');
    try {
      const { bundle } = await buildUnifiedPayload(ctx);
      const env = await exportUnifiedBundleEnvelope(bundle, p);
      download(`spectra-full-${new Date().toISOString().slice(0, 10)}.spectra`, JSON.stringify(env));
      localStorage.setItem('ap.lastExport', String(Date.now()));
      m.close();
      toast('পূর্ণ .spectra ব্যাকআপ ডাউনলোড হয়েছে ✅');
    } catch (e) { toast(e.message || 'এক্সপোর্ট ব্যর্থ'); }
  };
}

function restoreFile(ctx, file) {
  const m = openModal(`
    <h3>রিস্টোর</h3><p class="hint">${esc(file.name)} — পাসফ্রেজ দিন।</p>
    <div class="field"><input id="p" type="password" placeholder="পাসফ্রেজ"></div>
    <button class="btn primary block" id="ok">রিস্টোর</button>`);
  m.el.querySelector('#ok').onclick = async () => {
    try {
      const env = JSON.parse(await file.text());
      const pass = m.el.querySelector('#p').value;
      const dec = await decryptJson(env, pass);
      if (dec && dec.format === 'voltkey-unified-bundle' && dec.payload) {
        const rep = await restoreUnifiedBundle(ctx, dec, { restoreTempMailClientId: true });
        ctx.render();
        m.close();
        toast(`পূর্ণ ব্যাকআপ রিস্টোর সম্পন্ন (+${rep.addedAuthPro} 2FA, +${rep.addedDropKey} ভল্ট) ✅`);
      } else if (dec && Array.isArray(dec.accounts)) {
        const before = ctx.vault.accounts.length;
        Object.assign(ctx.vault, mergeVaults(ctx.vault, dec));
        ctx.commit(); m.close();
        toast(`রিস্টোর সম্পন্ন (+${Math.max(0, ctx.vault.accounts.length - before)}) ✅`);
      } else {
        throw new Error('অবৈধ ব্যাকআপ ফাইল ফরম্যাট');
      }
    } catch (e) { toast(e.message); }
  };
}

async function openDuplicateMerger(ctx) {
  // Detect both identical-secret 2FA duplicates AND same-(service, account) rotated duplicates (e.g. after 2FA replacement)
  const authDups = findDuplicateAccountPairs(ctx.vault);
  let dkInfo = { session: null, vault: null, dups: [], pkDups: [] };
  try {
    if (!globalThis.DropKeyCrypto) await import('../dropkey/crypto.js');
    const C = globalThis.DropKeyCrypto;
    const sess = await C?.getSession?.();
    if (sess?.key) {
      const v = await C.loadVault(sess.key, sess.storageKey);
      const map = new Map();
      const dups = [];
      for (const l of (v.logins || [])) {
        const h = String(l.url || '').toLowerCase().replace(/^https?:\/\/(www\.)?/, '').split('/')[0].trim();
        const u = String(l.user || '').toLowerCase().trim();
        if (!h && !u) continue; // never merge completely blank placeholder entries
        const k = `${h}|${u}`;
        if (map.has(k)) dups.push({ keep: map.get(k), drop: l });
        else map.set(k, l);
      }
      // Also detect duplicate / orphaned older Passkeys for the same (baseDomain, userName)
      const pkMap = new Map();
      const pkDups = [];
      const sortedPks = (v.passkeys || []).slice().sort((a, b) => (b.lastUsedAt || b.createdAt || 0) - (a.lastUsedAt || a.createdAt || 0));
      for (const p of sortedPks) {
        const baseRp = C.getBaseDomain(String(p.rpId || '').toLowerCase().replace(/\.$/, '')) || String(p.rpId || '').toLowerCase();
        const u = String(p.userName || p.userHandle || '').trim().toLowerCase();
        if (!baseRp || !u) continue;
        const pkKey = `${baseRp}|${u}`;
        if (pkMap.has(pkKey)) pkDups.push({ keep: pkMap.get(pkKey), drop: p });
        else pkMap.set(pkKey, p);
      }
      dkInfo = { session: sess, vault: v, dups, pkDups };
    }
  } catch {}

  const total = authDups.length + dkInfo.dups.length + dkInfo.pkDups.length;
  const m = openModal(`
    <h3>${ic('swap')} ডুপ্লিকেট লগইন, Passkey ও 2FA মার্জার</h3>
    <div class="stat-grid" style="grid-template-columns:1fr 1fr 1fr">
      <div class="stat-card"><b>${authDups.length}</b><span>ডুপ্লিকেট 2FA</span></div>
      <div class="stat-card"><b>${dkInfo.dups.length}</b><span>ডুপ্লিকেট লগইন</span></div>
      <div class="stat-card"><b>${dkInfo.pkDups.length}</b><span>ডুপ্লিকেট Passkey</span></div>
    </div>
    <p class="hint" style="margin-top:8px">${total ? 'নতুন 2FA কোড/পাসওয়ার্ড/Passkey রেখে আগের রিকভারি কোড, ডোমেইন ও সব তথ্য অক্ষুণ্ণ রেখে ডুপ্লিকেট পরিষ্কার করা হবে।' : 'কোনো ডুপ্লিকেট পাওয়া যায়নি — আপনার ভল্ট একদম পরিষ্কার ✅'}</p>
    ${total ? `<button class="btn primary block" id="mergeNow">🔀 সব ডুপ্লিকেট (${total}টি) মার্জ করুন</button>` : ''}`);
  const btn = m.el.querySelector('#mergeNow');
  if (btn) btn.onclick = async () => {
    if (authDups.length) {
      applyDuplicateAccountMerge(ctx.vault, authDups);
      ctx.commit();
    }
    if ((dkInfo.dups.length || dkInfo.pkDups.length) && dkInfo.session && globalThis.DropKeyCrypto) {
      const nowDkDel = Date.now();
      dkInfo.vault.deletedIds = dkInfo.vault.deletedIds || {};
      if (dkInfo.dups.length) {
        const dropIds = new Set(dkInfo.dups.map((d) => d.drop.id));
        for (const { keep, drop } of dkInfo.dups) {
          if (Number(drop.updatedAt || 0) > Number(keep.updatedAt || 0) && drop.pass) keep.pass = drop.pass;
          if (!keep.totp && drop.totp) keep.totp = drop.totp;
          keep.updatedAt = nowDkDel;
          dkInfo.vault.deletedIds[drop.id] = nowDkDel;
        }
        dkInfo.vault.logins = dkInfo.vault.logins.filter((l) => !dropIds.has(l.id));
      }
      if (dkInfo.pkDups.length) {
        const dropPkIds = new Set(dkInfo.pkDups.map((d) => d.drop.id));
        for (const { keep, drop } of dkInfo.pkDups) {
          if (!keep.note && drop.note) keep.note = drop.note;
          if (drop.favorite) keep.favorite = true;
          keep.useCount = Math.max(Number(keep.useCount || 0), Number(drop.useCount || 0));
          keep.createdAt = Math.min(Number(keep.createdAt || nowDkDel), Number(drop.createdAt || nowDkDel));
          keep.updatedAt = nowDkDel;
          dkInfo.vault.deletedIds[drop.id] = nowDkDel;
        }
        dkInfo.vault.passkeys = dkInfo.vault.passkeys.filter((p) => !dropPkIds.has(p.id));
      }
      await globalThis.DropKeyCrypto.saveVault(dkInfo.vault, dkInfo.session.key, dkInfo.session.salt, dkInfo.session.storageKey);
      try {
        window.postMessage({ type: 'VOLTKEY_DIRTY_SYNC' }, location.origin);
        document.getElementById('dropkeyFrame')?.contentWindow?.postMessage?.({ type: 'VOLTKEY_REFRESH_VAULT' }, location.origin);
      } catch {}
    }
    m.close();
    toast(`✅ ${total}টি ডুপ্লিকেট সফলভাবে মার্জ হয়েছে!`);
  };
}

async function openMfsQuickSettings() {
  let cur = {};
  try {
    const r = await chrome.storage?.local?.get?.('omMfsQuickFill_v1');
    cur = r?.omMfsQuickFill_v1 || {};
  } catch {}
  const m = openModal(`
    <h3>${ic('key')} MFS / পেমেন্ট কুইক-ফিল</h3>
    <p class="hint">পেমেন্ট পেজে ১ ট্যাপে মোবাইল ব্যাংকিং নম্বর বসাতে সেভ করুন (নিরাপত্তার জন্য OTP কখনো অটো-ফিল হবে না)।</p>
    <div class="field"><label>bKash নম্বর</label><input id="mBkash" type="tel" value="${esc(cur.bkash || '')}" placeholder="01XXXXXXXXX"></div>
    <div class="field"><label>Nagad নম্বর</label><input id="mNagad" type="tel" value="${esc(cur.nagad || '')}" placeholder="01XXXXXXXXX"></div>
    <div class="field"><label>Rocket নম্বর</label><input id="mRocket" type="tel" value="${esc(cur.rocket || '')}" placeholder="01XXXXXXXXX"></div>
    <button class="btn primary block" id="mSave">সেভ করুন</button>`);
  m.el.querySelector('#mSave').onclick = async () => {
    const next = {
      bkash: m.el.querySelector('#mBkash').value.trim(),
      nagad: m.el.querySelector('#mNagad').value.trim(),
      rocket: m.el.querySelector('#mRocket').value.trim(),
    };
    await chrome.storage?.local?.set?.({ omMfsQuickFill_v1: next });
    m.close();
    toast('MFS নম্বর সেভ হয়েছে ✅');
  };
}

async function exportPlain(ctx) {
  if (!(await confirmDialog('আনএনক্রিপ্টেড এক্সপোর্ট', 'ফাইলে আপনার সব secret খোলা থাকবে।', 'এক্সপোর্ট', true))) return;
  download('authenticator-pro-otpauth.txt', ctx.vault.accounts.map(buildOtpauth).join('\n'), 'text/plain');
}

function openPinSetup(ctx) {
  const m = openModal(`
    <h3>${ic('lock')} নতুন PIN সেট করুন</h3>
    <div class="field"><label>PIN (৪–১২ সংখ্যা)</label><input id="p1" type="password" inputmode="numeric" maxlength="12" placeholder="••••"></div>
    <div class="field"><label>আবার PIN দিন</label><input id="p2" type="password" inputmode="numeric" maxlength="12" placeholder="••••"></div>
    <div class="row"><button class="btn" id="no">বাতিল</button><button class="btn primary" id="ok">সেভ</button></div>`);
  m.el.querySelector('#no').onclick = () => m.close();
  m.el.querySelector('#ok').onclick = async () => {
    const p1 = m.el.querySelector('#p1').value.trim();
    const p2 = m.el.querySelector('#p2').value.trim();
    if (!/^\d{4,12}$/.test(p1)) return toast('৪–১২ সংখ্যার PIN দিন');
    if (p1 !== p2) return toast('দুটো PIN মেলেনি');
    ctx.settings.pinHash = await ctx.hashPin(p1);
    ctx.saveSettings();
    m.close();
    toast('PIN লক চালু হয়েছে 🔒');
  };
}

export async function openTelegramSyncModal(ctx) {
  let cfg = { enabled: false, botToken: '', chatId: '' };
  try {
    const r = await chrome.storage?.local?.get?.('spectraTgAlertCfg_v1');
    if (r?.spectraTgAlertCfg_v1) cfg = { ...cfg, ...r.spectraTgAlertCfg_v1 };
  } catch {}
  const m = openModal(`
    <h3>✈️ Telegram রিয়েল-টাইম অ্যালার্ট ও ব্যাকআপ</h3>
    <p class="hint">পিসিতে নতুন 2FA বা Passkey যোগ/আপডেট হলে সরাসরি আপনার টেলিগ্রামে সিকিউরিটি অ্যালার্ট পাবেন এবং ১-ক্লিকে AES-256 এনক্রিপ্টেড ব্যাকআপ পাঠাতে পারবেন।</p>
    <div class="switch"><span>🔔 2FA / Passkey পরিবর্তন অ্যালার্ট চালু</span><input type="checkbox" id="tgAlEn" ${cfg.enabled ? 'checked' : ''}></div>
    <div class="field"><label>Telegram Bot Token</label><input id="tgBotTok" type="password" value="${esc(cfg.botToken)}" placeholder="123456:ABC-DEF..."></div>
    <div class="field"><label>আপনার Telegram Chat ID</label><input id="tgChatId" value="${esc(cfg.chatId)}" placeholder="যেমন: 123456789"></div>
    <div class="row" style="margin-bottom:8px">
      <button type="button" class="btn primary" id="tgSaveBtn">সেভ করুন</button>
      <button type="button" class="btn" id="tgTestBtn">🧪 টেস্ট অ্যালার্ট</button>
    </div>
    <button type="button" class="btn block" id="tgSendBackupBtn">📤 এনক্রিপ্টেড .spectra ব্যাকআপ টেলিগ্রামে পাঠান</button>`);

  const readCfg = () => ({
    enabled: Boolean(m.el.querySelector('#tgAlEn').checked),
    botToken: m.el.querySelector('#tgBotTok').value.trim(),
    chatId: m.el.querySelector('#tgChatId').value.trim(),
  });
  m.el.querySelector('#tgSaveBtn').onclick = async () => {
    const next = readCfg();
    await chrome.storage?.local?.set?.({ spectraTgAlertCfg_v1: next });
    toast('Telegram অ্যালার্ট সেটিংস সেভ হয়েছে ✅');
  };
  m.el.querySelector('#tgTestBtn').onclick = async () => {
    const next = readCfg();
    if (!next.botToken || !next.chatId) return toast('আগে Bot Token ও Chat ID দিন');
    await chrome.storage?.local?.set?.({ spectraTgAlertCfg_v1: next });
    try {
      const res = await fetch(`https://api.telegram.org/bot${encodeURIComponent(next.botToken)}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: next.chatId, text: '🐸 Spectra Security Alert: টেস্ট কানেকশন সফল হয়েছে ✅' }),
      });
      toast(res.ok ? '✅ টেলিগ্রামে টেস্ট অ্যালার্ট পাঠানো হয়েছে!' : '⚠️ Bot Token বা Chat ID সঠিক নয়');
    } catch { toast('নেটওয়ার্ক ত্রুটি — পাঠানো যায়নি'); }
  };
  m.el.querySelector('#tgSendBackupBtn').onclick = async () => {
    const next = readCfg();
    if (!next.botToken || !next.chatId) return toast('আগে Bot Token ও Chat ID সেভ করুন');
    const pass = await new Promise((resolve) => {
      const pm = openModal(`
        <h3>🔐 ব্যাকআপ পাসফ্রেজ দিন</h3>
        <p class="hint">ফাইলটি AES-256 এনক্রিপ্ট হয়ে টেলিগ্রামে যাবে (কমপক্ষে ৮ অক্ষর)।</p>
        <div class="field"><input id="tgBpPass" type="password" placeholder="শক্তিশালী পাসফ্রেজ (৮+ অক্ষর)"></div>
        <div class="row"><button class="btn" id="tgBpNo">বাতিল</button><button class="btn primary" id="tgBpOk">পাঠান</button></div>`);
      pm.el.querySelector('#tgBpNo').onclick = () => { pm.close(); resolve(''); };
      pm.el.querySelector('#tgBpOk').onclick = () => {
        const v = pm.el.querySelector('#tgBpPass').value;
        if (!v || v.length < 8) return toast('কমপক্ষে ৮ অক্ষরের পাসফ্রেজ দিন');
        pm.close();
        resolve(v);
      };
    });
    if (!pass) return;
    try {
      const { bundle } = await buildUnifiedPayload(ctx);
      const env = await exportUnifiedBundleEnvelope(bundle, pass);
      const blob = new Blob([JSON.stringify(env)], { type: 'application/json' });
      const fd = new FormData();
      fd.append('chat_id', next.chatId);
      fd.append('caption', `🐸 Spectra Encrypted Backup (${new Date().toISOString().slice(0, 10)})`);
      fd.append('document', blob, `spectra-backup-${new Date().toISOString().slice(0, 10)}.spectra`);
      const r = await fetch(`https://api.telegram.org/bot${encodeURIComponent(next.botToken)}/sendDocument`, { method: 'POST', body: fd });
      toast(r.ok ? '✅ এনক্রিপ্টেড ব্যাকআপ টেলিগ্রামে পাঠানো হয়েছে!' : '⚠️ টেলিগ্রামে পাঠানো ব্যর্থ হয়েছে');
    } catch (e) { toast('ব্যাকআপ ব্যর্থ: ' + (e.message || e)); }
  };
}

export async function openDiagnosticsModal(ctx) {
  const m = openModal(`<h3>🩺 সিস্টেম ডায়াগনস্টিক</h3><p class="hint">সব সার্ভিস পরীক্ষা হচ্ছে…</p>`);
  const runChecks = async () => {
    const tmBase = (TEMP_MAIL_CONFIG.serverUrl || 'https://omnikey-tempmail.omnikey-mdsafi.workers.dev').replace(/\/+$/, '');
    const botBase = 'https://omnikey-tg-bot.omnikey-mdsafi.workers.dev';
    const [tmRes, botRes, bgRes, tokRes] = await Promise.all([
      fetch(`${tmBase}/api/diag`, { cache: 'no-store' }).then((r) => r.json()).catch((e) => ({ ok: false, error: String(e?.message || e) })),
      fetch(`${botBase}/health`, { cache: 'no-store' }).then((r) => r.json()).catch((e) => ({ ok: false, error: String(e?.message || e) })),
      new Promise((resolve) => {
        if (globalThis.window?.__omnikeyTg?.isTelegram || !globalThis.chrome?.runtime?.sendMessage) return resolve({ ok: true, webview: true });
        try {
          chrome.runtime.sendMessage({ type: 'SPECTRA_DIAG_PING' }, (r) => {
            if (chrome.runtime.lastError) return resolve({ ok: false, error: chrome.runtime.lastError.message });
            resolve(r || { ok: false });
          });
        } catch (e) { resolve({ ok: false, error: String(e?.message || e) }); }
      }),
      drive.getTokenHealth?.().catch?.(() => ({ hasRefreshToken: false, hasValidToken: false, remainingMin: 0 })) || Promise.resolve({ hasRefreshToken: false, hasValidToken: false, remainingMin: 0 }),
    ]);

    const row = (ok, title, detail) => `<div class="menu-item" style="justify-content:space-between;gap:8px;cursor:default">
      <span><b>${ok ? '✅' : '⚠️'} ${esc(title)}</b><small>${esc(detail)}</small></span>
      <span class="badge-count" style="background:${ok ? 'rgba(16,185,129,.16)' : 'rgba(239,68,68,.16)'};color:${ok ? '#10b981' : '#ef4444'}">${ok ? 'OK' : 'ISSUE'}</span>
    </div>`;

    const bytesInUse = await (globalThis.chrome?.storage?.local?.getBytesInUse?.(null)?.catch?.(() => -1) ?? Promise.resolve(-1));
    const quotaLine = bytesInUse >= 0 ? `${(bytesInUse / 1024).toFixed(1)} KB` : 'Browser/WebView';
    const hasExtBg = !bgRes?.webview;
    m.el.innerHTML = `
      <h3>🩺 সিস্টেম ডায়াগনস্টিক ও অটো-রিপেয়ার</h3>
      <div class="check-list" style="margin:10px 0">
        ${row(Boolean(tmRes?.ok), 'Temp Mail Worker', tmRes?.ok ? `v${tmRes.version || '?'} • D1 ${tmRes.d1Ms ?? '?'}ms • ${tmRes.counts?.messages ?? tmRes.messages ?? 0} মেইল • ${tmRes.counts?.rules ?? tmRes.rules ?? 0} রুল` : (tmRes?.error || 'কানেক্ট হয়নি'))}
        ${row(Boolean(botRes?.ok), 'Telegram Bot Worker', botRes?.ok ? `কমান্ড: ${botRes.menuButton?.commandsCount ?? botRes.commandsCount ?? '?'}টি • অনলাইন` : (botRes?.error || 'কানেক্ট হয়নি'))}
        ${hasExtBg ? row(Boolean(bgRes?.ok), 'Extension Service Worker', bgRes?.ok ? `অ্যালার্ম: ${bgRes.alarmsCount ?? 0} • Offscreen: ${bgRes.offscreenReady ? 'চালু' : 'বন্ধ'} • ম্যাপড সাইট: ${bgRes.mappedHosts ?? 0}` : (bgRes?.error || 'রেসপন্স নেই')) : ''}
        ${row(Boolean(tokRes?.hasValidToken || tokRes?.hasRefreshToken), 'Google Drive সিঙ্ক টোকেন', tokRes?.hasRefreshToken ? `Refresh সক্রিয় · ~${tokRes.remainingMin || 0} মি.` : (tokRes?.hasValidToken ? `সেশন সক্রিয় · ~${tokRes.remainingMin || 0} মি.` : 'সাইন-ইন করা নেই'))}
        ${row(true, 'লোকাল স্টোরেজ ব্যবহার', quotaLine)}
      </div>
      <div class="row" style="margin-top:8px">
        <button type="button" class="btn primary" id="dgRepair">🔧 ১-ক্লিক অটো-রিপেয়ার</button>
        <button type="button" class="btn" id="dgRefresh">↻ পুনরায় যাচাই</button>
      </div>
      <button type="button" class="btn block" id="dgClose" style="margin-top:8px">বন্ধ করুন</button>`;
    m.el.querySelector('#dgClose').onclick = () => m.close();
    m.el.querySelector('#dgRefresh').onclick = () => { m.el.innerHTML = '<h3>🩺 সিস্টেম ডায়াগনস্টিক</h3><p class="hint">পুনরায় যাচাই হচ্ছে…</p>'; runChecks(); };
    m.el.querySelector('#dgRepair').onclick = async () => {
      const btn = m.el.querySelector('#dgRepair');
      btn.disabled = true;
      btn.textContent = '⏳ মেরামত হচ্ছে…';
      if (!globalThis.window?.__omnikeyTg?.isTelegram && globalThis.chrome?.runtime?.sendMessage) {
        await new Promise((resolve) => chrome.runtime.sendMessage({ type: 'SPECTRA_AUTO_REPAIR' }, () => resolve()));
      }
      toast('🔧 অ্যালার্ম, মেনু, ব্যাজ ও মেইল সিঙ্ক রিফ্রেশ হয়েছে ✅');
      await runChecks();
    };
  };
  await runChecks();
}

export function openSecurity(ctx) {
  const s = ctx.settings;
  const m = openModal(`
    <h3>${ic('lock')} সিকিউরিটি ও সেটিংস</h3>
    <div class="switch"><span>${ic('contrast','sm')} থিম মোড</span><select id="theme" style="width:auto;padding:6px 10px">
      ${['auto', 'dark', 'light'].map((t) => `<option value="${t}" ${s.theme === t ? 'selected' : ''}>${{ auto: 'অটো', dark: 'ডার্ক', light: 'লাইট' }[t]}</option>`).join('')}</select></div>
    <div class="switch"><span>${ic('skip','sm')} পরবর্তী কোড প্রিভিউ (≤৮ সে.)</span><input type="checkbox" id="nextCode" ${s.showNextCode !== false ? 'checked' : ''}></div>
    <div class="switch"><span>${ic('eyeOff','sm')} কোড লুকানো (প্রাইভেসি ব্লার)</span><input type="checkbox" id="hide" ${s.hideCodes ? 'checked' : ''}></div>
    <div class="switch"><span>${ic('eyeOff','sm')} অন্য ট্যাবে গেলে অটো প্রাইভেসি স্ক্রিন</span><input type="checkbox" id="blurTab" ${s.privacyBlurOnBlur ? 'checked' : ''}></div>
    <div class="switch"><span>${ic('lock','sm')} উইন্ডো ছেড়ে গেলে অটো লক (PIN থাকলে)</span><input type="checkbox" id="lockBlur" ${s.lockOnBlur ? 'checked' : ''} ${s.pinHash ? '' : 'disabled title="আগে PIN সেট করুন"'}></div>
    <div class="switch"><span>${ic('copy','sm')} ট্যাপ করলে অটো-কপি</span><input type="checkbox" id="copy" ${s.autoCopy ? 'checked' : ''}></div>
    <div class="switch"><span>${ic('lock','sm')} PIN লক ${s.pinHash ? '(চালু)' : '(বন্ধ)'}</span><button class="btn sm" id="pin">${s.pinHash ? 'বন্ধ করুন' : 'সেট করুন'}</button></div>
    <div class="switch"><span>${ic('lock','sm')} অটো-লক (নিষ্ক্রিয় থাকলে)</span><select id="autoLock" style="width:auto;padding:6px 10px" ${s.pinHash ? '' : 'disabled title="আগে PIN সেট করুন"'}>
      ${[[0, 'বন্ধ'], [1, '১ মিনিট'], [5, '৫ মিনিট'], [15, '১৫ মিনিট']].map(([v, l]) => `<option value="${v}" ${(s.autoLockMin ?? 5) === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
    <div class="switch"><span>${ic('copy','sm')} কপি করা কোড ৩০ সেকেন্ডে মুছে ফেলুন</span><input type="checkbox" id="clipClear" ${s.clipClear !== false ? 'checked' : ''}></div>
    <div class="switch"><span>${ic('globe','sm')} বর্তমান সাইটের অ্যাকাউন্ট ওপরে দেখান</span><input type="checkbox" id="siteAware" ${s.siteAware !== false ? 'checked' : ''}></div>
    <div class="switch"><span>${ic('boltFull','sm')} অপশন স্কিপ করে সরাসরি Authenticator (Passkey না থাকলে)</span><input type="checkbox" id="autoSkip2fa" ${s.autoSelect2faChallenge !== false ? 'checked' : ''}></div>
    <div class="switch"><span>${ic('boltFull','sm')} 2FA কোড বসলে অটো-সাবমিট (Next/Verify)</span><input type="checkbox" id="autoSub2fa" ${s.autoSubmit2fa ? 'checked' : ''}></div>
    <div class="row" style="margin-top:8px">
      <button class="btn" id="privNow">👁️ প্রাইভেসি শিল্ড</button>
      <button class="btn" id="audit">${ic('shieldCheck','sm')} নিরাপত্তা অডিট</button>
    </div>`);
  const q = (x) => m.el.querySelector(x);
  q('#theme').onchange = (e) => { s.theme = e.target.value; ctx.saveSettings(); };
  q('#nextCode').onchange = (e) => { s.showNextCode = e.target.checked; ctx.saveSettings(); };
  q('#hide').onchange = (e) => { s.hideCodes = e.target.checked; ctx.saveSettings(); };
  q('#blurTab').onchange = (e) => { s.privacyBlurOnBlur = e.target.checked; ctx.saveSettings(); };
  q('#lockBlur').onchange = (e) => { s.lockOnBlur = e.target.checked; ctx.saveSettings(); };
  q('#copy').onchange = (e) => { s.autoCopy = e.target.checked; ctx.saveSettings(); };
  q('#autoLock').onchange = (e) => { s.autoLockMin = Number(e.target.value); ctx.saveSettings(); };
  q('#clipClear').onchange = (e) => { s.clipClear = e.target.checked; ctx.saveSettings(); };
  q('#siteAware').onchange = (e) => { s.siteAware = e.target.checked; ctx.saveSettings(); };
  q('#autoSkip2fa').onchange = (e) => { s.autoSelect2faChallenge = e.target.checked; ctx.saveSettings(); };
  q('#autoSub2fa').onchange = (e) => { s.autoSubmit2fa = e.target.checked; ctx.saveSettings(); };
  q('#privNow').onclick = () => { m.close(); ctx.togglePrivacyShield?.(true); };
  q('#audit').onclick = () => { m.close(); ctx.openAudit(); };
  q('#pin').onclick = async () => {
    m.close();
    if (s.pinHash) {
      const ok = await new Promise((resolve) => {
        const pm = openModal(`
          <h3>🔒 PIN যাচাই করুন</h3>
          <p class="hint">PIN লক বন্ধ করতে বর্তমান PIN দিন।</p>
          <div class="field"><input id="chkCurPin" type="password" inputmode="numeric" maxlength="12" placeholder="বর্তমান PIN"></div>
          <div class="row"><button class="btn" id="cpNo">বাতিল</button><button class="btn danger" id="cpOk">বন্ধ করুন</button></div>`);
        pm.el.querySelector('#cpNo').onclick = () => { pm.close(); resolve(false); };
        pm.el.querySelector('#cpOk').onclick = async () => {
          const v = pm.el.querySelector('#chkCurPin').value;
          const valid = await ctx.verifyPin?.(v);
          if (!valid) return toast('PIN সঠিক নয়');
          pm.close();
          resolve(true);
        };
      });
      if (!ok) return;
      s.pinHash = '';
      s.lockOnBlur = false;
      ctx.saveSettings();
      return toast('PIN লক বন্ধ হয়েছে');
    }
    openPinSetup(ctx);
  };
}
