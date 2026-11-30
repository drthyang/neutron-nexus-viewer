// The Figure dialog: a slice as a figure for publication, at a journal's column
// width (figure.js lays it out). The SVG is the source; the PNG is drawn from it
// at 600 dpi (lower only where a phone could not hold the image) and carries its
// resolution. Both are made ahead of the click, so Save downloads at once, as
// iOS Safari needs.

import { figureSVG, FONT_FAMILY, FONT_PT, JOURNALS, pngSize, WIDTH_MM, withPngDpi } from './figure.js';

const $ = (id) => document.getElementById(id);
const KEY = 'nxv-figure';
const CUSTOM = 'custom';

/**
 * `hooks`: base(p) returns the figure of panel p as the view shows it (figureSVG's
 * spec without the dialog's choices, plus defaultTitle, defaultLabel, grid
 * { show, label } and fileStem), or null without data; download(blob, name) saves a file.
 * Returns open(p).
 */
export function setupFigure(hooks) {
  const dlg = $('figure');
  let panel = null, base = null, current = null, png = null, job = 0, timer = 0;
  // The label typed for a quantity stays for that quantity while the page is open.
  const labels = new Map();

  const sel = $('fig-journal');
  sel.innerHTML = [...JOURNALS.map((j) => `<option value="${j.id}">${j.label}, ${j.id.startsWith('nature') ? `${j.mm} mm` : `${j.mm / 10} cm`}</option>`),
    `<option value="${CUSTOM}">Custom width</option>`].join('');

  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY)) ?? {}; } catch { /* storage unavailable */ }
  if (JOURNALS.some((j) => j.id === saved.journal) || saved.journal === CUSTOM) sel.value = saved.journal;
  if (saved.width >= WIDTH_MM.min && saved.width <= WIDTH_MM.max) $('fig-width').value = saved.width;
  if (saved.font >= FONT_PT.min && saved.font <= FONT_PT.max) $('fig-font').value = saved.font;
  if (['white', 'transparent'].includes(saved.background)) setBackground(saved.background);

  function setBackground(value) {
    const seg = $('fig-bg');
    seg.dataset.value = value;
    for (const b of seg.querySelectorAll('button')) b.classList.toggle('on', b.dataset.value === value);
  }
  const note = (msg, kind = '') => {
    $('fig-note').textContent = msg;
    $('fig-note').className = `note ${kind}`;
    $('fig-note').hidden = !msg;
  };

  /** The dialog's choices, checked: { widthMm, fontPt, background, title, colorbarLabel, grid }. */
  function choices() {
    const custom = sel.value === CUSTOM;
    $('fig-custom-wrap').hidden = !custom;
    const widthMm = custom ? Number($('fig-width').value) : JOURNALS.find((j) => j.id === sel.value).mm;
    if (!(widthMm >= WIDTH_MM.min && widthMm <= WIDTH_MM.max)) throw new Error(`Use a width from ${WIDTH_MM.min} to ${WIDTH_MM.max} mm.`);
    const fontPt = Number($('fig-font').value);
    if (!(fontPt >= FONT_PT.min && fontPt <= FONT_PT.max)) throw new Error(`Use lettering from ${FONT_PT.min} to ${FONT_PT.max} pt.`);
    $('fig-title-text').hidden = !$('fig-title-on').checked;
    return {
      widthMm, fontPt, background: $('fig-bg').dataset.value,
      title: $('fig-title-on').checked ? $('fig-title-text').value.trim() : '',
      colorbarLabel: $('fig-cbar-label').value.trim(),
      grid: { show: $('fig-grid').checked, name: base.grid.label },
    };
  }

  /** Text widths as the browser's own sans-serif sets them (the SVG's font). */
  const ctx = document.createElement('canvas').getContext('2d');
  const measure = (text, size) => {
    ctx.font = `${size * 10}px ${FONT_FAMILY}`;
    return ctx.measureText(text).width / 10;
  };

  /** Lay the figure out again, show it, and start its PNG. */
  function update() {
    clearTimeout(timer);
    png = null;
    $('fig-png').disabled = $('fig-svg').disabled = true;
    let c;
    try {
      c = choices();
      current = figureSVG({ ...base, ...c }, measure);
    } catch (err) {
      current = null;
      note(err.message, 'error');
      return;
    }
    note('');
    try { localStorage.setItem(KEY, JSON.stringify({ journal: sel.value, width: Number($('fig-width').value), font: c.fontPt, background: c.background })); } catch { /* storage unavailable */ }
    const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(current.svg)}`;
    $('fig-preview').src = url;
    $('fig-svg').disabled = false;
    const size = pngSize(current.widthMm, current.heightMm);
    $('fig-size').textContent = `${fmtMm(current.widthMm)} × ${fmtMm(current.heightMm)} mm · ${c.fontPt} pt · PNG ${size.width} × ${size.height} px at ${size.dpi} dpi`;
    $('fig-png').textContent = 'Rendering…';
    const mine = ++job;
    timer = setTimeout(() => renderPNG(url, size).then((blob) => {
      if (mine !== job) return;
      png = blob;
      $('fig-png').textContent = 'Save PNG';
      $('fig-png').disabled = false;
    }, (err) => {
      if (mine !== job) return;
      $('fig-png').textContent = 'Save PNG';
      note(`The PNG could not be drawn: ${err.message}. Save the SVG instead.`, 'error');
    }), 250);
  }
  const fmtMm = (x) => String(Number(x.toFixed(1)));

  /** The SVG drawn on a canvas at `size` (pngSize), as a PNG that states its dpi. */
  async function renderPNG(url, size) {
    const img = new Image();
    img.src = url;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = size.width;
    canvas.height = size.height;
    const c = canvas.getContext('2d');
    c.drawImage(img, 0, 0, size.width, size.height);
    const blob = await new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('the browser made no image'))), 'image/png'));
    const bytes = withPngDpi(new Uint8Array(await blob.arrayBuffer()), size.dpi);
    canvas.width = canvas.height = 0;
    return new Blob([bytes], { type: 'image/png' });
  }

  function open(p) {
    base = hooks.base(p);
    if (!base) return;
    panel = p;
    $('fig-title').textContent = `Figure: ${base.defaultTitle}`;
    $('fig-cbar-label').value = labels.get(base.defaultLabel) ?? base.defaultLabel;
    $('fig-title-text').value = base.defaultTitle;
    $('fig-title-on').checked = false;
    $('fig-grid').checked = base.grid.show;
    $('fig-grid-label').textContent = base.grid.label;
    if (!dlg.open) dlg.showModal();
    update();
  }

  const close = () => { job++; clearTimeout(timer); dlg.close(); panel = null; };
  $('fig-close').onclick = $('fig-cancel').onclick = close;
  dlg.addEventListener('close', () => { job++; clearTimeout(timer); });
  for (const id of ['fig-journal', 'fig-width', 'fig-font', 'fig-title-on', 'fig-title-text', 'fig-grid']) $(id).addEventListener(id === 'fig-journal' || id.endsWith('-on') || id === 'fig-grid' ? 'change' : 'input', () => panel && update());
  $('fig-cbar-label').addEventListener('input', () => {
    if (!panel) return;
    labels.set(base.defaultLabel, $('fig-cbar-label').value);
    update();
  });
  $('fig-bg').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-value]');
    if (!b || !panel) return;
    setBackground(b.dataset.value);
    update();
  });
  $('fig-svg').onclick = () => {
    if (current) hooks.download(new Blob([current.svg], { type: 'image/svg+xml' }), `${base.fileStem}.svg`);
  };
  $('fig-png').onclick = () => {
    if (png) hooks.download(png, `${base.fileStem}.png`);
  };

  return { open, isOpen: () => dlg.open, panel: () => panel };
}
