// Browser check of the Figure export: opens the example, and for each color scale
// (asinh, linear, log) exports the HK slice as SVG and PNG, and checks that the
// colorbar ends are labelled with the view's vmin and vmax, that the SVG is the
// chosen journal width in mm with live text, and that the PNG is 600 dpi. Then
// the same with the two example datasets compared (?demo), each with its own range.
// It writes the exports and screenshots to OUT_DIR.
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

async function exportFigure(page, name, journal) {
  await page.locator('.view').first().locator('.icon-btn.figure').click();
  await page.waitForSelector('#figure[open]');
  await page.selectOption('#fig-journal', journal);
  await page.waitForFunction(() => !document.getElementById('fig-png').disabled, null, { timeout: 30000 });
  const save = async (id, file) => {
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click(id)]);
    await dl.saveAs(join(out, file));
    return readFileSync(join(out, file));
  };
  const svg = (await save('#fig-svg', `${name}.svg`)).toString('utf8');
  const png = await save('#fig-png', `${name}.png`);
  await page.locator('#figure').screenshot({ path: join(out, `${name}_dialog.png`) });
  await page.click('#fig-cancel');
  return { svg, png };
}

const pngInfo = (png) => {
  const at = png.indexOf('pHYs');
  return { width: png.readUInt32BE(16), height: png.readUInt32BE(20), dpi: at > 0 ? Math.round(png.readUInt32BE(at + 4) * 0.0254) : null };
};
const ends = (svg) => [...svg.matchAll(/class="cbar-end" data-value="([^"]+)"/g)].map((m) => Number(m[1]));

try {
  // One dataset, each color scale.
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.5, acceptDownloads: true });
  await page.goto(`${base}?url=examples/demo_300K.nxs&sym=6/mmm&mask=1`);
  await page.waitForFunction(() => document.querySelectorAll('.view .icon-btn.figure').length === 3, null, { timeout: 60000 });
  await page.waitForTimeout(1500);
  for (const [scale, journal] of [['asinh', 'nature-1'], ['linear', 'aps-1'], ['log', 'science-2']]) {
    await page.click(`#scale button[data-value="${scale}"]`);
    await page.waitForTimeout(500);
    const vmin = Number(await page.inputValue('#vmin')), vmax = Number(await page.inputValue('#vmax'));
    const { svg, png } = await exportFigure(page, `hk_${scale}`, journal);
    const mm = { 'nature-1': 89, 'aps-1': 86, 'science-2': 121 }[journal];
    check(JSON.stringify(ends(svg)) === JSON.stringify([vmin, vmax]), `${scale}: colorbar ends ${ends(svg)} = view vmin/vmax ${vmin}, ${vmax}`);
    check(svg.includes(`data-scale="${scale}"`), `${scale}: the colorbar is on the ${scale} scale`);
    check(new RegExp(`<svg [^>]*width="${mm}mm"`).test(svg), `${scale}: SVG width ${mm} mm (${journal})`);
    check(/<g id="colorbar">/.test(svg) && /<text [^>]*class="cbar-label"[^>]*>Intensity \(arb. units\)</.test(svg), `${scale}: colorbar group and label as live text`);
    const info = pngInfo(png);
    check(info.dpi === 600 && Math.abs(info.width - Math.round((mm / 25.4) * 600)) <= 1, `${scale}: PNG ${info.width} × ${info.height} px at ${info.dpi} dpi`);
  }
  await page.screenshot({ path: join(out, 'viewer.png') });
  await page.close();

  // The two example datasets compared, each with its own color range, on a phone.
  const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: engine !== 'firefox', hasTouch: true, acceptDownloads: true });
  await phone.goto(`${base}?demo`);
  await phone.waitForFunction(() => document.body.classList.contains('comparing') && document.querySelectorAll('.view .icon-btn.figure').length === 3, null, { timeout: 60000 });
  await phone.waitForTimeout(2000);
  await phone.click('#range-link');
  await phone.waitForTimeout(800);
  await phone.locator('.view').first().locator('.icon-btn.figure').click();
  await phone.waitForSelector('#figure[open]');
  await phone.waitForFunction(() => !document.getElementById('fig-png').disabled, null, { timeout: 30000 });
  const box = await phone.locator('#figure').boundingBox();
  check(box.x >= 0 && box.x + box.width <= 390, `phone: the dialog fits the width (${Math.round(box.width)} px of 390)`);
  await phone.screenshot({ path: join(out, 'phone_dialog.png') });
  await phone.click('#fig-cancel');
  const { svg } = await exportFigure(phone, 'hk_compare_own_ranges', 'nature-2');
  check((svg.match(/class="colorbar-bar"/g) ?? []).length === 2, 'compare: one colorbar per dataset with its own range');
  writeFileSync(join(out, 'README.txt'), `Exports from tools/check_figure.mjs (${engine}), ${new Date().toISOString()}\nExample data only (examples/demo_300K.nxs, demo_10K.nxs).\n`);
} finally {
  await browser.close();
}
if (failures.length) {
  console.error(`${failures.length} check(s) failed`);
  process.exit(1);
}
console.log('all checks passed');
