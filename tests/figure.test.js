import assert from 'node:assert/strict';
import test from 'node:test';
import { deflateSync } from 'node:zlib';

import {
  colorbarTicks, figureSVG, FONT_PT, JOURNALS, MIN_LINE_PT, numberRuns, numberText, pngSize, PT_PER_MM, quantityLabel, withPngDpi,
} from '../js/figure.js';
import { scaler } from '../js/scale.js';

const LUT = Uint8Array.from({ length: 768 }, (_, i) => Math.floor(i / 3));
const labelled = (ticks) => ticks.filter((k) => k.runs);

test('journal widths are the ones MOTIF offers', () => {
  const mm = Object.fromEntries(JOURNALS.map((j) => [j.id, j.mm]));
  assert.deepEqual(mm, { 'nature-1': 89, 'nature-2': 183, 'science-1': 57, 'science-2': 121, 'science-3': 184, 'aps-1': 86, 'aps-2': 178 });
  assert.deepEqual([FONT_PT.min, FONT_PT.initial, FONT_PT.max], [5, 7, 8]);
});

test('numbers: plain in the middle, m × 10ⁿ at the extremes, a true minus sign', () => {
  assert.equal(numberText(0), '0');
  assert.equal(numberText(12.345), '12.3');
  assert.equal(numberText(-0.5), '−0.5');
  assert.equal(numberText(1e-4), '10⁻⁴');
  assert.equal(numberText(25000), '2.5 × 10⁴');
  assert.equal(numberText(-3e5), '−3 × 10⁵');
  assert.equal(numberText(9.9996e4), '10⁵');
  assert.deepEqual(numberRuns(1e6), [{ text: '10' }, { text: '6', sup: true }]);
});

test('colorbar ticks, linear: both ends labelled, nice values between, placed by the scale', () => {
  const s = { scale: 'linear', min: 0, max: 47, soft: 1 };
  const ticks = colorbarTicks(s, 200, 7), norm = scaler(s);
  assert.deepEqual(ticks.filter((k) => k.end).map((k) => [k.v, k.t]), [[0, 0], [47, 1]]);
  assert.deepEqual(labelled(ticks).map((k) => k.v), [0, 20, 40, 47]);
  for (const k of ticks) assert.ok(Math.abs(k.t - norm(k.v)) < 1e-12);
  assert.ok(ticks.every((k) => !k.minor));
});

test('colorbar ticks, log: powers of ten at their log positions, minor ticks between', () => {
  const s = { scale: 'log', min: 0.05, max: 500, soft: 1 };
  const ticks = colorbarTicks(s, 200, 7);
  const majors = ticks.filter((k) => !k.minor && !k.end).map((k) => k.v);
  assert.deepEqual(majors, [0.1, 1, 10, 100]);
  for (const k of ticks) assert.ok(Math.abs(k.t - (Math.log10(k.v) - Math.log10(0.05)) / 4) < 1e-12);
  // 10 is two decades and a factor of 2 above vmin = 0.05: t = (2 + log10 2) / 4.
  assert.ok(Math.abs(ticks.find((k) => k.v === 10).t - (2 + Math.log10(2)) / 4) < 1e-12);
  const minors = ticks.filter((k) => k.minor).map((k) => k.v);
  assert.ok(minors.includes(0.2) && minors.includes(300) && !minors.includes(0.05) && !minors.includes(600));
  assert.ok(minors.every((v) => v > 0.05 && v < 500));
  assert.deepEqual(labelled(ticks).at(0).runs, [{ text: '0.05' }]);
});

test('colorbar ticks, asinh: 0 and ±10ⁿ at asinh positions; crowded labels dropped, not their ticks', () => {
  const s = { scale: 'asinh', min: -100, max: 100, soft: 2 };
  const ticks = colorbarTicks(s, 200, 7), f = (v) => Math.asinh(v / 2);
  assert.deepEqual(ticks.filter((k) => !k.end).map((k) => k.v), [-10, -1, 0, 1, 10]);
  for (const k of ticks) assert.ok(Math.abs(k.t - (f(k.v) - f(-100)) / (f(100) - f(-100))) < 1e-12);
  assert.ok(Math.abs(ticks.find((k) => k.v === 0).t - 0.5) < 1e-12);
  // On a short bar, ±1 sit too close to 0 for a label of their own.
  const short = colorbarTicks(s, 40, 7);
  assert.equal(short.length, ticks.length);
  const gap = (1.25 * 7) / 40, l = labelled(short);
  for (let i = 1; i < l.length; i++) assert.ok(l[i].t - l[i - 1].t >= gap - 1e-12);
  assert.ok(l[0].end && l.at(-1).end);
});

test('the colorbar label: the file quantity and units, else Intensity (arb. units)', () => {
  assert.equal(quantityLabel(null), 'Intensity (arb. units)');
  assert.equal(quantityLabel(null, true), '3D-ΔPDF (arb. units)');
  assert.equal(quantityLabel({ name: 'Counts', units: 'counts/monitor' }), 'Counts (counts/monitor)');
  assert.equal(quantityLabel({ name: 'Intensity', units: '' }), 'Intensity (arb. units)');
});

/** A spec as app.js builds it: an HK plane of a hexagonal crystal (γ* = 60°). */
function spec(over = {}) {
  return {
    widthMm: 89, fontPt: 7, background: 'white', title: '', colorbarLabel: 'Intensity (arb. units)',
    plot: { lx: 1.2, ly: 1.2, cos: 0.5, equal: true, u: [-3, 3], v: [-3, 3] },
    xLabel: 'H (r.l.u.)', yLabel: 'K (r.l.u.)',
    images: [{ href: 'data:image/png;base64,AAAA', cols: 60, rows: 60, x: [-3, 3], y: [-3, 3], clip: [[-3, -3], [3, -3], [3, 3], [-3, 3]] }],
    grid: { show: true, name: 'HKL grid' }, splitLines: [], tags: [],
    bars: [{ scale: { scale: 'asinh', min: 0, max: 120, soft: 3 }, lut: LUT, letter: '' }],
    description: 'test', ...over,
  };
}

const attr = (svg, el, name) => svg.match(new RegExp(`<${el}[^>]*\\s${name}="([^"]*)"`))?.[1];

test('figure SVG: width and height in mm, the journal width exactly, a viewBox in pt', () => {
  for (const j of JOURNALS) {
    const fig = figureSVG(spec({ widthMm: j.mm }));
    assert.equal(attr(fig.svg, 'svg', 'width'), `${j.mm}mm`);
    assert.equal(attr(fig.svg, 'svg', 'height'), `${Number(fig.heightMm.toFixed(3))}mm`);
    const [, , w, h] = attr(fig.svg, 'svg', 'viewBox').split(' ').map(Number);
    assert.ok(Math.abs(w - j.mm * PT_PER_MM) < 1e-3);
    assert.ok(Math.abs(h / w - fig.heightMm / j.mm) < 1e-4);
  }
});

test('figure SVG: a colorbar group with live text ends at vmin and vmax, beside a raster image', () => {
  const { svg } = figureSVG(spec());
  assert.match(svg, /<g id="colorbar">/);
  assert.match(svg, /<g class="colorbar-bar" data-scale="asinh" data-vmin="0" data-vmax="120" data-softening="3">/);
  const ends = [...svg.matchAll(/<text [^>]*class="cbar-end" data-value="([^"]+)">([^<]*)</g)].map((m) => [Number(m[1]), m[2]]);
  assert.deepEqual(ends, [[0, '0'], [120, '120']]);
  assert.match(svg, /<text [^>]*class="cbar-label"[^>]*>Intensity \(arb. units\)<\/text>/);
  assert.match(svg, /<linearGradient id="cmap-0" x1="0" y1="1" x2="0" y2="0">/);
  // Text stays text (no outlines), the axes have titles with units, and the image is the only raster.
  assert.match(svg, /class="axis-label x"[^>]*>H \(r.l.u.\)</);
  assert.match(svg, /class="axis-label y"[^>]*>K \(r.l.u.\)</);
  assert.equal((svg.match(/<image /g) ?? []).length, 1);
  assert.match(svg, /image-rendering="pixelated"/);
  assert.match(svg, /<g id="hkl-grid"/);
  assert.match(svg, /<rect id="background"[^>]*fill="#ffffff"/);
  assert.doesNotMatch(svg, /<g id="title">/);
  assert.match(svg, /font-size="7"/);
  assert.match(svg, /font-family='Helvetica, Arial/);
});

test('figure SVG: the colorbar is as tall as the plot area; no line thinner than 0.5 pt', () => {
  const { svg } = figureSVG(spec());
  const frame = svg.match(/<g id="axes"><polygon points="([^"]+)"/)[1].split(' ').map((p) => p.split(',').map(Number));
  const ys = frame.map(([, y]) => y), bar = svg.match(/<g class="colorbar-bar"[^>]*><rect x="[^"]+" y="([^"]+)" width="[^"]+" height="([^"]+)"/);
  assert.ok(Math.abs(Number(bar[1]) - Math.min(...ys)) < 1e-2);
  assert.ok(Math.abs(Number(bar[2]) - (Math.max(...ys) - Math.min(...ys))) < 1e-2);
  const widths = [...svg.matchAll(/stroke-width="([^"]+)"/g)].map((m) => Number(m[1]));
  assert.ok(widths.length > 3 && Math.min(...widths) >= MIN_LINE_PT);
  // Everything inside the page.
  const [, , W] = attr(svg, 'svg', 'viewBox').split(' ').map(Number);
  for (const m of svg.matchAll(/<text x="([^"]+)"/g)) assert.ok(Number(m[1]) >= 0 && Number(m[1]) < W);
});

test('figure SVG: transparent background, a title, a log colorbar with 10ⁿ superscripts, and own-range bars', () => {
  const log = { scale: 'log', min: 0.1, max: 1000, soft: 1 };
  const { svg } = figureSVG(spec({ background: 'transparent', title: 'L = 0', bars: [{ scale: log, lut: LUT, letter: 'A' }, { scale: { ...log, max: 50 }, lut: LUT, letter: 'B' }] }));
  assert.doesNotMatch(svg, /id="background"/);
  assert.match(svg, /<g id="title"><text [^>]*>L = 0<\/text>/);
  assert.equal((svg.match(/class="colorbar-bar"/g) ?? []).length, 2);
  assert.match(svg, /class="cbar-tick" data-value="100">100</);
  assert.match(svg, /class="cbar-end" data-value="1000">1000</);
  assert.match(svg, /class="cbar-letter"[^>]*>A</);
  const big = figureSVG(spec({ bars: [{ scale: { scale: 'log', min: 1, max: 1e6, soft: 1 }, lut: LUT }] })).svg;
  assert.match(big, /data-value="1000000">10<tspan dy="-0.42em" font-size="70%">6<\/tspan>/);
});

test('figure SVG: a narrow column with large lettering still fits; too narrow is an error', () => {
  const fig = figureSVG(spec({ widthMm: 57, fontPt: 8 }));
  assert.ok(fig.heightMm > 20 && fig.heightMm < 70);
  assert.throws(() => figureSVG(spec({ widthMm: 12 })), /too narrow/);
});

function tinyPNG() {
  const chunk = (type, data) => {
    const out = Buffer.alloc(12 + data.length);
    out.writeUInt32BE(data.length, 0);
    out.write(type, 4, 'ascii');
    data.copy(out, 8);
    out.writeUInt32BE(0, 8 + data.length); // the CRC is not checked here
    return out;
  };
  const ihdr = Buffer.from([0, 0, 0, 1, 0, 0, 0, 1, 8, 0, 0, 0, 0]);
  return new Uint8Array(Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr),
    chunk('pHYs', Buffer.alloc(9)), chunk('IDAT', deflateSync(Buffer.from([0, 0]))), chunk('IEND', Buffer.alloc(0))]));
}

test('PNG resolution: one pHYs chunk after IHDR, 600 dpi in pixels per metre, a valid CRC', () => {
  const out = Buffer.from(withPngDpi(tinyPNG(), 600));
  const types = [];
  for (let at = 8; at < out.length;) { const len = out.readUInt32BE(at); types.push(out.toString('ascii', at + 4, at + 8)); at += 12 + len; }
  assert.deepEqual(types, ['IHDR', 'pHYs', 'IDAT', 'IEND']);
  const at = out.indexOf('pHYs');
  assert.equal(out.readUInt32BE(at + 4), 23622);
  assert.equal(out.readUInt32BE(at + 8), 23622);
  assert.equal(out[at + 12], 1);
  // The standard CRC-32 of "pHYs" and its data (zlib's, from Node ≥ 22.2), checked by a table-free bitwise one.
  let c = 0xffffffff;
  for (const b of out.subarray(at, at + 13)) { c ^= b; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; }
  assert.equal(out.readUInt32BE(at + 13), (c ^ 0xffffffff) >>> 0);
  assert.throws(() => withPngDpi(new Uint8Array(20), 600), /not a PNG/);
});

test('PNG size: 600 dpi, lowered only where a phone could not draw it', () => {
  assert.deepEqual(pngSize(89, 70), { dpi: 600, width: 2102, height: 1654 });
  const big = pngSize(183, 160);
  assert.ok(big.dpi < 600 && big.width * big.height <= 16e6);
});
