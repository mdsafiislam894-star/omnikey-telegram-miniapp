// MV3-compliant QR Scanner: Drag-to-Select Screen Snipper, Full Tab Capture, Image File & Camera QR
// Uses pure-JS jsQR (via lazy-imported qr-decode.js -> works everywhere with zero external CDN) + optional BarcodeDetector fallback.

async function loadQrDecode() {
  return import('./qr-decode.js');
}

async function decodeFromImageBitmap(bmp, cropRect = null) {
  const { decodeQrFromBitmap } = await loadQrDecode();
  return decodeQrFromBitmap(bmp, cropRect);
}

// Injects an interactive drag-to-select QR snipper onto the active tab so the user can drag over ANY QR code
export async function launchScreenQrSnipper() {
  if (!globalThis.chrome?.tabs?.query || !globalThis.chrome?.scripting?.executeScript) {
    throw new Error('ট্যাব ক্যাপচার শুধু Chrome এক্সটেনশনে কাজ করে');
  }
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (!tab?.id) throw new Error('সক্রিয় ট্যাব পাওয়া যায়নি');
  if (!/^https?:|^file:/i.test(tab.url || '')) {
    throw new Error('এই ব্রাউজার পেজে (chrome:// বা Extension পেজ) QR সিলেক্ট করা যাবে না — যেকোনো ওয়েবসাইট ট্যাবে চেষ্টা করুন');
  }
  await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    files: ['js/qr-snipper.js'],
  });
  return true;
}

// Captures the currently active browser tab and scans any visible QR code on screen!
export async function captureTabQr() {
  if (!globalThis.chrome?.tabs?.captureVisibleTab) {
    throw new Error('ট্যাব ক্যাপচার শুধু Chrome এক্সটেনশনে কাজ করে');
  }
  const dataUrl = await new Promise((resolve, reject) => {
    chrome.tabs.captureVisibleTab(null, { format: 'png' }, (url) => {
      if (chrome.runtime.lastError || !url) {
        return reject(new Error(chrome.runtime.lastError?.message || 'স্ক্রিন ক্যাপচার করা যায়নি'));
      }
      resolve(url);
    });
  });
  const blob = await (await fetch(dataUrl)).blob();
  const bmp = await createImageBitmap(blob);
  const results = await decodeFromImageBitmap(bmp);
  bmp.close?.();
  if (!results.length) throw new Error('বর্তমান ট্যাবের স্ক্রিনে কোনো QR কোড পাওয়া যায়নি');
  return results;
}

// Decode QR from an uploaded image/screenshot File
export async function scanImageFile(file) {
  const bmp = await createImageBitmap(file);
  const results = await decodeFromImageBitmap(bmp);
  bmp.close?.();
  if (!results.length) throw new Error('ছবিতে QR পাওয়া যায়নি');
  return results[0];
}

// Live webcam QR scan
export async function startCamera(video, onText) {
  const { decodeQrFromImageData } = await loadQrDecode();
  let det = null;
  if ('BarcodeDetector' in globalThis) {
    try { det = new BarcodeDetector({ formats: ['qr_code'] }); } catch {}
  }
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: { ideal: 'environment' } },
    audio: false,
  });
  video.srcObject = stream;
  await video.play();
  let running = true;
  const seen = new Set();

  let canvas = null;
  let ctx2d = null;

  (async function loop() {
    while (running) {
      if (video.videoWidth && video.videoHeight) {
        try {
          let text = '';
          if (det) {
            const r = await det.detect(video);
            text = r?.[0]?.rawValue || '';
          }
          if (!text) {
            if (!canvas) {
              canvas = document.createElement('canvas');
              ctx2d = canvas.getContext('2d', { willReadFrequently: true });
            }
            const maxDim = 560;
            const sc = Math.min(1, maxDim / Math.max(video.videoWidth, video.videoHeight));
            canvas.width = Math.max(1, Math.round(video.videoWidth * sc));
            canvas.height = Math.max(1, Math.round(video.videoHeight * sc));
            ctx2d.drawImage(video, 0, 0, canvas.width, canvas.height);
            const img = ctx2d.getImageData(0, 0, canvas.width, canvas.height);
            text = decodeQrFromImageData(img.data, canvas.width, canvas.height);
          }
          if (text && !seen.has(text)) { seen.add(text); onText(text); }
        } catch { /* ignore frame errors */ }
      }
      await new Promise((r) => setTimeout(r, 220));
    }
  })();

  return {
    stop() {
      running = false;
      stream.getTracks().forEach((t) => t.stop());
      video.srcObject = null;
    },
  };
}
