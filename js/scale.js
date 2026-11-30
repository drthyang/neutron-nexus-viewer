// The color scale and axis ticks, shared by the views and the figure export
// (figure.js), so a figure shows exactly the scale the view shows (pure functions).

const roundTo = (x, step) => Number((Math.round(x / step) * step).toPrecision(12));
const sig = (x, n = 2) => Number(x.toPrecision(n));

/** A value as the readouts and colorbars show it: 3 significant digits, or 1.2e5 / 1e−4 at the extremes. */
export function fmtValue(v) {
  if (v === 0) return '0';
  const a = Math.abs(v);
  const s = a >= 1e5 || a < 1e-3 ? v.toExponential(1).replace(/\.0e/, 'e').replace('e+', 'e') : String(sig(v, 3));
  return s.replace('-', '−');
}

/** The tick step of 1, 2, 2.5 or 5 times a power of ten at or just above `raw`. */
export function niceStep(raw) {
  const p = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 2.5, 5, 10].map((m) => m * p).find((s) => s >= raw * 0.999);
}

/** Ticks on [lo, hi]: about `count` steps, or every `fixedStep`. */
export function niceTicks(lo, hi, count = 5, fixedStep = null) {
  const raw = (hi - lo) / count;
  if (!(raw > 0)) return [];
  const step = fixedStep ?? niceStep(raw);
  const out = [];
  for (let k = Math.ceil(lo / step - 1e-9); k * step <= hi + step * 1e-9; k++) out.push(roundTo(k * step, step / 100));
  return out;
}

/**
 * The color scale of settings `s` ({ scale: 'linear' | 'log' | 'asinh', min, max, soft }):
 * a value's place on the colormap, 0 at vmin to 1 at vmax, clamped (0 for v ≤ 0 on a log scale).
 */
export function scaler(s) {
  const f = s.scale === 'asinh' ? (v) => Math.asinh(v / s.soft) : s.scale === 'log' ? Math.log10 : (v) => v;
  const lo = f(s.min), span = f(s.max) - lo;
  return (v) => {
    if (s.scale === 'log' && v <= 0) return 0;
    const t = (f(v) - lo) / span;
    return t < 0 ? 0 : t > 1 ? 1 : t;
  };
}

/** Colorbar ticks inside [vmin, vmax]: nice linear ones, or powers of ten (and 0 on an asinh scale). */
export function colorTicks(s) {
  const lo = s.min, hi = s.max;
  if (s.scale === 'linear') return niceTicks(lo, hi, 4);
  const out = [];
  if (s.scale === 'asinh' && lo <= 0 && hi >= 0) out.push(0);
  const top = Math.ceil(Math.log10(Math.max(Math.abs(lo), Math.abs(hi))));
  const bottom = s.scale === 'log' ? Math.floor(Math.log10(lo)) : Math.floor(Math.log10(s.soft));
  for (let k = bottom; k <= top; k++) for (const v of [10 ** k, -(10 ** k)]) if (v >= lo && v <= hi) out.push(v);
  return out.sort((a, b) => a - b);
}
