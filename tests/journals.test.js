import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';

import fontkit from '@pdf-lib/fontkit';

import { estimateWidth, FONT_PT, LABEL_PT, LINE_PT, layoutFigure, PT_PER_MM } from '../js/figure.js';
import { PDF_FONTS } from '../js/fonts.js';
import {
  capHeightOf, fontUnjudged, journalById, journalLinePt, journalProblems, JOURNALS, journalsOf, journalTextPt, PARTS, partWidthMm, PUBLISHERS, sizeById, supMinPt,
} from '../js/journals.js';

const require = createRequire(import.meta.url);

test('column widths in mm, as the journals state them', () => {
  const mm = Object.fromEntries(JOURNALS.flatMap((j) => j.sizes.map((s) => [s.id, partWidthMm(s, '1')])));
  assert.deepEqual(mm, {
    'nature-1': 89, 'nature-1.5': 120, 'nature-2': 183, 'ncomms-1': 88, 'ncomms-2': 180,
    'science-1': 57, 'science-2': 121, 'science-3': 184, 'aps-1': 86, 'aps-2': 178,
    'acs-1': 84.582, 'acs-2': 177.8, 'rsc-1': 83, 'rsc-2': 171,
    'elsevier-1': 90, 'elsevier-1.5': 140, 'elsevier-2': 190, 'jpcm-1': 85, 'jpcm-2': 150,
    'iucr-1': 88, 'ammin-1': 80.518, 'ammin-2': 165.1,
  });
});

test('templates and sizes: unique ids, each publisher once, every template found from its sizes', () => {
  const ids = JOURNALS.flatMap((j) => [j.id, ...j.sizes.map((s) => s.id)]);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(new Set(PUBLISHERS).size, PUBLISHERS.length);
  assert.equal(PUBLISHERS.flatMap(journalsOf).length, JOURNALS.length);
  for (const j of JOURNALS) for (const s of j.sizes) assert.equal(sizeById(s.id).journal, j);
  assert.equal(sizeById('custom'), null);
  assert.equal(journalById('none'), null);
});

test('a share of a column: rounded to 0.01 of its unit', () => {
  const w = (id, part) => partWidthMm(sizeById(id).size, part);
  assert.deepEqual(PARTS.map((p) => w('nature-1', p.id)), [89, 44.5, 29.7, 22.3]);
  assert.equal(w('aps-2', '1/2'), 89);
  assert.equal(w('acs-1', '1/2'), Number((1.67 * 25.4).toFixed(4)));
});

test('the PDF fonts: the height of a capital is that of the font files', () => {
  for (const [family, pkg, file] of [['arimo', 'arimo', 'Arimo_400Regular'], ['tinos', 'tinos', 'Tinos_400Regular']]) {
    const font = fontkit.create(readFileSync(require.resolve(`@expo-google-fonts/${pkg}/400Regular/${file}.ttf`)));
    const height = font.glyphForCodePoint('H'.codePointAt(0)).bbox.maxY / font.unitsPerEm;
    assert.ok(Math.abs(height - PDF_FONTS[family].cap) < 1e-3, `${family}: ${height}`);
  }
  // The figure's font counts with the capitals of the font the PDF has for it (tools/check_fonts.mjs checks the others).
  for (const [font, key] of [['Helvetica', 'arimo'], ['Avenir', 'arimo'], ['Times New Roman', 'tinos'], ['Open Sans', 'openSans'], ['Some Font', 'arimo']]) assert.equal(capHeightOf(font), PDF_FONTS[key].cap, font);
});

test('text: the size in pt where a journal gives one; capitals 2 mm high in Physical Review, from the font', () => {
  assert.equal(journalTextPt(journalById('nature'), capHeightOf('Helvetica')), 7);
  // 2 mm = 5.669 pt: over 0.688 (Arimo) 8.24, so 8.5 pt; over 0.6548 (Tinos) 8.66, so 9 pt.
  assert.equal(journalTextPt(journalById('aps'), capHeightOf('Helvetica')), 8.5);
  assert.equal(journalTextPt(journalById('aps'), capHeightOf('Times New Roman')), 9);
  for (const cap of [0.6, 0.65, 0.688, 0.72, 0.75]) assert.ok((journalTextPt(journalById('aps'), cap) * cap) / PT_PER_MM >= 2);
  // A size that is exactly a half point stays it.
  assert.equal(journalTextPt(journalById('aps'), (2 * PT_PER_MM) / 8), 8);
});

/** A figure as the panel makes it when the template is chosen. */
const chosen = (j, font = 'Helvetica', over = {}) => {
  const fontPt = journalTextPt(j, capHeightOf(font));
  return { fontPt, supPt: Math.min(fontPt, Math.max(0.7 * fontPt, supMinPt(j))), cap: capHeightOf(font), lineWidthPt: journalLinePt(j, LINE_PT.initial), dpi: 1200, widthMm: partWidthMm(j.sizes[0], '1'), heightMm: 80, font, ...over };
};

test('a template sets values inside its own rules, superscripts included', () => {
  for (const j of JOURNALS) {
    assert.deepEqual(journalProblems(j, chosen(j)), [], j.id);
    // Arial and Helvetica have taller capitals than Arimo: at Arimo's size they keep to the rules too.
    assert.deepEqual(journalProblems(j, chosen(j, 'Helvetica', { cap: 0.72 })), [], `${j.id}, Helvetica`);
  }
});

test('what is outside a journal’s rules is named, and only that', () => {
  const problems = (id, over) => journalProblems(journalById(id), chosen(journalById(id), over.font ?? 'Helvetica', over));
  assert.deepEqual(problems('nature', { fontPt: 8 }), ['text 8 pt (at most 7 pt)']);
  assert.deepEqual(problems('nature', { fontPt: 4.5 }), ['text 4.5 pt (at least 5 pt)']);
  assert.deepEqual(problems('nature', { supPt: 4.9 }), ['superscripts 4.9 pt (at least 5 pt)']);
  assert.deepEqual(problems('nature', { supPt: null }), []);
  assert.deepEqual(problems('nature', { lineWidthPt: 1.2 }), ['lines 1.2 pt (at most 1 pt)']);
  assert.deepEqual(problems('nature', { heightMm: 183 }), ['18.3 cm tall (at most 17 cm)']);
  assert.deepEqual(problems('nature', { heightMm: 170 }), []);
  // 7 pt Arimo has capitals 1.70 mm high.
  assert.deepEqual(problems('aps', { fontPt: 7 }), ['capitals 1.7 mm high (at least 2 mm)']);
  assert.deepEqual(problems('aps', { lineWidthPt: 0.45, dpi: 300 }), ['lines 0.45 pt (at least 0.5 pt)', '300 dpi (at least 600)']);
  assert.deepEqual(problems('iucr', { fontPt: 13 }), ['capitals 3.16 mm high (at most 3 mm)']);
  assert.deepEqual(problems('ncomms', { widthMm: 190 }), ['19 cm wide (at most 18 cm)']);
  assert.deepEqual(problems('ammin', { lineWidthPt: 0.5 }), ['lines 0.5 pt (thicker than 0.5 pt)']);
  for (const font of ['Times New Roman', 'Georgia', 'Palatino', 'IBM Plex Serif', 'IBM Plex Mono']) for (const id of ['ncomms', 'ammin']) assert.deepEqual(problems(id, { font }), ['the font (sans serif)'], `${id} ${font}`);
  for (const font of ['Open Sans', 'Avenir', 'DejaVu Sans', 'Menlo']) for (const id of ['ncomms', 'ammin']) assert.deepEqual(problems(id, { font }), [], `${id} ${font}`);
  for (const font of ['Open Sans', 'Avenir', 'Some Font']) assert.deepEqual(problems('jpcm', { font }), ['the font (Times, Helvetica, Courier or Symbol)'], font);
  for (const font of ['Helvetica', 'Arial', 'Times New Roman', 'Courier']) assert.deepEqual(problems('jpcm', { font }), [], font);
  // A font not known here is not judged where the rule is a kind of typeface: the panel says so.
  assert.deepEqual(problems('ammin', { font: 'Some Font' }), []);
  assert.deepEqual(['Some Font', 'Open Sans', 'Georgia'].map((font) => fontUnjudged(journalById('ammin'), font)), [true, false, false]);
  assert.equal(fontUnjudged(journalById('nature'), 'Some Font'), false);
  assert.deepEqual(problems('elsevier', { supPt: 4.9 }), ['superscripts 4.9 pt (at least 6 pt)']);
  // Science gives no rule for lines, resolution or height.
  assert.deepEqual(problems('science', { lineWidthPt: 0.1, dpi: 72, heightMm: 240 }), []);
});

test('two text sizes: the smaller is held to the least, the larger to the greatest', () => {
  const problems = (id, fontPt, labelPt) => journalProblems(journalById(id), chosen(journalById(id), 'Helvetica', { fontPt, labelPt, supPt: null }));
  assert.deepEqual(problems('nature', 7, 8), ['text 8 pt (at most 7 pt)']);
  assert.deepEqual(problems('nature', 4, 7), ['text 4 pt (at least 5 pt)']);
  assert.deepEqual(problems('nature', 4, 8), ['text 4 pt (at least 5 pt)', 'text 8 pt (at most 7 pt)']);
  assert.deepEqual(problems('aps', 7, 10), ['capitals 1.7 mm high (at least 2 mm)']);
  assert.deepEqual(problems('aps', 10, 7), ['capitals 1.7 mm high (at least 2 mm)']);
  // The default style, 9 and 10 pt: over the limit at Nature's journals, inside the rules of the others.
  const over = JOURNALS.filter((j) => problems(j.id, FONT_PT.initial, LABEL_PT.initial).length).map((j) => j.id);
  assert.deepEqual(over, ['nature', 'ncomms']);
});

test('lines: the width given where the rule allows it, else the nearest allowed', () => {
  assert.equal(journalLinePt(journalById('science'), 0.3), 0.3);
  assert.equal(journalLinePt(journalById('aps'), 0.3), 0.5);
  assert.equal(journalLinePt(journalById('nature'), 1.5), 1);
  assert.equal(journalLinePt(journalById('ammin'), 0.5), 0.6);
  assert.equal(journalLinePt(journalById('ammin'), 0.8), 0.8);
});

test('superscripts keep to the journal’s smallest character in the layout, and not above the text', () => {
  const LUT = Uint8Array.from({ length: 768 }, (_, i) => Math.floor(i / 3));
  const layout = (over) => layoutFigure({
    widthMm: 89, heightMm: null, font: 'Helvetica', background: 'white', title: '', colorbarLabel: 'I', colorbarPosition: 'right',
    plot: { lx: 1, ly: 1, cos: 0, equal: true, u: [-10, 10], v: [-10, 10] }, xLabel: 'H', yLabel: 'K',
    bars: [{ scale: { scale: 'log', min: 1e-5, max: 5e6, soft: 1 }, lut: LUT, letter: '' }], ...over,
  }, estimateWidth);
  assert.equal(layout({ fontPt: 7, supMinPt: supMinPt(journalById('nature')) }).supPt, 5);
  assert.equal(layout({ fontPt: 7, supMinPt: supMinPt(journalById('elsevier')) }).supPt, 6);
  assert.equal(layout({ fontPt: 8, supMinPt: supMinPt(journalById('ammin')) }).supPt, 8);
  assert.equal(layout({ fontPt: 4, supMinPt: supMinPt(null) }).supPt, 4);
  assert.ok(Math.abs(layout({ fontPt: 10, supMinPt: 5 }).supPt - 7) < 1e-9);
  // Without any in the figure there is no size to check.
  assert.equal(layout({ fontPt: 7, supMinPt: 5, bars: [{ scale: { scale: 'linear', min: 0, max: 100, soft: 1 }, lut: LUT, letter: '' }] }).supPt, null);
});
