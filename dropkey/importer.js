/**
 * DropKey Pro v10.0.0 — Universal Password, Passkey & Multi-Format Importer / Exporter
 * - Supports: Google CSV, Bitwarden JSON/CSV, LastPass CSV, 1Password CSV, Firefox CSV, Microsoft Edge CSV, KeePass 2.x XML, DropKey Encrypted Backup
 * - Exports password column verbatim (never prepends apostrophe to passwords)
 * - Timestamp-aware mergeIntoVault (older backup never overwrites newer local password)
 */
(function (root) {
  'use strict';

  function parseCSV(text) {
    const rows = [];
    let row = [], field = '', inQuotes = false;
    const clean = String(text || '').replace(/^\uFEFF/, '');
    for (let i = 0; i < clean.length; i++) {
      const ch = clean[i], next = clean[i + 1];
      if (inQuotes) {
        if (ch === '"' && next === '"') { field += '"'; i++; }
        else if (ch === '"') inQuotes = false;
        else field += ch;
      } else {
        if (ch === '"') inQuotes = true;
        else if (ch === ',') { row.push(field); field = ''; }
        else if (ch === '\r' && next === '\n') { row.push(field); rows.push(row); row = []; field = ''; i++; }
        else if (ch === '\n' || ch === '\r') { row.push(field); rows.push(row); row = []; field = ''; }
        else field += ch;
      }
    }
    if (field.length > 0 || row.length > 0) { row.push(field); rows.push(row); }
    return rows.filter(r => r.some(cell => cell.trim() !== ''));
  }

  function prettifyAndroidApp(androidUri) {
    const m = String(androidUri || '').match(/@([^/]+)/) || String(androidUri || '').match(/^androidapp:\/\/([^/]+)/);
    if (!m) return { pkg: androidUri, display: androidUri };
    const pkg = m[1];
    const parts = pkg.split('.').filter(p => !['com', 'org', 'net', 'io', 'app', 'android'].includes(p.toLowerCase()));
    const label = parts.length ? parts[0].charAt(0).toUpperCase() + parts[0].slice(1) : pkg;
    return { pkg: 'androidapp://' + pkg, display: label };
  }

  function b64UrlToStdB64(str) {
    const s = String(str || '').replace(/-/g, '+').replace(/_/g, '/').replace(/\s+/g, '');
    return s + '='.repeat((4 - (s.length % 4)) % 4);
  }

  function normalizeCredIdToB64Url(id) {
    const s = String(id || '').trim();
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s) && root.DropKeyCrypto) {
      const hex = s.replace(/-/g, '');
      const bytes = new Uint8Array(16);
      for (let i = 0; i < 16; i++) bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
      return root.DropKeyCrypto.toB64Url(bytes);
    }
    return s.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function makeLogin(fields) {
    const now = Date.now();
    const uris = Array.isArray(fields.uris) ? fields.uris.filter(Boolean) : [];
    let primaryUrl = (fields.url || uris[0] || '').trim();
    let androidPackage = (fields.androidPackage || '').trim();
    let name = (fields.name || '').trim();

    if (/^android(app)?:\/\//i.test(primaryUrl)) {
      const info = prettifyAndroidApp(primaryUrl);
      if (!androidPackage) androidPackage = info.pkg;
      if (!name || /^android/i.test(name)) name = info.display;
    }

    const allUris = Array.from(new Set([primaryUrl, ...uris].filter(Boolean)));
    const hostLabel = root.DropKeyCrypto ? root.DropKeyCrypto.extractHost(primaryUrl) : primaryUrl;

    return {
      id: fields.id || crypto.randomUUID(),
      name: (name || hostLabel || 'Untitled Account').trim(),
      url: primaryUrl,
      uris: allUris,
      androidPackage,
      user: (fields.user || '').trim(),
      pass: fields.pass || '',
      totp: (fields.totp || '').trim(),
      note: (fields.note || '').trim(),
      folder: (fields.folder || '').trim(),
      tags: Array.isArray(fields.tags) ? fields.tags : [],
      profileId: fields.profileId || 'personal',
      customFields: Array.isArray(fields.customFields) ? fields.customFields : [],
      favorite: Boolean(fields.favorite),
      createdAt: Number(fields.createdAt) || now,
      updatedAt: Number(fields.updatedAt) || now,
      history: Array.isArray(fields.history) ? fields.history : []
    };
  }

  function decodeXmlEntities(str) {
    return String(str || '')
      .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"').replace(/&apos;/g, "'");
  }

  // KeePass 2.x XML Importer (works both in browser and Node without DOMParser dependency)
  function detectAndParseKeePassXML(text) {
    const logins = [];
    const entryMatches = text.match(/<Entry>[\s\S]*?<\/Entry>/gi) || [];
    for (const block of entryMatches) {
      // Skip History sub-blocks inside Entry
      const cleanBlock = block.replace(/<History>[\s\S]*?<\/History>/gi, '');
      const kv = {};
      const strRx = /<String>\s*<Key>([\s\S]*?)<\/Key>\s*<Value[^>]*>([\s\S]*?)<\/Value>\s*<\/String>/gi;
      let m;
      while ((m = strRx.exec(cleanBlock)) !== null) {
        kv[decodeXmlEntities(m[1]).trim()] = decodeXmlEntities(m[2]);
      }
      const name = kv.Title || '';
      const url = kv.URL || '';
      const user = kv.UserName || '';
      const pass = kv.Password || '';
      const note = kv.Notes || '';
      const totp = kv.otp || kv['TimeOtp-Secret-Base32'] || '';
      if (!name && !url && !user && !pass) continue;
      logins.push(makeLogin({ name, url, user, pass, note, totp }));
    }
    if (!logins.length) throw new Error('KeePass XML-এ কোনো লগইন পাওয়া যায়নি');
    return { format: 'KeePass 2.x XML', logins, passkeys: [] };
  }

  function detectAndParseJSON(text) {
    const obj = JSON.parse(text);
    if (obj && (obj.format === 'dropkey-encrypted-backup' || (obj.envelope && obj.envelope.alg === 'AES-256-GCM'))) {
      return { format: 'dropkey-encrypted', encrypted: true, raw: obj, logins: [], passkeys: [] };
    }
    if (obj && typeof obj.schema === 'string' && obj.schema.startsWith('dropkey-vault-')) {
      return {
        format: 'DropKey Pro JSON',
        logins: (obj.logins || []).map(makeLogin),
        passkeys: Array.isArray(obj.passkeys) ? obj.passkeys : []
      };
    }
    if (obj && Array.isArray(obj.items)) {
      const logins = [], passkeys = [];
      for (const it of obj.items) {
        if (it.type && it.type !== 1) continue;
        const lg = it.login || {};
        const uris = (lg.uris || []).map(u => u.uri).filter(Boolean);
        const androidUri = uris.find(u => /^android(app)?:\/\//i.test(u)) || '';
        const webUris = uris.filter(u => !/^android(app)?:\/\//i.test(u));
        const revTs = it.revisionDate ? Date.parse(it.revisionDate) || undefined : undefined;
        const creTs = it.creationDate ? Date.parse(it.creationDate) || undefined : undefined;
        const customFields = Array.isArray(it.fields) ? it.fields.map(f => ({ name: f.name || '', value: f.value || '', hidden: f.type === 1 })) : [];
        if (lg.username || lg.password || uris.length) {
          logins.push(makeLogin({
            name: it.name, url: webUris[0] || uris[0] || '', uris: webUris,
            androidPackage: androidUri, user: lg.username || '', pass: lg.password || '',
            totp: lg.totp || '', note: it.notes || '', favorite: Boolean(it.favorite),
            customFields, createdAt: creTs, updatedAt: revTs
          }));
        }
        if (Array.isArray(lg.fido2Credentials)) {
          for (const fk of lg.fido2Credentials) {
            if (fk.credentialId && fk.rpId && fk.keyValue) {
              passkeys.push({
                id: normalizeCredIdToB64Url(fk.credentialId), rpId: fk.rpId, rpName: fk.rpName || fk.rpId,
                userName: fk.userName || lg.username || '', userDisplayName: fk.userDisplayName || fk.userName || '',
                userHandle: fk.userHandle ? normalizeCredIdToB64Url(fk.userHandle) : '',
                algorithm: -7, keyType: 'ECDSA-P256', privateKeyPkcs8: b64UrlToStdB64(fk.keyValue),
                signCount: 0, useCount: Number(fk.counter) || 0,
                backupEligible: true, backupState: true, transports: ['internal', 'hybrid'],
                createdAt: fk.creationDate ? Date.parse(fk.creationDate) || Date.now() : Date.now(), lastUsedAt: Date.now()
              });
            }
          }
        }
      }
      return { format: 'Bitwarden JSON', logins, passkeys };
    }
    if (Array.isArray(obj)) {
      const logins = obj.map(it => makeLogin({
        name: it.name || it.title || it.site, url: it.url || it.uri || it.website || it.origin,
        user: it.username || it.user || it.email || it.login, pass: it.password || it.pass,
        totp: it.totp || it.otp || '', note: it.note || it.notes || '',
        createdAt: it.createdAt, updatedAt: it.updatedAt
      }));
      return { format: 'Generic JSON', logins, passkeys: [] };
    }
    throw new Error('অসমর্থিত JSON ফরম্যাট');
  }

  function detectAndParseCSV(text) {
    const rows = parseCSV(text);
    if (rows.length < 2) throw new Error('CSV ফাইলে কোনো ডেটা পাওয়া যায়নি');

    const headers = rows[0].map(h => h.trim().toLowerCase());
    const idx = (...candidates) => {
      for (const c of candidates) { const i = headers.indexOf(c); if (i !== -1) return i; }
      return -1;
    };

    const iType = idx('type');
    const iName = idx('name', 'title', 'website name', 'account');
    const iUrl = idx('login_uri', 'url', 'website', 'origin', 'hostname', 'domain');
    const iUser = idx('login_username', 'username', 'user', 'email', 'login', 'username1');
    const iPass = idx('login_password', 'password', 'pass');
    const iTotp = idx('login_totp', 'totp', 'otp', 'otpauth', 'one-time password');
    const iNote = idx('note', 'notes', 'extra', 'comment');
    const iFav = idx('favorite', 'fav');
    const iFolder = idx('folder', 'grouping');
    const iTimeCreated = idx('timecreated');
    const iTimeChanged = idx('timepasswordchanged', 'timelastused');

    let format = 'CSV';
    if (headers.includes('login_uri') && headers.includes('login_username')) format = 'Bitwarden CSV';
    else if (headers.includes('extra') && (headers.includes('grouping') || headers.includes('totp'))) format = 'LastPass CSV';
    else if (headers.includes('hostname') && (headers.includes('httprealm') || headers.includes('formactionorigin'))) format = 'Firefox CSV';
    else if (headers.includes('title') && headers.includes('website')) format = '1Password CSV';
    else if (headers.includes('name') && headers.includes('url') && headers.includes('username') && headers.includes('password') && headers.includes('note')) format = 'Chrome / Edge / Google CSV';
    else if (headers.includes('name') && headers.includes('url') && headers.includes('username') && headers.includes('password')) format = 'Google / Edge Password CSV';

    const logins = [];
    for (let r = 1; r < rows.length; r++) {
      const cols = rows[r];
      if (iType !== -1) {
        const t = (cols[iType] || '').trim().toLowerCase();
        if (t && t !== 'login' && t !== '1') continue;
      }
      const url = iUrl !== -1 ? (cols[iUrl] || '').trim() : '';
      const user = iUser !== -1 ? (cols[iUser] || '').trim() : '';
      const pass = iPass !== -1 ? (cols[iPass] || '') : '';
      const name = iName !== -1 ? (cols[iName] || '').trim() : '';
      const totp = iTotp !== -1 ? (cols[iTotp] || '').trim() : '';
      const note = iNote !== -1 ? (cols[iNote] || '').trim() : '';
      const folder = iFolder !== -1 ? (cols[iFolder] || '').trim() : '';
      const fav = iFav !== -1 ? /^(1|true|yes)$/i.test((cols[iFav] || '').trim()) : false;
      const createdAt = iTimeCreated !== -1 ? Number(cols[iTimeCreated]) || undefined : undefined;
      const updatedAt = iTimeChanged !== -1 ? Number(cols[iTimeChanged]) || undefined : undefined;
      if (!url && !user && !pass && !name) continue;
      logins.push(makeLogin({ name, url, user, pass, totp, note, folder, favorite: fav, createdAt, updatedAt }));
    }
    return { format, logins, passkeys: [] };
  }

  function parseImportFile(filename, content) {
    const trimmed = String(content || '').trim();
    if (!trimmed) throw new Error('ফাইলটি খালি');
    const fname = String(filename || '').toLowerCase();
    if (fname.endsWith('.xml') || trimmed.startsWith('<?xml') || trimmed.includes('<KeePassFile')) {
      return detectAndParseKeePassXML(trimmed);
    }
    if (fname.endsWith('.json') || trimmed.startsWith('{') || trimmed.startsWith('[')) {
      return detectAndParseJSON(trimmed);
    }
    return detectAndParseCSV(trimmed);
  }

  function mergeIntoVault(vault, imported) {
    let addedLogins = 0, updatedLogins = 0, skippedLogins = 0, addedPasskeys = 0;
    const hostFn = root.DropKeyCrypto ? root.DropKeyCrypto.extractHost : (u => u);
    vault.deletedIds = vault.deletedIds || {};

    for (const item of imported.logins || []) {
      const h = hostFn(item.url || item.androidPackage || item.name);
      const existing = vault.logins.find(
        x => hostFn(x.url || x.androidPackage || x.name) === h && (x.user || '').toLowerCase() === (item.user || '').toLowerCase()
      );
      if (existing) {
        const incomingTs = Number(item.updatedAt || item.createdAt) || 0;
        const existingTs = Number(existing.updatedAt || existing.createdAt) || 0;
        const incomingIsOlder = incomingTs > 0 && existingTs > 0 && incomingTs < existingTs;
        const wantsPassUpdate = Boolean(item.pass && existing.pass !== item.pass && !incomingIsOlder);
        const wantsTotpFill = Boolean(!existing.totp && item.totp);
        const wantsNoteFill = Boolean(!existing.note && item.note);

        if (wantsPassUpdate || wantsTotpFill || wantsNoteFill) {
          if (wantsPassUpdate && existing.pass) {
            existing.history = existing.history || [];
            existing.history.unshift({ pass: existing.pass, changedAt: Date.now() });
            existing.history = existing.history.slice(0, 5);
            existing.leakCount = 0;
          }
          if (wantsPassUpdate) existing.pass = item.pass;
          if (wantsTotpFill) existing.totp = item.totp;
          if (wantsNoteFill) existing.note = item.note;
          existing.updatedAt = incomingTs > existingTs ? incomingTs : Date.now();
          delete vault.deletedIds[existing.id];
          updatedLogins++;
        } else {
          skippedLogins++;
        }
      } else {
        if (vault.deletedIds[item.id]) delete vault.deletedIds[item.id];
        if (!item.createdAt) item.createdAt = Date.now();
        if (!item.updatedAt) item.updatedAt = item.createdAt;
        vault.logins.push(item);
        addedLogins++;
      }
    }

    for (const pk of imported.passkeys || []) {
      if (vault.deletedIds[pk.id]) delete vault.deletedIds[pk.id];
      if (!vault.passkeys.some(x => x.id === pk.id && x.rpId === pk.rpId)) {
        vault.passkeys.push(pk);
        addedPasskeys++;
      }
    }
    return { addedLogins, updatedLogins, skippedLogins, addedPasskeys };
  }

  function csvEscapeText(v) {
    let s = String(v == null ? '' : v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    if (/[",\r\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  function csvEscapeVerbatim(v) {
    const s = String(v == null ? '' : v);
    if (/[",\r\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  function exportAsCSV(vault) {
    const header = ['name', 'url', 'username', 'password', 'note', 'totp', 'androidPackage', 'favorite'];
    const lines = [header.join(',')];
    for (const it of vault.logins || []) {
      lines.push([
        csvEscapeText(it.name), csvEscapeText(it.url), csvEscapeText(it.user),
        csvEscapeVerbatim(it.pass), csvEscapeText(it.note || ''), csvEscapeText(it.totp || ''),
        csvEscapeText(it.androidPackage || ''), it.favorite ? '1' : '0'
      ].join(','));
    }
    return lines.join('\n');
  }

  function exportAsBitwardenJSON(vault) {
    return JSON.stringify({
      encrypted: false, folders: [],
      items: (vault.logins || []).map(it => ({
        id: it.id, type: 1, name: it.name, notes: it.note || null, favorite: Boolean(it.favorite),
        login: {
          uris: [...(it.uris && it.uris.length ? it.uris : it.url ? [it.url] : []), ...(it.androidPackage ? [it.androidPackage] : [])].map(uri => ({ uri })),
          username: it.user, password: it.pass, totp: it.totp || null
        }
      }))
    }, null, 2);
  }

  root.DropKeyImporter = {
    parseCSV, parseImportFile, detectAndParseKeePassXML, mergeIntoVault, exportAsCSV, exportAsBitwardenJSON, b64UrlToStdB64
  };
})(typeof self !== 'undefined' ? self : globalThis);
