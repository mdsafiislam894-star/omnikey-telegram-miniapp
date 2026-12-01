chrome.runtime.onMessage.addListener((msg) => {
  if (msg?.type !== 'AP_CLIP_CLEAR_OFFSCREEN') return false;
  const t = document.getElementById('t');
  t.value = ' ';
  t.select();
  try { document.execCommand('copy'); } catch {}
  return false;
});
