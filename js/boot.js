// Runs before first paint. Decides ONE fixed layout so every tab/option has the same size.
//  - Toolbar popup  -> locked 400 x 600 (Chrome's own popup maximum height)
//  - Side panel     -> fluid width, full height (same inner layout)
(function () {
  var panel = /[?&]mode=panel/.test(location.search) || window.innerHeight > 620 || window.innerWidth > 460;
  document.documentElement.setAttribute('data-mode', panel ? 'panel' : 'popup');
  try {
    var p = JSON.parse(localStorage.getItem('voltkeyThemePrefs') || 'null');
    if (p && p.theme) document.documentElement.setAttribute('data-theme', p.theme);
    if (p && p.palette) document.documentElement.setAttribute('data-palette', p.palette);
  } catch (e) {}
})();
