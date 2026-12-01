import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';

import fontkit from '@pdf-lib/fontkit';
import * as PDFLib from 'pdf-lib';

import { figureSVG, layoutFigure, PT_PER_MM, rasterize, rasterSize } from '../js/figure.js';
import { figurePDF } from '../js/figure-pdf.js';
import { paddedFont } from '../js/fonts.js';

// The fonts the page loads from jsDelivr, from the same pinned packages.
const require = createRequire(import.meta.url);
const ttf = (pkg, file) => readFileSync(require.resolve(`@expo-google-fonts/${pkg}/${file}`));
const FONT_FILES = {
  arimo: { regular: ttf('arimo', '400Regular/Arimo_400Regular.ttf'), bold: ttf('arimo', '700Bold/Arimo_700Bold.ttf') },
  tinos: { regular: ttf('tinos', '400Regular/Tinos_400Regular.ttf'), bold: ttf('tinos', '700Bold/Tinos_700Bold.ttf') },
};
const LUT = Uint8Array.from({ length: 768 }, (_, i) => Math.floor(i / 3));
const { PDFName, PDFDict, PDFArray, PDFRawStream, decodePDFRawStream, PDFDocument } = PDFLib;

function spec(over = {}) {
  return {
    widthMm: 89, heightMm: null, fontPt: 7, font: 'Helvetica', lineWidthPt: 0.5, background: 'white', title: 'L = 0', colorbarPosition: 'right',
    colorbarLabel: '3D-ΔPDF (arb. units)',
    plot: { lx: 1, ly: 1, cos: 0, equal: true, u: [-10, 10], v: [-10, 10] },
    xLabel: 'Q (Å⁻¹)', yLabel: 'K (r.l.u.)', grid: { show: true, name: 'HKL grid' }, splitLines: [], tags: [],
    bars: [{ scale: { scale: 'asinh', min: -50, max: 120, soft: 3 }, lut: LUT, letter: '' }],
    description: 'test', ...over,
  };
}
const LAYER = { values: Float32Array.from({ length: 16 }, (_, i) => i * 8 - 40), rows: 4, cols: 4, x: [-4, 4], y: [-4, 4], clip: null, scale: { scale: 'asinh', min: -50, max: 120, soft: 3 }, lut: LUT };

async function makePDF(over = {}, dpi = 300, files = FONT_FILES, kit = fontkit) {
  const L = layoutFigure(spec(over)), size = rasterSize(L, dpi);
  const bytes = await figurePDF(L, { ...size, pixels: rasterize(L, [LAYER], size) }, { PDFLib, fontkit: kit }, files);
  return { L, size, bytes, doc: await PDFDocument.load(bytes) };
}

const decode = (stream) => Buffer.from(stream instanceof PDFRawStream ? decodePDFRawStream(stream).decode() : stream.getContents()).toString('latin1');

/** The page's text, read back through each font's ToUnicode map: [{ font, text }] per text-showing operator. */
function extractText(doc) {
  const page = doc.getPages()[0], ctx = doc.context;
  const fonts = page.node.Resources().lookup(PDFName.of('Font'), PDFDict);
  const maps = new Map();
  for (const [key, ref] of fonts.entries()) {
    const font = ctx.lookup(ref, PDFDict), cmap = decode(font.lookup(PDFName.of('ToUnicode')));
    const map = new Map(), hex = (h) => String.fromCharCode(...h.match(/.{4}/g).map((x) => parseInt(x, 16)));
    const blocks = (kind) => [...cmap.matchAll(new RegExp(`begin${kind}([\\s\\S]*?)end${kind}`, 'g'))].map((b) => b[1]).join('\n');
    for (const m of blocks('bfchar').matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g)) map.set(parseInt(m[1], 16), hex(m[2]));
    for (const m of blocks('bfrange').matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g)) {
      for (let g = parseInt(m[1], 16), u = parseInt(m[3], 16); g <= parseInt(m[2], 16); g++, u++) map.set(g, String.fromCharCode(u));
    }
    maps.set(key.asString(), map);
  }
  const contents = page.node.Contents();
  const streams = contents instanceof PDFArray ? contents.asArray().map((r) => ctx.lookup(r)) : [contents];
  const out = [];
  let font = null;
  for (const s of streams) {
    for (const m of decode(s).matchAll(/(\/\S+)\s+[\d.]+\s+Tf|<([0-9A-Fa-f]*)>\s*Tj/g)) {
      if (m[1]) font = m[1];
      else out.push({ font, text: (m[2].match(/.{4}/g) ?? []).map((g) => maps.get(font).get(parseInt(g, 16)) ?? '�').join('') });
    }
  }
  return out;
}

test('PDF: the page is the figure\'s physical size, one page', async () => {
  for (const [widthMm, heightMm] of [[89, null], [183, 120]]) {
    const { L, doc } = await makePDF({ widthMm, heightMm });
    assert.equal(doc.getPageCount(), 1);
    const { width, height } = doc.getPages()[0].getSize();
    assert.ok(Math.abs(width - widthMm * PT_PER_MM) < 1e-3, `width ${width}`);
    assert.ok(Math.abs(height - L.heightPt) < 1e-3, `height ${height}`);
    if (heightMm) assert.ok(Math.abs(height - heightMm * PT_PER_MM) < 1e-3);
  }
});

test('PDF: fonts embedded (FontFile2), Arimo for sans and Tinos for serif, every glyph used with its outline', async () => {
  for (const [font, name] of [['Helvetica', 'Arimo'], ['Avenir', 'Arimo'], ['Some Font', 'Arimo'], ['Times New Roman', 'Tinos'], ['Palatino', 'Tinos']]) {
    const { doc } = await makePDF({ font });
    const fonts = doc.getPages()[0].node.Resources().lookup(PDFName.of('Font'), PDFDict);
    const embedded = new Map();
    for (const [key, ref] of fonts.entries()) {
      const f = doc.context.lookup(ref, PDFDict);
      assert.equal(f.get(PDFName.of('Subtype')).asString(), '/Type0');
      const cid = f.lookup(PDFName.of('DescendantFonts'), PDFArray).lookup(0, PDFDict);
      assert.equal(cid.get(PDFName.of('Subtype')).asString(), '/CIDFontType2');
      const file = cid.lookup(PDFName.of('FontDescriptor'), PDFDict).lookup(PDFName.of('FontFile2'));
      assert.ok(file, 'FontFile2 embedded');
      embedded.set(key.asString(), { base: cid.get(PDFName.of('BaseFont')).asString(), font: fontkit.create(Buffer.from(decodePDFRawStream(file).decode())) });
    }
    const bases = [...new Set([...embedded.values()].map((e) => e.base))];
    assert.deepEqual(bases.sort(), [`/${name}-Bold`, `/${name}-Regular`]);
    // Every glyph the page shows has an outline in the embedded font (a broken subset shows blank text).
    let shown = 0;
    for (const m of extractContent(doc).matchAll(/(\/\S+)\s+[\d.]+\s+Tf|<([0-9A-Fa-f]*)>\s*Tj/g)) {
      if (m[1]) { var current = embedded.get(m[1]); continue; }
      for (const g of m[2].match(/.{4}/g) ?? []) {
        const gid = parseInt(g, 16), glyph = current.font.getGlyph(gid);
        if (gid !== current.font.glyphForCodePoint(0x20).id) {
          assert.ok(glyph.path.commands.length > 0, `${name}: glyph ${g} (${glyph.name}) has an outline`);
          shown++;
        }
      }
    }
    assert.ok(shown > 40, `${name}: ${shown} glyphs checked`);
  }
});

test('PDF: the text reads back exactly, Å⁻¹, − and Δ included', async () => {
  const { doc } = await makePDF();
  const runs = extractText(doc), joined = runs.map((r) => r.text).join('|');
  assert.ok(!joined.includes('�'), joined);
  // Superscripts are separate runs, so "Å⁻¹" is the run "Q (Å⁻¹)" (a Unicode superscript in the axis label).
  assert.ok(runs.some((r) => r.text === 'Q (Å⁻¹)'), joined);
  assert.ok(runs.some((r) => r.text === '3D-ΔPDF (arb. units)'), joined);
  assert.ok(runs.some((r) => r.text === '−10'), joined); // an axis tick with a true minus sign
  assert.ok(runs.some((r) => r.text === '−50'), joined); // vmin on the colorbar
  assert.ok(runs.some((r) => r.text === 'L = 0'), joined);
});

test('PDF: the slice is one RGB image of size × dpi, not interpolated; every line 0.5 pt', async () => {
  const { size, doc, bytes } = await makePDF({}, 600);
  const xobjects = doc.getPages()[0].node.Resources().lookup(PDFName.of('XObject'), PDFDict);
  const images = [...xobjects.entries()].map(([, ref]) => doc.context.lookup(ref)).filter((s) => s.dict.get(PDFName.of('Subtype'))?.asString() === '/Image');
  assert.equal(images.length, 1);
  const d = images[0].dict;
  assert.equal(d.get(PDFName.of('Width')).asNumber(), size.width);
  assert.equal(d.get(PDFName.of('Height')).asNumber(), size.height);
  assert.equal(d.get(PDFName.of('Interpolate')).asBoolean(), false);
  assert.equal(d.get(PDFName.of('ColorSpace')).asString(), '/DeviceRGB');
  assert.equal(decodePDFRawStream(images[0]).decode().length, size.width * size.height * 3);
  // Line widths set in the page: 0.5 (and the grid's dark halo at 1).
  const content = extractContent(doc), widths = [...content.matchAll(/([\d.]+) w\b/g)].map((m) => Number(m[1]));
  assert.ok(widths.length > 5);
  // Fills set 0; every stroke is 0.5 pt (the HKL grid's dark halo 1 pt, the light edge of inward ticks 1.5 pt).
  assert.deepEqual([...new Set(widths)].filter((w) => w > 0).sort(), [0.5, 1, 1.5]);
  assert.ok(bytes.length < 2e6);
});

function extractContent(doc) {
  const page = doc.getPages()[0], contents = page.node.Contents();
  const streams = contents instanceof PDFArray ? contents.asArray().map((r) => doc.context.lookup(r)) : [contents];
  return streams.map(decode).join('\n');
}

test('superscripts have the same size and rise in the PDF as in the SVG', async () => {
  const bars = [{ scale: { scale: 'linear', min: 0, max: 1e6, soft: 1 }, lut: LUT, letter: '' }];
  const { L, doc } = await makePDF({ bars, supMinPt: 6 });
  const tspan = figureSVG(L, null).match(/data-value="1000000"[^>]*>10<tspan dy="-([\d.]+)" font-size="([\d.]+)">6</);
  assert.deepEqual([Number(tspan[1]), Number(tspan[2])], [2.94, 6]);
  const page = doc.getPages()[0], contents = page.node.Contents();
  const streams = contents instanceof PDFArray ? contents.asArray().map((r) => doc.context.lookup(r)) : [contents];
  // Every text-showing operator's size and baseline: the exponent is the only text at 6 pt.
  const shown = [...streams.map(decode).join('\n').matchAll(/\/\S+ ([\d.]+) Tf[\s\S]*?([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+) Tm/g)]
    .map((m) => ({ size: Number(m[1]), x: Number(m[6]), y: Number(m[7]) }));
  const sup = shown.filter((t) => t.size === 6);
  assert.ok(sup.length >= 1, 'an exponent at 6 pt');
  for (const e of sup) {
    const base = shown.filter((t) => t.size === 7 && t.x < e.x && Math.abs(e.y - t.y - 2.94) < 0.01);
    assert.ok(base.length >= 1, `the exponent at ${e.x}, ${e.y} stands 2.94 pt above its 10`);
  }
});

test('two text sizes: the titles at theirs, the numbers at theirs, in the PDF as in the SVG', async () => {
  const { L, doc } = await makePDF({ fontPt: 9, labelPt: 10 });
  const sizes = [...extractContent(doc).matchAll(/\/\S+ ([\d.]+) Tf/g)].map((m) => Number(m[1]));
  // 10 pt: the two axis titles, the colorbar's label and the title.
  assert.equal(sizes.filter((x) => x === 10).length, 4);
  assert.ok(sizes.filter((x) => x === 9).length >= 12);
  assert.deepEqual([...new Set(sizes)].sort((a, b) => a - b), [9, 10]);
  assert.equal((figureSVG(L, null).match(/<text [^>]*font-size="10"/g) ?? []).length, 4);
});

test('only the weights used are embedded: without a title or letters, no bold', async () => {
  const bases = (doc) => doc.context.enumerateIndirectObjects().map(([, o]) => (o instanceof PDFDict && o.get(PDFName.of('FontFile2')) ? o.get(PDFName.of('FontName')).asString() : null)).filter(Boolean);
  assert.deepEqual(bases((await makePDF({ title: '' })).doc), ['/Arimo-Regular']);
  assert.deepEqual(bases((await makePDF()).doc).sort(), ['/Arimo-Bold', '/Arimo-Regular']);
});

test('a character the font lacks is drawn in its kind\'s font, and the text still reads back', async () => {
  // Tinos files stand for Open Sans, without the ⁻ it lacks; Arimo is where a sans serif font's missing ones come from.
  const files = { openSans: FONT_FILES.tinos, arimo: FONT_FILES.arimo };
  const kit = { create(bytes) {
    const font = fontkit.create(bytes), has = font.hasGlyphForCodePoint.bind(font);
    if (font.postscriptName.startsWith('Tinos')) font.hasGlyphForCodePoint = (cp) => cp !== 0x207b && has(cp);
    return font;
  } };
  const { doc } = await makePDF({ font: 'Open Sans' }, 300, files, kit);
  const fonts = doc.getPages()[0].node.Resources().lookup(PDFName.of('Font'), PDFDict);
  const base = (key) => doc.context.lookup(fonts.get(PDFName.of(key.slice(1))), PDFDict).get(PDFName.of('BaseFont')).asString();
  const runs = extractText(doc).map((r) => ({ text: r.text, base: base(r.font) })), at = runs.findIndex((r) => r.text === 'Q (Å');
  assert.deepEqual(runs.slice(at, at + 3), [{ text: 'Q (Å', base: '/Tinos-Regular' }, { text: '⁻', base: '/Arimo-Regular' }, { text: '¹)', base: '/Tinos-Regular' }]);
  assert.ok(runs.filter((r) => r.text !== '⁻').every((r) => r.base.startsWith('/Tinos')), 'the rest is in the font itself');
});

test('no ligatures: their glyphs would not read back as the letters (Gelasio\'s fi, ff, fl)', async () => {
  const asked = [];
  const create = async () => {
    const doc = await PDFDocument.create(), embed = doc.embedFont.bind(doc);
    doc.embedFont = (bytes, options) => { asked.push(options.features); return embed(bytes, options); };
    return doc;
  };
  const L = layoutFigure(spec());
  await figurePDF(L, null, { PDFLib: { ...PDFLib, PDFDocument: { create } }, fontkit }, FONT_FILES);
  assert.equal(asked.length, 2);
  for (const features of asked) assert.deepEqual([features.liga, features.clig, features.dlig], [false, false, false]);
});

test('font files are padded, so that a blank glyph at the end of one can be measured', () => {
  const buffer = Uint8Array.from([1, 2, 3]).buffer;
  for (const src of [buffer, new Uint8Array(buffer)]) assert.deepEqual([...paddedFont(src)], [1, 2, 3, ...Array(16).fill(0)]);
});
