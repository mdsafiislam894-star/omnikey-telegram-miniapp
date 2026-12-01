// প্রথম পেইন্টের আগেই বাইরের পপআপের থিম নেয় (সাদা ঝলকানি/ভুল মোড এড়াতে)
(function () {
  try {
    var p = JSON.parse(localStorage.getItem('voltkeyThemePrefs') || 'null');
    var r = document.documentElement;
    if (p && p.theme) r.setAttribute('data-theme', p.theme);
    if (p && p.palette) r.setAttribute('data-palette', p.palette);
  } catch (e) {}
})();
