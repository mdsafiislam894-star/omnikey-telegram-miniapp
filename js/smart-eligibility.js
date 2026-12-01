// Exact Calendar Age & BD Circular Eligibility Helper for Safi Auto-Fill
import '../safi/shared.js';

const toBn = (n) => String(n).replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[Number(d)]);

export function parseDateParts(raw) {
  const S = globalThis.SafiShared;
  if (S?.parseAnyDate) return S.parseAnyDate(raw);
  const str = String(raw || '').trim();
  let m = str.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/);
  if (m) return { y: +m[1], m: +m[2], d: +m[3] };
  m = str.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  if (m) return { d: +m[1], m: +m[2], y: +m[3] };
  return null;
}

export function computeExactAge(dobRaw, asOfRaw = new Date().toISOString().slice(0, 10)) {
  const dob = parseDateParts(dobRaw);
  const ref = parseDateParts(asOfRaw);
  if (!dob || !ref) return { valid: false, error: 'সঠিক জন্মতারিখ ও লক্ষ্য তারিখ দিন' };

  const dobUtc = Date.UTC(dob.y, dob.m - 1, dob.d);
  const refUtc = Date.UTC(ref.y, ref.m - 1, ref.d);
  if (refUtc < dobUtc) return { valid: false, error: 'টার্গেট তারিখ জন্মতারিখের আগে হতে পারে না' };

  let years = ref.y - dob.y;
  let months = ref.m - dob.m;
  let days = ref.d - dob.d;

  if (days < 0) {
    months -= 1;
    const prevMonthDays = new Date(Date.UTC(ref.y, ref.m - 1, 0)).getUTCDate();
    days += prevMonthDays;
  }
  if (months < 0) {
    years -= 1;
    months += 12;
  }

  const decimalYears = years + months / 12 + days / 365.25;
  return {
    valid: true,
    years,
    months,
    days,
    decimalYears,
    formattedBn: `${toBn(years)} বছর ${toBn(months)} মাস ${toBn(days)} দিন`,
    eligible18to30: years >= 18 && (years < 30 || (years === 30 && months === 0 && days === 0)),
    eligible18to32: years >= 18 && (years < 32 || (years === 32 && months === 0 && days === 0)),
  };
}
