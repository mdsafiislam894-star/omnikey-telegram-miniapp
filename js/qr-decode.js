// Pure-JS Offline QR Code Decoder (jsQR + OffscreenCanvas/Canvas) — works on all Chromium/Windows/Linux/macOS
import './jsqr-lib.js';

function getJsQR() {
  return globalThis.jsQR || self?.jsQR || null;
}

function makeCanvas(w, h) {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }
  return null;
}

export function decodeQrFromImageData(data, width, height) {
  const fn = getJsQR();
  if (!fn || !data || !width || !height) return '';
  try {
    const res = fn(data, width, height, { inversionAttempts: 'attemptBoth' });
    if (res?.data) return res.data;
  } catch {}
  return '';
}

function tryScaledPass(bmp, sx, sy, sw, sh, targetMaxDim = 0) {
  let dw = Math.max(1, Math.round(sw));
  let dh = Math.max(1, Math.round(sh));
  if (targetMaxDim > 0) {
    const scale = targetMaxDim / Math.max(dw, dh);
    dw = Math.max(24, Math.round(dw * scale));
    dh = Math.max(24, Math.round(dh * scale));
  }
  const c = makeCanvas(dw, dh);
  if (!c) return '';
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) return '';
  ctx.imageSmoothingEnabled = targetMaxDim === 0 || targetMaxDim < Math.max(sw, sh);
  ctx.drawImage(bmp, sx, sy, sw, sh, 0, 0, dw, dh);
  const img = ctx.getImageData(0, 0, dw, dh);
  const direct = decodeQrFromImageData(img.data, dw, dh);
  if (direct) return direct;

  // High-contrast monochrome binarized retry for low-contrast / stylized QR screenshots
  const d = img.data;
  const bin = new Uint8ClampedArray(d.length);
  for (let i = 0; i < d.length; i += 4) {
    const lum = (d[i] * 0.299) + (d[i + 1] * 0.587) + (d[i + 2] * 0.114);
    const v = lum > 138 ? 255 : 0;
    bin[i] = v; bin[i + 1] = v; bin[i + 2] = v; bin[i + 3] = 255;
  }
  return decodeQrFromImageData(bin, dw, dh);
}

/**
 * Decodes QR code(s) from an ImageBitmap (optionally cropped to a normalized/CSS rect).
 * Returns array of decoded non-empty strings.
 */
export async function decodeQrFromBitmap(bmp, cropRect = null) {
  if (!bmp) return [];
  const found = [];

  if (cropRect && cropRect.w >= 12 && cropRect.h >= 12) {
    const scaleX = cropRect.vw ? (bmp.width / cropRect.vw) : (cropRect.dpr || 1);
    const scaleY = cropRect.vh ? (bmp.height / cropRect.vh) : (cropRect.dpr || 1);
    const pad = 20 * Math.max(scaleX, scaleY);
    const sx = Math.max(0, Math.floor(cropRect.x * scaleX - pad));
    const sy = Math.max(0, Math.floor(cropRect.y * scaleY - pad));
    const ex = Math.min(bmp.width, Math.ceil((cropRect.x + cropRect.w) * scaleX + pad));
    const ey = Math.min(bmp.height, Math.ceil((cropRect.y + cropRect.h) * scaleY + pad));
    const sw = Math.max(1, ex - sx);
    const sh = Math.max(1, ey - sy);

    let txt = tryScaledPass(bmp, sx, sy, sw, sh, 0);
    if (!txt && Math.max(sw, sh) < 320) txt = tryScaledPass(bmp, sx, sy, sw, sh, 520);
    if (!txt && Math.max(sw, sh) > 900) txt = tryScaledPass(bmp, sx, sy, sw, sh, 640);
    if (txt) {
      found.push(txt);
      return found;
    }
  }

  // Full image passes (native + normalized scaling)
  let fullTxt = tryScaledPass(bmp, 0, 0, bmp.width, bmp.height, 0);
  if (!fullTxt && Math.max(bmp.width, bmp.height) > 1200) {
    fullTxt = tryScaledPass(bmp, 0, 0, bmp.width, bmp.height, 960);
  }
  if (!fullTxt && Math.max(bmp.width, bmp.height) < 360) {
    fullTxt = tryScaledPass(bmp, 0, 0, bmp.width, bmp.height, 640);
  }
  if (fullTxt) found.push(fullTxt);

  // Optional native BarcodeDetector extra pass (can detect multiple QRs on one page if present)
  if ('BarcodeDetector' in globalThis) {
    try {
      const det = new BarcodeDetector({ formats: ['qr_code'] });
      const res = await det.detect(bmp);
      for (const r of res) {
        if (r?.rawValue && !found.includes(r.rawValue)) found.push(r.rawValue);
      }
    } catch {}
  }

  return found;
}
