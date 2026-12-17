const wrap = (body, size = 18) => `<svg class="icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

export const ICONS = {
  dashboard: wrap('<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>'),
  tools: wrap('<path d="m4 17 6-6-6-6"/><path d="M12 19h8"/>'),
  workflows: wrap('<circle cx="6" cy="6" r="2.2"/><circle cx="18" cy="7" r="2.2"/><circle cx="8" cy="18" r="2.2"/><path d="M8.2 6h7.6M7 8.2l.7 7.6M16.3 9l-6.6 7.3"/>'),
  scope: wrap('<circle cx="12" cy="12" r="7.5"/><circle cx="12" cy="12" r="2.4"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3"/>'),
  history: wrap('<path d="M3 12a9 9 0 1 0 2.6-6.4L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l3.2 1.9"/>'),
  settings: wrap('<path d="M4 6h16M4 12h16M4 18h16"/><circle cx="9" cy="6" r="2" fill="currentColor" stroke="none"/><circle cx="15" cy="12" r="2" fill="currentColor" stroke="none"/><circle cx="8" cy="18" r="2" fill="currentColor" stroke="none"/>'),
  search: wrap('<circle cx="10.8" cy="10.8" r="6.2"/><path d="m16 16 4.5 4.5"/>'),
  plus: wrap('<path d="M12 5v14M5 12h14"/>'),
  play: wrap('<path d="m8 5 11 7-11 7V5Z"/>'),
  download: wrap('<path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M4 19h16"/>'),
  refresh: wrap('<path d="M20 11a8 8 0 0 0-14.7-4L3 10"/><path d="M3 4v6h6"/><path d="M4 13a8 8 0 0 0 14.7 4L21 14"/><path d="M21 20v-6h-6"/>'),
  external: wrap('<path d="M14 4h6v6"/><path d="M20 4 10 14"/><path d="M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5"/>'),
  trash: wrap('<path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="m6 7 1 13h10l1-13"/><path d="M10 11v5M14 11v5"/>'),
  x: wrap('<path d="M6 6l12 12M18 6 6 18"/>'),
  minimize: wrap('<path d="M5 12h14"/>'),
  maximize: wrap('<rect x="5" y="5" width="14" height="14" rx="1.5"/>'),
  restore: wrap('<rect x="8" y="8" width="11" height="11" rx="1.5"/><path d="M5 16V5h11"/>'),
  close: wrap('<path d="M6 6l12 12M18 6 6 18"/>'),
  shield: wrap('<path d="M12 3 5 6v5c0 4.6 2.9 8.1 7 10 4.1-1.9 7-5.4 7-10V6l-7-3Z"/><path d="m9 12 2 2 4-4"/>'),
  check: wrap('<path d="m5 12.5 4.2 4.2L19 7"/>'),
  alert: wrap('<path d="M12 3 2.8 19h18.4L12 3Z"/><path d="M12 9v4.5"/><circle cx="12" cy="16.5" r=".8" fill="currentColor" stroke="none"/>'),
  info: wrap('<circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><circle cx="12" cy="7.5" r=".9" fill="currentColor" stroke="none"/>'),
  copy: wrap('<rect x="9" y="9" width="11" height="11" rx="1.5"/><path d="M15 9V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h4"/>'),
  terminal: wrap('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="m7 9 3 3-3 3M13 15h4"/>'),
  chevronRight: wrap('<path d="m9 5 7 7-7 7"/>'),
  chevronLeft: wrap('<path d="m15 5-7 7 7 7"/>'),
  arrowRight: wrap('<path d="M4 12h16"/><path d="m14 6 6 6-6 6"/>'),
  stop: wrap('<rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" stroke="none"/>'),
  folder: wrap('<path d="M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6Z"/>'),
  link: wrap('<path d="M10 13a5 5 0 0 0 7.1 0l2-2a5 5 0 0 0-7.1-7.1l-1.1 1.1"/><path d="M14 11a5 5 0 0 0-7.1 0l-2 2A5 5 0 0 0 12 20.1l1.1-1.1"/>'),
  clock: wrap('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
  spark: wrap('<path d="m12 3 1.7 5.3L19 10l-5.3 1.7L12 17l-1.7-5.3L5 10l5.3-1.7L12 3Z"/><path d="m19 16 .8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8L19 16Z"/>'),
  bolt: wrap('<path d="M13 2 4.5 13.5H11L10 22l8.5-11.5H12L13 2Z"/>'),
  lock: wrap('<rect x="4" y="10" width="16" height="10" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>'),
  code: wrap('<path d="m8 7-5 5 5 5M16 7l5 5-5 5M13 4l-2 16"/>'),
  cloud: wrap('<path d="M7 18h10a4 4 0 0 0 .8-7.9A6 6 0 0 0 6.2 9.6 4.2 4.2 0 0 0 7 18Z"/>'),
  cpu: wrap('<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 1v3M15 1v3M9 20v3M15 20v3M1 9h3M1 15h3M20 9h3M20 15h3"/><rect x="9.5" y="9.5" width="5" height="5" rx=".8"/>')
};

export function icon(name, size) {
  return ICONS[name] || ICONS.info;
}
