// Composition and scattering power for total scattering: the averages that turn an
// intensity per atom into S(Q), and the Faber–Ziman weights of the partial structure
// factors. Definitions as in Peterson, Olds, McDonnell & Page, J. Appl. Cryst. 54, 317
// (2021), which follows Keen, J. Appl. Cryst. 34, 172 (2001):
//
//   ⟨b⟩ = Σ c_i b_i,   ⟨b²⟩ = Σ c_i |b_i|²,   ⟨b_tot²⟩ = Σ c_i σ_s,i / 4π = ⟨b²⟩ + Σ c_i σ_inc,i / 4π,
//   L = (⟨b_tot²⟩ − ⟨b⟩²) / ⟨b⟩²  (the normalized Laue term),
//   W_ij = (2 − δ_ij) c_i c_j Re(b_i b_j*) / ⟨b⟩²  (i ≤ j, Σ W_ij = 1),
//
// with c_i the atomic fractions. Lengths are in fm (1 barn = 100 fm²). For X-rays b_i is
// f_i(Q) in electrons: the averages depend on Q (at()), the real-space weights use f_i(0) ≈ Z,
// and one electron scatters r_e f, so electrons² × r_e² (7.94 fm² = 0.0794 barn) is fm².

import { NEUTRON } from './neutron-data.js';
import { WAASMAIER_KIRFEL } from './xray-data.js';

/** The classical electron radius in fm (CODATA 2018). */
export const ELECTRON_RADIUS = 2.8179403262;

const ELEMENT = /([A-Z][a-z]?)(\d*\.?\d*)/g;

/**
 * Read a chemical formula, such as "Fe3.26Ge2" or "Mn O", into [element, count] pairs in
 * order of first appearance (repeats are added). Counts may be fractional; D is ²H.
 */
export function parseFormula(text) {
  const s = String(text ?? '').replace(/\s+/g, '');
  if (!s) throw new Error('Give a chemical formula, such as Fe3Ge2.');
  if (!/^(?:[A-Z][a-z]?(?:\d+\.?\d*|\.\d+)?)+$/.test(s)) throw new Error(`Write the formula as elements and counts, such as Fe3.26Ge2; "${text}" is not one.`);
  const out = new Map();
  for (const [, el, n] of s.matchAll(ELEMENT)) {
    if (!(el in NEUTRON) && !(el in WAASMAIER_KIRFEL)) throw new Error(`Unknown element "${el}" in the formula.`);
    const count = n === '' ? 1 : Number(n);
    if (!(count > 0)) throw new Error(`The count of ${el} must be above 0.`);
    out.set(el, (out.get(el) ?? 0) + count);
  }
  return [...out];
}

/** X-ray form factor f0 of a neutral atom at |Q| (Å⁻¹, with 2π): Waasmaier & Kirfel (1995), s = Q/4π. */
export function xrayFormFactor(element, q) {
  const c = WAASMAIER_KIRFEL[element];
  if (!c) throw new Error(`No X-ray form factor for "${element}".`);
  const s2 = (q / (4 * Math.PI)) ** 2;
  let f = c[10];
  for (let i = 0; i < 5; i++) f += c[i] * Math.exp(-c[5 + i] * s2);
  return f;
}

/**
 * The composition `formula` (per formula unit, `z` units per cell) for `radiation`
 * ('neutron' or 'xray'). `lengths` overrides an element's neutron values: { Fe: { b, bi,
 * sigmaS } }, b and bi (imaginary part) in fm, sigmaS the total scattering cross-section in
 * barn (σ_coh + σ_inc; default 4π|b|², no incoherent part).
 *
 * Returns the fractions, the atoms per cell, and the averages: bAvg (Re⟨b⟩), bAvg2
 * (|⟨b⟩|²), b2Avg (⟨|b|²⟩), bTot2 (⟨b_tot²⟩), incoherent (Σ c σ_inc/4π), laue
 * ((⟨b_tot²⟩ − ⟨b⟩²)/⟨b⟩²), laueCoherent ((⟨b²⟩ − ⟨b⟩²)/⟨b⟩²) and the Faber–Ziman `weights`
 * [{ i, j, w }], all in fm² (X-rays: in electrons², at Q = 0). `unitFm2` is the fm² per unit
 * of these averages: 1 for neutrons, r_e² for X-rays. For X-rays, at(q) gives bAvg2 = ⟨f(q)⟩²
 * and b2Avg = ⟨f(q)²⟩.
 */
export function composition(formula, { radiation = 'neutron', z = 1, lengths = {} } = {}) {
  if (!(z > 0)) throw new Error('The number of formula units per cell must be above 0.');
  const parts = typeof formula === 'string' ? parseFormula(formula) : formula;
  const total = parts.reduce((s, [, n]) => s + n, 0);
  const fractions = Object.fromEntries(parts.map(([el, n]) => [el, n / total]));
  const amp = {}, scatter = {};
  for (const [el] of parts) {
    if (radiation === 'xray') {
      if (!(el in WAASMAIER_KIRFEL)) throw new Error(`No X-ray form factor for "${el}".`);
      amp[el] = [xrayFormFactor(el, 0), 0];
      scatter[el] = amp[el][0] ** 2;
    } else {
      const row = NEUTRON[el], o = lengths[el];
      if (!row && !o) throw new Error(`No neutron scattering length for "${el}"; give it.`);
      const re = o?.b ?? row[0], im = o?.bi ?? (o ? 0 : row[1]);
      amp[el] = [re, im];
      // b_tot² = σ_s/4π in fm²: from the given σ_s, else |b|² + σ_inc/4π, so that the
      // coherent part is exactly ⟨|b|²⟩. The table's σ_coh is 4π|b|² to its rounding, except
      // for Xe and Eu (2.8% and 2.7% lower), so σ_coh itself is not used.
      scatter[el] = o?.sigmaS != null ? o.sigmaS * 100 / (4 * Math.PI) : re * re + im * im + (o ? 0 : row[3]) * 100 / (4 * Math.PI);
    }
  }
  const els = parts.map(([el]) => el);
  const sum = (f) => els.reduce((s, el) => s + fractions[el] * f(el), 0);
  const re = sum((el) => amp[el][0]), im = sum((el) => amp[el][1]);
  const bAvg2 = re * re + im * im, b2Avg = sum((el) => amp[el][0] ** 2 + amp[el][1] ** 2);
  const bTot2 = radiation === 'xray' ? b2Avg : sum((el) => scatter[el]);
  const weights = [];
  els.forEach((i, a) => els.slice(a).forEach((j) => {
    const pair = amp[i][0] * amp[j][0] + amp[i][1] * amp[j][1];
    weights.push({ i, j, w: (i === j ? 1 : 2) * fractions[i] * fractions[j] * pair / bAvg2 });
  }));
  const out = {
    radiation, unitFm2: radiation === 'xray' ? ELECTRON_RADIUS ** 2 : 1, formula: parts, z, atomsPerCell: total * z, fractions,
    lengths: Object.fromEntries(els.map((el) => [el, amp[el][0]])),
    bAvg: re, bAvg2, b2Avg, bTot2, incoherent: bTot2 - b2Avg,
    laue: (bTot2 - bAvg2) / bAvg2, laueCoherent: (b2Avg - bAvg2) / bAvg2, weights,
  };
  if (radiation === 'xray') {
    out.at = (q) => {
      let f = 0, f2 = 0;
      for (const el of els) {
        const x = xrayFormFactor(el, q);
        f += fractions[el] * x;
        f2 += fractions[el] * x * x;
      }
      return { bAvg2: f * f, b2Avg: f2 };
    };
  }
  return out;
}
