// S(Q), F(Q) and G(r) in the I(Q) view: the settings in the I(Q) options (composition, radiation,
// scale, self term, Q and r ranges, r_poly, Lorch, ρ₀), the reduction of each dataset's I(Q)
// with them (pdf.js), the curves the plot draws, and their text files.

import { pdfSeries, pdfText, qWindow, reducePowder } from './pdf.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmt = (x, d = 4) => (Number.isFinite(x) ? String(Number(x.toPrecision(d))).replace('-', '−') : '—');
const KEY = 'nxv-total-scattering';

export { FUNCTIONS } from './pdf.js';

/**
 * `hooks`: changed() is called when a setting changes. Returns settings(), reduce(data,
 * window, lattice) (with the dataset's own cell, or null; cached; { error } when it cannot),
 * windowOf(data), series(fn, reduction, data) for the plot, describe(reduction) for the
 * options, and text(fn, sets, header) for a download.
 */
export function setupTotalScattering(hooks) {
  const ids = ['ts-formula', 'ts-z', 'ts-degree', 'ts-qmin', 'ts-qmax', 'ts-rpoly', 'ts-rmin', 'ts-rmax', 'ts-rstep', 'ts-rho0'];
  const segs = ['ts-radiation', 'ts-mode', 'ts-self'];
  let cache = new WeakMap(), version = 0;
  restore();
  const changed = () => {
    version++;
    cache = new WeakMap();
    save();
    $('ts-self').closest('.field').hidden = $('ts-radiation').dataset.value === 'xray';
    hooks.changed();
  };
  for (const id of ids) $(id).addEventListener('change', changed);
  $('ts-lorch').addEventListener('change', changed);
  for (const id of segs) {
    for (const b of $(id).querySelectorAll('button')) {
      b.addEventListener('click', () => {
        $(id).dataset.value = b.dataset.value;
        for (const o of $(id).querySelectorAll('button')) o.classList.toggle('on', o === b);
        changed();
      });
    }
  }
  $('ts-self').closest('.field').hidden = $('ts-radiation').dataset.value === 'xray';

  const number = (id) => {
    const v = $(id).value.trim();
    return v === '' ? null : Number(v);
  };
  function settings() {
    return {
      formula: $('ts-formula').value.trim(), z: number('ts-z') ?? 1, radiation: $('ts-radiation').dataset.value,
      mode: $('ts-mode').dataset.value, self: $('ts-self').dataset.value, qmin: number('ts-qmin'), qmax: number('ts-qmax'),
      rpoly: number('ts-rpoly') ?? 0, rmin: number('ts-rmin') ?? 0.01, rmax: number('ts-rmax') ?? 30, rstep: number('ts-rstep') ?? 0.01,
      rho0: number('ts-rho0'), lorch: $('ts-lorch').checked, scaleDegree: Math.max(0, Math.round(number('ts-degree') ?? 0)),
    };
  }
  function save() {
    const s = settings();
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* storage unavailable */ }
  }
  function restore() {
    let s = null;
    try { s = JSON.parse(localStorage.getItem(KEY)); } catch { /* storage unavailable */ }
    if (!s) return;
    const put = (id, v) => { if (v != null) $(id).value = v; };
    put('ts-formula', s.formula); put('ts-z', s.z); put('ts-qmin', s.qmin); put('ts-qmax', s.qmax); put('ts-rpoly', s.rpoly);
    put('ts-degree', s.scaleDegree); put('ts-rmin', s.rmin); put('ts-rmax', s.rmax); put('ts-rstep', s.rstep); put('ts-rho0', s.rho0);
    $('ts-lorch').checked = !!s.lorch;
    for (const [id, v] of [['ts-radiation', s.radiation], ['ts-mode', s.mode], ['ts-self', s.self]]) {
      const b = v && $(id).querySelector(`button[data-value="${v}"]`);
      if (!b) continue;
      $(id).dataset.value = v;
      for (const o of $(id).querySelectorAll('button')) o.classList.toggle('on', o === b);
    }
  }

  /** The Q window for `data` (A's I(Q)): the typed one, or from its coverage. */
  function windowOf(data) {
    const s = settings();
    if (s.qmin != null && s.qmax != null) return { qmin: s.qmin, qmax: s.qmax };
    const w = qWindow(data);
    return { qmin: s.qmin ?? w.qmin, qmax: s.qmax ?? w.qmax };
  }

  /**
   * The reduction of one dataset's I(Q) over `window` (A's, so that every dataset has the same
   * shells), with that dataset's own cell `lattice` for ρ₀ (a dataset is a file of its own).
   */
  function reduce(data, window, lattice) {
    const key = `${version} ${window.qmin} ${window.qmax}`, hit = cache.get(data);
    if (hit?.key === key) return hit.value;
    let value;
    try {
      value = reducePowder(data, { ...settings(), ...window }, lattice ?? null);
    } catch (err) {
      value = { error: err.message };
    }
    cache.set(data, { key, value });
    return value;
  }

  /** The coefficients and the reduction's numbers, as rows of the options' list. */
  function describe(red) {
    const el = $('ts-coef');
    if (!red || red.error) {
      el.innerHTML = red?.error ? `<dt>S(Q)</dt><dd>${esc(red.error)}</dd>` : '';
      return;
    }
    const c = red.comp, rows = [];
    const unit = c.radiation === 'xray' ? 'e², at Q = 0' : 'fm²';
    rows.push(['Atoms', `${Object.entries(c.fractions).map(([el, f]) => `${el} ${fmt(f)}`).join(', ')}; ${fmt(c.atomsPerCell)} per cell`]);
    rows.push(['⟨b⟩², ⟨b²⟩', `${fmt(c.bAvg2)}, ${fmt(c.b2Avg)} ${unit}`]);
    if (c.radiation !== 'xray') rows.push(['⟨b_tot²⟩, L', `${fmt(c.bTot2)} fm² (incoherent ${fmt(c.incoherent)}), Laue term ${fmt(c.laue)}`]);
    rows.push(['Faber–Ziman', c.weights.map(({ i, j, w }) => `W ${i}–${j} ${fmt(w)}`).join(', ')]);
    rows.push(['ρ₀', red.rho0 ? `${fmt(red.rho0)} Å⁻³${red.rho0Note ? ` — ${red.rho0Note}` : ''}` : 'no cell: type ρ₀']);
    const sq = red.sq;
    rows.push(['Q window', `${fmt(sq.qmin)} to ${fmt(sq.qmax)} Å⁻¹, ${sq.q.length} shells`]);
    rows.push(['Scale', sq.mode === 'adhoc'
      ? `ad hoc, α = ${fmt(sq.alpha)}${sq.scaleDegree ? ` (α(Q) of degree ${sq.scaleDegree} in ln I, from ${fmt(sq.scale[0])} to ${fmt(sq.scale[sq.scale.length - 1])})` : ''}${sq.polynomial ? `; polynomial degree ${fmt(sq.polynomial.degree, 3)} (r_poly ${fmt(sq.polynomial.rpoly)} Å)` : ''}`
      : `absolute (barn sr⁻¹ atom⁻¹${c.radiation === 'xray' ? '; X-rays r_e²f², Compton removed' : ''})`]);
    if (sq.spikes?.warning) rows.push(['⚠ Hot voxels', sq.spikes.warning]);
    else if (sq.spikes?.note) rows.push(['Single-voxel shells', sq.spikes.note]);
    if (sq.gapNote) rows.push(['⚠ Missing shells', sq.gapNote]);
    if (red.check) rows.push(['Density check', `G(r) slope / −4πρ₀ = ${fmt(red.check.ratio, 3)} over ${fmt(red.check.rmin, 3)}–${fmt(red.check.rmax, 3)} Å (1 if the scale is right)`]);
    el.innerHTML = rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('');
  }

  return { settings, windowOf, reduce, series: pdfSeries, describe, text: (fn, sets, header) => pdfText(fn, sets, header) };
}
