// Runs before first paint. Decides ONE fixed layout so every tab/option has the same size.
//  - Toolbar popup  -> locked 400 x 600 (Chrome's own popup maximum height)
//  - Side panel     -> fluid width, full height (same inner layout)
(function () {
  var panel = /[?&]mode=panel/.test(location.search) || window.innerHeight > 620 || window.innerWidth > 460;
  document.documentElement.setAttribute('data-mode', panel ? 'panel' : 'popup');
  var valid = ['obsidian', 'emerald', 'sapphire', 'rosegold', 'amethyst', 'titanium', 'crimson', 'pearl', 'arctic', 'onyx'];
  try {
    var p = JSON.parse(localStorage.getItem('voltkeyThemePrefs') || 'null');
    if (p && p.theme) document.documentElement.setAttribute('data-theme', p.theme);
    var pal = (p && valid.indexOf(p.palette) !== -1) ? p.palette : 'obsidian';
    document.documentElement.setAttribute('data-palette', pal);
  } catch (e) {
    document.documentElement.setAttribute('data-palette', 'obsidian');
  }
})();
