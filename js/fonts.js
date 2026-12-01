// The figure's fonts (the Production tab): MOTIF's list (FONT_GROUPS in its
// src/ui/App.tsx; same author and licence) or a name typed. The SVG, the preview
// and the PNG use the font of that name on this computer. A PDF carries its font,
// and a page cannot read the computer's font files, so the PDF embeds a font
// loaded from jsDelivr: the free ones themselves, and a stand-in for those of
// macOS. Pure data and functions: production-ui.js shows and loads them;
// tools/check_fonts.mjs checks the table against the font files.

/** The fonts offered, grouped as in MOTIF; another can be typed. */
export const FONT_GROUPS = [
  { label: 'macOS', fonts: ['Avenir', 'Avenir Next', 'Helvetica Neue', 'Helvetica', 'Arial', 'Gill Sans', 'Futura', 'Optima', 'Verdana', 'Times New Roman', 'Georgia', 'Palatino', 'Menlo'] },
  { label: 'Google Fonts (free)', fonts: ['Open Sans', 'Roboto', 'Lato', 'Source Sans 3', 'Noto Sans', 'Inter', 'Montserrat'] },
  { label: 'IBM Plex (free)', fonts: ['IBM Plex Sans', 'IBM Plex Sans Condensed', 'IBM Plex Serif', 'IBM Plex Mono'] },
  { label: 'DejaVu (free)', fonts: ['DejaVu Sans', 'DejaVu Sans Condensed'] },
];
export const DEFAULT_FONT = 'Helvetica';

/** jsDelivr's npm root: the fonts are files of npm packages at fixed versions, with their hashes. Arimo and Tinos: keep the versions in step with package.json. */
export const CDN = 'https://cdn.jsdelivr.net/npm';
const google = (pkg, stem, regular, bold) => ({
  regular: { url: `${CDN}/@expo-google-fonts/${pkg}/400Regular/${stem}_400Regular.ttf`, sri: `sha384-${regular}` },
  bold: { url: `${CDN}/@expo-google-fonts/${pkg}/700Bold/${stem}_700Bold.ttf`, sri: `sha384-${bold}` },
});
const dejavu = (stem, regular, bold) => ({
  regular: { url: `${CDN}/dejavu-fonts-ttf@2.37.3/ttf/${stem}.ttf`, sri: `sha384-${regular}` },
  bold: { url: `${CDN}/dejavu-fonts-ttf@2.37.3/ttf/${stem}-Bold.ttf`, sri: `sha384-${bold}` },
});

/**
 * The fonts the PDF embeds. `cap`: the height of a capital H over the font size
 * (the regular weight); `wide`: how many times as wide as Helvetica's its text
 * is (WIDTH_SAMPLE against Arimo's, the wider of the two weights), 1 where not wider.
 */
export const PDF_FONTS = {
  arimo: { name: 'Arimo', cap: 0.688, wide: 1, ...google('arimo@0.4.3', 'Arimo', 'cHgouPgjXHKEOSNRjpHh2tXcVMH4UGugArbYamYqlxUvaiBJES9libLcLU0vUgZd', '9a/9rCESWKmmcbyjNR5cnpoBLSgs/ZvzKmsJlucmNCWOEA0gBCA9vNTDienWervG') },
  tinos: { name: 'Tinos', cap: 0.6548, wide: 1, ...google('tinos@0.4.2', 'Tinos', 'M7MBSeVSiFWnf9hkKBt2EinuFIAi6h6Xm7D6fmSz4vH1cT0fd8HPi4xHHK4vfZmu', 'GT5OOQCZ4cGqOEjlIy/BGexsb1bsRuxH9Y/WsDQBV/4PWZ+DKUN9rGWLcy/mGbH1') },
  gelasio: { name: 'Gelasio', cap: 0.6929, wide: 1.14, ...google('gelasio@0.4.1', 'Gelasio', 'vqzYlNxNXusAqfIj2kGTeNzNl/fpRA0jgIodBEaz3b10Ua4SKJ9YTEwgHihRFsVX', 'swZTFO55/aH1ed5EdmtXN/g87d1WIF+MvW/u+blyR/bIcNIPhRbf1I+i6OO8LPcS') },
  openSans: { name: 'Open Sans', cap: 0.7139, wide: 1.04, ...google('open-sans@0.4.2', 'OpenSans', '50Lfg6QwW4qW3Jsqqg+eEVHK2hxNMGqrc13jojofjzJzht8ELhK32le2FicxBWTs', 'UvGk/H8nTgQSviP0y+M0Q6TLcv0wZLIake1cguhwmvY9mCZX8PPH3WtthjU0Dvdc') },
  roboto: { name: 'Roboto', cap: 0.7109, wide: 1, ...google('roboto@0.4.3', 'Roboto', 'JzRxqQ1EDvEULHHonMmwRmTG7Qrci8IDPGtISBD+JSdI7m0sA38fbKJHZ1MRlecK', 'thfxC3ulK39lAmzWCT6Rfn5FMWDoAjNjLqoaWPwC6tuCT2CKHLCywesB8adJXOK4') },
  lato: { name: 'Lato', cap: 0.7165, wide: 1, ...google('lato@0.4.1', 'Lato', 'LN6g1uQJzUt/iP59aEao2T4nABxb4TmvXcrMRtemwHIwfggnCY9O6GsAZjvVfSvE', 'UaA+HKizchTmzyfu8RjG2WZv5Hy7BTQm0D2tm8CMG/MTh7HQh/cm5FxVUmpfoTBj') },
  sourceSans: { name: 'Source Sans 3', cap: 0.656, wide: 1, ...google('source-sans-3@0.4.2', 'SourceSans3', 'ldJskhwmcg0XK7knfekgYZggwSG37FlV8K1DqRwPrVMP2ptAVdvFWWZ/NNYCyOND', 'LAKGkPxGHxAvcd3HYc5xBJEDNx1QzcGa6TO1IULGT5dvQUXUzIr1MSVwT8qne/fA') },
  notoSans: { name: 'Noto Sans', cap: 0.714, wide: 1.04, ...google('noto-sans@0.4.2', 'NotoSans', 'vGsL7WJCR/ohCuK3cVdWNI2hhL5CFlIIGTkIJfH2SzM29B+6MVXVDU72F6+T/AF5', 'DIObf0+zbFhmQJdO1thMYSdf42enWQcfXw1TzQF/HQwQJV8eD5lw54VgeI6l6qxk') },
  inter: { name: 'Inter', cap: 0.7275, wide: 1.07, ...google('inter@0.4.2', 'Inter', 'vdkZkTH/dudE5n5hUO/Iw5rn++SqRfxQMBJZcqRmyTWju1q+1uf02UoEGnEKZ+eU', 'XSHeAUI7iCoJyj4j/YL34pY7lNyP+oK5LUFgGzwVegkPxjTUnx5/BQwuj6z1LF6N') },
  montserrat: { name: 'Montserrat', cap: 0.7, wide: 1.08, ...google('montserrat@0.4.2', 'Montserrat', '3qDBhJa6KEu0NYQAV3EzrwK/v5zcK4WEshG9KhNBSlWD3ZqiOMypX+BhHSaF626V', 'Q8Kg6xGeBHoeJWY0/l7xKZ/XluWpD7iwI05bCBg7K1Ber7gtWjG9OK7I54iXAaIv') },
  plexSans: { name: 'IBM Plex Sans', cap: 0.698, wide: 1.03, ...google('ibm-plex-sans@0.4.1', 'IBMPlexSans', '/F7IdKnrlzHKkplTxXVK4hLke6fJYvIAW0ifk4V/T28wryuHDhKOcXYBrkrJANWT', 'E0RwavRgvqP0/JN7U6k54YFSGhR7ZWbeXp6cmWgL/jLaMQP3eJJ6F2Q9HPfUGTrU') },
  plexCondensed: { name: 'IBM Plex Sans Condensed', cap: 0.698, wide: 1, ...google('ibm-plex-sans-condensed@0.4.1', 'IBMPlexSansCondensed', 'EmAT7ah5z8XnQNRSmwnKlrrmcTO3XC+UQY7nYEvL4kYhF1K61kX25lrdBBL2+AQ/', 'QcULivGKNKZmdldLpIsMJ+BJr8Oe8gSggSi8VvJScg7Xa/0Rj9mJgjuaPePpZctu') },
  plexSerif: { name: 'IBM Plex Serif', cap: 0.698, wide: 1.07, ...google('ibm-plex-serif@0.4.1', 'IBMPlexSerif', 'f+ifAYfgyZ9+ll4BKB3KmRJZVyw6qfAY7QQ9eccFzy9BNUgLCr40KFTe8OunxT+2', 'fzFwowcAo46hMNnqwwUh+5Kd8c8U1hpiMk7rCFgc6SHYLeSJMiIROScD/jQU0BHt') },
  plexMono: { name: 'IBM Plex Mono', cap: 0.698, wide: 1.44, ...google('ibm-plex-mono@0.4.2', 'IBMPlexMono', 'uUSmussSYVYft7O3TR+bzz2EYJoAQ+rQ4fPAgThXIhSwzo0l5G+OFbsmKREVXVS5', '6I4VgSbc0iRp6VR4JYLZ0vQM+jzwJH3RmeGi/8lYJ7Ondb89JYI8McKPyqIT72js') },
  dejavuSans: { name: 'DejaVu Sans', cap: 0.729, wide: 1.24, ...dejavu('DejaVuSans', 'WWCI8RVJmiZvis8EpwnSyGn7cTtzGfshxkxsg5ZuL9AUFpzKg99zhn/2lkFh2+vG', 'NaVuSXCZeye4QyXzNedGU5Jz3B9xbAydt90g8TJAfHeosmQCXUNytQnYH5ZzJgKv') },
  dejavuCondensed: { name: 'DejaVu Sans Condensed', cap: 0.729, wide: 1.12, ...dejavu('DejaVuSansCondensed', 'J9Z2pXGUSEBSUHod5bC3cd78nIFvoaChGdO8uxTlWeB6rRSfNMtvUt82C9yPxrrZ', 'usD7caBx5rO9SztdFwx3spXaHd79oR+1WxM4kKUZ69WSbTxp1uxuV/3ojvvgq2Wc') },
  dejavuMono: { name: 'DejaVu Sans Mono', cap: 0.729, wide: 1.44, ...dejavu('DejaVuSansMono', 'hH2n2s6XHqm1MrgAnRVYFnFUMMCbuKmyQRLhMOBYwnnouvzw0ezopjj83uhQNiM/', '/HuWuQ8I5VcyDsTF+p5szVGtEA7khIUX8/tvN/J1Mifnzz/rkNU1zpG+GfnBwzyt') },
};
/**
 * A font file's bytes for fontkit and pdf-lib: with a few zeros after the end, since fontkit reads the outline of a
 * blank glyph (the space) past the end of a file that closes with it (IBM Plex Mono), and the PDF would fail.
 */
export function paddedFont(bytes) {
  const src = bytes instanceof ArrayBuffer ? new Uint8Array(bytes) : bytes, out = new Uint8Array(src.length + 16);
  out.set(src);
  return out;
}

/** The text PDF_FONTS' `wide` is measured on. */
export const WIDTH_SAMPLE = 'Intensity (arb. units) H, K, L (r.l.u.) −0123456789';

const STACK = {
  sans: 'Helvetica, Arial, "Liberation Sans", Arimo, sans-serif',
  serif: '"Times New Roman", Times, "Liberation Serif", Tinos, serif',
  mono: 'Menlo, "DejaVu Sans Mono", "Liberation Mono", monospace',
};
/** Each kind's font for the PDF: the stand-in without a closer one, and the source of characters a font lacks (⁻, Δ, ...). */
const KIND_PDF = { sans: 'arimo', serif: 'tinos', mono: 'dejavuMono' };

// Each font's kind (the fonts used where it is missing), whether it has serifs, and the PDF's font: `same` when that has
// the same letter widths, so the PDF's text takes the same room.
const F = (kind, pdf, o = {}) => ({ kind, pdf, serif: o.serif ?? kind === 'serif', same: o.same ?? false });
const KNOWN = {
  Avenir: F('sans', 'arimo'), 'Avenir Next': F('sans', 'arimo'), 'Helvetica Neue': F('sans', 'arimo'),
  Helvetica: F('sans', 'arimo', { same: true }), Arial: F('sans', 'arimo', { same: true }),
  'Gill Sans': F('sans', 'arimo'), Futura: F('sans', 'arimo'), Optima: F('sans', 'arimo'), Verdana: F('sans', 'dejavuSans'),
  'Times New Roman': F('serif', 'tinos', { same: true }), Georgia: F('serif', 'gelasio', { same: true }), Palatino: F('serif', 'tinos'),
  Menlo: F('mono', 'dejavuMono', { same: true, serif: false }),
  'Open Sans': F('sans', 'openSans'), Roboto: F('sans', 'roboto'), Lato: F('sans', 'lato'), 'Source Sans 3': F('sans', 'sourceSans'),
  'Noto Sans': F('sans', 'notoSans'), Inter: F('sans', 'inter'), Montserrat: F('sans', 'montserrat'),
  'IBM Plex Sans': F('sans', 'plexSans'), 'IBM Plex Sans Condensed': F('sans', 'plexCondensed'), 'IBM Plex Serif': F('serif', 'plexSerif'),
  'IBM Plex Mono': F('mono', 'plexMono', { serif: true }),
  'DejaVu Sans': F('sans', 'dejavuSans'), 'DejaVu Sans Condensed': F('sans', 'dejavuCondensed'),
  // Not listed, but known when typed.
  Times: F('serif', 'tinos', { same: true }), Courier: F('mono', 'dejavuMono', { serif: true }), 'Courier New': F('mono', 'dejavuMono', { serif: true }),
  Arimo: F('sans', 'arimo'), Tinos: F('serif', 'tinos'), Gelasio: F('serif', 'gelasio'), 'DejaVu Sans Mono': F('mono', 'dejavuMono', { serif: false }),
};
const byLower = new Map(Object.keys(KNOWN).map((k) => [k.toLowerCase(), k]));
const of = (font) => KNOWN[fontName(font)] ?? null;

/**
 * A font's name as it is used: letters, digits, spaces and hyphens only (as in
 * MOTIF), so nothing typed can break the SVG, and a known font's own capitals
 * ("open sans" is Open Sans); the default font for an empty one.
 */
export function fontName(text) {
  const name = String(text ?? '').replace(/[^A-Za-z0-9 -]/g, '').replace(/\s+/g, ' ').trim();
  return byLower.get(name.toLowerCase()) ?? (name || DEFAULT_FONT);
}
/** Is the font one of those offered in the list? */
export const isListed = (font) => FONT_GROUPS.some((g) => g.fonts.includes(font));

/** The CSS font list: the font, then those of its kind, so a computer without it still shows the figure (sans serif for an unknown font). */
export function fontCss(font) {
  const name = fontName(font), stack = STACK[KNOWN[name]?.kind ?? 'sans'];
  return name === 'Helvetica' || name === 'Times New Roman' || name === 'Menlo' ? stack : `"${name}", ${stack}`;
}

/** Whether the font has serifs; null for a font not known here. */
export const fontSerif = (font) => of(font)?.serif ?? null;

/** The PDF's font for `font`, a key of PDF_FONTS: the font itself where it is one of them, else its stand-in. */
export const pdfFont = (font) => of(font)?.pdf ?? 'arimo';
/** Where the PDF takes characters from that its font lacks, a key of PDF_FONTS. */
export const pdfFallback = (font) => KIND_PDF[of(font)?.kind ?? 'sans'];
/** How the PDF's font compares: 'itself', 'same' (another font with the same letter widths) or 'other'. */
export function pdfMatch(font) {
  const name = fontName(font);
  return PDF_FONTS[pdfFont(name)].name === name ? 'itself' : of(name)?.same ? 'same' : 'other';
}
