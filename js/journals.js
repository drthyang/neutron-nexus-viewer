// What journals ask of a figure, and what the Production tab takes from it: the
// widths, the text size, and the limits it checks (text, lines, resolution,
// height, typeface). The templates, widths and rules are MOTIF's (its
// src/ui/journals.ts names each publisher's page and when it was read; same
// author and licence). Pure functions: production-ui.js shows them.

import { fontSerif, pdfFont, PDF_FONTS } from './fonts.js';

/** Points in a millimetre. */
const PT_PER_MM = 72 / 25.4;
const MM_PER = { cm: 10, in: 25.4 };

/**
 * Height of a capital over the font size, of the font the PDF embeds for `font`
 * (fonts.js). The SVG's own font (Helvetica, Avenir, ...) is measured in the browser;
 * where a journal asks for a height in mm, the smaller of the two counts, so the SVG
 * and the PDF both keep to it.
 */
export const capHeightOf = (font) => PDF_FONTS[pdfFont(font)].cap;

/** Superscripts (the exponents of 10ⁿ) are not set smaller than this where the journal gives no size of its own, in pt. */
export const SUP_MIN_PT = 5;

/**
 * The templates. Journals with the same rules are one template.
 * - sizes: the column widths, as the journal states them
 * - text: the size the template sets: { pt }, or { capMm } for capitals of that height
 * - rules, each only where the journal gives it: ptMin and ptMax (text, pt), capMinMm and
 *   capMaxMm (capitals, mm), supMin (the smallest character, so superscripts too, pt),
 *   lineMin and lineMax (pt; lineOver: thicker than it), dpiMin, heightMm, widthMm, sansSerif
 *   (a typeface without serifs), fonts (the only ones, by name)
 * - linePt: the line width the template sets where the default (0.5 pt) is outside its rule
 * - note: the rules in a few words
 */
export const JOURNALS = [
  {
    id: 'nature', publisher: 'Springer Nature', name: 'Nature',
    sizes: [
      { id: 'nature-1', label: 'Single column, 89 mm', width: 8.9, unit: 'cm' },
      { id: 'nature-1.5', label: '1.5 columns, 120 mm', width: 12, unit: 'cm' },
      { id: 'nature-2', label: 'Double column, 183 mm', width: 18.3, unit: 'cm' },
    ],
    text: { pt: 7 }, rules: { ptMin: 5, ptMax: 7, supMin: 5, lineMin: 0.25, lineMax: 1, heightMm: 170 },
    note: 'Text 5 to 7 pt, lines 0.25 to 1 pt, height at most 17 cm.',
  },
  {
    id: 'ncomms', publisher: 'Springer Nature', name: 'Nature Communications, Nature Materials, Nature Physics',
    sizes: [
      { id: 'ncomms-1', label: 'Single column, 88 mm', width: 8.8, unit: 'cm' },
      { id: 'ncomms-2', label: 'Double column, 180 mm', width: 18, unit: 'cm' },
    ],
    text: { pt: 7 }, rules: { ptMin: 5, ptMax: 7, supMin: 5, widthMm: 180, sansSerif: true },
    note: 'Text 5 to 7 pt, sans serif, the same size in every figure; at most 180 mm wide.',
  },
  {
    id: 'science', publisher: 'AAAS', name: 'Science, Science Advances, Science Translational Medicine, Science Immunology, Science Robotics, Science Signaling',
    sizes: [
      { id: 'science-1', label: '1 column, 5.7 cm', width: 5.7, unit: 'cm' },
      { id: 'science-2', label: '2 columns, 12.1 cm', width: 12.1, unit: 'cm' },
      { id: 'science-3', label: '3 columns, 18.4 cm', width: 18.4, unit: 'cm' },
    ],
    text: { pt: 7 }, rules: { ptMin: 5, supMin: 5 },
    note: 'Lettering about 7 pt, not smaller than 5 pt; avoid wide variation in type size within a figure.',
  },
  {
    id: 'aps', publisher: 'American Physical Society', name: 'Physical Review journals (Letters, X, A to E, Applied, Materials, Research, PRX Quantum), Reviews of Modern Physics',
    sizes: [
      { id: 'aps-1', label: '1 column, 8.6 cm', width: 8.6, unit: 'cm' },
      { id: 'aps-2', label: '2 columns, 17.8 cm', width: 17.8, unit: 'cm' },
    ],
    text: { capMm: 2 }, rules: { capMinMm: 2, lineMin: 0.5, dpiMin: 600 },
    note: 'Lettering at least 2 mm high, lines at least 0.5 pt (0.18 mm), 600 dpi or more; 2 columns only if the detail needs it.',
  },
  {
    id: 'acs', publisher: 'American Chemical Society', name: 'JACS, Inorg. Chem., Chem. Mater.',
    sizes: [
      { id: 'acs-1', label: 'Single column, 3.33 in', width: 3.33, unit: 'in' },
      { id: 'acs-2', label: 'Double column, 7 in', width: 7, unit: 'in' },
    ],
    text: { pt: 7 }, rules: { ptMin: 4.5, supMin: 4.5, lineMin: 0.5, heightMm: 9.17 * 25.4 },
    note: 'Lettering at least 4.5 pt, lines at least 0.5 pt, height at most 9.17 in with the caption.',
  },
  {
    id: 'rsc', publisher: 'Royal Society of Chemistry', name: 'Dalton Trans., CrystEngComm, J. Mater. Chem.',
    sizes: [
      { id: 'rsc-1', label: 'Single column, 8.3 cm', width: 8.3, unit: 'cm' },
      { id: 'rsc-2', label: 'Double column, 17.1 cm', width: 17.1, unit: 'cm' },
    ],
    text: { pt: 7 }, rules: { heightMm: 233 },
    note: 'Text legible (no size given; 7 pt as for atom labels), at most 23.3 cm long.',
  },
  {
    id: 'elsevier', publisher: 'Elsevier', name: 'J. Solid State Chem., J. Alloys Compd.',
    sizes: [
      { id: 'elsevier-1', label: 'Single column, 90 mm', width: 9, unit: 'cm' },
      { id: 'elsevier-1.5', label: '1.5 columns, 140 mm', width: 14, unit: 'cm' },
      { id: 'elsevier-2', label: 'Double column, 190 mm', width: 19, unit: 'cm' },
    ],
    text: { pt: 7 }, rules: { ptMin: 7, supMin: 6, lineMin: 0.1 },
    note: 'Text 7 pt, subscripts and superscripts at least 6 pt, lines at least 0.1 pt. Elsevier’s common rules: check the journal’s own guide.',
  },
  {
    id: 'jpcm', publisher: 'IOP Publishing', name: 'J. Phys.: Condens. Matter',
    sizes: [
      { id: 'jpcm-1', label: 'Single column, 8.5 cm', width: 8.5, unit: 'cm' },
      { id: 'jpcm-2', label: 'Double column, 15 cm', width: 15, unit: 'cm' },
    ],
    text: { pt: 8 }, rules: { ptMin: 8, ptMax: 12, fonts: ['Helvetica', 'Arial', 'Times New Roman', 'Times', 'Courier', 'Courier New', 'Symbol'] },
    note: 'Text 8 to 12 pt at the final size; Times, Helvetica, Courier or Symbol.',
  },
  {
    id: 'iucr', publisher: 'IUCr', name: 'Acta Cryst., IUCrJ, J. Appl. Cryst.',
    sizes: [{ id: 'iucr-1', label: '1 column, 8.8 cm', width: 8.8, unit: 'cm' }],
    text: { capMm: 2 }, rules: { capMinMm: 1.5, capMaxMm: 3 },
    note: 'One column wide at most with its lettering; lettering ideally 1.5 to 3 mm high.',
  },
  {
    id: 'ammin', publisher: 'Mineralogical Society of America', name: 'American Mineralogist',
    sizes: [
      { id: 'ammin-1', label: '1 column, 19 picas (3.17 in)', width: 3.17, unit: 'in' },
      { id: 'ammin-2', label: '2 columns, 39 picas (6.5 in)', width: 6.5, unit: 'in' },
    ],
    text: { pt: 8 }, linePt: 0.6, rules: { ptMin: 8, supMin: 8, lineOver: 0.5, sansSerif: true },
    note: 'The smallest character at least 8 pt, lines thicker than 0.5 pt, sans serif.',
  },
];

/** The publishers, in the order of JOURNALS, each once. */
export const PUBLISHERS = [...new Set(JOURNALS.map((j) => j.publisher))];
/** The templates of one publisher. */
export const journalsOf = (publisher) => JOURNALS.filter((j) => j.publisher === publisher);
export const journalById = (id) => JOURNALS.find((j) => j.id === id) ?? null;
/** The template and size with the size id `id` ('nature-1'), or null. */
export const sizeById = (id) => {
  for (const journal of JOURNALS) {
    const size = journal.sizes.find((s) => s.id === id);
    if (size) return { journal, size };
  }
  return null;
};

/** A figure can take the whole width of a template, or one panel's share of it in a row of two, three or four. */
export const PARTS = [
  { id: '1', label: 'Full width', share: 1 },
  { id: '1/2', label: '1/2 width', share: 1 / 2 },
  { id: '1/3', label: '1/3 width', share: 1 / 3 },
  { id: '1/4', label: '1/4 width', share: 1 / 4 },
];
/** The width of `part` of a size, in mm: rounded to 0.01 of the size's unit (cm or in). */
export function partWidthMm(size, part) {
  const share = PARTS.find((p) => p.id === part)?.share ?? 1;
  return Number(((Math.round(size.width * share * 100) / 100) * MM_PER[size.unit]).toFixed(4));
}

/** The text size (pt) a template sets in a font whose capitals are `cap` of its size; from a height in mm, rounded up to half a point. */
export function journalTextPt(journal, cap) {
  if (journal.text.pt) return journal.text.pt;
  return Math.ceil(((journal.text.capMm * PT_PER_MM) / cap) * 2 - 1e-9) / 2;
}

/** The line width a template sets: its own, else `pt` brought inside its rule. */
export function journalLinePt(journal, pt) {
  const { lineMin, lineMax, lineOver } = journal.rules;
  if (lineOver != null && !(pt > lineOver)) return journal.linePt;
  return Math.min(Math.max(pt, lineMin ?? pt), lineMax ?? Infinity);
}

/** The smallest a superscript may be in pt: the journal's smallest character, else 5 pt. */
export const supMinPt = (journal) => journal?.rules.supMin ?? SUP_MIN_PT;

const n = (x) => String(Number(x.toFixed(2)));

/**
 * What in a figure is outside its journal's rules, as sentences (none: it keeps to them).
 * `f`: { fontPt (tick labels), labelPt (axis titles; as fontPt without it), supPt (its superscripts,
 * null without any), cap (capitals over the font size), lineWidthPt, dpi, widthMm, heightMm, font }.
 * The smaller text is held to the least sizes and the larger to the greatest. Arial and Times New
 * Roman count as Helvetica and Times; a font not known here is not judged (fontUnjudged()).
 */
export function journalProblems(journal, f) {
  const r = journal.rules, out = [], eps = 1e-6;
  const small = Math.min(f.fontPt, f.labelPt ?? f.fontPt), large = Math.max(f.fontPt, f.labelPt ?? f.fontPt);
  const capMm = (pt) => (pt * f.cap) / PT_PER_MM;
  if (r.ptMin != null && small < r.ptMin - eps) out.push(`text ${n(small)} pt (at least ${n(r.ptMin)} pt)`);
  if (r.ptMax != null && large > r.ptMax + eps) out.push(`text ${n(large)} pt (at most ${n(r.ptMax)} pt)`);
  if (r.capMinMm != null && capMm(small) < r.capMinMm - eps) out.push(`capitals ${n(capMm(small))} mm high (at least ${n(r.capMinMm)} mm)`);
  if (r.capMaxMm != null && capMm(large) > r.capMaxMm + eps) out.push(`capitals ${n(capMm(large))} mm high (at most ${n(r.capMaxMm)} mm)`);
  if (r.supMin != null && f.supPt != null && f.supPt < r.supMin - eps) out.push(`superscripts ${n(f.supPt)} pt (at least ${n(r.supMin)} pt)`);
  if (r.lineMin != null && f.lineWidthPt < r.lineMin - eps) out.push(`lines ${n(f.lineWidthPt)} pt (at least ${n(r.lineMin)} pt)`);
  if (r.lineMax != null && f.lineWidthPt > r.lineMax + eps) out.push(`lines ${n(f.lineWidthPt)} pt (at most ${n(r.lineMax)} pt)`);
  if (r.lineOver != null && !(f.lineWidthPt > r.lineOver + eps)) out.push(`lines ${n(f.lineWidthPt)} pt (thicker than ${n(r.lineOver)} pt)`);
  if (r.dpiMin != null && f.dpi < r.dpiMin) out.push(`${f.dpi} dpi (at least ${r.dpiMin})`);
  // 0.05 mm: a height in the field is rounded to 0.1 mm.
  if (r.heightMm != null && f.heightMm > r.heightMm + 0.05) out.push(`${n(f.heightMm / 10)} cm tall (at most ${n(r.heightMm / 10)} cm)`);
  if (r.widthMm != null && f.widthMm > r.widthMm + 0.05) out.push(`${n(f.widthMm / 10)} cm wide (at most ${n(r.widthMm / 10)} cm)`);
  if (r.sansSerif && fontSerif(f.font) === true) out.push('the font (sans serif)');
  if (r.fonts && !r.fonts.includes(f.font)) out.push('the font (Times, Helvetica, Courier or Symbol)');
  return out;
}

/** Does the journal ask for a typeface without serifs, with `font` not known here, so that it cannot be checked? */
export const fontUnjudged = (journal, font) => !!journal.rules.sansSerif && fontSerif(font) === null;
