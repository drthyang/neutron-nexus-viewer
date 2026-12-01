// Checks the table of PDF fonts in js/fonts.js against the font files on jsDelivr,
// which it reads into memory (nothing is written): each file's hash, its name, the
// height of its capital H, the width of its text against Arimo's, that it may be
// embedded, and that the characters figures use are all in it or in the font its
// missing ones come from. It needs the network.
//
//   node tools/check_fonts.mjs
import { createHash } from 'node:crypto';

import fontkit from '@pdf-lib/fontkit';

import { FONT_GROUPS, paddedFont, PDF_FONTS, pdfFallback, pdfFont, WIDTH_SAMPLE } from '../js/fonts.js';

// Axis titles and labels (Å⁻¹, 3D-ΔPDF), numbers, and what titles are likely to hold.
const CHARS = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789−×ÅΔ⁻¹²³⁴°·±()[]{}<>,.;:/|=+-_*%&ΓΣΘΩαβγδθλμπρσφχω'];
let failures = 0;
const fail = (what) => { failures++; console.log(`FAIL ${what}`); };
const widthOf = (f) => f.layout(WIDTH_SAMPLE, []).advanceWidth / f.unitsPerEm;

const files = {};
for (const [key, font] of Object.entries(PDF_FONTS)) {
  files[key] = {};
  for (const weight of ['regular', 'bold']) {
    const { url, sri } = font[weight], r = await fetch(url);
    if (!r.ok) { fail(`${url}: ${r.status}`); continue; }
    const bytes = Buffer.from(await r.arrayBuffer()), got = `sha384-${createHash('sha384').update(bytes).digest('base64')}`;
    if (got !== sri) fail(`${url}: ${got}, not ${sri}`);
    const f = fontkit.create(paddedFont(bytes));
    if (f['OS/2'].fsType.noEmbedding) fail(`${url}: its licence bits forbid embedding`);
    if (!f.directory.tables.glyf) fail(`${url}: not TrueType outlines`);
    files[key][weight] = f;
  }
}
for (const [key, font] of Object.entries(PDF_FONTS)) {
  const f = files[key].regular, cap = f.glyphForCodePoint(72).bbox.maxY / f.unitsPerEm;
  const wide = Math.max(1, ...['regular', 'bold'].map((w) => widthOf(files[key][w]) / widthOf(files.arimo[w])));
  if (Math.abs(cap - font.cap) > 1e-3) fail(`${font.name}: capitals ${cap.toFixed(4)}, not ${font.cap}`);
  if (Math.abs(wide - font.wide) > 0.01) fail(`${font.name}: ${wide.toFixed(3)} times as wide as Arimo, not ${font.wide}`);
  console.log(`${font.name}: ${f.postscriptName}, capitals ${cap.toFixed(4)}, width ${wide.toFixed(3)}`);
}
for (const name of FONT_GROUPS.flatMap((g) => g.fonts)) {
  for (const weight of ['regular', 'bold']) {
    const own = files[pdfFont(name)][weight], other = files[pdfFallback(name)][weight];
    const lacks = CHARS.filter((c) => !own.hasGlyphForCodePoint(c.codePointAt(0)));
    const neither = lacks.filter((c) => !other.hasGlyphForCodePoint(c.codePointAt(0)));
    if (neither.length) fail(`${name} (${weight}): neither ${PDF_FONTS[pdfFont(name)].name} nor ${PDF_FONTS[pdfFallback(name)].name} has ${neither.join('')}`);
    if (weight === 'regular') console.log(`${name}: in the PDF ${PDF_FONTS[pdfFont(name)].name}${lacks.length ? `, with ${lacks.join('')} from ${PDF_FONTS[pdfFallback(name)].name}` : ''}`);
  }
}
if (failures) { console.error(`${failures} check(s) failed`); process.exit(1); }
console.log('all checks passed');
