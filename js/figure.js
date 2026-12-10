// The figure for publication (the Production tab): a slice laid out at its
// physical size, as a display list in pt that both the SVG and the PDF are drawn
// from (figure-pdf.js), so the two carry the same content. Everything is vector
// (axes, ticks, text, the HKL grid, the colorbar) except the slice itself, a
// raster made by rasterize() at the chosen dpi, nearest neighbour from the bins.
// Pure functions: app.js gathers what the view shows, production-ui.js the choices.

import { fontCss, fontName } from './fonts.js';
import { colorTicks, niceStep, niceTicks, scaler } from './scale.js';

/** Size of the tick labels (the axes' and the colorbar's) in pt: 9 by default. */
export const FONT_PT = { min: 4, max: 12, initial: 9 };
/** Size of the axis titles, the colorbar's label and the figure's title in pt: 10 by default. */
export const LABEL_PT = { min: 4, max: 12, initial: 10 };
/** The axes' ticks: pointing in (or 'out'), on the bottom, top and left edges by default. The numbers are always on the bottom and left. */
export const TICKS = { direction: 'in', bottom: true, top: true, left: true, right: false };
/** Line width in pt, for every line drawn: 0.5 by default. */
export const LINE_PT = { min: 0.25, max: 2, initial: 0.5 };
/** The raster's resolution: 1200 dpi by default. */
export const DPI = { choices: [300, 600, 1200, 2400], initial: 1200, min: 72, max: 4800 };
/** Page size bounds, in mm. */
export const WIDTH_MM = { min: 30, max: 250 };
export const HEIGHT_MM = { min: 20, max: 250 };
/** The tallest figure with the height from the aspect, in mm (Nature's page height for figures); a taller one is made narrower. */
export const MAX_AUTO_HEIGHT_MM = 170;
/** The gap between the plot and its colorbar, in mm. */
export const COLORBAR_GAP_MM = 1.5;
export const PT_PER_MM = 72 / 25.4;
export const MM_PER_IN = 25.4;

const MINUS = '−';
const esc = (s) => String(s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const num = (x) => String(Number(x.toFixed(3)));
const sig = (x, n) => Number(x.toPrecision(n));

/** The colorbar's default label: the file's quantity and units, else "Intensity (arb. units)" ("3D-ΔPDF" for real-space data). */
export function quantityLabel(quantity, signed = false) {
  const name = quantity?.name?.trim() || (signed ? '3D-ΔPDF' : 'Intensity');
  const units = quantity?.units?.trim() || 'arb. units';
  return `${name} (${units})`;
}

/**
 * A number as figure text: runs [{ text, sup }]. Plain with up to 3 significant
 * digits from 10⁻³ to below 10⁴, else m × 10ⁿ (10ⁿ alone for m = 1); a true minus sign.
 */
export function numberRuns(v) {
  if (v === 0) return [{ text: '0' }];
  const a = Math.abs(v), sign = v < 0 ? MINUS : '';
  if (a >= 1e-3 && a < 1e4) return [{ text: sign + String(sig(a, 3)) }];
  let e = Math.floor(Math.log10(a)), m = sig(a / 10 ** e, 3);
  if (m >= 10) { m = sig(m / 10, 3); e += 1; }
  const exp = (e < 0 ? MINUS : '') + Math.abs(e);
  return m === 1 ? [{ text: `${sign}10` }, { text: exp, sup: true }] : [{ text: `${sign}${m} × 10` }, { text: exp, sup: true }];
}
/** A number as plain text (superscript digits), as numberRuns() shows it. */
export function numberText(v) {
  const SUP = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', [MINUS]: '⁻' };
  return numberRuns(v).map((r) => (r.sup ? [...r.text].map((ch) => SUP[ch]).join('') : r.text)).join('');
}
/** An axis tick value: up to 3 decimals, true minus sign. */
const tickText = (x) => String(Number(x.toFixed(3))).replace('-', MINUS);

// Helvetica advance widths in em, for laying out text without a browser.
const WIDE = { '.': 0.278, ',': 0.278, ' ': 0.278, '(': 0.333, ')': 0.333, '−': 0.584, '-': 0.333, '×': 0.584, '=': 0.584, '/': 0.278, 'Å': 0.667, '⁻': 0.35, '|': 0.26, 'i': 0.222, 'l': 0.222, 'j': 0.222, 't': 0.278, 'f': 0.278, 'r': 0.333, 'I': 0.278, 'm': 0.833, 'w': 0.722, 'M': 0.833, 'W': 0.944 };
/** Estimated width of `text` at `size` pt: Helvetica's metrics, a little generous. */
export function estimateWidth(text, size) {
  let w = 0;
  for (const ch of String(text)) w += WIDE[ch] ?? (/[A-Z]/.test(ch) ? 0.68 : /[0-9]/.test(ch) ? 0.556 : 0.56);
  return 1.03 * w * size;
}
/** Superscripts: 70 % of the text size, but not below a smallest size (and never above the text's), raised 0.42 of the text size. */
export const SUP_SCALE = 0.7, SUP_RISE = 0.42;
export const supSize = (fontPt, minPt = 0) => Math.min(fontPt, Math.max(SUP_SCALE * fontPt, minPt));
export const runsWidth = (runs, size, measure, sup = SUP_SCALE * size) => runs.reduce((w, r) => w + measure(r.text, r.sup ? sup : size), 0);

/**
 * The colorbar's ticks for color settings `s` ({ scale, min, max, soft }) on a bar
 * `lengthPt` long with `fontPt` lettering: [{ v, t, runs, end, minor }], t from 0
 * (vmin) to 1 (vmax) by the same scaler as the image. Both ends are labelled with
 * vmin and vmax; the scale's own ticks (nice values on a linear scale, powers of
 * ten, and 0 on an asinh one) are labelled where their label stays clear of the
 * labels already placed, and drawn unlabelled where not. A log scale adds minor
 * ticks at 2–9 × 10ⁿ. `extent(runs)` is a label's length along the bar (a line
 * of text, 1.25 × fontPt, for a vertical bar; its width for a horizontal one).
 */
export function colorbarTicks(s, lengthPt, fontPt, extent = () => 1.25 * fontPt) {
  const norm = scaler(s);
  const end = (v, t) => ({ v, t, runs: numberRuns(v), end: true, minor: false });
  const ticks = [end(s.min, 0), end(s.max, 1)];
  for (const k of ticks) k.ext = extent(k.runs);
  for (const v of colorTicks(s)) {
    const t = norm(v);
    if (ticks.some((k) => Math.abs(k.t - t) < 1e-9)) continue;
    const runs = numberRuns(v), ext = extent(runs);
    const clear = ticks.every((k) => !k.runs || Math.abs(k.t - t) * lengthPt >= (k.ext + ext) / 2 - 1e-9);
    ticks.push({ v, t, runs: clear ? runs : null, end: false, minor: false, ext });
  }
  if (s.scale === 'log') {
    for (let e = Math.floor(Math.log10(s.min)); e <= Math.ceil(Math.log10(s.max)); e++) {
      for (let m = 2; m <= 9; m++) {
        const v = m * 10 ** e;
        if (v > s.min && v < s.max) ticks.push({ v, t: norm(v), runs: null, end: false, minor: true });
      }
    }
  }
  for (const k of ticks) delete k.ext;
  return ticks.sort((a, b) => a.t - b.t);
}

/**
 * The colorbar's colour bands: LUT entry j (of 256) is drawn from t = (j − ½)/255
 * (0 for j = 0) to the bar's end, each over the last, so each entry shows exactly
 * where the image maps a value to it (round(t × 255), as app.js colours the
 * slice), with no seams. Runs of one colour are drawn once. Returns [{ t, rgb }].
 */
export function colorbarBands(lut) {
  const out = [];
  let last = '';
  for (let j = 0; j < 256; j++) {
    const rgb = [lut[3 * j], lut[3 * j + 1], lut[3 * j + 2]], key = rgb.join();
    if (key === last) continue;
    last = key;
    out.push({ t: j === 0 ? 0 : (j - 0.5) / 255, rgb });
  }
  return out;
}

const hexOf = (rgb) => `#${rgb.map((x) => x.toString(16).padStart(2, '0')).join('')}`;
const rgbOf = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/**
 * The figure laid out on its page. `spec`:
 * - widthMm; heightMm (null: from the plot's aspect, keeping the plane's metric)
 * - scale: the largest scale the plot is drawn at, in pt per unit of the plane's metric (matchedScale();
 *   without it the plot fills its room). A plot smaller than its room is centred in it. Only for a plane
 *   with a metric (plot.equal): one without has no scale to match, and is stretched to its room
 * - fontPt (tick labels), labelPt (axis titles, colorbar label, title; fontPt without it),
 *   supMinPt (the smallest a superscript is set), font (a name, fonts.js), lineWidthPt,
 *   background ('white' | 'transparent')
 * - ticks: { direction ('in' | 'out'), bottom, top, left, right } (TICKS without it)
 * - title ('' for none), colorbar (false: none drawn, and no room kept for one),
 *   colorbarLabel, colorbarPosition ('right' | 'top')
 * - plot: { lx, ly, cos, equal, u: [u0, u1], v: [v0, v1] }: the plane's geometry
 *   (nexus.js planeGeometry) and the region shown, in axis units, exactly
 * - xLabel, yLabel: axis titles with units
 * - grid: { show, name } for lines at whole-number u and v (the HKL grid)
 * - splitLines: [[[u, v], [u, v]], ...] between compared datasets; tags: [{ letter, corner }]
 * - bars: [{ scale: { scale, min, max, soft }, lut (256 RGB triplets), letter }]
 * - missing: the no-data colour; description: text for the file's <desc>
 * `measure(text, sizePt)` gives text widths (estimateWidth() by default).
 * Returns { widthPt, heightPt, widthMm, heightMm, frame: { x, y, w, h, corners }, map, items, ... }:
 * `items` is the display list in pt (y down), `frame` the plot area, and `map` the plane's
 * placement on the page (toUV() inverts it); `unitMm` is the length on the page of one unit of u
 * and of v, each along its own axis; `supPt` is the superscripts' size (null without any), `cutOff`
 * the texts that do not fit on the page.
 */
export function layoutFigure(spec, measure = estimateWidth) {
  // f: the tick labels' size, F: the axis titles'.
  const f = spec.fontPt ?? FONT_PT.initial, F = spec.labelPt ?? spec.fontPt ?? LABEL_PT.initial, lw = spec.lineWidthPt ?? LINE_PT.initial;
  const sup = supSize(f, spec.supMinPt);
  const pad = 0.4 * f, tick = Math.max(2.5, 0.4 * f), barW = Math.max(4, 0.9 * f);
  const ticksOn = { ...TICKS, ...spec.ticks }, inward = ticksOn.direction !== 'out';
  // The room outward ticks take beyond each edge of the plot; inward ones take none.
  const out = Object.fromEntries(['bottom', 'top', 'left', 'right'].map((side) => [side, !inward && ticksOn[side] ? tick : 0]));
  const W = spec.widthMm * PT_PER_MM;
  const { lx, ly, cos, equal } = spec.plot, [u0, u1] = spec.plot.u, [v0, v1] = spec.plot.v;
  if (!(u1 > u0 && v1 > v0)) throw new Error('Each region needs its minimum below its maximum.');
  const sin = Math.sqrt(Math.max(0, 1 - cos * cos));
  const wx = (u, v) => lx * u + ly * cos * v, wy = (v) => ly * sin * v;
  const box = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
  const xs = box.map(([u, v]) => wx(u, v)), ys = box.map(([, v]) => wy(v));
  const xmin = Math.min(...xs), xmax = Math.max(...xs), ymin = Math.min(...ys), ymax = Math.max(...ys);

  // Ticks as on screen: axes that share a scale share a step.
  const step = equal ? Math.max(niceStep(Math.min(u1 - u0, v1 - v0) / 5), niceStep(Math.max(u1 - u0, v1 - v0) / 10)) : null;
  const xTicks = niceTicks(u0, u1, 5, step), yTicks = niceTicks(v0, v1, 5, step);
  const yTickW = Math.max(0, ...yTicks.map((t) => measure(tickText(t), f)));

  const bars = spec.colorbar === false ? [] : spec.bars, right = spec.colorbarPosition !== 'top';
  const gap = COLORBAR_GAP_MM * PT_PER_MM + (right ? out.right : out.top);
  const lettered = bars.some((b) => b.letter);
  const labelW = (k) => runsWidth(k.runs, f, measure, sup);
  const hExtent = (runs) => runsWidth(runs, f, measure, sup) + 0.6 * f;
  const ticksFor = (bar, len) => colorbarTicks(bar.scale, len, f, right ? undefined : hExtent);

  // Margins (pt). Left: y title, tick labels, ticks. Bottom: ticks, tick labels, x title.
  const left = pad + F + 1.2 * pad + yTickW + pad + out.left;
  // Without ticks below it, the x numbers stand a little lower, clear of the y number at the corner.
  const xPad = out.bottom ? pad : 1.5 * pad;
  const bottom = out.bottom + xPad + f + 1.2 * pad + F + pad;
  const titleH = spec.title ? 2 * F : 0;
  // A colorbar on the right: per bar, the gap, the bar, ticks and labels; the label once, after the last.
  const blockW = (ticks) => barW + tick + pad + Math.max(0, ...ticks.filter((k) => k.runs).map(labelW));
  // A colorbar on top: per bar, the gap (0.8 em between bars), the bar, ticks and a line of labels; the label once, above.
  const blockH = barW + tick + pad + f;
  const marginsFor = (len) => {
    if (!bars.length) {
      // No colorbar: room only for the part of an x tick label past the plot's right edge (`len` is its width).
      const over = Math.max(0, ...xTicks.map((t) => measure(tickText(t), f) / 2 - ((xmax - wx(t, v0)) * len) / (xmax - xmin)));
      return { top: titleH + 0.8 * f + out.top, right: Math.max(pad + out.right, over) + 0.2 * f };
    }
    if (right) {
      const r = bars.reduce((w, b, i) => w + (i ? COLORBAR_GAP_MM * PT_PER_MM : gap) + blockW(ticksFor(b, len)), 0) + 1.2 * pad + F + pad;
      return { top: titleH + Math.max(lettered ? 1.7 * f : 0.8 * f, 0.8 * f + out.top), right: r };
    }
    const lastX = xTicks.length && Math.abs(xTicks.at(-1) - u1) < 1e-9 ? measure(tickText(xTicks.at(-1)), f) / 2 : 0;
    const endW = Math.max(0, ...bars.map((b) => runsWidth(numberRuns(b.scale.max), f, measure, sup) / 2));
    const stack = gap + bars.length * blockH + (bars.length - 1) * 0.8 * f;
    return { top: titleH + pad + F + 1.2 * pad + stack, right: Math.max(pad + out.right, lastX, endW) + 0.2 * f };
  };

  // The plot area: the plane's metric kept (a plane whose axes share units is never stretched).
  const ratio = equal ? (xmax - xmin) / (ymax - ymin) : 1;
  const fixedH = spec.heightMm ? spec.heightMm * PT_PER_MM : null;
  const most = equal && spec.scale > 0 ? spec.scale * (xmax - xmin) : Infinity;
  let m = marginsFor(100), aw, ah, shiftX = 0, shiftY = 0, H, scaled = false;
  const place = () => {
    const availW = W - left - m.right;
    shiftX = shiftY = 0;
    if (fixedH == null) {
      aw = availW;
      ah = aw / ratio;
      const maxH = MAX_AUTO_HEIGHT_MM * PT_PER_MM - m.top - bottom;
      if (ah > maxH) { ah = maxH; aw = ah * ratio; shiftX = (availW - aw) / 2; }
      H = m.top + ah + bottom;
    } else {
      H = fixedH;
      const availH = H - m.top - bottom;
      if (!(availH > 10)) { aw = availW; ah = availH; } else if (!equal) { aw = availW; ah = availH; } else if (availW / availH > ratio) {
        ah = availH; aw = ah * ratio; shiftX = (availW - aw) / 2;
      } else { aw = availW; ah = aw / ratio; shiftY = (availH - ah) / 2; }
    }
    // The scale given: never above what fits, so nothing leaves the page.
    scaled = aw > most;
    if (scaled) {
      ah *= most / aw;
      aw = most;
      shiftX = (availW - aw) / 2;
      if (fixedH == null) H = m.top + ah + bottom;
      else shiftY = (H - m.top - bottom - ah) / 2;
    }
  };
  place();
  m = marginsFor(bars.length && right ? ah : aw);
  place();
  if (!(aw > 10 && ah > 10)) {
    throw new Error(scaled ? 'At the scale of the other slices this plot is too small to draw: give it a larger region, or turn off the same scale.'
      : 'The figure is too small for its lettering: choose a larger size or a smaller font.');
  }

  const sx = aw / (xmax - xmin), sy = ah / (ymax - ymin);
  const fx = left + shiftX, fy = m.top + shiftY;
  const ox = fx - sx * xmin, oy = fy + sy * ymax;
  const P = (u, v) => [ox + sx * wx(u, v), oy - sy * wy(v)];
  const corners = box.map(([u, v]) => P(u, v));
  const map = { ox, oy, sx, sy, lx, ly, cos, sin };

  const text = (runs, x, y, o = {}) => ({ t: 'text', runs, x, y, anchor: o.anchor ?? 'start', rot: o.rot ?? 0, bold: !!o.bold, cls: o.cls, data: o.data, fill: o.fill, size: o.size ?? f });
  const items = [];
  if (spec.background !== 'transparent') items.push({ t: 'rect', id: 'background', x: 0, y: 0, w: W, h: H, fill: '#ffffff' });

  // The data: the no-data colour over the region, the raster over it (clipped to the frame), the HKL grid, split lines, tags.
  const plot = [{ t: 'poly', cls: 'no-data', pts: corners, fill: spec.missing ?? '#e8ecf1' }];
  plot.push({ t: 'raster', x: fx, y: fy, w: aw, h: ah, clip: corners });
  if (spec.grid?.show) {
    // A light line on a faint dark one; none along an axis whose lines would be closer than 3 pt.
    const gapU = (sx * lx * sy * sin) / Math.hypot(sx * cos, sy * sin), gapV = sy * ly * sin, segs = [];
    if (gapU >= 3) for (let n = Math.ceil(u0); n <= u1; n++) segs.push([P(n, v0), P(n, v1)]);
    if (gapV >= 3) for (let n = Math.ceil(v0); n <= v1; n++) segs.push([P(u0, n), P(u1, n)]);
    if (segs.length) {
      plot.push({ t: 'g', id: 'hkl-grid', title: spec.grid.name ?? 'HKL grid', items: [
        { t: 'segs', segs, stroke: '#121821', opacity: 0.28, width: 2 * lw },
        { t: 'segs', segs, stroke: '#ffffff', opacity: 0.6, width: lw },
      ] });
    }
  }
  if (spec.splitLines?.length) {
    const segs = spec.splitLines.map(([a, b]) => [P(...a), P(...b)]);
    plot.push({ t: 'g', id: 'dataset-split', items: [
      { t: 'segs', segs, stroke: '#121821', opacity: 0.75, width: 3 * lw },
      { t: 'segs', segs, stroke: '#ffffff', opacity: 1, width: 1.6 * lw },
    ] });
  }
  for (const tag of spec.tags ?? []) {
    // The dataset's letter in a dark square inside its corner of the region.
    const [cx, cy] = corners[tag.corner], s = 1.5 * f, inset = 0.5 * f;
    const x = tag.corner === 1 || tag.corner === 2 ? cx - inset - s : cx + inset, y = tag.corner >= 2 ? cy + inset : cy - inset - s;
    plot.push({ t: 'g', cls: 'dataset-tag', items: [
      { t: 'rect', x, y, w: s, h: s, fill: '#121821' },
      text([{ text: tag.letter }], x + s / 2, y + s / 2 + 0.36 * f, { anchor: 'middle', bold: true, fill: '#ffffff' }),
    ] });
  }
  items.push({ t: 'g', id: 'plot', data: { 'region-u': `${u0} ${u1}`, 'region-v': `${v0} ${v1}` }, items: plot });

  // Axes: the frame, the ticks on the edges chosen, the tick labels (bottom and left) and the axis titles.
  const axes = [];
  const tickSegs = [], labels = [];
  const xLabels = clearTicks(xTicks, (t) => P(t, v0)[0], (t) => measure(tickText(t), f) + 0.25 * f);
  const yLabels = clearTicks(yTicks, (t) => P(u0, t)[1], () => 1.05 * f);
  // An inward tick runs along the other axis, so in an oblique plane it stays inside the frame; an outward one is upright
  // on the bottom and top and level on the left and right. `to`: its direction (inward) from the edge, on the page.
  const upV = [corners[3][0] - corners[0][0], corners[3][1] - corners[0][1]], vLen = Math.hypot(...upV);
  const alongV = [upV[0] / vLen, upV[1] / vLen];
  const tickAt = (side, [a, b], to, outward) => {
    if (!ticksOn[side]) return;
    const [dx, dy] = inward ? to : outward;
    tickSegs.push([[a, b], [a + tick * dx, b + tick * dy]]);
  };
  for (const t of xTicks) {
    const [a, b] = P(t, v0);
    tickAt('bottom', [a, b], alongV, [0, 1]);
    tickAt('top', P(t, v1), [-alongV[0], -alongV[1]], [0, -1]);
    if (xLabels.has(t)) labels.push(text([{ text: tickText(t) }], a, b + out.bottom + xPad + 0.72 * f, { anchor: 'middle' }));
  }
  for (const t of yTicks) {
    const [a, b] = P(u0, t);
    tickAt('left', [a, b], [1, 0], [-1, 0]);
    tickAt('right', P(u1, t), [-1, 0], [1, 0]);
    if (yLabels.has(t)) labels.push(text([{ text: tickText(t) }], a - out.left - pad, b + 0.36 * f, { anchor: 'end' }));
  }
  axes.push({ t: 'poly', cls: 'frame', pts: corners, stroke: '#000000', width: lw });
  axes.push({ t: 'segs', cls: 'ticks', segs: tickSegs, stroke: '#000000', width: lw });
  axes.push({ t: 'g', cls: 'tick-labels', items: labels });
  const [bx, by] = P((u0 + u1) / 2, v0);
  axes.push(text([{ text: spec.xLabel }], bx, by + out.bottom + xPad + f + 1.2 * pad + 0.72 * F, { anchor: 'middle', cls: 'axis-label x', size: F }));
  // The y title runs along the left edge (slanted with it in an oblique plane), outside the tick labels.
  const [ax0, ay0] = P(u0, v0), [ax1, ay1] = P(u0, v1);
  const len = Math.hypot(ax1 - ax0, ay1 - ay0), nx = (ay1 - ay0) / len, ny = -(ax1 - ax0) / len;
  const off = out.left + pad + yTickW + 1.2 * pad + 0.28 * F, angle = (Math.atan2(ay1 - ay0, ax1 - ax0) * 180) / Math.PI;
  axes.push(text([{ text: spec.yLabel }], (ax0 + ax1) / 2 + off * nx, (ay0 + ay1) / 2 + off * ny, { anchor: 'middle', rot: angle, cls: 'axis-label y', size: F }));
  items.push({ t: 'g', id: 'axes', items: axes });

  // Colorbars, directly beside the plot: as tall as it on the right, as wide as its top edge on top.
  const cb = [], fx1 = fx + aw, fy1 = fy + ah;
  const barGroup = (bar, i, rect, ticks, at, horizontal) => {
    const segs = [], tl = [];
    for (const k of ticks) {
      const p = at(k.t), tl0 = k.minor ? 0.6 * tick : tick;
      if (horizontal) {
        segs.push([[p, rect.y], [p, rect.y - tl0]]);
        if (k.runs) tl.push(text(k.runs, p, rect.y - tick - pad, { anchor: 'middle', cls: k.end ? 'cbar-end' : 'cbar-tick', data: { value: k.v } }));
      } else {
        segs.push([[rect.x + rect.w, p], [rect.x + rect.w + tl0, p]]);
        if (k.runs) tl.push(text(k.runs, rect.x + rect.w + tick + pad, p + 0.36 * f, { cls: k.end ? 'cbar-end' : 'cbar-tick', data: { value: k.v } }));
      }
    }
    const letter = !bar.letter ? [] : horizontal
      ? [text([{ text: bar.letter }], rect.x - 0.5 * f, rect.y + rect.h / 2 + 0.36 * f, { anchor: 'end', bold: true, cls: 'cbar-letter' })]
      : [text([{ text: bar.letter }], rect.x + rect.w / 2, rect.y - 0.5 * f, { anchor: 'middle', bold: true, cls: 'cbar-letter' })];
    const data = { scale: bar.scale.scale, vmin: bar.scale.min, vmax: bar.scale.max };
    if (bar.scale.scale === 'asinh') data.softening = bar.scale.soft;
    return { t: 'g', cls: 'colorbar-bar', data, items: [
      { t: 'bands', ...rect, dir: horizontal ? 'right' : 'up', bands: colorbarBands(bar.lut), id: `cmap-${i}` },
      { t: 'rect', cls: 'colorbar-frame', ...rect, stroke: '#000000', width: lw },
      { t: 'segs', segs, stroke: '#000000', width: lw },
      ...tl, ...letter,
    ] };
  };
  if (bars.length && right) {
    let x = fx1;
    bars.forEach((bar, i) => {
      x += i ? COLORBAR_GAP_MM * PT_PER_MM : gap;
      const ticks = ticksFor(bar, ah), rect = { x, y: fy, w: barW, h: ah };
      cb.push(barGroup(bar, i, rect, ticks, (t) => fy1 - t * ah, false));
      x += blockW(ticks);
    });
    cb.push(text([{ text: spec.colorbarLabel }], x + 1.2 * pad + 0.72 * F, (fy + fy1) / 2, { anchor: 'middle', rot: -90, cls: 'cbar-label', size: F }));
  } else if (bars.length) {
    // Along the top edge of the frame (which an oblique plane shifts sideways).
    const [tx0] = corners[3], [tx1] = corners[2], width = tx1 - tx0;
    let y = fy;
    bars.forEach((bar, i) => {
      y -= (i ? 0.8 * f : gap) + barW;
      const rect = { x: tx0, y, w: width, h: barW };
      cb.push(barGroup(bar, i, rect, ticksFor(bar, width), (t) => tx0 + t * width, true));
      y -= tick + pad + f;
    });
    cb.push(text([{ text: spec.colorbarLabel }], (tx0 + tx1) / 2, y - 1.2 * pad - 0.28 * F, { anchor: 'middle', cls: 'cbar-label', size: F }));
  }
  if (bars.length) items.push({ t: 'g', id: 'colorbar', data: { position: right ? 'right' : 'top' }, items: cb });

  if (spec.title) items.push({ t: 'g', id: 'title', items: [text([{ text: spec.title }], fx, 1.25 * F, { bold: true, size: F })] });

  // An axis title or colorbar label longer than its edge is moved along itself back onto the page (it may stand off
  // centre); texts that still do not fit are named, so no figure is saved with a cut-off label unnoticed.
  const texts = [];
  const walk = (list) => { for (const it of list) if (it.t === 'text') texts.push(it); else if (it.items) walk(it.items); };
  walk(items);
  const boxOf = (it) => textBox(it, it.size, runsWidth(it.runs, it.size, measure, sup));
  for (const it of texts.filter((x) => /axis-label|cbar-label/.test(x.cls ?? ''))) {
    // The smallest move along the text's own direction that brings its box onto the page, if there is one.
    const [x0, y0, x1, y1] = boxOf(it), a = ((it.rot ?? 0) * Math.PI) / 180, dx = Math.cos(a), dy = Math.sin(a);
    let lo = -Infinity, hi = Infinity;
    for (const [from, to, max, d] of [[x0, x1, W, dx], [y0, y1, H, dy]]) {
      if (Math.abs(d) < 1e-9) continue;
      const p = -from / d, q = (max - to) / d;
      // The box longer than the page: no move helps (lo above hi).
      if (to - from > max) lo = Infinity;
      lo = Math.max(lo, Math.min(p, q));
      hi = Math.min(hi, Math.max(p, q));
    }
    const move = lo > hi ? 0 : Math.min(Math.max(0, lo), hi);
    it.x += move * dx;
    it.y += move * dy;
  }
  const cutOff = texts.filter((it) => {
    const [x0, y0, x1, y1] = boxOf(it);
    return x0 < -0.5 || y0 < -0.5 || x1 > W + 0.5 || y1 > H + 0.5;
  }).map((it) => it.runs.map((r) => r.text).join(''));

  return {
    widthPt: W, heightPt: H, widthMm: spec.widthMm, heightMm: H / PT_PER_MM,
    supPt: texts.some((it) => it.runs.some((r) => r.sup)) ? sup : null, supSize: sup, cutOff,
    fontPt: f, labelPt: F, lineWidthPt: lw, ticks: ticksOn, font: fontName(spec.font), background: spec.background,
    region: { u: [u0, u1], v: [v0, v1] }, frame: { x: fx, y: fy, w: aw, h: ah, corners }, map,
    unitMm: { u: (sx * lx) / PT_PER_MM, v: Math.hypot(sx * ly * cos, sy * ly * sin) / PT_PER_MM },
    missing: spec.missing ?? '#e8ecf1', description: spec.description ?? '', items,
  };
}

/**
 * The one scale at which every figure of `specs` (planes of one metric, see layoutFigure()) fits its
 * page, so a unit of an axis they share is as long on each: { scale (pt per unit of the metric),
 * by (the index of the figure with the least room, which sets it), heightMm (the tallest page's) }.
 * A figure that cannot be drawn on its page at all has no say; null when none can.
 */
export function matchedScale(specs, measure = estimateWidth) {
  const drawn = (spec, scale) => { try { return layoutFigure({ ...spec, scale }, measure); } catch { return null; } };
  let scale = Infinity, by = -1;
  // Again at the scale found: a plot drawn smaller can have less room (without a colorbar, its last number reaches further past its edge).
  for (let pass = 0, last = null; last !== scale && pass < 20; pass++) {
    last = scale;
    specs.forEach((spec, i) => {
      const s = drawn(spec, scale)?.map.sx ?? Infinity;
      if (s < scale * (1 - 1e-12)) { scale = s; by = i; }
    });
  }
  if (by < 0) return null;
  return { scale, by, heightMm: Math.max(...specs.map((spec) => drawn(spec, scale)?.heightMm ?? 0)) };
}

/**
 * The axis ticks to label: all of them, or on a small plot every 2nd, 4th, 5th, 10th ... (counted
 * from 0, so 0 keeps its label), the first choice whose labels stay clear of each other. `at(t)`
 * is a tick's place along the axis and `size(t)` its label's extent there, in pt.
 */
export function clearTicks(ticks, at, size) {
  const step = ticks.length > 1 ? Math.min(...ticks.slice(1).map((t, i) => t - ticks[i])) : 1;
  let kept = ticks;
  for (const k of [1, 2, 4, 5, 10, 20, 50, 100]) {
    kept = ticks.filter((t) => Math.round(t / step) % k === 0);
    if (kept.length < 2 || kept.every((t, i) => !i || Math.abs(at(t) - at(kept[i - 1])) >= (size(t) + size(kept[i - 1])) / 2 - 1e-9)) break;
  }
  return new Set(kept.length ? kept : ticks.slice(0, 1));
}

/** A text item's box on the page, [x0, y0, x1, y1] in pt: from 0.72 em above its baseline to 0.22 em below. */
export function textBox(it, fontPt, width) {
  const l = it.anchor === 'middle' ? -width / 2 : it.anchor === 'end' ? -width : 0, a = ((it.rot ?? 0) * Math.PI) / 180;
  const pts = [[l, -0.72 * fontPt], [l + width, -0.72 * fontPt], [l, 0.22 * fontPt], [l + width, 0.22 * fontPt]]
    .map(([x, y]) => [it.x + x * Math.cos(a) - y * Math.sin(a), it.y + x * Math.sin(a) + y * Math.cos(a)]);
  return [Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))];
}

/** The plane coordinates (u, v) of page point (x, y) in pt: the inverse of the layout's placement. */
export function toUV(layout, x, y) {
  const { ox, oy, sx, sy, lx, ly, cos, sin } = layout.map;
  const v = (oy - y) / (sy * ly * sin);
  return [((x - ox) / sx - ly * cos * v) / lx, v];
}

/** The raster's pixels: the plot area's physical size times `dpi`. */
export function rasterSize(layout, dpi) {
  const px = (pt) => Math.max(1, Math.round((pt / 72) * dpi));
  return { width: px(layout.frame.w), height: px(layout.frame.h), dpi };
}

/** Is (u, v) inside polygon `poly` ([[u, v], ...]), edges included? */
function inside(poly, u, v) {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ui, vi] = poly[i], [uj, vj] = poly[j];
    // On an edge counts as inside (a split line belongs to both parts; the first one listed wins).
    const cross = (uj - ui) * (v - vi) - (vj - vi) * (u - ui);
    if (Math.abs(cross) < 1e-12 && u >= Math.min(ui, uj) - 1e-12 && u <= Math.max(ui, uj) + 1e-12 && v >= Math.min(vi, vj) - 1e-12 && v <= Math.max(vi, vj) + 1e-12) return true;
    if ((vi > v) !== (vj > v) && u < ((uj - ui) * (v - vi)) / (vj - vi) + ui) hit = !hit;
  }
  return hit;
}

/**
 * The slice as RGBA pixels over the plot area (`size` from rasterSize()), each
 * pixel the colour of the bin under its centre: nearest neighbour, no smoothing.
 * `layers`: [{ values, rows, cols, x: [first, last edge], y: [...], clip (a polygon
 * in u, v, or null for all), scale: { scale, min, max, soft }, lut }]; a value maps
 * to LUT entry round(t × 255), as app.js colours the views. Pixels in the region
 * without a bin or a value get the no-data colour; pixels outside the region (the
 * corners of an oblique plane's box) are transparent.
 */
export function rasterize(layout, layers, size) {
  const { width, height } = size, out = new Uint8ClampedArray(width * height * 4);
  const [u0, u1] = layout.region.u, [v0, v1] = layout.region.v, { x: fx, y: fy, w, h } = layout.frame;
  const { ox, oy, sx, sy, lx, ly, cos, sin } = layout.map;
  const missing = rgbOf(layout.missing), eps = 1e-9 * Math.max(u1 - u0, v1 - v0);
  const prep = layers.map((l) => ({ ...l, norm: scaler(l.scale), du: l.cols / (l.x[1] - l.x[0]), dv: l.rows / (l.y[1] - l.y[0]) }));
  for (let j = 0; j < height; j++) {
    const y = fy + ((j + 0.5) * h) / height, v = (oy - y) / (sy * ly * sin);
    for (let i = 0; i < width; i++) {
      const x = fx + ((i + 0.5) * w) / width, u = ((x - ox) / sx - ly * cos * v) / lx, o = 4 * (j * width + i);
      if (u < u0 - eps || u > u1 + eps || v < v0 - eps || v > v1 + eps) continue;
      const l = prep.length === 1 ? prep[0] : prep.find((p) => !p.clip || inside(p.clip, u, v));
      let rgb = missing;
      if (l) {
        const c = Math.floor((u - l.x[0]) * l.du), r = Math.floor((v - l.y[0]) * l.dv);
        if (c >= 0 && c < l.cols && r >= 0 && r < l.rows) {
          const val = l.values[r * l.cols + c];
          if (val === val) {
            const k = Math.round(l.norm(val) * 255) * 3;
            rgb = [l.lut[k], l.lut[k + 1], l.lut[k + 2]];
          }
        }
      }
      out[o] = rgb[0]; out[o + 1] = rgb[1]; out[o + 2] = rgb[2]; out[o + 3] = 255;
    }
  }
  return out;
}

// ---- SVG -----------------------------------------------------------------------------

function svgText(it, layout) {
  // dy in pt, not em: an em in a tspan is the tspan's own smaller size, which would raise it less than the PDF does.
  const body = it.runs.map((r) => (r.sup ? `<tspan dy="-${num(SUP_RISE * layout.fontPt)}" font-size="${num(layout.supSize)}">${esc(r.text)}</tspan>` : esc(r.text))).join('');
  const attrs = [`x="${num(it.x)}"`, `y="${num(it.y)}"`];
  if (it.cls) attrs.push(`class="${it.cls}"`);
  for (const [k, v] of Object.entries(it.data ?? {})) attrs.push(`data-${k}="${esc(v)}"`);
  if (it.anchor !== 'start') attrs.push(`text-anchor="${it.anchor}"`);
  if (it.size !== layout.fontPt) attrs.push(`font-size="${num(it.size)}"`);
  if (it.bold) attrs.push('font-weight="bold"');
  if (it.fill) attrs.push(`fill="${it.fill}"`);
  if (it.rot) attrs.push(`transform="rotate(${num(it.rot)} ${num(it.x)} ${num(it.y)})"`);
  return `<text ${attrs.join(' ')}>${body}</text>`;
}
const pts = (p) => p.map(([x, y]) => `${num(x)},${num(y)}`).join(' ');
const segsD = (segs) => segs.map(([[a, b], [c, d]]) => `M${num(a)} ${num(b)}L${num(c)} ${num(d)}`).join('');
const strokeAttrs = (it) => (it.stroke ? ` stroke="${it.stroke}" stroke-width="${num(it.width)}"${it.opacity != null && it.opacity !== 1 ? ` stroke-opacity="${it.opacity}"` : ''}` : '');

/**
 * The layout as an SVG document, `widthMm` × `heightMm` with a viewBox in pt.
 * `raster`: { href, width, height, dpi } (the PNG of rasterize()'s pixels).
 */
export function figureSVG(layout, raster) {
  const defs = [];
  const draw = (it) => {
    switch (it.t) {
      case 'g': {
        const attrs = [it.id ? ` id="${it.id}"` : '', it.cls ? ` class="${it.cls}"` : '',
          ...Object.entries(it.data ?? {}).map(([k, v]) => ` data-${k}="${esc(v)}"`)].join('');
        return `<g${attrs}>${it.title ? `<title>${esc(it.title)}</title>` : ''}${it.items.map(draw).join('')}</g>`;
      }
      case 'rect':
        return `<rect${it.id ? ` id="${it.id}"` : ''}${it.cls ? ` class="${it.cls}"` : ''} x="${num(it.x)}" y="${num(it.y)}" width="${num(it.w)}" height="${num(it.h)}" fill="${it.fill ?? 'none'}"${strokeAttrs(it)}/>`;
      case 'poly':
        return `<polygon${it.cls ? ` class="${it.cls}"` : ''} points="${pts(it.pts)}" fill="${it.fill ?? 'none'}"${strokeAttrs(it)}${it.stroke ? ' stroke-linejoin="miter"' : ''}/>`;
      case 'segs':
        return it.segs.length ? `<path${it.cls ? ` class="${it.cls}"` : ''} d="${segsD(it.segs)}" fill="none"${strokeAttrs(it)}/>` : '';
      case 'text':
        return svgText(it, layout);
      case 'bands': {
        const rects = it.bands.map(({ t, rgb }) => (it.dir === 'up'
          ? `<rect x="${num(it.x)}" y="${num(it.y)}" width="${num(it.w)}" height="${num((1 - t) * it.h)}" fill="${hexOf(rgb)}"/>`
          : `<rect x="${num(it.x + t * it.w)}" y="${num(it.y)}" width="${num((1 - t) * it.w)}" height="${num(it.h)}" fill="${hexOf(rgb)}"/>`));
        return `<g id="${it.id}" class="colorbar-bands">${rects.join('')}</g>`;
      }
      case 'raster': {
        if (!raster) return '';
        defs.push(`<clipPath id="clip-region"><polygon points="${pts(it.clip)}"/></clipPath>`);
        return `<g clip-path="url(#clip-region)"><image id="slice-raster" x="${num(it.x)}" y="${num(it.y)}" width="${num(it.w)}" height="${num(it.h)}" preserveAspectRatio="none" image-rendering="pixelated" style="image-rendering:pixelated" data-px-width="${raster.width}" data-px-height="${raster.height}" data-dpi="${raster.dpi}" href="${raster.href}"/></g>`;
      }
      default:
        throw new Error(`unknown item ${it.t}`);
    }
  };
  const body = layout.items.map(draw).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n`
    + `<svg xmlns="http://www.w3.org/2000/svg" version="1.1" width="${num(layout.widthMm)}mm" height="${num(layout.heightMm)}mm" viewBox="0 0 ${num(layout.widthPt)} ${num(layout.heightPt)}" font-family='${fontCss(layout.font)}' font-size="${num(layout.fontPt)}" fill="#000000">\n`
    + `<desc>${esc(layout.description)}</desc>\n<defs>${defs.join('')}</defs>\n${body}\n</svg>\n`;
}

// ---- PNG resolution ----------------------------------------------------------------

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(bytes) {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** The PNG `bytes` (Uint8Array) with a pHYs chunk saying `dpi`, so programs open it at its print size; any pHYs it had is replaced. */
export function withPngDpi(bytes, dpi) {
  const sigOK = [137, 80, 78, 71, 13, 10, 26, 10].every((b, i) => bytes[i] === b);
  if (!sigOK) throw new Error('not a PNG file');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const chunks = [];
  for (let at = 8; at < bytes.length;) {
    const len = view.getUint32(at), type = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
    chunks.push({ type, data: bytes.subarray(at, at + 12 + len) });
    at += 12 + len;
  }
  const ppm = Math.round(dpi / 0.0254), body = new Uint8Array(4 + 9);
  const bv = new DataView(body.buffer);
  body.set([112, 72, 89, 115]); // "pHYs"
  bv.setUint32(4, ppm);
  bv.setUint32(8, ppm);
  body[12] = 1; // the unit is the metre
  const phys = new Uint8Array(4 + body.length + 4), pv = new DataView(phys.buffer);
  pv.setUint32(0, 9);
  phys.set(body, 4);
  pv.setUint32(4 + body.length, crc32(body));
  const parts = [bytes.subarray(0, 8)];
  for (const c of chunks) {
    if (c.type === 'pHYs') continue;
    parts.push(c.data);
    if (c.type === 'IHDR') parts.push(phys);
  }
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

/**
 * The PNG's resolution: `dpi` (1200), lowered when the image would pass `maxPixels`
 * (iOS Safari draws no canvas above 16.7 million pixels). Returns { dpi, width, height } in px.
 */
export function pngSize(widthMm, heightMm, dpi = DPI.initial, maxPixels = 16_000_000) {
  const px = (d) => [Math.round((widthMm / 25.4) * d), Math.round((heightMm / 25.4) * d)];
  let [w, h] = px(dpi);
  if (w * h > maxPixels) {
    dpi = Math.floor(dpi * Math.sqrt(maxPixels / (w * h)));
    [w, h] = px(dpi);
  }
  return { dpi, width: w, height: h };
}
