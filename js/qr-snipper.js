// Interactive Drag-to-Select QR Code Snipper injected into active tab
(() => {
  const OLD_ID = '__omnikey_qr_snipper';
  const existing = document.getElementById(OLD_ID);
  if (existing) { existing.remove(); return; }

  const host = document.createElement('div');
  host.id = OLD_ID;
  host.style.cssText = [
    'position:fixed', 'inset:0', 'z-index:2147483647',
    'cursor:crosshair', 'user-select:none', '-webkit-user-select:none',
    'background:rgba(2,6,23,0.42)', 'margin:0', 'padding:0',
  ].join(';');

  const tip = document.createElement('div');
  tip.style.cssText = [
    'position:fixed', 'top:16px', 'left:50%', 'transform:translateX(-50%)',
    'z-index:2147483647', 'padding:9px 16px', 'border-radius:999px',
    'background:rgba(15,23,42,0.92)', 'color:#f8fafc',
    'border:1px solid rgba(56,189,248,0.45)',
    'box-shadow:0 12px 30px rgba(0,0,0,0.45)',
    'font:600 13px/1.35 -apple-system,BlinkMacSystemFont,"Segoe UI","Hind Siliguri",sans-serif',
    'pointer-events:none', 'white-space:nowrap', 'max-width:92vw', 'overflow:hidden', 'text-overflow:ellipsis',
  ].join(';');
  tip.textContent = '📷 QR কোডের উপর মাউস দিয়ে টেনে সিলেক্ট করে ছেড়ে দিন — অটো 2FA সেট হবে  |  ক্লিক = ফুল স্ক্রিন  |  Esc = বাতিল';

  const box = document.createElement('div');
  box.style.cssText = [
    'position:fixed', 'display:none', 'pointer-events:none',
    'border:2.5px solid #22d3ee', 'border-radius:10px',
    'background:rgba(34,211,238,0.08)',
    'box-shadow:0 0 0 9999px rgba(2,6,23,0.52), 0 0 22px rgba(34,211,238,0.55)',
  ].join(';');

  host.append(box, tip);
  document.documentElement.appendChild(host);

  let dragging = false;
  let sx = 0, sy = 0, cx = 0, cy = 0;

  function showPageBanner(msg, ok = true) {
    const oldToast = document.getElementById('__omnikey_qr_toast');
    if (oldToast) oldToast.remove();
    const el = document.createElement('div');
    el.id = '__omnikey_qr_toast';
    el.style.cssText = [
      'position:fixed', 'top:20px', 'right:20px', 'z-index:2147483647',
      'padding:12px 18px', 'border-radius:14px', 'max-width:360px',
      ok ? 'background:linear-gradient(135deg,#065f46,#047857)' : 'background:linear-gradient(135deg,#7f1d1d,#b91c1c)',
      'color:#ffffff', 'border:1px solid rgba(255,255,255,0.28)',
      'box-shadow:0 16px 36px rgba(0,0,0,0.4)',
      'font:600 13px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI","Hind Siliguri",sans-serif',
      'transition:opacity 0.25s ease',
    ].join(';');
    el.textContent = msg;
    document.documentElement.appendChild(el);
    setTimeout(() => { el.style.opacity = '0'; setTimeout(() => el.remove(), 260); }, 4200);
  }

  function cleanup() {
    window.removeEventListener('keydown', onKey, true);
    host.remove();
  }

  function onKey(e) {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      cleanup();
    }
  }
  window.addEventListener('keydown', onKey, true);

  host.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    dragging = true;
    sx = cx = e.clientX;
    sy = cy = e.clientY;
    host.style.background = 'transparent';
    box.style.display = 'block';
    box.style.left = sx + 'px';
    box.style.top = sy + 'px';
    box.style.width = '0px';
    box.style.height = '0px';
  });

  host.addEventListener('mousemove', (e) => {
    if (!dragging) return;
    cx = e.clientX;
    cy = e.clientY;
    const x = Math.min(sx, cx);
    const y = Math.min(sy, cy);
    const w = Math.abs(cx - sx);
    const h = Math.abs(cy - sy);
    box.style.left = x + 'px';
    box.style.top = y + 'px';
    box.style.width = w + 'px';
    box.style.height = h + 'px';
  });

  host.addEventListener('mouseup', (e) => {
    if (!dragging) return;
    dragging = false;
    cx = e.clientX;
    cy = e.clientY;
    const x = Math.min(sx, cx);
    const y = Math.min(sy, cy);
    const w = Math.abs(cx - sx);
    const h = Math.abs(cy - sy);
    cleanup();

    const rect = (w >= 14 && h >= 14)
      ? { x, y, w, h, vw: window.innerWidth, vh: window.innerHeight, dpr: window.devicePixelRatio || 1 }
      : null;

    // Wait 2 animation frames so browser repaints page cleanly without overlay scrim
    requestAnimationFrame(() => requestAnimationFrame(() => {
      chrome.runtime.sendMessage({ type: 'VK_QR_SNIP_CAPTURE', rect }, (res) => {
        if (chrome.runtime.lastError || !res) {
          showPageBanner('⚠️ QR স্ক্যান ব্যর্থ হয়েছে — আবার চেষ্টা করুন', false);
          return;
        }
        if (res.ok && res.added > 0) {
          const names = (res.labels || []).slice(0, 2).join(', ');
          showPageBanner(`✅ ${res.added}টি 2FA অটো সেট হয়েছে${names ? ': ' + names : ''}! (OMNIKEY PRO)`, true);
        } else if (res.ok && res.duplicate > 0) {
          showPageBanner('ℹ️ এই 2FA কী আগেই আপনার অ্যাকাউন্টে সেভ করা আছে', true);
        } else {
          showPageBanner(res.error || '⚠️ নির্বাচিত জায়গায় কোনো 2FA QR কোড পাওয়া যায়নি', false);
        }
      });
    }));
  });
})();
