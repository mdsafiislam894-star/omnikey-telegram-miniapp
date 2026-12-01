// Active Tab Auto-Fill helper for Chrome Extension (2FA OTP codes & Temp Mail addresses).

async function clipFallback(txt) {
  try { await navigator.clipboard?.writeText?.(String(txt || '')); return true; } catch { return false; }
}

async function getActiveTabId() {
  if (!globalThis.chrome?.tabs?.query || !globalThis.chrome?.scripting?.executeScript) {
    return null;
  }
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  const tab = tabs?.[0];
  if (!tab?.id || /^(chrome|edge|about|chrome-extension):/i.test(tab.url || '')) {
    return null;
  }
  return tab.id;
}

export async function autofillOtpInActiveTab(code) {
  const clean = String(code || '').replace(/\s+/g, '');
  const tabId = await getActiveTabId();
  if (!tabId) return await clipFallback(clean);
  const [{ result }] = await chrome.scripting.executeScript({
    target: { tabId },
    args: [clean],
    func: (otp) => {
      const setVal = (el, val) => {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
        if (setter) setter.call(el, val);
        else el.value = val;
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      };
      const isVisible = (el) => el && el.offsetParent !== null && !el.disabled && !el.readOnly;
      const inputs = Array.from(document.querySelectorAll('input')).filter(isVisible);

      // 1. Check split single-digit OTP boxes (e.g., 6 separate 1-char inputs)
      const singleBoxes = inputs.filter((i) => i.maxLength === 1 && /^(tel|text|number|password)$/i.test(i.type || 'text'));
      if (singleBoxes.length >= otp.length) {
        for (let k = 0; k < otp.length; k++) setVal(singleBoxes[k], otp[k]);
        singleBoxes[otp.length - 1].focus();
        return { filled: true, mode: 'split' };
      }

      // 2. Check focused input first if it's a text/tel/number input
      const active = document.activeElement;
      if (active?.tagName === 'INPUT' && isVisible(active) && /^(text|tel|number|password|search)$/i.test(active.type || 'text')) {
        setVal(active, otp);
        return { filled: true, mode: 'focused' };
      }

      // 3. Heuristic match for OTP / 2FA / verification code fields
      const score = (i) => {
        const s = `${i.autocomplete} ${i.name} ${i.id} ${i.placeholder} ${i.getAttribute('aria-label') || ''}`.toLowerCase();
        if (i.autocomplete === 'one-time-code') return 100;
        if (/otp|totp|2fa|two.?factor|mfa|passcode|auth.?code|verif|pin|token|code|xxxxxx|app_totp|6-digit/.test(s)) return 80;
        if (i.inputMode === 'numeric' || i.type === 'tel') return 40;
        return 0;
      };
      const best = inputs.map((i) => ({ i, sc: score(i) })).filter((x) => x.sc > 0).sort((a, b) => b.sc - a.sc)[0];
      if (best) {
        best.i.focus();
        setVal(best.i, otp);
        return { filled: true, mode: 'heuristic' };
      }
      return { filled: false };
    },
  });
  return !!result?.filled;
}

export async function autofillEmailInActiveTab(email) {
  const clean = String(email || '').trim();
  const tabId = await getActiveTabId();
  if (!tabId) return await clipFallback(clean);
  const [{ result }] = await chrome.scripting.executeScript({
    target: { tabId },
    args: [String(email || '').trim()],
    func: (addr) => {
      const setVal = (el, val) => {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
        if (setter) setter.call(el, val);
        else el.value = val;
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      };
      const isVisible = (el) => el && el.offsetParent !== null && !el.disabled && !el.readOnly;
      const inputs = Array.from(document.querySelectorAll('input')).filter(isVisible);

      const active = document.activeElement;
      if (active?.tagName === 'INPUT' && isVisible(active) && /^(email|text)$/i.test(active.type || 'text')) {
        setVal(active, addr);
        return { filled: true };
      }

      const best = inputs.find((i) => i.type === 'email')
        || inputs.find((i) => /email|e-mail|mail|user/i.test(`${i.name} ${i.id} ${i.placeholder} ${i.autocomplete}`));
      if (best) {
        best.focus();
        setVal(best, addr);
        return { filled: true };
      }
      return { filled: false };
    },
  });
  return !!result?.filled;
}

export async function autofillSignupComboInActiveTab(email, password) {
  const tabId = await getActiveTabId();
  if (!tabId) {
    await clipFallback(`${email}\n${password}`);
    return { emailFilled: false, passFilled: 0, copied: true };
  }
  const [{ result }] = await chrome.scripting.executeScript({
    target: { tabId },
    args: [String(email || '').trim(), String(password || '')],
    func: (addr, pw) => {
      const setVal = (el, val) => {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
        if (setter) setter.call(el, val);
        else el.value = val;
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      };
      const isVisible = (el) => el && el.offsetParent !== null && !el.disabled && !el.readOnly;
      const inputs = Array.from(document.querySelectorAll('input')).filter(isVisible);
      let emailFilled = false;
      let passFilled = 0;

      const emailBox = inputs.find((i) => i.type === 'email')
        || inputs.find((i) => /email|e-mail|mail|user/i.test(`${i.name} ${i.id} ${i.placeholder} ${i.autocomplete}`) && i.type !== 'password');
      if (emailBox && addr) { setVal(emailBox, addr); emailFilled = true; }

      const pwBoxes = inputs.filter((i) => i.type === 'password').slice(0, 2);
      if (pw) {
        for (const p of pwBoxes) { setVal(p, pw); passFilled++; }
      }
      return { emailFilled, passFilled };
    },
  });
  return result || { emailFilled: false, passFilled: 0 };
}
