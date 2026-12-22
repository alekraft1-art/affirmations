// The suit as line art. Paths are drawn around x = 0 and use only absolute
// M L H V C Z commands, so mirror() can make the other side.
import { COLORS } from './affirmations.js';
import { mix } from './games/common.js';

const SVG = 'http://www.w3.org/2000/svg';

const mirror = (path) => path.replace(/([MLHVCZ])([^MLHVCZ]*)/g, (_, command, args) => {
  const numbers = args.trim().split(/[\s,]+/).filter(Boolean).map(Number);
  if (command === 'V') return `V${numbers.join(' ')}`;
  return command + numbers.map((n, i) => (command === 'H' || i % 2 === 0 ? -n : n)).join(' ');
});
const both = (...paths) => paths.flatMap((path) => [path, mirror(path)]);

const BODY = [
  'M0 24 C-20 24 -27 40 -27 60 C-27 80 -14 97 0 97 C14 97 27 80 27 60 C27 40 20 24 0 24Z',
  ...both('M-12 95 V104 C-40 108 -64 112 -70 132 C-76 170 -80 210 -84 250 C-88 268 -86 280 -78 282 C-70 282 -68 268 -67 252 C-62 220 -56 185 -50 152 C-46 180 -36 195 -36 215 C-42 245 -40 290 -37 330 C-38 360 -36 390 -33 424 C-36 440 -48 448 -48 460 H-13 C-14 420 -12 380 -13 330 C-10 300 -4 280 0 262'),
];

// Monday to Sunday. The first path of each is its outline.
const GAUNTLET = [
  'M-82 208 L-89 248 L-65 252 L-58 208Z',
  'M-77 152 L-81 188 H-58 L-52 152Z',
  'M-82 196 C-82 188 -58 188 -58 196 C-58 206 -82 206 -82 196Z',
  'M-89 252 C-96 264 -94 284 -83 288 C-70 290 -63 276 -66 255',
  'M-85 272 V286', 'M-77 273 V288',
  'M-86 232 C-78 237 -68 237 -62 232',
];
const PIECES = [
  [
    'M0 16 C-26 16 -36 36 -36 57 V76 C-36 89 -22 97 0 104 C22 97 36 89 36 76 V57 C36 36 26 16 0 16Z',
    'M-36 58 H-8 L0 66 L8 58 H36', 'M0 66 V103', 'M0 16 V42',
    ...both('M-27 69 H-10', 'M-22 82 L-10 86'),
  ],
  [
    'M-20 108 L-46 116 C-51 142 -47 166 -35 190 L-31 206 H31 L35 190 C47 166 51 142 46 116 L20 108 C12 117 -12 117 -20 108Z',
    'M0 116 V206', 'M-45 152 C-28 168 -10 166 0 157 C10 166 28 168 45 152', 'M-38 182 C-20 190 20 190 38 182',
    ...both(
      'M-46 115 C-66 108 -83 122 -83 146 C-72 154 -58 153 -48 146',
      'M-81 133 C-70 141 -57 140 -47 133',
      'M-31 206 L-43 242 L-7 252 L0 212', 'M-37 225 L-4 232',
    ),
  ],
  GAUNTLET.map(mirror), // the wearer's left is on our right
  GAUNTLET,
  both(
    'M-37 342 C-43 366 -39 392 -35 414 H-13 C-11 392 -9 366 -13 342Z',
    'M-41 250 L-38 314 H-11 L-6 258', 'M-41 320 L-25 311 L-9 320 L-13 338 L-25 345 L-37 338Z',
    'M-25 349 V410', 'M-24 258 V308',
  ),
  both(
    'M-36 419 L-37 438 C-45 447 -54 453 -54 464 H-11 V419Z',
    'M-37 438 H-11', 'M-47 451 C-36 446 -22 448 -11 452',
  ),
  [
    'M110 226 C94 239 80 240 70 238 V300 C70 336 89 361 110 376 C131 361 150 336 150 300 V238 C140 240 126 239 110 226Z',
    'M110 242 C98 250 88 252 81 251 V300 C81 329 95 349 110 361 C125 349 139 329 139 300 V251 C132 252 122 250 110 242Z',
    'M110 242 V361', 'M81 290 H139',
  ],
];

const create = (name, attributes = {}) => {
  const el = document.createElementNS(SVG, name);
  for (const [key, value] of Object.entries(attributes)) el.setAttribute(key, value);
  return el;
};

/**
 * Draws a week from weekStates(). `earning` is the index of a piece to trace in.
 */
export function createArmor(states, { earning = -1 } = {}) {
  const svg = create('svg', { viewBox: '0 0 300 480', class: 'armor', role: 'img' });
  svg.setAttribute('aria-label', `${states.filter((s) => s.status === 'earned').length} of 7 armor pieces earned`);
  const figure = create('g', { transform: 'translate(136 0)' });
  svg.append(figure);

  const body = create('g', { class: 'body' });
  BODY.forEach((d) => body.append(create('path', { d })));
  figure.append(body);

  states.forEach(({ status, game }, index) => {
    if (status === 'future' || status === 'blank') return;
    const isEarning = index === earning;
    const piece = create('g', { class: `piece ${status}${isEarning ? ' earning' : ''}` });
    if (status === 'earned') {
      const color = COLORS[game] ?? '#ffffff';
      piece.style.setProperty('--piece', color);
      piece.style.setProperty('--line', mix(color, '#ffffff', 0.18));
      // The shield hangs in front of the arm, so it hides what's behind it.
      if (index === 6) piece.append(create('path', { d: PIECES[6][0], class: 'backing' }));
      const outlines = index === 4 || index === 5 ? 2 : 1;
      PIECES[index].slice(0, outlines).forEach((d) => piece.append(create('path', { d, class: 'tint' })));
      // Stacked strokes make the glow; SVG blur filters are slow on phones.
      for (const layer of ['glow wide', 'glow', 'line']) {
        PIECES[index].forEach((d) => piece.append(create('path', { d, class: layer, pathLength: 1 })));
      }
    } else {
      PIECES[index].forEach((d) => piece.append(create('path', { d, class: 'line' })));
    }
    figure.append(piece);
  });
  return svg;
}
