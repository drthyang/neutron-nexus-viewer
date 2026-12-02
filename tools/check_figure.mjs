// Browser check of the Production tab: opens the example, opens the HK slice in
// the tab from its Figure button, sets the region to H, K −10 to 10, and for each
// color scale (asinh, linear, log) checks the exported SVG: the region exactly as
// typed, the colorbar ends at the view's vmin and vmax, the page width in mm, the
// default style (9 pt tick labels, 10 pt titles, 0.5 pt lines, ticks in on the bottom,
// top and left), and a raster of the plot area's size × 1200 dpi.
// Then the PNG (1200 dpi, the page's size in pixels), the PDF (its page size in
// pt and its embedded fonts; pdf-lib and the fonts come from jsDelivr) and the
// colorbar on top and hidden. Then the journals: what choosing one sets (its width, text size,
// lines and dpi), the rules it checks, shares of a column, and a label cut off on a
// small panel; the fonts (MOTIF's list, one typed, one not installed, each file's font);
// the ticks' direction and edges, and the Default style button; the same scale in every
// slice, measured on the saved files. On a phone: the settings under the preview, nothing wider
// than the screen, the iOS pixel limit, and the two example datasets compared,
// each with its own colorbar. It writes the exports and screenshots to OUT_DIR.
//
//   python3 -m http.server 8000 &
//   node tools/check_figure.mjs http://localhost:8000/ OUT_DIR [chromium|webkit|firefox]
//
// It needs Playwright (not a dependency of this repository): `npm i --no-save playwright`
// and `npx playwright install`, or PLAYWRIGHT pointing at an installed playwright(-core) package.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const [base = 'http://localhost:8000/', out = 'figure-check', engine = 'chromium'] = process.argv.slice(2);
const require = createRequire(import.meta.url);
const pw = require(process.env.PLAYWRIGHT ?? 'playwright');
mkdirSync(out, { recursive: true });

const browser = await pw[engine].launch();
const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failures.push(what);
};
const PT_PER_MM = 72 / 25.4;

const filesReady = (page) => page.waitForFunction(() => !document.getElementById('pr-svg').disabled && !document.getElementById('pr-png').disabled, null, { timeout: 120000 });
/** The name the page gave the last file saved. */
let savedAs = '';
async function save(page, id, file) {
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click(id)]);
  savedAs = dl.suggestedFilename();
  await dl.saveAs(join(out, file));
  return readFileSync(join(out, file));
}
const pngInfo = (png) => {
  const at = png.indexOf('pHYs');
  return { width: png.readUInt32BE(16), height: png.readUInt32BE(20), dpi: at > 0 ? Math.round(png.readUInt32BE(at + 4) * 0.0254) : null };
};
const ends = (svg) => [...svg.matchAll(/class="cbar-end" data-value="([^"]+)"/g)].map((m) => Number(m[1]));
const svgAttr = (svg, name) => svg.match(new RegExp(`<svg [^>]*\\s${name}="([^"]+)"`))?.[1];
const raster = (svg) => {
  const m = svg.match(/<image id="slice-raster" x="[^"]+" y="[^"]+" width="([^"]+)" height="([^"]+)"[^>]*data-px-width="(\d+)" data-px-height="(\d+)" data-dpi="(\d+)"/);
  return m && { w: Number(m[1]), h: Number(m[2]), pw: Number(m[3]), ph: Number(m[4]), dpi: Number(m[5]) };
};
async function setRegion(page, u, v) {
  for (const [id, x] of [['#pr-u0', u[0]], ['#pr-u1', u[1]], ['#pr-v0', v[0]], ['#pr-v1', v[1]]]) await page.fill(id, String(x));
}

try {
  // ---- Desktop: one dataset, each color scale ----
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.5, acceptDownloads: true });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${base}?url=examples/demo_300K.nxs&sym=6/mmm&mask=1`);
  await page.waitForFunction(() => document.querySelectorAll('.view .icon-btn.figure').length === 3, null, { timeout: 60000 });
  await page.waitForTimeout(1500);
  await page.locator('.view').first().locator('.icon-btn.figure').click();
  await page.waitForSelector('#production', { state: 'visible' });
  check(await page.evaluate(() => document.querySelector('#pr-slice .on')?.dataset.value === 'hk' && getComputedStyle(document.getElementById('workspace')).display === 'none'),
    'the Figure button opens the Production tab on its slice (HK), the views hidden');
  await filesReady(page);
  const defaults = await page.evaluate(() => ['pr-font', 'pr-label-pt', 'pr-line', 'pr-dpi', 'pr-publisher', 'pr-width', 'pr-family'].map((id) => document.getElementById(id).value));
  check(JSON.stringify(defaults) === JSON.stringify(['9', '10', '0.5', '1200', 'none', '8.9', 'Helvetica']), `defaults ${defaults.join(', ')}: 9 and 10 pt, 0.5 pt, 1200 dpi, no journal, 8.9 cm, Helvetica`);

  await setRegion(page, [-10, 10], [-10, 10]);
  for (const scale of ['asinh', 'linear', 'log']) {
    await page.click(`#scale button[data-value="${scale}"]`);
    await page.waitForTimeout(600);
    await filesReady(page);
    const vmin = Number(await page.inputValue('#vmin')), vmax = Number(await page.inputValue('#vmax'));
    const svg = (await save(page, '#pr-svg', `hk_H-10to10_${scale}.svg`)).toString('utf8');
    check(/<g id="plot" data-region-u="-10 10" data-region-v="-10 10">/.test(svg), `${scale}: the region is H −10 to 10, K −10 to 10, as typed`);
    check(JSON.stringify(ends(svg)) === JSON.stringify([vmin, vmax]), `${scale}: colorbar ends ${ends(svg)} = view vmin/vmax ${vmin}, ${vmax}`);
    check(svg.includes(`data-scale="${scale}"`) && svg.includes('<g id="colorbar" data-position="right">'), `${scale}: the colorbar is on the ${scale} scale, right of the plot`);
    check(svgAttr(svg, 'width') === '89mm', `${scale}: SVG width ${svgAttr(svg, 'width')}`);
    check(svgAttr(svg, 'font-size') === '9' && (svg.match(/<text [^>]*font-size="10"/g) ?? []).length === 3 && /<polygon class="frame" [^>]*stroke-width="0.5"/.test(svg), `${scale}: 9 pt tick labels, the 3 titles 10 pt, 0.5 pt frame`);
    const r = raster(svg);
    // To the nearest pixel, within the rounding of the SVG's lengths (0.0005 pt).
    const nearest = (px, pt) => Math.abs(px - (pt / 72) * 1200) <= 0.5 + (0.0005 / 72) * 1200 + 1e-6;
    check(r && r.dpi === 1200 && nearest(r.pw, r.w) && nearest(r.ph, r.h),
      `${scale}: raster ${r?.pw} × ${r?.ph} px = plot area ${r && (r.w / PT_PER_MM).toFixed(1)} × ${r && (r.h / PT_PER_MM).toFixed(1)} mm × ${r?.dpi} dpi`);
  }
  await page.click('#scale button[data-value="asinh"]');
  await page.waitForTimeout(600);
  await filesReady(page);
  const svg = (await save(page, '#pr-svg', 'hk_H-10to10_1200dpi.svg')).toString('utf8');
  const heightMm = Number(svgAttr(svg, 'height').replace('mm', ''));
  check(savedAs === 'demo_300K_HK_L0_H-10to10_K-10to10_figure.svg', `the file's name has the dataset, plane, cut and region: ${savedAs}`);
  const png = await save(page, '#pr-png', 'hk_H-10to10_1200dpi.png'), info = pngInfo(png);
  check(info.dpi === 1200 && info.width === Math.round((89 / 25.4) * 1200) && Math.abs(info.height - (heightMm / 25.4) * 1200) <= 1,
    `PNG ${info.width} × ${info.height} px at ${info.dpi} dpi (89 × ${heightMm} mm)`);

  // The PDF: its tools load on the first Prepare PDF; Save PDF then downloads it.
  await page.click('#pr-pdf');
  await page.waitForFunction(() => document.getElementById('pr-pdf').textContent === 'Save PDF' && !document.getElementById('pr-pdf').disabled, null, { timeout: 120000 });
  const pdf = await save(page, '#pr-pdf', 'hk_H-10to10_1200dpi.pdf'), text = pdf.toString('latin1');
  const box = text.match(/\/MediaBox \[\s*0 0 ([\d.]+) ([\d.]+)\s*\]/);
  check(text.startsWith('%PDF-') && box && Math.abs(Number(box[1]) - 89 * PT_PER_MM) < 0.01 && Math.abs(Number(box[2]) - heightMm * PT_PER_MM) < 0.05,
    `PDF page ${box && (Number(box[1]) / PT_PER_MM).toFixed(2)} × ${box && (Number(box[2]) / PT_PER_MM).toFixed(2)} mm`);
  check(/\/FontFile2/.test(text) && /\/BaseFont \/Arimo-Regular/.test(text) && /\/Interpolate false/.test(text), 'PDF: Arimo embedded (FontFile2), the slice not interpolated');

  // The colorbar on top.
  await page.click('#pr-cbar-pos button[data-value="top"]');
  await filesReady(page);
  const top = (await save(page, '#pr-svg', 'hk_H-10to10_colorbar_top.svg')).toString('utf8');
  check(top.includes('<g id="colorbar" data-position="top">') && JSON.stringify(ends(top)) === JSON.stringify(ends(svg)), 'colorbar on top, the same range');
  // Hidden: no colorbar in the SVG, the plot larger, its settings away; shown again it is where it was, with its label.
  const plotW = (s) => raster(s)?.w, cbarFields = () => page.evaluate(() => ['pr-cbar-pos', 'pr-cbar-label'].map((id) => getComputedStyle(document.getElementById(id)).display !== 'none' && document.getElementById(id).getClientRects().length > 0));
  const label = await page.inputValue('#pr-cbar-label');
  await page.click('label.switch:has(#pr-cbar-on)');
  await filesReady(page);
  const off = (await save(page, '#pr-svg', 'hk_H-10to10_colorbar_hidden.svg')).toString('utf8');
  check(!/colorbar|cbar|cmap-/.test(off) && svgAttr(off, 'width') === '89mm' && plotW(off) > plotW(svg), `colorbar hidden: none in the SVG, plot ${(plotW(svg) / PT_PER_MM).toFixed(1)} → ${(plotW(off) / PT_PER_MM).toFixed(1)} mm wide on the same 89 mm page`);
  check(JSON.stringify(await cbarFields()) === '[false,false]', 'colorbar hidden: no position or label to set');
  await page.screenshot({ path: join(out, `desktop_colorbar_hidden_${engine}.png`) });
  await page.click('label.switch:has(#pr-cbar-on)');
  await filesReady(page);
  const again = (await save(page, '#pr-svg', 'hk_H-10to10_colorbar_again.svg')).toString('utf8');
  check(again === top && JSON.stringify(await cbarFields()) === '[true,true]' && (await page.inputValue('#pr-cbar-label')) === label, 'colorbar shown again: the same file as before, position and label kept');
  await page.click('#pr-cbar-pos button[data-value="right"]');
  await filesReady(page);
  await page.screenshot({ path: join(out, `desktop_production_${engine}.png`) });

  // ---- Journals: what choosing one sets, and the rules it checks ----
  const panel = () => page.evaluate(() => {
    const v = (id) => document.getElementById(id).value, note = (id) => (document.getElementById(id).hidden ? '' : document.getElementById(id).textContent);
    return { width: Number(v('pr-width')), font: Number(v('pr-font')), titles: Number(v('pr-label-pt')), line: Number(v('pr-line')), dpi: v('pr-dpi'), column: v('pr-column'), part: v('pr-part'), rules: note('pr-journal-note'), bad: note('pr-rule-note') };
  });
  const choose = async (id, value) => { await page.selectOption(id, value); await page.waitForTimeout(250); return panel(); };
  const type = async (id, value) => { await page.fill(id, String(value)); await page.waitForTimeout(250); return panel(); };
  await page.selectOption('#pr-dpi', '300');
  let p = await choose('#pr-publisher', 'Springer Nature');
  check(p.width === 8.9 && p.font === 7 && p.titles === 7 && p.line === 0.5 && p.column === 'nature-1' && p.part === '1' && !p.bad, `Nature: ${p.width} cm, all text ${p.font} and ${p.titles} pt, lines ${p.line} pt, nothing outside the rules`);
  await page.click('#pr-style');
  await page.waitForTimeout(250);
  p = await panel();
  check(p.font === 9 && p.titles === 10 && p.column === 'nature-1' && /text 10 pt \(at most 7 pt\)/.test(p.bad), `Default style keeps Nature, 9 and 10 pt, and what is over its limit is named: ${p.bad}`);
  p = await choose('#pr-publisher', 'American Physical Society');
  check(p.font === 8.5 && p.titles === 8.5, `Physical Review sets all the text: ${p.font} and ${p.titles} pt`);
  check(p.width === 8.6 && p.font === 8.5 && p.line === 0.5 && p.dpi === '600' && p.column === 'aps-1' && !p.bad, `Physical Review: ${p.width} cm, ${p.font} pt, ${p.line} pt lines, 300 dpi raised to ${p.dpi}, nothing outside the rules (${p.bad || 'none named'})`);
  check(/at least 2 mm/.test(p.rules), 'Physical Review: its rules are written under the choice');
  await filesReady(page);
  const aps = (await save(page, '#pr-svg', 'hk_aps_1column.svg')).toString('utf8');
  check(svgAttr(aps, 'width') === '86mm' && svgAttr(aps, 'font-size') === '8.5', `Physical Review: SVG ${svgAttr(aps, 'width')}, ${svgAttr(aps, 'font-size')} pt`);
  // Measured on the page's own text, independently of the panel's numbers: the capital H of the axis title.
  const capMm = await page.evaluate((svg) => {
    const root = new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement, c = document.createElement('canvas').getContext('2d');
    c.font = `${100 * Number(root.getAttribute('font-size'))}px ${root.getAttribute('font-family')}`;
    return (c.measureText('H').actualBoundingBoxAscent / 100) * (25.4 / 72);
  }, aps);
  check(capMm >= 2 && capMm < 2.3, `Physical Review: capitals ${capMm.toFixed(2)} mm high in the SVG's font`);
  p = await choose('#pr-family', 'Times New Roman');
  check(p.font === 9 && !p.bad, `Physical Review in Times: ${p.font} pt`);
  p = await choose('#pr-family', 'Helvetica');
  check(p.font === 8.5, `back in Helvetica: ${p.font} pt`);
  p = await type('#pr-font', 7);
  check(/capitals 1\.7 mm high \(at least 2 mm\)/.test(p.bad), `7 pt is named: ${p.bad}`);
  p = await choose('#pr-dpi', '300');
  check(/300 dpi \(at least 600\)/.test(p.bad), `300 dpi is named: ${p.bad}`);
  await choose('#pr-dpi', '1200');
  p = await choose('#pr-column', 'aps-2');
  p = await choose('#pr-part', '1/2');
  check(p.width === 8.9 && p.font === 8.5 && !p.bad, `half of 2 columns: ${p.width} cm, the text still ${p.font} pt`);
  p = await type('#pr-width', 10);
  check(p.column === 'custom' && /at least 2 mm/.test(p.rules), 'a typed width keeps the journal and its rules');
  p = await type('#pr-width', 17.8);
  check(p.column === 'aps-2' && p.part === '1', 'typing a column width of the journal is that column');
  p = await choose('#pr-publisher', 'Mineralogical Society of America');
  check(p.font === 8 && p.line === 0.6 && !p.bad, `American Mineralogist: ${p.font} pt, lines ${p.line} pt (thicker than 0.5 pt)`);
  p = await choose('#pr-publisher', 'Springer Nature');
  check(p.width === 8.9 && p.font === 7 && p.line === 0.5 && !p.bad, `Nature again: ${p.width} cm, ${p.font} pt, the default ${p.line} pt lines back`);
  await page.locator('label:has(#pr-auto-h)').click();
  p = await type('#pr-height', 18);
  check(/18 cm tall \(at most 17 cm\)/.test(p.bad), `a height over the journal's is named: ${p.bad}`);
  await page.locator('label:has(#pr-auto-h)').click();
  p = await choose('#pr-part', '1/2');
  check(!p.bad, `half a column: every label on the page (${p.bad || 'none cut off'})`);
  p = await type('#pr-cbar-label', 'Normalised scattering intensity (arb. units)');
  check(/Cut off at the page's edge: “Normalised/.test(p.bad), `a label too long for a small panel is named: ${p.bad}`);
  check(await page.evaluate(() => [...document.getElementById('pr-part').options].filter((o) => o.disabled).map((o) => o.value).join()) === '1/3,1/4', 'shares too narrow for a figure are not offered (1/3 and 1/4 of 89 mm)');
  p = await type('#pr-cbar-label', 'I');
  check(!p.bad, 'with a short label it fits');
  await page.screenshot({ path: join(out, `desktop_journal_${engine}.png`) });
  // The default style is inside the rules of Physical Review.
  await choose('#pr-publisher', 'American Physical Society');
  await choose('#pr-part', '1');
  await page.click('#pr-style');
  await page.waitForTimeout(250);
  p = await panel();
  check(p.font === 9 && p.titles === 10 && !p.bad, `Physical Review in the default style: ${p.font} and ${p.titles} pt, nothing outside the rules`);
  p = await choose('#pr-publisher', 'Springer Nature');
  await type('#pr-cbar-label', 'Intensity (arb. units)');
  await choose('#pr-part', '1');
  p = await choose('#pr-publisher', 'none');
  check(/No journal's rules/.test(p.rules) && p.font === 9 && p.titles === 10 && p.line === 0.5 && !p.bad && await page.evaluate(() => ['pr-journal', 'pr-column', 'pr-part'].every((id) => document.getElementById(id).closest('label').hidden)), 'None: no widths, no rules, the default style');

  // ---- The fonts ----
  const families = await page.evaluate(() => [...document.querySelectorAll('#pr-family optgroup')].map((g) => [g.label, [...g.children].map((o) => o.value)]));
  check(families.map((g) => g[0]).join() === 'macOS,Google Fonts (free),IBM Plex (free),DejaVu (free)' && families.flatMap((g) => g[1]).length === 26, `fonts: ${families.map((g) => `${g[0]} ${g[1].length}`).join(', ')}`);
  const fontNote = () => page.evaluate(() => document.getElementById('pr-font-note').textContent);
  const inHelvetica = { name: 'Helvetica', ...await page.evaluate(() => ({ h: document.getElementById('pr-height').value })) };
  for (const [font, pattern] of [['Open Sans', /The PDF embeds Open Sans\./], ['Georgia', /set in Gelasio, which has the same letter widths/], ['Futura', /set in Arimo instead: a page cannot embed Futura/]]) {
    await choose('#pr-family', font);
    await filesReady(page);
    const text = (await save(page, '#pr-svg', `font_${font.replace(' ', '_')}.svg`)).toString('utf8');
    check(svgAttr(text, 'font-family') === undefined && text.includes(`font-family='"${font}", `), `${font}: the SVG asks for it first`);
    check(pattern.test(await fontNote()), `${font}: ${await fontNote()}`);
  }
  // A PDF in a free font is in that font, and the ⁻ that Open Sans lacks is there.
  await choose('#pr-family', 'Open Sans');
  await page.waitForFunction(() => document.getElementById('pr-pdf').textContent === 'Save PDF' && !document.getElementById('pr-pdf').disabled, null, { timeout: 120000 });
  const openSans = (await save(page, '#pr-pdf', 'font_Open_Sans.pdf')).toString('latin1');
  check(/\/BaseFont \/OpenSans-Regular/.test(openSans) && !/\/BaseFont \/Arimo/.test(openSans), 'Open Sans: the PDF embeds it, and nothing else when it has every character');
  await type('#pr-cbar-label', 'Q (Å⁻¹)');
  await page.waitForTimeout(800);
  await page.waitForFunction(() => document.getElementById('pr-pdf').textContent === 'Save PDF' && !document.getElementById('pr-pdf').disabled, null, { timeout: 120000 });
  check(/\/BaseFont \/Arimo-Regular/.test((await save(page, '#pr-pdf', 'font_Open_Sans_superscript_minus.pdf')).toString('latin1')), 'Open Sans: the ⁻ of Å⁻¹ comes from Arimo');
  await type('#pr-cbar-label', 'Intensity (arb. units)');
  // Another font by name; one that is not on this computer says so; nothing typed gets into the file but a name.
  await choose('#pr-family', 'other');
  await type('#pr-font-name', 'No Such Font 1" onload="x');
  await filesReady(page);
  const typed = (await save(page, '#pr-svg', 'font_typed.svg')).toString('utf8');
  check(typed.includes(`font-family='"No Such Font 1 onloadx", Helvetica`) && /“No Such Font 1 onloadx” is not installed here/.test(await fontNote()), `typed: ${await fontNote()}`);
  await type('#pr-font-name', 'courier new');
  check(/a page cannot embed Courier New/.test(await fontNote()), 'a known font typed in lower case is that font');
  p = await choose('#pr-family', 'Helvetica');
  check(await page.evaluate(() => document.getElementById('pr-font-name').closest('label').hidden) && (await page.inputValue('#pr-height')) === inHelvetica.h, 'Helvetica again: the name field is away, the figure as tall as before');

  // ---- Ticks ----
  const tickPath = async (file) => { await filesReady(page); return (await save(page, '#pr-svg', file)).toString('utf8').match(/<path class="ticks" d="([^"]*)"/)?.[1].match(/M/g)?.length ?? 0; };
  const inwardAxes = (await save(page, '#pr-svg', 'ticks_plain.svg')).toString('utf8').match(/<g id="axes"[\s\S]*?<path class="ticks"[^>]*>/)?.[0] ?? '';
  check(/<path class="ticks"/.test(inwardAxes) && (inwardAxes.match(/<path /g) ?? []).length === 1 && !/opacity|#ffffff/i.test(inwardAxes), 'ticks in: plain black lines, nothing drawn under them');
  const three = await tickPath('ticks_in.svg');
  await page.click('#pr-tick-sides button[data-value="right"]');
  const four = await tickPath('ticks_in_right.svg');
  for (const side of ['top', 'right']) await page.click(`#pr-tick-sides button[data-value="${side}"]`);
  const two = await tickPath('ticks_in_two.svg');
  check(three > two && four > three && four === 2 * two, `ticks on the bottom, top and left: ${three}; with the right too: ${four}; on the bottom and left: ${two}`);
  await page.click('#pr-tick-dir button[data-value="out"]');
  await filesReady(page);
  const outward = (await save(page, '#pr-svg', 'ticks_out.svg')).toString('utf8');
  check(/<path class="ticks"/.test(outward), 'ticks out');
  check(await page.evaluate(() => !document.getElementById('pr-style').disabled), 'a style of its own can be reset');
  await page.click('#pr-style');
  check(await tickPath('ticks_default.svg') === three && await page.evaluate(() => document.getElementById('pr-style').disabled), 'Default style: the ticks as before, and the button is off');
  // Kept for the session, and a session from before the templates is read.
  p = await choose('#pr-publisher', 'IUCr');
  const reopened = async (stored) => {
    if (stored) await page.evaluate((s) => sessionStorage.setItem('nxv-production', JSON.stringify(s)), stored);
    const other = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await other.addInitScript((s) => { if (!sessionStorage.getItem('nxv-production')) sessionStorage.setItem('nxv-production', s); }, await page.evaluate(() => sessionStorage.getItem('nxv-production')));
    await other.goto(`${base}?url=examples/demo_300K.nxs`);
    await other.waitForFunction(() => document.querySelectorAll('.view .icon-btn.figure').length === 3, null, { timeout: 60000 });
    await other.waitForTimeout(800);
    await other.locator('.view').first().locator('.icon-btn.figure').click();
    await other.waitForTimeout(500);
    const got = await other.evaluate(() => ['pr-publisher', 'pr-journal', 'pr-column'].map((id) => document.getElementById(id).value).join(' / '));
    await other.close();
    return got;
  };
  check(await reopened() === 'IUCr / iucr / iucr-1', 'the journal is kept for the session');
  check(await reopened({ journal: 'science-2', widthMm: 121 }) === 'AAAS / science / science-2', 'a session that kept a column as its journal opens on that column');
  check((await reopened({ journal: 'custom', widthMm: 100 })).startsWith('none'), 'a session with a custom width opens without a journal');

  // ---- The same scale in every slice ----
  // Measured on the saved files, from the frame's corners: the length of a unit of each axis, in mm.
  const unitMm = (svg) => {
    const c = svg.match(/<polygon class="frame" points="([^"]+)"/)[1].split(' ').map((t) => t.split(',').map(Number));
    const [, u0, u1, v0, v1] = svg.match(/data-region-u="(\S+) (\S+)" data-region-v="(\S+) (\S+)"/).map(Number);
    const mm = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) / PT_PER_MM;
    return { u: mm(c[0], c[1]) / (u1 - u0), v: mm(c[1], c[2]) / (v1 - v0) };
  };
  const slices = async (name) => {
    const got = {};
    for (const key of ['hk', 'hl', 'kl']) {
      await page.click(`#pr-slice button[data-value="${key}"]`);
      await page.waitForTimeout(250);
      await filesReady(page);
      const svg = (await save(page, '#pr-svg', `scale_${name}_${key}.svg`)).toString('utf8');
      got[key] = { ...unitMm(svg), width: svgAttr(svg, 'width'), desc: svg.match(/<desc>([^<]*)/)[1], zoom: await page.textContent('#pr-zoom-pct'), note: await page.textContent('#pr-scale-note') };
    }
    return got;
  };
  const mm3 = (x) => x.toFixed(3), same = (a, b) => Math.abs(a / b - 1) < 1e-4;
  await page.click('#pr-slice button[data-value="hk"]');
  await page.click('#pr-region-view');
  await choose('#pr-publisher', 'none');
  check(!(await page.isChecked('#pr-match')), 'the same scale in every slice is off by default');
  const own = await slices('own');
  check(Math.abs(own.kl.u / own.hk.v - 1.5) < 0.02, `off: K ${mm3(own.hk.v)} mm per r.l.u. in H–K, ${mm3(own.kl.u)} in K–L (1.5 times, as the hexagonal H–K is 1.5 times as wide)`);
  await page.click('label.switch:has(#pr-match)');
  const one = await slices('matched');
  check(same(one.hk.v, one.kl.u) && same(one.hk.u, one.hl.u) && same(one.hl.v, one.kl.v), `on: K ${mm3(one.hk.v)} and ${mm3(one.kl.u)} mm in H–K and K–L, H ${mm3(one.hk.u)} and ${mm3(one.hl.u)} in H–K and H–L, L ${mm3(one.hl.v)} and ${mm3(one.kl.v)} in H–L and K–L`);
  check(same(one.hk.u, own.hk.u) && new Set(Object.values(one).map((x) => x.width)).size === 1, `the slice with the least room (H–K) as it was, every page ${one.hk.width} wide`);
  check(Object.values(one).every((x) => x.zoom === one.hk.zoom), `Fit: one zoom for every slice (${one.hk.zoom})`);
  check(Object.values(one).every((x) => /the same in H–K, H–L and K–L\. H–K has the least room/.test(x.note) && /Scale .* mm per r\.l\.u\., the same in H–K, H–L, K–L\./.test(x.desc)), `the panel and the files say it: ${one.kl.note}`);
  // Another slice's region is part of it.
  await page.click('#pr-slice button[data-value="hk"]');
  await setRegion(page, [-2, 2], [-2, 2]);
  await page.waitForTimeout(250);
  const cut = await slices('region');
  check(same(cut.hk.v, cut.kl.u) && same(cut.hk.u, cut.hl.u) && same(cut.kl.u, own.kl.u), `H–K cut to ±2: H–L and K–L set the scale, K ${mm3(cut.hk.v)} and ${mm3(cut.kl.u)} mm`);
  await page.screenshot({ path: join(out, `desktop_same_scale_${engine}.png`) });
  await page.click('#pr-slice button[data-value="hk"]');
  await page.click('#pr-region-view');
  await page.click('label.switch:has(#pr-match)');
  const back = await slices('off_again');
  check(['hk', 'hl', 'kl'].every((k) => same(back[k].u, own[k].u) && same(back[k].v, own[k].v) && !/Scale H|Scale K/.test(back[k].desc)), 'off again: each slice fills its page as before');

  // Back to the views: they are shown and drawn again.
  await page.click('#mode-tabs button[data-value="views"]');
  await page.waitForTimeout(500);
  check(await page.evaluate(() => getComputedStyle(document.getElementById('workspace')).display !== 'none' && getComputedStyle(document.getElementById('production')).display === 'none'), 'Views: the analysis views are back');
  check(!errors.length, `no page errors${errors.length ? `: ${errors.join('; ')}` : ''}`);
  await page.close();

  // ---- Phone: the two example datasets compared, each with its own color range ----
  const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: engine !== 'firefox', hasTouch: true, acceptDownloads: true });
  await phone.goto(`${base}?demo`);
  await phone.waitForFunction(() => document.body.classList.contains('comparing') && document.querySelectorAll('.view .icon-btn.figure').length === 3, null, { timeout: 60000 });
  await phone.waitForTimeout(2000);
  await phone.click('#range-link');
  await phone.waitForTimeout(800);
  await phone.locator('.view').first().locator('.icon-btn.figure').click();
  await phone.waitForSelector('#production', { state: 'visible' });
  await filesReady(phone);
  const layout = await phone.evaluate(() => {
    const stage = document.getElementById('pr-stage').getBoundingClientRect(), settings = document.querySelector('.pr-settings').getBoundingClientRect();
    return { stageBottom: stage.bottom, settingsTop: settings.top, settingsWidth: settings.width, scrollWidth: document.scrollingElement.scrollWidth };
  });
  check(layout.settingsTop >= layout.stageBottom - 1, `phone: the settings under the preview (${Math.round(layout.settingsTop)} ≥ ${Math.round(layout.stageBottom)})`);
  check(layout.scrollWidth <= 390 && layout.settingsWidth <= 390, `phone: nothing wider than the screen (${layout.scrollWidth} px)`);
  await phone.screenshot({ path: join(out, `phone_production_${engine}.png`) });
  await phone.locator('.pr-settings').screenshot({ path: join(out, `phone_settings_${engine}.png`) });
  const cmp = (await save(phone, '#pr-svg', 'hk_compare_own_ranges.svg')).toString('utf8');
  check((cmp.match(/class="colorbar-bar"/g) ?? []).length === 2 && /class="cbar-letter"[^>]*>A</.test(cmp) && /class="cbar-letter"[^>]*>B</.test(cmp), 'compare: one colorbar per dataset with its own range');
  const ppng = pngInfo(await save(phone, '#pr-png', 'hk_compare_phone.png'));
  const dpiNote = await phone.evaluate(() => (document.getElementById('pr-dpi-note').hidden ? '' : document.getElementById('pr-dpi-note').textContent));
  check(ppng.width * ppng.height <= 16e6 || !dpiNote, `phone: PNG ${ppng.width} × ${ppng.height} px at ${ppng.dpi} dpi${dpiNote ? ` (${dpiNote})` : ''}`);
  writeFileSync(join(out, 'README.txt'), `Exports from tools/check_figure.mjs (${engine}), ${new Date().toISOString()}\nExample data only (examples/demo_300K.nxs, demo_10K.nxs).\n`);
} finally {
  await browser.close();
}
if (failures.length) {
  console.error(`${failures.length} check(s) failed`);
  process.exit(1);
}
console.log('all checks passed');
