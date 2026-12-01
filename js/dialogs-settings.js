// Extension Menu, Google Drive Sync (with Redirect URI helper), Backup/Restore, Security Settings.
import { openModal, esc, toast, confirmDialog, download, copyText, GOOGLE_G_SVG } from './ui.js';
import * as drive from './drive-ext.js';
import * as sync from './sync.js';
import { encryptJson, decryptJson } from './crypto.js';
import { mergeVaults } from './store.js';
import { buildOtpauth } from './otp.js';
import { openGroupManager, openTrash, openMigrationExport } from './dialogs-manage.js';
import { buildUnifiedPayload, exportUnifiedBundleEnvelope, decryptUnifiedBundleEnvelope, restoreUnifiedBundle } from './unified-backup.js';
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
    <button class="menu-item" data-a="docs"><span class="ico">${ic('image')}</span><span>ছবি ও স্বাক্ষর<small>একবার সেভ, সব ফর্মে ঠিক সাইজে</small></span></button>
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
      docs: () => ctx.openDocs(),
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
  const jsOrigin = (() => { try { return new URL(redirectUri).origin; } catch { return location.origin; } })();
  const isTgEnv = Boolean(window.__omnikeyTg);
  const tgMeta = isTgEnv ? await window.__omnikeyTg.getCloudBackupMeta?.().catch(() => null) : null;
  const tgAutoOn = Boolean(window.__omnikeyTgSync?.isAutoSync?.());
  const tgPassPrefill = sync.getPassphrase() || '';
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

  const tgCloudCard = isTgEnv ? `
    <div class="af-card" style="padding:11px;margin:10px 0">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:4px">
        <b style="font-size:13px">☁️ Telegram Cloud সিঙ্ক (Google ছাড়াই)</b>
        <label style="display:flex;align-items:center;gap:6px;font-size:11.5px;font-weight:600;white-space:nowrap;flex-shrink:0;cursor:pointer">অটো-সিঙ্ক <input type="checkbox" id="tgAutoSyncTog" ${tgAutoOn ? 'checked' : ''}></label>
      </div>
      <div class="hint" style="margin-bottom:8px">সবশেষ Telegram Cloud: <b>${tgMeta?.at ? new Date(tgMeta.at).toLocaleString('bn-BD') : 'এখনো নেই'}</b><br>একই এনক্রিপ্টেড ফরম্যাটে সব 2FA, Vault, Safi ও Mail এখানেই ব্যাকআপ থাকবে।</div>
      <div class="field" style="margin-bottom:7px"><input id="tgCloudPassSync" type="password" value="${esc(tgPassPrefill)}" placeholder="সিঙ্ক পাসফ্রেজ (৮+ অক্ষর — Google Sync-এর সাথে মিল রাখতে পারেন)"></div>
      <div class="row" style="margin:0">
        <button class="btn sm primary" id="tgSyncSave">☁️ Telegram-এ সেভ</button>
        <button class="btn sm" id="tgSyncLoad">📥 রিস্টোর করুন</button>
      </div>
    </div>` : '';

  const permBox = `
    <details class="glass-details" ${(!user || !permActive) ? 'open' : ''} style="margin-top:8px">
      <summary>${ic('lock')} ${permActive ? 'পার্মানেন্ট লগইন ও Redirect গাইড ✅' : 'Google Sync সেটআপ গাইড (Extension ⇄ Telegram ২-মুখী সিঙ্ক)'}</summary>
      <p class="hint" style="margin-top:6px">পিসির Extension ও Telegram অ্যাপ একসাথে সিঙ্ক করতে আপনার <b>Google Cloud Console → Credentials → Web Client</b>-এ নিচের <b>২টি URL</b> যোগ করে সেভ করুন (নাহলে <code>redirect_uri_mismatch / blocked</code> দেখাবে):</p>
      <div style="font-size:11px;margin-top:5px"><b>১. Authorized JavaScript origin:</b></div>
      <div class="secret" style="font-size:11px;margin:4px 0">${esc(jsOrigin)}</div>
      <button class="btn sm" id="copyOrigin">${ic('copy','sm')} Origin কপি</button>
      <div style="font-size:11px;margin-top:7px"><b>২. Authorized Redirect URI:</b></div>
      <div class="secret" id="rUri" style="font-size:11px;margin:4px 0">${esc(redirectUri)}</div>
      <div class="row" style="margin:4px 0 8px">
        <button class="btn sm" id="copyUri">${ic('copy','sm')} Redirect URI কপি</button>
        ${isTgEnv ? `<button class="btn sm" id="openExtBrowser">🌐 ব্রাউজারে খুলুন</button>` : ''}
      </div>
      <p class="hint" style="margin-top:4px">পার্মানেন্ট অফলাইন রিফ্রেশ টোকেনের জন্য Web Client-এর <b>Client secret</b> নিচে সেভ করে লগইন করুন:</p>
      <div class="row" style="margin-top:6px">
        <input id="oauthSec" type="password" value="${esc(savedSecret)}" placeholder="GOCSPX-...">
        <button class="btn sm primary" id="saveSec" style="flex:none">সেভ</button>
      </div>
    </details>`;

  const m = openModal(user ? `
    <h3>${ic('cloud')} ডুয়াল ক্লাউড ব্যাকআপ ও সিঙ্ক</h3>
    ${tgCloudCard}
    <div class="user-card">
      ${user.picture ? `<img class="user-pic lg" src="${esc(user.picture)}" alt="">` : ''}
      <div class="info"><div class="issuer">${esc(user.name || user.email)}</div><div class="name">${esc(user.email)}</div></div>
      <span class="status-pill">${!hasPass ? 'পাসফ্রেজ বাকি' : (permActive ? 'Google পার্মানেন্ট ✅' : (health.hasValidToken ? 'Google চালু' : 'রিফ্রেশ দরকার'))}</span>
    </div>
    ${hasPass ? `
      <p class="hint">সর্বশেষ Google সিঙ্ক: <b>${meta.lastSync ? new Date(meta.lastSync).toLocaleString('bn-BD') : '—'}</b><br>
      ${permActive ? 'Extension ও Telegram অ্যাপের মধ্যে ২-মুখী Google অটো-সিঙ্ক চালু আছে।' : 'পার্মানেন্ট লগইন চালু করতে নিচে Client secret সেভ করে একবার পুনরায় কানেক্ট করুন।'}</p>
      ${healthHtml}
      <button class="btn primary block" id="now">${ic('refresh','sm')} এখনই Google ও সব সিঙ্ক করুন</button>
      ${(!health.hasValidToken && !permActive) ? `<button class="btn block" id="reauth">${ic('key','sm')} 🔄 Google টোকেন নবায়ন করুন</button>` : ''}
      ${!permActive ? `<button class="btn block" id="reconn">${ic('key','sm')} পার্মানেন্ট টোকেন অ্যাক্টিভেট করুন</button>` : ''}
      <button class="btn block" id="pass">${ic('key','sm')} পাসফ্রেজ পরিবর্তন</button>
    ` : `
      <p class="hint">আপনার Google অ্যাকাউন্ট কানেক্ট আছে ✅ — এখন এনক্রিপশন পাসফ্রেজ দিলেই অটো-সিঙ্ক চালু হবে।</p>
      <button class="btn primary block" id="enterPass">${ic('key','sm')} ব্যাকআপ পাসফ্রেজ দিন / সেট করুন</button>
    `}
    ${activityHtml}
    ${permBox}
    <button class="btn danger block" id="out" style="margin-top:8px">Google সাইন-আউট</button>` : `
    <h3>${ic('cloud')} ব্যাকআপ ও সিঙ্ক (Google + Telegram)</h3>
    ${tgCloudCard}
    <div class="af-card" style="padding:11px;margin-top:6px">
      <b style="font-size:13px;display:block;margin-bottom:4px">🔁 Google Drive সিঙ্ক (Extension ⇄ Telegram)</b>
      <p class="hint" style="margin-bottom:8px">একই Google অ্যাকাউন্ট ও পাসফ্রেজ ব্যবহার করলে Extension এবং Telegram App-এ যা সেভ করবেন <b>দুইটাই অটো-সিঙ্ক</b> হবে।</p>
      <button class="btn google-btn block" id="in">${GOOGLE_G_SVG}<span>Continue with Google</span></button>
    </div>
    ${permBox}`);

  const q = (s) => m.el.querySelector(s);
  if (q('#copyOrigin')) q('#copyOrigin').onclick = async () => { await copyText(jsOrigin); toast('Origin কপি হয়েছে ✓'); };
  if (q('#copyUri')) q('#copyUri').onclick = async () => { await copyText(redirectUri); toast('Redirect URI কপি হয়েছে ✓'); };
  if (q('#openExtBrowser')) q('#openExtBrowser').onclick = () => { window.__omnikeyTg?.openExternal?.(redirectUri); toast('সিস্টেম ব্রাউজারে খোলা হচ্ছে — সেখানে Google লগইন করুন'); };
  if (q('#tgAutoSyncTog')) q('#tgAutoSyncTog').onchange = (e) => {
    window.__omnikeyTgSync?.setAutoSync?.(e.target.checked);
    toast(e.target.checked ? 'Telegram Cloud অটো-সিঙ্ক চালু হয়েছে ✅' : 'Telegram অটো-সিঙ্ক বন্ধ');
  };
  if (q('#tgSyncSave')) q('#tgSyncSave').onclick = async () => {
    const p = q('#tgCloudPassSync')?.value || '';
    try {
      await window.__omnikeyTgSync.backupNow(p, ctx.vault);
      if (p.length >= 8 && !sync.getPassphrase()) sync.setPassphrase(p);
      ctx.refreshSyncDot?.();
      window.__omnikeyTg?.haptic?.('success');
      m.close();
      toast('☁️ Telegram Cloud-এ পূর্ণ ব্যাকআপ সেভ হয়েছে ✅');
    } catch (err) { toast(err.message || 'Telegram Cloud সেভ ব্যর্থ'); }
  };
  if (q('#tgSyncLoad')) q('#tgSyncLoad').onclick = async () => {
    const p = q('#tgCloudPassSync')?.value || '';
    try {
      const res = await window.__omnikeyTgSync.restoreNow(p, ctx.vault, (v) => { ctx.vault = v; ctx.commit?.(); });
      if (p.length >= 8) sync.setPassphrase(p);
      ctx.refreshSyncDot?.();
      window.__omnikeyTg?.haptic?.('success');
      m.close();
      toast(`✅ Telegram Cloud থেকে রিস্টোর সম্পন্ন (+${res.rep?.addedAuthPro || 0} 2FA) — রিলোড হচ্ছে`);
      setTimeout(() => location.reload(), 700);
    } catch (err) { toast(err.message || 'ভুল পাসফ্রেজ বা ডেটা ত্রুটি'); }
  };
  if (q('#saveSec')) q('#saveSec').onclick = async () => {
    const val = q('#oauthSec').value.trim();
    await drive.saveOAuthClientSecret(val);
    toast(val ? 'Client Secret এনক্রিপ্ট করে সেভ হয়েছে ✓ এখন Google দিয়ে লগইন করুন' : 'Client Secret মুছে ফেলা হয়েছে');
  };
  if (q('#enterPass')) q('#enterPass').onclick = async () => { m.close(); await afterSignIn(ctx); };
  if (q('#reauth')) q('#reauth').onclick = async () => {
    try { await drive.signIn(true); m.close(); await ctx.doSync(true); toast('Google টোকেন নবায়ন হয়েছে ✅'); } catch (e) { toast(e.message); }
  };
  if (q('#reconn')) q('#reconn').onclick = async () => {
    const val = q('#oauthSec')?.value?.trim();
    if (val) await drive.saveOAuthClientSecret(val);
    if (!(await drive.loadOAuthClientSecret())) return toast('আগে নিচের বক্সে Client secret সেভ করুন');
    try { await drive.signIn(true); m.close(); await ctx.doSync(true); toast('পার্মানেন্ট লগইন চালু হয়ে গেছে 🔒✅'); } catch (e) { toast(e.message); }
  };
  if (q('#in')) q('#in').onclick = async () => {
    const val = q('#oauthSec')?.value?.trim();
    if (val) await drive.saveOAuthClientSecret(val);
    try { await drive.signIn(true); m.close(); await afterSignIn(ctx); } catch (e) { toast(e.message); }
  };
  if (q('#now')) q('#now').onclick = async () => {
    m.close();
    await ctx.doSync(true);
    if (window.__omnikeyTgSync?.isAutoSync?.()) {
      window.__omnikeyTgSync.backupNow(sync.getPassphrase(), ctx.vault).catch(() => {});
    }
  };
  if (q('#pass')) q('#pass').onclick = () => { m.close(); askPassphrase(ctx, 'change'); };
  if (q('#out')) q('#out').onclick = async () => {
    m.close();
    if (await confirmDialog('সাইন-আউট?', 'এই অ্যাপের কোডগুলো থাকবে, শুধু Google অটো-ব্যাকআপ বন্ধ হবে (Telegram Cloud সক্রিয় থাকবে)।', 'সাইন-আউট')) {
      drive.signOut(); sync.clearPassphrase(); ctx.refreshSyncDot(); toast('Google সাইন-আউট হয়েছে');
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
      download(`omnikey-full-${new Date().toISOString().slice(0, 10)}.omnikey`, JSON.stringify(env));
      localStorage.setItem('ap.lastExport', String(Date.now()));
      m.close();
      toast('পূর্ণ .omnikey ব্যাকআপ ডাউনলোড হয়েছে ✅');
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
      } else {
        const before = ctx.vault.accounts.length;
        Object.assign(ctx.vault, mergeVaults(ctx.vault, dec));
        ctx.commit(); m.close();
        toast(`রিস্টোর সম্পন্ন (+${Math.max(0, ctx.vault.accounts.length - before)}) ✅`);
      }
    } catch (e) { toast(e.message); }
  };
}

async function openDuplicateMerger(ctx) {
  // Scan AuthPro 2FA duplicates (same clean secret OR same issuer+name)
  const seenSecret = new Map();
  const authDups = [];
  for (const a of ctx.vault.accounts) {
    const key = String(a.secret || '').replace(/\s+/g, '').toUpperCase() || `${(a.issuer || '').toLowerCase()}|${(a.name || '').toLowerCase()}`;
    if (seenSecret.has(key)) authDups.push({ keep: seenSecret.get(key), drop: a });
    else seenSecret.set(key, a);
  }
  let dkInfo = { session: null, vault: null, dups: [] };
  try {
    if (!globalThis.DropKeyCrypto) await import('../dropkey/crypto.js');
    const C = globalThis.DropKeyCrypto;
    const sess = await C?.getSession?.();
    if (sess?.key) {
      const v = await C.loadVault(sess.key, sess.storageKey);
      const map = new Map();
      const dups = [];
      for (const l of (v.logins || [])) {
        const h = String(l.url || '').toLowerCase().replace(/^https?:\/\/(www\.)?/, '').split('/')[0];
        const k = `${h}|${String(l.user || '').toLowerCase().trim()}`;
        if (map.has(k)) dups.push({ keep: map.get(k), drop: l });
        else map.set(k, l);
      }
      dkInfo = { session: sess, vault: v, dups };
    }
  } catch {}

  const total = authDups.length + dkInfo.dups.length;
  const m = openModal(`
    <h3>${ic('swap')} ডুপ্লিকেট লগইন ও 2FA মার্জার</h3>
    <div class="stat-grid" style="grid-template-columns:1fr 1fr">
      <div class="stat-card"><b>${authDups.length}</b><span>ডুপ্লিকেট 2FA</span></div>
      <div class="stat-card"><b>${dkInfo.dups.length}</b><span>ডুপ্লিকেট লগইন</span></div>
    </div>
    <p class="hint" style="margin-top:8px">${total ? 'নতুন পাসওয়ার্ড/ডোমেইন সংরক্ষণ করে অতিরিক্ত ডুপ্লিকেট কপি পরিষ্কার করা হবে।' : 'কোনো ডুপ্লিকেট পাওয়া যায়নি — আপনার ভল্ট একদম পরিষ্কার ✅'}</p>
    ${total ? `<button class="btn primary block" id="mergeNow">🔀 সব ডুপ্লিকেট (${total}টি) মার্জ করুন</button>` : ''}`);
  const btn = m.el.querySelector('#mergeNow');
  if (btn) btn.onclick = async () => {
    if (authDups.length) {
      const dropIds = new Set(authDups.map((d) => d.drop.id));
      for (const { keep, drop } of authDups) {
        const dSet = new Set(`${keep.domains || ''},${drop.domains || ''}`.split(/[\s,;]+/).map((s) => s.trim()).filter(Boolean));
        keep.domains = Array.from(dSet).join(', ');
      }
      ctx.vault.accounts = ctx.vault.accounts.filter((a) => !dropIds.has(a.id));
      ctx.commit();
    }
    if (dkInfo.dups.length && dkInfo.session && globalThis.DropKeyCrypto) {
      const dropIds = new Set(dkInfo.dups.map((d) => d.drop.id));
      for (const { keep, drop } of dkInfo.dups) {
        if (Number(drop.updatedAt || 0) > Number(keep.updatedAt || 0) && drop.pass) keep.pass = drop.pass;
        if (!keep.totp && drop.totp) keep.totp = drop.totp;
      }
      dkInfo.vault.logins = dkInfo.vault.logins.filter((l) => !dropIds.has(l.id));
      await globalThis.DropKeyCrypto.saveVault(dkInfo.vault, dkInfo.session.key, dkInfo.session.salt, dkInfo.session.storageKey);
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

export function openSecurity(ctx) {
  const s = ctx.settings;
  const m = openModal(`
    <h3>${ic('lock')} সিকিউরিটি ও সেটিংস</h3>
    <div class="switch"><span>${ic('contrast','sm')} থিম মোড</span><select id="theme" style="width:auto;padding:6px 10px">
      ${['auto', 'dark', 'light'].map((t) => `<option value="${t}" ${s.theme === t ? 'selected' : ''}>${{ auto: 'অটো', dark: 'ডার্ক', light: 'লাইট' }[t]}</option>`).join('')}</select></div>
    <div class="switch"><span>${ic('skip','sm')} পরবর্তী কোড প্রিভিউ (≤৮ সে.)</span><input type="checkbox" id="nextCode" ${s.showNextCode !== false ? 'checked' : ''}></div>
    <div class="switch"><span>${ic('eyeOff','sm')} কোড লুকানো (প্রাইভেসি ব্লার)</span><input type="checkbox" id="hide" ${s.hideCodes ? 'checked' : ''}></div>
    <div class="switch"><span>${ic('eyeOff','sm')} অন্য ট্যাবে গেলে অটো প্রাইভেসি স্ক্রিন</span><input type="checkbox" id="blurTab" ${s.privacyBlurOnBlur ? 'checked' : ''}></div>
    <div class="switch"><span>${ic('copy','sm')} ট্যাপ করলে অটো-কপি</span><input type="checkbox" id="copy" ${s.autoCopy ? 'checked' : ''}></div>
    <div class="switch"><span>${ic('lock','sm')} PIN লক ${s.pinHash ? '(চালু)' : '(বন্ধ)'}</span><button class="btn sm" id="pin">${s.pinHash ? 'বন্ধ করুন' : 'সেট করুন'}</button></div>
    <div class="switch"><span>${ic('lock','sm')} অটো-লক (নিষ্ক্রিয় থাকলে)</span><select id="autoLock" style="width:auto;padding:6px 10px" ${s.pinHash ? '' : 'disabled title="আগে PIN সেট করুন"'}>
      ${[[0, 'বন্ধ'], [1, '১ মিনিট'], [5, '৫ মিনিট'], [15, '১৫ মিনিট']].map(([v, l]) => `<option value="${v}" ${(s.autoLockMin ?? 5) === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
    <div class="switch"><span>${ic('copy','sm')} কপি করা কোড ৩০ সেকেন্ডে মুছে ফেলুন</span><input type="checkbox" id="clipClear" ${s.clipClear !== false ? 'checked' : ''}></div>
    <div class="switch"><span>${ic('globe','sm')} বর্তমান সাইটের অ্যাকাউন্ট ওপরে দেখান</span><input type="checkbox" id="siteAware" ${s.siteAware !== false ? 'checked' : ''}></div>
    <div class="switch"><span>${ic('boltFull','sm')} 2FA কোড বসলে অটো-সাবমিট (Next/Verify)</span><input type="checkbox" id="autoSub2fa" ${s.autoSubmit2fa ? 'checked' : ''}></div>
    <button class="btn block" id="audit">${ic('shieldCheck','sm')} নিরাপত্তা অডিট চালান</button>`);
  const q = (x) => m.el.querySelector(x);
  q('#theme').onchange = (e) => { s.theme = e.target.value; ctx.saveSettings(); };
  q('#nextCode').onchange = (e) => { s.showNextCode = e.target.checked; ctx.saveSettings(); };
  q('#hide').onchange = (e) => { s.hideCodes = e.target.checked; ctx.saveSettings(); };
  q('#blurTab').onchange = (e) => { s.privacyBlurOnBlur = e.target.checked; ctx.saveSettings(); };
  q('#copy').onchange = (e) => { s.autoCopy = e.target.checked; ctx.saveSettings(); };
  q('#autoLock').onchange = (e) => { s.autoLockMin = Number(e.target.value); ctx.saveSettings(); };
  q('#clipClear').onchange = (e) => { s.clipClear = e.target.checked; ctx.saveSettings(); };
  q('#siteAware').onchange = (e) => { s.siteAware = e.target.checked; ctx.saveSettings(); };
  q('#autoSub2fa').onchange = (e) => { s.autoSubmit2fa = e.target.checked; ctx.saveSettings(); };
  q('#audit').onclick = () => { m.close(); ctx.openAudit(); };
  q('#pin').onclick = () => {
    m.close();
    if (s.pinHash) { s.pinHash = ''; ctx.saveSettings(); return toast('PIN লক বন্ধ হয়েছে'); }
    openPinSetup(ctx);
  };
}
