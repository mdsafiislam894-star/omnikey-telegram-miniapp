// প্রথম পেইন্টের আগেই বাইরের পপআপের থিম নেয় (Liquid Prism Light Default)
(function () {
  var valid = ['prism', 'obsidian', 'emerald', 'sapphire', 'rosegold', 'amethyst', 'titanium', 'crimson', 'pearl', 'arctic'];
  var r = document.documentElement;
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
