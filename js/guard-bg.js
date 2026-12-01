// Service-worker side of the clipboard guard. Imported by background.js (one line).
// A popup can close long before 30 s are up, so the wipe is scheduled with an alarm + offscreen document.
const ALARM = 'ap-clip-clear';

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type !== 'AP_CLIP_ARM') return false;
  const ms = Math.max(30000, Number(msg.ms) || 30000); // alarms fire no earlier than 30 s
  chrome.alarms.create(ALARM, { when: Date.now() + ms });
  sendResponse({ ok: true });
  return false;
});

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name !== ALARM) return;
  try {
    if (!(await chrome.offscreen.hasDocument())) {
      await chrome.offscreen.createDocument({
        url: 'js/offscreen.html',
        reasons: ['CLIPBOARD'],
        justification: 'Clear a copied 2FA code from the clipboard after 30 seconds.',
      });
    }
    await chrome.runtime.sendMessage({ type: 'AP_CLIP_CLEAR_OFFSCREEN' });
  } catch {}
  try {
    setTimeout(async () => {
      try {
        const pendingDk = await chrome.alarms.get('dk_clip_clear');
        if (!pendingDk) await chrome.offscreen.closeDocument().catch(() => {});
      } catch {}
    }, 1500);
  } catch {}
});
