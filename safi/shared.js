/* Safi Application Assistant: shared helpers (validation, dates, digits).
   Loaded by the service worker (importScripts), the content script, the popup and
   the My Information page, so every part of the extension uses the same rules. */
(() => {
  if (globalThis.SafiShared) return;

  const BN = '০১২৩৪৫৬৭৮৯';
  const toAscii = v => String(v ?? '').replace(/[০-৯]/g, d => String(BN.indexOf(d)));
  const toBn = v => String(v ?? '').replace(/\d/g, d => BN[Number(d)]);
  const digits = v => toAscii(v).replace(/\D/g, '');

  const MOBILE_KEYS = new Set(['mobile', 'fatherMobile', 'motherMobile']);
  const NID_KEYS = new Set(['nid', 'fatherNid', 'motherNid']);
  const DOB_KEYS = new Set(['dateOfBirth']);
  const PARENT_DOB_KEYS = new Set(['fatherDob', 'motherDob']);
  const PAST_DATE_KEYS = new Set(['birthRegDate', 'birthIssuanceDate']);
  const GPA_KEYS = new Set(['jscGpa', 'sscGpa', 'hscGpa']);
  const YEAR_KEYS = new Set(['jscYear', 'sscYear', 'hscYear']);
  const NAME_KEYS = new Set(['fullName', 'fatherName', 'motherName']);
  // Keys whose Bangla value is normally the same number written with Bangla digits.
  const NUMERIC_PAIR_KEYS = new Set(['dateOfBirth', 'height', 'weight', 'chest', 'nid', 'birthRegistration', 'mobile', 'holding', 'postalCode', 'ward', 'fatherMobile', 'fatherNid', 'fatherDob', 'motherMobile', 'motherNid', 'motherDob', 'jscGpa', 'jscYear', 'jscRoll', 'jscRegistration', 'sscGpa', 'sscYear', 'sscRoll', 'sscRegistration', 'hscGpa', 'hscYear', 'hscRoll', 'hscRegistration', 'honoursRoll', 'honoursRegistration', 'birthRegDate', 'birthIssuanceDate']);

  const OK = Object.freeze({ ok: true });
  const bad = reason => ({ ok: false, reason });

  function parseDmy(value) {
    const m = toAscii(value).trim().match(/^(\d{1,2})\s*[\/.\-]\s*(\d{1,2})\s*[\/.\-]\s*(\d{4})$/);
    if (!m) return null;
    const d = +m[1], mo = +m[2], y = +m[3];
    const dt = new Date(Date.UTC(y, mo - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
    return { d, m: mo, y, time: dt.getTime() };
  }
  const todayUtc = (now = new Date()) => Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());

  function ageFromDob(dob, now = new Date()) {
    const p = parseDmy(dob);
    if (!p) return '';
    let age = now.getFullYear() - p.y;
    if (now.getMonth() + 1 < p.m || (now.getMonth() + 1 === p.m && now.getDate() < p.d)) age--;
    return age >= 0 && age < 130 ? String(age) : '';
  }

  function validate(key, value, now = new Date()) {
    const v = String(value ?? '').trim();
    if (!v) return OK;
    const dg = digits(v);
    if (MOBILE_KEYS.has(key)) {
      let n = dg;
      if (n.length === 13 && n.startsWith('880')) n = n.slice(2);
      return /^01[3-9]\d{8}$/.test(n) ? OK : bad('mobile number must be 11 digits and start with 013 to 019');
    }
    if (NID_KEYS.has(key)) {
      if (/[A-Za-z]/.test(toAscii(v))) return bad('NID must contain digits only');
      return [10, 13, 17].includes(dg.length) ? OK : bad('NID must be 10, 13 or 17 digits');
    }
    if (key === 'birthRegistration') {
      if (/[A-Za-z]/.test(toAscii(v))) return bad('birth registration number must contain digits only');
      return dg.length === 17 ? OK : bad('birth registration number must be 17 digits');
    }
    if (key === 'email') return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) ? OK : bad('email address is not valid');
    if (DOB_KEYS.has(key) || PARENT_DOB_KEYS.has(key) || PAST_DATE_KEYS.has(key)) {
      const p = parseDmy(v);
      if (!p) return bad('use a real date as DD/MM/YYYY');
      if (p.time > todayUtc(now)) return bad('date is in the future');
      if (DOB_KEYS.has(key) && p.y < 1940) return bad('birth year looks too old');
      if (PARENT_DOB_KEYS.has(key) && p.y < 1920) return bad('birth year looks too old');
      return OK;
    }
    if (GPA_KEYS.has(key)) {
      const n = Number(toAscii(v));
      return /^\d(\.\d{1,2})?$/.test(toAscii(v)) && n >= 0 && n <= 5 ? OK : bad('GPA must be a number from 0 to 5');
    }
    if (YEAR_KEYS.has(key)) {
      const n = Number(toAscii(v));
      return /^\d{4}$/.test(toAscii(v)) && n >= 1960 && n <= now.getFullYear() + 1 ? OK : bad('year must be 4 digits');
    }
    if (key === 'postalCode') return /^\d{4}$/.test(toAscii(v)) ? OK : bad('post code must be 4 digits');
    if (key === 'weight') {
      const n = Number((toAscii(v).match(/\d+(?:\.\d+)?/) || [])[0]);
      return n >= 20 && n <= 250 ? OK : bad('weight must be a number in kg');
    }
    if (key === 'bloodGroup') {
      const n = v.toLowerCase().replace(/[\s_]+/g, '');
      return /^(a|b|ab|o)(\+|-|pos|positive|neg|negative)$/.test(n) ? OK : bad('blood group looks wrong (example: A+)');
    }
    if (NAME_KEYS.has(key)) return v.length >= 2 && /[A-Za-z\u0980-\u09ff]/.test(v) ? OK : bad('name looks too short');
    return OK;
  }

  // Walks the whole profile. level 'error' blocks autofill of that field; 'warn' is advice only.
  function validateProfile(profile, now = new Date()) {
    const issues = [];
    const get = (key, lang = 'en') => String(profile?.[key]?.[lang] ?? '').trim();
    for (const key of Object.keys(profile || {})) {
      for (const lang of ['en', 'bn']) {
        const result = validate(key, get(key, lang), now);
        if (!result.ok) issues.push({ key, lang, level: 'error', reason: result.reason });
      }
      if (NUMERIC_PAIR_KEYS.has(key)) {
        const en = get(key, 'en'), bn = get(key, 'bn');
        const nums = v => (toAscii(v).match(/\d+(?:\.\d+)?/g) || []).join(',');
        if (en && bn && nums(en) !== nums(bn)) {
          issues.push({ key, lang: 'bn', level: 'warn', reason: 'English and বাংলা values are different numbers' });
        }
      }
    }
    const dob = parseDmy(get('dateOfBirth'));
    const brn = digits(get('birthRegistration'));
    if (dob && brn.length === 17 && brn.slice(0, 4) !== String(dob.y)) {
      issues.push({ key: 'birthRegistration', lang: 'en', level: 'warn', reason: `birth registration numbers normally start with the birth year (${dob.y})` });
    }
    if (dob) {
      for (const key of ['fatherDob', 'motherDob']) {
        const p = parseDmy(get(key));
        if (p && p.time >= dob.time) issues.push({ key, lang: 'en', level: 'warn', reason: 'parent birth date is not before the applicant birth date' });
      }
      const reg = parseDmy(get('birthRegDate'));
      if (reg && reg.time < dob.time) issues.push({ key: 'birthRegDate', lang: 'en', level: 'warn', reason: 'registration date is before the birth date' });
    }
    const nid = digits(get('nid'));
    if (nid && nid === brn) issues.push({ key: 'birthRegistration', lang: 'en', level: 'warn', reason: 'same number as National ID' });
    for (const key of ['fatherNid', 'motherNid']) {
      if (nid && digits(get(key)) === nid) issues.push({ key, lang: 'en', level: 'warn', reason: 'same number as the applicant National ID' });
    }
    const years = ['jscYear', 'sscYear', 'hscYear'].map(k => Number(digits(get(k)) || 0));
    if (years[0] && years[1] && years[0] >= years[1]) issues.push({ key: 'sscYear', lang: 'en', level: 'warn', reason: 'SSC year should be after JSC year' });
    if (years[1] && years[2] && years[1] >= years[2]) issues.push({ key: 'hscYear', lang: 'en', level: 'warn', reason: 'HSC year should be after SSC year' });
    return issues;
  }

  const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  // Reads DD/MM/YYYY, YYYY-MM-DD and "31 Dec 2006" style dates (day-first when ambiguous). Month-first dates are never guessed.
  function parseAnyDate(value) {
    const t = toAscii(value).trim().toLowerCase();
    const ymd = (y, m, d) => parseDmy(`${d}/${m}/${y}`);
    let m = t.match(/^(\d{4})\s*[\/.\-]\s*(\d{1,2})\s*[\/.\-]\s*(\d{1,2})$/);
    if (m) return ymd(+m[1], +m[2], +m[3]);
    m = t.match(/^(\d{1,2})\s*[\/.\-\s]\s*([a-z]{3,9})\.?\s*[\/.\-\s]\s*(\d{4})$/);
    if (m) { const i = MONTHS.indexOf(m[2].slice(0, 3)); return i < 0 ? null : ymd(+m[3], i + 1, +m[1]); }
    return parseDmy(t);
  }
  const sameDate = (a, b) => { const x = parseAnyDate(a), y = parseAnyDate(b); return Boolean(x && y && x.y === y.y && x.m === y.m && x.d === y.d); };

  // Lenient comparison for "is the form value the same as my saved value?".
  const looseNorm = v => toAscii(v).normalize('NFC').replace(/[\u200b-\u200d\ufeff]/g, '').toLowerCase().replace(/\s+/g, ' ').trim().replace(/[\s.,;:]+$/, '');
  const looseEqual = (a, b) => looseNorm(a) === looseNorm(b);

  function daysUntil(isoDate, now = new Date()) {
    const m = String(isoDate || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return null;
    const target = Date.UTC(+m[1], +m[2] - 1, +m[3]);
    if (Number.isNaN(target)) return null;
    return Math.round((target - todayUtc(now)) / 86400000);
  }
  const urgency = days => days === null ? 'none' : days < 0 ? 'overdue' : days === 0 ? 'today' : days <= 3 ? 'soon' : days <= 7 ? 'week' : 'later';
  const countdown = days => days === null ? 'No deadline' : days < 0 ? `Overdue by ${-days} day${days === -1 ? '' : 's'}` : days === 0 ? 'Due today' : days === 1 ? 'Due tomorrow' : `${days} days left`;
  const CLOSED_STATUSES = ['Submitted', 'Payment complete', 'Admit card available', 'Exam completed', 'Result published', 'Closed'];
  const isOpenStatus = status => !CLOSED_STATUSES.includes(String(status || ''));

  globalThis.SafiShared = Object.freeze({ toAscii, toBn, digits, parseDmy, ageFromDob, parseAnyDate, sameDate, validate, validateProfile, looseEqual, daysUntil, urgency, countdown, isOpenStatus, CLOSED_STATUSES, NUMERIC_PAIR_KEYS });
})();
