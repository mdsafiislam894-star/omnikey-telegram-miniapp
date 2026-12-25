// NEXUS All-in-One Add-Account Flows:
// Capture Active Tab QR, Image QR, Camera QR, Google Auth Import, Universal Smart Paste (otpauth://, migration://, OR raw secret like I667I52CRMHNIRUU),
// and All-in-One Manual Add with Brand Presets, Live OTP Preview, Recovery Codes & Custom Domain Binding.

import { openModal, esc, toast, formatCode, copyText } from './ui.js';
import { parseOtpauth, isValidSecret, generateCode, secondsLeft, isHexSecret, cleanBase32 } from './otp.js';
import { decodeMigration, isMigrationUri } from './migration.js';
import { addAccounts, sameSecret, parseBackupCodesText, findExistingAccountMatch, replaceAccountSecretInPlace } from './store.js';
import { captureTabQr, startCamera, scanImageFile, launchScreenQrSnipper } from './scanner-ext.js';
import { getActiveHost } from './site.js';
import { ic } from './icons.js';

const BRAND_PRESETS = [
  { label: 'GitHub', issuer: 'GitHub', group: 'GitHub', domains: 'github.com', type: 'totp', digits: 6, algorithm: 'SHA1', period: 30 },
  { label: 'Google', issuer: 'Google', group: 'Google', domains: 'google.com, accounts.google.com', type: 'totp', digits: 6, algorithm: 'SHA1', period: 30 },
  { label: 'Binance', issuer: 'Binance', group: 'Binance', domains: 'binance.com', type: 'totp', digits: 6, algorithm: 'SHA1', period: 30 },
  { label: 'Facebook', issuer: 'Facebook', group: 'Social', domains: 'facebook.com', type: 'totp', digits: 6, algorithm: 'SHA1', period: 30 },
  { label: 'Microsoft', issuer: 'Microsoft', group: 'Work', domains: 'microsoft.com, live.com', type: 'totp', digits: 6, algorithm: 'SHA1', period: 30 },
  { label: 'Discord', issuer: 'Discord', group: 'Social', domains: 'discord.com', type: 'totp', digits: 6, algorithm: 'SHA1', period: 30 },
  { label: 'Steam', issuer: 'Steam', group: 'Gaming', domains: 'steampowered.com', type: 'steam', digits: 5, algorithm: 'SHA1', period: 30 },
  { label: 'AWS', issuer: 'AWS', group: 'Cloud', domains: 'aws.amazon.com', type: 'totp', digits: 6, algorithm: 'SHA1', period: 30 },
];

export function parseTextAccounts(text) {
  const raw = String(text || '').trim();
  if (!raw) throw new Error('কিছু পেস্ট করুন');
  if (isMigrationUri(raw)) return decodeMigration(raw);
  if (/^otpauth:\/\//i.test(raw)) return [parseOtpauth(raw)];

  // Support "Issuer:Name:SECRET" or "Issuer | Name | SECRET"
  const parts = raw.split(/\s*[:|,]\s*/).filter(Boolean);
  if (parts.length >= 2) {
    const maybeSecret = parts[parts.length - 1].replace(/\s+/g, '');
    if (isValidSecret(maybeSecret)) {
      const secret = isHexSecret(maybeSecret) ? maybeSecret : cleanBase32(maybeSecret);
      return [{
        type: 'totp',
        issuer: parts[0],
        name: parts.length >= 3 ? parts[1] : '',
        secret,
        algorithm: 'SHA1',
        digits: 6,
        period: 30,
      }];
    }
  }

  // Raw secret key directly (e.g. GitHub key "I667I52CRMHNIRUU")
  if (isValidSecret(raw)) {
    const secret = isHexSecret(raw) ? raw.trim() : cleanBase32(raw);
    return [{ type: 'totp', issuer: '', name: '', secret, algorithm: 'SHA1', digits: 6, period: 30, _rawOnly: true }];
  }

  throw new Error('বৈধ otpauth লিংক, Google export QR অথবা Base32/Hex Secret Key দিন');
}

async function offerSmartReplaceIfMatched(ctx, incoming, onDone = null) {
  if (ctx.vault.accounts.some((x) => sameSecret(x, incoming))) {
    toast('এই অ্যাকাউন্ট আগেই যোগ করা আছে');
    return true;
  }
  const existing = findExistingAccountMatch(ctx.vault, incoming);
  if (!existing) return false;

  let oldCode = '······';
  let newCode = '······';
  try { oldCode = await generateCode(existing, Date.now()); } catch {}
  try { newCode = await generateCode(incoming, Date.now()); } catch {}
  const backupCnt = Array.isArray(existing.backupCodes) ? existing.backupCodes.length : 0;
  const label = existing.issuer ? `${existing.issuer}${existing.name ? ` · ${existing.name}` : ''}` : (existing.name || 'Account');

  const m = openModal(`
    <h3>${ic('refresh')} আগের 2FA আপডেট করবেন?</h3>
    <p class="hint">একই অ্যাকাউন্ট (<b>${esc(label)}</b>) আগে থেকেই ভল্টে আছে${backupCnt ? ` — যেখানে <b>${backupCnt}টি রিকভারি কোড</b> ও সব সেটিংস সেভ করা আছে` : ''}।</p>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:10px 0">
      <div class="stat-card" style="text-align:center"><small>আগের কোড</small><b style="font-family:monospace;font-size:17px">${esc(formatCode(oldCode))}</b></div>
      <div class="stat-card" style="text-align:center;border-color:var(--accent)"><small>নতুন কোড</small><b style="font-family:monospace;font-size:17px;color:var(--accent)">${esc(formatCode(newCode))}</b></div>
    </div>
    <button type="button" class="btn primary block" id="srReplace">✅ কনফার্ম — শুধু 2FA আপডেট করুন</button>
    <div class="row" style="margin-top:8px">
      <button type="button" class="btn sm" id="srPending">⏳ পেন্ডিং রাখুন</button>
      <button type="button" class="btn sm" id="srSeparate">➕ আলাদা যোগ করুন</button>
    </div>`);

  m.el.querySelector('#srReplace').onclick = () => {
    replaceAccountSecretInPlace(ctx.vault, existing.id, incoming);
    ctx.commit();
    m.close();
    if (newCode !== '······') copyText(newCode, true).catch(() => {});
    toast(backupCnt
      ? `✅ 2FA আপডেট হয়েছে — ${backupCnt}টি রিকভারি কোড ও সব তথ্য অক্ষুণ্ণ!`
      : '✅ আগের সব তথ্য অক্ষুণ্ণ রেখে শুধু 2FA আপডেট হয়েছে!');
    onDone?.('replaced');
  };
  m.el.querySelector('#srPending').onclick = async () => {
    try {
      const [tab] = await chrome.tabs?.query?.({ active: true, currentWindow: true }) || [];
      const host = tab?.url && /^https?:/i.test(tab.url) ? new URL(tab.url).hostname.replace(/^www\./, '').toLowerCase() : '';
      await chrome.runtime?.sendMessage?.({ type: 'STAGE_PENDING_2FA_ROTATION', targetId: existing.id, newAccount: incoming, hostname: host });
    } catch {}
    if (newCode !== '······') copyText(newCode, true).catch(() => {});
    m.close();
    toast(`🔄 নতুন কোড ${newCode} কপি হয়েছে — পেজে Verify করলেই অটো সেভ হবে!`);
    onDone?.('pending');
  };
  m.el.querySelector('#srSeparate').onclick = () => {
    addAccounts(ctx.vault, [incoming]);
    ctx.commit();
    m.close();
    toast('আলাদা নতুন কার্ড হিসেবে যোগ হয়েছে ✓');
    onDone?.('added');
  };
  return true;
}

export async function handleText(ctx, text) {
  const list = parseTextAccounts(text);
  if (list.length === 1 && !list[0]._rawOnly) {
    const handled = await offerSmartReplaceIfMatched(ctx, list[0]);
    if (handled) return 1;
  }
  const { added, skipped } = addAccounts(ctx.vault, list);
  ctx.commit();
  toast(`${added}টি যোগ হয়েছে` + (skipped ? `, ${skipped}টি আগে থেকেই ছিল` : ''));
  return added;
}

export function openImportPreview(ctx, accounts, sourceLabel = 'ইমপোর্ট প্রিভিউ') {
  if (!accounts.length) return toast('কোনো অ্যাকাউন্ট পাওয়া যায়নি');
  if (accounts.length === 1 && accounts[0]._rawOnly) {
    return openManual(ctx, { secret: accounts[0].secret });
  }
  if (accounts.length === 1) {
    offerSmartReplaceIfMatched(ctx, accounts[0]).then((handled) => {
      if (handled) return;
      const { added } = addAccounts(ctx.vault, accounts);
      ctx.commit();
      toast(added ? '১টি অ্যাকাউন্ট যোগ হয়েছে ✅' : 'এই অ্যাকাউন্ট আগেই যোগ করা আছে');
    });
    return;
  }
  const items = accounts.map((a, idx) => ({ a, idx, dup: ctx.vault.accounts.some((x) => sameSecret(x, a)) }));
  const m = openModal(`
    <h3>${ic('download')} ${esc(sourceLabel)} <span class="badge-count">${items.length}</span></h3>
    <p class="hint">যে অ্যাকাউন্টগুলো যোগ করতে চান সেগুলো সিলেক্ট রাখুন।</p>
    <div class="check-list">
      ${items.map(({ a, idx, dup }) => `
        <label class="check-item">
          <input type="checkbox" data-idx="${idx}" ${dup ? '' : 'checked'}>
          <div class="ci-info">
            <b>${esc(a.issuer || a.name || 'Unnamed')}</b>
            <small>${esc(a.issuer ? a.name : '')} ${dup ? '• আগে থেকেই আছে' : ''}</small>
          </div>
          <span class="tag">${esc((a.type || 'totp').toUpperCase())}</span>
        </label>`).join('')}
    </div>
    <div class="row">
      <button class="btn" id="cancel">বাতিল</button>
      <button class="btn primary" id="confirm">যোগ করুন</button>
    </div>`);
  m.el.querySelector('#cancel').onclick = () => m.close();
  m.el.querySelector('#confirm').onclick = () => {
    const chosen = [];
    m.el.querySelectorAll('input[type=checkbox]:checked').forEach((cb) => chosen.push(accounts[+cb.dataset.idx]));
    if (!chosen.length) return toast('কমপক্ষে একটি সিলেক্ট করুন');
    const { added, skipped } = addAccounts(ctx.vault, chosen);
    ctx.commit();
    m.close();
    toast(`${added}টি যোগ হয়েছে ✅` + (skipped ? ` (${skipped}টি ডুপ্লিকেট বাদ)` : ''));
  };
}

export function openAddMenu(ctx) {
  const m = openModal(`
    <h3>অ্যাকাউন্ট যোগ করুন</h3>
    <button class="menu-item" data-a="manual"><span class="ico">${ic('keyboard')}</span><span>যেকোনো 2FA Secret Key যোগ করুন<small>GitHub, Google, Steam, HOTP, mOTP, Backup Code সহ</small></span></button>
    <button class="menu-item" data-a="tabqr"><span class="ico">${ic('monitor')}</span><span>বর্তমান ট্যাবের QR স্ক্যান<small>স্ক্রিনে থাকা যেকোনো 2FA QR ১ ক্লিকে স্ক্যান করুন</small></span></button>
    <button class="menu-item" data-a="paste"><span class="ico">${ic('copy')}</span><span>স্মার্ট পেস্ট (কোড / লিংক)<small>Secret Key (I667…), otpauth:// বা Google Export</small></span></button>
    <button class="menu-item" data-a="image"><span class="ico">${ic('image')}</span><span>ছবি / স্ক্রিনশট থেকে<small>QR-এর ছবি দিন (Google Export QR সহ)</small></span></button>
    <button class="menu-item" data-a="gaexport"><span class="ico">${ic('upload')}</span><span>Google Authenticator থেকে ইমপোর্ট<small>ধাপে ধাপে গাইড + ব্যাচ প্রিভিউ</small></span></button>
    <button class="menu-item" data-a="scan"><span class="ico">${ic('camera')}</span><span>ক্যামেরা দিয়ে QR স্ক্যান</span></button>
    <input type="file" id="file" accept="image/*" multiple class="hidden">`);

  m.el.querySelectorAll('[data-a]').forEach((b) => (b.onclick = async () => {
    const a = b.dataset.a;
    if (a === 'image') return m.el.querySelector('#file').click();
    m.close();
    if (a === 'tabqr') {
      try {
        await launchScreenQrSnipper();
        toast('পেজের QR কোডের উপর মাউস দিয়ে টেনে সিলেক্ট করুন 📷');
        if (window.innerWidth <= 450) setTimeout(() => window.close(), 180);
      } catch {
        try {
          const texts = await captureTabQr();
          const collected = [];
          for (const t of texts) { try { collected.push(...parseTextAccounts(t)); } catch {} }
          if (!collected.length) return toast('বৈধ 2FA QR পাওয়া যায়নি');
          openImportPreview(ctx, collected, 'ট্যাব স্ক্রিন QR');
        } catch (e) { toast(e.message); }
      }
      return;
    }
    ({ scan: () => openScan(ctx), paste: () => openPaste(ctx), manual: () => openManual(ctx), gaexport: () => openGAGuide(ctx) })[a]?.();
  }));

  m.el.querySelector('#file').onchange = async (e) => {
    const collected = [];
    let fail = 0;
    for (const f of e.target.files) {
      try { collected.push(...parseTextAccounts(await scanImageFile(f))); } catch (err) { fail++; toast(err.message); }
    }
    m.close();
    if (collected.length) openImportPreview(ctx, collected, 'QR ছবি থেকে ইমপোর্ট');
    else if (fail) toast('কোনো বৈধ QR পাওয়া যায়নি');
  };
}

export function openScan(ctx) {
  let cam;
  const m = openModal(`
    <h3>ক্যামেরা QR স্ক্যান</h3>
    <video class="cam" playsinline muted></video>
    <p class="hint" id="st">QR কোডটা ক্যামেরার সামনে ধরুন।</p>
    <div class="row"><button class="btn primary" id="done">শেষ</button></div>`, { onClose: () => cam?.stop() });
  let total = 0;
  startCamera(m.el.querySelector('video'), async (text) => {
    try {
      const added = Number(await handleText(ctx, text)) || 0;
      total += added;
      const stEl = m.el.querySelector('#st');
      if (stEl) stEl.textContent = `এখন পর্যন্ত ${total}টি যোগ হয়েছে।`;
    } catch {}
  }).then((c) => (cam = c)).catch((e) => {
    m.el.querySelector('#st').textContent = 'ক্যামেরা চালু হয়নি: ' + e.message;
  });
  m.el.querySelector('#done').onclick = () => m.close();
}

export function openPaste(ctx) {
  const m = openModal(`
    <h3>স্মার্ট পেস্ট</h3>
    <div class="field"><textarea id="t" rows="4" placeholder="যেকোনো Secret Key (যেমন: I667I52CRMHNIRUU), otpauth://totp/..., অথবা otpauth-migration://..."></textarea></div>
    <p class="hint">এক বা একাধিক লাইনে Secret Key, <code>Issuer:Name:SECRET</code> বা <code>otpauth://</code> লিংক দিন।</p>
    <button class="btn primary block" id="ok">পরবর্তী</button>`);
  m.el.querySelector('#ok').onclick = () => {
    const lines = m.el.querySelector('#t').value.split(/\s*\n\s*/).filter(Boolean);
    const collected = [];
    try {
      for (const l of lines) collected.push(...parseTextAccounts(l));
      m.close();
      openImportPreview(ctx, collected, 'স্মার্ট পেস্ট ইমপোর্ট');
    } catch (e) { toast(e.message); }
  };
}

export function openManual(ctx, prefill = {}) {
  const groups = ctx.vault.groups || [];
  let previewTimer = null;
  const m = openModal(`
    <h3>${ic('shieldCheck')} নতুন 2FA অ্যাকাউন্ট</h3>
    <div class="nx-presets">
      ${BRAND_PRESETS.map((p, i) => `<button type="button" class="nx-preset-chip" data-pr="${i}">${esc(p.label)}</button>`).join('')}
    </div>
    <div class="field"><label>Secret Key (Base32 / Hex / otpauth লিংক)</label><input id="secret" value="${esc(prefill.secret || '')}" autocapitalize="characters" autocomplete="off" placeholder="যেমন: I667I52CRMHNIRUU"></div>
    <div id="livePrev" class="nx-live-prev hidden">
      <span>লাইভ কোড প্রিভিউ</span>
      <strong id="liveCode">······</strong>
      <small id="liveSec">30s</small>
    </div>
    <div class="row">
      <div class="field"><label>সার্ভিসের নাম (Issuer)</label><input id="issuer" value="${esc(prefill.issuer || '')}" placeholder="GitHub, Google, Binance…"></div>
      <div class="field"><label>অ্যাকাউন্ট / ইমেইল</label><input id="name" value="${esc(prefill.name || '')}" placeholder="me@gmail.com"></div>
    </div>
    <div class="row">
      <div class="field"><label>2FA ধরন (All-in-One)</label>
        <select id="type">
          <option value="totp">TOTP (Standard / GitHub / Google)</option>
          <option value="hotp">HOTP (Counter-based)</option>
          <option value="steam">Steam Guard (5-char)</option>
          <option value="motp">mOTP (Mobile-OTP)</option>
          <option value="blizzard">Blizzard (8-digit)</option>
          <option value="yandex">Yandex (8-digit SHA256)</option>
        </select>
      </div>
      <div class="field"><label>গ্রুপ</label><input id="group" list="mgl" placeholder="GitHub / Work">
        <datalist id="mgl">${groups.map((g) => `<option value="${esc(g)}">`).join('')}</datalist>
      </div>
    </div>
    <div class="row hidden" id="extraRow">
      <div class="field hidden" id="pinWrap"><label>mOTP PIN</label><input id="pin" placeholder="1234" autocomplete="off"></div>
      <div class="field hidden" id="cntWrap"><label>শুরুর Counter</label><input id="counter" type="number" value="0" min="0"></div>
    </div>
    <details class="glass-details" style="margin-bottom:10px">
      <summary>${ic('key')} ব্যাকআপ / রিকভারি কোড ও অ্যাডভান্স অপশন</summary>
      <div style="margin-top:8px">
        <div class="field"><label>ব্যাকআপ / রিকভারি কোড (প্রতি লাইনে ১টি)</label><textarea id="backups" rows="3" placeholder="যেমন:&#10;a1b2c-d3e4f&#10;98765-43210"></textarea></div>
        <div class="field"><label>কাস্টম ওয়েবসাইট ডোমেইন (অটো-ফিলের জন্য)</label><input id="domains" placeholder="যেমন: github.com, gist.github.com"></div>
        <div class="row">
          <div class="field"><label>ডিজিট</label><select id="digits"><option>6</option><option>7</option><option>8</option><option>5</option></select></div>
          <div class="field"><label>অ্যালগরিদম</label><select id="algorithm"><option>SHA1</option><option>SHA256</option><option>SHA512</option></select></div>
          <div class="field"><label>পিরিয়ড (সে.)</label><input id="period" type="number" value="30" min="5" max="300"></div>
        </div>
      </div>
    </details>
    <button class="btn primary block" id="ok">অ্যাকাউন্ট সেভ করুন</button>`, {
    onClose: () => { if (previewTimer) clearInterval(previewTimer); },
  });

  const q = (id) => m.el.querySelector('#' + id);
  const g = (id) => q(id).value.trim();

  const syncTypeFields = () => {
    const t = g('type');
    q('pinWrap').classList.toggle('hidden', t !== 'motp');
    q('cntWrap').classList.toggle('hidden', t !== 'hotp');
    q('extraRow').classList.toggle('hidden', t !== 'motp' && t !== 'hotp');
    if (t === 'steam') { q('digits').value = '5'; q('period').value = '30'; q('algorithm').value = 'SHA1'; }
    else if (t === 'blizzard' || t === 'yandex') {
      q('digits').value = '8';
      q('period').value = '30';
      if (t === 'yandex') q('algorithm').value = 'SHA256';
    } else if (t === 'motp') {
      q('digits').value = '6';
      q('period').value = '10';
    } else {
      q('digits').value = '6';
      q('period').value = '30';
      q('algorithm').value = 'SHA1';
    }
  };

  const updateLivePreview = async () => {
    const raw = g('secret');
    // Auto-parse if user pastes a full otpauth:// link right into the secret box!
    if (/^otpauth:\/\//i.test(raw)) {
      try {
        const p = parseOtpauth(raw);
        q('secret').value = p.secret;
        if (p.issuer && !g('issuer')) q('issuer').value = p.issuer;
        if (p.name && !g('name')) q('name').value = p.name;
        q('type').value = p.type || 'totp';
        q('digits').value = String(p.digits || 6);
        q('algorithm').value = p.algorithm || 'SHA1';
        q('period').value = String(p.period || 30);
        syncTypeFields();
        toast('otpauth লিংক অটো-পার্স হয়েছে ✨');
      } catch {}
    }
    const sec = g('secret');
    const type = g('type');
    if (!isValidSecret(sec, type)) {
      q('livePrev').classList.add('hidden');
      return;
    }
    try {
      const cleanSec = type === 'motp' ? sec : (isHexSecret(sec) ? sec : cleanBase32(sec));
      const period = +g('period') || (type === 'motp' ? 10 : 30);
      const code = await generateCode({
        type, secret: cleanSec, pin: g('pin'), counter: +g('counter') || 0,
        digits: type === 'steam' ? 5 : (+g('digits') || 6), algorithm: g('algorithm') || 'SHA1', period,
      });
      q('liveCode').textContent = formatCode(code);
      q('liveSec').textContent = type === 'hotp' ? 'HOTP' : `${secondsLeft(period)}s`;
      q('livePrev').classList.remove('hidden');
    } catch {
      q('livePrev').classList.add('hidden');
    }
  };

  m.el.querySelectorAll('[data-pr]').forEach((btn) => (btn.onclick = () => {
    const p = BRAND_PRESETS[+btn.dataset.pr];
    q('issuer').value = p.issuer;
    q('group').value = p.group;
    q('domains').value = p.domains;
    q('type').value = p.type;
    q('digits').value = String(p.digits);
    q('algorithm').value = p.algorithm;
    q('period').value = String(p.period);
    syncTypeFields();
    updateLivePreview();
    q('name').focus();
  }));

  q('type').addEventListener('change', () => { syncTypeFields(); updateLivePreview(); });
  ['secret', 'digits', 'algorithm', 'period', 'pin', 'counter'].forEach((id) => {
    q(id).addEventListener('input', updateLivePreview);
    q(id).addEventListener('change', updateLivePreview);
  });
  previewTimer = setInterval(updateLivePreview, 1000);
  syncTypeFields();
  updateLivePreview();
  if (!g('domains')) {
    const syncHost = String(prefill.domains || '').trim();
    if (syncHost) {
      q('domains').value = syncHost;
    } else if (typeof chrome !== 'undefined' && chrome.tabs?.query) {
      getActiveHost().then((h) => {
        const clean = String(h || '').replace(/^www\./, '').trim();
        if (clean && !q('domains').value.trim()) q('domains').value = clean;
      }).catch(() => {});
    }
  }

  q('ok').onclick = async () => {
    const type = g('type');
    const rawSec = g('secret');
    if (!isValidSecret(rawSec, type)) return toast('Secret key সঠিক নয়');
    if (!g('issuer') && !g('name')) return toast('সার্ভিস বা অ্যাকাউন্টের নাম লিখুন');
    const secret = type === 'motp' ? rawSec : (isHexSecret(rawSec) ? rawSec : cleanBase32(rawSec));
    const group = g('group');
    if (group && !ctx.vault.groups.includes(group)) ctx.vault.groups.push(group);
    const backupCodes = parseBackupCodesText(g('backups'));
    const incoming = {
      issuer: g('issuer'),
      name: g('name'),
      secret,
      type,
      pin: g('pin'),
      counter: +g('counter') || 0,
      group,
      domains: g('domains'),
      backupCodes,
      digits: type === 'steam' ? 5 : (+g('digits') || 6),
      algorithm: g('algorithm') || 'SHA1',
      period: +g('period') || (type === 'motp' ? 10 : 30),
    };
    const handled = await offerSmartReplaceIfMatched(ctx, incoming, () => m.close());
    if (handled) return;
    const { added, skipped } = addAccounts(ctx.vault, [incoming]);
    if (!added) {
      return toast(skipped ? 'এই অ্যাকাউন্টটি আগে থেকেই সেভ আছে' : 'অ্যাকাউন্ট যোগ করা যায়নি');
    }
    ctx.commit();
    m.close();
    toast(backupCodes.length ? `অ্যাকাউন্ট ও ${backupCodes.length}টি রিকভারি কোড সেভ হয়েছে ✅` : 'যোগ হয়েছে ✅');
  };
}

export function openGAGuide(ctx) {
  const m = openModal(`
    <h3>${ic('upload')} Google Authenticator থেকে ইমপোর্ট</h3>
    <ol class="hint" style="padding-left:18px;line-height:1.7">
      <li>ফোনে <b>Google Authenticator</b> খুলুন → <b>Transfer accounts → Export accounts</b></li>
      <li>Export QR-এর স্ক্রিনশট পিসিতে নিয়ে <b>${ic('image', 'sm')} ছবি দিন</b> চাপুন, অথবা ক্যামেরায় স্ক্যান করুন।</li>
    </ol>
    <div class="row"><button class="btn primary" id="p">${ic('image', 'sm')} ছবি দিন</button><button class="btn" id="s">${ic('camera', 'sm')} ক্যামেরা</button></div>
    <input type="file" id="file" accept="image/*" multiple class="hidden">`);
  m.el.querySelector('#s').onclick = () => { m.close(); openScan(ctx); };
  m.el.querySelector('#p').onclick = () => m.el.querySelector('#file').click();
  m.el.querySelector('#file').onchange = async (e) => {
    const collected = [];
    for (const f of e.target.files) {
      try { collected.push(...parseTextAccounts(await scanImageFile(f))); } catch (err) { toast(err.message); }
    }
    m.close();
    if (collected.length) openImportPreview(ctx, collected, 'Google Authenticator ইমপোর্ট');
  };
}
