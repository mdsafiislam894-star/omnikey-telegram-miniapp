// AuthPro — photo & signature core (classic script: used by the popup AND the page content script).
// Resizes / crops / compresses to an exact size + KB limit and keeps the saved result in chrome.storage.local.
(() => {
  if (globalThis.APImg) return;
  const KEY = 'ap.docs.v1';
  const DEFAULTS = { photo: { w: 300, h: 300, kb: 100 }, sign: { w: 300, h: 80, kb: 60 } };
  const BN = '০১২৩৪৫৬৭৮৯';
  const toAscii = (s) => String(s || '').replace(/[০-৯]/g, (d) => String(BN.indexOf(d)));

  const loadImg = (src) => new Promise((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = () => rej(new Error('ছবিটি পড়া যায়নি'));
    i.src = src;
  });
  const fileToDataUrl = (f) => new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result);
    r.onerror = () => rej(new Error('ফাইল পড়া যায়নি'));
    r.readAsDataURL(f);
  });
  function dataUrlToBlob(u) {
    const [head, b64] = String(u).split(',');
    const mime = (head.match(/data:([^;]+)/) || [])[1] || 'image/jpeg';
    const bin = atob(b64);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return new Blob([arr], { type: mime });
  }
  const toBlob = (canvas, q) => new Promise((res) => canvas.toBlob(res, 'image/jpeg', q));
  const blobToDataUrl = (b) => fileToDataUrl(b);

  function canvasOf(w, h) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
    g.imageSmoothingQuality = 'high';
    return { c, g };
  }

  // Crop empty white margins around a signature so it fills the box.
  function trimWhite(img) {
    const { c, g } = canvasOf(img.naturalWidth, img.naturalHeight);
    g.drawImage(img, 0, 0);
    const { width: W, height: H } = c;
    const d = g.getImageData(0, 0, W, H).data;
    let x0 = W, y0 = H, x1 = 0, y1 = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      if (d[i + 3] > 20 && (d[i] + d[i + 1] + d[i + 2]) / 3 < 225) {
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      }
    }
    if (x1 <= x0 || y1 <= y0) return { src: c, x: 0, y: 0, w: W, h: H };
    const px = Math.round((x1 - x0) * 0.04) + 2, py = Math.round((y1 - y0) * 0.12) + 2;
    x0 = Math.max(0, x0 - px); y0 = Math.max(0, y0 - py);
    x1 = Math.min(W, x1 + px); y1 = Math.min(H, y1 + py);
    return { src: c, x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }

  // kind: 'photo' (cover-crop) | 'sign' (trim + contain). cfg: {w,h,kb}
  async function process(srcDataUrl, kind, cfg) {
    const c0 = { ...DEFAULTS[kind], ...(cfg || {}) };
    const w = Math.max(16, Math.round(c0.w)), h = Math.max(16, Math.round(c0.h));
    const maxBytes = Math.floor(Math.max(5, c0.kb) * 1024 * 0.96);
    const img = await loadImg(srcDataUrl);
    const { c, g } = canvasOf(w, h);
    if (kind === 'sign') {
      const t = trimWhite(img);
      const k = Math.min(w / t.w, h / t.h);
      const dw = t.w * k, dh = t.h * k;
      g.drawImage(t.src, t.x, t.y, t.w, t.h, (w - dw) / 2, (h - dh) / 2, dw, dh);
    } else {
      const iw = img.naturalWidth, ih = img.naturalHeight;
      const k = Math.max(w / iw, h / ih);
      const sw = w / k, sh = h / k;
      const sx = (iw - sw) / 2;
      const sy = Math.max(0, Math.min(ih - sh, (ih - sh) * 0.3)); // keep the head, trim from the bottom
      g.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);
    }
    let lo = 0.2, hi = 0.95, best = await toBlob(c, lo), q = lo;
    if (best.size > maxBytes) { // cannot fit even at the lowest quality: shrink quality further
      for (q = 0.15; q >= 0.03 && best.size > maxBytes; q -= 0.04) best = await toBlob(c, q);
    } else {
      best = await toBlob(c, hi); q = hi;
      if (best.size > maxBytes) {
        best = await toBlob(c, lo); q = lo;
        for (let i = 0; i < 7; i++) {
          const mid = (lo + hi) / 2, b = await toBlob(c, mid);
          if (b.size <= maxBytes) { lo = mid; best = b; q = mid; } else hi = mid;
        }
      }
    }
    return { dataUrl: await blobToDataUrl(best), bytes: best.size, w, h, q: Math.round(q * 100) };
  }

  // Downscale a big phone photo before storing the "original" (keeps storage small).
  async function normalizeOriginal(file) {
    const url = await fileToDataUrl(file);
    const img = await loadImg(url);
    const m = Math.max(img.naturalWidth, img.naturalHeight);
    if (m <= 1400 && file.size <= 900 * 1024) return url;
    const k = Math.min(1, 1400 / m);
    const { c, g } = canvasOf(Math.round(img.naturalWidth * k), Math.round(img.naturalHeight * k));
    g.drawImage(img, 0, 0, c.width, c.height);
    return blobToDataUrl(await toBlob(c, 0.9));
  }

  // Reads "300x300", "300 × 80 px", "100KB", "1 MB" (also Bengali digits) from the text near a file input.
  function hintsFromText(text) {
    const t = toAscii(text).replace(/×/g, 'x').replace(/\s+/g, ' ');
    const out = {};
    const d = t.match(/(\d{2,4})\s*(?:x|\*|by)\s*(\d{2,4})/i);
    if (d) {
      const a = +d[1], b = +d[2];
      if (a >= 20 && b >= 20 && a <= 4000 && b <= 4000) { out.w = a; out.h = b; }
    }
    const k = t.match(/(\d{1,4}(?:\.\d+)?)\s*(kb|mb)\b/i);
    if (k) out.kb = Math.round(parseFloat(k[1]) * (/mb/i.test(k[2]) ? 1024 : 1));
    return out;
  }

  const store = {
    get: () => new Promise((res) => chrome.storage.local.get(KEY, (d) => res((d && d[KEY]) || {}))),
    set: (v) => new Promise((res) => chrome.storage.local.set({ [KEY]: v }, () => res())),
  };

  globalThis.APImg = { KEY, DEFAULTS, process, normalizeOriginal, hintsFromText, dataUrlToBlob, fileToDataUrl, store };
})();
