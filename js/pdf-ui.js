// S(Q), F(Q) and G(r) in the I(Q) view: the settings in the I(Q) options (composition, radiation,
// scale, self term, Q and r ranges, r_poly, Lorch, ρ₀), the reduction of each dataset's I(Q)
// with them (pdf.js), the curves the plot draws, and their text files.

import { qWindow, reducePowder } from './pdf.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmt = (x, d = 4) => (Number.isFinite(x) ? String(Number(x.toPrecision(d))).replace('-', '−') : '—');
const KEY = 'nxv-total-scattering';

/** What each function of the view is: its axis titles, file extension and columns. */
export const FUNCTIONS = {
  sq: { label: 'S(Q)', x: 'Q (Å⁻¹)', y: 'S(Q)', ext: 'sq', columns: ['Q', 'S', 'dS'] },
  fq: { label: 'F(Q)', x: 'Q (Å⁻¹)', y: 'F(Q) = Q[S(Q) − 1] (Å⁻¹)', ext: 'fq', columns: ['Q', 'F', 'dF'] },
  gr: { label: 'G(r)', x: 'r (Å)', y: 'G(r) (Å⁻²)', ext: 'gr', columns: ['r', 'G', 'dG'] },
};

/**
 * `hooks`: lattice() gives dataset A's cell (or null), changed() is called when a setting
 * changes. Returns settings(), reduce(data, window) (cached; { error } when it cannot),
 * windowOf(data), series(fn, reduction, data) for the plot, describe(reduction) for the
 * options, and text(fn, sets, header) for a download.
 */
export function setupTotalScattering(hooks) {
  const ids = ['ts-formula', 'ts-z', 'ts-qmin', 'ts-qmax', 'ts-rpoly', 'ts-rmin', 'ts-rmax', 'ts-rstep', 'ts-rho0'];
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
      rho0: number('ts-rho0'), lorch: $('ts-lorch').checked,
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
    put('ts-rmin', s.rmin); put('ts-rmax', s.rmax); put('ts-rstep', s.rstep); put('ts-rho0', s.rho0);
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

  /** The reduction of one dataset's I(Q) over `window` (A's, so that every dataset has the same shells). */
  function reduce(data, window) {
    const key = `${version} ${window.qmin} ${window.qmax}`, hit = cache.get(data);
    if (hit?.key === key) return hit.value;
    let value;
    try {
      value = reducePowder(data, { ...settings(), ...window }, hooks.lattice());
    } catch (err) {
      value = { error: err.message };
    }
    cache.set(data, { key, value });
    return value;
  }

  /** A curve for the plot: shells (or r bins) as edges, values, σ, coverage and a count per bin. */
  function series(fn, red, data) {
    if (fn === 'gr') {
      const { r, G, dG } = red.gr, h = red.settings.rstep / 2;
      const edges = new Float64Array(r.length + 1);
      r.forEach((x, i) => { edges[i] = x - h; });
      edges[r.length] = r[r.length - 1] + h;
      return { ...data, edges, intensity: G, sigma: dG, coverage: null, voxels: new Float64Array(r.length).fill(1), reduction: red };
    }
    const sq = red.sq, n = sq.q.length, edges = new Float64Array(n + 1);
    sq.q.forEach((q, i) => { edges[i] = q - sq.width[i] / 2; });
    edges[n] = sq.q[n - 1] + sq.width[n - 1] / 2;
    // The coverage of the shells used, found by their position in A's shells.
    const first = data.edges.findIndex((e) => Math.abs(e - edges[0]) < 1e-9 * Math.max(1, Math.abs(e)));
    const coverage = first >= 0 ? data.coverage.slice(first, first + n) : null;
    return {
      ...data, edges, intensity: fn === 'sq' ? sq.S : sq.F, sigma: fn === 'sq' ? sq.dS : sq.dF, coverage,
      voxels: first >= 0 ? data.voxels.slice(first, first + n) : new Float64Array(n).fill(1), reduction: red,
    };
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
    rows.push(['ρ₀', red.rho0 ? `${fmt(red.rho0)} Å⁻³` : 'no cell: type ρ₀']);
    const sq = red.sq;
    rows.push(['Q window', `${fmt(sq.qmin)} to ${fmt(sq.qmax)} Å⁻¹, ${sq.q.length} shells`]);
    rows.push(['Scale', sq.mode === 'adhoc'
      ? `ad hoc, α = ${fmt(sq.alpha)}${sq.polynomial ? `; polynomial degree ${fmt(sq.polynomial.degree, 3)} (r_poly ${fmt(sq.polynomial.rpoly)} Å)` : ''}`
      : 'absolute (barn sr⁻¹ atom⁻¹)']);
    if (red.check) rows.push(['Density check', `G(r) slope / −4πρ₀ = ${fmt(red.check.ratio, 3)} over ${fmt(red.check.rmin, 3)}–${fmt(red.check.rmax, 3)} Å (1 if the scale is right)`]);
    el.innerHTML = rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('');
  }

  /** A text file of `fn` for the datasets `sets` ([letter, name, series]), with `header` lines first. */
  function text(fn, sets, header) {
    const f = FUNCTIONS[fn], red = sets[0][2].reduction, s = red.settings, c = red.comp, sq = red.sq;
    const both = sets.length > 1, num = (x) => (Number.isFinite(x) ? String(Number(x.toPrecision(7))) : 'nan');
    const lines = [
      ...header,
      `# ${f.label}, ${fn === 'gr' ? 'G(r) = 4*pi*r*[rho(r) - rho0] = (2/pi) Int F(Q) M(Q) sin(Qr) dQ' : fn === 'fq' ? 'F(Q) = Q[S(Q) - 1]' : 'S(Q) = [I/alpha - <b_tot^2>]/<b>^2 + 1'} (Keen 2001; Peterson et al. 2021)`,
      `# composition ${s.formula}, Z = ${s.z}, ${c.radiation === 'xray' ? 'X-rays, f(Q) of Waasmaier & Kirfel (1995)' : 'neutrons, b of NIST (Sears 1992)'}`,
      `# <b>^2 = ${num(c.bAvg2)}, <b^2> = ${num(c.b2Avg)}${c.radiation === 'xray' ? ' (e^2, Q = 0)' : `, <b_tot^2> = ${num(c.bTot2)} fm^2, Laue term ${num(c.laue)}`}; self term ${sq.self === 'coherent' ? '<b^2>' : '<b_tot^2>'}`,
      `# Faber-Ziman weights ${c.weights.map(({ i, j, w }) => `${i}-${j} ${num(w)}`).join(', ')}`,
      `# rho0 = ${red.rho0 ? num(red.rho0) : 'unknown'} atoms/A^3`,
      `# scale: ${sq.mode === 'adhoc' ? `ad hoc as PDFgetX3 (alpha = ${num(sq.alpha)}${sq.polynomial ? `, polynomial degree ${num(sq.polynomial.degree)}, rpoly = ${sq.polynomial.rpoly} A, qmaxinst = ${num(sq.polynomial.qmaxinst)}` : ', no polynomial'}); not absolute: refine a scale factor` : 'absolute, the volume in barn/sr/atom'}`,
      `# qmin = ${num(sq.qmin)}, qmax = ${num(sq.qmax)} 1/A${fn === 'gr' ? `; ${s.lorch ? 'Lorch modification' : 'no modification function'}; r from ${s.rmin} to ${s.rmax} step ${s.rstep} A` : ''}`,
      ...(red.check ? [`# density check: slope of G(r) / (-4*pi*rho0) = ${num(red.check.ratio)} over ${num(red.check.rmin)}-${num(red.check.rmax)} A`] : []),
      `# ${both ? [f.columns[0], ...sets.flatMap(([k]) => [`${f.columns[1]}_${k}`, `${f.columns[2]}_${k}`])].join(' ') : f.columns.join(' ')}`,
    ];
    const first = sets[0][2];
    for (let b = 0; b < first.intensity.length; b++) {
      const x = (first.edges[b] + first.edges[b + 1]) / 2;
      lines.push([num(x), ...sets.flatMap(([, , d]) => [num(d.intensity[b]), num(d.sigma[b])])].join(' '));
    }
    return `${lines.join('\n')}\n`;
  }

  return { settings, windowOf, reduce, series, describe, text };
}
