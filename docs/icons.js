const paths = {
  globe:'<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c4 4 4 14 0 18-4-4-4-14 0-18Z"/>',
  code:'<path d="m8 7-5 5 5 5m8-10 5 5-5 5m-3-13-2 16"/>',
  book:'<path d="M4 5.5c3.5-1.2 5.5-.7 8 1.1 2.5-1.8 4.5-2.3 8-1.1v13.3c-3.5-1.1-5.5-.7-8 1.1-2.5-1.8-4.5-2.2-8-1.1zM12 7v12"/>',
  network:'<circle cx="6" cy="14.5" r="2.7"/><circle cx="13" cy="6.5" r="2.5"/><circle cx="19" cy="16" r="2.6"/><path d="m8 12.4 3.3-3.9m3.1.3 3.2 5m-9 1.3 7.8.7"/>',
  sliders:'<path d="M3 6h4m6 0h8M3 12h11m6 0h1M3 18h3m6 0h9"/><circle cx="10" cy="6" r="2.4"/><circle cx="17" cy="12" r="2.4"/><circle cx="9" cy="18" r="2.4"/>',
  pointer:'<path d="m5 3 14 10-6 .7-2.5 6Z"/>',
  copy:'<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M15.5 5V4a1 1 0 0 0-1-1h-10A1.5 1.5 0 0 0 3 4.5v10a1.5 1.5 0 0 0 1.5 1.5H5"/>',
  reaction:'<path d="M3 12h17m-5-5 5 5-5 5"/>',sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/>',
  chevron:'<path d="m6 9 6 6 6-6"/>',activity:'<path d="M2 13h5l3-8 4 14 3-8h5"/>',
  layers:'<path d="m3 8 9-5 9 5-9 5Z"/><path d="m3 12 9 5 9-5m-18 4 9 5 9-5"/>',
  download:'<path d="M12 3v12m-5-5 5 5 5-5M4 16v3a1.5 1.5 0 0 0 1.5 1.5h13A1.5 1.5 0 0 0 20 19v-3"/>',
  anchor:'<circle cx="12" cy="5.5" r="2.3"/><path d="M12 8v12M3 13c0 5 3.5 7 9 7s9-2 9-7m-18 0 2-2m-2 2 3 1m15-1-2-2m2 2-3 1"/>',
  shield:'<path d="M12 3c2.8 2 5.2 2.8 8 3.2v5.2c0 4.8-4 8.2-8 10-4-1.8-8-5.2-8-10V6.2C6.8 5.8 9.2 5 12 3Z"/><path d="m8.5 12 2.2 2.2 4.7-4.8"/>',
  close:'<path d="m6 6 12 12m0-12L6 18"/>', faster:'<path d="m3 17 6-6 4 4 8-9m-6 0h6v6"/>',
  slower:'<path d="m3 7 6 6 4-4 8 9m-6 0h6v-6"/>',same:'<path d="M4 10h16M4 14h16"/>'
};
export function icon(name) {
  return '<svg class="ui-icon" aria-hidden="true" viewBox="0 0 24 24">'+(paths[name]||"")+'</svg>';
}

