// What the Production tab keeps, apart from the page so it can be tested: the
// numbers typed in its fields, and which dataset and slice a typed region or
// title belongs to.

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
