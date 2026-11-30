// The figure export: a slice as a publication figure, in vector SVG (live text,
// the intensity image a raster inside it) at a journal's column width, with a
// colorbar that shows exactly the view's color scale (scale.js). The PNG is
// rendered from this SVG by figure-ui.js; withPngDpi() writes its resolution
// into the file. Pure functions: app.js gathers what the view shows.

import { colorTicks, niceStep, niceTicks, scaler } from './scale.js';

/**
 * Column widths, as MOTIF offers them (its src/ui/journals.ts gives the sources):
 * Nature 89 / 183 mm, Science 5.7 / 12.1 / 18.4 cm, Physical Review (APS) 8.6 / 17.8 cm.
 */
export const JOURNALS = [
  { id: 'nature-1', label: 'Nature, single column', mm: 89 },
  { id: 'nature-2', label: 'Nature, double column', mm: 183 },
  { id: 'science-1', label: 'Science, 1 column', mm: 57 },
  { id: 'science-2', label: 'Science, 2 columns', mm: 121 },
  { id: 'science-3', label: 'Science, 3 columns', mm: 184 },
  { id: 'aps-1', label: 'Physical Review, 1 column', mm: 86 },
  { id: 'aps-2', label: 'Physical Review, 2 columns', mm: 178 },
];
/** Lettering in pt: 7 by default, 5 to 8 allowed. */
export const FONT_PT = { min: 5, max: 8, initial: 7 };
/** A custom width's bounds, in mm. */
export const WIDTH_MM = { min: 30, max: 250 };
/** The thinnest line drawn, in pt (journals ask for at least 0.25 to 0.5 pt). */
export const MIN_LINE_PT = 0.5;
/** The tallest figure, in mm (Nature's page height for figures); a taller one is made narrower. */
export const MAX_HEIGHT_MM = 170;
export const FONT_FAMILY = 'Helvetica, Arial, "Liberation Sans", sans-serif';
export const PT_PER_MM = 72 / 25.4;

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

/**
 * The colorbar's ticks for color settings `s` ({ scale, min, max, soft }) on a bar
 * `lengthPt` long with `fontPt` lettering: [{ v, t, runs, end, minor }], t from 0
 * (vmin, bottom) to 1 (vmax, top) by the same scaler as the image. Both ends are
 * labelled with vmin and vmax; the scale's own ticks (nice values on a linear
 * scale, powers of ten, and 0 on an asinh one) are labelled where they keep a
 * line of text clear of the labels already placed, and drawn unlabelled where
 * not. A log scale adds minor ticks at 2–9 × 10ⁿ.
 */
export function colorbarTicks(s, lengthPt, fontPt) {
  const norm = scaler(s), gap = (1.25 * fontPt) / lengthPt;
  const ticks = [
    { v: s.min, t: 0, runs: numberRuns(s.min), end: true, minor: false },
    { v: s.max, t: 1, runs: numberRuns(s.max), end: true, minor: false },
  ];
  for (const v of colorTicks(s)) {
    const t = norm(v);
    if (ticks.some((k) => Math.abs(k.t - t) < 1e-9)) continue;
    const clear = ticks.every((k) => !k.runs || Math.abs(k.t - t) >= gap);
    ticks.push({ v, t, runs: clear ? numberRuns(v) : null, end: false, minor: false });
  }
  if (s.scale === 'log') {
    for (let e = Math.floor(Math.log10(s.min)); e <= Math.ceil(Math.log10(s.max)); e++) {
      for (let m = 2; m <= 9; m++) {
        const v = m * 10 ** e;
        if (v > s.min && v < s.max) ticks.push({ v, t: norm(v), runs: null, end: false, minor: true });
      }
    }
  }
  return ticks.sort((a, b) => a.t - b.t);
}

// Helvetica advance widths in em, for laying out text without a browser.
const WIDE = { '.': 0.278, ',': 0.278, ' ': 0.278, '(': 0.333, ')': 0.333, '−': 0.584, '-': 0.333, '×': 0.584, '=': 0.584, '/': 0.278, 'Å': 0.667, '⁻': 0.35, '|': 0.26, 'i': 0.222, 'l': 0.222, 'j': 0.222, 't': 0.278, 'f': 0.278, 'r': 0.333, 'I': 0.278, 'm': 0.833, 'w': 0.722, 'M': 0.833, 'W': 0.944 };
/** Estimated width of `text` at `size` pt: Helvetica's metrics, a little generous. */
export function estimateWidth(text, size) {
  let w = 0;
  for (const ch of String(text)) w += WIDE[ch] ?? (/[A-Z]/.test(ch) ? 0.68 : /[0-9]/.test(ch) ? 0.556 : 0.56);
  return 1.03 * w * size;
}
const runsWidth = (runs, size, measure) => runs.reduce((w, r) => w + measure(r.text, r.sup ? 0.7 * size : size), 0);

/** SVG text from runs at (x, y) baseline; extra attributes `attrs`. */
function textEl(runs, x, y, attrs = '') {
  const body = runs.map((r) => (r.sup ? `<tspan dy="-0.42em" font-size="70%">${esc(r.text)}</tspan>` : esc(r.text))).join('');
  return `<text x="${num(x)}" y="${num(y)}"${attrs ? ` ${attrs}` : ''}>${body}</text>`;
}
const hex = (lut, j) => `#${[lut[3 * j], lut[3 * j + 1], lut[3 * j + 2]].map((x) => x.toString(16).padStart(2, '0')).join('')}`;
const poly = (pts) => pts.map(([x, y]) => `${num(x)},${num(y)}`).join(' ');

/**
 * The figure as an SVG document. `spec`:
 * - widthMm, fontPt, background ('white' | 'transparent'), title ('' for none), colorbarLabel
 * - plot: { lx, ly, cos, equal, u: [u0, u1], v: [v0, v1] }: the plane's geometry
 *   (nexus.js planeGeometry) and the window shown, in axis units
 * - xLabel, yLabel: axis titles with units
 * - images: [{ href, cols, rows, x: [first, last edge], y: [...], clip: [[u, v], ...] }]
 * - grid: { show, name } for lines at whole-number u and v (the HKL grid)
 * - splitLines: [[[u, v], [u, v]], ...] between compared datasets; tags: [{ letter, corner }]
 * - bars: [{ scale: { scale, min, max, soft }, lut (256 RGB triplets), letter }]
 * - description: text for the file's <desc>
 * `measure(text, sizePt)` gives text widths (estimateWidth() by default).
 * Returns { svg, widthPt, heightPt, widthMm, heightMm }.
 */
export function figureSVG(spec, measure = estimateWidth) {
  const f = spec.fontPt, pad = 0.4 * f, tick = Math.max(2.5, 0.4 * f), line = Math.max(MIN_LINE_PT, 0.6);
  const W = spec.widthMm * PT_PER_MM;
  const { lx, ly, cos, equal } = spec.plot, [u0, u1] = spec.plot.u, [v0, v1] = spec.plot.v;
  const sin = Math.sqrt(Math.max(0, 1 - cos * cos));
  const wx = (u, v) => lx * u + ly * cos * v, wy = (v) => ly * sin * v;
  const box = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
  const xs = box.map(([u, v]) => wx(u, v)), ys = box.map(([, v]) => wy(v));
  const xmin = Math.min(...xs), xmax = Math.max(...xs), ymin = Math.min(...ys), ymax = Math.max(...ys);

  // Ticks as on screen: axes that share a scale share a step.
  const step = equal ? Math.max(niceStep(Math.min(u1 - u0, v1 - v0) / 5), niceStep(Math.max(u1 - u0, v1 - v0) / 10)) : null;
  const xTicks = niceTicks(u0, u1, 5, step), yTicks = niceTicks(v0, v1, 5, step);
  const yTickW = Math.max(0, ...yTicks.map((t) => measure(tickText(t), f)));

  // Margins (pt). Left: y label, tick labels, ticks. Right: per colorbar, a gap, the bar, ticks, labels; the label once.
  const bars = spec.bars, barW = Math.max(4, 0.9 * f), barGap = 1.1 * f;
  const lettered = bars.some((b) => b.letter);
  const top = spec.title ? 2 * f : lettered ? 1.7 * f : 0.8 * f;
  const bottom = tick + pad + f + 1.2 * pad + f + pad;
  const left = pad + f + 1.2 * pad + yTickW + pad + tick;
  // Bar label widths depend on the bar's length only through which ticks get labels: lay out twice.
  const blockWidth = (ticks) => barGap + barW + tick + pad + Math.max(0, ...ticks.filter((k) => k.runs).map((k) => runsWidth(k.runs, f, measure)));
  const rightFor = (len) => bars.reduce((w, b) => w + blockWidth(colorbarTicks(b.scale, len, f)), 0) + 1.2 * pad + f + pad;
  let right = rightFor(100);
  const ratio = equal ? (xmax - xmin) / (ymax - ymin) : 1;
  let aw = W - left - right, ah = aw / ratio;
  right = rightFor(ah);
  aw = W - left - right;
  ah = aw / ratio;
  const maxH = MAX_HEIGHT_MM * PT_PER_MM - top - bottom;
  let shift = 0;
  if (ah > maxH) { ah = maxH; shift = (aw - ah * ratio) / 2; aw = ah * ratio; }
  if (!(aw > 10 && ah > 10)) throw new Error('The figure is too narrow for its lettering: choose a wider size or smaller lettering.');
  const H = top + ah + bottom;
  const sx = aw / (xmax - xmin), sy = ah / (ymax - ymin);
  const ox = left + shift - sx * xmin, oy = top + sy * ymax;
  const P = (u, v) => [ox + sx * wx(u, v), oy - sy * wy(v)];
  const corners = box.map(([u, v]) => P(u, v));
  const plotRight = left + shift + aw;

  const defs = [], out = [];
  out.push(`<desc>${esc(spec.description ?? '')}</desc>`);
  if (spec.background !== 'transparent') out.push(`<rect id="background" width="${num(W)}" height="${num(H)}" fill="#ffffff"/>`);

  // The data: a light fill where there are no values, each dataset's image clipped to its part.
  const plot = [`<polygon class="no-data" points="${poly(corners)}" fill="${spec.missing ?? '#e8ecf1'}"/>`];
  spec.images.forEach((im, i) => {
    const dx = (im.x[1] - im.x[0]) / im.cols, dy = (im.y[1] - im.y[0]) / im.rows, [x0, y0] = P(im.x[0], im.y[0]);
    const m = [sx * lx * dx, 0, sx * ly * cos * dy, -sy * ly * sin * dy, x0, y0].map(num).join(' ');
    defs.push(`<clipPath id="clip-${i}"><polygon points="${poly(im.clip.map(([u, v]) => P(u, v)))}"/></clipPath>`);
    plot.push(`<g clip-path="url(#clip-${i})"><image width="${im.cols}" height="${im.rows}" preserveAspectRatio="none" image-rendering="pixelated" style="image-rendering:pixelated" transform="matrix(${m})" href="${im.href}"/></g>`);
  });
  if (spec.grid?.show) {
    // As on screen: a light line on a faint dark one; none along an axis whose lines would be closer than 3 pt.
    const gapU = (sx * lx * sy * sin) / Math.hypot(sx * cos, sy * sin), gapV = sy * ly * sin, segs = [];
    if (gapU >= 3) for (let n = Math.ceil(u0); n <= u1; n++) segs.push([P(n, v0), P(n, v1)]);
    if (gapV >= 3) for (let n = Math.ceil(v0); n <= v1; n++) segs.push([P(u0, n), P(u1, n)]);
    const d = segs.map(([[a, b], [c, e]]) => `M${num(a)} ${num(b)}L${num(c)} ${num(e)}`).join('');
    if (d) plot.push(`<g id="hkl-grid" fill="none"><title>${esc(spec.grid.name ?? 'HKL grid')}</title><path d="${d}" stroke="#121821" stroke-opacity="0.28" stroke-width="${num(2 * line)}"/><path d="${d}" stroke="#ffffff" stroke-opacity="0.6" stroke-width="${num(line)}"/></g>`);
  }
  if (spec.splitLines?.length) {
    const d = spec.splitLines.map(([a, b]) => `M${poly([P(...a)])}L${poly([P(...b)])}`).join('');
    plot.push(`<g id="dataset-split" fill="none"><path d="${d}" stroke="#121821" stroke-opacity="0.75" stroke-width="${num(3 * line)}"/><path d="${d}" stroke="#ffffff" stroke-width="${num(1.6 * line)}"/></g>`);
  }
  for (const tag of spec.tags ?? []) {
    // The dataset's letter in a dark square inside its corner of the window.
    const [cx, cy] = corners[tag.corner], s = 1.5 * f, inset = 0.5 * f;
    const x = tag.corner === 1 || tag.corner === 2 ? cx - inset - s : cx + inset, y = tag.corner >= 2 ? cy + inset : cy - inset - s;
    plot.push(`<g class="dataset-tag"><rect x="${num(x)}" y="${num(y)}" width="${num(s)}" height="${num(s)}" rx="${num(0.25 * f)}" fill="#121821"/>${textEl([{ text: tag.letter }], x + s / 2, y + s / 2 + 0.36 * f, 'text-anchor="middle" font-weight="bold" fill="#ffffff"')}</g>`);
  }
  out.push(`<g id="plot">${plot.join('')}</g>`);

  // Axes: the frame, outward ticks on the bottom and left edges, tick labels and the axis titles.
  const axes = [`<polygon points="${poly(corners)}" fill="none" stroke="#000000" stroke-width="${num(line)}" stroke-linejoin="miter"/>`];
  let d = '';
  const labels = [];
  for (const t of xTicks) {
    const [a, b] = P(t, v0);
    d += `M${num(a)} ${num(b)}v${num(tick)}`;
    labels.push(textEl([{ text: tickText(t) }], a, b + tick + pad + 0.72 * f, 'text-anchor="middle"'));
  }
  for (const t of yTicks) {
    const [a, b] = P(u0, t);
    d += `M${num(a)} ${num(b)}h${num(-tick)}`;
    labels.push(textEl([{ text: tickText(t) }], a - tick - pad, b + 0.36 * f, 'text-anchor="end"'));
  }
  axes.push(`<path class="ticks" d="${d}" fill="none" stroke="#000000" stroke-width="${num(line)}"/>`);
  axes.push(`<g class="tick-labels">${labels.join('')}</g>`);
  const [bx, by] = P((u0 + u1) / 2, v0);
  axes.push(textEl([{ text: spec.xLabel }], bx, by + tick + pad + f + 1.2 * pad + 0.72 * f, 'class="axis-label x" text-anchor="middle"'));
  // The y title runs along the left edge (slanted with it in an oblique plane), outside the tick labels.
  const [ax0, ay0] = P(u0, v0), [ax1, ay1] = P(u0, v1);
  const len = Math.hypot(ax1 - ax0, ay1 - ay0), nx = (ay1 - ay0) / len, ny = -(ax1 - ax0) / len;
  const off = tick + pad + yTickW + 1.2 * pad + 0.28 * f, angle = (Math.atan2(ay1 - ay0, ax1 - ax0) * 180) / Math.PI;
  const [mx, my] = [(ax0 + ax1) / 2 + off * nx, (ay0 + ay1) / 2 + off * ny];
  axes.push(`<g transform="translate(${num(mx)} ${num(my)}) rotate(${num(angle)})">${textEl([{ text: spec.yLabel }], 0, 0, 'class="axis-label y" text-anchor="middle"')}</g>`);
  out.push(`<g id="axes">${axes.join('')}</g>`);

  // Colorbars: as tall as the plot area, beside it; the label once, after the last.
  const cb = [], y0 = top, y1 = top + ah;
  let x = plotRight;
  bars.forEach((bar, i) => {
    x += barGap;
    const ticks = colorbarTicks(bar.scale, ah, f), id = `cmap-${i}`, n = 64;
    const stops = Array.from({ length: n + 1 }, (_, k) => {
      const j = Math.round((k / n) * 255);
      return `<stop offset="${num(k / n)}" stop-color="${hex(bar.lut, j)}"/>`;
    }).join('');
    defs.push(`<linearGradient id="${id}" x1="0" y1="1" x2="0" y2="0">${stops}</linearGradient>`);
    const at = (t) => y1 - t * ah;
    let td = '';
    const tl = [];
    for (const k of ticks) {
      td += `M${num(x + barW)} ${num(at(k.t))}h${num(k.minor ? 0.6 * tick : tick)}`;
      if (k.runs) {
        tl.push(textEl(k.runs, x + barW + tick + pad, at(k.t) + 0.36 * f,
          `class="${k.end ? 'cbar-end' : 'cbar-tick'}" data-value="${k.v}"`));
      }
    }
    const letter = bar.letter ? textEl([{ text: bar.letter }], x + barW / 2, y0 - 0.5 * f, 'class="cbar-letter" text-anchor="middle" font-weight="bold"') : '';
    cb.push(`<g class="colorbar-bar" data-scale="${bar.scale.scale}" data-vmin="${bar.scale.min}" data-vmax="${bar.scale.max}"${bar.scale.scale === 'asinh' ? ` data-softening="${bar.scale.soft}"` : ''}>`
      + `<rect x="${num(x)}" y="${num(y0)}" width="${num(barW)}" height="${num(ah)}" fill="url(#${id})"/>`
      + `<rect x="${num(x)}" y="${num(y0)}" width="${num(barW)}" height="${num(ah)}" fill="none" stroke="#000000" stroke-width="${num(line)}"/>`
      + `<path d="${td}" fill="none" stroke="#000000" stroke-width="${num(line)}"/>${tl.join('')}${letter}</g>`);
    x += blockWidth(ticks) - barGap;
  });
  const lx0 = x + 1.2 * pad + 0.72 * f;
  cb.push(`<g transform="translate(${num(lx0)} ${num((y0 + y1) / 2)}) rotate(-90)">${textEl([{ text: spec.colorbarLabel }], 0, 0, 'class="cbar-label" text-anchor="middle"')}</g>`);
  out.push(`<g id="colorbar">${cb.join('')}</g>`);

  if (spec.title) out.push(`<g id="title">${textEl([{ text: spec.title }], left + shift, 1.25 * f, 'font-weight="bold"')}</g>`);

  const heightMm = H / PT_PER_MM;
  const svg = `<?xml version="1.0" encoding="UTF-8"?>\n`
    + `<svg xmlns="http://www.w3.org/2000/svg" version="1.1" width="${num(spec.widthMm)}mm" height="${num(heightMm)}mm" viewBox="0 0 ${num(W)} ${num(H)}" font-family='${FONT_FAMILY}' font-size="${num(f)}" fill="#000000">\n`
    + `<defs>${defs.join('')}</defs>\n${out.join('\n')}\n</svg>\n`;
  return { svg, widthPt: W, heightPt: H, widthMm: spec.widthMm, heightMm };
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
 * The PNG's resolution: `dpi` (600), lowered when the image would pass `maxPixels`
 * (iOS Safari draws no canvas above 16.7 million pixels). Returns { dpi, width, height } in px.
 */
export function pngSize(widthMm, heightMm, dpi = 600, maxPixels = 16_000_000) {
  const px = (d) => [Math.round((widthMm / 25.4) * d), Math.round((heightMm / 25.4) * d)];
  let [w, h] = px(dpi);
  if (w * h > maxPixels) {
    dpi = Math.floor(dpi * Math.sqrt(maxPixels / (w * h)));
    [w, h] = px(dpi);
  }
  return { dpi, width: w, height: h };
}
