// Handcrafted Stylized Vector SVG Icons for Thợ Rèn Hầm Mỏ 3D
// Zero Unicode emojis — every icon uses crisp forged vector strokes.

const SVG_BASE = 'xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';

export const ICONS = {
  gold: `<circle cx="12" cy="12" r="8.5" fill="currentColor" fill-opacity="0.16"/><circle cx="12" cy="12" r="5.5" stroke-width="1.5"/><path d="M12 8v8M10 10.2c0-.9.9-1.5 2-1.5s2 .6 2 1.4c0 1-1 1.4-2 1.7-1 .3-2 .7-2 1.7 0 .9.9 1.5 2 1.5s2-.6 2-1.4"/>`,
  debt: `<path d="M6 3.5h11a2 2 0 0 1 2 2V18a2.5 2.5 0 0 1-2.5 2.5H7.5A2.5 2.5 0 0 1 5 18V5.5a2 2 0 0 1 1-2z" fill="currentColor" fill-opacity="0.12"/><path d="M9 8h6M9 11.5h6M9 15h3.5"/><circle cx="15.5" cy="15.5" r="2" fill="currentColor" fill-opacity="0.4"/>`,
  flame: `<path d="M12.4 2.5c.6 3.4-2.4 4.8-2.4 7.7 0 1.4 1 2.4 2.1 2.4 1.3 0 2-1.1 2-2.3 0-.8-.2-1.5-.4-2 2.9 1.7 4.6 4.4 4.6 7.5a6.3 6.3 0 0 1-12.6 0c0-3.7 2.4-6.7 4.7-8.9.7-.7 1.5-2.2 2-4.4z" fill="currentColor" fill-opacity="0.22"/><path d="M12 21a2.8 2.8 0 0 0 2.8-2.8c0-1.6-1.4-2.5-2.6-3.7-1.1 1.1-2.9 2.1-2.9 3.7A2.8 2.8 0 0 0 12 21z"/>`,
  seed: `<path d="M12 20v-8"/><path d="M12 12c0-4.2 3-7.5 7.5-7.5 0 4.5-3.2 7.5-7.5 7.5z" fill="currentColor" fill-opacity="0.22"/><path d="M12 14c0-3.4-2.5-6-6-6 0 3.5 2.5 6 6 6z" fill="currentColor" fill-opacity="0.16"/><path d="M7 20h10"/>`,
  globe: `<circle cx="12" cy="12" r="9" fill="currentColor" fill-opacity="0.12"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3.5 9.5h17M3.5 14.5h17"/>`,
  pickaxe: `<path d="M4.5 19.5L14 10"/><path d="M9.5 5.5c3.8-1 7.8.5 10 4l-2.3 1.7c-1.8-2.2-4.4-3.3-7.3-2.9l-.4-2.8z" fill="currentColor" fill-opacity="0.25"/><path d="M14 10l2.2-2.2"/>`,
  hammer: `<path d="M5 19l8.5-8.5"/><path d="M11 6.5l4-3.2 5.2 5.2-3.2 4-6-6z" fill="currentColor" fill-opacity="0.25"/><path d="M12.5 8l3.5 3.5"/>`,
  sword: `<path d="M19.5 4.5l-9.2 9.2-2.8-2.8 9.2-9.2 2.8.8.0 2z" fill="currentColor" fill-opacity="0.24"/><path d="M6.5 13.5l4 4M4.5 19.5l3.5-3.5M3.8 18.2l2 2"/>`,
  shield: `<path d="M12 3l7 2.8v5.5c0 4.7-3 8.5-7 9.9-4-1.4-7-5.2-7-9.9V5.8L12 3z" fill="currentColor" fill-opacity="0.2"/><path d="M12 6.5v11.2M8.2 10.5h7.6"/>`,
  ore: `<polygon points="7,4 16,3.5 20.5,9.5 18,18.5 9.5,20.5 3.5,14.5 4.5,7.5" fill="currentColor" fill-opacity="0.22"/><path d="M7 4l4 6.5 9.5-1M11 10.5L9.5 20.5M4.5 7.5l6.5 3"/>`,
  bag: `<path d="M8 7V5.5A2.5 2.5 0 0 1 10.5 3h3A2.5 2.5 0 0 1 16 5.5V7"/><path d="M5.5 8.5A2.5 2.5 0 0 1 8 6h8a2.5 2.5 0 0 1 2.5 2.5l1 9.5a2.5 2.5 0 0 1-2.5 2.5H7a2.5 2.5 0 0 1-2.5-2.5l1-9.5z" fill="currentColor" fill-opacity="0.18"/><path d="M5.2 11.5h13.6M10.5 11.5v2.5h3v-2.5"/>`,
  settings: `<circle cx="12" cy="12" r="3" fill="currentColor" fill-opacity="0.2"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.08a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>`,
  oxygen: `<rect x="7" y="6" width="10" height="14.5" rx="4" fill="currentColor" fill-opacity="0.18"/><path d="M10 6V3.5h4V6M8.5 3.5h7M9.5 11.5h5M9.5 15h5"/>`,
  lantern: `<path d="M9 5h6M10 5V3.5h4V5M8 8.5h8l1.2 8.5H6.8L8 8.5z" fill="currentColor" fill-opacity="0.2"/><path d="M6.5 17h11l-1 3.5h-9L6.5 17zM12 11v3.5"/>`,
  oil: `<path d="M8 8h8v11a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2V8z" fill="currentColor" fill-opacity="0.2"/><path d="M10 8V5h4v3M12 12c1.5 1.8 2 2.8 2 3.8a2 2 0 0 1-4 0c0-1 .5-2 2-3.8z"/>`,
  glowstick: `<rect x="9.5" y="3" width="5" height="18" rx="2.5" transform="rotate(28 12 12)" fill="currentColor" fill-opacity="0.25"/><path d="M17 5l2-1.5M18.5 9l2.5.2M5.5 15l-2-.2M7 19l-2 1.5"/>`,
  medkit: `<path d="M9 6V4.5A1.5 1.5 0 0 1 10.5 3h3A1.5 1.5 0 0 1 15 4.5V6"/><rect x="3.5" y="6" width="17" height="14" rx="2.5" fill="currentColor" fill-opacity="0.22"/><path d="M12 9.5v7M8.5 13h7" stroke-width="2.4"/>`,
  lefthand: `<path d="M8 12V6.5a1.5 1.5 0 0 1 3 0V11m0-4.5a1.5 1.5 0 0 1 3 0V11m0-3.5a1.5 1.5 0 0 1 3 0V13a5.5 5.5 0 0 1-5.5 5.5h-1a5 5 0 0 1-5-5v-2.8a1.5 1.5 0 0 1 3 0V12" fill="currentColor" fill-opacity="0.16"/>`,
  elevator: `<rect x="4.5" y="3.5" width="15" height="17" rx="2" fill="currentColor" fill-opacity="0.14"/><path d="M12 3.5v17M8.2 10l1.8-2 1.8 2M15.8 14l-1.8 2-1.8-2"/>`,
  map: `<path d="M3.5 5.5l5.5-2 6 2 5.5-2v15l-5.5 2-6-2-5.5 2v-15z" fill="currentColor" fill-opacity="0.14"/><path d="M9 3.5v15M15 5.5v15"/>`,
  chest: `<rect x="3.5" y="6.5" width="17" height="13.5" rx="2" fill="currentColor" fill-opacity="0.18"/><path d="M3.5 11.5h17M10.5 11.5v3h3v-3M7.5 6.5v13.5M16.5 6.5v13.5"/>`,
  pin: `<path d="M12 21s6-5.2 6-10.5a6 6 0 1 0-12 0C6 15.8 12 21 12 21z" fill="currentColor" fill-opacity="0.2"/><circle cx="12" cy="10.5" r="2.2"/>`,
  trophy: `<path d="M7 4h10v5.5a5 5 0 0 1-10 0V4z" fill="currentColor" fill-opacity="0.2"/><path d="M7 6H4.5a1.5 1.5 0 0 0-1.5 1.5v1A3 3 0 0 0 6 11.5M17 6h2.5A1.5 1.5 0 0 1 21 7.5v1a3 3 0 0 1-3 3M12 14.5V19M8.5 19.5h7"/>`,
  anvil: `<path d="M3.5 9h14l3-2.5v4c-2.5 1-3.5 2-4 3.5H7.5c-.5-1.5-2-2.5-4-3.5V9z" fill="currentColor" fill-opacity="0.24"/><path d="M8.5 14v4h7v-4M6.5 18.5h11"/>`,
  upgrade: `<path d="M12 3l2.2 4.6 5 .7-3.6 3.5.9 5-4.5-2.4-4.5 2.4.9-5L4.8 8.3l5-.7L12 3z" fill="currentColor" fill-opacity="0.22"/><path d="M12 20.5v-5.5M9.5 17.5L12 15l2.5 2.5"/>`,
  warning: `<path d="M12 3.5L21 19.5H3L12 3.5z" fill="currentColor" fill-opacity="0.18"/><path d="M12 10v4.5M12 17.2h.01"/>`,
  skull: `<path d="M12 3.5a7 7 0 0 0-7 7c0 2.5 1.3 4.6 3.2 5.8V19h7.6v-2.7c1.9-1.2 3.2-3.3 3.2-5.8a7 7 0 0 0-7-7z" fill="currentColor" fill-opacity="0.16"/><circle cx="9.3" cy="11" r="1.4" fill="currentColor"/><circle cx="14.7" cy="11" r="1.4" fill="currentColor"/><path d="M10.5 16.2V19M13.5 16.2V19"/>`,
  check: `<path d="M5 12.5l4.5 4.5L19 7.5" stroke-width="2.4"/>`,
  close: `<path d="M6 6l12 12M18 6L6 18" stroke-width="2.2"/>`,
  dice: `<rect x="4" y="4" width="16" height="16" rx="3" fill="currentColor" fill-opacity="0.16"/><circle cx="8.5" cy="8.5" r="1.2" fill="currentColor"/><circle cx="15.5" cy="8.5" r="1.2" fill="currentColor"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/><circle cx="8.5" cy="15.5" r="1.2" fill="currentColor"/><circle cx="15.5" cy="15.5" r="1.2" fill="currentColor"/>`,
  copy: `<rect x="9" y="9" width="11" height="11" rx="2" fill="currentColor" fill-opacity="0.16"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>`,
  link: `<path d="M10 13a5 5 0 0 0 7.5.5l2.2-2.2a5 5 0 0 0-7.1-7.1l-1.2 1.2"/><path d="M14 11a5 5 0 0 0-7.5-.5L4.3 12.7a5 5 0 0 0 7.1 7.1l1.2-1.2"/>`,
  signal: `<path d="M5 12.5a9.5 9.5 0 0 1 14 0M8.2 15.8a5 5 0 0 1 7.6 0M12 19.2h.01"/>`,
  chat: `<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H9l-4.5 4v-4A2.5 2.5 0 0 1 4 13.5v-8z" fill="currentColor" fill-opacity="0.16"/>`,
  home: `<path d="M3.5 10.5L12 3.5l8.5 7v9.5a1.5 1.5 0 0 1-1.5 1.5h-4.5v-6h-5v6H5a1.5 1.5 0 0 1-1.5-1.5v-9.5z" fill="currentColor" fill-opacity="0.16"/>`,
  trash: `<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13M10 11v5.5M14 11v5.5"/>`,
  reset: `<path d="M3.5 12a8.5 8.5 0 1 0 2.5-6L3.5 8.5"/><path d="M3.5 3.5v5h5"/>`,
  arrow_up: `<path d="M12 19V5M6 11l6-6 6 6"/>`,
  arrow_down: `<path d="M12 5v14M6 13l6 6 6-6"/>`,
  arrow_right: `<path d="M5 12h14M13 6l6 6-6 6"/>`,
  arrow_swap: `<path d="M17 4l3 3-3 3M20 7H6M7 20l-3-3 3-3M4 17h14"/>`,
  layout: `<rect x="3.5" y="4" width="17" height="16" rx="2" fill="currentColor" fill-opacity="0.12"/><path d="M9.5 4v16M9.5 12h11"/>`,
  display: `<rect x="3" y="4" width="18" height="12" rx="2" fill="currentColor" fill-opacity="0.15"/><path d="M8 20h8M12 16v4"/>`,
  controls: `<rect x="3" y="7" width="18" height="11" rx="4" fill="currentColor" fill-opacity="0.15"/><path d="M7.5 12.5h3M9 11v3"/><circle cx="15.5" cy="11.5" r=".9" fill="currentColor"/><circle cx="17.5" cy="13.5" r=".9" fill="currentColor"/>`,
  audio: `<path d="M11 5L6 9H3v6h3l5 4V5z" fill="currentColor" fill-opacity="0.2"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12"/>`,
  crucible: `<path d="M6 6.5h12l-1.8 11a3 3 0 0 1-3 2.5h-2.4a3 3 0 0 1-3-2.5L6 6.5z" fill="currentColor" fill-opacity="0.22"/><path d="M5 6.5h14M8.5 11h7"/>`,
  grind: `<circle cx="12" cy="12" r="7.5" fill="currentColor" fill-opacity="0.2"/><circle cx="12" cy="12" r="2.5"/><path d="M17.5 6.5l3-2M19 10l2.5-.5"/>`,
  water: `<path d="M12 3.5c3.8 4.8 6 8 6 11a6 6 0 1 1-12 0c0-3 2.2-6.2 6-11z" fill="currentColor" fill-opacity="0.22"/><path d="M9.5 15a2.5 2.5 0 0 0 2.5 2.5"/>`,
  hand: `<path d="M7 12V6a1.5 1.5 0 0 1 3 0v5m0-6a1.5 1.5 0 0 1 3 0v6m0-4.5a1.5 1.5 0 0 1 3 0V12m0-2a1.5 1.5 0 0 1 3 0v4.5a6 6 0 0 1-6 6h-1.5a5.5 5.5 0 0 1-5.5-5.5v-3A1.5 1.5 0 0 1 7 12z" fill="currentColor" fill-opacity="0.16"/>`,
  sparkles: `<path d="M12 3l1.6 4.4L18 9l-4.4 1.6L12 15l-1.6-4.4L6 9l4.4-1.6L12 3z" fill="currentColor" fill-opacity="0.24"/><path d="M18.5 14l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8.8-2.2zM5.5 15l.6 1.6 1.6.6-1.6.6-.6 1.6-.6-1.6-1.6-.6 1.6-.6.6-1.6z"/>`,
  star: `<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.8-5.2 2.8 1-5.8-4.3-4.1 5.9-.9L12 3.5z" fill="currentColor" fill-opacity="0.22"/>`,
  bolt: `<path d="M13.5 3L5.5 13.5H12L10.5 21l8-10.5H12L13.5 3z" fill="currentColor" fill-opacity="0.24"/>`,
  run: `<circle cx="14.5" cy="5.5" r="2" fill="currentColor" fill-opacity="0.25"/><path d="M7 10l4-1.5 3 2.5 3.5-1M11 11.5l-2 5.5-3.5 2M13.5 13l3 3.5L15 21"/>`,
  walk: `<circle cx="12.5" cy="5" r="2" fill="currentColor" fill-opacity="0.25"/><path d="M12 8.5v5l3 3.5v4M12 12l-3.5 3.5L7 20.5M9 10l3-1.5 3.5 2"/>`,
  target: `<circle cx="12" cy="12" r="8" fill="currentColor" fill-opacity="0.12"/><circle cx="12" cy="12" r="3.5"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3"/>`,
  lock: `<rect x="5.5" y="10.5" width="13" height="10" rx="2" fill="currentColor" fill-opacity="0.18"/><path d="M8.5 10.5V7.5a3.5 3.5 0 0 1 7 0v3"/>`,
  gem: `<path d="M6.5 4.5h11l3 5-8.5 11-8.5-11 3-5z" fill="currentColor" fill-opacity="0.22"/><path d="M3.5 9.5h17M12 4.5l-2.5 5 2.5 11 2.5-11-2.5-5z"/>`,
  wind: `<path d="M4 9h11.5a2.5 2.5 0 1 0-2.5-2.5M4 13h14.5a2.5 2.5 0 1 1-2.5 2.5M4 17h8.5a2 2 0 1 1-2 2"/>`,
  dot: `<circle cx="12" cy="12" r="5" fill="currentColor"/>`,
  battery_bolt: `<rect x="2.5" y="6.5" width="16.5" height="11" rx="2" fill="currentColor" fill-opacity="0.18"/><path d="M19 10h2.5v4H19"/><path d="M11.5 8.5L8.2 12.5h3L9.8 16l3.5-4h-3l1.2-3.5z" fill="currentColor"/>`,
  jump: `<path d="M12 4.5l-4.5 4.5h3v5h3V9h3L12 4.5z" fill="currentColor" fill-opacity="0.25"/><path d="M6.5 18.5c2-1.8 4-2.5 5.5-2.5s3.5.7 5.5 2.5"/><path d="M5 20.5h14"/>`,
  crouch: `<circle cx="13.5" cy="7" r="2" fill="currentColor" fill-opacity="0.25"/><path d="M9.5 12l3.8-1.5 3.2 2.2M11 13l-2.8 4.2 3.8 1.3M14.2 13.5l2 3.8-2.4 2.2"/><path d="M5 20.5h14"/>`,
  sun: `<circle cx="12" cy="12" r="4.5" fill="currentColor" fill-opacity="0.28"/><path d="M12 2.5v2.5M12 19v2.5M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M2.5 12H5M19 12h2.5M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8"/>`,
  moon: `<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z" fill="currentColor" fill-opacity="0.24"/>`,
  bed: `<path d="M3 18v-8.5M21 18v-6M3 14.5h18M4.5 11h5a1.5 1.5 0 0 1 1.5 1.5V14.5H3V12.5A1.5 1.5 0 0 1 4.5 11z" fill="currentColor" fill-opacity="0.2"/><path d="M11 11.5h7.5A2.5 2.5 0 0 1 21 14v.5H11v-3z"/>`,
  snowflake: `<path d="M12 2.5v19M3.8 7.2l16.4 9.6M20.2 7.2L3.8 16.8"/><path d="M9.5 4.8L12 7l2.5-2.2M9.5 19.2L12 17l2.5 2.2M5.5 10.5l2.8-1-.8-2.9M18.5 13.5l-2.8 1 .8 2.9"/>`,
  dizzy: `<path d="M12 12c0-1.4 1.3-2.3 2.5-1.8 1.8.8 2.1 3.4.7 4.9-1.9 2-5.4 1.7-6.9-.6-1.9-3-.7-7.1 2.5-8.7 4-2 8.7.2 9.7 4.6"/>`,
  sculk: `<circle cx="12" cy="12" r="2.2" fill="currentColor"/><circle cx="12" cy="12" r="5.5" stroke-dasharray="3 2"/><circle cx="12" cy="12" r="9" stroke-opacity="0.7"/>`,
  dripstone: `<path d="M4 4h16l-2.5 7-2-3.5L12 19 8.5 7.5 6.5 11 4 4z" fill="currentColor" fill-opacity="0.24"/>`,
  sulfur: `<path d="M12 3.5c3.2 4.3 5.5 7.4 5.5 10.5a5.5 5.5 0 1 1-11 0c0-3.1 2.3-6.2 5.5-10.5z" fill="currentColor" fill-opacity="0.24"/><circle cx="10.5" cy="14" r="1" fill="currentColor"/><circle cx="14" cy="15.5" r="1.2" fill="currentColor"/>`,
  wrench: `<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" fill="currentColor" fill-opacity="0.18"/>`,
  compass: `<circle cx="12" cy="12" r="9" fill="currentColor" fill-opacity="0.15"/><polygon points="15.8,8.2 13.7,13.7 8.2,15.8 10.3,10.3" fill="currentColor" fill-opacity="0.35"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/>`,
  flashlight: `<path d="M4 10h8.5l3.5-2.5h3v9h-3L12.5 14H4a1.5 1.5 0 0 1-1.5-1.5v-1A1.5 1.5 0 0 1 4 10z" fill="currentColor" fill-opacity="0.22"/><path d="M7.5 14v3.5h3M19 9l2.5-1M19 12h3M19 15l2.5 1"/>`,
  bandage: `<rect x="4" y="7.5" width="16" height="9" rx="3" transform="rotate(-35 12 12)" fill="currentColor" fill-opacity="0.2"/><path d="M8.5 8.5l7 7M15.5 8.5l-7 7" stroke-opacity="0.35"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/><path d="M9.8 12h4.4M12 9.8v4.4" stroke-width="1.8"/>`,
};

export function svgIcon(name, className = 'ui-ico') {
  const body = ICONS[name] || ICONS.ore;
  return `<svg class="${className}" ${SVG_BASE}>${body}</svg>`;
}

export function hydrateSvgSlots(root = document) {
  if (!root || typeof root.querySelectorAll !== 'function') return;
  root.querySelectorAll('.svg-slot[data-ico]').forEach((el) => {
    const ico = el.getAttribute('data-ico');
    const cls = el.getAttribute('data-cls') || 'ui-ico';
    el.innerHTML = svgIcon(ico, cls);
  });
}
