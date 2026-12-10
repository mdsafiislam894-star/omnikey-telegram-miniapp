/**
 * DropKey Pro v10.0.0 — Watchtower Health, Priority Risk, 2FA/Passkey Migration, JustDeleteMe & Document Expiry Engine
 * - Penalizes DictionaryWord+Year/Symbol patterns (Bangladesh@2024, Welcome2024!)
 * - Priority-weighted remediation (Email & Banking/MFS first!)
 * - Offline 2FA/Passkey Directory integration (Passkey Migration Assistant + 2FA suggestions)
 * - Inactive (> 1 year) account detection with JustDeleteMe delete links
 * - BD Document Vault expiry alerts (NID, Passport, Driving License)
 * - Pre-save HIBP (k-anonymity) + reuse check & Weekly Security Digest
 */
(function (root) {
  'use strict';

  const COMMON_PASSWORDS = new Set([
    'password', 'password123', '123456', '12345678', '123456789', '1234567890',
    'qwerty', 'qwerty123', 'qwertyuiop', 'admin', 'admin123', 'welcome', 'letmein',
    'iloveyou', 'abc123', '111111', '000000', 'bangladesh', 'dhaka', 'pass123',
    'correcthorsebatterystaple', 'tr0ub4dor&3', 'changeme', 'trustno1', 'sunshine',
    'football', 'monkey', 'dragon', 'baseball', 'superman', 'michael', 'shadow',
    'summer', 'winter', 'spring', 'autumn', 'master', 'secret', 'login', 'access',
    'freedom', 'computer', 'internet', 'pakistan', 'india', 'kolkata', 'chittagong',
    'rajshahi', 'sylhet', 'khulna', 'barisal', 'comilla', 'cricket', 'allah', 'islam'
  ]);

  const KEYBOARD_ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm', '1234567890', 'abcdefghijklmnopqrstuvwxyz'];
  const HIGH_VALUE_RX = /(google\.com|gmail|facebook|github|microsoft|apple|icloud|paypal|binance|bkash|nagad|rocket|upay|bank|amazon|instagram|discord|proton)/i;
  const CRITICAL_BANK_EMAIL_RX = /(gmail|google\.com|outlook|live\.com|proton|yahoo|bkash|nagad|rocket|upay|bank|paypal|binance|payoneer|stripe)/i;

  async function sha1Hex(text) {
    const hash = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(text));
    return Array.from(new Uint8Array(hash)).map(b => b.toString(16).padStart(2, '0')).join('').toUpperCase();
  }

  function countSequentialChars(str) {
    const low = str.toLowerCase();
    let seqRun = 0;
    for (let i = 0; i <= low.length - 4; i++) {
      const chunk = low.slice(i, i + 4);
      const rev = chunk.split('').reverse().join('');
      if (KEYBOARD_ROWS.some(row => row.includes(chunk) || row.includes(rev))) seqRun++;
    }
    return seqRun;
  }

  function analyzePasswordStrength(password, user = '', siteName = '') {
    if (!password) return { score: 0, entropy: 0, label: 'খালি', level: 'bad', crackTime: 'তাৎক্ষণিক', personalLeak: false };

    const low = password.toLowerCase();
    const compact = low.replace(/[^a-z0-9]/g, '');
    const alphaOnly = low.replace(/[^a-z]/g, '');
    const uniqueCount = new Set(password).size;

    let pool = 0;
    if (/[a-z]/.test(password)) pool += 26;
    if (/[A-Z]/.test(password)) pool += 26;
    if (/[0-9]/.test(password)) pool += 10;
    if (/[^a-zA-Z0-9]/.test(password)) pool += 33;

    const diversityRatio = uniqueCount / password.length;
    const effectiveLen = Math.min(password.length, uniqueCount + (password.length - uniqueCount) * 0.25);
    let entropy = Math.round(effectiveLen * Math.log2(Math.max(pool, 2)));

    if (COMMON_PASSWORDS.has(low) || COMMON_PASSWORDS.has(compact)) entropy = Math.min(entropy, 14);
    const isWordPlusDigitsPattern = /^[A-Z]?[a-z]{3,16}[!@#$%^&*._-]?(\d{1,4})[!@#$%^&*._-]?$/.test(password);
    if (COMMON_PASSWORDS.has(alphaOnly) && alphaOnly.length >= 4) entropy = Math.min(entropy, 24);
    else if (isWordPlusDigitsPattern) entropy = Math.min(entropy, 32);

    if (uniqueCount <= 3) entropy = Math.min(entropy, 12);
    else if (diversityRatio < 0.45) entropy = Math.round(entropy * diversityRatio);

    const seqHits = countSequentialChars(password);
    if (seqHits > 0) {
      entropy = Math.max(8, entropy - seqHits * 8);
      if (seqHits >= password.length - 5) entropy = Math.min(entropy, 18);
    }
    if (/^[0-9]+$/.test(password) && password.length < 12) entropy = Math.min(entropy, 22);

    let personalLeak = false;
    const userPart = String(user || '').split('@')[0].toLowerCase().replace(/[^a-z0-9]/g, '');
    if (userPart.length >= 4 && low.includes(userPart)) { personalLeak = true; entropy = Math.max(10, entropy - 18); }
    const sitePart = String(siteName || '').split('.')[0].toLowerCase().replace(/[^a-z0-9]/g, '');
    if (sitePart.length >= 4 && low.includes(sitePart)) { personalLeak = true; entropy = Math.max(10, entropy - 14); }

    let score = Math.min(100, Math.round((entropy / 85) * 100));
    if (password.length < 8) score = Math.min(score, 30);

    let level = 'good', label = 'অত্যন্ত শক্তিশালী';
    if (score < 40) { level = 'bad'; label = 'দুর্বল'; }
    else if (score < 65) { level = 'warn'; label = 'মাঝারি'; }
    else if (score < 85) { level = 'ok'; label = 'ভালো'; }

    let crackTime = 'কয়েক শতাব্দী';
    if (entropy < 28) crackTime = 'কয়েক সেকেন্ড';
    else if (entropy < 40) crackTime = 'কয়েক মিনিট';
    else if (entropy < 52) crackTime = 'কয়েক দিন';
    else if (entropy < 64) crackTime = 'কয়েক বছর';
    else if (entropy < 80) crackTime = 'হাজার বছর';

    return { score, entropy, label, level, crackTime, personalLeak };
  }

  function isInsecureHttp(url) {
    return typeof url === 'string' && /^http:\/\//i.test(url.trim()) && !/^http:\/\/(localhost|127\.0\.0\.1)/i.test(url.trim());
  }

  function isLookalikeDomain(url) {
    return typeof url === 'string' && url.toLowerCase().includes('xn--');
  }

  function findDuplicateGroups(logins) {
    const groups = new Map();
    const hostFn = root.DropKeyCrypto ? root.DropKeyCrypto.extractHost : (u => u);
    for (const it of logins || []) {
      const key = `${hostFn(it.url || it.name)}||${(it.user || '').toLowerCase()}||${it.pass || ''}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(it);
    }
    return Array.from(groups.values()).filter(g => g.length > 1);
  }

  function findExactDuplicates(logins) {
    const dupIds = [];
    for (const grp of findDuplicateGroups(logins)) {
      for (let i = 1; i < grp.length; i++) dupIds.push(grp[i].id);
    }
    return dupIds;
  }

  function mergeAndCleanDuplicates(vault) {
    const groups = findDuplicateGroups(vault.logins || []);
    const removedIds = [];
    const removeSet = new Set();
    for (const grp of groups) {
      grp.sort((a, b) => {
        const sA = (a.totp ? 4 : 0) + (a.note ? 2 : 0) + (a.favorite ? 1 : 0);
        const sB = (b.totp ? 4 : 0) + (b.note ? 2 : 0) + (b.favorite ? 1 : 0);
        return sB - sA || (b.updatedAt || 0) - (a.updatedAt || 0);
      });
      const keeper = grp[0];
      const mergedHistory = [...(Array.isArray(keeper.history) ? keeper.history : [])];
      for (let i = 1; i < grp.length; i++) {
        const dup = grp[i];
        if (!keeper.totp && dup.totp) keeper.totp = dup.totp;
        if (!keeper.note && dup.note) keeper.note = dup.note;
        else if (keeper.note && dup.note && !keeper.note.includes(dup.note)) keeper.note += '\n' + dup.note;
        if (dup.favorite) keeper.favorite = true;
        keeper.uris = Array.from(new Set([...(keeper.uris || []), ...(dup.uris || []), dup.url].filter(Boolean)));
        if (Array.isArray(dup.history)) {
          for (const h of dup.history) {
            if (!mergedHistory.some(x => (x.pass || x.password) === (h.pass || h.password) && x.changedAt === h.changedAt)) mergedHistory.push(h);
          }
        }
        keeper.updatedAt = Date.now();
        removedIds.push(dup.id);
        removeSet.add(dup.id);
      }
      if (mergedHistory.length) {
        mergedHistory.sort((a, b) => (b.changedAt || 0) - (a.changedAt || 0));
        keeper.history = mergedHistory.slice(0, 10);
      }
    }
    if (removedIds.length) {
      vault.deletedIds = vault.deletedIds || {};
      const now = Date.now();
      for (const id of removedIds) vault.deletedIds[id] = now;
      vault.logins = (vault.logins || []).filter(x => !removeSet.has(x.id));
    }
    return removedIds;
  }

  function getExpiringDocuments(vault, withinDays = 90) {
    const docs = (vault && vault.documents) || [];
    const now = Date.now();
    const limitMs = withinDays * 24 * 3600 * 1000;
    const out = [];
    for (const d of docs) {
      if (!d.expiryDate) continue;
      const expMs = Date.parse(d.expiryDate);
      if (!Number.isFinite(expMs)) continue;
      const daysLeft = Math.ceil((expMs - now) / (24 * 3600 * 1000));
      if (expMs - now <= limitMs) {
        out.push({ ...d, daysLeft, expired: daysLeft <= 0 });
      }
    }
    return out.sort((a, b) => a.daysLeft - b.daysLeft);
  }

  function analyzeVault(vault, leakMap = {}, authproAccounts = []) {
    const logins = (vault && vault.logins) || [];
    const passkeys = (vault && vault.passkeys) || [];
    const authList = Array.isArray(authproAccounts) ? authproAccounts : [];
    const now = Date.now();
    const STALE_MS = 180 * 24 * 60 * 60 * 1000;
    const INACTIVE_MS = 365 * 24 * 60 * 60 * 1000;
    const hostFn = root.DropKeyCrypto ? root.DropKeyCrypto.extractHost : (u => u);
    const dirLookup = (root.DropKeyDirectories && root.DropKeyDirectories.lookupSite) || (() => null);

    const passGroups = new Map();
    for (const item of logins) {
      if (!item.pass) continue;
      if (!passGroups.has(item.pass)) passGroups.set(item.pass, []);
      passGroups.get(item.pass).push(item);
    }

    const duplicateIds = findExactDuplicates(logins);
    const leaked = [], weak = [], reused = [], personal = [], unprotected = [], insecureHttp = [], stale = [];
    const passkeyCandidates = [], inactiveAccounts = [], tfaAvailable = [], accountReports = [];
    let totalStrength = 0;

    for (const item of logins) {
      const st = analyzePasswordStrength(item.pass || '', item.user, item.name);
      totalStrength += st.score;
      const reasons = [];
      let severity = 0;
      const dirInfo = dirLookup(item.url || item.name);
      const priority = (dirInfo && dirInfo.priority) || (CRITICAL_BANK_EMAIL_RX.test((item.url || '') + ' ' + (item.name || '')) ? 3 : 1);

      const leakInfo = leakMap[item.id] || (item.leakCount > 0 ? { pwned: true, count: item.leakCount } : null);
      const isLeaked = Boolean(leakInfo && leakInfo.pwned);
      const leakCount = isLeaked ? leakInfo.count : 0;

      if (isLeaked) {
        leaked.push({ ...item, leakCount, strength: st, priority });
        reasons.push({ type: 'leaked', text: `ডাটা ব্রিচে ${leakCount.toLocaleString()} বার লিক হয়েছে!` });
        severity = 3;
      }

      const itemSig = `${hostFn(item.url || item.name)}||${(item.user || '').toLowerCase()}`;
      const sharedWith = item.pass ? (passGroups.get(item.pass) || []) : [];
      const distinctOther = sharedWith.filter(x => x.id !== item.id && `${hostFn(x.url || x.name)}||${(x.user || '').toLowerCase()}` !== itemSig);
      const otherSites = distinctOther.map(x => x.name || x.url || 'Site');
      if (distinctOther.length > 0) {
        reused.push({ ...item, reuseCount: distinctOther.length + 1, sharedSites: otherSites, strength: st, priority });
        reasons.push({ type: 'reused', text: `${distinctOther.length + 1}টি ভিন্ন অ্যাকাউন্টে একই পাসওয়ার্ড (${otherSites.slice(0, 3).join(', ')})` });
        severity = Math.max(severity, 2);
      }

      if (st.score < 50) {
        weak.push({ ...item, strength: st, priority });
        reasons.push({ type: 'weak', text: `দুর্বল পাসওয়ার্ড (${st.crackTime}-এ ক্র্যাক সম্ভব)` });
        severity = Math.max(severity, 2);
      }

      if (st.personalLeak) {
        personal.push({ ...item, strength: st });
        reasons.push({ type: 'personal', text: 'পাসওয়ার্ডে আপনার ইউজারনেম বা সাইটের নাম আছে' });
        severity = Math.max(severity, 2);
      }

      if (isInsecureHttp(item.url) || isLookalikeDomain(item.url)) {
        insecureHttp.push(item);
        reasons.push({ type: 'http', text: isLookalikeDomain(item.url) ? 'সন্দেহজনক ফিশিং ডোমেইন' : 'অনিরাপদ HTTP সাইট (HTTPS নেই)' });
        severity = Math.max(severity, 2);
      }

      const hasPasskey = passkeys.some(p =>
        !p.orphanedAt &&
        root.DropKeyCrypto && root.DropKeyCrypto.domainsMatch(p.rpId, item.url || item.name) &&
        String(p.userName || '').trim().toLowerCase() === String(item.user || '').trim().toLowerCase()
      );
      const itemHost = hostFn(item.url || item.name).toLowerCase();
      const itemHostCore = itemHost.split('.')[0] || '';
      const itemUser = String(item.user || '').trim().toLowerCase();
      const itemHostClean = itemHost.replace(/^www\./, '');
      const itemBase = (root.DropKeyCrypto && root.DropKeyCrypto.getBaseDomain) ? root.DropKeyCrypto.getBaseDomain(itemHostClean) : itemHostClean;
      const itemBaseCore = (itemBase || itemHostClean).split('.')[0] || '';
      const hasAuthPro2fa = authList.some(a => {
        const customDoms = String(a.domains || '').toLowerCase().split(/[\s,;]+/).map(d => d.replace(/^www\./, '').trim()).filter(Boolean);
        let hostOk = false;
        if (customDoms.length > 0) {
          hostOk = Boolean(itemHostClean && customDoms.some(d => itemHostClean === d || itemBase === d || itemHostClean.endsWith('.' + d)));
        } else {
          const iss = String(a.issuer || '').trim().toLowerCase();
          const aName = String(a.name || '').trim().toLowerCase();
          const isEmailOnlyIss = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(iss);
          const hasExplicitIss = Boolean(iss && !isEmailOnlyIss);
          const escCore = itemBaseCore.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          const rx = itemBaseCore.length <= 4 ? new RegExp('(^|[^a-z0-9])' + escCore + '([^a-z0-9]|$)') : new RegExp('(^|[^a-z0-9])' + escCore);
          if (hasExplicitIss) {
            hostOk = Boolean(itemBaseCore.length >= 2 && (rx.test(iss) || (itemBaseCore === 'google' && /\bgmail\b/.test(iss)) || (itemBaseCore === 'gmail' && /\bgoogle\b/.test(iss))));
          } else {
            const emailVal = isEmailOnlyIss ? iss : aName;
            const localPart = emailVal.split('@')[0] || '';
            const domPart = emailVal.split('@')[1] || '';
            hostOk = Boolean(
              (itemBaseCore.length >= 2 && rx.test(localPart))
              || ((itemBaseCore === 'google' || itemBaseCore === 'gmail') && (domPart === 'gmail.com' || domPart === 'googlemail.com'))
            );
          }
        }
        if (!hostOk) return false;
        if (!itemUser) return true;
        const userHay = `${a.issuer || ''} ${a.name || ''}`.toLowerCase();
        const local = itemUser.includes('@') ? itemUser.split('@')[0] : itemUser;
        return userHay.includes(itemUser) || (local.length >= 4 && userHay.includes(local));
      });

      // Offline 2FA / Passkey Directory checks
      if (dirInfo && dirInfo.passkey && !hasPasskey) {
        passkeyCandidates.push({ item, passkeyUrl: dirInfo.passkeyUrl || item.url, siteName: dirInfo.name });
      }
      if (!item.totp && !hasAuthPro2fa && !hasPasskey && ((dirInfo && dirInfo.tfa) || HIGH_VALUE_RX.test((item.url || '') + ' ' + (item.name || '')))) {
        unprotected.push({ ...item, tfaUrl: (dirInfo && dirInfo.tfaUrl) || '' });
        if (dirInfo && dirInfo.tfa) tfaAvailable.push({ item, tfaUrl: dirInfo.tfaUrl, siteName: dirInfo.name });
        reasons.push({ type: 'no2fa', text: dirInfo && dirInfo.tfa ? `${dirInfo.name}-এ 2FA সাপোর্ট আছে — চালু করুন` : 'গুরুত্বপূর্ণ অ্যাকাউন্টে 2FA বা Passkey নেই', tfaUrl: (dirInfo && dirInfo.tfaUrl) || '' });
        severity = Math.max(severity, 1);
      }

      const updated = item.updatedAt || item.createdAt || now;
      const lastActive = Math.max(Number(item.lastUsedAt) || 0, Number(updated) || 0);
      if (now - updated > STALE_MS) {
        stale.push({ ...item, ageDays: Math.floor((now - updated) / (24 * 3600 * 1000)) });
        reasons.push({ type: 'stale', text: `${Math.floor((now - updated) / (24 * 3600 * 1000))} দিন ধরে পাসওয়ার্ড পরিবর্তন করা হয়নি` });
        severity = Math.max(severity, 1);
      }
      if (now - lastActive > INACTIVE_MS) {
        inactiveAccounts.push({
          item,
          inactiveDays: Math.floor((now - lastActive) / (24 * 3600 * 1000)),
          deleteUrl: (dirInfo && dirInfo.deleteUrl) || item.url || '',
          deleteDifficulty: (dirInfo && dirInfo.deleteDifficulty) || 'unknown'
        });
      }

      if (reasons.length > 0) {
        const changeUrl = (dirInfo && dirInfo.changePasswordUrl) || (item.url ? `https://${hostFn(item.url)}/.well-known/change-password` : '');
        const tfaUrl = (dirInfo && dirInfo.tfaUrl) || '';
        const passkeyUrl = (dirInfo && !hasPasskey && dirInfo.passkey && dirInfo.passkeyUrl) || '';
        accountReports.push({ item, severity, priority, reasons, leakCount, sharedSites: otherSites, strength: st, changeUrl, tfaUrl, passkeyUrl });
      }
    }

    // Priority-weighted sorting: Email & Banking (priority 3) with severe issues come FIRST!
    accountReports.sort((a, b) => (b.severity * 10 + b.priority * 3) - (a.severity * 10 + a.priority * 3) || b.leakCount - a.leakCount);

    let overallScore = 100;
    if (logins.length > 0) {
      const avgStrength = totalStrength / logins.length;
      const leakPenalty = Math.min(48, leaked.length * 18);
      const reusePenalty = Math.min(24, reused.length * 5);
      const weakPenalty = Math.min(24, weak.length * 6);
      const httpPenalty = Math.min(10, insecureHttp.length * 4);
      const passkeyBonus = Math.min(10, passkeys.length * 2);
      overallScore = Math.max(5, Math.min(100, Math.round(avgStrength * 0.65 + 35 - leakPenalty - reusePenalty - weakPenalty - httpPenalty + passkeyBonus)));
    }

    const orphanedPasskeys = passkeys.filter(p => Boolean(p.orphanedAt));
    const expiringDocuments = getExpiringDocuments(vault, 90);
    return {
      overallScore, totalLogins: logins.length, totalPasskeys: passkeys.length,
      duplicateIds, leaked, weak, reused, personal, unprotected, insecureHttp, stale,
      passkeyCandidates, tfaAvailable, inactiveAccounts, orphanedPasskeys, expiringDocuments, accountReports
    };
  }

  async function checkSinglePasswordHibp(password) {
    if (!password) return { pwned: false, count: 0 };
    try {
      const hash = await sha1Hex(password);
      const prefix = hash.slice(0, 5), suffix = hash.slice(5);
      const res = await fetch(`https://api.pwnedpasswords.com/range/${prefix}`, { headers: { 'Add-Padding': 'true' } });
      if (!res.ok) return { pwned: false, count: 0, error: 'HTTP ' + res.status };
      for (const line of (await res.text()).split(/\r?\n/)) {
        const [s, c] = line.split(':');
        if (s && s.trim().toUpperCase() === suffix) {
          const count = parseInt(c, 10) || 0;
          return { pwned: count > 0, count };
        }
      }
      return { pwned: false, count: 0 };
    } catch (err) {
      return { pwned: false, count: 0, error: String(err.message || err) };
    }
  }

  async function checkPasswordBeforeSave(password, vault, excludeId = '') {
    const reusedOn = ((vault && vault.logins) || [])
      .filter(x => x.id !== excludeId && x.pass && x.pass === password)
      .map(x => x.name || x.url || 'Site');
    const strength = analyzePasswordStrength(password);
    const hibp = await checkSinglePasswordHibp(password);
    return { reusedCount: reusedOn.length, reusedOn, strength, hibp };
  }

  function buildWeeklyDigest(vault, currentReport) {
    const stats = Array.isArray(vault && vault.weeklyStats) ? vault.weeklyStats : [];
    const prev = stats.length >= 1 ? stats[stats.length - 1] : null;
    const scoreDelta = prev ? (currentReport.overallScore - prev.score) : 0;
    const fixedLeaks = prev ? Math.max(0, (prev.leakedCount || 0) - currentReport.leaked.length) : 0;
    return {
      currentScore: currentReport.overallScore,
      previousScore: prev ? prev.score : currentReport.overallScore,
      scoreDelta,
      leakedCount: currentReport.leaked.length,
      fixedLeaks,
      weakCount: currentReport.weak.length,
      passkeyReadyCount: currentReport.passkeyCandidates.length,
      expiringDocsCount: currentReport.expiringDocuments.length
    };
  }

  async function scanAllLeaks(logins, onProgress) {
    const results = {};
    const prefixCache = new Map();
    const total = logins.length;
    let scannedCount = 0, errorCount = 0;

    for (let i = 0; i < total; i++) {
      const item = logins[i];
      if (!item.pass) {
        results[item.id] = { pwned: false, count: 0 };
        scannedCount++;
        if (onProgress) onProgress(i + 1, total);
        continue;
      }
      try {
        const hash = await sha1Hex(item.pass);
        const prefix = hash.slice(0, 5), suffix = hash.slice(5);
        if (!prefixCache.has(prefix)) {
          const res = await fetch(`https://api.pwnedpasswords.com/range/${prefix}`, { headers: { 'Add-Padding': 'true' } });
          if (!res.ok) throw new Error('HTTP ' + res.status);
          const map = new Map();
          for (const line of (await res.text()).split(/\r?\n/)) {
            const [s, c] = line.split(':');
            if (s) map.set(s.trim().toUpperCase(), parseInt(c, 10) || 0);
          }
          prefixCache.set(prefix, map);
        }
        const count = prefixCache.get(prefix).get(suffix) || 0;
        results[item.id] = { pwned: count > 0, count };
        scannedCount++;
      } catch (err) {
        results[item.id] = { pwned: false, count: 0, error: String(err.message || err) };
        errorCount++;
      }
      if (onProgress) onProgress(i + 1, total);
    }
    return { results, scannedCount, errorCount };
  }

  root.DropKeyHealth = {
    sha1Hex, analyzePasswordStrength, isInsecureHttp, isLookalikeDomain,
    findExactDuplicates, mergeAndCleanDuplicates, getExpiringDocuments,
    analyzeVault, checkSinglePasswordHibp, checkPasswordBeforeSave, buildWeeklyDigest, scanAllLeaks
  };
})(typeof self !== 'undefined' ? self : globalThis);
