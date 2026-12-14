import { webcrypto } from 'node:crypto';
if (!globalThis.crypto) globalThis.crypto = webcrypto;

import assert from 'node:assert/strict';
import { hotp, totp, steamCode, base32Encode, base32Decode, parseOtpauth, buildOtpauth } from '../js/otp.js';
import { decodeMigration, encodeMigration } from '../js/migration.js';
import { encryptJson, decryptJson } from '../js/crypto.js';
import { mergeVaults, emptyVault, newAccount, addAccounts, deleteAccount, restoreAccount, moveAccountOrder } from '../js/store.js';
import { generateQrSvg } from '../js/qrcode-local.js';
import { computeGlobalBadge } from '../js/badge-coordinator.js';
import { computeExactAge } from '../js/smart-eligibility.js';
import { genPassword, genPassphrase } from '../js/passgen.js';
import '../dropkey/psl.js';
import '../dropkey/crypto.js';
import '../dropkey/auth.js';

let passed = 0;
const t = async (name, fn) => { await fn(); passed++; console.log('  ✓', name); };

const SHA1_SECRET = base32Encode(new TextEncoder().encode('12345678901234567890'));

await t('HOTP RFC 4226 vectors', async () => {
  assert.equal(await hotp(SHA1_SECRET, 0), '755224');
  assert.equal(await hotp(SHA1_SECRET, 9), '520489');
});

await t('TOTP RFC 6238 vector', async () => {
  assert.equal(await totp(SHA1_SECRET, { digits: 8, algorithm: 'SHA1', time: 59000 }), '94287082');
});

await t('Steam Guard 5-char code', async () => {
  assert.match(await steamCode('JBSWY3DPEHPK3PXP', { time: 1700000000000 }), /^[23456789BCDFGHJKMNPQRTVWXY]{5}$/);
});

await t('otpauth + 2-way Google migration roundtrip', () => {
  const sample = [
    { issuer: 'Google', name: 'rahim@gmail.com', secret: 'JBSWY3DPEHPK3PXP', algorithm: 'SHA1', digits: 6, type: 'totp', counter: 0 },
    { issuer: 'GitHub', name: 'rahim-dev', secret: 'GEZDGNBVGY3TQOJQ', algorithm: 'SHA256', digits: 8, type: 'totp', counter: 0 },
  ];
  const uris = encodeMigration(sample);
  const decoded = uris.flatMap((u) => decodeMigration(u));
  assert.equal(decoded.length, 2);
  assert.equal(decoded[0].issuer, 'Google');
  assert.equal(decoded[1].digits, 8);
  const parsed = parseOtpauth(buildOtpauth(sample[0]));
  assert.equal(parsed.secret, sample[0].secret);
});

await t('AES-256-GCM backup roundtrip + store trash/reorder/merge', async () => {
  const v = emptyVault();
  addAccounts(v, [
    { issuer: 'A', name: 'x', secret: 'JBSWY3DPEHPK3PXP' },
    { issuer: 'B', name: 'y', secret: 'GEZDGNBVGY3TQOJQ' },
  ]);
  assert.equal(moveAccountOrder(v, v.accounts[0].id, 1), true);
  deleteAccount(v, v.accounts[0].id);
  assert.equal(v.trash.length, 1);
  restoreAccount(v, v.trash[0]);
  assert.equal(v.accounts.length, 2);

  const env = await encryptJson(v, 'strong-passphrase', 1000);
  const dec = await decryptJson(env, 'strong-passphrase');
  assert.equal(dec.accounts.length, 2);
  assert.equal(mergeVaults(v, dec).accounts.length, 2);
});

await t('Offline MV3 QR SVG generator produces valid SVG', () => {
  const svg = generateQrSvg('otpauth://totp/Google:me@gmail.com?secret=JBSWY3DPEHPK3PXP&issuer=Google');
  assert.ok(svg.startsWith('<svg ') && svg.includes('<path d="M') && svg.endsWith('</svg>'));
});

await t('Unified badge coordinator priority & tooltip', () => {
  const b1 = computeGlobalBadge({ mailUnread: 3, safiUrgent: 2, safiOverdue: false });
  assert.equal(b1.text, '3');
  assert.equal(b1.color, '#10b981');
  assert.match(b1.title, /3টি নতুন মেইল/);
  assert.match(b1.title, /2টি ডেডলাইন/);

  const b2 = computeGlobalBadge({ mailUnread: 0, safiUrgent: 4, safiOverdue: true });
  assert.equal(b2.text, '4');
  assert.equal(b2.color, '#c8394a');

  const b3 = computeGlobalBadge({ mailUnread: 0, safiUrgent: 0 });
  assert.equal(b3.text, '');
});

await t('Exact calendar age & BD circular eligibility calculator', () => {
  const r = computeExactAge('15/03/1996', '2026-03-15');
  assert.equal(r.valid, true);
  assert.equal(r.years, 30);
  assert.equal(r.months, 0);
  assert.equal(r.days, 0);
  assert.equal(r.eligible18to30, true);
  assert.equal(r.eligible18to32, true);

  const over30 = computeExactAge('14/03/1996', '2026-03-15');
  assert.equal(over30.eligible18to30, false);
  assert.equal(over30.eligible18to32, true);

  const invalid = computeExactAge('20/10/2030', '2026-03-15');
  assert.equal(invalid.valid, false);
});

await t('AuthPro PassGen random & memorable passphrase modes', () => {
  const pw = genPassword({ len: 20, upper: true, lower: true, digits: true, symbols: true, noAmb: true });
  assert.equal(pw.length, 20);
  assert.match(pw, /[A-Z]/);
  assert.match(pw, /[a-z]/);
  assert.match(pw, /[0-9]/);

  const phrase = genPassphrase({ words: 4, sep: '-', addDigit: true });
  assert.equal(phrase.split('-').length, 4);
  assert.match(phrase, /\d{2}/);
});

await t('DropKey regex siteRules, phishing detector, constraints & sync merge', async () => {
  const C = globalThis.DropKeyCrypto;
  const A = globalThis.DropKeyAuth;

  const login = { id: '1', name: 'Portal', url: 'https://auth.example.com/login', uris: ['https://auth.example.com/login'] };
  const rules = { 'auth.example.com': { fillMode: 'always', matchMode: 'regex', pattern: '^https://auth\\.example\\.com/login' } };
  assert.equal(C.loginMatchesHost(login, 'auth.example.com', 'https://auth.example.com/login', rules), true);
  assert.equal(C.loginMatchesHost(login, 'auth.example.com', 'https://auth.example.com/settings', rules), false);

  const invalidRules = { 'auth.example.com': { fillMode: 'always', matchMode: 'regex', pattern: '[unclosed' } };
  assert.equal(C.loginMatchesHost(login, 'auth.example.com', 'https://auth.example.com/login', invalidRules), false);

  const constrained = C.generateForConstraints({ minLength: 10, maxLength: 12, pattern: '^[A-Za-z0-9]+$' });
  assert.ok(constrained.length >= 10 && constrained.length <= 12);
  assert.match(constrained, /^[A-Za-z0-9]+$/);

  assert.equal(C.detectPhishingLookalike('https://paypa1.com/login', []).suspicious, true);
  assert.equal(C.detectPhishingLookalike('https://paypal.com/login', []).suspicious, false);

  const merged = A.mergeLoginRecord(
    { id: '1', user: 'old@x.com', pass: 'oldpw', updatedAt: 100, fieldTimestamps: { user: 100, pass: 100 } },
    { id: '1', user: 'old@x.com', pass: 'newpw', updatedAt: 200, fieldTimestamps: { user: 100, pass: 200 } }
  );
  assert.equal(merged.pass, 'newpw');
  assert.equal(merged.fieldTimestamps.pass, 200);
});

await t('DropKey auto-lock alarm naming & Safi blank PII-free default profile', async () => {
  const localMem = {};
  const sessionMem = {};
  const alarmsCreated = [];
  globalThis.chrome = {
    storage: {
      local: {
        get: async (k) => (typeof k === 'string' ? { [k]: localMem[k] } : Array.isArray(k) ? Object.fromEntries(k.map((x) => [x, localMem[x]])) : { ...localMem }),
        set: async (obj) => { Object.assign(localMem, obj); },
        remove: async (keys) => { for (const k of (Array.isArray(keys) ? keys : [keys])) delete localMem[k]; },
      },
      session: {
        get: async (k) => (typeof k === 'string' ? { [k]: sessionMem[k] } : { ...sessionMem }),
        set: async (obj) => { Object.assign(sessionMem, obj); },
        remove: async (keys) => { for (const k of (Array.isArray(keys) ? keys : [keys])) delete sessionMem[k]; },
      },
      onChanged: { addListener: () => {} },
    },
    alarms: {
      create: (name, info) => alarmsCreated.push({ name, info }),
      get: async () => null,
      onAlarm: { addListener: () => {} },
    },
    action: {
      setBadgeText: async () => {},
      setBadgeBackgroundColor: async () => {},
      setTitle: async () => {},
    },
    runtime: {
      onInstalled: { addListener: () => {} },
      onStartup: { addListener: () => {} },
      onMessage: { addListener: () => {} },
      sendMessage: () => Promise.resolve(),
    },
    notifications: { onClicked: { addListener: () => {} } },
    commands: { onCommand: { addListener: () => {} } },
  };

  const C = globalThis.DropKeyCrypto;
  const initRes = await C.initAccountVault({ provider: 'local', sub: 'test-sub' });
  await C.enableMasterPassword('StrongMaster#123', { ...initRes, sub: 'test-sub', storageKey: 'dropkey_vault_v8_test-sub', account: { sub: 'test-sub' } }, 10);
  assert.ok(alarmsCreated.some((a) => a.name === 'dropkey_autolock'), 'Alarm name must be dropkey_autolock');
  const sess = await C.getSession();
  assert.equal(sess.masterLockedMode, true);
  assert.equal(sess.masterProtected, true);
  await C.lockVaultNow();
  assert.equal(await C.getSession(), null);
  await assert.rejects(() => C.unlockWithMasterPassword('WrongPass!'));
  const unlocked = await C.unlockWithMasterPassword('StrongMaster#123');
  assert.ok(unlocked.key);
  assert.ok(alarmsCreated.filter((a) => a.name === 'dropkey_autolock').length >= 2);

  const { safiHandlers } = await import('../safi/bg-safi.js');
  const st = await safiHandlers.GET_STATE();
  assert.equal(st.ok, true);
  assert.equal(st.profile.fullName.en, '');
  assert.equal(st.profile.nid.en, '');
  assert.equal(st.profile.birthRegistration.en, '');
});

await t('Mini App TempMail isolation keeps tg_ clientId separate from Chrome Extension backup', async () => {
  const storeMem = { clientId: 'tg_123456', activeAddr: 'botuser@safix.tech' };
  const prevChrome = globalThis.chrome;
  const prevWindow = globalThis.window;
  globalThis.window = { __omnikeyTg: { isTelegram: true, user: { id: 123456 } } };
  globalThis.chrome = {
    storage: {
      local: {
        get: (keys, cb) => {
          const out = {};
          const list = Array.isArray(keys) ? keys : Object.keys(storeMem);
          for (const k of list) if (k in storeMem) out[k] = structuredClone(storeMem[k]);
          if (cb) cb(out);
          return Promise.resolve(out);
        },
        set: (obj, cb) => {
          Object.assign(storeMem, structuredClone(obj));
          if (cb) cb();
          return Promise.resolve();
        },
      },
    },
  };
  try {
    const { buildUnifiedPayload, restoreUnifiedBundle } = await import('../js/unified-backup.js');
    const mockCtx = { vault: { v: 1, accounts: [], deleted: {}, trash: [], groups: [], meta: {} }, onAuthProRestored: () => {} };
    const { bundle } = await buildUnifiedPayload(mockCtx);
    assert.equal(bundle.payload.tempmail.clientId, '');
    await restoreUnifiedBundle(mockCtx, {
      payload: {
        tempmail: { clientId: 'ext_dadcdae2840b34deb858e9dd12f42036' },
      },
    }, { restoreTempMailClientId: true });
    assert.equal(storeMem.clientId, 'tg_123456');
  } finally {
    globalThis.chrome = prevChrome;
    globalThis.window = prevWindow;
  }
});

console.log(`\n${passed} extension tests passed`);
