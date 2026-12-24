/**
 * The interface's icons: rounded lines on a 24-unit grid, in the colour of the text around them. `t` marks
 * the bodies that get a light tint of it, `f` the solid parts.
 */
import type { Suit } from '../../shared/cards';

const SVGNS = 'http://www.w3.org/2000/svg';

const SPEAKER = '<path class="t" d="M3.5 10.3v3.4c0 .9.7 1.6 1.6 1.6h2.2l3.7 3.1c.6.5 1.5.1 1.5-.7V6.3c0-.8-.9-1.2-1.5-.7L7.3 8.7H5.1c-.9 0-1.6.7-1.6 1.6Z"/>';
const MIC = '<rect class="t" x="9" y="2.8" width="6" height="11.2" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3M8.8 21h6.4"/>';
const HEADSET =
  '<path d="M4.5 14.5V12a7.5 7.5 0 0 1 15 0v2.5"/><rect class="t" x="3.2" y="13" width="4.8" height="7.2" rx="2.2"/><rect class="t" x="16" y="13" width="4.8" height="7.2" rx="2.2"/>';
const TURN = '<path d="M4.7 12.5a7.5 7.5 0 1 0 2.4-6L4.6 8.8M4.2 4.2v4.7h4.7"/>';
const SLASH = '<path d="m4 4 16 16"/>';

/** The khatem, the eight-pointed star of the tiles, the felt and the cards. */
function star(r: number): string {
  const inner = (r * Math.SQRT1_2) / Math.cos(Math.PI / 8);
  let d = '';
  for (let i = 0; i < 16; i++) {
    const a = (i * Math.PI) / 8 - Math.PI / 2;
    const k = i % 2 ? inner : r;
    d += `${i ? 'L' : 'M'}${(12 + Math.cos(a) * k).toFixed(2)} ${(12 + Math.sin(a) * k).toFixed(2)}`;
  }
  return `${d}Z`;
}

const ICONS = {
  alert: '<path class="t" d="M10.3 4.4 2.9 17.1a2 2 0 0 0 1.7 3h14.8a2 2 0 0 0 1.7-3L13.7 4.4a2 2 0 0 0-3.4 0Z"/><path d="M12 9.3v4.2"/><path stroke-width="2.6" d="M12 16.7v.1"/>',
  back: '<path d="M19.5 12H5M11 5.5 4.5 12l6.5 6.5"/>',
  book: '<path class="t" d="M12 6.5c-1.8-1.5-4.5-2.1-8.5-2V18c4-.1 6.7.5 8.5 2 1.8-1.5 4.5-2.1 8.5-2V4.5c-4-.1-6.7.5-8.5 2Z"/><path d="M12 6.5V20"/>',
  bot: '<rect class="t" x="4" y="8.5" width="16" height="11.5" rx="3.8"/><path d="M12 8.5V5.5M9.3 16.3h5.4"/><circle class="f" cx="12" cy="4.2" r="1.8"/><path stroke-width="2.6" d="M8.8 12.6v.1M15.2 12.6v.1"/>',
  cards: '<g transform="rotate(-9 9 12.5)"><rect class="t" x="4" y="5.3" width="10.5" height="14.4" rx="2.4"/><path class="f" d="m9.25 9.3 2.2 3.2-2.2 3.2-2.2-3.2z"/></g><path d="M14.5 4.3h3.2A2.3 2.3 0 0 1 20 6.6v10.8a2.3 2.3 0 0 1-2.3 2.3h-1.5"/>',
  chair: '<path d="M7.5 3.5v17M16.5 3.5v17M7.5 6.2h9M7.5 9.4h9M7.5 18h9"/><rect class="t" x="5" y="12.3" width="14" height="3" rx="1.3"/>',
  chat: '<path class="t" d="M6.3 4.3h11.4A3.3 3.3 0 0 1 21 7.6v6.3a3.3 3.3 0 0 1-3.3 3.3H12l-4.3 3.3c-.6.5-1.5.1-1.5-.7v-2.6A3.3 3.3 0 0 1 3 13.9V7.6a3.3 3.3 0 0 1 3.3-3.3Z"/><path d="M8 9.2h8M8 12.6h4.7"/>',
  check: '<path d="m5 12.7 4.5 4.5L19 7.3"/>',
  clock: '<circle class="t" cx="12" cy="12" r="8.7"/><path d="M12 7v5.2l3.3 2"/>',
  close: '<path d="m6.5 6.5 11 11m0-11-11 11"/>',
  copy: '<rect class="t" x="8.5" y="8.5" width="12" height="12" rx="2.9"/><path d="M5.3 15.5A2.3 2.3 0 0 1 3.5 13.2V5.8a2.3 2.3 0 0 1 2.3-2.3h7.4a2.3 2.3 0 0 1 2.3 1.8"/>',
  crown: '<path class="t" d="M4.7 17.3 3.1 8.5c-.1-.7.6-1.2 1.2-.8L8 10.1l3.2-5.3c.4-.6 1.2-.6 1.6 0l3.2 5.3 3.7-2.4c.6-.4 1.3.1 1.2.8l-1.6 8.8Z"/><path d="M5.8 20.7h12.4"/>',
  cup: '<path class="t" d="M4.5 9.5h12v5a5 5 0 0 1-5 5h-2a5 5 0 0 1-5-5Z"/><path d="M16.5 11h1.2a2.5 2.5 0 0 1 0 5h-1.5M8.2 6.3c-1-1.1 1-1.7 0-2.8M12.7 6.3c-1-1.1 1-1.7 0-2.8"/>',
  eye: '<path class="t" d="M2.5 12c2.2-4.3 5.5-6.5 9.5-6.5s7.3 2.2 9.5 6.5c-2.2 4.3-5.5 6.5-9.5 6.5S4.7 16.3 2.5 12Z"/><circle class="f" cx="12" cy="12" r="3"/>',
  flag: '<path class="t" d="M5.5 4.8c4-2.2 8.5 2 13.5-.2v9c-5 2.2-9.5-2-13.5.2"/><path d="M5.5 21V3.5"/>',
  globe: '<circle class="t" cx="12" cy="12" r="8.7"/><path d="M3.3 12h17.4M12 3.3c2.5 2.4 3.7 5.3 3.7 8.7s-1.2 6.3-3.7 8.7c-2.5-2.4-3.7-5.3-3.7-8.7s1.2-6.3 3.7-8.7Z"/>',
  headset: HEADSET,
  headsetOff: HEADSET + SLASH,
  help: '<path d="M8.7 9.2a3.4 3.4 0 1 1 5 3c-1.1.6-1.7 1.2-1.7 2.3"/><path stroke-width="2.7" d="M12 18.2v.1"/>',
  link: '<path d="M9.8 14.2a4 4 0 0 0 5.9.2l3-3a4 4 0 0 0-5.7-5.7l-1.2 1.2"/><path d="M14.2 9.8a4 4 0 0 0-5.9-.2l-3 3a4 4 0 0 0 5.7 5.7l1.2-1.2"/>',
  lock: '<rect class="t" x="4.8" y="10.5" width="14.4" height="10" rx="3"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5M12 14.5v2"/>',
  mic: MIC,
  micOff: MIC + SLASH,
  minus: '<path d="M5.5 12h13"/>',
  moon: '<path class="t" d="M20 14.3A8.5 8.5 0 0 1 9.7 4 8.5 8.5 0 1 0 20 14.3Z"/>',
  mute: `${SPEAKER}<path d="m16.3 9.7 4.6 4.6m0-4.6-4.6 4.6"/>`,
  next: '<path d="M9 5.5 15.5 12 9 18.5"/>',
  offline: '<path d="M8.5 15.4a5.5 5.5 0 0 1 6.3-.9M5.2 12a10.3 10.3 0 0 1 3.9-2.5M13.8 8.9a10.3 10.3 0 0 1 5 3.1M2.2 8.5a15 15 0 0 1 3-2.2M10.2 5a15 15 0 0 1 11.6 3.5M4 4l14 15"/><path stroke-width="2.7" d="M12 19v.1"/>',
  play: '<path class="f" d="M7.5 5.3v13.4c0 .9 1 1.5 1.8 1L19.9 13c.7-.5.7-1.5 0-2L9.3 4.3c-.8-.5-1.8.1-1.8 1Z"/>',
  plus: '<path d="M12 5.5v13M5.5 12h13"/>',
  rematch: '<path d="M4.5 11a7.6 7.6 0 0 1 13-4.3l2 2M19.5 13a7.6 7.6 0 0 1-13 4.3l-2-2M19.8 4.3v4.5h-4.5M4.2 19.7v-4.5h4.5"/>',
  send: '<path class="t" d="M20.5 3.5 3.5 10l6.8 3.7 3.7 6.8Z"/><path d="m10.3 13.7 3.9-3.9"/>',
  settings: '<path d="M4 7.5h8M18.3 7.5H20M4 16.5h1.7M12 16.5h8"/><circle class="t" cx="15.2" cy="7.5" r="2.9"/><circle class="t" cx="8.8" cy="16.5" r="2.9"/>',
  smile: '<circle class="t" cx="12" cy="12" r="8.7"/><path d="M8 13.8c.8 1.9 2.2 2.9 4 2.9s3.2-1 4-2.9"/><path stroke-width="2.7" d="M9 9.4v.1M15 9.4v.1"/>',
  sound: `${SPEAKER}<path d="M16 9.2a4 4 0 0 1 0 5.6M18.6 6.6a7.6 7.6 0 0 1 0 10.8"/>`,
  star: `<path class="f" d="${star(10.5)}"/>`,
  swords: '<path d="m5 4 12.5 12.5M13.2 17.3l4.1-4.1M17.5 16.5 20 19M19 4 6.5 16.5M10.8 17.3l-4.1-4.1M6.5 16.5 4 19"/>',
  trophy: '<path class="t" d="M7 3.5h10v6a5 5 0 0 1-10 0Z"/><path d="M7 5.5H4.2c-.2 3.2 1 5.2 3.6 5.9M17 5.5h2.8c.2 3.2-1 5.2-3.6 5.9M12 14.5V18M8.3 20.7h7.4c0-1.7-1.4-2.7-3.7-2.7s-3.7 1-3.7 2.7Z"/>',
  turnLeft: TURN,
  turnRight: `<g transform="matrix(-1 0 0 1 24 0)">${TURN}</g>`,
  user: '<circle class="t" cx="12" cy="8" r="4"/><path class="t" d="M4.5 20.3c.7-4 3.5-6 7.5-6s6.8 2 7.5 6"/>',
  users: '<circle class="t" cx="9" cy="8.3" r="3.6"/><path class="t" d="M2.7 19.5c.5-3.5 2.8-5.3 6.3-5.3s5.8 1.8 6.3 5.3"/><path d="M15.7 5a3.6 3.6 0 0 1 0 6.6M17.9 14.6c2 .6 3.2 2.2 3.5 4.9"/>',
  voice: '<path d="M4 10.2v3.6M8 7v10M12 4v16M16 7.8v8.4M20 10.4v3.2"/>',
} as const;

export type IconName = keyof typeof ICONS;

function svg(viewBox: string, body: string, cls: string): SVGSVGElement {
  const el = document.createElementNS(SVGNS, 'svg');
  el.setAttribute('viewBox', viewBox);
  el.setAttribute('class', cls);
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = body;
  return el;
}

/** An icon as tall as the text beside it (`.ic` in the stylesheet). */
export function icon(name: IconName): SVGSVGElement {
  return svg('0 0 24 24', ICONS[name], `ic ic-${name}`);
}

/** The suits as they are drawn on the cards (`suitPath` in cardInk.ts), one unit high. */
const SUIT_PATHS: Record<Suit, string> = {
  H: 'M0-.29C-.06-.44-.18-.5-.29-.5-.45-.5-.545-.37-.545-.2-.545.04-.33.22 0 .5.33.22.545.04.545-.2.545-.37.45-.5.29-.5.18-.5.06-.44 0-.29Z',
  D: 'M0-.52Q.17-.2.42 0 .17.2 0 .52-.17.2-.42 0-.17-.2 0-.52Z',
  C: 'M.2-.158A.225.225 0 1 1 .078.2C.088.33.14.44.23.5H-.23C-.14.44-.088.33-.078.2A.225.225 0 1 1-.2-.158.225.225 0 1 1 .2-.158Z',
  S: 'M0-.5C.12-.33.5-.15.5.08.5.26.38.35.25.35.14.35.065.3.035.22.05.36.11.45.23.5H-.23C-.11.45-.05.36-.035.22-.065.3-.14.35-.25.35-.38.35-.5.26-.5.08-.5-.15-.12-.33 0-.5Z',
};

/** A suit in its own colour, as tall as the text beside it. */
export function suitIcon(suit: Suit): SVGSVGElement {
  return svg('-.56 -.56 1.12 1.12', `<path d="${SUIT_PATHS[suit]}"/>`, `suit suit-${suit}`);
}

/** Something is loading: two squares that keep meeting in a star. */
export function spinner(small = false): SVGSVGElement {
  return svg('0 0 48 48', '<rect x="10" y="10" width="28" height="28" rx="3"/><rect x="10" y="10" width="28" height="28" rx="3"/>', `spinner${small ? ' small' : ''}`);
}
