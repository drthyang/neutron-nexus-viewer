// Short labels for the files being compared (the part of each name that tells it from the others), and the names of saved slices and cuts.

// A part longer than this is not a short label; the caller shortens the full name instead.
const MAX_PART = 24;

/**
 * The part of each file name that differs from the others: the words (runs of
 * characters between "_", "-", "." and spaces) left once the words that all the
 * names start with and end with are removed, so demo_300K.nxs and demo_10K.nxs
 * give "300K" and "10K". Returns one part per name, in order, or null when the
 * names have no such parts: fewer than two names, a name with nothing left (one
 * name is the other with words added), two names with the same part, or a part
 * too long to be a short label.
 */
export function distinctParts(names) {
  if (names.length < 2) return null;
  const words = (s) => s.match(/[^_\-. ]+|[_\-. ]+/g) ?? [];
  const trim = (parts) => parts.join('').replace(/^[_\-. ]+|[_\-. ]+$/g, '');
  const ws = names.map(words), n = Math.min(...ws.map((w) => w.length));
  let head = 0, tail = 0;
  while (head < n && ws.every((w) => w[head] === ws[0][head])) head++;
  while (tail < n - head && ws.every((w) => w[w.length - 1 - tail] === ws[0][ws[0].length - 1 - tail])) tail++;
  const parts = ws.map((w) => trim(w.slice(head, w.length - tail)));
  if (parts.some((p) => !p || p.length > MAX_PART) || new Set(parts).size < parts.length) return null;
  return parts;
}

/**
 * `name` cut at its end to what `fits` accepts: the name itself, or its longest
 * start followed by "…" ("demo_300K…"); '' when not even one character fits.
 */
export function nameStart(name, fits) {
  if (fits(name)) return name;
  for (let n = name.length - 1; n > 0; n--) {
    const text = `${name.slice(0, n)}…`;
    if (fits(text)) return text;
  }
  return '';
}

/** An axis label as a word of a file name: H, HH0 for [H,H,0], -KK0 for [-K,K,0]. */
export const axisWord = (label) => label.replace(/−/g, '-').replace(/[[\](),\s]/g, '');

/**
 * The file name of a slice, without its extension: the dataset's `stem`, the plane, the fixed
 * axis and its value, and the `region` ({ u, v }, each [min, max]) along an axis it does not
 * show whole, so different regions of a slice have different names: demo_300K_HK_L0.5,
 * demo_300K_HK_L0.5_H-10to10_K-2to2. X, Y and F are the plane's two axes and the fixed one
 * ({ label, edges }). It adds no characters but letters, digits, "_", "-" and "." (journals' submission
 * systems and LaTeX take these), beyond what the labels hold.
 */
export function sliceName(stem, [X, Y, F], center, { u, v }) {
  const num = (x) => String(Number(x.toPrecision(6)));
  const value = (dim, text) => { const w = axisWord(dim.label); return `${w}${w.length > 1 ? '_' : ''}${text}`; };
  const part = (dim, [lo, hi]) => {
    const first = dim.edges[0], last = dim.edges[dim.edges.length - 1], close = 1e-5 * (last - first);
    return Math.abs(lo - first) < close && Math.abs(hi - last) < close ? null : value(dim, `${num(lo)}to${num(hi)}`);
  };
  const x = axisWord(X.label), y = axisWord(Y.label);
  return [stem, x.length > 1 || y.length > 1 ? `${x}_${y}` : x + y, value(F, num(center)), part(X, u), part(Y, v)].filter(Boolean).join('_');
}
