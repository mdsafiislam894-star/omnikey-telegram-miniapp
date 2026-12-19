// Appearance sheet — Spectra Atelier (১০টি লাক্সারি থিম × ডার্ক/লাইট)
import { openModal, esc } from './ui.js';
import { ic, ICONS } from './icons.js';

// প্রিভিউ রং (themes.css-এর সাথে হুবহু মিল): [dark, light] × [bg, text, accent, g1, g2]
export const THEMES = [
  { id: 'obsidian', name: 'Obsidian Gold', vibe: 'ব্ল্যাক অবসিডিয়ান · ২৪কে গোল্ড', fam: 'Haute',
    d: ['#070709', '#f6f1e6', '#e2be73', '#f3d999', '#b88732'], l: ['#f7f3ea', '#1c1710', '#9a6d1f', '#c99a3f', '#8a5d14'] },
  { id: 'emerald', name: 'Imperial Emerald', vibe: 'পান্না-সবুজ · শ্যাম্পেইন গোল্ড', fam: 'Jewel',
    d: ['#040d0a', '#eef8f3', '#34d399', '#3de2a8', '#0d8a68'], l: ['#edf6f1', '#0c241b', '#0c7c59', '#149c72', '#086145'] },
  { id: 'sapphire', name: 'Midnight Sapphire', vibe: 'সুইস স্যাফায়ার · প্ল্যাটিনাম', fam: 'Horology',
    d: ['#050a18', '#edf3ff', '#6da8ff', '#82b8ff', '#3668e0'], l: ['#eef3fb', '#0e1b38', '#1f54cc', '#376ee8', '#1640a8'] },
  { id: 'rosegold', name: 'Champagne Rosé', vibe: 'রোজ গোল্ড · পার্ল সাটিন', fam: 'Atelier',
    d: ['#120b0e', '#fcf0ec', '#eba59c', '#f5beb4', '#c46e78'], l: ['#fbf2f0', '#2e141c', '#b84a5e', '#d4677b', '#9c3449'] },
  { id: 'amethyst', name: 'Royal Amethyst', vibe: 'অ্যামেথিস্ট · সিলভার মিস্ট', fam: 'Jewel',
    d: ['#090614', '#f3efff', '#b794ff', '#c4a2ff', '#7c4dff'], l: ['#f3effc', '#1e113b', '#6638d9', '#8255f2', '#5124bf'] },
  { id: 'titanium', name: 'Brushed Titanium', vibe: 'ন্যাচারাল টাইটানিয়াম · আল্ট্রা', fam: 'Monolith',
    d: ['#0c0d10', '#f2f3f5', '#d4c5b2', '#e5d8c8', '#9d9489'], l: ['#ecedef', '#17181c', '#32353f', '#454957', '#1e2028'] },
  { id: 'crimson', name: 'Bordeaux Noir', vibe: 'ওয়াইন বারগান্ডি · গোল্ড', fam: 'Haute',
    d: ['#100508', '#fcefe9', '#f0657e', '#ff7b92', '#a81c3c'], l: ['#faf0f1', '#330c15', '#9e1c3a', '#bf284b', '#7d112b'] },
  { id: 'pearl', name: 'Silk Cashmere', vibe: 'কাশ্মীর সিল্ক · ওয়ার্ম ব্রোঞ্জ', fam: 'Sculpted',
    d: ['#191716', '#f4eee7', '#d8b28a', '#e5c49f', '#a97c50'], l: ['#efeae2', '#29221c', '#8f5e34', '#b07a49', '#754922'] },
  { id: 'arctic', name: 'Glacier Crystal', vibe: 'হিমবাহ ক্রিস্টাল · আইস সায়ান', fam: 'Crystal',
    d: ['#040d14', '#eaf9ff', '#5cd6f5', '#6ee4ff', '#2389d9'], l: ['#edf7fc', '#092230', '#0b74a8', '#1893cc', '#09598c'] },
  { id: 'onyx', name: 'Pure Onyx OLED', vibe: 'জেট ব্ল্যাক · ডায়মন্ড হোয়াইট', fam: 'Monolith',
    d: ['#000000', '#fafafa', '#f0f0f5', '#ffffff', '#bdbdc9'], l: ['#f4f4f6', '#0c0c0f', '#141418', '#26262e', '#09090c'] },
];
export const PALETTE_IDS = THEMES.map((t) => t.id);

const half = (c) => `<span class="ap-half" style="--pb:${c[0]};--pt:${c[1]};--pa:${c[2]};--pg1:${c[3]};--pg2:${c[4]}"><i class="b"></i><i></i><i class="s"></i></span>`;

/**
 * @param {{mode:()=>string, palette:()=>string, setMode:(m:string)=>void, setPalette:(p:string)=>void}} api
 */
export function openAppearance(api) {
  const m = openModal(`
    <h3>${ic('sparkle')} Spectra Atelier · অ্যাপিয়ারেন্স</h3>
    <div class="ap-sec">মোড</div>
    <div class="ap-modes" id="apModes">
      <button class="ap-mode" data-m="auto">${ic('monitor')} অটো</button>
      <button class="ap-mode" data-m="dark">${ICONS.moon} ডার্ক</button>
      <button class="ap-mode" data-m="light">${ICONS.sun} লাইট</button>
    </div>
    <div class="ap-sec">লাক্সারি থিম</div>
    <div class="ap-grid" id="apGrid">
      ${THEMES.map((t, idx) => `
        <button class="ap-card" data-p="${t.id}" aria-label="${esc(t.name)}" style="--i:${idx}">
          <span class="ap-prev">${half(t.d)}${half(t.l)}</span>
          <span class="ap-name">${esc(t.name)}${t.fam ? `<span class="ap-fam">${esc(t.fam)}</span>` : ''}<small>${esc(t.vibe)}</small></span>
          <span class="ap-tick">${ic('check')}</span>
        </button>`).join('')}
    </div>
    <p class="ap-foot">১০টি লাক্সারি থিম × ডার্ক/লাইট — প্রতিটি থিমে আলাদা টেক্সচার, বর্ডার ও লাক্সারি ফিনিশ।</p>`);
  const paint = () => {
    m.el.querySelectorAll('.ap-mode').forEach((b) => b.classList.toggle('on', b.dataset.m === api.mode()));
    m.el.querySelectorAll('.ap-card').forEach((b) => b.classList.toggle('on', b.dataset.p === api.palette()));
  };
  m.el.querySelector('#apModes').onclick = (e) => { const b = e.target.closest('[data-m]'); if (b) { api.setMode(b.dataset.m); paint(); } };
  m.el.querySelector('#apGrid').onclick = (e) => { const b = e.target.closest('[data-p]'); if (b) { api.setPalette(b.dataset.p); paint(); } };
  paint();
  return m;
}
