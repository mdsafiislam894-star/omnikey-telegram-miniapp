// Runs before first paint. Defaults to Light Mode Liquid Prism Bento with FX ON.
(function () {
  var panel = /[?&]mode=panel/.test(location.search) || window.innerHeight > 620 || window.innerWidth > 460;
  var r = document.documentElement;
  r.setAttribute('data-mode', panel ? 'panel' : 'popup');
  var valid = ['prism', 'obsidian', 'emerald', 'sapphire', 'rosegold', 'amethyst', 'titanium', 'crimson', 'pearl', 'arctic'];
  try {
    var p = JSON.parse(localStorage.getItem('voltkeyThemePrefs') || 'null');
    if (p && p.uiVersion === 14) {
      r.setAttribute('data-theme', p.theme === 'dark' ? 'dark' : 'light');
      r.setAttribute('data-palette', valid.indexOf(p.palette) !== -1 ? p.palette : 'prism');
      r.setAttribute('data-fx', p.fx === false ? 'off' : 'on');
      return;
    }
  } catch (e) {}
  r.setAttribute('data-theme', 'light');
  r.setAttribute('data-palette', 'prism');
  r.setAttribute('data-fx', 'on');
})();
