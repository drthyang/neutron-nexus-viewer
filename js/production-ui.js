// The Production tab: a slice as a figure for publication, with a live preview
// at its paper size beside its settings (figure.js lays it out). The region is
// given per axis in the axis's units; the page in cm or in; text in pt; the
// colorbar right of or above the plot, or hidden; the slice a raster at the chosen dpi,
// nearest neighbour from the bins, and everything else vector. The SVG and PNG
// are made ahead of the click, and the PDF once it has been asked for, so Save
// downloads at once, as iOS Safari needs. A journal chosen here sets its width and
// text size and brings the lines and dpi inside its rules; what is then changed to
// something outside them is named (journals.js). Without one the figure has the
// default style (STYLE). Settings are kept for the session.

import {
  DPI, estimateWidth, FONT_PT, figureSVG, HEIGHT_MM, LABEL_PT, layoutFigure, LINE_PT, matchedScale, MM_PER_IN, pngSize, rasterize, rasterSize, TICKS, WIDTH_MM, withPngDpi,
} from './figure.js';
import { CDN, DEFAULT_FONT, FONT_GROUPS, fontCss, fontName, pdfFallback, pdfFont, PDF_FONTS, pdfMatch } from './fonts.js';
import { figurePDF } from './figure-pdf.js';
import {
  capHeightOf, fontUnjudged, journalById, journalLinePt, journalProblems, JOURNALS, journalsOf, journalTextPt, PARTS, partWidthMm, PUBLISHERS, sizeById, supMinPt,
} from './journals.js';
import { fieldNumber, fieldText, readSession, regionKey, scaleText, shownRegion, titleKey } from './production-state.js';

const $ = (id) => document.getElementById(id);
const KEY = 'nxv-production';
const CUSTOM = 'custom';
/** No journal: no widths, text size or rules of one. */
const NONE = 'none';
/** The font chooser's last entry: a font typed by name. */
const OTHER = 'other';
/** pdf-lib and its fontkit (UMD builds: they set window.PDFLib and window.fontkit), pinned with their hashes as the fonts the PDF embeds (fonts.js). Keep the versions in step with package.json. */
const PDF_SCRIPTS = [
  { url: `${CDN}/pdf-lib@1.17.1/dist/pdf-lib.min.js`, sri: 'sha384-weMABwrltA6jWR8DDe9Jp5blk+tZQh7ugpCsF3JwSA53WZM9/14PjS5LAJNHNjAI', global: 'PDFLib' },
  { url: `${CDN}/@pdf-lib/fontkit@1.1.1/dist/fontkit.umd.min.js`, sri: 'sha384-2p6U+1mmqF10USehFeRiyG2ESG9FwIqN+jxULn5w9jjQIihSn9Pt13dVCn/Hawjn', global: 'fontkit' },
];

/** iOS and iPadOS draw no canvas above 16.7 million pixels; other browsers allow far more (Chrome 268 million). */
const IOS = typeof navigator !== 'undefined' && (/iP(hone|ad|od)/.test(navigator.platform) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
const MAX_PIXELS = IOS ? 16_000_000 : 120_000_000;

const fmtLen = (x) => String(Number(x.toFixed(2)));
const fmtMm = (x) => String(Number(x.toFixed(1)));

/** The default style: the text sizes, lines and ticks of a figure for no journal, and of the Default style button. */
const STYLE = { fontPt: FONT_PT.initial, labelPt: LABEL_PT.initial, lineWidthPt: LINE_PT.initial, lineTyped: false, ticks: TICKS };
const SIDES = ['bottom', 'top', 'left', 'right'];

const DEFAULTS = {
  slice: null, journal: NONE, column: CUSTOM, part: '1', widthMm: 89, unit: 'cm', autoHeight: true, heightMm: 70,
  // The same scale in every slice, instead of each one filling its own page.
  match: false,
  // fontTyped: the font is one typed by name (Other…), not chosen from the list.
  ...STYLE, font: DEFAULT_FONT, fontTyped: false, colorbarOn: true, colorbarPosition: 'right',
  dpi: DPI.initial, background: 'white', grid: null, titleOn: false,
  // Typed by the user: { u: [lo, hi], v: [lo, hi] } per file and slice (regionKey), titles per
  // datasets shown and slice (titleKey), colorbar labels per quantity.
  regions: {}, titles: {}, labels: {},
};

/**
 * `hooks`:
 * - panels(): the slices, [{ key, name, label (the name as HTML), title }]
 * - base(key): the slice as the view shows it (figure.js's spec without the tab's
 *   choices: plot geometry, labels, bars, splitLines, tags, missing, grid { show, label },
 *   layers for rasterize(), view { u, v } (the visible range), axes { x, y } (names with
 *   units), metric (what the plane's lengths are in, or null), axisUnits, datasets { a, shown } (datasetId of A and of the datasets shown), defaultTitle,
 *   defaultLabel, fileStem, description), or null without data
 * - download(blob, name); setMode(production: boolean)
 * Returns { open(key), refresh(), active() }.
 */
export function setupProduction(hooks) {
  let state = { ...DEFAULTS };
  try { state = { ...state, ...readSession(JSON.parse(sessionStorage.getItem(KEY))) }; } catch { /* storage unavailable */ }
  // A session from before the templates kept a column ('nature-1', or 'custom') as its journal.
  if (state.journal !== NONE && !journalById(state.journal)) {
    const known = sizeById(state.journal);
    Object.assign(state, { journal: known?.journal.id ?? NONE, column: known?.size.id ?? CUSTOM, part: '1' });
  }
  let active = false, base = null, layout = null, job = 0, previewTimer = 0, exportTimer = 0, zoom = 'fit';
  // The scale shared with the other slices (matchSlices()), or null.
  let matched = null;
  let files = { svg: null, png: null, pdf: null }, pdfWanted = false, pdfLibs = null;
  // Where the region and title in the fields are kept: those of the datasets and slice they were filled for.
  let fields = { region: null, title: null };
  const save = () => { try { sessionStorage.setItem(KEY, JSON.stringify(state)); } catch { /* storage unavailable */ } };

  // ---- controls ----
  const options = (list) => list.map(([value, label, disabled]) => `<option value="${value}"${disabled ? ' disabled' : ''}>${label}</option>`).join('');
  $('pr-publisher').innerHTML = options([[NONE, 'None'], ...PUBLISHERS.map((p) => [p, p])]);
  $('pr-family').innerHTML = FONT_GROUPS.map((g) => `<optgroup label="${g.label}">${options(g.fonts.map((f) => [f, f]))}</optgroup>`).join('')
    + options([[OTHER, 'Other…']]);
  $('pr-dpi').innerHTML = [...DPI.choices.map((d) => `<option value="${d}">${d} dpi</option>`), `<option value="${CUSTOM}">Custom</option>`].join('');
  const seg = (el, value) => {
    el.dataset.value = value;
    for (const b of el.querySelectorAll('button')) b.classList.toggle('on', b.dataset.value === value);
  };
  const toUnit = (mm) => (state.unit === 'in' ? mm / MM_PER_IN : mm / 10);
  const fromUnit = (x) => (state.unit === 'in' ? x * MM_PER_IN : x * 10);

  /** The journal, its column and the share of it: what can be chosen, and what is. */
  function showJournal() {
    const j = journalById(state.journal);
    $('pr-publisher').value = j ? j.publisher : NONE;
    for (const id of ['pr-journal', 'pr-column', 'pr-part']) $(id).closest('label').hidden = !j;
    note('pr-journal-note', j ? j.note : `No journal's rules. The default style: tick labels ${STYLE.fontPt} pt, axis titles ${STYLE.labelPt} pt, lines ${STYLE.lineWidthPt} pt.`);
    if (!j) return;
    const list = journalsOf(j.publisher);
    $('pr-journal').innerHTML = options(list.map((x) => [x.id, x.name]));
    $('pr-journal').value = j.id;
    $('pr-journal').disabled = list.length < 2;
    $('pr-journal').title = j.name;
    const typed = !j.sizes.some((s) => s.id === state.column);
    $('pr-column').innerHTML = options([...(typed ? [[CUSTOM, 'Width typed']] : []), ...j.sizes.map((s) => [s.id, s.label])]);
    $('pr-column').value = typed ? CUSTOM : state.column;
    // A share of the column chosen (of the first when the width was typed); too narrow for a figure's lettering: not offered.
    const size = j.sizes.find((s) => s.id === state.column) ?? j.sizes[0];
    $('pr-part').innerHTML = options(PARTS.map((p) => [p.id, p.label, partWidthMm(size, p.id) < WIDTH_MM.min]));
    $('pr-part').value = state.part;
    $('pr-part').disabled = typed;
  }

  /** Capitals over the font size in the figure: the smaller of the SVG's font (as this browser sets it) and the PDF's. */
  function capHeight() {
    ctx.font = `200px ${fontCss(state.font)}`;
    const measured = ctx.measureText('H').actualBoundingBoxAscent / 200, pdf = capHeightOf(state.font);
    return measured > 0.4 && measured < 1 ? Math.min(measured, pdf) : pdf;
  }

  /**
   * Whether this browser finds a font of that name: text in it is measured against the same text in two
   * generic fonts, which a missing font falls back to (as in MOTIF).
   */
  const found = new Map();
  function fontFound(font) {
    if (!found.has(font)) {
      const width = (css) => { ctx.font = `72px ${css}`; return ctx.measureText('abcdefgHIJKLMNOP 0123456789 mmmwwwiii').width; };
      found.set(font, ['monospace', 'serif'].some((generic) => Math.abs(width(`"${font}", ${generic}`) - width(generic)) > 0.01));
    }
    return found.get(font);
  }

  /** The font chooser (fonts this browser does not find are marked), the name typed, and what the files are set in. */
  function showFont() {
    for (const o of $('pr-family').options) if (o.value !== OTHER) o.textContent = fontFound(o.value) ? o.value : `${o.value} (not installed)`;
    $('pr-family').value = state.fontTyped ? OTHER : state.font;
    $('pr-font-name').closest('label').hidden = !state.fontTyped;
    if (document.activeElement !== $('pr-font-name')) $('pr-font-name').value = state.font;
    const here = fontFound(state.font), pdf = PDF_FONTS[pdfFont(state.font)].name, match = pdfMatch(state.font);
    const parts = [];
    if (!here) parts.push(`“${state.font}” is not installed here (Safari finds only the system's own fonts): the preview and the PNG show another font. The SVG keeps the name.`);
    if (match === 'itself') parts.push(`The PDF embeds ${pdf}.`);
    else if (match === 'same') parts.push(`The PDF is set in ${pdf}, which has the same letter widths: a page cannot embed ${state.font}.`);
    else parts.push(`The PDF is set in ${pdf} instead: a page cannot embed ${state.font}. For the same font in every file, choose a free one.`);
    note('pr-font-note', parts.join(' '), !here || match === 'other' ? 'warn' : '');
  }

  /** One size for all the text, as a journal sets it. */
  const textPt = (pt) => ({ fontPt: pt, labelPt: pt });

  /** A journal's column chosen: its width (or a share of it) and text size; lines and dpi brought inside its rules. */
  function applyJournal(column, part) {
    const { journal: j, size } = sizeById(column);
    if (partWidthMm(size, part) < WIDTH_MM.min) part = '1';
    const line = journalLinePt(j, state.lineTyped ? state.lineWidthPt : LINE_PT.initial);
    Object.assign(state, {
      journal: j.id, column, part, widthMm: partWidthMm(size, part),
      ...textPt(journalTextPt(j, capHeight())), lineWidthPt: line, dpi: Math.max(state.dpi, j.rules.dpiMin ?? 0),
    });
    showState();
    changed();
  }

  /** What is outside the chosen journal's rules, and texts that do not fit on the page. */
  function showProblems(dpi) {
    const j = journalById(state.journal), parts = [];
    const bad = j ? journalProblems(j, { fontPt: layout.fontPt, labelPt: layout.labelPt, supPt: layout.supPt, cap: capHeight(), lineWidthPt: layout.lineWidthPt, dpi, widthMm: layout.widthMm, heightMm: layout.heightMm, font: layout.font }) : [];
    if (bad.length) parts.push(`Outside this journal's rules: ${bad.join('; ')}.`);
    if (j && fontUnjudged(j, layout.font)) parts.push(`This journal asks for a sans serif font: check that “${layout.font}” is one.`);
    if (layout.cutOff.length) parts.push(`Cut off at the page's edge: ${layout.cutOff.map((t) => `“${t}”`).join(', ')}. Shorten it, or use a larger size or a smaller font.`);
    note('pr-rule-note', parts.join(' '), 'warn');
  }

  /** The controls from the state. */
  function showState() {
    showJournal();
    $('pr-unit').value = state.unit;
    for (const id of ['pr-width-unit', 'pr-height-unit']) $(id).textContent = state.unit;
    const step = state.unit === 'in' ? 0.01 : 0.1;
    $('pr-width').step = $('pr-height').step = step;
    $('pr-width').value = fmtLen(toUnit(state.widthMm));
    $('pr-auto-h').checked = state.autoHeight;
    $('pr-match').checked = state.match;
    $('pr-height').disabled = state.autoHeight;
    if (!state.autoHeight) $('pr-height').value = fmtLen(toUnit(state.heightMm));
    $('pr-font').value = state.fontPt;
    $('pr-label-pt').value = state.labelPt;
    showFont();
    $('pr-line').value = state.lineWidthPt;
    showTicks();
    $('pr-cbar-on').checked = state.colorbarOn;
    showColorbarFields();
    seg($('pr-cbar-pos'), state.colorbarPosition);
    seg($('pr-bg'), state.background);
    const preset = DPI.choices.includes(state.dpi);
    $('pr-dpi').value = preset ? String(state.dpi) : CUSTOM;
    $('pr-dpi-custom').closest('label').hidden = preset;
    $('pr-dpi-custom').value = state.dpi;
    $('pr-title-on').checked = state.titleOn;
    $('pr-title-text').hidden = !state.titleOn;
  }

  /** The ticks' direction and edges, and whether the style is the default one. */
  function showTicks() {
    seg($('pr-tick-dir'), state.ticks.direction);
    for (const b of $('pr-tick-sides').querySelectorAll('button')) {
      b.classList.toggle('on', state.ticks[b.dataset.value]);
      b.setAttribute('aria-pressed', String(state.ticks[b.dataset.value]));
    }
    showStyle();
  }
  function showStyle() {
    $('pr-style').disabled = ['fontPt', 'labelPt', 'lineWidthPt'].every((k) => state[k] === STYLE[k])
      && ['direction', ...SIDES].every((k) => state.ticks[k] === STYLE.ticks[k]);
  }

  /** A hidden colorbar has no position or label to choose (both are kept for when it is shown again). */
  function showColorbarFields() {
    $('pr-cbar-pos').hidden = $('pr-cbar-label').closest('label').hidden = !state.colorbarOn;
  }

  function showSlices() {
    const list = hooks.panels();
    if (!list.some((p) => p.key === state.slice)) state.slice = list[0]?.key ?? null;
    $('pr-slice').innerHTML = list.map((p) => `<button type="button" role="tab" data-value="${p.key}" title="${p.title}">${p.label}</button>`).join('');
    seg($('pr-slice'), state.slice);
  }

  /** The region fields for the slice (its typed region, else the visible range). */
  function showRegion() {
    const typed = state.regions[fields.region], r = typed ?? base.view;
    $('pr-u-name').textContent = base.axes.x;
    $('pr-v-name').textContent = base.axes.y;
    $('pr-u0').value = fieldText(r.u[0]); $('pr-u1').value = fieldText(r.u[1]);
    $('pr-v0').value = fieldText(r.v[0]); $('pr-v1').value = fieldText(r.v[1]);
    $('pr-region-view').disabled = !typed;
  }

  /** The fields that depend on the slice and its datasets: the region, the title, and the colorbar label for its quantity. */
  function fillFields() {
    fields = { region: regionKey(base.datasets, state.slice), title: titleKey(base.datasets, state.slice) };
    showRegion();
    $('pr-title-text').value = state.titles[fields.title] ?? base.defaultTitle;
    $('pr-cbar-label').value = state.labels[base.defaultLabel] ?? base.defaultLabel;
    $('pr-grid').checked = state.grid ?? base.grid.show;
    $('pr-grid-label').textContent = base.grid.label;
  }

  /** Whether the fields are those of `base`'s datasets and slice (a file opened or a dataset shown since changes them). */
  const fieldsAreCurrent = () => fields.region === regionKey(base.datasets, state.slice) && fields.title === titleKey(base.datasets, state.slice);

  /** The region in the fields; an empty field is NaN. */
  const typedRegion = () => {
    const num = (id) => fieldNumber($(id).value);
    return { u: [num('pr-u0'), num('pr-u1')], v: [num('pr-v0'), num('pr-v1')] };
  };

  const note = (id, msg, kind = '') => {
    $(id).textContent = msg;
    $(id).className = `note ${kind}`;
    $(id).hidden = !msg;
  };

  /** The tab's choices, checked: the figure spec's own part. Throws with a message for the panel. */
  function choices() {
    const r = typedRegion();
    for (const [k, name] of [['u', base.axes.x], ['v', base.axes.y]]) {
      if (!r[k].every(Number.isFinite)) throw new Error(`Give ${name} a minimum and a maximum.`);
      if (!(r[k][0] < r[k][1])) throw new Error(`${name}: the minimum must be below the maximum.`);
    }
    const widthMm = state.widthMm;
    if (!(widthMm >= WIDTH_MM.min && widthMm <= WIDTH_MM.max)) throw new Error(`Use a width from ${fmtLen(toUnit(WIDTH_MM.min))} to ${fmtLen(toUnit(WIDTH_MM.max))} ${state.unit}.`);
    if (!state.autoHeight && !(state.heightMm >= HEIGHT_MM.min && state.heightMm <= HEIGHT_MM.max)) throw new Error(`Use a height from ${fmtLen(toUnit(HEIGHT_MM.min))} to ${fmtLen(toUnit(HEIGHT_MM.max))} ${state.unit}.`);
    if (!(state.fontPt >= FONT_PT.min && state.fontPt <= FONT_PT.max)) throw new Error(`Use tick labels from ${FONT_PT.min} to ${FONT_PT.max} pt.`);
    if (!(state.labelPt >= LABEL_PT.min && state.labelPt <= LABEL_PT.max)) throw new Error(`Use axis titles from ${LABEL_PT.min} to ${LABEL_PT.max} pt.`);
    if (!(state.lineWidthPt >= LINE_PT.min && state.lineWidthPt <= LINE_PT.max)) throw new Error(`Use a line width from ${LINE_PT.min} to ${LINE_PT.max} pt.`);
    if (!(state.dpi >= DPI.min && state.dpi <= DPI.max)) throw new Error(`Use a resolution from ${DPI.min} to ${DPI.max} dpi.`);
    return {
      region: r, widthMm, heightMm: state.autoHeight ? null : state.heightMm,
      fontPt: state.fontPt, labelPt: state.labelPt, supMinPt: supMinPt(journalById(state.journal)), font: state.font,
      lineWidthPt: state.lineWidthPt, ticks: state.ticks, background: state.background,
      colorbar: state.colorbarOn, colorbarPosition: state.colorbarPosition,
      title: state.titleOn ? $('pr-title-text').value.trim() : '',
      colorbarLabel: $('pr-cbar-label').value.trim(),
      grid: { show: state.grid ?? base.grid.show, name: base.grid.label },
    };
  }

  /**
   * The scale the shown slice (`base`, with the choices `c`) has in common with every other slice of its metric,
   * each over its own region: { scale, by (the slice that sets it), names (the slices), heightMm (the tallest
   * page's) }; null when each slice fills its own page, or no other slice can be compared with this one.
   */
  function matchSlices(c) {
    if (!state.match || base.metric == null) return null;
    const list = [];
    for (const { key, name } of hooks.panels()) {
      if (key === state.slice) { list.push({ name, spec: { ...base, ...c } }); continue; }
      const seen = hooks.base(key);
      if (!seen || seen.metric !== base.metric) continue;
      const region = shownRegion(state.regions[regionKey(seen.datasets, key)], seen.view);
      const title = state.titleOn ? (state.titles[titleKey(seen.datasets, key)] ?? seen.defaultTitle).trim() : '';
      list.push({ name, spec: { ...hooks.base(key, region), ...c, region, title } });
    }
    const m = list.length > 1 ? matchedScale(list.map((x) => x.spec), measure) : null;
    return m && { ...m, by: list[m.by].name, names: list.map((x) => x.name) };
  }

  /** The figure's scale, and whether the other slices have it too. */
  function showScale() {
    const text = `Scale: ${scaleText(base.axisUnits, layout.unitMm)}`;
    if (matched) note('pr-scale-note', `${text}, the same in ${matched.names.slice(0, -1).join(', ')} and ${matched.names.at(-1)}. ${matched.by} has the least room and sets it.`);
    else if (state.match) note('pr-scale-note', `${text}, its own: ${base.metric == null ? "this slice's axes are in different units" : 'no other slice is in the same units'}.`, 'warn');
    else note('pr-scale-note', `${text}, filling this page.`);
  }

  /**
   * Text widths as the browser sets the chosen font; where the PDF's font is another one (a stand-in of other
   * widths, or a font not installed here), the wider of the two, so the PDF's text has its room too.
   */
  const ctx = document.createElement('canvas').getContext('2d');
  const measure = (text, size) => {
    ctx.font = `${size * 10}px ${fontCss(state.font)}`;
    const w = ctx.measureText(text).width / 10;
    const match = pdfMatch(state.font);
    return match === 'other' || !fontFound(state.font) ? Math.max(w, estimateWidth(text, size) * PDF_FONTS[pdfFont(state.font)].wide) : w;
  };

  /** The dpi used: the chosen one, lowered where this browser could not draw the page or the raster. */
  function effectiveDpi(L) {
    const page = pngSize(L.widthMm, L.heightMm, state.dpi, MAX_PIXELS);
    let dpi = page.dpi;
    while (dpi > DPI.min) {
      const r = rasterSize(L, dpi);
      if (r.width * r.height <= MAX_PIXELS) break;
      dpi = Math.floor(dpi * Math.sqrt(MAX_PIXELS / (r.width * r.height)));
    }
    return dpi;
  }

  /** The raster's pixels as a canvas. */
  function rasterCanvas(L, size) {
    const canvas = document.createElement('canvas');
    canvas.width = size.width;
    canvas.height = size.height;
    const c = canvas.getContext('2d');
    c.putImageData(new ImageData(rasterize(L, base.layers, size), size.width, size.height), 0, 0);
    return canvas;
  }
  const toBlob = (canvas) => new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('the browser made no image'))), 'image/png'));
  const dataURL = (blob) => new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
  const svgURL = (svg) => URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));

  /** Lay the figure out again and show it; the exports follow. */
  function update() {
    clearTimeout(previewTimer);
    clearTimeout(exportTimer);
    const mine = ++job;
    files = { svg: null, png: null, pdf: null };
    showFiles();
    if (!active) return;
    base = state.slice ? hooks.base(state.slice) : null;
    if (!base) {
      layout = null;
      note('pr-rule-note', '');
      note('pr-scale-note', '');
      note('pr-note', 'Waiting for the slice…');
      return;
    }
    if (!fieldsAreCurrent()) fillFields();
    let c;
    try {
      c = choices();
      // Compared datasets split the region itself (its diagonal or quarters), as a view splits its window.
      base = hooks.base(state.slice, c.region);
      matched = matchSlices(c);
      layout = layoutFigure({
        ...base, ...c, scale: matched?.scale,
        description: `${base.description} Region ${base.axes.x} ${c.region.u[0]} to ${c.region.u[1]}, ${base.axes.y} ${c.region.v[0]} to ${c.region.v[1]}.`,
      }, measure);
      if (matched) layout.description += ` Scale ${scaleText(base.axisUnits, layout.unitMm)}, the same in ${matched.names.join(', ')}.`;
    } catch (err) {
      layout = null;
      note('pr-rule-note', '');
      note('pr-scale-note', '');
      note('pr-note', err.message, 'error');
      return;
    }
    note('pr-note', '');
    showScale();
    if (!state.autoHeight) state.heightMm = Number(state.heightMm);
    else $('pr-height').value = fmtLen(toUnit(layout.heightMm));
    save();
    const dpi = effectiveDpi(layout), size = rasterSize(layout, dpi);
    showProblems(dpi);
    $('pr-size').textContent = `${fmtMm(layout.widthMm)} × ${fmtMm(layout.heightMm)} mm · ${state.fontPt === state.labelPt ? state.fontPt : `${state.fontPt} and ${state.labelPt}`} pt · ${state.lineWidthPt} pt lines`;
    const plotMm = `${fmtMm(layout.frame.w / 72 * MM_PER_IN)} × ${fmtMm(layout.frame.h / 72 * MM_PER_IN)} mm`;
    note('pr-raster-note', `Slice raster: ${size.width} × ${size.height} px, the plot area (${plotMm}) at ${dpi} dpi, each pixel the bin under it (nearest neighbour, no smoothing).`);
    note('pr-dpi-note', dpi < state.dpi ? `This ${IOS ? 'device' : 'browser'} can draw at most ${(MAX_PIXELS / 1e6).toFixed(0)} million pixels: ${dpi} dpi instead of ${state.dpi}. The SVG and PDF stay vector.` : '', 'warn');
    previewTimer = setTimeout(() => preview(mine), 30);
    exportTimer = setTimeout(() => prepare(mine, dpi), 600);
  }

  /** The preview: the figure at the zoom shown, its raster at the screen's resolution. */
  function preview(mine) {
    if (mine !== job || !layout) return;
    const stage = $('pr-stage'), cssPerMm = 96 / MM_PER_IN;
    // Slices at one scale are fitted as one, by the tallest page, so they are at one scale on screen too.
    const pageMm = matched?.heightMm ?? layout.heightMm;
    // Narrow screens: the stage as tall as the page fitted to its width (no empty desk above and below).
    if (matchMedia('(max-width: 1000px)').matches) {
      const k0 = (stage.clientWidth - 32) / (layout.widthMm * cssPerMm);
      stage.style.height = `${Math.round(Math.min(innerHeight * 0.7, pageMm * cssPerMm * k0 + 34))}px`;
    } else stage.style.height = '';
    const fit = Math.min((stage.clientWidth - 32) / (layout.widthMm * cssPerMm), (stage.clientHeight - 32) / (pageMm * cssPerMm));
    const k = zoom === 'fit' ? Math.max(0.05, fit) : 1;
    const img = $('pr-paper');
    img.style.width = `${layout.widthMm * cssPerMm * k}px`;
    img.style.height = `${layout.heightMm * cssPerMm * k}px`;
    img.classList.toggle('transparent', state.background === 'transparent');
    $('pr-zoom-pct').textContent = `${Math.round(k * 100)} %`;
    const dpi = Math.min(effectiveDpi(layout), Math.max(72, Math.ceil(96 * k * (devicePixelRatio || 1))));
    const size = rasterSize(layout, dpi), canvas = rasterCanvas(layout, size);
    const url = svgURL(figureSVG(layout, { href: canvas.toDataURL('image/png'), ...size }));
    const old = img.src;
    img.src = url;
    if (old.startsWith('blob:')) setTimeout(() => URL.revokeObjectURL(old), 1000);
  }

  /** The files, at the chosen dpi: SVG and PNG always, the PDF once asked for. */
  async function prepare(mine, dpi) {
    if (mine !== job || !layout) return;
    const L = layout, b = base;
    try {
      const size = rasterSize(L, dpi), canvas = rasterCanvas(L, size);
      const rasterPNG = await toBlob(canvas);
      if (mine !== job) return;
      const svg = figureSVG(L, { href: await dataURL(rasterPNG), ...size });
      if (mine !== job) return;
      files.svg = new Blob([svg], { type: 'image/svg+xml' });
      showFiles();
      files.png = await renderPNG(L, svg, dpi);
      if (mine !== job) return;
      showFiles();
      if (pdfWanted) await preparePDF(mine, L, b, canvas, size);
      canvas.width = canvas.height = 0;
    } catch (err) {
      if (mine === job) note('pr-file-note', `The files could not be made: ${err.message}.`, 'error');
    }
  }

  /** The whole figure drawn from its SVG at `dpi`, as a PNG that states its resolution. */
  async function renderPNG(L, svg, dpi) {
    const size = pngSize(L.widthMm, L.heightMm, dpi, Infinity);
    const url = svgURL(svg), img = new Image();
    img.src = url;
    try { await img.decode(); } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
    const canvas = document.createElement('canvas');
    canvas.width = size.width;
    canvas.height = size.height;
    canvas.getContext('2d').drawImage(img, 0, 0, size.width, size.height);
    const blob = await toBlob(canvas);
    canvas.width = canvas.height = 0;
    return new Blob([withPngDpi(new Uint8Array(await blob.arrayBuffer()), dpi)], { type: 'image/png' });
  }

  /** pdf-lib, fontkit and the fonts `keys` (of PDF_FONTS), from jsDelivr with their hashes checked (once). */
  function loadPdfLibs(keys) {
    const script = ({ url, sri, global }) => (window[global] ? Promise.resolve() : new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = url;
      s.integrity = sri;
      s.crossOrigin = 'anonymous';
      s.onload = () => (window[global] ? resolve() : reject(new Error(`${global} did not load`)));
      s.onerror = () => { s.remove(); reject(new Error(`could not load ${url}`)); };
      document.head.append(s);
    }));
    const font = ({ url, sri }) => fetch(url, { integrity: sri, mode: 'cors' }).then((r) => {
      if (!r.ok) throw new Error(`could not load ${url}`);
      return r.arrayBuffer();
    });
    pdfLibs ??= { scripts: null, fonts: {} };
    pdfLibs.scripts ??= Promise.all(PDF_SCRIPTS.map(script)).catch((err) => { pdfLibs.scripts = null; throw err; });
    const family = (key) => {
      pdfLibs.fonts[key] ??= Promise.all([font(PDF_FONTS[key].regular), font(PDF_FONTS[key].bold)])
        .then(([regular, bold]) => ({ regular, bold }))
        .catch((err) => { delete pdfLibs.fonts[key]; throw err; });
      return pdfLibs.fonts[key];
    };
    return Promise.all([pdfLibs.scripts, ...keys.map(family)])
      .then(([, ...fonts]) => ({ lib: { PDFLib: window.PDFLib, fontkit: window.fontkit }, fonts: Object.fromEntries(keys.map((key, i) => [key, fonts[i]])) }));
  }

  async function preparePDF(mine, L, b, canvas, size) {
    // The font, and the one its missing characters come from.
    const families = [...new Set([pdfFont(L.font), pdfFallback(L.font)])];
    showFiles('Preparing…');
    let tools;
    try {
      tools = await loadPdfLibs(families);
    } catch {
      if (mine === job) {
        pdfWanted = false;
        showFiles();
        note('pr-file-note', 'The PDF tools could not be loaded from cdn.jsdelivr.net: check the network and try again. The SVG and PNG still work.', 'error');
      }
      return;
    }
    if (mine !== job) return;
    const pixels = canvas.getContext('2d').getImageData(0, 0, size.width, size.height).data;
    const bytes = await figurePDF(L, { ...size, pixels }, tools.lib, tools.fonts, { title: b.defaultTitle });
    if (mine !== job) return;
    files.pdf = new Blob([bytes], { type: 'application/pdf' });
    showFiles();
  }

  /** The Save buttons: enabled once their file is made. */
  function showFiles(pdfState = '') {
    $('pr-svg').disabled = !files.svg;
    $('pr-png').disabled = !files.png;
    $('pr-png').textContent = files.png || !layout ? 'Save PNG' : files.svg ? 'Rendering PNG…' : 'Save PNG';
    $('pr-pdf').disabled = !files.pdf && (pdfWanted || !layout);
    $('pr-pdf').textContent = files.pdf ? 'Save PDF' : pdfState || (pdfWanted ? 'Preparing…' : 'Prepare PDF');
    if (files.svg && !pdfState) note('pr-file-note', '');
  }

  // ---- events ----
  const changed = () => update();
  // Choosing a publisher or a journal takes its first column at once.
  $('pr-publisher').addEventListener('change', () => {
    const first = JOURNALS.find((j) => j.publisher === $('pr-publisher').value);
    if (first) { applyJournal(first.sizes[0].id, state.part); return; }
    // No journal: the default style's text and lines (lines typed stay), the ticks as they are.
    Object.assign(state, { journal: NONE, column: CUSTOM, part: '1', fontPt: STYLE.fontPt, labelPt: STYLE.labelPt });
    if (!state.lineTyped) state.lineWidthPt = STYLE.lineWidthPt;
    showState();
    changed();
  });
  $('pr-journal').addEventListener('change', () => applyJournal(journalById($('pr-journal').value).sizes[0].id, state.part));
  $('pr-column').addEventListener('change', () => applyJournal($('pr-column').value, state.part));
  $('pr-part').addEventListener('change', () => applyJournal(state.column, $('pr-part').value));
  $('pr-width').addEventListener('input', () => {
    state.widthMm = fromUnit(Number($('pr-width').value));
    // A width of the journal's own (or a share of it) is that column; any other is a typed one, still under the journal's rules.
    const j = journalById(state.journal);
    const own = PARTS.flatMap((p) => (j?.sizes ?? []).map((s) => ({ column: s.id, part: p.id, mm: partWidthMm(s, p.id) })))
      .find((x) => Math.abs(x.mm - state.widthMm) < 0.05);
    Object.assign(state, { column: own?.column ?? CUSTOM, part: own?.part ?? '1' });
    showJournal();
    changed();
  });
  $('pr-unit').addEventListener('change', () => { state.unit = $('pr-unit').value; showState(); changed(); });
  $('pr-auto-h').addEventListener('change', () => {
    state.autoHeight = $('pr-auto-h').checked;
    if (!state.autoHeight && layout) state.heightMm = Number(layout.heightMm.toFixed(1));
    showState();
    changed();
  });
  $('pr-match').addEventListener('change', () => { state.match = $('pr-match').checked; changed(); });
  $('pr-height').addEventListener('input', () => { state.heightMm = fromUnit(Number($('pr-height').value)); changed(); });
  $('pr-font').addEventListener('input', () => { state.fontPt = Number($('pr-font').value); showStyle(); changed(); });
  $('pr-label-pt').addEventListener('input', () => { state.labelPt = Number($('pr-label-pt').value); showStyle(); changed(); });
  /** Another font. A journal's height in mm is another size in another font: text sizes that were the journal's stay the journal's. */
  function setFont(font) {
    const j = journalById(state.journal), own = j && journalTextPt(j, capHeight());
    const was = j && state.fontPt === own && state.labelPt === own;
    state.font = font;
    if (was) Object.assign(state, textPt(journalTextPt(j, capHeight())));
    showState();
    changed();
  }
  $('pr-family').addEventListener('change', () => {
    const v = $('pr-family').value;
    state.fontTyped = v === OTHER;
    // Other…: the name is typed next, starting from the font there was.
    setFont(v === OTHER ? state.font : v);
    if (v === OTHER) { $('pr-font-name').focus(); $('pr-font-name').select(); }
  });
  $('pr-font-name').addEventListener('input', () => setFont(fontName($('pr-font-name').value)));
  $('pr-font-name').addEventListener('blur', () => { $('pr-font-name').value = state.font; });
  $('pr-line').addEventListener('input', () => { state.lineWidthPt = Number($('pr-line').value); state.lineTyped = true; showStyle(); changed(); });
  $('pr-tick-dir').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-value]');
    if (!b) return;
    state.ticks = { ...state.ticks, direction: b.dataset.value };
    showTicks();
    changed();
  });
  $('pr-tick-sides').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-value]');
    if (!b) return;
    state.ticks = { ...state.ticks, [b.dataset.value]: !state.ticks[b.dataset.value] };
    showTicks();
    changed();
  });
  $('pr-style').addEventListener('click', () => { Object.assign(state, STYLE); showState(); changed(); });
  $('pr-dpi').addEventListener('change', () => {
    const v = $('pr-dpi').value;
    if (v !== CUSTOM) state.dpi = Number(v);
    $('pr-dpi-custom').closest('label').hidden = v !== CUSTOM;
    $('pr-dpi-custom').value = state.dpi;
    changed();
  });
  $('pr-dpi-custom').addEventListener('input', () => { state.dpi = Number($('pr-dpi-custom').value); changed(); });
  for (const [id, keyName] of [['pr-cbar-pos', 'colorbarPosition'], ['pr-bg', 'background']]) {
    $(id).addEventListener('click', (e) => {
      const b = e.target.closest('button[data-value]');
      if (!b) return;
      state[keyName] = b.dataset.value;
      seg($(id), b.dataset.value);
      changed();
    });
  }
  $('pr-grid').addEventListener('change', () => { state.grid = $('pr-grid').checked; changed(); });
  $('pr-title-on').addEventListener('change', () => { state.titleOn = $('pr-title-on').checked; $('pr-title-text').hidden = !state.titleOn; changed(); });
  $('pr-title-text').addEventListener('input', () => { if (fields.title) state.titles[fields.title] = $('pr-title-text').value; changed(); });
  $('pr-cbar-on').addEventListener('change', () => { state.colorbarOn = $('pr-cbar-on').checked; showColorbarFields(); changed(); });
  $('pr-cbar-label').addEventListener('input', () => { if (base) state.labels[base.defaultLabel] = $('pr-cbar-label').value; changed(); });
  for (const id of ['pr-u0', 'pr-u1', 'pr-v0', 'pr-v1']) {
    $(id).addEventListener('input', () => {
      if (fields.region) state.regions[fields.region] = typedRegion();
      $('pr-region-view').disabled = false;
      changed();
    });
  }
  $('pr-region-view').addEventListener('click', () => {
    delete state.regions[fields.region];
    if (base) showRegion();
    changed();
  });
  $('pr-slice').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-value]');
    if (!b || b.dataset.value === state.slice) return;
    select(b.dataset.value);
  });
  $('pr-zoom').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-value]');
    if (!b) return;
    zoom = b.dataset.value;
    seg($('pr-zoom'), zoom);
    preview(job);
  });
  new ResizeObserver(() => { if (active && layout && zoom === 'fit') { clearTimeout(previewTimer); previewTimer = setTimeout(() => preview(job), 120); } }).observe($('pr-stage'));
  $('pr-svg').onclick = () => files.svg && hooks.download(files.svg, `${base.fileStem}.svg`);
  $('pr-png').onclick = () => files.png && hooks.download(files.png, `${base.fileStem}.png`);
  $('pr-pdf').onclick = () => {
    if (files.pdf) { hooks.download(files.pdf, `${base.fileStem}.pdf`); return; }
    // The first PDF: load its tools and make it; Save PDF then downloads it.
    pdfWanted = true;
    update();
  };

  /** Show slice `key`: its region, title and the colorbar label for its quantity. */
  function select(key) {
    state.slice = key;
    seg($('pr-slice'), key);
    base = hooks.base(key);
    if (base) fillFields();
    update();
  }

  function setActive(on) {
    active = on;
    hooks.setMode(on);
    seg($('mode-tabs'), on ? 'production' : 'views');
    if (!on) { job++; clearTimeout(previewTimer); clearTimeout(exportTimer); }
  }

  /** Open the tab on slice `key` (a slice's Figure button), or on the last one shown. */
  function open(key) {
    setActive(true);
    showState();
    showSlices();
    select(key ?? state.slice);
  }

  $('mode-tabs').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-value]');
    if (!b) return;
    if (b.dataset.value === 'production') { if (!active) open(); } else if (active) setActive(false);
  });

  /** The slice or the color scale changed: follow it (the region typed stays, a region not typed follows the view). */
  function refresh() {
    if (!active) return;
    clearTimeout(previewTimer);
    previewTimer = setTimeout(() => {
      base = state.slice ? hooks.base(state.slice) : null;
      if (base && !fieldsAreCurrent()) {
        // Another file, or other datasets shown: its slices and its fields.
        showSlices();
        fillFields();
      } else if (base && !state.regions[fields.region]) showRegion();
      update();
    }, 150);
  }

  return { open, refresh, active: () => active, close: () => setActive(false) };
}
