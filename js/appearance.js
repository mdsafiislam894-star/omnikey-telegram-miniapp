// Appearance sheet — Spectra Liquid Prism (১০টি থিম × লাইট/ডার্ক + FX অ্যানিমেশন টগল)
import { openModal, esc } from './ui.js';
import { ic, ICONS } from './icons.js';

// প্রিভিউ রং (themes.css-এর সাথে হুবহু মিল): [light, dark] × [bg, text, accent, g1, g2]
export const THEMES = [
  { id: 'prism', name: 'Liquid Prism', vibe: 'রিফ্র্যাক্টিভ গ্লাস · লাইভ অরোরা', fam: 'Signature',
    l: ['#f1f6fd', '#0f172a', '#2563eb', '#0ea5e9', '#6366f1'], d: ['#070b14', '#f1f5f9', '#38bdf8', '#38bdf8', '#818cf8'] },
  { id: 'obsidian', name: 'Obsidian Gold', vibe: '২৪কে গোল্ড · আইভরি', fam: 'Haute',
    l: ['#f7f3ea', '#1c1710', '#9a6d1f', '#c99a3f', '#8a5d14'], d: ['#070709', '#f6f1e6', '#e2be73', '#f3d999', '#b88732'] },
  { id: 'emerald', name: 'Imperial Emerald', vibe: 'পান্না-সবুজ · অরোরা মিন্ট', fam: 'Jewel',
    l: ['#edf8f3', '#0c241b', '#059669', '#10b981', '#0d9488'], d: ['#040d0a', '#eef8f3', '#34d399', '#3de2a8', '#0d8a68'] },
  { id: 'sapphire', name: 'Midnight Sapphire', vibe: 'সুইস স্যাফায়ার · স্কাই', fam: 'Horology',
    l: ['#edf3fc', '#0e1b38', '#1d4ed8', '#3b82f6', '#4f46e5'], d: ['#050a18', '#edf3ff', '#6da8ff', '#82b8ff', '#3668e0'] },
  { id: 'rosegold', name: 'Champagne Rosé', vibe: 'রোজ পিংক · অরোরা পার্ল', fam: 'Atelier',
    l: ['#fcf2f4', '#2e141c', '#db2777', '#f472b6', '#c026d3'], d: ['#120b0e', '#fcf0ec', '#eba59c', '#f5beb4', '#c46e78'] },
  { id: 'amethyst', name: 'Royal Amethyst', vibe: 'ভায়োলেট · ম্যাজেন্টা মিস্ট', fam: 'Jewel',
    l: ['#f3effc', '#1e113b', '#7c3aed', '#8b5cf6', '#ec4899'], d: ['#090614', '#f3efff', '#b794ff', '#c4a2ff', '#7c4dff'] },
  { id: 'titanium', name: 'Brushed Titanium', vibe: 'টাইটানিয়াম · আর্কিটেকচারাল', fam: 'Monolith',
    l: ['#eef0f4', '#17181c', '#334155', '#475569', '#0f172a'], d: ['#0c0d10', '#f2f3f5', '#d4c5b2', '#e5d8c8', '#9d9489'] },
  { id: 'crimson', name: 'Bordeaux Noir', vibe: 'রুবি রোজ · গোল্ড অরোরা', fam: 'Haute',
    l: ['#faf0f2', '#330c15', '#be123c', '#f43f5e', '#9f1239'], d: ['#100508', '#fcefe9', '#f0657e', '#ff7b92', '#a81c3c'] },
  { id: 'pearl', name: 'Silk Cashmere', vibe: 'কাশ্মীর সিল্ক · ব্রোঞ্জ', fam: 'Sculpted',
    l: ['#f4efe8', '#29221c', '#9a6536', '#d49c6a', '#8f5e34'], d: ['#171514', '#f4eee7', '#d8b28a', '#e5c49f', '#a97c50'] },
  { id: 'arctic', name: 'Glacier Crystal', vibe: 'ক্রিস্টাল সায়ান · আইস', fam: 'Crystal',
    l: ['#ebf7fd', '#092230', '#0284c7', '#06b6d4', '#2563eb'], d: ['#040d14', '#eaf9ff', '#5cd6f5', '#6ee4ff', '#2389d9'] },
];
export const PALETTE_IDS = THEMES.map((t) => t.id);

const half = (c) => `<span class="ap-half" style="--pb:${c[0]};--pt:${c[1]};--pa:${c[2]};--pg1:${c[3]};--pg2:${c[4]}"><i class="b"></i><i></i><i class="s"></i></span>`;

/**
 * @param {{mode:()=>string, palette:()=>string, fx?:()=>boolean, setMode:(m:string)=>void, setPalette:(p:string)=>void, setFx?:(on:boolean)=>void}} api
 */
export function openAppearance(api) {
  const fxSupported = typeof api.fx === 'function' && typeof api.setFx === 'function';
  const m = openModal(`
    <h3>${ic('sparkle')} Spectra Liquid Prism</h3>
    <div class="ap-sec">মোড</div>
    <div class="ap-modes" id="apModes">
      <button class="ap-mode" data-m="light">${ICONS.sun} লাইট</button>
      <button class="ap-mode" data-m="dark">${ICONS.moon} ডার্ক</button>
      <button class="ap-mode" data-m="auto">${ic('monitor')} অটো</button>
    </div>
    ${fxSupported ? `
    <div class="ap-fx-row">
      <div>
        <b>✨ অ্যানিমেশন ও ইফেক্ট (FX)</b>
        <small>লাইভ অরোরা, লিকুইড ট্যাব ও কপি স্পার্ক (60fps GPU)</small>
      </div>
      <div class="switch" style="margin:0;padding:0;border:0;background:none">
        <input type="checkbox" id="apFxToggle" ${api.fx() ? 'checked' : ''} aria-label="FX টগল">
      </div>
    </div>` : ''}
    <div class="ap-sec">কালার থিম (১০টি × লাইট/ডার্ক)</div>
    <div class="ap-grid" id="apGrid">
      ${THEMES.map((t, idx) => `
        <button class="ap-card" data-p="${t.id}" aria-label="${esc(t.name)}" style="--i:${idx}">
          <span class="ap-prev">${half(t.l)}${half(t.d)}</span>
          <span class="ap-fam">${esc(t.fam)}</span>
          <span class="ap-name">${esc(t.name)}<small>${esc(t.vibe)}</small></span>
          <span class="ap-tick">${ic('check')}</span>
        </button>`).join('')}
    </div>
    <p class="ap-foot">Liquid Prism v14.0 · লাইট মোড ডিফল্ট · ২GB র‍্যাম ফোনেও আল্ট্রা-স্মুদ।</p>`);
  const paint = () => {
    m.el.querySelectorAll('.ap-mode').forEach((b) => b.classList.toggle('on', b.dataset.m === api.mode()));
    m.el.querySelectorAll('.ap-card').forEach((b) => b.classList.toggle('on', b.dataset.p === api.palette()));
    const fxEl = m.el.querySelector('#apFxToggle');
    if (fxEl && fxSupported) fxEl.checked = Boolean(api.fx());
  };
  m.el.querySelector('#apModes').onclick = (e) => { const b = e.target.closest('[data-m]'); if (b) { api.setMode(b.dataset.m); paint(); } };
  m.el.querySelector('#apGrid').onclick = (e) => { const b = e.target.closest('[data-p]'); if (b) { api.setPalette(b.dataset.p); paint(); } };
  const fxEl = m.el.querySelector('#apFxToggle');
  if (fxEl && fxSupported) {
    fxEl.onchange = () => { api.setFx(fxEl.checked); paint(); };
  }
  paint();
  return m;
}
