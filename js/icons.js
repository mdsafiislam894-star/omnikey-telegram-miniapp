// Inline SVG icon set (stroke icons, 24px grid) used by the popup UI.
const svg = (inner, cls = 'ico-svg') =>
  `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${inner}</svg>`;

export const ICONS = {
  moon: svg('<path d="M20 14.2A8 8 0 0 1 9.8 4a8 8 0 1 0 10.2 10.2z"/>'),
  sun: svg('<circle cx="12" cy="12" r="4.2"/><path d="M12 2.8v2.2M12 19v2.2M2.8 12H5M19 12h2.2M5.5 5.5l1.5 1.5M17 17l1.5 1.5M18.5 5.5L17 7M7 17l-1.5 1.5"/>'),
  cloud: svg('<path d="M7.2 18.5a4.4 4.4 0 0 1-.6-8.76A5.8 5.8 0 0 1 17.7 8.9a4.8 4.8 0 0 1-.6 9.6z"/>'),
  bolt: svg('<path d="M13.4 2.8L5.2 13.2h5.6l-1 8 8.2-10.4h-5.6z"/>', 'ico-svg sm'),
  edit: svg('<path d="M4.5 19.5l1-4.2L16.6 4.2a2 2 0 0 1 2.8 0l.4.4a2 2 0 0 1 0 2.8L8.7 18.5z"/><path d="M14.8 6l3.2 3.2"/>', 'ico-svg sm'),
  next: svg('<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 5v6h-6"/>', 'ico-svg sm'),
  up: svg('<path d="M6 14l6-6 6 6"/>', 'ico-svg sm'),
  down: svg('<path d="M6 10l6 6 6-6"/>', 'ico-svg sm'),
};

// ---------- v4.4 unified icon set (same 24px grid, 1.8 round stroke as the dock) ----------
const P = {
  scan: '<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/>',
  check: '<path d="M5 12.5l4.4 4.4L19 7.4"/>',
  checkCircle: '<circle cx="12" cy="12" r="8.6"/><path d="M8.4 12.4l2.6 2.6 4.8-5"/>',
  chart: '<path d="M5 20V11M12 20V4.5M19 20v-6.5"/>',
  shield: '<path d="M12 3l7.2 2.8v5.6c0 4.5-3 7.9-7.2 9.8-4.2-1.9-7.2-5.3-7.2-9.8V5.8z"/>',
  shieldCheck: '<path d="M12 3l7.2 2.8v5.6c0 4.5-3 7.9-7.2 9.8-4.2-1.9-7.2-5.3-7.2-9.8V5.8z"/><path d="M8.8 12.2l2.2 2.2 4.2-4.4"/>',
  undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
  pin: '<path d="M12 21v-6"/><path d="M8 4h8l-1 6 3 3.5H6L9 10z"/>',
  user: '<circle cx="12" cy="8.4" r="3.8"/><path d="M4.6 20a7.4 7.4 0 0 1 14.8 0"/>',
  boltFull: '<path d="M13.4 2.8L5.2 13.2h5.6l-1 8 8.2-10.4h-5.6z"/>',
  gear: '<circle cx="12" cy="12" r="3.1"/><path d="M12 3.2v2.1M12 18.7v2.1M3.2 12h2.1M18.7 12h2.1M5.8 5.8l1.5 1.5M16.7 16.7l1.5 1.5M18.2 5.8l-1.5 1.5M7.3 16.7l-1.5 1.5"/>',
  file: '<path d="M14 3.5H7.5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2V8z"/><path d="M14 3.5V8h4.5M9 13h6M9 16.5h4"/>',
  save: '<path d="M12 4v11"/><path d="M7.5 10.8L12 15.3l4.5-4.5"/><path d="M5 19.5h14"/>',
  download: '<path d="M12 4v11"/><path d="M7.5 10.8L12 15.3l4.5-4.5"/><path d="M5 19.5h14"/>',
  upload: '<path d="M12 15.5V4.5"/><path d="M7.5 9L12 4.5 16.5 9"/><path d="M5 19.5h14"/>',
  calendar: '<rect x="3.8" y="5.2" width="16.4" height="15" rx="3.2"/><path d="M3.8 10h16.4M8.2 3.4v3.4M15.8 3.4v3.4"/>',
  toolbox: '<rect x="3.5" y="8" width="17" height="11.5" rx="2.8"/><path d="M9 8V6.2a1.7 1.7 0 0 1 1.7-1.7h2.6A1.7 1.7 0 0 1 15 6.2V8M3.5 13h17"/>',
  external: '<path d="M10 5.5H6.6a2 2 0 0 0-2 2v9.9a2 2 0 0 0 2 2h9.9a2 2 0 0 0 2-2V14"/><path d="M13.5 4.5h6v6M19.5 4.5L11 13"/>',
  close: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
  refresh: '<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 5v6h-6"/>',
  key: '<circle cx="8" cy="15.5" r="3.6"/><path d="M10.7 13l8.3-8.3M15.5 8.2l2.6 2.6M13.4 10.3l1.8 1.8"/>',
  mail: '<rect x="3.2" y="5.2" width="17.6" height="13.6" rx="3.4"/><path d="M4.4 7.6l7.6 5.6 7.6-5.6"/>',
  copy: '<rect x="8.5" y="8.5" width="11" height="11" rx="2.6"/><path d="M15.5 8.5V6.6a2.1 2.1 0 0 0-2.1-2.1H6.6a2.1 2.1 0 0 0-2.1 2.1v6.8a2.1 2.1 0 0 0 2.1 2.1h1.9"/>',
  star: '<path d="M12 3.8l2.5 5.1 5.6.8-4.05 3.95.95 5.55L12 16.5 6.99 19.2l.96-5.55L3.9 9.7l5.6-.8z"/>',
  phone: '<rect x="6.8" y="2.8" width="10.4" height="18.4" rx="2.8"/><path d="M10.7 18.2h2.6"/>',
  qr: '<rect x="4" y="4" width="6.2" height="6.2" rx="1.4"/><rect x="13.8" y="4" width="6.2" height="6.2" rx="1.4"/><rect x="4" y="13.8" width="6.2" height="6.2" rx="1.4"/><path d="M13.8 13.8h2.6v2.6h-2.6zM18 18v2M20 13.8v.01M16.4 20h.01"/>',
  trash: '<path d="M4.5 7h15M9.5 7V4.8h5V7"/><path d="M6.5 7l.8 12a1.8 1.8 0 0 0 1.8 1.7h5.8a1.8 1.8 0 0 0 1.8-1.7L17.5 7M10 11v6M14 11v6"/>',
  pencil: '<path d="M4.5 19.5l1-4.2L16.6 4.2a2 2 0 0 1 2.8 0l.4.4a2 2 0 0 1 0 2.8L8.7 18.5z"/><path d="M14.8 6l3.2 3.2"/>',
  globe: '<circle cx="12" cy="12" r="8.6"/><path d="M3.4 12h17.2M12 3.4c2.5 2.5 3.7 5.4 3.7 8.6s-1.2 6.1-3.7 8.6c-2.5-2.5-3.7-5.4-3.7-8.6S9.5 5.9 12 3.4z"/>',
  dice: '<rect x="4" y="4" width="16" height="16" rx="4"/><path class="dot" d="M8.6 8.6h.01M15.4 8.6h.01M12 12h.01M8.6 15.4h.01M15.4 15.4h.01"/>',
  lock: '<rect x="5" y="10.5" width="14" height="9.5" rx="3"/><path d="M8.2 10.5V8a3.8 3.8 0 0 1 7.6 0v2.5M12 14.4v2"/>',
  contrast: '<circle cx="12" cy="12" r="8.4"/><path d="M12 3.6v16.8a8.4 8.4 0 0 0 0-16.8z" fill="currentColor" stroke="none"/>',
  skip: '<path d="M5 6l8 6-8 6zM17 6v12"/>',
  eyeOff: '<path d="M3.5 12s3-6 8.5-6 8.5 6 8.5 6-3 6-8.5 6S3.5 12 3.5 12z"/><circle cx="12" cy="12" r="2.6"/><path d="M4.5 4.5l15 15"/>',
  eye: '<path d="M3.5 12s3-6 8.5-6 8.5 6 8.5 6-3 6-8.5 6S3.5 12 3.5 12z"/><circle cx="12" cy="12" r="2.6"/>',
  bell: '<path d="M6.2 16.5V11a5.8 5.8 0 0 1 11.6 0v5.5l1.5 1.7H4.7z"/><path d="M10 20.4a2.2 2.2 0 0 0 4 0"/>',
  volume: '<path d="M4.5 9.7h3L12 6v12l-4.5-3.7h-3z"/><path d="M15.6 9a4 4 0 0 1 0 6M18 6.6a7.4 7.4 0 0 1 0 10.8"/>',
  camera: '<path d="M4.5 8.2a2 2 0 0 1 2-2h1.6l1.2-1.7h5.4l1.2 1.7h1.6a2 2 0 0 1 2 2v8.6a2 2 0 0 1-2 2h-11a2 2 0 0 1-2-2z"/><circle cx="12" cy="12.4" r="3.3"/>',
  image: '<rect x="3.8" y="4.8" width="16.4" height="14.4" rx="3"/><circle cx="9" cy="10" r="1.6"/><path d="M4.5 17l4.6-4.4 3.4 3.2 2.6-2.5 4.4 4.2"/>',
  keyboard: '<rect x="3" y="6.2" width="18" height="11.6" rx="3"/><path d="M7 10.2h.01M10.3 10.2h.01M13.7 10.2h.01M17 10.2h.01M8 14h8"/>',
  folder: '<path d="M3.8 7.4a2 2 0 0 1 2-2h3.6l2 2.2h6.8a2 2 0 0 1 2 2v7.8a2 2 0 0 1-2 2H5.8a2 2 0 0 1-2-2z"/>',
  swap: '<path d="M8 19V5M4.5 8.5L8 5l3.5 3.5M16 5v14M12.5 15.5L16 19l3.5-3.5"/>',
  panel: '<rect x="3.5" y="4.5" width="17" height="15" rx="3.5"/><path d="M14.5 4.5v15"/>',
  link: '<path d="M10.2 13.8a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M13.8 10.2a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  antenna: '<circle cx="12" cy="12" r="1.8"/><path d="M8.2 8.2a5.4 5.4 0 0 0 0 7.6M15.8 8.2a5.4 5.4 0 0 1 0 7.6M5.3 5.3a9.5 9.5 0 0 0 0 13.4M18.7 5.3a9.5 9.5 0 0 1 0 13.4"/>',
  arrowLeft: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
  arrowRight: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  warn: '<path d="M12 4.2l8.4 14.6H3.6z"/><path d="M12 10v4.2M12 17.2v.01"/>',
  sparkle: '<path d="M12 3.5l1.9 5.1 5.1 1.9-5.1 1.9-1.9 5.1-1.9-5.1L5 10.5l5.1-1.9z"/><path d="M18.5 16.5v3M17 18h3"/>',
  inbox: '<path d="M4 13.5l2.4-7.2a2 2 0 0 1 1.9-1.3h7.4a2 2 0 0 1 1.9 1.3l2.4 7.2"/><path d="M4 13.5v4.3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4.3h-4.6a2.4 2.4 0 0 1-4.8 0z"/>',
  dot: '<circle class="fill" cx="12" cy="12" r="4"/>',
  arrowUpRight: '<path d="M7 17L17 7M8.5 7H17v8.5"/>',
  rotate: '<path d="M4 12a8 8 0 0 1 13.7-5.6L20 8.5"/><path d="M20 4v4.5h-4.5M20 12a8 8 0 0 1-13.7 5.6L4 15.5"/><path d="M4 20v-4.5h4.5"/>',
  cloud: '<path d="M7.2 18.5a4.4 4.4 0 0 1-.6-8.76A5.8 5.8 0 0 1 17.7 8.9a4.8 4.8 0 0 1-.6 9.6z"/>',
  monitor: '<rect x="3.4" y="4.6" width="17.2" height="11.6" rx="2.8"/><path d="M9 20h6M12 16.2V20"/>',
  info: '<circle cx="12" cy="12" r="8.6"/><path d="M12 11v5M12 8v.01"/>',
};

/** ic('scan') -> inline SVG; ic('scan','sm') -> 15px, ic('scan','lg') -> 20px */
export const ic = (name, size = '') =>
  svg(P[name] || P.dot, `ico-svg${size ? ' ' + size : ''}`);
export const ICON_NAMES = Object.keys(P);
