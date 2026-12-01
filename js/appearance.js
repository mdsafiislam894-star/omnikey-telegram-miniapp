// Appearance sheet — থিম + ডার্ক/লাইট/অটো বাছাই (শুধু UI; সেটিংস সংরক্ষণ আগের মতোই app.js করে)
import { openModal, esc } from './ui.js';
import { ic, ICONS } from './icons.js';

// প্রিভিউ রং (themes.css-এর সাথে মিল রাখা): [dark, light] × {bg, text, accent, g1, g2}
export const THEMES = [
  { id: 'claude', name: 'Claude Orange', vibe: 'উষ্ণ ও মার্জিত',
    d: ['#1c1b19', '#f3efe6', '#e5855f', '#ee9a74', '#cc6240'], l: ['#f4f1ea', '#2b2822', '#c4623f', '#da7a58', '#bb5434'] },
  { id: 'noir', name: 'Noir Gold', vibe: 'কালো-সোনালি বিলাস',
    d: ['#09090b', '#f6f0e0', '#e6c06b', '#f3d890', '#b9892f'], l: ['#f5f2ea', '#1d1a14', '#8e6818', '#b98a2b', '#86600f'] },
  { id: 'nebula', name: 'Nebula', vibe: 'রহস্যময় মহাজাগতিক',
    d: ['#0c0a1e', '#eeeaff', '#9d8fff', '#8c7bff', '#c25ef2'], l: ['#f3f0ff', '#1f1842', '#5b44dc', '#6e59f0', '#a548df'] },
  { id: 'rose', name: 'Rosé', vibe: 'কোমল ও আধুনিক',
    d: ['#180d12', '#ffeff4', '#f77ea8', '#f76a9b', '#ff8d6b'], l: ['#fff4f7', '#3b1623', '#c92c62', '#e0457b', '#ef6a5b'] },
  { id: 'arctic', name: 'Arctic', vibe: 'ঠান্ডা ও ঝকঝকে',
    d: ['#07131b', '#e7f7fd', '#3fcbee', '#46d2f2', '#4a9bf5'], l: ['#eef8fc', '#0d2733', '#0b78a3', '#1597c6', '#2563d8'] },
  { id: 'forest', name: 'Forest', vibe: 'শান্ত গভীর বন',
    d: ['#08120d', '#e9f4ed', '#52d58f', '#4bd18a', '#a6d046'], l: ['#eff6f0', '#14291b', '#1b7a47', '#24985b', '#5f9b1f'] },
];
export const PALETTE_IDS = THEMES.map((t) => t.id);

const half = (c) => `<span class="ap-half" style="--pb:${c[0]};--pt:${c[1]};--pa:${c[2]};--pg1:${c[3]};--pg2:${c[4]}"><i class="b"></i><i></i><i class="s"></i></span>`;

/**
 * @param {{mode:()=>string, palette:()=>string, setMode:(m:string)=>void, setPalette:(p:string)=>void}} api
 */
export function openAppearance(api) {
  const m = openModal(`
    <h3>${ic('sparkle')} অ্যাপিয়ারেন্স</h3>
    <div class="ap-sec">মোড</div>
    <div class="ap-modes" id="apModes">
      <button class="ap-mode" data-m="auto">${ic('monitor')} অটো</button>
      <button class="ap-mode" data-m="dark">${ICONS.moon} ডার্ক</button>
      <button class="ap-mode" data-m="light">${ICONS.sun} লাইট</button>
    </div>
    <div class="ap-sec">থিম</div>
    <div class="ap-grid" id="apGrid">
      ${THEMES.map((t) => `
        <button class="ap-card" data-p="${t.id}" aria-label="${esc(t.name)}">
          <span class="ap-prev">${half(t.d)}${half(t.l)}</span>
          <span class="ap-name">${esc(t.name)}<small>${esc(t.vibe)}</small></span>
          <span class="ap-tick">${ic('check')}</span>
        </button>`).join('')}
    </div>
    <p class="ap-foot">প্রতিটি থিম ডার্ক ও লাইট — দুই মোডেই সমান সুন্দর।</p>`);
  const paint = () => {
    m.el.querySelectorAll('.ap-mode').forEach((b) => b.classList.toggle('on', b.dataset.m === api.mode()));
    m.el.querySelectorAll('.ap-card').forEach((b) => b.classList.toggle('on', b.dataset.p === api.palette()));
  };
  m.el.querySelector('#apModes').onclick = (e) => { const b = e.target.closest('[data-m]'); if (b) { api.setMode(b.dataset.m); paint(); } };
  m.el.querySelector('#apGrid').onclick = (e) => { const b = e.target.closest('[data-p]'); if (b) { api.setPalette(b.dataset.p); paint(); } };
  paint();
  return m;
}
