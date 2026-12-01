// Multiple Auto-Fill profiles (personal / job application / business) — built on top of the existing
// single "profile" the Safi engine uses: switching copies the chosen profile into it via SAVE_PROFILE.
import { openModal, esc, toast, confirmDialog, inputDialog } from './ui.js';
import { ic } from './icons.js';
import { sevenColor } from './site.js';

const KEY = 'ap.profiles.v1';
const get = (k) => new Promise((r) => chrome.storage.local.get(k, (d) => r(d || {})));
const set = (o) => new Promise((r) => chrome.storage.local.set(o, () => r()));
const send = (message) => new Promise((resolve) => chrome.runtime.sendMessage(message, (res) => resolve(chrome.runtime.lastError ? { ok: false, error: chrome.runtime.lastError.message } : res || { ok: false })));
const uid = () => Math.random().toString(36).slice(2, 9);
const filledCount = (p) => Object.values(p || {}).filter((v) => String(v?.en || '').trim() || String(v?.bn || '').trim()).length;

async function load() {
  const d = await get([KEY, 'profile']);
  let st = d[KEY];
  if (!st?.list?.length) st = { activeId: 'base', list: [{ id: 'base', name: 'ব্যক্তিগত', profile: d.profile || {} }] };
  return { st, current: d.profile || {} };
}

export async function activeProfileName() {
  const { st } = await load();
  return st.list.find((p) => p.id === st.activeId)?.name || 'ব্যক্তিগত';
}

export async function openProfiles(onChange) {
  const m = openModal('<div id="pf"></div>');
  const root = m.el.querySelector('#pf');
  let { st, current } = await load();
  const save = () => set({ [KEY]: st });
  // keep the active slot in sync with what the user edited in "My Information"
  const syncActive = () => { const a = st.list.find((p) => p.id === st.activeId); if (a) a.profile = current; };
  syncActive(); await save();

  function paint() {
    root.innerHTML = `
      <h3>${ic('user')} অটো-ফিল প্রোফাইল</h3>
      <p class="hint">আলাদা আলাদা তথ্যের সেট রাখুন (ব্যক্তিগত, চাকরির আবেদন, ব্যবসা)। একটিতে সুইচ করলে Auto Fill সেই তথ্যই ব্যবহার করবে।</p>
      <div class="alias-list">
        ${st.list.map((p, idx) => `<div class="alias-row pf-row ${p.id === st.activeId ? 'on' : ''}">
          <div class="avatar" style="width:32px;height:32px;border-radius:10px;font-size:13px;background:${sevenColor(idx)}">${esc((p.name || 'P')[0].toUpperCase())}</div>
          <div class="alias-info"><b>${esc(p.name)} ${p.id === st.activeId ? '<span class="status-pill">চালু</span>' : ''}</b><small>${filledCount(p.profile)}টি ঘর পূর্ণ</small></div>
          ${p.id === st.activeId ? '' : `<button class="btn sm primary" data-use="${p.id}">ব্যবহার</button>`}
          <button class="mini" data-ren="${p.id}" title="নাম বদলান">${ic('pencil', 'sm')}</button>
          ${st.list.length > 1 ? `<button class="mini" data-del="${p.id}" title="মুছুন">${ic('trash', 'sm')}</button>` : ''}
        </div>`).join('')}
      </div>
      <button class="btn block" id="pfNew">${ic('copy', 'sm')} বর্তমান তথ্য থেকে নতুন প্রোফাইল</button>
      <button class="btn block" id="pfEmpty">+ খালি প্রোফাইল</button>`;
    root.querySelectorAll('[data-use]').forEach((b) => (b.onclick = async () => {
      syncActive();
      const target = st.list.find((p) => p.id === b.dataset.use);
      const r = await send({ type: 'SAVE_PROFILE', profile: target.profile });
      if (!r?.ok) return toast(r?.error || 'প্রোফাইল বদলানো যায়নি');
      st.activeId = target.id; current = target.profile; await save();
      paint(); onChange?.(); toast(`“${target.name}” চালু হয়েছে ✅`);
    }));
    root.querySelectorAll('[data-ren]').forEach((b) => (b.onclick = async () => {
      const p = st.list.find((x) => x.id === b.dataset.ren);
      const n = await inputDialog('প্রোফাইলের নাম', { value: p.name });
      if (n?.trim()) { p.name = n.trim(); await save(); paint(); onChange?.(); }
    }));
    root.querySelectorAll('[data-del]').forEach((b) => (b.onclick = async () => {
      const p = st.list.find((x) => x.id === b.dataset.del);
      if (!(await confirmDialog('প্রোফাইল মুছবেন?', `“${p.name}” মুছে যাবে।`, 'মুছুন', true))) return;
      st.list = st.list.filter((x) => x.id !== p.id);
      if (st.activeId === p.id) {
        st.activeId = st.list[0].id; current = st.list[0].profile;
        await send({ type: 'SAVE_PROFILE', profile: current });
      }
      await save(); paint(); onChange?.();
    }));
    const add = async (profile) => {
      const n = await inputDialog('নতুন প্রোফাইলের নাম', { placeholder: 'যেমন: চাকরির আবেদন' });
      if (!n?.trim()) return;
      st.list.push({ id: uid(), name: n.trim(), profile: JSON.parse(JSON.stringify(profile)) });
      await save(); paint(); onChange?.(); toast('প্রোফাইল তৈরি হয়েছে ✅');
    };
    root.querySelector('#pfNew').onclick = () => add(current);
    root.querySelector('#pfEmpty').onclick = () => add({});
  }
  paint();
}
