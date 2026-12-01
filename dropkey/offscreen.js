/**
 * DropKey Pro v10.0.0 — Offscreen Document for Reliable Clipboard Auto-Clear
 * Works even after popup.html is closed!
 */
chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || msg.target !== 'offscreen') return false;
  if (msg.t === 'clear_clipboard') {
    (async () => {
      try {
        const expected = msg.expectedText || '';
        let current = '';
        try { current = await navigator.clipboard.readText(); } catch (_) {}
        if (!expected || !current || current === expected) {
          await navigator.clipboard.writeText(' ');
        }
        sendResponse({ ok: true });
      } catch (err) {
        try {
          const ta = document.createElement('textarea');
          ta.value = ' ';
          document.body.appendChild(ta);
          ta.select();
          document.execCommand('copy');
          ta.remove();
          sendResponse({ ok: true, fallback: true });
        } catch (e2) {
          sendResponse({ ok: false, error: String(e2.message || e2) });
        }
      }
    })();
    return true;
  }
  return false;
});
