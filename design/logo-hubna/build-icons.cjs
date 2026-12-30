/**
 * Renders every Hubna app icon from one drawing.
 * Usage: node design/logo-hubna/build-icons.cjs <path to a node_modules/sharp folder>
 */
const path = require('path');
const sharp = require(process.argv[2] ? path.resolve(process.argv[2]) : 'sharp');

const root = path.resolve(__dirname, '../..');
const INDIGO = '#2E31A0';
const CORAL = '#FF7A66';

// The mark on a 512 grid, visually centred on (256, 256), 324 units tall.
const mark = (letter, dot) =>
  `<path d="M172 124V388M172 304a82 82 0 0 1 164 0V388" fill="none" stroke="${letter}" stroke-width="60" stroke-linecap="round" stroke-linejoin="round"/>` +
  `<circle cx="336" cy="154" r="36" fill="${dot}"/>`;

/** bg: 'full' (square), 'round' (rounded square) or null; zoom scales the mark around the centre. */
const svg = ({ bg, zoom = 1, letter = '#FFFFFF', dot = CORAL, noMark = false }) => {
  const back = bg ? `<rect width="512" height="512" rx="${bg === 'round' ? 116 : 0}" fill="${INDIGO}"/>` : '';
  const g = noMark ? '' : `<g transform="translate(256 256) scale(${zoom}) translate(-256 -256)">${mark(letter, dot)}</g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">${back}${g}</svg>`;
};

const files = [
  ['assets/images/icon.png', 1024, { bg: 'full' }, true],
  ['assets/images/android-icon-background.png', 1024, { bg: 'full', noMark: true }, true],
  // Android masks adaptive icons: keep the mark inside the middle 66 of 108 units.
  ['assets/images/android-icon-foreground.png', 1024, { zoom: 0.62 }],
  ['assets/images/android-icon-monochrome.png', 432, { zoom: 0.62, dot: '#FFFFFF' }],
  // Shown on indigo backgrounds, so no tile behind the mark.
  ['assets/images/splash-icon.png', 512, { zoom: 1.45 }],
  ['assets/images/logo-mark.png', 128, { zoom: 1.45 }],
  ['assets/images/favicon.png', 48, { bg: 'round', zoom: 1.15 }],
  ['public/apple-touch-icon.png', 180, { bg: 'full' }, true],
  ['public/icon-192.png', 192, { bg: 'round' }],
  ['public/icon-512.png', 512, { bg: 'round' }],
  ['public/icon-maskable-512.png', 512, { bg: 'full', zoom: 0.9 }, true],
];

(async () => {
  for (const [file, size, options, opaque] of files) {
    let image = sharp(Buffer.from(svg(options)), { density: (72 * size) / 512 }).resize(size, size);
    if (opaque) image = image.flatten({ background: INDIGO }).removeAlpha();
    await image.png({ compressionLevel: 9 }).toFile(path.join(root, file));
  }
})();
