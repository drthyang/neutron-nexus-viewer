// What the Production tab keeps, apart from the page so it can be tested: the
// numbers typed in its fields, which dataset and slice a typed region or title
// belongs to, the scale in words, and what a session kept by an earlier version says.

import { fontName, isListed } from './fonts.js';

/** The number typed in a field; NaN when it is empty (Number('') would be 0). */
export const fieldNumber = (text) => (String(text).trim() === '' ? NaN : Number(text));

/** The text of a field for `x`: 6 significant digits; empty when there is no number (NaN, which is null once stored as JSON). */
export const fieldText = (x) => (Number.isFinite(x) ? String(Number(x.toPrecision(6))) : '');

/**
 * What tells a dataset from any other: its file's name and size, and its
 * intensities' statistics, since two files can share a name (300K/volume.nxs and
 * 10K/volume.nxs) and, on the same grid, a size. The same file opened again has
 * the same id, so what was typed for it is found again.
 */
export const datasetId = (name, size, { valid, min, max }) => JSON.stringify([name, size, valid, min, max]);

/**
 * Where a slice's typed region and title are kept, from the ids of A (`a`) and of
 * the datasets shown, in order (`shown`). The region belongs to A, whose axes it is
 * in, so one region makes the figures of A, of B and of both. The title belongs to
 * the datasets shown, so it is never put on another dataset's figure.
 */
export const regionKey = ({ a }, slice) => JSON.stringify([a, slice]);
export const titleKey = ({ shown }, slice) => JSON.stringify([shown, slice]);

/** Is `r` a region ({ u, v }) a slice can be drawn over: both ends of each axis, the minimum below the maximum? */
export const isRegion = (r) => ['u', 'v'].every((k) => r?.[k]?.length === 2 && r[k].every(Number.isFinite) && r[k][0] < r[k][1]);

/** The region of a slice whose fields are not on screen, as they would give it: the one typed for it, if it is one, else its `view`; to the fields' 6 digits. */
export function shownRegion(typed, view) {
  const r = isRegion(typed) ? typed : view, read = (x) => fieldNumber(fieldText(x));
  return { u: r.u.map(read), v: r.v.map(read) };
}

/** How long a unit of each axis is on the page, `mm` = { u, v }: "H 3.74 and K 3.74 mm per r.l.u.", "H 3.74 mm per r.l.u., E 0.5 mm per meV". */
export function scaleText([x, y], mm) {
  const num = (v) => String(Number(v.toPrecision(4))), per = (a) => `mm per ${a.units || 'unit'}`;
  return x.units === y.units ? `${x.name} ${num(mm.u)} and ${y.name} ${num(mm.v)} ${per(x)}` : `${x.name} ${num(mm.u)} ${per(x)}, ${y.name} ${num(mm.v)} ${per(y)}`;
}

/** The fonts a session from before MOTIF's list kept ('page', the page's own font, is no longer offered). */
const OLD_FONTS = { sans: 'Helvetica', serif: 'Times New Roman', page: 'Helvetica' };

/**
 * A session's stored settings as they are read now: an old font by its name, a font not in
 * the list as a typed one, and one text size for all the text as the size of both.
 */
export function readSession(stored) {
  const s = { ...stored };
  if ('font' in s) {
    s.font = OLD_FONTS[s.font] ?? fontName(s.font);
    s.fontTyped = !!s.fontTyped || !isListed(s.font);
  }
  if ('fontPt' in s && !('labelPt' in s)) s.labelPt = s.fontPt;
  return s;
}
