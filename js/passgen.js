// NEXUS Smart Cryptographic Password Generator (1-tap Copy & Active-Tab Password Fill)
import { openModal, esc, toast, copyText } from './ui.js';
import { ic } from './icons.js';

const PASS_WORDS = [
  'amber','anchor','atlas','aurora','bamboo','beacon','breeze','canyon','cedar','cobalt',
  'comet','coral','crimson','crystal','dawn','delta','emerald','falcon','flame','forest',
  'frost','galaxy','glacier','golden','harbor','horizon','ivory','jade','jasmine','kestrel',
  'lagoon','lantern','lotus','lunar','marble','meadow','meteor','mist','monsoon','nebula',
  'nectar','nimbus','oasis','olive','onyx','opal','orbit','orchid','orion','pearl',
  'phoenix','prism','pulse','quartz','radar','rainbow','river','ruby','saffron','sapphire',
  'shadow','silver','skyline','solar','spark','star','storm','summit','sunrise','thunder',
  'topaz','trident','tulip','twilight','valley','velvet','verge','violet','vortex','zephyr',
];

function randIdx(max) {
  const arr = new Uint32Array(1);
  const limit = Math.floor(0x100000000 / max) * max;
  while (true) {
    crypto.getRandomValues(arr);
    if (arr[0] < limit) return arr[0] % max;
  }
}

export function genPassphrase({ words = 4, sep = '-', addDigit = true } = {}) {
  const picked = [];
  for (let i = 0; i < words; i++) {
    const w = PASS_WORDS[randIdx(PASS_WORDS.length)];
    picked.push(w[0].toUpperCase() + w.slice(1));
  }
  if (addDigit) picked[randIdx(picked.length)] += String(10 + randIdx(90));
  return picked.join(sep);
}

export function genPassword({ len = 18, upper = true, lower = true, digits = true, symbols = true, noAmb = false, mode = 'random', words = 4 }) {
  if (mode === 'passphrase') return genPassphrase({ words });
  let u = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  let l = 'abcdefghijklmnopqrstuvwxyz';
  let d = '0123456789';
  let s = '!@#$%^&*()-_=+[]{};:,.?';
  if (noAmb) {
    u = u.replace(/[IO]/g, '');
    l = l.replace(/[lo]/g, '');
    d = d.replace(/[01]/g, '');
  }
  const sets = [];
  if (upper) sets.push(u);
  if (lower) sets.push(l);
  if (digits) sets.push(d);
  if (symbols) sets.push(s);
  if (!sets.length) sets.push(l, d);

  const all = sets.join('');
  const chars = sets.map((set) => set[randIdx(set.length)]);
  while (chars.length < len) chars.push(all[randIdx(all.length)]);
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randIdx(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

function strengthMeta(pw, mode = 'random', words = 4) {
  if (mode === 'passphrase') {
    const bits = Math.round(words * Math.log2(PASS_WORDS.length) + 6.5);
    return bits >= 48
      ? { label: `অতি শক্তিশালী (~${bits} bit)`, pct: 95, cls: 'ok' }
      : { label: `শক্তিশালী (~${bits} bit)`, pct: 76, cls: 'ok' };
  }
  let pool = 0;
  if (/[a-z]/.test(pw)) pool += 26;
  if (/[A-Z]/.test(pw)) pool += 26;
  if (/[0-9]/.test(pw)) pool += 10;
  if (/[^a-zA-Z0-9]/.test(pw)) pool += 24;
  const bits = Math.round(pw.length * Math.log2(pool || 1));
  if (bits >= 90) return { label: `অতি শক্তিশালী (~${bits} bit)`, pct: 100, cls: 'ok' };
  if (bits >= 65) return { label: `শক্তিশালী (~${bits} bit)`, pct: 78, cls: 'ok' };
  if (bits >= 45) return { label: `মাঝারি (~${bits} bit)`, pct: 52, cls: 'warn' };
  return { label: `দুর্বল (~${bits} bit)`, pct: 28, cls: 'bad' };
}

async function fillPasswordInActiveTab(pw) {
  if (!globalThis.chrome?.tabs?.query || !globalThis.chrome?.scripting?.executeScript) return false;
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id || !/^https?:/i.test(tab.url || '')) return false;
    const res = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      args: [pw],
      func: (val) => {
        const els = Array.from(document.querySelectorAll('input[type="password"]'))
          .filter((el) => el.offsetParent !== null && !el.disabled && !el.readOnly);
        if (!els.length) return false;
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
        for (const el of els.slice(0, 2)) {
          el.focus();
          if (setter) setter.call(el, val); else el.value = val;
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
        }
        return true;
      },
    });
    return !!res?.[0]?.result;
  } catch {
    return false;
  }
}

export function openPasswordGenerator() {
  const opts = { len: 18, upper: true, lower: true, digits: true, symbols: true, noAmb: true, mode: 'random', words: 4 };
  let current = genPassword(opts);

  const m = openModal(`
    <h3>${ic('key')} স্মার্ট পাসওয়ার্ড জেনারেটর</h3>
    <div class="row" style="margin-bottom:8px">
      <button type="button" class="chip active" id="pmRand" style="flex:1;justify-content:center">র‍্যান্ডম ক্যারেক্টার</button>
      <button type="button" class="chip" id="pmPhrase" style="flex:1;justify-content:center">সহজ Passphrase</button>
    </div>
    <div class="nx-pw-box" id="pwBox" title="ক্লিক করলেই কপি হবে">
      <div class="nx-pw-val" id="pwVal">${esc(current)}</div>
      <div class="nx-pw-bar"><span id="pwFill"></span></div>
      <div class="nx-pw-meta"><span id="pwStr"></span><small>ক্লিক করলেই কপি</small></div>
    </div>
    <div class="row" style="margin-bottom:10px">
      <button class="btn primary" id="pwCopy">${ic('copy', 'sm')} কপি</button>
      <button class="btn" id="pwFillBtn">${ic('boltFull', 'sm')} পেজে বসান</button>
      <button class="btn" id="pwNew" style="flex:none" title="নতুন">${ic('refresh', 'sm')}</button>
    </div>
    <div id="pwRandControls">
      <div class="field">
        <label style="display:flex;justify-content:space-between"><span>দৈর্ঘ্য (Length)</span><b id="pwLenLbl">${opts.len}</b></label>
        <input type="range" id="pwLen" min="8" max="32" value="${opts.len}" style="padding:0;accent-color:var(--accent)">
      </div>
      <div class="switch"><span>বড় হাতের অক্ষর (A–Z)</span><input type="checkbox" id="oUp" checked></div>
      <div class="switch"><span>ছোট হাতের অক্ষর (a–z)</span><input type="checkbox" id="oLo" checked></div>
      <div class="switch"><span>সংখ্যা (0–9)</span><input type="checkbox" id="oDi" checked></div>
      <div class="switch"><span>সিম্বল (!@#$%)</span><input type="checkbox" id="oSy" checked></div>
      <div class="switch"><span>বিভ্রান্তিকর অক্ষর বাদ (O/0, l/1)</span><input type="checkbox" id="oAm" checked></div>
    </div>
    <div id="pwPhraseControls" class="hidden">
      <div class="field">
        <label style="display:flex;justify-content:space-between"><span>শব্দের সংখ্যা (Words)</span><b id="pwWordLbl">${opts.words}</b></label>
        <input type="range" id="pwWords" min="3" max="7" value="${opts.words}" style="padding:0;accent-color:var(--accent)">
      </div>
    </div>
  `);

  const q = (s) => m.el.querySelector(s);
  const refresh = () => {
    current = genPassword(opts);
    q('#pwVal').textContent = current;
    const st = strengthMeta(current, opts.mode, opts.words);
    q('#pwStr').textContent = st.label;
    q('#pwStr').className = 'nx-str ' + st.cls;
    q('#pwFill').style.width = st.pct + '%';
    q('#pwFill').className = st.cls;
  };
  refresh();

  q('#pmRand').onclick = () => {
    opts.mode = 'random';
    q('#pmRand').classList.add('active'); q('#pmPhrase').classList.remove('active');
    q('#pwRandControls').classList.remove('hidden'); q('#pwPhraseControls').classList.add('hidden');
    refresh();
  };
  q('#pmPhrase').onclick = () => {
    opts.mode = 'passphrase';
    q('#pmPhrase').classList.add('active'); q('#pmRand').classList.remove('active');
    q('#pwPhraseControls').classList.remove('hidden'); q('#pwRandControls').classList.add('hidden');
    refresh();
  };
  q('#pwWords').oninput = (e) => { opts.words = +e.target.value; q('#pwWordLbl').textContent = opts.words; refresh(); };
  q('#pwLen').oninput = (e) => { opts.len = +e.target.value; q('#pwLenLbl').textContent = opts.len; refresh(); };
  q('#oUp').onchange = (e) => { opts.upper = e.target.checked; refresh(); };
  q('#oLo').onchange = (e) => { opts.lower = e.target.checked; refresh(); };
  q('#oDi').onchange = (e) => { opts.digits = e.target.checked; refresh(); };
  q('#oSy').onchange = (e) => { opts.symbols = e.target.checked; refresh(); };
  q('#oAm').onchange = (e) => { opts.noAmb = e.target.checked; refresh(); };
  q('#pwNew').onclick = () => refresh();
  q('#pwBox').onclick = async () => { await copyText(current, true); toast('পাসওয়ার্ড কপি হয়েছে ✓'); };
  q('#pwCopy').onclick = async () => { await copyText(current, true); toast('পাসওয়ার্ড কপি হয়েছে ✓'); };
  q('#pwFillBtn').onclick = async () => {
    await copyText(current, true);
    const ok = await fillPasswordInActiveTab(current);
    toast(ok ? 'পাসওয়ার্ড পেজে বসে গেছে ⚡' : 'পাসওয়ার্ড ফিল্ড মেলেনি — কপি হয়েছে ✓');
  };
}
