import assert from 'node:assert/strict';
import test from 'node:test';
import { deflateSync } from 'node:zlib';

import {
  clearTicks, colorbarBands, colorbarTicks, COLORBAR_GAP_MM, DPI, estimateWidth, figureSVG, FONT_PT, LABEL_PT, layoutFigure, LINE_PT, matchedScale, numberRuns, numberText,
  pngSize, PT_PER_MM, quantityLabel, rasterize, rasterSize, TICKS, toUV, withPngDpi,
} from '../js/figure.js';
import { JOURNALS, partWidthMm, PARTS } from '../js/journals.js';
import { scaler } from '../js/scale.js';

const LUT = Uint8Array.from({ length: 768 }, (_, i) => Math.floor(i / 3));
const labelled = (ticks) => ticks.filter((k) => k.runs);
const close = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} vs ${b}`);

test('defaults: 0.5 pt lines, 9 pt tick labels, 10 pt titles, ticks in on the bottom, top and left, 1200 dpi', () => {
  assert.equal(LINE_PT.initial, 0.5);
  assert.equal(FONT_PT.initial, 9);
  assert.equal(LABEL_PT.initial, 10);
  assert.deepEqual(TICKS, { direction: 'in', bottom: true, top: true, left: true, right: false });
  assert.equal(DPI.initial, 1200);
  assert.deepEqual([FONT_PT.min, FONT_PT.max, LINE_PT.min, LINE_PT.max], [4, 12, 0.25, 2]);
  assert.deepEqual(DPI.choices, [300, 600, 1200, 2400]);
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

test('colorbar ticks along a horizontal bar: labels kept apart by their widths', () => {
  const s = { scale: 'linear', min: 0, max: 1000, soft: 1 };
  const wide = (runs) => 40 * runs.length; // every label 40 pt wide
  const l = labelled(colorbarTicks(s, 100, 7, wide));
  for (let i = 1; i < l.length; i++) assert.ok((l[i].t - l[i - 1].t) * 100 >= 40 - 1e-9);
  assert.ok(l[0].end && l.at(-1).end);
});

test('colorbar bands: each LUT entry covers exactly the values the image gives it', () => {
  // A LUT with every entry distinct, and one with repeats (merged into one band).
  const bands = colorbarBands(LUT);
  assert.equal(bands.length, 256);
  assert.equal(bands[0].t, 0);
  const bandAt = (t) => bands.filter((b) => b.t <= t).at(-1);
  for (let i = 0; i <= 2000; i++) {
    const t = i / 2000, j = Math.round(t * 255);
    assert.deepEqual(bandAt(t).rgb, [LUT[3 * j], LUT[3 * j + 1], LUT[3 * j + 2]], `t = ${t}`);
  }
  const steps = Uint8Array.from({ length: 768 }, (_, i) => (Math.floor(i / 3) < 128 ? 0 : 255));
  assert.deepEqual(colorbarBands(steps).map((b) => b.t), [0, 127.5 / 255]);
});

test('the colorbar label: the file quantity and units, else Intensity (arb. units)', () => {
  assert.equal(quantityLabel(null), 'Intensity (arb. units)');
  assert.equal(quantityLabel(null, true), '3D-ΔPDF (arb. units)');
  assert.equal(quantityLabel({ name: 'Counts', units: 'counts/monitor' }), 'Counts (counts/monitor)');
  assert.equal(quantityLabel({ name: 'Intensity', units: '' }), 'Intensity (arb. units)');
});

/** A spec as app.js builds it: an HK plane of a hexagonal crystal (γ* = 60°), region H, K −10 to 10. */
function spec(over = {}) {
  return {
    widthMm: 89, heightMm: null, font: 'Helvetica', background: 'white', title: '', colorbarLabel: 'Intensity (arb. units)', colorbarPosition: 'right',
    plot: { lx: 1.2, ly: 1.2, cos: 0.5, equal: true, u: [-10, 10], v: [-10, 10] },
    xLabel: 'H (r.l.u.)', yLabel: 'K (r.l.u.)',
    grid: { show: true, name: 'HKL grid' }, splitLines: [], tags: [],
    bars: [{ scale: { scale: 'asinh', min: 0, max: 120, soft: 3 }, lut: LUT, letter: '' }],
    description: 'test', ...over,
  };
}
const RASTER = { href: 'data:image/png;base64,AAAA', width: 10, height: 10, dpi: 1200 };
const attr = (svg, el, name) => svg.match(new RegExp(`<${el}[^>]*\\s${name}="([^"]*)"`))?.[1];
const find = (items, pred) => {
  for (const it of items) {
    if (pred(it)) return it;
    const hit = it.items && find(it.items, pred);
    if (hit) return hit;
  }
  return null;
};
const all = (items, pred, out = []) => {
  for (const it of items) {
    if (pred(it)) out.push(it);
    if (it.items) all(it.items, pred, out);
  }
  return out;
};

test('region: the frame corners are exactly the fields (H −10 to 10), and the page maps back to them', () => {
  for (const plot of [spec().plot, { lx: 1, ly: 1, cos: 0, equal: true, u: [-10, 10], v: [-2.5, 4] }, { lx: 1, ly: 1, cos: 0, equal: false, u: [0.1, 0.7], v: [-3, 3] }]) {
    const L = layoutFigure(spec({ plot }));
    assert.deepEqual(L.region, { u: plot.u, v: plot.v });
    const [[a0, b0], , [a2, b2]] = L.frame.corners;
    const [u0, v0] = toUV(L, a0, b0), [u1, v1] = toUV(L, a2, b2);
    close(u0, plot.u[0], 1e-9, 'u0'); close(v0, plot.v[0], 1e-9, 'v0');
    close(u1, plot.u[1], 1e-9, 'u1'); close(v1, plot.v[1], 1e-9, 'v1');
    const svg = figureSVG(L, RASTER);
    assert.match(svg, new RegExp(`<g id="plot" data-region-u="${plot.u[0]} ${plot.u[1]}" data-region-v="${plot.v[0]} ${plot.v[1]}">`));
    // Every tick label lies inside the region.
    const ticks = all(find(L.items, (it) => it.cls === 'tick-labels').items, (it) => it.t === 'text').map((it) => Number(it.runs[0].text.replace('−', '-')));
    assert.ok(ticks.every((t) => (t >= plot.u[0] - 1e-9 && t <= plot.u[1] + 1e-9) || (t >= plot.v[0] - 1e-9 && t <= plot.v[1] + 1e-9)));
  }
  assert.throws(() => layoutFigure(spec({ plot: { ...spec().plot, u: [3, 3] } })), /minimum below its maximum/);
});

test('page size: the SVG is the chosen width in mm, the height from the aspect or as given', () => {
  for (const mm of JOURNALS.flatMap((j) => j.sizes.map((s) => partWidthMm(s, '1')))) {
    const L = layoutFigure(spec({ widthMm: mm })), svg = figureSVG(L, RASTER);
    assert.equal(attr(svg, 'svg', 'width'), `${Number(mm.toFixed(3))}mm`);
    assert.equal(attr(svg, 'svg', 'height'), `${Number(L.heightMm.toFixed(3))}mm`);
    const [, , w, h] = attr(svg, 'svg', 'viewBox').split(' ').map(Number);
    close(w, mm * PT_PER_MM, 1e-3, 'viewBox width');
    close(h / w, L.heightMm / mm, 1e-4, 'aspect');
  }
  const fixed = layoutFigure(spec({ widthMm: 120, heightMm: 60 }));
  close(fixed.heightMm, 60, 1e-9, 'fixed height');
  assert.equal(attr(figureSVG(fixed, RASTER), 'svg', 'height'), '60mm');
});

test('the metric is kept: a hexagonal HK plane keeps 60° and equal lengths, with a fixed height too', () => {
  for (const heightMm of [null, 50, 150]) {
    const L = layoutFigure(spec({ widthMm: 120, heightMm }));
    const [p0, p1, , p3] = L.frame.corners;
    const e1 = [p1[0] - p0[0], p1[1] - p0[1]], e2 = [p3[0] - p0[0], p3[1] - p0[1]];
    const n1 = Math.hypot(...e1), n2 = Math.hypot(...e2);
    close(n1, n2, 1e-6, `|a*| = |b*| (height ${heightMm})`);
    close(Math.acos(-(e1[0] * e2[0] + e1[1] * e2[1]) / (n1 * n2)) * 180 / Math.PI, 120, 1e-6, 'the page angle between +H and +K (y down)');
    // Inside the page.
    for (const [x, y] of L.frame.corners) assert.ok(x >= 0 && x <= L.widthPt && y >= 0 && y <= L.heightPt);
  }
});

/** The three slices of a crystal (reciprocal lengths a*, b*, c* and the angle γ* between a* and b*), each over its own region. */
function threeSlices([as, bs, cs], cosGamma, [h, k, l] = [5.05, 5.05, 5.05], over = {}) {
  const plane = (lx, ly, cos, u, v) => ({ lx, ly, cos, equal: true, u: [-u, u], v: [-v, v] });
  return [
    spec({ plot: plane(as, bs, cosGamma, h, k), xLabel: 'H (r.l.u.)', yLabel: 'K (r.l.u.)', ...over }),
    spec({ plot: plane(as, cs, 0, h, l), xLabel: 'H (r.l.u.)', yLabel: 'L (r.l.u.)', ...over }),
    spec({ plot: plane(bs, cs, 0, k, l), xLabel: 'K (r.l.u.)', yLabel: 'L (r.l.u.)', ...over }),
  ];
}
// The example's cell (a = b = 4.2, c = 6.8 Å, γ = 120°): a* = b* = 2/(√3 a), c* = 1/c, γ* = 60°.
const EXAMPLE = [2 / (Math.sqrt(3) * 4.2), 2 / (Math.sqrt(3) * 4.2), 1 / 6.8];
/** The length on the page of one unit along the frame's edge from corner i to corner j, from the corners alone. */
const edgeMm = (L, i, j, [lo, hi]) => Math.hypot(L.frame.corners[j][0] - L.frame.corners[i][0], L.frame.corners[j][1] - L.frame.corners[i][1]) / PT_PER_MM / (hi - lo);

test('each slice filling its page: a unit of K differs between H–K and K–L; at the matched scale it is the same', () => {
  const specs = threeSlices(EXAMPLE, 0.5), [hk, hl, kl] = specs.map((s) => layoutFigure(s));
  // A hexagonal H–K parallelogram is 1 + cos 60° = 1.5 times as wide as it is long, K–L as wide as K is long.
  close(kl.unitMm.u / hk.unitMm.v, 1.5 * (kl.frame.w / hk.frame.w), 1e-9, 'own scales');
  close(kl.unitMm.u / hk.unitMm.v, 1.5, 0.01, 'own scales on one page width');
  const m = matchedScale(specs), [HK, HL, KL] = specs.map((s) => layoutFigure({ ...s, scale: m.scale }));
  assert.equal(m.by, 0);
  // H–K, which has the least room, is drawn as it was; the others at its scale. Measured from the frames' corners.
  assert.deepEqual(HK.frame, hk.frame);
  const k = edgeMm(HK, 1, 2, [-5.05, 5.05]);
  close(edgeMm(KL, 0, 1, [-5.05, 5.05]), k, 1e-9, 'K in K–L'); close(edgeMm(HL, 0, 1, [-5.05, 5.05]), edgeMm(HK, 0, 1, [-5.05, 5.05]), 1e-9, 'H in H–L');
  close(edgeMm(HL, 1, 2, [-5.05, 5.05]), edgeMm(KL, 1, 2, [-5.05, 5.05]), 1e-9, 'L in H–L and K–L');
  // c*/a* apart from each other, as in the cell.
  close(edgeMm(KL, 1, 2, [-5.05, 5.05]) / k, (Math.sqrt(3) * 4.2) / (2 * 6.8), 1e-9, 'L against K');
  assert.ok(KL.frame.w < kl.frame.w && KL.widthMm === kl.widthMm && KL.heightMm < kl.heightMm, 'a smaller plot on a page of the same width');
  close(m.heightMm, Math.max(HK.heightMm, HL.heightMm, KL.heightMm), 1e-9, 'the tallest page');
  // A light 3-point check of unitMm against the corners.
  for (const [L, s] of [[HK, specs[0]], [HL, specs[1]], [KL, specs[2]]]) {
    close(L.unitMm.u, edgeMm(L, 0, 1, s.plot.u), 1e-9, 'unitMm.u'); close(L.unitMm.v, edgeMm(L, 1, 2, s.plot.v), 1e-9, 'unitMm.v');
  }
});

test('the matched scale: exact on every page, plot on the page, 60° kept, and the largest that fits', () => {
  const log = { scale: 'log', min: 0.1, max: 1e6, soft: 1 }, two = ['A', 'B'].map((letter) => ({ scale: log, lut: LUT, letter }));
  const cells = [[EXAMPLE, 0.5], [EXAMPLE, -0.5], [[0.2, 0.2, 0.2], 0], [[0.1, 0.25, 0.4], 0], [[0.3, 0.2, 0.05], 0.17]];
  let tried = 0;
  for (const [lengths, cos] of cells) for (const ranges of [[5.05, 5.05, 5.05], [10, 4, 12], [3, 12.0125, 0.8]]) {
    for (const widthMm of [57, 89, 183]) for (const heightMm of [null, 60, 120]) for (const colorbarPosition of ['right', 'top']) {
      for (const over of [{}, { bars: two }, { colorbar: false }, { title: 'L = 0', ticks: { direction: 'out' } }]) {
        const specs = threeSlices(lengths, cos, ranges, { widthMm, heightMm, colorbarPosition, ...over });
        const where = `${lengths} cos ${cos}, ${ranges}, ${widthMm} × ${heightMm} mm, ${colorbarPosition}, ${Object.keys(over)}`;
        const m = matchedScale(specs);
        if (!m) { assert.throws(() => specs.map((s) => layoutFigure(s)), /too small/, where); continue; }
        specs.forEach((s, i) => {
          let L;
          try { L = layoutFigure({ ...s, scale: m.scale }); } catch (err) { assert.match(err.message, /too small/, where); return; }
          tried++;
          close(L.map.sx / m.scale, 1, 1e-9, `${where}: slice ${i}`); close(L.map.sy / m.scale, 1, 1e-9, `${where}: slice ${i}`);
          assert.equal(L.widthMm, widthMm, where);
          if (heightMm) close(L.heightMm, heightMm, 1e-9, where);
          for (const [x, y] of L.frame.corners) assert.ok(x >= -1e-9 && x <= L.widthPt + 1e-9 && y >= -1e-9 && y <= L.heightPt + 1e-9, `${where}: on the page`);
          const [p0, p1, , p3] = L.frame.corners, e1 = [p1[0] - p0[0], p1[1] - p0[1]], e2 = [p3[0] - p0[0], p3[1] - p0[1]];
          close((e1[0] * e2[0] + e1[1] * e2[1]) / (Math.hypot(...e1) * Math.hypot(...e2)), s.plot.cos, 1e-9, `${where}: the angle`);
        });
        // The largest: the slice that sets it has no more room (its page could not take a scale 2 % larger).
        const set = layoutFigure({ ...specs[m.by], scale: 1.02 * m.scale });
        assert.ok(set.map.sx < 1.02 * m.scale, `${where}: the largest that fits`);
      }
    }
  }
  // Of 3240; the others are too small for their lettering at that scale.
  assert.ok(tried > 2500, `${tried} figures drawn`);
});

test('the matched scale holds where drawing a plot smaller leaves it less room still', () => {
  // A small page without a colorbar: its last number, 0.8, reaches past the plot's edge (0.86), further the smaller the plot.
  const small = spec({ widthMm: 30, colorbar: false, fontPt: 10, plot: { lx: 1, ly: 1, cos: 0, equal: true, u: [-0.18, 0.86], v: [-1, 1] } });
  const own = layoutFigure(small).map.sx, m = matchedScale([small]);
  assert.ok(m.scale < own * (1 - 1e-4), 'its own scale does not fit when it is given one');
  close(layoutFigure({ ...small, scale: m.scale }).map.sx / m.scale, 1, 1e-9, 'the matched one does');
});

test('a plot smaller than its room is centred in it: across the page, and up and down at a fixed height', () => {
  for (const heightMm of [null, 60, 120]) for (const plot of [spec().plot, { lx: 1, ly: 1, cos: 0, equal: true, u: [-5, 5], v: [-2, 2] }]) {
    const full = layoutFigure(spec({ plot, heightMm })), half = layoutFigure(spec({ plot, heightMm, scale: full.map.sx / 2 }));
    close(half.frame.w, full.frame.w / 2, 1e-9, 'half as wide'); close(half.frame.h, full.frame.h / 2, 1e-9, 'half as tall');
    const middle = (f) => [f.x + f.w / 2, f.y + f.h / 2];
    close(middle(half.frame)[0], middle(full.frame)[0], 1e-6, 'centred across');
    if (heightMm) { close(middle(half.frame)[1], middle(full.frame)[1], 1e-6, 'centred up and down'); assert.equal(half.heightPt, full.heightPt); }
    else close(full.heightPt - half.heightPt, full.frame.h / 2, 1e-9, 'the page is as much less tall as the plot');
  }
});

test('the matched scale is the same whichever slice is asked first, and follows each slice\'s own region', () => {
  const specs = threeSlices(EXAMPLE, 0.5), m = matchedScale(specs), r = matchedScale([...specs].reverse());
  close(r.scale / m.scale, 1, 1e-12, 'in any order'); assert.equal(r.by, 2);
  // H–K cut to a smaller region: it is no longer the one with the least room.
  const cut = matchedScale([threeSlices(EXAMPLE, 0.5, [2, 2, 5])[0], ...specs.slice(1)]);
  assert.ok(cut.scale > 1.2 * m.scale && cut.by > 0);
});

test('a scale: without effect when the plot fills its room at a smaller one, or has no metric; too small is said', () => {
  const plain = layoutFigure(spec());
  for (const scale of [undefined, null, Infinity, 10 * plain.map.sx]) assert.deepEqual(layoutFigure(spec({ scale })), plain);
  // Axes of different units (K against an energy) are stretched to the page, with or without a scale.
  const energy = spec({ plot: { lx: 1, ly: 1, cos: 0, equal: false, u: [-2, 2], v: [0, 80] } });
  assert.deepEqual(layoutFigure({ ...energy, scale: 1 }), layoutFigure(energy));
  assert.throws(() => layoutFigure(spec({ scale: plain.map.sx / 100 })), /At the scale of the other slices this plot is too small/);
  // A figure that cannot be drawn on its page does not set the scale; nor is there one without any that can.
  const [hk, , kl] = threeSlices(EXAMPLE, 0.5), none = { ...hk, widthMm: 12 };
  close(matchedScale([none, kl]).scale, layoutFigure(kl).map.sx, 1e-9, 'K–L alone');
  assert.equal(matchedScale([none]), null);
});

test('raster: its pixels are the plot area\'s physical size × dpi, placed exactly over the frame', () => {
  const L = layoutFigure(spec({ plot: { lx: 1, ly: 1, cos: 0, equal: true, u: [-10, 10], v: [-5, 5] } }));
  for (const dpi of [300, 600, 1200, 2400]) {
    const size = rasterSize(L, dpi);
    assert.equal(size.width, Math.round((L.frame.w / 72) * dpi));
    assert.equal(size.height, Math.round((L.frame.h / 72) * dpi));
    assert.equal(size.dpi, dpi);
  }
  const size = rasterSize(L, 1200), svg = figureSVG(L, { ...RASTER, ...size });
  assert.match(svg, new RegExp(`data-px-width="${size.width}" data-px-height="${size.height}" data-dpi="1200"`));
  const img = svg.match(/<image id="slice-raster" x="([^"]+)" y="([^"]+)" width="([^"]+)" height="([^"]+)"/).slice(1).map(Number);
  close(img[0], L.frame.x, 1e-3, 'x'); close(img[1], L.frame.y, 1e-3, 'y');
  close(img[2], L.frame.w, 1e-3, 'w'); close(img[3], L.frame.h, 1e-3, 'h');
  // 2:1 region on an orthogonal plane: the plot area is 2:1, and so is the raster.
  close(size.width / size.height, 2, 2 / size.height, 'pixel aspect');
  assert.equal((svg.match(/<image /g) ?? []).length, 1);
  assert.match(svg, /image-rendering="pixelated"/);
});

test('raster: nearest neighbour from the bins, the no-data colour where there are none, nothing outside the region', () => {
  // Data from −4 to 4 in 8 bins each way, value = column + 10 × row (row 3 col 5 is NaN); region −10 to 10.
  const cols = 8, rows = 8, values = Float32Array.from({ length: 64 }, (_, i) => (i === 3 * 8 + 5 ? NaN : (i % 8) + 10 * Math.floor(i / 8)));
  const scale = { scale: 'linear', min: 0, max: 77, soft: 1 }, norm = scaler(scale);
  const layers = [{ values, rows, cols, x: [-4, 4], y: [-4, 4], clip: null, scale, lut: LUT }];
  for (const plot of [{ lx: 1, ly: 1, cos: 0, equal: true, u: [-10, 10], v: [-10, 10] }, spec().plot]) {
    const L = layoutFigure(spec({ plot, missing: '#e8ecf1' })), size = rasterSize(L, 150), px = rasterize(L, layers, size);
    assert.equal(px.length, size.width * size.height * 4);
    let seen = { data: 0, missing: 0, outside: 0 };
    for (let j = 0; j < size.height; j += 7) {
      for (let i = 0; i < size.width; i += 7) {
        const x = L.frame.x + ((i + 0.5) * L.frame.w) / size.width, y = L.frame.y + ((j + 0.5) * L.frame.h) / size.height;
        const [u, v] = toUV(L, x, y), o = 4 * (j * size.width + i), got = [...px.subarray(o, o + 4)];
        if (u < -10 || u > 10 || v < -10 || v > 10) { assert.equal(got[3], 0, 'outside the region'); seen.outside++; continue; }
        const c = Math.floor(u + 4), r = Math.floor(v + 4);
        if (c < 0 || c >= 8 || r < 0 || r >= 8 || (r === 3 && c === 5)) { assert.deepEqual(got, [0xe8, 0xec, 0xf1, 255]); seen.missing++; continue; }
        const k = Math.round(norm(c + 10 * r) * 255);
        assert.deepEqual(got, [LUT[3 * k], LUT[3 * k + 1], LUT[3 * k + 2], 255], `bin (${r}, ${c})`);
        seen.data++;
      }
    }
    assert.ok(seen.data > 50 && seen.missing > 50);
    if (plot.cos) assert.ok(seen.outside > 50); else assert.equal(seen.outside, 0);
  }
});

test('raster: compared datasets each fill their own part of the region', () => {
  const L = layoutFigure(spec({ plot: { lx: 1, ly: 1, cos: 0, equal: true, u: [0, 1], v: [0, 1] } }));
  const one = (val) => ({ values: Float32Array.of(val), rows: 1, cols: 1, x: [0, 1], y: [0, 1], scale: { scale: 'linear', min: 0, max: 255, soft: 1 }, lut: LUT });
  const size = rasterSize(L, 100);
  const px = rasterize(L, [{ ...one(10), clip: [[0, 0], [1, 0], [0, 1]] }, { ...one(200), clip: [[1, 0], [1, 1], [0, 1]] }], size);
  const at = (fu, fv) => px[4 * (Math.floor((1 - fv) * size.height) * size.width + Math.floor(fu * size.width))];
  assert.equal(at(0.1, 0.1), 10);
  assert.equal(at(0.9, 0.9), 200);
});

test('lines: 0.5 pt by default for the frame, ticks and colorbar; the chosen width when set', () => {
  for (const [lw, want] of [[undefined, 0.5], [1.25, 1.25]]) {
    const L = layoutFigure(spec({ lineWidthPt: lw })), svg = figureSVG(L, RASTER);
    assert.equal(find(L.items, (it) => it.cls === 'frame').width, want);
    assert.equal(find(L.items, (it) => it.cls === 'ticks').width, want);
    assert.equal(find(L.items, (it) => it.cls === 'colorbar-frame').width, want);
    assert.match(svg, new RegExp(`<polygon class="frame" points="[^"]+" fill="none" stroke="#000000" stroke-width="${want}"`));
    const widths = [...svg.matchAll(/stroke-width="([^"]+)"/g)].map((m) => Number(m[1]));
    assert.ok(Math.min(...widths) >= want - 1e-9);
  }
});

test('text: 9 pt tick labels and 10 pt titles by default in Helvetica, as live text; another font and other sizes when chosen', () => {
  const svg = figureSVG(layoutFigure(spec({ title: 'L = 0' })), RASTER);
  assert.match(svg, /<svg [^>]*font-family='Helvetica, Arial[^']*' font-size="9"/);
  assert.match(svg, /class="axis-label x"[^>]* font-size="10"[^>]*>H \(r.l.u.\)</);
  assert.match(svg, /class="axis-label y"[^>]* font-size="10"[^>]*>K \(r.l.u.\)</);
  assert.match(svg, /class="cbar-label"[^>]* font-size="10"[^>]*>Intensity/);
  assert.match(svg, /<g id="title"><text [^>]*font-size="10"[^>]*font-weight="bold">L = 0<\/text>/);
  // The numbers are the page's own size: no size of their own.
  const numbers = [...svg.matchAll(/<g class="tick-labels">(.*?)<\/g>/g)].map((m) => m[1]).join('') + [...svg.matchAll(/<text [^>]*class="cbar-(?:end|tick)"[^>]*>/g)].join('');
  assert.ok((numbers.match(/<text /g) ?? []).length > 8);
  assert.doesNotMatch(numbers, /<text [^>]*font-size/);
  assert.match(figureSVG(layoutFigure(spec({ font: 'Times New Roman', fontPt: 8, labelPt: 8 })), RASTER), /font-family='"Times New Roman", Times[^']*' font-size="8"/);
  assert.doesNotMatch(figureSVG(layoutFigure(spec({ fontPt: 8, labelPt: 8 })), RASTER), /<text [^>]*font-size/);
  // One size given is the size of all the text.
  assert.equal(layoutFigure(spec({ fontPt: 7 })).labelPt, 7);
  assert.match(figureSVG(layoutFigure(spec({ font: 'IBM Plex Sans' })), RASTER), /font-family='"IBM Plex Sans", Helvetica/);
  // No title by default; a white background by default, transparent when chosen.
  const plain = figureSVG(layoutFigure(spec()), RASTER);
  assert.doesNotMatch(plain, /<g id="title">/);
  assert.match(plain, /<rect id="background"[^>]*fill="#ffffff"/);
  assert.doesNotMatch(figureSVG(layoutFigure(spec({ background: 'transparent' })), RASTER), /id="background"/);
});

/** The ticks of a layout by the edge they start on, worked out from the page: [{ side, at, end }] with u and v. */
const ticksOf = (L) => find(L.items, (it) => it.cls === 'ticks').segs.map(([a, b]) => {
  const [u, v] = toUV(L, ...a), end = toUV(L, ...b), on = (x, y) => Math.abs(x - y) < 1e-9;
  const [u0, u1] = L.region.u, [v0, v1] = L.region.v;
  // A corner is on two edges: the tick that leaves it along v belongs to the bottom or top.
  const alongV = Math.abs(end[0] - u) / (u1 - u0) < Math.abs(end[1] - v) / (v1 - v0);
  return { side: alongV ? (on(v, v0) ? 'bottom' : on(v, v1) ? 'top' : '?') : on(u, u0) ? 'left' : on(u, u1) ? 'right' : '?', at: alongV ? u : v, end, length: Math.hypot(b[0] - a[0], b[1] - a[1]) };
});
const PLANES = [
  { lx: 1, ly: 1, cos: 0, equal: true, u: [-10, 10], v: [-10, 10] }, { lx: 1.2, ly: 1.2, cos: 0.5, equal: true, u: [-10, 10], v: [-10, 10] },
  { lx: 1.2, ly: 1.2, cos: -0.5, equal: true, u: [-4, 6], v: [-3, 3] }, { lx: 1, ly: 1, cos: 0, equal: false, u: [0.1, 0.7], v: [-3, 3] },
];

test('ticks in: on the edges chosen, at the same values on opposite edges, inside the frame in an oblique plane too', () => {
  for (const plot of PLANES) {
    const L = layoutFigure(spec({ plot })), by = (side) => ticksOf(L).filter((t) => t.side === side).map((t) => Number(t.at.toFixed(9)) + 0);
    assert.ok(by('bottom').length >= 3 && by('left').length >= 3);
    assert.deepEqual(by('top'), by('bottom'));
    assert.deepEqual(by('right'), [], 'none on the right by default');
    assert.deepEqual(by('?'), []);
    for (const t of ticksOf(layoutFigure(spec({ plot, ticks: { right: true } })))) {
      const e = 1e-9, [u, v] = t.end;
      assert.ok(u >= plot.u[0] - e && u <= plot.u[1] + e && v >= plot.v[0] - e && v <= plot.v[1] + e, `${t.side} tick at ${t.at} ends at ${t.end}, inside`);
      close(t.length, 3.6, 1e-9, 'length');
    }
    for (const side of ['bottom', 'top', 'left', 'right']) {
      const none = { bottom: false, top: false, left: false, right: false }, only = ticksOf(layoutFigure(spec({ plot, ticks: { ...none, [side]: true } })));
      assert.ok(only.length >= 3 && only.every((t) => t.side === side), side);
      assert.equal(find(layoutFigure(spec({ plot, ticks: none })).items, (it) => it.cls === 'ticks').segs.length, 0);
    }
  }
});

test('ticks out: beyond the edges chosen, on the page, clear of the numbers and of the colorbar', () => {
  for (const plot of PLANES) for (const colorbarPosition of ['right', 'top']) for (const colorbar of [true, false]) {
    const all4 = { direction: 'out', bottom: true, top: true, left: true, right: true };
    const L = layoutFigure(spec({ plot, colorbarPosition, colorbar, widthMm: 120, ticks: all4, title: 'L = 0' })), segs = find(L.items, (it) => it.cls === 'ticks').segs;
    for (const [a, b] of segs) {
      const [u, v] = toUV(L, ...b), e = 1e-9;
      assert.ok(u < plot.u[0] - e || u > plot.u[1] + e || v < plot.v[0] - e || v > plot.v[1] + e, 'ends outside the frame');
      assert.ok(b[0] >= 0 && b[0] <= L.widthPt && b[1] >= 0 && b[1] <= L.heightPt, 'on the page');
      close(Math.hypot(b[0] - a[0], b[1] - a[1]), 3.6, 1e-9, 'length');
    }
    const bar = find(L.items, (it) => it.cls === 'colorbar-frame'), maxX = Math.max(...segs.map(([, b]) => b[0])), minY = Math.min(...segs.map(([, b]) => b[1]));
    // The 1.5 mm gap to the colorbar is from the ticks' ends.
    // (An oblique plane's right corner may have no tick: the gap is then wider by one.)
    const gap = COLORBAR_GAP_MM * PT_PER_MM;
    if (bar && colorbarPosition === 'right' && !plot.cos) close(bar.x - maxX, gap, 1e-9, 'gap');
    if (bar && colorbarPosition === 'right' && plot.cos) assert.ok(bar.x - maxX >= gap - 1e-9 && bar.x - maxX <= gap + 3.6 + 1e-9);
    if (bar && colorbarPosition === 'top') close(minY - (bar.y + bar.h), gap, 1e-9, 'gap');
    const title = find(L.items, (it) => it.id === 'title').items[0];
    assert.ok(title.y < minY, 'the title is above the ticks');
    const down = find(L.items, (it) => it.cls === 'tick-labels').items.filter((it) => it.anchor === 'middle');
    const maxY = Math.max(...segs.map(([, b]) => b[1]));
    assert.ok(down.every((it) => it.y - 0.72 * 9 >= maxY), 'the numbers are below the ticks');
    const beside = find(L.items, (it) => it.cls === 'tick-labels').items.filter((it) => it.anchor === 'end');
    for (const it of beside) {
      const tick = segs.find(([, b]) => Math.abs(b[1] - (it.y - 0.36 * 9)) < 1e-9 && b[0] < L.frame.corners[1][0]);
      assert.ok(it.x < tick[1][0] - 1, 'each number on the left is left of its tick');
    }
    // The room below the x title does not depend on the ticks.
    const below = (l) => l.heightPt - find(l.items, (it) => it.cls === 'axis-label x').y;
    close(below(L), below(layoutFigure(spec({ plot, colorbarPosition, colorbar, widthMm: 120 }))), 1e-9, 'room below the x title');
    assert.deepEqual(L.cutOff, []);
  }
});

test('ticks are plain black lines, in or out: the frame and they are all that is drawn before the numbers', () => {
  for (const plot of PLANES) for (const direction of ['in', 'out']) {
    const L = layoutFigure(spec({ plot, ticks: { direction, right: true } })), ticks = find(L.items, (it) => it.cls === 'ticks');
    assert.deepEqual([ticks.stroke, ticks.width, ticks.opacity], ['#000000', 0.5, undefined]);
    assert.deepEqual(find(L.items, (it) => it.id === 'axes').items.map((it) => it.cls).slice(0, 3), ['frame', 'ticks', 'tick-labels']);
  }
});

test('the numbers stay on the bottom and left whatever edges have ticks, nearer the frame without outward ticks', () => {
  const at = (ticks) => find(layoutFigure(spec({ plot: PLANES[0], ticks })).items, (it) => it.cls === 'tick-labels').items;
  const gapBelow = (ticks) => { const L = layoutFigure(spec({ plot: PLANES[0], ticks })); return at(ticks).find((it) => it.anchor === 'middle').y - (L.frame.y + L.frame.h); };
  const texts = (ticks) => at(ticks).map((it) => `${it.anchor} ${it.runs[0].text}`);
  for (const ticks of [{ bottom: false, left: false }, { top: false }, { right: true }, { direction: 'out', top: false }]) assert.deepEqual(texts(ticks), texts(undefined));
  // Out: below the tick (3.6 pt) and a gap of 0.4 em. In: a gap of 0.6 em, so the corner's two numbers stand apart.
  close(gapBelow({ direction: 'out' }), 3.6 + 3.6 + 0.72 * 9, 1e-9, 'out');
  close(gapBelow({}), 5.4 + 0.72 * 9, 1e-9, 'in');
  for (const plot of PLANES) for (const ticks of [{}, { direction: 'out' }]) {
    const items = find(layoutFigure(spec({ plot, ticks })).items, (it) => it.cls === 'tick-labels').items, x = items.find((it) => it.anchor === 'middle'), y = items.find((it) => it.anchor === 'end');
    assert.ok(x.y - 0.72 * 9 - y.y >= 0.2 * 9, 'the numbers at the corner are at least 0.2 em apart');
  }
  close(gapBelow({ direction: 'out', bottom: false }), gapBelow({}), 1e-9, 'no tick below: no room for one');
});

test('colorbar on the right: a 1.5 mm gap from the plot, as tall as it, ends labelled vmin and vmax', () => {
  const L = layoutFigure(spec({ plot: { lx: 1, ly: 1, cos: 0, equal: true, u: [-10, 10], v: [-10, 10] } }));
  const bar = find(L.items, (it) => it.cls === 'colorbar-frame');
  close(bar.x - (L.frame.x + L.frame.w), COLORBAR_GAP_MM * PT_PER_MM, 1e-9, 'gap');
  close(bar.y, L.frame.y, 1e-9, 'top'); close(bar.h, L.frame.h, 1e-9, 'height');
  const svg = figureSVG(L, RASTER);
  assert.match(svg, /<g id="colorbar" data-position="right">/);
  assert.match(svg, /<g class="colorbar-bar" data-scale="asinh" data-vmin="0" data-vmax="120" data-softening="3">/);
  const ends = [...svg.matchAll(/<text [^>]*class="cbar-end" data-value="([^"]+)">([^<]*)</g)].map((m) => [Number(m[1]), m[2]]);
  assert.deepEqual(ends, [[0, '0'], [120, '120']]);
  assert.match(svg, /<text [^>]*class="cbar-label"[^>]*>Intensity \(arb. units\)<\/text>/);
  // vmin at the bottom of the bar, vmax at the top.
  const endY = [...svg.matchAll(/<text x="[^"]+" y="([^"]+)" class="cbar-end"/g)].map((m) => Number(m[1]));
  assert.ok(endY[0] > endY[1]);
  for (const m of svg.matchAll(/<text x="([^"]+)"/g)) assert.ok(Number(m[1]) >= 0 && Number(m[1]) < L.widthPt);
});

test('colorbar on top: a 1.5 mm gap above the plot, along its top edge, vmin on the left', () => {
  for (const plot of [{ lx: 1, ly: 1, cos: 0, equal: true, u: [-10, 10], v: [-10, 10] }, spec().plot]) {
    const L = layoutFigure(spec({ plot, colorbarPosition: 'top' })), bar = find(L.items, (it) => it.cls === 'colorbar-frame');
    const [, , [tx1], [tx0, ty]] = L.frame.corners;
    close(ty - (bar.y + bar.h), COLORBAR_GAP_MM * PT_PER_MM, 1e-9, 'gap');
    close(bar.x, tx0, 1e-9, 'left'); close(bar.w, tx1 - tx0, 1e-9, 'width');
    assert.ok(bar.y > 0);
    const svg = figureSVG(L, RASTER);
    assert.match(svg, /<g id="colorbar" data-position="top">/);
    const ends = [...svg.matchAll(/<text x="([^"]+)" y="[^"]+" class="cbar-end" data-value="([^"]+)"/g)].map((m) => [Number(m[1]), Number(m[2])]);
    assert.deepEqual(ends.map((e) => e[1]), [0, 120]);
    assert.ok(ends[0][0] < ends[1][0]);
    for (const m of svg.matchAll(/<text x="([^"]+)" y="([^"]+)"/g)) assert.ok(Number(m[2]) > 0 && Number(m[1]) >= 0 && Number(m[1]) <= L.widthPt);
  }
});

test('colorbar hidden: nothing of it is drawn, and the plot takes its room on either side', () => {
  const plots = [
    { lx: 1, ly: 1, cos: 0, equal: true, u: [-10, 10], v: [-10, 10] }, spec().plot, { ...spec().plot, cos: -0.5 },
    // The last tick (0.75) short of the edge, and a region far wider than tall.
    { lx: 1, ly: 1, cos: 0, equal: false, u: [-0.76, 0.76], v: [-3, 3] }, { lx: 1, ly: 1, cos: 0, equal: true, u: [-10, 10], v: [-3, 3] },
  ];
  const log = { scale: 'log', min: 0.1, max: 1e6, soft: 1 }, bars = ['A', 'B'].map((letter) => ({ scale: log, lut: LUT, letter }));
  for (const plot of plots) for (const widthMm of [40, 89, 120]) for (const colorbarPosition of ['right', 'top']) {
    const where = `${plot.u} cos ${plot.cos}, ${widthMm} mm, ${colorbarPosition}`, s = spec({ plot, widthMm, colorbarPosition, bars });
    const off = layoutFigure({ ...s, colorbar: false });
    assert.equal(find(off.items, (it) => it.id === 'colorbar' || it.t === 'bands' || /cbar|colorbar/.test(it.cls ?? '')), null, where);
    assert.doesNotMatch(figureSVG(off, RASTER), /colorbar|cbar|cmap-/, where);
    // Its superscripts are gone with it, and no text is cut off at the edge it stood on.
    assert.equal(off.supPt, null, where);
    assert.deepEqual(off.cutOff, [], where);
    // Nothing of its position is left in the layout.
    assert.deepEqual(off.frame, layoutFigure({ ...s, colorbar: false, colorbarPosition: 'right' }).frame, where);
    const W = off.widthPt, right = W - (off.frame.x + off.frame.w);
    assert.ok(right < 12, `${where}: ${right} pt right of the plot`);
    let on;
    try { on = layoutFigure(s); } catch (err) { assert.match(err.message, /too small for its lettering/); continue; }
    if (colorbarPosition === 'right') assert.ok(off.frame.w > on.frame.w, `${where}: wider`);
    else assert.ok(off.heightPt < on.heightPt, `${where}: less tall`);
  }
  // Shown unless it is turned off, and turned on it is as without the option.
  assert.deepEqual(layoutFigure(spec({ colorbar: true })), layoutFigure(spec()));
});

test('colorbar hidden at a fixed height: the page stays, the plot is centred on it, never stretched', () => {
  const plot = { lx: 1, ly: 1, cos: 0, equal: true, u: [-10, 10], v: [-10, 10] };
  const L = layoutFigure(spec({ plot, heightMm: 120, colorbar: false }));
  close(L.heightMm, 120, 1e-9, 'height'); close(L.frame.w, L.frame.h, 1e-9, 'square');
});

test('colorbar ticks are placed by the norm on both sides, and the bands follow the LUT', () => {
  for (const scale of [{ scale: 'linear', min: 0, max: 50, soft: 1 }, { scale: 'log', min: 0.1, max: 1000, soft: 1 }, { scale: 'asinh', min: -20, max: 200, soft: 2 }]) {
    for (const colorbarPosition of ['right', 'top']) {
      const L = layoutFigure(spec({ colorbarPosition, bars: [{ scale, lut: LUT, letter: '' }] }));
      const bar = find(L.items, (it) => it.cls === 'colorbar-frame'), norm = scaler(scale);
      for (const k of all(L.items, (it) => it.cls === 'cbar-end' || it.cls === 'cbar-tick')) {
        const t = norm(k.data.value);
        if (colorbarPosition === 'right') close(k.y - 0.36 * 9, bar.y + bar.h - t * bar.h, 1e-9, `${scale.scale} ${k.data.value}`);
        else close(k.x, bar.x + t * bar.w, 1e-9, `${scale.scale} ${k.data.value}`);
      }
      assert.equal(find(L.items, (it) => it.t === 'bands').bands.length, 256);
    }
  }
});

test('own colour ranges: one colorbar per dataset, each with its letter', () => {
  const log = { scale: 'log', min: 0.1, max: 1000, soft: 1 };
  for (const colorbarPosition of ['right', 'top']) {
    const svg = figureSVG(layoutFigure(spec({ colorbarPosition, bars: [{ scale: log, lut: LUT, letter: 'A' }, { scale: { ...log, max: 50 }, lut: LUT, letter: 'B' }] })), RASTER);
    assert.equal((svg.match(/class="colorbar-bar"/g) ?? []).length, 2);
    assert.match(svg, /class="cbar-letter"[^>]*>A</);
    assert.match(svg, /class="cbar-letter"[^>]*>B</);
  }
  const big = figureSVG(layoutFigure(spec({ bars: [{ scale: { scale: 'log', min: 1, max: 1e6, soft: 1 }, lut: LUT }] })), RASTER);
  assert.match(big, /data-value="1000000">10<tspan dy="-3.78" font-size="6.3">6<\/tspan>/);
});

test('a narrow column with large lettering still fits; too small is an error', () => {
  const L = layoutFigure(spec({ widthMm: 57, fontPt: 12 }));
  assert.ok(L.heightMm > 20 && L.heightMm < 80);
  assert.throws(() => layoutFigure(spec({ widthMm: 12 })), /too small/);
  assert.throws(() => layoutFigure(spec({ widthMm: 89, heightMm: 8 })), /too small/);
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

test('PNG size: 1200 dpi by default, lowered only where a phone could not draw it', () => {
  assert.deepEqual(pngSize(89, 70, 600), { dpi: 600, width: 2102, height: 1654 });
  assert.deepEqual(pngSize(89, 70), { dpi: 1200, width: 4205, height: 3307 });
  const big = pngSize(183, 160);
  assert.equal(pngSize(183, 160, 1200, 1e9).dpi, 1200);
  assert.ok(big.dpi < 600 && big.width * big.height <= 16e6);
});

test('tick labels: all of them where they fit, else every 2nd, 4th, 5th … counted from 0', () => {
  const ticks = [-10, -5, 0, 5, 10], labelsAt = (w, size) => [...clearTicks(ticks, (t) => (w * (t + 10)) / 20, () => size)];
  assert.deepEqual(labelsAt(100, 12), ticks);
  assert.deepEqual(labelsAt(40, 12), [-10, 0, 10]);
  assert.deepEqual(labelsAt(20, 12), [0]);
  // Ticks that do not include 0: never none.
  assert.equal(clearTicks([3, 4], () => 0, () => 50).size, 1);
  assert.equal(clearTicks([], () => 0, () => 1).size, 0);
});

test('small panels: no label overlaps another, every text is on the page or named as cut off', () => {
  const square = { lx: 1, ly: 1, cos: 0, equal: true, u: [-10, 10], v: [-10, 10] };
  for (const [f, F] of [[7, 7], [9, 10]]) for (const j of JOURNALS) for (const size of j.sizes) for (const part of PARTS) {
    const widthMm = partWidthMm(size, part.id);
    for (const plot of [spec().plot, square]) for (const colorbarPosition of ['right', 'top']) {
      let L;
      try { L = layoutFigure(spec({ widthMm, plot, colorbarPosition, fontPt: f, labelPt: F })); } catch (err) { assert.match(err.message, /too small for its lettering/); continue; }
      const where = `${size.id} ${part.id} ${colorbarPosition} ${f}/${F} pt`, labels = find(L.items, (it) => it.cls === 'tick-labels').items;
      const x = labels.filter((it) => it.anchor === 'middle').map((it) => [it.x, estimateWidth(it.runs[0].text, f)]);
      for (let i = 1; i < x.length; i++) assert.ok(x[i][0] - x[i - 1][0] >= (x[i][1] + x[i - 1][1]) / 2, `${where}: x labels`);
      const y = labels.filter((it) => it.anchor === 'end').map((it) => it.y);
      for (let i = 1; i < y.length; i++) assert.ok(Math.abs(y[i] - y[i - 1]) >= f, `${where}: y labels`);
      const label = find(L.items, (it) => it.cls === 'cbar-label'), w = estimateWidth(label.runs[0].text, F);
      const [lo, hi, max] = label.rot ? [label.y - w / 2, label.y + w / 2, L.heightPt] : [label.x - w / 2, label.x + w / 2, L.widthPt];
      assert.equal(L.cutOff.includes('Intensity (arb. units)'), lo < -0.5 || hi > max + 0.5, `${where}: colorbar label`);
      if (w <= max) assert.ok(lo >= -1e-9 && hi <= max + 1e-9, `${where}: a label that fits is moved onto the page`);
      // The y title, slanted with the plane's edge: on the page or named, by its corners worked out here.
      const y0 = find(L.items, (it) => it.cls === 'axis-label y'), half = estimateWidth(y0.runs[0].text, F) / 2, rad = (y0.rot * Math.PI) / 180;
      const corners = [[-half, 0], [half, 0], [-half, -0.72 * F], [half, -0.72 * F]].map(([p, q]) => [y0.x + p * Math.cos(rad) - q * Math.sin(rad), y0.y + p * Math.sin(rad) + q * Math.cos(rad)]);
      const out = corners.some(([cx, cy]) => cx < -0.5 || cy < -0.5 || cx > L.widthPt + 0.5 || cy > L.heightPt + 0.5);
      if (out) assert.ok(L.cutOff.includes('K (r.l.u.)'), `${where}: the y title off the page is named`);
    }
  }
});

test('a slanted axis title is moved along its own edge onto a small page', () => {
  const L = layoutFigure(spec({ widthMm: 44.5, fontPt: 7 })), y = find(L.items, (it) => it.cls === 'axis-label y');
  assert.ok(Math.abs(y.rot) > 50 && Math.abs(y.rot) < 70, `slanted: ${y.rot}`);
  assert.deepEqual(L.cutOff.filter((t) => t === 'K (r.l.u.)'), []);
  // Still on the line of its own edge: the same distance from it as in a figure where it was not moved.
  const off = (l, it) => { const [[x0, y0], , , [x1, y1]] = l.frame.corners; return Math.abs((x1 - x0) * (it.y - y0) - (y1 - y0) * (it.x - x0)) / Math.hypot(x1 - x0, y1 - y0); };
  const big = layoutFigure(spec({ fontPt: 7 })), yBig = find(big.items, (it) => it.cls === 'axis-label y');
  close(off(L, y), off(big, yBig), 1e-6, 'distance from the edge');
});

test('a title wider than the page is named as cut off; at full column width nothing is', () => {
  assert.deepEqual(layoutFigure(spec()).cutOff, []);
  const title = 'A title that is far too long for a single column of a journal to hold on one line of it';
  assert.deepEqual(layoutFigure(spec({ title })).cutOff, [title]);
});

test('superscripts: the chosen smallest size, raised 0.42 of the text size', () => {
  const bars = [{ scale: { scale: 'log', min: 1e-5, max: 5e6, soft: 1 }, lut: LUT, letter: '' }];
  const svg = figureSVG(layoutFigure(spec({ bars, fontPt: 8, supMinPt: 6 })), RASTER);
  assert.match(svg, /<tspan dy="-3.36" font-size="6">6<\/tspan>/);
});
