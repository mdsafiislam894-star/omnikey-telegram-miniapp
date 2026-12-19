// প্রথম পেইন্টের আগেই বাইরের পপআপের থিম নেয় (সাদা ঝলকানি/ভুল মোড এড়াতে)
(function () {
  var valid = ['obsidian', 'emerald', 'sapphire', 'rosegold', 'amethyst', 'titanium', 'crimson', 'pearl', 'arctic', 'onyx'];
  try {
    var p = JSON.parse(localStorage.getItem('voltkeyThemePrefs') || 'null');
    var r = document.documentElement;
    if (p && p.theme) r.setAttribute('data-theme', p.theme);
    var pal = (p && valid.indexOf(p.palette) !== -1) ? p.palette : 'obsidian';
    r.setAttribute('data-palette', pal);
  } catch (e) {
    document.documentElement.setAttribute('data-palette', 'obsidian');
  }
})();
