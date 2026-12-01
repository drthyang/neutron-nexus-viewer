import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import test from 'node:test';

import { DEFAULT_FONT, FONT_GROUPS, fontCss, fontName, fontSerif, isListed, pdfFallback, pdfFont, PDF_FONTS, pdfMatch } from '../js/fonts.js';

const require = createRequire(import.meta.url);
const LISTED = FONT_GROUPS.flatMap((g) => g.fonts);

test('the fonts offered are MOTIF\'s, in its groups and order', () => {
  // Copied from MOTIF's src/ui/App.tsx (FONT_GROUPS) at f41d8e4.
  assert.deepEqual(FONT_GROUPS, [
    { label: 'macOS', fonts: ['Avenir', 'Avenir Next', 'Helvetica Neue', 'Helvetica', 'Arial', 'Gill Sans', 'Futura', 'Optima', 'Verdana', 'Times New Roman', 'Georgia', 'Palatino', 'Menlo'] },
    { label: 'Google Fonts (free)', fonts: ['Open Sans', 'Roboto', 'Lato', 'Source Sans 3', 'Noto Sans', 'Inter', 'Montserrat'] },
    { label: 'IBM Plex (free)', fonts: ['IBM Plex Sans', 'IBM Plex Sans Condensed', 'IBM Plex Serif', 'IBM Plex Mono'] },
    { label: 'DejaVu (free)', fonts: ['DejaVu Sans', 'DejaVu Sans Condensed'] },
  ]);
  assert.equal(new Set(LISTED).size, 26);
  assert.ok(isListed(DEFAULT_FONT) && !isListed('Some Font'));
});

test('a font\'s name: only letters, digits, spaces and hyphens; a known font\'s own capitals; never empty', () => {
  assert.equal(fontName(`x"'><svg onload=alert(1)>; y`), 'xsvg onloadalert1 y');
  assert.equal(fontName('  open   sans '), 'Open Sans');
  assert.equal(fontName('HELVETICA'), 'Helvetica');
  assert.equal(fontName('My-Font 2'), 'My-Font 2');
  for (const empty of ['', '  ', '"', null, undefined]) assert.equal(fontName(empty), DEFAULT_FONT);
  for (const f of LISTED) assert.equal(fontName(f), f);
});

test('the CSS list: the font first, then fonts of its kind; nothing typed leaves its quotes', () => {
  const first = (css) => css.split(',')[0].replaceAll('"', '');
  for (const f of LISTED) assert.equal(first(fontCss(f)), f);
  for (const f of ['Times New Roman', 'Georgia', 'Palatino', 'IBM Plex Serif']) assert.match(fontCss(f), /, serif$/);
  for (const f of ['Menlo', 'IBM Plex Mono']) assert.match(fontCss(f), /, monospace$/);
  for (const f of ['Helvetica', 'Open Sans', 'Some Font']) assert.match(fontCss(f), /, sans-serif$/);
  // It stands between single quotes in the SVG.
  for (const f of [...LISTED, `a' b" onload="x`]) assert.doesNotMatch(fontCss(f), /'|<|>|&/);
  assert.equal(fontCss(`a' b" onload="x`).split(',')[0], '"a b onloadx"');
});

test('the PDF: a free font is itself; every font has one, and another for the characters it lacks', () => {
  const free = FONT_GROUPS.slice(1).flatMap((g) => g.fonts);
  assert.equal(free.length, 13);
  for (const f of free) { assert.equal(PDF_FONTS[pdfFont(f)].name, f); assert.equal(pdfMatch(f), 'itself', f); }
  for (const f of FONT_GROUPS[0].fonts) assert.notEqual(pdfMatch(f), 'itself', f);
  assert.deepEqual(FONT_GROUPS[0].fonts.filter((f) => pdfMatch(f) === 'same'), ['Helvetica', 'Arial', 'Times New Roman', 'Georgia', 'Menlo']);
  for (const f of [...LISTED, 'Some Font']) assert.ok(PDF_FONTS[pdfFont(f)] && PDF_FONTS[pdfFallback(f)], f);
  assert.deepEqual(['Open Sans', 'IBM Plex Serif', 'IBM Plex Mono', 'Some Font'].map(pdfFallback), ['arimo', 'tinos', 'dejavuMono', 'arimo']);
  assert.deepEqual(['Some Font', 'Helvetica', 'Georgia', 'Menlo'].map(fontSerif), [null, false, true, false]);
});

test('the PDF fonts\' files: fixed versions and hashes; those in node_modules are the files named', () => {
  for (const f of Object.values(PDF_FONTS)) {
    assert.ok(f.cap > 0.6 && f.cap < 0.8 && f.wide >= 1, f.name);
    for (const w of ['regular', 'bold']) {
      assert.match(f[w].url, /^https:\/\/cdn\.jsdelivr\.net\/npm\/(@expo-google-fonts\/)?[a-z0-9-]+@\d+\.\d+\.\d+\/\S+\.ttf$/);
      assert.match(f[w].sri, /^sha384-[A-Za-z0-9+/]{64}$/);
    }
  }
  const { dependencies } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url)));
  for (const key of ['arimo', 'tinos']) for (const w of ['regular', 'bold']) {
    const [, pkg, version, file] = PDF_FONTS[key][w].url.match(/npm\/(@expo-google-fonts\/[a-z]+)@([\d.]+)\/(.+)$/);
    assert.equal(dependencies[pkg], version);
    assert.equal(`sha384-${createHash('sha384').update(readFileSync(require.resolve(`${pkg}/${file}`))).digest('base64')}`, PDF_FONTS[key][w].sri);
  }
});
